import test from "node:test";
import assert from "node:assert/strict";
import { authenticateRequest, authenticateToken } from "../src/auth.ts";
import {
  computeEffectiveStreak,
  countMissedWorkdays,
  createDefaultGamification,
  recordMatch,
  resolveLevel,
  setStreakPaused,
} from "../src/gamification.ts";
import {
  applyAtmosphereUpdate,
  applyToggleUserBreak,
  applyUserUpdate,
  createDefaultState,
  getDefaultSeason,
  normalizeAtmosphere,
  parseBreakState,
  parseYouTubeVideoId,
} from "../src/state.ts";
import { sendBreakMatchNotification } from "../src/notify.ts";
import {
  BreakRoom,
  WS_CLOSE_AUTH_TIMEOUT,
  WS_CLOSE_UNAUTHORIZED,
} from "../src/room.ts";
import type { Env } from "../src/types.ts";

// Cloudflare Workers exposes crypto.subtle.timingSafeEqual; polyfill in Node for tests.
if (typeof (crypto.subtle as unknown as Record<string, unknown>).timingSafeEqual !== "function") {
  const { timingSafeEqual } = await import("node:crypto");
  (crypto.subtle as unknown as Record<string, unknown>).timingSafeEqual = (
    a: ArrayBuffer,
    b: ArrayBuffer,
  ) => timingSafeEqual(new Uint8Array(a), new Uint8Array(b));
}

function makeEnv(overrides: Partial<Env> = {}): Env {
  return {
    ASSETS: { fetch: async () => new Response("ok") } as unknown as Fetcher,
    BREAK_ROOM: {} as unknown as DurableObjectNamespace,
    TOKEN_A: "secret-token-a",
    TOKEN_B: "secret-token-b",
    NAME_A: "Ömer",
    NAME_B: "Sevgi",
    ...overrides,
  };
}

function makeMockDOState(initial: Record<string, unknown> = {}) {
  const store = new Map<string, unknown>(Object.entries(initial));
  const sockets: WebSocket[] = [];
  let scheduledAlarm: number | null = null;
  const ctx = {
    storage: {
      async get<T>(key: string): Promise<T | undefined> {
        return store.get(key) as T | undefined;
      },
      async put(key: string, value: unknown): Promise<void> {
        store.set(key, structuredClone(value));
      },
      async getAlarm(): Promise<number | null> {
        return scheduledAlarm;
      },
      async setAlarm(time: number): Promise<void> {
        scheduledAlarm = time;
      },
    },
    acceptWebSocket(ws: WebSocket): void {
      sockets.push(ws);
    },
    getWebSockets(): WebSocket[] {
      return sockets;
    },
    async blockConcurrencyWhile<T>(fn: () => Promise<T>): Promise<T> {
      return fn();
    },
    waitUntil(_promise: Promise<unknown>): void {},
  };
  return {
    ctx: ctx as unknown as DurableObjectState,
    store,
    sockets,
    getAlarm: () => scheduledAlarm,
  };
}

test("auth: authenticates valid tokens and rejects invalid/missing ones", async () => {
  const env = makeEnv();
  assert.equal(await authenticateToken("secret-token-a", env), "userA");
  assert.equal(await authenticateToken("secret-token-b", env), "userB");
  assert.equal(await authenticateToken("wrong-token", env), null);
  assert.equal(await authenticateToken("", env), null);

  const reqOk = new Request("https://example.com/api/status", {
    headers: { Authorization: "Bearer secret-token-a" },
  });
  const reqBad = new Request("https://example.com/api/status", {
    headers: { Authorization: "Bearer nope" },
  });
  const reqNone = new Request("https://example.com/api/status");

  assert.equal(await authenticateRequest(reqOk, env), "userA");
  assert.equal(await authenticateRequest(reqBad, env), null);
  assert.equal(await authenticateRequest(reqNone, env), null);
});

test("state: two-key toggle arm -> cancel -> arm -> match resets both users", () => {
  const t1 = Date.UTC(2026, 11, 11, 7, 30);
  const s0 = createDefaultState();

  const r1 = applyToggleUserBreak(s0, "userA", t1);
  assert.equal(r1.action, "armed");
  assert.equal(r1.state.users.userA.ready, true);
  assert.equal(r1.state.users.userA.since, t1);
  assert.equal(r1.state.users.userB.ready, false);

  const r2 = applyToggleUserBreak(r1.state, "userA", t1 + 1000);
  assert.equal(r2.action, "cancelled");
  assert.equal(r2.state.users.userA.ready, false);
  assert.equal(r2.state.users.userA.since, null);

  const r3 = applyToggleUserBreak(r2.state, "userA", t1 + 2000);
  const r4 = applyToggleUserBreak(r3.state, "userB", t1 + 30_000);
  assert.equal(r4.action, "matched");
  assert.equal(r4.state.users.userA.ready, false);
  assert.equal(r4.state.users.userB.ready, false);
  assert.equal(r4.state.lastMatchAt, t1 + 30_000);
  assert.equal(r4.state.gamification.totalMatches, 1);
  assert.equal(r4.state.gamification.xp, 15);
});

test("state: parseYouTubeVideoId and parseBreakState sanitize inputs", () => {
  assert.equal(parseYouTubeVideoId("dQw4w9WgXcQ"), "dQw4w9WgXcQ");
  assert.equal(
    parseYouTubeVideoId("https://youtu.be/dQw4w9WgXcQ?si=abc"),
    "dQw4w9WgXcQ",
  );
  assert.equal(
    parseYouTubeVideoId("https://music.youtube.com/watch?v=dQw4w9WgXcQ&list=x"),
    "dQw4w9WgXcQ",
  );
  assert.equal(
    parseYouTubeVideoId("https://www.youtube.com/embed/dQw4w9WgXcQ"),
    "dQw4w9WgXcQ",
  );
  assert.equal(
    parseYouTubeVideoId("https://example.com/watch?v=dQw4w9WgXcQ"),
    null,
  );
  assert.equal(parseYouTubeVideoId("not a link"), null);

  const recovered = parseBreakState(
    JSON.stringify({
      users: {
        userA: { ready: true, since: 123, status: "bogus", music: "bad" },
        userB: { ready: false, since: null, status: "chess" },
      },
      lastMatchAt: null,
    }),
  );
  assert.equal(recovered.users.userA.status, "working");
  assert.equal(recovered.users.userA.music, "");
  assert.equal(recovered.users.userB.status, "chess");

  const updated = applyUserUpdate(recovered, "userA", { status: "chess" });
  assert.equal(updated.users.userA.status, "chess");
});

test("gamification: weekend continuity, cooldown, badges, and endowed progress", () => {
  assert.equal(countMissedWorkdays("2026-12-11", "2026-12-14"), 0);
  assert.equal(countMissedWorkdays("2026-12-10", "2026-12-14"), 1);
  assert.equal(resolveLevel(0).levelProgressPct, 20);

  const friMorning = Date.UTC(2026, 11, 11, 7, 30); // 10:30 Istanbul (Fri)
  const s1 = recordMatch(createDefaultGamification(), {
    now: friMorning,
    armedSince: friMorning - 60_000,
    hasMusic: true,
  });
  assert.equal(s1.xp, 15);
  assert.equal(s1.currentStreak, 1);
  assert.ok(s1.badges.some((b) => b.id === "first_match"));
  assert.ok(s1.badges.some((b) => b.id === "morning_brew"));
  assert.ok(s1.badges.some((b) => b.id === "quick_sync"));
  assert.ok(s1.badges.some((b) => b.id === "music_break"));

  // Cooldown ignores repeat match 5 minutes later
  const sCooldown = recordMatch(s1, {
    now: friMorning + 5 * 60_000,
    armedSince: null,
    hasMusic: false,
  });
  assert.equal(sCooldown.totalMatches, 1);
  assert.equal(sCooldown.xp, 15);

  // Fri -> Mon increments streak and resets weekly count
  const monAfternoon = Date.UTC(2026, 11, 14, 12, 0);
  const s2 = recordMatch(s1, {
    now: monAfternoon,
    armedSince: null,
    hasMusic: false,
  });
  assert.equal(s2.currentStreak, 2);
  assert.equal(s2.weeklyCount, 1);
  assert.equal(s2.xp, 35);
});

test("gamification: pause does not resurrect dead streak; resume preserves paused streak", () => {
  const fri = Date.UTC(2026, 11, 11, 9, 0); // Fri
  const mon = Date.UTC(2026, 11, 14, 9, 0); // Mon
  const twoWeeksLater = Date.UTC(2026, 11, 28, 9, 0); // Mon 2 weeks later

  const s1 = recordMatch(createDefaultGamification(), {
    now: fri,
    armedSince: null,
    hasMusic: false,
  });
  const s2 = recordMatch(s1, {
    now: mon,
    armedSince: null,
    hasMusic: false,
  });
  assert.equal(s2.currentStreak, 2);

  // Case A: streak already expired before pausing -> pausing must NOT resurrect it
  assert.equal(computeEffectiveStreak(s2, twoWeeksLater), 0);
  const pausedAfterExpiry = setStreakPaused(s2, true, twoWeeksLater);
  assert.equal(pausedAfterExpiry.currentStreak, 0);
  assert.equal(computeEffectiveStreak(pausedAfterExpiry, twoWeeksLater), 0);

  // Case B: paused while active, then resumed after vacation -> streak stays alive
  const pausedWhileActive = setStreakPaused(s2, true, mon + 60_000);
  assert.equal(computeEffectiveStreak(pausedWhileActive, twoWeeksLater), 2);
  const resumed = setStreakPaused(pausedWhileActive, false, twoWeeksLater);
  assert.equal(computeEffectiveStreak(resumed, twoWeeksLater), 2);
  assert.equal(resumed.dailyCount, 0);

  // Matching later on the resume day increments the streak instead of staying flat
  const matchedAfterResume = recordMatch(resumed, {
    now: twoWeeksLater + 60_000,
    armedSince: null,
    hasMusic: false,
  });
  assert.equal(matchedAfterResume.currentStreak, 3);
  assert.equal(matchedAfterResume.streakPaused, false);

  // Case C: matching while still paused increments streak and unpauses automatically
  const matchedWhilePaused = recordMatch(pausedWhileActive, {
    now: twoWeeksLater,
    armedSince: null,
    hasMusic: false,
  });
  assert.equal(matchedWhilePaused.currentStreak, 3);
  assert.equal(matchedWhilePaused.streakPaused, false);
});

test("room: plain HTTP /ws returns 426 and concurrent updates do not overwrite each other", async () => {
  const { ctx } = makeMockDOState();
  const env = makeEnv();
  const room = new BreakRoom(ctx, env);

  // Plain HTTP request to /ws should return 426 Upgrade Required
  const wsRes = await room.fetch(new Request("https://example.com/ws"));
  assert.equal(wsRes.status, 426);

  // Concurrent status update (userA) + break toggle (userB) must both persist
  const [resA, resB] = await Promise.all([
    room.fetch(
      new Request("https://example.com/api/status", {
        method: "POST",
        headers: {
          Authorization: "Bearer secret-token-a",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ status: "coffee" }),
      }),
    ),
    room.fetch(
      new Request("https://example.com/api/toggle", {
        method: "POST",
        headers: { Authorization: "Bearer secret-token-b" },
      }),
    ),
  ]);
  assert.equal(resA.status, 200);
  assert.equal(resB.status, 200);

  const statusRes = await room.fetch(
    new Request("https://example.com/api/status", {
      headers: { Authorization: "Bearer secret-token-a" },
    }),
  );
  const body = (await statusRes.json()) as {
    me: { status: string; ready: boolean };
    partner: { ready: boolean };
  };
  assert.equal(body.me.status, "coffee");
  assert.equal(body.partner.ready, true);
});

test("room: migrates legacy state from COFFE_MATE_KV on first load", async () => {
  const legacy = applyUserUpdate(createDefaultState(), "userA", {
    status: "reading",
    message: "hello",
  });
  const { ctx, store } = makeMockDOState();
  const env = makeEnv({
    COFFE_MATE_KV: {
      get: async () => JSON.stringify(legacy),
    } as unknown as KVNamespace,
  });

  const room = new BreakRoom(ctx, env);
  const res = await room.fetch(
    new Request("https://example.com/api/status", {
      headers: { Authorization: "Bearer secret-token-a" },
    }),
  );
  const body = (await res.json()) as { me: { status: string; message: string } };
  assert.equal(body.me.status, "reading");
  assert.equal(body.me.message, "hello");
  assert.ok(store.has("break_state"));
});

test("atmosphere: defaults by calendar season, sanitizes invalid input, and persists via /api/atmosphere", async () => {
  assert.equal(getDefaultSeason(Date.UTC(2026, 0, 15)), "winter");
  assert.equal(getDefaultSeason(Date.UTC(2026, 3, 15)), "spring");
  assert.equal(getDefaultSeason(Date.UTC(2026, 6, 15)), "summer");
  assert.equal(getDefaultSeason(Date.UTC(2026, 9, 15)), "autumn");

  const fallbackTime = Date.UTC(2026, 9, 15);
  assert.deepEqual(normalizeAtmosphere(null, fallbackTime), {
    season: "autumn",
    weather: "sunny",
  });
  assert.deepEqual(
    normalizeAtmosphere({ season: "monsoon", weather: "snowy" }, fallbackTime),
    { season: "autumn", weather: "snowy" },
  );

  // Preserved across toggle match
  const s0 = applyAtmosphereUpdate(createDefaultState(), {
    season: "winter",
    weather: "snowy",
  });
  const armed = applyToggleUserBreak(s0, "userA", 1000).state;
  const matched = applyToggleUserBreak(armed, "userB", 2000).state;
  assert.deepEqual(matched.atmosphere, { season: "winter", weather: "snowy" });

  // Room API validation & persistence
  const { ctx } = makeMockDOState();
  const env = makeEnv();
  const room = new BreakRoom(ctx, env);

  const badRes = await room.fetch(
    new Request("https://example.com/api/atmosphere", {
      method: "POST",
      headers: {
        Authorization: "Bearer secret-token-a",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ weather: "tornado" }),
    }),
  );
  assert.equal(badRes.status, 400);

  const okRes = await room.fetch(
    new Request("https://example.com/api/atmosphere", {
      method: "POST",
      headers: {
        Authorization: "Bearer secret-token-a",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ season: "autumn", weather: "rainy" }),
    }),
  );
  assert.equal(okRes.status, 200);
  const okBody = (await okRes.json()) as {
    atmosphere: { season: string; weather: string };
  };
  assert.deepEqual(okBody.atmosphere, { season: "autumn", weather: "rainy" });

  const statusRes = await room.fetch(
    new Request("https://example.com/api/status", {
      headers: { Authorization: "Bearer secret-token-b" },
    }),
  );
  const statusBody = (await statusRes.json()) as {
    atmosphere: { season: string; weather: string };
  };
  assert.deepEqual(statusBody.atmosphere, {
    season: "autumn",
    weather: "rainy",
  });
});

test("room: clears cached state when storage.put fails", async () => {
  const { ctx } = makeMockDOState();
  const env = makeEnv();
  const room = new BreakRoom(ctx, env);

  // Seed initial persisted state
  const initRes = await room.fetch(
    new Request("https://example.com/api/status", {
      method: "POST",
      headers: {
        Authorization: "Bearer secret-token-a",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ status: "coffee" }),
    }),
  );
  assert.equal(initRes.status, 200);

  // Simulate a transient storage failure on the next write
  const originalPut = ctx.storage.put;
  ctx.storage.put = async () => {
    throw new Error("storage unavailable");
  };

  await assert.rejects(
    room.fetch(
      new Request("https://example.com/api/status", {
        method: "POST",
        headers: {
          Authorization: "Bearer secret-token-a",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ status: "gym" }),
      }),
    ),
    /storage unavailable/,
  );

  // Restore storage and confirm the failed write did not pollute memory
  ctx.storage.put = originalPut;
  const checkRes = await room.fetch(
    new Request("https://example.com/api/status", {
      headers: { Authorization: "Bearer secret-token-a" },
    }),
  );
  const checkBody = (await checkRes.json()) as { me: { status: string } };
  assert.equal(checkBody.me.status, "coffee");
});

function makeMockWebSocket(initialAttachment: unknown = null) {
  let attachment: unknown = initialAttachment;
  const sent: string[] = [];
  let closedWith: { code?: number; reason?: string } | null = null;
  const ws = {
    serializeAttachment(value: unknown): void {
      attachment = structuredClone(value);
    },
    deserializeAttachment(): unknown {
      return attachment;
    },
    send(data: string): void {
      sent.push(data);
    },
    close(code?: number, reason?: string): void {
      closedWith = { code, reason };
    },
  };
  return {
    ws: ws as unknown as WebSocket,
    sent,
    getClosed: () => closedWith,
  };
}

test("room: WebSocket auth, duplicate guard, timeout alarm, and broadcast", async () => {
  const { ctx, sockets } = makeMockDOState();
  const env = makeEnv();
  const room = new BreakRoom(ctx, env);

  // 1. Invalid token -> closes with 4001 and sends nothing
  const bad = makeMockWebSocket({ userId: null, connectedAt: Date.now() });
  sockets.push(bad.ws);
  await room.webSocketMessage(
    bad.ws,
    JSON.stringify({ type: "auth", token: "wrong" }),
  );
  assert.equal(bad.getClosed()?.code, WS_CLOSE_UNAUTHORIZED);
  assert.equal(bad.sent.length, 0);

  // 2. Valid token with concurrent duplicate auth message -> sends initial state once
  const good = makeMockWebSocket({ userId: null, connectedAt: Date.now() });
  sockets.push(good.ws);
  const authMsg = JSON.stringify({ type: "auth", token: "secret-token-a" });
  await Promise.all([
    room.webSocketMessage(good.ws, authMsg),
    room.webSocketMessage(good.ws, authMsg),
  ]);
  assert.equal(good.getClosed(), null);
  assert.equal(good.sent.length, 1);
  const initial = JSON.parse(good.sent[0]!) as Record<string, unknown>;
  assert.equal(initial.type, "state");
  assert.equal("action" in initial, false);
  assert.equal("actor" in initial, false);

  // 3. Mutation broadcasts to authenticated socket
  const res = await room.fetch(
    new Request("https://example.com/api/status", {
      method: "POST",
      headers: {
        Authorization: "Bearer secret-token-b",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ status: "reading" }),
    }),
  );
  assert.equal(res.status, 200);
  assert.equal(good.sent.length, 2);
  const pushed = JSON.parse(good.sent[1]!) as {
    state: { partner: { status: string } };
  };
  assert.equal(pushed.state.partner.status, "reading");

  // 4. Stale unauthenticated socket is closed by alarm() with 4008
  const stale = makeMockWebSocket({
    userId: null,
    connectedAt: Date.now() - 20_000,
  });
  sockets.push(stale.ws);
  await room.alarm();
  assert.equal(stale.getClosed()?.code, WS_CLOSE_AUTH_TIMEOUT);
  assert.equal(good.getClosed(), null);
});

test("notify: sends Telegram message and never throws on errors", async () => {
  const originalFetch = globalThis.fetch;
  const calls: Array<{ url: string; body: string }> = [];

  try {
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(input), body: String(init?.body ?? "") });
      return new Response("ok", { status: 200 });
    }) as typeof fetch;

    // Missing credentials -> skips fetch
    await sendBreakMatchNotification(makeEnv());
    assert.equal(calls.length, 0);

    // Valid credentials -> posts to Telegram sendMessage
    await sendBreakMatchNotification(
      makeEnv({ TELEGRAM_BOT_TOKEN: "bot123", TELEGRAM_CHAT_ID: "-10042" }),
    );
    assert.equal(calls.length, 1);
    assert.equal(
      calls[0]!.url,
      "https://api.telegram.org/botbot123/sendMessage",
    );
    assert.equal(JSON.parse(calls[0]!.body).chat_id, "-10042");

    // Non-OK response -> logged, never throws
    globalThis.fetch = (async () =>
      new Response("bad request", { status: 400 })) as typeof fetch;
    await assert.doesNotReject(() =>
      sendBreakMatchNotification(
        makeEnv({ TELEGRAM_BOT_TOKEN: "bot123", TELEGRAM_CHAT_ID: "-10042" }),
      ),
    );

    // Network error -> logged, never throws
    globalThis.fetch = (async () => {
      throw new Error("network down");
    }) as typeof fetch;
    await assert.doesNotReject(() =>
      sendBreakMatchNotification(
        makeEnv({ TELEGRAM_BOT_TOKEN: "bot123", TELEGRAM_CHAT_ID: "-10042" }),
      ),
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

import {
  createDefaultGamification,
  normalizeGamification,
  recordMatch,
  setStreakPaused,
  toGamificationView,
} from "./gamification";
import { USER_STATUSES } from "./types";
import type {
  BreakState,
  Env,
  StatusResponse,
  ToggleAction,
  UserExtras,
  UserId,
  UserState,
  UserStatus,
} from "./types";

const STATE_KEY = "break_state";
const DEFAULT_NAME_A = "Kullanıcı A";
const DEFAULT_NAME_B = "Kullanıcı B";

const DEFAULT_STATUS: UserStatus = "working";
export const MAX_MESSAGE_LENGTH = 140;
const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;

// Accepts a bare video id, youtu.be/, watch?v=, /embed/, /shorts/, /live/ links
// (incl. music.youtube.com). Returns the 11-char id or null.
export function parseYouTubeVideoId(input: string): string | null {
  const value = input.trim();
  if (VIDEO_ID_RE.test(value)) {
    return value;
  }

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }

  const host = url.hostname.replace(/^www\./, "");
  if (host === "youtu.be") {
    const id = url.pathname.slice(1).split("/")[0] ?? "";
    return VIDEO_ID_RE.test(id) ? id : null;
  }
  if (host !== "youtube.com" && !host.endsWith(".youtube.com")) {
    return null;
  }

  const v = url.searchParams.get("v");
  if (v && VIDEO_ID_RE.test(v)) {
    return v;
  }
  const pathMatch = /^\/(?:embed|shorts|live)\/([A-Za-z0-9_-]{11})/.exec(
    url.pathname,
  );
  return pathMatch ? (pathMatch[1] ?? null) : null;
}

export function createDefaultState(): BreakState {
  return {
    users: {
      userA: {
        ready: false,
        since: null,
        status: DEFAULT_STATUS,
        message: "",
        music: "",
      },
      userB: {
        ready: false,
        since: null,
        status: DEFAULT_STATUS,
        message: "",
        music: "",
      },
    },
    lastMatchAt: null,
    gamification: createDefaultGamification(),
  };
}

// KV states written before statuses existed carry no status field.
function normalizeStatus(value: unknown): UserStatus {
  return (USER_STATUSES as readonly unknown[]).includes(value)
    ? (value as UserStatus)
    : DEFAULT_STATUS;
}

// Older KV states carry no message/music; tolerate junk by dropping it.
function normalizeMessage(value: unknown): string {
  return typeof value === "string" ? value.slice(0, MAX_MESSAGE_LENGTH) : "";
}

function normalizeMusic(value: unknown): string {
  return typeof value === "string" && VIDEO_ID_RE.test(value) ? value : "";
}

function isValidUserState(value: unknown): value is UserState {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  const validReady = typeof candidate.ready === "boolean";
  const validSince =
    candidate.since === null ||
    (typeof candidate.since === "number" && Number.isFinite(candidate.since));
  return validReady && validSince;
}

function parseBreakState(raw: string | null): BreakState {
  if (!raw) {
    return createDefaultState();
  }

  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) {
      return createDefaultState();
    }

    const candidate = parsed as Record<string, unknown>;
    const users = candidate.users as Record<string, unknown> | undefined;
    const validLastMatch =
      candidate.lastMatchAt === null ||
      (typeof candidate.lastMatchAt === "number" &&
        Number.isFinite(candidate.lastMatchAt));

    if (
      !users ||
      typeof users !== "object" ||
      !isValidUserState(users.userA) ||
      !isValidUserState(users.userB) ||
      !validLastMatch
    ) {
      console.warn(
        JSON.stringify({
          message: "invalid break_state shape in KV, falling back to default",
        }),
      );
      return createDefaultState();
    }

    const rawA = users.userA as unknown as Record<string, unknown>;
    const rawB = users.userB as unknown as Record<string, unknown>;
    return {
      users: {
        userA: {
          ready: rawA.ready as boolean,
          since: rawA.since as number | null,
          status: normalizeStatus(rawA.status),
          message: normalizeMessage(rawA.message),
          music: normalizeMusic(rawA.music),
        },
        userB: {
          ready: rawB.ready as boolean,
          since: rawB.since as number | null,
          status: normalizeStatus(rawB.status),
          message: normalizeMessage(rawB.message),
          music: normalizeMusic(rawB.music),
        },
      },
      lastMatchAt: candidate.lastMatchAt as number | null,
      gamification: normalizeGamification(candidate.gamification),
    };
  } catch (error) {
    console.warn(
      JSON.stringify({
        message: "failed to parse break_state from KV, falling back to default",
        error: error instanceof Error ? error.message : String(error),
      }),
    );
    return createDefaultState();
  }
}

export async function getBreakState(env: Env): Promise<BreakState> {
  const raw = await env.COFFE_MATE_KV.get(STATE_KEY);
  return parseBreakState(raw);
}

export async function toggleUserBreak(
  env: Env,
  userId: UserId,
  now: number = Date.now(),
): Promise<{ state: BreakState; action: ToggleAction }> {
  const state = await getBreakState(env);
  const partnerId: UserId = userId === "userA" ? "userB" : "userA";
  const me = state.users[userId];
  const partner = state.users[partnerId];

  let action: ToggleAction;

  if (me.ready) {
    state.users[userId] = { ...me, ready: false, since: null };
    action = "cancelled";
  } else if (partner.ready) {
    const armedSince = partner.since;
    const hasMusic = Boolean(me.music || partner.music);
    state.users.userA = { ...state.users.userA, ready: false, since: null };
    state.users.userB = { ...state.users.userB, ready: false, since: null };
    state.lastMatchAt = now;
    state.gamification = recordMatch(state.gamification, {
      now,
      armedSince,
      hasMusic,
    });
    action = "matched";
  } else {
    state.users[userId] = { ...me, ready: true, since: now };
    action = "armed";
  }

  await env.COFFE_MATE_KV.put(STATE_KEY, JSON.stringify(state));

  return { state, action };
}

export async function updateUser(
  env: Env,
  userId: UserId,
  extras: UserExtras,
): Promise<BreakState> {
  const state = await getBreakState(env);
  state.users[userId] = { ...state.users[userId], ...extras };
  await env.COFFE_MATE_KV.put(STATE_KEY, JSON.stringify(state));
  return state;
}

export async function updateStreakPaused(
  env: Env,
  paused: boolean,
): Promise<BreakState> {
  const state = await getBreakState(env);
  state.gamification = setStreakPaused(state.gamification, paused);
  await env.COFFE_MATE_KV.put(STATE_KEY, JSON.stringify(state));
  return state;
}

function resolveUserName(userId: UserId, env: Env): string {
  if (userId === "userA") {
    const name = env.NAME_A?.trim();
    return name && name.length > 0 ? name : DEFAULT_NAME_A;
  }
  const name = env.NAME_B?.trim();
  return name && name.length > 0 ? name : DEFAULT_NAME_B;
}

export function toStatusResponse(
  state: BreakState,
  userId: UserId,
  env: Env,
): StatusResponse {
  const partnerId: UserId = userId === "userA" ? "userB" : "userA";

  return {
    me: {
      id: userId,
      name: resolveUserName(userId, env),
      ready: state.users[userId].ready,
      since: state.users[userId].since,
      status: state.users[userId].status,
      message: state.users[userId].message,
      music: state.users[userId].music,
    },
    partner: {
      id: partnerId,
      name: resolveUserName(partnerId, env),
      ready: state.users[partnerId].ready,
      since: state.users[partnerId].since,
      status: state.users[partnerId].status,
      message: state.users[partnerId].message,
      music: state.users[partnerId].music,
    },
    lastMatchAt: state.lastMatchAt,
    gamification: toGamificationView(state.gamification),
  };
}

// self-check: status validation accepts every known status and defaults the rest
console.assert(
  normalizeStatus("coffee") === "coffee" &&
    normalizeStatus("bogus") === DEFAULT_STATUS,
  "normalizeStatus is broken",
);

// self-check: YouTube link parsing covers the common URL shapes and rejects junk
console.assert(
  parseYouTubeVideoId("dQw4w9WgXcQ") === "dQw4w9WgXcQ" &&
    parseYouTubeVideoId("https://youtu.be/dQw4w9WgXcQ?si=abc") ===
      "dQw4w9WgXcQ" &&
    parseYouTubeVideoId(
      "https://music.youtube.com/watch?v=dQw4w9WgXcQ&list=x",
    ) === "dQw4w9WgXcQ" &&
    parseYouTubeVideoId("https://www.youtube.com/embed/dQw4w9WgXcQ") ===
      "dQw4w9WgXcQ" &&
    parseYouTubeVideoId("https://example.com/watch?v=dQw4w9WgXcQ") === null &&
    parseYouTubeVideoId("not a link") === null,
  "parseYouTubeVideoId is broken",
);

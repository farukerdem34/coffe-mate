import {
  createDefaultGamification,
  normalizeGamification,
  recordMatch,
  setStreakPaused,
  toGamificationView,
} from "./gamification.ts";
import { SEASONS, USER_STATUSES, WEATHERS } from "./types.ts";
import type {
  AtmosphereState,
  AtmosphereUpdate,
  BreakState,
  Env,
  Season,
  StatusResponse,
  ToggleAction,
  UserExtras,
  UserId,
  UserState,
  UserStatus,
  Weather,
} from "./types.ts";

export const STATE_KEY = "break_state";
const DEFAULT_NAME_A = "Kullanıcı A";
const DEFAULT_NAME_B = "Kullanıcı B";

const DEFAULT_STATUS: UserStatus = "working";
const DEFAULT_WEATHER: Weather = "sunny";
export const MAX_MESSAGE_LENGTH = 140;

export function getDefaultSeason(now: number = Date.now()): Season {
  const month = new Date(now).getUTCMonth(); // 0..11
  if (month >= 2 && month <= 4) return "spring";
  if (month >= 5 && month <= 7) return "summer";
  if (month >= 8 && month <= 10) return "autumn";
  return "winter";
}

export function createDefaultAtmosphere(
  now: number = Date.now(),
): AtmosphereState {
  return {
    season: getDefaultSeason(now),
    weather: DEFAULT_WEATHER,
  };
}

export function normalizeAtmosphere(
  value: unknown,
  now: number = Date.now(),
): AtmosphereState {
  const fallback = createDefaultAtmosphere(now);
  if (typeof value !== "object" || value === null) {
    return fallback;
  }
  const raw = value as Record<string, unknown>;
  const season = (SEASONS as readonly unknown[]).includes(raw.season)
    ? (raw.season as Season)
    : fallback.season;
  const weather = (WEATHERS as readonly unknown[]).includes(raw.weather)
    ? (raw.weather as Weather)
    : fallback.weather;
  return { season, weather };
}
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
    atmosphere: createDefaultAtmosphere(),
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

export function normalizeBreakState(value: unknown): BreakState {
  if (typeof value !== "object" || value === null) {
    return createDefaultState();
  }

  const candidate = value as Record<string, unknown>;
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
        message: "invalid break_state shape, falling back to default",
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
    atmosphere: normalizeAtmosphere(candidate.atmosphere),
  };
}

export function parseBreakState(raw: string | null): BreakState {
  if (!raw) {
    return createDefaultState();
  }

  try {
    return normalizeBreakState(JSON.parse(raw));
  } catch (error) {
    console.warn(
      JSON.stringify({
        message: "failed to parse break_state, falling back to default",
        error: error instanceof Error ? error.message : String(error),
      }),
    );
    return createDefaultState();
  }
}

export function applyToggleUserBreak(
  prev: BreakState,
  userId: UserId,
  now: number = Date.now(),
): { state: BreakState; action: ToggleAction } {
  const partnerId: UserId = userId === "userA" ? "userB" : "userA";
  const me = prev.users[userId];
  const partner = prev.users[partnerId];

  if (me.ready) {
    return {
      state: {
        ...prev,
        users: {
          ...prev.users,
          [userId]: { ...me, ready: false, since: null },
        },
      },
      action: "cancelled",
    };
  }

  if (partner.ready) {
    const armedSince = partner.since;
    const hasMusic = Boolean(me.music || partner.music);
    return {
      state: {
        ...prev,
        users: {
          userA: { ...prev.users.userA, ready: false, since: null },
          userB: { ...prev.users.userB, ready: false, since: null },
        },
        lastMatchAt: now,
        gamification: recordMatch(prev.gamification, {
          now,
          armedSince,
          hasMusic,
        }),
      },
      action: "matched",
    };
  }

  return {
    state: {
      ...prev,
      users: {
        ...prev.users,
        [userId]: { ...me, ready: true, since: now },
      },
    },
    action: "armed",
  };
}

export function applyUserUpdate(
  prev: BreakState,
  userId: UserId,
  extras: UserExtras,
): BreakState {
  return {
    ...prev,
    users: {
      ...prev.users,
      [userId]: { ...prev.users[userId], ...extras },
    },
  };
}

export function applyStreakPaused(
  prev: BreakState,
  paused: boolean,
  now: number = Date.now(),
): BreakState {
  return {
    ...prev,
    gamification: setStreakPaused(prev.gamification, paused, now),
  };
}

export function applyAtmosphereUpdate(
  prev: BreakState,
  update: AtmosphereUpdate,
): BreakState {
  return {
    ...prev,
    atmosphere: {
      ...prev.atmosphere,
      ...update,
    },
  };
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
    atmosphere: state.atmosphere,
  };
}

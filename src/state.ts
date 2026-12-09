import { USER_STATUSES } from "./types";
import type {
  BreakState,
  Env,
  StatusResponse,
  ToggleAction,
  UserId,
  UserState,
  UserStatus,
} from "./types";

const STATE_KEY = "break_state";
const DEFAULT_NAME_A = "Kullanıcı A";
const DEFAULT_NAME_B = "Kullanıcı B";

const DEFAULT_STATUS: UserStatus = "working";

export function createDefaultState(): BreakState {
  return {
    users: {
      userA: { ready: false, since: null, status: DEFAULT_STATUS },
      userB: { ready: false, since: null, status: DEFAULT_STATUS },
    },
    lastMatchAt: null,
  };
}

// KV states written before statuses existed carry no status field.
function normalizeStatus(value: unknown): UserStatus {
  return (USER_STATUSES as readonly unknown[]).includes(value)
    ? (value as UserStatus)
    : DEFAULT_STATUS;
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
        },
        userB: {
          ready: rawB.ready as boolean,
          since: rawB.since as number | null,
          status: normalizeStatus(rawB.status),
        },
      },
      lastMatchAt: candidate.lastMatchAt as number | null,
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
    state.users[userId] = { ready: false, since: null, status: me.status };
    action = "cancelled";
  } else if (partner.ready) {
    state.users.userA = {
      ready: false,
      since: null,
      status: state.users.userA.status,
    };
    state.users.userB = {
      ready: false,
      since: null,
      status: state.users.userB.status,
    };
    state.lastMatchAt = now;
    action = "matched";
  } else {
    state.users[userId] = { ready: true, since: now, status: me.status };
    action = "armed";
  }

  await env.COFFE_MATE_KV.put(STATE_KEY, JSON.stringify(state));

  return { state, action };
}

export async function setUserStatus(
  env: Env,
  userId: UserId,
  status: UserStatus,
): Promise<BreakState> {
  const state = await getBreakState(env);
  state.users[userId] = { ...state.users[userId], status };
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
    },
    partner: {
      id: partnerId,
      name: resolveUserName(partnerId, env),
      ready: state.users[partnerId].ready,
      since: state.users[partnerId].since,
      status: state.users[partnerId].status,
    },
    lastMatchAt: state.lastMatchAt,
  };
}

// self-check: status validation accepts every known status and defaults the rest
console.assert(
  normalizeStatus("coffee") === "coffee" &&
    normalizeStatus("bogus") === DEFAULT_STATUS,
  "normalizeStatus is broken",
);

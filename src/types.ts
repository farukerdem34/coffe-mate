export interface Env {
  COFFE_MATE_KV: KVNamespace;
  ASSETS: Fetcher;
  BREAK_ROOM: DurableObjectNamespace;
  TOKEN_A?: string;
  TOKEN_B?: string;
  NAME_A?: string;
  NAME_B?: string;
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_CHAT_ID?: string;
}

export type UserId = "userA" | "userB";

export const USER_STATUSES = [
  "working",
  "eating",
  "sleeping",
  "reading",
  "coffee",
  "shopping",
  "gym",
  "tennis",
  "gaming",
  "metrobus",
] as const;

export type UserStatus = (typeof USER_STATUSES)[number];

export interface UserState {
  ready: boolean;
  since: number | null;
  status: UserStatus;
  /** Speech bubble text above the figure; "" = none. */
  message: string;
  /** YouTube video id; "" = none. */
  music: string;
}

export interface BreakState {
  users: Record<UserId, UserState>;
  lastMatchAt: number | null;
}

/** Accepted shape for partial user updates (status picker, speech bubble, music). */
export type UserExtras = Partial<
  Pick<UserState, "status" | "message" | "music">
>;

export interface ApiUserView {
  id: UserId;
  name: string;
  ready: boolean;
  since: number | null;
  status: UserStatus;
  message: string;
  music: string;
}

export interface StatusResponse {
  me: ApiUserView;
  partner: ApiUserView;
  lastMatchAt: number | null;
}

export type ToggleAction = "armed" | "cancelled" | "matched";

export interface ToggleResponse extends StatusResponse {
  action: ToggleAction;
}

export interface Env {
  /** Legacy KV namespace kept optional for one-time migration into BreakRoom storage. */
  COFFE_MATE_KV?: KVNamespace;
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
  "chess",
] as const;

export type UserStatus = (typeof USER_STATUSES)[number];

export const SEASONS = ["spring", "summer", "autumn", "winter"] as const;
export type Season = (typeof SEASONS)[number];

export const WEATHERS = [
  "sunny",
  "rainy",
  "snowy",
  "windy",
  "stormy",
] as const;
export type Weather = (typeof WEATHERS)[number];

export interface AtmosphereState {
  season: Season;
  weather: Weather;
}

export type AtmosphereUpdate = Partial<AtmosphereState>;

export interface UserState {
  ready: boolean;
  since: number | null;
  status: UserStatus;
  /** Speech bubble text above the figure; "" = none. */
  message: string;
  /** YouTube video id; "" = none. */
  music: string;
}

export type BadgeId =
  | "first_match"
  | "quick_sync"
  | "morning_brew"
  | "night_owl"
  | "music_break"
  | "streak_5"
  | "weekly_goal"
  | "ten_breaks";

export interface UnlockedBadge {
  id: BadgeId;
  unlockedAt: number;
}

export interface MatchHistoryEntry {
  at: number;
  xpAwarded: number;
  quickSync: boolean;
  withMusic: boolean;
}

export interface GamificationState {
  xp: number;
  totalMatches: number;
  currentStreak: number;
  bestStreak: number;
  /** YYYY-MM-DD in Europe/Istanbul of the last counted match. */
  lastActiveDay: string | null;
  /** Number of counted matches on lastActiveDay (enforces daily cap). */
  dailyCount: number;
  /** Timestamp of last counted match (enforces anti-spam cooldown). */
  lastCountedMatchAt: number | null;
  /** Manual freeze/pause flag so users can disengage without penalty. */
  streakPaused: boolean;
  /** ISO week key (YYYY-Www, Monday start) for the weekly shared goal. */
  weekKey: string | null;
  weeklyCount: number;
  badges: UnlockedBadge[];
  history: MatchHistoryEntry[];
}

export interface GamificationBadgeView {
  id: BadgeId;
  unlockedAt: number | null;
}

export interface GamificationView {
  xp: number;
  level: number;
  levelTitle: string;
  nextLevelXp: number | null;
  /** 0..100 progress percentage (uses endowed 20% floor on level 1). */
  levelProgressPct: number;
  totalMatches: number;
  currentStreak: number;
  bestStreak: number;
  streakPaused: boolean;
  isWeekend: boolean;
  weeklyCount: number;
  weeklyGoal: number;
  badges: GamificationBadgeView[];
  history: MatchHistoryEntry[];
}

export interface BreakState {
  users: Record<UserId, UserState>;
  lastMatchAt: number | null;
  gamification: GamificationState;
  atmosphere: AtmosphereState;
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
  gamification: GamificationView;
  atmosphere: AtmosphereState;
}

export type ToggleAction = "armed" | "cancelled" | "matched";

export interface ToggleResponse extends StatusResponse {
  action: ToggleAction;
}

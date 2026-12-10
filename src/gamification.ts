import type {
  BadgeId,
  GamificationBadgeView,
  GamificationState,
  GamificationView,
  MatchHistoryEntry,
  UnlockedBadge,
} from "./types";

export const WEEKLY_GOAL = 5;
export const MATCH_COOLDOWN_MS = 30 * 60 * 1000;
export const MAX_DAILY_COUNTED_MATCHES = 4;
export const QUICK_SYNC_WINDOW_MS = 2 * 60 * 1000;
export const MAX_HISTORY_ENTRIES = 10;

// Fixed UTC+3 (Europe/Istanbul has no DST) for deterministic calendar math.
const ISTANBUL_OFFSET_MS = 3 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export const ALL_BADGE_IDS: readonly BadgeId[] = [
  "first_match",
  "quick_sync",
  "morning_brew",
  "night_owl",
  "music_break",
  "streak_5",
  "weekly_goal",
  "ten_breaks",
] as const;

interface LevelDef {
  level: number;
  title: string;
  minXp: number;
}

export const LEVELS: readonly LevelDef[] = [
  { level: 1, title: "İlk Yudum", minXp: 0 },
  { level: 2, title: "Filtre İkilisi", minXp: 30 },
  { level: 3, title: "Espresso Ortakları", minXp: 80 },
  { level: 4, title: "Pour-Over Ustaları", minXp: 160 },
  { level: 5, title: "Mola Mimarları", minXp: 280 },
  { level: 6, title: "Barista Efsaneleri", minXp: 450 },
] as const;

interface LocalDateParts {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
  dayOfWeek: number; // 0=Sun..6=Sat
  hour: number; // 0..23
}

function toLocalParts(ts: number): LocalDateParts {
  const shifted = new Date(ts + ISTANBUL_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    dayOfWeek: shifted.getUTCDay(),
    hour: shifted.getUTCHours(),
  };
}

export function dayKeyFromTs(ts: number): string {
  const { year, month, day } = toLocalParts(ts);
  const mm = String(month).padStart(2, "0");
  const dd = String(day).padStart(2, "0");
  return `${year}-${mm}-${dd}`;
}

export function weekKeyFromTs(ts: number): string {
  const shifted = new Date(ts + ISTANBUL_OFFSET_MS);
  const d = new Date(
    Date.UTC(
      shifted.getUTCFullYear(),
      shifted.getUTCMonth(),
      shifted.getUTCDate(),
    ),
  );
  // ISO 8601 week: Thursday determines the week-year; Monday is day 1.
  const isoDay = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - isoDay);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / DAY_MS + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}

function parseDayKeyToUtcMs(dayKey: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dayKey);
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const ms = Date.UTC(year, month - 1, day);
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Counts Mon–Fri workdays strictly between two YYYY-MM-DD keys.
 * Weekends (Sat/Sun) are ignored so the workday streak never punishes time off.
 */
export function countMissedWorkdays(
  fromDayKey: string,
  toDayKey: string,
): number {
  const fromMs = parseDayKeyToUtcMs(fromDayKey);
  const toMs = parseDayKeyToUtcMs(toDayKey);
  if (fromMs === null || toMs === null || toMs <= fromMs) {
    return 0;
  }

  let missed = 0;
  for (let cur = fromMs + DAY_MS; cur < toMs; cur += DAY_MS) {
    const dow = new Date(cur).getUTCDay();
    if (dow >= 1 && dow <= 5) {
      missed += 1;
    }
    // Cap scan for very old dates (1 missed workday already breaks streak).
    if (missed >= 7) {
      break;
    }
  }
  return missed;
}

export function createDefaultGamification(): GamificationState {
  return {
    xp: 0,
    totalMatches: 0,
    currentStreak: 0,
    bestStreak: 0,
    lastActiveDay: null,
    dailyCount: 0,
    lastCountedMatchAt: null,
    streakPaused: false,
    weekKey: null,
    weeklyCount: 0,
    badges: [],
    history: [],
  };
}

function isNonNegativeInt(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    Number.isFinite(value) &&
    value >= 0
  );
}

function isDayKey(value: unknown): value is string {
  return typeof value === "string" && parseDayKeyToUtcMs(value) !== null;
}

function isWeekKey(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-W\d{2}$/.test(value);
}

/** Safely upgrades or sanitizes KV gamification payloads; never throws. */
export function normalizeGamification(value: unknown): GamificationState {
  if (typeof value !== "object" || value === null) {
    return createDefaultGamification();
  }
  const raw = value as Record<string, unknown>;

  const badges: UnlockedBadge[] = [];
  const seenBadges = new Set<BadgeId>();
  if (Array.isArray(raw.badges)) {
    for (const item of raw.badges) {
      if (typeof item !== "object" || item === null) continue;
      const candidate = item as Record<string, unknown>;
      if (
        (ALL_BADGE_IDS as readonly unknown[]).includes(candidate.id) &&
        typeof candidate.unlockedAt === "number" &&
        Number.isFinite(candidate.unlockedAt)
      ) {
        const id = candidate.id as BadgeId;
        if (!seenBadges.has(id)) {
          seenBadges.add(id);
          badges.push({ id, unlockedAt: candidate.unlockedAt });
        }
      }
    }
  }

  const history: MatchHistoryEntry[] = [];
  if (Array.isArray(raw.history)) {
    for (const item of raw.history) {
      if (history.length >= MAX_HISTORY_ENTRIES) break;
      if (typeof item !== "object" || item === null) continue;
      const candidate = item as Record<string, unknown>;
      if (
        typeof candidate.at === "number" &&
        Number.isFinite(candidate.at) &&
        isNonNegativeInt(candidate.xpAwarded)
      ) {
        history.push({
          at: candidate.at,
          xpAwarded: candidate.xpAwarded,
          quickSync: candidate.quickSync === true,
          withMusic: candidate.withMusic === true,
        });
      }
    }
  }

  return {
    xp: isNonNegativeInt(raw.xp) ? raw.xp : 0,
    totalMatches: isNonNegativeInt(raw.totalMatches) ? raw.totalMatches : 0,
    currentStreak: isNonNegativeInt(raw.currentStreak) ? raw.currentStreak : 0,
    bestStreak: isNonNegativeInt(raw.bestStreak) ? raw.bestStreak : 0,
    lastActiveDay: isDayKey(raw.lastActiveDay) ? raw.lastActiveDay : null,
    dailyCount: isNonNegativeInt(raw.dailyCount) ? raw.dailyCount : 0,
    lastCountedMatchAt:
      typeof raw.lastCountedMatchAt === "number" &&
      Number.isFinite(raw.lastCountedMatchAt)
        ? raw.lastCountedMatchAt
        : null,
    streakPaused: raw.streakPaused === true,
    weekKey: isWeekKey(raw.weekKey) ? raw.weekKey : null,
    weeklyCount: isNonNegativeInt(raw.weeklyCount) ? raw.weeklyCount : 0,
    badges,
    history,
  };
}

export function resolveLevel(xp: number): {
  level: number;
  levelTitle: string;
  nextLevelXp: number | null;
  levelProgressPct: number;
} {
  let current = LEVELS[0]!;
  let next: LevelDef | null = null;

  for (let i = 0; i < LEVELS.length; i += 1) {
    const def = LEVELS[i]!;
    if (xp >= def.minXp) {
      current = def;
      next = LEVELS[i + 1] ?? null;
    } else {
      break;
    }
  }

  if (!next) {
    return {
      level: current.level,
      levelTitle: current.title,
      nextLevelXp: null,
      levelProgressPct: 100,
    };
  }

  const span = Math.max(1, next.minXp - current.minXp);
  const rawPct = Math.min(100, Math.max(0, ((xp - current.minXp) / span) * 100));
  // Endowed progress: Level 1 starts visually at 20% so day 0 feels welcoming.
  const levelProgressPct =
    current.level === 1 ? Math.round(20 + rawPct * 0.8) : Math.round(rawPct);

  return {
    level: current.level,
    levelTitle: current.title,
    nextLevelXp: next.minXp,
    levelProgressPct,
  };
}

export function computeEffectiveStreak(
  state: GamificationState,
  now: number,
): number {
  if (state.currentStreak === 0 || !state.lastActiveDay) {
    return 0;
  }
  if (state.streakPaused) {
    return state.currentStreak;
  }
  const today = dayKeyFromTs(now);
  return countMissedWorkdays(state.lastActiveDay, today) > 0
    ? 0
    : state.currentStreak;
}

export interface MatchContext {
  now: number;
  armedSince: number | null;
  hasMusic: boolean;
}

/**
 * Updates cooperative gamification state on a matched break.
 * Enforces cooldown + daily cap so spamming toggles cannot game rewards.
 */
export function recordMatch(
  prev: GamificationState,
  ctx: MatchContext,
): GamificationState {
  const { now, armedSince, hasMusic } = ctx;

  // Anti-gaming cooldown: ignore rapid repeat toggles within 30 minutes.
  if (
    prev.lastCountedMatchAt !== null &&
    now - prev.lastCountedMatchAt < MATCH_COOLDOWN_MS
  ) {
    return prev;
  }

  const today = dayKeyFromTs(now);
  const sameDay = prev.lastActiveDay === today;

  // Daily cap: max 4 counted breaks per day for healthy pacing.
  if (sameDay && prev.dailyCount >= MAX_DAILY_COUNTED_MATCHES) {
    return prev;
  }

  const weekKey = weekKeyFromTs(now);
  const weeklyCount = prev.weekKey === weekKey ? prev.weeklyCount + 1 : 1;
  const dailyCount = sameDay ? prev.dailyCount + 1 : 1;
  const totalMatches = prev.totalMatches + 1;

  let currentStreak: number;
  if (sameDay) {
    currentStreak = Math.max(1, prev.currentStreak);
  } else if (
    prev.lastActiveDay !== null &&
    (prev.streakPaused || countMissedWorkdays(prev.lastActiveDay, today) === 0)
  ) {
    currentStreak = prev.currentStreak + 1;
  } else {
    currentStreak = 1;
  }

  const bestStreak = Math.max(prev.bestStreak, currentStreak);

  let xpAwarded = 15;
  if (currentStreak >= 2) {
    xpAwarded += 5;
  }
  if (weeklyCount === WEEKLY_GOAL) {
    xpAwarded += 5;
  }

  const quickSync =
    armedSince !== null &&
    now >= armedSince &&
    now - armedSince <= QUICK_SYNC_WINDOW_MS;
  const localHour = toLocalParts(now).hour;

  const unlocked = new Set<BadgeId>(prev.badges.map((b) => b.id));
  const badges: UnlockedBadge[] = [...prev.badges];
  const maybeUnlock = (id: BadgeId, condition: boolean) => {
    if (condition && !unlocked.has(id)) {
      unlocked.add(id);
      badges.push({ id, unlockedAt: now });
    }
  };

  maybeUnlock("first_match", totalMatches >= 1);
  maybeUnlock("quick_sync", quickSync);
  maybeUnlock("morning_brew", localHour < 11);
  maybeUnlock("night_owl", localHour >= 21);
  maybeUnlock("music_break", hasMusic);
  maybeUnlock("streak_5", currentStreak >= 5);
  maybeUnlock("weekly_goal", weeklyCount >= WEEKLY_GOAL);
  maybeUnlock("ten_breaks", totalMatches >= 10);

  const history: MatchHistoryEntry[] = [
    { at: now, xpAwarded, quickSync, withMusic: hasMusic },
    ...prev.history,
  ].slice(0, MAX_HISTORY_ENTRIES);

  return {
    xp: prev.xp + xpAwarded,
    totalMatches,
    currentStreak,
    bestStreak,
    lastActiveDay: today,
    dailyCount,
    lastCountedMatchAt: now,
    streakPaused: prev.streakPaused,
    weekKey,
    weeklyCount,
    badges,
    history,
  };
}

export function setStreakPaused(
  prev: GamificationState,
  paused: boolean,
): GamificationState {
  if (prev.streakPaused === paused) {
    return prev;
  }
  return { ...prev, streakPaused: paused };
}

export function toGamificationView(
  state: GamificationState,
  now: number = Date.now(),
): GamificationView {
  const { level, levelTitle, nextLevelXp, levelProgressPct } = resolveLevel(
    state.xp,
  );
  const currentWeek = weekKeyFromTs(now);
  const weeklyCount = state.weekKey === currentWeek ? state.weeklyCount : 0;
  const dow = toLocalParts(now).dayOfWeek;
  const isWeekend = dow === 0 || dow === 6;

  const badgeMap = new Map<BadgeId, number>();
  for (const b of state.badges) {
    badgeMap.set(b.id, b.unlockedAt);
  }
  const badges: GamificationBadgeView[] = ALL_BADGE_IDS.map((id) => ({
    id,
    unlockedAt: badgeMap.get(id) ?? null,
  }));

  return {
    xp: state.xp,
    level,
    levelTitle,
    nextLevelXp,
    levelProgressPct,
    totalMatches: state.totalMatches,
    currentStreak: computeEffectiveStreak(state, now),
    bestStreak: state.bestStreak,
    streakPaused: state.streakPaused,
    isWeekend,
    weeklyCount,
    weeklyGoal: WEEKLY_GOAL,
    badges,
    history: state.history,
  };
}

// --- Self-checks ---
(() => {
  // 1. Fri -> Mon has 0 missed workdays (weekends auto-paused); Thu -> Mon has 1 (Fri).
  console.assert(
    countMissedWorkdays("2026-12-11", "2026-12-14") === 0 &&
      countMissedWorkdays("2026-12-10", "2026-12-14") === 1,
    "countMissedWorkdays weekend logic is broken",
  );

  // 2. First match awards base XP, streak=1, and unlocks first_match + morning_brew + quick_sync + music_break.
  const friMorning = Date.UTC(2026, 11, 11, 7, 30); // 10:30 Istanbul (Fri)
  const s1 = recordMatch(createDefaultGamification(), {
    now: friMorning,
    armedSince: friMorning - 60_000,
    hasMusic: true,
  });
  console.assert(
    s1.xp === 15 &&
      s1.currentStreak === 1 &&
      s1.badges.some((b) => b.id === "first_match") &&
      s1.badges.some((b) => b.id === "morning_brew") &&
      s1.badges.some((b) => b.id === "quick_sync") &&
      s1.badges.some((b) => b.id === "music_break"),
    "recordMatch first match calculation is broken",
  );

  // 3. Anti-gaming cooldown ignores a repeat match 5 minutes later.
  const sCooldown = recordMatch(s1, {
    now: friMorning + 5 * 60_000,
    armedSince: null,
    hasMusic: false,
  });
  console.assert(
    sCooldown.totalMatches === 1 && sCooldown.xp === 15,
    "recordMatch cooldown is broken",
  );

  // 4. Monday match after Friday preserves and increments streak (weekend auto-paused) and resets weeklyCount.
  const monAfternoon = Date.UTC(2026, 11, 14, 12, 0); // 15:00 Istanbul (Mon)
  const s2 = recordMatch(s1, {
    now: monAfternoon,
    armedSince: null,
    hasMusic: false,
  });
  console.assert(
    s2.currentStreak === 2 && s2.weeklyCount === 1 && s2.xp === 35,
    "recordMatch Fri->Mon streak continuity or weekly reset is broken",
  );

  // 5. Frozen streak survives missed workdays.
  const paused = setStreakPaused(s2, true);
  const nextWeekWed = Date.UTC(2026, 11, 23, 12, 0);
  console.assert(
    computeEffectiveStreak(paused, nextWeekWed) === 2 &&
      computeEffectiveStreak(s2, nextWeekWed) === 0,
    "streak pause/decay logic is broken",
  );

  // 6. Endowed progress on level 1 starts at 20%.
  console.assert(
    resolveLevel(0).levelProgressPct === 20,
    "endowed progress is broken",
  );
})();

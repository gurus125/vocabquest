import { addDays, diffDays, type LocalDate } from "@/lib/time/local-date";

/**
 * Streak and freeze rules (section 9.1):
 * - Active day: at least one completed session of 5+ questions.
 * - Streak: consecutive active days; extends on the first active-day event,
 *   breaks after a full local day with no activity and no freeze.
 * - Freeze: earned 1 per 7-day milestone, max 2, used automatically on a
 *   missed day; the user is told next time they open the app.
 *
 * All functions are pure and idempotent for a given date.
 */
export interface StreakState {
  current: number;
  longest: number;
  lastActiveDate: LocalDate | null;
  /** Last date covered by activity or a freeze. */
  lastCoveredDate: LocalDate | null;
  freezesAvailable: number;
  notice: StreakNotice | null;
}

export type StreakNotice =
  | { kind: "freeze_used"; days: number; streak: number }
  | { kind: "streak_broken"; previous: number };

export interface StreakConfig {
  freezeEveryDays: number;
  maxFreezes: number;
}

export const DEFAULT_STREAK_CONFIG: StreakConfig = { freezeEveryDays: 7, maxFreezes: 2 };

export const EMPTY_STREAK: StreakState = {
  current: 0,
  longest: 0,
  lastActiveDate: null,
  lastCoveredDate: null,
  freezesAvailable: 0,
  notice: null,
};

export interface StreakEvents {
  freezesUsed: number;
  broken: boolean;
  extended: boolean;
  freezeEarned: boolean;
}

/**
 * Bring the streak up to `today`: consume freezes for fully missed days, or
 * break the streak if there are not enough freezes.
 */
export function reconcileStreak(state: StreakState, today: LocalDate): { state: StreakState; events: StreakEvents } {
  const events: StreakEvents = { freezesUsed: 0, broken: false, extended: false, freezeEarned: false };
  if (state.current === 0 || !state.lastCoveredDate) return { state, events };
  const missed = diffDays(state.lastCoveredDate, today) - 1;
  if (missed <= 0) return { state, events };
  if (state.freezesAvailable >= missed) {
    events.freezesUsed = missed;
    return {
      state: {
        ...state,
        freezesAvailable: state.freezesAvailable - missed,
        lastCoveredDate: addDays(today, -1),
        notice: { kind: "freeze_used", days: missed, streak: state.current },
      },
      events,
    };
  }
  events.broken = true;
  return {
    state: { ...state, current: 0, notice: { kind: "streak_broken", previous: state.current } },
    events,
  };
}

/** Record an active day (idempotent per date). */
export function recordActiveDay(
  input: StreakState,
  today: LocalDate,
  config: StreakConfig = DEFAULT_STREAK_CONFIG,
): { state: StreakState; events: StreakEvents } {
  const { state: s, events } = reconcileStreak(input, today);
  if (s.lastActiveDate === today) return { state: s, events };
  // Never move backwards (e.g. late-synced offline activity for an older day).
  if (s.lastActiveDate && today < s.lastActiveDate) return { state: s, events };

  let current: number;
  if (s.current > 0 && s.lastCoveredDate && diffDays(s.lastCoveredDate, today) === 1) current = s.current + 1;
  else current = 1;

  let freezes = s.freezesAvailable;
  if (current > 0 && current % config.freezeEveryDays === 0 && freezes < config.maxFreezes) {
    freezes += 1;
    events.freezeEarned = true;
  }
  events.extended = true;
  return {
    state: {
      ...s,
      current,
      longest: Math.max(s.longest, current),
      lastActiveDate: today,
      lastCoveredDate: today,
      freezesAvailable: freezes,
    },
    events,
  };
}

/** Streak value to display today without mutating state (before reconcile is saved). */
export function displayStreak(state: StreakState, today: LocalDate): number {
  return reconcileStreak(state, today).state.current;
}

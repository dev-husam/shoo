/**
 * Daily streak + gentle streak savers ("freezes"). Pure: dates are local YYYY-MM-DD keys and all
 * day arithmetic runs on Date.UTC, so DST days (23 h / 25 h) and time zones never skew a gap.
 */

export const FREEZE_EVERY = 7;
export const MAX_FREEZES = 2;

export interface StreakState {
  streak: number;
  bestStreak: number;
  /** Last day covered by the streak: a played daily, or a day a saver covered. */
  lastDaily: string | null;
  freezes: number;
  frozenDays: string[];
}

const KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isDateKey(k: unknown): k is string {
  return typeof k === 'string' && KEY_RE.test(k);
}

function utcDay(key: string): number {
  const [y, m, d] = key.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
}

/** Whole calendar days from `a` to `b` (b − a). */
export function daysBetween(a: string, b: string): number {
  return utcDay(b) - utcDay(a);
}

export function addDays(key: string, n: number): string {
  const dt = new Date((utcDay(key) + n) * 86_400_000);
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${dt.getUTCFullYear()}-${m}-${d}`;
}

export interface ReconcileResult {
  state: StreakState;
  /** Day a saver was spent on, if one was. */
  usedFreeze: string | null;
  /** The streak just ended. */
  broke: boolean;
}

/**
 * Bring the streak up to `today` before showing or extending it.
 * Exactly one missed day is covered by a held saver (never spent on a zero streak);
 * two or more missed days end the streak and leave savers untouched.
 */
export function reconcile(s: StreakState, today: string): ReconcileResult {
  const state: StreakState = { ...s, frozenDays: s.frozenDays.slice() };
  if (!state.lastDaily || state.streak <= 0) return { state, usedFreeze: null, broke: false };
  const gap = daysBetween(state.lastDaily, today);
  if (gap <= 1) return { state, usedFreeze: null, broke: false };
  if (gap === 2 && state.freezes > 0) {
    const missed = addDays(state.lastDaily, 1);
    state.freezes--;
    state.frozenDays.push(missed);
    state.lastDaily = missed;
    return { state, usedFreeze: missed, broke: false };
  }
  state.streak = 0;
  return { state, usedFreeze: null, broke: true };
}

export interface CompleteResult extends ReconcileResult {
  earnedFreeze: boolean;
}

/** Today's daily was cleared (never call this for archive plays). */
export function completeDaily(s: StreakState, today: string): CompleteResult {
  const r = reconcile(s, today);
  const state = r.state;
  let earnedFreeze = false;
  if (state.lastDaily === today) return { ...r, earnedFreeze };
  state.streak = state.lastDaily && daysBetween(state.lastDaily, today) === 1 && state.streak > 0 ? state.streak + 1 : 1;
  state.lastDaily = today;
  state.bestStreak = Math.max(state.bestStreak, state.streak);
  if (state.streak % FREEZE_EVERY === 0 && state.freezes < MAX_FREEZES) {
    state.freezes++;
    earnedFreeze = true;
  }
  return { ...r, state, earnedFreeze };
}

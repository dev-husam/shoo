import { afterAll, describe, expect, it } from 'vitest';
import { localDateKey, prevDateKey } from '../src/core/daily';
import {
  addDays,
  completeDaily,
  daysBetween,
  MAX_FREEZES,
  reconcile,
  type StreakState,
} from '../src/features/streak/streak';

const st = (o: Partial<StreakState> = {}): StreakState => ({
  streak: 0,
  bestStreak: 0,
  lastDaily: null,
  freezes: 0,
  frozenDays: [],
  ...o,
});

/** Play every day from `from` for `n` days. */
function playRun(s: StreakState, from: string, n: number): StreakState {
  for (let i = 0; i < n; i++) s = completeDaily(s, addDays(from, i)).state;
  return s;
}

describe('date arithmetic', () => {
  it('crosses month, year and leap-day boundaries', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31');
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2028-02-29', 1)).toBe('2028-03-01');
    expect(addDays('2026-11-30', 1)).toBe('2026-12-01');
    expect(daysBetween('2026-12-31', '2027-01-01')).toBe(1);
    expect(daysBetween('2028-02-28', '2028-03-01')).toBe(2);
    expect(daysBetween('2026-12-01', '2027-12-01')).toBe(365);
  });

  const zones = ['America/New_York', 'Australia/Sydney', 'Europe/London', 'America/Santiago', 'Asia/Tokyo', 'UTC'];
  const origTz = process.env.TZ;
  afterAll(() => {
    process.env.TZ = origTz;
  });

  it.each(zones)('is DST-proof in %s (spring-forward and fall-back days)', (tz) => {
    process.env.TZ = tz;
    expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(tz);
    if (tz === 'America/New_York') {
      // Proves the zone switch took effect: offset changes across the US spring-forward day.
      expect(new Date(2027, 2, 13, 12).getTimezoneOffset()).not.toBe(new Date(2027, 2, 15, 12).getTimezoneOffset());
    }
    // US DST 2027: Mar 14 / Nov 7. AU DST 2027: Apr 4 / Oct 3. EU: Mar 28 / Oct 31.
    for (const k of ['2027-03-14', '2027-11-07', '2027-04-04', '2027-10-03', '2027-03-28', '2027-10-31', '2027-09-05']) {
      expect(daysBetween(addDays(k, -1), k)).toBe(1);
      expect(daysBetween(k, addDays(k, 1))).toBe(1);
      expect(prevDateKey(addDays(k, 1))).toBe(k);
      expect(addDays(k, 1)).toBe(addDays(addDays(k, 2), -1));
    }
    // Walk a whole year: addDays agrees with the local-calendar prevDateKey every single day.
    let k = '2026-12-01';
    for (let i = 0; i < 400; i++) {
      const next = addDays(k, 1);
      expect(prevDateKey(next)).toBe(k);
      k = next;
    }
    // localDateKey just before / after local midnight on a DST day.
    expect(localDateKey(new Date(2027, 2, 14, 23, 59))).toBe('2027-03-14');
    expect(localDateKey(new Date(2027, 2, 15, 0, 1))).toBe('2027-03-15');
  });
});

describe('streak', () => {
  it('starts, extends and keeps best', () => {
    let s = completeDaily(st(), '2026-12-01').state;
    expect(s.streak).toBe(1);
    s = completeDaily(s, '2026-12-02').state;
    expect(s).toMatchObject({ streak: 2, bestStreak: 2, lastDaily: '2026-12-02' });
    // Same day twice is a no-op.
    expect(completeDaily(s, '2026-12-02').state.streak).toBe(2);
  });

  it('continues over New Year', () => {
    const s = playRun(st(), '2026-12-29', 5); // Dec 29 .. Jan 2
    expect(s.streak).toBe(5);
    expect(s.lastDaily).toBe('2027-01-02');
  });

  it('breaks after a miss with no saver held', () => {
    const s = playRun(st(), '2026-12-01', 3);
    const r = reconcile(s, '2026-12-05');
    expect(r.broke).toBe(true);
    expect(r.state.streak).toBe(0);
    expect(r.state.bestStreak).toBe(3);
    expect(completeDaily(s, '2026-12-05').state.streak).toBe(1);
  });

  it('earns one saver per 7 days, capped at 2', () => {
    let s = playRun(st(), '2026-12-01', 6);
    expect(s.freezes).toBe(0);
    const r = completeDaily(s, '2026-12-07');
    expect(r.earnedFreeze).toBe(true);
    s = playRun(r.state, '2026-12-08', 7 * 3);
    expect(s.streak).toBe(28);
    expect(s.freezes).toBe(MAX_FREEZES);
  });

  it('spends a saver on exactly one missed day, across a month boundary', () => {
    let s = playRun(st(), '2026-12-24', 7); // Dec 24 .. Dec 30 → 1 saver
    expect(s.freezes).toBe(1);
    // Miss Dec 31, come back Jan 1.
    const r = reconcile(s, '2027-01-01');
    expect(r.usedFreeze).toBe('2026-12-31');
    expect(r.state).toMatchObject({ streak: 7, freezes: 0, frozenDays: ['2026-12-31'], lastDaily: '2026-12-31' });
    // Reconcile is idempotent.
    expect(reconcile(r.state, '2027-01-01').usedFreeze).toBeNull();
    s = completeDaily(s, '2027-01-01').state;
    expect(s.streak).toBe(8);
    expect(s.freezes).toBe(0);
  });

  it('does not spend savers on a two-day gap, or on a zero streak', () => {
    const s = playRun(st(), '2027-02-20', 7);
    const r = reconcile(s, '2027-03-02'); // missed Feb 27, 28, Mar 1
    expect(r.broke).toBe(true);
    expect(r.state.freezes).toBe(1);
    expect(reconcile({ ...r.state }, '2027-03-04').usedFreeze).toBeNull();
    // Even a single missed day is not covered once the streak is already 0.
    expect(reconcile(st({ lastDaily: '2027-03-01', freezes: 2 }), '2027-03-03').state.freezes).toBe(2);
  });

  it('covers two separate single misses with two savers', () => {
    let s = playRun(st(), '2027-01-01', 14);
    expect(s.freezes).toBe(2);
    s = completeDaily(s, '2027-01-16').state; // missed 15th
    s = completeDaily(s, '2027-01-18').state; // missed 17th
    expect(s.streak).toBe(16);
    expect(s.freezes).toBe(0);
    expect(s.frozenDays).toEqual(['2027-01-15', '2027-01-17']);
  });

  it('does not mutate its input', () => {
    const s = playRun(st(), '2026-12-01', 7);
    const snap = JSON.stringify(s);
    reconcile(s, '2026-12-09');
    completeDaily(s, '2026-12-09');
    expect(JSON.stringify(s)).toBe(snap);
  });
});

import { describe, expect, it } from 'vitest';
import { dailyShareText } from '../src/core/share';
import { ACHIEVEMENTS, achievementText, newlyUnlocked, type AchievementContext } from '../src/features/achievements/achievements';
import { buildMonth, shiftMonth } from '../src/features/archive/calendar';
import { normalizeRetention } from '../src/features/stats/migrate';
import { defaultStats, recordGame, starHistogram, summarize, type GameResult } from '../src/features/stats/stats';
import { defaultSave, type SaveData } from '../src/platform/storage';

const game = (o: Partial<GameResult> = {}): GameResult => ({
  mode: 'endless',
  outcome: 'win',
  size: 4,
  ms: 20_000,
  bumps: 0,
  hints: 0,
  cleared: 6,
  combo: 1,
  ...o,
});

describe('stats aggregation', () => {
  it('counts plays, wins, shoos, combo and best times', () => {
    let s = defaultStats();
    s = recordGame(s, game({ ms: 30_000 }));
    s = recordGame(s, game({ ms: 25_000, combo: 4, bumps: 1 }));
    s = recordGame(s, game({ outcome: 'loss', bumps: 3, cleared: 2, ms: 5_000 }));
    s = recordGame(s, game({ mode: 'daily', size: 8, ms: 90_000, cleared: 40 }));
    expect(s).toMatchObject({ played: 4, won: 3, shoos: 54, bestCombo: 4, flawless: 2 });
    expect(s.bestTime).toEqual({ '4': 25_000, '8': 90_000 });
  });

  it('quits count shoos only', () => {
    const s = recordGame(defaultStats(), game({ outcome: 'quit', cleared: 3, combo: 3 }));
    expect(s).toMatchObject({ played: 0, won: 0, shoos: 3, bestCombo: 3 });
  });

  it('tracks a no-hint run that any endless hint resets', () => {
    let s = defaultStats();
    for (let i = 0; i < 4; i++) s = recordGame(s, game());
    s = recordGame(s, game({ outcome: 'loss', hints: 1 }));
    expect(s.noHintRun).toBe(0);
    expect(s.bestNoHintRun).toBe(4);
    s = recordGame(s, game({ mode: 'daily', hints: 2 })); // dailies don't touch the run
    s = recordGame(s, game());
    expect(s.noHintRun).toBe(1);
  });

  it('builds a star histogram and summary', () => {
    const daily = {
      '2026-12-01': { bumps: 0, hints: 0, ms: 1, log: [] },
      '2026-12-02': { bumps: 1, hints: 0, ms: 1, log: [] },
      '2026-12-03': { bumps: 5, hints: 2, ms: 1, log: [] },
      '2026-12-04': { bumps: 0, hints: 0, ms: 1, log: [], archive: true },
    };
    expect(starHistogram(daily)).toEqual([0, 1, 1, 2]);
    const v = summarize({ ...defaultStats(), played: 3, won: 2, bestTime: { '8': 5, '4': 2 } }, { streak: 2, bestStreak: 5, daily });
    expect(v.winRate).toBe(67);
    expect(v.bestTimes.map((b) => b.size)).toEqual([4, 8]);
    expect(summarize(defaultStats(), { streak: 0, bestStreak: 0, daily: {} }).winRate).toBe(0);
  });
});

describe('migration', () => {
  it('fills defaults for an old save and backfills stats', () => {
    const old = {
      ...defaultSave(),
      level: 6,
      daily: { '2026-12-01': { bumps: 0, hints: 0, ms: 70_000, log: [1, 1, 1, 0, 1] } },
    } as SaveData;
    const { save, seeded } = normalizeRetention(old);
    expect(seeded).toBe(true);
    expect(save.freezes).toBe(0);
    expect(save.frozenDays).toEqual([]);
    expect(save.achievements).toEqual({});
    expect(save.stats).toMatchObject({ played: 6, won: 6, shoos: 4, flawless: 1, bestTime: { '8': 70_000 } });
  });

  it('repairs garbage without throwing', () => {
    const bad = {
      ...defaultSave(),
      daily: null,
      streak: NaN,
      bestStreak: '7',
      lastDaily: 'yesterday',
      freezes: 99,
      frozenDays: ['2026-12-02', 5, 'nope'],
      achievements: { 'first-clear': '2026-12-01', bogus: 3 },
      stats: { played: -1, won: 'x', shoos: 12, bestTime: { '8': 'fast', '4': 900 } },
    } as unknown as SaveData;
    const { save, seeded } = normalizeRetention(bad);
    expect(seeded).toBe(false);
    expect(save.daily).toEqual({});
    expect(save.streak).toBe(0);
    expect(save.bestStreak).toBe(0);
    expect(save.lastDaily).toBeNull();
    expect(save.freezes).toBe(2);
    expect(save.frozenDays).toEqual(['2026-12-02']);
    expect(save.achievements).toEqual({ 'first-clear': '2026-12-01' });
    expect(save.stats).toMatchObject({ played: 0, won: 0, shoos: 12, bestTime: { '4': 900 }, archivePlays: 0 });
  });

  it('drops malformed daily entries and keeps archive flags', () => {
    const s = {
      ...defaultSave(),
      daily: { '2026-12-02': { bumps: 1, hints: 0, ms: 5, log: [1, 'x', 0], archive: true }, junk: {}, '2026-12-03': 4 },
    } as unknown as SaveData;
    expect(normalizeRetention(s).save.daily).toEqual({ '2026-12-02': { bumps: 1, hints: 0, ms: 5, log: [1, 0], archive: true } });
  });
});

describe('achievements', () => {
  const ctx = (o: Partial<AchievementContext> = {}): AchievementContext => ({
    stats: defaultStats(),
    daily: {},
    streak: 0,
    bestStreak: 0,
    bestLevel: 1,
    freezes: 0,
    frozenDays: [],
    purchases: 0,
    ...o,
  });

  it('has ~20 unique, fully described entries', () => {
    expect(ACHIEVEMENTS.length).toBeGreaterThanOrEqual(20);
    expect(new Set(ACHIEVEMENTS.map((a) => a.id)).size).toBe(ACHIEVEMENTS.length);
    for (const a of ACHIEVEMENTS) {
      const { title, hint } = achievementText(a.id);
      expect(a.icon).toBeTruthy();
      expect(title).not.toBe(`ach.${a.id}`); // falls back to the key when missing
      expect(hint).not.toBe(`ach.${a.id}.hint`);
    }
    expect(newlyUnlocked(ctx(), {})).toEqual([]);
  });

  it('unlocks from stats and skips ones already held', () => {
    const stats = { ...defaultStats(), won: 1, flawless: 1, bestCombo: 8, shoos: 1000, noHintRun: 20, bestTime: { '8': 59_000 } };
    const last = game({ level: 40 });
    const ids = newlyUnlocked(ctx({ stats, last }), { 'combo-5': '2026-12-01' }).map((a) => a.id);
    expect(ids).toEqual(
      expect.arrayContaining(['first-clear', 'flawless', 'combo-8', 'shoos-100', 'shoos-1000', 'no-hint-chapter', 'quick-paws']),
    );
    expect(ids).not.toContain('combo-5');
    expect(ids).not.toContain('shoos-10000');
  });

  it('streak, daily, saver and close-call achievements', () => {
    const daily = { '2026-12-01': { bumps: 0, hints: 0, ms: 1, log: [] } };
    const ids = newlyUnlocked(
      ctx({ daily, bestStreak: 7, frozenDays: ['2026-12-05'], last: { ...game(), bumps: 2 } }),
      {},
    ).map((a) => a.id);
    expect(ids).toEqual(expect.arrayContaining(['first-daily', 'flawless-daily', 'streak-3', 'streak-7', 'saver', 'comeback']));
    expect(ids).not.toContain('streak-30');
  });

  it('solo chapter needs a hint-free run that ends on a chapter boundary', () => {
    const stats = { ...defaultStats(), noHintRun: 20 };
    const has = (level: number, run = 20): boolean =>
      newlyUnlocked(ctx({ stats: { ...stats, noHintRun: run }, last: game({ level }) }), {}).some((a) => a.id === 'no-hint-chapter');
    expect(has(20)).toBe(true);
    expect(has(40)).toBe(true);
    expect(has(39)).toBe(false);
    expect(has(40, 19)).toBe(false);
  });

  it('new-content achievements: locks, sleepy shoos, purchases, chapters', () => {
    let s = defaultStats();
    s = recordGame(s, game({ outcome: 'quit', cleared: 2, locks: 1, wakes: 2 }));
    expect(s).toMatchObject({ locksOpened: 1, wakes: 2 });
    const ids = newlyUnlocked(ctx({ stats: s, purchases: 1, bestLevel: 21 }), {}).map((a) => a.id);
    expect(ids).toEqual(expect.arrayContaining(['lock', 'wake', 'first-buy', 'chapter-1']));
  });
});

describe('archive calendar', () => {
  const daily = {
    '2026-12-02': { bumps: 0, hints: 0, ms: 1, log: [] },
    '2026-12-04': { bumps: 2, hints: 0, ms: 1, log: [], archive: true },
  };

  it('labels done / missed / frozen / today / future', () => {
    const m = buildMonth(2026, 11, '2026-12-06', daily, ['2026-12-03']);
    expect(m.lead).toBe(2); // Dec 1 2026 is a Tuesday
    expect(m.days).toHaveLength(31);
    const st = m.days.slice(0, 8).map((d) => d.status);
    expect(st).toEqual(['missed', 'done', 'frozen', 'done', 'missed', 'today', 'future', 'future']);
    expect(m.days[1]).toMatchObject({ number: 2, stars: 3, archive: false });
    expect(m.days[3]).toMatchObject({ stars: 1, archive: true });
    expect(m.hasPrev).toBe(false);
    expect(m.hasNext).toBe(false);
  });

  it('pages between months and across the year', () => {
    expect(shiftMonth(2026, 11, 1)).toEqual({ year: 2027, month: 0 });
    expect(shiftMonth(2027, 0, -1)).toEqual({ year: 2026, month: 11 });
    const jan = buildMonth(2027, 0, '2027-02-10', {});
    expect(jan.hasPrev).toBe(true);
    expect(jan.hasNext).toBe(true);
    expect(jan.days[0]).toMatchObject({ key: '2027-01-01', number: 32, status: 'missed' });
    expect(buildMonth(2028, 1, '2028-03-01', {}).days).toHaveLength(29);
  });
});

describe('share card', () => {
  const base = { number: 12, stars: 2, bumps: 1, hints: 0, ms: 61_000, streak: 4, log: [1, 0, 1] };
  it('labels archive plays and drops the streak line', () => {
    const t = dailyShareText({ ...base, archive: true });
    expect(t.split('\n')[0]).toBe('Shoo! Daily #12 · archive ⭐⭐☆');
    expect(t).not.toContain('streak');
    expect(dailyShareText(base)).toContain('🔥 4-day streak');
  });
});

/** Lifetime stats: pure aggregation over finished games and saved daily results. */

export type PlayMode = 'endless' | 'daily' | 'archive';
export type Outcome = 'win' | 'loss' | 'quit';

/** One finished (or abandoned) game, recorded the moment the session ends. */
export interface GameResult {
  mode: PlayMode;
  outcome: Outcome;
  /** Board edge length (4..8). */
  size: number;
  ms: number;
  bumps: number;
  hints: number;
  /** Shoos sent off the board this game. */
  cleared: number;
  /** Best combo as shown to the player ("combo ×N"); 1 = no chain. */
  combo: number;
  /** Endless level that was being played. */
  level?: number;
  /** Locks opened (key shoos cleared) and sleepy shoos woken this game. */
  locks?: number;
  wakes?: number;
}

export interface StatsData {
  played: number;
  won: number;
  shoos: number;
  /** Best combo, display convention (×N). */
  bestCombo: number;
  /** Fastest win per board size, ms, keyed by size. */
  bestTime: Record<string, number>;
  /** Wins with no bumps and no hints. */
  flawless: number;
  /** Consecutive endless wins with no hint used (a hint in any endless game resets it). */
  noHintRun: number;
  bestNoHintRun: number;
  archivePlays: number;
  locksOpened: number;
  wakes: number;
}

export const defaultStats = (): StatsData => ({
  played: 0,
  won: 0,
  shoos: 0,
  bestCombo: 0,
  bestTime: {},
  flawless: 0,
  noHintRun: 0,
  bestNoHintRun: 0,
  archivePlays: 0,
  locksOpened: 0,
  wakes: 0,
});

/** Returns a new StatsData with `g` folded in. Quits only count shoos cleared. */
export function recordGame(prev: StatsData, g: GameResult): StatsData {
  const s: StatsData = { ...prev, bestTime: { ...prev.bestTime } };
  s.shoos += Math.max(0, g.cleared);
  if (g.cleared > 0) s.bestCombo = Math.max(s.bestCombo, g.combo);
  s.locksOpened += Math.max(0, g.locks ?? 0);
  s.wakes += Math.max(0, g.wakes ?? 0);
  if (g.mode === 'endless' && g.hints > 0) s.noHintRun = 0;
  if (g.outcome === 'quit') return s;

  s.played++;
  if (g.mode === 'archive') s.archivePlays++;
  if (g.outcome === 'win') {
    s.won++;
    if (g.bumps === 0 && g.hints === 0) s.flawless++;
    const k = String(g.size);
    if (g.ms > 0 && (!(k in s.bestTime) || g.ms < s.bestTime[k])) s.bestTime[k] = g.ms;
    if (g.mode === 'endless' && g.hints === 0) {
      s.noHintRun++;
      s.bestNoHintRun = Math.max(s.bestNoHintRun, s.noHintRun);
    }
  }
  return s;
}

/** Same rule the result card uses: 3 stars, minus one per bump or hint, minimum 1. */
export const dailyStars = (r: { bumps: number; hints: number }): number => Math.max(1, 3 - r.bumps - r.hints);

export interface DailyLike {
  bumps: number;
  hints: number;
  ms: number;
  log: number[];
  archive?: boolean;
}

/** Counts of dailies finished with 1, 2 and 3 stars (index = stars). */
export function starHistogram(daily: Record<string, DailyLike>): [number, number, number, number] {
  const h: [number, number, number, number] = [0, 0, 0, 0];
  for (const r of Object.values(daily)) h[dailyStars(r)]++;
  return h;
}

export interface StatsView {
  played: number;
  won: number;
  /** 0..100, rounded. */
  winRate: number;
  streak: number;
  bestStreak: number;
  shoos: number;
  bestCombo: number;
  bestTimes: { size: number; ms: number }[];
  stars: [number, number, number, number];
  dailies: number;
}

export function summarize(
  stats: StatsData,
  save: { streak: number; bestStreak: number; daily: Record<string, DailyLike> },
): StatsView {
  return {
    played: stats.played,
    won: stats.won,
    winRate: stats.played ? Math.round((stats.won / stats.played) * 100) : 0,
    streak: save.streak,
    bestStreak: save.bestStreak,
    shoos: stats.shoos,
    bestCombo: stats.bestCombo,
    bestTimes: Object.entries(stats.bestTime)
      .map(([size, ms]) => ({ size: Number(size), ms }))
      .sort((a, b) => a.size - b.size),
    stars: starHistogram(save.daily),
    dailies: Object.keys(save.daily).length,
  };
}

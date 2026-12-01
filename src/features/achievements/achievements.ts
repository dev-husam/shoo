import { CHAPTER_SIZE, completesChapter } from '../progression/economy';
import { dailyStars, type DailyLike, type GameResult, type StatsData } from '../stats/stats';

/** Everything an achievement may look at. Pure data, no DOM. */
export interface AchievementContext {
  stats: StatsData;
  daily: Record<string, DailyLike>;
  streak: number;
  bestStreak: number;
  bestLevel: number;
  freezes: number;
  frozenDays: string[];
  /** Cosmetics bought with coins (progression.owned). */
  purchases: number;
  /** The game that just ended, if evaluation follows a game. */
  last?: GameResult;
}

export interface Achievement {
  id: string;
  icon: string;
  title: string;
  /** How to earn it — shown on locked tiles too. */
  hint: string;
  test: (c: AchievementContext) => boolean;
}

const dailies = (c: AchievementContext): DailyLike[] => Object.values(c.daily);
const won = (c: AchievementContext): boolean => c.last?.outcome === 'win';
const totalStars = (c: AchievementContext): number => dailies(c).reduce((n, r) => n + dailyStars(r), 0);

/** Declarative list: order here is the order of the grid. */
export const ACHIEVEMENTS: readonly Achievement[] = [
  { id: 'first-clear', icon: '🐣', title: 'First shoo-off', hint: 'Clear any board.', test: (c) => c.stats.won >= 1 },
  {
    id: 'flawless',
    icon: '✨',
    title: 'Not a bump',
    hint: 'Clear a board with no bumps and no hints.',
    test: (c) => c.stats.flawless >= 1,
  },
  { id: 'first-daily', icon: '📅', title: 'Daily habit', hint: 'Finish a Daily puzzle.', test: (c) => dailies(c).length >= 1 },
  {
    id: 'flawless-daily',
    icon: '🌟',
    title: 'Flawless daily',
    hint: 'Earn 3 stars on a Daily.',
    test: (c) => dailies(c).some((r) => dailyStars(r) === 3),
  },
  { id: 'streak-3', icon: '🔥', title: 'Warming up', hint: 'Reach a 3-day streak.', test: (c) => c.bestStreak >= 3 },
  { id: 'streak-7', icon: '🗓️', title: 'Week of shoos', hint: 'Reach a 7-day streak.', test: (c) => c.bestStreak >= 7 },
  { id: 'streak-30', icon: '🌙', title: 'Monthly regular', hint: 'Reach a 30-day streak.', test: (c) => c.bestStreak >= 30 },
  { id: 'streak-100', icon: '💯', title: 'Hundred-day hero', hint: 'Reach a 100-day streak.', test: (c) => c.bestStreak >= 100 },
  {
    id: 'saver',
    icon: '❄️',
    title: 'Saved by the snow',
    hint: 'Let a streak saver cover a missed day.',
    test: (c) => c.frozenDays.length >= 1,
  },
  { id: 'combo-5', icon: '💨', title: 'Zip zip zip', hint: 'Chain a combo ×5.', test: (c) => c.stats.bestCombo >= 5 },
  { id: 'combo-8', icon: '🌪️', title: 'Shoo storm', hint: 'Chain a combo ×8.', test: (c) => c.stats.bestCombo >= 8 },
  { id: 'shoos-100', icon: '🧹', title: 'Tidy-upper', hint: 'Clear 100 shoos in total.', test: (c) => c.stats.shoos >= 100 },
  { id: 'shoos-1000', icon: '🏆', title: 'Clean sweep', hint: 'Clear 1,000 shoos in total.', test: (c) => c.stats.shoos >= 1000 },
  {
    id: 'shoos-10000',
    icon: '👑',
    title: 'Shoo whisperer',
    hint: 'Clear 10,000 shoos in total.',
    test: (c) => c.stats.shoos >= 10000,
  },
  { id: 'level-10', icon: '🪜', title: 'Getting the hang', hint: 'Reach level 10.', test: (c) => c.bestLevel >= 10 },
  { id: 'level-50', icon: '🏔️', title: 'Big boards', hint: 'Reach level 50.', test: (c) => c.bestLevel >= 50 },
  {
    id: 'no-hint-chapter',
    icon: '🧠',
    title: 'Solo chapter',
    hint: `Clear a whole chapter (${CHAPTER_SIZE} levels) without a hint.`,
    test: (c) =>
      won(c) && c.last?.mode === 'endless' && completesChapter(c.last.level ?? 0) && c.stats.noHintRun >= CHAPTER_SIZE,
  },
  {
    id: 'chapter-1',
    icon: '🗺️',
    title: 'Chapter one',
    hint: 'Finish your first chapter.',
    test: (c) => c.bestLevel > CHAPTER_SIZE,
  },
  { id: 'lock', icon: '🔑', title: 'Open sesame', hint: 'Open a lock by clearing its key.', test: (c) => c.stats.locksOpened >= 1 },
  { id: 'wake', icon: '😴', title: 'Rise and shine', hint: 'Wake a sleepy shoo.', test: (c) => c.stats.wakes >= 1 },
  { id: 'first-buy', icon: '🛍️', title: 'New look', hint: 'Buy a shoo skin or board with coins.', test: (c) => c.purchases >= 1 },
  {
    id: 'quick-paws',
    icon: '⚡',
    title: 'Quick paws',
    hint: 'Clear an 8×8 board in under a minute.',
    test: (c) => (c.stats.bestTime['8'] ?? Infinity) < 60_000,
  },
  {
    id: 'comeback',
    icon: '🩹',
    title: 'Close call',
    hint: 'Clear a level with just one heart left.',
    test: (c) => won(c) && c.last?.mode === 'endless' && (c.last?.bumps ?? 0) >= 2,
  },
  {
    id: 'archive',
    icon: '🕰️',
    title: 'Time traveller',
    hint: 'Play a past Daily from the archive.',
    test: (c) => c.stats.archivePlays >= 1,
  },
  { id: 'dailies-30', icon: '📚', title: 'Collector', hint: 'Finish 30 Daily puzzles.', test: (c) => dailies(c).length >= 30 },
  { id: 'stars-50', icon: '🌠', title: 'Stargazer', hint: 'Collect 50 Daily stars.', test: (c) => totalStars(c) >= 50 },
];

/** Ids that pass now but are not yet in `unlocked`. Does not mutate. */
export function newlyUnlocked(ctx: AchievementContext, unlocked: Record<string, string>): Achievement[] {
  return ACHIEVEMENTS.filter((a) => !(a.id in unlocked) && a.test(ctx));
}

export function byId(id: string): Achievement | undefined {
  return ACHIEVEMENTS.find((a) => a.id === id);
}

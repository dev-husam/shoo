import { tKey } from '../../i18n';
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
  /** Also the i18n key: title `ach.<id>`, how-to-earn `ach.<id>.hint` (see achievementText). */
  id: string;
  icon: string;
  test: (c: AchievementContext) => boolean;
}

const dailies = (c: AchievementContext): DailyLike[] => Object.values(c.daily);
const won = (c: AchievementContext): boolean => c.last?.outcome === 'win';
const totalStars = (c: AchievementContext): number => dailies(c).reduce((n, r) => n + dailyStars(r), 0);

/** Declarative list: order here is the order of the grid. */
export const ACHIEVEMENTS: readonly Achievement[] = [
  { id: 'first-clear', icon: '🐣', test: (c) => c.stats.won >= 1 },
  {
    id: 'flawless',
    icon: '✨',
    test: (c) => c.stats.flawless >= 1,
  },
  { id: 'first-daily', icon: '📅', test: (c) => dailies(c).length >= 1 },
  {
    id: 'flawless-daily',
    icon: '🌟',
    test: (c) => dailies(c).some((r) => dailyStars(r) === 3),
  },
  { id: 'streak-3', icon: '🔥', test: (c) => c.bestStreak >= 3 },
  { id: 'streak-7', icon: '🗓️', test: (c) => c.bestStreak >= 7 },
  { id: 'streak-30', icon: '🌙', test: (c) => c.bestStreak >= 30 },
  { id: 'streak-100', icon: '💯', test: (c) => c.bestStreak >= 100 },
  {
    id: 'saver',
    icon: '❄️',
    test: (c) => c.frozenDays.length >= 1,
  },
  { id: 'combo-5', icon: '💨', test: (c) => c.stats.bestCombo >= 5 },
  { id: 'combo-8', icon: '🌪️', test: (c) => c.stats.bestCombo >= 8 },
  { id: 'shoos-100', icon: '🧹', test: (c) => c.stats.shoos >= 100 },
  { id: 'shoos-1000', icon: '🏆', test: (c) => c.stats.shoos >= 1000 },
  {
    id: 'shoos-10000',
    icon: '👑',
    test: (c) => c.stats.shoos >= 10000,
  },
  { id: 'level-10', icon: '🪜', test: (c) => c.bestLevel >= 10 },
  { id: 'level-50', icon: '🏔️', test: (c) => c.bestLevel >= 50 },
  {
    id: 'no-hint-chapter',
    icon: '🧠',
    test: (c) =>
      won(c) && c.last?.mode === 'endless' && completesChapter(c.last.level ?? 0) && c.stats.noHintRun >= CHAPTER_SIZE,
  },
  {
    id: 'chapter-1',
    icon: '🗺️',
    test: (c) => c.bestLevel > CHAPTER_SIZE,
  },
  { id: 'lock', icon: '🔑', test: (c) => c.stats.locksOpened >= 1 },
  { id: 'wake', icon: '😴', test: (c) => c.stats.wakes >= 1 },
  { id: 'first-buy', icon: '🛍️', test: (c) => c.purchases >= 1 },
  {
    id: 'quick-paws',
    icon: '⚡',
    test: (c) => (c.stats.bestTime['8'] ?? Infinity) < 60_000,
  },
  {
    id: 'comeback',
    icon: '🩹',
    test: (c) => won(c) && c.last?.mode === 'endless' && (c.last?.bumps ?? 0) >= 2,
  },
  {
    id: 'archive',
    icon: '🕰️',
    test: (c) => c.stats.archivePlays >= 1,
  },
  { id: 'dailies-30', icon: '📚', test: (c) => dailies(c).length >= 30 },
  { id: 'stars-50', icon: '🌠', test: (c) => totalStars(c) >= 50 },
];

/** Numbers some hints interpolate as `{n}` (formatted per locale). */
const HINT_N: Record<string, number> = { 'no-hint-chapter': CHAPTER_SIZE, 'shoos-1000': 1000, 'shoos-10000': 10000 };

/** Translated title and how-to-earn line (shown on locked tiles too). Catalogue keys: `ach.<id>`, `ach.<id>.hint`. */
export function achievementText(id: string): { title: string; hint: string } {
  return { title: tKey(`ach.${id}`), hint: tKey(`ach.${id}.hint`, { n: HINT_N[id] ?? 0 }) };
}

/** Ids that pass now but are not yet in `unlocked`. Does not mutate. */
export function newlyUnlocked(ctx: AchievementContext, unlocked: Record<string, string>): Achievement[] {
  return ACHIEVEMENTS.filter((a) => !(a.id in unlocked) && a.test(ctx));
}

export function byId(id: string): Achievement | undefined {
  return ACHIEVEMENTS.find((a) => a.id === id);
}

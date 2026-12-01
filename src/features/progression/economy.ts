/**
 * Meta-progression: coins, the cosmetic catalog, chapters and the wallet.
 * Pure logic — no DOM, no canvas — so it runs under vitest in node.
 */

// ---------- Save shape ----------

/** Stored under `SaveData.progression` (optional; every field has a default). */
export interface ProgressionSave {
  coins?: number;
  /** Owned catalog ids, e.g. "skin:specs", "theme:night". Free items are implicit. */
  owned?: string[];
  /** Equipped skin id (default "classic"). */
  skin?: string;
  /** Equipped board theme id (default "cream"). */
  theme?: string;
}

export interface HasProgression {
  progression?: ProgressionSave;
}

// ---------- Coins ----------

/** Tunables — the PR's coin-economy table is generated from these. */
export const COINS = {
  /** Flat amount for any clear. */
  base: 4,
  /** Per star (1–3). */
  perStar: 2,
  /** Per combo step (Session.bestCombo, 0-based), capped. */
  perCombo: 1,
  comboCap: 4,
  /** Extra for finishing the Daily. */
  daily: 15,
  /** Extra for finishing the last level of a chapter. */
  chapter: 30,
} as const;

export interface WinInfo {
  stars: number;
  /** Session.bestCombo (0 = no combo). */
  bestCombo: number;
  daily?: boolean;
  /** True when this clear finished a chapter. */
  chapterDone?: boolean;
}

export interface CoinAward {
  stars: number;
  combo: number;
  daily: number;
  chapter: number;
  total: number;
}

export function coinsForWin(w: WinInfo): CoinAward {
  const st = Math.max(1, Math.min(3, Math.round(w.stars)));
  const stars = COINS.base + COINS.perStar * st;
  const combo = COINS.perCombo * Math.max(0, Math.min(COINS.comboCap, Math.floor(w.bestCombo)));
  const daily = w.daily ? COINS.daily : 0;
  const chapter = w.chapterDone ? COINS.chapter : 0;
  return { stars, combo, daily, chapter, total: stars + combo + daily + chapter };
}

// ---------- Catalog ----------

export type ItemKind = 'skin' | 'theme';

export interface CatalogItem {
  kind: ItemKind;
  id: string;
  name: string;
  price: number;
}

/** Skins in unlock order. Visuals live in src/features/cosmetics/skins.ts. */
export const SKINS: readonly CatalogItem[] = [
  { kind: 'skin', id: 'classic', name: 'Classic', price: 0 },
  { kind: 'skin', id: 'blush', name: 'Blush', price: 45 },
  { kind: 'skin', id: 'googly', name: 'Googly', price: 55 },
  { kind: 'skin', id: 'specs', name: 'Specs', price: 70 },
  { kind: 'skin', id: 'dotty', name: 'Dotty', price: 85 },
  { kind: 'skin', id: 'bow', name: 'Bow', price: 110 },
  { kind: 'skin', id: 'sprout', name: 'Sprout', price: 130 },
  { kind: 'skin', id: 'stripey', name: 'Stripey', price: 160 },
  { kind: 'skin', id: 'zoomy', name: 'Zoomy', price: 190 },
  { kind: 'skin', id: 'crown', name: 'Crown', price: 260 },
];

/** Board themes in unlock order. Tokens live in src/features/cosmetics/boardThemes.ts. */
export const THEMES: readonly CatalogItem[] = [
  { kind: 'theme', id: 'cream', name: 'Cream', price: 0 },
  { kind: 'theme', id: 'mint', name: 'Mint Garden', price: 60 },
  { kind: 'theme', id: 'sunset', name: 'Sunset', price: 100 },
  { kind: 'theme', id: 'night', name: 'Night', price: 140 },
  { kind: 'theme', id: 'seaside', name: 'Seaside', price: 210 },
];

export const DEFAULT_SKIN = 'classic';
export const DEFAULT_THEME = 'cream';

export function catalog(kind: ItemKind): readonly CatalogItem[] {
  return kind === 'skin' ? SKINS : THEMES;
}

export function findItem(kind: ItemKind, id: string | undefined): CatalogItem | undefined {
  return catalog(kind).find((i) => i.id === id);
}

const key = (kind: ItemKind, id: string): string => `${kind}:${id}`;

// ---------- Wallet ----------

function prog(save: HasProgression): ProgressionSave {
  return (save.progression ??= {});
}

export function coinsOf(save: HasProgression): number {
  return save.progression?.coins ?? 0;
}

export function addCoins(save: HasProgression, n: number): number {
  const p = prog(save);
  p.coins = Math.max(0, (p.coins ?? 0) + Math.floor(n));
  return p.coins;
}

export function owns(save: HasProgression, kind: ItemKind, id: string): boolean {
  const item = findItem(kind, id);
  if (!item) return false;
  return item.price === 0 || (save.progression?.owned ?? []).includes(key(kind, id));
}

export function equipped(save: HasProgression, kind: ItemKind): string {
  const id = kind === 'skin' ? save.progression?.skin : save.progression?.theme;
  // Fall back if the save names an unknown or unowned item (e.g. from a future version).
  if (id && owns(save, kind, id)) return id;
  return kind === 'skin' ? DEFAULT_SKIN : DEFAULT_THEME;
}

export type BuyResult = 'bought' | 'owned' | 'short' | 'unknown';

export function buy(save: HasProgression, kind: ItemKind, id: string): BuyResult {
  const item = findItem(kind, id);
  if (!item) return 'unknown';
  if (owns(save, kind, id)) return 'owned';
  if (coinsOf(save) < item.price) return 'short';
  const p = prog(save);
  p.coins = coinsOf(save) - item.price;
  p.owned = [...(p.owned ?? []), key(kind, id)];
  return 'bought';
}

export function equip(save: HasProgression, kind: ItemKind, id: string): boolean {
  if (!owns(save, kind, id)) return false;
  const p = prog(save);
  if (kind === 'skin') p.skin = id;
  else p.theme = id;
  return true;
}

export function ownedCount(save: HasProgression): { owned: number; total: number } {
  const all = [...SKINS, ...THEMES];
  return { owned: all.filter((i) => owns(save, i.kind, i.id)).length, total: all.length };
}

// ---------- Chapters ----------

export const CHAPTER_SIZE = 20;
/** English reference names (dev/tests). The UI shows chapterTitle() from the i18n catalogue. */
export const CHAPTER_NAMES = ['Meadow', 'Harbour', 'Orchard', 'Canyon', 'Lagoon', 'Tundra', 'Bazaar', 'Summit', 'Grove', 'Comet'] as const;

export interface Chapter {
  /** 0-based chapter index. */
  index: number;
  name: string;
  /** First and last level (inclusive). */
  first: number;
  last: number;
  /** 1-based position of `level` within the chapter. */
  pos: number;
}

const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

export function chapterName(index: number): string {
  const base = CHAPTER_NAMES[index % CHAPTER_NAMES.length];
  const lap = Math.floor(index / CHAPTER_NAMES.length) + 1;
  return lap === 1 ? base : `${base} ${ROMAN[lap] ?? lap}`;
}

export function chapterOf(level: number): Chapter {
  const l = Math.max(1, Math.floor(level));
  const index = Math.floor((l - 1) / CHAPTER_SIZE);
  const first = index * CHAPTER_SIZE + 1;
  return { index, name: chapterName(index), first, last: first + CHAPTER_SIZE - 1, pos: l - first + 1 };
}

/** True when clearing `level` finishes its chapter. */
export function completesChapter(level: number): boolean {
  return level >= 1 && level % CHAPTER_SIZE === 0;
}

// ---------- Balance model (used by tests and the PR table) ----------

export interface Unlock {
  item: CatalogItem;
  /** Endless level whose clear made the item affordable. */
  level: number;
  /** Levels since the previous unlock. */
  gap: number;
}

/**
 * Simulates a typical endless player who alternates 2★/3★ clears with a small combo
 * and buys the cheapest locked item as soon as they can afford it.
 */
export function unlockSchedule(opts: { stars?: (level: number) => number; combo?: number; maxLevels?: number } = {}): Unlock[] {
  const stars = opts.stars ?? ((l: number) => (l % 2 ? 2 : 3));
  const combo = opts.combo ?? 1;
  const maxLevels = opts.maxLevels ?? 1000;
  const queue = [...SKINS, ...THEMES].filter((i) => i.price > 0).sort((a, b) => a.price - b.price);
  const out: Unlock[] = [];
  let coins = 0;
  let prev = 0;
  for (let level = 1; level <= maxLevels && queue.length; level++) {
    coins += coinsForWin({ stars: stars(level), bestCombo: combo, chapterDone: completesChapter(level) }).total;
    while (queue.length && coins >= queue[0].price) {
      const item = queue.shift()!;
      coins -= item.price;
      out.push({ item, level, gap: level - prev });
      prev = level;
    }
  }
  return out;
}

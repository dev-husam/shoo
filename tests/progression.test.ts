import { describe, expect, it } from 'vitest';
import {
  CHAPTER_SIZE,
  COINS,
  SKINS,
  THEMES,
  addCoins,
  buy,
  chapterOf,
  coinsForWin,
  coinsOf,
  completesChapter,
  equip,
  equipped,
  ownedCount,
  owns,
  unlockSchedule,
  type HasProgression,
} from '../src/features/progression/economy';

describe('coinsForWin', () => {
  it('pays base + per-star', () => {
    expect(coinsForWin({ stars: 1, bestCombo: 0 }).total).toBe(COINS.base + COINS.perStar);
    expect(coinsForWin({ stars: 3, bestCombo: 0 }).total).toBe(COINS.base + 3 * COINS.perStar);
  });

  it('adds a capped combo bonus', () => {
    expect(coinsForWin({ stars: 3, bestCombo: 2 }).combo).toBe(2 * COINS.perCombo);
    expect(coinsForWin({ stars: 3, bestCombo: 99 }).combo).toBe(COINS.comboCap * COINS.perCombo);
  });

  it('adds Daily and chapter bonuses, and the total is the sum of parts', () => {
    const a = coinsForWin({ stars: 2, bestCombo: 1, daily: true, chapterDone: true });
    expect(a.daily).toBe(COINS.daily);
    expect(a.chapter).toBe(COINS.chapter);
    expect(a.total).toBe(a.stars + a.combo + a.daily + a.chapter);
  });

  it('clamps nonsense star counts', () => {
    expect(coinsForWin({ stars: 0, bestCombo: -3 }).total).toBe(COINS.base + COINS.perStar);
    expect(coinsForWin({ stars: 9, bestCombo: 0 }).stars).toBe(COINS.base + 3 * COINS.perStar);
  });
});

describe('wallet', () => {
  it('starts empty with free items owned and equipped', () => {
    const s: HasProgression = {};
    expect(coinsOf(s)).toBe(0);
    expect(owns(s, 'skin', 'classic')).toBe(true);
    expect(owns(s, 'theme', 'cream')).toBe(true);
    expect(owns(s, 'skin', 'specs')).toBe(false);
    expect(equipped(s, 'skin')).toBe('classic');
    expect(equipped(s, 'theme')).toBe('cream');
  });

  it('buys only when affordable, deducts once, then equips', () => {
    const s: HasProgression = {};
    expect(buy(s, 'skin', 'specs')).toBe('short');
    addCoins(s, 100);
    expect(equip(s, 'skin', 'specs')).toBe(false);
    expect(buy(s, 'skin', 'specs')).toBe('bought');
    expect(coinsOf(s)).toBe(100 - SKINS.find((i) => i.id === 'specs')!.price);
    expect(buy(s, 'skin', 'specs')).toBe('owned');
    expect(coinsOf(s)).toBe(100 - SKINS.find((i) => i.id === 'specs')!.price);
    expect(equip(s, 'skin', 'specs')).toBe(true);
    expect(equipped(s, 'skin')).toBe('specs');
    expect(buy(s, 'skin', 'nope')).toBe('unknown');
  });

  it('falls back to defaults for unknown or unowned equipped ids', () => {
    expect(equipped({ progression: { skin: 'ghost', theme: 'night' } }, 'skin')).toBe('classic');
    expect(equipped({ progression: { theme: 'night' } }, 'theme')).toBe('cream');
  });

  it('never goes negative and counts the collection', () => {
    const s: HasProgression = {};
    addCoins(s, -50);
    expect(coinsOf(s)).toBe(0);
    expect(ownedCount(s)).toEqual({ owned: 2, total: SKINS.length + THEMES.length });
  });
});

describe('catalog', () => {
  it('has at least 8 skins and 4 themes with unique ids and one free default each', () => {
    expect(SKINS.length).toBeGreaterThanOrEqual(8);
    expect(THEMES.length).toBeGreaterThanOrEqual(4);
    for (const list of [SKINS, THEMES]) {
      expect(new Set(list.map((i) => i.id)).size).toBe(list.length);
      expect(list.filter((i) => i.price === 0)).toHaveLength(1);
    }
  });
});

describe('chapters', () => {
  it('groups levels into chapters of 20', () => {
    expect(chapterOf(1)).toMatchObject({ index: 0, name: 'Meadow', first: 1, last: 20, pos: 1 });
    expect(chapterOf(20)).toMatchObject({ index: 0, pos: 20 });
    expect(chapterOf(21)).toMatchObject({ index: 1, name: 'Harbour', pos: 1 });
    expect(completesChapter(CHAPTER_SIZE)).toBe(true);
    expect(completesChapter(CHAPTER_SIZE + 1)).toBe(false);
    expect(completesChapter(0)).toBe(false);
  });

  it('keeps naming chapters after the list runs out', () => {
    expect(chapterOf(10 * CHAPTER_SIZE + 1).name).toBe('Meadow II');
    expect(chapterOf(21 * CHAPTER_SIZE).name).toMatch(/ III$/);
  });
});

describe('balance', () => {
  const sched = unlockSchedule();

  it('a typical player can unlock everything', () => {
    expect(sched).toHaveLength(SKINS.length + THEMES.length - 2);
  });

  it('unlocks something new every 4–6 levels early on', () => {
    for (const u of sched.slice(0, 4)) {
      expect(u.gap).toBeGreaterThanOrEqual(4);
      expect(u.gap).toBeLessThanOrEqual(6);
    }
  });

  it('slows down later', () => {
    const avg = (xs: { gap: number }[]): number => xs.reduce((a, u) => a + u.gap, 0) / xs.length;
    expect(avg(sched.slice(-4))).toBeGreaterThan(avg(sched.slice(0, 4)) * 2);
  });

  it('prints the economy table', () => {
    if (!process.env.ECONOMY_TABLE) return;
    const rows = sched.map((u) => `| ${u.item.kind} | ${u.item.name} | ${u.item.price} | ${u.level} | ${u.gap} |`);
    console.log(['| Kind | Item | Price 🪙 | Affordable after level | Levels since last |', '|---|---|---|---|---|', ...rows].join('\n'));
  });
});

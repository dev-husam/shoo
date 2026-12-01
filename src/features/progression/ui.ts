import { fmtNum, t, tKey, tn } from '../../i18n';
import type { Renderer } from '../../render/renderer';
import { $ } from '../../ui/dom';
import { applyChrome, boardTheme } from '../cosmetics/boardThemes';
import { skinPainter } from '../cosmetics/skins';
import {
  addCoins,
  chapterOf,
  coinsForWin,
  coinsOf,
  equipped,
  ownedCount,
  CHAPTER_NAMES,
  type CoinAward,
  type HasProgression,
  type ItemKind,
  type WinInfo,
} from './economy';

/** DOM glue for coins and chapters; keeps src/app/game.ts edits to one-liners. */

const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

/** Localized chapter name; laps after the tenth chapter get a Roman numeral ("Meadow II"). */
export function chapterTitle(index: number): string {
  const name = tKey(`chapter.${index % CHAPTER_NAMES.length}`);
  const lap = Math.floor(index / CHAPTER_NAMES.length) + 1;
  return lap === 1 ? name : t('chapter.lap', { name, lap: ROMAN[lap] ?? String(lap) });
}

/** Localized name of a skin or board theme. */
export function itemName(kind: ItemKind, id: string): string {
  return tKey(`item.${kind}.${id}`);
}

/** Applies the equipped skin + board theme to a renderer and the page chrome. */
export function applyCosmetics(save: HasProgression, ...renderers: Renderer[]): void {
  const theme = equipped(save, 'theme');
  const t = boardTheme(theme);
  const skin = skinPainter(equipped(save, 'skin'));
  for (const r of renderers) {
    r.setTheme(t);
    r.setSkin(skin);
  }
  applyChrome(theme);
}

/** Credits the coins for a win and returns the breakdown. */
export function awardWin(save: HasProgression, w: WinInfo): CoinAward {
  const a = coinsForWin(w);
  addCoins(save, a.total);
  return a;
}

/** Coin pill, collection count and chapter on the home screen. */
export function renderHomeProgress(save: HasProgression & { level: number }): void {
  const c = coinsOf(save);
  const pill = $('home-coins');
  pill.textContent = `🪙 ${fmtNum(c)}`;
  pill.setAttribute('aria-label', tn('coins', c));
  const { owned, total } = ownedCount(save);
  $('collection-sub').textContent = t('home.collected', { owned, total });
  $('btn-collection').setAttribute('aria-label', t('home.collectionAria', { owned, total, coins: tn('coins', c) }));
  $('play-sub').textContent = t('level.chapter', { n: save.level, chapter: chapterTitle(chapterOf(save.level).index) });
}

/** Shows "+12 🪙" in the result card; celebrates when `clearedLevel` finished a chapter. */
export function showAward(save: HasProgression, a: CoinAward, clearedLevel?: number): void {
  const parts = [t('award.stars', { n: a.stars })];
  if (a.combo) parts.push(t('award.combo', { n: a.combo }));
  if (a.daily) parts.push(t('award.daily', { n: a.daily }));
  if (a.chapter) parts.push(t('award.chapter', { n: a.chapter }));
  const el = $('result-coins');
  const strong = document.createElement('strong');
  strong.textContent = `+${fmtNum(a.total)} 🪙`;
  strong.dir = 'ltr'; // keep "+10" from flipping to "10+" in right-to-left languages
  const span = document.createElement('span');
  span.textContent = t('award.purse', { parts: parts.join(t('sep')), coins: fmtNum(coinsOf(save)) });
  el.replaceChildren(strong, span);
  el.setAttribute('aria-label', tn('award.aria', a.total, { total: tn('coins', coinsOf(save)) }));
  el.hidden = false;

  if (a.chapter && clearedLevel) {
    const done = chapterOf(clearedLevel);
    const next = chapterOf(clearedLevel + 1);
    $('result-title').textContent = t('chapter.cleared', { name: chapterTitle(done.index) });
    $('result-body').textContent = t('chapter.complete', { n: done.index + 1, next: chapterTitle(next.index) });
    confetti(true);
  }
}

export function hideAward(): void {
  $('result-coins').hidden = true;
  confetti(false);
}

const CONFETTI = ['#FF6B57', '#FFB627', '#2EC4A6', '#4D9DE0', '#9B6BFF'];

function confetti(on: boolean): void {
  const box = $('confetti');
  box.hidden = !on;
  if (!on) {
    box.replaceChildren();
    return;
  }
  box.replaceChildren(
    ...Array.from({ length: 18 }, (_, i) => {
      const b = document.createElement('i');
      b.style.left = `${(i * 37) % 100}%`;
      b.style.background = CONFETTI[i % CONFETTI.length];
      b.style.animationDelay = `${(i % 6) * 0.08}s`;
      b.style.setProperty('--drift', `${((i * 53) % 60) - 30}px`);
      return b;
    }),
  );
}

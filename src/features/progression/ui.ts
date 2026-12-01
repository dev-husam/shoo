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
  type CoinAward,
  type HasProgression,
  type WinInfo,
} from './economy';

/** DOM glue for coins and chapters; keeps src/app/game.ts edits to one-liners. */

const fmt = (n: number): string => n.toLocaleString();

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
  pill.textContent = `🪙 ${fmt(c)}`;
  pill.setAttribute('aria-label', `${c} coins`);
  const { owned, total } = ownedCount(save);
  $('collection-sub').textContent = `${owned} / ${total} collected`;
  $('btn-collection').setAttribute('aria-label', `Collection: ${owned} of ${total} collected, ${c} coins`);
  $('play-sub').textContent = `Level ${save.level} · ${chapterOf(save.level).name}`;
}

/** Prefix for the HUD subtitle in endless mode, e.g. "Meadow · ". */
export function hudPrefix(level: number): string {
  return `${chapterOf(level).name} · `;
}

/** Shows "+12 🪙" in the result card; celebrates when `clearedLevel` finished a chapter. */
export function showAward(save: HasProgression, a: CoinAward, clearedLevel?: number): void {
  const parts = [`${a.stars} for stars`];
  if (a.combo) parts.push(`${a.combo} combo`);
  if (a.daily) parts.push(`${a.daily} Daily`);
  if (a.chapter) parts.push(`${a.chapter} chapter`);
  const el = $('result-coins');
  el.innerHTML = `<strong>+${a.total} 🪙</strong><span>${parts.join(' · ')} — ${fmt(coinsOf(save))} in your purse</span>`;
  el.setAttribute('aria-label', `Plus ${a.total} coins. ${coinsOf(save)} coins total.`);
  el.hidden = false;

  if (a.chapter && clearedLevel) {
    const done = chapterOf(clearedLevel);
    const next = chapterOf(clearedLevel + 1);
    $('result-title').textContent = `${done.name} cleared!`;
    $('result-body').textContent = `Chapter ${done.index + 1} complete 🎉\nNext stop: ${next.name}.`;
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

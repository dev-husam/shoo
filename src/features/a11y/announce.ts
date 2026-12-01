import type { Piece } from '../../core/types';

/** Screen-reader names for the five piece colours and four directions. */
export const COLOR_NAMES = ['Coral', 'Mango', 'Mint', 'Sky', 'Grape'];
export const DIR_NAMES = ['up', 'right', 'down', 'left'];

export const shooName = (p: Piece): string => `${COLOR_NAMES[p.color] ?? 'Shoo'} shoo`;

export function describePiece(p: Piece): string {
  return `${shooName(p)} facing ${DIR_NAMES[p.dir]}`;
}

let el: HTMLElement | null = null;
let pending = 0;

/** Polite aria-live announcer. Repeated identical messages are still read out. */
export function announce(text: string): void {
  el ??= document.getElementById('announcer');
  if (!el) return;
  const target = el;
  clearTimeout(pending);
  target.textContent = '';
  pending = window.setTimeout(() => (target.textContent = text), 40);
}

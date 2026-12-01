import type { Piece } from '../../core/types';

/** Screen-reader names for the five piece colours and four directions. */
export const COLOR_NAMES = ['Coral', 'Mango', 'Mint', 'Sky', 'Grape'];
export const DIR_NAMES = ['up', 'right', 'down', 'left'];

const KIND_WORD: Record<string, string> = { sleepy: 'sleepy ', lock: 'locked ', key: 'key ' };

/** "Coral shoo", "Mint key shoo", "sleepy Sky shoo", "stone". */
export function shooName(p: Piece): string {
  if (p.kind === 'stone') return 'stone';
  const kind = p.kind ? KIND_WORD[p.kind] ?? '' : '';
  const color = COLOR_NAMES[p.color] ?? 'Shoo';
  return p.kind === 'key' ? `${color} key shoo` : `${kind}${color} shoo`;
}

export function describePiece(p: Piece): string {
  return p.kind === 'stone' ? 'a stone' : `${shooName(p)} facing ${DIR_NAMES[p.dir]}`;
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

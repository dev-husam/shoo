import type { Piece } from '../../core/types';
import { t } from '../../i18n';

const COLORS = ['color.0', 'color.1', 'color.2', 'color.3', 'color.4'] as const;
const DIRS = ['dir.0', 'dir.1', 'dir.2', 'dir.3'] as const;

/**
 * "Coral shoo", "Mint key shoo", "sleepy Sky shoo", "stone". One whole-phrase template per
 * kind, so each language can order adjectives and agree gender its own way.
 */
export function shooName(p: Piece): string {
  if (p.kind === 'stone') return t('shoo.stone');
  const color = t(COLORS[p.color] ?? COLORS[0]);
  const tpl = p.kind === 'sleepy' ? 'shoo.sleepy' : p.kind === 'lock' ? 'shoo.lock' : p.kind === 'key' ? 'shoo.key' : 'shoo.plain';
  return t(tpl, { color });
}

export function describePiece(p: Piece): string {
  return p.kind === 'stone' ? t('piece.stone') : t('piece.facing', { shoo: shooName(p), dir: t(DIRS[p.dir] ?? DIRS[0]) });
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

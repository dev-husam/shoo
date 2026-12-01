import type { Board } from '../core/types';

/** Mechanics that get a one-time coach tip, in the order they're introduced. */
export type Mechanic = 'sleepy' | 'stone' | 'lock';

// Tip text lives in the i18n catalogue as `coach.<mechanic>`.

/** The earliest-introduced mechanic on this board the player hasn't been coached on yet. */
export function pickCoachTip(board: Board, seen: readonly string[]): Mechanic | null {
  for (const m of ['sleepy', 'stone', 'lock'] as const) {
    if (!seen.includes(m) && board.pieces.some((p) => p.kind === m)) return m;
  }
  return null;
}

import type { Board } from '../core/types';

/** Mechanics that get a one-time coach tip, in the order they're introduced. */
export type Mechanic = 'sleepy' | 'stone' | 'lock';

export const COACH_TIPS: Record<Mechanic, string> = {
  sleepy: '💤 Sleepy shoo! Tap once to wake it,<br />then again to shoo it.',
  stone: 'Stones never budge.<br />Shoo everyone else around them!',
  lock: '🔒 Locked shoo! Send its matching<br />🔑 key off the board first.',
};

/** The earliest-introduced mechanic on this board the player hasn't been coached on yet. */
export function pickCoachTip(board: Board, seen: readonly string[]): Mechanic | null {
  for (const m of ['sleepy', 'stone', 'lock'] as const) {
    if (!seen.includes(m) && board.pieces.some((p) => p.kind === m)) return m;
  }
  return null;
}

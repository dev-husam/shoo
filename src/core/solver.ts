import { buildGrid, canLeave, isShoo, removePiece } from './rules';
import type { Board } from './types';

export interface Analysis {
  solvable: boolean;
  /** Number of "waves": rounds of removing every currently-free piece. Higher = deeper dependency chains. */
  depth: number;
  /** Pieces free at the very start. Fewer = harder to read. */
  freeAtStart: number;
}

/**
 * Independent solver used to verify generated boards.
 * Removing a free piece never blocks another (and only ever unlocks locks), so greedy wave
 * removal is complete: if waves stall with shoos left, the board is unsolvable.
 * Stones stay put forever and are not part of the win condition. Sleepy shoos only cost
 * an extra tap, so they don't affect solvability.
 */
export function analyze(board: Board): Analysis {
  const grid = buildGrid(board);
  let left = board.pieces.filter(isShoo);
  let depth = 0;
  let freeAtStart = -1;
  while (left.length) {
    const free = left.filter((p) => canLeave(board, grid, p));
    if (freeAtStart < 0) freeAtStart = free.length;
    if (!free.length) return { solvable: false, depth, freeAtStart };
    for (const p of free) removePiece(board.size, grid, p);
    const gone = new Set(free);
    left = left.filter((p) => !gone.has(p));
    depth++;
  }
  return { solvable: true, depth, freeAtStart: Math.max(freeAtStart, 0) };
}

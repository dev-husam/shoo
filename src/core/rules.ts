import { DC, DR, type Board, type Piece } from './types';

/** Cells occupied by a piece, head first. */
export function pieceCells(p: Piece): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let i = 0; i < p.len; i++) out.push([p.r - DR[p.dir] * i, p.c - DC[p.dir] * i]);
  return out;
}

/** Occupancy grid: piece id per cell, -1 when empty. */
export function buildGrid(board: Board): Int16Array {
  const g = new Int16Array(board.size * board.size).fill(-1);
  for (const p of board.pieces) {
    for (const [r, c] of pieceCells(p)) g[r * board.size + c] = p.id;
  }
  return g;
}

export interface MoveResult {
  /** True when the piece leaves the board. */
  free: boolean;
  /** Empty cells travelled before hitting a blocker (when not free). */
  steps: number;
  /** Id of the blocking piece, or -1. */
  blocker: number;
}

/** Cast the exit ray from a piece's head and report whether it can leave. */
export function probe(size: number, grid: Int16Array, p: Piece): MoveResult {
  let r = p.r + DR[p.dir];
  let c = p.c + DC[p.dir];
  let steps = 0;
  while (r >= 0 && c >= 0 && r < size && c < size) {
    const id = grid[r * size + c];
    if (id !== -1 && id !== p.id) return { free: false, steps, blocker: id };
    r += DR[p.dir];
    c += DC[p.dir];
    steps++;
  }
  return { free: true, steps, blocker: -1 };
}

export function removePiece(size: number, grid: Int16Array, p: Piece): void {
  for (const [r, c] of pieceCells(p)) {
    if (grid[r * size + c] === p.id) grid[r * size + c] = -1;
  }
}

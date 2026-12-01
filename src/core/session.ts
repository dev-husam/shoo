import { buildGrid, pieceCells, probe, removePiece } from './rules';
import type { Board, Piece } from './types';

export type Mode = 'endless' | 'daily';

export const MAX_HEARTS = 3;
/** Window (ms) between clears that keeps a combo alive. */
export const COMBO_MS = 1100;

export type TapEvent =
  | { kind: 'none' }
  | { kind: 'exit'; piece: Piece; combo: number; won: boolean }
  | { kind: 'bump'; piece: Piece; steps: number; blocker: number; lost: boolean };

/** What `undo()` reversed: a cleared shoo put back, or a bump's heart refunded. */
export type UndoEvent = { kind: 'unexit'; piece: Piece } | { kind: 'unbump'; piece: Piece };

/** Log code for an undo in the daily share grid. */
export const LOG_UNDO = 3;

type LastAction =
  | { kind: 'exit'; piece: Piece; combo: number; bestCombo: number; lastClear: number }
  | { kind: 'bump'; piece: Piece; combo: number; lastClear: number };

/** Pure game-session state machine: no DOM, no timers — time is passed in. */
export class Session {
  readonly grid: Int16Array;
  readonly alive = new Set<number>();
  bumps = 0;
  hints = 0;
  hearts = MAX_HEARTS;
  combo = 0;
  bestCombo = 0;
  /** True once this level's single undo has been spent. */
  undoUsed = false;
  /** 1 = clean clear, 0 = bump, 2 = hint used, 3 = undo. */
  readonly log: number[] = [];
  startedAt = -1;
  endedAt = -1;
  private lastClear = -Infinity;
  private byId = new Map<number, Piece>();
  private last: LastAction | null = null;

  constructor(
    readonly board: Board,
    readonly mode: Mode,
  ) {
    this.grid = buildGrid(board);
    for (const p of board.pieces) {
      this.alive.add(p.id);
      this.byId.set(p.id, p);
    }
  }

  get over(): boolean {
    return this.endedAt >= 0;
  }
  get won(): boolean {
    return this.over && this.alive.size === 0;
  }
  get total(): number {
    return this.board.pieces.length;
  }
  /** Daily mode never fails; mistakes are counted for the share card instead. */
  get usesHearts(): boolean {
    return this.mode === 'endless';
  }

  pieceAt(r: number, c: number): Piece | undefined {
    const id = this.grid[r * this.board.size + c];
    return id >= 0 ? this.byId.get(id) : undefined;
  }

  tap(r: number, c: number, now: number): TapEvent {
    if (this.over) return { kind: 'none' };
    const p = this.pieceAt(r, c);
    if (!p) return { kind: 'none' };
    if (this.startedAt < 0) this.startedAt = now;

    const res = probe(this.board.size, this.grid, p);
    if (res.free) {
      this.last = { kind: 'exit', piece: p, combo: this.combo, bestCombo: this.bestCombo, lastClear: this.lastClear };
      removePiece(this.board.size, this.grid, p);
      this.alive.delete(p.id);
      this.combo = now - this.lastClear <= COMBO_MS ? this.combo + 1 : 0;
      this.bestCombo = Math.max(this.bestCombo, this.combo);
      this.lastClear = now;
      this.log.push(1);
      const won = this.alive.size === 0;
      if (won) this.endedAt = now;
      return { kind: 'exit', piece: p, combo: this.combo, won };
    }

    this.last = { kind: 'bump', piece: p, combo: this.combo, lastClear: this.lastClear };
    this.bumps++;
    this.combo = 0;
    this.lastClear = -Infinity;
    this.log.push(0);
    let lost = false;
    if (this.usesHearts) {
      this.hearts--;
      if (this.hearts <= 0) {
        lost = true;
        this.endedAt = now;
      }
    }
    return { kind: 'bump', piece: p, steps: res.steps, blocker: res.blocker, lost };
  }

  /** One undo per level, for the most recent tap, while the level is still in play. */
  get canUndo(): boolean {
    return !this.over && !this.undoUsed && this.last !== null;
  }

  /** Reverse the last tap: put a cleared shoo back, or refund a bump (and its heart). */
  undo(): UndoEvent | null {
    const a = this.last;
    if (!a || !this.canUndo) return null;
    this.undoUsed = true;
    this.last = null;
    this.combo = a.combo;
    this.lastClear = a.lastClear;
    this.log.push(LOG_UNDO);
    if (a.kind === 'exit') {
      const size = this.board.size;
      for (const [r, c] of pieceCells(a.piece)) this.grid[r * size + c] = a.piece.id;
      this.alive.add(a.piece.id);
      this.bestCombo = a.bestCombo;
      return { kind: 'unexit', piece: a.piece };
    }
    this.bumps--;
    if (this.usesHearts) this.hearts = Math.min(MAX_HEARTS, this.hearts + 1);
    return { kind: 'unbump', piece: a.piece };
  }

  /** A currently-free piece to highlight, preferring ones that unblock the most. */
  hint(): Piece | undefined {
    if (this.over) return undefined;
    let best: Piece | undefined;
    let bestScore = -1;
    for (const id of this.alive) {
      const p = this.byId.get(id)!;
      if (!probe(this.board.size, this.grid, p).free) continue;
      // Score = number of alive pieces whose ray this piece is blocking.
      let score = 0;
      for (const oid of this.alive) {
        if (oid === id) continue;
        if (probe(this.board.size, this.grid, this.byId.get(oid)!).blocker === id) score++;
      }
      if (score > bestScore) {
        bestScore = score;
        best = p;
      }
    }
    if (best) {
      this.hints++;
      this.log.push(2);
    }
    return best;
  }

  elapsed(now: number): number {
    if (this.startedAt < 0) return 0;
    return (this.over ? this.endedAt : now) - this.startedAt;
  }

  /** 3 stars for a flawless run, minus one per mistake or hint. */
  stars(): number {
    return Math.max(1, 3 - this.bumps - this.hints);
  }
}

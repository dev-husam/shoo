import { buildGrid, canLeave, isLocked, isShoo, pieceCells, probe, removePiece } from './rules';
import type { Board, Piece } from './types';

export type Mode = 'endless' | 'daily';

export const MAX_HEARTS = 3;
/** Window (ms) between clears that keeps a combo alive. */
export const COMBO_MS = 1100;

export type TapEvent =
  | { kind: 'none' }
  | { kind: 'exit'; piece: Piece; combo: number; won: boolean; unlocked?: number }
  | { kind: 'bump'; piece: Piece; steps: number; blocker: number; lost: boolean }
  /** A free sleepy shoo woke up (no heart lost); the next tap sends it. */
  | { kind: 'wake'; piece: Piece }
  /** A lock was tapped while its key is still on the board (no heart lost). */
  | { kind: 'locked'; piece: Piece; key: number };

/** What `undo()` reversed: a cleared shoo put back, or a bump's heart refunded. */
export type UndoEvent =
  /** `relocked`: id of the lock that shuts again because its key came back. */
  | { kind: 'unexit'; piece: Piece; relocked?: number }
  | { kind: 'unbump'; piece: Piece };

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
  /** Sleepy shoos that have been woken. */
  readonly awake = new Set<number>();
  private last: LastAction | null = null;

  constructor(
    readonly board: Board,
    readonly mode: Mode,
  ) {
    this.grid = buildGrid(board);
    for (const p of board.pieces) {
      if (isShoo(p)) this.alive.add(p.id); // stones never leave and don't count
      this.byId.set(p.id, p);
    }
    this.total = this.alive.size;
  }

  get over(): boolean {
    return this.endedAt >= 0;
  }
  get won(): boolean {
    return this.over && this.alive.size === 0;
  }
  /** Shoos to clear (stones excluded). */
  readonly total: number;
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
    if (!p || !isShoo(p)) return { kind: 'none' };
    if (this.startedAt < 0) this.startedAt = now;

    // Locks shake harmlessly until their key has left — checked before the ray.
    if (isLocked(this.board, this.grid, p)) return { kind: 'locked', piece: p, key: p.key! };

    const res = probe(this.board.size, this.grid, p);
    if (res.free && this.asleep(p)) {
      this.awake.add(p.id);
      return { kind: 'wake', piece: p };
    }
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
      const lock = p.kind === 'key' ? this.board.pieces.find((l) => l.kind === 'lock' && l.key === p.id) : undefined;
      return { kind: 'exit', piece: p, combo: this.combo, won, unlocked: lock?.id };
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

  /** True for a sleepy shoo that hasn't been woken yet. */
  asleep(p: Piece): boolean {
    return p.kind === 'sleepy' && !this.awake.has(p.id);
  }

  /**
   * One undo per level, for the most recent clear or bump, while the level is still in play.
   * Wake and locked taps change nothing worth undoing, so they leave the last move in place.
   * A bump is only undoable where it cost a heart (endless); daily has nothing to refund.
   */
  get canUndo(): boolean {
    const a = this.last;
    return !this.over && !this.undoUsed && a !== null && (a.kind === 'exit' || this.usesHearts);
  }

  /**
   * Reverse the last move: put a cleared shoo back exactly as it left (a sleepy one stays
   * awake, a key re-shuts its lock), or refund a bump's heart. The bump itself stays
   * counted, so stars, coins and achievements can't be farmed with undo.
   */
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
      const lock = a.piece.kind === 'key' ? this.board.pieces.find((l) => l.kind === 'lock' && l.key === a.piece.id) : undefined;
      return { kind: 'unexit', piece: a.piece, ...(lock && this.alive.has(lock.id) ? { relocked: lock.id } : {}) };
    }
    this.hearts = Math.min(MAX_HEARTS, this.hearts + 1);
    return { kind: 'unbump', piece: a.piece };
  }

  /** A currently-movable piece to highlight, preferring ones that unblock the most. Never a lock or stone. */
  hint(): Piece | undefined {
    if (this.over) return undefined;
    let best: Piece | undefined;
    let bestScore = -1;
    for (const id of this.alive) {
      const p = this.byId.get(id)!;
      if (!canLeave(this.board, this.grid, p)) continue;
      // Score = number of alive pieces whose ray this piece is blocking (+ the lock a key opens).
      let score = 0;
      for (const oid of this.alive) {
        if (oid === id) continue;
        const o = this.byId.get(oid)!;
        if (probe(this.board.size, this.grid, o).blocker === id) score++;
        if (o.kind === 'lock' && o.key === id) score++;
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

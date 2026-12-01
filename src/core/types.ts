/** Cardinal direction a piece faces and travels in. */
export type Dir = 0 | 1 | 2 | 3; // 0=up 1=right 2=down 3=left

export const DR: readonly number[] = [-1, 0, 1, 0];
export const DC: readonly number[] = [0, 1, 0, -1];

/**
 * Special piece kinds (undefined = a plain shoo):
 * - sleepy: first tap wakes it, the next one sends it.
 * - lock: can't move until its key piece (`key`) has left the board.
 * - key: a 1-cell shoo carrying a key glyph.
 * - stone: immovable 1-cell obstacle that never leaves and doesn't count towards the win.
 */
export type PieceKind = 'sleepy' | 'lock' | 'key' | 'stone';

/** A straight "shoo": head cell first, body trailing behind (opposite to dir). */
export interface Piece {
  id: number;
  dir: Dir;
  /** Head row/col. */
  r: number;
  c: number;
  /** Total cells including the head (1..3). */
  len: number;
  /** Palette index for rendering. */
  color: number;
  /** Special mechanic; omitted for plain shoos (keeps old boards valid). */
  kind?: PieceKind;
  /** For `kind: 'lock'`: id of the key piece that must leave first. */
  key?: number;
}

export interface Board {
  size: number;
  pieces: Piece[];
}

/** Generation parameters derived from level / daily seed. */
export interface GenSpec {
  size: number;
  /** Fraction of cells we try to cover (0..1). */
  fill: number;
  /** Max piece length. */
  maxLen: number;
  /** Candidates generated; the hardest one is kept. */
  attempts: number;
  /** Special pieces per board (all optional, default 0). */
  sleepy?: number;
  stones?: number;
  /** Lock + key pairs. */
  locks?: number;
}

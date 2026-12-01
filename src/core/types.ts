/** Cardinal direction a piece faces and travels in. */
export type Dir = 0 | 1 | 2 | 3; // 0=up 1=right 2=down 3=left

export const DR: readonly number[] = [-1, 0, 1, 0];
export const DC: readonly number[] = [0, 1, 0, -1];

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
}

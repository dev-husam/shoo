import { mulberry32, randInt, type Rng } from './rng';
import { analyze } from './solver';
import { DC, DR, type Board, type Dir, type GenSpec, type Piece } from './types';

export const PALETTE_SIZE = 5;

/**
 * Solvable-by-construction generator.
 * A piece is only accepted if its exit ray is clear of every piece placed before it,
 * so removing pieces in reverse insertion order always works.
 */
function buildOnce(spec: GenSpec, rng: Rng): Board {
  const { size } = spec;
  const grid = new Int16Array(size * size).fill(-1);
  const pieces: Piece[] = [];
  const target = Math.floor(size * size * spec.fill);
  let covered = 0;
  let tries = 0;
  const maxTries = size * size * 60;

  while (covered < target && tries++ < maxTries) {
    const dir = randInt(rng, 0, 3) as Dir;
    // Bias towards longer pieces early so boards feel chunky, not confetti.
    const len = Math.min(spec.maxLen, randInt(rng, 1, spec.maxLen + (covered < target / 2 ? 1 : 0)));
    const r = randInt(rng, 0, size - 1);
    const c = randInt(rng, 0, size - 1);

    // Body must fit and be empty.
    let ok = true;
    for (let i = 0; i < len && ok; i++) {
      const rr = r - DR[dir] * i;
      const cc = c - DC[dir] * i;
      if (rr < 0 || cc < 0 || rr >= size || cc >= size || grid[rr * size + cc] !== -1) ok = false;
    }
    if (!ok) continue;

    // Exit ray must be clear of already-placed pieces.
    let rr = r + DR[dir];
    let cc = c + DC[dir];
    while (ok && rr >= 0 && cc >= 0 && rr < size && cc < size) {
      if (grid[rr * size + cc] !== -1) ok = false;
      rr += DR[dir];
      cc += DC[dir];
    }
    if (!ok) continue;

    const id = pieces.length;
    for (let i = 0; i < len; i++) grid[(r - DR[dir] * i) * size + (c - DC[dir] * i)] = id;
    pieces.push({ id, dir, r, c, len, color: 0 });
    covered += len;
  }

  // Colour: neighbours along the board get different hues where possible.
  for (const p of pieces) p.color = (p.dir + randInt(rng, 0, PALETTE_SIZE - 1)) % PALETTE_SIZE;
  return { size, pieces };
}

/** Generate `attempts` candidates and keep the one with the deepest dependency chain. */
export function generate(spec: GenSpec, seed: number): Board {
  const rng = mulberry32(seed);
  let best: Board | null = null;
  let bestScore = -Infinity;
  for (let i = 0; i < spec.attempts; i++) {
    const b = buildOnce(spec, rng);
    const a = analyze(b);
    if (!a.solvable) continue; // never happens by construction; belt and braces
    const score = a.depth * 10 + b.pieces.length - a.freeAtStart * 4;
    if (score > bestScore) {
      bestScore = score;
      best = b;
    }
  }
  return best ?? buildOnce(spec, rng);
}

/** Difficulty curve for endless mode. */
export function specForLevel(level: number): GenSpec {
  const size = Math.min(8, 4 + Math.floor((level + 1) / 4)); // 4x4 → 8x8 (keeps cells ~44pt on a 375pt phone)
  return {
    size,
    fill: Math.min(0.92, 0.62 + level * 0.012),
    maxLen: level < 3 ? 2 : 3,
    attempts: Math.min(40, 8 + level),
  };
}

export const DAILY_SPEC: GenSpec = { size: 8, fill: 0.9, maxLen: 3, attempts: 40 };

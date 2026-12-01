import { hashString, mulberry32, randInt, type Rng } from './rng';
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

  // Stones go in first: every later piece then rejects exit rays through them, so a stone
  // can never strand a shoo. They take the lowest ids and don't count towards fill.
  // (No RNG is consumed when there are none, so stone-free specs generate the same boards.)
  for (let s = 0, guard = 0; s < (spec.stones ?? 0) && guard < 50; guard++) {
    const inset = size >= 5 ? 1 : 0; // interior cells constrain more than edge ones
    const r = randInt(rng, inset, size - 1 - inset);
    const c = randInt(rng, inset, size - 1 - inset);
    if (grid[r * size + c] !== -1) continue;
    grid[r * size + c] = pieces.length;
    pieces.push({ id: pieces.length, dir: 0, r, c, len: 1, color: 0, kind: 'stone' });
    s++;
  }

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
  const board = best ?? buildOnce(spec, rng);
  addMechanics(board, spec, seed);
  return board;
}

/**
 * Turns some plain shoos into sleepy / lock / key pieces on the chosen board.
 * Uses its own RNG stream so boards without mechanics stay byte-identical.
 *
 * Solvability: insertion order i is removed in reverse, so a key must be inserted AFTER its
 * lock (j > i). When the lock's turn comes in the reverse order its key is already gone, and
 * the key itself was accepted with a ray clear of everything before it — including the lock.
 */
function addMechanics(board: Board, spec: GenSpec, seed: number): void {
  const nLocks = spec.locks ?? 0;
  const nSleepy = spec.sleepy ?? 0;
  if (!nLocks && !nSleepy) return;
  const rng = mulberry32(seed ^ 0x5ee9b0a7);
  const plain = (p: Piece): boolean => p.kind === undefined;
  const pick = <T>(xs: T[]): T => xs[randInt(rng, 0, xs.length - 1)];

  for (let n = 0; n < nLocks; n++) {
    const ps = board.pieces;
    // Keys: plain 1-cell shoos with at least one plain multi-cell shoo inserted before them.
    const keys = ps.filter((k) => plain(k) && k.len === 1 && ps.some((l) => l.id < k.id && plain(l) && l.len > 1));
    if (!keys.length) break;
    const key = pick(keys);
    const lock = pick(ps.filter((l) => l.id < key.id && plain(l) && l.len > 1));
    lock.kind = 'lock';
    lock.key = key.id;
    key.kind = 'key';
    key.color = lock.color; // matching colours make the pair readable
  }

  const cands = board.pieces.filter(plain);
  for (let n = 0; n < nSleepy && cands.length; n++) {
    const i = randInt(rng, 0, cands.length - 1);
    cands[i].kind = 'sleepy';
    cands.splice(i, 1);
  }
}

/** Deterministic 0..1 roll per level, so a mechanic shows up on most (not all) levels. */
const roll = (level: number, salt: string): number => hashString(`shoo-mix:${salt}:${level}`) / 4294967296;

/** Mechanics are introduced gradually: sleepy at 8, stones at 14, locks at 20. */
export const MECHANIC_LEVELS = { sleepy: 8, stones: 14, locks: 20 } as const;

function mechanicCount(level: number, from: number, every: number, cap: number, chance: number, salt: string): number {
  if (level < from) return 0;
  if (level > from && roll(level, salt) > chance) return 0; // the intro level always has it
  return Math.min(cap, 1 + Math.floor((level - from) / every));
}

/** Difficulty curve for endless mode. */
export function specForLevel(level: number): GenSpec {
  const size = Math.min(8, 4 + Math.floor((level + 1) / 4)); // 4x4 → 8x8 (keeps cells ~44pt on a 375pt phone)
  return {
    size,
    fill: Math.min(0.92, 0.62 + level * 0.012),
    maxLen: level < 3 ? 2 : 3,
    attempts: Math.min(40, 8 + level),
    sleepy: mechanicCount(level, MECHANIC_LEVELS.sleepy, 12, 3, 0.75, 'sleepy'),
    stones: mechanicCount(level, MECHANIC_LEVELS.stones, 15, 3, 0.6, 'stones'),
    locks: mechanicCount(level, MECHANIC_LEVELS.locks, 25, 2, 0.6, 'locks'),
  };
}

/** Daily: a light mix of every mechanic. */
export const DAILY_SPEC: GenSpec = { size: 8, fill: 0.9, maxLen: 3, attempts: 40, sleepy: 2, stones: 1, locks: 1 };

import { describe, expect, it } from 'vitest';
import { dailySeed, levelSeed } from '../src/core/daily';
import { hashString } from '../src/core/rng';
import { DAILY_SPEC, MECHANIC_LEVELS, generate, specForLevel } from '../src/core/generator';
import { buildGrid, canLeave, pieceCells } from '../src/core/rules';
import { MAX_HEARTS, Session } from '../src/core/session';
import { analyze } from '../src/core/solver';
import { DC, DR, type Board, type Piece } from '../src/core/types';

const count = (b: Board, kind: Piece['kind']): number => b.pieces.filter((p) => p.kind === kind).length;

function dailyKey(i: number): string {
  const d = new Date(2026, 11, 1 + i);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Structural invariants every generated board must satisfy. */
function checkStructure(b: Board): void {
  const seen = new Set<number>();
  for (const p of b.pieces) {
    expect(p.id).toBe(b.pieces.indexOf(p));
    for (const [r, c] of pieceCells(p)) {
      expect(r >= 0 && c >= 0 && r < b.size && c < b.size).toBe(true);
      expect(seen.has(r * b.size + c)).toBe(false);
      seen.add(r * b.size + c);
    }
  }
  const stoneCells = new Set(b.pieces.filter((p) => p.kind === 'stone').map((p) => p.r * b.size + p.c));
  for (const p of b.pieces) {
    if (p.kind === 'stone') expect(p.len).toBe(1);
    if (p.kind === 'lock') {
      const k = b.pieces[p.key!];
      expect(k.kind).toBe('key');
      expect(k.len).toBe(1);
      expect(k.id).toBeGreaterThan(p.id); // inserted later → removed earlier
      expect(k.color).toBe(p.color);
    }
    if (p.kind === 'key') expect(b.pieces.filter((l) => l.kind === 'lock' && l.key === p.id)).toHaveLength(1);
    // No shoo's exit ray may ever cross a stone.
    if (p.kind !== 'stone') {
      let r = p.r + DR[p.dir];
      let c = p.c + DC[p.dir];
      while (r >= 0 && c >= 0 && r < b.size && c < b.size) {
        expect(stoneCells.has(r * b.size + c)).toBe(false);
        r += DR[p.dir];
        c += DC[p.dir];
      }
    }
  }
}

/** Plays a board to the end by following hints; taps sleepy shoos twice. */
function playByHints(s: Session): void {
  let t = 0;
  while (!s.over) {
    const p = s.hint();
    expect(p).toBeDefined();
    expect(p!.kind).not.toBe('stone');
    expect(canLeave(s.board, s.grid, p!)).toBe(true);
    let ev = s.tap(p!.r, p!.c, (t += 50));
    if (ev.kind === 'wake') ev = s.tap(p!.r, p!.c, (t += 50));
    expect(ev.kind).toBe('exit');
  }
}

describe('mechanics: generator sweeps', () => {
  it('endless 1..400: valid, solvable, mechanics appear only from their intro level', () => {
    const seen = { sleepy: 0, stone: 0, lock: 0 };
    let lockBoards20 = 0;
    for (let lvl = 1; lvl <= 400; lvl++) {
      const b = generate(specForLevel(lvl), levelSeed(lvl));
      checkStructure(b);
      expect(analyze(b).solvable).toBe(true);
      if (lvl < MECHANIC_LEVELS.sleepy) expect(count(b, 'sleepy')).toBe(0);
      if (lvl < MECHANIC_LEVELS.stones) expect(count(b, 'stone')).toBe(0);
      if (lvl < MECHANIC_LEVELS.locks) expect(count(b, 'lock')).toBe(0);
      seen.sleepy += count(b, 'sleepy') ? 1 : 0;
      seen.stone += count(b, 'stone') ? 1 : 0;
      seen.lock += count(b, 'lock') ? 1 : 0;
      if (lvl >= MECHANIC_LEVELS.locks && count(b, 'lock')) lockBoards20++;
    }
    // Intro levels always show the new piece.
    expect(count(generate(specForLevel(8), levelSeed(8)), 'sleepy')).toBeGreaterThan(0);
    expect(count(generate(specForLevel(14), levelSeed(14)), 'stone')).toBeGreaterThan(0);
    expect(count(generate(specForLevel(20), levelSeed(20)), 'lock')).toBeGreaterThan(0);
    // ...and keep appearing on a healthy share of later boards.
    expect(seen.sleepy).toBeGreaterThan(200);
    expect(seen.stone).toBeGreaterThan(150);
    expect(lockBoards20).toBeGreaterThan(150);
  });

  it('a year of dailies: solvable, non-trivial, every daily has the light mix', () => {
    for (let i = 0; i < 365; i++) {
      const b = generate(DAILY_SPEC, dailySeed(dailyKey(i)));
      checkStructure(b);
      const a = analyze(b);
      expect(a.solvable).toBe(true);
      expect(a.depth).toBeGreaterThanOrEqual(3);
      expect(b.pieces.filter((p) => p.kind !== 'stone').length).toBeGreaterThanOrEqual(15);
      expect(count(b, 'sleepy')).toBe(2);
      expect(count(b, 'stone')).toBe(1);
      expect(count(b, 'lock')).toBe(1);
    }
  });

  it('levels without mechanics are unchanged by the feature (no extra RNG draws)', () => {
    const spec = specForLevel(5);
    expect(spec.sleepy ?? 0).toBe(0);
    const a = generate(spec, levelSeed(5));
    const b = generate({ size: spec.size, fill: spec.fill, maxLen: spec.maxLen, attempts: spec.attempts }, levelSeed(5));
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    // Levels 1..7 are byte-identical to the pre-mechanics generator on main (hash captured from main@66a313b).
    const early = Array.from({ length: 7 }, (_, i) => JSON.stringify(generate(specForLevel(i + 1), levelSeed(i + 1)))).join('|');
    expect(hashString(early)).toBe(1952960974);
  });

  it('stays inside the 30 ms per-board generation budget', () => {
    const t0 = performance.now();
    for (let i = 0; i < 20; i++) generate(DAILY_SPEC, dailySeed(dailyKey(i)));
    for (let l = 100; l < 120; l++) generate(specForLevel(l), levelSeed(l));
    const per = (performance.now() - t0) / 40;
    expect(per).toBeLessThan(30);
  });
});

describe('mechanics: solver models kinds independently', () => {
  it('a key whose ray is blocked by its own lock is unsolvable', () => {
    // Lock (0,0)-(0,1) faces left... its head at (0,0) is free; key at (0,2) faces left into the lock.
    const b: Board = {
      size: 3,
      pieces: [
        { id: 0, dir: 3, r: 0, c: 0, len: 2, color: 0, kind: 'lock', key: 1 },
        { id: 1, dir: 3, r: 0, c: 2, len: 1, color: 0, kind: 'key' },
      ],
    };
    expect(analyze(b).solvable).toBe(false);
    // Flip the key to face up and it all works out: key first, then the lock.
    b.pieces[1].dir = 0;
    const a = analyze(b);
    expect(a.solvable).toBe(true);
    expect(a.depth).toBe(2);
  });

  it('a stone in a shoo ray is unsolvable; stones alone are already "won"', () => {
    const b: Board = {
      size: 3,
      pieces: [
        { id: 0, dir: 0, r: 0, c: 1, len: 1, color: 0, kind: 'stone' },
        { id: 1, dir: 0, r: 2, c: 1, len: 1, color: 0 },
      ],
    };
    expect(analyze(b).solvable).toBe(false);
    expect(analyze({ size: 3, pieces: [b.pieces[0]] }).solvable).toBe(true);
  });
});

describe('mechanics: session', () => {
  it('sleepy: first free tap wakes (no heart), second sends it', () => {
    const s = new Session({ size: 2, pieces: [{ id: 0, dir: 0, r: 1, c: 0, len: 1, color: 0, kind: 'sleepy' }] }, 'endless');
    const e1 = s.tap(1, 0, 0);
    expect(e1.kind).toBe('wake');
    expect(s.hearts).toBe(MAX_HEARTS);
    expect(s.bumps).toBe(0);
    expect(s.log).toEqual([]);
    expect(s.asleep(s.board.pieces[0])).toBe(false);
    const e2 = s.tap(1, 0, 100);
    expect(e2.kind === 'exit' && e2.won).toBe(true);
    expect(s.stars()).toBe(3);
  });

  it('sleepy: tapped while blocked still bumps and stays asleep', () => {
    const s = new Session(
      {
        size: 2,
        pieces: [
          { id: 0, dir: 0, r: 1, c: 0, len: 1, color: 0, kind: 'sleepy' },
          { id: 1, dir: 1, r: 0, c: 0, len: 1, color: 1 },
        ],
      },
      'endless',
    );
    const e = s.tap(1, 0, 0);
    expect(e.kind).toBe('bump');
    expect(s.hearts).toBe(MAX_HEARTS - 1);
    expect(s.asleep(s.board.pieces[0])).toBe(true);
    expect(s.tap(0, 0, 10).kind).toBe('exit');
    expect(s.tap(1, 0, 20).kind).toBe('wake');
    expect(s.tap(1, 0, 30).kind).toBe('exit');
    expect(s.won).toBe(true);
  });

  it('lock: shakes with no heart lost until its key has left, then moves', () => {
    const s = new Session(
      {
        size: 3,
        pieces: [
          { id: 0, dir: 3, r: 0, c: 0, len: 2, color: 2, kind: 'lock', key: 1 },
          { id: 1, dir: 0, r: 0, c: 2, len: 1, color: 2, kind: 'key' },
        ],
      },
      'endless',
    );
    for (let i = 0; i < 5; i++) {
      const e = s.tap(0, 1, i);
      expect(e.kind).toBe('locked');
      if (e.kind === 'locked') expect(e.key).toBe(1);
    }
    expect(s.hearts).toBe(MAX_HEARTS);
    expect(s.bumps).toBe(0);
    expect(s.log).toEqual([]);
    // Hint must point at the key, never the lock.
    expect(s.hint()!.id).toBe(1);
    const k = s.tap(0, 2, 10);
    expect(k.kind === 'exit' && k.unlocked).toBe(0);
    const l = s.tap(0, 0, 20);
    expect(l.kind === 'exit' && l.won).toBe(true);
  });

  it('lock: a locked AND blocked lock still only shakes', () => {
    const s = new Session(
      {
        size: 3,
        pieces: [
          { id: 0, dir: 0, r: 0, c: 0, len: 1, color: 0, kind: 'key' },
          // Lock head (0,1) faces left into the key, body trails to (0,2).
          { id: 1, dir: 3, r: 0, c: 1, len: 2, color: 0, kind: 'lock', key: 0 },
        ],
      },
      'endless',
    );
    expect(s.pieceAt(0, 2)?.id).toBe(1);
    expect(s.tap(0, 2, 0).kind).toBe('locked');
    expect(s.hearts).toBe(MAX_HEARTS);
  });

  it('stone: tapping does nothing, and stones do not count towards the win', () => {
    const s = new Session(
      {
        size: 3,
        pieces: [
          { id: 0, dir: 0, r: 1, c: 1, len: 1, color: 0, kind: 'stone' },
          { id: 1, dir: 3, r: 1, c: 0, len: 1, color: 1 },
        ],
      },
      'endless',
    );
    expect(s.total).toBe(1);
    expect(s.tap(1, 1, 0).kind).toBe('none');
    expect(s.startedAt).toBe(-1);
    const e = s.tap(1, 0, 10);
    expect(e.kind === 'exit' && e.won).toBe(true);
    expect(s.won).toBe(true);
  });

  it('hints never point at an unmovable piece and solve every mechanic level (8..160) + 30 dailies', () => {
    for (let lvl = 8; lvl <= 160; lvl++) {
      const s = new Session(generate(specForLevel(lvl), levelSeed(lvl)), 'endless');
      playByHints(s);
      expect(s.won).toBe(true);
      expect(s.bumps).toBe(0);
      expect(s.hearts).toBe(MAX_HEARTS);
    }
    for (let i = 0; i < 30; i++) {
      const s = new Session(generate(DAILY_SPEC, dailySeed(dailyKey(i))), 'daily');
      playByHints(s);
      expect(s.won).toBe(true);
    }
  });

  it('hint returns nothing when only locked/blocked pieces remain', () => {
    const b: Board = {
      size: 3,
      pieces: [
        { id: 0, dir: 3, r: 0, c: 0, len: 2, color: 0, kind: 'lock', key: 1 },
        { id: 1, dir: 3, r: 0, c: 2, len: 1, color: 0, kind: 'key' },
      ],
    };
    expect(new Session(b, 'daily').hint()).toBeUndefined();
    expect(buildGrid(b)[0]).toBe(0);
  });
});

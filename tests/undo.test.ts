import { describe, expect, it } from 'vitest';
import { Session, MAX_HEARTS, LOG_UNDO } from '../src/core/session';
import { dailyShareText } from '../src/core/share';
import { probe } from '../src/core/rules';
import { generate, specForLevel } from '../src/core/generator';
import { levelSeed } from '../src/core/daily';
import type { Board } from '../src/core/types';

const tiny = (): Board => ({
  size: 3,
  pieces: [
    { id: 0, dir: 1, r: 0, c: 0, len: 1, color: 0 },
    { id: 1, dir: 0, r: 0, c: 2, len: 1, color: 1 },
  ],
});

describe('undo', () => {
  it('is refused before any tap', () => {
    const s = new Session(tiny(), 'endless');
    expect(s.canUndo).toBe(false);
    expect(s.undo()).toBeNull();
    expect(s.log).toEqual([]);
  });

  it('puts a cleared shoo back exactly as it was', () => {
    const s = new Session(generate(specForLevel(12), levelSeed(12)), 'endless');
    const p = s.hint()!;
    const grid = s.grid.slice();
    const probes = s.board.pieces.map((q) => probe(s.board.size, s.grid, q));
    const alive = s.alive.size;
    expect(s.tap(p.r, p.c, 10).kind).toBe('exit');
    expect(s.canUndo).toBe(true);
    const u = s.undo();
    expect(u).toEqual({ kind: 'unexit', piece: p });
    expect(Array.from(s.grid)).toEqual(Array.from(grid));
    expect(s.board.pieces.map((q) => probe(s.board.size, s.grid, q))).toEqual(probes);
    expect(s.alive.size).toBe(alive);
    expect(s.alive.has(p.id)).toBe(true);
    expect(s.log.at(-1)).toBe(LOG_UNDO);
  });

  it('restores the combo chain', () => {
    const s = new Session(tiny(), 'endless');
    s.tap(0, 2, 0); // clear B (combo 0)
    expect(s.tap(0, 0, 100).kind).toBe('exit'); // wins
    // Won games cannot be undone.
    expect(s.canUndo).toBe(false);
    const t = new Session({ size: 3, pieces: [...tiny().pieces, { id: 2, dir: 2, r: 2, c: 1, len: 1, color: 2 }] }, 'endless');
    t.tap(0, 2, 0);
    t.tap(2, 1, 100); // combo 1
    expect(t.combo).toBe(1);
    t.undo();
    expect(t.combo).toBe(0);
    expect(t.bestCombo).toBe(0);
    // Re-clearing quickly continues the chain from the restored state.
    const e = t.tap(2, 1, 200);
    expect(e.kind === 'exit' && e.combo).toBe(1);
  });

  it('refunds a bump and its heart, once per level', () => {
    const s = new Session(tiny(), 'endless');
    s.tap(0, 0, 0);
    expect(s.hearts).toBe(MAX_HEARTS - 1);
    expect(s.undo()).toEqual({ kind: 'unbump', piece: s.board.pieces[0] });
    expect(s.hearts).toBe(MAX_HEARTS);
    expect(s.bumps).toBe(0);
    expect(s.stars()).toBe(3);
    s.tap(0, 0, 10);
    expect(s.canUndo).toBe(false);
    expect(s.undo()).toBeNull();
    expect(s.hearts).toBe(MAX_HEARTS - 1);
    expect(s.log).toEqual([0, LOG_UNDO, 0]);
  });

  it('is refused once the level is lost', () => {
    const s = new Session(tiny(), 'endless');
    for (let i = 0; i < MAX_HEARTS; i++) s.tap(0, 0, i);
    expect(s.over).toBe(true);
    expect(s.undo()).toBeNull();
  });

  it('hints do not change what undo reverses', () => {
    const s = new Session(tiny(), 'daily');
    s.tap(0, 0, 0); // bump
    s.hint();
    expect(s.undo()?.kind).toBe('unbump');
    expect(s.log).toEqual([0, 2, LOG_UNDO]);
  });

  it('daily share card shows the undo', () => {
    const text = dailyShareText({ number: 3, stars: 3, bumps: 0, hints: 0, ms: 1000, streak: 1, log: [0, 3, 1, 1] });
    expect(text).toContain('🟥↩️🟩🟩');
  });
});

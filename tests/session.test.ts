import { describe, expect, it } from 'vitest';
import { generate, specForLevel } from '../src/core/generator';
import { levelSeed } from '../src/core/daily';
import { Session, MAX_HEARTS } from '../src/core/session';
import { dailyShareText, formatTime } from '../src/core/share';
import { buildGrid, probe } from '../src/core/rules';
import type { Board } from '../src/core/types';

/** Two pieces: A at (0,0) facing right is blocked by B at (0,2) facing up (free). */
const tiny = (): Board => ({
  size: 3,
  pieces: [
    { id: 0, dir: 1, r: 0, c: 0, len: 1, color: 0 },
    { id: 1, dir: 0, r: 0, c: 2, len: 1, color: 1 },
  ],
});

describe('session', () => {
  it('bumps a blocked piece, clears a free one, and wins', () => {
    const s = new Session(tiny(), 'endless');
    const e1 = s.tap(0, 0, 0);
    expect(e1.kind).toBe('bump');
    if (e1.kind === 'bump') {
      expect(e1.steps).toBe(1);
      expect(e1.blocker).toBe(1);
    }
    expect(s.hearts).toBe(MAX_HEARTS - 1);
    expect(s.tap(0, 2, 100).kind).toBe('exit');
    const e3 = s.tap(0, 0, 200);
    expect(e3.kind === 'exit' && e3.won).toBe(true);
    expect(s.won).toBe(true);
    expect(s.stars()).toBe(2);
    expect(s.log).toEqual([0, 1, 1]);
  });

  it('loses after running out of hearts in endless, never in daily', () => {
    const e = new Session(tiny(), 'endless');
    for (let i = 0; i < MAX_HEARTS; i++) e.tap(0, 0, i);
    expect(e.over).toBe(true);
    expect(e.won).toBe(false);
    const d = new Session(tiny(), 'daily');
    for (let i = 0; i < 10; i++) d.tap(0, 0, i);
    expect(d.over).toBe(false);
    expect(d.bumps).toBe(10);
  });

  it('hints always point at a free piece and following hints solves any level', () => {
    for (let lvl = 1; lvl <= 40; lvl++) {
      const s = new Session(generate(specForLevel(lvl), levelSeed(lvl)), 'endless');
      let t = 0;
      while (!s.over) {
        const p = s.hint()!;
        expect(probe(s.board.size, s.grid, p).free).toBe(true);
        let ev = s.tap(p.r, p.c, (t += 50));
        if (ev.kind === 'wake') ev = s.tap(p.r, p.c, (t += 50)); // sleepy shoos need two taps
        expect(ev.kind).toBe('exit');
      }
      expect(s.won).toBe(true);
      expect(s.bumps).toBe(0);
    }
  });

  it('grid helper ignores empty cells', () => {
    const g = buildGrid(tiny());
    expect(g[4]).toBe(-1);
  });
});

describe('share', () => {
  it('formats a spoiler-free card', () => {
    const txt = dailyShareText({ number: 7, stars: 2, bumps: 1, hints: 0, ms: 65_000, streak: 3, log: [1, 1, 0, 1] });
    expect(txt).toContain('Shoo! Daily #7 ⭐⭐☆');
    expect(txt).toContain('1 bump · 1:05');
    expect(txt).toContain('🟩🟩🟥🟩');
    expect(txt).toContain('🔥 3-day streak');
    expect(formatTime(0)).toBe('0:00');
  });
});

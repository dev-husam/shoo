import { describe, expect, it } from 'vitest';
import { dailyNumber, dailySeed, levelSeed, prevDateKey } from '../src/core/daily';
import { DAILY_SPEC, generate, specForLevel } from '../src/core/generator';
import { pieceCells } from '../src/core/rules';
import { analyze } from '../src/core/solver';
import type { Board } from '../src/core/types';

function noOverlap(b: Board): boolean {
  const seen = new Set<number>();
  for (const p of b.pieces) {
    for (const [r, c] of pieceCells(p)) {
      if (r < 0 || c < 0 || r >= b.size || c >= b.size) return false;
      const k = r * b.size + c;
      if (seen.has(k)) return false;
      seen.add(k);
    }
  }
  return true;
}

describe('generator', () => {
  it('every endless level 1..300 is valid and solvable', () => {
    for (let lvl = 1; lvl <= 300; lvl++) {
      const b = generate(specForLevel(lvl), levelSeed(lvl));
      expect(noOverlap(b)).toBe(true);
      expect(b.pieces.length).toBeGreaterThan(0);
      expect(analyze(b).solvable).toBe(true);
    }
  });

  it('a year of dailies is solvable and non-trivial', () => {
    for (let i = 0; i < 365; i++) {
      const d = new Date(2026, 11, 1 + i);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const b = generate(DAILY_SPEC, dailySeed(key));
      const a = analyze(b);
      expect(a.solvable).toBe(true);
      expect(a.depth).toBeGreaterThanOrEqual(3);
      expect(b.pieces.length).toBeGreaterThanOrEqual(15);
    }
  });

  it('is deterministic for the same seed', () => {
    const a = generate(DAILY_SPEC, dailySeed('2026-12-01'));
    const b = generate(DAILY_SPEC, dailySeed('2026-12-01'));
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    const c = generate(DAILY_SPEC, dailySeed('2026-12-02'));
    expect(JSON.stringify(a)).not.toBe(JSON.stringify(c));
  });

  it('difficulty grows with level', () => {
    const avg = (from: number, to: number) => {
      let s = 0;
      for (let l = from; l <= to; l++) s += analyze(generate(specForLevel(l), levelSeed(l))).depth;
      return s / (to - from + 1);
    };
    expect(avg(20, 30)).toBeGreaterThan(avg(1, 10));
  });
});

describe('daily calendar', () => {
  it('numbers days from launch', () => {
    expect(dailyNumber('2026-12-01')).toBe(1);
    expect(dailyNumber('2027-01-01')).toBe(32);
  });
  it('walks back across month and year boundaries', () => {
    expect(prevDateKey('2027-01-01')).toBe('2026-12-31');
    expect(prevDateKey('2027-03-01')).toBe('2027-02-28');
  });
});

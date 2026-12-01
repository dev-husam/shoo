import { describe, expect, it } from 'vitest';
import { Melody } from '../src/audio/music';
import { mulberry32 } from '../src/core/rng';

describe('generative music', () => {
  it('stays on the pentatonic scale, rests sometimes, drones every two bars', () => {
    const m = new Melody(mulberry32(7));
    const allowed = new Set([261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25, 783.99, 880.0]);
    let rests = 0;
    let roots = 0;
    for (let i = 0; i < 400; i++) {
      const b = m.next();
      if (b.note === null) rests++;
      else expect(allowed.has(b.note)).toBe(true);
      if (b.root !== null) {
        roots++;
        expect(i % 8).toBe(0);
      }
    }
    expect(rests).toBeGreaterThan(80);
    expect(rests).toBeLessThan(220);
    expect(roots).toBe(50);
  });
});

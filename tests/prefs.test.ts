import { describe, expect, it } from 'vitest';
import { PREF_DEFAULTS, prefsOf, resetProgress, wantsReducedMotion } from '../src/features/settings/prefs';
import { defaultSave } from '../src/platform/storage';

describe('prefs', () => {
  it('fills defaults for old saves and ignores bad types', () => {
    const s = defaultSave();
    expect(prefsOf(s)).toEqual(PREF_DEFAULTS);
    const t = { ...s, music: true, musicVol: 'loud' as unknown as number, sound: false };
    expect(prefsOf(t)).toMatchObject({ music: true, musicVol: PREF_DEFAULTS.musicVol, sound: false });
  });

  it('reduced-motion override beats the OS', () => {
    const p = { ...PREF_DEFAULTS };
    expect(wantsReducedMotion(p, true)).toBe(true);
    expect(wantsReducedMotion({ ...p, reduceMotion: 'off' }, true)).toBe(false);
    expect(wantsReducedMotion({ ...p, reduceMotion: 'on' }, false)).toBe(true);
  });

  it('reset keeps settings, clears progress and unknown fields, keeps the object identity', () => {
    const s = { ...defaultSave(), level: 40, bestLevel: 40, streak: 5, sound: false, colorBlind: true, coins: 99 };
    const ref = s;
    resetProgress(s);
    expect(s).toBe(ref);
    expect(s.level).toBe(1);
    expect(s.streak).toBe(0);
    expect(s.sound).toBe(false);
    expect(s.colorBlind).toBe(true);
    expect('coins' in s).toBe(false);
  });
});

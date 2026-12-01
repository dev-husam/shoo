import { isLocale, type LangPref } from '../../i18n';
import { defaultSave, type SaveData } from '../../platform/storage';

/** Fully-resolved player settings (SaveData stores them as optional fields). */
export interface Prefs {
  sound: boolean;
  sfxVol: number;
  music: boolean;
  musicVol: number;
  haptics: boolean;
  colorBlind: boolean;
  highContrast: boolean;
  largeUi: boolean;
  reduceMotion: 'system' | 'on' | 'off';
  lang: LangPref;
}

export const PREF_DEFAULTS: Prefs = {
  sound: true,
  sfxVol: 0.8,
  music: false,
  musicVol: 0.5,
  haptics: true,
  colorBlind: false,
  highContrast: false,
  largeUi: false,
  reduceMotion: 'system',
  lang: 'system',
};

const KEYS = Object.keys(PREF_DEFAULTS) as Array<keyof Prefs>;

export function prefsOf(save: SaveData): Prefs {
  const out = { ...PREF_DEFAULTS };
  for (const k of KEYS) {
    const v = save[k];
    if (v !== undefined && typeof v === typeof PREF_DEFAULTS[k]) (out as Record<string, unknown>)[k] = v;
  }
  if (!isLocale(out.lang)) out.lang = 'system';
  return out;
}

/** Reduced motion after applying the player's override to the OS setting. */
export function wantsReducedMotion(p: Prefs, systemReduce: boolean): boolean {
  return p.reduceMotion === 'on' || (p.reduceMotion === 'system' && systemReduce);
}

/**
 * Wipe progress in place but keep settings. Rebuilds from defaultSave() so any
 * progress fields added elsewhere are cleared too.
 */
export function resetProgress(save: SaveData): void {
  const keep: Partial<SaveData> = {};
  for (const k of KEYS) if (save[k] !== undefined) (keep as Record<string, unknown>)[k] = save[k];
  for (const k of Object.keys(save)) delete (save as unknown as Record<string, unknown>)[k];
  Object.assign(save, defaultSave(), keep);
}

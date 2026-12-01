import { Preferences } from '@capacitor/preferences';
import type { ProgressionSave } from '../features/progression/economy';

/**
 * Persistent save data. Uses Capacitor Preferences (native UserDefaults / SharedPreferences)
 * because iOS may purge WebView localStorage; on the web it falls back to localStorage.
 */
export interface SaveData {
  v: 1;
  level: number;
  bestLevel: number;
  sound: boolean;
  haptics: boolean;
  /** Settings screen (optional; defaults in src/features/settings/prefs.ts). */
  music?: boolean;
  musicVol?: number;
  sfxVol?: number;
  colorBlind?: boolean;
  highContrast?: boolean;
  largeUi?: boolean;
  /** 'system' follows prefers-reduced-motion; 'on'/'off' override it. */
  reduceMotion?: 'system' | 'on' | 'off';
  /** UI language: a locale code, or 'system' (or missing) to follow the device. */
  lang?: import('../i18n').LangPref;
  /** Daily results keyed by local date (YYYY-MM-DD). */
  daily: Record<string, DailyResult>;
  streak: number;
  bestStreak: number;
  lastDaily: string | null;
  tutorialDone: boolean;
  /** Special-piece mechanics the player has already seen a coach tip for. */
  seenKinds?: string[];
  /** Coins, owned cosmetics and what's equipped (optional; defaults resolved in features/progression). */
  progression?: ProgressionSave;
  /** Lifetime stats (src/features/stats). Optional: filled by normalizeRetention on load. */
  stats?: import('../features/stats/stats').StatsData;
  /** Unlocked achievement ids → local date key of unlock. */
  achievements?: Record<string, string>;
  /** Streak savers held (0..2) and the days they covered. */
  freezes?: number;
  frozenDays?: string[];
}

export interface DailyResult {
  bumps: number;
  hints: number;
  ms: number;
  /** Tap log: 1 = clean, 0 = bump, 2 = hint, 3 = undo (for the share grid). */
  log: number[];
  /** Played later from the archive: never counts toward the streak. */
  archive?: boolean;
}

const KEY = 'shoo.save.v1';

export const defaultSave = (): SaveData => ({
  v: 1,
  level: 1,
  bestLevel: 1,
  sound: true,
  haptics: true,
  daily: {},
  streak: 0,
  bestStreak: 0,
  lastDaily: null,
  tutorialDone: false,
});

export async function loadSave(): Promise<SaveData> {
  try {
    const { value } = await Preferences.get({ key: KEY });
    if (!value) return defaultSave();
    return { ...defaultSave(), ...(JSON.parse(value) as Partial<SaveData>) };
  } catch {
    return defaultSave();
  }
}

let pending: ReturnType<typeof setTimeout> | undefined;
/** Debounced write — coalesces bursts of state changes into one native call. */
export function persist(data: SaveData): void {
  clearTimeout(pending);
  pending = setTimeout(() => {
    void Preferences.set({ key: KEY, value: JSON.stringify(data) });
  }, 150);
}

/** Flush immediately (e.g. when the app is backgrounded). */
export function flush(data: SaveData): void {
  clearTimeout(pending);
  void Preferences.set({ key: KEY, value: JSON.stringify(data) });
}

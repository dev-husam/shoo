import { hashString } from './rng';

/**
 * Daily puzzles use the player's LOCAL calendar date (same convention as other daily
 * word/puzzle games): everyone gets the same board for "2026-12-01", whatever the timezone.
 */
export const EPOCH = Date.UTC(2026, 11, 1); // Daily #1 = 2026-12-01

export function localDateKey(d = new Date()): string {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

export function dailyNumber(key: string): number {
  const [y, m, d] = key.split('-').map(Number);
  return Math.floor((Date.UTC(y, m - 1, d) - EPOCH) / 86_400_000) + 1;
}

export const dailySeed = (key: string): number => hashString(`shoo-daily:${key}`);
export const levelSeed = (level: number): number => hashString(`shoo-level:${level}`);

/** Previous calendar day key (for streak continuity). */
export function prevDateKey(key: string): string {
  const [y, m, d] = key.split('-').map(Number);
  const dt = new Date(y, m - 1, d - 1);
  return localDateKey(dt);
}

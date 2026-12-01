import { dailyNumber } from '../../core/daily';
import { dailyStars, type DailyLike } from '../stats/stats';

/** Daily #1 is 2026-12-01: the archive never goes earlier than that month. */
export const FIRST_DAILY = '2026-12-01';

export type DayStatus = 'done' | 'missed' | 'today' | 'frozen' | 'future' | 'before';

export interface DayCell {
  key: string;
  day: number;
  number: number;
  status: DayStatus;
  stars: number;
  archive: boolean;
}

export interface MonthView {
  year: number;
  /** 0-based month. */
  month: number;
  /** Blank cells before day 1 (Sunday-first week). */
  lead: number;
  days: DayCell[];
  hasPrev: boolean;
  hasNext: boolean;
}

const pad = (n: number): string => String(n).padStart(2, '0');
const keyOf = (y: number, m: number, d: number): string => `${y}-${pad(m + 1)}-${pad(d)}`;

export function monthOf(key: string): { year: number; month: number } {
  const [y, m] = key.split('-').map(Number);
  return { year: y, month: m - 1 };
}

export function shiftMonth(year: number, month: number, by: number): { year: number; month: number } {
  const t = year * 12 + month + by;
  return { year: Math.floor(t / 12), month: ((t % 12) + 12) % 12 };
}

/** Build one month of the archive. String compares are safe: keys are zero-padded ISO dates. */
export function buildMonth(
  year: number,
  month: number,
  today: string,
  daily: Record<string, DailyLike>,
  frozenDays: readonly string[] = [],
): MonthView {
  const len = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const lead = new Date(Date.UTC(year, month, 1)).getUTCDay();
  const frozen = new Set(frozenDays);
  const days: DayCell[] = [];
  for (let d = 1; d <= len; d++) {
    const key = keyOf(year, month, d);
    const r = daily[key];
    let status: DayStatus;
    if (key < FIRST_DAILY) status = 'before';
    else if (key > today) status = 'future';
    else if (r) status = 'done';
    else if (key === today) status = 'today';
    else if (frozen.has(key)) status = 'frozen';
    else status = 'missed';
    days.push({ key, day: d, number: dailyNumber(key), status, stars: r ? dailyStars(r) : 0, archive: !!r?.archive });
  }
  const first = monthOf(FIRST_DAILY);
  const now = monthOf(today);
  const idx = year * 12 + month;
  return {
    year,
    month,
    lead,
    days,
    hasPrev: idx > first.year * 12 + first.month,
    hasNext: idx < now.year * 12 + now.month,
  };
}

import type { SaveData } from '../../platform/storage';
import { isDateKey, MAX_FREEZES } from '../streak/streak';
import { defaultStats, type DailyLike, type StatsData } from './stats';

const num = (v: unknown, d = 0): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : d);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function cleanDaily(v: unknown): Record<string, DailyLike> {
  const out: Record<string, DailyLike> = {};
  if (!isObj(v)) return out;
  for (const [k, r] of Object.entries(v)) {
    if (!isDateKey(k) || !isObj(r)) continue;
    const log = Array.isArray(r.log) ? r.log.filter((x): x is number => x === 0 || x === 1 || x === 2) : [];
    const d: DailyLike = { bumps: num(r.bumps), hints: num(r.hints), ms: num(r.ms), log };
    if (r.archive === true) d.archive = true;
    out[k] = d;
  }
  return out;
}

function cleanStats(v: Record<string, unknown>): StatsData {
  const d = defaultStats();
  const bestTime: Record<string, number> = {};
  if (isObj(v.bestTime)) for (const [k, ms] of Object.entries(v.bestTime)) if (num(ms) > 0) bestTime[k] = ms as number;
  return {
    played: num(v.played),
    won: num(v.won),
    shoos: num(v.shoos),
    bestCombo: num(v.bestCombo),
    bestTime,
    flawless: num(v.flawless),
    noHintRun: num(v.noHintRun),
    bestNoHintRun: num(v.bestNoHintRun),
    archivePlays: num(v.archivePlays, d.archivePlays),
    locksOpened: num(v.locksOpened),
    wakes: num(v.wakes),
  };
}

/** Seed lifetime stats for players who predate them, from what the save already knows. */
function backfill(save: SaveData, daily: Record<string, DailyLike>): StatsData {
  const s = defaultStats();
  const endlessWins = Math.max(0, num(save.level, 1) - 1);
  const days = Object.values(daily);
  s.played = s.won = endlessWins + days.length;
  for (const r of days) {
    s.shoos += r.log.filter((x) => x === 1).length;
    if (r.bumps === 0 && r.hints === 0) s.flawless++;
    if (r.ms > 0 && (!s.bestTime['8'] || r.ms < s.bestTime['8'])) s.bestTime['8'] = r.ms;
    if (r.archive) s.archivePlays++;
  }
  return s;
}

/**
 * Migration-safe normaliser for everything this feature reads. Fills optional fields, repairs
 * wrong types, and backfills stats for older saves. Mutates and returns `save`.
 * `seeded` is true when stats were created now (unlock achievements silently in that case).
 */
export function normalizeRetention(save: SaveData): { save: SaveData; seeded: boolean } {
  const daily = cleanDaily(save.daily);
  save.daily = daily as SaveData['daily'];
  save.streak = num(save.streak);
  save.bestStreak = Math.max(num(save.bestStreak), save.streak);
  if (!isDateKey(save.lastDaily)) save.lastDaily = null;
  save.freezes = Math.min(MAX_FREEZES, Math.floor(num(save.freezes)));
  save.frozenDays = Array.isArray(save.frozenDays) ? save.frozenDays.filter(isDateKey) : [];

  const ach: Record<string, string> = {};
  if (isObj(save.achievements)) for (const [k, v] of Object.entries(save.achievements)) if (typeof v === 'string') ach[k] = v;
  save.achievements = ach;

  const seeded = !isObj(save.stats);
  save.stats = seeded ? backfill(save, daily) : cleanStats(save.stats as unknown as Record<string, unknown>);
  return { save, seeded };
}

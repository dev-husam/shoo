import { localDateKey } from '../core/daily';

/** localStorage key for a fake "today" (YYYY-MM-DD) — dev builds only, for simulating days. */
export const DEV_TODAY_KEY = 'shoo.devToday';

/** Today's local date key. In dev, `localStorage['shoo.devToday']` overrides it. */
export function todayKey(): string {
  if (import.meta.env.DEV && typeof localStorage !== 'undefined') {
    const o = localStorage.getItem(DEV_TODAY_KEY);
    if (o && /^\d{4}-\d{2}-\d{2}$/.test(o)) return o;
  }
  return localDateKey();
}

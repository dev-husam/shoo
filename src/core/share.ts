import { fmtTime, t, tn } from '../i18n';

export const SHARE_URL = 'https://dev-husam.github.io/shoo/';

/** m:ss in the current locale's digits (kept here for existing callers). */
export const formatTime = fmtTime;

/**
 * Spoiler-free share card: one emoji per tap, 10 per row. Text lines are translated;
 * the "Shoo!" prefix, the emoji grid and the URL are identical in every language.
 */
export function dailyShareText(opts: {
  number: number;
  stars: number;
  bumps: number;
  hints: number;
  ms: number;
  streak: number;
  log: number[];
  /** Played later from the archive: labelled, and no streak line. */
  archive?: boolean;
}): string {
  const glyph = ['🟥', '🟩', '💡', '↩️'];
  const rows: string[] = [];
  for (let i = 0; i < opts.log.length; i += 10) {
    rows.push(opts.log.slice(i, i + 10).map((v) => glyph[v] ?? '⬜').join(''));
  }
  const stars = '⭐'.repeat(opts.stars) + '☆'.repeat(3 - opts.stars);
  const bits = [tn('bumps', opts.bumps), fmtTime(opts.ms)];
  if (opts.hints) bits.push(tn('hints', opts.hints));
  return [
    `${t(opts.archive ? 'share.titleArchive' : 'share.title', { n: opts.number })} ${stars}`,
    bits.join(t('sep')),
    ...rows,
    opts.streak > 1 && !opts.archive ? tn('streak.days', opts.streak) : '',
    SHARE_URL,
  ]
    .filter(Boolean)
    .join('\n');
}

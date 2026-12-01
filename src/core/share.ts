export const SHARE_URL = 'https://dev-husam.github.io/shoo/';

export function formatTime(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Spoiler-free share card: one emoji per tap, 10 per row. */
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
  const bits = [`${opts.bumps} bump${opts.bumps === 1 ? '' : 's'}`, formatTime(opts.ms)];
  if (opts.hints) bits.push(`${opts.hints} hint${opts.hints === 1 ? '' : 's'}`);
  return [
    `Shoo! Daily #${opts.number}${opts.archive ? ' · archive' : ''} ${stars}`,
    bits.join(' · '),
    ...rows,
    opts.streak > 1 && !opts.archive ? `🔥 ${opts.streak}-day streak` : '',
    SHARE_URL,
  ]
    .filter(Boolean)
    .join('\n');
}

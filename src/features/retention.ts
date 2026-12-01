import { dailyNumber } from '../core/daily';
import { fmtDate, fmtNum, fmtPercent, fmtTime, t, tn, weekdayInitials } from '../i18n';
import { persist, type SaveData } from '../platform/storage';
import { $, onTap, showScreen } from '../ui/dom';
import { ACHIEVEMENTS, achievementText, newlyUnlocked, type AchievementContext } from './achievements/achievements';
import { buildMonth, monthOf, shiftMonth, type DayCell } from './archive/calendar';
import { todayKey } from './clock';
import { normalizeRetention } from './stats/migrate';
import { recordGame, summarize, type GameResult, type StatsData } from './stats/stats';
import { completeDaily, reconcile, type StreakState } from './streak/streak';
import { showToast } from './toast';

const STATUS_KEY = {
  missed: 'archive.missed',
  today: 'archive.today',
  frozen: 'archive.frozen',
  future: 'archive.future',
} as const satisfies Partial<Record<DayCell['status'], string>>;

/** Escape catalogue text before it goes into innerHTML. */
const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

export interface RetentionHooks {
  /** Play (or show) the daily for a date key. Today's key plays normally. */
  playDaily: (key: string) => void;
  goHome: () => void;
  click: () => void;
}

/** Saves with all retention fields filled (guaranteed by normalizeRetention). */
type Full = SaveData & Required<Pick<SaveData, 'stats' | 'achievements' | 'freezes' | 'frozenDays'>>;

/**
 * Daily archive, stats screen, achievements and streak savers.
 * Owns its screens; the game controller only calls the small hooks below.
 */
export class Retention {
  private save: Full;
  private view = monthOf(todayKey());

  constructor(save: SaveData, private hooks: RetentionHooks) {
    const { seeded } = normalizeRetention(save);
    this.save = save as Full;
    // Existing players: unlock what they already earned, quietly (no toast burst).
    if (seeded || !Object.keys(this.save.achievements).length) this.evaluate(undefined, true);

    onTap($('btn-stats'), () => this.openStats());
    onTap($('btn-archive'), () => this.openArchive());
    onTap($('btn-to-archive'), () => this.openArchive());
    onTap($('btn-stats-back'), () => this.hooks.goHome());
    onTap($('btn-archive-back'), () => this.hooks.goHome());
    onTap($('btn-month-prev'), () => this.page(-1));
    onTap($('btn-month-next'), () => this.page(1));
    $('cal').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-key]');
      if (b && !b.disabled) this.hooks.playDaily(b.dataset.key!);
    });
  }

  // ---------- Streak ----------

  private get streakState(): StreakState {
    const s = this.save;
    return { streak: s.streak, bestStreak: s.bestStreak, lastDaily: s.lastDaily, freezes: s.freezes, frozenDays: s.frozenDays };
  }

  private applyStreak(st: StreakState): void {
    Object.assign(this.save, st);
  }

  /** Call when showing home: spends a saver on a single missed day, or ends the streak. */
  reconcile(today: string): void {
    const r = reconcile(this.streakState, today);
    this.applyStreak(r.state);
    if (r.usedFreeze) {
      persist(this.save);
      showToast('❄️', t('toast.saved'), t('toast.savedBody'));
      this.evaluate();
    }
  }

  /** Today's daily was cleared. Never call for archive plays. */
  completeDaily(today: string): void {
    const r = completeDaily(this.streakState, today);
    this.applyStreak(r.state);
    if (r.usedFreeze) showToast('❄️', t('toast.saved'), t('toast.savedBody'));
    if (r.earnedFreeze) showToast('❄️', t('toast.earned'), tn('toast.earnedBody', r.state.streak));
  }

  /** Home line under the buttons. */
  streakLine(): string {
    const s = this.save;
    const parts: string[] = [];
    if (s.streak > 0) parts.push(tn('streak.days', s.streak));
    if (s.streak > 0 && s.bestStreak > s.streak) parts.push(t('streak.best', { n: s.bestStreak }));
    if (s.freezes > 0) parts.push(tn('streak.savers', s.freezes));
    return parts.join(t('sep'));
  }

  // ---------- Stats + achievements ----------

  /** Fold one finished/abandoned game into lifetime stats, then check achievements. */
  recordGame(g: GameResult): void {
    this.save.stats = recordGame(this.save.stats, g);
    this.evaluate(g);
    persist(this.save);
  }

  /** Re-check achievements outside a game (e.g. after a Collection purchase). */
  check(): void {
    this.evaluate();
    persist(this.save);
  }

  private evaluate(last?: GameResult, silent = false): void {
    const s = this.save;
    const nextLevel = last?.mode === 'endless' && last.outcome === 'win' && last.level ? last.level + 1 : 0;
    const ctx: AchievementContext = {
      stats: s.stats,
      daily: s.daily,
      streak: s.streak,
      bestStreak: s.bestStreak,
      bestLevel: Math.max(s.bestLevel, s.level, nextLevel),
      freezes: s.freezes,
      frozenDays: s.frozenDays,
      purchases: s.progression?.owned?.length ?? 0,
      last,
    };
    const today = todayKey();
    for (const a of newlyUnlocked(ctx, s.achievements)) {
      s.achievements[a.id] = today;
      if (!silent) showToast(a.icon, t('toast.achievement'), achievementText(a.id).title);
    }
  }

  openStats(): void {
    this.hooks.click();
    this.renderStats();
    showScreen('stats');
    $('stats-body').scrollTop = 0;
  }

  private renderStats(): void {
    const s = this.save;
    const v = summarize(s.stats as StatsData, s);
    const tile = (n: string | number, label: string): string =>
      `<div class="stat"><strong dir="ltr">${typeof n === 'number' ? fmtNum(n) : n}</strong><span>${esc(label)}</span></div>`;
    const maxStars = Math.max(1, ...v.stars.slice(1));
    const bars = [3, 2, 1]
      .map((n) => {
        const c = v.stars[n];
        const w = Math.max(8, Math.round((c / maxStars) * 100));
        const sr = t('stats.barAria', { stars: tn('stars', n), dailies: tn('dailies', c) });
        return `<li><span class="bar-label" aria-hidden="true">${'⭐'.repeat(n)}</span><span class="bar-track"><span class="bar s${n}" style="width:${w}%" aria-hidden="true">${fmtNum(c)}</span></span><span class="sr-only">${esc(sr)}</span></li>`;
      })
      .join('');
    const times = v.bestTimes.length
      ? `<ul class="times">${v.bestTimes.map((b) => `<li><span dir="ltr">${fmtNum(b.size)}×${fmtNum(b.size)}</span><strong>${fmtTime(b.ms)}</strong></li>`).join('')}</ul>`
      : `<p class="empty">${esc(t('stats.noTimes'))}</p>`;
    const got = Object.keys(s.achievements).length;
    const ach = ACHIEVEMENTS.map((a) => {
      const on = a.id in s.achievements;
      const { title, hint } = achievementText(a.id);
      return `<li class="ach${on ? ' on' : ''}"><span class="ach-icon" aria-hidden="true">${on ? a.icon : '🔒'}</span><strong><span class="sr-only">${esc(t(on ? 'stats.unlocked' : 'stats.locked'))}</span>${esc(title)}</strong><span>${esc(hint)}</span></li>`;
    }).join('');

    $('stats-body').innerHTML = `
      <div class="stat-grid">
        ${tile(v.played, t('stats.played'))}${tile(v.won, t('stats.won'))}${tile(fmtPercent(v.winRate / 100), t('stats.winRate'))}
        ${tile(v.streak, t('stats.streak'))}${tile(v.bestStreak, t('stats.bestStreak'))}${tile(s.freezes, t('stats.savers'))}
        ${tile(v.shoos, t('stats.shoos'))}${tile(v.bestCombo > 1 ? `×${fmtNum(v.bestCombo)}` : '–', t('stats.bestCombo'))}${tile(v.dailies, t('stats.dailies'))}
      </div>
      <h2 class="section">${esc(t('stats.dailyStars'))}</h2>
      ${v.dailies ? `<ol class="bars">${bars}</ol>` : `<p class="empty">${esc(t('stats.noDailies'))}</p>`}
      <h2 class="section">${esc(t('stats.bestTimes'))}</h2>
      ${times}
      <h2 class="section">${esc(t('stats.achievements'))} <small>${esc(t('play.progress', { done: got, total: ACHIEVEMENTS.length }))}</small></h2>
      <ul class="ach-grid">${ach}</ul>`;
  }

  // ---------- Archive ----------

  openArchive(): void {
    this.hooks.click();
    $('result').hidden = true;
    this.view = monthOf(todayKey());
    this.renderArchive();
    showScreen('archive');
  }

  private page(by: number): void {
    this.hooks.click();
    this.view = shiftMonth(this.view.year, this.view.month, by);
    this.renderArchive();
  }

  private renderArchive(): void {
    const today = todayKey();
    const m = buildMonth(this.view.year, this.view.month, today, this.save.daily, this.save.frozenDays);
    $('month-label').textContent = fmtDate(m.year, m.month, 1, { month: 'long', year: 'numeric' });
    $('cal-head').replaceChildren(
      ...weekdayInitials().map((d) => {
        const el = document.createElement('span');
        el.textContent = d;
        return el;
      }),
    );
    ($('btn-month-prev') as HTMLButtonElement).disabled = !m.hasPrev;
    ($('btn-month-next') as HTMLButtonElement).disabled = !m.hasNext;
    const done = m.days.filter((d) => d.status === 'done').length;
    const open = m.days.filter((d) => d.status !== 'future' && d.status !== 'before').length;
    $('archive-sub').textContent = t('archive.played', { done, open });

    const cells: string[] = Array.from({ length: m.lead }, () => '<span class="day blank" aria-hidden="true"></span>');
    for (const d of m.days) {
      const date = fmtDate(m.year, m.month, d.day, { month: 'short', day: 'numeric' });
      const num = fmtNum(d.day);
      if (d.status === 'before') {
        cells.push(`<span class="day before" aria-hidden="true">${num}</span>`);
        continue;
      }
      const status = d.status === 'done' ? tn('stars', d.stars) : t(STATUS_KEY[d.status]);
      const label = esc(t(d.status === 'done' && d.archive ? 'archive.dayArchive' : 'archive.day', { n: d.number, date, status }));
      const mark =
        d.status === 'done'
          ? `<span class="day-stars">${'★'.repeat(d.stars)}${'☆'.repeat(3 - d.stars)}</span>`
          : d.status === 'frozen'
            ? '<span class="day-mark">❄️</span>'
            : d.status === 'missed'
              ? '<span class="day-mark">·</span>'
              : '';
      const cls = `day ${d.status}${d.archive ? ' arch' : ''}${d.key === today ? ' is-today' : ''}`;
      cells.push(
        `<button class="${cls}" data-key="${d.key}" aria-label="${label}"${d.status === 'future' ? ' disabled' : ''}><span class="day-num" aria-hidden="true">${num}</span><span aria-hidden="true">${mark}</span></button>`,
      );
    }
    $('cal').innerHTML = cells.join('');
  }

  /** Short label for an archive daily, e.g. "Daily #12 · archive". */
  static label(key: string, archive: boolean): string {
    return t(archive ? 'daily.archive' : 'daily', { n: dailyNumber(key) });
  }
}

import { dailyNumber } from '../core/daily';
import { formatTime } from '../core/share';
import { persist, type SaveData } from '../platform/storage';
import { $, onTap, showScreen } from '../ui/dom';
import { ACHIEVEMENTS, newlyUnlocked, type AchievementContext } from './achievements/achievements';
import { buildMonth, monthOf, shiftMonth, type DayCell } from './archive/calendar';
import { todayKey } from './clock';
import { normalizeRetention } from './stats/migrate';
import { recordGame, summarize, type GameResult, type StatsData } from './stats/stats';
import { completeDaily, reconcile, type StreakState } from './streak/streak';
import { showToast } from './toast';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const STATUS_LABEL: Record<DayCell['status'], string> = {
  done: '',
  missed: 'missed, tap to play',
  today: "today's puzzle",
  frozen: 'covered by a streak saver, tap to play',
  future: 'not yet',
  before: '',
};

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
      showToast('❄️', 'Streak saved!', 'A streak saver covered the day you missed.');
      this.evaluate();
    }
  }

  /** Today's daily was cleared. Never call for archive plays. */
  completeDaily(today: string): void {
    const r = completeDaily(this.streakState, today);
    this.applyStreak(r.state);
    if (r.usedFreeze) showToast('❄️', 'Streak saved!', 'A streak saver covered the day you missed.');
    if (r.earnedFreeze) showToast('❄️', 'Streak saver earned', `${r.state.streak} days in a row! Miss one day and it keeps your streak.`);
  }

  /** Home line under the buttons. */
  streakLine(): string {
    const s = this.save;
    const parts: string[] = [];
    if (s.streak > 0) parts.push(`🔥 ${s.streak}-day streak${s.bestStreak > s.streak ? ` · best ${s.bestStreak}` : ''}`);
    if (s.freezes > 0) parts.push(`❄️ ${s.freezes} saver${s.freezes === 1 ? '' : 's'}`);
    return parts.join(' · ');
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
      if (!silent) showToast(a.icon, 'Achievement unlocked', a.title);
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
      `<div class="stat"><strong>${n}</strong><span>${label}</span></div>`;
    const maxStars = Math.max(1, ...v.stars.slice(1));
    const bars = [3, 2, 1]
      .map((n) => {
        const c = v.stars[n];
        const w = Math.max(8, Math.round((c / maxStars) * 100));
        return `<li><span class="bar-label" aria-hidden="true">${'⭐'.repeat(n)}</span><span class="bar-track"><span class="bar s${n}" style="width:${w}%">${c}</span></span><span class="sr-only">${n} star${n === 1 ? '' : 's'}: ${c} ${c === 1 ? 'daily' : 'dailies'}</span></li>`;
      })
      .join('');
    const times = v.bestTimes.length
      ? `<ul class="times">${v.bestTimes.map((t) => `<li><span>${t.size}×${t.size}</span><strong>${formatTime(t.ms)}</strong></li>`).join('')}</ul>`
      : '<p class="empty">Clear a board to set your first time.</p>';
    const got = Object.keys(s.achievements).length;
    const ach = ACHIEVEMENTS.map((a) => {
      const on = a.id in s.achievements;
      return `<li class="ach${on ? ' on' : ''}" aria-label="${a.title}, ${on ? 'unlocked' : `locked. ${a.hint}`}"><span class="ach-icon" aria-hidden="true">${on ? a.icon : '🔒'}</span><strong aria-hidden="true">${a.title}</strong><span aria-hidden="true">${a.hint}</span></li>`;
    }).join('');

    $('stats-body').innerHTML = `
      <div class="stat-grid">
        ${tile(v.played, 'Played')}${tile(v.won, 'Won')}${tile(`${v.winRate}%`, 'Win rate')}
        ${tile(v.streak, 'Streak')}${tile(v.bestStreak, 'Best streak')}${tile(s.freezes, 'Savers')}
        ${tile(v.shoos.toLocaleString('en-US'), 'Shoos cleared')}${tile(v.bestCombo > 1 ? `×${v.bestCombo}` : '–', 'Best combo')}${tile(v.dailies, 'Dailies')}
      </div>
      <h2 class="section">Daily stars</h2>
      ${v.dailies ? `<ol class="bars">${bars}</ol>` : '<p class="empty">Finish a Daily to start your chart.</p>'}
      <h2 class="section">Best times</h2>
      ${times}
      <h2 class="section">Achievements <small>${got} / ${ACHIEVEMENTS.length}</small></h2>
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
    $('month-label').textContent = `${MONTHS[m.month]} ${m.year}`;
    ($('btn-month-prev') as HTMLButtonElement).disabled = !m.hasPrev;
    ($('btn-month-next') as HTMLButtonElement).disabled = !m.hasNext;
    const done = m.days.filter((d) => d.status === 'done').length;
    const open = m.days.filter((d) => d.status !== 'future' && d.status !== 'before').length;
    $('archive-sub').textContent = `${done} of ${open} played`;

    const cells: string[] = Array.from({ length: m.lead }, () => '<span class="day blank" aria-hidden="true"></span>');
    for (const d of m.days) {
      const date = `${MONTHS[m.month].slice(0, 3)} ${d.day}`;
      if (d.status === 'before') {
        cells.push(`<span class="day before" aria-hidden="true">${d.day}</span>`);
        continue;
      }
      const label =
        d.status === 'done'
          ? `Daily #${d.number}, ${date}, ${d.stars} star${d.stars === 1 ? '' : 's'}${d.archive ? ', archive play' : ''}`
          : `Daily #${d.number}, ${date}, ${STATUS_LABEL[d.status]}`;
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
        `<button class="${cls}" data-key="${d.key}" aria-label="${label}"${d.status === 'future' ? ' disabled' : ''}><span class="day-num" aria-hidden="true">${d.day}</span><span aria-hidden="true">${mark}</span></button>`,
      );
    }
    $('cal').innerHTML = cells.join('');
  }

  /** Short label for an archive daily, e.g. "Daily #12 · archive". */
  static label(key: string, archive: boolean): string {
    return `Daily #${dailyNumber(key)}${archive ? ' · archive' : ''}`;
  }
}

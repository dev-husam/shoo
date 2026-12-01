import { dailyNumber, dailySeed, levelSeed, localDateKey, prevDateKey } from '../core/daily';
import { DAILY_SPEC, generate, specForLevel } from '../core/generator';
import { MAX_HEARTS, Session, type Mode } from '../core/session';
import { dailyShareText, formatTime } from '../core/share';
import { sfxBump, sfxClick, sfxLose, sfxShoo, sfxWin, setSoundEnabled, suspendAudio } from '../audio/sfx';
import { bindTaps } from '../input/pointer';
import { COACH_TIPS, pickCoachTip } from './coach';
import type { Board } from '../core/types';
import { haptic, shareText } from '../platform/feedback';
import { flush, persist, type SaveData } from '../platform/storage';
import { Renderer } from '../render/renderer';
import { currentTheme } from '../render/theme';
import { $, onTap, showScreen } from '../ui/dom';
import { Collection } from '../features/progression/collection';
import { completesChapter } from '../features/progression/economy';
import { applyCosmetics, awardWin, hideAward, hudPrefix, renderHomeProgress, showAward } from '../features/progression/ui';

const SPEAKER = '<path d="M4 9v6h4l5 4V5L8 9H4z"/>';
const SOUND_ON = `<svg viewBox="0 0 24 24">${SPEAKER}<path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/></svg>`;
const SOUND_OFF = `<svg viewBox="0 0 24 24">${SPEAKER}<path d="M17 9l5 6M22 9l-5 6"/></svg>`;
const HAPTIC_ICON = '<svg viewBox="0 0 24 24"><rect x="7" y="3" width="10" height="18" rx="2.5"/><path d="M3 8v8M21 8v8"/></svg>';

/** Wires pure game state (core/) to rendering, input, audio, storage and DOM screens. */
export class Game {
  private renderer: Renderer;
  private session: Session | null = null;
  private dateKey = localDateKey();
  private timerId = 0;
  private coachDefault: string | null = null;
  private collection: Collection;

  constructor(private save: SaveData) {
    const canvas = $<HTMLCanvasElement>('board');
    this.renderer = new Renderer(canvas, currentTheme());
    bindTaps(canvas, (x, y) => this.onBoardTap(x, y));
    setSoundEnabled(save.sound);

    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => this.renderer.setTheme(currentTheme()));
    document.addEventListener('visibilitychange', () => this.onVisibility());

    onTap($('btn-play'), () => this.start('endless'));
    onTap($('btn-daily'), () => this.start('daily'));
    onTap($('btn-back'), () => this.goHome());
    onTap($('btn-home'), () => this.goHome());
    onTap($('btn-hint'), () => this.useHint());
    onTap($('btn-next'), () => this.onNext());
    onTap($('btn-share'), () => void this.share());
    onTap($('btn-sound'), () => this.toggle('sound'));
    onTap($('btn-haptics'), () => this.toggle('haptics'));

    this.collection = new Collection(save, () => this.onCosmetics(), () => this.feedback('click'), () => this.goHome());
    onTap($('btn-collection'), () => this.collection.open());
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => this.onCosmetics(false));
    applyCosmetics(save, this.renderer);

    this.renderHome();
  }

  /** Equipped skin/theme changed (or system dark mode flipped): re-apply and save. */
  private onCosmetics(save = true): void {
    applyCosmetics(this.save, this.renderer);
    this.collection.refresh();
    if (save) flush(this.save);
  }

  // ---------- Home ----------

  private renderHome(): void {
    this.dateKey = localDateKey();
    const s = this.save;
    // A missed day breaks the streak (checked lazily on open).
    if (s.lastDaily && s.lastDaily !== this.dateKey && s.lastDaily !== prevDateKey(this.dateKey)) s.streak = 0;

    $('play-sub').textContent = `Level ${s.level}`;
    const n = dailyNumber(this.dateKey);
    const done = s.daily[this.dateKey];
    $('daily-label').textContent = `Daily #${n}`;
    $('daily-sub').textContent = done ? `Done ✓  ${formatTime(done.ms)} · tap to share` : 'New puzzle every day';
    $('streak').textContent = s.streak > 0 ? `🔥 ${s.streak}-day streak${s.bestStreak > s.streak ? ` · best ${s.bestStreak}` : ''}` : '';
    $('btn-sound').innerHTML = s.sound ? SOUND_ON : SOUND_OFF;
    $('btn-sound').classList.toggle('off', !s.sound);
    $('btn-haptics').innerHTML = HAPTIC_ICON;
    $('btn-haptics').classList.toggle('off', !s.haptics);
    $('btn-sound').setAttribute('aria-pressed', String(s.sound));
    $('btn-haptics').setAttribute('aria-pressed', String(s.haptics));
    renderHomeProgress(s);
  }

  private goHome(): void {
    this.feedback('click');
    this.stopTimer();
    this.session = null;
    $('result').hidden = true;
    this.renderer.setPaused(true);
    this.renderHome();
    showScreen('home');
  }

  private toggle(key: 'sound' | 'haptics'): void {
    this.save[key] = !this.save[key];
    if (key === 'sound') setSoundEnabled(this.save.sound);
    persist(this.save);
    this.feedback('click');
    this.renderHome();
  }

  // ---------- Play ----------

  private start(mode: Mode): void {
    this.feedback('click');
    this.dateKey = localDateKey();
    if (mode === 'daily' && this.save.daily[this.dateKey]) {
      this.showDailyDone();
      return;
    }
    const board =
      mode === 'daily'
        ? generate(DAILY_SPEC, dailySeed(this.dateKey))
        : generate(specForLevel(this.save.level), levelSeed(this.save.level));
    this.session = new Session(board, mode);
    $('result').hidden = true;
    $('hud-title').textContent = mode === 'daily' ? `Daily #${dailyNumber(this.dateKey)}` : `Level ${this.save.level}`;
    $('coach').classList.toggle('gone', this.save.tutorialDone || mode === 'daily');
    this.coachMechanic(board);
    showScreen('play');
    this.renderer.setPaused(false);
    this.renderer.load(board);
    this.updateHud();
    this.startTimer();
  }

  private onBoardTap(x: number, y: number): void {
    const s = this.session;
    if (!s || s.over) return;
    const cell = this.renderer.cellAt(x, y);
    if (!cell) return;
    const ev = s.tap(cell[0], cell[1], performance.now());
    if (ev.kind === 'exit') {
      this.renderer.exit(ev.piece.id);
      this.feedback('shoo', ev.combo);
      if (!this.save.tutorialDone && s.mode === 'endless' && s.alive.size < s.total) {
        this.save.tutorialDone = true;
        $('coach').classList.add('gone');
        persist(this.save);
      }
      if (ev.won) setTimeout(() => this.onWin(), 420);
      if (ev.unlocked !== undefined) this.renderer.unlock(ev.unlocked);
    } else if (ev.kind === 'wake') {
      this.renderer.wake(ev.piece.id);
      this.feedback('click');
    } else if (ev.kind === 'locked') {
      this.renderer.shake(ev.piece.id);
      this.feedback('click');
    } else if (ev.kind === 'bump') {
      this.renderer.bump(ev.piece.id, ev.steps, ev.blocker);
      this.feedback('bump');
      $('hearts').classList.remove('hit');
      void $('hearts').offsetWidth; // restart CSS animation
      $('hearts').classList.add('hit');
      if (ev.lost) setTimeout(() => this.onLose(), 450);
    }
    this.updateHud();
  }

  /** One-time coach tip the first time a board has a new special piece (both modes). */
  private coachMechanic(board: Board): void {
    const coach = $('coach');
    this.coachDefault ??= coach.innerHTML;
    const seen = this.save.seenKinds ?? [];
    const tip = pickCoachTip(board, seen);
    if (!tip) {
      coach.innerHTML = this.coachDefault;
      return;
    }
    coach.innerHTML = COACH_TIPS[tip];
    coach.classList.remove('gone');
    this.save.seenKinds = [...seen, tip];
    persist(this.save);
  }

  private useHint(): void {
    const p = this.session?.hint();
    if (!p) return;
    this.feedback('click');
    this.renderer.hint(p.id);
    this.updateHud();
  }

  private updateHud(): void {
    const s = this.session;
    if (!s) return;
    $('hud-sub').textContent = `${s.total - s.alive.size} / ${s.total}`;
    if (s.mode === 'endless') $('hud-sub').prepend(hudPrefix(this.save.level));
    const hearts = $('hearts');
    if (s.usesHearts) {
      hearts.innerHTML = Array.from({ length: MAX_HEARTS }, (_, i) => `<span class="${i < s.hearts ? '' : 'lost'}">❤️</span>`).join('');
      hearts.setAttribute('aria-label', `${s.hearts} of ${MAX_HEARTS} hearts left`);
    } else {
      hearts.textContent = s.bumps ? `💥 ${s.bumps}` : '';
      hearts.setAttribute('aria-label', `${s.bumps} bumps`);
    }
  }

  private startTimer(): void {
    this.stopTimer();
    const tick = (): void => {
      if (this.session) $('timer').textContent = formatTime(this.session.elapsed(performance.now()));
    };
    tick();
    this.timerId = window.setInterval(tick, 500);
  }

  private stopTimer(): void {
    clearInterval(this.timerId);
  }

  // ---------- Results ----------

  private onWin(): void {
    const s = this.session;
    if (!s) return;
    this.stopTimer();
    this.feedback('win');
    const ms = s.elapsed(performance.now());
    const stars = s.stars();

    if (s.mode === 'endless') {
      const cleared = this.save.level;
      const award = awardWin(this.save, { stars, bestCombo: s.bestCombo, chapterDone: completesChapter(cleared) });
      this.save.level++;
      this.save.bestLevel = Math.max(this.save.bestLevel, this.save.level);
      persist(this.save);
      this.openResult({
        stars,
        title: ['', 'Cleared!', 'Nice!', 'Flawless!'][stars],
        body: `${formatTime(ms)} · ${s.bumps} bump${s.bumps === 1 ? '' : 's'}${s.bestCombo > 1 ? ` · combo ×${s.bestCombo + 1}` : ''}`,
        next: `Level ${this.save.level}`,
        share: false,
      });
      showAward(this.save, award, cleared);
    } else {
      const key = this.dateKey;
      if (this.save.lastDaily === prevDateKey(key)) this.save.streak++;
      else if (this.save.lastDaily !== key) this.save.streak = 1;
      this.save.lastDaily = key;
      this.save.bestStreak = Math.max(this.save.bestStreak, this.save.streak);
      this.save.daily[key] = { bumps: s.bumps, hints: s.hints, ms, log: s.log.slice() };
      const award = awardWin(this.save, { stars, bestCombo: s.bestCombo, daily: true });
      flush(this.save);
      this.showDailyDone(stars);
      showAward(this.save, award);
    }
  }

  private showDailyDone(stars?: number): void {
    const r = this.save.daily[this.dateKey];
    if (!r) return;
    const st = stars ?? Math.max(1, 3 - r.bumps - r.hints);
    this.openResult({
      stars: st,
      title: `Daily #${dailyNumber(this.dateKey)}`,
      body: `${formatTime(r.ms)} · ${r.bumps} bump${r.bumps === 1 ? '' : 's'}\n🔥 ${this.save.streak}-day streak\nNew puzzle at midnight.`,
      next: 'Keep playing',
      share: true,
    });
  }

  private onLose(): void {
    this.stopTimer();
    this.feedback('lose');
    this.openResult({ stars: 0, title: 'Out of hearts', body: 'The shoos win this round.\nSame board, fresh hearts?', next: 'Try again', share: false });
  }

  private openResult(o: { stars: number; title: string; body: string; next: string; share: boolean }): void {
    $('result-stars').innerHTML = o.stars ? [1, 2, 3].map((i) => `<span class="${i <= o.stars ? '' : 'dim'}">⭐</span>`).join('') : '💔';
    $('result-title').textContent = o.title;
    $('result-body').textContent = o.body;
    $('btn-next').textContent = o.next;
    $('btn-share').hidden = !o.share;
    $('toast').textContent = '';
    hideAward();
    $('result').hidden = false;
    $('btn-next').focus({ preventScroll: true });
  }

  private onNext(): void {
    const s = this.session;
    // Daily done → jump into endless. Lost endless → retry same level. Won endless → next level.
    if (!s || s.mode === 'daily') this.start('endless');
    else this.start(s.mode);
  }

  private async share(): Promise<void> {
    const r = this.save.daily[this.dateKey];
    if (!r) return;
    const text = dailyShareText({
      number: dailyNumber(this.dateKey),
      stars: Math.max(1, 3 - r.bumps - r.hints),
      bumps: r.bumps,
      hints: r.hints,
      ms: r.ms,
      streak: this.save.streak,
      log: r.log,
    });
    const how = await shareText(text);
    $('toast').textContent = how === 'copied' ? 'Copied to clipboard!' : how === 'failed' ? 'Could not share' : '';
  }

  // ---------- Platform ----------

  private feedback(kind: 'click' | 'shoo' | 'bump' | 'win' | 'lose', combo = 0): void {
    const { haptics } = this.save;
    switch (kind) {
      case 'click':
        sfxClick();
        break;
      case 'shoo':
        sfxShoo(combo);
        if (haptics) haptic.tap();
        break;
      case 'bump':
        sfxBump();
        if (haptics) haptic.bump();
        break;
      case 'win':
        sfxWin();
        if (haptics) haptic.win();
        break;
      case 'lose':
        sfxLose();
        if (haptics) haptic.bump();
        break;
    }
  }

  private onVisibility(): void {
    const hidden = document.hidden;
    this.renderer.setPaused(hidden || !this.session);
    if (hidden) {
      suspendAudio();
      flush(this.save);
    } else if (!this.session) {
      this.renderHome(); // date may have rolled over while backgrounded
    }
  }
}

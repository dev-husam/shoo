import { dailyNumber, dailySeed, levelSeed } from '../core/daily';
import { DAILY_SPEC, generate, specForLevel } from '../core/generator';
import { MAX_HEARTS, Session, type Mode } from '../core/session';
import { dailyShareText } from '../core/share';
import { sfxBump, sfxClick, sfxLose, sfxShoo, sfxWin, setSoundEnabled, setSfxVolume, suspendAudio } from '../audio/sfx';
import { duckMusic, pauseMusic, resumeMusic, setMusicVolume, startMusic, stopMusic } from '../audio/music';
import { announce, describePiece, shooName } from '../features/a11y/announce';
import { BoardKeyboard } from '../features/a11y/keyboard';
import { prefsOf, wantsReducedMotion, type Prefs } from '../features/settings/prefs';
import { SettingsScreen } from '../features/settings/settings';
import { bindTaps } from '../input/pointer';
import { pickCoachTip } from './coach';
import { fmtNum, fmtTime, loadLocale, resolveLocale, setLocale, t, tn } from '../i18n';
import { applyLocale } from '../i18n/dom';
import type { Board } from '../core/types';
import { haptic, shareText } from '../platform/feedback';
import { flush, persist, type SaveData } from '../platform/storage';
import { Renderer } from '../render/renderer';
import { currentTheme } from '../render/theme';
import { $, onTap, showScreen } from '../ui/dom';
import { Collection } from '../features/progression/collection';
import { completesChapter } from '../features/progression/economy';
import { applyCosmetics, awardWin, chapterTitle, hideAward, renderHomeProgress, showAward } from '../features/progression/ui';
import { chapterOf } from '../features/progression/economy';
import { todayKey } from '../features/clock';
import { Retention } from '../features/retention';
import { normalizeRetention } from '../features/stats/migrate';

const HEART_PATH = '<path d="M12 20.5s-7.6-4.7-9.5-9.4C1.2 7.6 3.4 4 7 4c2.1 0 3.6 1.1 5 3 1.4-1.9 2.9-3 5-3 3.6 0 5.8 3.6 4.5 7.1-1.9 4.7-9.5 9.4-9.5 9.4z"/>';
const HEART = `<svg viewBox="0 0 24 24" aria-hidden="true">${HEART_PATH}</svg>`;
const HEART_LOST = `<svg class="lost" viewBox="0 0 24 24" aria-hidden="true">${HEART_PATH}</svg>`;
import type { Outcome } from '../features/stats/stats';

const REDUCE_MQ = matchMedia('(prefers-reduced-motion: reduce)');

/** Wires pure game state (core/) to rendering, input, audio, storage and DOM screens. */
export class Game {
  private renderer: Renderer;
  private session: Session | null = null;
  private dateKey = todayKey();
  private timerId = 0;
  private collection: Collection;
  /** Date key of the daily being played (today, or a past day from the archive). */
  private playKey = '';
  private archive = false;
  private recorded = false;
  private meta: Retention;
  private settings: SettingsScreen;
  private keyboard: BoardKeyboard;
  private reduceMotion = false;
  /** Last input came from the keyboard (so starting a level focuses the board). */
  private viaKeys = false;

  constructor(private save: SaveData) {
    const canvas = $<HTMLCanvasElement>('board');
    this.renderer = new Renderer(canvas, currentTheme());
    bindTaps(canvas, (x, y) => this.onBoardTap(x, y));
    setSoundEnabled(save.sound);
    this.keyboard = new BoardKeyboard(canvas, {
      size: () => this.session?.board.size ?? 6,
      moved: (r, c) => this.announceCell(r, c),
      tap: (r, c) => this.tapCell(r, c),
      hint: () => this.useHint(),
      undo: () => this.useUndo(),
      showFocus: (cell) => this.renderer.setFocus(cell),
    });
    this.settings = new SettingsScreen(save, {
      changed: (key, p) => this.onPrefChanged(key, p),
      reset: () => {
        // Refill the stats/achievement fields the reset cleared, and drop equipped cosmetics.
        normalizeRetention(this.save);
        this.onCosmetics(false);
        flush(this.save);
        this.feedback('click');
      },
      click: () => this.feedback('click'),
    });
    this.applyPrefs();
    REDUCE_MQ.addEventListener('change', () => this.applyPrefs());
    document.addEventListener('keydown', (e) => {
      this.viaKeys = true;
      if (e.key === 'Escape' && $('settings').classList.contains('active')) this.goHome();
    });
    document.addEventListener('pointerdown', () => (this.viaKeys = false));
    // iOS WebKit only applies :active press styles once a touch listener exists.
    document.addEventListener('touchstart', () => {}, { passive: true });
    // Music may only start from a user gesture.
    document.addEventListener('pointerdown', () => prefsOf(this.save).music && startMusic(), { once: true });

    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => this.renderer.setTheme(currentTheme()));
    document.addEventListener('visibilitychange', () => this.onVisibility());

    onTap($('btn-play'), () => this.start('endless'));
    onTap($('btn-daily'), () => this.start('daily'));
    onTap($('btn-back'), () => this.goHome());
    onTap($('btn-home'), () => this.goHome());
    onTap($('btn-hint'), () => this.useHint());
    onTap($('btn-next'), () => this.onNext());
    onTap($('btn-share'), () => void this.share());
    this.meta = new Retention(save, {
      playDaily: (key) => this.start('daily', key),
      goHome: () => this.goHome(),
      click: () => this.feedback('click'),
    });

    this.collection = new Collection(save, () => this.onCosmetics(), () => this.feedback('click'), () => this.goHome());
    onTap($('btn-collection'), () => this.collection.open());
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => this.onCosmetics(false));
    applyCosmetics(save, this.renderer);
    onTap($('btn-settings'), () => this.openSettings());
    onTap($('btn-settings-back'), () => this.goHome());
    onTap($('btn-undo'), () => this.useUndo());

    this.renderHome();
  }

  /** Equipped skin/theme changed (or system dark mode flipped): re-apply and save. */
  private onCosmetics(save = true): void {
    applyCosmetics(this.save, this.renderer);
    this.collection.refresh();
    if (save) this.meta.check(); // e.g. "first skin bought"
    if (save) flush(this.save);
  }

  // ---------- Home ----------

  private renderHome(): void {
    this.dateKey = todayKey();
    const s = this.save;
    // A missed day breaks the streak unless a streak saver covers it (checked lazily on open).
    this.meta.reconcile(this.dateKey);

    const n = dailyNumber(this.dateKey);
    const done = s.daily[this.dateKey];
    $('daily-label').textContent = t('daily', { n });
    $('daily-sub').textContent = done ? t('home.dailyDone', { time: fmtTime(done.ms) }) : t('home.dailyNew');
    $('btn-daily').classList.toggle('fresh', !done);
    $('streak').textContent = this.meta.streakLine();
    renderHomeProgress(s);
  }

  private goHome(): void {
    this.feedback('click');
    this.stopTimer();
    if (this.session && !this.session.over && this.session.alive.size < this.session.total) this.record('quit');
    this.session = null;
    $('result').hidden = true;
    this.renderer.setPaused(true);
    this.renderHome();
    showScreen('home');
  }

  // ---------- Settings ----------

  private openSettings(): void {
    this.feedback('click');
    this.settings.render();
    showScreen('settings');
    if (this.viaKeys) $('set-sound').focus();
  }

  private onPrefChanged(key: keyof Prefs, p: Prefs): void {
    persist(this.save);
    this.applyPrefs();
    if (key === 'lang') void this.relocalize();
    if (key === 'music') {
      if (p.music) startMusic();
      else stopMusic();
    }
  }

  /** Push saved settings into audio, renderer and the <html> classes. */
  private applyPrefs(): void {
    const p = prefsOf(this.save);
    setSoundEnabled(p.sound);
    setSfxVolume(p.sfxVol);
    setMusicVolume(p.musicVol);
    this.reduceMotion = wantsReducedMotion(p, REDUCE_MQ.matches);
    const cl = document.documentElement.classList;
    cl.toggle('hc', p.highContrast);
    cl.toggle('large-ui', p.largeUi);
    cl.toggle('reduce-motion', this.reduceMotion);
    cl.toggle('motion-full', p.reduceMotion === 'off');
    this.renderer.setOptions({ colorBlind: p.colorBlind, highContrast: p.highContrast, reduceMotion: this.reduceMotion });
  }

  /** Language changed in Settings: re-translate the markup and everything rendered from code. */
  private async relocalize(): Promise<void> {
    const pick = (): ReturnType<typeof resolveLocale> =>
      resolveLocale(this.save.lang, navigator.languages ?? [navigator.language]);
    const l = pick();
    await loadLocale(l);
    if (pick() !== l) return; // changed again while loading; the newer call applies it
    setLocale(l);
    applyLocale();
    this.settings.render();
    this.collection.relabel();
    this.renderHome();
  }

  // ---------- Play ----------

  private start(mode: Mode, key?: string): void {
    this.feedback('click');
    this.dateKey = todayKey();
    this.playKey = key ?? this.dateKey;
    this.archive = mode === 'daily' && this.playKey !== this.dateKey;
    this.recorded = false;
    if (mode === 'daily' && this.save.daily[this.playKey]) {
      this.showDailyDone();
      return;
    }
    const board =
      mode === 'daily'
        ? generate(DAILY_SPEC, dailySeed(this.playKey))
        : generate(specForLevel(this.save.level), levelSeed(this.save.level));
    this.session = new Session(board, mode);
    $('result').hidden = true;
    $('hud-title').textContent = mode === 'daily' ? Retention.label(this.playKey, this.archive) : t('level', { n: this.save.level });
    $('coach').classList.toggle('gone', this.save.tutorialDone || mode === 'daily');
    this.coachMechanic(board);
    showScreen('play');
    this.renderer.setPaused(false);
    this.renderer.load(board);
    this.keyboard.reset();
    this.updateHud();
    this.startTimer();
    if (prefsOf(this.save).music) startMusic();
    if (this.viaKeys) $('board').focus();
    announce(tn('sr.start', board.pieces.length, { title: $('hud-title').textContent ?? '' }));
  }

  private onBoardTap(x: number, y: number): void {
    const cell = this.renderer.cellAt(x, y);
    if (!cell) return;
    this.renderer.ripple(x, y);
    this.tapCell(cell[0], cell[1]);
  }

  private tapCell(r: number, c: number): void {
    const s = this.session;
    if (!s || s.over) return;
    const ev = s.tap(r, c, performance.now());
    if (ev.kind === 'exit') {
      this.renderer.exit(ev.piece.id);
      if (ev.combo > 0) this.renderer.comboPop(ev.piece.id, t('play.combo', { n: ev.combo + 1 }));
      this.feedback('shoo', ev.combo);
      const left = s.alive.size;
      const shoo = shooName(ev.piece);
      announce(
        ev.won
          ? t('sr.clearedWin', { shoo })
          : tn('sr.cleared', left, { shoo }) + (ev.combo > 0 ? ` ${t('sr.combo', { n: ev.combo + 1 })}` : ''),
      );
      if (!this.save.tutorialDone && s.mode === 'endless' && s.alive.size < s.total) {
        this.save.tutorialDone = true;
        $('coach').classList.add('gone');
        persist(this.save);
      }
      if (ev.won) {
        this.record('win');
        this.renderer.celebrate();
        // Let the confetti fly before the result card covers the board.
        setTimeout(() => this.onWin(), this.reduceMotion ? 420 : 900);
      }
      if (ev.unlocked !== undefined) this.renderer.unlock(ev.unlocked);
    } else if (ev.kind === 'wake') {
      this.renderer.wake(ev.piece.id);
      this.feedback('click');
      announce(t('sr.woke', { shoo: shooName(ev.piece) }));
    } else if (ev.kind === 'locked') {
      this.renderer.shake(ev.piece.id);
      this.feedback('click');
      announce(t('sr.locked', { shoo: shooName(ev.piece) }));
    } else if (ev.kind === 'bump') {
      this.renderer.bump(ev.piece.id, ev.steps, ev.blocker);
      this.feedback('bump');
      const blocker = s.board.pieces.find((q) => q.id === ev.blocker);
      const shoo = shooName(ev.piece);
      announce(
        (blocker ? t('sr.blockedBy', { shoo, other: shooName(blocker) }) : t('sr.blocked', { shoo })) +
          (s.usesHearts ? ` ${tn('sr.heartsLeft', s.hearts)}` : ''),
      );
      $('hearts').classList.remove('hit', 'heal');
      void $('hearts').offsetWidth; // restart CSS animation
      $('hearts').classList.add('hit');
      if (ev.lost) {
        this.record('loss');
        setTimeout(() => this.onLose(), 450);
      }
    }
    this.updateHud();
  }

  /** One-time coach tip the first time a board has a new special piece (both modes). */
  private coachMechanic(board: Board): void {
    const coach = $('coach');
    const seen = this.save.seenKinds ?? [];
    const tip = pickCoachTip(board, seen);
    if (!tip) {
      coach.textContent = t('coach.basics');
      return;
    }
    coach.textContent = t(`coach.${tip}`);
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
    announce(t('sr.hint', { piece: describePiece(p), r: p.r + 1, c: p.c + 1 }));
  }

  private useUndo(): void {
    const s = this.session;
    const u = s?.undo();
    if (!s || !u) return;
    this.feedback('click');
    if (u.kind === 'unexit') {
      this.renderer.unexit(u.piece.id);
      if (u.relocked !== undefined) this.renderer.relock(u.relocked);
      announce(tn(u.relocked !== undefined ? 'sr.undoRelock' : 'sr.undoShoo', s.alive.size, { shoo: shooName(u.piece) }));
    } else {
      this.renderer.unbump(u.piece.id);
      $('hearts').classList.remove('hit', 'heal');
      void $('hearts').offsetWidth;
      $('hearts').classList.add('heal');
      announce(tn('sr.undoHeart', s.hearts));
    }
    this.updateHud();
  }

  /** Screen-reader description of the keyboard focus cell. */
  private announceCell(r: number, c: number): void {
    const p = this.session?.pieceAt(r, c);
    announce(t('sr.cell', { r: r + 1, c: c + 1, what: p ? describePiece(p) : t('sr.empty') }));
  }

  private updateHud(): void {
    const s = this.session;
    if (!s) return;
    const progress = { done: s.total - s.alive.size, total: s.total };
    $('hud-sub').textContent =
      s.mode === 'endless'
        ? t('play.progressChapter', { ...progress, chapter: chapterTitle(chapterOf(this.save.level).index) })
        : t('play.progress', progress);
    ($('btn-undo') as HTMLButtonElement).disabled = !s.canUndo;
    $('btn-undo').classList.toggle('spent', s.undoUsed);
    const hearts = $('hearts');
    if (s.usesHearts) {
      hearts.innerHTML = Array.from({ length: MAX_HEARTS }, (_, i) => (i < s.hearts ? HEART : HEART_LOST)).join('');
      hearts.setAttribute('aria-label', tn('play.heartsAria', s.hearts, { max: MAX_HEARTS }));
    } else {
      hearts.textContent = s.bumps ? `💥 ${fmtNum(s.bumps)}` : '';
      hearts.setAttribute('aria-label', tn('play.bumpsAria', s.bumps));
    }
  }

  private startTimer(): void {
    this.stopTimer();
    const tick = (): void => {
      if (this.session) $('timer').textContent = fmtTime(this.session.elapsed(performance.now()));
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
        title: t((['result.cleared', 'result.cleared', 'result.nice', 'result.flawless'] as const)[stars]),
        body: [fmtTime(ms), tn('bumps', s.bumps), ...(s.bestCombo > 1 ? [t('result.combo', { n: s.bestCombo + 1 })] : [])].join(t('sep')),
        next: t('level', { n: this.save.level }),
        share: false,
      });
      showAward(this.save, award, cleared);
    } else {
      // Daily result + streak were saved by record('win') the moment the board cleared.
      // Archive plays earn star/combo coins but not the once-a-day Daily bonus.
      const award = awardWin(this.save, { stars, bestCombo: s.bestCombo, daily: !this.archive });
      flush(this.save);
      this.showDailyDone(stars);
      showAward(this.save, award);
    }
  }

  private showDailyDone(stars?: number): void {
    const r = this.save.daily[this.playKey];
    if (!r) return;
    const st = stars ?? Math.max(1, 3 - r.bumps - r.hints);
    const tail =
      r.archive || this.playKey !== this.dateKey
        ? t('result.archiveTail')
        : `${tn('streak.days', this.save.streak)}\n${t('result.midnight')}`;
    this.openResult({
      stars: st,
      title: Retention.label(this.playKey, !!r.archive),
      body: `${fmtTime(r.ms)}${t('sep')}${tn('bumps', r.bumps)}\n${tail}`,
      next: t('result.keepPlaying'),
      share: true,
    });
  }

  private onLose(): void {
    this.stopTimer();
    this.feedback('lose');
    this.openResult({ stars: 0, title: t('result.lostTitle'), body: t('result.lostBody'), next: t('result.tryAgain'), share: false });
  }

  private openResult(o: { stars: number; title: string; body: string; next: string; share: boolean }): void {
    $('result-stars').innerHTML = o.stars ? [1, 2, 3].map((i) => `<span class="${i <= o.stars ? '' : 'dim'}">⭐</span>`).join('') : '💔';
    $('result-title').textContent = o.title;
    $('result-body').textContent = o.body;
    $('btn-next').textContent = o.next;
    $('btn-share').hidden = !o.share;
    $('btn-to-archive').hidden = !o.share;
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
    const r = this.save.daily[this.playKey];
    if (!r) return;
    const text = dailyShareText({
      number: dailyNumber(this.playKey),
      stars: Math.max(1, 3 - r.bumps - r.hints),
      bumps: r.bumps,
      hints: r.hints,
      ms: r.ms,
      streak: this.save.streak,
      log: r.log,
      archive: !!r.archive,
    });
    const how = await shareText(text);
    $('toast').textContent = how === 'copied' ? t('result.copied') : how === 'failed' ? t('result.shareFailed') : '';
  }

  /** Save the outcome the moment a session ends (before any result animation), once per game. */
  private record(outcome: Outcome): void {
    const s = this.session;
    if (!s || this.recorded) return;
    this.recorded = true;
    const ms = s.elapsed(performance.now());
    if (outcome === 'win' && s.mode === 'daily' && !this.save.daily[this.playKey]) {
      this.save.daily[this.playKey] = { bumps: s.bumps, hints: s.hints, ms, log: s.log.slice(), ...(this.archive ? { archive: true } : {}) };
      if (!this.archive) this.meta.completeDaily(this.playKey);
    }
    this.meta.recordGame({
      mode: s.mode === 'daily' ? (this.archive ? 'archive' : 'daily') : 'endless',
      outcome,
      size: s.board.size,
      ms,
      bumps: s.bumps,
      hints: s.hints,
      cleared: s.total - s.alive.size,
      combo: s.bestCombo + 1,
      level: s.mode === 'endless' ? this.save.level : undefined,
      locks: s.board.pieces.filter((p) => p.kind === 'key' && !s.alive.has(p.id)).length,
      wakes: s.awake.size,
    });
  }

  // ---------- Platform ----------

  private feedback(kind: 'click' | 'shoo' | 'bump' | 'win' | 'lose', combo = 0): void {
    const { haptics } = this.save;
    switch (kind) {
      case 'click':
        sfxClick();
        if (haptics) haptic.tap();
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
        duckMusic();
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
      pauseMusic(0.05);
      suspendAudio();
      flush(this.save);
    } else {
      resumeMusic();
      if (!this.session) this.renderHome(); // date may have rolled over while backgrounded
    }
  }
}

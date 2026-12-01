import { dailyNumber, dailySeed, levelSeed, localDateKey, prevDateKey } from '../core/daily';
import { DAILY_SPEC, generate, specForLevel } from '../core/generator';
import { MAX_HEARTS, Session, type Mode } from '../core/session';
import { dailyShareText, formatTime } from '../core/share';
import { sfxBump, sfxClick, sfxLose, sfxShoo, sfxWin, setSoundEnabled, setSfxVolume, suspendAudio } from '../audio/sfx';
import { duckMusic, pauseMusic, resumeMusic, setMusicVolume, startMusic, stopMusic } from '../audio/music';
import { announce, describePiece, shooName } from '../features/a11y/announce';
import { BoardKeyboard } from '../features/a11y/keyboard';
import { prefsOf, wantsReducedMotion, type Prefs } from '../features/settings/prefs';
import { SettingsScreen } from '../features/settings/settings';
import { bindTaps } from '../input/pointer';
import { haptic, shareText } from '../platform/feedback';
import { flush, persist, type SaveData } from '../platform/storage';
import { Renderer } from '../render/renderer';
import { currentTheme } from '../render/theme';
import { $, onTap, showScreen } from '../ui/dom';

const REDUCE_MQ = matchMedia('(prefers-reduced-motion: reduce)');

/** Wires pure game state (core/) to rendering, input, audio, storage and DOM screens. */
export class Game {
  private renderer: Renderer;
  private session: Session | null = null;
  private dateKey = localDateKey();
  private timerId = 0;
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
    onTap($('btn-settings'), () => this.openSettings());
    onTap($('btn-settings-back'), () => this.goHome());
    onTap($('btn-undo'), () => this.useUndo());

    this.renderHome();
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
    showScreen('play');
    this.renderer.setPaused(false);
    this.renderer.load(board);
    this.keyboard.reset();
    this.updateHud();
    this.startTimer();
    if (prefsOf(this.save).music) startMusic();
    if (this.viaKeys) $('board').focus();
    announce(`${$('hud-title').textContent}. ${board.pieces.length} shoos to clear.`);
  }

  private onBoardTap(x: number, y: number): void {
    const cell = this.renderer.cellAt(x, y);
    if (cell) this.tapCell(cell[0], cell[1]);
  }

  private tapCell(r: number, c: number): void {
    const s = this.session;
    if (!s || s.over) return;
    const ev = s.tap(r, c, performance.now());
    if (ev.kind === 'exit') {
      this.renderer.exit(ev.piece.id);
      if (ev.combo > 0) this.renderer.comboPop(ev.piece.id, ev.combo + 1);
      this.feedback('shoo', ev.combo);
      const left = s.alive.size;
      announce(
        ev.won
          ? `${shooName(ev.piece)} cleared. Board clear!`
          : `${shooName(ev.piece)} cleared, ${left} left${ev.combo > 0 ? `, combo ×${ev.combo + 1}` : ''}.`,
      );
      if (!this.save.tutorialDone && s.mode === 'endless' && s.alive.size < s.total) {
        this.save.tutorialDone = true;
        $('coach').classList.add('gone');
        persist(this.save);
      }
      if (ev.won) {
        this.renderer.celebrate();
        // Let the confetti fly before the result card covers the board.
        setTimeout(() => this.onWin(), this.reduceMotion ? 420 : 900);
      }
    } else if (ev.kind === 'bump') {
      this.renderer.bump(ev.piece.id, ev.steps, ev.blocker);
      this.feedback('bump');
      const blocker = s.board.pieces.find((q) => q.id === ev.blocker);
      announce(
        `${shooName(ev.piece)} is blocked${blocker ? ` by ${shooName(blocker)}` : ''}.` +
          (s.usesHearts ? ` ${s.hearts} heart${s.hearts === 1 ? '' : 's'} left.` : ''),
      );
      $('hearts').classList.remove('hit', 'heal');
      void $('hearts').offsetWidth; // restart CSS animation
      $('hearts').classList.add('hit');
      if (ev.lost) setTimeout(() => this.onLose(), 450);
    }
    this.updateHud();
  }

  private useHint(): void {
    const p = this.session?.hint();
    if (!p) return;
    this.feedback('click');
    this.renderer.hint(p.id);
    this.updateHud();
    announce(`Hint: the ${describePiece(p)} in row ${p.r + 1}, column ${p.c + 1} can go.`);
  }

  private useUndo(): void {
    const s = this.session;
    const u = s?.undo();
    if (!s || !u) return;
    this.feedback('click');
    if (u.kind === 'unexit') {
      this.renderer.unexit(u.piece.id);
      announce(`Undone: ${shooName(u.piece)} is back. ${s.alive.size} left.`);
    } else {
      this.renderer.unbump(u.piece.id);
      $('hearts').classList.remove('hit', 'heal');
      void $('hearts').offsetWidth;
      $('hearts').classList.add('heal');
      announce(s.usesHearts ? `Undone: heart refunded. ${s.hearts} hearts.` : 'Undone: bump removed.');
    }
    this.updateHud();
  }

  /** Screen-reader description of the keyboard focus cell. */
  private announceCell(r: number, c: number): void {
    const p = this.session?.pieceAt(r, c);
    announce(`Row ${r + 1}, column ${c + 1}: ${p ? describePiece(p) : 'empty'}.`);
  }

  private updateHud(): void {
    const s = this.session;
    if (!s) return;
    $('hud-sub').textContent = `${s.total - s.alive.size} / ${s.total}`;
    ($('btn-undo') as HTMLButtonElement).disabled = !s.canUndo;
    $('btn-undo').classList.toggle('spent', s.undoUsed);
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
    } else {
      const key = this.dateKey;
      if (this.save.lastDaily === prevDateKey(key)) this.save.streak++;
      else if (this.save.lastDaily !== key) this.save.streak = 1;
      this.save.lastDaily = key;
      this.save.bestStreak = Math.max(this.save.bestStreak, this.save.streak);
      this.save.daily[key] = { bumps: s.bumps, hints: s.hints, ms, log: s.log.slice() };
      flush(this.save);
      this.showDailyDone(stars);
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

import { DC, DR, type Board, type Piece } from '../core/types';
import { bump, clamp01, easeInCubic, easeOutBack } from './anim';
import { Particles, Popups } from './particles';
import { buildPatterns } from './patterns';
import type { Theme } from './theme';

/** Accessibility / comfort switches from the settings screen. */
export interface RenderOptions {
  colorBlind: boolean;
  highContrast: boolean;
  reduceMotion: boolean;
}

/** Per-piece transient visual state. */
interface Fx {
  /** Exit animation start (ms) — piece slides off and is then hidden. */
  exitAt?: number;
  /** Blocked bump: start time and how many cells it travels before bouncing. */
  bumpAt?: number;
  bumpSteps?: number;
  /** Blocker shake start. */
  shakeAt?: number;
  /** Spawn pop-in start. */
  spawnAt?: number;
  /** Hint pulse start. */
  hintAt?: number;
  /** Undo: slides back onto the board (reverse of exit). */
  returnAt?: number;
}

const EXIT_MS = 380;
const BUMP_MS = 300;
const SHAKE_MS = 260;
const SPAWN_MS = 420;
const HINT_MS = 1400;
const RETURN_MS = 420;
const BOARD_SHAKE_MS = 280;
const DASH = [6, 5];
const NO_DASH: number[] = [];
const easeOutCubic = (t: number): number => 1 - (1 - t) ** 3;

/**
 * Canvas renderer with a dirty-flag loop: requestAnimationFrame only runs while
 * something is animating, so an idle board costs zero frames (battery friendly).
 */
export class Renderer {
  private ctx: CanvasRenderingContext2D;
  private dpr = 1;
  private w = 0;
  private h = 0;
  private cell = 0;
  private ox = 0;
  private oy = 0;
  private board: Board | null = null;
  private gone = new Set<number>();
  private fx = new Map<number, Fx>();
  private raf = 0;
  private dirty = false;
  private paused = false;
  private particles = new Particles();
  private popups = new Popups();
  private opts: RenderOptions = { colorBlind: false, highContrast: false, reduceMotion: false };
  private patterns: CanvasPattern[] = [];
  private boardShakeAt = -Infinity;
  private focus: [number, number] | null = null;

  constructor(
    private canvas: HTMLCanvasElement,
    private theme: Theme,
  ) {
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Canvas 2D unavailable');
    this.ctx = ctx;
    new ResizeObserver(() => this.resize()).observe(canvas.parentElement ?? canvas);
    this.resize();
  }

  setTheme(t: Theme): void {
    this.theme = t;
    this.invalidate();
  }

  setOptions(o: RenderOptions): void {
    this.opts = { ...o };
    this.patterns = o.colorBlind ? buildPatterns(this.ctx, this.cell, this.dpr) : [];
    if (o.reduceMotion) {
      this.particles.clear();
      this.popups.clear();
    }
    this.invalidate();
  }

  /** Keyboard focus cell (drawn as a dashed ring), or null to hide it. */
  setFocus(cell: [number, number] | null): void {
    this.focus = cell;
    this.invalidate();
  }

  /** Floating "×N combo!" label over a cleared piece. */
  comboPop(id: number, n: number): void {
    const p = this.pieceById(id);
    if (!p) return;
    const [x, y] = this.centreOf(p);
    // Keep the label inside the board so it never clips at the canvas edge.
    const half = this.cell * 1.7;
    const size = this.cell * (this.board?.size ?? 0);
    const cx = Math.max(this.ox + half, Math.min(this.ox + size - half, x));
    this.popups.add(performance.now(), cx, y, `×${n} combo!`);
    this.invalidate();
  }

  /** Win confetti fountain from the board. */
  celebrate(): void {
    if (this.opts.reduceMotion || !this.board) return;
    const n = this.board.size;
    this.particles.confetti(performance.now(), this.ox + (n * this.cell) / 2, this.oy + n * this.cell * 0.6, 120, this.cell, this.theme.pieces.length);
    this.invalidate();
  }

  /** Undo of a clear: the piece glides back in along its path. */
  unexit(id: number): void {
    this.gone.delete(id);
    const f = this.fxOf(id);
    f.exitAt = undefined;
    f.returnAt = performance.now();
    this.invalidate();
  }

  /** Undo of a bump: a little forgiving wiggle. */
  unbump(id: number): void {
    const f = this.fxOf(id);
    f.bumpAt = undefined;
    f.hintAt = performance.now() - HINT_MS * 0.55;
    this.invalidate();
  }

  setPaused(p: boolean): void {
    this.paused = p;
    if (!p) this.invalidate();
  }

  load(board: Board): void {
    this.board = board;
    this.gone.clear();
    this.fx.clear();
    this.particles.clear();
    this.popups.clear();
    this.focus = null;
    const now = performance.now();
    // Staggered pop-in, centre outwards.
    const mid = (board.size - 1) / 2;
    for (const p of board.pieces) {
      const d = Math.hypot(p.r - mid, p.c - mid);
      this.fx.set(p.id, { spawnAt: now + d * 45 });
    }
    this.resize();
  }

  exit(id: number): void {
    const now = performance.now();
    this.fxOf(id).exitAt = now;
    const p = this.pieceById(id);
    if (p && !this.opts.reduceMotion) {
      const [x, y] = this.centreOf(p);
      this.particles.burst(now, x, y, p.color, 10 + p.len * 4, this.cell, DC[p.dir], DR[p.dir]);
    }
    this.invalidate();
  }

  bump(id: number, steps: number, blocker: number): void {
    const now = performance.now();
    Object.assign(this.fxOf(id), { bumpAt: now, bumpSteps: steps });
    if (blocker >= 0) this.fxOf(blocker).shakeAt = now + BUMP_MS * 0.4;
    if (!this.opts.reduceMotion) this.boardShakeAt = now + BUMP_MS * 0.4;
    this.invalidate();
  }

  hint(id: number): void {
    this.fxOf(id).hintAt = performance.now();
    this.invalidate();
  }

  /** Map a client point to a board cell, or null if outside. */
  cellAt(clientX: number, clientY: number): [number, number] | null {
    if (!this.board) return null;
    const rect = this.canvas.getBoundingClientRect();
    const x = clientX - rect.left - this.ox;
    const y = clientY - rect.top - this.oy;
    const c = Math.floor(x / this.cell);
    const r = Math.floor(y / this.cell);
    if (r < 0 || c < 0 || r >= this.board.size || c >= this.board.size) return null;
    return [r, c];
  }

  invalidate(): void {
    this.dirty = true;
    if (!this.raf && !this.paused) this.raf = requestAnimationFrame(this.frame);
  }

  private pieceById(id: number): Piece | undefined {
    if (!this.board) return undefined;
    for (const p of this.board.pieces) if (p.id === id) return p;
    return undefined;
  }

  /** Canvas-space centre of a piece's body. */
  private centreOf(p: Piece): [number, number] {
    const k = (p.len - 1) / 2;
    return [this.ox + (p.c - DC[p.dir] * k + 0.5) * this.cell, this.oy + (p.r - DR[p.dir] * k + 0.5) * this.cell];
  }

  private fxOf(id: number): Fx {
    let f = this.fx.get(id);
    if (!f) this.fx.set(id, (f = {}));
    return f;
  }

  private resize(): void {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const r = parent.getBoundingClientRect();
    this.dpr = Math.min(window.devicePixelRatio || 1, 3);
    this.w = Math.max(1, Math.floor(r.width));
    this.h = Math.max(1, Math.floor(r.height));
    this.canvas.width = Math.floor(this.w * this.dpr);
    this.canvas.height = Math.floor(this.h * this.dpr);
    this.canvas.style.width = `${this.w}px`;
    this.canvas.style.height = `${this.h}px`;
    const n = this.board?.size ?? 6;
    this.cell = Math.floor(Math.min(this.w, this.h) / n);
    this.ox = Math.floor((this.w - this.cell * n) / 2);
    this.oy = Math.floor((this.h - this.cell * n) / 2);
    if (this.opts.colorBlind) this.patterns = buildPatterns(this.ctx, this.cell, this.dpr);
    this.invalidate();
  }

  private frame = (now: number): void => {
    this.raf = 0;
    if (!this.dirty || this.paused) return;
    this.dirty = false;
    const animating = this.draw(now);
    if (animating) this.invalidate();
  };

  /** Draws one frame; returns true if anything is still animating. */
  private draw(now: number): boolean {
    const { ctx, theme, board, cell } = this;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = theme.bg;
    ctx.fillRect(0, 0, this.w, this.h);
    if (!board) return false;

    const n = board.size;
    const size = cell * n;
    let animating = false;
    // Gentle whole-board shake on a bump.
    const st = (now - this.boardShakeAt) / BOARD_SHAKE_MS;
    if (st >= 0 && st < 1) {
      ctx.translate(Math.sin(st * Math.PI * 5) * (1 - st) * cell * 0.07, 0);
      animating = true;
    } else if (st < 0) animating = true;
    // Board well.
    ctx.fillStyle = theme.well;
    roundRect(ctx, this.ox, this.oy, size, size, cell * 0.28);
    ctx.fill();
    // Grid dots.
    ctx.fillStyle = theme.grid;
    for (let r = 0; r < n; r++)
      for (let c = 0; c < n; c++) {
        ctx.beginPath();
        ctx.arc(this.ox + (c + 0.5) * cell, this.oy + (r + 0.5) * cell, cell * 0.06, 0, Math.PI * 2);
        ctx.fill();
      }

    for (const p of board.pieces) {
      if (this.gone.has(p.id)) continue;
      const f = this.fx.get(p.id);
      let dx = 0;
      let dy = 0;
      let scale = 1;
      let alpha = 1;
      let hintGlow = 0;

      if (f?.spawnAt !== undefined) {
        const t = clamp01((now - f.spawnAt) / SPAWN_MS);
        scale = t <= 0 ? 0 : easeOutBack(t);
        if (t < 1) animating = true;
        else f.spawnAt = undefined;
      }
      if (f?.returnAt !== undefined) {
        const t = clamp01((now - f.returnAt) / RETURN_MS);
        const dist = (1 - easeOutCubic(t)) * (n + p.len + 1) * cell;
        dx += DC[p.dir] * dist;
        dy += DR[p.dir] * dist;
        alpha = 0.4 + 0.6 * t;
        if (t < 1) animating = true;
        else f.returnAt = undefined;
      }
      if (f?.exitAt !== undefined) {
        const t = clamp01((now - f.exitAt) / EXIT_MS);
        const dist = easeInCubic(t) * (n + p.len + 1) * cell;
        dx += DC[p.dir] * dist;
        dy += DR[p.dir] * dist;
        alpha = 1 - t * 0.6;
        if (t < 1) animating = true;
        else {
          this.gone.add(p.id);
          continue;
        }
      }
      if (f?.bumpAt !== undefined) {
        const t = clamp01((now - f.bumpAt) / BUMP_MS);
        const reach = ((f.bumpSteps ?? 0) + 0.22) * cell * bump(t);
        dx += DC[p.dir] * reach;
        dy += DR[p.dir] * reach;
        if (t < 1) animating = true;
        else f.bumpAt = undefined;
      }
      if (f?.shakeAt !== undefined) {
        const t = (now - f.shakeAt) / SHAKE_MS;
        if (t >= 0 && t < 1) {
          const k = Math.sin(t * Math.PI * 6) * (1 - t) * cell * 0.06;
          dx += DR[p.dir] !== 0 ? k : 0;
          dy += DC[p.dir] !== 0 ? k : 0;
        }
        if (t < 1) animating = true;
        else f.shakeAt = undefined;
      }
      if (f?.hintAt !== undefined) {
        const t = (now - f.hintAt) / HINT_MS;
        if (t < 1) {
          hintGlow = Math.sin(t * Math.PI * 3) ** 2 * (1 - t);
          animating = true;
        } else f.hintAt = undefined;
      }

      this.drawPiece(p, dx, dy, scale, alpha, hintGlow);
    }

    if (this.focus) {
      const [fr, fc] = this.focus;
      ctx.strokeStyle = theme.ink;
      ctx.lineWidth = Math.max(2, cell * 0.06);
      ctx.setLineDash(DASH);
      roundRect(ctx, this.ox + fc * cell + 2, this.oy + fr * cell + 2, cell - 4, cell - 4, cell * 0.22);
      ctx.stroke();
      ctx.setLineDash(NO_DASH);
    }
    if (this.particles.draw(ctx, now, theme.pieces)) animating = true;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (this.popups.draw(ctx, now, Math.min(30, cell * 0.36), theme.ink, theme.bg, this.opts.reduceMotion ? 0 : cell * 0.9)) animating = true;
    return animating;
  }

  private drawPiece(p: Piece, dx: number, dy: number, scale: number, alpha: number, glow: number): void {
    if (scale <= 0.01) return;
    const { ctx, cell, theme } = this;
    const pad = cell * 0.12;
    // Bounding box of the piece cells.
    const tailR = p.r - DR[p.dir] * (p.len - 1);
    const tailC = p.c - DC[p.dir] * (p.len - 1);
    const r0 = Math.min(p.r, tailR);
    const c0 = Math.min(p.c, tailC);
    const rows = Math.abs(p.r - tailR) + 1;
    const cols = Math.abs(p.c - tailC) + 1;
    const x = this.ox + c0 * cell + pad + dx;
    const y = this.oy + r0 * cell + pad + dy;
    const w = cols * cell - pad * 2;
    const h = rows * cell - pad * 2;
    const cx = x + w / 2;
    const cy = y + h / 2;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);
    ctx.translate(-cx, -cy);

    const rad = Math.min(w, h) * 0.42;
    // Hint halo.
    if (glow > 0) {
      ctx.strokeStyle = theme.hint;
      ctx.globalAlpha = alpha * glow;
      ctx.lineWidth = cell * 0.08;
      roundRect(ctx, x - cell * 0.06, y - cell * 0.06, w + cell * 0.12, h + cell * 0.12, rad + cell * 0.06);
      ctx.stroke();
      ctx.globalAlpha = alpha;
    }
    // Drop shade then body.
    ctx.fillStyle = theme.shade[p.color];
    roundRect(ctx, x, y + cell * 0.05, w, h, rad);
    ctx.fill();
    ctx.fillStyle = theme.pieces[p.color];
    roundRect(ctx, x, y, w, h, rad);
    ctx.fill();
    if (this.opts.highContrast) {
      ctx.strokeStyle = theme.ink;
      ctx.lineWidth = Math.max(2, cell * 0.05);
      ctx.stroke();
    }
    const pat = this.patterns[p.color];
    if (pat) {
      // Pattern space follows the piece so stripes don't slide while it moves.
      ctx.save();
      ctx.translate(x, y);
      ctx.fillStyle = pat;
      roundRect(ctx, 0, 0, w, h, rad);
      ctx.fill();
      ctx.restore();
    }

    // Head: chevron + eyes, in local space rotated to dir.
    const hx = this.ox + (p.c + 0.5) * cell + dx;
    const hy = this.oy + (p.r + 0.5) * cell + dy;
    ctx.translate(hx, hy);
    ctx.rotate((p.dir * Math.PI) / 2); // local "up" = travel direction
    const s = cell;
    // Chevron at the front.
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.lineWidth = s * 0.085;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-s * 0.16, -s * 0.12);
    ctx.lineTo(0, -s * 0.27);
    ctx.lineTo(s * 0.16, -s * 0.12);
    ctx.stroke();
    // Eyes behind the chevron.
    for (const ex of [-0.12, 0.12]) {
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(ex * s, s * 0.07, s * 0.085, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = theme.eye;
      ctx.beginPath();
      ctx.arc(ex * s, s * 0.05, s * 0.045, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

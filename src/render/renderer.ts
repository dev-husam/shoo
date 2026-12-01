import { DC, DR, type Board, type Piece } from '../core/types';
import { bump, clamp01, easeInCubic, easeOutBack } from './anim';
import { drawKey, drawPadlock, drawSleepyEyes, drawStone, drawZ } from './kinds';
import type { Theme } from './theme';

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
  /** Sleepy shoo woke up: a little hop. */
  wakeAt?: number;
  /** Lock opened: padlock pops off. */
  unlockAt?: number;
}

const EXIT_MS = 380;
const BUMP_MS = 300;
const SHAKE_MS = 260;
const SPAWN_MS = 420;
const HINT_MS = 1400;
const WAKE_MS = 320;
const UNLOCK_MS = 420;

/** Optional cosmetic layer (skins, see src/features/cosmetics). The default skin has no hooks. */
export interface SkinPainter {
  /** Decorates the body; ctx is clipped to the body shape. */
  body?(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, p: Piece, cell: number): void;
  /** Replaces the face: head-local space, origin at head-cell centre, −y = travel direction, s = cell size. */
  head?(ctx: CanvasRenderingContext2D, s: number, p: Piece, theme: Theme, asleep: boolean): void;
}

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
  /** Sleepy shoos still asleep, and locks still shut (static glyphs, no idle animation). */
  private asleep = new Set<number>();
  private shut = new Set<number>();
  private raf = 0;
  private dirty = false;
  private paused = false;
  private skin: SkinPainter = {};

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

  setSkin(skin: SkinPainter): void {
    this.skin = skin;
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
    this.asleep = new Set(board.pieces.filter((p) => p.kind === 'sleepy').map((p) => p.id));
    this.shut = new Set(board.pieces.filter((p) => p.kind === 'lock').map((p) => p.id));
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
    this.fxOf(id).exitAt = performance.now();
    this.invalidate();
  }

  bump(id: number, steps: number, blocker: number): void {
    const now = performance.now();
    Object.assign(this.fxOf(id), { bumpAt: now, bumpSteps: steps });
    if (blocker >= 0) this.fxOf(blocker).shakeAt = now + BUMP_MS * 0.4;
    this.invalidate();
  }

  wake(id: number): void {
    this.asleep.delete(id);
    this.fxOf(id).wakeAt = performance.now();
    this.invalidate();
  }

  unlock(id: number): void {
    this.fxOf(id).unlockAt = performance.now();
    this.invalidate();
  }

  /** Harmless "nope" wiggle (locked shoo, stone). */
  shake(id: number): void {
    this.fxOf(id).shakeAt = performance.now();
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

    let animating = false;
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

      if (f?.wakeAt !== undefined) {
        const t = clamp01((now - f.wakeAt) / WAKE_MS);
        scale *= 1 + Math.sin(t * Math.PI) * 0.14;
        if (t < 1) animating = true;
        else f.wakeAt = undefined;
      }
      let open = 0;
      if (f?.unlockAt !== undefined) {
        open = clamp01((now - f.unlockAt) / UNLOCK_MS);
        if (open < 1) animating = true;
        else {
          f.unlockAt = undefined;
          this.shut.delete(p.id);
        }
      }

      this.drawPiece(p, dx, dy, scale, alpha, hintGlow, open);
    }
    return animating;
  }

  private drawPiece(p: Piece, dx: number, dy: number, scale: number, alpha: number, glow: number, open = 0): void {
    if (scale <= 0.01) return;
    if (p.kind === 'stone') return this.drawStonePiece(p, dx, dy, scale);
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
    if (this.skin.body) {
      ctx.save();
      ctx.clip();
      this.skin.body(ctx, x, y, w, h, p, cell);
      ctx.restore();
    }
    const asleep = this.asleep.has(p.id);
    this.drawKindGlyphs(p, x, y, w, dx, dy, alpha, asleep, open);

    // Head: chevron + eyes, in local space rotated to dir.
    const hx = this.ox + (p.c + 0.5) * cell + dx;
    const hy = this.oy + (p.r + 0.5) * cell + dy;
    ctx.translate(hx, hy);
    ctx.rotate((p.dir * Math.PI) / 2); // local "up" = travel direction
    const s = cell;
    if (this.skin.head) {
      this.skin.head(ctx, s, p, theme, asleep);
      ctx.restore();
      return;
    }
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
    // Eyes behind the chevron (closed while a sleepy shoo naps).
    if (asleep) drawSleepyEyes(ctx, theme, s);
    else for (const ex of [-0.12, 0.12]) {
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

  /** Upright badges for lock/key and the sleepy "z", drawn in board space over the body. */
  private drawKindGlyphs(p: Piece, x: number, y: number, w: number, dx: number, dy: number, alpha: number, asleep: boolean, open: number): void {
    const { ctx, cell, theme } = this;
    if (p.kind === 'lock' && this.shut.has(p.id)) {
      // Padlock sits on the tail cell, away from the face.
      const tx = this.ox + (p.c - DC[p.dir] * (p.len - 1) + 0.5) * cell + dx;
      const ty = this.oy + (p.r - DR[p.dir] * (p.len - 1) + 0.5) * cell + dy;
      ctx.save();
      ctx.globalAlpha = alpha * (1 - open);
      ctx.translate(tx, ty);
      ctx.scale(1 + open * 0.5, 1 + open * 0.5);
      drawPadlock(ctx, theme, 0, -open * cell * 0.3, cell, theme.pieces[p.color], open);
      ctx.restore();
    } else if (p.kind === 'key') {
      drawKey(ctx, theme, x + w - cell * 0.04, y + cell * 0.04, cell, theme.pieces[p.color]);
    } else if (asleep) {
      ctx.save();
      drawZ(ctx, theme, x + w + cell * 0.02, y - cell * 0.02, cell);
      ctx.restore();
    }
  }

  private drawStonePiece(p: Piece, dx: number, dy: number, scale: number): void {
    const { ctx, cell } = this;
    const pad = cell * 0.1;
    const w = cell - pad * 2;
    const x = this.ox + p.c * cell + pad + dx;
    const y = this.oy + p.r * cell + pad + dy;
    ctx.save();
    ctx.translate(x + w / 2, y + w / 2);
    ctx.scale(scale, scale);
    drawStone(ctx, this.theme, -w / 2, -w / 2, w, cell);
    ctx.restore();
  }
}

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

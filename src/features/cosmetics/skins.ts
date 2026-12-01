import type { Piece } from '../../core/types';
import type { SkinPainter } from '../../render/renderer';
import { drawSleepyEyes } from '../../render/kinds';
import type { Theme } from '../../render/theme';

/**
 * Shoo skins: purely cosmetic faces, accessories and body patterns. Piece colours are never
 * changed (colour-reading stays intact) and every head glyph still points the way the shoo travels.
 * Special pieces stay readable: a napping shoo always shows the standard closed eyes, and
 * accessories are left off lock/key/sleepy pieces so they never cover those badges.
 * No skin uses closed or droopy eyes, so nothing can be mistaken for a sleepy piece.
 */
type Eyes = 'round' | 'googly' | 'sparkle';
type Glyph = 'chevron' | 'double' | 'arrow';
type Pattern = 'none' | 'dots' | 'stripes' | 'speed';
type Accessory = 'none' | 'blush' | 'specs' | 'bow' | 'sprout' | 'crown';

interface SkinStyle {
  eyes: Eyes;
  glyph: Glyph;
  pattern: Pattern;
  accessory: Accessory;
}

const STYLES: Record<string, SkinStyle> = {
  blush: { eyes: 'round', glyph: 'chevron', pattern: 'none', accessory: 'blush' },
  googly: { eyes: 'googly', glyph: 'chevron', pattern: 'none', accessory: 'none' },
  specs: { eyes: 'round', glyph: 'chevron', pattern: 'none', accessory: 'specs' },
  dotty: { eyes: 'sparkle', glyph: 'chevron', pattern: 'dots', accessory: 'none' },
  bow: { eyes: 'round', glyph: 'chevron', pattern: 'none', accessory: 'bow' },
  sprout: { eyes: 'round', glyph: 'chevron', pattern: 'none', accessory: 'sprout' },
  stripey: { eyes: 'round', glyph: 'arrow', pattern: 'stripes', accessory: 'none' },
  zoomy: { eyes: 'sparkle', glyph: 'double', pattern: 'speed', accessory: 'none' },
  crown: { eyes: 'sparkle', glyph: 'chevron', pattern: 'none', accessory: 'crown' },
};

const WHITE = '#FFFFFF';
const INK = '#1E1B3A';
const TAU = Math.PI * 2;

/** Painter for a skin id; the classic skin returns no hooks so the default drawing is untouched. */
export function skinPainter(id: string): SkinPainter {
  const st = STYLES[id];
  if (!st) return {};
  return {
    body: st.pattern === 'none' ? undefined : (ctx, x, y, w, h, p, cell) => pattern(ctx, st.pattern, x, y, w, h, p, cell),
    head: (ctx, s, p, theme, asleep) => {
      glyph(ctx, s, st.glyph);
      if (asleep) drawSleepyEyes(ctx, theme, s);
      else eyes(ctx, s, st.eyes, theme);
      if (!p.kind) accessory(ctx, s, st.accessory, p);
    },
  };
}

// ---------- Body patterns (ctx already clipped to the body) ----------

function pattern(ctx: CanvasRenderingContext2D, kind: Pattern, x: number, y: number, w: number, h: number, p: Piece, cell: number): void {
  const horizontal = p.dir === 1 || p.dir === 3;
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  ctx.strokeStyle = 'rgba(255,255,255,0.32)';
  ctx.lineCap = 'round';
  if (kind === 'dots') {
    const step = cell * 0.26;
    for (let yy = y + step * 0.5, row = 0; yy < y + h; yy += step, row++)
      for (let xx = x + step * (row % 2 ? 1 : 0.5); xx < x + w; xx += step) {
        ctx.beginPath();
        ctx.arc(xx, yy, cell * 0.045, 0, TAU);
        ctx.fill();
      }
  } else if (kind === 'stripes') {
    // Bands across the travel axis.
    const step = cell * 0.24;
    const bw = cell * 0.08;
    if (horizontal) for (let xx = x + step / 2; xx < x + w; xx += step) ctx.fillRect(xx - bw / 2, y, bw, h);
    else for (let yy = y + step / 2; yy < y + h; yy += step) ctx.fillRect(x, yy - bw / 2, w, bw);
  } else if (kind === 'speed') {
    // Two speed lines trailing from the tail end.
    const len = (horizontal ? w : h) * (p.len > 1 ? 0.55 : 0.3);
    ctx.lineWidth = cell * 0.05;
    for (const k of [0.32, 0.68]) {
      ctx.beginPath();
      if (horizontal) {
        const yy = y + h * k;
        const x0 = p.dir === 1 ? x + cell * 0.08 : x + w - cell * 0.08;
        ctx.moveTo(x0, yy);
        ctx.lineTo(x0 + (p.dir === 1 ? len : -len), yy);
      } else {
        const xx = x + w * k;
        const y0 = p.dir === 2 ? y + cell * 0.08 : y + h - cell * 0.08;
        ctx.moveTo(xx, y0);
        ctx.lineTo(xx, y0 + (p.dir === 2 ? len : -len));
      }
      ctx.stroke();
    }
  }
}

// ---------- Head (local space: −y = travel direction) ----------

function glyph(ctx: CanvasRenderingContext2D, s: number, kind: Glyph): void {
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const chevron = (top: number, lw: number): void => {
    ctx.lineWidth = s * lw;
    ctx.beginPath();
    ctx.moveTo(-s * 0.15, s * (top + 0.14));
    ctx.lineTo(0, s * top);
    ctx.lineTo(s * 0.15, s * (top + 0.14));
    ctx.stroke();
  };
  if (kind === 'chevron') chevron(-0.27, 0.085);
  else if (kind === 'double') {
    chevron(-0.31, 0.065);
    chevron(-0.2, 0.065);
  } else {
    ctx.lineWidth = s * 0.04;
    ctx.beginPath();
    ctx.moveTo(0, -s * 0.3);
    ctx.lineTo(s * 0.14, -s * 0.11);
    ctx.lineTo(-s * 0.14, -s * 0.11);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
}

function circle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
}

function eyes(ctx: CanvasRenderingContext2D, s: number, kind: Eyes, theme: Theme): void {
  for (const [i, ex] of [-0.12 * s, 0.12 * s].entries()) {
    ctx.fillStyle = WHITE;
    if (kind === 'googly') {
      // Big wobbly eyes with pupils looking off in different directions.
      circle(ctx, ex, s * 0.06, s * 0.105);
      ctx.strokeStyle = 'rgba(30,27,58,0.35)';
      ctx.lineWidth = s * 0.018;
      ctx.stroke();
      ctx.fillStyle = theme.eye;
      circle(ctx, ex + (i ? 0.035 : -0.02) * s, s * (i ? 0.035 : 0.09), s * 0.05);
      continue;
    }
    circle(ctx, ex, s * 0.07, s * 0.085);
    ctx.fillStyle = theme.eye;
    if (kind === 'sparkle') {
      circle(ctx, ex, s * 0.055, s * 0.055);
      ctx.fillStyle = WHITE;
      circle(ctx, ex + s * 0.02, s * 0.035, s * 0.018);
    } else {
      circle(ctx, ex, s * 0.05, s * 0.045);
    }
  }
}

/** Run `draw` at a head-local point but upright on screen, like a sticker. */
function upright(ctx: CanvasRenderingContext2D, p: Piece, lx: number, ly: number, draw: () => void): void {
  ctx.save();
  ctx.translate(lx, ly);
  ctx.rotate((-p.dir * Math.PI) / 2);
  draw();
  ctx.restore();
}

function accessory(ctx: CanvasRenderingContext2D, s: number, kind: Accessory, p: Piece): void {
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  switch (kind) {
    case 'blush':
      ctx.fillStyle = 'rgba(255,154,174,0.85)';
      for (const ex of [-0.24, 0.24]) {
        ctx.beginPath();
        ctx.ellipse(ex * s, s * 0.17, s * 0.055, s * 0.032, 0, 0, TAU);
        ctx.fill();
      }
      break;
    case 'specs':
      ctx.strokeStyle = INK;
      ctx.lineWidth = s * 0.03;
      for (const ex of [-0.125, 0.125]) {
        ctx.beginPath();
        ctx.arc(ex * s, s * 0.07, s * 0.105, 0, TAU);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      for (const ex of [-0.155, 0.095]) circle(ctx, ex * s, s * 0.035, s * 0.02);
      break;
    case 'bow':
      upright(ctx, p, s * 0.21, s * 0.24, () => {
        ctx.fillStyle = WHITE;
        ctx.strokeStyle = INK;
        ctx.lineWidth = s * 0.022;
        for (const d of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(d * s * 0.11, -s * 0.06);
          ctx.lineTo(d * s * 0.11, s * 0.06);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
        ctx.fillStyle = '#FF9AAE';
        circle(ctx, 0, 0, s * 0.035);
        ctx.stroke();
      });
      break;
    case 'sprout':
      upright(ctx, p, 0, s * 0.27, () => {
        ctx.strokeStyle = INK;
        ctx.lineWidth = s * 0.02;
        ctx.fillStyle = '#7BD88F';
        for (const d of [-1, 1]) {
          ctx.beginPath();
          ctx.ellipse(d * s * 0.055, -s * 0.03, s * 0.06, s * 0.032, d * -0.5, 0, TAU);
          ctx.fill();
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.moveTo(0, s * 0.06);
        ctx.lineTo(0, -s * 0.02);
        ctx.stroke();
      });
      break;
    case 'crown':
      upright(ctx, p, 0, s * 0.25, () => {
        const w = s * 0.13;
        ctx.fillStyle = '#FFD447';
        ctx.strokeStyle = INK;
        ctx.lineWidth = s * 0.022;
        ctx.beginPath();
        ctx.moveTo(-w, s * 0.06);
        ctx.lineTo(-w, -s * 0.06);
        ctx.lineTo(-w / 2, -s * 0.005);
        ctx.lineTo(0, -s * 0.085);
        ctx.lineTo(w / 2, -s * 0.005);
        ctx.lineTo(w, -s * 0.06);
        ctx.lineTo(w, s * 0.06);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      });
      break;
    case 'none':
      break;
  }
}

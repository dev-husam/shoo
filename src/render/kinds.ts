import type { Theme } from './theme';

/**
 * Static glyphs for special pieces. Nothing here animates on its own — an idle board must
 * still cost zero frames — so callers pass any transient scale/alpha in.
 */

const FONT = 'ui-rounded, "SF Pro Rounded", "Nunito", system-ui, sans-serif';

/** Immovable stone: a rounded tile in the board-well colour, lifted by a grid-coloured shade. */
export function drawStone(ctx: CanvasRenderingContext2D, theme: Theme, x: number, y: number, w: number, cell: number): void {
  const rad = w * 0.34;
  ctx.fillStyle = theme.grid;
  rrect(ctx, x, y + cell * 0.08, w, w, rad);
  ctx.fill();
  ctx.fillStyle = theme.well;
  rrect(ctx, x, y, w, w, rad);
  ctx.fill();
  ctx.strokeStyle = theme.grid;
  ctx.lineWidth = cell * 0.07;
  ctx.stroke();
  // A few pebble speckles.
  ctx.fillStyle = theme.grid;
  for (const [px, py, pr] of [
    [0.32, 0.34, 0.08],
    [0.66, 0.56, 0.1],
    [0.36, 0.7, 0.06],
  ] as const) {
    ctx.beginPath();
    ctx.arc(x + w * px, y + w * py, cell * pr, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Closed, content eyes for a sleepy shoo — drawn in the head's rotated local space (s = cell). */
export function drawSleepyEyes(ctx: CanvasRenderingContext2D, theme: Theme, s: number): void {
  ctx.strokeStyle = theme.eye;
  ctx.lineWidth = s * 0.055;
  ctx.lineCap = 'round';
  for (const ex of [-0.12, 0.12]) {
    ctx.beginPath();
    ctx.arc(ex * s, s * 0.03, s * 0.065, Math.PI * 0.15, Math.PI * 0.85);
    ctx.stroke();
  }
}

/** Little "z" floating off the head corner of a sleeping shoo (screen space, upright). */
export function drawZ(ctx: CanvasRenderingContext2D, theme: Theme, x: number, y: number, cell: number): void {
  ctx.fillStyle = theme.ink;
  ctx.globalAlpha *= 0.75;
  ctx.font = `900 ${Math.round(cell * 0.3)}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('z', x, y);
  ctx.font = `900 ${Math.round(cell * 0.2)}px ${FONT}`;
  ctx.fillText('z', x + cell * 0.15, y - cell * 0.16);
}

/** Cream badge with an ink outline, used to carry the padlock and key glyphs. */
function badge(ctx: CanvasRenderingContext2D, theme: Theme, x: number, y: number, r: number): void {
  ctx.fillStyle = theme.bg;
  ctx.strokeStyle = theme.ink;
  ctx.lineWidth = r * 0.16;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}

/** Padlock badge; `open` 0..1 lifts the shackle as the lock pops off. */
export function drawPadlock(ctx: CanvasRenderingContext2D, theme: Theme, x: number, y: number, cell: number, color: string, open = 0): void {
  const r = cell * 0.22;
  badge(ctx, theme, x, y, r);
  const bw = r * 0.95;
  const bh = r * 0.72;
  // Shackle.
  ctx.strokeStyle = theme.ink;
  ctx.lineWidth = r * 0.17;
  ctx.lineCap = 'round';
  const a = bw * 0.3;
  const base = y - bh * 0.1; // top edge of the lock body
  const lift = open * r * 0.4;
  const top = base - r * 0.3 - lift;
  ctx.beginPath();
  ctx.moveTo(x + a, base);
  ctx.lineTo(x + a, top);
  ctx.arc(x, top, a, 0, Math.PI, true);
  ctx.lineTo(x - a, base - lift); // left leg pops out as it opens
  ctx.stroke();
  // Body in the pair colour.
  ctx.fillStyle = color;
  rrect(ctx, x - bw / 2, y - bh * 0.1, bw, bh, r * 0.18);
  ctx.fill();
  ctx.stroke();
}

/** Key badge in the pair colour. */
export function drawKey(ctx: CanvasRenderingContext2D, theme: Theme, x: number, y: number, cell: number, color: string): void {
  const r = cell * 0.2;
  badge(ctx, theme, x, y, r);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-Math.PI / 4);
  ctx.strokeStyle = theme.ink;
  ctx.fillStyle = color;
  ctx.lineWidth = r * 0.16;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  // Bow.
  ctx.beginPath();
  ctx.arc(-r * 0.36, 0, r * 0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Shaft + teeth.
  ctx.beginPath();
  ctx.moveTo(-r * 0.06, 0);
  ctx.lineTo(r * 0.62, 0);
  ctx.moveTo(r * 0.42, 0);
  ctx.lineTo(r * 0.42, r * 0.24);
  ctx.moveTo(r * 0.62, 0);
  ctx.lineTo(r * 0.62, r * 0.28);
  ctx.stroke();
  ctx.restore();
}

function rrect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

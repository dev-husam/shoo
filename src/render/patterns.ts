/**
 * Colour-blind mode: one distinct body pattern per piece colour, so pieces can be
 * told apart without hue. Tiles are rendered once per resize into small offscreen
 * canvases and reused as CanvasPatterns — no per-frame path work.
 */
export const PATTERN_NAMES = ['stripes', 'dots', 'zigzag', 'checks', 'crosses'] as const;

const INK = 'rgba(30, 27, 58, 0.34)';

export function buildPatterns(ctx: CanvasRenderingContext2D, cell: number, dpr: number): CanvasPattern[] {
  const css = Math.max(6, Math.round(cell * 0.3));
  const px = Math.max(4, Math.round(css * dpr));
  const out: CanvasPattern[] = [];
  for (let i = 0; i < PATTERN_NAMES.length; i++) {
    const tile = document.createElement('canvas');
    tile.width = tile.height = px;
    const g = tile.getContext('2d');
    if (!g) return [];
    g.fillStyle = INK;
    g.strokeStyle = INK;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.lineWidth = px * 0.16;
    drawTile(g, i, px);
    const pat = ctx.createPattern(tile, 'repeat');
    if (!pat) return [];
    // Tiles are drawn at device pixels; scale them back to CSS px so they stay crisp.
    pat.setTransform(new DOMMatrix().scale(1 / dpr));
    out.push(pat);
  }
  return out;
}

function drawTile(g: CanvasRenderingContext2D, kind: number, s: number): void {
  g.beginPath();
  switch (kind) {
    case 0: // diagonal stripes (seamless: three segments cover the wrap)
      for (const o of [-s, 0, s]) {
        g.moveTo(o, s);
        g.lineTo(o + s, 0);
      }
      g.stroke();
      break;
    case 1: // dots
      g.arc(s / 2, s / 2, s * 0.17, 0, Math.PI * 2);
      g.fill();
      break;
    case 2: // zigzag
      g.moveTo(0, s * 0.65);
      g.lineTo(s / 2, s * 0.3);
      g.lineTo(s, s * 0.65);
      g.stroke();
      break;
    case 3: // checks
      g.fillRect(0, 0, s / 2, s / 2);
      g.fillRect(s / 2, s / 2, s / 2, s / 2);
      break;
    default: // crosses
      g.moveTo(s / 2, s * 0.25);
      g.lineTo(s / 2, s * 0.75);
      g.moveTo(s * 0.25, s / 2);
      g.lineTo(s * 0.75, s / 2);
      g.stroke();
  }
}

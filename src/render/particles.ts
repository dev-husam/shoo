/**
 * Pooled particles and floating text for the board's "juice".
 *
 * Structure-of-arrays in preallocated typed arrays: spawning and drawing never
 * allocate. Positions are a closed-form function of birth time
 * (x0 + vx·t + ½·g·t²), so a paused or throttled tab never makes them jump, and
 * every particle has a hard lifetime so the render loop can always go idle.
 */

const MAX = 384;
const DOT = 0;
const CONFETTI = 1;

export class Particles {
  private x0 = new Float32Array(MAX);
  private y0 = new Float32Array(MAX);
  private vx = new Float32Array(MAX);
  private vy = new Float32Array(MAX);
  private g = new Float32Array(MAX);
  private born = new Float64Array(MAX);
  private ttl = new Float32Array(MAX);
  private size = new Float32Array(MAX);
  private spin = new Float32Array(MAX);
  private color = new Uint8Array(MAX);
  private kind = new Uint8Array(MAX);
  private n = 0;

  get count(): number {
    return this.n;
  }

  clear(): void {
    this.n = 0;
  }

  private add(now: number, x: number, y: number, vx: number, vy: number, g: number, ttl: number, size: number, color: number, kind: number): void {
    if (this.n >= MAX) return; // pool full: drop, never allocate
    const i = this.n++;
    this.x0[i] = x;
    this.y0[i] = y;
    this.vx[i] = vx;
    this.vy[i] = vy;
    this.g[i] = g;
    this.born[i] = now;
    this.ttl[i] = ttl;
    this.size[i] = size;
    this.spin[i] = (Math.random() * 2 - 1) * 14;
    this.color[i] = color;
    this.kind[i] = kind;
  }

  /** Puff of round sparks, biased along (dirX, dirY). Units: px and seconds. */
  burst(now: number, x: number, y: number, color: number, count: number, scale: number, dirX = 0, dirY = 0): void {
    for (let k = 0; k < count; k++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (0.35 + Math.random() * 0.9) * scale * 4;
      this.add(
        now,
        x + (Math.random() - 0.5) * scale * 0.5,
        y + (Math.random() - 0.5) * scale * 0.5,
        Math.cos(a) * sp + dirX * scale * 2.2,
        Math.sin(a) * sp + dirY * scale * 2.2,
        scale * 3,
        320 + Math.random() * 260,
        scale * (0.07 + Math.random() * 0.07),
        color,
        DOT,
      );
    }
  }

  /** Confetti fountain from a point, in all piece colours. */
  confetti(now: number, x: number, y: number, count: number, scale: number, colors: number): void {
    for (let k = 0; k < count; k++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.2;
      const sp = (0.6 + Math.random() * 0.9) * scale * 15;
      this.add(now, x, y, Math.cos(a) * sp, Math.sin(a) * sp, scale * 22, 1300 + Math.random() * 900, scale * (0.14 + Math.random() * 0.1), k % colors, CONFETTI);
    }
  }

  /** Drops expired particles (swap-remove) and draws the rest. Returns true while any remain. */
  draw(ctx: CanvasRenderingContext2D, now: number, colors: readonly string[]): boolean {
    let i = 0;
    while (i < this.n) {
      if (now - this.born[i] >= this.ttl[i]) this.kill(i);
      else i++;
    }
    if (this.n === 0) return false;
    const alpha = ctx.globalAlpha;
    // Batch by colour so fillStyle changes at most once per palette entry.
    for (let c = 0; c < colors.length; c++) {
      ctx.fillStyle = colors[c];
      for (let j = 0; j < this.n; j++) {
        if (this.color[j] !== c) continue;
        const age = now - this.born[j];
        const t = age / 1000;
        const life = age / this.ttl[j];
        const x = this.x0[j] + this.vx[j] * t;
        const y = this.y0[j] + this.vy[j] * t + 0.5 * this.g[j] * t * t;
        const s = this.size[j];
        ctx.globalAlpha = alpha * (life < 0.7 ? 1 : (1 - life) / 0.3);
        if (this.kind[j] === CONFETTI) {
          // Fake 3D flutter: squash width with a spinning cosine — no transforms needed.
          const w = s * Math.abs(Math.cos(this.spin[j] * t));
          ctx.fillRect(x - w / 2, y - s * 0.35, w, s * 0.7);
        } else {
          const r = s * (1 - life * 0.6);
          ctx.fillRect(x - r, y - r, r * 2, r * 2);
        }
      }
    }
    ctx.globalAlpha = alpha;
    return true;
  }

  private kill(i: number): void {
    const last = --this.n;
    if (i === last) return;
    this.x0[i] = this.x0[last];
    this.y0[i] = this.y0[last];
    this.vx[i] = this.vx[last];
    this.vy[i] = this.vy[last];
    this.g[i] = this.g[last];
    this.born[i] = this.born[last];
    this.ttl[i] = this.ttl[last];
    this.size[i] = this.size[last];
    this.spin[i] = this.spin[last];
    this.color[i] = this.color[last];
    this.kind[i] = this.kind[last];
  }
}

const MAX_POPS = 6;
const POP_MS = 900;

/** Floating "×3 combo!" labels — a tiny fixed ring buffer. */
export class Popups {
  private text: string[] = new Array<string>(MAX_POPS).fill('');
  private x = new Float32Array(MAX_POPS);
  private y = new Float32Array(MAX_POPS);
  private born = new Float64Array(MAX_POPS).fill(-Infinity);
  private next = 0;

  clear(): void {
    this.born.fill(-Infinity);
  }

  add(now: number, x: number, y: number, text: string): void {
    const i = this.next;
    this.next = (i + 1) % MAX_POPS;
    this.text[i] = text;
    this.x[i] = x;
    this.y[i] = y;
    this.born[i] = now;
  }

  /** Draws live pop-ups; `rise` = px travelled upwards over the lifetime (0 under reduced motion). */
  draw(ctx: CanvasRenderingContext2D, now: number, fontPx: number, fill: string, stroke: string, rise: number): boolean {
    let any = false;
    for (let i = 0; i < MAX_POPS; i++) {
      const t = (now - this.born[i]) / POP_MS;
      if (!(t >= 0 && t < 1)) continue;
      any = true;
      const grow = t < 0.15 ? 0.7 + (t / 0.15) * 0.3 : 1;
      ctx.globalAlpha = t < 0.6 ? 1 : (1 - t) / 0.4;
      ctx.font = `900 ${Math.round(fontPx * grow)}px ui-rounded, "SF Pro Rounded", system-ui, sans-serif`;
      const y = this.y[i] - rise * (1 - (1 - t) * (1 - t));
      ctx.lineWidth = fontPx * 0.22;
      ctx.strokeStyle = stroke;
      ctx.strokeText(this.text[i], this.x[i], y);
      ctx.fillStyle = fill;
      ctx.fillText(this.text[i], this.x[i], y);
    }
    ctx.globalAlpha = 1;
    return any;
  }
}

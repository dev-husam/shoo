#!/usr/bin/env node
/**
 * Store screenshots + Play feature graphic, fully automated and offline.
 *
 *   npm run screenshots                       # build, then render everything
 *   npm run screenshots -- --no-build         # reuse the existing dist/
 *   npm run screenshots -- --only ipad-13     # one device set (comma-separated)
 *
 * How it works
 *   1. `vite build` → `vite preview` serves the real production bundle on 127.0.0.1.
 *   2. Playwright (Chromium) opens it per shot with seeded save data (Capacitor Preferences
 *      falls back to localStorage on the web) and a fake clock, so the date, the daily puzzle and
 *      every animation frame are deterministic.
 *   3. The game's own pure core (src/core, loaded through Vite's SSR loader) regenerates the same
 *      boards in Node to know which shoos are free or blocked, so taps land on the right cells.
 *   4. Each raw capture is placed in a branded frame (cream background, ink headline in Nunito
 *      Black — SIL OFL, bundled via @fontsource) at the exact store pixel size, then flattened to
 *      an opaque RGB PNG (App Store Connect rejects alpha channels).
 *
 * Output: store/screenshots/<device>/NN-name.png and store/feature-graphic.png (1024×500).
 * Shot list and captions mirror docs/STORE_LISTING.md.
 */
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, createServer, preview } from 'vite';
import { chromium } from 'playwright';
import sharp from 'sharp';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'store');
const require = createRequire(import.meta.url);
const palette = JSON.parse(readFileSync(join(ROOT, 'brand/palette.json'), 'utf8'));
const C = palette.core;

// ---- Options -------------------------------------------------------------------------------
const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const ONLY = opt('--only')?.split(',');

// ---- Store sizes ---------------------------------------------------------------------------
// `viewport` is the CSS size the game is rendered at (a real device's points/dp), `frame` the
// required store pixel size of the final image.
const DEVICES = [
  { id: 'iphone-6.9', frame: [1320, 2868], viewport: [440, 956], dpr: 3, mobile: true },
  // The game UI is phone-sized and doesn't grow on big tablets yet, so the iPad set renders at
  // iPad-mini points (768×1024) to keep the board legible; still exactly 2064×2752 pixels.
  { id: 'ipad-13', frame: [2064, 2752], viewport: [768, 1024], dpr: 2.6875, mobile: true },
  { id: 'android-phone', frame: [1080, 1920], viewport: [412, 915], dpr: 3, mobile: true },
].filter((d) => !ONLY || ONLY.includes(d.id));

// Fixed "today" (UTC noon) so the Daily number, puzzle and streak are reproducible.
const TODAY = '2027-01-15';
const YESTERDAY = '2027-01-14';
const NOW = Date.UTC(2027, 0, 15, 12, 0, 0);
const SAVE_KEY = 'CapacitorStorage.shoo.save.v1';

// ---- Load the game's pure core in Node -----------------------------------------------------
async function loadCore() {
  const vite = await createServer({
    root: ROOT,
    logLevel: 'error',
    appType: 'custom',
    server: { middlewareMode: true, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  const [gen, daily, rules, share] = await Promise.all(
    ['generator', 'daily', 'rules', 'share'].map((m) => vite.ssrLoadModule(`/src/core/${m}.ts`)),
  );
  return { vite, ...gen, ...daily, ...rules, ...share };
}

/** Mirror of the board in Node: which pieces are still on it, which can leave. */
function tracker(core, board) {
  const grid = core.buildGrid(board);
  const alive = new Map(board.pieces.map((p) => [p.id, p]));
  return {
    board,
    free: () => [...alive.values()].filter((p) => core.probe(board.size, grid, p).free),
    blocked: () =>
      [...alive.values()]
        .map((p) => ({ p, m: core.probe(board.size, grid, p) }))
        .filter(({ m }) => !m.free),
    remove(p) {
      core.removePiece(board.size, grid, p);
      alive.delete(p.id);
    },
  };
}

// ---- Driving the real game -----------------------------------------------------------------
function makeSave(over) {
  return {
    v: 1,
    level: 1,
    bestLevel: 1,
    sound: true,
    haptics: true,
    daily: {},
    streak: 0,
    bestStreak: 0,
    lastDaily: null,
    tutorialDone: true,
    ...over,
  };
}

class Driver {
  constructor(page, core) {
    this.page = page;
    this.core = core;
    this.t = null;
  }
  async tick(ms) {
    await this.page.clock.runFor(ms);
  }
  async click(sel, settle = 900) {
    await this.page.click(sel);
    await this.tick(settle);
  }
  /** Start endless mode at the seeded level and let the pop-in animation finish. */
  async play(level) {
    const board = this.core.generate(this.core.specForLevel(level), this.core.levelSeed(level));
    this.t = tracker(this.core, board);
    await this.click('#btn-play', 2500);
  }
  async tapCell(r, c) {
    const n = this.t.board.size;
    const pt = await this.page.evaluate(
      ([n, r, c]) => {
        // Same layout maths as Renderer.resize(): square cells, board centred in the canvas.
        const rect = document.getElementById('board').getBoundingClientRect();
        const w = Math.floor(rect.width);
        const h = Math.floor(rect.height);
        const cell = Math.floor(Math.min(w, h) / n);
        const ox = Math.floor((w - cell * n) / 2);
        const oy = Math.floor((h - cell * n) / 2);
        return { x: rect.left + ox + (c + 0.5) * cell, y: rect.top + oy + (r + 0.5) * cell };
      },
      [n, r, c],
    );
    await this.page.mouse.click(pt.x, pt.y);
  }
  /** Send `count` free shoos off the board (spread out, not all from one edge). */
  async clear(count) {
    for (let i = 0; i < count; i++) {
      const free = this.t.free();
      const p = free[(i * 7) % free.length];
      await this.tapCell(p.r, p.c);
      this.t.remove(p);
      await this.tick(700);
    }
  }
  /**
   * Tap a blocked shoo and freeze at the peak of its bump (the "bonk"). Keeps clearing free
   * shoos (up to `budget`) until one is blocked with at least `minSteps` empty cells to travel,
   * so the bump is clearly visible in a still frame.
   */
  async bonk({ minSteps = 2, budget = 12 } = {}) {
    const best = () => this.t.blocked().sort((a, b) => b.m.steps - a.m.steps || b.p.len - a.p.len)[0];
    while (budget-- > 0 && (best()?.m.steps ?? 0) < minSteps) await this.clear(1);
    const pick = best();
    if (!pick) throw new Error('No blocked shoo left to bonk');
    await this.tapCell(pick.p.r, pick.p.c);
    await this.tick(135); // BUMP_MS 300, curve peaks at 45%
  }
}

const SHOTS = [
  {
    id: '01-tap-zip-gone',
    caption: 'Tap. Zip. Gone.',
    save: () => makeSave({ level: 24, bestLevel: 24 }),
    run: (d) => d.play(24),
  },
  {
    id: '02-blocked-bonk',
    caption: 'Blocked? Bonk!\nRead the board.',
    save: () => makeSave({ level: 31, bestLevel: 31 }),
    run: async (d) => {
      await d.play(31);
      await d.clear(3);
      await d.bonk({ minSteps: 2 });
    },
  },
  {
    id: '03-daily',
    caption: 'One new puzzle a day',
    save: (core) => makeSave({ level: 18, bestLevel: 18, ...dailyDone(core) }),
    run: (d) => d.click('#btn-daily', 1200),
    bubble: (core) => {
      const r = dailyDone(core).daily[TODAY];
      return core.dailyShareText({ number: core.dailyNumber(TODAY), stars: 3, ...r, streak: 12 });
    },
  },
  {
    id: '04-dark-mode',
    caption: 'Easy on the eyes',
    dark: true,
    save: () => makeSave({ level: 42, bestLevel: 42 }),
    run: async (d) => {
      await d.play(42);
      await d.clear(3);
    },
  },
  {
    id: '05-streak',
    caption: 'Keep your streak alive',
    save: () => makeSave({ level: 37, bestLevel: 37, streak: 12, bestStreak: 12, lastDaily: YESTERDAY }),
    run: (d) => d.tick(1000),
  },
];

/** A flawless daily already played today, with a 12-day streak. */
function dailyDone(core) {
  const board = core.generate(core.DAILY_SPEC, core.dailySeed(TODAY));
  const log = board.pieces.map(() => 1);
  return {
    daily: { [TODAY]: { bumps: 0, hints: 0, ms: 83_000, log } },
    streak: 12,
    bestStreak: 12,
    lastDaily: TODAY,
  };
}

async function capture(browser, baseUrl, core, device, shot) {
  const context = await browser.newContext({
    viewport: { width: device.viewport[0], height: device.viewport[1] },
    deviceScaleFactor: device.dpr,
    isMobile: device.mobile,
    hasTouch: false, // mouse clicks still fire pointerdown, which is all the board listens to
    colorScheme: shot.dark ? 'dark' : 'light',
    reducedMotion: 'reduce', // freezes CSS chrome animations; the canvas board is clock-driven
    timezoneId: 'UTC',
    locale: 'en-US',
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => console.warn(`  [page error] ${e.message}`));
  await page.clock.install({ time: NOW });
  await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [SAVE_KEY, JSON.stringify(shot.save(core))]);
  await page.goto(baseUrl);
  await page.clock.pauseAt(NOW + 2000);
  await page.waitForSelector('#home.active');
  await shot.run(new Driver(page, core));
  const png = await page.screenshot({ type: 'png' });
  await context.close();
  return png;
}

// ---- Branded frames ------------------------------------------------------------------------
const fontFace = (weight) => {
  const file = require.resolve(`@fontsource/nunito/files/nunito-latin-${weight}-normal.woff2`);
  return `@font-face{font-family:Nunito;font-weight:${weight};font-display:block;src:url(data:font/woff2;base64,${readFileSync(file).toString('base64')}) format('woff2')}`;
};
const FONTS = fontFace(800) + fontFace(900);
const esc = (s) => s.replace(/[&<>]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[ch]);

function frameHtml(device, shot, raw, bubble) {
  const [W, H] = device.frame;
  const tablet = W / H > 0.7;
  const fs = Math.round(W * (tablet ? 0.066 : 0.084));
  const capTop = Math.round(H * (tablet ? 0.045 : 0.05));
  const capH = Math.round(fs * 1.08 * 2);
  const devTop = capTop + capH + Math.round(H * 0.035);
  const availH = H - devTop - Math.round(H * 0.045);
  const [vw, vh] = device.viewport;
  const dw = Math.round(Math.min(W * 0.84, (availH * vw) / vh));
  const dh = Math.round((dw * vh) / vw);
  const bezel = Math.round(dw * (tablet ? 0.018 : 0.028));
  const radius = Math.round(dw * (tablet ? 0.045 : 0.12));
  const left = Math.round((W - dw) / 2);
  const bubbleCss = bubble
    ? `.bubble{position:absolute;left:50%;transform:translateX(-50%) rotate(-2deg);bottom:${Math.round(H * 0.07)}px;
        width:${Math.round(dw * 0.92)}px;box-sizing:border-box;padding:${Math.round(fs * 0.4)}px ${Math.round(fs * 0.5)}px;
        background:#fff;border-radius:${Math.round(fs * 0.45)}px;color:${C.ink};
        font:800 ${Math.round(fs * 0.36)}px/1.3 Nunito,ui-rounded,system-ui,"Apple Color Emoji","Noto Color Emoji",sans-serif;
        white-space:pre-wrap;box-shadow:0 ${Math.round(fs * 0.15)}px ${Math.round(fs * 0.6)}px rgba(30,27,58,.22)}`
    : '';
  return `<!doctype html><html><head><meta charset="utf-8"><style>${FONTS}
    html,body{margin:0;width:${W}px;height:${H}px;background:${C.cream};overflow:hidden;position:relative}
    .blob{position:absolute;border-radius:50%;background:${C.well}}
    .cap{position:absolute;top:${capTop}px;left:${Math.round(W * 0.06)}px;right:${Math.round(W * 0.06)}px;height:${capH}px;
      display:flex;align-items:center;justify-content:center;text-align:center;white-space:pre-line;
      font:900 ${fs}px/1.08 Nunito,ui-rounded,system-ui,sans-serif;letter-spacing:-0.02em;color:${C.ink}}
    .dev{position:absolute;left:${left}px;top:${devTop}px;width:${dw}px;height:${dh}px;box-sizing:border-box;padding:${bezel}px;
      border-radius:${radius}px;background:${C.ink};box-shadow:0 ${Math.round(H * 0.012)}px ${Math.round(H * 0.03)}px rgba(30,27,58,.22)}
    .dev img{display:block;width:100%;height:100%;border-radius:${radius - bezel}px;object-fit:cover}
    ${bubbleCss}
  </style></head><body>
    <div class="blob" style="width:${W * 0.9}px;height:${W * 0.9}px;left:${-W * 0.35}px;top:${H * 0.62}px"></div>
    <div class="blob" style="width:${W * 0.7}px;height:${W * 0.7}px;right:${-W * 0.3}px;top:${H * 0.16}px"></div>
    <div class="cap">${esc(shot.caption)}</div>
    <div class="dev"><img src="data:image/png;base64,${raw.toString('base64')}"></div>
    ${bubble ? `<div class="bubble">${esc(bubble)}</div>` : ''}
  </body></html>`;
}

async function renderHtml(browser, html, [W, H]) {
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  await page.setContent(html, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  const png = await page.screenshot({ type: 'png' });
  await page.close();
  return png;
}

/** Opaque 24-bit PNG at exactly W×H (no alpha channel — required by App Store Connect / Play). */
async function writeOpaque(png, [W, H], file) {
  const out = await sharp(png).resize(W, H, { fit: 'fill' }).flatten({ background: C.cream }).removeAlpha().png({ compressionLevel: 9 }).toBuffer();
  const meta = await sharp(out).metadata();
  if (meta.width !== W || meta.height !== H || meta.channels !== 3) throw new Error(`Bad output ${file}: ${meta.width}×${meta.height}×${meta.channels}`);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, out);
  console.log(`  ✓ ${relative(ROOT, file)}  ${W}×${H}`);
}

// ---- Play feature graphic (1024×500) -------------------------------------------------------
function featureGraphicHtml() {
  const strip = (svg) => svg.replace(/<\?xml[^>]*>/, '').trim();
  const logo = strip(readFileSync(join(ROOT, 'brand/logo.svg'), 'utf8'));
  const mascot = strip(readFileSync(join(ROOT, 'brand/mascot.svg'), 'utf8'));
  const tint = (name) => {
    const { base, shade } = palette.shoos[name];
    return mascot.replaceAll('#FF6B57', base).replaceAll('#D9493A', shade);
  };
  // A little 4×4 board of shoos — 2-cell pieces, cardinal directions only (brand rule).
  const cell = 88;
  const pieces = [
    { c: 0, r: 0, rot: 0, col: 'coral' },
    { c: 2, r: 0, rot: 90, col: 'mint' },
    { c: 3, r: 0, rot: 90, col: 'sky' },
    { c: 0, r: 1, rot: 270, col: 'mango' },
    { c: 1, r: 2, rot: 180, col: 'grape' },
    { c: 0, r: 3, rot: 0, col: 'sky' },
    { c: 3, r: 2, rot: 270, col: 'coral' },
  ];
  const pieceHtml = pieces
    .map(({ c, r, rot, col }) => {
      const vertical = rot % 180 !== 0;
      const w = vertical ? cell : cell * 2;
      const h = vertical ? cell * 2 : cell;
      // Rotate a 2:1 mascot about its centre, then place its bounding box on the grid.
      return `<div style="position:absolute;left:${c * cell}px;top:${r * cell}px;width:${w}px;height:${h}px">
        <div style="position:absolute;left:${w / 2 - cell}px;top:${h / 2 - cell / 2}px;width:${cell * 2}px;height:${cell}px;transform:rotate(${rot}deg)">${tint(col)}</div></div>`;
    })
    .join('');
  return `<!doctype html><html><head><meta charset="utf-8"><style>${FONTS}
    html,body{margin:0;width:1024px;height:500px;background:${C.cream};overflow:hidden;position:relative;font-family:Nunito,ui-rounded,sans-serif}
    .logo{position:absolute;left:44px;top:118px;width:520px}
    .logo svg,.board svg{display:block;width:100%;height:100%}
    .tag{position:absolute;left:62px;top:300px;font-weight:800;font-size:31px;color:${C.inkSoft};letter-spacing:-0.01em}
    .well{position:absolute;left:600px;top:58px;width:384px;height:384px;border-radius:44px;background:${C.well}}
    .board{position:absolute;left:16px;top:16px;width:${cell * 4}px;height:${cell * 4}px}
  </style></head><body>
    <div class="logo">${logo}</div>
    <div class="tag">Clear the board, one tap at a time.</div>
    <div class="well"><div class="board">${pieceHtml}</div></div>
  </body></html>`;
}

// ---- Main ----------------------------------------------------------------------------------
async function main() {
  if (!flag('--no-build')) {
    console.log('Building web app…');
    await build({ root: ROOT, logLevel: 'warn' });
  }
  const server = await preview({ root: ROOT, logLevel: 'warn', preview: { host: '127.0.0.1', port: 4179, strictPort: false, open: false } });
  const baseUrl = server.resolvedUrls.local[0];
  const core = await loadCore();
  const browser = await chromium.launch();
  try {
    for (const device of DEVICES) {
      console.log(`${device.id} (${device.frame.join('×')})`);
      for (const shot of SHOTS) {
        const raw = await capture(browser, baseUrl, core, device, shot);
        const framed = await renderHtml(browser, frameHtml(device, shot, raw, shot.bubble?.(core)), device.frame);
        await writeOpaque(framed, device.frame, join(OUT, 'screenshots', device.id, `${shot.id}.png`));
      }
    }
    if (!ONLY || ONLY.includes('feature-graphic')) {
      console.log('feature graphic');
      const png = await renderHtml(browser, featureGraphicHtml(), [1024, 500]);
      await writeOpaque(png, [1024, 500], join(OUT, 'feature-graphic.png'));
    }
  } finally {
    await browser.close();
    await core.vite.close();
    await new Promise((r) => server.httpServer.close(r));
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

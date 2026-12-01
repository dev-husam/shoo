<p align="center"><img src="brand/logo.svg" width="420" alt="Shoo!"></p>

<p align="center"><b>Clear the board, one tap at a time.</b><br>
A tiny, original arrow-clearing puzzle for Android, iOS and the web — endless levels plus a fresh daily puzzle.</p>

---

## The game
The board is packed with **shoos**: chubby arrows that only travel the way they face. Tap one with a clear path
and it zips away; tap a blocked one and it bonks its neighbour and costs a heart. Clear the board.

- **Endless** — procedurally generated, *solvable by construction*, difficulty ramps 4×4 → 8×8.
- **Daily** — same board for everyone each local day, 🔥 streaks, spoiler-free emoji share card.
- Combos, hints, light/dark mode, sound & haptics toggles, fully offline, no tracking.

## Stack
TypeScript · Canvas 2D · Vite · Capacitor 9 (Android + iOS) · Vitest. No game engine, no backend, no paid services.

**Performance:** ~12 KB gzipped JS; render loop only runs while something animates (idle = 0 fps, battery-friendly);
devicePixelRatio-aware canvas; sounds synthesised with WebAudio (no audio files); level generation < 20 ms.

## Project layout
```
src/
  core/       pure game logic — no DOM (rng, generator, solver, rules, session, daily, share)
  render/     canvas renderer, theme tokens, easing
  input/      pointer handling
  ui/         DOM helpers + styles
  audio/      procedural WebAudio SFX
  platform/   Capacitor bridges: storage (Preferences), haptics, share
  app/        Game controller wiring core ↔ render ↔ UI
  main.ts     entry
tests/        Vitest: solvability of 300 levels + a year of dailies, session rules, share card
brand/        logo, icon masters, palette, BRAND.md (identity guide)
assets/       generated PNG sources for native icons/splash (npm run assets)
docs/         research, store listing copy, release guide
public/       static files (favicon, mascot, manifest, privacy.html)
android/ ios/ Capacitor native projects
scripts/      asset generation
```

## Develop
```bash
npm install
npm run dev          # http://localhost:5173
npm test             # unit tests
npm run build        # typecheck + production bundle → dist/
```

## Run on devices
```bash
npm run android      # build, sync, open Android Studio
npm run ios          # build, sync, open Xcode
```
See [docs/RELEASE.md](docs/RELEASE.md) for signing and store submission, and
[docs/STORE_LISTING.md](docs/STORE_LISTING.md) for listing copy.

## Brand
See [brand/BRAND.md](brand/BRAND.md). Research behind the concept: [docs/RESEARCH.md](docs/RESEARCH.md).

## License
MIT

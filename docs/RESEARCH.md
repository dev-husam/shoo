# Why this game — research notes (Dec 2026)

## What the market says
- **Puzzle is the biggest casual genre** — >44% of casual game revenue in H1 2026, ~$4.9B player spend in H1 2026.
  ([AppMagic H1 2026](https://appmagic.rocks/blog/casual-report-H12026), [Outlook Respawn](https://respawn.outlookindia.com/gaming/gaming-news/top-mobile-puzzle-games-ruling-the-global-grossing-charts-in-2026))
- **Hybrid-casual is where growth is** — hybrid-casual revenue +75% YoY in 2025 while downloads were flat; the top hybrid-casual titles now beat casual on D7 retention.
  ([Sensor Tower via GameDev Reports](https://gamedevreports.substack.com/p/sensor-tower-state-of-gaming-2026), [PocketGamer.biz](https://www.pocketgamer.biz/what-happened-to-hypercasual-the-markets-evolution-over-the-past-year/))
- **Sort / Block / "arrow-escape" subgenres are the hot new puzzle lines** — Block Puzzle (which AppMagic groups arrow-style games into) rose sharply Jan → summer 2026; Sort overtook Blast as #3 puzzle subgenre by IAP.
  ([AppMagic: Puzzles in 2026](https://appmagic.rocks/blog/puzzles-in-2026), [Mobidictum](https://mobidictum.com/sort-block-screw-mechanics-puzzle-games-market/), [Deconstructor of Fun](https://www.deconstructoroffun.com/blog/2026/2/6/sort-puzzles-how-a-new-subgenre-is-born), [Naavik](https://naavik.co/digest/how-niche-subgenres-are-reshaping-the-mobile-puzzle-market/))
- **Installs are getting expensive, retention is king** — paid-to-organic ratio up 61%; studios shifting from UA to retention.
  ([Adjust Gaming Insights 2026](https://www.adjust.com/blog/gaming-app-insights-2026/))
- **Players want offline + light/no ads**; daily challenges and streaks are the top retention tactics; the Wordle model (one daily puzzle + spoiler-free share card) drove organic growth with zero ad spend.
  ([Plarium](https://plarium.com/en/blog/best-puzzle-games-android/), [PocketGamer.biz retention tactics](https://www.pocketgamer.biz/app-annie-reveals-the-top-10-retention-tactics-which-turn-first-time-users-into-repeat-players))

## The decision
A **small, original arrow-clearing puzzle** hits the trending subgenre while staying solo-buildable:
1. **Trend fit** — arrow/block-escape mechanics are rising; easy to understand from one screenshot.
2. **Free organic growth** — daily puzzle + streak + emoji share card = Wordle-style word-of-mouth, no paid UA.
3. **Infinite content for free** — procedural, *solvable-by-construction* levels (no level designer, no server).
4. **Tiny & fast** — Canvas 2D, no engine, ~12 KB gzipped JS, idle board renders zero frames.
5. **Our own identity** — the *shoo* critters, eyes + chevron heads, chunky toy shading, cream/coral palette.

## Stack decision
| Option | Verdict |
|---|---|
| Godot 4 | Great native perf, but heavier binaries and harder automated testing; overkill for a 2D grid puzzle. |
| Flutter + Flame | Fine, but larger runtime for a single-screen puzzle. |
| Unity | Overkill; licence terms; large builds. |
| **TypeScript + Canvas 2D + Vite + Capacitor** ✅ | Tiny bundle, instant start, unit-testable pure core, one codebase → Android + iOS + web (playable demo on GitHub Pages). All MIT/free. |

([Capacitor games guide](https://capacitorjs.com/docs/guides/games), [Phaser vs Kaplay vs Excalibur 2026](https://phaser.io/news/2026/04/phaser-vs-kaplay-vs-excalibur-2d-web-game-framework))

## Name check
Searched App Store / Google Play for "Shoo" puzzle titles: closest hit is *Shoo-Ma: Marble Shooter* (different genre). Re-check trademarks before launch.

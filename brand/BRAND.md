# Shoo! — Brand & Identity

## The idea
**Shoo!** is what you say to something in your way. The board is crowded with *shoos* — chubby, arrow-shaped
critters that only ever travel the way they face. Tap one and it zips off the board. Tap one whose path is
blocked and it bonks into its neighbour and bounces back. Clear them all.

- **Name:** Shoo!  (always with the exclamation mark in the logo; "Shoo" is fine in running text)
- **Tagline:** *Clear the board, one tap at a time.*
- **Alt lines:** "Tap. Zip. Gone." · "A tiny daily dose of tidy." · "Make way!"
- **Category:** Puzzle · Casual · Offline

## Personality
Friendly, tidy, a little cheeky. Calm, never frantic. Rewards reading the board, not reflexes.
No dark patterns: no energy timers, no fake urgency, works fully offline.

### Voice
| Do | Don't |
|----|-------|
| Short, warm, playful: "Flawless!", "The shoos win this round." | Shouty hype: "AMAZING!!! MEGA WIN!!!" |
| Talk to the player as "you" | Blame the player ("You failed") |
| Use the critter name: *shoos* | Call them "arrows" or "blocks" in UI copy |

## Logo
- `logo.svg` — mascot + wordmark (horizontal).
- `icon.svg` — app icon master (full-bleed square; stores apply their own corner mask).
- `icon-foreground.svg` / `icon-background.svg` — Android adaptive icon layers (content inside the 66% safe zone).
- `mascot.svg` — the hero shoo, transparent.

Clear space around the logo = the height of one mascot eye × 2. Never recolour the mascot outside the palette,
never rotate it to a diagonal (shoos only move in four directions — that is the rule of the world).

## Colour
See `palette.json`. Cream + Ink carry the UI; the five shoo colours are reserved for game pieces and accents.
**Coral** is the hero colour (primary buttons, the "!" in the wordmark, the mascot).

| Token | Hex | Use |
|---|---|---|
| Cream | `#FFF6E9` | Light background |
| Ink | `#1E1B3A` | Text, speed lines, pupils |
| Well | `#F3E4CF` | Board well, secondary surfaces |
| Night | `#15132B` | Dark background |
| Coral | `#FF6B57` / shade `#D9493A` | Hero, primary CTA |
| Mango | `#FFB627` / `#E0951A` | Piece |
| Mint | `#2EC4A6` / `#1E9C83` | Piece |
| Sky | `#4D9DE0` / `#3477B8` | Piece |
| Grape | `#9B6BFF` / `#7A4BE0` | Piece |

Every piece has a darker *shade* drawn 5% below it — the chunky "toy" look. Buttons use the same trick.

## Typography
System rounded stack — zero font files, instant load, native feel on every device:
`ui-rounded, "SF Pro Rounded", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`.
Wordmark: weight 900, tracking −4%. UI headings 800–900, body 600. For marketing art where a fixed
face is needed, use **Nunito Black** (SIL Open Font License, free).

## Sound & haptics
All sounds are synthesised (WebAudio): a rising "zip" whose pitch climbs with combos, a soft low "bonk" for
bumps, a four-note major arpeggio for a clear. Light haptic tick on every clear, warning buzz on a bump.

## Motion
Pieces pop in centre-out with a springy overshoot, exit with an ease-in "zip", bumps travel to the blocker and
spring back while the blocker wobbles. Respect `prefers-reduced-motion` in UI chrome.

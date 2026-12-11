# Visual direction

Beatroom's look and feel (#8). The values live in [`apps/web/src/index.css`](../apps/web/src/index.css) (`@theme`) and [`apps/web/src/components/ui/tokens.ts`](../apps/web/src/components/ui/tokens.ts). Change them there, not in components. There is no Figma; this page and the running app are the design reference.

## 1. The idea: a sampler in a dark room

Beatroom should feel like a piece of studio hardware at night: a matte black box, small labels, and pads that **light up** when they're on. Neon is the light coming _from_ the music, not paint on the walls.

That gives one rule that decides most questions:

> **Only things that sound, or are about to, glow.** Lit steps, the playhead, the visualizer and a player's own color. Panels, cards, buttons and text never glow.

### What we avoid

These are the habits that make an interface look generated. Don't add them:

- Purple-to-blue gradients, gradient text, mesh or "aurora" backgrounds.
- Frosted glass (`backdrop-blur`) and translucent cards stacked on each other.
- Glow or drop shadows on containers. Panels are separated by a 1 px hairline.
- Emoji as icons, sparkles, "✨ AI" flourishes. Monochrome text glyphs are fine where a symbol helps (♩ ❄).
- Everything rounded and pill-shaped. Hardware has small radii.
- Several neon colors on one element. One element, one light.
- Bouncy, springy motion everywhere. Things snap, like buttons on a machine.
- Filler copy ("Unleash your creativity"). Say what the thing does.

### Reference points (moodboard)

Kinds of things to look at, not products to copy:

| Area                          | Look at                                                                      | What to take                                                                                          |
| ----------------------------- | ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Studio and grid               | Pad controllers and step sequencers with lit pads; LED rows on drum machines | Matte dark body, pads that are dark until lit, light coming from the pad itself, small printed labels |
| Transport and timers          | Segment and dot-matrix displays on synths and DJ gear                        | Monospace numbers, high contrast, nothing decorative around them                                      |
| Battle (lobby, build, reveal) | Two-channel mixers, split-screen fighting-game versus screens                | Two sides, two colors, clear "you are here"                                                           |
| Results                       | Scoreboards and club-flyer typography                                        | One huge number, a plain table, one bright color for the winner                                       |
| Chaos events                  | Stage lighting cues, strobe and freeze effects                               | Each event its own light and entrance, short and over quickly                                         |

## 2. Color

### Surfaces and text

Near-black and neutral, with a hint of cool. Higher numbers are darker.

| Token         | Value                     | Use                                 |
| ------------- | ------------------------- | ----------------------------------- |
| `surface-950` | `#08090a`                 | Page background; text on neon fills |
| `surface-900` | `#0f1013`                 | Panels                              |
| `surface-800` | `#17181c`                 | Off steps, inputs, rows             |
| `surface-700` | `#212328`                 | Beat-start steps, secondary buttons |
| `surface-600` | `#2c2f35`                 | Hover                               |
| `line`        | `rgb(255 255 255 / 0.07)` | Hairline borders (`shadow-panel`)   |
| `ink`         | `#ececef`                 | Text                                |
| `ink-muted`   | `#a4a7af`                 | Secondary text, labels              |
| `ink-subtle`  | `#8b8e97`                 | Hints, empty states                 |

### Neon

| Token      | Value                   | Use                                                                                        |
| ---------- | ----------------------- | ------------------------------------------------------------------------------------------ |
| `accent`   | `#c6ff3a` acid lime     | The one brand light: primary buttons (with dark text), focus ring, playhead, Side / Team A |
| `player-1` | `#ff3d8b` hot pink      | Seat 1                                                                                     |
| `player-2` | `#22e1ff` electric cyan | Seat 2, Side / Team B                                                                      |
| `player-3` | `#ff9e2c` orange        | Seat 3                                                                                     |
| `player-4` | `#b57bff` violet        | Seat 4                                                                                     |

The player colors are far apart in hue, so four people on one Chaos grid stay readable. Lime is kept for the interface, so a player's steps are never confused with the playhead.

### Status

`success` `#3ee08f`, `warning` `#ffb23e`, `danger` `#ff5a6a` for text. Filled danger buttons use `danger-strong` `#d4213a` with white text.

### Contrast

Every text/background pair the components use passes WCAG AA (4.5:1). Text on a neon fill is always `surface-950`, never white. [`contrast.test.ts`](../apps/web/src/components/ui/contrast.test.ts) checks this against `index.css`. If you change a color and it fails, pick a different value; don't loosen the test.

## 3. Type

System fonts only: no web fonts to download, nothing to flash on a phone.

- **Sans** (`font-sans`, system UI stack): everything by default.
- **Display** (`font-display`): the same stack, bold with tight tracking, for room titles, phase headings and the winner.
- **Mono** (`font-mono`): numbers that change (timers, BPM, scores, room codes), so digits don't jump.

Scale (Tailwind): `text-xs` labels, `text-sm` controls and body in panels, `text-base` body, `text-lg`/`text-2xl` section and phase titles, `text-4xl`+ only for the countdown, the theme reveal and the winner.

Section labels inside panels are small and quiet (`text-sm font-semibold text-ink-muted`), like printed labels on a device.

## 4. Space, shape, depth

- Spacing follows Tailwind's 4 px scale. Panels use `p-4`, gaps `gap-3`/`gap-4`. Steps are `size-cell` (44 px, a comfortable touch target).
- Radius: steps 4 px (`rounded-cell`), controls 6 px (`rounded-control`), panels 10 px (`rounded-panel`). Avatars and status dots are the only circles.
- Depth: no drop shadows. `shadow-panel` is a 1 px hairline ring. `shadow-glow` is for lit things only.

## 5. Motion

- Under 200 ms for UI feedback, 300 ms at most (guide §6.4). Ease out; no overshoot on controls.
- A step lights up by fading in with a slight scale. The playhead moves in time with the music; it never animates on its own clock.
- Event banners in Chaos are the one place with personality: each type enters differently (slide, drop, flip).
- `prefers-reduced-motion`: framer-motion animations are reduced (`MotionConfig reducedMotion="user"`), CSS transitions are cut to ~0, the visualizer freezes and live cursors jump instead of gliding.

## 6. Layout and screens

Mobile-first. The breakpoints are Tailwind's: `sm` 640, `md` 768, `lg` 1024, `xl` 1280.

| Screen                           | Phone (≥ 360 px)                                                  | Desktop                                           |
| -------------------------------- | ----------------------------------------------------------------- | ------------------------------------------------- |
| Landing                          | Create and join stacked                                           | Side by side                                      |
| Join                             | One column form                                                   | Same, centered, max ~28 rem                       |
| Jam / Chaos studio               | Header wraps; grid scrolls sideways inside its panel; mixer below | Grid and (Chaos) ownership side by side from `lg` |
| Duel / Team lobby                | Sides stacked                                                     | Sides side by side                                |
| Build                            | Constraints above the grid                                        | Constraints in a right column from `xl`           |
| Reveal                           | Grids stacked                                                     | Grids stacked, playing one highlighted            |
| Vote (spectators, mostly phones) | Two big buttons filling the width                                 | Same, centered                                    |
| Results                          | Table fits at 360 px                                              | Same, centered                                    |

Rules that apply everywhere:

- The page never scrolls sideways. Only the grid may scroll horizontally, inside its panel.
- Headers wrap instead of overflowing.
- Touch targets are at least 44 px.
- Spectators can do everything on a phone: watch, listen, vote, see results.

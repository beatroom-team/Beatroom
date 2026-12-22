# Visual direction

Beatroom's look and feel (#8). The values live in [`apps/web/src/index.css`](../apps/web/src/index.css) (`@theme`) and [`apps/web/src/components/ui/tokens.ts`](../apps/web/src/components/ui/tokens.ts). Change them there, not in components. There is no Figma; this page and the running app are the design reference.

## 1. The idea: studio hardware in a warm, dark room

Beatroom should feel like a piece of warm studio hardware at night: a cream top plate in a walnut case, small printed labels, and pads that **light up** when they're on. The landing page's 3D groovebox ([`landing/groovebox.ts`](../apps/web/src/landing/groovebox.ts)) is the reference object, and the app uses the same palette. Light comes _from_ the music, not paint on the walls.

That gives one rule that decides most questions:

> **Only things that sound, or are about to, glow.** Lit steps, the playhead, the visualizer and a player's own color. Panels, cards, buttons and text never glow.

### What we avoid

These are the habits that make an interface look generated. Don't add them:

- Purple-to-blue gradients, gradient text, mesh or "aurora" backgrounds.
- Frosted glass (`backdrop-blur`) and translucent cards stacked on each other.
- Glow or drop shadows on containers. Panels are separated by a 1 px hairline.
- Emoji as icons, sparkles, "✨ AI" flourishes. Monochrome text glyphs are fine where a symbol helps (♩ ❄).
- Everything rounded and pill-shaped. Hardware has small radii.
- Several lit colors on one element. One element, one light.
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
| `surface-950` | `#0b0b0c`                 | Page background; text on light fills |
| `surface-900` | `#151517`                 | Panels                              |
| `surface-800` | `#0d0e10`                 | Inputs, rows                        |
| `surface-700` | `#1f1e1c`                 | Piano-roll cells, secondary buttons |
| `surface-600` | `#2b2a27`                 | Hover                               |
| `line`        | `rgb(255 255 255 / 0.07)` | Hairline borders (`shadow-panel`)   |
| `ink`         | `#efe8da`                 | Text                                |
| `ink-muted`   | `#c8c1b4`                 | Secondary text, labels              |
| `ink-subtle`  | `#a69f92`                 | Hints, empty states                 |

### Accent, studio palette and players

| Token           | Value                | Use                                                                                     |
| --------------- | -------------------- | --------------------------------------------------------------------------------------- |
| `accent`        | `#efe8da` cream      | Primary buttons (with dark text), focus ring, playhead, Side / Team A                   |
| `accent-strong` | `#c9a36b` brass      | Emphasis text, section labels on the landing page, active indicators                    |
| `brass`, `terra`, `sage`, `cream`, `walnut` | `#c9a36b`, `#c8674a`, `#8fb3a0`, `#e9dfc9`, `#5b3a24` | The groovebox and decorative pads; the drum tracks light in terra, sage, brass and cream |
| `player-1`      | `#e0805f` terracotta | Seat 1                                                                                  |
| `player-2`      | `#7fb7a4` sage       | Seat 2, Side / Team B                                                                   |
| `player-3`      | `#e9b872` brass      | Seat 3                                                                                  |
| `player-4`      | `#a99bd1` lilac      | Seat 4                                                                                  |

The player colors are far apart in hue, so four people on one Wild Card grid stay readable. Cream is kept for the interface, so a player's steps are never confused with the playhead.

### Status

`success` `#93c49b`, `warning` `#e9b872`, `danger` `#e7735e` for text. Filled danger buttons use `danger-strong` `#a8402c` with white text.

### Contrast

Every text/background pair the components use passes WCAG AA (4.5:1). Text on a light fill is always `surface-950`, never white. [`contrast.test.ts`](../apps/web/src/components/ui/contrast.test.ts) checks this against `index.css`. If you change a color and it fails, pick a different value; don't loosen the test.

A muted track dims only its steps, never its name. Badge fills are 15% of their tone, so the text on them keeps 4.5:1.

## 3. Type

Two web fonts, linked in `index.html` (to be self-hosted before launch), with system fallbacks:

- **Sans** (`font-sans`, system UI stack): everything by default.
- **Display** (`font-display`, Archivo): bold with tight tracking, for room titles, phase headings and the winner. The landing page also uses its wide (125%) width.
- **Mono** (`font-mono`, JetBrains Mono): numbers that change (timers, BPM, scores, room codes), so digits don't jump, and small uppercase labels on the landing page.

Scale (Tailwind): `text-xs` labels, `text-sm` controls and body in panels, `text-base` body, `text-lg`/`text-2xl` section and phase titles, `text-4xl`+ only for the countdown, the theme reveal and the winner.

Section labels inside panels are small and quiet (`text-sm font-semibold text-ink-muted`), like printed labels on a device.

## 4. Space, shape, depth

- Spacing follows Tailwind's 4 px scale. Panels use `p-4`, gaps `gap-3`/`gap-4`. Steps are `size-cell` tall (44 px, a comfortable touch target).
- **The studio is laid out like a DAW's channel rack and piano roll.** Each drum track is a strip: a status LED (sage while it plays, dark when muted), a raised name plate, then 32 raised pads in two bars: a small gap between beats and a wider one before bar 2. Beats alternate between a warm grey (`#3b3733`) and a terracotta-tinted grey (`#4a302a`); the playhead is a brass bar under the current step. The piano roll has a shaded 3D keyboard down its left edge, with black keys drawn between the white rows (the roll is C major, so they have no rows), and notes as short bars on a continuous grid that is two-thirds of a cell tall.
- Radius: pads 3 px, steps 4 px (`rounded-cell`), controls 6 px (`rounded-control`), panels 10 px (`rounded-panel`). Avatars and status dots are the only circles.
- Depth: no drop shadows. `shadow-panel` is a 1 px hairline ring. `shadow-glow` is for lit things only.

## 5. Motion

- Under 200 ms for UI feedback, 300 ms at most (guide §6.4). Ease out; no overshoot on controls.
- A step lights up by fading in with a slight scale. The playhead moves in time with the music; it never animates on its own clock.
- Event banners in Chaos are the one place with personality: each type enters differently (slide, drop, flip).
- `prefers-reduced-motion`: framer-motion animations are reduced (`MotionConfig reducedMotion="user"`), CSS transitions are cut to ~0, the visualizer freezes, live cursors jump instead of gliding, the Reveal's beat flash is off, the landing page's falling snow is not drawn, its snow pile lies still, the tree's lights stay lit, and its story chapters swap in place, without wipes and blurs.
- **Landing backdrop.** Behind the landing page sits a music studio at night, drawn in SVG ([`landing/StudioBackdrop.tsx`](../apps/web/src/landing/StudioBackdrop.tsx)): acoustic panels, monitors, speakers, a mixing desk and warm lamps on black. It is blurred and darkened so it reads as a room and never competes with the groovebox or the text; panels stay opaque on top of it. In December and January light snow falls over it ([`landing/Snow.tsx`](../apps/web/src/landing/Snow.tsx)) and pauses in hidden tabs.
- **Landing winter scene.** In the same two months snow piles up on top of the Create and Join panels ([`landing/SnowPile.tsx`](../apps/web/src/landing/SnowPile.tsx)). Moving the cursor through it rolls snowballs, which grow, and drop off the outer ends and fade out. It never blocks a click. A Christmas tree stands in the snow ([`landing/ChristmasTree.tsx`](../apps/web/src/landing/ChristmasTree.tsx)): its sixteen lights are a bar of steps in the player colors, lit in order.

## 6. Layout and screens

Mobile-first. The breakpoints are Tailwind's: `sm` 640, `md` 768, `lg` 1024, `xl` 1280.

Inside a room, phones are used **sideways** (#151). An upright phone (`phone-portrait`: portrait and under 600 px wide) sees a full-screen prompt to turn it, with a Stay upright way out. Spectators don't: they watch and vote upright (#61). A sideways phone (`phone-landscape`: landscape and at most 500 px tall) gets `--spacing-cell` of 1.75 rem and narrower track names, so the grid scrolls sideways much less. Both variants are defined in `index.css`.

| Screen                           | Phone (≥ 360 px)                                                  | Desktop                                           |
| -------------------------------- | ----------------------------------------------------------------- | ------------------------------------------------- |
| Landing                          | Create and join stacked; nav links behind a Menu button           | Side by side; nav links inline                    |
| Join                             | One column form                                                   | Same, centered, max ~28 rem                       |
| Jam / Chaos studio               | Header wraps; grid scrolls sideways inside its panel; tool dock along the bottom, open tool under the grid | Grid full width (up to `max-w-screen-2xl`); tool dock on the left edge, icons magnify on hover with a name tag |
| Duel / Team lobby                | Sides stacked                                                     | Sides side by side                                |
| Build (players)                  | Theme above the grid; tool dock along the bottom, Constraints open first | Same as the studio: grid full width, dock on the left edge |
| Build (spectators)               | Constraints above the waiting card                                | Constraints in a right column from `xl`           |
| Reveal                           | Grids stacked; the page moves to the playing side and its grid turns pages with the playhead | Same, playing one highlighted                     |
| Vote (spectators, mostly phones) | Two big buttons filling the width                                 | Same, centered                                    |
| Results                          | Table fits at 360 px                                              | Same, centered                                    |

Rules that apply everywhere:

- The page never scrolls sideways. Only the grid may scroll horizontally, inside its panel.
- Headers wrap instead of overflowing.
- Touch targets are at least 44 px. Text links and sliders, which are thinner, are at least 24 px tall.
- Every page has one `<main>`, one `<h1>` and its own browser tab title (`usePageTitle`). When a screen replaces another, focus moves to the new one (`useKeepFocus`).
- Spectators can do everything on a phone: watch, listen, vote, see results.

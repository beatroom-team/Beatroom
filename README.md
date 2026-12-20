# Beatroom

Real-time collaborative and competitive beat-making in the browser.

Join a room from any device, build a beat together on a 32-step (two-bar) sequencer, and hear every edit instantly with playback in sync across devices. Or go head to head in timed challenges, scored by an algorithm and by spectator votes.

> **Status:** planning. The design is complete; the application code starts with the Week 1 scaffold. See the [implementation plan](docs/implementation-plan.md#12-implementation-phases) for the schedule.

## Game modes

| Mode | Players | Goal | Priority |
|---|---|---|---|
| **Open Floor** (Jam) | 2, one shared grid | Make a beat together, no timer | MVP |
| **Face-Off** (Duel) | 1 vs 1, private grids | Best beat on a theme in 3 minutes, then reveal and vote | MVP |
| **Tag Team** (Team Battle) | 2 vs 2, one grid per team | Duel with teammates sharing a grid | P1 |
| **Wild Card** (Chaos) | 4, one shared grid | Keep the groove through random chaos events | P2 |

Spectators can join any room by link or QR code, listen to the reveal and vote from their phones.

## How it works

- **Audio is generated locally** in every browser with Tone.js. The server only carries *state* (steps, tempo, effects, timers, scores), never audio, so traffic is tiny and latency is low.
- **The server is authoritative.** Clients send intents over Socket.io; the Node.js server validates them with shared Zod schemas, applies them and broadcasts the result.
- **Clock sync** estimates each device's offset from the server clock, so everyone starts the loop at the same real-world moment.
- **Scoring** is deterministic and explainable: groove, density, syncopation, variety and theme compliance (60%) plus spectator votes (40%).

Details, diagrams and the full event contract are in the [implementation plan](docs/implementation-plan.md).

## Tech stack

React, Vite, TypeScript, Tone.js, Zustand, Tailwind CSS, Framer Motion · Node.js, Express, Socket.io, Zod · MongoDB Atlas + Mongoose · pnpm workspaces · Vercel (web) + Render/Railway (server).

## Repository layout

```
apps/web/          React + Vite client
apps/server/       Node.js + Express + Socket.io server
packages/shared/   Socket events, Zod schemas, types, constants
docs/              Plan and developer guides
```

## Quick start

```bash
git clone https://github.com/DinVisel/Beatroom.git
cd Beatroom
corepack enable
pnpm install
cp apps/server/.env.example apps/server/.env
cp apps/web/.env.example apps/web/.env
pnpm dev
```

The web app runs at http://localhost:5173 and the server at http://localhost:3001. Full setup, environment variables and troubleshooting: [docs/development-setup.md](docs/development-setup.md).

## Documentation

| Document | Purpose |
|---|---|
| [docs/implementation-plan.md](docs/implementation-plan.md) | **What** we build: modes, architecture, data flow, event contract, data model, scoring, clock sync, phases |
| [docs/implementation-guide.md](docs/implementation-guide.md) | **How** we write code: golden rules, patterns per layer, recipes, testing, phase checklist |
| [docs/git-workflow.md](docs/git-workflow.md) | Issues, project board, branches, commits, pull requests, reviews, merging |
| [docs/development-setup.md](docs/development-setup.md) | Tools, install, environment variables, scripts, troubleshooting |
| [docs/visual-direction.md](docs/visual-direction.md) | **How it looks**: palette, type, spacing, motion, responsive layout per screen |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Short contributor checklist |
| [AGENTS.md](AGENTS.md) | Rules for AI coding agents |

## Contributing

Work is tracked on the [Beatroom project board](https://github.com/users/DinVisel/projects/2). In short: pick an issue, branch from `main` (`feat/12-short-desc`), commit with [Conventional Commits](https://www.conventionalcommits.org/), open a PR with `Closes #12`, get one approval and green CI, then squash merge. Read [CONTRIBUTING.md](CONTRIBUTING.md) before your first PR.

## Development log

Exceptions to the normal workflow, so the history makes sense later.

- **Frontend fast-track (Dec 2026).** PRs #68 (design tokens and UI kit, #10), #69 (step grid, #15), #70 (transport bar and track controls, #16), #71 (Enter studio gate and local Jam studio, part of #17), #72 (Landing page and room join screen, part of #25), #73 (presence bar and reconnecting banner, part of #26), #74 (room store, #12), #75 (spectrum visualizer, part of #54), #76 (match lobby and theme draw, part of #42), #77 (build phase and reveal, part of #43), #78 (spectator voting, part of #50), #79 (results screen, part of #51), #80 (Team Battle identity, part of #56), #81 (live cursors, part of #34), #82 (optimistic edits, part of #28), #83 (Chaos view, part of #59), #85 (contrast, phone headers and reduced motion, part of #61) and #86 (neon visual direction, closes #8) were merged without a teammate's approval so the frontend could keep moving while the shared types (#5) and the server foundation are still in progress. All eighteen passed lint, typecheck, tests and build locally and were checked in the browser, but CI (#4) did not exist yet. Token values are placeholders until the visual direction (#8), the filter range in #70 is a placeholder until the effects work (#14), #71 runs on a silent audio stub and local state until the AudioEngine (#13) and room store (#12) land, so #17 stays open, and #72 creates and joins rooms through a local stand-in until the room endpoints (#22) exist, so #25 stays open, and #73 shows only the local user, always connected, until the socket client (#24) provides real presence and connection status, so #26 stays open. #74 applies changes locally with stand-in types until the shared types (#5) and the socket client (#24) exist. #75 draws a stand-in spectrum until the AudioEngine (#13) exposes its analyser, so #54 stays open. #76 runs the lobby and theme draw with practice players and a local theme pool until the match store (#41) and the server's match manager exist, so #42 stays open. #77 runs the build phase and a visual-only reveal on the same stand-in until the match store (#41), the AudioEngine (#13) and synced reveal playback (#40) exist, so #43 stays open. #78 collects votes from practice spectators on the same stand-in until the server's vote collector and the match store (#41) exist, so #50 stays open. #79 shows a fixed, clearly labelled sample `match-results` payload, never scores computed in the browser, until the server's scoring and the match store (#41) exist, so #51 stays open. #80 shows a practice teammate on the shared grid until the side channel (#55) and live cursors (#34) exist, so #56 stays open. #81 shares cursors between tabs of one browser through a BroadcastChannel stand-in until the socket client (#24) and the server's cursor handler (#33) exist, so #34 stays open. #82 makes step and track edits optimistic in the store, but nothing sends or receives them until the socket client (#24) exists, so #28 stays open. #83 runs Chaos rounds against a local stand-in for the chaos engine (#57) and exports the beat as a file instead of saving it, so #59 stays open. #85 covers only the parts of the polish pass that don't need the design template, so #61 stays open. #72 added the `qrcode.react` dependency for the share QR code and #74 added `zustand`. #117 (mixer knobs turn with horizontal drags, no issue) was merged the same way later, after passing lint, typecheck, tests and build locally, a browser check and CI. The Keys section PRs #126 (Keys plan, #118), #127 (keys shared types, #119), #128 (keys server, #120), #129 (keys instrument, #121), #130 (keys store and socket, #122), #131 (PianoRoll component, #123), #132 (Keys section in every screen, #124), #133 (piano roll cursors, #124) were merged the same way, after passing lint, typecheck, tests and build locally and CI. #134 (warm studio redesign: 3D groovebox landing page, new mode names and one palette app-wide, no issue) was merged the same way, after passing lint, typecheck, tests and build locally, a browser check and CI; it added the `three` dependency for the landing groovebox. #135 (flying keys on the landing groovebox, no issue) was merged the same way, after passing lint, typecheck, tests and build locally, a browser check and CI. #136 (the keys fly across the whole scroll story, no issue) was merged the same way. #137 (the pads fly with the keys, no issue) was merged the same way. #138 (groovebox depth and a shade behind the landing copy, no issue) was merged the same way. #142 (the studio redesigned as a channel rack and a piano roll with a 3D keyboard, no issue) was merged the same way. #143 (the outcome screen, part of #139: built and used at the end of a Wild Card round; Face-Off and Tag Team still to come) was merged the same way. #144 (the outcome screen for Face-Off and Tag Team, part of #139, including the server rule that allows play/stop in Results) was merged the same way, with the user's go-ahead for its server change. #145 (Finish work: name the record, lock the room and loop the beat on the outcome screen, part of #140, with its server event and lock rules) is merged the same way only with the user's go-ahead for its server change; the DJ sleeve design is still to come, so #140 stays open. #146 (the DJ sleeve, closes #140) was merged the same way, after passing lint, typecheck, tests and build locally, a browser check and CI. #147 (press and drag to paint steps on the drum grid, no issue) was merged the same way. #150 (press and drag in the piano roll too, no issue) was merged the same way. #148 (the landing keys fly one way, from chapter 1 to the climax in chapter 4, no issue) was merged the same way. #149 (a blurred studio backdrop and winter snow behind the landing page, no issue) was merged the same way. #159 (the landing hero shade runs to the window edge, so no backdrop strip shows on the left of wide screens, no issue) was merged the same way, after passing lint, typecheck, tests and build locally and CI, without a browser check. #163 (a longer Face-Off and Tag Team reveal of at least 15 s a side, Voting skipped when nobody watches, and "Play my beat" in Build, no issue) was merged the same way, with the user's go-ahead for its server change, after passing lint, typecheck, tests and build locally and CI, without a browser check. #164 (the landing groovebox loses the knob that sat off its panel, and its jog discs fly with the keys and pads, no issue) was merged the same way, after passing lint, typecheck, tests and build locally and CI, without a browser check. #165 (every grid grows to 32 steps, two bars, no issue) was merged the same way, with the user's go-ahead for its shared and server change, after passing lint, typecheck, tests and build locally, a browser check and CI. #166 (the Open Floor grid full width with a dock of studio tools, no issue) was merged the same way, after passing lint, typecheck, tests and build locally, a browser check and CI. #167 (the Face-Off and Tag Team build phase and Wild Card on the studio dock, no issue) was merged the same way, after passing lint, typecheck, tests and build locally, a browser check and CI. #170 (phones use the studio sideways and touch no longer paints, closes #151) was merged the same way, after passing lint, typecheck, tests and build locally, a browser check and CI, without a real-phone check. #171 (creating a room says the server is waking up after 2 s, and rooms requests time out after 70 s, closes #169) was merged the same way, after passing lint, typecheck, tests and build locally and CI, without a browser check. #172 (the landing page wakes the server as it opens, part of #168) was merged the same way, after passing lint, typecheck, tests and build locally, a browser check and CI. #173 (a one-click "New room" in the same mode on the outcome screen, closes #139) was merged the same way, after passing lint, typecheck, tests and build locally, a browser check and CI. #177 (optional accounts, server half: sign-up, sign-in, sessions and signed-in room joins, part of #174) was merged the same way, with the user's go-ahead for its shared and server change, after passing lint, typecheck, tests and build locally and CI, without a run against a real database or on Render. #178 (sign in and create an account in the web app, and send the session to rooms, closes #174) was merged the same way, with the user's go-ahead, after passing lint, typecheck, tests and build locally and CI, without a browser check. #179 (Elo ratings for Face-Off and Tag Team and the leaderboard endpoint, part of #175) was merged the same way, with the user's go-ahead for its shared and server change, after passing lint, typecheck, tests and build locally and CI, without a run against a real database. #180 (the Leaderboard page, closes #175) was merged the same way, with the user's go-ahead, after passing lint, typecheck, tests and build locally, a browser check with a stubbed response and CI. #183 (profile pictures, profile edits and public profiles, server half, part of #176) was merged the same way, with the user's go-ahead for its shared and server change, after passing lint, typecheck, tests and build locally and CI, without a run against a real database. #184 (profile pictures everywhere players show, and the profile page with an edit form, part of #176) was merged the same way, with the user's go-ahead, after passing lint, typecheck, tests and build locally, a browser check with a stubbed response and CI. #185 (match history, records and finished-match endpoints, part of #176) was merged the same way, with the user's go-ahead for its shared and server change, after passing lint, typecheck, tests and build locally and CI, without a run against a real database. #186 (match history and records on profiles, and a read-only match page, closes #176) was merged the same way, with the user's go-ahead, after passing lint, typecheck, tests and build locally, a browser check with stubbed responses and CI. Reviews and design feedback are still welcome as follow-up issues.

## For coding agents

If you are an AI coding agent (Claude Code, Codex, Copilot, Cursor or similar):

1. **Read [AGENTS.md](AGENTS.md) first.** It holds the hard rules, the commands to run, and the git rules for agents.
2. Then read [docs/implementation-plan.md](docs/implementation-plan.md) and [docs/implementation-guide.md](docs/implementation-guide.md) for the area you are changing.
3. Follow [CONTRIBUTING.md](CONTRIBUTING.md) and [docs/git-workflow.md](docs/git-workflow.md) for branches, commits and PRs.

Key points: never push to `main` or merge PRs, keep the server authoritative, never leak the opponent's grid, never use `setTimeout` for musical timing, keep secrets out of the client, and run `pnpm lint && pnpm typecheck && pnpm test && pnpm build` before reporting a task as done. Claude Code loads `AGENTS.md` automatically through [CLAUDE.md](CLAUDE.md).

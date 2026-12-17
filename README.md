# Beatroom

Real-time collaborative and competitive beat-making in the browser.

Join a room from any device, build a beat together on a 16-step drum sequencer and pitched Keys piano roll, and hear every edit instantly with playback synchronized across devices. Or go head to head in timed challenges scored by a deterministic algorithm and live spectator votes.

## Live Demo

- **Web App (Vercel):** https://beatroom-jade.vercel.app
- **Backend Server Health (Render):** `https://<YOUR-RENDER-SERVICE>.onrender.com/api/health` *(replace with live Render URL)*

> Note: The backend runs on Render's free tier and sleeps after 15 minutes of inactivity. Open the `/api/health` URL ~30–50 seconds before a live session or demo to wake it up.

## Screenshots

<!-- TODO(#64): Replace placeholders below with screenshots provided by DinVisel -->

| Screen | Preview |
|---|---|
| **Landing & 3D Groovebox** | `<!-- ![Landing page](docs/screenshots/landing.png) -->` |
| **Open Floor (Jam) Studio & Piano Roll** | `<!-- ![Open Floor studio](docs/screenshots/jam-studio.png) -->` |
| **Face-Off (Duel) — Build & Reveal** | `<!-- ![Face-Off build and reveal](docs/screenshots/duel-reveal.png) -->` |
| **Spectator Voting (Mobile)** | `<!-- ![Mobile spectator voting](docs/screenshots/mobile-voting.png) -->` |
| **Results & DJ Sleeve Outcome** | `<!-- ![Results and outcome sleeve](docs/screenshots/results-outcome.png) -->` |
| **Wild Card (Chaos) Mode** | `<!-- ![Wild Card chaos mode](docs/screenshots/chaos-mode.png) -->` |

## Game Modes

| Mode | Players | Grids | Goal |
|---|---|---|---|
| **Open Floor** (`jam`) | 2 | 1 shared grid | Make a beat together with no timer, live cursors, and color-coded step authorship |
| **Face-Off** (`duel`) | 2 (1 vs 1) | 1 private grid each | 3-minute themed build with hidden opponent grids, synced 2-loop reveal, spectator voting, and scored results |
| **Tag Team** (`team`) | 4 (2 vs 2) | 1 private grid per team | Face-Off with teammates collaborating on a shared private grid and side-channel cursors |
| **Wild Card** (`chaos`) | 4 | 1 shared grid | 5-minute round with per-player track ownership and server-triggered chaos events every 25–35 s (Tempo Shift, Track Swap, Freeze, Mirror, Mute Roulette) |

- **Keys / Piano Roll:** Every mode includes a pitched 16-step piano roll (`keys`) alongside the 6 percussion/synth tracks (`kick`, `snare`, `hat`, `clap`, `bass`, `synth`), with press-and-drag painting and live cursors.
- **Spectators:** Anyone can join any room read-only via link or QR code without consuming player slots, hear the synchronized reveal, and vote from their phones.

## Architecture

**Core principle:** Audio is synthesized locally in every browser using Tone.js. The Node.js server never streams audio — it only validates and relays lightweight state (steps, notes, BPM, mix/effects, timers, votes, scores), keeping bandwidth tiny and latency low.

```mermaid
flowchart LR
    subgraph Client["Browser (Player or Spectator)"]
        UI["React + Tailwind + Three.js UI"] --> Store["Zustand Stores"]
        Store --> Audio["Tone.js Audio Engine"]
        Store <--> Sock["Typed Socket.io Client"]
    end

    subgraph Server["Node.js Server (Express + Socket.io)"]
        IO["Socket.io Gateway"] --> RM["RoomManager & Permissions"]
        RM --> MEM[("In-Memory LiveRoom")]
        RM --> CLK["Clock / Transport Service"]
        RM --> MM["MatchManager & VoteCollector"]
        MM --> SC["Scoring Engine"]
        RM --> CH["ChaosEngine"]
        SC -. optional .-> AIJ["AI Judge Comment"]
        RM --> PER["Debounced Persistence (3 s)"]
        API["Express REST API"] --> RM
    end

    DB[("MongoDB Atlas")]
    LLM["LLM API"]

    Sock <-- "WebSocket (Zod-validated)" --> IO
    PER <--> DB
    AIJ -. "3 s timeout + fallback" .-> LLM
```

- **Server-authoritative pipeline:** Every client intent is parsed with shared `@beatroom/shared` Zod schemas → membership lookup → pure server-side permission check (role, phase, side, track ownership, freeze) → state mutation + `version++` → broadcast on the appropriate channel → debounced MongoDB save.
- **Channel isolation (zero grid leaks):** Private edits and cursors in Face-Off and Tag Team travel strictly on `room:{code}:side:{A|B}`, and `room-state` snapshots are filtered per user so the opponent's grid is never sent before Reveal.
- **Persistence:** Room snapshots are saved to MongoDB Atlas on a 3-second debounce (immediately when the last user leaves), evicted from memory after 10 minutes idle, and hydrated transparently on reload.

## Clock Synchronization

To keep multiple devices locked to the same beat without streaming audio:

1. **Offset estimation:** Each client sends 5 `clock-ping` samples (`t0`), receives `clock-pong` (`t0`, `serverTime = ts`), and measures at arrival (`t1`):
   ```text
   rtt    = t1 - t0
   offset = ts + rtt / 2 - t1   // serverTime ≈ Date.now() + offset
   ```
   The sample with the **lowest RTT** (least jitter) is kept and refreshed every 30 seconds.
2. **Synchronized start:** On `play` (and during Reveal), the server schedules `startAt = serverNow + 300 ms` and broadcasts `{ startAt, bpm }`. Each browser converts `localStartMs = startAt - offset` and schedules `Tone.Transport.start(...)` on the Web Audio clock — never with `setTimeout`.
3. **Late joiners & live BPM changes:** Late joiners compute `loopPosition(nowServer, startAt, bpm)` (`elapsed mod loopDuration`) to jump in on the right beat. Live BPM changes re-anchor `startAt` cleanly at the next bar boundary (`nextBarBoundary`).

## Scoring Algorithm

Competitive rounds are scored deterministically on the server from each side's final grid so results are fair, reproducible, and explainable:

| Criterion | Max Points | Measurement |
|---|---:|---|
| **Groove** | 25 | Kick on step 1 and at least one other strong beat (5, 9, 13); snare or clap on step 5 and/or 13 |
| **Density balance** | 20 | Share of active tracks within healthy note density ranges (kick 15–40%, snare 10–25%, hi-hat 25–75%, others 10–50%) |
| **Syncopation** | 15 | Share of notes on offbeat 16ths (steps 2, 4, ..., 16); full points between 20% and 50% |
| **Variety** | 20 | Active track count (up to 4 counts fully) and distinct rhythmic patterns across tracks |
| **Theme compliance** | 20 | Fraction of round constraints satisfied (target BPM, `maxTracks`, `requireStep`, `forbidTrack`) |
| **Algorithm Total** | **100** | |

**Final score & tie-breakers:**
```text
finalScore = 0.6 * algorithmScore + 0.4 * voteScore
voteScore  = 100 * votesForSide / totalVotes
```
- With **0 spectator votes**, `finalScore = algorithmScore`.
- **Tie-breakers:** more spectator votes → higher groove score.
- **AI judge commentary (optional):** After scores are finalized, the server may request a short playful comment with a 3-second timeout and automatic deterministic template fallback. The comment never influences the score.

## Tech Stack

- **Frontend:** React 19, Vite, TypeScript, Tone.js, Zustand, Tailwind CSS 4, Framer Motion, Three.js, React Router
- **Backend:** Node.js (22 LTS), Express 5, Socket.io, Zod, Mongoose, Anthropic SDK (optional judge comment)
- **Database:** MongoDB Atlas
- **Monorepo & QA:** pnpm workspaces, Vitest, ESLint, Prettier, GitHub Actions CI
- **Hosting:** Vercel (`apps/web`) + Render (`apps/server`)

## Repository Layout

```text
apps/web/          React + Vite client (audio/, net/, store/, components/, modes/, landing/, visualizer/, pages/)
apps/server/       Node.js + Express + Socket.io server (rooms/, handlers/, clock/, match/, scoring/, chaos/, db/, routes/)
packages/shared/   Socket events, Zod schemas, model types, constants, clock & keys helpers
docs/              Implementation plan, developer guides, visual direction
```

## Quick Start (Local Development)

**Prerequisites:** Node.js 22+, pnpm 9+ (`corepack enable`), and a MongoDB Atlas URI (or local MongoDB).

```bash
git clone https://github.com/beatroom-team/Beatroom.git
cd Beatroom
corepack enable
pnpm install
cp apps/server/.env.example apps/server/.env
cp apps/web/.env.example apps/web/.env
```

Edit `apps/server/.env` with your `MONGODB_URI` (keep `CLIENT_ORIGIN=http://localhost:5173` and `VITE_SERVER_URL=http://localhost:3001` in `apps/web/.env`), then run:

```bash
pnpm dev            # Web (http://localhost:5173) + Server (http://localhost:3001)
```

### Useful Scripts

```bash
pnpm lint           # ESLint across all workspaces
pnpm format:check   # Prettier formatting check
pnpm typecheck      # TypeScript check across all workspaces
pnpm test           # Vitest unit + integration tests
pnpm build          # Production build (shared -> server & web)
```

Full setup, environment variables, deployment steps, and troubleshooting: [docs/development-setup.md](docs/development-setup.md).

## Documentation

| Document | Purpose |
|---|---|
| [docs/implementation-plan.md](docs/implementation-plan.md) | **What** we build: modes, architecture, data flow, event contract, data model, scoring, clock sync, phases |
| [docs/implementation-guide.md](docs/implementation-guide.md) | **How** we write code: golden rules, patterns per layer, recipes, testing, phase checklist |
| [docs/git-workflow.md](docs/git-workflow.md) | Issues, project board, branches, commits, pull requests, reviews, merging |
| [docs/development-setup.md](docs/development-setup.md) | Tools, install, environment variables, scripts, deployment, troubleshooting |
| [docs/visual-direction.md](docs/visual-direction.md) | **How it looks**: palette, type, spacing, motion, responsive layout per screen |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Short contributor checklist |
| [AGENTS.md](AGENTS.md) | Rules for AI coding agents |

## Contributing

Work is tracked on the [Beatroom project board](https://github.com/users/DinVisel/projects/2). Pick an issue, branch from `main` (`feat/12-short-desc`), commit with [Conventional Commits](https://www.conventionalcommits.org/), open a PR with `Closes #12`, get one approval and green CI, then squash merge. Read [CONTRIBUTING.md](CONTRIBUTING.md) before your first PR.

## Development log

Exceptions to the normal workflow, so the history makes sense later.

- **Frontend fast-track (Dec 2026).** PRs #68 (design tokens and UI kit, #10), #69 (step grid, #15), #70 (transport bar and track controls, #16), #71 (Enter studio gate and local Jam studio, part of #17), #72 (Landing page and room join screen, part of #25), #73 (presence bar and reconnecting banner, part of #26), #74 (room store, #12), #75 (spectrum visualizer, part of #54), #76 (match lobby and theme draw, part of #42), #77 (build phase and reveal, part of #43), #78 (spectator voting, part of #50), #79 (results screen, part of #51), #80 (Team Battle identity, part of #56), #81 (live cursors, part of #34), #82 (optimistic edits, part of #28), #83 (Chaos view, part of #59), #85 (contrast, phone headers and reduced motion, part of #61) and #86 (neon visual direction, closes #8) were merged without a teammate's approval so the frontend could keep moving while the shared types (#5) and the server foundation are still in progress. All eighteen passed lint, typecheck, tests and build locally and were checked in the browser, but CI (#4) did not exist yet. Token values are placeholders until the visual direction (#8), the filter range in #70 is a placeholder until the effects work (#14), #71 runs on a silent audio stub and local state until the AudioEngine (#13) and room store (#12) land, so #17 stays open, and #72 creates and joins rooms through a local stand-in until the room endpoints (#22) exist, so #25 stays open, and #73 shows only the local user, always connected, until the socket client (#24) provides real presence and connection status, so #26 stays open. #74 applies changes locally with stand-in types until the shared types (#5) and the socket client (#24) exist. #75 draws a stand-in spectrum until the AudioEngine (#13) exposes its analyser, so #54 stays open. #76 runs the lobby and theme draw with practice players and a local theme pool until the match store (#41) and the server's match manager exist, so #42 stays open. #77 runs the build phase and a visual-only reveal on the same stand-in until the match store (#41), the AudioEngine (#13) and synced reveal playback (#40) exist, so #43 stays open. #78 collects votes from practice spectators on the same stand-in until the server's vote collector and the match store (#41) exist, so #50 stays open. #79 shows a fixed, clearly labelled sample `match-results` payload, never scores computed in the browser, until the server's scoring and the match store (#41) exist, so #51 stays open. #80 shows a practice teammate on the shared grid until the side channel (#55) and live cursors (#34) exist, so #56 stays open. #81 shares cursors between tabs of one browser through a BroadcastChannel stand-in until the socket client (#24) and the server's cursor handler (#33) exist, so #34 stays open. #82 makes step and track edits optimistic in the store, but nothing sends or receives them until the socket client (#24) exists, so #28 stays open. #83 runs Chaos rounds against a local stand-in for the chaos engine (#57) and exports the beat as a file instead of saving it, so #59 stays open. #85 covers only the parts of the polish pass that don't need the design template, so #61 stays open. #72 added the `qrcode.react` dependency for the share QR code and #74 added `zustand`. #117 (mixer knobs turn with horizontal drags, no issue) was merged the same way later, after passing lint, typecheck, tests and build locally, a browser check and CI. The Keys section PRs #126 (Keys plan, #118), #127 (keys shared types, #119), #128 (keys server, #120), #129 (keys instrument, #121), #130 (keys store and socket, #122), #131 (PianoRoll component, #123), #132 (Keys section in every screen, #124), #133 (piano roll cursors, #124) were merged the same way, after passing lint, typecheck, tests and build locally and CI. #134 (warm studio redesign: 3D groovebox landing page, new mode names and one palette app-wide, no issue) was merged the same way, after passing lint, typecheck, tests and build locally, a browser check and CI; it added the `three` dependency for the landing groovebox. #135 (flying keys on the landing groovebox, no issue) was merged the same way, after passing lint, typecheck, tests and build locally, a browser check and CI. #136 (the keys fly across the whole scroll story, no issue) was merged the same way. #137 (the pads fly with the keys, no issue) was merged the same way. #138 (groovebox depth and a shade behind the landing copy, no issue) was merged the same way. #142 (the studio redesigned as a channel rack and a piano roll with a 3D keyboard, no issue) was merged the same way. #143 (the outcome screen, part of #139: built and used at the end of a Wild Card round; Face-Off and Tag Team still to come) was merged the same way. #144 (the outcome screen for Face-Off and Tag Team, part of #139, including the server rule that allows play/stop in Results) was merged the same way, with the user's go-ahead for its server change. #145 (Finish work: name the record, lock the room and loop the beat on the outcome screen, part of #140, with its server event and lock rules) is merged the same way only with the user's go-ahead for its server change; the DJ sleeve design is still to come, so #140 stays open. #146 (the DJ sleeve, closes #140) was merged the same way, after passing lint, typecheck, tests and build locally, a browser check and CI. #147 (press and drag to paint steps on the drum grid, no issue) was merged the same way. #150 (press and drag in the piano roll too, no issue) was merged the same way. #148 (the landing keys fly one way, from chapter 1 to the climax in chapter 4, no issue) was merged the same way. #149 (a blurred studio backdrop and winter snow behind the landing page, no issue) was merged the same way. #159 (the landing hero shade runs to the window edge, so no backdrop strip shows on the left of wide screens, no issue) was merged the same way, after passing lint, typecheck, tests and build locally and CI, without a browser check. Reviews and design feedback are still welcome as follow-up issues.

## For coding agents

If you are an AI coding agent (Claude Code, Codex, Copilot, Cursor or similar):

1. **Read [AGENTS.md](AGENTS.md) first.** It holds the hard rules, the commands to run, and the git rules for agents.
2. Then read [docs/implementation-plan.md](docs/implementation-plan.md) and [docs/implementation-guide.md](docs/implementation-guide.md) for the area you are changing.
3. Follow [CONTRIBUTING.md](CONTRIBUTING.md) and [docs/git-workflow.md](docs/git-workflow.md) for branches, commits and PRs.

Key points: never push to `main` or merge PRs, keep the server authoritative, never leak the opponent's grid, never use `setTimeout` for musical timing, keep secrets out of the client, and run `pnpm lint && pnpm typecheck && pnpm test && pnpm build` before reporting a task as done. Claude Code loads `AGENTS.md` automatically through [CLAUDE.md](CLAUDE.md).

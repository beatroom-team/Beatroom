# Beatroom

Real-time collaborative and competitive beat-making in the browser.

Join a room from any device, build a beat together on a **32-step (two-bar)** drum sequencer and pitched Keys piano roll, and hear every edit instantly with playback synchronized across devices. Or go head to head in timed challenges scored by a deterministic algorithm and live spectator votes, export your beat as WAV or JSON, and track Elo ratings and match history on your profile.

## Live Demo

- **Web App (Vercel):** https://beatroom-jade.vercel.app
- **Backend Server Health (Render):** https://beatroom-server.onrender.com/api/health

> Note: The backend runs on Render's free tier and sleeps after ~15 minutes of inactivity. Opening the landing page automatically nudges `/api/health` to wake the server (~30–60 s cold start).

## Screenshots

| Screen | Preview |
|---|---|
| **Landing & 3D Groovebox** | ![Landing page with the "Make the beat. Together." headline and the 3D Beatroom groovebox](docs/screenshots/landing.jpg) |
| **Create or Join a Room** | ![Create a room panel with the four modes next to the Join a room code field](docs/screenshots/create-room.png) |
| **Open Floor (Jam) 32-Step Studio & Piano Roll** | ![Open Floor studio with the 6-track 32-step pattern and the Keys piano roll](docs/screenshots/jam-studio.png) |
| **Per-Track Effects** | ![Effects panel with filter, reverb and delay knobs for each track](docs/screenshots/effects.png) |
| **Face-Off (Duel) Lobby** | ![Face-Off lobby with Side A and Side B players and their ready states](docs/screenshots/face-off-lobby.png) |
| **Open Floor Outcome & DJ Sleeve** | ![Open Floor outcome screen with the DJ Sleeve record, credits, loop playback and JSON/WAV export](docs/screenshots/results-outcome.png) |

## Game Modes & Studio Features

| Mode | Players | Grids | Goal |
|---|---|---|---|
| **Open Floor** (`jam`) | 2 | 1 shared 32-step grid | Make a beat together with no timer, live cursors, studio tool dock, WAV export, and Finish Work record naming |
| **Face-Off** (`duel`) | 2 (1 vs 1) | 1 private grid each | 3-minute themed build (hidden opponent grid, private "Play my beat"), synced Reveal (at least 15 s / 2 loops per side), spectator voting (skipped when no spectators), and scored Results |
| **Tag Team** (`team`) | 4 (2 vs 2) | 1 private grid per team | Face-Off with teammates collaborating on a shared private grid and side-channel cursors |
| **Wild Card** (`chaos`) | 4 | 1 shared 32-step grid | 5-minute round with per-player track ownership and server-triggered chaos events every 25–35 s (Tempo Shift, Track Swap, Freeze, Mirror, Mute Roulette) |

- **32-Step Sequencer & Keys Piano Roll:** Every mode has 6 percussion/sample tracks (`kick`, `snare`, `hat`, `clap`, `bass`, `synth`) plus a two-octave `C3–B4` Keys piano roll (up to 3-note chords per step), press-and-drag painting on desktop, landscape mobile studio support, per-track mix/effects (volume, mute, low-pass filter, reverb, delay), and live FFT visualizer.
- **Outcome Screen & Export:** Finished sessions render a deterministic **DJ Sleeve** record, player credits, loop playback, and browser-side **WAV** (offline `OfflineContext` render) & **JSON** export.
- **Optional Accounts, Elo Leaderboard & Profiles:** Guests play with zero sign-up. Signed-in accounts earn per-mode Elo ratings in Face-Off and Tag Team, appear on `/leaderboard`, customize avatars/bios on `/profile`, can delete their account there (password required; past matches keep their nickname), and browse public match history and finished records at `/u/:username`.
- **Spectators:** Anyone can join any room read-only via link or QR code without consuming player slots, hear the synchronized Reveal, and vote from their phones.

## Architecture

**Core principle:** Audio is synthesized locally in every browser using Tone.js. The Node.js server never streams audio — it only validates and relays lightweight state (steps, notes, BPM, mix/effects, timers, votes, scores), keeping bandwidth tiny and latency low.

```mermaid
flowchart LR
    subgraph Client["Browser (Player or Spectator)"]
        UI["React + Tailwind + Three.js UI"] --> Store["Zustand Stores (Room / Match / Chaos / Auth)"]
        Store --> Audio["Tone.js AudioEngine & Offline WAV Export"]
        Store <--> Sock["Typed Socket.io Client"]
        UI <--> REST["REST API Client"]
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
        MM --> ARCH["MatchArchive & Elo Ratings"]
        API["Express REST API (Rooms / Auth / Profiles / Leaderboard)"] --> RM
        API --> ARCH
    end

    DB[("MongoDB Atlas")]
    LLM["LLM API"]

    Sock <-- "WebSocket (Zod-validated)" --> IO
    REST <-- "HTTPS + Bearer Token" --> API
    PER <--> DB
    ARCH <--> DB
    AIJ -. "3 s timeout + fallback" .-> LLM
```

- **Server-authoritative pipeline:** Every client intent is parsed with shared `@beatroom/shared` Zod schemas → membership lookup → pure server-side permission check (role, phase, side, track ownership, freeze, lock) → state mutation + `version++` → broadcast on the appropriate channel → debounced MongoDB save.
- **Channel isolation (zero grid leaks):** Private edits, private Build playback, and cursors in Face-Off and Tag Team travel strictly on `room:{code}:side:{A|B}`, and `room-state` snapshots are filtered per user so the opponent's grid is never sent before Reveal.
- **Persistence & Archive:** Room snapshots save to MongoDB Atlas on a 3-second debounce (immediately when the last user leaves), evict from memory after 10 minutes idle, and hydrate transparently on reload. Finished matches archive once to MongoDB (`matches`) and atomically update signed-in players' Elo ratings.

## Clock Synchronization

To keep multiple devices locked to the same beat without streaming audio:

1. **Offset estimation:** Each client sends 5 `clock-ping` samples (`t0`), receives `clock-pong` (`t0`, `serverTime = ts`), and measures at arrival (`t1`):
   ```text
   rtt    = t1 - t0
   offset = ts + rtt / 2 - t1   // serverTime ≈ Date.now() + offset
   ```
   The sample with the **lowest RTT** (least jitter) is kept and refreshed every 30 seconds.
2. **Synchronized start:** On `play` (and during Reveal), the server schedules `startAt = serverNow + 300 ms` and broadcasts `{ startAt, bpm }`. Each browser converts `localStartMs = startAt - offset` and schedules `Tone.Transport.start(...)` on the Web Audio clock — never with `setTimeout`.
3. **Late joiners & live BPM changes:** Late joiners compute `loopPosition(nowServer, startAt, bpm)` (`elapsed mod loopDuration`) to jump in on the right beat of the two-bar loop. Live BPM changes re-anchor `startAt` cleanly at the next bar boundary (`nextBarBoundary`).

## Scoring Algorithm

Competitive rounds are scored deterministically on the server from each side's final 32-step grid so results are fair, reproducible, and explainable:

| Criterion | Max Points | Measurement |
|---|---:|---|
| **Groove** | 25 | Kick on step 1 and at least one other strong beat (5, 9, 13); snare or clap accenting 5 and/or 13 (without stomping all four downbeats 1, 5, 9, 13); drum tracks over 50% density earn 0 (spam guard) |
| **Density balance** | 20 | Share of active tracks within healthy note density ranges across the 32-step loop (kick 15–40%, snare 10–25%, hi-hat 25–75%, others/keys 10–50%) |
| **Syncopation** | 15 | Share of notes on offbeat 16ths (steps 2, 4, ..., 32); full points between 18% and 45%; tracks over 75% density are excluded (spam guard) |
| **Variety** | 20 | Distinct rhythmic patterns (up to 4 counts fully) and share of active tracks with distinct patterns |
| **Theme compliance** | 20 | Fraction of round constraints satisfied (target BPM, `maxTracks`, `requireStep`, `forbidTrack`) |
| **Algorithm Total** | **100** | |

**Final score, tie-breakers & ratings:**
```text
finalScore = 0.6 * algorithmScore + 0.4 * voteScore
voteScore  = 100 * votesForSide / totalVotes
```
- With **0 spectator votes**, `finalScore = algorithmScore` (and Voting is skipped automatically).
- **Tie-breakers:** more spectator votes → higher groove score.
- **AI judge commentary (optional):** After scores are finalized, the server may request a short playful comment (`LLM_API_KEY`) with a 3-second timeout and automatic deterministic template fallback. The comment never influences the score.
- **Elo ratings:** Rated matches between signed-in accounts adjust per-mode Elo (starting at `1000`, `K = 32`); guests are unaffected.

## Tech Stack

- **Frontend:** React 19, Vite, TypeScript, Tone.js, Zustand, Tailwind CSS 4, Framer Motion, Three.js, React Router, `qrcode.react`
- **Backend:** Node.js (22 LTS), Express 5, Socket.io, Zod, Mongoose, Anthropic SDK (optional judge comment)
- **Database:** MongoDB Atlas (`rooms`, `matches`, `users`, `sessions`)
- **Monorepo & QA:** pnpm workspaces, Vitest, ESLint, Prettier, GitHub Actions CI
- **Hosting:** Vercel (`apps/web`) + Render (`apps/server`)

## Repository Layout

```text
apps/web/          React + Vite client (audio/, net/, store/, components/, modes/, landing/, visualizer/, pages/)
apps/server/       Node.js + Express + Socket.io server (rooms/, handlers/, clock/, match/, scoring/, chaos/, auth/, leaderboard/, profiles/, db/, routes/)
packages/shared/   Socket events, Zod schemas, model/auth/profile/leaderboard types, constants, clock & keys helpers
docs/              Implementation plan, developer guides, visual direction
```

## Quick Start (Local Development)

**Prerequisites:** Node.js 22+, pnpm (`corepack enable`), and a MongoDB Atlas URI (or local MongoDB).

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

- **Frontend fast-track (Dec 2026).** PRs #68 (design tokens and UI kit, #10), #69 (step grid, #15), #70 (transport bar and track controls, #16), #71 (Enter studio gate and local Jam studio, part of #17), #72 (Landing page and room join screen, part of #25), #73 (presence bar and reconnecting banner, part of #26), #74 (room store, #12), #75 (spectrum visualizer, part of #54), #76 (match lobby and theme draw, part of #42), #77 (build phase and reveal, part of #43), #78 (spectator voting, part of #50), #79 (results screen, part of #51), #80 (Team Battle identity, part of #56), #81 (live cursors, part of #34), #82 (optimistic edits, part of #28), #83 (Chaos view, part of #59), #85 (contrast, phone headers and reduced motion, part of #61) and #86 (neon visual direction, closes #8) were merged without a teammate's approval so the frontend could keep moving while the shared types (#5) and the server foundation are still in progress. All eighteen passed lint, typecheck, tests and build locally and were checked in the browser, but CI (#4) did not exist yet. Token values are placeholders until the visual direction (#8), the filter range in #70 is a placeholder until the effects work (#14), #71 runs on a silent audio stub and local state until the AudioEngine (#13) and room store (#12) land, so #17 stays open, and #72 creates and joins rooms through a local stand-in until the room endpoints (#22) exist, so #25 stays open, and #73 shows only the local user, always connected, until the socket client (#24) provides real presence and connection status, so #26 stays open. #74 applies changes locally with stand-in types until the shared types (#5) and the socket client (#24) exist. #75 draws a stand-in spectrum until the AudioEngine (#13) exposes its analyser, so #54 stays open. #76 runs the lobby and theme draw with practice players and a local theme pool until the match store (#41) and the server's match manager exist, so #42 stays open. #77 runs the build phase and a visual-only reveal on the same stand-in until the match store (#41), the AudioEngine (#13) and synced reveal playback (#40) exist, so #43 stays open. #78 collects votes from practice spectators on the same stand-in until the server's vote collector and the match store (#41) exist, so #50 stays open. #79 shows a fixed, clearly labelled sample `match-results` payload, never scores computed in the browser, until the server's scoring and the match store (#41) exist, so #51 stays open. #80 shows a practice teammate on the shared grid until the side channel (#55) and live cursors (#34) exist, so #56 stays open. #81 shares cursors between tabs of one browser through a BroadcastChannel stand-in until the socket client (#24) and the server's cursor handler (#33) exist, so #34 stays open. #82 makes step and track edits optimistic in the store, but nothing sends or receives them until the socket client (#24) exists, so #28 stays open. #83 runs Chaos rounds against a local stand-in for the chaos engine (#57) and exports the beat as a file instead of saving it, so #59 stays open. #85 covers only the parts of the polish pass that don't need the design template, so #61 stays open. #72 added the `qrcode.react` dependency for the share QR code and #74 added `zustand`. #117 (mixer knobs turn with horizontal drags, no issue) was merged the same way later, after passing lint, typecheck, tests and build locally, a browser check and CI. The Keys section PRs #126 (Keys plan, #118), #127 (keys shared types, #119), #128 (keys server, #120), #129 (keys instrument, #121), #130 (keys store and socket, #122), #131 (PianoRoll component, #123), #132 (Keys section in every screen, #124), #133 (piano roll cursors, #124) were merged the same way, after passing lint, typecheck, tests and build locally and CI. #134 (warm studio redesign: 3D groovebox landing page, new mode names and one palette app-wide, no issue) was merged the same way, after passing lint, typecheck, tests and build locally, a browser check and CI; it added the `three` dependency for the landing groovebox. #135 (flying keys on the landing groovebox, no issue) was merged the same way, after passing lint, typecheck, tests and build locally, a browser check and CI. #136 (the keys fly across the whole scroll story, no issue) was merged the same way. #137 (the pads fly with the keys, no issue) was merged the same way. #138 (groovebox depth and a shade behind the landing copy, no issue) was merged the same way. #142 (the studio redesigned as a channel rack and a piano roll with a 3D keyboard, no issue) was merged the same way. #143 (the outcome screen, part of #139: built and used at the end of a Wild Card round; Face-Off and Tag Team still to come) was merged the same way. #144 (the outcome screen for Face-Off and Tag Team, part of #139, including the server rule that allows play/stop in Results) was merged the same way, with the user's go-ahead for its server change. #145 (Finish work: name the record, lock the room and loop the beat on the outcome screen, part of #140, with its server event and lock rules) is merged the same way only with the user's go-ahead for its server change; the DJ sleeve design is still to come, so #140 stays open. #146 (the DJ sleeve, closes #140) was merged the same way, after passing lint, typecheck, tests and build locally, a browser check and CI. #147 (press and drag to paint steps on the drum grid, no issue) was merged the same way. #150 (press and drag in the piano roll too, no issue) was merged the same way. #148 (the landing keys fly one way, from chapter 1 to the climax in chapter 4, no issue) was merged the same way. #149 (a blurred studio backdrop and winter snow behind the landing page, no issue) was merged the same way. #159 (the landing hero shade runs to the window edge, so no backdrop strip shows on the left of wide screens, no issue) was merged the same way, after passing lint, typecheck, tests and build locally and CI, without a browser check. #163 (a longer Face-Off and Tag Team reveal of at least 15 s a side, Voting skipped when nobody watches, and "Play my beat" in Build, no issue) was merged the same way, with the user's go-ahead for its server change, after passing lint, typecheck, tests and build locally and CI, without a browser check. #164 (the landing groovebox loses the knob that sat off its panel, and its jog discs fly with the keys and pads, no issue) was merged the same way, after passing lint, typecheck, tests and build locally and CI, without a browser check. #165 (every grid grows to 32 steps, two bars, no issue) was merged the same way, with the user's go-ahead for its shared and server change, after passing lint, typecheck, tests and build locally, a browser check and CI. #166 (the Open Floor grid full width with a dock of studio tools, no issue) was merged the same way, after passing lint, typecheck, tests and build locally, a browser check and CI. #167 (the Face-Off and Tag Team build phase and Wild Card on the studio dock, no issue) was merged the same way, after passing lint, typecheck, tests and build locally, a browser check and CI. #170 (phones use the studio sideways and touch no longer paints, closes #151) was merged the same way, after passing lint, typecheck, tests and build locally, a browser check and CI, without a real-phone check. #171 (creating a room says the server is waking up after 2 s, and rooms requests time out after 70 s, closes #169) was merged the same way, after passing lint, typecheck, tests and build locally and CI, without a browser check. #172 (the landing page wakes the server as it opens, part of #168) was merged the same way, after passing lint, typecheck, tests and build locally, a browser check and CI. #173 (a one-click "New room" in the same mode on the outcome screen, closes #139) was merged the same way, after passing lint, typecheck, tests and build locally, a browser check and CI. #177 (optional accounts, server half: sign-up, sign-in, sessions and signed-in room joins, part of #174) was merged the same way, with the user's go-ahead for its shared and server change, after passing lint, typecheck, tests and build locally and CI, without a run against a real database or on Render. #178 (sign in and create an account in the web app, and send the session to rooms, closes #174) was merged the same way, with the user's go-ahead, after passing lint, typecheck, tests and build locally and CI, without a browser check. #179 (Elo ratings for Face-Off and Tag Team and the leaderboard endpoint, part of #175) was merged the same way, with the user's go-ahead for its shared and server change, after passing lint, typecheck, tests and build locally and CI, without a run against a real database. #180 (the Leaderboard page, closes #175) was merged the same way, with the user's go-ahead, after passing lint, typecheck, tests and build locally, a browser check with a stubbed response and CI. #183 (profile pictures, profile edits and public profiles, server half, part of #176) was merged the same way, with the user's go-ahead for its shared and server change, after passing lint, typecheck, tests and build locally and CI, without a run against a real database. #184 (profile pictures everywhere players show, and the profile page with an edit form, part of #176) was merged the same way, with the user's go-ahead, after passing lint, typecheck, tests and build locally, a browser check with a stubbed response and CI. #185 (match history, records and finished-match endpoints, part of #176) was merged the same way, with the user's go-ahead for its shared and server change, after passing lint, typecheck, tests and build locally and CI, without a run against a real database. #186 (match history and records on profiles, and a read-only match page, closes #176) was merged the same way, with the user's go-ahead, after passing lint, typecheck, tests and build locally, a browser check with stubbed responses and CI. #192 (the beat review algorithm and its payloads, server half of #141) was merged the same way, with the user's go-ahead for its shared and server change, after passing lint, typecheck, tests and build locally and CI, without a run against a real database. #193 (the beat review panel on the outcome screen, closes #141) was merged the same way, with the user's go-ahead, after passing lint, typecheck, tests and build locally, a browser check against a local server and CI. #194 (accessibility fixes: focus, page titles, contrast, target sizes and reduced motion, part of #61) was merged the same way, after passing lint, typecheck, tests and build locally, a browser check against a local server without a database and CI; Safari, Firefox, screen reader and real-phone checks are still to do, so #61 stays open. #197 (phone spectators see the side that is playing, and focus stays put through a match, part of #61) was merged the same way, after passing lint, typecheck, tests and build locally, a full match in the browser, a check in Safari on the iOS simulator and CI; Firefox, Safari on a Mac, a real phone and a listened-through screen reader pass are still to do, so #61 stays open. #199 (the server keeps itself awake on Render's free tier during the day, closes #168) was merged the same way, with the user's go-ahead for its server change, after passing lint, typecheck, tests and build locally, a run of the built server and CI, without a check on Render. #201 (a Christmas tree and a snow pile to roll snowballs from on the landing page, in December and January) was merged the same way, after passing lint, typecheck, tests and build locally, a check in the browser and CI, without a check on a real phone or in Safari. Reviews and design feedback are still welcome as follow-up issues.

## For coding agents

If you are an AI coding agent (Claude Code, Codex, Copilot, Cursor or similar):

1. **Read [AGENTS.md](AGENTS.md) first.** It holds the hard rules, the commands to run, and the git rules for agents.
2. Then read [docs/implementation-plan.md](docs/implementation-plan.md) and [docs/implementation-guide.md](docs/implementation-guide.md) for the area you are changing.
3. Follow [CONTRIBUTING.md](CONTRIBUTING.md) and [docs/git-workflow.md](docs/git-workflow.md) for branches, commits and PRs.

Key points: never push to `main` or merge PRs, keep the server authoritative, never leak the opponent's grid, never use `setTimeout` for musical timing, keep secrets out of the client, and run `pnpm lint && pnpm typecheck && pnpm test && pnpm build` before reporting a task as done. Claude Code loads `AGENTS.md` automatically through [CLAUDE.md](CLAUDE.md).

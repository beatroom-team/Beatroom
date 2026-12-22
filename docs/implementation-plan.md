# Beatroom — Implementation Plan

Real-time collaborative and competitive beat-making in the browser.
Web Development Final Project.

> Diagrams are written in Mermaid. They render automatically on GitHub, GitLab, VS Code (with the Markdown Preview Mermaid extension) and Obsidian.

---

## 1. Goal and Scope

Beatroom lets people join the same room from different devices and make beats together on a step sequencer. Edits are visible and audible to everyone instantly, and playback stays in sync across devices. On top of free jamming, players can compete in timed challenges that are scored by an algorithm and by spectator votes.

**Core principle:** audio is generated locally in every browser. The server only carries *state* (which steps are on, tempo, effects, timers, scores), never audio. This keeps the network load tiny and latency low.

---

## 2. Game Modes

| Mode | Players | Grids | Goal | Priority |
|---|---|---|---|---|
| **Jam** (basic) | 2 | 1 shared grid | Make a beat together, no timer | P0 (MVP) |
| **Duel** (challenge 1v1) | 2 | 1 private grid each | Best beat on a theme within the time limit | P0 (MVP) |
| **Team Battle** (challenge 2v2) | 4 | 1 private grid per team | Same as Duel, teammates share a grid | P1 |
| **Chaos** | 4 | 1 shared grid | Survive random chaos events and still make it groove | P2 |

**Display names.** The interface calls the modes **Open Floor** (Jam), **Face-Off** (Duel), **Tag Team** (Team Battle) and **Wild Card** (Chaos), from `MODE_INFO` in `apps/web/src/components/room/ModePicker.tsx`. This plan, the code and the event contract keep the internal names and the mode ids `jam`, `duel`, `team` and `chaos`, which do not change.

**Spectators** can join any room read-only (via link or QR code). They do not count toward the player limit, they hear the reveal and they vote in challenge modes. This is what makes the final demo interactive: the jury joins as spectators and votes from their phones.

### 2.1 Jam (2 players)
- One shared 32-step grid (two bars of sixteenth notes, `STEPS = 32`), shared BPM and effects. Every grid in every mode has the same 32 steps.
- **Studio layout:** the grid takes the full width of the studio. A dock of studio tools sits on the left edge (along the bottom on phones): **Keys** (the piano roll), **Mixer** (mute and volume), **Effects** (filter, reverb and delay per track), **Visualizer** and **Shortcuts**. One tool is open at a time, in a panel under the grid; clicking the open tool closes it so the grid has the room. Keys opens first. The Build phase (players only; spectators have no grid) and Chaos use the same layout with their own tools: Build has **Constraints** (the live checklist, open first), **Keys** and **Shortcuts**; Chaos has **Keys**, **Mixer** and **Effects** (only the tracks you own), **Owners** (who owns what and frozen tracks, open first) and **Shortcuts**. The dock is client-only: it sends nothing to the server.
- Live cursors and color-coded edits (each step remembers who placed it).
- Steps toggle with a click, Space or Enter. **Press and drag** paints several in one stroke, on every drum grid and piano roll in every mode: starting on an off step turns on every step passed over, starting on an on step turns them off, and steps a fast swipe jumps over are filled in. Painting is for a mouse or pen only: on touch a tap toggles one step and a swipe in any direction scrolls the grid (#151). Phones use the studio sideways: an upright phone gets a prompt to turn it (with a way to stay upright), and a sideways phone gets smaller cells. Each changed step is an ordinary `toggle-step` (`set-note` in the piano roll, where a stroke can run along one pitch or draw a melody across pitches, and each new note is previewed), so nothing changes on the server.
- Save and export at any time: the header's **Export WAV** renders the beat in the browser (nothing is sent to the server).
- **Finish work** (#140) ends the session on purpose: a player names the record, the grid and keys lock, and everyone moves to the outcome screen (§2.5) with the beat looping.

### 2.2 Duel and Team Battle (1v1, 2v2)
A match has fixed phases driven by a server-side timer:

1. **Lobby:** players pick a side, press Ready.
2. **Theme draw:** the server draws a theme and constraints, e.g. *"Lo-fi, 85 BPM, max 4 tracks, clap only on the offbeat"*.
3. **Build (3 min):** each side edits its own private grid. Opponents cannot see or hear it. Players can play and stop their own side's loop ("Play my beat"); it plays on that side's channel only. In 2v2, teammates share a grid and see each other's cursors.
4. **Reveal:** each side's loop is played for everyone, in sync, as many whole loops as last at least 15 s (`revealLoops(bpm)`, never fewer than 2).
5. **Voting (30 s):** spectators vote for their favorite. Players cannot vote. With no spectators in the room, Voting is skipped and the match goes straight to Results.
6. **Results:** algorithmic score + vote score, the breakdown and a short judge comment. Rematch button.
7. **Outcome (a view, not a server phase):** from Results, anyone can open the outcome screen (§2.5) and switch between the two sides' records. While the match is in Results, players can play and stop the loop for the whole room; BPM changes stay Build-only, and the loop stops when the match leaves Results (rematch). A side's own loop from Build also stops when the match leaves Build, so the Reveal owns the audio and Results starts the loop from a fresh `startAt`.

### 2.3 Chaos (4 players)
Four people on one grid would be pure noise, so chaos is *designed*, not accidental:

- **Track ownership:** each player owns 1–2 tracks and can only edit those. Ownership is shown by color.
- **Chaos events** fire every 25–35 s from the server, for example:

| Event | Effect | Duration |
|---|---|---|
| Tempo Shift | BPM jumps 10–20 up or down (stays within 60–180) | Until the next event |
| Track Swap | Track ownership rotates between players | Permanent |
| Freeze | One random track is locked | 10 s |
| Mirror | One track's pattern is reversed | Instant |
| Mute Roulette | One random track is muted; nobody can un-mute it until it ends | 10 s |

- A round lasts 5 minutes. At the end the room moves to the outcome screen (§2.5): the final beat loops and can be saved or exported.

### 2.5 Outcome screen (how a session ends, #139)
Every finished session ends on one outcome screen that shows what the room made.
- **Reached from:** Finish work in Open Floor (§2.6), the end of a Wild Card round, and "See the records" on Face-Off and Tag Team Results (one record per side, with a switch between them).
- **Shows:** the record name (the name given with Finish work, or a default of mode and date), the record in its DJ sleeve (#140): a sleeve generated in the browser from the record name, the beat and the players, so the same beat always gets the same sleeve. It shows a DJ (dressed in the main contributor's color, with headwear, eyewear and headphones picked from the beat), the beat printed as a strip of steps and notes in each author's color, the name, mode, BPM and a catalog number. No images, no AI, nothing sent to the server. The record slides out of the sleeve and spins while the loop plays; who played on it with how many steps and notes each placed, the BPM, and the final grid and keys read-only.
- **Beat review (#141):** a short written review of the record and four ratings from 1 to 5 (Groove, Variety, Melody, Energy), each with a one-line reason. It is computed by an algorithm on the server (§7), not by an AI, and it is feedback only. In Face-Off and Tag Team each side's record has its own review, shown next to, never inside, the scores and votes.
- **Playback:** the beat loops through the normal `play` intent. Every player's screen sends `play` when the screen opens; the server keeps the existing `startAt` if the room is already playing (§8), so all devices loop from the same downbeat. Spectators cannot control the transport and just listen. Anyone allowed can stop and restart it. In Face-Off and Tag Team, `canControlTransport` allows play/stop in Build (to the player's side) and in Results (to the whole room); `canChangeBpm` stays Build-only, because a finished record keeps its tempo; and the server stops the transport when a match leaves Build or Results. Each screen hears the side it shows (the winner on the scores).
- **Actions:** export the beat as JSON (step on/off only, no user ids) or as a WAV file rendered in the browser with the record's BPM, volumes and effects, start a new room in the same mode with one click (it creates the room and opens its join screen), back home. Face-Off and Tag Team keep their scores, winner and judge comment on Results; the outcome screen links back to them.
- Nothing on the outcome screen changes the pattern, and nothing about it is scored.

### 2.6 Finish work (#140)
- **Who and when:** any player (not spectators) in Open Floor at any time, and in Wild Card once no round is running, to name the record the round made. Face-Off and Tag Team end through their match flow instead.
- **Flow:** the player clicks **Finish work**, types a record name (1–60 characters after trimming and collapsing spaces; the dialog suggests "<Mode> Session · <date>") and confirms. The client sends `finish-work { name }`.
- **Server:** validates the name with Zod and checks the permission (pure `canFinishWork`), then sets `room.finished = { name, finishedAt, by }` once, bumps `version`, broadcasts `work-finished` to the room and marks the room dirty. A second `finish-work` is refused with `ALREADY_FINISHED`.
- **After finishing:** the grid, the keys and the BPM are locked: `toggle-step`, `set-note`, `set-track` and `set-bpm` are refused with `ALREADY_FINISHED`. Play and stop still work, for the outcome loop. Everyone, including people who join later (the snapshot carries `finished`), sees the outcome screen.
- Nothing about finishing changes the pattern: the record is exactly what the players made.

### 2.7 Accounts (optional, #174)
An account keeps the same identity across rooms and devices; it is the base for the leaderboard (#175) and the profile page (#176). **Accounts are optional:** joining with only a nickname, spectating and voting work exactly as before.

- **Sign up / sign in** with a username and a password. Usernames are 3–20 characters of `a–z`, `0–9` and `_`, unique and case-insensitive (stored lowercase). Passwords are 8–128 characters.
- **Passwords** are hashed on the server with Node's built-in `scrypt` (random 16-byte salt per password, compared in constant time). They are never logged, stored in plain text or returned.
- **Sessions** are random 32-byte tokens. The server stores only their SHA-256 hash, with the account id and an expiry 30 days after sign-in; signing out deletes it. The client keeps the token in `localStorage` and sends it as `Authorization: Bearer <token>` to REST and as `auth: { token }` in the Socket.io handshake. Not a cookie: the web app (Vercel) and the server (Render) are different sites, and Safari and Chrome block cross-site cookies, so a cookie session would silently fail there. The cost is that a script injected into the page could read the token: React escapes all text, the app renders no raw HTML, and a stolen token can be revoked by signing out.
- **In a room**, a signed-in socket joins with its **account id as the userId**, so its steps, notes and votes are tied to the account. The nickname and color still come from the join screen, prefilled with the account's display name and color. A second tab of the same account in the same room joins with a room-only id. A missing, expired or unknown token in the handshake connects as a guest; it never blocks playing.
- **Rate limits:** sign-in at most 10 attempts per 15 minutes per IP and 5 per 15 minutes per username; sign-up at most 5 per hour per IP; deleting an account at most 5 attempts per 15 minutes per account (so a stolen token can't be used to guess the password). Over the limit the server answers `429 RATE_LIMITED`.
- **Deleting an account (#196):** a signed-in player deletes their own account from their profile with `DELETE /api/users/me`, typing the password again (the token lives in `localStorage`, and deletion can't be undone). The `users` document is deleted for real, with no soft-delete flag, so its ratings go with it and the player leaves the leaderboard at once. Then all its `sessions` are deleted, which signs it out on every device; if that step fails, it is logged and the deletion still succeeds, because `resolve()` finds no user for those sessions and the TTL index removes them. `matches` and finished room records are not changed: they also belong to the other players, whose history, scores and rating changes stay correct. Their `players` nicknames stay as plain text and their `accountIds` stay as random UUIDs that no longer resolve to anyone. The username becomes free; a new account with it gets a new id and inherits none of the old matches, records or ratings. A player who is in a room while deleting keeps the seat until they leave.
- Not in scope yet: social sign-in, email, password reset.

### 2.8 Profiles (#176)
Every account has a profile page: a picture, a few details, ratings and history. Guests have none and keep today's look.

- **Profile picture.** One of three kinds, stored as a small choice and drawn in the browser, so no image is uploaded or stored:
  - `{ kind: "initials" }`: today's look, initials on the player color. The default.
  - `{ kind: "preset", id }`: one of 8 studio glyphs (`kick`, `headphones`, `vinyl`, `cassette`, `keys`, `mic`, `speaker`, `wave`) on the player color.
  - `{ kind: "generated", seed }`: a 5×5 mirrored pattern drawn from `seed` (an integer 0 to 2³¹−1) in the player color. The same seed always draws the same picture; "Shuffle" picks a new random seed.
  Photo upload is out of scope (it needs storage, moderation and size limits).
- **Where it shows:** the presence bar, the lobby, the outcome screen's credits, the leaderboard and the profile. The server copies the account's choice onto its seat (`User.avatar`) when it joins a room. A client can't claim one in `join-room`. Cursors keep their name labels.
- **Details:** display name (1–24 characters, trimmed, the join screen's default nickname), player color (one of `PLAYER_COLORS`), bio (up to 140 characters, trimmed). The username can't change. A change applies to rooms joined afterwards: a seat keeps what it joined with.
- **Pages:** `/u/:username` is the public profile (picture, display name, bio, member since, rating, rank and W–L per mode, history, records). `/profile` is the signed-in player's own page, with an Edit button and, below the history, Delete account (§2.7). An unknown username shows a not-found state, also for a deleted account; its matches keep the nickname without a profile link.
- **Face-Off history:** the player's Face-Off and Tag Team matches, newest first, 20 per page: date, mode, theme, result, both final scores, the rating change, teammates and opponents (accounts link to their profiles). Each opens a read-only match page with both final grids, keys, the score breakdown and votes. Showing the grids there is fine: the match is over.
- **Records:** the Open Floor and Wild Card records the player helped finish (§2.6). Finish work stores the accounts that were in the room as players (`finished.accountIds`). Each record links to its room, which opens on the outcome screen Records finished before #176 have no `accountIds` and don't show. `accountIds` is stripped from snapshots and `work-finished`.

### 2.4 Keys section (melody, every mode)
Every grid also has a **keys** track: a piano roll for melodies, shown as the Keys tool of the studio dock in the Jam studio, the Build phase and Chaos, and (read-only) under each grid in the Reveal. It is not a separate page.

- **Notes:** 32 steps like the drums, two octaves locked to C major (C3–B4, 14 rows: MIDI 48, 50, 52, 53, 55, 57, 59, 60, 62, 64, 65, 67, 69, 71), so random clicks still sound musical. Up to 3 notes per step (simple chords). Each note remembers who placed it, like a drum step.
- **Sound:** a soft synth piano voice (`Tone.PolySynth`), no samples. It goes through the same volume, mute, filter, reverb and delay chain as the drum tracks.
- **Mix:** `keys` is a track for `set-track` (volume, mute, effects), so it shows up in the track controls.
- **Cursors:** live cursors also show over the piano roll. A cursor names its `area` (`grid` or `keys`, default `grid`) and, over the roll, the hovered `pitch` (a scale pitch), so others see e.g. “Emir · E4”. Positions are fractions of that area's box.
- **Duel / Team:** keys notes are part of the side's private grid: hidden from the other side until Reveal, played in the Reveal, scored with the rest of the grid (§7).
- **Chaos:** `keys` is one of the owned tracks (7 tracks over 4 players, so 1–2 each). Freeze and Mute Roulette can pick it, Track Swap rotates it, and Mirror on keys reverses the melody (a note on step `s` moves to `31 - s`).

---

## 3. Tech Stack

| Layer | Choice | Why |
|---|---|---|
| Frontend | React + Vite + TypeScript | Fast dev server, simple SPA, no SSR needed |
| Audio | Tone.js (on Web Audio API) | Sample-accurate Transport, Sampler, built-in effects |
| State | Zustand | Minimal boilerplate, easy to drive from socket events |
| Styling | Tailwind CSS + Framer Motion | Fast styling, smooth micro-interactions |
| Visualizer | HTML Canvas + Tone.Analyser (FFT) | Performant, independent from React renders |
| Backend | **Node.js** + Express + Socket.io | Required Node backend; Socket.io rooms built in |
| Validation | Zod (shared between client and server) | One schema, type-safe events on both sides |
| Database | MongoDB Atlas + Mongoose | Rooms and matches are naturally JSON documents |
| AI judge comment (optional) | Claude API (Anthropic, `@anthropic-ai/sdk`), called from the Node server; model in `JUDGE_MODEL` (`apps/server/src/scoring/judge.ts`) | Short commentary on the result; never decides the score |
| Monorepo | pnpm workspaces | Shared types package for socket events |
| Hosting | Vercel (web) + Render / Railway (server) | Vercel cannot hold persistent WebSockets |

---

## 4. System Architecture

```mermaid
flowchart LR
    subgraph Client["Browser (player or spectator)"]
        UI["React UI"] --> Store["Zustand store"]
        Store --> Audio["Tone.js audio engine"]
        Store <--> Sock["Socket.io client"]
    end

    subgraph Server["Node.js server"]
        IO["Socket.io gateway"] --> RM["Room manager"]
        RM --> MEM[("In-memory room state")]
        RM --> CLK["Clock / playback service"]
        RM --> MM["Match manager (phases, timers)"]
        MM --> SC["Scoring engine"]
        MM --> VT["Vote collector"]
        RM --> CH["Chaos engine"]
        SC -. optional .-> AIJ["AI judge comment"]
        RM --> PER["Persistence service"]
        MM --> PER
        API["Express REST API"] --> PER
    end

    DB[("MongoDB Atlas")]
    LLM["LLM API"]
    CDN["Static samples"]

    Sock <-- WebSocket --> IO
    PER <--> DB
    AIJ -.-> LLM
    Audio -. loads .-> CDN
```

**Responsibilities**

- **Room manager:** the single source of truth for each room's live state. Validates every incoming event (schema, membership, permissions), applies it, bumps a version number and broadcasts the change to the right channel.
- **Clock / playback service:** answers clock-sync pings and turns a `play` request into a future, server-time start timestamp.
- **Match manager:** runs the challenge state machine and its timers (Duel, Team Battle).
- **Scoring engine:** computes the algorithmic score server-side, so clients cannot fake it.
- **Vote collector:** one vote per spectator per match, closes when the voting timer ends.
- **Chaos engine:** schedules random events and enforces track ownership and freezes.
- **Persistence service:** debounced writes of rooms to MongoDB; stores finished matches.

### 4.1 Socket.io channels

| Channel | Members | Carries |
|---|---|---|
| `room:{code}` | Everyone in the room | Presence, phases, timers, reveal, results, chaos events |
| `room:{code}:side:{A or B}` | Players of one side (challenge modes) | Private grid edits and cursors |
| `room:{code}:spectators` | Spectators | Vote progress |

In Jam and Chaos there is only one grid, so all edits go to `room:{code}`.

---

## 5. Data Flow Diagrams (DFD)

Notation: rectangles = external entities, circles = processes, cylinders = data stores.

### 5.1 Level 0 — Context Diagram

```mermaid
flowchart LR
    P["Player (browser)"]
    V["Spectator (browser)"]
    L["LLM API"]
    S(("0.0 Beatroom System"))

    P -- "room code, nickname, mode" --> S
    P -- "pattern edits, BPM, effects, ready" --> S
    P -- "play / stop, cursor position" --> S
    V -- "join as spectator, votes" --> S

    S -- "room state, live updates, presence" --> P
    S -- "synchronized playback schedule" --> P
    S -- "theme, timers, chaos events" --> P
    S -- "reveal playback, results" --> P
    S -- "reveal playback, vote progress, results" --> V

    S -- "pattern summary + score breakdown" --> L
    L -- "judge comment" --> S
```

### 5.2 Level 1 — Main Processes

```mermaid
flowchart TB
    P["Player"]
    V["Spectator"]
    L["LLM API"]

    P1(("1.0 Manage rooms"))
    P2(("2.0 Sync pattern edits"))
    P3(("3.0 Sync playback clock"))
    P4(("4.0 Broadcast presence"))
    P5(("5.0 Run match"))
    P6(("6.0 Score patterns"))
    P7(("7.0 Collect votes"))
    P8(("8.0 Run chaos events"))
    P9(("9.0 Persist data"))

    D1[("D1 Live room state (memory)")]
    D2[("D2 Rooms (MongoDB)")]
    D3[("D3 Matches (MongoDB)")]
    D4[("D4 Theme pool")]

    P -- "create / join (mode)" --> P1
    V -- "join as spectator" --> P1
    P1 -- "room-state snapshot" --> P
    P1 -- "load / init" --> D1
    D2 -- "saved room" --> P1

    P -- "toggle-step, set-bpm, set-track" --> P2
    P2 -- "validated change" --> D1
    P2 -- "change to channel" --> P

    P -- "clock ping, play / stop" --> P3
    P3 -- "server time, startAt" --> P
    P3 -- "transport" --> D1

    P -- "cursor-move" --> P4
    P4 -- "presence, cursors" --> P

    P -- "ready" --> P5
    D4 -- "theme + constraints" --> P5
    P5 -- "phase, endsAt, reveal schedule" --> P
    P5 -- "phase, reveal schedule" --> V
    P5 -- "final patterns" --> P6
    P6 -- "algorithmic score + breakdown" --> P5
    P6 -- "summary" --> L
    L -- "comment" --> P6
    V -- "vote" --> P7
    P7 -- "vote progress" --> V
    P7 -- "vote totals" --> P5
    P5 -- "results" --> P
    P5 -- "results" --> V

    P8 -- "chaos event" --> D1
    P8 -- "chaos-event" --> P
    D1 -- "ownership, freezes" --> P2

    D1 -- "dirty state" --> P9
    P5 -- "finished match" --> P9
    P9 -- "save room" --> D2
    P9 -- "save match" --> D3
```

### 5.3 Level 2 — Process 2.0 "Sync Pattern Edits"

```mermaid
flowchart LR
    P["Player"]
    P21(("2.1 Validate payload (Zod)"))
    P22(("2.2 Check membership and side"))
    P23(("2.3 Check permissions (phase, ownership, freeze)"))
    P24(("2.4 Apply change, bump version"))
    P25(("2.5 Broadcast to channel"))
    P26(("2.6 Mark room dirty"))
    D1[("D1 Live room state")]

    P -- "toggle-step" --> P21
    P21 -- "invalid: error" --> P
    P21 -- "valid" --> P22
    P22 -- "lookup" --> D1
    P22 -- "member" --> P23
    P23 -- "rules lookup" --> D1
    P23 -- "denied: error" --> P
    P23 -- "allowed" --> P24
    P24 -- "write" --> D1
    P24 -- "change + version" --> P25
    P25 -- "step-changed (room or side channel)" --> P
    P24 --> P26
    P26 -- "dirty flag" --> D1
```

### 5.4 Level 2 — Process 6.0 "Score Patterns"

```mermaid
flowchart LR
    P5(("5.0 Run match"))
    P61(("6.1 Groove check"))
    P62(("6.2 Density check"))
    P63(("6.3 Syncopation check"))
    P64(("6.4 Variety check"))
    P65(("6.5 Theme compliance"))
    P66(("6.6 Weighted sum"))
    P67(("6.7 Judge comment"))
    D4[("D4 Theme pool")]
    L["LLM API"]

    P5 -- "pattern per side" --> P61
    P5 -- "pattern per side" --> P62
    P5 -- "pattern per side" --> P63
    P5 -- "pattern per side" --> P64
    P5 -- "pattern per side" --> P65
    D4 -- "constraints" --> P65
    P61 --> P66
    P62 --> P66
    P63 --> P66
    P64 --> P66
    P65 --> P66
    P66 -- "score 0-100 + breakdown" --> P5
    P66 -- "breakdown" --> P67
    P67 -- "prompt" --> L
    L -- "comment" --> P67
    P67 -- "comment (or template fallback)" --> P5
```

---

## 6. Flow Diagrams

### 6.1 User Journey and Mode Selection

```mermaid
flowchart TD
    A["Landing page"] --> B{"Create or join?"}
    B -- "Create" --> C["Pick mode: Jam, Duel, Team Battle, Chaos"]
    C --> D["POST /api/rooms with mode"]
    D --> E["Redirect to /room/:code"]
    B -- "Join via link, code or QR" --> E
    E --> F{"Join as?"}
    F -- "Player" --> G{"Player slots left?"}
    G -- "No" --> H["Offer to join as spectator"]
    H --> I
    G -- "Yes" --> J["Nickname, color"]
    F -- "Spectator" --> I["Nickname"]
    J --> K["Click 'Enter studio' (Tone.start unlocks audio)"]
    I --> K
    K --> M["Load samples, socket connect, join-room"]
    M --> N["Receive room-state, run clock sync"]
    N --> O{"Mode"}
    O -- "Jam" --> O1["Shared editor"]
    O -- "Duel / Team Battle" --> O2["Match lobby"]
    O -- "Chaos" --> O3["Chaos lobby"]
    O1 -- "Finish work" --> P["Outcome screen (§2.5)"]
    O2 -- "Results, See the records" --> P
    O3 -- "Round ends" --> P
    P -- "New room (same mode)" --> D
    P -- "Home" --> A
```

### 6.2 Join Room Sequence

```mermaid
sequenceDiagram
    autonumber
    participant C as Client
    participant S as Node server
    participant M as Room manager
    participant DB as MongoDB

    C->>S: connect (WebSocket)
    C->>S: join-room {roomCode, nickname, color, role}
    S->>M: getOrLoad(roomCode)
    alt room not in memory
        M->>DB: findById(roomCode)
        DB-->>M: room document
        M->>M: hydrate in-memory state
    end
    M->>M: check player slots for mode, add user
    S-->>C: room-state {mode, grids visible to this user, bpm, phase, users, version}
    S-->>C: (to others) user-joined {user}
    loop 5 times
        C->>S: clock-ping {t0}
        S-->>C: clock-pong {t0, serverTime}
    end
    C->>C: compute clock offset (lowest RTT sample)
    alt transport is playing
        C->>C: start Tone.Transport at correct loop position
    end
```

### 6.3 Pattern Edit Sequence (Jam)

```mermaid
sequenceDiagram
    autonumber
    participant A as Player A
    participant S as Node server
    participant B as Player B

    A->>A: optimistic update (step lights up immediately)
    A->>S: toggle-step {trackId, step, value}
    S->>S: validate + permission check
    S->>S: apply change, version++
    S-->>A: step-changed {trackId, step, value, version, by}
    S-->>B: step-changed {trackId, step, value, version, by}
    B->>B: update store, sequencer picks it up on next loop
    Note over A,B: Same cell edited at once: server order wins (last write wins). Clients always converge to the server's value.
```

### 6.4 Match State Machine (Duel, Team Battle)

```mermaid
stateDiagram-v2
    [*] --> Lobby
    Lobby --> ThemeDraw: all players ready
    ThemeDraw --> Build: 5 s countdown
    Build --> Reveal: 3 min timer ends
    Reveal --> Voting: both sides played (15 s+ each), spectators present
    Reveal --> Results: both sides played, no spectators
    Voting --> Results: 30 s timer ends or all spectators voted
    Results --> Lobby: rematch
    Results --> [*]: leave
    Build --> Lobby: a player disconnects for more than 30 s
```

### 6.5 Challenge Match Sequence

```mermaid
sequenceDiagram
    autonumber
    participant A as Side A
    participant B as Side B
    participant S as Node server
    participant V as Spectators

    A->>S: set-ready
    B->>S: set-ready
    S->>S: draw theme + constraints from pool
    S-->>A: match-started {theme, constraints, buildEndsAt}
    S-->>B: match-started {theme, constraints, buildEndsAt}
    S-->>V: match-started {theme, buildEndsAt}
    par Build phase
        A->>S: toggle-step (side A channel only)
    and
        B->>S: toggle-step (side B channel only)
    end
    S->>S: build timer ends, lock grids
    S-->>A: phase-changed {reveal}
    S-->>B: phase-changed {reveal}
    S-->>V: phase-changed {reveal}
    S-->>A: reveal-play {side A pattern, startAt}
    S-->>B: reveal-play {side A pattern, startAt}
    S-->>V: reveal-play {side A pattern, startAt}
    Note over A,V: Same for side B after side A's loops (15 s+)
    S-->>V: phase-changed {voting, endsAt} (skipped with no spectators)
    V->>S: cast-vote {side}
    S-->>V: vote-progress {votesA, votesB}
    S->>S: compute algorithmic scores, request judge comment
    S-->>A: match-results {scores, breakdown, comment, winner}
    S-->>B: match-results
    S-->>V: match-results
    S->>S: save match to MongoDB
```

### 6.6 Synchronized Playback Sequence

```mermaid
sequenceDiagram
    autonumber
    participant A as Client A
    participant S as Node server
    participant B as Client B

    A->>S: play {}
    S->>S: startAt = serverNow + 300 ms
    S->>S: store transport {playing, startAt, bpm}
    S-->>A: transport-started {startAt, bpm}
    S-->>B: transport-started {startAt, bpm}
    A->>A: localStart = startAt - offsetA
    B->>B: localStart = startAt - offsetB
    A->>A: Tone.Transport.start(Tone.now() + (localStart - Date.now()) / 1000)
    B->>B: Tone.Transport.start(Tone.now() + (localStart - Date.now()) / 1000)
    Note over A,B: Both devices start the loop at the same real-world moment
```

The reveal in challenge modes uses exactly the same mechanism, with the server choosing `startAt` for each side's loop.

### 6.7 Chaos Event Flow

```mermaid
flowchart TD
    A["Chaos round starts: assign track ownership"] --> B["Schedule next event in 25-35 s"]
    B --> C["Timer fires: pick random event (no repeat of last one)"]
    C --> D{"Event type"}
    D -- "Tempo Shift" --> E1["BPM jumps 10-20 up or down, re-anchor at next bar"]
    D -- "Track Swap" --> E2["Rotate ownership between players"]
    D -- "Freeze" --> E3["Lock one track for 10 s"]
    D -- "Mirror" --> E4["Reverse one track's pattern"]
    D -- "Mute Roulette" --> E5["Mute one track for 10 s"]
    E1 --> F["Apply to room state, version++"]
    E2 --> F
    E3 --> F
    E4 --> F
    E5 --> F
    F --> G["Broadcast chaos-event {type, params, endsAt}"]
    G --> H["Clients show banner + animation"]
    G --> I{"Round time left?"}
    I -- "Yes" --> B
    I -- "No" --> J["Round over: final playback, save / export"]
```

Right after `chaos-event`, the server sends what the event changed, all with the one new `version`:

| Event | Side broadcast |
|---|---|
| Tempo Shift | `bpm-changed` with the re-anchored `startAt` (§8) |
| Track Swap | `ownership-changed` |
| Freeze | None: clients lock the track until `endsAt` |
| Mirror | A fresh per-user `room-state` for every member |
| Mute Roulette | `track-changed` at the start, and again at the end if the track was not muted before |

A timed effect still running when the round ends is undone first, so the final beat is never left muted.

### 6.8 Transport State Machine

```mermaid
stateDiagram-v2
    [*] --> Stopped
    Stopped --> Scheduled: transport-started (startAt in future)
    Scheduled --> Playing: startAt reached
    Playing --> Playing: set-bpm (re-anchored at next bar)
    Playing --> Stopped: transport-stopped
    Scheduled --> Stopped: transport-stopped
```

### 6.9 Persistence Flow

```mermaid
flowchart TD
    A["State change applied"] --> B["Mark room dirty"]
    B --> C{"Save timer running?"}
    C -- "No" --> D["Start 3 s debounce timer"]
    C -- "Yes" --> E["Wait"]
    D --> F["Timer fires: save snapshot to MongoDB"]
    F --> G["Clear dirty flag"]
    H["Match reaches Results"] --> I["Insert match document"]
    J["Last user leaves"] --> K["Save immediately"]
    K --> L["Evict room from memory after 10 min idle"]
```

---

## 7. Scoring Algorithm

The score is computed on the server from each side's final pattern. It is deterministic and explainable, so the result screen can show exactly why a side won.

| Criterion | Points | How it is measured |
|---|---|---|
| Groove | 25 | Kick on step 1 and at least one other strong beat (5, 9, 13); snare or clap accenting 5 and/or 13 (without stomping all four downbeats 1, 5, 9, 13); drum tracks over 50% density earn 0 (spam guard) |
| Density balance | 20 | Share of tracks whose note density is in a healthy range (kick 15–40%, snare 10–25%, hi-hat 25–75%, others 10–50%; keys counts as "others") |
| Syncopation | 15 | Share of notes on offbeat 16ths (steps 2, 4, 6 ... 32; odd indexes in 0-based code); full points between 18% and 45%; tracks over 75% density are excluded (spam guard) |
| Variety | 20 | Number of distinct rhythmic patterns (up to 4 counts fully) and share of active tracks with distinct patterns (so copy-pasted tracks do not inflate variety) |
| Theme compliance | 20 | Fraction of the round's constraints satisfied (BPM, track limit, required placement) |
| **Total** | **100** | |

**Sanity test tuning (#63).** A classmate listening check across 10 varied 32-step beats (`apps/server/src/scoring/sanityBeats.ts`) matched human ranking 5-for-5 on the core grooves (`Lo-fi > House > Boom bap > Reggaeton > Trap`), confirming the `25 / 20 / 15 / 20 / 20` criterion weights, while surfacing two scoring loopholes: copy-paste unison patterns and all-32-step wall-of-noise spam scored too high (`77.5` and `66.7`). Adding the anti-spam density caps (`groove.maxTrackDensity = 0.5`, `syncopation.maxTrackDensity = 0.75`), backbeat downbeat-stomp check, unique-pattern count in Variety, and tightening Syncopation to `18–45%` dropped copy-paste robot to `57.5` and wall-of-noise spam to `19.2` while preserving the 5-for-5 groove ranking.

**Keys in the score.** The keys track is scored like any other track, through its step occupancy: a step counts as played when it has at least one note. So keys adds to density (in the "others" range), syncopation (its notes on offbeat 16ths), variety (an active track with its own pattern) and the `maxTracks` constraint. Groove stays drums only. `requireStep` and `forbidTrack` may name `keys`. Weights do not change.

**Final score**

```
finalScore = 0.6 * algorithmScore + 0.4 * voteScore
voteScore  = 100 * votesForSide / totalVotes
```

If there are no spectators, `finalScore = algorithmScore`. Ties go to the side with more votes, then to the higher groove score.

**AI judge comment (optional)**
- After scoring, the server sends the pattern summary and the score breakdown to an LLM and asks for a 1–2 sentence, playful judge comment.
- The comment is shown on the result screen. It never changes the score, so results stay fair and reproducible.
- Only anonymous data is sent: the theme, BPM, winner side, both score breakdowns and a pattern summary per side (hit counts and step numbers per track, keys note counts). No player names, user ids or room code.
- The call has a 3 s timeout (`AbortController`, no retries), so Results waits at most about 3 s. With no key, or on an error, timeout, refusal or empty reply, a template comment is built from the breakdown instead (e.g. "Side A takes the round with standout groove (78 pts), while Side B's hi-hats never took a breath.").
- The API key (`LLM_API_KEY`) lives only on the server. Without it the app works the same, with template comments.

**Ratings and the leaderboard (#175)**

Signed-in players (§2.7) get an Elo rating per challenge mode: one for Face-Off (`duel`) and one for Tag Team (`team`). Open Floor and Wild Card have no winner and are not rated. Ratings never change a score, a winner or a vote; they are computed from the result after it is final.

- **When:** once per archived match (§9.2), right after the match document is saved. A match abandoned in Build (the 30 s grace runs out, §6.4) goes back to the Lobby and is never archived, so it counts for nobody. There is no forfeit result.
- **Who:** only seats held by an account (`accountIds` on each side). A match is rated only if both sides have at least one account, so beating a guest earns nothing. In Tag Team a side's guests simply aren't rated.
- **Start:** 1000. A player's first match in a mode starts there.
- **Change:** `E_A = 1 / (1 + 10^((R_B − R_A) / 400))`, where `R_A` and `R_B` are the average ratings of each side's accounts. `Δ = round(32 · (S_A − E_A))` with `S_A = 1` if A won, else 0. Every account on A gets `+Δ`, every account on B gets `−Δ`. Each side's `ratingChange` is stored on the match for the history (#176).
- **Applied atomically:** the rating, wins, losses and played count change with one `$inc` per account, so two matches finishing at once can't overwrite each other. `MatchArchive` already saves each Results phase once, so a match is never rated twice.
- **Leaderboard:** players with at least 3 rated matches in that mode, by rating (ties share a rank: rank is 1 + the number of qualified players with a higher rating), then wins, then username. Players with fewer than 3 are provisional and not listed. A signed-in caller also gets their own rank, or a note that they are still provisional.
- Not in scope: seasons or resets, anti-boosting between two accounts of one person, a combined rating across modes.

**Beat review (feedback only, #141)**

Every finished record gets a review on the outcome screen (§2.5): 2–4 sentences plus four ratings from 1 to 5, each with a one-line reason. It is built by a pure function on the server, `reviewBeat(grid, bpm, rng)`, from the same pattern features as the score. No LLM is involved: no API key, no network call, no timeout and no loading state.

- **It never decides anything.** The review is computed after the score is final, from the final grid only, and nothing reads it back. Scores, winners and votes are identical with and without it. The ratings are not part of `Score` and are never summed.
- **Deterministic.** `rng` is seeded from a hash of the record's grid and BPM, so the same beat always gets the same review (like the DJ sleeve), on every device and after a reload. Authors are not part of the hash.

| Rating | Built from | 1 means / 5 means |
|---|---|---|
| Groove | Groove criterion (0–25) and syncopation criterion (0–15): `1 + round(4 * (groove + syncopation) / 40)` | No backbeat / kick and snare lock in with some offbeat movement |
| Variety | Variety criterion (0–20): `1 + round(4 * variety / 20)`, capped at the number of distinct active patterns while there are fewer than 4 (the criterion alone would give a lone track a 4) | One track, or tracks repeating each other / 4+ active tracks with their own patterns |
| Melody | Keys only. 1 if there are no keys notes; otherwise 1 plus one point each for: 4–24 notes, at least 3 distinct pitches, a range of at least 4 scale steps, an average jump between consecutive notes of 1–3 scale steps, at least one chord or a rest of 2 or more steps between notes (capped at 5). Jumps follow the top note of each step. Muted keys count as no melody | No melody / a melody that moves, has a shape and leaves space |
| Energy | Drum hits per step (all drum tracks, 0–1 after dividing by the track count; muted tracks count as silent) and tempo: `1 + round(4 * (0.6 * hitsPerStep + 0.4 * (bpm - 60) / 120))` | Calm and sparse / dense and fast. Energy is a level, not a grade: a 1 is not worse than a 5 |

- **Reasons** are generated from the numbers behind each rating, e.g. "Kick on 1 and 9, snare on 5 and 13", "3 of 7 tracks active", "6 notes over 5 pitches, mostly stepwise", "Hi-hat on 28 of 32 steps at 140 BPM".
- **Text:** one sentence praising the highest rating among Groove, Variety and Melody (ties broken in that order), one tip for the lowest (ties broken in reverse order, so the praise and the tip never share a rating; skipped if it is 4 or higher), and one sentence about Energy. Each sentence is picked with `rng` from a phrase bank in `server/src/scoring/review/phrases.ts` with at least 5 phrases per category and band (1–2, 3, 4–5), kept apart for praise and tips. The phrases are playful but never insulting, and never mention players by name.
- **Where it travels:** stored on the room's `finished` record and sent with `work-finished` (Open Floor), with `chaos-ended` (Wild Card) and as `reviews` in `match-results` (Face-Off, Tag Team) (§10). The client only renders it.

**Why not let AI decide the winner?** Judging music is subjective, an LLM cannot hear the audio, and its answers vary between runs. A transparent algorithm plus human votes is fairer and easier to defend in the presentation.

---

## 8. Clock Synchronization

Each client estimates the difference between its own clock and the server clock:

```
t0      = Date.now()                 // client sends clock-ping
ts      = server's Date.now()        // server replies
t1      = Date.now()                 // client receives clock-pong
rtt     = t1 - t0
offset  = ts + rtt / 2 - t1          // serverTime ≈ Date.now() + offset
```

- Take 5 samples and keep the one with the lowest RTT (least network jitter).
- Re-sync every 30 seconds in the background.
- **Starting playback:** `localStartMs = startAt - offset`, then
  `Tone.Transport.start(Tone.now() + (localStartMs - Date.now()) / 1000)`.
- **Late joiner while playing:** `elapsed = (Date.now() + offset - startAt) / 1000`, `position = elapsed mod loopDuration`, then `Tone.Transport.start(Tone.now() + 0.1, position + 0.1)`.
- **Loop length:** one loop is the 32-step grid, two bars of 4/4: `loopDuration = 60 / bpm * 8` seconds (4 s at 120 BPM).
- **BPM change while playing** (manual or Chaos Tempo Shift): the server re-anchors `startAt` at the next loop boundary (the start of the next 32-step loop, so step 1 stays on the downbeat) and broadcasts the new `{startAt, bpm}`.
- **Phase timers** (`buildEndsAt`, `endsAt`) are server timestamps; clients display countdowns using the same offset.
- **Never use `setTimeout` for musical timing.** All notes are scheduled with `Tone.Transport` / `Tone.Sequence` on the AudioContext clock.

---

## 9. Data Model

### 9.1 Room document (MongoDB `rooms`)

```ts
type Mode = "jam" | "duel" | "team" | "chaos";

type Room = {
  _id: string;              // room code, e.g. "k7x2mq"
  mode: Mode;
  maxPlayers: 2 | 4;        // jam, duel: 2; team, chaos: 4
  bpm: number;              // 60–180
  grids: Record<GridId, Grid>; // jam, chaos: { main }; duel, team: { A, B }
  version: number;
  /** Set once by finish-work (§2.6); the room is locked afterwards. */
  finished?: { name: string; finishedAt: number; by: string; review?: BeatReview; accountIds?: string[] }; // review: §7, missing on records finished before #141 (the snapshot then computes it); accountIds: §2.8, never sent to clients
  createdAt: Date;
  updatedAt: Date;
};

type GridId = "main" | "A" | "B";

/** Feedback only (§7): never part of Score, never read by scoring. */
type BeatReview = {
  text: string; // 2–4 sentences
  ratings: Record<"groove" | "variety" | "melody" | "energy", { value: 1 | 2 | 3 | 4 | 5; reason: string }>;
};

type Grid = {
  tracks: Track[];          // the six drum and sample tracks
  keys: KeysTrack;          // the melody (§2.4)
};

type Track = {
  id: string;               // "kick", "snare", "hat", "clap", "bass", "synth"
  sample: string;           // "/samples/kick.wav"
  pattern: (string | null)[]; // length 32 (STEPS), userId who placed the step or null
  volume: number;           // dB, -40–6
  muted: boolean;
  effects: { filterFreq: number; reverbWet: number; delayWet: number }; // filterFreq Hz 80–18000; reverbWet, delayWet 0–1
};
```

Rooms saved while grids had 16 steps load with empty steps added to reach 32 (`withStepCount` in `RoomManager`); keys notes past the last step are dropped.

Storing the `userId` per step (instead of a boolean) lets the UI color each step by its author.

```ts
type KeysTrack = {
  id: "keys";
  notes: Note[];            // sparse, at most 3 per step, no duplicate (step, pitch)
  volume: number;           // same ranges as Track
  muted: boolean;
  effects: { filterFreq: number; reverbWet: number; delayWet: number };
};

type Note = {
  step: number;             // 0–31
  pitch: number;            // MIDI note on the C major scale, 48–71 (C3–B4)
  by: string;               // userId who placed it
};
```

The keys track sits next to `tracks` instead of inside it because its shape is different: drum code (the step grid, `toggle-step`, sample players, groove scoring) keeps working on `tracks` unchanged. Anything keyed by track id (`set-track`, Chaos ownership, freezes, mutes, constraints) accepts `"keys"` as well. Rooms saved before the keys track existed get an empty one when they are loaded.

### 9.2 Match document (MongoDB `matches`)

```ts
type Match = {
  _id: string;
  roomCode: string;
  mode: "duel" | "team";
  theme: { title: string; bpm: number; constraints: Constraint[] };
  sides: {
    A: { players: string[]; finalGrid: Grid; score: Score };
    B: { players: string[]; finalGrid: Grid; score: Score };
  };
  votes: { A: number; B: number };
  winner: "A" | "B";
  judgeComment: string;
  playedAt: Date;
};

type Score = {
  groove: number; density: number; syncopation: number;
  variety: number; theme: number;
  algorithm: number; vote: number; final: number;
};

type Constraint =
  | { kind: "maxTracks"; value: number }
  | { kind: "requireStep"; trackId: string; steps: number[] }
  | { kind: "forbidTrack"; trackId: string };
```

A match is inserted once per Results phase (a rematch adds a new document). `players` holds the nicknames of the side's players still in the room at Results. A failed insert is logged and not retried.

Since #175 each side also has `accountIds: string[]` (the account ids of those players who were signed in, sorted; empty for guests) and `ratingChange?: number` (the Elo change every account on that side got, §7; absent when the match was not rated). Matches saved before #175 have neither and are never rated.

### 9.3 In-memory only (never persisted)

```ts
type LiveRoom = Room & {
  users: Map<socketId, {
    id: string; nickname: string; color: string;
    role: "player" | "spectator";
    side?: "A" | "B";
    ready?: boolean;
  }>;
  transport: { playing: boolean; startAt: number | null };
  match?: { phase: Phase; phaseEndsAt: number; theme: Match["theme"]; votedBy: Set<string> };
  chaos?: {
    ownership: Record<userId, string[]>; // trackIds
    frozen: Record<string, number>;      // trackId -> until (server ms)
    muted: Record<string, { until: number; restoreTo: boolean }>; // Mute Roulette, never sent to clients
    roundEndsAt: number;
  };
  dirty: boolean;
  lastActivity: number;
};

type Phase = "lobby" | "themeDraw" | "build" | "reveal" | "voting" | "results";
```

### 9.4 Accounts and sessions (MongoDB `users`, `sessions`, §2.7)

```ts
type UserAccount = {
  _id: string;              // random UUID; the userId in rooms
  username: string;         // lowercase, unique index
  displayName: string;      // defaults to the username
  color: string;            // 6-digit hex, the join screen's default color
  passwordHash: string;     // "scrypt$N$r$p$salt$hash", never leaves the server
  createdAt: Date;
  avatar?: AvatarChoice;    // §2.8, absent means { kind: "initials" }
  bio?: string;             // §2.8, up to 140 characters
  /** Per challenge mode (§7, #175); absent until the first rated match in that mode. */
  stats?: Partial<Record<"duel" | "team", { rating: number; wins: number; losses: number; played: number }>>;
};
// Deleting an account (§2.7) deletes the user document and all its sessions together;
// §9.2 matches and finished records keep their `accountIds`, which then resolve to no one.

type Session = {
  _id: string;              // SHA-256 hex of the token; the token itself is never stored
  userId: string;
  createdAt: Date;
  expiresAt: Date;          // 30 days after sign-in, TTL index removes it
};

/** What the API returns about an account: no hash, no session. */
type Account = {
  id: string; username: string; displayName: string; color: string; createdAt: number;
  avatar: AvatarChoice; bio: string;   // §2.8; defaults { kind: "initials" } and ""
};

type AvatarChoice =
  | { kind: "initials" }
  | { kind: "preset"; id: "kick" | "headphones" | "vinyl" | "cassette" | "keys" | "mic" | "speaker" | "wave" }
  | { kind: "generated"; seed: number };
```

---

## 10. API and Socket Event Contract

### 10.1 REST

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/rooms` | Create a room `{ mode }`, returns `{ code }` |
| GET | `/api/rooms/:code` | Room metadata (exists, mode, player and spectator counts) |
| GET | `/api/matches/recent` | Last 20 finished matches, newest first (JSON array of §9.2 documents) |
| GET | `/api/health` | Health check for hosting: always `200 { status: "ok", service, db: "connected" \| "disconnected", timestamp }`, also without the database |
| POST | `/api/auth/signup` | `{ username, password }` → `201 { token, account }`; `409 USERNAME_TAKEN`, `400 INVALID_PAYLOAD`, `429 RATE_LIMITED` (§2.7) |
| POST | `/api/auth/login` | `{ username, password }` → `200 { token, account }`; `401 INVALID_CREDENTIALS` (the same answer for an unknown user and a wrong password), `429 RATE_LIMITED` |
| POST | `/api/auth/logout` | Bearer token → `204`, deletes the session (also `204` if it was already gone) |
| GET | `/api/leaderboard?mode=duel\|team&limit=50` | `200 { mode, entries: [{ rank, username, displayName, color, rating, wins, losses, played }], me }`, best first (§7). `limit` 1–100, default 50. `me` is the Bearer caller's `{ rank, entry }`, `{ provisional: true, played }` under 3 matches, or `null` for a guest. `400 INVALID_PAYLOAD` for another mode |
| GET | `/api/users/:username` | `200 { profile }`: username, display name, color, avatar, bio, `createdAt`, per mode `{ rating, wins, losses, played, rank }` (`rank` null while provisional); `404 NOT_FOUND` (§2.8) |
| PATCH | `/api/users/me` | Bearer; any of `{ displayName, color, bio, avatar }` → `200 { account }`; `400 INVALID_PAYLOAD`, `401 UNAUTHORIZED` |
| DELETE | `/api/users/me` | Bearer; `{ password }` (1–128 characters, nothing else) → `204` with no body: the account and all its sessions are deleted (§2.7). `401 UNAUTHORIZED` without a valid session, `400 INVALID_PAYLOAD`, `429 RATE_LIMITED` (5 per 15 minutes per account), `403 INVALID_CREDENTIALS` for a wrong password (the session stays valid) |
| GET | `/api/users/:username/matches?page=0` | 20 Face-Off and Tag Team matches the account played, newest first: `{ items: [{ id, mode, themeTitle, playedAt, side, won, finals: { A, B }, ratingChange \| null, sides: { A, B: { players, accounts: [{ username, displayName }] } } }], page, hasMore }`; `page` 0–500 else `400`; `404 NOT_FOUND` (§2.8) |
| GET | `/api/users/:username/records?page=0` | 20 finished records the account played on when they were finished, newest first: `{ items: [{ code, name, mode, finishedAt }], page, hasMore }`; `404 NOT_FOUND` |
| GET | `/api/matches/:id` | `{ match }`: one finished match (§9.2) with theme, winner, votes, judge comment and per side `{ players, accounts: [{ username, displayName }], finalGrid, score, ratingChange \| null }`; `404 NOT_FOUND` |
| GET | `/api/auth/me` | Bearer token → `200 { account }`; `401 UNAUTHORIZED` if missing, unknown or expired |

The Socket.io handshake may carry `auth: { token }` (§2.7); it changes no event payload.

### 10.2 Socket.io events — all modes

| Event | Direction | Payload |
|---|---|---|
| `join-room` | C → S | `{ roomCode, nickname, color, role }` |
| `room-state` | S → C | Snapshot filtered for that user (opponent grid hidden) |
| `user-joined` / `user-left` | S → room | `{ user }` (a signed-in seat's `user` also has `avatar`, §2.8) |
| `toggle-step` | C → S | `{ gridId, trackId, step, value }` |
| `step-changed` | S → room or side | `{ gridId, trackId, step, value, version, by }` |
| `set-bpm` | C → S | `{ bpm }` |
| `bpm-changed` | S → room | `{ bpm, startAt, version }` |
| `set-note` | C → S | `{ gridId, step, pitch, on }` (keys track; at most 3 notes per step) |
| `note-changed` | S → room or side | `{ gridId, step, pitch, on, version, by }` |
| `set-track` | C → S | `{ gridId, trackId, patch }` (`trackId` may be `"keys"`) |
| `track-changed` | S → room or side | `{ gridId, trackId, patch, version, by }` |
| `play` / `stop` | C → S | `{}` |
| `transport-started` / `transport-stopped` | S → room or side (side during a match's Build; room in Results, §2.5) | `{ startAt, bpm }` / `{}` |
| `clock-ping` / `clock-pong` | C ↔ S | `{ t0 }` / `{ t0, serverTime }` |
| `cursor-move` / `cursor-moved` | C → S / S → room or side | `{ x, y, area?, pitch? }` / `{ userId, x, y, area?, pitch? }` |
| `finish-work` | C → S | `{ name }` (1–60 characters after trimming; §2.6) |
| `work-finished` | S → room | `{ name, finishedAt, version, by, review }`; `room-state` also carries `finished` (with `review`, §7) |
| `error` | S → C | `{ code, message }` |

### 10.3 Challenge modes

| Event | Direction | Payload |
|---|---|---|
| `choose-side` | C → S | `{ side }` |
| `set-ready` | C → S | `{ ready }` |
| `match-started` | S → room | Players (side channels): `{ theme, constraints, buildEndsAt }`; spectators: `{ theme, buildEndsAt }` (§6.4) |
| `phase-changed` | S → room | `{ phase, endsAt }` |
| `reveal-play` | S → room | `{ side, grid, bpm, startAt, loops }` |
| `cast-vote` | Spectator → S | `{ side }` |
| `vote-progress` | S → room | `{ A, B }` |
| `match-results` | S → room | `{ scores, winner, judgeComment, reviews: { A, B } }` (`reviews` are feedback only, §7) |
| `rematch` | C → S | `{}` |

### 10.4 Chaos mode

| Event | Direction | Payload |
|---|---|---|
| `chaos-started` | S → room | `{ ownership, roundEndsAt }` |
| `chaos-event` | S → room | `{ type, params, endsAt }` |
| `ownership-changed` | S → room | `{ ownership }` |
| `chaos-ended` | S → room | `{ finalGrid, review }` |

All client → server payloads are validated with Zod schemas from `packages/shared`. Permission rules (phase, side, track ownership, freezes, one vote per spectator) are enforced on the server only.

---

## 11. Project Structure

```
beatroom/
├── apps/
│   ├── web/                      # React + Vite client
│   │   ├── public/samples/       # kick.wav, snare.wav, ...
│   │   └── src/
│   │       ├── audio/            # Tone.js engine, sequencer, keys synth, effects, export
│   │       ├── net/              # socket client, clock sync
│   │       ├── store/            # Zustand stores (room, match, chaos)
│   │       ├── components/       # Grid, TrackRow, PianoRoll, Transport, Avatars, Cursors
│   │       ├── modes/            # JamView, MatchView (lobby, build, reveal, vote, results), ChaosView, outcome/ (Outcome screen)
│   │       ├── visualizer/       # Canvas + FFT
│   │       └── pages/            # Landing, Room
│   └── server/                   # Node.js server
│       └── src/
│           ├── index.ts          # Express + Socket.io bootstrap
│           ├── rooms/            # RoomManager, LiveRoom, permissions
│           ├── handlers/         # socket event handlers per mode
│           ├── clock/            # ping/pong, transport scheduling
│           ├── match/            # MatchManager (state machine), VoteCollector, themes.json
│           ├── scoring/          # scoring criteria, judge comment, review/ (beat review)
│           ├── chaos/            # ChaosEngine, event definitions
│           ├── db/               # Mongoose models, persistence service
│           └── routes/           # REST endpoints
├── packages/
│   └── shared/                   # event types, Zod schemas, constants, scoring types
├── pnpm-workspace.yaml
└── README.md
```

---

## 12. Implementation Phases

| Week | Phase | Deliverables | Owner |
|---|---|---|---|
| 1 | Design and setup | Moodboard, design template for all modes; monorepo, lint, CI, empty deploys | All |
| 2 | Single-player engine | Tone.js sequencer, samples, step grid (16 steps, now 32), play/stop, BPM | Audio |
| 3 | Server foundation | Express + Socket.io, RoomManager, join/leave, roles, room-state, Zod schemas | Backend |
| 4 | Jam mode | Real-time editing, presence, cursors, playback sync, persistence | Backend + Audio |
| 5 | Duel mode | Match state machine, private side channels, theme pool, reveal playback, timers | Backend + UI |
| 6 | Scoring and voting | Scoring engine + unit tests, spectator voting, results screen, judge comment | Backend + UI |
| 7 | Team Battle, Chaos, ship | 2v2 (reuses Duel with 2 players per side), Chaos engine, polish, deploy, demo rehearsal | All |

**Priorities:** Jam and Duel are the MVP. Team Battle comes almost free once Duel works. Chaos is the first thing to cut if time runs out.

**Suggested roles (team of 3)**
- **Audio:** Tone.js engine, sequencer, effects, reveal playback, WAV export
- **Backend:** Node server, rooms, clock sync, match manager, scoring, chaos engine, deployment
- **Design / UI:** design template, all mode screens, animations, visualizer, cursors, results screen

**Milestone checks**
- End of week 2: one person can make a beat locally.
- End of week 4: two devices jam on one grid in sync (target drift < 20 ms).
- End of week 5: a full Duel runs from lobby to reveal.
- End of week 6: scores and votes produce a winner; MVP deployed.

---

## 13. Testing Plan

- **Unit (Vitest):** each scoring criterion with hand-made patterns, clock offset math, permission rules, match state transitions, Zod schemas.
- **Integration:** run the server in tests, connect several `socket.io-client` instances and play a full Duel and a Chaos round; assert convergence and that side A never receives side B's edits.
- **Manual sync test:** two phones + laptop; record with a third phone and check the kicks line up.
- **Scoring sanity check:** have classmates rate 10 beats and compare with the algorithm's ranking; tune weights.
- **Cross-browser:** Chrome, Firefox, Safari (desktop and iOS).

---

## 14. Deployment

```mermaid
flowchart LR
    Dev["GitHub repo (main branch)"] --> V["Vercel: apps/web"]
    Dev --> R["Render / Railway: apps/server"]
    R --> DB[("MongoDB Atlas")]
    R -.-> LLM["LLM API (optional)"]
    V -- "VITE_SERVER_URL" --> R
```

- Server environment variables: `MONGODB_URI`, `CLIENT_ORIGIN` (CORS; can list several exact origins, separated by commas), `LLM_API_KEY` (optional).
- Web environment variable: `VITE_SERVER_URL`.
- Free-tier servers sleep after 15 minutes without a request. **Decision (#168): stay on the free tier.** From 09:00 to 02:00 Istanbul time the server requests its own `/api/health` every 10 minutes through `RENDER_EXTERNAL_URL` (set by Render), so once awake it stays awake. Not around the clock: a Render workspace has 750 free hours a month, and running out suspends all its free services until the next month. The day's first visitor still wakes it, so open the site a few minutes before the demo.
- Smoke test: `pnpm smoke` ([development setup](development-setup.md#8-smoke-testing-a-deploy)).

---

## 15. Risks and Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Audio blocked until user gesture | No sound | "Enter studio" button calls `Tone.start()` |
| Clock drift between devices | Beats out of sync | Lowest-RTT sampling, periodic re-sync, schedule 300 ms ahead |
| Player leaves mid-match | Match cannot finish | 30 s reconnect grace; otherwise the other side wins by forfeit |
| Scoring feels unfair | Players disagree with result | Show full breakdown; 40% of the score comes from human votes |
| Chaos mode is just noise | Bad experience | Track ownership limits who edits what; events are timed and announced |
| Opponent grid leaks | Cheating | Server filters snapshots and uses side channels; never send the other grid before Reveal |
| LLM slow or down | Results screen hangs | 3 s timeout, template fallback |
| Safari / iOS audio quirks | Silent on iPhone | Test early; resume AudioContext on visibility change |
| Account takeover | Someone plays as another user | scrypt-hashed passwords, sign-in rate limits per IP and per username, one error for unknown user and wrong password, hashed revocable session tokens (§2.7) |
| Server sleeps on free tier | Slow first join in demo | Warm up before the demo; the server keeps itself awake from 09:00 to 02:00 (§14); the landing page pings `/api/health` as it opens, so the server boots while the user picks a mode, and a room link wakes it with its own room lookup (#168); after 2 s the landing page says the server is waking up, and rooms requests give up after 70 s so the user can retry (#169) |
| Scope creep | Unfinished MVP | Jam + Duel first; Team Battle next; Chaos last |

---

## 16. Definition of Done

- **Jam:** two users on different devices edit one grid and hear changes within ~100 ms, with playback in sync.
- **Duel:** a full match runs from lobby to results, with hidden grids, synced reveal, spectator voting and a score breakdown.
- **Team Battle:** the same flow with two players per side sharing a grid.
- **Chaos:** four players with track ownership survive a 5-minute round with at least 4 event types.
- Reloading the page restores the room; finished matches are stored in the database.
- The app is deployed at a public URL, and the README documents setup, architecture, clock sync and scoring.

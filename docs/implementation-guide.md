# Implementation Guide

How to write Beatroom's code. The [implementation plan](implementation-plan.md) says **what** to build; this guide says **how** to build it so that three people (and any coding agents) produce code that fits together.

Contents:
1. [Golden rules](#1-golden-rules)
2. [Monorepo layout and dependency direction](#2-monorepo-layout-and-dependency-direction)
3. [TypeScript and code style](#3-typescript-and-code-style)
4. [The shared package: one contract for client and server](#4-the-shared-package-one-contract-for-client-and-server)
5. [Server patterns](#5-server-patterns)
6. [Client patterns](#6-client-patterns)
7. [Audio rules](#7-audio-rules)
8. [Recipes: adding things step by step](#8-recipes-adding-things-step-by-step)
9. [Testing](#9-testing)
10. [Phase-by-phase build order](#10-phase-by-phase-build-order)
11. [Definition of done for a PR](#11-definition-of-done-for-a-pr)

---

## 1. Golden rules

These come straight from the plan's architecture. Breaking any of them is a bug, even if the feature appears to work.

1. **The server is the single source of truth.** Clients send *intents* (`toggle-step`), the server validates and applies them, then broadcasts the *result* (`step-changed`). Clients may update optimistically, but must always converge to the server's value.
2. **Audio never goes over the network.** Only state travels: steps, BPM, effects, timers, scores. Every browser makes its own sound with Tone.js.
3. **Validate every client payload with Zod on the server**, using the schemas from `packages/shared`. Never trust a client's payload, role, side or claimed permissions.
4. **Permissions are enforced on the server only.** Phase, side, track ownership, freezes and one-vote-per-spectator are checked in the server. The client may *hide* a disabled button, but that is UX, not security.
5. **Never leak the opponent's grid.** In Duel and Team Battle a side's grid is sent only to that side's channel until the Reveal phase. `room-state` snapshots are filtered per user.
6. **Never use `setTimeout` / `setInterval` for musical timing.** Notes are scheduled with `Tone.Transport` / `Tone.Sequence` on the AudioContext clock. Timers are fine for *game* phases on the server.
7. **All times shared between machines are server timestamps in milliseconds** (`startAt`, `buildEndsAt`, `endsAt`). Clients convert with their measured clock offset.
8. **Scores are computed only on the server** and must be deterministic: the same patterns and votes always give the same score. The optional AI comment never changes a score.
9. **Secrets live only on the server.** No API keys or DB credentials in the web app, in `VITE_*` variables or in git.

---

## 2. Monorepo layout and dependency direction

The layout is fixed by [plan §11](implementation-plan.md#11-project-structure):

```
apps/web         React + Vite client
apps/server      Node.js + Express + Socket.io server
packages/shared  Event names, Zod schemas, TS types, constants, pure helpers
```

Dependency direction (enforce it with ESLint `no-restricted-imports`):

```mermaid
flowchart LR
    web["apps/web"] --> shared["packages/shared"]
    server["apps/server"] --> shared
    web -. "never" .-x server
    server -. "never" .-x web
```

- `apps/web` and `apps/server` may import from `@beatroom/shared`. They must **never** import from each other.
- `packages/shared` must stay **environment-neutral**: no Node APIs, no DOM, no Tone.js, no Mongoose. Only `zod` and pure TypeScript.
- `@beatroom/shared` exports a custom `@beatroom/source` condition that points at `src/index.ts`. Vite, Vitest, `tsx` and `tsc --noEmit` use it, so edits to `shared` show up immediately without a build. Production builds (`tsc -p tsconfig.build.json`) and `node dist/index.js` use the compiled `dist/` instead. Inside `shared` and `server`, relative imports end in `.js` (Node ESM rules).
- Pure logic that both sides need (for example `clockOffset()` math, step index helpers, the loop-duration formula) goes in `shared`, with unit tests.

### Folder ownership inside each app

| Folder | Contains | Must not contain |
|---|---|---|
| `server/src/rooms` | `RoomManager`, `LiveRoom` type, permission checks | Socket.io calls (it returns results; handlers broadcast) |
| `server/src/handlers` | One file per event group; parse → check → apply → broadcast | Business rules (call into rooms/match/chaos) |
| `server/src/clock` | ping/pong, `startAt` scheduling, bar re-anchoring | |
| `server/src/match` | `MatchManager` state machine, `VoteCollector`, `themes.json` | |
| `server/src/scoring` | One pure function per criterion, the weighted sum, the judge comment | I/O other than the optional LLM call |
| `server/src/chaos` | `ChaosEngine`, event definitions | |
| `server/src/db` | Mongoose models, debounced persistence service | Game rules |
| `server/src/routes` | Express REST routes | |
| `server/src/leaderboard` | `rateMatch` (pure Elo), the `RatingStore` on the users collection, `Leaderboard` ranking (plan §7) | Score or winner logic: ratings only read the final result |
| `server/src/auth` | Password hashing, session tokens, `AuthService`, the Socket.io handshake middleware (plan §2.7) | Room or match rules |
| `web/src/audio` | Tone.js engine, sequencer, effects, WAV export | React components |
| `web/src/net` | Socket client, clock sync, event → store wiring | UI |
| `web/src/store` | Zustand stores (room, match, chaos) | Tone.js or socket calls inside components |
| `web/src/components` | Reusable UI (Grid, TrackRow, Transport, Avatars, Cursors) | Socket calls (use store actions) |
| `web/src/modes` | `JamView`, `MatchView/*`, `ChaosView` | |
| `web/src/visualizer` | Canvas + FFT, driven by `requestAnimationFrame` | React state updates per frame |
| `web/src/pages` | `Landing`, `Room` | |

---

## 3. TypeScript and code style

- **TypeScript `strict: true`** everywhere, plus `noUncheckedIndexedAccess`. No `any`; use `unknown` and narrow it. `// @ts-expect-error` needs a comment saying why.
- **ES modules** only. Use `import type` for type-only imports.
- **Prettier** formats everything; do not hand-format or argue about style in reviews. **ESLint** catches the rest.
- **Naming**
  - Files: `PascalCase.tsx` for React components and classes (`RoomManager.ts`), `camelCase.ts` for everything else (`clockSync.ts`).
  - Socket event names: `kebab-case` strings, always via the `EVENTS` constant, never typed inline.
  - Types: `PascalCase`. Constants: `UPPER_SNAKE_CASE`. Everything else: `camelCase`.
- **Functions over classes**, except for long-lived stateful services (`RoomManager`, `MatchManager`, `ChaosEngine`, `AudioEngine`).
- **Pure core, thin shell.** Put game rules in pure functions (`applyToggleStep(room, payload) → result`) and keep I/O (sockets, DB, timers, Tone.js) in thin wrappers. Pure code is what we unit-test.
- **Errors.** Server handlers never throw to the client. They emit `error` with `{ code, message }` using codes from `shared/src/errors.ts` (`INVALID_PAYLOAD`, `NOT_IN_ROOM`, `WRONG_PHASE`, `NOT_OWNER`, `TRACK_FROZEN`, `ROOM_FULL`, `ALREADY_VOTED`, `STEP_FULL`, `ALREADY_FINISHED`, ...).
- **Logging.** Use one small logger on the server (`logger.info/warn/error`) with the room code in every message. No `console.log` left in committed code.
- **Comments** explain *why*, not *what*. Link the plan section when code implements a rule from it, e.g. `// Scoring: plan §7, syncopation`.

---

## 4. The shared package: one contract for client and server

Everything that crosses the wire is defined once in `packages/shared` and imported by both apps. Suggested files:

```
packages/shared/src/
├── index.ts          re-exports everything
├── constants.ts      STEPS = 32, STEPS_PER_BAR = 16, BPM_MIN = 60, BPM_MAX = 180, MAX_PLAYERS, TRACK_IDS, ...
├── events.ts         EVENTS name map + ClientToServer / ServerToClient types
├── schemas.ts        Zod schemas for every client → server payload
├── model.ts          Room, Grid, Track, Match, Score, Constraint, Phase (plan §9)
├── errors.ts         Error codes
└── clock.ts          Pure clock-offset and loop-position math
```

### 4.1 Event names

```ts
// packages/shared/src/events.ts
export const EVENTS = {
  JOIN_ROOM: "join-room",
  ROOM_STATE: "room-state",
  TOGGLE_STEP: "toggle-step",
  STEP_CHANGED: "step-changed",
  // ... every event from plan §10
} as const;
```

### 4.2 Schemas and inferred types

Write the Zod schema first, then infer the type. Never write the type by hand next to a schema; they will drift.

```ts
// packages/shared/src/schemas.ts
import { z } from "zod";
import { STEPS, TRACK_IDS } from "./constants";

export const GridIdSchema = z.enum(["main", "A", "B"]);
export const TrackIdSchema = z.enum(TRACK_IDS);

export const ToggleStepSchema = z.object({
  gridId: GridIdSchema,
  trackId: TrackIdSchema,
  step: z.number().int().min(0).max(STEPS - 1),
  value: z.boolean(),
});
export type ToggleStepPayload = z.infer<typeof ToggleStepSchema>;
```

### 4.3 Typed Socket.io

Use Socket.io's generic types so a misspelled event or wrong payload is a compile error on both sides:

```ts
// packages/shared/src/events.ts
export interface ClientToServerEvents {
  "toggle-step": (p: ToggleStepPayload) => void;
  "clock-ping": (p: { t0: number }) => void;
  // ...
}
export interface ServerToClientEvents {
  "step-changed": (p: StepChanged) => void;
  "clock-pong": (p: { t0: number; serverTime: number }) => void;
  error: (p: { code: ErrorCode; message: string }) => void;
  // ...
}
```

```ts
// server: new Server<ClientToServerEvents, ServerToClientEvents>(httpServer, {...})
// web:    io(url) as Socket<ServerToClientEvents, ClientToServerEvents>
```

**Changing the contract** (adding, renaming or changing an event or payload) is a breaking change: update `shared`, the server handler, the client wiring, the tests and [plan §10](implementation-plan.md#10-api-and-socket-event-contract) in **one PR**.

---

## 5. Server patterns

### 5.1 Bootstrap

`server/src/index.ts` creates Express, the HTTP server and the typed Socket.io server, connects Mongoose, registers routes and handlers, and starts listening. It contains no game logic. CORS uses `CLIENT_ORIGIN` for both Express and Socket.io.

### 5.2 The handler pipeline

Every client → server event follows the same five steps, matching the plan's process 2.0 ([plan §5.3](implementation-plan.md#53-level-2--process-20-sync-pattern-edits)):

```mermaid
flowchart LR
    A["1. Parse with Zod"] --> B["2. Find room + user"] --> C["3. Check permissions"] --> D["4. Apply, version++"] --> E["5. Broadcast + mark dirty"]
```

Write handlers with a small wrapper so every one gets steps 1–2 and error handling for free:

```ts
// server/src/handlers/withRoom.ts
export function withRoom<S extends z.ZodTypeAny>(
  socket: BeatroomSocket,
  schema: S,
  fn: (ctx: { room: LiveRoom; user: LiveUser; payload: z.infer<S> }) => void,
) {
  return (raw: unknown) => {
    const parsed = schema.safeParse(raw);
    if (!parsed.success) return emitError(socket, "INVALID_PAYLOAD", parsed.error.message);
    const ctx = rooms.lookup(socket.id);
    if (!ctx) return emitError(socket, "NOT_IN_ROOM", "Join a room first");
    try {
      fn({ ...ctx, payload: parsed.data });
    } catch (err) {
      logger.error(ctx.room._id, err);
      emitError(socket, "INTERNAL", "Something went wrong");
    }
  };
}
```

```ts
// server/src/handlers/grid.ts
socket.on(EVENTS.TOGGLE_STEP, withRoom(socket, ToggleStepSchema, ({ room, user, payload }) => {
  const denied = canEditTrack(room, user, payload.gridId, payload.trackId); // phase, side, ownership, freeze
  if (denied) return emitError(socket, denied, "You cannot edit this track now");

  const change = applyToggleStep(room, user.id, payload); // pure: mutates room, bumps version
  io.to(channelForGrid(room, payload.gridId)).emit(EVENTS.STEP_CHANGED, change);
  persistence.markDirty(room);
}));
```

Rules for handlers:
- **Permission checks are pure functions** in `rooms/permissions.ts` that return an error code or `null`. They are unit-tested one by one.
- **Every state change bumps `room.version`** and includes the new version in the broadcast.
- **Pick the channel with one helper** (`channelForGrid`) so private side edits can never accidentally go to `room:{code}`. Channels are listed in [plan §4.1](implementation-plan.md#41-socketio-channels).
- **Snapshots are filtered per user.** `buildRoomState(room, user)` omits the opponent's grid before Reveal. Never emit raw `LiveRoom` objects.
- **Rate-limit chatty events** (`cursor-move`) on the server, e.g. at most 20/s per socket, and throttle on the client too.

### 5.3 Room manager and memory

- `RoomManager` holds `Map<roomCode, LiveRoom>` and `Map<socketId, {roomCode, userId}>`.
- `getOrLoad(code)` hydrates from MongoDB if the room is not in memory ([plan §6.2](implementation-plan.md#62-join-room-sequence)).
- On disconnect: remove the user, broadcast `user-left`, start the 30 s reconnect grace in matches, save immediately when the last user leaves, evict after 10 min idle ([plan §6.9](implementation-plan.md#69-persistence-flow)).
- Room codes are 6 random lowercase alphanumerics, generated on the server, checked for collisions.

### 5.4 State machines and timers (match, chaos)

- Model the match as an explicit state machine: a `Phase` value plus a `transition(room, event)` function that only allows the edges in [plan §6.4](implementation-plan.md#64-match-state-machine-duel-team-battle). Unit-test every allowed and forbidden transition.
- **One timer per room per phase.** Store its handle on the room and clear it on every transition and on eviction, so no timer can fire for an old phase. A good guard: each timer captures the phase id it was created for and does nothing if the phase has changed.
- Broadcast deadlines as server timestamps (`endsAt`), never as "seconds left".
- The Chaos engine schedules the next event 25–35 s ahead and never repeats the last event type ([plan §6.7](implementation-plan.md#67-chaos-event-flow)). Inject the random source (`rng: () => number`) so tests are deterministic.

### 5.5 Clock and transport

Implement exactly [plan §8](implementation-plan.md#8-clock-synchronization):
- `clock-ping` → reply `clock-pong { t0, serverTime: Date.now() }` immediately, with no other work in that handler.
- `play` → `startAt = Date.now() + 300`, store `transport = { playing: true, startAt }`, broadcast `transport-started { startAt, bpm }`.
- `set-bpm` while playing → compute the next loop boundary (`nextBarBoundary`, one 32-step loop) from the current `startAt` and old BPM, set that as the new `startAt`, broadcast `bpm-changed { bpm, startAt, version }`.
- Put the bar-boundary math in `shared/clock.ts` and test it.
- `play` while already playing keeps the current `startAt`, `stop` is idempotent, and a `set-bpm` to the same BPM broadcasts nothing. The pure versions live in `apps/server/src/clock/transport.ts`.
- Only players control the transport (`canControlTransport`). In Duel and Team Battle it is the side's during Build: `transport-started` / `transport-stopped` go to `room:{code}:side:{X}`, never to the whole room, while `bpm-changed` goes to the room ([plan §10.2](implementation-plan.md#102-socket-events-all-modes)).

### 5.6 Scoring

- One pure function per criterion in `scoring/criteria/*.ts`, each `(grid, theme) → number` within its max points from [plan §7](implementation-plan.md#7-scoring-algorithm).
- `scoreSide()` combines them; `finalScore()` applies the 60/40 split, the no-spectator rule and tie-breakers.
- Weights and ranges live in one `scoring/config.ts`, so tuning after the sanity test is a one-file change.
- The judge comment lives in `scoring/judge.ts`. It calls the LLM with a 3 s timeout (`AbortController`) and falls back to a template built from the breakdown. It runs after the score is final, gets a copy of the scores and cannot change them; `emitMatchResults` also enforces the deadline and skips the emit if the room left Results meanwhile. The LLM call is injected (`createLlmJudge({ complete })`, or a `generateJudgeComment` option on `createBeatroomServer` / `MatchManager`), so tests never hit the real LLM.

### 5.7 Persistence

- Mongoose models mirror `Room` and `Match` from `shared/model.ts`. Keep the in-memory-only fields (`users`, `transport`, `match`, `chaos`, `dirty`) out of the schema.
- Room saves are debounced: mark dirty, save 3 s later, clear dirty. Match documents are inserted once at Results.
- DB failures are logged and retried on the next dirty cycle; they never crash a live room.
- Finished matches: `db/models/MatchModel.ts` (grid sub-schemas shared with `RoomModel` via `db/models/gridSchema.ts`) and `db/MatchArchive.ts`. MatchManager's `onMatchResults` hook calls `MatchArchive.record`, which inserts once per Results phase; a failed insert is logged, not retried. Tests use an in-memory fake `MatchRepository`, never a real DB.

### 5.8 REST

Only the endpoints in [plan §10.1](implementation-plan.md#101-rest): rooms, matches, health, accounts (`/api/auth/*`), profiles (`/api/users/*`) and the leaderboard. Validate bodies and params with Zod, return JSON, and use the right status codes (`201` create, `404` unknown room, `400` invalid input).

### 5.9 Accounts

- `AuthService` (in `server/src/auth`) takes a `UserRepository` and a `SessionRepository`, like `MatchArchive`; tests use the in-memory fakes in `src/test/authFakes.ts` and a cheap scrypt cost, never a real DB.
- Never log, return or store a password or a raw session token. Store the token's SHA-256; return accounts only through `toAccount()`.
- A socket's account is on `socket.data.account`, set once by the handshake middleware. Handlers that need the signed-in user read it there; nothing in a client payload names an account.
- On the client, the session token lives in `net/tokenStorage.ts` only. The auth store (`store/authStore.ts`) is the one place that signs in or out; components read it with `useAuth(selector)`.

---

## 6. Client patterns

### 6.1 Data flow on the client

```mermaid
flowchart LR
    UI["React component"] -- "store action" --> Store["Zustand store"]
    Store -- "emit intent" --> Net["net/socket.ts"]
    Net -- "server event" --> Store
    Store -- "subscribe (no React)" --> Audio["audio/engine.ts"]
    Store -- "selector" --> UI
```

- **Components never call `socket.emit` or Tone.js directly.** They call store actions (`toggleStep(track, step)`).
- **`net/socket.ts`** creates one typed socket, registers every server → client event once, and turns each event into a store update.
- **The audio engine subscribes to the store** with `useStore.subscribe(...)` outside React, and reads the current pattern when each step fires. React re-renders never touch audio timing.

### 6.2 Stores

- Separate stores per concern: `roomStore` (users with their match `side` / `ready`, grids, bpm, transport, version), `matchStore` (phase, theme, timers, votes, results), `chaosStore` (ownership, freezes, events), `clockStore` (offset, rtt).
- `matchStore` (#41) holds `phase`, `phaseEndsAt`, `theme`, the players' `constraints`, `buildEndsAt`, `votes`, `myVote`, the `reveal-play` payloads by side and `match-results`, all as the server sent them; the pure rules are in `store/matchState.ts`. room-state hydrates it and keeps reveals, results, constraints and `myVote` only while the phase is unchanged. Its intents (`chooseSide`, `setReady`, `castVote`, `rematch`) only send; `castVote` also remembers `myVote` to lock the buttons, never a tally. `reveal-play` also puts that side's grid in `roomStore`, and `match-started` sets the room's BPM to the theme's. Countdowns compare server timestamps with server time, `Date.now() + offset` (`serverNow()`), passed to every match screen as `now`.
- Use narrow selectors (`useRoomStore(s => s.grids.main.tracks[i].pattern[j])`) so one step change re-renders one cell, not the whole grid.
- Keep stores serializable; put the socket and the Tone.js objects in modules, not in state.

### 6.3 Optimistic updates

For `toggle-step`, `set-note` and `set-track`:
1. Update the store immediately and remember the pending change.
2. Emit the intent.
3. When `step-changed` (or `note-changed`, `track-changed`) arrives, apply the server's value. It may differ (another player edited the same cell, or permission was denied); the server always wins.
4. On `error` for that change, roll back the cell and show a short toast.

BPM, play/stop and everything in matches and chaos are **not** optimistic: wait for the server event.

### 6.4 UI

- Tailwind for styling; Framer Motion for micro-interactions (step toggle, reveal, results). Keep animations under ~300 ms and respect `prefers-reduced-motion`.
- Colors, type, spacing and motion follow [visual-direction.md](visual-direction.md). Use the tokens, never raw hex values in components.
- Each mode is a view in `modes/` that composes shared components. Phase-specific screens of a match live in `modes/MatchView/` (`Lobby`, `Build`, `Reveal`, `Vote`, `Results`).
- Every interactive element must be keyboard-reachable and have an accessible name; grid cells use `aria-pressed`.
- Spectators get the same views in read-only mode: controls are hidden, and the server rejects their edits anyway.
- The visualizer draws on a `<canvas>` in a `requestAnimationFrame` loop reading `Tone.Analyser` directly; it never sets React state per frame.

---

## 7. Audio rules

- **Unlock audio with a gesture.** The "Enter studio" button calls `await Tone.start()` before connecting. Resume the context on `visibilitychange` (iOS) and `pageshow` (back/forward cache): the engine watches its context after `load()` (`audio/audioResume.ts`, #32), re-aligns a playing room through the late-join path of `startAt()` after a resume, and exposes `subscribeAudioState()` / `getAudioState()` / `resume()` so the room page shows "Audio paused. Tap to resume." when iOS wants a gesture; `resume()` runs synchronously inside that click.
- **One `AudioEngine` module** owns `Tone.Transport`, the samplers, the effect chain per track and the analyser. Expose a small API: `load()`, `startAt(localTimeSec, offsetSec)`, `stop()`, `setBpm()`, `setTrack()`, `playReveal(reveal)` (the `reveal-play` payload `{ side, grid, bpm, startAt, loops }`), `exportWav(beat)`.
  - **Built so far (#13, #14, #30, #40)**, in `apps/web/src/audio/` (the only place that imports Tone.js; use the non-deprecated `getTransport()` / `getDraw()`): `unlock()` (`Tone.start()`), `load(onProgress)` (joins a room that is already playing at the right position), `startAt(startAtMs, offsetMs)` (server ms, converted with the plan §8 formula; the offset defaults to the clock store's, read only when a run starts), `stop()`, `setBpm(bpm)`, `setActiveGrid(gridId)`, `subscribeStep(listener)` / `getStep()` for the playhead (emitted from the Draw scheduler, read in React with `useEngineStep()`), `setTrack(trackId, patch)` (#14: volume in dB, mute and effects, clamped to the shared ranges and ramped; the engine also follows the active grid's mix in the store), and `dispose()`. Each track's chain is built once in `load()`: Player → lowpass Filter → Channel → output, with post-fader sends to one shared Reverb and one shared FeedbackDelay (an eighth note, following the BPM). `playReveal(reveal, offsetMs)` (#40) plays a `reveal-play` payload's grid, never the store grid, with that grid's mix and at its BPM, for exactly `loops` loops from `startAt`, through the same start formula as `startAt()` (a late join lands on the right loop and step; a reveal that is over plays nothing). Only steps whose audio time falls inside the reveal sound; the first step past the end stops the Transport from the Draw scheduler and brings back the active grid's mix. A side that starts where the playing one ends, at the same tempo and on its step grid (side B, sent 300 ms before side A ends), joins the running Transport, so nothing is cut. While a reveal is scheduled it owns the Transport: store transport and active-grid mix changes are ignored, and when it ends the engine stays stopped. `subscribeReveal(listener)` / `getReveal()` give `{ side, loop, loops, step }` for the reveal UI (`useEngineReveal()`). `stop()` cancels a reveal. `getAudioEngine()` returns the app's one engine; it also follows `matchStore` outside React (`followMatchReveals`, #41) and plays each new `reveal-play` payload once, side A first, including ones that arrived before `load()` (`onLoaded` / `isLoaded()`). `exportWav({ bpm, grid, loops? })` (#60) renders the given grid with its own mix at its BPM in a separate `OfflineContext` passed to every node (not `Tone.Offline`, which swaps the global context while live audio runs), through the same chain builders as the live graph and a Sequence on the offline Transport: `revealLoops(bpm)` whole loops plus a tail for the effects, encoded as 16-bit 44.1 kHz stereo WAV by `wavEncoder.ts`. It rejects before `load()` and while another export renders.
- **Schedule with the Transport.** Use one `Tone.Sequence` over the 32 steps (`STEPS`). In its callback, read the *current* pattern from the store and trigger samplers at the given `time` argument. Never call `triggerAttack()` without that `time`.
- **Starting in sync** ([plan §6.6](implementation-plan.md#66-synchronized-playback-sequence)):

```ts
const localStartMs = startAt - clock.offset;
Tone.Transport.start(Tone.now() + (localStartMs - Date.now()) / 1000);
```

- **Late joiners** start at the right loop position using the formula in [plan §8](implementation-plan.md#8-clock-synchronization).
- **BPM changes while playing never restart the Transport.** `bpm-changed` carries a new `startAt` on the next bar; the engine keeps playing and schedules the tempo there with `transport.bpm.setValueAtTime(bpm, toneTimeOfBoundary)`. Only a real start (stopped → playing, or a new run) goes through `startAt()`. The decision is the pure `planTransport()` in `audio/transportPlan.ts`.
- **Clock sync** lives in `net/clockSync.ts` (5 sequential pings, lowest RTT kept in `clockStore`, a new round on every connect and every 30 s). Its timers are network timers, not musical timing. A re-sync never restarts playback: the new offset applies to the next start.
- **Samples** live in `apps/web/public/samples/` as short, normalized, mono 44.1 kHz WAV files. Preload them all before showing the studio.
- **Measure drift.** Add a dev-only debug overlay showing offset, RTT and the scheduled vs actual start time. The week 4 target is under 20 ms between devices. Built in #31: `?debug=sync` in dev opens `components/debug/SyncOverlay.tsx`, fed by the engine's read-only `subscribeSyncStats()` / `getSyncStats()` (each start, and its first step measured against the shared grid, with pure helpers in `audio/syncStats.ts`). How to read it and run the two-device test: [development setup §4](development-setup.md#measuring-sync).

---

## 8. Recipes: adding things step by step

### 8.1 Add a new socket event

1. **Plan:** add the event to the right table in [plan §10](implementation-plan.md#10-api-and-socket-event-contract).
2. **Shared:** add the name to `EVENTS`, the Zod schema for the payload (C → S) or the payload type (S → C), and the signature to `ClientToServerEvents` / `ServerToClientEvents`.
3. **Server:** add a handler with `withRoom(...)`; put the permission check and the state change in pure functions; broadcast on the right channel.
4. **Server tests:** unit-test the pure functions; add an integration test that sends the event from a `socket.io-client` and asserts who receives what (and who does **not**).
5. **Client:** add a store action that emits the intent, and wire the server event to a store update in `net/socket.ts`.
6. **UI:** call the store action from the component.
7. **PR:** one PR containing all of the above.

### 8.2 Add a scoring criterion or change a weight

1. Update the table in [plan §7](implementation-plan.md#7-scoring-algorithm).
2. Add or change the pure function in `scoring/criteria/`, and the weight in `scoring/config.ts`.
3. Add tests with hand-made patterns: a pattern that gets full points, one that gets zero, and edge cases.
4. Make sure the results screen shows the new line of the breakdown.

### 8.3 Add a chaos event

1. Add it to the table in [plan §2.3](implementation-plan.md#23-chaos-4-players) and the flow in §6.7.
2. Add a definition in `chaos/events/` with `apply(room, rng, nowMs) → { params, endsAt, broadcasts }` and, if timed, `expire(room, effect, nowMs) → broadcasts`. Both only change the room: the engine bumps `version` once, sends `chaos-event` and the `broadcasts`, and runs `expire` at `endsAt`.
3. Register it in `chaos/events/index.ts`; test it with a seeded `rng`.
4. Add the banner/animation on the client, keyed by event `type`.

### 8.4 Add a theme

Add an entry to `apps/server/src/match/themes.json` with `title`, `bpm` and `constraints` using only constraint kinds defined in `packages/shared/src/model.ts`. The pool is validated on server start with `ThemePoolSchema` from `packages/shared/src/schemas.ts`, so a bad theme fails fast with an error naming it. The pool needs at least 10 themes with unique titles, and each theme must be achievable: no track both required and forbidden, at most one `maxTracks`, and a `maxTracks` no smaller than the number of required tracks. `requireStep` and `forbidTrack` may name `keys`.

### 8.5 Add an environment variable

Add it to the `.env.example`, to [development-setup.md](development-setup.md#3-environment-variables), to the deploy settings, and read it in one config module that validates it with Zod at startup.

---

## 9. Testing

Tests follow [plan §13](implementation-plan.md#13-testing-plan). Vitest everywhere.

| Level | Where | What to cover | Required for |
|---|---|---|---|
| Unit | Next to the code: `foo.ts` → `foo.test.ts` | Scoring criteria, clock math, permission rules, state machine transitions, chaos events, Zod schemas, store reducers | Every PR that adds or changes logic |
| Integration | `apps/server/test/` | Real server on a random port + several `socket.io-client` instances; full Jam edit, full Duel, a Chaos round; convergence; **side A never receives side B's edits before Reveal** | Every PR that changes events, channels or phases |
| Manual | PR description | Two devices in sync, audio on Safari/iOS, UI changes | Audio and UI PRs |

Rules:
- Tests must be deterministic: inject `rng` and a `now()` clock; use Vitest fake timers for phase timers.
- No test may hit the real LLM or a shared database. Use `mongodb-memory-server` or mock the persistence service.
- A bug fix comes with a test that fails before the fix.
- Do not delete or skip a failing test to make CI green. Fix the code or explain in the PR why the test is wrong.

---

## 10. Phase-by-phase build order

Each row is a milestone from [plan §12](implementation-plan.md#12-implementation-phases), broken into PR-sized issues. Create these as issues on the project board at the start of each week.

| Week | Issues (one PR each, roughly) | Done when |
|---|---|---|
| 1 | Monorepo scaffold (pnpm workspaces, TS, ESLint, Prettier, Vitest); CI workflow; `.env.example` files; empty Vercel + Render deploys; `shared` skeleton | `pnpm install && pnpm lint && pnpm typecheck && pnpm test && pnpm build` pass in CI; both empty apps deploy |
| 2 | Audio engine + sample loading; 16-step grid UI; play/stop + BPM locally; track volume/mute/effects | One person can make a beat locally |
| 3 | Express + typed Socket.io bootstrap; `RoomManager`; `POST /api/rooms`, `GET /api/rooms/:code`; `join-room` / `room-state` / roles; `withRoom` + permissions; Zod schemas for all events | Two clients join the same room and see each other |
| 4 | `toggle-step` / `set-track` with optimistic UI; presence + cursors; clock sync + synced transport; persistence + reload restore | Two devices jam on one grid in sync (< 20 ms drift) |
| 5 | Match state machine; side channels + filtered snapshots; theme pool; build timer; reveal playback | A full Duel runs from lobby to reveal |
| 6 | Scoring criteria + tests; vote collector; results screen; judge comment with fallback; match persistence | Scores and votes produce a winner; MVP deployed |
| 7 | Team Battle (2 per side); Chaos engine + events + ownership UI; polish; README; demo rehearsal | [Plan §16](implementation-plan.md#16-definition-of-done) is satisfied |

Jam and Duel are the MVP. If time runs out, cut Chaos first ([plan §12](implementation-plan.md#12-implementation-phases)).

---

## 11. Definition of done for a PR

A PR is ready to merge when all of these are true:

- [ ] It does one thing and is linked to an issue (`Closes #N`).
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm build` pass locally and in CI.
- [ ] New or changed logic has tests; bug fixes have a regression test.
- [ ] The [golden rules](#1-golden-rules) still hold (server-authoritative, validated, no grid leaks, no `setTimeout` timing, no secrets in the client).
- [ ] Docs are updated: plan (behavior/contract), development setup (scripts/env), this guide (new patterns).
- [ ] UI and audio changes include screenshots, a short clip or manual test notes.
- [ ] At least one teammate approved it, and all review threads are resolved.

The full process for branches, commits and reviews is in [git-workflow.md](git-workflow.md).

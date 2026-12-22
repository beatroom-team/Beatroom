# Development Setup

> **Status:** the monorepo scaffold is in place (#3). `apps/web`, `apps/server` and `packages/shared` are still placeholders that later issues fill in. Every command on this page works on a clean clone; if you change one, update this page in the same PR.

## 1. Required tools

| Tool | Version | Notes |
|---|---|---|
| Node.js | 22.12 or newer | Pinned in `.nvmrc` and in `"engines"` in the root `package.json`. Vitest 5 and ESLint 10 need at least 22.12 |
| pnpm | 9 or newer | Enable with `corepack enable`; pin with `"packageManager"` in the root `package.json` |
| Git | 2.40+ | |
| GitHub CLI (`gh`) | Optional | Handy for issues and PRs from the terminal |
| MongoDB | Atlas free cluster, or local MongoDB 7 / Docker | Only the server needs it |
| Browsers | Chrome, Firefox, Safari (desktop and iOS) | Audio behaves differently in each, so test in more than one |

Recommended editor setup: VS Code with ESLint, Prettier, Tailwind CSS IntelliSense and the Markdown Preview Mermaid extension (the plan's diagrams are Mermaid).

## 2. First-time setup

```bash
git clone https://github.com/DinVisel/Beatroom.git
cd Beatroom
corepack enable
pnpm install
cp apps/server/.env.example apps/server/.env
cp apps/web/.env.example apps/web/.env
```

Then fill in the `.env` files (see below). Never commit `.env` files; only the `.env.example` files are tracked.

## 3. Environment variables

### `apps/server/.env`

| Variable | Required | Example | Purpose |
|---|---|---|---|
| `PORT` | No | `3001` | HTTP + Socket.io port |
| `MONGODB_URI` | Yes | `mongodb://localhost:27017/beatroom` | Rooms and matches storage |
| `CLIENT_ORIGIN` | Yes | `http://localhost:5173` | Origins allowed by CORS for REST and sockets: one, or a comma-separated list of exact origins (`https://<app>.vercel.app,http://192.168.1.32:5173`). A trailing slash is removed; a path, query or wildcard stops the server at startup |
| `LLM_API_KEY` | No | *(empty)* | Anthropic API key (console.anthropic.com) for the optional AI judge comment. Leave empty to use the template fallback |

### `apps/web/.env`

| Variable | Required | Example | Purpose |
|---|---|---|---|
| `VITE_SERVER_URL` | Yes | `http://localhost:3001` | Where the client connects for REST and Socket.io |

Rules:
- Any new variable must be added to the matching `.env.example`, to this table, and to the deploy settings ([plan §14](implementation-plan.md#14-deployment)).
- Secrets (`MONGODB_URI` with credentials, `LLM_API_KEY`) exist only on the server. Nothing prefixed `VITE_` may ever contain a secret, because Vite ships it to the browser.

## 4. Running locally

```bash
pnpm dev            # web (http://localhost:5173) + server (http://localhost:3001) together
pnpm dev:web        # only the client
pnpm dev:server     # only the server
```

Rooms are created, looked up and joined on the server (REST and Socket.io at `VITE_SERVER_URL`), so the client needs the server running: use `pnpm dev`, not `pnpm dev:web` alone. To test multiplayer on one machine, open the room URL in two different browsers (or one normal and one private window). To test on your phone, run the web dev server with `--host`, open `http://<your-LAN-IP>:5173`, and set `VITE_SERVER_URL` to `http://<your-LAN-IP>:3001`.

### Measuring sync

Add `?debug=sync` to a room URL in dev (`http://localhost:5173/room/<code>?debug=sync`) to open the sync debug overlay in a corner. It exists only in `pnpm dev`: a production build ships none of its code. **Hide** collapses it; the rest of the panel lets touches through to the grid.

| Row | Meaning |
|---|---|
| Synced, Offset, RTT | The clock store ([plan §8](implementation-plan.md#8-clock-synchronization)): `serverTime ≈ Date.now() + offset`, and the round-trip time of the kept sample. Offset is 0 until the first round finishes |
| Last sync | Time since the last sync round finished (a new round runs every 30 s and on reconnect) |
| BPM | The room's tempo, and the tempo the last run started at |
| startAt | The shared start moment of the last run, server ms |
| Planned | When this device told the Transport to start, as server ms. Equal to `startAt` for an on-time start |
| Late join | Whether this device joined a run already playing, and the loop position (s) it started at |
| Actual | The first step after the start: its scheduled audio time converted to server ms, and its step number |
| Error | Actual minus where that step belongs on the shared grid (`startAt + k · step`), signed; green under the 20 ms target |
| Base / Output latency | The AudioContext's `baseLatency` and `outputLatency`, or n/a where the browser doesn't report them |

"Actual" is computed from the time the audio was scheduled, not heard through a microphone, so it can't see output latency or a device that plays late. The recorded test below is the real proof ([plan §13](implementation-plan.md#13-testing-plan)).

**Two phones and a laptop on the LAN.** Every device, the laptop included, must open the app through the LAN address, because `VITE_SERVER_URL` points there. `CLIENT_ORIGIN` takes a list, so `localhost` can stay next to the LAN address:

1. Find the laptop's LAN IP (macOS: `ipconfig getifaddr en0`; Windows: `ipconfig`; Linux: `hostname -I`). All devices must be on the same Wi-Fi.
2. In `apps/web/.env` set `VITE_SERVER_URL=http://<LAN-IP>:3001`; in `apps/server/.env` set `CLIENT_ORIGIN=http://localhost:5173,http://<LAN-IP>:5173`. Put `localhost` back in `VITE_SERVER_URL` when you're done.
3. Run `pnpm dev:server` and, in a second terminal, `pnpm --filter @beatroom/web dev --host`. Allow incoming connections if the OS firewall asks. `http://<LAN-IP>` is not a secure context (only https and `localhost` are), so APIs such as `crypto.randomUUID()` and `navigator.clipboard` are missing there: app code must not rely on them (#153).
4. Open `http://<LAN-IP>:5173/room/<code>?debug=sync` on every device, join, and press **Enter studio** on each.
5. Program only a kick on steps 1, 5, 9 and 13, press **Play**, and record 20–30 s with a third phone held between the devices. In an audio editor (e.g. Audacity), measure the gap between the devices' kicks.
6. Repeat once with one device joining late while the others play, and once after a BPM change.

Results template for the PR:

| Device | Browser | Offset (ms) | RTT (ms) | Error on screen (ms) | Base / output latency (ms) |
|---|---|---|---|---|---|
| Laptop | | | | | |
| Phone 1 | | | | | |
| Phone 2 | | | | | |

| Run | Kick gap in the recording (ms, max between devices) | Under 20 ms? |
|---|---|---|
| Play together | | |
| Late join | | |
| After a BPM change | | |

## 5. Scripts the scaffold must provide

All scripts run from the repository root and act on every workspace.

| Script | What it does | CI runs it |
|---|---|---|
| `pnpm dev` | Runs web and server in watch mode | No |
| `pnpm build` | Builds `packages/shared`, then `apps/server` and `apps/web` | Yes |
| `pnpm lint` | ESLint on all workspaces | Yes |
| `pnpm format` | Prettier write | No |
| `pnpm format:check` | Prettier check | Yes |
| `pnpm typecheck` | `tsc --noEmit` on all workspaces | Yes |
| `pnpm test` | Vitest unit + integration tests | Yes |
| `pnpm test:watch` | Vitest in watch mode | No |
| `pnpm smoke` | Checks a running server by URL ([§8](#8-smoke-testing-a-deploy)) | No |

`pnpm build` builds `packages/shared` first because the apps depend on it. During development you do not need to build `shared`: `pnpm dev`, `pnpm typecheck`, `pnpm lint` and `pnpm test` read its TypeScript source directly (see [implementation guide §2](implementation-guide.md#2-monorepo-layout-and-dependency-direction)).

**Before you push, run:** `pnpm lint && pnpm typecheck && pnpm test`. CI runs the same commands, and a PR cannot merge while they fail.

## 6. Deploying the web app (Vercel)

`apps/web/vercel.json` holds the build settings and the SPA rewrite that lets `/room/:code` load on refresh. One-time setup in the Vercel dashboard:

1. Import the GitHub repository as a new project.
2. Set **Root Directory** to `apps/web` and keep "Include files outside the root directory" on (the app imports `packages/shared`).
3. Add `VITE_SERVER_URL` for Production and Preview: the Render URL with `https` and no trailing slash, e.g. `https://<service>.onrender.com`. Vite bakes it in at build time, so a change needs a redeploy.
4. Keep the Git integration on: `main` deploys to production, and every PR gets a preview link.

Preview URLs are not in the server's `CLIENT_ORIGIN`, so a preview shows the UI but cannot create or join rooms on the production server unless you add that exact preview origin. This is intentional: CORS with credentials must never use a wildcard.

## 7. Deploying the server (Render)

Create a Web Service from the GitHub repository with the settings below. Dashboard labels may differ slightly: these are the settings, not click paths.

| Setting | Value |
|---|---|
| Branch | `main` |
| Root Directory | *(empty: the repository root)* |
| Build Command | `corepack enable && pnpm install --frozen-lockfile && pnpm --filter @beatroom/server... build` |
| Start Command | `pnpm --filter @beatroom/server start` |
| Health Check Path | `/api/health` |
| Node version | From `.nvmrc`, or set `NODE_VERSION` |

The three dots in `@beatroom/server...` also build `packages/shared`, first; the server needs its `dist` in production.

| Variable | Value |
|---|---|
| `MONGODB_URI` | The Atlas SRV string. Atlas **Network Access** must allow Render, e.g. `0.0.0.0/0` on the free tier |
| `CLIENT_ORIGIN` | The Vercel production origin, e.g. `https://<app>.vercel.app`, optionally more, separated by commas |
| `LLM_API_KEY` | Optional |

Render sets `PORT` and `RENDER_EXTERNAL_URL`; do not set them. Do not set `NODE_ENV=production` either: the install would skip TypeScript and the build would fail.

After a deploy the log shows "Listening on port" and "Connected to MongoDB". `/api/health` answers 200 even without the database, so Render does not restart a server that still works; its `db` field tells you the state. The free tier sleeps after about 15 minutes idle and takes up to a minute to wake. From 09:00 to 02:00 Istanbul time the server pings itself every 10 minutes to stay awake (the log shows "Keep-awake pings on"), which uses about 530 to 560 of the workspace's 750 free hours a month: **don't run another always-on free service in the same workspace**, or all of them can be suspended until the next month ([plan §15](implementation-plan.md#15-risks-and-mitigations), #168).

## 8. Smoke-testing a deploy

### Server checks

From any clone with `pnpm install` done (no `.env` needed):

```bash
pnpm smoke --server https://<service>.onrender.com --origin https://<app>.vercel.app
```

`SMOKE_SERVER_URL` and `SMOKE_WEB_ORIGIN` work in place of the flags. It prints one line per check and exits with 1 if any failed. Each run creates one empty Jam room, which is saved in the database.

| Check | If it fails |
|---|---|
| `health` (waits up to 70 s for a sleeping server) | Timeout or HTTP error: the server is asleep or crashed, read the Render log. `db disconnected`: wrong `MONGODB_URI`, or Atlas Network Access blocks Render. The other checks are skipped |
| `cors: web origin allowed` | `CLIENT_ORIGIN` must contain the exact Vercel origin |
| `cors: other origins refused` | The server or a proxy in front of it allows any origin |
| `create room`, `look up room` | Read the Render log |
| `socket join` | The host blocks WebSockets, or the join failed: read the Render log. Not a CORS problem: only browsers enforce CORS, and only on Socket.io's polling requests, which use the same list as the CORS checks |
| `recent matches` | Read the Render log |

### Device checklist

Run this by hand on the live URL, and note the devices and browsers used.

1. **Jam on two devices** (laptop and phone, different networks are fine)
   - [ ] Create a room and open the share link or QR code on the phone
   - [ ] Press **Enter studio** on both
   - [ ] Toggle steps on each device; they show on the other within ~100 ms
   - [ ] Play together, then change the BPM
   - [ ] Reload one device; the room restores
2. **Full Face-Off** (two players and at least one phone spectator)
   - [ ] Lobby, then the theme draw
   - [ ] Build: the opponent's grid is hidden
   - [ ] Reveal plays both beats in sync on every device
   - [ ] Spectators vote
   - [ ] Results show the score breakdown and the judge comment
   - [ ] `/api/matches/recent` on the server lists the match

| Device | Browser | Flow | Result | Notes |
|---|---|---|---|---|
| | | Jam | | |
| | | Face-Off, player | | |
| | | Face-Off, spectator | | |

## 9. Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| No sound at all | Browsers block audio until a user gesture | Click **Enter studio**, which calls `Tone.start()` |
| Silent on iPhone | iOS ringer/silent switch, or AudioContext suspended after the tab was hidden | Turn the silent switch off: it still mutes Web Audio. The app resumes the context on `visibilitychange` and `pageshow`; if iOS refuses without a gesture, an "Audio paused. Tap to resume." banner appears and one tap fixes it |
| Silent in Safari after switching tabs or apps | Safari suspended the AudioContext while the page was hidden | The app resumes it when the tab is visible again and re-joins the room's loop position; if the "Tap to resume" banner appears, tap it. `?debug=sync` shows the context state |
| Socket connects then drops immediately | `CLIENT_ORIGIN` does not match the page origin | Make `CLIENT_ORIGIN` match exactly, including the port |
| CORS error in the browser console on the deployed site | The page's origin is not in the server's `CLIENT_ORIGIN` | Add the exact origin from the address bar: `https`, not `http`, and the right subdomain. A trailing slash is fine, a path is not. Preview URLs are not allowed by default (§6) |
| Health shows `db: "disconnected"` | Wrong `MONGODB_URI`, or Atlas blocks the server | Check the URI in the host's settings and Atlas Network Access, then restart the server: it only tries the first connection at startup |
| Two devices play out of sync | Clock sync has not finished, or a device is throttling the tab | Check the measured offset in the debug overlay; keep both tabs in the foreground |
| `pnpm install` uses the wrong pnpm | Corepack not enabled | `corepack enable`, then reinstall |

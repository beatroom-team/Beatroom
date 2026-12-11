# AGENTS.md

Instructions for AI coding agents (Claude Code, Codex, Copilot, Cursor and others) working in this repository. Humans supervising agents should read this too.

Beatroom is a real-time collaborative and competitive beat-making web app: React + Vite + TypeScript + Tone.js on the client, Node.js + Express + Socket.io + MongoDB on the server, in a pnpm monorepo. Audio is generated locally in each browser; the server only carries state.

## 1. Read before you write

Read these before changing code, in this order:

1. [docs/implementation-plan.md](docs/implementation-plan.md): the source of truth for modes, architecture, event contract (§10), data model (§9), scoring (§7), clock sync (§8) and project structure (§11).
2. [docs/implementation-guide.md](docs/implementation-guide.md): conventions and patterns. The **golden rules** in §1 are non-negotiable.
3. [docs/git-workflow.md](docs/git-workflow.md): branches, commits, PRs.
4. [docs/development-setup.md](docs/development-setup.md): commands and environment variables.

If the task conflicts with the plan, **stop and ask** instead of silently diverging. If the task changes behavior described in the plan, update the plan in the same change.

## 2. Repository map

```
apps/web/          React client (audio/, net/, store/, components/, modes/, visualizer/, pages/)
apps/server/       Node server (rooms/, handlers/, clock/, match/, scoring/, chaos/, db/, routes/)
packages/shared/   Events, Zod schemas, types, constants, pure helpers (no Node, DOM or Tone.js)
docs/              Plan and guides
```

`apps/web` and `apps/server` import only from `@beatroom/shared`, never from each other.

> The monorepo scaffold exists, but most application code does not yet. If a command below fails, report the real output instead of inventing workarounds.

## 3. Commands

```bash
pnpm install
pnpm dev                 # web + server
pnpm lint
pnpm typecheck
pnpm test                # Vitest
pnpm build
```

**Before you say a task is done, run** `pnpm lint && pnpm typecheck && pnpm test && pnpm build` and report the real result. If anything fails, say so and show the output. Never claim tests pass without running them.

## 4. Hard rules

You must:

- **Keep the server authoritative.** Clients send intents; the server validates with Zod (schemas from `packages/shared`), checks permissions, applies, bumps `version`, and broadcasts.
- **Follow the handler pipeline** in [implementation guide §5.2](docs/implementation-guide.md#52-the-handler-pipeline): parse → find room/user → permission check (pure function) → apply (pure function) → broadcast on the right channel → mark dirty.
- **Use `EVENTS` constants and the shared typed Socket.io interfaces.** Never type event names as string literals in app code.
- **Schedule audio only with `Tone.Transport` / `Tone.Sequence`**, passing the callback's `time` argument. Never use `setTimeout` or `setInterval` for musical timing.
- **Use server timestamps (ms)** for anything shared across machines (`startAt`, `endsAt`).
- **Write tests** for every new or changed piece of logic, next to the code (`foo.ts` → `foo.test.ts`). Bug fixes start with a failing test. Inject `rng` and `now()` so tests are deterministic.
- **Update docs** in the same change when events, payloads, rules, scripts or env vars change.
- **Keep changes small and on-task.** One issue, one branch, one PR, ideally under ~400 changed lines.

You must not:

- Send the opponent's grid to a client before the Reveal phase, or emit raw `LiveRoom` objects. Use the per-user snapshot builder and side channels.
- Put permission checks only in the client.
- Compute or change scores on the client, or let the LLM judge comment influence a score.
- Put secrets in `apps/web`, in `VITE_*` variables, in tests, in logs or in git. Never create or commit `.env` files; edit `.env.example` instead.
- Add a dependency without saying why in the PR description. Prefer what the plan already uses (Tone.js, Zustand, Zod, Socket.io, Mongoose, Tailwind, Framer Motion, Vitest).
- Delete, skip or weaken tests to make CI pass.
- Reformat or refactor unrelated files.
- Change the event contract, scoring weights, phase timings or mode rules unless the task asks for it.
- Use `any`, disable ESLint rules, or add `@ts-ignore` to silence errors.

## 5. Git rules for agents

Follow [docs/git-workflow.md](docs/git-workflow.md). In short:

- **Never commit or push to `main`.** Create a branch from an up-to-date `main`: `<type>/<issue>-<short-desc>`, e.g. `feat/12-toggle-step`.
- **Only commit, push or open a PR when the human asks you to.**
- **Commit messages use Conventional Commits:** `type(scope): imperative summary`, with scopes such as `web`, `audio`, `ui`, `server`, `rooms`, `match`, `scoring`, `chaos`, `clock`, `db`, `shared`, `ci`, `deps`, `docs`. Add `Refs #N` in the footer and keep your `Co-Authored-By:` trailer.
- **PRs** target `main`, use the [PR template](.github/pull_request_template.md), have a Conventional Commits title, include `Closes #N`, list what you ran and its real output, and tick the AI-agent box.
- **Never merge a PR**, enable auto-merge, force-push to a shared branch, rewrite `main` history, or change repository settings, branch protection or secrets. Use `--force-with-lease` only on your own branch.
- Do not close, relabel or reassign issues unless asked.

## 6. How to approach a task

1. Find the issue and the plan sections it touches. Restate the acceptance criteria.
2. Look at the existing code in the target folders and follow its patterns.
3. For contract changes, follow [recipe §8.1](docs/implementation-guide.md#81-add-a-new-socket-event) in order: plan → shared → server + tests → client → UI.
4. Write the pure logic and its tests first, then the I/O wrappers.
5. Run the full check command. Fix what fails.
6. Summarize for the human: what changed, which files, what you ran and the results, what you could not verify (for example audio sync on real devices, or Safari), and any open questions.

## 7. Things agents cannot verify alone

Say so explicitly instead of claiming success:

- That two devices play in sync, or that audio sounds right.
- Behavior on Safari / iOS.
- Visual design against [docs/visual-direction.md](docs/visual-direction.md) (there are no Figma screens).
- Deploys on Vercel / Render.

Ask the human to test these, and list the manual steps in the PR.

# Contributing to Beatroom

Thanks for helping build Beatroom. This page is the short version; the details are in [docs/](docs/README.md). AI coding agents must also follow [AGENTS.md](AGENTS.md).

## 1. Get set up

Follow [docs/development-setup.md](docs/development-setup.md): Node 22.12+, `corepack enable`, `pnpm install`, copy the `.env.example` files, then `pnpm dev`.

## 2. Know the rules

- **What we build:** [docs/implementation-plan.md](docs/implementation-plan.md). Do not change modes, events, scoring or timings without updating the plan in the same PR.
- **How we write code:** [docs/implementation-guide.md](docs/implementation-guide.md). Read the [golden rules](docs/implementation-guide.md#1-golden-rules) at least once:
  1. The server is the source of truth and validates every payload with the shared Zod schemas.
  2. Permissions are checked on the server only.
  3. The opponent's grid is never sent before Reveal.
  4. Musical timing uses `Tone.Transport`, never `setTimeout`.
  5. Shared times are server timestamps.
  6. Scores are computed only on the server, deterministically.
  7. Secrets stay on the server.

## 3. The workflow in 8 steps

Full details: [docs/git-workflow.md](docs/git-workflow.md).

1. **Pick or create an issue** on the [project board](https://github.com/users/DinVisel/projects/2). Assign yourself and move it to **In Progress**. One issue should be about one day of work.
2. **Branch from `main`:** `git switch main && git pull --ff-only && git switch -c feat/12-short-desc`.
   Prefixes: `feat/`, `fix/`, `refactor/`, `test/`, `docs/`, `chore/`, `perf/`.
3. **Code and test.** Follow the patterns in the implementation guide. New logic gets unit tests; bug fixes get a regression test.
4. **Commit with Conventional Commits:** `feat(rooms): validate toggle-step permissions`, with `Refs #12` in the footer.
5. **Check locally:** `pnpm lint && pnpm typecheck && pnpm test && pnpm build`.
6. **Rebase and push:** `git fetch origin && git rebase origin/main && git push -u origin HEAD`.
7. **Open a PR** to `main` with the template filled in, a Conventional Commits title and `Closes #12`. Move the issue to **In Review** and request a reviewer.
8. **Address review, then squash merge** once CI is green, there is 1 approval and all threads are resolved. Delete the branch.

## 4. Reviews

- Review within one working day.
- Prefix comments with `blocking:`, `suggestion:`, `question:` or `nit:`.
- For audio, sync or UI changes, run the branch (or open the Vercel preview), don't just read the diff.

## 5. Using AI coding agents

Agents are welcome. The human who starts the agent is responsible for its output:

- Point the agent at [AGENTS.md](AGENTS.md); Claude Code loads it automatically through [CLAUDE.md](CLAUDE.md).
- Review every line the agent writes before opening or approving a PR.
- Keep the agent's `Co-Authored-By:` trailer and tick the AI-agent box in the PR template.
- Agents never merge PRs or push to `main`.

## 6. Questions

Open an issue labeled `question`, or ask the team. If the plan is unclear or wrong, fix the plan in a `docs/` PR so the answer is written down.

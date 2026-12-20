# Git Workflow

How work moves from an idea to `main`: issues, the project board, branches, commits, pull requests, reviews and merging. Humans and coding agents follow the same process.

```mermaid
flowchart LR
    I["Issue on the board"] --> B["Branch from main"]
    B --> C["Small commits"]
    C --> P["Pull request (Closes #N)"]
    P --> CI{"CI green?"}
    CI -- "No" --> C
    CI -- "Yes" --> R{"Review approved?"}
    R -- "Changes requested" --> C
    R -- "Yes" --> M["Squash merge to main"]
    M --> D["Auto deploy + issue closes + card moves to Done"]
```

---

## 1. Issues and the project board

All work is tracked as GitHub issues on the [Beatroom project board](https://github.com/users/DinVisel/projects/2).

### 1.1 Board columns (Status field)

| Status | Meaning | Who moves it |
|---|---|---|
| **Backlog** | Idea or later work, not planned for this week | Anyone |
| **Todo** | Planned for the current week, ready to start | Weekly planning |
| **In Progress** | Someone is assigned and has a branch | The assignee, when they start |
| **In Review** | A PR is open | The assignee, when they open the PR |
| **Done** | The PR merged and the issue closed | Automatic on merge |

Turn on the board's built-in workflows: *Item added → Todo*, *Pull request merged → Done*, *Item closed → Done*.

### 1.2 Writing an issue

- **Title:** imperative and specific: "Add toggle-step handler with permission checks", not "grid stuff".
- **Body:** what and why, a link to the plan section, and acceptance criteria as a checklist.
- **Labels:** one area (`area:web`, `area:server`, `area:shared`, `area:audio`, `area:ui`, `area:infra`, `area:docs`), one type (`type:feature`, `type:bug`, `type:chore`, `type:docs`), and the priority from the plan (`P0`, `P1`, `P2`).
- **Milestone:** the week (`Week 1` ... `Week 7`).
- **Size:** an issue should fit in **one PR of at most ~1 day of work**. If it doesn't, split it.
- **Assignee:** exactly one person (or the person supervising an agent).

Example:

```markdown
Implement `toggle-step` end to end for Jam mode (plan §6.3, §10.2).

- [ ] Zod schema + event types in shared
- [ ] Server handler: validate, check membership, apply, version++, broadcast to room channel
- [ ] Client: optimistic toggle, reconcile on step-changed, roll back on error
- [ ] Integration test: two clients converge after simultaneous edits
```

---

## 2. Branches

- `main` is always deployable. **Nobody pushes to `main` directly**, including admins and agents. Everything goes through a PR.
- Create one short-lived branch per issue, from an up-to-date `main`:

```bash
git switch main
git pull --ff-only
git switch -c feat/12-toggle-step
```

- **Naming:** `<type>/<issue-number>-<short-kebab-description>`

| Prefix | Use for |
|---|---|
| `feat/` | New user-facing behavior |
| `fix/` | Bug fixes |
| `refactor/` | Code changes with no behavior change |
| `test/` | Only adding or fixing tests |
| `docs/` | Only documentation |
| `chore/` | Tooling, dependencies, config, CI |
| `perf/` | Performance improvements |

Examples: `feat/12-toggle-step`, `fix/31-safari-audio-resume`, `chore/3-ci-workflow`.

- Keep branches alive **1–2 days at most**. Long branches cause painful conflicts with the other two people.
- Stay current by rebasing on `main` (not merging `main` in) while the branch is only yours:

```bash
git fetch origin
git rebase origin/main
git push --force-with-lease
```

Never use plain `--force`; always use `--force-with-lease`. Never rebase a branch someone else is also pushing to.

---

## 3. Commits

### 3.1 Conventional Commits

Every commit message follows [Conventional Commits](https://www.conventionalcommits.org/):

```
<type>(<scope>): <summary in imperative mood, lowercase, no period, max 72 chars>

<optional body: what and why, wrapped at 72 chars>

<optional footer: Refs #12, BREAKING CHANGE: ..., Co-Authored-By: ...>
```

**Types:** `feat`, `fix`, `refactor`, `test`, `docs`, `chore`, `perf`, `style` (formatting only), `ci`, `build`.

**Scopes** (use the area being changed):

| Scope | Area |
|---|---|
| `web` | `apps/web` in general |
| `audio` | `apps/web/src/audio` |
| `ui` | Components, modes, styling |
| `server` | `apps/server` in general |
| `rooms`, `match`, `scoring`, `chaos`, `clock`, `db` | The matching server folder |
| `shared` | `packages/shared` (events, schemas, types) |
| `ci`, `deps`, `docs` | Tooling, dependencies, documentation |

**Good:**

```
feat(shared): add toggle-step schema and event types
feat(rooms): validate toggle-step permissions per phase and side
fix(audio): resume AudioContext when the tab becomes visible
test(scoring): cover syncopation edge cases at 20% and 50%
docs(plan): document the forfeit rule after 30 s disconnect
```

**Bad:** `update`, `fix stuff`, `WIP`, `Added the grid and fixed bugs and refactored store`.

### 3.2 Commit hygiene

- **One logical change per commit.** Do not mix a refactor with a feature, or formatting with logic.
- **Each commit should build and pass tests**, so `git bisect` works.
- Commit often locally; tidy up before opening the PR if the history is messy. (We squash on merge, so the PR title is what lands on `main`, but clean commits make review easier.)
- **Breaking contract changes** (socket event or payload changes) add a `BREAKING CHANGE:` footer explaining the migration.
- Reference the issue in the footer: `Refs #12`. Use `Closes #12` in the **PR description**, not in every commit.
- **Never commit:** `.env` files, API keys, database URIs with credentials, `node_modules`, build output, large audio files other than the samples in `public/samples/`, or personal editor settings.
- AI-assisted commits keep the agent's `Co-Authored-By:` trailer so the history shows where agents helped.

---

## 4. Pull requests

### 4.1 Opening a PR

1. Run the checks locally: `pnpm lint && pnpm typecheck && pnpm test && pnpm build`.
2. Rebase on `origin/main` and push the branch.
3. Open the PR against `main`. The [PR template](../.github/pull_request_template.md) fills in the sections:

```bash
gh pr create --base main --fill
```

4. **Title:** same format as a commit, since it becomes the squash commit on `main`: `feat(rooms): toggle-step with permission checks`.
5. **Description:** what changed and why, `Closes #N`, how you tested it, screenshots or a short clip for UI/audio, and anything risky.
6. Add the PR to the project board and move the issue to **In Review**.
7. Request a review from the teammate who owns the area (see the roles in [plan §12](implementation-plan.md#12-implementation-phases)).
8. Open it as a **Draft PR** if you want early feedback; mark it ready when the checklist is done.

### 4.2 Size

- Aim for **under ~400 changed lines** (excluding lockfiles and generated code). Bigger PRs get worse reviews.
- If a feature is big, land it in steps behind the scenes: shared types → server handler + tests → client wiring → UI.

### 4.3 CI (required checks)

The CI workflow ([`.github/workflows/ci.yml`](../.github/workflows/ci.yml)) runs on every PR and every push to `main`. It caches the pnpm store and needs no secrets:

1. `pnpm install --frozen-lockfile`
2. `pnpm format:check`
3. `pnpm lint`
4. `pnpm typecheck`
5. `pnpm test`
6. `pnpm build`

A PR cannot merge while any of these fail. Vercel also posts a **preview deployment** link on each PR; use it to test UI changes on a phone.

### 4.4 Reviewing

Reviewers check, in this order:

1. **Correctness against the plan:** does it match the event contract, phases and rules?
2. **The golden rules** in the [implementation guide](implementation-guide.md#1-golden-rules): server validation, permissions on the server, no grid leaks, no `setTimeout` timing, no secrets in the client.
3. **Tests:** is the new logic tested, including the "must not happen" cases?
4. **Docs:** are the plan and guides updated if behavior or setup changed?
5. **Readability:** naming, size of functions, folder placement.

Review etiquette:
- Respond to review requests within **one working day**.
- Prefix comments so the author knows what is required: **`blocking:`** must change, **`suggestion:`** optional, **`question:`** needs an answer, **`nit:`** tiny, optional.
- Approve when only nits remain.
- The author resolves a thread only after addressing it; the reviewer can reopen it.
- Pull the branch and run it for audio, sync or UI changes. Reading the diff is not enough to check that something sounds right.

### 4.5 Merging

- **Squash and merge only.** Enable it as the only merge method in the repo settings. The PR title becomes the commit on `main`.
- Merge requires: green CI, **at least 1 approval**, all threads resolved, and the branch up to date with `main`.
- The **author** merges their own PR after approval (so they can watch the deploy), unless they ask the reviewer to.
- Delete the branch after merging (turn on *Automatically delete head branches*).
- **Agents never merge PRs.** A human always presses the merge button.

### 4.6 After merging

- The issue closes automatically via `Closes #N`, and the card moves to **Done**.
- `main` auto-deploys (Vercel for web, Render/Railway for server). Check the deploy finished and smoke-test the live URL for user-facing changes.
- If `main` breaks, **revert first, then fix**: `gh pr create` from a `git revert` of the squash commit is faster and safer than a rushed fix.

---

## 5. Recommended repository settings

Apply these on GitHub once the CI workflow exists (Settings → Rules → Rulesets, or Branch protection for `main`):

- Require a pull request before merging, with **1 approval**, and dismiss stale approvals on new commits.
- Require status checks to pass (the CI job) and branches to be up to date.
- Require conversation resolution before merging.
- Block force pushes and deletion of `main`.
- Allow **squash merging** only; auto-delete head branches.

Note: on a private repository under a free personal account, GitHub may not enforce some of these rules. If so, the team follows them by agreement, and CI still reports failures on every PR.

---

## 6. Releases and the demo

- Tag milestone states on `main` with annotated tags: `v0.1.0-week2`, ..., `v1.0.0` for the final demo.

```bash
git switch main && git pull --ff-only
git tag -a v1.0.0 -m "Final demo build"
git push origin v1.0.0
```

  For the Week 6 MVP: `git tag -a v0.6.0-week6 -m "Week 6 MVP deploy"`, then `git push origin v0.6.0-week6`.

- Freeze `main` the day before the demo: only `fix:` PRs merge after the freeze.

---

## 7. Quick reference

```bash
# start work on issue 12
git switch main && git pull --ff-only
git switch -c feat/12-toggle-step

# commit
git add -p
git commit -m "feat(rooms): validate toggle-step permissions" -m "Refs #12"

# update with main
git fetch origin && git rebase origin/main

# check and open the PR
pnpm lint && pnpm typecheck && pnpm test && pnpm build
git push -u origin feat/12-toggle-step
gh pr create --base main --fill

# after approval: squash merge and delete the branch
gh pr merge --squash --delete-branch
```

# Beatroom Documentation

Start here. Read the documents in this order the first time:

| # | Document | What it covers | Read it when |
|---|---|---|---|
| 1 | [Implementation plan](implementation-plan.md) | Product goal, game modes, architecture, data flow, event contract, data model, scoring, clock sync, phases | Before anything else. This is the source of truth for *what* we build. |
| 2 | [Development setup](development-setup.md) | Tools, install, environment variables, running the apps, useful scripts | Before you write your first line of code |
| 3 | [Implementation guide](implementation-guide.md) | *How* to write the code: monorepo layout, conventions, patterns per layer, step-by-step recipes, testing, phase checklist | Before every new feature |
| 4 | [Git workflow](git-workflow.md) | Issues, the project board, branches, commits, pull requests, reviews, merging, releases | Before every branch, commit and PR |
| 5 | [Contributing](../CONTRIBUTING.md) | Short checklist version of 2–4 for humans | Every day |
| 6 | [Agents](../AGENTS.md) | Rules for AI coding agents working in this repo | If you are an agent, or you supervise one |

## Where things live

- **Product decisions** (modes, rules, scoring weights, event names): [implementation-plan.md](implementation-plan.md). Change the plan in the same PR that changes the behavior.
- **Code conventions and patterns:** [implementation-guide.md](implementation-guide.md).
- **Process** (branches, commits, PRs): [git-workflow.md](git-workflow.md).
- **Task tracking:** the repository's [GitHub issues](https://github.com/beatroom-team/Beatroom/issues), plus an organization Projects board if the team adds one.

## Keeping the docs alive

Docs are part of the code. A PR that changes a socket event, a payload, a scoring rule, a script or an environment variable must update the matching document in the same PR. Reviewers should reject PRs that leave the docs out of date.

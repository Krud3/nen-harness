# <Project>

<One or two lines: what the project is and who uses it.> Wiki (system map, domain rules and decisions): `docs/wiki/index.md`.

## Structure

- `<folder>/`: <what lives there, only what the names don't say>

## Commands

```bash
scripts/check.sh   # what CI runs: lint, typecheck, build and the full test suite
<install, dev server, the tests of one part>
<With local services: scripts/dev/up.sh, scripts/dev/test.sh [scope] and scripts/dev/clean.sh [--all].>
```

<With local services: whether test runs from different worktrees can run side by side.>

After a fresh clone, run `git config core.hooksPath .githooks` once, so the gitleaks pre-commit hook runs. <With Claude Code plugins the project turns on: and `claude plugin install <plugin> --scope project` for each one the machine doesn't have. In a repo whose instructions are in `AGENTS.md`, this sentence goes in `CLAUDE.md`, below the import.>

## How work is done

- Backlog: <the tracker, its project and its divisions, or none. When an item has an ID, it goes in the branch, the commits' `Refs:` footer and the pull request.>
- Knowledge and decisions: `docs/wiki/index.md` and `docs/wiki/decisions.md`. Code and tests are the exact truth of behavior; update `docs/wiki/` in the same pull request whenever a change alters the map, domain rules or lasting decisions.
- Work method: pick the ceremony the task calls for — a direct prompt with a failing test for small fixes, a pair or interview skill when exploring, or an orchestrated plan for larger parallel changes.
- Every change is made in its own worktree under `.claude/worktrees/`, on a branch from its base, passes `scripts/check.sh`, and reaches the base through a pull request whose CI passes.

# <Project>

<One or two lines: what the project is and who uses it.> Vision, decisions and roadmap: `openspec/context/vision.md`.

## Structure

- `<folder>/`: <what lives there, only what the names don't say>

## Commands

```bash
scripts/check.sh   # what CI runs: lint, typecheck, build and the full test suite
<install, dev server, the tests of one part>
<With local services: scripts/dev/up.sh, scripts/dev/test.sh [scope] and scripts/dev/clean.sh [--all].>
```

<With local services: whether test runs from different worktrees can run side by side.>

After a fresh clone, run `git config core.hooksPath .githooks` once, so the gitleaks pre-commit hook runs. <With plugins the project turns on: and `claude plugin install <plugin> --scope project` for each one the machine doesn't have.>

## How work is done

- Backlog: OpenSpec is the backlog. <Or: the tracker, its project and its divisions. One item is one OpenSpec change, and its ID goes in the proposal, the branch, the commits and the pull request.>
- Decisions: `openspec/context/vision.md`. A single change's decisions stay in its `design.md`.
- Every change goes through OpenSpec, in a worktree under `.claude/worktrees/`, and reaches its base branch through a pull request: the default branch, unless the proposal names another in a `Base:` line.
- Only changes that add or change no behavior the specs describe skip OpenSpec: fixes to tests, reverts, docs, CI and tooling config, and dependency updates that need no code change. Each still gets its own worktree and branch from the base, passes `scripts/check.sh`, and reaches the base through a pull request whose CI passes. A bug fix changes behavior, so it goes through OpenSpec.

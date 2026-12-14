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

After a fresh clone, run `git config core.hooksPath .githooks` once, so the gitleaks pre-commit hook runs. <With Claude Code plugins the project turns on: and `claude plugin install <plugin> --scope project` for each one the machine doesn't have. In a repo whose instructions are in `AGENTS.md`, this sentence goes in `CLAUDE.md`, below the import.>

## How work is done

- Backlog: OpenSpec is the backlog. <Or: the tracker, its project and its divisions. One item is one OpenSpec change, and its ID goes in the proposal, the branch, the commits and the pull request.>
- Decisions: `openspec/context/vision.md`. A single change's decisions stay in its `design.md`.
- Changes go through OpenSpec, with the ceremony the stakes call for. A bug fix is a change like any other: its delta modifies the requirement, with a scenario for the bug. A change to no behavior the specs describe, such as a refactor, CI, tooling or docs, can set `skip_specs: true` in its `.openspec.yaml` and have no specs. A fix too small to need agreement, such as a typo, can skip OpenSpec: the developer decides.
- Every change, in OpenSpec or not, is made in its own worktree under `.claude/worktrees/`, on a branch from its base, passes `scripts/check.sh`, and reaches the base through a pull request whose CI passes. The base is the default branch, unless the proposal names another in a `Base:` line.

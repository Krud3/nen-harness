---
name: kit
description: Set up a repository with the owner's per-repo kit, or bring an existing one up to it - CLAUDE.md, .gitignore, project settings, scripts/check.sh and its CI workflow, a gitleaks pre-commit hook, and OpenSpec. Use when starting a new project, or when the owner asks to apply the kit to a repo.
argument-hint: "[repo]"
allowed-tools: Bash(bun "${CLAUDE_SKILL_DIR}/kit.ts" *)
---

# Per-repo kit

The kit sets up a repo the way the owner works. Its decisions and their reasons are in the nen-harness README, under "Settled in phase 4". It never overwrites what a repo has: the project's settings are merged, every other file is created only when it's missing, and everything that needs judgment is shown to the owner before it's written.

Work in a worktree of the target repo, as the git rules say, so the kit reaches its default branch through a pull request. A brand-new repo with no commits can take the kit as its first commit.

## 1. See what's missing

Run the dry run from the repo, and tell the owner what it found in plain words:

```bash
bun "${CLAUDE_SKILL_DIR}/kit.ts" $ARGUMENTS
```

It lists what it would add, what's already in place, and what's left for you and the owner.

## 2. Ask what needs judgment

One question at a time, each with a recommendation:

- **Stack.** The commands CI runs, in order: lint, typecheck, build and the full test suite, for every part of the project. What `check.yml` has to set up before them, such as Bun or Python. How many workers the test runner may use.
- **Backlog.** OpenSpec, or a tracker (GitHub issues, Jira, Azure Boards) with its project and divisions.
- **Language.** The project's language, for `CLAUDE.md`, the decision log and OpenSpec's artifacts.
- **Who shares the repo.** A repo shared with a team or CI keeps OpenSpec's skills in the repo.

## 3. Write

With the owner's OK:

```bash
bun "${CLAUDE_SKILL_DIR}/kit.ts" --write $ARGUMENTS
```

The sandbox protects `.claude/settings.json`. If the output says a write was blocked, run the same command again outside the sandbox.

## 4. Fill in with the owner

Show each diff before writing it.

- **`scripts/check.sh`:** replace its "no steps yet" lines with one `step "Name" command args` line per command CI runs, in order. Keep the lock at the top. Run it once.
- **`.github/workflows/check.yml`:** add the stack's setup steps before the `scripts/check.sh` step. If the repo's CI already writes its steps inline, propose moving them into `scripts/check.sh`, as a change in that repo.
- **`CLAUDE.md`:** start from `${CLAUDE_SKILL_DIR}/templates/CLAUDE.template.md`. Write it in the project's language, under 200 lines, with only what Claude can't work out from the code. On an existing file, add only the missing parts: the Backlog and Decisions lines, `scripts/check.sh` under Commands, and the `core.hooksPath` step after a fresh clone.
- **OpenSpec:** if it isn't set up:
  - If the dry run reported leftovers from OpenSpec before 1.0, show the owner each file and block it names, since init removes them without asking. Run init only with the owner's OK.
  - Run `openspec init --tools claude`. Add `--scope project` for a shared repo, and `--language "<language>"` for a project that isn't in English: it writes the language lines into the `context`. On the machine scope, init writes the skills to `~/.agents/skills/` and `~/.claude/skills/`, outside the repo, so run it outside the sandbox.
  - Point the `context` in `openspec/config.yaml` at `openspec/context/vision.md` with a line of text, under any language lines, and start that file from `${CLAUDE_SKILL_DIR}/templates/vision.template.md`, in the project's language. Leave `schema: spec-driven` until the owner's schema ships.
- **Default branch:** if the repo has no remote yet, skip this: the git rules run the check before the first push. Otherwise run `gh ruleset check --default`. If nothing protects it, draft the steps for the owner: a ruleset with no deletion, no force push, a pull request with 0 approvals, and `Check`, the job in `check.yml`, as a required status check. Don't change the setting yourself.

## 5. Finish

Run the dry run again: it should have nothing left to add. Run `scripts/check.sh`. If gitleaks isn't installed, point the owner to https://github.com/Krud3/nen-harness#gitleaks. Then commit by explicit path, and open the pull request if the repo has a remote.

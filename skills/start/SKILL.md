---
name: start
description: Starts any change in a worktree on a new branch from its base and loads the relevant docs/wiki/ context so you can work with any method (direct prompt, pair programming skills like hola-ai, design interviews like grill-me, prototypes, or /nen:plan). Use whenever the user asks to start a new feature, fix, refactor, or change in a worktree, or invokes /nen:start. Don't use to set up a repo (/nen:kit), close a change (/nen:finish), or run an orchestrated change (/nen:orchestrate).
argument-hint: "<name> [--base <branch>] [--backlog <id>]"
allowed-tools:
  - Bash(bun "${CLAUDE_PLUGIN_ROOT}/lib/worktree.ts" *)
---

# Start a change

Set up an isolated worktree from the change's base branch, load only the wiki context and project rules relevant to the work, and hand control back so the owner can build with whatever method fits the task.

## The tool you're in

This hatsu runs in Claude Code and in Antigravity's CLI, with the same steps. Before step 1, read the notes for your tool:

- In Claude Code: `${CLAUDE_SKILL_DIR}/claude-code.md`.
- In Antigravity: `antigravity.md`, in the folder of this `SKILL.md`, whose path Antigravity gave you with the skill.

## 1. Name, base and backlog

Read `$ARGUMENTS` and the conversation for:
- **`<name>`**: a short kebab-case slug (letters, digits, dots, dashes, underscores) for the worktree `.claude/worktrees/<name>` and branch `change/<name>` (or `change/<backlog>-<name>` when a backlog ID is given). If the owner didn't name one, propose a slug from what they described and confirm.
- **`--base <branch>`**: optional base branch; defaults to origin's default branch.
- **`--backlog <id>`**: optional tracker ID (such as `PROJ-42`), stored in local git branch config so `/nen:finish` carries it into commits and the pull request without adding files to the repo.
- **What the change is about**: a sentence or two, if not already in the conversation, so step 3 reads only the relevant wiki area instead of the whole wiki.

## 2. Check base and set up the worktree

1. Run `bun "${CLAUDE_PLUGIN_ROOT}/lib/worktree.ts" base [<base>]`. If the main checkout isn't on the base, stop and ask the owner to check it out there: `scripts/dev/up.sh` and `.worktreeinclude` copy from the main checkout and need the base's files.
2. Follow your tool's notes to create or reuse `.claude/worktrees/<name>` and work inside it:
   - When creating a new worktree, run `bun "${CLAUDE_PLUGIN_ROOT}/lib/worktree.ts" add <name> --branch <branch> [--base <base>] [--backlog <id>]` outside the sandbox. It starts from `origin/<base>` with `--no-track`, copies `.worktreeinclude` files, and records `branch.<branch>.nen-base` (and `nen-backlog` when given) in local git config so `/nen:finish` always knows the base even when the chosen method creates no plan files.
   - If the base branch has local commits not pushed to `origin/<base>`, warn the owner and ask them to push first so the worktree starts from the latest base.
   - If `.claude/worktrees/<name>` already exists, treat this as a resume: enter it (or continue if already inside it) and read its metadata with `bun "${CLAUDE_PLUGIN_ROOT}/lib/worktree.ts" meta`.
3. On a fresh worktree, install dependencies the way `AGENTS.md` or `CLAUDE.md` specifies if the repo needs an install step.
4. If `scripts/dev/up.sh` exists in the main checkout and the task needs local services, run `scripts/dev/clean.sh` (if present) and `scripts/dev/up.sh` from the main checkout. If Docker doesn't respond, ask the owner to start Docker Desktop and wait.

## 3. Load wiki and project rules

Read only what applies to this change so context stays light:

1. Read `AGENTS.md` (or `CLAUDE.md`).
2. If `docs/wiki/index.md` exists, read it first, then open only the 1–2 area pages under `docs/wiki/` that touch this task, plus check `docs/wiki/decisions.md` for decisions that constrain it. Skip unrelated areas.
3. Read any `.claude/rules/*.md` files whose scope matches the files you expect to change.

## 4. Brief the owner and stop

Give a short summary with:
- Worktree path, branch, base branch (and backlog ID if set).
- Key invariants, decisions and code/test pointers loaded from `docs/wiki/` (or note that the repo has no `docs/wiki/` yet and `/nen:kit` can add it).
- Relevant architecture or project rules that apply.

Stop here and let the owner drive. Don't edit code, create plan files, or push a specific workflow: the owner may follow with a direct prompt and a failing test, an external skill such as `hola-ai` or `grill-me`, a prototype, or `/nen:plan`. When they're done, `/nen:finish` closes the change.

# Orchestrate in Antigravity

Read this before step 1 when orchestrating in Antigravity's CLI (`agy`). Antigravity's own tasks go to **swarm workers** (`swarm` with `workspace: "branch"`), reviews and `doc-writer` stay off the board via `invoke_subagent`, and tasks the owner sends through `claude -p` go through `launch.ts` (`other-tool.md`).

## Paths, placeholders and approvals

- Antigravity doesn't substitute `${CLAUDE_SKILL_DIR}`, `${CLAUDE_PLUGIN_ROOT}` or `$ARGUMENTS`, so fill them in yourself:
  - `${CLAUDE_SKILL_DIR}` is the folder of `SKILL.md` (the path Antigravity gave you with the skill, without the filename). `merge.ts`, `launch.ts` and `task-guide.md` live there.
  - `${CLAUDE_PLUGIN_ROOT}` is the plugin root, two folders above `${CLAUDE_SKILL_DIR}`. The shared scripts (`lib/plan.ts`, `lib/worktree.ts`, `lib/usage.ts`, `lib/wiki.ts`) live there.
  - `$ARGUMENTS` is what the owner typed after `/nen:orchestrate`: `<change> [max workers]`.
  - In every task brief, put the full path to `task-guide.md` on disk so workers and `launch.ts` runs can read it directly.
- Antigravity doesn't read `allowed-tools` from `SKILL.md`, and its CLI has no per-project permissions. In `accept-edits` mode it asks before running scripts; in `auto` mode it runs them. Don't add rules to the owner's settings to quiet prompts.

## Sandbox

In `auto` mode Antigravity's sandbox hides `~/.config` and keeps paths outside the workspace (including the main checkout's `.git` when your session runs in a worktree) read-only ([sandbox](https://antigravity.google/docs/sandbox/)). Run these commands with `BypassSandbox: true` from the start:

- `lib/worktree.ts`, `merge.ts`, `launch.ts`, `lib/usage.ts` (reads `~/.gemini/antigravity-cli/brain/`), and `git` commands in a worktree (since a worktree's `.git` file points to `<main>/.git/worktrees/<name>`).
- `lib/plan.ts untested` and `lib/plan.ts scope`, which run git on the worktree. `lib/plan.ts check`, `lib/plan.ts ready` and `lib/wiki.ts check` only read files inside the workspace and run inside the sandbox.
- `agy models` (writes/reads under `~/.gemini/antigravity-cli/` and needs network).
- `gh` commands (need network and auth).

In `SKILL.md` step 3.5.2, `merge.ts prove` runs the task's tests inside the change worktree, so running `merge.ts` with `BypassSandbox: true` lets git check out the test commit and go back cleanly.

## Long commands

While a command runs in the background, Antigravity writes its whole output again each second that brings more ([issue 1641](https://github.com/google-antigravity/antigravity-cli/issues/1641)). Follow the global long-commands rule (redirect output to a temp file outside the repo and read its tail):

- **Yours:** `scripts/check.sh`, a wave's related tests, `merge.ts prove` and the wait for CI.
- **A worker's and a subagent's:** `apply.ts` lists that rule with the global ones, which every swarm worker and subagent receives. If your own rules don't include "Long or chatty commands", tell the owner to run `bun scripts/apply.ts` before the first wave.

## Where the session starts (step 1 and Resume)

Antigravity sessions stay in the directory where `agy` started, and `swarm` (`workspace: "branch"`) branches from that workspace's `HEAD`, so `/nen:orchestrate` must run inside `.claude/worktrees/<change>`. The launcher `nen-orchestrate <change>` (`~/.local/bin/nen-orchestrate`) creates or reuses `.claude/worktrees/<change>` from the repo root and launches `agy -i "/nen:orchestrate <change>"` directly inside it.

Check `pwd` against `lib/worktree.ts base --json` (which prints `main`):

- **If you are in the main checkout:**
  1. Run step 1.1–1.5 (`plan.md`/`tasks.md` check, `lib/worktree.ts base`, `scripts/check.sh` exists, `scripts/dev/clean.sh` and `up.sh`, `lib/worktree.ts add`, install deps, copy and commit uncommitted `.nen/changes/<change>/` in the new worktree if needed).
  2. Stop and give the owner the command to continue inside the change worktree:
     ```bash
     nen-orchestrate <change>
     ```
     (or `cd <change worktree> && agy -i "/nen:orchestrate <change>"` if `nen-orchestrate` isn't linked yet). Never pass `--add-dir <main>/.git`: it causes `swarm` to create duplicate `...-git` worktrees per worker.
- **If you are already in the change worktree:**
  1. Run `lib/worktree.ts base <base>`.
  2. If `.nen/changes/<change>/` isn't committed in the worktree yet, copy it from `<main>`, add `Base:` if needed, and commit it first.
  3. Install dependencies if needed and run `(cd <main> && scripts/dev/clean.sh)` and `(cd <main> && scripts/dev/up.sh)` when they exist.
  4. Skip `lib/worktree.ts add`, `lib/worktree.ts baseref`, and the baseline `scripts/check.sh` unless asked.

## Plan and model picks (step 2)

- Run `agy models` (`BypassSandbox: true`) before picking models so you use exact model IDs available on this machine.
- Map optional Claude model/effort tags in `tasks.md` to Gemini models:
  - `haiku`, or `sonnet` at `low` → `gemini-4-hydrogen-low` or `gemini-4-hydrogen-medium`
  - `sonnet` at `medium` or `high` → `gemini-4-carbon-medium` or `gemini-4-carbon-high`
  - `opus` at `medium` or `high` → `gemini-4-neon-medium` or `gemini-4-neon-high`
  - `opus` at `xhigh`, `fable`, or `max` → `gemini-4-neon-xhigh` (top-tier: requires explicit owner OK)
- Don't write Gemini model names into `tasks.md` tags (`lib/plan.ts check` only accepts Claude's names). Keep agreed Gemini picks in your plan summary.
- **Claude's models:** "task 2.1 on Claude" alone means a swarm worker on one of Antigravity's own Claude models from `agy models` (spends Antigravity's quota). Use `launch.ts --tool claude` (`other-tool.md`) only when the owner explicitly asks for `claude -p` or their Claude subscription.

## Running tasks with swarm (step 3)

- **No verifier, no monitor.** Don't add `@verifier` or `@monitor`: `merge.ts prove` and `task-reviewer` do that job.
- **Concurrency cap.** Active swarm workers and `launch.ts` runs both count toward the cap (default 3, checked against `free -h`).
- **Launch a worker (step 3.4):** call `swarm` with `action: "add"`, `name: "task-1-2"` (lowercase, ≤ 24 chars), `model`, `workspace: "branch"`, and `brief` (including the full path to `task-guide.md`) plus:
  - `Run git commands with BypassSandbox: true (the worktree's .git points outside the sandbox).`
  - `When done or blocked, post your full report (including your branch name from git branch --show-current and worktree path from pwd) to @coordinator on the board.`
- **Ignored files:** right after `swarm` returns the worker's `workspace`, run `bun "<plugin root>/lib/worktree.ts" include <workspace>` (`BypassSandbox: true`).
- **Waiting and waking:** tell the owner what's running (on wave 1 in interactive sessions, mention `/agents`, `Alt+J`, `Ctrl+K`) and end your turn without polling. Read board updates with `read_board` and reply via `post_message`.
- **Sending a task back:** use `post_message` mentioning `@<worker>` while it's `waiting`. If the worker is gone and `git branch` still lists its branch, add a new worker whose brief starts with `git reset --hard <task branch>`.
- **Review (step 3.5.3) — stays off the board:** use `invoke_subagent` with `TypeName: "task-reviewer"`, `Role: "Review task <id>"`, `Workspace: "inherit"`, `Model: "pro"` (or `"inherit"` when the session model is already at least as strong), and the review brief (with `BypassSandbox: true` for git). If it stalls, kill via `manage_subagents` and relaunch once.
- **Mark and clean up (step 3.5.5) — kill before `merge.ts done`:**
  - For a swarm worker: only after `merge.ts prove`, review and `merge.ts merge`, call `swarm` `action: "kill"`, `name: "<worker>"`, then run `merge.ts done --task <id>` (`BypassSandbox: true`, without `--branch` if `swarm kill` already deleted it).
  - For a `launch.ts` task or leftover worktree on resume: run `merge.ts done --task <id> --branch <branch>` (`BypassSandbox: true`).

## Finish (step 4)

Follow `../finish/SKILL.md` and `../finish/antigravity.md` from step 3 onward (using `invoke_subagent` `TypeName: "doc-writer"`, `lib/wiki.ts check`, `lib/usage.ts --tool agy --session <Conversation ID>`, plus `launch.ts report` if any task ran via `launch.ts`).

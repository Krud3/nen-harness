# Orchestrate in Antigravity

Read this before step 1 when orchestrating in Antigravity's CLI (`agy`). Antigravity's own tasks go to **swarm workers** (`swarm` with `workspace: "branch"`), reviews and `doc-writer` stay off the board via `invoke_subagent`, and tasks the owner sends to Claude's models go through `launch.ts` (`other-tool.md`).

## Paths, placeholders and approvals

- Antigravity doesn't substitute `${CLAUDE_SKILL_DIR}` or `$ARGUMENTS`, so fill them in yourself:
  - `${CLAUDE_SKILL_DIR}` is the folder of `SKILL.md` (the path Antigravity gave you with the skill, without the filename). All five scripts (`plan.ts`, `worktree.ts`, `merge.ts`, `usage.ts`, `launch.ts`) and `task-guide.md` live there.
  - `$ARGUMENTS` is what the owner typed after `/nen:orchestrate`: `<change> [max workers]`.
  - In every task brief, put the full path to `task-guide.md` on disk so workers and `launch.ts` runs can read it directly.
- Antigravity doesn't read `allowed-tools` from `SKILL.md`, and its CLI has no per-project permissions. In `accept-edits` mode it asks before running scripts; in `auto` mode it runs them. Don't add rules to the owner's settings to quiet prompts.

## Sandbox

In `auto` mode Antigravity's sandbox hides `~/.config` and keeps paths outside the workspace (including the main checkout's `.git` when your session runs in a worktree) read-only ([sandbox](https://antigravity.google/docs/sandbox/)). Run these commands with `BypassSandbox: true` from the start:

- `worktree.ts`, `merge.ts`, `launch.ts`, `usage.ts` (reads `~/.gemini/antigravity-cli/brain/`), and `git` commands in a worktree (since a worktree's `.git` file points to `<main>/.git/worktrees/<name>`).
- Every `openspec` command (reads `~/.config/openspec/`).
- `agy models` (writes/reads under `~/.gemini/antigravity-cli/` and needs network).
- `gh` commands (need network and auth).

In `SKILL.md` step 3.5.2, `merge.ts prove` runs the task's tests inside the change worktree, so running `merge.ts` with `BypassSandbox: true` lets git check out the test commit and go back cleanly.

## Where the session starts (step 1 and Resume)

Antigravity has no tool to change the session's workspace into another worktree, and `swarm` (`workspace: "branch"`) always branches from the session's own workspace `HEAD` (even if another worktree is passed via `--add-dir`). So the orchestrating `agy` session must run inside the change worktree `.claude/worktrees/<change>`.

Check where your session started (`pwd` and `git rev-parse --show-toplevel` vs `worktree.ts base --json`, which prints `main`):

- **If you are in the main checkout:**
  1. Run step 1.1 (`worktree.ts base`), 1.2 (`openspec status` / `instructions apply`), 1.3 (read context files), 1.4 (`scripts/check.sh` exists; skip `worktree.ts baseref`, which is Claude Code-only), 1.5 (`scripts/dev/clean.sh` and `up.sh`), and 1.6 (`worktree.ts add`, install deps, copy and commit uncommitted `openspec/changes/<change>/` in the new worktree if needed).
  2. Then stop and give the owner the exact command to start `agy` in the change worktree and resume:
     ```bash
     cd <change worktree> && agy
     ```
     and run `/nen:orchestrate <change>` there. Don't pass `--add-dir <main>/.git`: it causes `swarm` (`workspace: "branch"`) to create an extra worktree and branch (`...-git`) per worker, while `BypassSandbox: true` handles git cleanly without it.
- **If you are already in the change worktree** (after that handoff, on a resume, or because the owner started there directly):
  1. Run `worktree.ts base <base>` (it inspects the main checkout automatically).
  2. Run `openspec status` and `openspec instructions apply` in the change worktree (if `openspec/changes/<change>/` isn't committed there yet, run them from `<main>`, copy the folder into the worktree, and commit it first).
  3. Run `scripts/dev/clean.sh` and `scripts/dev/up.sh` from `<main>` if they exist: `(cd <main> && scripts/dev/clean.sh)` and `(cd <main> && scripts/dev/up.sh)`.
  4. Skip `worktree.ts add` and `worktree.ts baseref`. Run the baseline `scripts/check.sh` (skip it on a resume once at least one task is marked done).
- **At step 4.9 (Finish):** there is no `ExitWorktree`. Tell the owner the change worktree stays until the pull request merges.

## Plan and model picks (step 2)

- Run `agy models` (with `BypassSandbox: true`) before picking models so you use exact model IDs available on this machine.
- A task's `model` and `effort` tags in `tasks.md` stay in Claude's names (read them as how much the task needs):
  - `haiku`, or `sonnet` at `low` → `gemini-4-hydrogen-low` or `gemini-4-hydrogen-medium`
  - `sonnet` at `medium` or `high` → `gemini-4-carbon-medium` or `gemini-4-carbon-high`
  - `opus` at `medium` or `high` → `gemini-4-neon-medium` or `gemini-4-neon-high`
  - `opus` at `xhigh`, `fable`, or `max` → `gemini-4-neon-xhigh` (top-tier: point it out and launch only with the owner's OK)
- Don't write Gemini model names into `tasks.md` tags: `plan.ts check` only accepts Claude's names. If the owner changes a pick, keep the agreed Gemini pick in your plan summary (and confirm again on a resume).
- Every task goes to an Antigravity swarm worker unless the owner sends some to Claude's models (then follow `other-tool.md` with `--tool claude`).

## Running tasks with swarm (step 3)

- **No verifier, no monitor.** Never add a `@verifier` or `@monitor` swarm worker: `merge.ts prove` and `task-reviewer` fill that role, and extra workers spend quota.
- **Concurrency cap.** Both active swarm workers and `launch.ts` runs count toward the cap (default 3, checked against `free -h`).
- **Launch a worker (step 3.4).** Call `swarm` with:
  - `action`: `"add"`
  - `name`: lowercase worker name tied to the task, such as `task-1-2` (letters, digits, `-`, `_`, up to 24 chars)
  - `model`: your picked model ID from `agy models`
  - `workspace`: `"branch"` (gives the worker its own git worktree and branch starting at the change worktree's `HEAD`)
  - `brief`: the task brief from `SKILL.md` (with the full path to `task-guide.md`), plus two Antigravity lines at the end:
    - `Run git commands with BypassSandbox: true (the worktree's .git points outside the sandbox).`
    - `When done or blocked, post your full report (including your branch name from git branch --show-current and worktree path from pwd) to @coordinator on the board.`
- **Waiting and waking.** After adding the wave's workers, tell the owner what's running (and, on the first wave in an interactive session, note that `/agents` lists workers, `Alt+J` jumps to pending approvals, and `Ctrl+K` approves without leaving the coordinator) and end your turn. Don't poll: a worker's post mentioning `@coordinator` wakes you automatically, and you read it with `read_board`.
- **When a worker stops to ask.** If a worker posts a question or blocker to `@coordinator`, check `read_board` (and `swarm` `action: "status"` to see each worker's `working`/`waiting` state). Answer on the board with `post_message` (`@<worker> ...`) if the artifacts settle it, or ask the owner first if it needs judgment. If a worker is stuck on a tool approval in an interactive session, the owner approves it via `Alt+J` or `Ctrl+K`.
- **Sending a task back (step 3.5.2 and 3.5.3).** While the worker is still alive (`waiting`), send feedback with `post_message` mentioning `@<worker>` on the board: it wakes up in its same worktree and branch, commits its fix on top, and posts back to `@coordinator`. If the worker was already killed (or on a resume from an earlier session), add a new swarm worker (`workspace: "branch"`) whose brief starts with `git reset --hard <task branch>` (with `BypassSandbox: true`); its branch replaces the old one.
- **Review (step 3.5.3) — stays off the board.** Never use a swarm worker for review, because swarm workers read the board and must not see the implementer's reasoning. Use `invoke_subagent` with:
  - `TypeName`: `"task-reviewer"` (Antigravity exposes plugin agents by their frontmatter `name`, with no `nen:` prefix)
  - `Role`: `"Review task <id>"`
  - `Workspace`: `"inherit"`
  - `Model`: `"pro"` for risky, high-effort or top-tier tasks, or `"inherit"` when the session's own model is already at least as strong as the task's
  - `Prompt`: the review brief from `SKILL.md` (mentioning that git commands need `BypassSandbox: true`)
  - If a `task-reviewer` subagent stalls without replying, kill it with `manage_subagents` and relaunch it once.
- **Layer steps (`after-task` and `before-final`).** Where the docs layer names `nen:doc-writer`, invoke it with `invoke_subagent`, `TypeName: "doc-writer"` (no `nen:` prefix), `Workspace: "inherit"`, and the brief from the layer step (with `BypassSandbox: true` for git).
- **Mark and clean up (step 3.5.6) — kill before `merge.ts done`.**
  - For a **swarm worker**: NEVER kill it before `merge.ts prove`, review, `merge.ts merge` and `after-task` succeed (killing deletes its worktree and branch). Once `merge.ts merge` and `after-task` are done:
    1. Call `swarm` with `action: "kill"`, `name: "<worker>"`. This stops the worker and deletes both its worktree and its git branch cleanly (running `git worktree remove` before `swarm kill` fails with `Device or resource busy`).
    2. Run `merge.ts done --task <id>` (outside the sandbox, **without `--branch`** when `swarm kill` already deleted the branch; pass `--branch <branch>` only if `git branch` still lists it).
  - For a **`launch.ts` task** or a **leftover worktree on resume**: there is no live swarm worker, so run `merge.ts done --task <id> --branch <branch>` outside the sandbox as usual.

## Finish, verify, archive and pull request body (step 4)

- **OpenSpec verify and archive (steps 4.4 and 4.5).** Antigravity's hardcoded protection boundary can block `read_file` on OpenSpec's globally installed skills under `~/.agents/skills/` (which `~/.gemini/config/skills/` symlinks to). If `read_file` on `openspec-verify-change` or `openspec-archive-change` is denied, don't try to read them via shell commands: run `openspec validate <change>` / `openspec archive <change>` with `BypassSandbox: true`, or ask the owner to invoke `/openspec-verify-change` and `/openspec-archive-change` as slash commands in the session.
- **Usage table and pull request body (step 4.6).** Run `bun "<this skill's folder>/usage.ts" --tool agy --session <Conversation ID>` with `BypassSandbox: true` right before opening the pull request, using your own `Conversation ID` from your session context. It sums the tokens of your session, every swarm worker, and every `invoke_subagent` child from Antigravity's transcripts under `~/.gemini/antigravity-cli/brain/`, by run and by model.
  - On a resume, add the earlier session's conversation ID separated by a comma if you know it, or note in the pull request body that the table leaves the earlier part out.
  - Put `usage.ts`'s table in the pull request body (or in your final report when there is no pull request). If `usage.ts` exits 2, leave the table out and say why.
  - List each task with its tool (`agy` or `claude`) and model (plus effort for Claude tasks). If any task ran through `launch.ts`, run `launch.ts report <change> --root <change worktree>` (with `BypassSandbox: true`) and put its table under `usage.ts`'s.

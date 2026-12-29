# Orchestrate in Claude Code

Read this before step 1 when orchestrating in Claude Code. Claude Code fills in `${CLAUDE_SKILL_DIR}`, `${CLAUDE_PLUGIN_ROOT}`, `$ARGUMENTS` and `${CLAUDE_SESSION_ID}`, and `allowed-tools` lets the scripts run without a prompt.

## Git isolation and sandbox

- Once you enter the change worktree, Claude Code holds your git commands to it: it refuses `git -C` into another checkout and compound git commands ([worktrees](https://code.claude.com/docs/en/worktrees#how-claude-code-enforces-isolation)). Run git as plain, separate commands from the change worktree; read task files with Read.
- `.git/config` and `.git/worktrees` are read-only in the sandbox, so `lib/worktree.ts add`, `merge.ts done`, `git worktree remove` and `git branch -d` run outside it.

## Start and worktree

- **Preflight (step 1.3).** Run `bun "${CLAUDE_PLUGIN_ROOT}/lib/worktree.ts" baseref` to confirm `worktree.baseRef` is `"head"` (run outside the sandbox if any settings file is blocked). Without `"head"`, task worktrees would start from `origin`'s default branch instead of the change branch: stop and tell the owner.
- **Entering the change worktree (step 1.5 and Resume).** Enter it with `EnterWorktree`, passing its `path`.

## Plan and picks (step 2)

- Pick Claude's model (`haiku`, `sonnet`, `opus`, `fable`) and effort (`low`, `medium`, `high`, `xhigh`, `max`). Flag `fable`, `xhigh` or `max` for explicit owner OK.
- If the owner changes a pick for a Claude Code subagent, update `tasks.md` and commit so a resume keeps it.

## Running tasks, reviews and cleanup (step 3)

- **Launch a subagent (step 3.4):** call `Agent` in the background with `subagent_type` (the task's `agent` tag or `general-purpose`), `model`, `effort`, `isolation: "worktree"`, `description: "Task <id> <short label>"`, and `prompt` (the task brief).
- **Sending a task back:** use `SendMessage` while reachable; if gone, launch a new subagent with `isolation: "worktree"` starting with `git reset --hard <task branch>`.
- **Review (step 3.5.3):** launch `nen:task-reviewer` (`description: "Review task <id>"`) at strength no lower than the task's on risky tasks and any task run at `high` effort or above.
- **Mark and clean up (step 3.5.5):** run `merge.ts done --task <id> --branch <branch>` outside the sandbox.

## Finish (step 4)

Follow `../finish/SKILL.md` and `../finish/claude-code.md` from step 3 onward (using `nen:doc-writer`, `lib/wiki.ts check`, `lib/usage.ts --session ${CLAUDE_SESSION_ID}`, `launch.ts report` if any task ran on Gemini, and `ExitWorktree` with `action: "keep"`).

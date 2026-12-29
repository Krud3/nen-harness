# Orchestrate in Claude Code

Read this before step 1 when orchestrating in Claude Code. The commands in `SKILL.md` are ready to run as written: Claude Code fills in `${CLAUDE_SKILL_DIR}`, `$ARGUMENTS` and `${CLAUDE_SESSION_ID}`, and `allowed-tools` lets the five scripts run without a prompt.

## Git isolation and sandbox

- Once you enter the change worktree, Claude Code holds your git commands to it: it refuses `git -C` into the main checkout or another worktree, and git inside a compound command it can't check ([worktrees](https://code.claude.com/docs/en/worktrees#how-claude-code-enforces-isolation)). Run git as plain, separate commands from the change worktree. `git diff <change branch>...<task branch>`, `git merge` and `git worktree remove <path>` work from there; read a task's files with the Read tool.
- In the sandbox, `.git/config` and `.git/worktrees` are read-only, so `worktree.ts add`, `merge.ts done`, `git worktree remove` and `git branch -d` on a branch with config entries can fail there. Run those outside the sandbox.

## Start and worktree

- **Preflight (step 1.4).** The settings in effect need `worktree.baseRef` set to `"head"`, as nen-harness's settings set it: run `bun "${CLAUDE_PLUGIN_ROOT}/lib/worktree.ts" baseref`. It reads only that key from the user's and the project's settings files, so the rest of them, which can hold secrets in `env`, stays out of the conversation; don't read those files yourself. If it says it couldn't read a file, run it again outside the sandbox. Without `"head"`, each subagent's worktree would start from `origin`'s default branch, without the change: stop, and tell the owner what it printed. `bun scripts/apply.ts` from a nen-harness clone sets it in the user's settings.
- **OpenSpec status (step 1.2)** runs from the main checkout before you enter the change worktree.
- **Entering the change worktree (step 1.6 and Resume).** Enter it with the `EnterWorktree` tool, giving its `path`. From now on you work there, and `worktree.baseRef: "head"` makes every subagent's worktree branch from the change's latest commit.
- **Leaving the change worktree (step 4.9).** Leave it with `ExitWorktree` and `action: "keep"`: it can go once the owner merges.

## Plan and picks (step 2)

- Pick Claude's model (`haiku`, `sonnet`, `opus`, `fable`) and effort (`low`, `medium`, `high`, `xhigh`, `max`). Point out any `fable`, `xhigh` or `max` and launch them only with the owner's OK.
- If the owner changes a pick for a Claude Code subagent, write it into the task's tags in `tasks.md` and commit, so a resume keeps it. (Picks for the other tool stay out of `tasks.md`, as `other-tool.md` says.)

## Running tasks, reviews and cleanup (step 3)

- **Launch a subagent (step 3.4).** Launch the `Agent` tool in the background with:
  - `subagent_type`: the task's `agent` tag, or `general-purpose`. If the tag names an agent the project doesn't have, ask the owner.
  - `model` and `effort`: your pick for the task.
  - `isolation`: `"worktree"`.
  - `description`: `Task <id>` and a few words, such as `Task 1.2 summary day`, and `Review task <id>` for a review, so the usage table's rows name their tasks.
  - `prompt`: the task brief from `SKILL.md`.
- **Sending a task back (step 3.5.2 and 3.5.3).** Send feedback with `SendMessage` while the subagent is still reachable. If it's gone, launch a new subagent with `isolation: "worktree"` whose brief starts with `git reset --hard <task branch>`; its branch then replaces the task's.
- **Review (step 3.5.3).** Launch the `nen:task-reviewer` agent with the review brief, at a model and effort you pick, no lower than the task's, on risky tasks and on any task you launched at effort `high` or above.
- **Mark and clean up (step 3.5.6).** Run `merge.ts done --task <id> --branch <its branch>` outside the sandbox. It marks the task `- [x]` in `tasks.md`, commits that file, and removes the task's worktree and branch. One run can take several tasks and branches. When it says a worktree has changes, look at them with the Read tool before you force anything.

## Usage table (step 4.6 and Resume)

- `bun "${CLAUDE_PLUGIN_ROOT}/lib/usage.ts" --session ${CLAUDE_SESSION_ID}` sums the tokens of this session and of every subagent it launched, from the transcripts Claude Code keeps, and prints a Markdown table: your row, a row for each subagent under the description it was launched with, and the totals by model. A subagent's notification reports only its last request, its context size at the end, so it can't show what a pick cost; the table can, which is what lets picks be compared across changes. The transcripts' format isn't documented, so the script exits 2 and names the line when it can't read one, instead of printing a wrong sum.
- Run `usage.ts` right before you open the pull request and put its table in the pull request body (with the time each subagent's notification reported, and `launch.ts report`'s table below it if any task went to Gemini). Without a pull request, give the owner the table in your report. If `usage.ts` exits 2, leave the table out and say why.
- On a resume, `usage.ts` reads only the sessions in its command: add the earlier session's id separated by a comma if you know it, or say in the body that the table leaves the earlier part out.

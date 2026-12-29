---
name: orchestrate
description: Applies a planned change under .nen/changes/<change>/ as the orchestrator of subagents - plans the waves of tasks with the owner, gives each task to a subagent in its own git worktree with TDD, proves each red, reviews delicate tasks, merges them into the change branch, checks scenario coverage, and hands off to /nen:finish (which updates docs/wiki/, removes .nen/changes/<change>/, runs scripts/check.sh, opens the pull request, and waits for CI). Use whenever the user asks to apply, implement, orchestrate, continue or resume a change under .nen/changes/, or invokes /nen:orchestrate. Don't use to plan a change (/nen:plan), start a non-orchestrated change (/nen:start), or finish one directly (/nen:finish).
argument-hint: "<change> [max subagents]"
allowed-tools:
  - Bash(bun "${CLAUDE_PLUGIN_ROOT}/lib/plan.ts" *)
  - Bash(bun "${CLAUDE_PLUGIN_ROOT}/lib/worktree.ts" *)
  - Bash(bun "${CLAUDE_SKILL_DIR}/merge.ts" *)
  - Bash(bun "${CLAUDE_PLUGIN_ROOT}/lib/usage.ts" *)
  - Bash(bun "${CLAUDE_SKILL_DIR}/launch.ts" *)
---

# Orchestrate a planned change

You coordinate and task workers implement. Each task runs in its own worktree, branched from the change, with TDD, so tasks that don't touch the same files run at once and each arrives as a small branch you can verify independently. You prove every red, review delicate tasks, merge each branch into the change branch, and close the change through `/nen:finish`.

## The tool you're in

This hatsu runs in Claude Code and in Antigravity's CLI, with the same flow. Before step 1, read the notes for the one you're in:

- In Claude Code: `${CLAUDE_SKILL_DIR}/claude-code.md`.
- In Antigravity: `antigravity.md`, in the folder of this `SKILL.md`, whose path Antigravity gave you with the skill.

**Input.** The change's name, from `$ARGUMENTS` or the conversation. If neither says it, list `.nen/changes/` and ask. A second argument, or the owner, sets how many tasks run at once; 3 by default.

**Planner.** `bun "${CLAUDE_PLUGIN_ROOT}/lib/plan.ts" <command> <change> --root <change worktree>` reads `.nen/changes/<change>/tasks.md` and `plan.md`:
- `check`: every tag and dependency, every scenario in `plan.md` covered, the waves, and suggested models and efforts.
- `ready --max <n> --running <ids> --json`: what can start now. Leave out `--running` when nothing runs.
- `scope --task <id> --branch <branch>`: whether a task's branch stayed inside its `touches`, and, in a `tdd` task, which commit is its test commit.
- `untested`: the scenarios no test names yet.

**Worktrees.** `bun "${CLAUDE_PLUGIN_ROOT}/lib/worktree.ts" <command>`, from the main checkout or any worktree of it:
- `base [<base>]`: whether the main checkout is on the base branch, origin's default branch when none is given.
- `add <name> --branch <branch> [--base <base>] [--backlog <id>]`: fetches the base, adds `.claude/worktrees/<name>` on a new `--no-track` branch from `origin/<base>`, stores `nen-base` (and `nen-backlog`) in local git config, and copies `.worktreeinclude` files. Run outside the sandbox.
- `meta [--json]`: reads the current branch's `nen-base`, `nen-backlog` and `defaultBase`.

**Merging.** `bun "${CLAUDE_SKILL_DIR}/merge.ts" <command> <change> --root <change worktree>` runs the deterministic merge steps (exit 0: go on, 1: stop and read, 2: usage/git error; full test logs go to temp files):
- `prove --task <id> --branch <branch> --test "<command>" [--commit <hash>]`: checks scope, checks out the test commit detached in the change worktree, runs the test command (must fail), and switches back.
- `merge --task <id> --branch <branch> [--test "<command>"]`: rechecks scope, merges with `--no-ff` and task footers, and runs the task's tests (`tdd` and `test` tasks require `--test`). Aborts on conflict.
- `done --task <ids> [--branch <branches>]`: marks tasks done in `.nen/changes/<change>/tasks.md`, commits that file alone, and removes each merged branch's worktree and branch without forcing. Run outside the sandbox.

**Another tool's command line.** `bun "${CLAUDE_SKILL_DIR}/launch.ts" <run|send|report> <change> --root <change worktree>` runs a task in `agy -p` or `claude -p`. Use only when the owner sends tasks to the other tool's models, and read `${CLAUDE_SKILL_DIR}/other-tool.md` first.

## Fixed rules

- Only you edit `.nen/changes/<change>/tasks.md`, merge into the change branch, and run `scripts/check.sh`. The full check runs once at the end (and at the start only when asked for a baseline). In between, each task runs only its own tests and each wave runs its tasks' tests plus related tests.
- At most the agreed number of tasks at once. Check `free -h` before each launch and launch fewer when free memory is tight, telling the owner when you do.
- Push only the change branch, never merge into its base or the default branch.
- Never run anything against production (`user` tasks give exact commands to the owner).
- If Docker doesn't respond, ask the owner to start Docker Desktop and wait.
- Follow your tool's notes on git isolation and sandbox boundaries.
- Conventional commits with `<change>` as scope by default, carrying `Task: <id>` on task commits and `Refs: <backlog ID>` when `plan.md` has a `Backlog:` line.

## 1. Start

1. Read `.nen/changes/<change>/plan.md` and `tasks.md` (from the change worktree if resuming, or the main checkout if starting fresh). If `.nen/changes/<change>/` doesn't exist in either place, stop and suggest `/nen:plan <change>`.
2. Find the change's **base** and **backlog ID**: from the owner, the `Base:`/`Backlog:` lines at the top of `plan.md`, `worktree.ts meta`, or origin's default branch. Run `worktree.ts base <base>`. If the main checkout isn't on the base, stop and ask the owner to check it out there.
3. Confirm `scripts/check.sh` exists (without it, stop and propose `/nen:kit`), and run any tool-specific preflight your tool's notes require.
4. Prepare local services from the main checkout: `scripts/dev/clean.sh`, then `scripts/dev/up.sh`, each only if it exists.
5. Set up `.claude/worktrees/<change>` on branch `change/<change>` (or `change/<ID>-<change>` with a backlog ID). If it already exists, see "Resume" below.
   - Otherwise run `worktree.ts add <change> --branch <branch> --base <base> [--backlog <ID>]` outside the sandbox. If the base has local commits not on `origin/<base>`, ask the owner to push first. Install dependencies per `AGENTS.md`/`CLAUDE.md`.
   - Every task worktree branches from the change branch's latest commit, so `.nen/changes/<change>/` must be committed on the change branch before any task launches. If the new worktree doesn't have `.nen/changes/<change>/`, copy it from the main checkout, add `Base:` if needed, commit `docs(<change>): add change plan`, and tell the owner they can delete the uncommitted copy in the main checkout.
   - Move into the change worktree per your tool's notes.
6. Skip a baseline `scripts/check.sh` unless the owner asks for one.

## 2. Plan

1. Run `plan.ts check <change> --root <change worktree>`. If it reports problems, uncovered scenarios or stuck tasks, fix `tasks.md` (or `plan.md`) with the owner, commit, and check again.
2. Pick each task's model (and effort where applicable) and show the owner the waves with your picks, flagging any top-tier pick (`fable`, `xhigh`, `max`, or tool equivalent) for explicit OK. Confirm max concurrent tasks and ask now whether merging into `<base>` deploys if `AGENTS.md` / `docs/wiki/operations.md` doesn't say.
3. Wait for an explicit OK before launching tasks.

**Picking model and effort.** Start from the task's optional `model`/`effort` suggestions, weighing risk (security, money, concurrency, data migrations) and earlier runs. Pick the cheapest expected to pass. For tiny `infra`/`docs` tasks that cost less to do directly than spinning up a worker, make them `integration` tasks in `tasks.md` and commit. Top-tier picks always need the owner's OK.

## 3. Run the tasks

Repeat until only the final verification task remains.

1. **What to start:** run `plan.ts ready <change> --root <change worktree> --max <n> --running <ids> --json`.
2. **Integration tasks** (never run alongside other tasks): do them yourself in the change worktree, run their `verify`, commit, and mark done. Stop before running the final `scripts/check.sh` task — step 4 closes the change through `/nen:finish`.
3. **User tasks:** send ready user tasks to the owner with exact commands/steps, keep running the rest, and mark done when confirmed.
4. **Worker tasks:** launch each ready task in its own worktree with the task brief below (using your tool's notes, or `other-tool.md` for tasks sent to the other tool). Tell the owner what's running and wait without polling.
5. **When a task finishes**, process finished tasks in id order:
   1. Read its report. If blocked or partial, see "When something fails".
   2. **TDD proof** (`tdd` tasks): `merge.ts prove --task <id> --branch <branch> --test "<command>"` (command from repo root, no leading `cd`). Verify the tests fail at the test commit for the expected reason; send the task back if scope fails, test commit isn't first, or tests pass at red.
   3. **Review** on tasks touching security, money, concurrency, or data migrations, and any high-effort or top-tier task. Launch `task-reviewer` off-board/independently at strength no lower than the task's. Blocking and important findings get fixed test-first (`merge.ts prove --commit <hash>`), with re-review after blocking findings. Record minor findings for the PR summary.
   4. **Merge:** `merge.ts merge --task <id> --branch <branch> [--test "<command>"]` (omit `--test` only for tasks with no tests). Stop and revisit the plan on a merge conflict; investigate immediately if post-merge tests fail.
   5. **Mark and clean up:** mark the task done in `tasks.md` and remove its worker, worktree and branch in your tool's order (`merge.ts done` outside the sandbox). Inspect any worktree `merge.ts done` reports dirty before forcing.
6. **When a wave closes** (nothing running), run the wave's tasks' tests plus tests related to files changed since the previous wave (`git diff --name-only <prev> HEAD`, using the runner's related-tests mode such as `bun test --changed=<commit>` or Jest's `--findRelatedTests` through the project's test script). Fix any breakage before starting the next wave.
7. Give the owner a brief status update.

**When something fails.**
- Blocked or red worker: if a wave's first task fails on an existing test or missing ignored file before implementation, check `.worktreeinclude` and test that file on `origin/<base>` first. Otherwise relaunch once one step stronger with the previous report; if it fails again, hold dependents, continue independent work, and ask the owner.
- Plan or design flaw discovered mid-run: stop and update `.nen/changes/<change>/plan.md` / `tasks.md` with the owner before continuing.

**Resume.** Enter the existing change worktree. For each leftover task worktree in `git worktree list`: if it has commits and `merge.ts prove` (or `plan.ts scope` for non-`tdd`) passes, continue from review; otherwise remove it and relaunch.

## 4. Finish (through `/nen:finish`)

1. Run `plan.ts untested <change> --root <change worktree>`. Every scenario listed either gets a test via a fix task or owner confirmation that an `infra`/`integration`/`user` task's `verify` covers it.
2. **Coherence check:** skim `git diff <merge-base>..HEAD` against `.nen/changes/<change>/plan.md` to catch anything missed across task boundaries. Fix behavior gaps test-first.
3. **Close via `/nen:finish`:** read and follow `/nen:finish` (`../finish/SKILL.md`, with your tool's notes) from step 3 onward, carrying:
   - `Decisions from this session:` extracted from `.nen/changes/<change>/plan.md` (its lasting decisions section) plus any lasting decisions agreed during the run, so `doc-writer` updates `docs/wiki/**` accurately before `.nen/changes/<change>/` is deleted;
   - the task summary (tool, model, effort, relaunches, reviews, minor findings, manual checks) and any `launch.ts report` table to include in the pull request body alongside `lib/usage.ts`.

   `/nen:finish` runs `doc-writer` + `lib/wiki.ts check`, removes `.nen/changes/<change>/`, runs `scripts/check.sh` (completing the final verification task), pushes, opens the PR, waits for CI (up to 2 fix rounds), runs `scripts/dev/clean.sh`, and reports back to the owner.

## Task brief

```
Task <id> of planned change <change>.
First read the task guide and follow it: ${CLAUDE_SKILL_DIR}/task-guide.md

The task, with its tags:
<the task's lines from tasks.md>

Your worktree starts from the change branch, <branch>, at its latest commit.
Read: .nen/changes/<change>/plan.md
      .nen/changes/<change>/tasks.md (context only; never edit)
Commit footers: Task: <id><, Refs: <backlog ID>>
Notes: <decisions from earlier tasks it needs, test helpers that exist, and anything else not in plan.md>
```

## Review brief

```
Review task <id> of planned change <change> before it merges.

The task, with its tags:
<the task's lines from tasks.md>

Worktree: <path>, on <task branch>. Diff: <change branch>...<task branch>
Plan: .nen/changes/<change>/plan.md
```

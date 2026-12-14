---
name: orchestrate
description: Applies an OpenSpec change whose schema is tdd-orchestrated, or a combination named tdd-orchestrated-something, as the orchestrator of subagents - it plans the waves of tasks with the user, gives each task to a subagent in its own git worktree with TDD, proves each red, reviews the delicate tasks, merges them into the change branch, runs scripts/check.sh at the start and the end, opens a pull request into the change's base branch, and waits for its CI, fixing what fails. Use it whenever `openspec instructions apply` says to invoke nen:orchestrate, and whenever the user asks to apply, implement, continue or resume an OpenSpec change in a repo whose openspec/config.yaml, or the change's .openspec.yaml, says schema tdd-orchestrated, even if they only say /opsx:apply or "implement the change". Prefer it over openspec-apply-change for those changes. Don't use it to plan a change (proposal, specs, design or tasks), to verify or archive one, or for changes on other schemas such as spec-driven.
argument-hint: "<change> [max subagents]"
allowed-tools:
  - Bash(bun "${CLAUDE_SKILL_DIR}/plan.ts" *)
  - Bash(bun "${CLAUDE_SKILL_DIR}/worktree.ts" *)
  - Bash(bun "${CLAUDE_SKILL_DIR}/merge.ts" *)
  - Bash(bun "${CLAUDE_SKILL_DIR}/usage.ts" *)
  - Bash(bun "${CLAUDE_SKILL_DIR}/launch.ts" *)
---

# Orchestrate an OpenSpec change

You coordinate and subagents implement. Each task runs in its own worktree, branched from the change, with TDD, so tasks that don't touch the same files run at once and each one arrives as a small branch you can check. You check its work instead of trusting its report, merge it into the change branch, and answer for the project's full check.

**Input.** The change's name, from `$ARGUMENTS`, or from the conversation. If neither says it, run `openspec list --json` and ask. A second argument, or the owner, sets how many subagents run at once; 3 by default.

**Planner.** `bun "${CLAUDE_SKILL_DIR}/plan.ts" <command> <change> --root <change worktree>` reads the change's `tasks.md`:
- `check`: every tag and dependency, every scenario covered, the waves, and the model and effort each task suggests.
- `ready --max <n> --running <ids> --json`: what can start now. Leave out `--running` when nothing runs.
- `scope --task <id> --branch <branch>`: whether a task's branch stayed inside its `touches`, and, in a `tdd` task, which commit is its test commit.
- `untested`: the scenarios no test names yet.

**Worktrees.** `bun "${CLAUDE_SKILL_DIR}/worktree.ts" <command>`, from the main checkout or any worktree of it:
- `base [<base>]`: whether the main checkout is on the base branch, origin's default branch when none is given.
- `add <name> --branch <branch> [--base <base>]`: fetches the base, adds a worktree at `.claude/worktrees/<name>` of the main checkout, always that absolute path, on a new branch from `origin/<base>` that tracks nothing, and copies in the ignored files `.worktreeinclude` lists. Run it outside the sandbox.
- `baseref`: the `worktree.baseRef` setting in effect and the file it comes from, with nothing else from the settings files.

**Merging.** `bun "${CLAUDE_SKILL_DIR}/merge.ts" <command> <change> --root <change worktree>` runs the steps of merging a task that need no judgment, and stops where yours is needed. It runs git only in the change worktree. Exit 0 means go on, 1 means stop and read what it printed, and 2 is a usage or git error. Each test run's whole output goes to a log in the temp folder; it prints the log's path and the last lines, 40 when the tests fail.
- `prove --task <id> --branch <branch> --test "<command>" [--commit <hash>]`: for a `tdd` task, checks the branch's scope, checks out its test commit detached, runs the test command, and goes back to the change branch, even when the command can't run. It stops when the scope fails or the tests pass at the test commit. `--commit` proves another test commit on the branch, such as a review fix's.
- `merge --task <id> --branch <branch> [--test "<command>"]`: checks the scope again, merges with `--no-ff`, the task's message and its footers, and runs the task's tests. On a conflict it aborts the merge and lists the files. A `tdd` or `test` task needs `--test`.
- `done --task <ids> [--branch <branches>]`: marks the tasks done in `tasks.md` and commits that file alone, then removes each branch's worktree and the branch, never forcing either. It leaves a branch that isn't merged, and a worktree with changes, and says so. Run it outside the sandbox.

**Usage.** `bun "${CLAUDE_SKILL_DIR}/usage.ts" --session ${CLAUDE_SESSION_ID}` sums the tokens of this session and of every subagent it launched, from the transcripts Claude Code keeps, and prints a Markdown table: your row, a row for each subagent under the description it was launched with, and the totals by model. A subagent's notification reports only its last request, its context size at the end, so it can't show what a pick cost; the table can, which is what lets picks be compared across changes. The transcripts' format isn't documented, so the script exits 2 and names the line when it can't read one, instead of printing a wrong sum.

**Another tool's command line.** `bun "${CLAUDE_SKILL_DIR}/launch.ts" <run|send|report> <change> --root <change worktree>` gives a task to the other tool's command line, `agy -p` or `claude -p`, in place of a subagent. Use it only when the owner sends tasks to the other tool's models, such as Gemini through Antigravity, and read `${CLAUDE_SKILL_DIR}/other-tool.md` first: it has the commands, and what changes in step 3.

## Fixed rules

- Only you edit `tasks.md`, merge into the change branch, and run `scripts/check.sh`: tasks run in parallel, and one writer keeps them from colliding. The full check runs twice per change, at the start and at the end. In between, each task runs only its own tests, and each wave its tasks' tests and the ones related to the files it changed, because the suite grows with every change and running it per task makes each change slower than the last.
- At most the agreed number of subagents at once, since the machine is shared with the owner's editor, Docker and other sessions. Read `free -h` before each launch, and launch fewer when the memory left looks short for that many test runs. Say so when you do.
- Push only the change branch, and never merge into its base or the default branch: the owner's merge of the pull request is their review, and in many projects it deploys.
- Never run anything against production. A step there is a `user` task: give the owner the exact commands.
- If Docker doesn't respond, ask the owner to start Docker Desktop and wait. Don't start, install or work around it: it's part of the owner's machine.
- Once you enter the change worktree, Claude Code holds your git commands to it: it refuses `git -C` into the main checkout or another worktree, and git inside a compound command it can't check ([worktrees](https://code.claude.com/docs/en/worktrees#how-claude-code-enforces-isolation)). Run git as plain, separate commands from the change worktree. `git diff <change branch>...<task branch>`, `git merge` and `git worktree remove <path>` work from there; read a task's files with the Read tool.
- In the sandbox, `.git/config` and `.git/worktrees` are read-only, so `worktree.ts add`, `merge.ts done`, `git worktree remove` and `git branch -d` on a branch with config entries can fail there. Run those outside the sandbox.
- Commits follow the project's conventions, conventional commits with the change's name as the scope by default. Each carries a `Task: <id>` footer when it belongs to a task, and `Refs: <backlog ID>` when the proposal has one.

## 1. Start

1. Find the change's **base**, the branch it starts from and goes back to: the one the owner names, or the `Base: <branch>` line near the top of its proposal, or else origin's default branch. A migration, for one, may run its changes on an integration branch until it's stable. Run `worktree.ts base <base>`. If the main checkout isn't on the base, stop and ask the owner to check the base out there: git in their checkout is theirs, and the steps below that run from the main checkout, OpenSpec's status, `scripts/check.sh` and the dev scripts, have to see the base's files. If the main checkout doesn't have the change at all, it was planned on another branch: ask the owner which.
2. From the repo's main checkout, run `openspec status --change <change> --json` and `openspec instructions apply --change <change> --json`.
   - If `schemaName` isn't `tdd-orchestrated` or a combination starting with it, stop: the change uses OpenSpec's own apply.
   - A combination, such as `tdd-orchestrated-docs`, adds layers. Its apply `instruction` ends with `LAYER STEPS`: steps for two hook points, `after-task` and `before-final`. Keep them: you run them at those points, in the order given.
   - If `state` is `blocked`, artifacts are missing: suggest finishing them, and stop.
   - If it's `all_done`, go to step 4, Finish.
3. Read the `contextFiles`: proposal, specs, design and tasks. If the proposal's first line is `Backlog: <ID>`, the ID goes in the branch name, the `Refs:` footers and the pull request.
4. The project needs `scripts/check.sh`. Without it, stop and propose `/nen:kit` first. The settings in effect need `worktree.baseRef` set to `"head"`, as nen-harness's settings set it: run `worktree.ts baseref`. It reads only that key from the user's and the project's settings files, so the rest of them, which can hold secrets in `env`, stays out of the conversation; don't read those files yourself. If it says it couldn't read a file, run it again outside the sandbox. Without `"head"`, each subagent's worktree would start from `origin`'s default branch, without the change: stop, and tell the owner what it printed. `bun scripts/apply.ts` from a nen-harness clone sets it in the user's settings.
5. Prepare the environment from the main checkout: `scripts/dev/clean.sh`, then `scripts/dev/up.sh`, each only if it exists.
6. Set up the change worktree, `.claude/worktrees/<change>`, on the branch `change/<change>`, or `change/<ID>-<change>` with a backlog ID. If it already exists, this is a resume: see "Resume" below.
   - Otherwise run `worktree.ts add <change> --branch <branch> --base <base>`, outside the sandbox. The branch tracks nothing, so a plain `git push` from it can't land on the base. The script copies in the ignored files `.worktreeinclude` lists, which Claude Code copies only into the worktrees it makes itself. Then install the dependencies there the way the project's `CLAUDE.md` says.
   - The worktree starts from origin's copy of the base. If the base has commits origin doesn't, ask the owner to push it first.
   - Each subagent's worktree is a copy of the change branch's last commit, so the change's artifacts must be committed there before any task starts. If the new worktree doesn't have `openspec/changes/<change>/`, copy it in from where it was planned, such as uncommitted files in the main checkout, and commit it, `docs(<change>): plan the change`. If the owner named a base the proposal doesn't have, add its `Base:` line in the same commit. Then tell the owner they can delete the uncommitted copies.
   - Enter it with the `EnterWorktree` tool, giving its `path`. From now on you work there, and `worktree.baseRef: "head"` makes every subagent's worktree branch from the change's latest commit.
7. Run `scripts/check.sh` in the change worktree as the baseline. It must pass: if it doesn't, stop and report, since TDD doesn't start on a broken base.

## 2. Plan

1. Run `plan.ts check`. If it reports problems, uncovered scenarios or tasks that can never start, go through them with the owner. Fix `tasks.md` in the change worktree, commit it, and check again.
2. Pick each subagent task's model and effort, as below, and show the owner the waves with your picks, including any task you'll do yourself. Point out any `fable`, `xhigh` or `max`. Confirm how many subagents run at once. Every task goes to a subagent of yours unless the owner sends some to the other tool's models: then read `${CLAUDE_SKILL_DIR}/other-tool.md`.
3. Wait for an explicit OK. If the owner changes a pick, write it into the task's tags and commit, so a resume keeps it, and show the plan again.

**Picking model and effort.** You pick them, for each task when you launch it, and you can change a pick as the change goes on: you know things the planner didn't when it wrote `tasks.md`.
- A task's `model` and `effort` tags are the planner's suggestion, from when it understood the task. Start there, and weigh the task itself, its size, its `touches`, and whether it handles security, money, concurrency or data migrations, and how earlier tasks went: if a task like it needed a relaunch, its neighbors may too.
- Pick the cheapest you expect to pass the task's check. A failed task costs one relaunch; a pick bigger than needed costs on every task.
- For an `infra` or `docs` task that would take you a handful of tool calls, such as a one-line docs or config change, the cheapest pick is you: a subagent first reads the change's artifacts in a new worktree and installs the dependencies there, which costs more than the task itself. Do it as an `integration` task: change its `type` in `tasks.md` and commit, so a resume keeps it.
- `fable`, `xhigh` and `max` cost several times more for a few points: launch them only with the owner's OK, whether you picked them or a tag suggested them.

## 3. Run the tasks

Repeat until only the final verification is left.

1. **What to start.** Run `plan.ts ready --max <n> --running <ids of what's running> --json`.
2. **Integration tasks**, which `ready` gives alone, once nothing is running. Do them yourself in the change worktree, such as installing dependencies. Run their `verify`, commit, and mark them done.
3. **User tasks.** Give the owner the exact steps or commands, gathering the ones that are ready into one message, and carry on with the rest meanwhile. Mark them done when the owner confirms.
4. **Subagent tasks.** For each one, launch the Agent tool in the background with:
   - `subagent_type`: the task's `agent` tag, or `general-purpose`. If the tag names an agent the project doesn't have, ask the owner.
   - `model` and `effort`: your pick for the task.
   - `isolation`: `"worktree"`.
   - `description`: `Task <id>` and a few words, such as `Task 1.2 summary day`, and `Review task <id>` for a review, so the usage table's rows name their tasks.
   - `prompt`: the task brief below.
   Then tell the owner what's running and stay available. Don't poll: each subagent's notification brings you back.
5. **When a subagent finishes**, take the finished tasks in id order. `merge.ts` runs the steps that need no judgment and stops where yours is needed; what it prints is what you judge.
   1. Read its report. If it's blocked or partial, see "When something fails".
   2. **TDD proof**, on `tdd` tasks: `merge.ts prove --task <id> --branch <its branch> --test "<the report's test command>"`. Don't take the report's word for the red: the tests must fail at the test commit, and for the reason the report gave, which the output's last lines show. Send the task back if it stops: when the branch changed files outside its `touches`, when its first commit isn't its test commit, or when the tests pass at the test commit, since then they don't test the new behavior. Send it with `SendMessage` while the subagent is still reachable, otherwise as a relaunch. A `test` task has no red to prove, since the behavior it tests was built by earlier tasks: its tests run with the merge, and in step 6.
      - The proof runs in the change worktree because it has the project's dependencies and ignored files, and the isolation above refuses git in the task's worktree. A copy made with `git archive` has neither, so every test in it fails for the wrong reason.
      - Give `--test` the command as it runs from the repo's root. If the report's command starts with a `cd` into the task's worktree, drop it: run there, the tests would see the task's finished code and pass.
   3. **Review**, on tasks that handle security, money, concurrency or data migrations, and on any you launched at effort `high` or above. The task's risk decides, not only its effort, since a cheap pick on a risky task is where a second look pays off most. Launch the `nen:task-reviewer` agent with the review brief below, at a model and effort you pick, no lower than the task's: review loses much of its catch at low effort. Blocking and important findings get fixed before the merge, with the same proof as a task: first a test that reproduces the finding and fails, committed alone, then the fix.
      - Ask the task's subagent with `SendMessage`. If it's gone, launch a new subagent, with `isolation: "worktree"`, whose brief starts with `git reset --hard <task branch>`. Its branch then replaces the task's.
      - Prove the fix with `merge.ts prove`, adding `--commit <the fix's test commit>`, and review again after a blocking finding.
      - Minor findings go in the change's summary.
   4. **Merge** into the change branch: `merge.ts merge --task <id> --branch <its branch> --test "<the report's test command>"`, without `--test` for a task that has no tests, such as a `docs` task. It checks the scope again first, since a review fix can change the branch and a task with no red skips the proof: if it stops there, send the task back as above. It runs the task's tests itself after the merge, so you don't rely on the report.
      - A conflict means some task's `touches` was wrong: the script aborts the merge. Stop, and go through the plan with the owner.
      - If the task's tests fail after the merge, the merge stays in place: find out why before you merge anything else.
   5. **`after-task`**: run the layers' `after-task` steps, if the schema has any, in the change worktree. Finish them before you merge another task, since two steps editing the same file at once would collide.
   6. **Mark and clean up**: `merge.ts done --task <id> --branch <its branch>`, outside the sandbox. It marks the task `- [x]` in `tasks.md`, commits that file, and removes the task's worktree and branch. One run can take several tasks and branches. A task is marked only after its `after-task` steps, so a resume knows which ones still need them. When it says a worktree has changes, look at them with the Read tool before you force anything: they may be work the report didn't mention.
6. **When a wave closes**, with nothing running, run together the tests of the tasks it merged and the tests related to the files it changed. A task can break a test outside its `touches`, such as one that compares a shared factory or a result field by field, and its own tests don't see it: without this, only the final check finds it, after other tasks have built on top. The files are `git diff --name-only <commit> HEAD` in the change worktree, from the change branch's commit when the previous wave closed, or before the first task for the first wave. Find their tests with the test runner's own mode where it has one, such as Jest's `--findRelatedTests <files>` or Bun's `bun test --changed=<commit>`, which takes that same commit, through the project's test script so its worker limits hold. Read the runner's `--help` before you decide it has no such mode: runners add one over time, and a mode that follows imports finds tests a guess can miss. Where the runner has no such mode, the tasks' own tests are what runs, and the final check catches the rest. If they fail, find the task that caused it and send it back before starting anything else.
7. Give the owner a short status: what merged, what's running, and what's waiting on them.

**When something fails.**
- A task comes back blocked or without green: relaunch it once with a stronger pick, usually one step up, effort first and then model, with the previous report in its brief. If it fails again, hold what depends on it, carry on with the rest, and ask the owner.
- The implementation shows a problem in the design or the specs: stop, and propose updating the artifacts before going on.
- A task isn't clear: ask. Don't guess.

**Resume.** When the change worktree already exists, enter it with `EnterWorktree` and its `path`, and skip the baseline once some task is marked done.
- For each leftover task worktree in `git worktree list`: if its branch has the task's commits and `merge.ts prove` passes, or `plan.ts scope` for a task with no red to prove, carry on from the review.
- Otherwise remove it and launch the task again.
- A task already merged into the change but not marked done stopped before its `after-task` steps: run its tests and those steps, then `merge.ts done` for it.
- The usage table reads only the sessions in its command. When this session picks up a run an earlier one started, add that session's id if you know it, separated by a comma, or say in the body that the table leaves the earlier part out.

## 4. Finish

1. Run `plan.ts untested`. Each scenario it lists either gets its test, as a fix task, or the owner confirms that an `infra`, `integration` or `user` task's `verify` checks it.
2. **`before-final`**: run the layers' `before-final` steps, if the schema has any, in the change worktree. They come before the final verification so that `scripts/check.sh` covers what they change.
3. **The final verification**, the last task, runs `scripts/check.sh` in the change worktree.
   - If it fails, find the task by the failing test, launch a fix subagent, and run the full check again.
   - The task is marked done only once the check passes.
4. Run OpenSpec's verify skill, `openspec-verify-change`, on the change, and fix what it finds the way review findings are fixed. A fix that changes behavior starts with a failing test. A refactor that doesn't has no red, so `scope` reports that its first commit isn't a test commit: that's expected there. If any fix changed code, run `scripts/check.sh` again.
5. Run OpenSpec's archive skill, `openspec-archive-change`, in the change worktree, so the change's specs move into `openspec/specs/` on the same branch, and commit. OpenSpec's CLI itself points agents to the skill for archiving.
6. Push the change branch, `git push origin <change branch>`, and open a pull request into the base, `gh pr create --base <base>`, after the default-branch check the git rules ask for. Without a hosting service, such as a local `origin`, there's no pull request: say so.
   - The title is a conventional commit.
   - The body has the change, its backlog ID and its base, the tasks with the model and effort each ran at and the time each subagent's notification reported, relaunches and reviews included, and `usage.ts`'s table, run right before you open the pull request, so picks can be compared across changes. Without a pull request, give the owner the table in your report. If `usage.ts` exits 2, leave the table out and say why. Then the reviews' minor findings, what the layers' steps changed, such as docs, the scenarios checked by hand, and the tests run.
   - It also says whether merging deploys. Take that from the project's `CLAUDE.md` or docs, and ask the owner if they don't say.
7. **Wait for CI.** The local check ran on one machine, in one time zone, in one go, so failures that depend on the runner or the hour show up only in CI. Tell the owner the pull request is open and its checks are running. Then run `gh pr checks <pr> --watch --fail-fast` in the background: its exit brings you back, so there's nothing to poll. Right after the pull request opens, gh may say that no checks were reported, even with `--watch`, because GitHub hasn't registered them yet. If the repo has a workflow that runs on pull requests, run the same command in the background after `sleep 30`, up to three times. If it still has no checks, or the repo has no such workflow, say so and go on.
   - **A failed check.** `gh pr checks <pr> --json name,state,link` gives each check's link. For a GitHub Actions job, the run's id is in that link: read `gh run view <run id> --log-failed`, and run the failing test in the change worktree.
   - **Passes here, fails there.** The difference is in the runner: compare its time zone, locale, system and tool versions with this machine's before you guess. A test that reads the local date and passes here, in a time zone behind UTC, but fails on a runner in UTC, is the usual case.
   - **The fix** goes the way the final verification's do: a fix subagent, with a failing test first when the fix changes behavior, one that sets the runner's condition, such as its time zone, so it fails here too. Then `scripts/check.sh`, a push, and another wait.
   - **When to stop.** After two rounds of fixes, report what still fails. A failure that isn't the change's, such as a runner outage, a missing secret, or another service's check the change doesn't touch, goes to the owner without a fix.
8. Run `scripts/dev/clean.sh` if it exists.
9. Leave the change worktree with `ExitWorktree` and `action: "keep"`: it can go once the owner merges.
10. Tell the owner, leading with what needs them: the pull request and its CI, pending user tasks, and anything left undone.

## Task brief

Fill in, for each subagent:

```
Task <id> of the OpenSpec change <change>, in the tdd-orchestrated flow.
First read the task guide and follow it: ${CLAUDE_SKILL_DIR}/task-guide.md

The task, with its tags:
<the task's lines from tasks.md>

Your worktree starts from the change branch, <branch>, at its latest commit.
Read: openspec/changes/<change>/design.md (<sections that apply>)
      openspec/changes/<change>/specs/<capability>/spec.md (<the scenarios it covers>)
Commit footers: Task: <id><, Refs: <backlog ID>>
Notes: <decisions from earlier tasks it needs, test helpers that exist, and anything else it can't find in the artifacts>
```

## Review brief

```
Review task <id> of the OpenSpec change <change> before it merges.

The task, with its tags:
<the task's lines from tasks.md>

Worktree: <path>, on <task branch>. Diff: <change branch>...<task branch>
Specs: openspec/changes/<change>/specs/<capability>/spec.md (<the scenarios it covers>)
Design: openspec/changes/<change>/design.md (<sections that apply>)
```

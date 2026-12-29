# A task for the other tool

Read this when the owner wants a task of the change done by the other tool's models: Gemini through Antigravity's `agy`, when you orchestrate in Claude Code, or Claude through `claude`, when you orchestrate in Antigravity. `launch.ts` gives the task to that tool's command line, `agy -p` or `claude -p`, in place of a subagent. The plan, the proof, the review and the merge stay as `SKILL.md` has them: only how the task is launched and followed changes.

## When

Only when the owner asks, when they OK the waves or later: "the docs tasks on Gemini", "task 2.1 with `claude -p`". Don't pick it yourself. A run in another tool's command line is one the owner can't watch or answer, and it spends another account's quota, so it's theirs to choose.

- In Antigravity, Claude's models are also among its own, for a swarm worker on Antigravity's quota. `antigravity.md` says which of the two the owner's words mean.
- Show the tool next to the model and effort of each task that goes there, in the plan the owner approves.
- Pick the model from that tool's own list: `agy models`, run outside the sandbox, where a Gemini model's effort is part of its name, or `claude --help`. A task's `model` and `effort` tags are in Claude's names, so read them as how much the task needs, and pick the cheapest model there that you expect to pass the task's check.
- The pick stays out of the task's tags, which take only Claude's names and efforts: `plan.ts check` refuses any other. On a resume, `launch.ts report` shows what already ran in another tool, and the owner says again where the tasks not launched yet go.
- `launch.ts` refuses a tool that isn't among the machine's tools, the choice `bun scripts/apply.ts --tools` saved, or isn't installed. Tell the owner, and don't install it.

## Launch

In step 3.4, for a task that goes to the other tool, run `launch.ts run` in place of the Agent tool, with the path `SKILL.md` gives for the script:

```
bun "<launch.ts>" run <change> --root <change worktree> --task <id> --tool <agy|claude> [--model <name>] [--effort <level>] [--minutes <n>] <<'BRIEF'
<the task brief from SKILL.md, filled in>
BRIEF
```

- Run it in the background, so its exit brings you back as a subagent's notification does, and outside the sandbox, since it adds a git worktree and each command line needs the network and its own sign-in.
- The brief goes on standard input, in a quoted heredoc so the shell expands nothing in it. Its line on the task guide needs the guide's full path: the other tool reads the file from disk.
- It makes the task's worktree, `.claude/worktrees/<change>-task-<id>` of the main checkout, on a new branch of the same name that starts at the change's latest commit, and copies in the ignored files `.worktreeinclude` lists. That branch is the one `merge.ts` takes.
- A run counts as one of the subagents running at once, and `free -h` applies the same.
- It stops a run after 30 minutes unless `--minutes` says otherwise. Give a long task more, rather than find it stopped.
- The run's events go to a log as they arrive, and the script prints the log's path when the run ends. The folder is `~/.cache/nen/launch/<repo>/<change>/`, with one file per run, `<task>.<run>.ndjson`: give the owner that path when they want to follow a run with `tail -f`.

## When it ends

The script prints the run's state, its branch and how many commits it left, its tokens, and the run's last message, which is the task's report.

- **Exit 0, finished.** Go on with step 3.5 as for a subagent: the report, `merge.ts prove`, the review, `merge.ts merge`, with `--branch <change>-task-<id>`. "Finished" says the run ended with an answer, not that the task is done: a report can still say blocked, and a run with no commits did nothing.
- **Exit 1, stopped or timed out.** Read the line that says why, and the lines it printed from the tool's errors. A run can't ask anyone: what a subagent would have asked comes back as its last message, as a tool call nobody could approve, which the script lists, or as a run that ended with no answer. Answer it with `launch.ts send`, which goes on with the same conversation in the same worktree, or treat it as a failed task, under "When something fails".
- **Exit 2.** Nothing was launched: a usage error, a git error, or a refusal that says what to do.
- **Sending a task back,** after a proof that stops or a review's findings: `launch.ts send <change> --root <change worktree> --task <id>`, with the message on standard input, in place of `SendMessage`. It keeps the run's model and effort unless you give others, which is also how a second try gets a stronger pick.
- **Starting a task again from nothing:** remove its worktree and its branch first, as the refusal says, then `launch.ts run`.
- **The review** stays in your own tool, with `nen:task-reviewer` and the review brief: the worktree and branch are the ones the script printed.
- **Cleaning up** is `merge.ts done`, as for any task: it removes the launched task's worktree and branch too.

## In the pull request

`usage.ts` reads only this session's transcripts, so it doesn't see these runs. Run `launch.ts report <change> --root <change worktree>` right before you open the pull request and put its table under `usage.ts`'s: a row for each run, with its tool, model, time and tokens, and its cost where the tool reports one. List the tasks that ran in another tool with the tool and model each ran on, next to the rest.

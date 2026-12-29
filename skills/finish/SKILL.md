---
name: finish
description: Finishes any change in a worktree regardless of how it was built - checks git status, updates docs/wiki/ via doc-writer and checks wiki links/orphans/size with lib/wiki.ts, removes any ephemeral .nen/changes/<name>/ folder, runs scripts/check.sh, pushes the branch, opens a pull request with usage table, watches CI (fixing runner failures for up to two rounds), and cleans up dev leftovers. Use whenever the user asks to finish, wrap up, ship, or open a PR for a change, or invokes /nen:finish. Don't use to start work (/nen:start) or run parallel task waves (/nen:orchestrate).
argument-hint: "[--base <branch>]"
allowed-tools:
  - Bash(bun "${CLAUDE_PLUGIN_ROOT}/lib/worktree.ts" *)
  - Bash(bun "${CLAUDE_PLUGIN_ROOT}/lib/wiki.ts" *)
  - Bash(bun "${CLAUDE_PLUGIN_ROOT}/lib/usage.ts" *)
---

# Finish a change

Close a change built with any method — direct prompt, `hola-ai`, `grill-me`, prototype, or `/nen:orchestrate` — using one consistent closing pipeline: clean git state, update `docs/wiki/`, remove ephemeral plan files, pass `scripts/check.sh`, open the pull request, and wait for CI.

## The tool you're in

This hatsu runs in Claude Code and in Antigravity's CLI, with the same steps. Before step 1, read the notes for your tool:

- In Claude Code: `${CLAUDE_SKILL_DIR}/claude-code.md`.
- In Antigravity: `antigravity.md`, in the folder of this `SKILL.md`, whose path Antigravity gave you with the skill.

## Fixed rules

- Never push to the default branch or merge into it: the owner merges the pull request.
- Never stage or delete untracked files you didn't create without asking the owner. Stage files by explicit path, never `git add -A` or `git add .`.
- Never run anything against production.
- If Docker doesn't respond, ask the owner to start Docker Desktop and wait.
- Conventional commits in English, with `Refs: <backlog ID>` footer when a backlog ID is set.

## 1. Verify worktree, base and deploy behavior

1. Confirm you are in a change worktree on a branch (not the main checkout, not on the default branch, not detached HEAD). If you are in the main checkout, stop and tell the owner to run `/nen:finish` inside the change worktree.
2. Resolve `<base>` and `<backlog>` in priority order:
   - Explicit `--base <branch>` from `$ARGUMENTS` (or the conversation).
   - `bun "${CLAUDE_PLUGIN_ROOT}/lib/worktree.ts" meta --json`, which reads `branch.<branch>.nen-base`, `branch.<branch>.nen-backlog` and `defaultBase`.
   - `Base:` / `Backlog:` header lines in `.nen/changes/<name>/plan.md` if one exists.
   - `defaultBase` (`origin/HEAD`). If none resolves, ask the owner.
3. Find out whether merging into `<base>` triggers a deploy, from `AGENTS.md`, `CLAUDE.md` or `docs/wiki/operations.md`. If none says, ask the owner once now so the run doesn't pause at the PR step.

## 2. Check git cleanliness

1. Run `git status --porcelain`.
2. If tracked files have uncommitted changes, summarize them and commit by explicit path with the owner's OK before moving on: `doc-writer` reads `git diff <merge-base>..HEAD`, so all code changes must be committed first.
3. If untracked files exist (for example, scratch notes or stories left by `hola-ai`, `grill-me`, or another skill), list them and ask the owner whether each should be committed, left ignored, or deleted.
4. Compute the merge-base against `origin/<base>` (`git merge-base origin/<base> HEAD`) and confirm there is at least one commit ahead (`git rev-list --count <merge-base>..HEAD`). If there are zero commits, stop and tell the owner.

## 3. Update `docs/wiki/` and run the wiki sensor

Skip this step only if the repo has no `docs/wiki/` directory (note that in the pull request).

1. Gather any lasting project decisions made during this change — with their reasons as actually stated in the conversation or in `.nen/changes/<name>/plan.md` — into a concise `Decisions from this session:` list, or `None.` if no lasting decision was made. Never invent reasons: a guessed reason reads as the owner's and misleads future changes.
2. Launch `doc-writer` (per your tool's notes) in the change worktree with this brief:
   ```
   Update docs/wiki/ for the change on branch <branch>.
   Diff: git diff <merge-base>..HEAD
   Docs you may edit: docs/wiki/**
   Decisions from this session:
   <bulleted decisions with reasons, or None.>
   Plan file (if present): <.nen/changes/<name>/plan.md, or none>
   Commit footers: <Refs: <backlog ID>, or none>
   ```
3. When `doc-writer` reports a commit, run `git show --stat HEAD` to verify it touched only files under `docs/wiki/**`. Keep any stale docs outside `docs/wiki/` that it reported for the pull request body.
4. Run `bun "${CLAUDE_PLUGIN_ROOT}/lib/wiki.ts" check`:
   - If it exits 1 (broken Markdown links or orphan pages unreachable from `docs/wiki/index.md`), send the findings back to `doc-writer` and re-check until it exits 0.
   - If it prints size warnings (pages over 200 lines), have `doc-writer` trim details that belong in code or tests. If trimming isn't enough and a page needs to be split into a folder with its own `index.md`, propose the split to the owner and wait for their OK before moving files.

## 4. Remove ephemeral change plan (if present)

If `.nen/changes/<name>/` exists on this branch, remove it now (after `doc-writer` has read it and before `scripts/check.sh` runs so the final check validates the exact tree that lands in the PR):

```bash
git rm -r .nen/changes/<name>
git commit -m "chore(<name>): remove change plan"
```

Include `Refs: <backlog ID>` in the commit message when a backlog ID is set.

## 5. Run the full check

1. Confirm `scripts/check.sh` exists. Without it, stop and suggest `/nen:kit`.
2. Run `scripts/check.sh` in the change worktree (following your tool's notes on long commands).
3. If it fails on a test that looks unrelated to the change, check out `origin/<base>` detached in the change worktree, run that single test, and switch back to `<branch>` before blaming the change: if it already fails on base, stop and report it to the owner. Otherwise fix the failure (test-first for behavior changes), commit, and rerun `scripts/check.sh` until green.

## 6. Push and open pull request

1. On the first push to this repo in a session, check that the default branch is protected (`gh ruleset check --default`). If it isn't protected, tell the owner once and draft the setup steps without changing settings yourself.
2. Push the change branch: `git push origin <branch>`.
3. Collect the token usage table (`lib/usage.ts`, per your tool's notes).
4. If the repo has a GitHub remote, open the pull request with `gh pr create --base <base>`:
   - **Title:** a conventional commit summarizing the change.
   - **Body:** summary of what changed (and backlog ID + base branch when non-default), what changed in `docs/wiki/` (or that nothing changed), any stale docs outside `docs/wiki/` noted by `doc-writer`, tests/checks run, whether merging deploys, and the usage table (plus any launcher table if tasks ran in another tool).
   - Without a hosting service (such as a local `origin`), skip creating a PR and report the pushed branch.

## 7. Wait for CI

The local check ran on one machine in one time zone, so runner-dependent issues only appear in CI.

1. Tell the owner the pull request is open and its checks are running.
2. Run `gh pr checks <pr> --watch --fail-fast` in the background (so its exit wakes you without polling). If GitHub reports no checks right after opening the PR and the repo has a workflow that triggers on pull requests, retry after `sleep 30`, up to three times. If the repo has no PR checks, note that and move on.
3. **On a failed check:**
   - Read `gh pr view <pr> --json statusCheckRollup` to get the failing run's `detailsUrl` (and its run ID), then inspect `gh run view <run id> --log-failed`.
   - Compare runner differences (timezone, locale, OS, tool versions) and reproduce locally.
   - Fix the issue (starting with a failing test that reproduces the runner condition when behavior changes), rerun `scripts/check.sh`, commit, push, and watch CI again.
   - Stop after two rounds of CI fixes, or immediately on failures outside the change (runner outage, missing secret, unrelated service).

## 8. Clean up and report

1. Run `scripts/dev/clean.sh` from the main checkout if it exists.
2. Finish the change worktree per your tool's notes (leave it in place until the owner merges).
3. Report to the owner, leading with what needs them: the pull request link and CI status, any stale external docs `doc-writer` flagged, and anything left undone.

# Finish in Antigravity

- **Placeholders.** Antigravity doesn't substitute `${CLAUDE_SKILL_DIR}`, `${CLAUDE_PLUGIN_ROOT}` or `$ARGUMENTS`, so fill them in yourself:
  - `${CLAUDE_SKILL_DIR}` is the folder of `SKILL.md` (the path Antigravity gave you with the skill, without the file name).
  - `${CLAUDE_PLUGIN_ROOT}` is the plugin root, two folders above `${CLAUDE_SKILL_DIR}`. `lib/worktree.ts`, `lib/wiki.ts` and `lib/usage.ts` live under `<plugin root>/lib/`.
  - `$ARGUMENTS` is what the owner typed after `/nen:finish`.
- **Sandbox.** In `auto` mode, run these with `BypassSandbox: true`:
  - `git` commands in the worktree (since `.git` points into `<main>/.git/worktrees/`), `lib/worktree.ts`, `lib/usage.ts` (reads `~/.gemini/antigravity-cli/brain/`), `gh` commands, and `scripts/dev/clean.sh`.
  - `lib/wiki.ts check` only reads files inside the workspace and runs inside the sandbox.
- **Long commands.** Per the global long-commands rule, redirect `scripts/check.sh` and `gh pr checks --watch` output to a temp file outside the repo (`log=$(mktemp); scripts/check.sh > "$log" 2>&1; echo "exit $? - output in $log"; tail -c 4000 "$log"`) so background task logs don't rewrite megabytes per second.
- **Launching `doc-writer` (step 3).** Use `invoke_subagent` with `TypeName: "doc-writer"` (no `nen:` prefix), `Role: "Update wiki"`, `Workspace: "inherit"`, and the brief from `SKILL.md` (reminding it to run `git` commands with `BypassSandbox: true`).
- **Usage table (step 6).** Run `bun "<plugin root>/lib/usage.ts" --tool agy --session <Conversation ID>` with `BypassSandbox: true`, using your own `Conversation ID` from your session context. Put its table in the PR body (or leave it out and say why if `usage.ts` exits 2).
- **Leaving the worktree (step 8).** There is no `ExitWorktree`. Tell the owner the change worktree stays until the pull request merges.

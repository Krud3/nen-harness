# Finish in Claude Code

- **Placeholders and permissions.** Claude Code fills in `${CLAUDE_SKILL_DIR}`, `${CLAUDE_PLUGIN_ROOT}`, `$ARGUMENTS` and `${CLAUDE_SESSION_ID}`, and `allowed-tools` lets `lib/worktree.ts`, `lib/wiki.ts` and `lib/usage.ts` run without a prompt.
- **Git isolation and sandbox.** Keep git commands plain and separate from inside the change worktree (don't use `git -C` to another checkout). `git push`, `gh ruleset check`, `gh pr create` and `gh pr checks` run outside the sandbox when network/auth require it; `lib/wiki.ts check` runs inside the sandbox.
- **Launching `doc-writer` (step 3).** Launch the `Agent` tool in the foreground (no `isolation`, so it works directly in the change worktree) with `subagent_type: "nen:doc-writer"`, `description: "Update wiki"`, and the brief from `SKILL.md`.
- **Usage table (step 6).** Run `bun "${CLAUDE_PLUGIN_ROOT}/lib/usage.ts" --session ${CLAUDE_SESSION_ID}` right before opening the pull request and include its table in the PR body (on a resume, add earlier session IDs separated by commas if known, or note that the table covers only this session). If `usage.ts` exits 2, leave the table out and say why.
- **Leaving the worktree (step 8).** Call `ExitWorktree` with `action: "keep"` so the worktree stays until the owner merges.

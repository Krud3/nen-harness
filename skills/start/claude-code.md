# Start in Claude Code

- **Placeholders and permissions.** Claude Code fills in `${CLAUDE_SKILL_DIR}`, `${CLAUDE_PLUGIN_ROOT}` and `$ARGUMENTS`, and `allowed-tools` lets `lib/worktree.ts` run without a prompt.
- **Sandbox.** `lib/worktree.ts add` writes to `.git/worktrees` and `.git/config` and fetches from `origin`, so run it outside the sandbox. `lib/worktree.ts base` and `meta` are read-only and run inside the sandbox.
- **Entering the worktree.** After `lib/worktree.ts add` creates `.claude/worktrees/<name>` (or when resuming an existing one), move the session into it with `EnterWorktree`, passing the worktree's path. From there, read `AGENTS.md`, `docs/wiki/` and `.claude/rules/` inside the worktree.

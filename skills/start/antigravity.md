# Start in Antigravity

- **Placeholders.** Antigravity doesn't substitute `${CLAUDE_SKILL_DIR}`, `${CLAUDE_PLUGIN_ROOT}` or `$ARGUMENTS`, so fill them in yourself:
  - `${CLAUDE_SKILL_DIR}` is the folder of `SKILL.md` (the path Antigravity gave you with the skill, without the file name).
  - `${CLAUDE_PLUGIN_ROOT}` is the plugin root, two folders above `${CLAUDE_SKILL_DIR}`. `lib/worktree.ts` lives at `<plugin root>/lib/worktree.ts`.
  - `$ARGUMENTS` is what the owner typed after `/nen:start`.
- **Sandbox.** Run `lib/worktree.ts add`, `git` commands in a worktree, and `scripts/dev/*` with `BypassSandbox: true`. `lib/worktree.ts base` and `meta` also need `BypassSandbox: true` when run inside a worktree whose `.git` points outside the workspace.
- **Where the session runs.** Antigravity CLI sessions stay in the directory where `agy` started. Check `pwd` against `lib/worktree.ts base --json` (which prints `main`):
  - **If you are in the main checkout:** check the base (`lib/worktree.ts base`), run `lib/worktree.ts add` to create `.claude/worktrees/<name>` (unless it already exists), then stop and tell the owner to continue inside the worktree with:
    ```bash
    nen-start <name>
    ```
    (passing `--base <branch>` or `--backlog <id>` if needed, or `cd <worktree> && agy -i "/nen:start <name>"` if `nen-start` isn't linked yet).
  - **If you are already inside `.claude/worktrees/<name>`** (started via `nen-start` or opened directly there): verify `lib/worktree.ts base`, install dependencies if needed, run `scripts/dev/clean.sh` and `scripts/dev/up.sh` from `<main>` if applicable, then continue straight to step 3 (load wiki and rules) and step 4 (brief and stop).

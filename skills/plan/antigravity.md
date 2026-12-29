# Plan in Antigravity

- **Placeholders.** Antigravity doesn't substitute `${CLAUDE_SKILL_DIR}`, `${CLAUDE_PLUGIN_ROOT}` or `$ARGUMENTS`, so fill them in yourself:
  - `${CLAUDE_SKILL_DIR}` is the folder of `SKILL.md` (the path Antigravity gave you with the skill, without the file name). `templates/plan.md` and `templates/tasks.md` live there.
  - `${CLAUDE_PLUGIN_ROOT}` is the plugin root, two folders above `${CLAUDE_SKILL_DIR}`. `lib/plan.ts` lives at `<plugin root>/lib/plan.ts`.
  - `$ARGUMENTS` is the change name, if given after `/nen:plan`.
- **Sandbox.** `lib/plan.ts check` reads only files inside the workspace and runs inside the sandbox.
- **Next step.** Once `lib/plan.ts check` passes:
  - If you are already inside `.claude/worktrees/<name>`, tell the owner they can run `/nen:orchestrate <name>` right here.
  - If you are in the main checkout, recommend running `nen-orchestrate <name>` from the repo root (adding `--base <branch>` if needed) so Antigravity starts inside `.claude/worktrees/<name>`.

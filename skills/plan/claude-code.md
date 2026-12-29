# Plan in Claude Code

- **Placeholders and permissions.** Claude Code substitutes `${CLAUDE_SKILL_DIR}`, `${CLAUDE_PLUGIN_ROOT}` and `$ARGUMENTS`, and `allowed-tools` lets `lib/plan.ts` run without a prompt.
- **Sandbox.** `lib/plan.ts check` only reads `.nen/changes/<name>/` and runs inside the sandbox.
- **Next step.** Once `lib/plan.ts check` passes, tell the owner they can run `/nen:orchestrate <name>` to execute the waves.

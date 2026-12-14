---
name: kit
description: Placeholder for /nen:kit, which isn't ported to Antigravity yet. It only says so.
disable-model-invocation: true
---

# kit, not ported to Antigravity yet

`/nen:kit` sets up a repository with the owner's per-repo kit. Today it writes Claude Code's files: `CLAUDE.md`, `.claude/settings.json` and `.claude/rules/`. Antigravity reads `AGENTS.md` and `.agents/` instead, and the kit doesn't write those yet.

Tell the user that this hatsu isn't ported to Antigravity yet and that the kit can be applied from Claude Code, then stop. Don't follow the Claude Code version in this plugin's `skills/kit/` folder.

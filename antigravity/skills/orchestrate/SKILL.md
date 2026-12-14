---
name: orchestrate
description: Placeholder for /nen:orchestrate, which isn't ported to Antigravity yet. It only says so.
disable-model-invocation: true
---

# orchestrate, not ported to Antigravity yet

`/nen:orchestrate` applies an OpenSpec change with subagents. Today it's written for Claude Code: it launches subagents with Claude Code's Agent tool, picks Claude's models and efforts for them, and reads Claude Code's transcripts. None of that works here.

Tell the user that this hatsu isn't ported to Antigravity yet and that the change can be applied from Claude Code, then stop. Don't follow the Claude Code version in this plugin's `skills/orchestrate/` folder, and don't apply the change another way unless the user asks for one.

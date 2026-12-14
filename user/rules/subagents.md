---
trigger: manual
description: Claude Code only. How to pick each subagent's model and effort there.
---

# Subagents

- Each subagent's model and effort come from its task, not from this session's. Choose them
  yourself: a task's tags, such as an OpenSpec task's, are a suggestion, and an agent's
  definition sets them when it has them. Pass them on the Agent call, but leave out what the
  definition should set: a per-call value overrides it. A fork can't change either.

<!-- Sources, checked 2026-12-08: model order, effort field and per-call parameter, forks:
https://code.claude.com/docs/en/sub-agents ; the session's effort doesn't apply to a subagent
on another model: https://code.claude.com/docs/en/model-config -->

- Start at the lowest model and effort you expect to pass the task's check. If the result
  fails, retry once a step up: effort first, then model.
- Measured, worth weighing: review and defect hunting lose a lot at low effort, and `haiku`
  at low effort skips searches and checks on long tasks. `xhigh`, `max` and `fable` cost
  several times more for a few points: use them only when the user asked for them or
  approved a plan that names them.

<!-- Sources, checked 2026-12-08: low first and failures re-run at high, defect search at low,
xhigh and Fable cost per task:
https://platform.claude.com/docs/en/about-claude/models/optimizing-for-cost-and-intelligence ;
Haiku at low effort: https://platform.claude.com/docs/en/build-with-claude/effort -->

- When work repeats, propose turning it into something that lasts, and say where it
  would live (this project or the user's own setup): a skill for a procedure or a
  playbook, a script for steps that need no judgment, an agent definition for a role
  that keeps coming back, a hook for something that must happen every time. Signs:
  the user says it will repeat, they paste or explain the same steps again, or you
  find the same procedure in memory or the project's notes.

<!-- Source, checked 2026-12-08: https://code.claude.com/docs/en/features-overview
("Build your setup over time") -->

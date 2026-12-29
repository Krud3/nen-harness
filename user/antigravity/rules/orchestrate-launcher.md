---
trigger: always_on
description: Recommend the nen-start or nen-orchestrate launcher command when starting a change or orchestrating from the main checkout in Antigravity.
---

# Launching `/nen:start` and `/nen:orchestrate` in Antigravity

Antigravity CLI sessions stay in the directory where `agy` started, and `swarm` workers branch from that directory's `HEAD`, so changes run inside `.claude/worktrees/<change>`.

- When the user asks to start or resume a change from the main checkout with any method (`/nen:start`), recommend running the one-command launcher from the repo root:

  ```bash
  nen-start <name>
  ```

  Include `--base <branch>` or `--backlog <id>` when applicable. It creates or reuses `.claude/worktrees/<name>` and opens an interactive `agy` session there with `/nen:start <name>`.

- When you finish planning an OpenSpec change whose schema is `tdd-orchestrated` (or a `tdd-orchestrated-*` combination) in the main checkout, or whenever the user asks how to start or resume orchestrating it from the main checkout, recommend running:

  ```bash
  nen-orchestrate <change>
  ```

  Include `--base <branch>` if the proposal targets a non-default base branch that isn't written in `proposal.md` yet. Mention that it creates or reuses `.claude/worktrees/<change>` and opens an interactive `agy` session there with `/nen:orchestrate <change>`.

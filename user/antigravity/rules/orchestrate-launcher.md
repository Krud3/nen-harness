---
trigger: always_on
description: Recommend the nen-orchestrate launcher command once an OpenSpec change on tdd-orchestrated is ready to orchestrate from the main checkout.
---

# Launching `/nen:orchestrate` in Antigravity

Antigravity CLI sessions stay in the directory where `agy` started, and `swarm` workers branch from that directory's `HEAD`, so `/nen:orchestrate` runs inside `.claude/worktrees/<change>`.

When you finish planning an OpenSpec change whose schema is `tdd-orchestrated` (or a `tdd-orchestrated-*` combination) in the main checkout, or whenever the user asks how to start or resume orchestrating it from the main checkout, recommend running the one-command launcher from the repo root instead of running `/nen:orchestrate` inside the main checkout:

```bash
nen-orchestrate <change>
```

Include `--base <branch>` if the proposal targets a non-default base branch that isn't written in `proposal.md` yet. Mention that it creates or reuses `.claude/worktrees/<change>` and opens an interactive `agy` session there with `/nen:orchestrate <change>`.

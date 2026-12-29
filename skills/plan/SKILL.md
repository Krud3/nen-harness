---
name: plan
description: Turns the current conversation, ticket, notes, or output from any discovery method (chat, grill-me, hola-ai, prototype) into an ephemeral .nen/changes/<name>/plan.md and tasks.md validated by lib/plan.ts check, ready for /nen:orchestrate. Use whenever the user asks to plan an orchestrated change, break a feature into parallel TDD tasks, or invokes /nen:plan. Don't use for small single-session fixes (/nen:start) or to implement an existing plan (/nen:orchestrate).
argument-hint: "[name]"
allowed-tools:
  - Bash(bun "${CLAUDE_PLUGIN_ROOT}/lib/plan.ts" *)
---

# Plan an orchestrated change

Turn whatever understanding you already have — from a plain conversation, a ticket, `grill-me`, `hola-ai`, or a prototype — into two ephemeral files under `.nen/changes/<name>/`: `plan.md` and `tasks.md`, validated by `lib/plan.ts check` so `/nen:orchestrate` can run the tasks in parallel worktrees with TDD.

## The tool you're in

Before step 1, read the notes for your tool:

- In Claude Code: `${CLAUDE_SKILL_DIR}/claude-code.md`.
- In Antigravity: `antigravity.md`, in the folder of this `SKILL.md`, whose path Antigravity gave you with the skill.

## 1. Gather context without reinventing the wheel

1. Pick a short kebab-case `<name>` from `$ARGUMENTS` or the conversation (letters, digits, dots, dashes, underscores). Confirm it if you had to invent one.
2. Read `AGENTS.md` (or `CLAUDE.md`), `docs/wiki/index.md` and only the 1–2 area pages under `docs/wiki/` that apply, plus `docs/wiki/decisions.md` for constraints on this area.
3. Read every `.claude/rules/architecture-*.md` (and `.claude/rules/frontend.md` when touching UI) that covers files this change will touch.
4. Read the existing code and tests around the change so file paths, interfaces and sample outputs are real, not guessed.
5. Do **not** force an upfront interview if the design is already settled in the conversation. Only ask about genuinely blocking open questions whose answer would change the scenarios, file layout or task breakdown.

## 2. Write `.nen/changes/<name>/plan.md`

Start from `${CLAUDE_SKILL_DIR}/templates/plan.md`, written in the project's language. Keep it tight: task subagents read **only** `.nen/changes/<name>/plan.md`, `tasks.md` and project rules, so anything they need to know must be written here clearly.

- **Header (optional):** put `Backlog: <ID>` and/or `Base: <branch>` on the first lines before `#` when the change belongs to a tracker item or targets a non-default base branch.
- **`## Goal` (or `## Objetivo`):** what problem this solves and what stays out of scope.
- **`## Design` (or `## Diseño`):**
  - Exact files to create or change. Where `.claude/rules/architecture-*.md` applies, place each file in its declared part/layer; if a file fits no part, ask the owner instead of guessing.
  - Sample texts (dates, money, error messages) copied from the project's real formatters, not invented from memory, because tasks copy them into test assertions.
  - **Lasting decisions for `docs/wiki/decisions.md`:** state clearly any decision that outlives this change, with its reason, so `doc-writer` records it accurately at `/nen:finish` without widening local choices.
- **`## Scenarios` (or `## Escenarios`):** omit this section for pure refactors, tooling or docs changes that alter no observable behavior. Otherwise list concrete, verifiable outcomes — no `SHALL/MUST` or formal deltas required. Each scenario gets one observable outcome and a unique name, written as either:
  - `- **<scenario name>:** <observable input -> outcome>` or
  - `#### <scenario name>` with brief details underneath.

  One scenario, one behavior: split a scenario with two independent outcomes into two scenarios. Tasks cite each scenario by its exact name, and tests include that name so `lib/plan.ts untested` verifies coverage.

## 3. Write `.nen/changes/<name>/tasks.md`

Start from `${CLAUDE_SKILL_DIR}/templates/tasks.md`. Follow the format strictly so `lib/plan.ts` can parse every task and build parallel waves:

- Group tasks under `## N. Name` headings in dependency order.
- Each task is `- [ ] X.Y Description` (description in the project's language), followed by indented `- tag: value` bullets (tag names and values always in English, never nested checkboxes).
- **Tags:**
  - `type` *(required)*:
    - `tdd`: has logic; runs red → green → refactor in its own worktree. Requires `scenarios` and `touches`.
    - `test`: tests only, for cross-module or integration behavior earlier tasks built (no red proof). Requires `scenarios` and test-only `touches`.
    - `infra`: config/tooling with no automated logic tests. Requires `touches` and `verify`.
    - `docs`: documentation only. Requires `touches` and `verify`.
    - `integration`: run alone by the orchestrator in the change worktree (dependency installs, final verification). Requires `touches` (`—` if none) and `verify`.
    - `user`: run by the owner from exact commands/steps. Requires `verify`.
  - `model` *(optional, subagent tasks)*: `haiku`, `sonnet`, `opus` or `fable` (suggestion for the orchestrator; cheapest that will pass; `fable` only if the owner asks).
  - `effort` *(optional, subagent tasks)*: `low`, `medium`, `high`, `xhigh` or `max` (`xhigh`/`max` only for high uncertainty or when asked).
  - `agent` *(optional, subagent tasks)*: project-defined subagent name in `.claude/agents/`.
  - `touches` *(required except `user`)*: comma-separated files or globs created/changed (tests, migrations, generated and shared files included; `—` only on `integration` tasks that touch nothing).
  - `resources` *(optional)*: comma-separated shared resources only one running task may use (such as `local database`).
  - `after` *(required)*: comma-separated task IDs that must finish first, or `—`.
  - `scenarios` *(required on `tdd` and `test`; optional on `infra`/`integration`/`user` whose `verify` checks a scenario)*: exact scenario names from `plan.md`, separated by `;`.
  - `verify` *(required on `infra`, `docs`, `integration` and `user`)*: command or observable check proving the task is done.
- **Planning rules:**
  - Never create a separate "write tests" task for what a `tdd` task builds; tests come first inside the same `tdd` task.
  - A task changing a shared factory or result shape must include in `touches` any existing tests that compare that shape field by field.
  - Every scenario in `plan.md` must appear in at least one task's `scenarios`.
  - Shape tasks for parallelism: split by module/architecture part so independent tasks have non-overlapping `touches`, and move shared foundations into an early task.
  - Where `.claude/rules/architecture-*.md` applies, order tasks by dependency (e.g., adapters after the use case whose port they implement, features after entities).
  - Keep each task sized for one subagent session (~2–4 hours of human work at most).
  - The last task must be an `integration` task (`touches: —`, `after:` all preceding tasks) that runs `scripts/check.sh`. No earlier task runs `scripts/check.sh`.
  - Don't plan a `docs` task for `docs/wiki/`: `/nen:finish` updates `docs/wiki/` automatically once the change lands.

## 4. Validate and hand off

1. Run `bun "${CLAUDE_PLUGIN_ROOT}/lib/plan.ts" check <name>` (adding `--root <worktree>` if needed). Fix every reported problem or uncovered scenario until exit 0.
2. Show the owner the waves and confirm `.nen/changes/<name>/plan.md` and `tasks.md` are ready.
3. Follow your tool's notes for how to start `/nen:orchestrate <name>` next (don't start implementing here unless the owner explicitly asks to run `/nen:orchestrate`).

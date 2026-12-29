# Phase 10: Wiki and method-agnostic workflow

Settled on 2026-12-28.

## Why

Until phase 9, the harness treated OpenSpec (`openspec/specs/` and `openspec/context/vision.md`) as every project's source of truth and locked `/nen:kit` and `/nen:orchestrate` to one methodology (`tdd-orchestrated`). Research in `.claude/research/spec-driven-development-alternatives.md` and day-to-day work pointed to choosing the method per change — a direct fix with a failing test, an XP pair workflow such as `hola-ai`, a design interview such as `grill-me`, a prototype, or `/nen:orchestrate` — on top of a single, method-agnostic knowledge base.

## Settled decisions

- **Scope and order.** One phase in three sequential blocks, each designed, tested and merged in its own pull request:
  1. **Block 1 (plugin `0.25.0`):** wiki structure and templates, the wiki sensor (`lib/wiki.ts` and the `tests/wiki.test.ts` kit template), and `/nen:kit` updated to install the wiki and drop OpenSpec setup.
  2. **Block 2 (plugin `0.26.0`):** method-agnostic change lifecycle — `/nen:start`, `/nen:finish`, shared scripts moved into `lib/`, `doc-writer` adapted to `docs/wiki/**`, and `~/.local/bin/nen-start` for Antigravity.
  3. **Block 3 (plugin `0.27.0`):** `/nen:plan`, the own ephemeral format `.nen/changes/<name>/` (`plan.md` + `tasks.md`), `/nen:orchestrate` decoupled from OpenSpec and delegating close to `/nen:finish`, and full removal of OpenSpec from the harness (`user/openspec/`, `scripts/schema-build.ts`, `apply.ts`, `machine.ts`, `settings.json`, and architecture-migration steps in `skills/kit/SKILL.md`).

  Chosen over splitting Block 3 into a separate phase 11, over keeping OpenSpec as a legacy mode alongside `.nen/changes/` (the owner has few repos on OpenSpec and will migrate them, starting with SAPERE on a branch), and over bumping Block 3 to `1.0.0` (kept at `0.27.0` until the SAPERE migration proves stable). OpenSpec stays intact in `apply.ts`, `machine.ts`, `settings.json` and `/nen:orchestrate` until Block 3 so nothing breaks between Block 1 and Block 3.

- **Wiki as permanent truth.** Each repo keeps its wiki under `docs/wiki/`:
  - Started by `/nen:kit` with two files: `docs/wiki/index.md` (short project overview, map of areas and cross-cutting links) and `docs/wiki/decisions.md` (replaces `openspec/context/vision.md`: dated decisions with reasons, marking overturned ones as superseded, splitting by year or into linked ADR files when long).
  - `docs/wiki/areas/` and `docs/wiki/operations.md` are created on demand when there is real content, never empty.
  - **Boundary:** code, automated tests and architecture checks remain the exact executable truth of behavior. The wiki holds only what code does not tell cheaply: system map/index, domain rules and invariants, lasting decisions and operational constraints. Pages point to code and tests via Markdown links rather than duplicating field lists or scenarios, and rewrite rules in place rather than appending history.
  - **Scaling:** when a page grows past ~150–200 lines from real domain growth, it promotes into a folder with its own short `index.md` and cohesive sub-pages.
  - Chosen over `wiki/` at the repo root (extra top-level folder), over `docs/index.md` directly (mixes non-wiki docs into the orphan check), and over mirroring full Given/When/Then specs in markdown (prose drift and maintenance tax on light workflows).

- **Wiki sensor (two parts).**
  - **In each repo (`tests/wiki.test.ts`, adapted to the project's runner from a kit template, same pattern as architecture tests):** runs in `scripts/check.sh` and CI, and fails hard on:
    - broken Markdown links `[text](target)` outside fenced code blocks (resolving relative to the `.md` file, accepting both files and folders, stripping `#anchors`, and ignoring external `http(s)://`, `mailto:` and bare `#anchor` links);
    - orphan pages — any `.md` file under `docs/wiki/` not reachable by traversal from `docs/wiki/index.md` (with folder links resolving to `index.md`).
  - **In the plugin (`lib/wiki.ts`, Bun):** runs the same link and orphan checks plus a soft warning on pages over 200 lines, called by `/nen:finish` so `doc-writer` trims redundant detail or asks before splitting a page into a folder.
  - Chosen over a single Bun script inside every repo, which would require Bun in CI on non-Bun stacks, and over failing CI hard on line count.

- **Shared plugin scripts (`lib/`).** Checked against official docs on 2026-12-28:
  - Claude Code substitutes `${CLAUDE_PLUGIN_ROOT}` in both `SKILL.md` content and Bash rules in `allowed-tools` ([skills](https://code.claude.com/docs/en/skills)), and warns that a top-level `bin/` directory prevents installation on claude.ai and Cowork ([manifest reference](https://code.claude.com/docs/en/plugins/manifest-reference)).
  - Antigravity unpacks the whole plugin repo into `~/.gemini/config/plugins/<name>/` and references helper scripts relative to the plugin/skill directory ([build plugins](https://antigravity.google/docs/build-plugins/)).
  - Shared runtime helpers (`lib/wiki.ts`, and in Block 2 `lib/worktree.ts` and `lib/usage.ts`) live in `lib/` at the repo root, tracked in `PLUGIN_FOLDERS` in [scripts/check-version.ts](../../scripts/check-version.ts).

- **Method-agnostic change lifecycle (Block 2).**
  - Two separate hatsus: `/nen:start` (checks base branch, creates/reuses `.claude/worktrees/<name>` on `change/<name>` with `--no-track` and `.worktreeinclude`, stores `branch.<branch>.nen-base` and optional `nen-backlog` in local git config, runs `scripts/dev/up.sh` if present, reads `docs/wiki/index.md` and relevant area pages, and hands control back) and `/nen:finish` (checks git status with the owner, runs `doc-writer` + `lib/wiki.ts`, deletes `.nen/changes/<name>/` if present, runs `scripts/check.sh`, checks default-branch protection, pushes, opens the PR with usage table, watches CI for up to 2 fix rounds, and runs `scripts/dev/clean.sh`).
  - External methods (`hola-ai`, `grill-me`, direct prompts, prototypes) need no git tracking for their working notes; `/nen:finish` lists untracked files and asks rather than staging or deleting them silently.
  - `doc-writer` may edit freely inside `docs/wiki/**` (never outside; reports stale external docs in the PR). `/nen:finish` passes `git diff <base>..HEAD` plus an explicit `Decisions from this session:` block from the conversation or `plan.md` so `doc-writer` records lasting decisions without inventing reasons. If `lib/wiki.ts` flags a page over 200 lines, `doc-writer` trims redundant detail and asks before promoting a file into a folder + `index.md`.
  - `~/.local/bin/nen-start <name> [--base <branch>]`, linked by `apply.ts` for Antigravity, creates/reuses `.claude/worktrees/<name>` and launches `agy -i "/nen:start <name>"` inside it, sharing launcher code with `nen-orchestrate`.

- **Own change format and OpenSpec removal (Block 3).**
  - `.nen/changes/<name>/` holds two ephemeral files while an orchestrated change is in flight: `plan.md` (optional `Backlog:`/`Base:` header, objective, design with file layout and lasting decisions, and optional verifiable scenarios without `SHALL/MUST`, delta headers or `capability ›` prefixes) and `tasks.md` (same task tags `plan.ts` validates, citing plain scenario names). Deleted in `/nen:finish` right after `doc-writer` runs and before `scripts/check.sh`.
  - `/nen:plan [name]` turns whatever context is already in the session + `docs/wiki/` + `.claude/rules/architecture-*.md` into `.nen/changes/<name>/plan.md` + `tasks.md` validated by `plan.ts check`.
  - `user/antigravity/rules/linked-skills.md` stays in the harness (reworded away from OpenSpec), because other skill installers such as `npx skills add` also link into `~/.agents/skills/`.
  - One-time WSL cleanup commands for old `~/.local/share/openspec/schemas/tdd-orchestrated*` and `~/.claude/skills/openspec-*` will be listed in Block 3's handoff rather than adding permanent migration code to `apply.ts`.

## Block 1: Wiki, sensor and `/nen:kit` (plugin `0.25.0`)

Built on 2026-12-28:

- **[lib/wiki.ts](../../lib/wiki.ts)** and its unit tests in [scripts/wiki.test.ts](../../scripts/wiki.test.ts): checks broken Markdown links outside fenced and inline code, orphan pages via BFS from `docs/wiki/index.md` (with folder links resolving to `index.md`), and soft size warnings over 200 lines (exit 0 on warnings, exit 1 on broken links/orphans/missing root).
- **[scripts/check-version.ts](../../scripts/check-version.ts)**: added `lib` to `PLUGIN_FOLDERS` so changes to shared plugin scripts require a version bump.
- **Kit templates:** added [wiki-index.template.md](../../skills/kit/templates/wiki-index.template.md), [wiki-decisions.template.md](../../skills/kit/templates/wiki-decisions.template.md) and [wiki.test.template.ts](../../skills/kit/templates/wiki.test.template.ts); updated [instructions.template.md](../../skills/kit/templates/instructions.template.md) to point at `docs/wiki/index.md` and method-agnostic work; removed the unused `vision.template.md`.
- **[skills/kit/kit.ts](../../skills/kit/kit.ts)**, **[skills/kit/SKILL.md](../../skills/kit/SKILL.md)**, **[antigravity.md](../../skills/kit/antigravity.md)** and **[claude-code.md](../../skills/kit/claude-code.md)**: replaced OpenSpec checks with `docs/wiki/` checks (reporting missing `index.md` / `decisions.md`, missing `docs/wiki/index.md` pointer in instructions, and any leftover `openspec/` folder as a migration nudge).
- **Verification:**
  - `bun test scripts/`: 559 tests passing across 16 files (including `scripts/wiki.test.ts` and the `wiki test reference` group in `scripts/kit.test.ts`).
  - `claude plugin validate .` and `agy plugin validate .`: both passed with no new warnings (`lib/` accepted cleanly).
  - Local throwaway repo trial: `kit.ts --write` + wiki templates + `tests/wiki.test.ts` wired into `scripts/check.sh` passed cleanly, second dry run reported nothing left to add, `lib/wiki.ts check` warned on a 210-line page with exit 0 while `check.sh` stayed green, and planting a broken link failed `check.sh`.
  - Not run yet: paid LLM trigger evals on the updated `/nen:kit` description (left for the owner's call).

## Block 2: Method-agnostic change lifecycle (plugin `0.26.0`)

Built on 2026-12-28:

- **Shared runtime scripts in `lib/`:** moved `worktree.ts` and `usage.ts` out of `skills/orchestrate/` into [lib/worktree.ts](../../lib/worktree.ts) and [lib/usage.ts](../../lib/usage.ts), updated `/nen:orchestrate` (`SKILL.md`, `claude-code.md`, `antigravity.md`, `launch.ts`, `start-agy.ts`) to use `${CLAUDE_PLUGIN_ROOT}/lib/` and `../../lib/`.
- **Branch metadata in [lib/worktree.ts](../../lib/worktree.ts):** `add` accepts `--backlog <id>` and stores `branch.<branch>.nen-base` (and `nen-backlog` when given) in local git config; new `meta` subcommand reads them alongside `defaultBase`; exported `ensureWorktreeOf` and `ensureBasePushed` so both launchers share them.
- **`/nen:start` and `/nen:finish`:** added [skills/start/](../../skills/start/) (`SKILL.md`, `claude-code.md`, `antigravity.md`, executable `start-agy.ts`) and [skills/finish/](../../skills/finish/) (`SKILL.md`, `claude-code.md`, `antigravity.md`), plus unit tests in [scripts/nen-start.test.ts](../../scripts/nen-start.test.ts).
- **Antigravity launcher:** [scripts/apply.ts](../../scripts/apply.ts) now symlinks `~/.local/bin/nen-start` alongside `~/.local/bin/nen-orchestrate` (and cleans up both on `remove` or when dropping `agy`), and [user/antigravity/rules/orchestrate-launcher.md](../../user/antigravity/rules/orchestrate-launcher.md) recommends `nen-start` for method-agnostic starts from the main checkout.
- **`doc-writer` updated for `docs/wiki/**`:** updated [agents/doc-writer.md](../../agents/doc-writer.md) and [agents/claude/doc-writer.md](../../agents/claude/doc-writer.md) so `/nen:finish` passes `git diff <merge-base>..HEAD` plus `Decisions from this session:` and `doc-writer` edits only `docs/wiki/**`, reports stale docs outside it, never invents reasons, and asks before splitting an oversized page into a folder + `index.md` (keeping legacy `tdd-orchestrated-docs` support until Block 3).
- **Verification:**
  - `bun test scripts/`: 566 tests passing across 17 files (including `scripts/nen-start.test.ts` and `meta`/`nen-base`/`nen-backlog` tests in `scripts/worktree.test.ts`).
  - `claude plugin validate .` and `agy plugin validate .`: both passed with 5 skills (`start`, `finish`, `kit`, `orchestrate`, `humanizador`) and 2 agents (`doc-writer`, `task-reviewer`), no new warnings (`skills/start/SKILL.md` is 4,626 bytes; `skills/finish/SKILL.md` is 8,610 bytes).
  - Throwaway repo trial on a non-default `integration` base branch: `worktree.ts add` + `meta` + method-agnostic commit + wiki update + `lib/wiki.ts check` + `scripts/check.sh` all passed while leaving an untracked scratch file untouched.
  - Not run yet: paid LLM trigger evals on `/nen:start` and `/nen:finish` descriptions (left for the owner's call).

## Block 3: `/nen:plan`, `.nen/changes/` and OpenSpec removal (plugin `0.27.0`)

Built on 2026-12-29:

- **Planner in `lib/`:** replaced `skills/orchestrate/plan.ts` with [lib/plan.ts](../../lib/plan.ts) reading `.nen/changes/<change>/plan.md` and `tasks.md`; exports `parsePlanMeta` (`Backlog:`/`Base:`), `parseTasks`, and `readPlanScenarios` (accepting both `#### Scenario: <name>` / `#### <name>` and `- **<name>:** ...` bullets under `## Scenarios` / `## Escenarios` while skipping fenced code blocks, with plain scenario names and no `capability ›` prefix; excludes `.nen/` from `testFiles`). Updated [skills/orchestrate/merge.ts](../../skills/orchestrate/merge.ts), [skills/orchestrate/start-agy.ts](../../skills/orchestrate/start-agy.ts), and tests (`plan.test.ts`, `merge.test.ts`, `start-agy.test.ts`, `launch.test.ts`).
- **New `/nen:plan` hatsu:** added [skills/plan/](../../skills/plan/) (`SKILL.md`, `claude-code.md`, `antigravity.md`, `templates/plan.md`, `templates/tasks.md`) to turn session context, `docs/wiki/` and `.claude/rules/architecture-*.md` into `.nen/changes/<change>/plan.md` + `tasks.md` validated by `lib/plan.ts check`.
- **Decoupled `/nen:orchestrate`, agents and kit:** rewrote [skills/orchestrate/SKILL.md](../../skills/orchestrate/SKILL.md) (13,247 bytes), [antigravity.md](../../skills/orchestrate/antigravity.md), [claude-code.md](../../skills/orchestrate/claude-code.md), [task-guide.md](../../skills/orchestrate/task-guide.md) and [other-tool.md](../../skills/orchestrate/other-tool.md) to operate on `.nen/changes/<change>/` and delegate Step 4 closing to `/nen:finish`; updated [agents/task-reviewer.md](../../agents/task-reviewer.md), [agents/claude/task-reviewer.md](../../agents/claude/task-reviewer.md), [agents/doc-writer.md](../../agents/doc-writer.md) and [agents/claude/doc-writer.md](../../agents/claude/doc-writer.md) (removing the legacy OpenSpec docs layer section); updated [skills/kit/SKILL.md](../../skills/kit/SKILL.md) architecture-migration steps to point to `/nen:plan`.
- **Full OpenSpec retirement:**
  - Deleted `user/openspec/`, `scripts/schema-build.ts` and `scripts/schema-build.test.ts`.
  - Removed `Node`, `OpenSpec`, `openspecReady` and OpenSpec skill filtering from [scripts/machine.ts](../../scripts/machine.ts), [scripts/fake-tools.ts](../../scripts/fake-tools.ts) and [scripts/machine.test.ts](../../scripts/machine.test.ts).
  - Removed schema building, profile checking and OpenSpec global skill setup from [scripts/apply.ts](../../scripts/apply.ts) and [scripts/apply.test.ts](../../scripts/apply.test.ts) (and extended `apply.test.ts`'s 24,000-byte skill body check to cover `kit`, `start`, `finish`, `plan`, `orchestrate`).
  - Removed all 7 `openspec` allow rules from [user/settings.json](../../user/settings.json) and [user/antigravity/settings.json](../../user/antigravity/settings.json).
  - Kept and reworded [user/antigravity/rules/linked-skills.md](../../user/antigravity/rules/linked-skills.md) for general linked skill installers (e.g., `npx skills add`), updated [user/antigravity/rules/orchestrate-launcher.md](../../user/antigravity/rules/orchestrate-launcher.md) for `.nen/changes/` and `/nen:plan`, and generalized [user/rules/subagents.md](../../user/rules/subagents.md).
- **One-time WSL cleanup (run by owner after merging Block 3):**
  - `bun scripts/apply.ts` automatically removes the 7 `openspec` permission rules from both settings files via `settings-merge.ts`.
  - Leftover OpenSpec schemas and global skills are cleaned once by hand:
    ```bash
    rm -rf ~/.local/share/openspec/schemas/tdd-orchestrated* ~/.claude/skills/openspec-* ~/.gemini/config/skills/openspec-*
    # Optional if OpenSpec is no longer needed globally:
    npm uninstall -g @fission-ai/openspec
    ```
- **Verification:**
  - `bun test scripts/`: 496 tests passing across 16 files (including agent-parity and 24,000-byte skill-body assertions in `scripts/apply.test.ts`).
  - `claude plugin validate .` and `agy plugin validate .`: both passed with 6 skills (`finish`, `humanizador`, `kit`, `orchestrate`, `plan`, `start`), 2 agents (`doc-writer`, `task-reviewer`), 1 MCP server, and no new warnings (`skills/plan/SKILL.md`: 7,662 bytes; `skills/orchestrate/SKILL.md`: 13,247 bytes).
  - Grep audit confirmed zero stray OpenSpec references outside the intentional `openspec/` migration reminder in `/nen:kit` and historical roadmap entries.
  - End-to-end throwaway repo trial: `.nen/changes/export-csv/` (`Backlog: BILL-142`, `Base: main`, both bullet and `####` scenarios) → `lib/worktree.ts add` + `meta` → `lib/plan.ts check` + `ready` → task red/green commits → `merge.ts prove` + `merge` (verifying `Task: 1.1` and `Refs: BILL-142` footers) + `done` → `lib/plan.ts untested` → `docs/wiki/` update + `lib/wiki.ts check` → remove `.nen/changes/export-csv/` → `scripts/check.sh` passed cleanly.
  - Not run yet: paid LLM trigger evals on `/nen:plan` and updated `/nen:orchestrate` descriptions (left for the owner's call).

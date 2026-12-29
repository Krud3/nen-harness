---
name: kit
description: Set up a repository with the owner's per-repo kit, or bring an existing one up to it - its AGENTS.md or CLAUDE.md, docs/wiki/ knowledge base and wiki test, .gitignore, project settings and rules, scripts/check.sh and its CI workflow, and a gitleaks pre-commit hook. Use when starting a new project, or when the owner asks to apply the kit to a repo.
argument-hint: "[repo]"
allowed-tools: Bash(bun "${CLAUDE_SKILL_DIR}/kit.ts" *)
---

# Per-repo kit

The kit sets up a repo the way the owner works. Its decisions and their reasons are in nen-harness's `docs/decisions/phase-4.md` and `docs/decisions/phase-10.md`. It never overwrites what a repo has: the project's settings are merged, every other file is created only when it's missing, and everything that needs judgment is shown to the owner before it's written.

Work in a worktree of the target repo, as the git rules say, so the kit reaches its default branch through a pull request. A brand-new repo with no commits can take the kit as its first commit.

## The tool you're in

This hatsu runs in Claude Code and in Antigravity's CLI, with the same steps. Each tool runs the kit's script its own way, so before step 1 read the notes for the one you're in:

- In Claude Code: `${CLAUDE_SKILL_DIR}/claude-code.md`.
- In Antigravity: `antigravity.md`, in the folder of this `SKILL.md`, whose path Antigravity gave you with the skill.

Which files a repo gets is a separate matter. It follows the tools this machine uses, not the one you're in: the script reads that choice and names the tools in its second line. A repo set up for both works in either.

## 1. See what's missing

Run the dry run from the repo, and tell the owner what it found in plain words, starting with the tools it writes for:

```bash
bun "${CLAUDE_SKILL_DIR}/kit.ts" $ARGUMENTS
```

It lists what it would add, what's already in place, and what's left for you and the owner. If it says it can't read a file here, your tool's notes say what to do.

## 2. Ask what needs judgment

One question at a time, each with a recommendation:

- **Stack.** The commands CI runs, in order: lint, typecheck, build and the full test suite, for every part of the project. What `check.yml` has to set up before them, such as Bun or Python. How many workers the test runner may use.
- **Stack variants**, which set the flags for step 3:
  - **A frontend:** the globs of its files, one `--frontend` each, and the architecture it follows, `--frontend-architecture`. As for the backend below, the repo's choice wins over the kit's default:
    - **An existing frontend:** ask whether the owner wants to move it to Feature-Sliced Design. FSD's own docs say to switch only when the current architecture is causing trouble, such as a change in one place breaking unrelated code, or new people slow to find their way, so recommend it only then. If not, `framework` or `other` describes what it follows. If so, the move is planned as a follow-up change after the kit merges: keep `--frontend`, which also writes the token rule, and leave out `--frontend-architecture`.
    - **A new frontend:** `fsd` for an application. With a framework, FSD's layers sit beside its routing, as the docs' guides show for Next.js. `framework` when a framework sets a structure FSD's guides don't cover, and `other` for a library or UI kit, which FSD isn't for, or another architecture the owner wants.
  - **A backend:** the globs of its files, one `--backend` each, and the architecture it follows, `--backend-architecture`. The repo's choice wins over the kit's default, which is a recommendation, never forced:
    - **An existing backend** already follows something, and that's the project's choice. Ask whether the owner wants to move it to hexagonal. If not, describe what it follows: `framework` for a framework's conventions, or `other` for its own structure. If so, the move is planned as a follow-up change after the kit merges: leave out `--backend` and `--backend-architecture`, since the change brings the rule and the test together with the moved code.
    - **A new backend:**
      - `framework` when a framework already sets the structure, such as Django or NestJS: putting hexagonal on top would fight it.
      - `hexagonal` when nothing sets the structure and the backend has business logic worth isolating, rules that decide something beyond storing and fetching rows. It lets most `tdd` tasks run with in-memory adapters without a shared database, splits files cleanly across tasks, and enforces the main boundary with a test.
      - `framework` when there is one, or `other`, for a thin CRUD backend, or one whose logic lives in the database, such as row-level security policies and SQL functions. Hexagonal's ports, mapping and in-memory fakes would protect little there, and logic in the database sits outside the hexagon.
      - `other` for another architecture the owner wants, such as layered or vertical slices, with or without a framework.

    Give the reason with the recommendation: it goes in `docs/wiki/decisions.md`. If the dry run found `.claude/rules/architecture-backend.md` or `architecture-frontend.md` already in place, the repo has chosen for that side: leave it.
  - **A backend in Docker:** `--docker`, which sets Claude Code's project settings for it.
  - **Local services the tests need**, such as a database: `--dev`. A stack whose own CLI drives Docker, such as Supabase's, also needs that CLI in `sandbox.excludedCommands`, for Claude Code: add it to `.claude/settings.json` with the owner.
  - **Claude Code plugins the project needs**, such as `vercel@claude-plugins-official` for a repo that deploys to Vercel: one `--plugin` each.
- **Backlog.** A tracker (GitHub issues, Jira, Azure Boards) with its project and divisions, or none.
- **Language.** The project's language, for the instructions file and `docs/wiki/`.

## 3. Write

With the owner's OK, and the flags the stack variants chose, before the repo:

```bash
bun "${CLAUDE_SKILL_DIR}/kit.ts" --write [--frontend <glob>... [--frontend-architecture <name>]] [--backend <glob>... --backend-architecture <name>] [--docker] [--dev] [--plugin <id>]... $ARGUMENTS
```

If the output says a write was blocked, your tool's notes say how to run it again.

## 4. Fill in with the owner

Show each diff before writing it.

- **`scripts/check.sh`:** replace its "no steps yet" lines with one `step "Name" command args` line per command CI runs, in order. Keep the lock at the top. It can call `scripts/dev/test.sh` for the suite: the lock isn't taken twice. Run it once.
- **Wiki (`docs/wiki/`):** the repo's permanent, method-agnostic knowledge base. Code and tests remain the exact truth of current behavior; the wiki holds the system map, domain rules and invariants, lasting decisions and operational constraints, so any work method can start from one place without duplicating prose.
  - If `docs/wiki/index.md` is missing, draft it with the owner in the project's language from `${CLAUDE_SKILL_DIR}/templates/wiki-index.template.md`.
  - If `docs/wiki/decisions.md` is missing, start it in the project's language from `${CLAUDE_SKILL_DIR}/templates/wiki-decisions.template.md`. Leave `docs/wiki/areas/` and `docs/wiki/operations.md` until there is real content, so no empty pages or broken links exist.
  - Write the wiki test for the project's runner from `${CLAUDE_SKILL_DIR}/templates/wiki.test.template.ts`: for Bun, `tests/wiki.test.ts`; for another runner such as pytest, Jest or Vitest, write the same two checks in its language (every Markdown link `[text](target)` outside fenced and inline code resolves inside the repo, and every `.md` page under `docs/wiki/` is reachable from `docs/wiki/index.md`, with folder links resolving to `index.md`). Keep line-count warnings out of this test: CI fails only on broken links and orphan pages. Make sure `scripts/check.sh` runs it, and run it once.
  - If the dry run noted an existing `openspec/` folder, offer to distill lasting domain rules and decisions from `openspec/` into `docs/wiki/` as part of migrating away from OpenSpec, and remove `openspec/` only with the owner's explicit OK.
- **Frontend**, with `--frontend`:
  - For a project that isn't in English, translate `.claude/rules/frontend.md`, keeping its frontmatter.
  - Write the raw color test for the project's runner and folders, starting from `${CLAUDE_SKILL_DIR}/templates/no-raw-colors.template.ts`: a `bun:test` file in `tests/`, for `src/` with the theme in `src/theme/`. Make sure `scripts/check.sh` runs it, and run it once: it passes, or it lists the raw colors to move into the theme.
- **Architecture**, with `--backend-architecture` or `--frontend-architecture`. Every session, reviewer and change plan reads `.claude/rules/architecture-backend.md` and `architecture-frontend.md`, so each has to say exactly what its side follows.
  - **hexagonal or fsd:** fill in the rule's placeholders: the layout line, and the test's command and file; for hexagonal, also the startup file, and whether each module has the parts' folders or they sit at the backend's root. For a project that isn't in English, translate the prose, keeping the frontmatter, the folder names and the code: the folders keep their English names in every project, so the test and the reviewer see the same names everywhere.
  - **The test,** for hexagonal or fsd, in `tests/architecture/`: copy `${CLAUDE_SKILL_DIR}/templates/architecture-imports.template.ts` as `imports.ts`, the module both tests read imports with, and start each side's `bun:test` file from its template, `architecture-hexagonal.template.ts` as `backend.test.ts` and `architecture-fsd.template.ts` as `frontend.test.ts`.
    - Set the side's folder, `BACKEND` or `FRONTEND`, and `TSCONFIG`. For hexagonal, `STARTUP`, relative to `BACKEND`. For FSD, the layers' folder names in `LAYERS`, such as `_app` and `_pages` with Next.js, and each module shared already has in `SHARED_GENERIC`, by the rule's line on what's generic. Business code found in shared goes on `SHARED_BUSINESS`, and the owner hears about it.
    - For hexagonal, each module added to `MODULES_THE_APPLICATION_MAY_IMPORT` is one the hexagon depends on, such as a money or validation library, so add only what the owner agrees to. Built-in modules that reach the file system, the network, a database or the shell stay out: that's a driven adapter's job.
    - `EXCEPTIONS` takes files or folders, relative to the side's folder, that belong to no part or layer, such as generated code.
    - The template doesn't follow `extends` in `tsconfig.json`: if the aliases live in an extended file, point `TSCONFIG` at it. A catch-all `"*"` alias makes every package look like a project file.
    - For another runner, such as pytest, write the same checks in its language: every file belongs to a part, and imports follow the rule. If the project already uses an import-boundary tool, such as Steiger for FSD, keep it and name its command in the rule instead.
    - Make sure `scripts/check.sh` runs it, and run it once: on a new project it passes.
  - **framework or other:** the kit wrote a stub. Write it with the owner, in the project's language: the architecture, its parts and their folders, what each part may depend on, and where framework code goes. For a framework, say to follow its conventions and list only the project's own additions. A test is optional: when the owner wants boundaries enforced, adapt a template's table, and name its command in the rule.
  - **Moving an existing backend to hexagonal, or an existing frontend to FSD:** don't switch the rule or test on in the kit's pull request, since the architecture test would fail `check.sh` before files move. Note the planned move in `docs/wiki/decisions.md` and plan it with `/nen:plan` under `.nen/changes/<change>/` once the kit merges (copying the rule and test templates as `.txt` files into `.nen/changes/<change>/` so typecheck/lint/tests skip them until the first `infra` task installs them):
    - A backend lands whole (every file in a part, dependencies pointing inward, `check.sh` green at merge).
    - A frontend moves in two stages, as FSD's docs recommend: first put every file in a layer, slice and segment, listing remaining import violations in `KNOWN_VIOLATIONS` and business modules parked in shared in `SHARED_BUSINESS`, so `check.sh` stays green while later changes shrink both lists to empty.
  - **Decision log:** record each side's architecture and its reason in `docs/wiki/decisions.md`, and for a frontend still moving, how many violations and business modules of shared its lists hold.
- **Rules in Antigravity**, when it's among the machine's tools. Antigravity loads a project's rules from the folders `.agents/rules.json` lists, and the kit lists `.claude/rules/` there, so both tools read the same files. It drops a rule that has no `trigger` in its frontmatter, without a message, and the report names each one. Add it with the owner, next to what the rule has:
  - A rule with `paths:` gets `trigger: model_decision` and a `description`, one quoted line that says what the rule is for and names its files, as the rules the kit writes do: `"The frontend's semantic tokens and mockup checklist. Apply when reading or changing files that match src/**/*.{ts,tsx}."` Antigravity shows the model that line from the start, and the model reads the rule when its work fits. `trigger: glob` looks like the closer match for `paths:`, but in `agy` 1.5.30 a glob rule never reached the model, so don't write it.
  - A rule with no `paths:` gets `trigger: always_on`.
- **Dev scripts**, with `--dev`: replace each script's "no steps yet" lines with the project's commands, and keep the frame around them. gestion-emhm's scripts are the reference:
  - `up.sh` runs `docker compose up -d --wait` and the migrations.
  - `test.sh` runs the tests in a throwaway container, `docker compose run --rm --no-deps`, against `$TEST_DB_NAME`, which the project's test settings read. Cap the test runner's workers.
  - `clean.sh` removes the project's one-off containers, by the labels `com.docker.compose.project` and `com.docker.compose.oneoff=True`, drops the test databases, removes the project's dangling images, and with `--all` recreates the development database empty. In a `while read` loop over the databases, give `docker compose exec` a `</dev/null`: otherwise it reads the loop's input, and only the first database is dropped.
  - A stack that can't give each worktree its own test run, like one local Supabase, says so in the instructions file.
  - With Docker Desktop on, run each one once.
- **Plugins**, with `--plugin`: if a plugin the project turns on is also on at user scope on this machine, offer `claude plugin disable <id> --scope user`, so it loads only where a project turns it on.
- **`.github/workflows/check.yml`:** add the stack's setup steps before the `scripts/check.sh` step. If the repo's CI already writes its steps inline, propose moving them into `scripts/check.sh`, as a change in that repo.
- **Instructions:** the file every session starts from. Which file holds them follows the machine's tools, and the report says what's missing.
  - **With Antigravity among the tools,** `AGENTS.md` holds them, since that's the file Antigravity reads. `CLAUDE.md` then only imports it, with `@AGENTS.md` on its first line and below it what Claude Code alone needs, such as a plugin's install line. The kit writes that `CLAUDE.md` when the repo has none.
  - **With Claude Code alone,** `CLAUDE.md` holds them.
  - **A new file** starts from `${CLAUDE_SKILL_DIR}/templates/instructions.template.md`. Write it in the project's language, under 200 lines, with only what an agent can't work out from the code.
  - **On an existing file,** add only the missing parts: the pointer to `docs/wiki/index.md` and `docs/wiki/decisions.md`, the Backlog and work-method lines, how every change reaches its base, `scripts/check.sh` and any dev scripts under Commands, and what to run after a fresh clone: `core.hooksPath`, and the install line for each plugin the project turns on.
  - **An existing `CLAUDE.md` in a repo that now needs `AGENTS.md`:** the report names the move, `git mv CLAUDE.md AGENTS.md`, which keeps the file's history. Show it to the owner and make it only with their OK, since it renames the file their sessions have read until now. Commit the move on its own: in one commit with the new `CLAUDE.md`, git no longer sees a rename, and `AGENTS.md` starts without the file's history. Then run step 3's command again, which writes the `CLAUDE.md` that imports it, and bring back under the import the lines only Claude Code needs.
- **Default branch:** if the repo has no remote yet, skip this: the git rules run the check before the first push. Otherwise run `gh ruleset check --default`. If nothing protects it, draft the steps for the owner: a ruleset with no deletion, no force push, a pull request with 0 approvals, and `Check`, the job in `check.yml`, as a required status check. Don't change the setting yourself.

## 5. Finish

Run the dry run again, with the same flags: it should have nothing left to add. Run `scripts/check.sh`. If gitleaks isn't installed, point the owner to https://github.com/Krud3/nen-harness#gitleaks. Then commit by explicit path, and open the pull request if the repo has a remote.

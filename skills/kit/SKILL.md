---
name: kit
description: Set up a repository with the owner's per-repo kit, or bring an existing one up to it - CLAUDE.md, .gitignore, project settings, scripts/check.sh and its CI workflow, a gitleaks pre-commit hook, and OpenSpec. Use when starting a new project, or when the owner asks to apply the kit to a repo.
argument-hint: "[repo]"
allowed-tools: Bash(bun "${CLAUDE_SKILL_DIR}/kit.ts" *)
---

# Per-repo kit

The kit sets up a repo the way the owner works. Its decisions and their reasons are in the nen-harness README, under "Settled in phase 4". It never overwrites what a repo has: the project's settings are merged, every other file is created only when it's missing, and everything that needs judgment is shown to the owner before it's written.

Work in a worktree of the target repo, as the git rules say, so the kit reaches its default branch through a pull request. A brand-new repo with no commits can take the kit as its first commit.

## 1. See what's missing

Run the dry run from the repo, and tell the owner what it found in plain words:

```bash
bun "${CLAUDE_SKILL_DIR}/kit.ts" $ARGUMENTS
```

It lists what it would add, what's already in place, and what's left for you and the owner.

## 2. Ask what needs judgment

One question at a time, each with a recommendation:

- **Stack.** The commands CI runs, in order: lint, typecheck, build and the full test suite, for every part of the project. What `check.yml` has to set up before them, such as Bun or Python. How many workers the test runner may use.
- **Stack variants**, which set the flags for step 3:
  - **A frontend:** the globs of its files, one `--frontend` each.
  - **A backend:** the globs of its files, one `--backend` each, and the architecture it follows, `--architecture`. The repo's choice wins over the kit's default, which is a recommendation, never forced:
    - **An existing backend** already follows something, and that's the project's choice. Ask whether the owner wants to move it to hexagonal. If not, describe what it follows: `framework` for a framework's conventions, or `other` for its own structure. If so, the move is an OpenSpec change, planned in step 4: leave out `--backend` and `--architecture`, since the change brings the rule and the test together with the moved code.
    - **A new backend:**
      - `framework` when a framework already sets the structure, such as Django or NestJS: putting hexagonal on top would fight it.
      - `hexagonal` when nothing sets the structure and the backend has business logic worth isolating, rules that decide something beyond storing and fetching rows. In this flow it pays off: in-memory adapters let most `tdd` tasks run without the shared database, each part's folder gives tasks files that don't overlap, and a test catches the main violation on every task.
      - `framework` when there is one, or `other`, for a thin CRUD backend, or one whose logic lives in the database, such as row-level security policies and SQL functions. Hexagonal's ports, mapping and in-memory fakes would protect little there, and logic in the database sits outside the hexagon.
      - `other` for another architecture the owner wants, such as layered or vertical slices, with or without a framework.

    Give the reason with the recommendation: it goes in the decision log. If the dry run found `.claude/rules/architecture.md` already in place, the repo has chosen: leave it.
  - **A backend in Docker:** `--docker`.
  - **Local services the tests need**, such as a database: `--dev`. A stack whose own CLI drives Docker, such as Supabase's, also needs that CLI in `sandbox.excludedCommands`: add it to `.claude/settings.json` with the owner.
  - **Plugins the project needs**, such as `vercel@claude-plugins-official` for a repo that deploys to Vercel: one `--plugin` each.
- **OpenSpec schema**, when the kit sets OpenSpec up: `tdd-orchestrated`, the owner's flow, or one of its combinations with layers. List the ones built on this machine with `openspec schema which --all --json`: those with `source: user`. `tdd-orchestrated-docs` adds the `docs` layer, whose `nen:doc-writer` agent updates the docs each change's design lists after every task, and the decision log once per change. Recommend it for a project with docs people or agents act on, such as setup or operations guides, and `tdd-orchestrated` otherwise.
- **Backlog.** OpenSpec, or a tracker (GitHub issues, Jira, Azure Boards) with its project and divisions.
- **Language.** The project's language, for `CLAUDE.md`, the decision log and OpenSpec's artifacts.
- **Who shares the repo.** A repo shared with a team or CI keeps OpenSpec's skills in the repo.

## 3. Write

With the owner's OK, and the flags the stack variants chose, before the repo:

```bash
bun "${CLAUDE_SKILL_DIR}/kit.ts" --write [--frontend <glob>]... [--backend <glob>... --architecture <name>] [--docker] [--dev] [--plugin <id>]... $ARGUMENTS
```

The sandbox protects `.claude/settings.json`. If the output says a write was blocked, run the same command again outside the sandbox.

## 4. Fill in with the owner

Show each diff before writing it.

- **`scripts/check.sh`:** replace its "no steps yet" lines with one `step "Name" command args` line per command CI runs, in order. Keep the lock at the top. It can call `scripts/dev/test.sh` for the suite: the lock isn't taken twice. Run it once.
- **Frontend**, with `--frontend`:
  - For a project that isn't in English, translate `.claude/rules/frontend.md`, keeping its `paths:`.
  - Write the raw color test for the project's runner and folders, starting from `${CLAUDE_SKILL_DIR}/templates/no-raw-colors.template.ts`: a `bun:test` file in `tests/`, for `src/` with the theme in `src/theme/`. Make sure `scripts/check.sh` runs it, and run it once: it passes, or it lists the raw colors to move into the theme.
- **Backend architecture**, with `--architecture`. Task subagents, the reviewer and each change's design all read `.claude/rules/architecture.md`, so it has to say exactly what this backend follows.
  - **hexagonal:** fill in the rule's placeholders: the startup file, the layout line, whether each module has the parts' folders or they sit at the backend's root, and the test's command and file. For a project that isn't in English, translate the prose, keeping `paths:`, the folder names and the code: the folders keep their English names in every project, so the test and the reviewer see the same names everywhere.
  - **The test,** for hexagonal: start from `${CLAUDE_SKILL_DIR}/templates/architecture.template.ts`, a `bun:test` file in `tests/`.
    - Set `BACKEND`, `STARTUP`, relative to `BACKEND`, and `TSCONFIG`.
    - Each module added to `MODULES_THE_APPLICATION_MAY_IMPORT` is one the hexagon depends on, such as a money or validation library, so add only what the owner agrees to. Built-in modules that reach the file system, the network, a database or the shell stay out: that's a driven adapter's job.
    - `EXCEPTIONS` takes files or folders, relative to `BACKEND`, that belong to no part, such as generated code.
    - The template doesn't follow `extends` in `tsconfig.json`: if the aliases live in an extended file, point `TSCONFIG` at it. A catch-all `"*"` alias makes every package look like a backend file.
    - For another runner, such as pytest, write the same two checks in its language: every backend file belongs to a part, and imports point into the application. If the project already uses an import-boundary tool, keep it and name its command in the rule instead.
    - Make sure `scripts/check.sh` runs it, and run it once: on a new backend it passes.
  - **framework or other:** the kit wrote a stub. Write it with the owner, in the project's language: the architecture, its parts and their folders, what each part may depend on, and where framework code goes. For a framework, say to follow its conventions and list only the project's own additions. A test is optional: when the owner wants boundaries enforced, adapt the template's parts and table, and name its command in the rule.
  - **Moving an existing backend to hexagonal:** once the OpenSpec step below has set up the repo and its schema, plan the move with the owner as any change, proposal, specs, design and tasks, in this branch. It merges with the kit, and `/nen:orchestrate` applies it afterwards.
    - Copy the two templates into the change's folder. The test's copy ends in `.txt`, so the project's typecheck, linter and test runner skip it:

      ```bash
      cp "${CLAUDE_SKILL_DIR}/templates/architecture-hexagonal.md" "openspec/changes/<change>/architecture-hexagonal.md"
      cp "${CLAUDE_SKILL_DIR}/templates/architecture.template.ts" "openspec/changes/<change>/architecture.template.ts.txt"
      ```

    - The spec states the architecture as requirements: every backend file belongs to a part, and dependencies point into the application. The design names the two copies and places each existing file in its part, since task subagents read only the change's artifacts.
    - Shape the tasks around a test that stays red until the last file moves. A `tdd` task has to end green, so these are `infra` tasks. The first writes the rule and the test from the copies and adds the test to `scripts/check.sh`, and its `verify` shows the test failing with the files still to move. Each task that moves code keeps the backend's existing tests passing, and its `verify` shows the test no longer lists what it moved. The final verification's `check.sh` passes only when nothing is left, so the move lands whole.
  - **Decision log:** record the architecture and its reason in `openspec/context/vision.md`, once the OpenSpec step below has started it.
- **Dev scripts**, with `--dev`: replace each script's "no steps yet" lines with the project's commands, and keep the frame around them. gestion-emhm's scripts are the reference:
  - `up.sh` runs `docker compose up -d --wait` and the migrations.
  - `test.sh` runs the tests in a throwaway container, `docker compose run --rm --no-deps`, against `$TEST_DB_NAME`, which the project's test settings read. Cap the test runner's workers.
  - `clean.sh` removes the project's one-off containers, by the labels `com.docker.compose.project` and `com.docker.compose.oneoff=True`, drops the test databases, removes the project's dangling images, and with `--all` recreates the development database empty. In a `while read` loop over the databases, give `docker compose exec` a `</dev/null`: otherwise it reads the loop's input, and only the first database is dropped.
  - A stack that can't give each worktree its own test run, like one local Supabase, says so in `CLAUDE.md`.
  - With Docker Desktop on, run each one once.
- **Plugins**, with `--plugin`: if a plugin the project turns on is also on at user scope on this machine, offer `claude plugin disable <id> --scope user`, so it loads only where a project turns it on.
- **`.github/workflows/check.yml`:** add the stack's setup steps before the `scripts/check.sh` step. If the repo's CI already writes its steps inline, propose moving them into `scripts/check.sh`, as a change in that repo.
- **`CLAUDE.md`:** start from `${CLAUDE_SKILL_DIR}/templates/CLAUDE.template.md`. Write it in the project's language, under 200 lines, with only what Claude can't work out from the code. On an existing file, add only the missing parts: the Backlog and Decisions lines, `scripts/check.sh` and any dev scripts under Commands, and what to run after a fresh clone: `core.hooksPath`, and the install line for each plugin the project turns on.
- **OpenSpec:** if it isn't set up:
  - If the dry run reported leftovers from OpenSpec before 1.0, show the owner each file and block it names, since init removes them without asking. Run init only with the owner's OK.
  - Run `openspec init --tools claude`. Add `--scope project` for a shared repo, and `--language "<language>"` for a project that isn't in English: it writes the language lines into the `context`. On the machine scope, init writes the skills to `~/.agents/skills/` and `~/.claude/skills/`, outside the repo, so run it outside the sandbox.
  - Point the `context` in `openspec/config.yaml` at `openspec/context/vision.md` with a line of text, under any language lines, and start that file from `${CLAUDE_SKILL_DIR}/templates/vision.template.md`, in the project's language.
  - Set `schema:` in `openspec/config.yaml` to the schema the owner chose: `tdd-orchestrated` or one of its combinations, whose changes `/nen:orchestrate` applies. If the dry run says the schema isn't built on this machine, the owner runs `bun scripts/apply.ts` from a nen-harness clone first.
- **OpenSpec on another schema:** in a repo that already uses OpenSpec, the dry run reports a schema other than `tdd-orchestrated` or one of its combinations. Tell the owner and leave it: moving a repo with work under way is a change in that repo, and each change keeps the schema it started with.
- **Default branch:** if the repo has no remote yet, skip this: the git rules run the check before the first push. Otherwise run `gh ruleset check --default`. If nothing protects it, draft the steps for the owner: a ruleset with no deletion, no force push, a pull request with 0 approvals, and `Check`, the job in `check.yml`, as a required status check. Don't change the setting yourself.

## 5. Finish

Run the dry run again, with the same flags: it should have nothing left to add. Run `scripts/check.sh`. If gitleaks isn't installed, point the owner to https://github.com/Krud3/nen-harness#gitleaks. Then commit by explicit path, and open the pull request if the repo has a remote.

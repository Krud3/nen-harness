# Handoff

A snapshot of where the work stands, for the next session. Updated on 2026-12-09, with phase 5's Context7 item done, the OpenSpec flow designed, its plugin `0.4.0` merged, its layer model designed and its plugin `0.5.0` built, in WSL. Update or replace it as phases are approved and built.

## Status

- Phases 0 to 4 are done. Phase 1 added the global rules in [user/rules/](../user/rules/), 11 files with one theme each, reviewed one by one with the owner, and [scripts/apply.ts](../scripts/apply.ts), which links them into the config folder.
- To install the rules, run `bun scripts/apply.ts` from the main checkout. Run from a worktree, it would link to a folder that disappears with the worktree; the script warns about that.
- Phase 2 added the empty `nen` plugin, [.claude-plugin/plugin.json](../.claude-plugin/plugin.json), and its `nen-harness` marketplace, [.claude-plugin/marketplace.json](../.claude-plugin/marketplace.json), with the decisions in the README. WSL has `0.3.0` from GitHub, installed by hand on 2026-12-09 with `claude plugin update nen@nen-harness`, which fails inside the sandbox and runs outside it; `0.2.1` had come in by auto-update. WSL is the only machine in use, and a native Linux, if it joins, installs with the README steps. Auto-update is on since the phase 3 base was applied. It hadn't fetched the marketplace between 2026-12-08 and 2026-12-09, so `0.2.0` came in by hand with `claude plugin update nen@nen-harness`, and there were no debug logs to say why.
- `claude plugin validate .` passes with two expected findings: the root `CLAUDE.md` isn't loaded as plugin context, and there's no LICENSE, which only Anthropic's plugin directory requires.
- Phase 3 added, with the decisions in the README under "Settled in phase 3":
  - [user/settings.json](../user/settings.json), the settings base, merged by `apply.ts` through [scripts/settings-merge.ts](../scripts/settings-merge.ts)
  - a new rule in [user/rules/git.md](../user/rules/git.md): check that the default branch is protected before the first push
  - [.github/workflows/version-check.yml](../.github/workflows/version-check.yml), which runs [scripts/check-version.ts](../scripts/check-version.ts) on every pull request
  - `bun scripts/apply.ts prune`, which leaves the permission lists exactly the base's
  - the sandbox, on in the base after a trial in a throwaway config
  - two production rules in [user/rules/production.md](../user/rules/production.md): Claude never changes production, and reads it only through read-only access set up per project
- On GitHub, the `main` ruleset is active, with `Plugin version bumped` as a required check. WSL has the base applied, sandbox included, and its old allow rules are gone.
- Tests: `bun test scripts/`. Applying and then removing the base on a copy of WSL's `settings.json` gave back the identical file.
- This repo follows its own rules. Work happens in a worktree under `.claude/worktrees/`, on its own branch, and reaches `main` through a pull request that the owner merges.
- The owner chats in English from 2026-12-08, to practice it.

## Next: phase 5, hatsus and MCP

- Done when the existing personal skills worth keeping become hatsus, and the base enables Context7's plugin.
- Scope and order, approved by the owner on 2026-12-09, in the README under "Settled in phase 5":
  1. Context7, done on 2026-12-09. The base enables `context7@claude-plugins-official` and allows its tools, merged in pull request #19, and blocks the `claude.ai context7` connector, on the `context7-connector` branch: the owner chose the block on 2026-12-09 over removing the connector from claude.ai or keeping both. On WSL the plugin is signed in, the user-level server and its key are gone, and `~/.claude/rules/context7.md` and the personal `context7-mcp` skill are in `~/.local/share/nen/backup/2026-12-09/`: the owner chose on 2026-12-09 to keep only [user/rules/docs.md](../user/rules/docs.md), with the server's own instructions. After the merge, `bun scripts/apply.ts` from the main checkout adds the block.
  2. The OpenSpec flow as a hatsu, designed with the owner on 2026-12-09, in the README under "OpenSpec flow": the schema `tdd-orchestrated` plans and the `/nen:orchestrate` hatsu applies. Build order, approved the same day:
     1. Plugin `0.4.0`, merged in pull request #22 on 2026-12-09: the schema's additions in `user/openspec/schemas/tdd-orchestrated/`, its build in `apply.ts` through [scripts/schema-build.ts](../scripts/schema-build.ts), and [skills/orchestrate/plan.ts](../skills/orchestrate/plan.ts), with no `SKILL.md` yet. The owner chose on 2026-12-09 to build the schema on each machine from the installed OpenSpec's `spec-driven`, instead of linking a copy, so upgrades come in and the repo carries no OpenSpec text. Tested in `scripts/schema-build.test.ts` and `scripts/plan.test.ts`: 190 tests across `scripts/`. The build from OpenSpec 2.3.0 passed `openspec schema validate` in a temporary data folder, and a throwaway change with it counted only the task checkboxes. `bun scripts/apply.ts` from the main checkout builds it on WSL; not run yet.
     2. Plugin `0.5.0`, on the `orchestrate` branch: `/nen:orchestrate` in [skills/orchestrate/SKILL.md](../skills/orchestrate/SKILL.md), its [task guide](../skills/orchestrate/task-guide.md), the [`nen:task-reviewer`](../agents/task-reviewer.md) agent, `plan.ts scope`, `worktree.baseRef: "head"` in the base, and the kit's switch to the schema, in `kit.ts` and its `SKILL.md`. 204 tests across `scripts/`. `worktree.baseRef: "head"` was tested on 2026-12-09 with `claude -p` in a throwaway repo, under "Branches" in the README. The owner chose the same day to keep it in the base, and to run the reviewer at the reviewed task's model and effort. The trial repo is at `/tmp/claude-1000/baseref-trial`, with `/tmp/claude-1000/baseref-origin.git`, for the owner to delete: the safety check blocked removing it because it was the session's working folder. Before the trial, the owner made `skill-creator` the standard for hatsus on 2026-12-09, in `CLAUDE.md` and the README under "Writing hatsus", and started it on `/nen:orchestrate`: the review against its writing guide is done, with its fixes on the branch. Trigger evals on the description, against OpenSpec's `openspec-apply-change`, come next, and the trial is the output eval.
     3. A trial on a throwaway repo, with two tasks in parallel and one through review.
     4. Plugin `0.6.0`: layers, from the layer model the owner designed on 2026-12-09, in the README under "Layers": `tdd-orchestrated` stays the core, each layer is one folder in `user/openspec/layers/` that only adds, `combinations.yaml` lists the combinations `apply.ts` builds, and the orchestrator gets the `after-task` and `before-final` hook points. It ships with the first layer, `docs`, and its `nen:doc-writer` agent, designed with the owner after the `0.5.0` trial, then tried on a throwaway repo.
     5. gestion-emhm and piti, each as a change in its repo, when the owner chooses.
  3. `humanizador` as `/nen:humanizador`, after a review with the owner, then `security-audit`, once the owner says where it came from: if someone else wrote it, its license decides whether this public repo can carry it.
- Start the next session here: item 2, step 3, the trial of `0.5.0` on a throwaway repo. Before it, the owner runs `bun scripts/apply.ts` from the main checkout, after a `git pull`, so WSL has the schema and `worktree.baseRef`.

## Phase 4, per-repo kit, closed on 2026-12-09

- Done when a new project starts with its `CLAUDE.md`, settings, check script and git hooks.
- Every phase 4 decision is settled, in the README under "Settled in phase 4": the kit is a hatsu that runs a Bun script with templates, on new and existing repos; the `CLAUDE.md` sections, with a Backlog and a Decisions line; the decision log in `openspec/context/vision.md`; the ignored files and `.worktreeinclude`; OpenSpec 2.1 or later with its skills on the machine; the owner's schema linked into OpenSpec's user folder, with `spec-driven` until the phase 5 hatsu ships it; `scripts/check.sh`, called by CI on every pull request and allowed in project settings. Git hooks in a tracked `.githooks/`, with one `pre-commit` hook that runs gitleaks. The stack variants: a path-scoped frontend rule with a token test and a mockup checklist; Docker backends with `docker compose` allowed and Docker excluded from the sandbox; plugins enabled per project. `scripts/dev/up.sh`, `test.sh` and `clean.sh` in projects with local services. Machine load: Claude Code's default subagent cap, a `flock` lock for heavy runs, and `.wslconfig` left to the owner.
- Default-branch protection needs no new decision: the skill runs the check from [user/rules/git.md](../user/rules/git.md) and drafts the steps.
- Build order, approved by the owner on 2026-12-09:
  1. Plugin `0.2.0`, the core kit: the `/nen:kit` hatsu in [skills/kit/](../skills/kit/), with `SKILL.md`, the Bun script `kit.ts` and its templates, tested in [scripts/kit.test.ts](../scripts/kit.test.ts). Merged in pull request #13 on 2026-12-09.
  2. Plugin `0.2.1`, the fixes from the first trial, chosen by the owner on 2026-12-09 to come before `0.3.0`. Merged in pull request #15 on 2026-12-09.
  3. Plugin `0.3.0`, the stack variants: the frontend rule and its token test, the Docker settings, the three `scripts/dev/` scripts, and plugins per project. Built as flags on `kit.ts`, the design the owner chose on 2026-12-09 over templates that Claude copies by hand. Merged in pull request #17 on 2026-12-09.
  4. Trial runs: a throwaway repo and a dry run on piti, both done on 2026-12-09. A real run on piti, SAPERE or gestion-emhm is a change in that repo, when the owner chooses.
- Done on the core kit, on 2026-12-09:
  - `/nen:kit` ran end to end in a session, on a throwaway Bun repo with no commits: the dry run, the four questions, `--write`, `check.sh` and `check.yml` filled in, `CLAUDE.md`, `openspec init` and `vision.md`. Then a second dry run found nothing to add, `check.sh` passed, and the first commit went through the gitleaks hook. A staged fake token blocked a commit, with gitleaks' `github-pat` rule.
  - `openspec init --tools claude`, on the machine scope, wrote 10 skills, the saved `custom` profile's, to `~/.agents/skills/`, with relative links in `~/.claude/skills/`, and added their entries to `~/.agents/.skill-lock.json` without changing the others. Inside the sandbox it fails before writing anything in the repo.
  - The `context` in `openspec/config.yaml` is a string, so it points to `vision.md` with a line of text, as piti and SAPERE do.
  - A throwaway repo got every file in one `--write` run, and a second run found nothing to add.
  - The dry run on piti with `0.2.0`, which wrote nothing, would add two `.gitignore` lines, the settings entry, `check.sh`, `check.yml`, the hook and `core.hooksPath`. It found `.worktreeinclude` and the OpenSpec setup complete, and reported that piti's `CLAUDE.md` doesn't mention `scripts/check.sh` or `core.hooksPath`.
  - The lock: a sandboxed command can't create `~/.cache/nen/heavy.lock`, but it can open an existing one read-only and wait on it, and an outside run holding it blocks the sandboxed one. Tested on WSL.
  - The `.gitignore` check reads only the repo's own ignore files. WSL's global `~/.config/git/ignore`, written by Claude Code, already ignores `**/.claude/settings.local.json`, which other clones don't have.
- Done on the stack variants, on 2026-12-09:
  - `kit.ts` takes `--frontend <glob>`, `--docker`, `--dev` and `--plugin <id>`, and `scripts/kit.test.ts` covers each one, the dev script frames, and the raw color test reference: 78 tests across `scripts/`.
  - `check.sh` and `scripts/dev/test.sh` share one lock snippet. The held lock passes to child scripts through `NEN_HEAVY_LOCK`, so `check.sh` calling `test.sh` doesn't wait on itself.
  - The Docker trial, with Docker Desktop on, in a throwaway repo with one Postgres service: inside the sandbox `docker` fails on the socket. A `claude -p` session in that repo ran `docker compose ps` and `scripts/dev/test.sh` through the project's `excludedCommands`, and failed on the socket once they were removed. The dev scripts worked against Postgres: `up.sh` from the main checkout only, `check.sh` through `test.sh`, a test database per checkout, and `clean.sh` with and without `--all`. The trial's containers, volume and network were removed afterwards.
  - The same session printed `Ignoring 5 permissions.allow entries from .claude/settings.json: this workspace has not been trusted`: project allow rules need the folder's trust dialog, and the README now says so.
  - In `clean.sh`, a `while read` loop over the databases dropped only the first one, because `docker compose exec` read the loop's input. `</dev/null` fixed it, and `SKILL.md` says so.
- Dry run on piti with `0.3.0`, on 2026-12-09:
  - `kit.ts --frontend "apps/piti/src/**/*.{ts,tsx}" --dev --plugin vercel@claude-plugins-official` exited 0. piti's `git status` was clean afterwards and `core.hooksPath` unset. No `--docker`: piti runs a local Supabase through its CLI, with no compose file.
  - It would add the two `.gitignore` lines; in `.claude/settings.json`, the allow rules and sandbox exclusions for `check.sh` and the three dev scripts, and `vercel` enabled next to piti's `expo`; `check.sh` and the three dev scripts; `.claude/rules/frontend.md` for that glob; `check.yml`; the hook and `core.hooksPath`. It found `.worktreeinclude` in place and no OpenSpec leftovers from before 1.0, and reported that piti's `CLAUDE.md` doesn't mention `check.sh`, `core.hooksPath`, the dev scripts or the `vercel` install line.
  - For a real run, these need the owner:
    - The Supabase commands need Docker, so they go into the project's `excludedCommands` by hand, one by one: `db:push` runs `supabase db push --remote`, which changes production, so a `bun run db:*` pattern doesn't fit.
    - The dev scripts would wrap `supabase start`, `supabase db reset` and `supabase test db`. `test.sh`'s test database per checkout doesn't fit piti's one shared Supabase, where piti's `CLAUDE.md` already runs database tasks one at a time; the lock does fit.
    - `check.yml` needs Bun, Deno, and Supabase with Docker for `db:test` in CI, unless database tests stay out of CI.
    - piti already has a raw color test, for Jest, in `apps/piti/__tests__/tema/sin-colores-a-mano-test.ts`, so the kit's template isn't needed.
- Auto-update works in a VS Code session: `0.2.1` merged at 15:15 UTC on 2026-12-09, a resumed session got its first message around 15:21, and the marketplace and plugin updated at 15:24, with no `claude plugin update`. Why it missed `0.2.0` isn't known.
- Fixed in `0.2.1`, from the trial:
  - `openspec init` with `--tools`, or outside a terminal, removes what OpenSpec before 1.0 left behind, such as marker blocks in `CLAUDE.md`, with any edits inside them, without asking ([setup](https://github.com/fission-ai/openspec/blob/main/docs-lab/start/setup.md)). `kit.ts` now reports those leftovers, and `openspec/project.md`, which init leaves, and the skill shows them to the owner before running init. The owner chose detection in the script over a warning in `SKILL.md` alone.
  - `SKILL.md` says that `openspec init` on the machine scope runs outside the sandbox, since it writes to `~/.agents/skills/` and `~/.claude/skills/`.
  - `SKILL.md` passes `--language "<language>"` to init for a project that isn't in English. On a new project it writes three lines into the `context`: the language, that every artifact is written in it, and that OpenSpec's headings and SHALL/MUST keywords stay in English.
  - `SKILL.md` skips the default-branch check in a repo with no remote, since the git rules run it before the first push, and opens a pull request only when there's a remote.
- Still open from the trials:
  - gestion-emhm's `scripts/dev/clean.sh` has the same loop, so each run drops only one test database. The fix is a change in that repo, when the owner chooses.
  - A session started inside a worktree under `.claude/worktrees/` has only a trusted parent folder, and the docs say project allow rules aren't used there until its own trust dialog is accepted. Not checked yet.
- Waiting on the owner:
  - piti's `main` ruleset is active since 2026-12-09, but still asks for one approval and a code-owner review, which a solo owner can't give, and nothing can bypass it. The drafted steps also set approvals to 0 and dropped the code-owner review.
  - When the kit gives piti its project settings with `vercel` enabled, run `claude plugin disable vercel@claude-plugins-official --scope user` on WSL, so the plugin loads only where a project enables it.
- gitleaks 8.30.1 is installed on WSL in `~/.local/bin`, since 2026-12-09.
- OpenSpec on WSL is 2.3.0, the latest, since the global npm install was upgraded at 23:36 on 2026-12-08. Checked the same night in a throwaway copy of piti's tracked files, with 1.3.0 and 2.3.0 side by side:
  - `openspec list`, `status` and `instructions apply`, with `--json`, keep every field piti's custom `/opsx:apply` reads, and `state` still gives `blocked` and `all_done`. `contextFiles` became lists of paths instead of one path or glob, and 2.3.0 adds fields such as `context`.
  - Running 2.3.0 changed no file in the repo. piti's `/opsx:` files stay until piti moves to 2.x, as its own change.
- Plugin components go at the repo root, never in a top-level `bin/`. `user/` stays the user-scope base.

## Carried to later phases

Decided or raised during phases 1 to 4, to pick up when the roadmap gets there.

- **From phase 3, when the need shows:**
  - A user-level `Explore` agent with `model: haiku`, the model backstop for subagents. The built-in Explore and Plan ignore `CLAUDE_CODE_SUBAGENT_MODEL` unless it is forced.
  - A Claude Code hook that blocks Claude's own pushes to the default branch, for a repo whose host can't protect it, such as a private repo on GitHub Free. The owner has GitHub Pro through the student plan (confirmed on 2026-12-09), so their own private repos can be protected; the hook is for a host or plan that can't.
- **Per project, outside the kit:**
  - From phase 3: read access to production follows the README pattern, built per project as a change in that project's repo. SAPERE comes first: a key restricted on its droplet, a Postgres role with only read rights, views without personal fields. Today SAPERE and gestion-emhm are reached only by SSH as `deploy` (`~/.ssh/sapere_deploy`, `~/.ssh/gestion_deploy`), and their secrets live only on the droplets. `~/.ssh/azure` is for Azure DevOps.
- **Phase 5, hatsus:**
  - The OpenSpec flow, designed on 2026-12-09: every item carried here is in the README under "OpenSpec flow".
  - From phase 4: piti's eight OpenSpec project skills share their names with the ones `openspec init` put on the machine on 2026-12-09, and a personal skill wins over a project one of the same name ([skills](https://code.claude.com/docs/en/skills#resolve-skills-that-share-a-name)). Seven are stock skills, so nothing is lost there, and SAPERE and gestion-emhm have only stock ones. But piti's `openspec-apply-change` is the owner's orchestrator, so when Claude picks the skill on its own in piti, it gets the stock one; piti's `/opsx:apply` command still runs the orchestrator. The owner chose on 2026-12-09 to leave it until the hatsu replaces piti's flow, rather than rename the skill only to drop it later: until then, use `/opsx:apply` in piti. Read from the docs and the files, not seen in a piti session.
  - `humanizador` stays invocable by Claude, as it is today.
- **Other repos, not this one:** a few candidate rules belong in specific repos' own `CLAUDE.md`, such as not compiling LaTeX where the editor builds on save.

## WSL config today

Re-read on 2026-12-08, before phase 3 applied the base. The base has since added `language`, the subagent effort variable, the sandbox, the sorted permissions and auto-update; the rest is as listed.

| | |
|---|---|
| Claude Code | CLI 2.1.334, installed with npm under nvm |
| Model and effort | `opus`; effort `xhigh`, set per model in `modelSettings` |
| Permissions | Before phase 3: 13 allow rules and 3 additional directories. Now the base's rules, and the same 3 directories |
| Personal skills | `humanizador`, `security-audit`, with `context7-mcp` moved to the backup folder on 2026-12-09; from 2026-12-09, 10 `openspec-*` links into `~/.agents/skills/`, which also holds `context7-mcp`, `find-skills` and `skill-creator` from another skills installer, without links |
| Plugins | `skill-creator`, `vercel` and, from 2026-12-09, `context7`, signed in, from the official marketplace; `nen` `0.3.0`, from `nen-harness`, with auto-update on since the phase 3 base was applied |
| User MCP servers | None: on 2026-12-09 the Context7 server, with its API key, was already gone. The claude.ai account's connectors also load: Claude Docs, Piti, Google Drive, Google Calendar, Gmail, and Context7, which the base blocks |
| User rules | nen's rules, linked as `rules/nen`; `context7.md` moved to the backup folder on 2026-12-09 |
| Other settings | `tui: fullscreen`, `switchModelsOnFlag` |
| Runtimes | Bun 1.4.2, Node 24; `jq` is not installed |
| Tools, from phase 4 | OpenSpec 2.3.0, global npm install; gitleaks 8.30.1 in `~/.local/bin`; the heavy-run lock `~/.cache/nen/heavy.lock`, from 2026-12-09 |
| `.wslconfig`, Windows side | On 2026-12-09: `memory=22GB`, `swap=8GB`. WSL shows 21 GiB of RAM, 8 GiB of swap and 24 cores. The harness leaves the file alone |

- There's no user-level `CLAUDE.md`, hooks, subagents, commands or keybindings.
- `humanizador` is the owner's own work and the first hatsu candidate. `dibujos-examen`, also the owner's, lives only in the Windows desktop app.
- The Windows desktop app keeps its own `.claude` folder (`fable[1m]`, 2 allow rules, 2 skills). It is out of scope, and the harness doesn't touch it.
- Project repos were not audited.

## Verified facts about Claude Code

These features change often, so check again before relying on them. File locations are in [config-map.md](config-map.md).

Checked against the official docs on 2026-12-08, in phase 3:

- **Rule wildcards.** A trailing ` *` also matches the bare command, so `Bash(gh pr view *)` covers `gh pr view`; `:*` is the same. A rule with no `*` matches one exact command. See [permissions](https://code.claude.com/docs/en/permissions).
- **Subagent effort, with `CLAUDE_CODE_SUBAGENT_EFFORT`.** A subagent with no `effort` field or parameter runs at the first that applies: `CLAUDE_CODE_EFFORT_LEVEL`; the effort of the subagent that spawned it, or a level set for the current turn, such as a skill's; then `CLAUDE_CODE_SUBAGENT_EFFORT`, from 2.1.315. Forks, forked skills and teammates ignore the variable. A top-level `effortLevel` in user settings is ignored by Opus 5.5 and later. See [sub-agents](https://code.claude.com/docs/en/sub-agents#choose-an-effort-level), [env vars](https://code.claude.com/docs/en/env-vars) and [model config](https://code.claude.com/docs/en/model-config#adjust-effort-level).
- **Hook filters.** A hook's `if` field checks each subcommand of a Bash command, including those inside `$()`, but it's best-effort, and the docs say to enforce a hard deny with permissions. A hook that exits with a code other than 0 or 2 doesn't block. See [hooks](https://code.claude.com/docs/en/hooks).
- **Plugin keys in user settings.** `extraKnownMarketplaces` and `enabledPlugins` are applied at session start; in a `-p` run, the installs run in the background. See [plugins for an organization](https://code.claude.com/docs/en/plugins/org).
- **Sandbox.** On Linux and WSL2 it needs `bubblewrap` and `socat`. `Read` deny rules feed its read block, but a wildcard only works after the first folder name of the full path. `sandbox.credentials` can deny or mask a credential file, mask from 2.1.221. See [sandboxing](https://code.claude.com/docs/en/sandboxing) and [settings reference](https://code.claude.com/docs/en/settings-reference#sandbox-credentials).
- **Sandbox, tested on WSL2 on 2026-12-08.** Inside it, writes outside the working and temp folders fail as a read-only file system, and a command that skips the proxy can't resolve hosts. `ssh` can't resolve hosts either, while HTTPS goes through the proxy. With `tlsTerminate`, the proxy sets `SSL_CERT_FILE`, `NODE_EXTRA_CA_CERTS`, `REQUESTS_CA_BUNDLE`, `GIT_SSL_CAINFO` and `CURL_CA_BUNDLE`, so `curl`, Python, Bun and `gh` trust it. A masked `gh` token works for `gh`, but git's HTTPS login with it fails even with `github.com` in `injectHosts`. Bun needs `~/.bun` writable to install packages. An empty `.claude/.cc-writes` folder appears in the working folder.
- **GitHub, not Claude Code.** Rulesets and protected branches are available on public repos with GitHub Free, and on private repos only with paid plans ([about rulesets](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/about-rulesets)). Push protection for users is on by default and covers public repos only ([push protection](https://docs.github.com/en/code-security/concepts/secret-security/push-protection)).

Checked against the official docs on 2026-12-08, in phase 2:

- **Names.** A plugin name is kebab-case with no spaces, `@`, `:` or path separators; `claude plugin validate` fails a name that starts with `claude-` or `anthropic-`. A marketplace name uses letters, digits, `.`, `_` and `-`, and a list of official names is reserved. See [manifest reference](https://code.claude.com/docs/en/plugins/manifest-reference#name) and [marketplace reference](https://code.claude.com/docs/en/plugins/marketplace-reference#reserved-names).
- **Versions.** The `version` in `plugin.json` wins over one in the marketplace entry, without a warning. With neither, a relative-path plugin in a git-hosted marketplace takes the commit SHA. A set `version` keeps every machine on its copy until the string changes. See [loading](https://code.claude.com/docs/en/plugins/loading#versions-and-updates) and [host a marketplace](https://code.claude.com/docs/en/plugins/host-marketplace#release-a-new-version).
- **Auto-update.** Off by default for third-party marketplaces, and `marketplace.json` has no field for it. The `/plugin` toggle or `"autoUpdate": true` on an `extraKnownMarketplaces` entry turns it on; `DISABLE_UPDATES`, `DISABLE_AUTOUPDATER` and `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC` turn the whole pass off. After a mid-session update, `/reload-plugins` moves hooks and MCP servers to the new copy; monitors need a restart. See [loading](https://code.claude.com/docs/en/plugins/loading#when-auto-update-runs).
- **Install in one step.** `claude plugin install <plugin> --marketplace <owner/repo>` adds the marketplace to user settings and installs the plugin, from Claude Code 2.1.292; `/plugin install` takes the same flag from 2.1.275. Tested on 2026-12-08. See [install plugins](https://code.claude.com/docs/en/plugins/install).
- **SSH or HTTPS.** For `owner/repo`, Claude Code probes SSH to github.com and clones over SSH when it works. The shell install falls back to HTTPS, but updates and in-session installs don't, so a machine without a GitHub SSH key needs `CLAUDE_CODE_PLUGIN_PREFER_HTTPS=1`. See [host a marketplace](https://code.claude.com/docs/en/plugins/host-marketplace).
- **Layout.** Claude Code scans `skills/`, `commands/`, `agents/`, `hooks/hooks.json`, `.mcp.json`, `.lsp.json`, `output-styles/`, `workflows/`, `themes/`, `monitors/monitors.json` and `bin/` at the plugin root. Files in `bin/` go on the Bash tool's `PATH`, and claude.ai won't install a plugin that has one. See [manifest reference](https://code.claude.com/docs/en/plugins/manifest-reference#standard-layout).
- **Release tags.** `claude plugin tag` creates an annotated `<name>--v<version>` tag after checking that the versions agree. Tags matter when another plugin depends on a version range. See [CLI reference](https://code.claude.com/docs/en/plugins/cli-reference#plugin-tag) and [publish a plugin](https://code.claude.com/docs/en/plugins/publish).
- **`engines`.** Claude Code 2.0.15 through 2.1.75 rejects a manifest that has it. See [manifest reference](https://code.claude.com/docs/en/plugins/manifest-reference).

Checked against the official docs on 2026-12-08, in phase 1:

- **Rules through a link.** A symlinked folder under `~/.claude/rules/` loads, and HTML comments in rules files are stripped before loading, as in `CLAUDE.md`. Both were tested with `claude -p` on 2026-12-08. Files in a session scratchpad are never loaded. See [memory](https://code.claude.com/docs/en/memory).
- **A second config folder.** `CLAUDE_CONFIG_DIR` moves settings, rules, plugins, history and `.credentials.json` to another folder, so an alias gives a second, separate setup. `claudeMdExcludes` skips `CLAUDE.md` and rules files by absolute path glob; it was not tested against a linked folder. See [env vars](https://code.claude.com/docs/en/env-vars), [authentication](https://code.claude.com/docs/en/authentication) and [large codebases](https://code.claude.com/docs/en/large-codebases).
- **Subagent model and effort.**
  - **Model order:** the per-call `model` (an alias only), then the definition's `model`, then `CLAUDE_CODE_SUBAGENT_MODEL`, then the main model. `CLAUDE_CODE_SUBAGENT_MODEL_FORCE=1` forces one model on all of them.
  - **Effort order:** `CLAUDE_CODE_EFFORT_LEVEL` beats a per-call `effort`, which beats the definition's `effort`. With none of them set, a subagent on the session's model takes the session's effort, and one on another model takes that model's default, which is `medium` for the current models.
  - **Forks** change neither. The built-in Explore and Plan follow the parent's model.
  - See [sub-agents](https://code.claude.com/docs/en/sub-agents) and [model config](https://code.claude.com/docs/en/model-config).
- **Language.** The `language` setting makes Claude answer in that language, and also sets voice dictation and session titles. See [settings reference](https://code.claude.com/docs/en/settings-reference#language).
- **Skills.** `disable-model-invocation: true` keeps Claude from invoking a skill on its own. See [skills](https://code.claude.com/docs/en/skills).
- **Model and effort, measured.** Anthropic publishes cost per task and pass rates for each model and effort level, and for orchestrator and advisor pairings. The subagent rules are based on them. See [optimizing for cost and intelligence](https://platform.claude.com/docs/en/about-claude/models/optimizing-for-cost-and-intelligence) and [effort](https://platform.claude.com/docs/en/build-with-claude/effort).

Checked on 2026-12-07, in phase 0:

- **Plugin contents.** A plugin can bundle skills, commands, subagents, hooks, MCP servers (`.mcp.json`), LSP servers, output styles, workflows, themes, monitors and executables (`bin/`). A `CLAUDE.md` at the plugin root is not loaded: instructions go in a skill, and a rule that must always hold goes in a hook. The manifest has no key for settings, permissions, rules, keybindings or a status line. See [components](https://code.claude.com/docs/en/plugins/components) and the [manifest reference](https://code.claude.com/docs/en/plugins/manifest-reference).
- **Marketplace.** A plugin can be published from its own repo: `.claude-plugin/marketplace.json` sits beside `plugin.json`, its entry's `source` is `"./"`, and the entry's name matches `plugin.json`. Add it with `claude plugin marketplace add <owner/repo>`, install with `claude plugin install <name>@<marketplace>`, and check with `claude plugin validate <path>`. Plugin skills are invoked as `/<plugin>:<skill>`. See [publish a plugin](https://code.claude.com/docs/en/plugins/publish) and [create a marketplace](https://code.claude.com/docs/en/plugins/create-marketplace).
- **New machine.** User `settings.json` can declare `extraKnownMarketplaces` and `enabledPlugins`; Claude Code then clones the marketplaces at startup and downloads the enabled plugins. Auto-update is off by default for third-party marketplaces (`autoUpdate` turns it on), and a plugin that sets `version` stays pinned until that string changes. See [loading](https://code.claude.com/docs/en/plugins/loading).
- **User scope.** The files are `~/.claude/CLAUDE.md`, `~/.claude/rules/`, `settings.json`, `keybindings.json` and `output-styles/`. Nothing syncs them between machines; only claude.ai plugins and skills sync through the account. See [memory](https://code.claude.com/docs/en/memory).
- **Credentials.** `~/.claude/.credentials.json` is Claude Code's own store, managed by `/login` and `/logout`. It also keeps the sensitive options of a plugin's `userConfig`, which makes that the first lead for the Context7 API key in phase 5. See [authentication](https://code.claude.com/docs/en/authentication) and [`pluginConfigs`](https://code.claude.com/docs/en/settings-reference).
- **Imports.** `@path` in a `CLAUDE.md` works for files outside `~/.claude`, up to four hops. User-scope files load without an approval dialog.
- **Settings merge.** List keys such as `permissions.allow`, `ask` and `deny` merge across scopes, and a deny wins over an allow at any level. Precedence, highest first: managed, command line, project local, project shared, user. See [settings](https://code.claude.com/docs/en/settings) and [permissions](https://code.claude.com/docs/en/permissions).
- **Managed settings at a job.** In an organization on Claude for Teams or Enterprise, server-managed settings from the claude.ai admin console, or files in `/etc/claude-code/`, take precedence over everything the harness sets. See [server-managed settings](https://code.claude.com/docs/en/server-managed-settings).
- **Hooks.** Command hooks receive their input as JSON on stdin. A plugin's hooks go in `hooks/hooks.json`. With `args`, the command runs without a shell and each element is one argument; without `args`, it runs through a shell, so quote `${CLAUDE_PLUGIN_ROOT}`. Hooks get `CLAUDE_PLUGIN_ROOT` and `CLAUDE_PLUGIN_DATA` in their environment. See [hooks](https://code.claude.com/docs/en/hooks) and [components](https://code.claude.com/docs/en/plugins/components).
- **Guardrails.** `Read(//**/.env)` denies reads anywhere on disk. Bash deny rules are prefix matches, not a security boundary. The sandbox is available on Linux and WSL2. See [sandboxing](https://code.claude.com/docs/en/sandboxing).

<p align="center">
  <img src="assets/logo.png" alt="nen-harness logo" width="640">
</p>

# nen-harness

A personal Claude Code setup, kept in one repo so it doesn't have to be rebuilt by hand after every change of job or machine.

Themed after Hunter x Hunter: the harness is the nen, and each **hatsu** is a skill written for this setup.

**Status:** phases 0 to 5 are done: the global rules and the settings base install with one command, the plugin installs from GitHub, the sandbox is on, and the base enables Context7. The plugin's hatsus are `/nen:kit`, which sets up a repo's common files, its stack variants and its architecture, `/nen:orchestrate`, which applies an OpenSpec change with subagents, and `/nen:humanizador`. Phase 6, the new machine, is under way.

## Scope

- Claude Code only.
- Linux only: WSL and native Linux. Other systems get added if they're ever needed.
- No credentials, API keys or tokens. This repo is public.

## How it will work

Two pieces, because a plugin can't carry everything:

1. **A Claude Code plugin**, with this repo as its own marketplace. It carries the hatsus, guardrail hooks, subagents and MCP server definitions. Claude Code installs and updates it, next to whatever the machine already has. See [publish a plugin](https://code.claude.com/docs/en/plugins/publish).
2. **A user-scope base** for what a plugin can't carry. A plugin is made of skills, subagents, hooks, MCP servers and similar components, and a `CLAUDE.md` at its root isn't loaded ([plugin components](https://code.claude.com/docs/en/plugins/components), [manifest reference](https://code.claude.com/docs/en/plugins/manifest-reference)). So global instructions go to `~/.claude/rules/` ([memory](https://code.claude.com/docs/en/memory)), and permissions and a few personal settings are merged into the existing `~/.claude/settings.json` ([settings](https://code.claude.com/docs/en/settings)).

Both pieces merge with what a machine already has and never overwrite it.

## Install

Two parts: the plugin, from GitHub, and the new-machine command, from a clone, which checks the machine and installs the global rules and settings. To keep the harness apart from a machine's existing setup, give it its own config folder with `alias claude-nen='CLAUDE_CONFIG_DIR=~/.claude-nen claude'`, and run both parts with `CLAUDE_CONFIG_DIR` set the same way. Each folder has its own settings, plugins, history and login ([env vars](https://code.claude.com/docs/en/env-vars), [authentication](https://code.claude.com/docs/en/authentication)).

### Plugin

From a shell, on Claude Code 2.1.292 or later:

```bash
claude plugin install nen --marketplace Krud3/nen-harness
```

- This adds the `nen-harness` marketplace to the user settings and installs `nen@nen-harness` at user scope. Inside a session, `/plugin install nen --marketplace Krud3/nen-harness` does the same, from Claude Code 2.1.275 on ([install plugins](https://code.claude.com/docs/en/plugins/install)).
- The settings that `apply.ts` merges, below, also declare the marketplace with auto-update on and enable the plugin, and Claude Code installs an enabled plugin at the start of the next session ([plugins for an organization](https://code.claude.com/docs/en/plugins/org)). On a machine that has them, this command isn't needed.
- Without those settings, turn auto-update on once per machine: in `/plugin`, open **Marketplaces**, select `nen-harness` and turn auto-update on. Each new release then arrives in the background after the next startup. Without auto-update, `claude plugin update nen@nen-harness` fetches it ([loading](https://code.claude.com/docs/en/plugins/loading#when-auto-update-runs)).
- On a machine without a GitHub SSH key, set `CLAUDE_CODE_PLUGIN_PREFER_HTTPS=1` in the environment Claude Code starts from, such as the shell profile. The shell install falls back to HTTPS on its own, but updates and installs from inside a session don't, so without it they fail ([host a marketplace](https://code.claude.com/docs/en/plugins/host-marketplace)).
- The plugin carries three hatsus, `/nen:kit`, in [Per-repo kit](#per-repo-kit), and `/nen:orchestrate` and `/nen:humanizador`, under **OpenSpec flow** and **humanizador** in [Decisions](#decisions), and two agents, `nen:task-reviewer` and `nen:doc-writer`.

### New machine

A new machine needs git, Bun and a clone of this repo on the Linux filesystem first. Bun's installer needs `unzip` ([Bun installation](https://bun.com/docs/installation)):

```bash
sudo apt-get install git curl unzip
curl -fsSL https://bun.com/install | bash
git clone https://github.com/Krud3/nen-harness.git
```

Then, from the clone, in your own terminal:

```bash
bun scripts/apply.ts --dry-run   # check the machine and show what would change
bun scripts/apply.ts             # write it, then report what it did
bun scripts/apply.ts prune       # apply, then drop every permission rule not in the base
bun scripts/apply.ts remove      # take out the link, the settings and the schemas apply added
```

The report comes in the groups `/nen:kit` uses: **Would add** and **Would change**, or **Added** and **Changed** after a run; **Already in place**; **For you to do**, each with the command to run; and **On this machine (kept)**, what the machine has of its own, with a `!` on what clashes with the harness. On WSL on 2026-12-11, a dry run took 6 seconds:

```
Already in place:
  Claude Code 2.1.337
  Bun 1.4.2
  ...
  Context7, connected
  ~/.claude/settings.json, matching the base
  ~/.local/share/openspec/schemas/tdd-orchestrated
  ~/.claude/skills: 10 of OpenSpec's skills
  ~/.cache/nen/heavy.lock

On this machine (kept):
  plugin vercel@claude-plugins-official, enabled at user scope
  MCP server claude.ai Gmail, ✔ Connected
  ...
```

- Run it from your own terminal, not through Claude Code: inside the sandbox the SSH key is hidden and the network is filtered, so the GitHub and Context7 checks fail. Run it from the main checkout too: from a worktree, the rules link would break when the worktree goes.
- **What it checks.** For each one missing or too old it prints the command, and you run it; the script runs no `sudo` and installs no program:
  - Claude Code 2.1.315 or later, the first with `CLAUDE_CODE_SUBAGENT_EFFORT`, which the base sets ([env vars](https://code.claude.com/docs/en/env-vars)). It installs with `curl -fsSL https://claude.ai/install.sh | bash` and updates with `claude update` ([setup](https://code.claude.com/docs/en/setup)).
  - git and `gh` ([gh on Linux](https://github.com/cli/cli/blob/trunk/docs/install_linux.md)).
  - `bubblewrap` and `socat`, which the sandbox the base turns on needs. Without them Claude Code runs commands unsandboxed ([sandboxing](https://code.claude.com/docs/en/sandboxing#set-up-linux-and-wsl2)).
  - Node 22.20 or later and OpenSpec 2.1 or later ([OpenSpec installation](https://github.com/fission-ai/openspec/blob/main/docs/installation.md)).
  - gitleaks 8.19 or later, the first with `gitleaks git`, under [gitleaks](#gitleaks) below.
  - A GitHub SSH key that works without a prompt, with `github.com` in `~/.ssh/known_hosts`, or `CLAUDE_CODE_PLUGIN_PREFER_HTTPS=1`, so plugin updates from inside a session don't fail ([host a marketplace](https://code.claude.com/docs/en/plugins/host-marketplace)).
  - The Context7 sign-in, from `claude mcp list`. On a machine where Claude Code hasn't started yet, the plugin isn't installed, so the report asks for a first session and a second run. To sign in, run `/mcp`, select `plugin:context7:context7` and follow the browser sign-in. See **Context7** under [Decisions](#decisions).
  - OpenSpec's profile. `/nen:orchestrate` runs OpenSpec's `verify` and `archive` workflows, and the default `core` profile has no `verify` ([profiles](https://github.com/fission-ai/openspec/blob/main/docs-lab/reference/configuration/config-json.md)). The report then says to run `openspec config profile`, add it, and run `openspec update`.
- **What it writes,** only under the home folder, and never over something else:
  - The rules are linked, not copied, so a `git pull` updates them. Claude Code reads rule folders recursively and follows the link ([memory](https://code.claude.com/docs/en/memory)); this was tested on 2026-12-08. If `rules/nen` is already something else, the script stops, says why, and writes nothing else. It also lists the machine's own rules, which load next to these: neither set overrides the other, so they have to agree.
  - The settings are merged into `settings.json`, never overwritten: see **Settings merge** under [Decisions](#decisions). Run the script again after a `git pull` that changes `user/settings.json`.
  - The OpenSpec schema `tdd-orchestrated`, and its combinations, are built from the installed OpenSpec's own `spec-driven` and the additions in `user/openspec/`, into `~/.local/share/openspec/schemas/`. Run the script again after upgrading OpenSpec, or after a `git pull` that changes those additions. Without OpenSpec, it skips them and says so. See **OpenSpec flow** under [Decisions](#decisions).
  - OpenSpec's skills for Claude Code, when the config folder has none, with `openspec init --scope global --tools claude` ([setup](https://github.com/fission-ai/openspec/blob/main/docs-lab/start/setup.md)). Init also creates `openspec/` wherever it runs, so the script runs it in a temporary folder and deletes that afterwards.
  - The empty lock file `~/.cache/nen/heavy.lock`, which the kit's scripts take for heavy runs. Inside the sandbox they can only open it, not create it.
- `prune` is the one mode that deletes what the machine had: it leaves `permissions.allow`, `ask` and `deny` exactly the base's, deny rules included. Run it with `--dry-run` first; only `settings.json.nen-backup` brings the pruned rules back.
- `remove` leaves OpenSpec's skills and the lock, and lists them as kept: projects that use OpenSpec still need the skills, and the kit's scripts still take the lock.

### gitleaks

The kit's `pre-commit` hook runs [gitleaks](https://github.com/gitleaks/gitleaks), and stops every commit while it's missing. Ubuntu's apt has an older version, without the `gitleaks git` command, so install the release binary, checked against its checksum:

```bash
v=8.30.1; d=$(mktemp -d) && cd "$d"
curl -fsSLO "https://github.com/gitleaks/gitleaks/releases/download/v$v/gitleaks_${v}_linux_x64.tar.gz"
curl -fsSLO "https://github.com/gitleaks/gitleaks/releases/download/v$v/gitleaks_${v}_checksums.txt"
grep " gitleaks_${v}_linux_x64.tar.gz\$" "gitleaks_${v}_checksums.txt" | sha256sum -c -
tar -xzf "gitleaks_${v}_linux_x64.tar.gz" gitleaks
mkdir -p ~/.local/bin && install -m 755 gitleaks ~/.local/bin/
cd ~ && rm -rf "$d"
```

Ubuntu's default `~/.profile` adds `~/.local/bin` to `PATH` once the folder exists, from the next login shell. Check with `gitleaks version`.

## Per-repo kit

In a repo, type `/nen:kit`. Claude runs the kit's dry run, asks what needs judgment, writes with your OK, and fills in the rest with you. The script also runs on its own, from the plugin's folder or a clone:

```bash
bun skills/kit/kit.ts [repo]           # show what the repo is missing; writes nothing
bun skills/kit/kit.ts --write [repo]   # add it
bun skills/kit/kit.ts --write --frontend "src/**/*.{ts,tsx}" --docker --dev --plugin vercel@claude-plugins-official [repo]
```

- **The stack variants** are flags, chosen with the skill's stack question. Pass the same ones to a later dry run.
  - `--frontend <glob>`, once per glob: `.claude/rules/frontend.md`, scoped to those files, with the semantic tokens rule and the mockup checklist. The skill writes the raw color test for the project's runner from `skills/kit/templates/no-raw-colors.template.ts`.
  - `--frontend-architecture fsd|framework|other`, with `--frontend`: `.claude/rules/architecture-frontend.md`, scoped to the same files. `fsd` writes the rule from `skills/kit/templates/architecture-fsd.md`, and the skill writes the architecture test from `skills/kit/templates/architecture-fsd.template.ts`. A frontend you move to FSD takes `--frontend` alone: the skill plans the move as an OpenSpec change. See **Frontend architecture** under [Decisions](#decisions).
  - `--backend <glob>`, once per glob, with `--backend-architecture hexagonal|framework|other`: `.claude/rules/architecture-backend.md`, scoped to those files. `hexagonal` writes the rule from `skills/kit/templates/architecture-hexagonal.md`, and the skill writes the architecture test from `skills/kit/templates/architecture-hexagonal.template.ts`. A backend you move to hexagonal takes neither flag: the skill plans the move as an OpenSpec change. See **Backend architecture** under [Decisions](#decisions).
  - On either side, `framework` and `other` write a stub the skill fills in with you, and both architecture tests read imports with one module, `skills/kit/templates/architecture-imports.template.ts`, installed as `tests/architecture/imports.ts`.
  - `--docker`: allows `docker compose`, and runs `docker` and `scripts/check.sh` outside the sandbox.
  - `--dev`: `scripts/dev/up.sh`, `test.sh` and `clean.sh`, with the frame they share: the repo root, a check that Docker responds, `up.sh` refusing a worktree, `test.sh` naming a test database per checkout and taking the lock for the full suite. The skill fills in the stack's commands. The three are allowed and run outside the sandbox.
  - `--plugin <id>`, once per plugin: turns it on in `enabledPlugins`.
- **What it adds when missing:** the `.gitignore` lines, a `.worktreeinclude` for ignored `.env` files, an allow rule for `scripts/check.sh` in `.claude/settings.json`, `scripts/check.sh` with the machine-wide lock, `.github/workflows/check.yml`, and `.githooks/pre-commit` with gitleaks, with `core.hooksPath` pointing at it.
- **What it reports:** a missing or old OpenSpec, a missing gitleaks, a missing `CLAUDE.md` or decision log, a repo that ignores all of `.claude/`, and anything it won't touch, such as an existing hook. The skill takes those up with you.
- **Leftovers from OpenSpec before 1.0**, such as `.claude/commands/openspec/` or an OpenSpec block in `CLAUDE.md`, are reported too: `openspec init` removes them without asking when it runs with `--tools` or outside a terminal, edits inside the blocks included ([setup](https://github.com/fission-ai/openspec/blob/main/docs-lab/start/setup.md)). The skill shows them to you and runs init only with your OK.
- **It never overwrites:** `.claude/settings.json` is merged like the global settings, and every other file is created only when it's missing.
- **Project allow rules need trust.** Claude Code applies the `permissions.allow` rules in a project's `.claude/settings.json` only after you accept the folder's trust dialog, and never in a `claude -p` run in a folder that was never trusted. `deny` rules and `sandbox.excludedCommands` apply either way ([permissions](https://code.claude.com/docs/en/permissions#what-runs-before-you-trust-a-folder)). In a worktree, the trust is the main checkout's, so a session started in `.claude/worktrees/` of a trusted repo gets its allow rules ([workspace trust](https://code.claude.com/docs/en/permissions#project-allow-rules-and-workspace-trust)).
- **The sandbox protects** a session's `.claude/settings.json`, so the dry run and `--write` may have to run outside it: inside, a missing `.claude/settings.json` is a placeholder no one can read. The kit lists any file it couldn't read, from plugin `0.9.1`, and any write it couldn't make. `openspec init` on the machine scope writes to `~/.agents/skills/` and `~/.claude/skills/`, so it runs outside the sandbox too.
- **The lock** in `scripts/check.sh` lives at `~/.cache/nen/heavy.lock`. Inside the sandbox the script can only open the file, not create it, so it runs without the lock until `apply.ts`, or one run outside the sandbox, creates it. `scripts/dev/test.sh` takes the same lock for the full suite, and when `check.sh` calls it, the held lock passes down through `NEN_HEAVY_LOCK`, so it isn't taken twice.

The decisions behind each part are under **Settled in phase 4**, below.

## Roadmap

| # | Phase | Done when | Status |
|---|---|---|---|
| 0 | Repo base | The phase 0 decisions are settled and this README holds the roadmap | Done |
| 1 | Global instructions | The working rules are in `~/.claude/rules/` and a new session applies them | Done |
| 2 | Empty plugin | It installs from GitHub on every machine in use | Done |
| 3 | Permissions and guardrails | The existing allow rules are sorted, a common base is agreed, and hooks cover what permissions can't | Done |
| 4 | Per-repo kit | A new project starts with its `CLAUDE.md`, settings, check script and git hooks | Done |
| 5 | Hatsus and MCP | The existing personal skills worth keeping become hatsus, and the base enables Context7's plugin | Done |
| 6 | New machine | On a new Linux machine, one command audits what's there, shows the diff and merges | Done |
| 7 | Lessons from piti's FSD migration | The orchestrator picks its subagents' models and efforts, works from any base branch and waits for CI, small fixes have a path without OpenSpec, and the FSD template keeps business code out of shared | In progress |

- Phases 1 to 4 are what a new project needs.
- New hatsus come from work that keeps repeating, not from guessing in advance.

## Decisions

Settled in phase 0, on 2026-12-07:

- **Working copy:** on the Linux filesystem, in WSL. Any other clone is kept in sync with `git pull`.
- **Systems:** Linux only, as above.
- **Scripts:** hooks, the apply script and the new-machine setup are written in TypeScript for Bun, with no dependencies. Hooks receive their input as JSON on stdin ([hooks](https://code.claude.com/docs/en/hooks)), and the apply script has to merge `settings.json`, so the work is mostly reading and writing JSON.
- **Config map:** [docs/config-map.md](docs/config-map.md) covers only Claude Code on Linux.

Settled in phase 1, on 2026-12-08:

- **Rules:** one file per theme in [user/rules/](user/rules/), reviewed one by one with the owner. They are written for Claude, in English, and say only what Claude can't work out alone.
- **Sources:** each rule that states a Claude Code fact carries its source in an HTML comment beside it. Claude Code strips those comments before loading the file, so they cost no context; this was tested on 2026-12-08.
- **Apply script:** [scripts/apply.ts](scripts/apply.ts) links the rules folder into `$CLAUDE_CONFIG_DIR` or `~/.claude`. Phase 6 grew it into the new-machine command, under [New machine](#new-machine).
- **Language:** repo files are in English, and so is the chat with the owner.

Settled in phase 2, on 2026-12-08:

- **Names:** the plugin is `nen` and the marketplace is `nen-harness`, so it installs as `nen@nen-harness` and its skills are typed as `/nen:<hatsu>`. The plugin name prefixes every skill and agent ([manifest reference](https://code.claude.com/docs/en/plugins/manifest-reference#name)), and a user can't have two marketplaces with the same name ([publish a plugin](https://code.claude.com/docs/en/plugins/publish)).
- **Versions:** `plugin.json` carries a `version`, and every release bumps it. A machine keeps its copy until that string changes, so a merge without a bump reaches no one. The marketplace entry carries no `version`: when both have one, Claude Code uses the `plugin.json` value without warning ([host a marketplace](https://code.claude.com/docs/en/plugins/host-marketplace#release-a-new-version)).
- **Releases:** the first version is `0.1.0`. The PR that changes the plugin bumps it, by semver: a patch for a fix, a minor for a new hatsu, hook, agent or MCP server, a major for a rename or removal that changes what you type. A PR that only touches docs or `user/rules/` doesn't bump. No release tags until another plugin depends on a version range of this one ([publish a plugin](https://code.claude.com/docs/en/plugins/publish)).
- **Auto-update:** on, on every machine. Third-party marketplaces have it off by default and `marketplace.json` can't turn it on, so each machine turns it on in `/plugin`, until phase 3 sets `"autoUpdate": true` in `extraKnownMarketplaces` ([loading](https://code.claude.com/docs/en/plugins/loading#when-auto-update-runs), [settings reference](https://code.claude.com/docs/en/settings-reference)).
- **Machines:** phase 2 closed with WSL as the only machine in use. A native Linux, if it joins, installs with the steps above.

Settled in phase 3, on 2026-12-08:

- **Existing allow rules, sorted.** Of the 13 allow rules on WSL, the common base keeps:
  - the four read-only `openspec` commands: `list`, `status`, `instructions` and `validate`
  - `python3 -m json.tool`, an exact command that only pretty-prints JSON
  - `gh issue *`, narrowed to `gh issue view *` and `gh issue list *`, because the rest of `gh issue` writes to GitHub, and what others see there goes to the owner as a draft first

  `docker compose *` moves to the phase 4 kit, for projects with a backend in Docker, since it also covers `down -v`, which deletes volumes. Dropped:
  - `gh api *`, which writes as soon as a field or `-X` is added, anywhere in the command ([gh api](https://cli.github.com/manual/gh_api))
  - `docker run *`, which can mount any host folder
  - `python3 -c ' *`, which runs any code
  - the one-off and project-tied rules

  The project-tied additional directories and `/tmp` stay out of the base. This sorts the base only: apply never takes the dropped rules out of WSL's own `settings.json`; the owner does that by hand. A prefix rule never approves a chained command whose other parts aren't allowed ([permissions](https://code.claude.com/docs/en/permissions#compound-commands)).
- **New allow rules.** The base also allows, all read-only:
  - `gh pr view *`, `gh pr list *`, `gh pr diff *`, `gh pr checks *`, `gh run list *`, `gh run view *` and `gh repo view *`
  - `gh ruleset check *`, `gh ruleset list *` and `gh ruleset view *`, for the default-branch check below ([gh ruleset](https://cli.github.com/manual/gh_ruleset))
  - `openspec show *`, `openspec schemas *` and `openspec templates *`
  - `free -h` and `nproc`, for the rule on checking memory before parallel work
  - every Context7 tool, since the rules ask for Context7 before using any library: `mcp__context7` in phase 3, then `mcp__plugin_context7_context7__*` from phase 5, under **Context7** below
  - `WebFetch(domain:code.claude.com)`, the docs this repo checks its Claude Code facts against

  Left out on purpose:
  - `git push *`, which would also allow pushing to `main` wherever the host doesn't block it
  - `gh pr create *`, since a PR is visible to others
  - `bun test *` and `bun run *`, which run project code and belong to the phase 4 kit
  - `* --version`, which also matches commands that run anything

  Claude Code already runs a built-in set of read-only commands, such as `grep`, `cat` and read-only `git`, without asking ([permissions](https://code.claude.com/docs/en/permissions#read-only-commands)).
- **Deny rules.** The base denies:
  - reads of `.env` files anywhere on disk, by name: `.env`, `.env.local`, `.env.*.local`, `.env.development`, `.env.production`, `.env.staging` and `.env.test`, written as `Read(//**/<name>)`. A catch-all `.env.*` would also block `.env.example`, which Claude keeps up to date, and an allow can't undo a deny.
  - reads of credential files in the home folder: `~/.ssh/**`, `~/.git-credentials`, `~/.config/gh/hosts.yml`, `~/.claude/.credentials.json`, `~/.claude.json`, which holds personal MCP servers and any keys they carry, `~/.docker/config.json` and `~/.netrc`
  - `gh pr merge *`, because the owner merges

  A `Read` deny covers Claude's file tools and shell commands that name the file, such as `cat .env`. It doesn't cover `grep -r` over a folder or a script that opens files itself; the sandbox is what blocks those ([permissions](https://code.claude.com/docs/en/permissions#read-and-edit)). Pushes to `main` are left to the hosting side, under **Default branch** below, since no prefix rule catches them all: `Bash(git push *)` doesn't match `git -C . push`.
- **Language.** The base sets `"language": "english"`, so Claude answers in English in every project, for the owner's practice. Files still follow each project's language. The same value sets voice dictation and session titles ([settings reference](https://code.claude.com/docs/en/settings-reference#language)).
- **Plugins.** The base declares two marketplaces in `extraKnownMarketplaces`:
  - `nen-harness`, with `"autoUpdate": true`
  - `claude-plugins-official`, from `anthropics/claude-plugins-official`, because Claude Code only adds it by itself in the first interactive terminal session, not from the VS Code extension or the `claude plugin` commands ([Anthropic's marketplaces](https://code.claude.com/docs/en/plugins/anthropic-marketplaces))

  `enabledPlugins` turns on `nen@nen-harness` and `skill-creator@claude-plugins-official`, about 114 tokens a session. Claude Code fetches a plugin that user settings set to `true`, so a new machine gets both in its first session ([plugin loading](https://code.claude.com/docs/en/plugins/loading#enabled-in-project-settings-but-not-installed)). The `vercel` plugin stays out: about 5,650 tokens in every session, worth it only in projects that deploy to Vercel, so the phase 4 kit enables it per project. `CLAUDE_CODE_PLUGIN_PREFER_HTTPS` stays out too: only a machine without a GitHub SSH key needs it, in its shell profile. Phase 5 adds `context7@claude-plugins-official`, under **Context7** below.
- **Attribution.** The defaults stay, so the base has no `attribution` key: commits keep the `Co-Authored-By` trailer that names the model, and PR descriptions keep the Claude Code line ([settings reference](https://code.claude.com/docs/en/settings-reference#attribution)).
- **Model and effort.** The base sets no `model` and no effort level, so a new machine starts on Claude Code's defaults until the owner picks them in `/model` and `/effort`. Effort is saved per model in `modelSettings`; a top-level `effortLevel` in user settings is ignored by Opus 5.5 and later ([model config](https://code.claude.com/docs/en/model-config#adjust-effort-level)).
- **Subagent effort.** The base sets `"env": { "CLAUDE_CODE_SUBAGENT_EFFORT": "medium" }`, a backstop for the rule in [user/rules/subagents.md](user/rules/subagents.md). Without it, a subagent on the session's model that gets no effort level runs at the session's level, `xhigh` on WSL, the built-in Explore and Plan included. An `effort` passed on the call or set in the agent's definition still wins, and forks, forked skills and teammates keep their own ([sub-agents](https://code.claude.com/docs/en/sub-agents#choose-an-effort-level), [env vars](https://code.claude.com/docs/en/env-vars)). The model backstop, a user-level Explore agent on Haiku, waits until the need shows.
- **Screen.** The base sets `"tui": "fullscreen"`. `switchModelsOnFlag` stays out: unset, Claude Code already switches models on its own, so `true` adds nothing ([settings reference](https://code.claude.com/docs/en/settings-reference)).
- **Default branch.** The goal is that no change reaches `main` without the owner seeing it.
  - The hosting side is the guard, because it sees every push: from Claude, from the owner, from any tool. A rule in [user/rules/git.md](user/rules/git.md) has Claude check that protection the first time it pushes to a repo in a session, and draft the steps for the owner when it's missing. On GitHub, `gh ruleset check --default` lists the rules that apply.
  - Merges stay the owner's. Claude acts with the owner's `gh` login, so GitHub can't tell the two apart; that's why `gh pr merge` is denied and `gh api` asks.
  - In this repo, the owner turns on the existing `main` ruleset: no deletion, no force push, and a pull request with 0 approvals.
  - A Claude Code hook that blocks Claude's own pushes waits until a repo turns up where the host can't protect the branch. GitHub Free gives rulesets and branch protection to public repos only ([about rulesets](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/about-rulesets)).
- **Version check.** A GitHub Actions workflow runs `bun scripts/check-version.ts` on every pull request. It fails when the pull request changes what Claude Code loads from the plugin and the `version` in `plugin.json` didn't go up. That covers the folders `skills/`, `commands/`, `agents/`, `hooks/`, `output-styles/`, `workflows/`, `themes/`, `monitors/` and `bin/`, the files `.mcp.json` and `.lsp.json`, and the rest of `plugin.json` ([manifest reference](https://code.claude.com/docs/en/plugins/manifest-reference#standard-layout)). Docs, `user/rules/` and `scripts/` need no bump, except `scripts/settings-merge.ts`, which the kit imports.
  - The owner adds the check to the `main` ruleset as a required status check, so such a pull request can't merge.
  - The workflow has no path filter, and the script decides, since GitHub warns against path filters on a required workflow ([available rules for rulesets](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets#require-workflows-to-pass-before-merging)).
  - Bun comes from the `oven-sh/setup-bun` action; the script itself has no dependencies.
- **Secrets in commits.** Nothing new in phase 3.
  - Claude can't read `.env` files or credential files (the deny rules above), and [user/rules/secrets.md](user/rules/secrets.md) covers the rest.
  - On GitHub, push protection blocks pushes that contain known token formats. This repo has it on at repo level, and the owner's account has "push protection for yourself", which is on by default and covers every public repo ([push protection](https://docs.github.com/en/code-security/concepts/secret-security/push-protection)).
  - Neither catches arbitrary passwords, and nothing on GitHub's side covers private repos on GitHub Free. Those get a per-repo `pre-commit` scan in the phase 4 kit, which also catches the owner's own commits; the scanner is picked then.
- **Sandbox.** On in the base, after a trial on 2026-12-08 in a throwaway `CLAUDE_CONFIG_DIR`. It runs Claude's Bash commands inside an OS boundary: they write only to the working folder and the temp folder, and reach the network only through a proxy, to allowed domains ([sandboxing](https://code.claude.com/docs/en/sandboxing)). On Linux and WSL2 it needs `bubblewrap` and `socat`, a system install the owner makes on each machine.
  - `.env` files are blocked inside it as `~/**/.env` and the other names from the deny rules. On Linux and WSL2 a wildcard only works after the first folder name, so the `Read(//**/.env)` rules don't reach the sandbox ([sandbox path prefixes](https://code.claude.com/docs/en/settings-reference#sandbox-path-prefixes)). In the trial, `grep -r` and a Bun script couldn't read a `.env`.
  - The `gh` token is masked: commands see a placeholder, and the proxy puts the real token only on requests to `api.github.com` ([sandbox.credentials](https://code.claude.com/docs/en/settings-reference#sandbox-credentials)). That needs `tlsTerminate`, which the docs call experimental.
  - Git's own HTTPS login isn't masked, and SSH has no route out of the sandbox, so `git push`, `fetch`, `pull`, `clone` and `ls-remote` run outside it, still behind the usual permission prompts. `ssh` to a server stays blocked.
  - `~/.bun` is writable, for Bun's cache. GitHub, the npm registry and PyPI are pre-allowed; any other domain prompts the first time.
  - Prompts stay as before, since `autoAllowBashIfSandboxed` is off. When a command fails inside, Claude can ask to rerun it outside, behind a prompt, since `allowUnsandboxedCommands` keeps its default.
  - Bun loads `.env` on its own, and the sandbox blocks that, so a dev server or test that needs `.env` values runs outside it. Docker wasn't tested: projects with a backend in Docker get `docker *` as an excluded command in phase 4.
- **Production.** Claude may read production but never changes it, even when asked in the moment: it writes a script or the exact commands and the owner runs them ([user/rules/production.md](user/rules/production.md)). A change the app can't make on its own is a candidate feature for the app. Today the only way into the two production servers is SSH as `deploy`, which can run anything there, and the sandbox keeps `ssh` from reaching them.
- **Read access to production.** One pattern for any provider. Each project builds its own access when it needs it, as a change in its own repo, SAPERE first. Until then, Claude writes the read commands and the owner runs them.
  - Claude gets its own identity, separate from the owner's credentials and the deploy keys, and the provider enforces that it can only read:
    - a server reached by SSH, on any cloud: a key tied to a dedicated user with `restrict,command="…"`, so the server runs only a script that allows a fixed list of reads ([sshd](https://github.com/openssh/openssh-portable/blob/master/sshd.8))
    - a cloud API: an account with a read-only role, such as Azure's built-in Reader ([Azure built-in roles](https://learn.microsoft.com/en-us/azure/role-based-access-control/built-in-roles)) or a narrow Google Cloud viewer role such as `roles/logging.viewer` instead of the legacy `roles/viewer` ([Google Cloud roles](https://docs.cloud.google.com/iam/docs/roles-overview))
    - a database: a role with read rights only, such as Postgres's `pg_read_all_data` ([predefined roles](https://www.postgresql.org/docs/16/predefined-roles.html))
  - It sees only what the task needs. By default that means views without personal fields, and the owner widens them when a task needs more.
  - Claude never reads the secret. The sandbox denies or masks the credential file. The command that uses it either goes through the sandbox proxy, with the real value added only for that provider's hosts, or runs as an excluded command behind a prompt. Masking worked for `gh` but not for git's own login, so each project tests its case.
- **Settings merge.** The base lives in [user/settings.json](user/settings.json). Each run of [scripts/apply.ts](scripts/apply.ts) links the rules and merges the base into `<config>/settings.json`.
  - Lists, such as `permissions.allow`, get the base's missing entries, without duplicates. Objects get their missing keys, level by level.
  - When a single value differs, the machine's value stays and apply prints the conflict for the owner. It also prints any machine allow rule that a base deny cancels, since the deny wins without a word.
  - Apply records what it added in `<config>/nen-harness.applied.json`. `remove` takes out only those entries, and only while they still hold the value apply set, so what the machine had before stays. When the base drops an entry, the next apply takes it out the same way.
  - Before writing, apply copies the file to `settings.json.nen-backup`, then writes through a temporary file. `--dry-run` prints the changes and conflicts and writes nothing.
  - `prune` is an opt-in exception to never overwriting: it does what apply does, then takes every rule that isn't in the base out of `permissions.allow`, `ask` and `deny`, so a machine's permissions can go back to nen's alone. Everything else stays, `additionalDirectories` included.

Settled in phase 4, from 2026-12-08:

- **Delivery.** The kit is a hatsu, a skill in the `nen` plugin.
  - It asks for what needs judgment: the project's stack, where its backlog and decision log live, and what goes in its `CLAUDE.md`. Then it runs a Bun script with templates, both shipped in the plugin and reached through `${CLAUDE_PLUGIN_ROOT}`, which Claude Code fills in a plugin skill's content and its `allowed-tools` rules ([skills](https://code.claude.com/docs/en/skills#available-string-substitutions)).
  - It works on new and existing repos alike: it shows what a repo is missing and adds only that. JSON files are merged the way `apply.ts` merges settings, and any other file is created only when it's missing.
  - It's the plugin's first component, so its pull request bumps the version to `0.2.0`. Its script and templates live in `skills/kit/`, which the version check already covers, and the check also counts `scripts/settings-merge.ts`, which the script imports.
- **`CLAUDE.md`.** Written in the project's language, under 200 lines, with only what Claude can't work out from the code ([memory](https://code.claude.com/docs/en/memory)).
  - Its sections, after piti's: what the project is, Structure, Commands, and How work is done.
  - Every project also gets two lines. **Backlog** says "OpenSpec is the backlog", or names the tracker (GitHub issues, Jira, Azure Boards) with its project and divisions; the line is written even when it's OpenSpec, so the default is visible. **Decisions** says where the decision log lives.
  - On an existing repo, the skill adds only what's missing and shows the diff before writing.
- **Decision log.** `openspec/context/vision.md`, the owner's pattern in piti and SAPERE: the vision, the decisions with their reasons, and the roadmap. The `context` in `openspec/config.yaml` points to it, and OpenSpec adds that text to every artifact's instructions and to apply and archive ([config.yaml](https://github.com/fission-ai/openspec/blob/main/docs-lab/reference/configuration/config-yaml.md)). Decisions about a single change stay in that change's `design.md`.
- **Ignored and copied files.**
  - `.gitignore` gets, when missing: `.claude/worktrees/` ([worktrees](https://code.claude.com/docs/en/worktrees)); the personal files `.claude/settings.local.json`, which Claude Code ignores only when it creates the file itself ([settings](https://code.claude.com/docs/en/settings)), and `CLAUDE.local.md` ([memory](https://code.claude.com/docs/en/memory)); and `.env*` with `!.env.example`.
  - The rest of `.claude/` stays tracked. A repo that ignores all of it, like gestion-emhm, is reported and left to the owner.
  - A `.worktreeinclude` lists the project's ignored `.env` files, so each worktree Claude creates gets a copy ([worktrees](https://code.claude.com/docs/en/worktrees#copy-gitignored-files-into-worktrees)). The skill creates it only when the project has such files.
- **OpenSpec.** Version 2.1 or later, with its skills installed once per machine.
  - From 2.0, the workflow is a set of skills, typed as `/openspec-propose`, `/openspec-apply-change` and so on, instead of the `/opsx:*` commands ([upgrade to 2.0](https://github.com/fission-ai/openspec/blob/main/docs-lab/help/upgrade-to-2.md)). From 2.1, `openspec init` in a new repo installs those skills on the machine, so the repo carries only `openspec/` ([upgrade to 2.1](https://github.com/fission-ai/openspec/blob/main/docs-lab/help/upgrade-to-2-1.md)).
  - A repo shared with a team or CI gets `--scope project`, which keeps the skills in the repo. The skill asks which case applies.
  - The skill checks the OpenSpec version and asks the owner to upgrade when it's older than 2.1. The owner upgrades with `npm install -g @fission-ai/openspec@latest`, which needs Node 22.20 or later ([installation](https://github.com/fission-ai/openspec/blob/main/docs/installation.md)). On WSL, 2.3.0 was checked in a throwaway copy of piti: its custom `/opsx:apply` still works with it.
  - Existing repos move one at a time, when the owner chooses, each as its own change. In each one, `openspec update` removes the generated command files, keeps the edited ones, and replaces each built-in skill folder whole, so an edit inside one is lost.
  - From phase 6, `apply.ts` installs them on a machine that has none, with `openspec init --scope global --tools claude`.
- **OpenSpec schema.** The owner's schema lives in this repo, and `apply.ts` puts it in OpenSpec's user folder, `~/.local/share/openspec/schemas/`, or `$XDG_DATA_HOME/openspec/schemas/` when that's set, so each machine has one copy. Phase 4 settled on a link; phase 5 builds it instead, under **OpenSpec flow** in Settled in phase 5.
  - A project that needs its own variant forks it into `openspec/schemas/`, which takes priority over the user copy ([schema location](https://github.com/fission-ai/openspec/blob/main/docs-lab/reference/schemas/schema-yaml.md)). A copy in every project would be a snapshot that stops getting improvements ([schemas](https://github.com/fission-ai/openspec/blob/main/docs-lab/customize/schemas.md)).
  - The plugin can't carry it, because OpenSpec looks only in the project, that user folder and its own package.
  - Today's `tdd-orquestado` is tied to gestion-emhm: Spanish, Django, Docker and `scripts/dev/`. Phase 5 made it general, as `tdd-orchestrated`, pointing at the check script and the cleanup from this phase. From plugin `0.5.0` the kit sets it in new repos, and reports a repo on another schema without moving it.
- **Check script.** `scripts/check.sh`, a Bash script at the same path in every project, runs what CI runs: lint, typecheck, build and the full test suite of every part of the project, in order. It stops at the first failure, says which step failed, and exits with the real code. The skill writes each project's steps with the owner, and `CLAUDE.md` lists it under Commands.
  - On GitHub, the kit adds `.github/workflows/check.yml`, which runs on every pull request, sets up the stack and calls `scripts/check.sh`. The ruleset steps the kit drafts make it a required status check.
  - The default branch gets the check from [user/rules/git.md](user/rules/git.md): when it isn't protected, the skill drafts a ruleset for the owner like this repo's, with no deletion, no force push, a pull request, and `check.yml` as a required check.
  - In repos whose CI writes the steps inline, such as SAPERE and gestion-emhm, the skill proposes moving them into the script, as a change in that repo.
  - Project settings allow `Bash(scripts/check.sh *)`, so Claude runs it without a prompt; a trailing ` *` also matches the bare command ([permissions](https://code.claude.com/docs/en/permissions)). It runs inside the sandbox, unless it calls Docker: see **Backend in Docker**.
- **Git hooks.** Tracked in `.githooks/`. The kit runs `git config core.hooksPath .githooks` once per clone: git resolves a relative path from the root of the working tree where the hook runs, and all worktrees share the repo config, so each one uses its own checked-out copy ([git-config](https://git-scm.com/docs/git-config#Documentation/git-config.txt-corehooksPath), [githooks](https://git-scm.com/docs/githooks), [git-worktree](https://git-scm.com/docs/git-worktree#_configuration_file)). No dependency. A fresh clone needs the command again, so `CLAUDE.md` says so and the skill checks it.
  - One hook: `pre-commit` runs a secret scan, in every repo, private or public. It catches what GitHub's push protection misses, the owner's own commits included.
  - No `pre-push` running the check: CI and the closing agent already run it, and on every push it would slow pushes and compete for memory. No `commit-msg` check: conventional commits are Claude's rule, and a hook would force them on the owner's own commits.
  - Blocking pushes to the default branch isn't a git hook's job, since `git push --no-verify` skips any hook.
- **Secret scanner.** gitleaks, MIT-licensed, a single binary. The hook runs `gitleaks git --pre-commit --redact --staged --verbose`, as gitleaks' own pre-commit definition does, and a finding exits with 1. A known test secret passes with a `gitleaks:allow` comment on its line ([gitleaks](https://github.com/gitleaks/gitleaks)).
  - The owner installs it on each machine: the release binary from GitHub, checked against its checksum, into `~/.local/bin`. Ubuntu's apt has 8.16.0, older than the `gitleaks git` command, which came in 8.19.0 ([v8.19.0](https://github.com/gitleaks/gitleaks/releases/tag/v8.19.0)).
  - If gitleaks is missing, the hook stops the commit and says how to install it, so a missing scanner never passes silently.
- **Frontend, run on the machine.** A rule file, `.claude/rules/frontend.md`, with `paths:` set to the frontend's files, so it loads only when Claude reads or edits one of them ([memory](https://code.claude.com/docs/en/memory)). Rules are guidance that Claude Code doesn't enforce ([.claude directory](https://code.claude.com/docs/en/claude-directory)), so the token rule also has a test.
  - Colors, font sizes, radii and spacing come from semantic tokens in the theme, and a missing token is added to the theme. A test fails on a raw color outside the theme, as piti's `sin-colores-a-mano-test.ts` does, and `scripts/check.sh` runs it. The skill writes the test for the project's stack.
  - Mockup checklist: for a screen built from a mockup, Claude first lists every detail it sees (layout, sizes and spacing, texts, and every state: empty, loading, error, dark mode, narrow screens). The owner confirms the list, and Claude builds against it, then checks each item against the running app.
- **Backend in Docker.** Project settings allow `Bash(docker compose *)`. It includes `down -v`, which deletes volumes, and local development data is disposable under [user/rules/production.md](user/rules/production.md).
  - `docker *` goes in `sandbox.excludedCommands`. On Linux the sandbox blocks Unix sockets, Docker's included, unless `allowAllUnixSockets` opens all of them to every sandboxed command, which stays off ([settings reference](https://code.claude.com/docs/en/settings-reference#sandbox-network-allowunixsockets)).
  - Excluded commands match the text of the call, so a script that calls Docker inside doesn't match ([sandboxing](https://code.claude.com/docs/en/sandboxing)). The scripts that do, such as `scripts/check.sh` and the dev scripts, are listed too. They run outside the sandbox, behind the usual permission rules.
  - Tested on WSL with Docker Desktop on 2026-12-09, in a throwaway repo with one Postgres service: inside the sandbox, `docker` fails on the socket; with the project's `excludedCommands`, a Claude Code session ran `docker compose` and `scripts/dev/test.sh`, and without them the same session failed.
- **Plugins per project.** A project's `.claude/settings.json` turns on the plugins it needs in `enabledPlugins`, such as `vercel@claude-plugins-official` in a repo that deploys to Vercel. That doesn't install them: a machine without the plugin runs `claude plugin install vercel@claude-plugins-official --scope project` once per clone ([settings reference](https://code.claude.com/docs/en/settings-reference#enabledplugins)). On a machine where it's on at user scope, `claude plugin disable vercel@claude-plugins-official --scope user` makes it load only where a project enables it, since project settings win over user settings ([CLI reference](https://code.claude.com/docs/en/plugins/cli-reference)).
- **Local test environments.** A project with local services, such as a database in Docker, gets three scripts at the same paths everywhere, so the phase 5 hatsu can call them in any project. gestion-emhm's are the reference, and the skill writes each project's version with the owner. The slowdown they fix came from orphaned test databases, Docker leftovers, and the whole suite running on every task.
  - `scripts/dev/up.sh` starts the services and applies migrations, from the main checkout only.
  - `scripts/dev/test.sh [scope]` runs the tests named, or the full suite with none, without colliding with another worktree's run; in gestion-emhm each worktree gets its own test database. A stack that can't isolate runs, like piti's one local Supabase, says so in `CLAUDE.md`, and the flow runs those tasks one at a time.
  - `scripts/dev/clean.sh [--all]` removes only this project's leftovers: throwaway containers, test databases and dangling images. `--all` also resets the development database, which is disposable under [user/rules/production.md](user/rules/production.md).
  - Claude runs `clean.sh` after its own test runs, under [user/rules/machine.md](user/rules/machine.md); the phase 5 hatsu runs them at the start and end of each change. They call Docker, so they're excluded from the sandbox.
  - A project with no local services, such as a plain frontend or a CLI, gets no dev scripts: `scripts/check.sh` is enough.
- **Machine load.**
  - Parallel subagents keep Claude Code's default cap, at least 20 running at once in a session ([sub-agents](https://code.claude.com/docs/en/sub-agents#concurrent-subagent-limit)), so `CLAUDE_CODE_MAX_CONCURRENT_SUBAGENTS` stays out of the base. The orchestrator decides how many to launch from the machine's free memory: the phase 5 hatsu checks it before each wave and launches fewer when it's low.
  - One heavy run at a time across the machine. `scripts/check.sh`, and `scripts/dev/test.sh` on the full suite, take a machine-wide lock with `flock`; a second run says it's waiting and starts when the first ends. Scoped runs skip the lock, so parallel TDD tasks still run side by side. The skill caps the test runner's workers in each project's scripts. Where the lock file lives, writable both inside and outside the sandbox, is tested during the build.
  - WSL's `.wslconfig` is a Windows file, outside the Linux-only scope, so the harness leaves it alone.

Settled in phase 5, from 2026-12-09:

- **Scope and order.** First Context7, then the owner's OpenSpec flow as a hatsu, then `humanizador` and `security-audit`. `dibujos-examen` stays out: it lives only in the Windows desktop app. `security-audit` dropped out on 2026-12-11: it's Cloudflare's skill, not the owner's, so a repo that needs it installs it there. WSL's personal copy moved to `~/.local/share/nen/backup/2026-12-11/security-audit` the same day. The owner closed the phase on 2026-12-11: moving gestion-emhm and piti onto the OpenSpec flow is a change in each repo, outside the phase.
- **Context7.** The base enables `context7@claude-plugins-official`, Upstash's plugin in Anthropic's official marketplace, instead of a copy in `nen`.
  - It connects to Context7's hosted server and signs in once per machine through `/mcp`, in the browser, so no API key lives in this repo or in `~/.claude.json`. The plugin doesn't read `CONTEXT7_API_KEY`, whatever its README in the marketplace says ([Context7 for Claude Code](https://github.com/upstash/context7/blob/master/docs/clients/claude-code.mdx)).
  - A plugin's server tools are named `mcp__plugin_<plugin>_<server>__<tool>`, so the base allows `mcp__plugin_context7_context7__*` ([permissions](https://code.claude.com/docs/en/permissions)). The next apply takes the old `mcp__context7` out of a machine's settings, as with any entry the base drops.
  - The user-level `context7` server, which sent the key as a header, goes once the plugin works, with `claude mcp remove context7 --scope user`. Until then both connect: Claude Code treats a plugin server as a duplicate only when its URL matches, and the plugin's adds a query string ([MCP scopes](https://code.claude.com/docs/en/mcp#scope-hierarchy-and-precedence)). On WSL it was already gone on 2026-12-09, after the sign-in.
  - The base blocks the claude.ai connector for the same service, `claude.ai context7`, with `deniedMcpServers`. Claude Code also loads the signed-in claude.ai account's connectors, and hides one while a server of its own has the same URL ([claude.ai connectors](https://code.claude.com/docs/en/mcp#use-mcp-servers-from-claude-ai)). Once the user-level server was gone, the connector loaded beside the plugin, with the same tools. The block matches the connector's display name, so the plugin stays, and claude.ai on the web and the desktop app keep the connector ([deniedMcpServers](https://code.claude.com/docs/en/settings-reference#deniedmcpservers)). A rename in claude.ai would undo the match.
  - One instruction to use Context7: [user/rules/docs.md](user/rules/docs.md), with the server's own instructions. WSL's `~/.claude/rules/context7.md` and personal `context7-mcp` skill said the same, so on 2026-12-09 they moved to `~/.local/share/nen/backup/2026-12-09/`, outside `~/.claude`, where Claude Code doesn't load them.
- **Names.** Hatsus and their parts are named after what they do, such as `/nen:kit` and `/nen:orchestrate`: the theme names the project, not its parts. A hatsu is typed `/nen:<name>`, because Claude Code puts the plugin's name before its skills ([plugin components](https://code.claude.com/docs/en/plugins/components)).
- **Writing hatsus.** Every hatsu is written or changed with the `skill-creator` skill, from the `skill-creator@claude-plugins-official` plugin the base already enables, as the owner settled on 2026-12-09:
  - its writing guide: a `SKILL.md` under 500 lines that explains why each rule matters, with detail in files it points to;
  - a description that leads with the main use case, since Claude Code shows at most 1,536 characters of a skill's description and `when_to_use` in the skill list ([skills](https://code.claude.com/docs/en/skills));
  - trigger evals on the description of a hatsu Claude picks on its own, with skill-creator's `run_eval` and its near-miss queries, run with `--num-workers 1`: its parallel runs share one folder, so each run sees every run's copy of the skill and may pick another's, which scores as a miss;
  - output evals where one run is cheap, and a trial on a throwaway repo where a run is a whole workflow, like `/nen:orchestrate`.
  The eval workspace stays in the session's scratch folder, out of the repo.
- **OpenSpec flow.** The owner's flow, from gestion-emhm's `tdd-orquestado` schema and piti's `flujo-de-trabajo.md` and custom `/opsx:apply`, becomes one general version, designed with the owner on 2026-12-09.
  - **Shape.** The schema `tdd-orchestrated` plans: its artifacts write scenarios ready for TDD and tasks with tags, and its apply instruction hands the work to the `/nen:orchestrate` hatsu, which runs the apply as the orchestrator. OpenSpec 2.3.0's stock apply skill has its own task loop and only shows a schema's instruction, so the orchestration lives in a skill, where the plugin can give it scripts and agents. `/opsx:apply` and `/nen:orchestrate` both start it.
  - **Schema.** Built on each machine, as the owner chose on 2026-12-09 over a fork of OpenSpec's `spec-driven` carrying its MIT notice, or rules in each project's `openspec/config.yaml`. OpenSpec has no schema inheritance: a custom schema is a whole copy, made with `openspec schema fork` ([schemas](https://github.com/fission-ai/openspec/blob/main/docs-lab/customize/schemas.md)), and a copy stops getting the package's improvements.
    - The repo keeps only the additions, in English, in `user/openspec/schemas/tdd-orchestrated/`: `overlay.yaml`, with text appended to the proposal, specs and design instructions, a tasks step of its own and the apply handoff, and the tasks template. It carries no OpenSpec text.
    - `apply.ts` builds the schema from the installed OpenSpec's own `spec-driven`, found with `openspec schema which spec-driven --json`, plus the additions, into `~/.local/share/openspec/schemas/`, or `$XDG_DATA_HOME/openspec/schemas/`, where every project finds it. An OpenSpec upgrade's changes to `spec-driven` come in the next time `apply.ts` runs. If `spec-driven` loses an artifact the additions change, the build stops with an error and leaves the previous build in place.
    - A marker file, `.nen-harness.json`, records the OpenSpec version and a hash of what was built, so `apply.ts` never touches a folder it didn't build, or one changed by hand since.
    - The build of 2026-12-09, from OpenSpec 2.3.0, passed `openspec schema validate`. In a throwaway project, `openspec instructions apply --json` counted only the task checkboxes, not the tag bullets, and returned the handoff.
    - A project's own `openspec/schemas/` copy with the same name would win ([schemas](https://github.com/fission-ai/openspec/blob/main/docs-lab/customize/schemas.md)), so the name differs from gestion-emhm's `tdd-orquestado`.
  - **Task tags.** One per indented bullet under each task, since OpenSpec counts the `- [ ]` checkboxes. Their names and values stay in English in every project, like OpenSpec's SHALL and MUST, and the task text follows the project's language.
    - `type`: `tdd`, `infra`, `docs`, `integration`, which the orchestrator does with nothing else running, or `user`, which the owner does from the commands the orchestrator gives.
    - `model` and `effort`, on every task a subagent does. `xhigh`, `max` and `fable` show in the wave plan the owner approves, as [user/rules/subagents.md](user/rules/subagents.md) asks.
    - `agent`, optional: a subagent the project defines, such as piti's `piti-db`. Without it, `general-purpose`.
    - `touches`: every path or glob the task creates or changes, migrations and generated files included. Two tasks whose `touches` overlap don't run at once, which also keeps two migrations of one app apart. Only an `integration` task that changes no file, such as the final verification, writes `—`.
    - `resources`, optional: what only one running task can use, such as a shared local database.
    - `after`: the ids of the tasks that must be integrated first, or `—`.
    - `scenarios`, on `tdd` tasks: `capability › scenario`, separated by `;`, so a script can list the scenarios without a test.
    - `verify`, on the other types: a command or something to observe.
  - **Branches.** The orchestrator works in `.claude/worktrees/<change>` on `change/<name>`, with the backlog item's ID in the name when there is one. Each task subagent gets its own worktree from Claude Code, and `worktree.baseRef: "head"` in the base makes it branch from the change instead of the default branch ([worktrees](https://code.claude.com/docs/en/worktrees#choose-the-base-branch)). Each task merges into the change with `--no-ff`. At the end the orchestrator verifies, archives the change's specs into the same branch, pushes it and opens a pull request that says whether its merge deploys. The owner merges, as [user/rules/git.md](user/rules/git.md) asks, so piti's local merge into `main` goes away.
    - Tested on 2026-12-09 with Claude Code 2.1.334, in a throwaway repo whose `origin/main` lacked the change's commit. A session in the change worktree, started there or moved there with the `EnterWorktree` tool, launched a subagent with `isolation: "worktree"`. With `"head"` its worktree started at the change's commit; with the default, `"fresh"`, at `origin/main`. Subagent worktrees go in `.claude/worktrees/agent-<id>` on a branch `worktree-agent-<id>`. A subagent run in the background didn't get them in its result, so the task guide asks the subagent to report them.
    - The owner chose on 2026-12-09 to keep the setting in the base, as approved, over setting it per repo through the kit. It also applies to every other worktree Claude Code makes, such as a `claude --worktree` session, which then branches from the local `HEAD`, in a main checkout possibly behind `origin` until a pull. The orchestrator creates the change worktree itself, with git, from `origin`'s default branch after a fetch.
    - Tried end to end on 2026-12-09 with Claude Code 2.1.337, through `claude -p` in a throwaway Bun repo with two `tdd` tasks in one wave, one of them at `high` effort. Both ran in parallel, each red was proven, the reviewer found nothing, verify found one fix, and the change merged, archived and pushed in about 10 minutes, for $3.91. The trial found two problems, now fixed in the hatsu:
      - Inside the change worktree, Claude Code refuses git aimed at another worktree ([worktrees](https://code.claude.com/docs/en/worktrees#how-claude-code-enforces-isolation)), so the red is proven in the change worktree, with a detached checkout of the test commit.
      - `git worktree add -b` from `origin/<default>` makes the branch track the default branch, so the change worktree is added with `--no-track`.
  - **Subagents.** The task protocol is a guide inside the hatsu: read the change's artifacts, stay inside `touches`, red, green and refactor with a commit each, run only the task's tests, and report with evidence. The orchestrator gives it to whichever agent `agent` names, so a project's own agents keep their conventions. For the TDD proof, the orchestrator runs the tests from the task's test commit against the code before the task, where they must fail.
  - **Review.** A plugin agent, `nen:task-reviewer`, without Write or Edit, reviews each task at `high` effort or more before it merges into the change. Blocking and important findings are fixed first, each reproduced by a failing test, the same proof as a task; minor ones go in the change's summary. A plugin agent can restrict its tools but can't set hooks, MCP servers or a permission mode ([plugin agents](https://code.claude.com/docs/en/plugins/components)). The reviewer runs at the reviewed task's model and effort, passed on the Agent call, which the owner chose on 2026-12-09 over a fixed sonnet or opus at `high`: both are already in the wave plan the owner approves.
  - **Test quality.** Plugin `0.7.1`, from 2026-12-10: the task guide says what makes a test worth keeping, and the reviewer looks for the opposite. A test checks behavior through the public interface the scenario describes, with expected values written from the scenario or a worked example, not computed the way the code computes them; it reads the result through that interface, not through a side channel such as a database query; and it mocks only the system's boundaries, never the project's own modules. The rules come from Matt Pocock's [`tdd` skill](https://github.com/mattpocock/skills), MIT-licensed, written here in our own words. The owner chose this over installing the skill, which doesn't fit the flow: it has the user confirm each seam before any test, and works one test and one implementation at a time, where a task commits all its tests first for the red proof; it leaves refactoring out of the loop, where a task refactors before it reports; and it points to a `codebase-design` skill of its own. Agreeing the seams in the design, as the skill does with the user, stays an idea for later.
    - Evals with skill-creator on 2026-12-10, through `claude -p` on a throwaway Bun repo with one `tdd` task, a cart total, built to tempt both flaws: the repo has its own price and VAT modules to compute expected totals with or to mock.
    - **Reviewer.** The old and the new `nen:task-reviewer`, run with `--agent` at `sonnet` and `high`, twice each, on a planted task branch with four flaws: a total computed with the project's own `withVat` and `priceOf`, a spy on its own catalog module, a call count on `withVat`, and, as the control, a discount threshold off by one. The new text flagged all four in both runs, 8 of 8, the computed total and the spy as important. The old text scored 4 of 8: neither run objected to the spy, both proposed more mocks of `priceOf` as the fix, and one missed the computed total. Both caught the threshold.
    - **Task subagent.** The same task under the old and the new guide, at `sonnet` and `high`, twice each. All four runs wrote literal expected values through `cartTotal` alone, with no mocks, so the guide's rules made no difference there: on a clear spec the author already writes good tests, and the rules pay off in the review.
    - **Whole flow.** `/nen:orchestrate` with the new version, in 7 minutes for $2.30: all 12 assertions passed. The reviewer found a real bug, a SKU named `constructor`, which the catalog's plain object answers with an inherited function, and it was fixed test first. The first attempt stopped at the task: the subagent's `bun test …; echo` wasn't on the trial's tool allowlist, so `claude -p` refused it, and the orchestrator stopped and asked instead of working around it.
  - **Tests.** At the start, `scripts/dev/clean.sh` and `up.sh` where they exist, then `scripts/check.sh` as the baseline, which must pass before any TDD. Each task, and each wave as it closes, runs only its own tests. At the end, `check.sh` again, then `clean.sh`. Before each wave, `free -h` decides how many subagents to launch, 3 at most by default, a limit the owner can change at the start. A project without `check.sh` runs `/nen:kit` first.
  - **Backlog.** One backlog item is one change, and its ID goes in the proposal, the branch, the commits as a `Refs:` footer, and the pull request, as the owner settled on 2026-12-08. When OpenSpec is the backlog, the change name is enough.
  - **Layers.** Designed with the owner on 2026-12-09, after pull request #22, so a repo can take OpenSpec alone or the flow with extra layers, such as a doc-writer.
    - **Base.** `tdd-orchestrated` stays the core, as merged: every nen schema has the orchestration and TDD, and layers go on top. A repo where TDD doesn't fit stays on OpenSpec's own `spec-driven`. The owner chose this over an orchestration core with TDD as a layer, and over making the orchestration a layer too.
    - **Parts.** A layer is one folder, `user/openspec/layers/<name>/`, whose `overlay.yaml` holds text added to the planning instructions and steps for the orchestrator, keyed by hook point. `apply.ts` builds both into the schema, so the orchestrator reads the steps from the apply instruction, which comes from the same copy as the plan. Keeping the steps in the hatsu was set aside: on a machine the schema is built from the git checkout and the hatsu runs from the plugin's installed copy, which update separately. A layer's agents go in the plugin's `agents/`, where Claude Code finds them. A layer adds no task tags or types, so `plan.ts` is the same for every layer until one needs them.
    - **Combining.** Layers only add: text after the core's, and steps at hook points, in the order the combination lists them. Only the core replaces `spec-driven`'s text, and no layer depends on another.
    - **Picking.** `user/openspec/combinations.yaml` lists the combinations in use, and `apply.ts` builds the core and each one on every machine, named after its layers, such as `tdd-orchestrated-docs`. A repo sets its default with `schema:` in `openspec/config.yaml`, and one change can take another with `openspec new change --schema <name>`. Each change records its schema in its `.openspec.yaml` and keeps it when the repo's default changes, checked on OpenSpec 2.3.0 on 2026-12-09. The kit asks which one a new repo uses.
    - **Hook points.** Two, both in the change's worktree. `after-task` runs right after each task merges into the change, one task at a time, so two steps never edit the same file at once: running it in each task's worktree would let parallel doc edits conflict at merge. `before-final` runs after every other task merges and before the final verification, so `scripts/check.sh` covers what the steps changed. More points come when a layer needs them.
    - **First layer.** `docs`, with a `nen:doc-writer` agent that keeps the project's docs in step with each task. Designed with the owner on 2026-12-10, after the `0.5.0` trial:
      - **Which docs.** The ones the change's design lists, in a `## Docs` section the layer adds to the design, with what changes in each, so the owner approves the list with the design. The doc-writer edits only those, as a task stays inside its `touches`, and reports any other doc it finds stale without editing it. The owner chose this over any doc in the repo, and over a doc map kept in each `CLAUDE.md`.
      - **When.** At `after-task`, after each task merges, from the task's diff and the listed docs. At `before-final`, once per change, it records in `openspec/context/vision.md`, where the repo has one, what the change settles for the whole project: its roadmap item's status and the decisions that outlive it. The change's own decisions stay in its `design.md`.
      - **Model and effort.** `sonnet` at `low`, set in the agent's definition, since a hook step has no task tags. The trial checks it; if it misses stale passages, it goes up to `medium`.
      - **`humanizador`.** Not used: the doc-writer writes plain prose from its own instructions, and the owner runs `humanizador` on the pull request when they want. The owner chose this over calling the skill for docs in Spanish, and over preloading it.
  - **Build.** Plugin `0.4.0`: the schema, its build in `apply.ts`, and [skills/orchestrate/plan.ts](skills/orchestrate/plan.ts), for the hatsu to run. `check` checks every tag and dependency, that each scenario of the change's specs has a task, and that the last task is the final verification, after every other task and the only one running `scripts/check.sh`; then it prints the waves, with each task's model and effort for approval. `ready` lists what can start next to the running tasks: an `integration` task alone, `user` tasks without taking a subagent's place. `untested` lists the scenarios of `tdd` tasks that no test names yet, looking in the project's test files, found by their path, outside `openspec/`. Plugin `0.5.0`: the hatsu, [skills/orchestrate/SKILL.md](skills/orchestrate/SKILL.md); its guide for task subagents, [task-guide.md](skills/orchestrate/task-guide.md); the reviewer, [agents/task-reviewer.md](agents/task-reviewer.md); `worktree.baseRef` in the base; and the kit setting `schema: tdd-orchestrated` for new projects. `plan.ts` gains `scope`, which lists the files a task's branch changed outside its `touches` and, in a `tdd` task, finds the test commit for the TDD proof. The orchestrator's steps after a task merges and before the final verification are separate, so the two hook points slot in later. Then a trial on a throwaway repo. Plugin `0.6.0`: the layers folder and `combinations.yaml` in the build, the two hook points, and the `docs` layer with its agent, then a trial on a throwaway repo on `tdd-orchestrated-docs`.
    - A layer's `overlay.yaml` takes only `name`, `description`, `add` and `steps`, and its folder holds nothing else, so a layer can't replace text or carry templates. `steps` takes `after-task` and `before-final`.
    - [user/openspec/combinations.yaml](user/openspec/combinations.yaml) maps a core to its combinations, each a list of layers in order: `tdd-orchestrated: [[docs]]` builds `tdd-orchestrated-docs`. A combination no longer listed is taken out on the next `apply`. An unreadable file builds and takes out no combination.
    - A combination's steps go at the end of its apply instruction, under `LAYER STEPS`, by hook point and in the combination's order. The orchestrator reads them at the start and runs them in the change worktree.
    - `/nen:kit` asks which schema a new repo uses, from the ones `openspec schema which --all --json` lists as built on the machine.
    - Tried end to end on 2026-12-10 with Claude Code 2.1.337, through `claude -p` on a throwaway Bun repo on `tdd-orchestrated-docs`. It had a README, a usage guide and a decision log, and a design whose `## Docs` section listed the first two. All 16 assertions written before the run passed, in 11 minutes, for $3.56:
      - after each merge, `nen:doc-writer` ran before the next one, on Sonnet from its definition, and changed only the listed docs;
      - before the final verification, it ticked the change's roadmap item in `vision.md`.
    - The trial found two flaws in the doc-writer, both fixed in its instructions and checked by rerunning each job on the trial's commits:
      - It widened a decision the design made for one helper into a rule for the project, and supplied reasons the design doesn't give. The orchestrator caught it and narrowed the line. It now takes decisions and reasons only as the proposal or design states them.
      - It wrote one example's output from reading the code. It now runs every example it adds. The owner chose on 2026-12-09 to ship the layers with their first layer, so each release is tested end to end. gestion-emhm and piti move onto the flow as a change in each repo, when the owner chooses.
- **humanizador.** `/nen:humanizador`, in plugin `0.7.0`, rewrites Spanish text that sounds AI-written. It is the owner's personal skill, reviewed with the owner on 2026-12-10, who chose:
  - **Licenses.** The skill adapts [`blader/humanizer`](https://github.com/blader/humanizer), MIT-licensed, so the hatsu carries upstream's notice in [skills/humanizador/LICENSE](skills/humanizador/LICENSE). Six of the personal skill's examples were translations of examples on Wikipedia's ["Signs of AI writing"](https://en.wikipedia.org/wiki/Wikipedia:Signs_of_AI_writing), whose text is under CC BY-SA 4.0 ([Wikipedia copyrights](https://en.wikipedia.org/wiki/Wikipedia:Copyrights)). They were replaced with new Spanish examples, so only the list of patterns comes from the page, credited in the skill's Source section.
  - **Language.** The instructions are in English, like the rest of the repo. The watch lists, the examples and the trigger phrases in the description stay in Spanish, the language the hatsu works on. English instructions also keep the hatsu easy to compare with upstream.
  - **Upstream.** It follows upstream's 4.0.0 plus four changes on upstream's main branch up to commit `a32f244`, from 2026-11-19, not yet released there: informal text keeps its register and needs two tells before a rewrite; a closing verdict that repeats the paragraph is a tell; a plain «avísame» in a message isn't; «lo difícil es X» is a staged opener. The skill's `metadata.upstream` names that commit, the base for the next comparison.
  - **Scope.** Spanish text only, as the personal skill was, and Claude still picks it on its own.
  - **The personal copy.** Once the plugin version with the hatsu was installed, WSL's `~/.claude/skills/humanizador` moved to `~/.local/share/nen/backup/2026-12-10/`, on 2026-12-10, as `context7-mcp` did, so the two don't compete.
  - **Evals**, with skill-creator on 2026-12-10:
    - Output: four cases, each run with the hatsu and with the personal skill, as subagents on Opus at medium effort: a pasted report, a thesis chapter in LaTeX in file mode, an informal message, and review mode on a Markdown file. Both versions passed all 28 checks, and the LaTeX chapter came out byte-identical from both, so the port lost nothing. The cases didn't separate the two versions: the personal skill also left the informal message alone, without the ported rule.
    - Trigger: 18 of 20 queries, 2 runs each, on the owner's default model. The ten that should pick it did in both runs, among them a request in English about a Spanish paragraph and a PR description Claude had drafted. Eight of the ten near-misses didn't: translation, a spelling-only fix, a summary, shortening an email, a LaTeX compile error, an English text that sounds like ChatGPT, a commit message and a code review. Two did: making a casual message formal, in one run of two, and asking which writing patterns give ChatGPT away in Spanish, for a talk, in both, where the skill's list arguably helps. skill-creator's `run_eval` can't pass `--settings`, and the personal copy, with nearly the same description, would take the triggers, so a small runner gave each run its own folder and hid the personal copy with `skillOverrides` in `--settings` ([skills](https://code.claude.com/docs/en/skills#override-skill-visibility-from-settings)).
- **Backend architecture.** Designed with the owner on 2026-12-10, so backend code follows one declared architecture: hexagonal by default where the backend has business logic worth isolating, and the project's own choice wins.
  - **Where it's declared.** Each repo with a backend declares its architecture in `.claude/rules/architecture-backend.md`, `architecture.md` until plugin `0.9.0`, a rule scoped with `paths:` to the backend's files. It loads when Claude reads, writes or edits one of them ([memory](https://code.claude.com/docs/en/memory#path-specific-rules)). It names the architecture, its parts and their folders, what each part may depend on, and where framework code goes. Everything else reads this file and nothing in the harness hardcodes an architecture, so the project's choice wins by construction. The owner chose this over a global rule in `user/rules/` with hexagonal as the fallback, which would load in every session, frontend-only and LaTeX repos included, and leave Claude two rules to reconcile.
  - **Choosing it.** `/nen:kit` asks which architecture a repo's backend follows, with three starting points:
    - the framework's own, when a framework already sets the structure, such as Django or NestJS: the file says to follow its conventions and lists the project's own additions, with no hexagonal on top;
    - hexagonal, from the kit's template;
    - another architecture, such as layered or vertical slices, written with the owner, with or without a framework.

    For an existing backend, it asks whether the owner wants to move it to hexagonal; if not, it describes what the backend already follows, with `framework` or `other`, and nothing about it fails. The owner settled this on 2026-12-10: the structure an existing backend has is the project's choice, and hexagonal is a recommendation the owner switches on, never forced. Moving an existing backend to hexagonal is an OpenSpec change like any other, as the owner settled the same day:
    - The kit plans it with the owner through the normal flow, proposal, specs, design and tasks, and it goes into the kit's pull request, ready for `/nen:orchestrate` once that merges. The kit doesn't switch hexagonal on in its own pull request.
    - The change's spec carries the architecture as requirements, such as every backend file belonging to a part and dependencies pointing into the application, and its scenarios become the architecture test, red from the first task. The tasks write `.claude/rules/architecture-backend.md`, make sure `scripts/check.sh` runs the test, and move the code, and the change merges only when `check.sh` passes, so the move lands whole and the default branch stays green meanwhile.
    - A `tdd` task has to end green, and this test stays red until the last file moves, so the first task and the moves are `infra` tasks: the first one's `verify` shows the test failing with the files still to move, and each move's shows the list shrinking. The final verification names the architecture scenarios.
    - The kit copies its templates into the change's folder, since a task subagent reads only the change's artifacts: `architecture-hexagonal.md`, and the test and the imports module it reads with, from `0.9.0`, as `architecture-hexagonal.template.ts.txt` and `architecture-imports.template.ts.txt`, so the project's typecheck, linter and test runner skip them. The owner chose this on 2026-12-10 over pasting both into the design, which would make every task read about 120 lines of code only the first one needs, and risk a slip in the copy. On OpenSpec 2.3.0, a change with both files passed `openspec validate --strict` with the same output as without them, `openspec status` listed only its four artifacts, and archiving moved both files untouched.
    - The rule and the test come with the change, not the kit: a test file runs with the full suite, so it would turn `check.sh` red in the kit's pull request, and a rule in place before the code moves would tell every session to follow a structure the code doesn't have yet. For a new backend, it recommends the framework's architecture when a framework sets the structure. Otherwise it recommends hexagonal for a backend with business logic worth isolating, and the framework's conventions or another architecture for a thin CRUD backend, or one whose logic lives in the database, such as row-level security policies and SQL functions. The choice goes in the repo's decision log, with its reason. The owner narrowed the default to this on 2026-12-10, from hexagonal for every backend without a framework:
    - In this flow hexagonal pays off: in-memory adapters let most `tdd` tasks test without the shared database, so more of them run in parallel; each part's folder lets the design split tasks with `touches` that don't overlap; and a test catches the main violation on every task.
    - On a backend that mostly reads and writes rows, its ports, mapping and in-memory fakes protect little, and agents told to apply it everywhere add ports that aren't needed.
    - Logic in the database sits outside the hexagon, and an opinionated framework already sets a structure that hexagonal would fight.
  - **Reaching subagents.** A subagent in a worktree under `.claude/worktrees/` doesn't load that worktree's `.claude/rules/` as it reads files there ([worktrees](https://code.claude.com/docs/en/worktrees#isolate-subagents-with-worktrees)). The task guide already has each task subagent read the rules that apply to its files, and `nen:task-reviewer` checks them.
  - **The design.** When the repo has `.claude/rules/architecture-backend.md`, a change's design places each new backend file in one of its parts, and its tasks are split by part. This comes from text in the core schema that applies only when the file exists. Each task subagent that changes a backend file also runs the project's architecture test, where there is one, in its own worktree before its task merges. The owner chose this on 2026-12-10 over an `architecture` layer:
    - the file stays the only switch, where a layer would have a repo choose twice, the file and a schema, and the two could disagree;
    - it adds no combinations;
    - the check needs no hook step, since the test runs before the merge.
  - **The check.** Claude Code doesn't enforce rules ([.claude directory](https://code.claude.com/docs/en/claude-directory)), so a plain test checks the dependency direction.
    - The kit adapts it from a template to the project's test runner and folders, as it does the raw color test, and it adds no dependency.
    - The table of parts and what each may depend on lives in the test. Hexagonal is one preset, and for a framework's architecture the table is optional, per repo.
    - The rule names the test's command, so the task guide and `scripts/check.sh` find it there. A repo that already uses an import-boundary tool keeps it, and the rule names that tool's command instead.
    - The template handles path aliases and re-exports, since a plain test reads import lines.
    - What needs judgment, such as business logic in a controller, goes to `nen:task-reviewer` through the rule.

    The owner chose this on 2026-12-10 over the stack's own import-boundary tool in every repo, which reads aliases and re-exports natively but adds a dependency to each project and differs per language, and over the reviewer alone, which runs only on tasks at `high` effort or more.
  - **The hexagonal template.** The rule the kit installs for hexagonal, approved by the owner on 2026-12-10. The owner asked that it follow the pattern's source, Alistair Cockburn's [article](https://alistair.cockburn.us/hexagonal-architecture/) from 2005, which the rule cites. A first draft's split of the inside into domain and application, its `in` and `out` folders and its "composition root" aren't in the article, so they were dropped or renamed.
    - **Parts.** The application, in `application/`: the use cases, written at its boundary, and its ports, each one a purposeful conversation with the outside. Driving adapters, in `adapters/driving/`, which drive the application through a port, such as HTTP handlers, CLI commands and queue consumers. Driven adapters, in `adapters/driven/`, which the application drives through a port, such as the database, external APIs and email. Startup, the entry point, which creates the adapters and passes them in.
    - **Dependencies.** The application depends only on itself, the standard library and the pure libraries the test allows. Both kinds of adapter depend only on the application and on their own kind, such as a repository using its shared database client, and startup on everything.
    - **Inside the application.** The article sets no layers inside the hexagon, so the template sets none. A project that wants a split, such as a domain apart from its use cases, adds it to its own `architecture-backend.md` and test table.
    - **Folders.** Named with the source's terms, driving and driven, in English in every project, so the test and the reviewer see the same names everywhere. A line per repo says whether each module has these folders or they sit at the backend's root.
    - **Rules:**
      - decide a new file's part before writing it, and ask when it fits none, or, in an orchestrated task, say so in the report;
      - framework, ORM, HTTP and SDK code lives only in adapters and at startup, and only the application's own types cross a port;
      - driving ports are the use cases callers invoke, and driven ports are interfaces the application declares and driven adapters implement;
      - a port is named by its purpose, not by the technology behind it, and changing the database doesn't change it;
      - an adapter converts between its port and its device and makes no business decisions, which includes turning a database or API error into one of the application's errors, and the application's errors into its protocol's, such as an HTTP status, without exposing internal details;
      - the application never creates an adapter.
    - **Tests.** The application is tested through its ports, driven from the tests, with an in-memory adapter in place of each driven one, never replacing the project's own modules.
    - **Conventions,** labeled in the rule as not from the source:
      - a driving adapter checks that input is well formed, and the application checks the business rules;
      - the clock, randomness and new IDs come through driven ports, so tests control them;
      - a use case that changes several things at once gets its transaction through a driven port;
      - each driven adapter has an integration test against what it wraps.
  - **The test template.** A `bun:test` file the kit adapts to the project's runner and folders, as it does the raw color test, approved by the owner on 2026-12-10:
    - a file's part comes from a folder name anywhere in its path, `application/`, `adapters/driving/` or `adapters/driven/`, and startup is the file the table names, so a hexagon per module and one for the whole backend both pass;
    - an import is a static `import ... from`, a re-export `export ... from`, or an `import()` or `require()` with a literal string; relative paths resolve against the importing file, path aliases come from the project's own alias configuration, and type-only imports count, since an adapter's type in the application is the leak the rule forbids;
    - the application imports only six pure built-in modules, `node:path`, `node:url`, `node:util`, `node:events`, `node:assert` and `node:buffer`, and what else the project adds to the same list, and adapters and startup import any module. The owner chose this on 2026-12-10 over every built-in module, found while building: built-ins such as `node:fs`, `node:http`, `node:child_process`, `bun:sqlite` and `bun` reach the file system, the network, a database or the shell, which only a driven adapter may do. `node:crypto` stays off the list, since the conventions bring randomness through a port;
    - a backend file outside every part fails the test unless the table lists it as an exception, such as generated code, so the application can't reach the outside through a stray file;
    - test files are exempt, since they wire the in-memory adapters;
    - across modules, one module's application may use another's, and reaching into another module's adapters breaks the same direction rule;
    - it prints one line per violation, with the file, the line, the two parts and the import.
  - **Build.** Plugin `0.8.0`, in one release with the design, as the owner approved on 2026-12-10, so it's tried end to end once:
    - `skills/kit/templates/architecture.template.ts`, the test template, split in `0.9.0` into [architecture-hexagonal.template.ts](skills/kit/templates/architecture-hexagonal.template.ts) and [architecture-imports.template.ts](skills/kit/templates/architecture-imports.template.ts), and its reference tests in [scripts/kit.test.ts](scripts/kit.test.ts): small projects in a temporary folder, one or more per approved point. Path aliases follow TypeScript's rules: `paths` resolve against `baseUrl` when it's set, otherwise against the `tsconfig.json`, and the longest prefix wins ([module reference](https://www.typescriptlang.org/docs/handbook/modules/reference.html)). Bun reads `tsconfig.json` with its JSON-with-comments loader ([file types](https://bun.com/docs/runtime/file-types)), so a `tsconfig.json` with comments works. An import inside a comment counts as one.
    - `kit.ts` takes `--backend <glob>` and `--architecture hexagonal|framework|other`, each needing the other, and keeps a project's own `.claude/rules/architecture.md`. `hexagonal` writes [architecture-hexagonal.md](skills/kit/templates/architecture-hexagonal.md), the approved rule with placeholders the skill fills in; `framework` and `other` write [architecture-stub.md](skills/kit/templates/architecture-stub.md). Plugin `0.9.0` renamed the flag `--backend-architecture` and the rule `architecture-backend.md`.
    - The kit's [SKILL.md](skills/kit/SKILL.md), written with `skill-creator`: the architecture question, filling in the rule and the test, and planning the move of an existing backend as an OpenSpec change. Its description didn't change, so it needed no trigger evals.
    - The core schema's design and tasks text, in [overlay.yaml](user/openspec/schemas/tdd-orchestrated/overlay.yaml). Both schemas built from OpenSpec 2.3.0 into a temporary data folder, passed `openspec schema validate`, and served the text to a throwaway change.
    - The [task guide](skills/orchestrate/task-guide.md): a task that changes a file under the rule's `paths` runs the architecture test `architecture.md` names, fixes what it lists inside its `touches` unless its `verify` expects it listed, and reports the rest.
    - 242 tests across `scripts/`.
    - The trial, on 2026-12-10, as `skill-creator`'s output eval: four `claude -p` runs on two throwaway Bun repos, with the plugin from this branch and both schemas built from it, and 15 assertions written before the runs. 14 of 15 passed, in 55 minutes for $14.53:
      - `/nen:kit` on a new backend, 5 of 5: the rule filled in, the test passing, and `scripts/check.sh` failing on a planted import from the application into a driven adapter, naming its file and line.
      - Planning a change on that backend, 2 of 2: the design gave each new file its part, and the adapter tasks came after the use-case task, with `touches` that don't overlap.
      - `/nen:orchestrate` on that change, 2 of 3: each file landed in the part the design named, and the final `check.sh` passed with the test in it. The docs task, which changed only `CLAUDE.md`, didn't run the test, though the task guide said it always runs.
      - `/nen:kit` on a flat backend the owner moves to hexagonal, 5 of 5: nothing architectural outside the change's folder, both templates copied byte for byte, and a plan whose first task writes the rule and the test and expects it to list both existing files.
      - The failure, and a task in the move's plan that changes a file its `verify` expects the test to still list, changed the task guide on 2026-12-11, with the owner's OK: a task runs the test when it changes a file under the rule's `paths`, and fixes what the test lists inside its `touches` unless its `verify` expects it listed.
- **Frontend architecture.** Started with the owner on 2026-12-11, with the same criteria as **Backend architecture**: frontend code follows one declared architecture, Feature-Sliced Design (FSD) by default, and the project's own choice wins. It follows FSD's official documentation: the [overview](https://github.com/feature-sliced/documentation/blob/main/src/content/docs/docs/get-started/overview.mdx), [layers](https://github.com/feature-sliced/documentation/blob/main/src/content/docs/docs/reference/layers.mdx), [slices and segments](https://github.com/feature-sliced/documentation/blob/main/src/content/docs/docs/reference/slices-segments.mdx) and [public API](https://github.com/feature-sliced/documentation/blob/main/src/content/docs/docs/reference/public-api.mdx).
  - **Where it's declared.** Each repo with a frontend declares its architecture in `.claude/rules/architecture-frontend.md`, scoped with `paths:` to the frontend's files. In the same release the backend's rule becomes `.claude/rules/architecture-backend.md`, the core schema's design text and the task guide read every `.claude/rules/architecture-*.md`, and the kit's flags become `--backend-architecture` and `--frontend-architecture`. The owner chose this on 2026-12-11 over keeping `architecture.md` for the backend next to a `frontend-architecture.md`, whose plain name would keep meaning the backend; the rename costs little while only the trial repos have the file.
    - One file for both sides would load the frontend's rules while Claude edits backend code.
    - The FSD rule stays out of the kit's `frontend.md`, which comes with every frontend: FSD is a choice, and its file is the switch.
  - **Moving an existing frontend.** In two stages, as FSD's [incremental adoption](https://github.com/feature-sliced/documentation/blob/main/src/content/docs/docs/get-started/overview.mdx) does it, with every merge green:
    - The first change lands whole. It writes the rule and the test, and puts every file in a layer, slice and segment, the docs' first two steps, so the check that every file belongs to a part passes. The import violations left go into a list in the test, each as a file and an import, so `scripts/check.sh` passes and new code follows FSD from that merge.
    - Later changes fix the listed violations, the docs' third step, pulling out entities and features, and each one takes its entries off the list.
    - The test fails on an import violation the list doesn't have, and on a listed one that no longer happens, so the list only shrinks. The decision log records what's left.

    The owner chose this on 2026-12-11 over one change that lands whole, as the backend's move does: the third step is redesign, not moving files, and on a large frontend it would wait in one long-lived branch.
  - **Choosing it.** `/nen:kit` asks which architecture a repo's frontend follows, as it does for the backend, and the project's choice wins:
    - **An existing frontend:** whether to move it to FSD. FSD's docs say to switch only when the current architecture is causing trouble, such as a change in one place breaking unrelated code, or new people slow to find their way ([migration](https://feature-sliced.design/docs/guides/migration/from-custom)), so the kit recommends the move only then. If not, `framework` or `other` describes what it follows.
    - **A new frontend:** `fsd` for an application, which is all FSD's docs ask ([overview](https://feature-sliced.design/docs/get-started/overview)). With a framework, the layers sit beside its routing as the docs' guides show, such as Next.js's, where they're named `_app` and `_pages` ([Next.js](https://feature-sliced.design/docs/guides/tech/with-nextjs)). `framework` when a framework sets a structure FSD's guides don't cover, and `other` for a library or UI kit, which FSD isn't for, or another architecture the owner wants.
  - **Carried over from the backend.** Settled for **Backend architecture** and applied as they stand, as the owner asked on 2026-12-11:
    - Task subagents read the rule by hand, as the task guide has them do, and `nen:task-reviewer` checks it.
    - The core schema's design text places each new frontend file in its layer, slice and segment, and the tasks split by slice, with a task after the tasks whose slices it imports, such as a feature after the entity it uses.
    - The check is a plain test the kit adapts from a template, with its table in the test and its command named in the rule. A project that uses Steiger, FSD's [linter](https://github.com/feature-sliced/steiger), keeps it, and its rule names Steiger's command. The kit doesn't add Steiger: it's in beta, it adds its dependencies to each project, and its config switches rules off per file, so it can't hold the move's list of single imports.
    - What needs judgment, such as a segment named by what its code is or code split off a page before anything reuses it, goes to the reviewer through the rule.
  - **The FSD template.** The rule the kit installs, from FSD 2.1's docs: [layers](https://feature-sliced.design/docs/reference/layers), [slices and segments](https://feature-sliced.design/docs/reference/slices-segments) and [public API](https://feature-sliced.design/docs/reference/public-api).
    - **Layers,** top to bottom: `app`, `pages`, `widgets`, `features`, `entities` and `shared`. A file imports only from layers strictly below its own. `processes` is deprecated and left out, and the rule repeats the docs' caution on `widgets`, whose role overlaps that of features.
    - **Slices** split `pages`, `widgets`, `features` and `entities` by business domain, and never import each other on the same layer. Entities that reference each other are the exception, through a public API made for the importer, `entities/A/@x/B`, kept few.
    - **`app` and `shared`** have segments, not slices, and their segments import each other freely.
    - **Public API.** Every slice, and every segment of `app` and `shared`, has an `index` file, and code outside it imports only that file.
    - **Segments** are named by purpose, `ui`, `api`, `model`, `lib`, `config` or the project's own, never by what the code is, such as `components`, `hooks`, `types` or `utils`.
    - **Pages first:** code stays in its page until another page reuses it, and no slice is split off in advance ([from v2.0](https://feature-sliced.design/docs/guides/migration/from-v2-0)).
    - As for the backend, a new file's layer, slice and segment are decided before it's written, and one that fits none is a question.
  - **The test template.** Carried over from the backend's: the same import reading and path aliases, test files exempt, one line per violation, and `EXCEPTIONS` for files outside every layer, such as generated code. The import reading moves into a module both tests share, as the owner's rule on extending what exists asks. Specific to FSD:
    - a file's layer is the first folder under the frontend's root, with the layers' folder names in a table, so Next.js's `_app` and `_pages` work; on a sliced layer, the next folder is the slice;
    - every frontend file sits in a layer; below a sliced layer, in a slice; and inside a slice, or in `app` or `shared`, in a segment or a public API file;
    - an import into another slice or segment reaches a lower layer, another segment of the same `app` or `shared`, or an entity's `@x` file named for the importing entity, and always through a public API;
    - packages are free, since FSD sets no rule on them;
    - the move's list holds a file and an import per entry, and the test fails on a violation the list doesn't have and on a listed one that no longer happens.
  - **Build.** Plugin `0.9.0`, in one release with the design, as the backend's was:
    - [architecture-fsd.template.ts](skills/kit/templates/architecture-fsd.template.ts), the FSD test template, and its reference tests in [scripts/kit.test.ts](scripts/kit.test.ts), one or more per point: a clean app, an import from a higher layer, cross-imports and `@x`, public APIs of slices and of `shared`'s segments, files outside every layer, slice or segment, imports into files outside every layer, Next.js's `_app` and `_pages`, and the move's list.
    - The hexagonal test's file walk, import reading and path aliases moved into [architecture-imports.template.ts](skills/kit/templates/architecture-imports.template.ts), which both tests import, as the owner's rule on extending what exists asks. The hexagonal reference tests pass unchanged.
    - `kit.ts` takes `--frontend-architecture fsd|framework|other`, which needs `--frontend`, and `--backend-architecture` in place of `--architecture`. Each side's rule is `architecture-<side>.md`, from [architecture-fsd.md](skills/kit/templates/architecture-fsd.md), [architecture-hexagonal.md](skills/kit/templates/architecture-hexagonal.md) or the stub. `--frontend` alone still writes the token rule, which a frontend moving to FSD needs.
    - The kit's [SKILL.md](skills/kit/SKILL.md), following `skill-creator`'s writing guide: the frontend question, filling in both sides' rules and tests, and both moves. Its description didn't change, so it needed no trigger evals.
    - The core schema's design and tasks text, in [overlay.yaml](user/openspec/schemas/tdd-orchestrated/overlay.yaml), and the [task guide](skills/orchestrate/task-guide.md) read every `.claude/rules/architecture-*.md`. Both schemas built from OpenSpec 2.3.0 into a temporary data folder and passed `openspec schema validate`.
    - 259 tests across `scripts/`.
    - The trial, on 2026-12-11, as `skill-creator`'s output eval: four `claude -p` runs on two throwaway Bun repos, with the plugin from this branch and both schemas built from it, and 15 assertions written before the runs. The storefronts were plain TypeScript, whose UI functions return HTML, so the task worktrees needed no framework. All 15 passed, in 59 minutes for $14.64:
      - `/nen:kit` on a new storefront on FSD and a new backend on hexagonal, in one repo, 5 of 5: each side's rule filled in and scoped to its files, the three test files passing, and `scripts/check.sh` failing on a planted import from an entity into a feature, through the `@/` alias, and on one from the application into a driven adapter, each naming its file and line. It left the entry file, `web/src/main.ts`, outside the layers as an exception in the test, and named FSD's `app/entrypoint` segment as the alternative. The owner chose on 2026-12-11 to leave the entry file's place to each project, with no line in the kit: a React app alone may start from `src/main.tsx`, a bootstrap file or `app/`, FSD's docs call the `entrypoint` segment framework-specific ([layers](https://feature-sliced.design/docs/reference/layers)), and both places pass the test. Inside `app/` the test checks the file's imports; as an exception it doesn't.
      - Planning a storefront change, 2 of 2: the design placed each new file, with the header in `app/layout`, after FSD's page-layout guide, the cart in `entities/cart`, since the header and the page both use it, and the products and their price format in their page, by pages first. The tasks that use the cart came after the task that creates it.
      - `/nen:orchestrate` on that change, 3 of 3: each of the five tasks reported the frontend test's command and result, the final `check.sh` passed with both architecture tests, and every file landed where the design put it.
      - `/nen:kit` on a flat storefront the owner moves to FSD, 5 of 5: nothing architectural outside the change's folder, the three templates copied byte for byte, and a plan whose first task writes the rule and the test and expects it to list all 8 files, with a task that fills the list before the final check. With one page, pages first put every file in `pages/products`, so the plan expects no violations left, and the run didn't try a list with entries; the reference tests do. The session told the owner that the cart's coupling stays inside that slice until a later change pulls out `entities/cart`.
      - Outside this release: inside the sandbox, `kit.ts`'s dry run failed with `EACCES` on the placeholder the sandbox puts where `.claude/settings.json` is missing, so the session ran it outside the sandbox. Fixed in plugin `0.9.1`, the way the owner chose on 2026-12-11 over a line in `SKILL.md` alone or treating the placeholder as a missing file: the kit lists a file it can't read for the owner, adds nothing over it, and goes on with the rest, and `SKILL.md` says to run the dry run again outside the sandbox. In a `claude -p` session started in a throwaway repo with no `.claude/settings.json`, the sandboxed dry run exited 0 and listed the file it couldn't read, and the same run outside the sandbox would add it: 4 of 4 assertions.

Settled in phase 6, from 2026-12-11:

- **What the command covers.** It checks everything the harness needs and installs only the harness's own configuration. The owner chose this on 2026-12-11 over covering only the harness's pieces, and over installing every tool as well, which would have the script run `sudo` and global installs:
  - it checks Claude Code, Bun, git, `gh`, `bubblewrap` and `socat`, Node and OpenSpec's version, gitleaks, a GitHub SSH key or `CLAUDE_CODE_PLUGIN_PREFER_HTTPS`, the Context7 sign-in and the heavy-run lock;
  - for each one missing, it prints the exact command, and the owner runs it: the script runs no `sudo` and installs no program;
  - it writes only configuration under the home folder: the rules link, the settings, the OpenSpec schemas, OpenSpec's skills and the lock file.
- **Its form,** settled in phases 0 and 1: TypeScript for Bun, grown from `apply.ts`. A new machine needs git, Bun and the clone before it runs, and the README keeps those as the only steps before it.
- **The report.** One text report, grouped the way `/nen:kit`'s is. The owner chose this on 2026-12-11 over a file-by-file diff, and over adding a JSON output:
  - **Would add, Would change and Already in place,** for the harness's own pieces, with each settings key's value on the machine next to the base's.
  - **For you to do:** each missing tool with its command, and the Context7 sign-in.
  - **On this machine, kept:**
    - its own `CLAUDE.md` and rules;
    - personal skills, agents, commands and output styles ([Claude Code features](https://code.claude.com/docs/en/agent-sdk/claude-code-features), [permissions](https://code.claude.com/docs/en/permissions));
    - hooks in its settings;
    - plugins at user scope, from `claude plugin list --json`, leaving out the project's own and Claude Code's built-in ones ([plugin CLI](https://code.claude.com/docs/en/plugins/cli-reference));
    - MCP servers, from `claude mcp list`, which also shows the Context7 sign-in by marking a server that needs a browser sign-in `! Needs authentication` ([MCP](https://code.claude.com/docs/en/mcp));
    - managed settings in `/etc/claude-code/`, which take precedence over the user's ([managed settings](https://code.claude.com/docs/en/managed-settings)).
  - **Flagged among them:**
    - a personal skill or agent with the name of one of nen's;
    - a second Context7 next to the plugin;
    - allow rules that aren't in the base, which `prune` would drop;
    - managed settings that override the base.
  - `--dry-run` prints the report and changes nothing of the harness's, though the `claude mcp list` it runs writes Claude Code's own MCP logs. A run writes, then prints what it did, as the kit does.
- **Tests.** Unit tests in `scripts/`, with temporary folders and fake tools on a trimmed `PATH`, so each check is tested with its tool there and missing. Then two trials, as the owner chose on 2026-12-11 over a throwaway home folder alone, or a container alone:
  - **An empty machine:** a fresh `ubuntu:24.04` container under Docker Desktop, given only git, Bun and the clone. The report lists every missing tool with its command. Then some are installed in the container and the command runs again.
  - **A machine with a setup:** a copy of WSL's `~/.claude` without `.credentials.json`, in a throwaway home folder, for the part the machine keeps and the conflicts flagged in it.
  - The trial's containers and images are removed afterwards.
- **What `remove` does with the new writes.** It leaves OpenSpec's skills and the lock file, and lists them as kept: projects that use OpenSpec still need the skills, and the kit's scripts still take the lock. The owner chose this on 2026-12-11 over deleting both, or the lock alone.
- **OpenSpec's profile.** The script reports a profile without `verify` or `archive`, the workflows `/nen:orchestrate` runs, and leaves OpenSpec's config to the owner, as the first decision says. The owner chose this on 2026-12-11 over the script writing WSL's `custom` profile into OpenSpec's config, or saying nothing. A new machine gets OpenSpec's `core` profile, which has no `verify`; WSL has `custom`, with `propose`, `explore`, `new`, `continue`, `apply`, `ff`, `archive` and `verify`.
- **Build,** on 2026-12-11, in steps 1 to 5 of the approved plan, each test first:
  - Tests for what `apply.ts` already did, then the report's groups, in [scripts/apply.test.ts](scripts/apply.test.ts). A built schema names its source, such as `from OpenSpec 2.3.0's spec-driven`.
  - The tool checks and the inventory in [scripts/machine.ts](scripts/machine.ts), tested in [scripts/machine.test.ts](scripts/machine.test.ts) with the fake tools in [scripts/fake-tools.ts](scripts/fake-tools.ts), on a `PATH` that holds only them, so a real tool on the machine never answers. One `claude mcp list` serves both the Context7 check and the list of MCP servers.
  - OpenSpec's skills, its profile, and the lock, in `apply.ts`.
  - Found while building:
    - OpenSpec follows `CLAUDE_CONFIG_DIR`: with it set, `openspec init --scope global --tools claude` linked the skills into `$CLAUDE_CONFIG_DIR/skills`, tried in a throwaway home folder. `openspec update` with no skills on the machine and no `openspec/` folder exits 1, so the script checks the skills folder instead.
    - On WSL, `claude mcp list` didn't list the `claude.ai context7` connector the base blocks.
    - `~/.claude/skills/` also holds `synced/`, the skills synced from claude.ai, and a hidden `.trash/`. The script counts a folder as a personal skill only when it has a `SKILL.md`, and leaves `openspec*` to OpenSpec.
    - Inside Claude Code's sandbox, the SSH probe can't see the key or resolve `github.com`, and `claude mcp list` can't reach the servers, so both checks fail there. The usage text and the Install steps say to run it from your own terminal.
- **Review,** on 2026-12-11, of pull request #34 with `/code-review` at `high`. Fixed on the branch, each with a failing test first; 308 tests across `scripts/`:
  - A tool that runs but fails, such as an OpenSpec that needs a newer Node, was read as present, with a version taken from its error. It's now left to the owner with its first line of error.
  - With an OpenSpec too old for the kit, `apply.ts` still ran `openspec init`. It now leaves the skills to the owner until OpenSpec is updated.
  - A key that GitHub would accept, on a machine where `github.com` isn't in `known_hosts` yet, was reported as no key. It's now named as a missing host key, with GitHub's fingerprints to check it against ([fingerprints](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/githubs-ssh-key-fingerprints)).
  - A warning on stderr broke the parse of `claude plugin list --json`, and a failed or slow `claude mcp list` read as a missing Context7 plugin. Output is now read from stdout, and a failed command is reported as failed.
  - From phase 1: after stopping on `rules/nen`, the script still merged the settings and built the schemas. It now stops there and prints what it found.
  - Smaller: an allow rule the base dropped in the same run was also flagged as the machine's; a failed `openspec init` was listed as added; a lock it couldn't create threw before the report; plugins at project scope were listed as the machine's.
- **Trial on a machine with a setup,** on 2026-12-11, 11 of 12 assertions written before the run. A copy of WSL's `~/.claude` without `.credentials.json`, and without transcripts, history, caches and logs, which the script never reads, in a throwaway home folder. The rules link pointed at the branch's clone, and the data folder at a copy. Planted: a `CLAUDE.md`, a personal `kit` skill and `doc-writer` agent, a Stop hook, an allow rule outside the base, and a user MCP server named `context7`.
  - The dry run would add only the lock. It found the tools, the settings matching the base, both schemas and the 10 OpenSpec skills in place; left to the owner the Context7 sign-in, missing without credentials, and OpenSpec's `core` profile, since the copy had no OpenSpec config; and listed, in order, the `CLAUDE.md`, the flagged skill and agent, the hook, the flagged allow rule, the `vercel` plugin and its server, and the flagged second Context7. It listed nothing from `synced/` or `.trash/`, and no claude.ai connector.
  - A real run added only the lock and left `settings.json` byte for byte; a second run had nothing to add; `remove --dry-run` would take out the link, the recorded settings and both schemas, and kept OpenSpec's skills and the lock.
  - The miss was in the prediction: the GitHub check passed though the throwaway home had no `~/.ssh`, because ssh finds keys through the account's home directory, not `$HOME`.
  - Nothing that `apply.ts` writes changed in the dry run, but the `claude mcp list` it runs writes Claude Code's own MCP logs under `~/.cache/claude-cli-nodejs/`.
- **Trial on an empty machine,** on 2026-12-11, 7 of 8 assertions written before the run. A fresh `ubuntu:24.04` container under Docker Desktop, given git, curl and unzip from apt, Bun 1.4.5 from its installer, and the branch's tracked files.
  - The dry run exited 0 and wrote nothing. Only Bun and git were in place. It would add the rules link, 73 settings entries and the lock. "For you to do" gave each missing tool its command, in order: Claude Code, `gh`, `bubblewrap` and `socat`, Node, OpenSpec, gitleaks, the GitHub key, then the two schemas and OpenSpec's skills waiting on OpenSpec. It had no Context7 line, since Claude Code was missing.
  - A real run left `settings.json` equal to the base, and a second run had nothing to add. After `apt-get install bubblewrap socat nodejs`, the sandbox packages were in place, and Ubuntu's Node 18.19.1 was reported as older than 22.20.0. Ubuntu's `nodejs` package has no npm, and Node from nodejs.org or a version manager does.
  - The miss was in the prediction again: `apt-get install git` also installs `openssh-client`, which git recommends, so the report said no key, not that ssh was missing. The missing-ssh line is covered only by the unit tests.
  - The container and the image, which wasn't on the machine before, were removed afterwards.

Settled in phase 7, from 2026-12-12:

- **Where it comes from.** Feedback from moving piti's frontend to FSD on an integration branch, `integracion/fsd`, with `/nen:orchestrate`. The owner went through it on 2026-12-12 and kept five items: a base branch other than the default, a script for the change worktree, waiting for the pull request's CI, a path for small fixes without OpenSpec, and splitting shared into generic and business modules in the FSD template. They added a sixth: the orchestrator picks its subagents' models and efforts.
- **Dropped,** by the owner on 2026-12-12:
  - A trial move of one screen, with measurements, before an architecture migration. Whether to migrate is the developer's call: the kit keeps its criteria and adds no steps.
  - A far-off timezone in the kit's `check.sh`, so date bugs fail every hour of the day. It's too particular, and a failing CI run already points to it.
  - Checking that the CI job is a required check on the default branch. Each repo sets its own rules: [user/rules/git.md](user/rules/git.md) already only reports an unprotected branch and drafts the steps, and that stays a suggestion.
- **Hidden folders.** The feedback asked the FSD template to skip hidden folders, such as the `.claude/.cc-writes` the sandbox leaves where a command runs. The kit's import reader already skips them, from plugin `0.8.0`. The bug was in piti's own test of shared's modules, which listed folders its own way, fixed in piti's `59cb023`; the split of shared that comes into the template brings the fix with it.
- **Model and effort of each subagent.** The orchestrator picks them, as the owner chose on 2026-12-12 over dropping the tags from `tasks.md`, or keeping them binding:
  - The `model` and `effort` tags stay in `tasks.md`, optional, as the planner's suggestion from when it understood the task. `plan.ts` no longer requires them, and still checks their values.
  - The orchestrator picks both when it launches each task, from the suggestion, the task itself and how earlier tasks went, and may change a pick later without asking. It picks the reviewer's too.
  - The plan the owner approves lists the picks, and `fable`, `xhigh` and `max` still wait for the owner's OK, under the cost rule in [user/rules/subagents.md](user/rules/subagents.md). That rule's first bullet changes to match.

## Docs

- [user/rules/](user/rules/): the global rules, one file per theme.
- [user/settings.json](user/settings.json): the settings base that `scripts/apply.ts` merges into each machine's `settings.json`.
- [skills/kit/](skills/kit/): the `/nen:kit` hatsu, its script and its templates.
- [skills/humanizador/](skills/humanizador/): the `/nen:humanizador` hatsu and the license notice of the skill it adapts.
- [docs/config-map.md](docs/config-map.md): where Claude Code keeps its configuration on Linux.
- [docs/handoff.md](docs/handoff.md): the current state, for the next session.

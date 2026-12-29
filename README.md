<p align="center">
  <img src="assets/logo.png" alt="nen-harness logo" width="640">
</p>

# nen-harness

A personal setup for Claude Code, and from phase 9 for Google Antigravity's CLI, kept in one repo so it doesn't have to be rebuilt by hand after every change of job or machine.

Themed after Hunter x Hunter: the harness is the nen, and each **hatsu** is a skill written for this setup.

**Status:** phases 0 to 9 are done: the global rules and the settings base install with one command, the plugin installs from GitHub, the sandbox is on, and the base enables Context7. The plugin's hatsus are `/nen:kit`, which sets up a repo's common files, its stack variants and its architecture, `/nen:orchestrate`, which applies an OpenSpec change with subagents, and `/nen:humanizador`. A new machine is checked and set up with one command. From phase 9, the same repo is a plugin for Antigravity too, with the global rules, a permissions base for its CLI, Context7 and the three hatsus, `/nen:orchestrate` from `0.19.0`. To install it there, see [Antigravity](#antigravity). From plugin `0.17.0`, `/nen:orchestrate` can give a task to the other tool's models through its command line.

## Scope

- Claude Code, and Google Antigravity's CLI, `agy`. Antigravity's desktop App and IDE are out for now.
- Linux only: WSL and native Linux. Other systems get added if they're ever needed.
- No credentials, API keys or tokens. This repo is public.

## How it will work

Two pieces, because a plugin can't carry everything:

1. **A Claude Code plugin**, with this repo as its own marketplace. It carries the hatsus, guardrail hooks, subagents and MCP server definitions. Claude Code installs and updates it, next to whatever the machine already has. See [publish a plugin](https://code.claude.com/docs/en/plugins/publish).
2. **A user-scope base** for what a plugin can't carry. A plugin is made of skills, subagents, hooks, MCP servers and similar components, and a `CLAUDE.md` at its root isn't loaded ([plugin components](https://code.claude.com/docs/en/plugins/components), [manifest reference](https://code.claude.com/docs/en/plugins/manifest-reference)). So global instructions go to `~/.claude/rules/` ([memory](https://code.claude.com/docs/en/memory)), and permissions and a few personal settings are merged into the existing `~/.claude/settings.json` ([settings](https://code.claude.com/docs/en/settings)).

Both pieces merge with what a machine already has and never overwrite it.

Antigravity gets the same two pieces from the same files. The repo carries a second manifest, `.antigravity-plugin/plugin.json`, the layout Antigravity's docs give for a repo that also ships a Claude Code plugin ([build plugins](https://antigravity.google/docs/build-plugins/)), and `scripts/apply.ts` sets up the rules and the permissions for both tools. Only what the two tools read differently has a second version. See [Antigravity](#antigravity).

## Install

Each tool gets two parts: its plugin, from GitHub, and the base, which is the global rules, the permissions and OpenSpec's skills. One command, from a clone of this repo, checks the machine and sets up the base for the tools the machine uses, one or both.

| | Claude Code | Antigravity's CLI |
|---|---|---|
| The plugin | `claude plugin install nen --marketplace Krud3/nen-harness` | `agy plugin install https://github.com/Krud3/nen-harness` |
| The base | `bun scripts/apply.ts`, from a clone | The same command |
| Context7's sign-in | `/mcp`, then `plugin:context7:context7` | `/mcp`, then `nen_context7` |
| A new release | Arrives on its own, with auto-update | Run the install command again |
| The steps | [Claude Code](#claude-code), then [New machine](#new-machine) | [Antigravity](#antigravity) |

For Claude Code, to keep the harness apart from a machine's existing setup, give it its own config folder with `alias claude-nen='CLAUDE_CONFIG_DIR=~/.claude-nen claude'`, and run both parts with `CLAUDE_CONFIG_DIR` set the same way. Each folder has its own settings, plugins, history and login ([env vars](https://code.claude.com/docs/en/env-vars), [authentication](https://code.claude.com/docs/en/authentication)).

### Claude Code

Its plugin, from a shell, on Claude Code 2.1.292 or later:

```bash
claude plugin install nen --marketplace Krud3/nen-harness
```

- This adds the `nen-harness` marketplace to the user settings and installs `nen@nen-harness` at user scope. Inside a session, `/plugin install nen --marketplace Krud3/nen-harness` does the same, from Claude Code 2.1.275 on ([install plugins](https://code.claude.com/docs/en/plugins/install)).
- The settings that `apply.ts` merges, below, also declare the marketplace with auto-update on and enable the plugin, and Claude Code installs an enabled plugin at the start of the next session ([plugins for an organization](https://code.claude.com/docs/en/plugins/org)). On a machine that has them, this command isn't needed.
- Without those settings, turn auto-update on once per machine: in `/plugin`, open **Marketplaces**, select `nen-harness` and turn auto-update on. Each new release then arrives in the background after the next startup. Without auto-update, `claude plugin update nen@nen-harness` fetches it ([loading](https://code.claude.com/docs/en/plugins/loading#when-auto-update-runs)).
- On a machine without a GitHub SSH key, set `CLAUDE_CODE_PLUGIN_PREFER_HTTPS=1` in the environment Claude Code starts from, such as the shell profile. The shell install falls back to HTTPS on its own, but updates and installs from inside a session don't, so without it they fail ([host a marketplace](https://code.claude.com/docs/en/plugins/host-marketplace)).
- The plugin carries three hatsus, `/nen:kit`, in [Per-repo kit](#per-repo-kit), and `/nen:orchestrate` and `/nen:humanizador`, under **OpenSpec flow** and **humanizador** in [phase 5's decisions](docs/decisions/phase-5.md), and two agents, `nen:task-reviewer` and `nen:doc-writer`.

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
bun scripts/apply.ts --tools claude,agy   # choose the tools this machine uses
```

- **The tools.** The harness serves Claude Code, `claude`, and Antigravity's CLI, `agy`, and a machine can use one or both. The first run in a terminal asks which, and offers what it finds installed. The answer is saved in `~/.config/nen/tools.json`, and later runs reuse it. `--tools` sets it without the question. A tool left out of a new choice loses what apply added for it. A run that can't ask, such as one an agent starts, sets up Claude Code, and Antigravity where `agy` is installed, and saves nothing.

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
  - With Antigravity among the tools: its CLI, `agy`, and the `nen` plugin there, installed, enabled and at this clone's version.
  - Node 22.20 or later and OpenSpec 2.1 or later ([OpenSpec installation](https://github.com/fission-ai/openspec/blob/main/docs/installation.md)).
  - gitleaks 8.19 or later, the first with `gitleaks git`, under [gitleaks](#gitleaks) below.
  - A GitHub SSH key that works without a prompt, with `github.com` in `~/.ssh/known_hosts`, or `CLAUDE_CODE_PLUGIN_PREFER_HTTPS=1`, so plugin updates from inside a session don't fail ([host a marketplace](https://code.claude.com/docs/en/plugins/host-marketplace)).
  - The Context7 sign-in, from `claude mcp list`. On a machine where Claude Code hasn't started yet, the plugin isn't installed, so the report asks for a first session and a second run. To sign in, run `/mcp`, select `plugin:context7:context7` and follow the browser sign-in. See **Context7** in [phase 5's decisions](docs/decisions/phase-5.md).
  - OpenSpec's profile. `/nen:orchestrate` runs OpenSpec's `verify` and `archive` workflows, and the default `core` profile has no `verify` ([profiles](https://github.com/fission-ai/openspec/blob/main/docs-lab/reference/configuration/config-json.md)). The report then says to run `openspec config profile`, add it, and run `openspec update`.
- **What it writes,** only under the home folder, and never over something else:
  - The rules are linked, not copied, so a `git pull` updates them. Claude Code reads rule folders recursively and follows the link ([memory](https://code.claude.com/docs/en/memory)); this was tested on 2026-12-08. If `rules/nen` is already something else, the script stops, says why, and writes nothing else. It also lists the machine's own rules, which load next to these: neither set overrides the other, so they have to agree.
  - The settings are merged into `settings.json`, never overwritten: see **Settings merge** in [phase 3's decisions](docs/decisions/phase-3.md). Run the script again after a `git pull` that changes `user/settings.json`.
  - The OpenSpec schema `tdd-orchestrated`, and its combinations, are built from the installed OpenSpec's own `spec-driven` and the additions in `user/openspec/`, into `~/.local/share/openspec/schemas/`. Run the script again after upgrading OpenSpec, or after a `git pull` that changes those additions. Without OpenSpec, it skips them and says so. See **OpenSpec flow** in [phase 5's decisions](docs/decisions/phase-5.md).
  - OpenSpec's skills for Claude Code, when the config folder has none, with `openspec init --scope global --tools claude` ([setup](https://github.com/fission-ai/openspec/blob/main/docs-lab/start/setup.md)). Init also creates `openspec/` wherever it runs, so the script runs it in a temporary folder and deletes that afterwards.
  - The empty lock file `~/.cache/nen/heavy.lock`, which the kit's scripts take for heavy runs. Inside the sandbox they can only open it, not create it.
- `prune` is the one mode that deletes what the machine had: it leaves `permissions.allow`, `ask` and `deny` exactly the base's, deny rules included. Run it with `--dry-run` first; only `settings.json.nen-backup` brings the pruned rules back.
- `remove` leaves OpenSpec's skills and the lock, and lists them as kept: projects that use OpenSpec still need the skills, and the kit's scripts still take the lock.

### Antigravity

From plugin `0.14.0`. Five steps, on a machine that has none of it:

1. **Antigravity's CLI.** Install `agy` ([getting started](https://antigravity.google/docs/getting-started/)), then start it once and sign in:

   ```bash
   curl -fsSL https://antigravity.google/cli/install.sh | bash
   agy
   ```

   - The installer puts `agy` in `~/.local/bin`, and `agy update` brings a later version.
   - The first start opens the browser to sign in. Over SSH it prints a link and asks for the code the browser gives ([install](https://antigravity.google/docs/install/)). `agy login` signs in from the shell.
2. **Bun, git and a clone of this repo,** with the three commands under [New machine](#new-machine). The plugin's hook is a Bun script, so `bun` has to be on the `PATH` of the shell `agy` starts from.
3. **The plugin** ([plugins](https://antigravity.google/docs/plugins/)):

   ```bash
   agy plugin install https://github.com/Krud3/nen-harness
   agy plugin list
   ```

   The list shows `nen (enabled, <version>)`, with 3 skills, 2 agents, 1 MCP server and 1 hook.
4. **The base,** from the clone, in your own terminal:

   ```bash
   bun scripts/apply.ts --dry-run   # check the machine and show what would change
   bun scripts/apply.ts             # write it
   ```

   - The first run asks which tools the machine uses, and offers the ones it finds: pick Antigravity, or both. `--tools agy`, or `--tools claude,agy`, answers without the question. The choice is the whole list: a tool left out of it loses what apply added for it.
   - It adds the global rules, the hooks, the permissions and OpenSpec's skills, under **What `apply.ts` adds for Antigravity** below, and prints the command for anything the machine is missing. [New machine](#new-machine) has the rest: its report, `prune` and `remove`.
5. **Context7's sign-in,** once on each machine: in `agy`, type `/mcp`, select `nen_context7`, marked `[Auth Needed]`, and choose **Authenticate** ([MCP](https://antigravity.google/docs/mcp/)).

After that, `/nen:kit`, `/nen:orchestrate` and `/nen:humanizador` are there in any repo, and the global rules load in every session. A second dry run says what's in place. On WSL on 2026-12-14, its lines for Antigravity:

```
Antigravity's folder: ~/.gemini
Tools: Claude Code and Antigravity's CLI, saved in ~/.config/nen/tools.json

Already in place:
  Antigravity CLI 1.5.30
  Antigravity: the nen plugin, 0.20.0
  ~/.gemini/config/skills: 10 of OpenSpec's skills
  ~/.gemini/config/rules.json, matching the base
  ~/.gemini/antigravity-cli/settings.json, matching the base
```

- **To take it out:** `agy plugin uninstall nen` removes the plugin. `bun scripts/apply.ts --tools claude`, a choice without `agy`, takes out what apply added for Antigravity and keeps Claude Code's, and `bun scripts/apply.ts remove` takes out both.

- **The plugin** carries `/nen:humanizador`, `/nen:kit` (from `0.16.0`, in [Per-repo kit](#per-repo-kit)), `/nen:start` and `/nen:finish` (from `0.26.0`, the method-agnostic change lifecycle with [skills/start/start-agy.ts](skills/start/start-agy.ts) linked as `nen-start`), and `/nen:orchestrate` (from `0.19.0`, with swarm workers for Antigravity's own tasks, `task-reviewer` and `doc-writer` in [agents/](agents/) off the board via `invoke_subagent`, [skills/orchestrate/launch.ts](skills/orchestrate/launch.ts) for tasks sent to Claude's models, and [skills/orchestrate/start-agy.ts](skills/orchestrate/start-agy.ts) linked as `nen-orchestrate` from `0.24.0` to create or reuse the change worktree and open `agy -i "/nen:orchestrate <change>"` inside it from the repo root).
- **A task for the other tool's models,** from `0.17.0`. When you orchestrate a change in Claude Code and want some of its tasks done by Gemini, say so when you OK the plan, such as "the docs tasks on Gemini". The orchestrator then gives each of those tasks to `agy -p`, in a git worktree of its own, through [skills/orchestrate/launch.ts](skills/orchestrate/launch.ts), and proves, reviews and merges its branch like any other task's. Antigravity's FAQ allows `agy -p` as a subagent of another harness ([FAQ](https://antigravity.google/docs/faq/)).
  - It needs both tools among the machine's, the choice `apply.ts --tools` saved.
  - A run there can't ask you anything and you don't see it in the orchestrator's window, so it runs in `auto` mode, under that tool's own permissions and sandbox, and on that tool's quota. Each run's events go to a log you can follow, in `~/.cache/nen/launch/<repo>/<change>/`.
  - The same script takes `--tool claude`, for an orchestrator in Antigravity that gives a task to `claude -p`, on your Claude subscription, from `0.19.0`. From `0.21.0`, "task 2.1 on Claude" alone means a swarm worker on one of Antigravity's own Claude models, on Antigravity's quota: say "with `claude -p`" for the other.
- **Hooks for every session,** in [user/antigravity/hooks/](user/antigravity/hooks/), from `0.23.0`. `apply.ts` merges [user/antigravity/hooks.json](user/antigravity/hooks.json) into `~/.gemini/config/hooks.json` ([hooks](https://antigravity.google/docs/hooks/)), so they run in your session, in a subagent and in a swarm worker. Inside the plugin, where they were until `0.22.0`, they never ran in a worker, seen on 2026-12-14 with `agy` 1.5.30. Two so far:
  - [secrets-guard.ts](user/antigravity/hooks/secrets-guard.ts), from `0.15.0`, runs before Antigravity reads a file or runs a shell command. It denies reading a `.env` file, and any shell command that names one or names a path your `read_file` deny rules cover, such as `~/.ssh`. For shell commands it matches the command's text, so it's a guard against slips and not a wall: a command that reaches the file without naming it gets past.
  - [daemon-guard.ts](user/antigravity/hooks/daemon-guard.ts), from `0.22.0`, runs before a shell command. It refuses a server or watcher started as a daemon whose output isn't sent to a file, and its refusal gives the command to run in its place. While such a command runs, Antigravity writes its whole output again each second that brings more ([issue 1641](https://github.com/google-antigravity/antigravity-cli/issues/1641)): on WSL, a dev server with a 196 KB log cost 14 MB of writes in 14 seconds. Every other command passes. It comes out when Antigravity fixes the fault.
- **Rules only Antigravity reads,** in [user/antigravity/rules/](user/antigravity/rules/), from `0.22.0`. `apply.ts` lists the folder next to the global rules, so every session gets them, a swarm worker's included. Inside the plugin, where they were in `0.21.1` and `0.21.2`, they never reached a worker. Claude Code doesn't load them: its link points at `user/rules` alone.
  - [linked-skills.md](user/antigravity/rules/linked-skills.md): on a machine that also has Claude Code, OpenSpec installs its skills for Antigravity as links into `~/.agents/skills/`, and Antigravity's `read_file` refuses a path through such a link, so the model couldn't load them. The rule tells it to read the real path the refusal names.
  - [long-commands.md](user/antigravity/rules/long-commands.md): against the same fault as the guard above. On WSL, a 200 KB log and 16 more lines cost about 10 MB of writes. The rule sends a long or chatty command's output to a file, caps a search by line length and bytes, and ends background tasks. Its three habits come from [antigravity-ssd-guard](https://github.com/eric-rolph/antigravity-ssd-guard), an MIT plugin by Eric Rolph. It comes out when Antigravity fixes the fault.
  - [orchestrate-launcher.md](user/antigravity/rules/orchestrate-launcher.md): from `0.24.0`, recommends `nen-orchestrate <change>` from the repo root once a `tdd-orchestrated` change is ready to orchestrate, since Antigravity sessions stay in the directory where `agy` started.
- **Context7,** from `0.18.0`. The plugin bundles Context7's MCP server, in [mcp_config.json](mcp_config.json), at its OAuth endpoint, so no key sits in any file ([Context7's OAuth](https://github.com/upstash/context7/blob/master/docs/howto/oauth.mdx)). Sign in once on each machine: in `agy`, type `/mcp`, select `nen_context7`, marked `[Auth Needed]`, and choose **Authenticate** ([MCP](https://antigravity.google/docs/mcp/)). After `bun scripts/apply.ts`, the base allows the server's tools, `mcp(nen_context7/*)`, and denies reading `~/.gemini/antigravity/mcp_oauth_tokens.json`, where Antigravity keeps MCP sign-ins. Claude Code gets Context7 from its own plugin, which the settings base enables.
- **Updates.** `agy plugin install` copies the plugin into `~/.gemini/config/plugins/nen/`, and running it again replaces the copy. `apply.ts` compares that copy's version with the clone's and says when it's behind. The rules and the hooks' scripts are read from the clone, so a `git pull` there updates them. Run `bun scripts/apply.ts` again after a pull that changes `user/antigravity/settings.json`, `user/antigravity/hooks.json` or the list of rules folders, as `0.22.0` and `0.23.0` do.
- **What `apply.ts` adds for Antigravity,** when `agy` is among the machine's tools:
  - Two symlinks under `~/.local/bin/`: `nen-start` to [skills/start/start-agy.ts](skills/start/start-agy.ts) (from `0.26.0`, creating/reusing `.claude/worktrees/<name>` and launching `agy -i "/nen:start <name>"`) and `nen-orchestrate` to [skills/orchestrate/start-agy.ts](skills/orchestrate/start-agy.ts) (from `0.24.0`, launching `agy -i "/nen:orchestrate <change>"`).
  - Two entries in `~/.gemini/config/rules.json`, the paths of `user/rules` and `user/antigravity/rules` in the clone, so the global rules and the ones only Antigravity reads load in every Antigravity session and a `git pull` updates them. A discovery manifest lists rules kept outside the standard folders ([customization discovery](https://antigravity.google/docs/customization-discovery/)). Each rule carries a `trigger` in its frontmatter, which Antigravity requires ([rules](https://antigravity.google/docs/rules/)) and Claude Code ignores ([memory](https://code.claude.com/docs/en/memory)).
  - The permissions in [user/antigravity/settings.json](user/antigravity/settings.json), merged into `~/.gemini/antigravity-cli/settings.json` ([permissions](https://antigravity.google/docs/permissions/)). `~` in a rule is written out as the home folder, since Antigravity's file rules take absolute paths.
  - OpenSpec's skills, in `~/.gemini/config/skills/`, with `openspec init --scope global --tools antigravity-cli`, when they're missing.
  - The hooks in [user/antigravity/hooks.json](user/antigravity/hooks.json), merged into `~/.gemini/config/hooks.json`, each command with its script's full path in the clone. A hook of your own in that file stays, and so does `"enabled": false` on one of nen's.
  - A record of what it added and a backup, beside each of the three files. `prune` and `remove` cover them as they cover Claude Code's settings.
- **What has no equivalent yet:** Claude Code's sandbox settings and its network list, and `subagents.md`, the rule on a subagent's model and effort. See **Not carried over** in [phase 9's decisions](docs/decisions/phase-9.md).
- **Tried in a signed-in session** on 2026-12-13, with `agy -p`: the rules load, the permission rules hold, and `/nen:humanizador` works. What it found, and what is still untried, such as an interactive session, is under **The trial** and **Not tried** in the same file.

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

In a repo, type `/nen:kit`, in Claude Code or, from plugin `0.16.0`, in Antigravity. The agent runs the kit's dry run, asks what needs judgment, writes with your OK, and fills in the rest with you. The script also runs on its own, from the plugin's folder or a clone:

```bash
bun skills/kit/kit.ts [repo]           # show what the repo is missing; writes nothing
bun skills/kit/kit.ts --write [repo]   # add it
bun skills/kit/kit.ts --write --frontend "src/**/*.{ts,tsx}" --docker --dev --plugin vercel@claude-plugins-official [repo]
```

- **The tools.** The kit writes the files of the tools the machine uses, the choice `apply.ts --tools` saved, or the tools it finds installed when none is saved. Its second line names them. Which tool runs the kit doesn't matter. With Antigravity among them:
  - `AGENTS.md` holds the repo's instructions, and `CLAUDE.md` imports it with `@AGENTS.md`, with what only Claude Code needs below. Antigravity reads `AGENTS.md` ([rules](https://antigravity.google/docs/rules/)), and Claude Code reads a `CLAUDE.md` that imports it ([memory](https://code.claude.com/docs/en/memory#agents-md)). The kit writes the importing `CLAUDE.md` when the repo has none. It never moves an existing `CLAUDE.md`: it reports `git mv CLAUDE.md AGENTS.md`, and the skill makes the move with your OK.
  - `.agents/rules.json` lists `.claude/rules/`, so both tools load the same rule files. In a project's manifest a path is relative to the folder that holds `.agents/` ([customization discovery](https://antigravity.google/docs/customization-discovery/)).
  - Each rule the kit writes carries `trigger: model_decision` and a `description` next to Claude Code's `paths`, from `0.16.1`. The description says what the rule is for and names its files, Antigravity shows it to the model from the start, and the model reads the rule when its work fits ([rules](https://antigravity.google/docs/rules/)). `trigger: glob` is the closer match for `paths`, but in the trial of `0.16.0` a glob rule never reached the model in `agy -p` 1.5.30. The kit reports a rule with no `trigger`, which Antigravity would drop.
  - Nothing allows `scripts/check.sh` or the dev scripts there: Antigravity's CLI has no permissions per project, so it asks.
  - In `auto` mode Antigravity's sandbox hides `~/.config`, where the choice of tools is kept, and keeps `.git` read-only ([sandbox](https://antigravity.google/docs/sandbox/)). So in Antigravity the skill runs the kit's script and git's writes outside it.
  - With Antigravity alone, the kit leaves out Claude Code's files: `.claude/settings.json`, `.worktreeinclude` and `CLAUDE.md`.
- **The stack variants** are flags, chosen with the skill's stack question. Pass the same ones to a later dry run.
  - `--frontend <glob>`, once per glob: `.claude/rules/frontend.md`, scoped to those files, with the semantic tokens rule and the mockup checklist. The skill writes the raw color test for the project's runner from `skills/kit/templates/no-raw-colors.template.ts`.
  - `--frontend-architecture fsd|framework|other`, with `--frontend`: `.claude/rules/architecture-frontend.md`, scoped to the same files. `fsd` writes the rule from `skills/kit/templates/architecture-fsd.md`, and the skill writes the architecture test from `skills/kit/templates/architecture-fsd.template.ts`. A frontend you move to FSD takes `--frontend` alone: the move is planned as a follow-up change. See **Frontend architecture** in [phase 5's decisions](docs/decisions/phase-5.md).
  - `--backend <glob>`, once per glob, with `--backend-architecture hexagonal|framework|other`: `.claude/rules/architecture-backend.md`, scoped to those files. `hexagonal` writes the rule from `skills/kit/templates/architecture-hexagonal.md`, and the skill writes the architecture test from `skills/kit/templates/architecture-hexagonal.template.ts`. A backend you move to hexagonal takes neither flag: the move is planned as a follow-up change. See **Backend architecture** in [phase 5's decisions](docs/decisions/phase-5.md).
  - On either side, `framework` and `other` write a stub the skill fills in with you, and both architecture tests read imports with one module, `skills/kit/templates/architecture-imports.template.ts`, installed as `tests/architecture/imports.ts`.
  - `--docker`: in Claude Code, allows `docker compose`, and runs `docker` and `scripts/check.sh` outside the sandbox.
  - `--dev`: `scripts/dev/up.sh`, `test.sh` and `clean.sh`, with the frame they share: the repo root, a check that Docker responds, `up.sh` refusing a worktree, `test.sh` naming a test database per checkout and taking the lock for the full suite. The skill fills in the stack's commands. The three are allowed and run outside the sandbox.
  - `--plugin <id>`, once per plugin: turns a Claude Code plugin on in `enabledPlugins`.
- **What it adds when missing:** the `.gitignore` lines, a `.worktreeinclude` for ignored `.env` files, an allow rule for `scripts/check.sh` in `.claude/settings.json`, `scripts/check.sh` with the machine-wide lock, `.github/workflows/check.yml`, and `.githooks/pre-commit` with gitleaks, with `core.hooksPath` pointing at it.
- **What it reports:** a missing gitleaks, a missing instructions file, a missing `docs/wiki/index.md` or `docs/wiki/decisions.md` (with `tests/wiki.test.ts` adapted from `skills/kit/templates/wiki.test.template.ts` for CI), an existing `openspec/` folder to migrate into `docs/wiki/`, a repo that ignores all of `.claude/`, and anything it won't touch, such as an existing hook. The skill takes those up with you.
- **It never overwrites:** `.claude/settings.json` is merged like the global settings, and every other file is created only when it's missing.
- **Project allow rules need trust.** Claude Code applies the `permissions.allow` rules in a project's `.claude/settings.json` only after you accept the folder's trust dialog, and never in a `claude -p` run in a folder that was never trusted. `deny` rules and `sandbox.excludedCommands` apply either way ([permissions](https://code.claude.com/docs/en/permissions#what-runs-before-you-trust-a-folder)). In a worktree, the trust is the main checkout's, so a session started in `.claude/worktrees/` of a trusted repo gets its allow rules ([workspace trust](https://code.claude.com/docs/en/permissions#project-allow-rules-and-workspace-trust)).
- **The sandbox protects** a session's `.claude/settings.json`, so the dry run and `--write` may have to run outside it: inside, a missing `.claude/settings.json` is a placeholder no one can read. The kit lists any file it couldn't read, from plugin `0.9.1`, and any write it couldn't make.
- **The lock** in `scripts/check.sh` lives at `~/.cache/nen/heavy.lock`. Inside the sandbox the script can only open the file, not create it, so it runs without the lock until `apply.ts`, or one run outside the sandbox, creates it. `scripts/dev/test.sh` takes the same lock for the full suite, and when `check.sh` calls it, the held lock passes down through `NEN_HEAVY_LOCK`, so it isn't taken twice.

The decisions behind each part are in [phase 4's decisions](docs/decisions/phase-4.md) and [phase 10's decisions](docs/decisions/phase-10.md).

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
| 7 | Lessons from piti's FSD migration | The orchestrator picks its subagents' models and efforts, works from any base branch and waits for CI, small fixes follow OpenSpec's own light path, and the FSD template keeps business code out of shared | Done |
| 8 | Lessons from piti's adjuntar-facturas run | The six items the owner kept from the orchestrator's feedback on that run are built | Done |
| 9 | Antigravity | The rules, the permissions and the hatsus work in Antigravity's CLI from the same repo | Done |
| 10 | Wiki and method-agnostic workflow | Each repo keeps its knowledge in `docs/wiki/`, any work method runs inside `/nen:start` and `/nen:finish`, and `/nen:orchestrate` runs on `.nen/changes/` without OpenSpec | In progress |

- Phases 1 to 4 are what a new project needs.
- New hatsus come from work that keeps repeating, not from guessing in advance.

## Docs

- [user/rules/](user/rules/): the global rules, one file per theme.
- [user/settings.json](user/settings.json): the settings base that `scripts/apply.ts` merges into each machine's `settings.json`.
- [user/antigravity/settings.json](user/antigravity/settings.json): the permissions base it merges into Antigravity's CLI settings.
- [lib/](lib/): shared runtime scripts bundled in the plugin: [lib/wiki.ts](lib/wiki.ts), [lib/worktree.ts](lib/worktree.ts) and [lib/usage.ts](lib/usage.ts).
- [skills/kit/](skills/kit/): the `/nen:kit` hatsu, its script, its templates and its notes for each tool.
- [skills/start/](skills/start/) and [skills/finish/](skills/finish/): the method-agnostic `/nen:start` and `/nen:finish` hatsus, tool notes, and the `nen-start` launcher.
- [skills/humanizador/](skills/humanizador/): the `/nen:humanizador` hatsu and the license notice of the skill it adapts.
- [skills/orchestrate/](skills/orchestrate/): the `/nen:orchestrate` hatsu, its notes for Claude Code and Antigravity, its task guide, its notes on giving a task to the other tool and its six scripts, with the task reviewer and doc writer in [agents/claude/](agents/claude/) for Claude Code and in [agents/](agents/) for Antigravity.
- [user/antigravity/hooks.json](user/antigravity/hooks.json) and [user/antigravity/hooks/](user/antigravity/hooks/): the hooks apply sets up for Antigravity.
- [user/antigravity/rules/](user/antigravity/rules/): the rules only Antigravity reads, on skills installed as links, long commands and launching `/nen:orchestrate`.
- [mcp_config.json](mcp_config.json): the MCP server the plugin brings to Antigravity, Context7.
- [docs/decisions/](docs/decisions/): what each phase settled and why, one file per phase.
- [docs/config-map.md](docs/config-map.md): where Claude Code and Antigravity keep their configuration on Linux.
- [docs/handoff.md](docs/handoff.md): the current state, for the next session.

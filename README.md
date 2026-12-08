<p align="center">
  <img src="assets/logo.png" alt="nen-harness logo" width="640">
</p>

# nen-harness

A personal Claude Code setup, kept in one repo so it doesn't have to be rebuilt by hand after every change of job or machine.

Themed after Hunter x Hunter: the harness is the nen, and each **hatsu** is a skill written for this setup.

**Status:** phases 0 to 2 are done: the global rules install with one command, and the empty plugin installs from GitHub. Next is phase 3, permissions and guardrails.

## Scope

- Claude Code only.
- Linux only: WSL and native Linux. Other systems get added if they're ever needed.
- No credentials, API keys or tokens. This repo is public.

## How it will work

Two pieces, because a plugin can't carry everything:

1. **A Claude Code plugin**, with this repo as its own marketplace. It carries the hatsus, guardrail hooks, subagents and MCP server definitions. Claude Code installs and updates it, next to whatever the machine already has. See [publish a plugin](https://code.claude.com/docs/en/plugins/publish).
2. **A user-scope base** for what a plugin can't carry. A plugin is made of skills, subagents, hooks, MCP servers and similar components, and a `CLAUDE.md` at its root isn't loaded ([plugin components](https://code.claude.com/docs/en/plugins/components), [manifest reference](https://code.claude.com/docs/en/plugins/manifest-reference)). So global instructions go to `~/.claude/rules/` ([memory](https://code.claude.com/docs/en/memory)), and permissions, the default model and effort are merged into the existing `~/.claude/settings.json` ([settings](https://code.claude.com/docs/en/settings)).

Both pieces merge with what a machine already has and never overwrite it.

## Install

Two parts: the plugin, from GitHub, and the global rules, from a clone. To keep the harness apart from a machine's existing setup, give it its own config folder with `alias claude-nen='CLAUDE_CONFIG_DIR=~/.claude-nen claude'`, and run both parts with `CLAUDE_CONFIG_DIR` set the same way. Each folder has its own settings, plugins, history and login ([env vars](https://code.claude.com/docs/en/env-vars), [authentication](https://code.claude.com/docs/en/authentication)).

### Plugin

From a shell, on Claude Code 2.1.292 or later:

```bash
claude plugin install nen --marketplace Krud3/nen-harness
```

- This adds the `nen-harness` marketplace to the user settings and installs `nen@nen-harness` at user scope. Inside a session, `/plugin install nen --marketplace Krud3/nen-harness` does the same, from Claude Code 2.1.275 on ([install plugins](https://code.claude.com/docs/en/plugins/install)).
- Then turn on auto-update, once per machine: in `/plugin`, open **Marketplaces**, select `nen-harness` and turn auto-update on. Each new release then arrives in the background after the next startup. Without it, `claude plugin update nen@nen-harness` fetches it ([loading](https://code.claude.com/docs/en/plugins/loading#when-auto-update-runs)).
- On a machine without a GitHub SSH key, set `CLAUDE_CODE_PLUGIN_PREFER_HTTPS=1` in the environment Claude Code starts from, such as the shell profile. The shell install falls back to HTTPS on its own, but updates and installs from inside a session don't, so without it they fail ([host a marketplace](https://code.claude.com/docs/en/plugins/host-marketplace)).
- The plugin is empty for now: no skills, hooks, subagents or MCP servers yet.

### Global rules

From a clone on the Linux filesystem:

```bash
bun scripts/apply.ts --dry-run   # show what would change
bun scripts/apply.ts             # link user/rules as ~/.claude/rules/nen
bun scripts/apply.ts remove      # take the link out again
```

- The rules are linked, not copied, so a `git pull` updates them. Claude Code reads rule folders recursively and follows the link ([memory](https://code.claude.com/docs/en/memory)); this was tested on 2026-12-08.
- The script never overwrites. If `rules/nen` is already something else, it stops and says why. It also lists the machine's own rules, which load next to these: neither set overrides the other, so they have to agree.

## Roadmap

| # | Phase | Done when | Status |
|---|---|---|---|
| 0 | Repo base | The phase 0 decisions are settled and this README holds the roadmap | Done |
| 1 | Global instructions | The working rules are in `~/.claude/rules/` and a new session applies them | Done |
| 2 | Empty plugin | It installs from GitHub on every machine in use | Done |
| 3 | Permissions and guardrails | The existing allow rules are sorted, a common base is agreed, and hooks cover what permissions can't | |
| 4 | Per-repo kit | A new project starts with its `CLAUDE.md`, settings, check script and git hooks | |
| 5 | Hatsus and MCP | The existing personal skills worth keeping become hatsus, and Context7 ships in the plugin | |
| 6 | New machine | On a new Linux machine, one command audits what's there, shows the diff and merges | |

- Phases 1 to 4 are what a new project needs.
- New hatsus come from work that keeps repeating, not from guessing in advance.

### Raised for later phases

- **Phases 3 and 4:** agents that start local servers or run tests in parallel can exhaust WSL's memory and process limits. The rules ask for one heavy suite at a time; per-machine limits come later.
- **Phase 4:** local test environments slow down as leftovers pile up, such as orphaned test databases, Docker leftovers, or running the whole suite on every task.
- **Phase 3:** Claude should use production credentials only with explicit permission, and the rules about secrets and the default branch need hooks behind them, since a rule is a request, not a guarantee.
- **Phase 3:** settings to merge: the response language (English), commit and PR attribution, and backstops for subagents' model and effort.
- **Phase 4:** every new project starts with OpenSpec, and its `CLAUDE.md` declares its backlog and its decision log. Frontend projects get a template with design tokens and a mockup checklist.
- **Phase 5:** the owner's OpenSpec flow becomes the first hatsu, with a model and an effort tagged on each task.

## Decisions

Settled in phase 0, on 2026-12-07:

- **Working copy:** on the Linux filesystem, in WSL. Any other clone is kept in sync with `git pull`.
- **Systems:** Linux only, as above.
- **Scripts:** hooks, the apply script and the new-machine setup are written in TypeScript for Bun, with no dependencies. Hooks receive their input as JSON on stdin ([hooks](https://code.claude.com/docs/en/hooks)), and the apply script has to merge `settings.json`, so the work is mostly reading and writing JSON.
- **Config map:** [docs/config-map.md](docs/config-map.md) covers only Claude Code on Linux.

Settled in phase 1, on 2026-12-08:

- **Rules:** one file per theme in [user/rules/](user/rules/), reviewed one by one with the owner. They are written for Claude, in English, and say only what Claude can't work out alone.
- **Sources:** each rule that states a Claude Code fact carries its source in an HTML comment beside it. Claude Code strips those comments before loading the file, so they cost no context; this was tested on 2026-12-08.
- **Apply script:** [scripts/apply.ts](scripts/apply.ts) links the rules folder into `$CLAUDE_CONFIG_DIR` or `~/.claude`. It grows into the phase 6 command.
- **Language:** repo files are in English, and so is the chat with the owner.

Settled in phase 2, on 2026-12-08:

- **Names:** the plugin is `nen` and the marketplace is `nen-harness`, so it installs as `nen@nen-harness` and its skills are typed as `/nen:<hatsu>`. The plugin name prefixes every skill and agent ([manifest reference](https://code.claude.com/docs/en/plugins/manifest-reference#name)), and a user can't have two marketplaces with the same name ([publish a plugin](https://code.claude.com/docs/en/plugins/publish)).
- **Versions:** `plugin.json` carries a `version`, and every release bumps it. A machine keeps its copy until that string changes, so a merge without a bump reaches no one. The marketplace entry carries no `version`: when both have one, Claude Code uses the `plugin.json` value without warning ([host a marketplace](https://code.claude.com/docs/en/plugins/host-marketplace#release-a-new-version)).
- **Releases:** the first version is `0.1.0`. The PR that changes the plugin bumps it, by semver: a patch for a fix, a minor for a new hatsu, hook, agent or MCP server, a major for a rename or removal that changes what you type. A PR that only touches docs or `user/rules/` doesn't bump. No release tags until another plugin depends on a version range of this one ([publish a plugin](https://code.claude.com/docs/en/plugins/publish)).
- **Auto-update:** on, on every machine. Third-party marketplaces have it off by default and `marketplace.json` can't turn it on, so each machine turns it on in `/plugin`, until phase 3 sets `"autoUpdate": true` in `extraKnownMarketplaces` ([loading](https://code.claude.com/docs/en/plugins/loading#when-auto-update-runs), [settings reference](https://code.claude.com/docs/en/settings-reference)).
- **Machines:** phase 2 closed with WSL as the only machine in use. A native Linux, if it joins, installs with the steps above.

Still open, for later phases:

- Skill names. Plugin skills are invoked as `/<plugin>:<skill>` ([plugin components](https://code.claude.com/docs/en/plugins/components)).
- Which guardrails to add.
- How the Context7 API key reaches the plugin without being stored here.

## Docs

- [user/rules/](user/rules/): the global rules, one file per theme.
- [docs/config-map.md](docs/config-map.md): where Claude Code keeps its configuration on Linux.
- [docs/handoff.md](docs/handoff.md): the current state, for the next session.

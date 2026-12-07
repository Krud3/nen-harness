# Handoff

Written on 2026-12-07 at the end of a planning session in the Windows desktop app, so that a Claude Code session in WSL can continue. It is a snapshot: update or replace it as phases are approved and built.

## Status

- Nothing is built yet. The repo holds `CLAUDE.md`, this file and `docs/config-map.md`.
- The roadmap below is a proposal. The owner has not approved it, so don't start a phase without their OK.
- `docs/config-map.md` comes from the earlier four-tool scope. Only its Claude Code column still applies; trimming or deleting it is a phase 0 decision.

## What exists today

Read-only audit from 2026-12-07. The owner's main PC has two separate Claude Code environments, and they have drifted apart. That drift is the problem this repo is meant to solve.

| | WSL Ubuntu (main environment) | Windows (desktop app) |
|---|---|---|
| Claude Code | CLI 2.1.334, installed with npm under nvm | Desktop app, no `claude` CLI on PATH |
| Config folder | `~/.claude` | `%USERPROFILE%\.claude` |
| Default model | `opus` | `fable[1m]` |
| Allow rules | 13 | 2 |
| Personal skills | 3 | 2 |
| Plugins | 2, from the official marketplace | None |
| User MCP servers | Context7 | None |
| User rules | One file in `~/.claude/rules/` | None |
| Runtimes | Bun 1.4.2, Node 24 | Node, no Bun |

- Neither environment has a user-level `CLAUDE.md`, hooks, subagents, commands or keybindings.
- The 13 allow rules in WSL fall into three groups: general tool rules worth keeping everywhere, rules tied to one project, and one-off literal commands that were accepted once. Sorting them is where phase 3 starts.
- Two of the personal skills are the owner's own work and are the first hatsu candidates: `humanizador` (WSL) and `dibujos-examen` (Windows).
- Project repos were not inspected.

Read the two config folders again before relying on this table.

## Proposed architecture

Two pieces, because a plugin can't carry everything:

1. **A Claude Code plugin in this repo, with the repo as its own marketplace.** It carries the hatsus (skills), guardrail hooks, subagents and MCP server definitions. Claude Code installs and updates it, and it sits beside whatever the machine already has.
2. **A user-scope base** for what a plugin can't carry: global instructions, permissions, default model and effort. Instructions go in `~/.claude/rules/` as separate files, a folder the owner already uses. Settings are merged into the existing `settings.json`, never replaced.

No symlinks: on Windows they need Administrator rights or Developer Mode.

## Proposed roadmap

Not approved yet.

| # | Phase | Done when |
|---|---|---|
| 0 | Repo base | The phase 0 decisions below are settled and a README holds the roadmap |
| 1 | Global instructions | The owner's working rules are in `~/.claude/rules/` and a new session applies them |
| 2 | Empty plugin | It installs from GitHub in the owner's environments |
| 3 | Permissions and guardrails | The existing allow rules are sorted, a common base is agreed, and hooks cover what permissions can't |
| 4 | Per-repo kit | A new project starts with its `CLAUDE.md`, settings, check script and git hooks |
| 5 | Hatsus and MCP | The two candidate skills are migrated if the owner wants, and Context7 ships in the plugin |
| 6 | New machine | One command audits, shows the diff and merges; WSL and Windows end up equal, then macOS |

- Phases 1 to 4 are what a new project needs, and the owner expects to start one soon.
- New hatsus should come from work that keeps repeating, not be invented in advance.
- The sandbox is available in WSL2 for guardrails, but not on native Windows.

## Open decisions

For phase 0:

1. **Where the working copy lives.** It was created at `G:\nen-harness` on Windows, which is `/mnt/g/nen-harness` from WSL: usable, but slow and with permission quirks. The owner works in WSL, so a clone in the WSL home is the likely answer.
2. **Runtime for hook and setup scripts.** Bun is the owner's standard but is missing on Windows; Node is present in both.
3. **Whether the Windows desktop app is in scope**, or only WSL plus other machines.

For later phases:

- **Plugin and skill names.** Plugin skills are invoked as `/<plugin>:<skill>`, so the options are `nen:hatsu-<name>` or `hatsu:<name>`. The earlier convention was a `hatsu-` prefix in kebab-case.
- **Which guardrails the owner wants** (phase 3).
- **The Context7 API key.** It has to reach the plugin's MCP definition without being stored in the repo.

## Verified facts about Claude Code

Checked against the docs on 2026-12-07. These features change often, so check again before relying on them.

- **Plugin contents.** A plugin can bundle skills, commands, subagents, hooks, MCP servers (`.mcp.json`), LSP servers, output styles and executables. A `CLAUDE.md` at the plugin root is not loaded, and the manifest has no key for settings, permissions, rules, keybindings or a status line. See [components](https://code.claude.com/docs/en/plugins/components.md) and the [manifest reference](https://code.claude.com/docs/en/plugins/manifest-reference.md).
- **Marketplace.** `.claude-plugin/marketplace.json` can live in the same repo as the plugin. The CLI commands are `claude plugin marketplace add <owner/repo>`, `claude plugin install <name>@<marketplace>` and `claude plugin validate <path>`. See [create a marketplace](https://code.claude.com/docs/en/plugins/create-marketplace.md).
- **New machine.** User `settings.json` can declare `extraKnownMarketplaces` and `enabledPlugins`; Claude Code then clones the marketplaces at startup and downloads the enabled plugins. Auto-update is off by default for third-party marketplaces (`autoUpdate` turns it on), and a plugin that sets `version` stays pinned until that string changes. See [loading](https://code.claude.com/docs/en/plugins/loading.md).
- **User scope.** The files are `~/.claude/CLAUDE.md`, `~/.claude/rules/`, `settings.json`, `keybindings.json` and `output-styles/`. Nothing syncs them between machines; only claude.ai plugins and skills sync through the account. See [memory](https://code.claude.com/docs/en/memory.md).
- **Imports.** `@path` in a `CLAUDE.md` works for files outside `~/.claude`, up to four hops. User-scope files load without an approval dialog.
- **Settings merge.** List keys such as `permissions.allow`, `ask` and `deny` merge across scopes, and a deny wins over an allow at any level. Precedence, highest first: managed, command line, project local, project shared, user. See [settings](https://code.claude.com/docs/en/settings.md) and [permissions](https://code.claude.com/docs/en/permissions.md).
- **Hooks.** On Windows they run in Git Bash if it is installed, otherwise PowerShell. The portable form is the exec style, `"command": "node", "args": ["${CLAUDE_PLUGIN_ROOT}/scripts/x.js"]`; on Windows the command must be a real `.exe`. See [hooks](https://code.claude.com/docs/en/hooks.md).
- **Guardrails.** `Read(//**/.env)` denies reads anywhere on disk. Bash deny rules are prefix matches, not a security boundary. The sandbox exists on macOS, Linux and WSL2, not on native Windows. See [sandboxing](https://code.claude.com/docs/en/sandboxing.md).

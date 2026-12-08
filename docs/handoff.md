# Handoff

A snapshot of where the work stands, for the next session. Updated on 2026-12-07 at the end of phase 0, in WSL. Update or replace it as phases are approved and built.

## Status

- Phase 0 is done. The [README](../README.md) holds the roadmap and the phase 0 decisions, and the owner accepted both on 2026-12-07.
- [config-map.md](config-map.md) covers only Claude Code on Linux, with a link to the official docs for each fact.
- Nothing is built yet: no plugin, scripts or rules.

## Next: phase 1, global instructions

- First, raise the question the owner deferred to this point: should the apply script start in phase 1 and grow into the phase 6 command? In phase 1 it would copy the rules into `~/.claude/rules/` without overwriting anything and show the diff. If the phases before 6 are applied by hand, the drift this repo is meant to remove comes back.
- The earlier "no symlinks" rule came from Windows, where they need Administrator rights or Developer Mode. With Linux only, linking the rules into `~/.claude/rules/` is an option again, to weigh against copying. Check in the docs whether that folder follows symlinks before choosing.
- Start from what exists today, below, and review each piece with the owner. Nothing is copied as it is.

## WSL config today

Re-read on 2026-12-07. It is a baseline to review with the owner, not the target.

| | |
|---|---|
| Claude Code | CLI 2.1.334, installed with npm under nvm |
| Model and effort | `opus`; effort `xhigh`, set per model in `modelSettings` |
| Permissions | 13 allow rules and 3 additional directories |
| Personal skills | `context7-mcp`, `humanizador`, `security-audit` |
| Plugins | `skill-creator` and `vercel`, from the official marketplace |
| User MCP servers | Context7, over HTTP, with its API key sent as a header |
| User rules | One file, `~/.claude/rules/context7.md` |
| Other settings | `tui: fullscreen`, `switchModelsOnFlag` |
| Runtimes | Bun 1.4.2, Node 24; `jq` is not installed |

- There's no user-level `CLAUDE.md`, hooks, subagents, commands or keybindings.
- The 13 allow rules fall into three groups: general tool rules worth keeping everywhere, rules tied to one project, and one-off literal commands that were accepted once. Two of the additional directories are tied to projects too. Sorting them is where phase 3 starts.
- `humanizador` is the owner's own work and the first hatsu candidate. `dibujos-examen`, also the owner's, lives only in the Windows desktop app.
- The Windows desktop app keeps its own `.claude` folder (`fable[1m]`, 2 allow rules, 2 skills). It is out of scope, and the harness doesn't touch it.
- Project repos were not audited.

## Verified facts about Claude Code

Checked against the official docs on 2026-12-07. These features change often, so check again before relying on them. File locations are in [config-map.md](config-map.md).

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

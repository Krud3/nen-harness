# Config map

Where Claude Code keeps its configuration on Linux, WSL included, by scope. Antigravity's is at the end, under [Antigravity](#antigravity).

Checked on 2026-12-07, and the plugins section on 2026-12-08, against the official docs linked in each section and under [Sources](#sources). These paths change, so check again before relying on them.

## User scope

| | Path |
|---|---|
| Home folder | `~/.claude/` |
| Settings | `~/.claude/settings.json` |
| MCP servers | `~/.claude.json` |
| Instructions | `~/.claude/CLAUDE.md` and `~/.claude/rules/*.md` |
| Skills | `~/.claude/skills/` |
| Subagents | `~/.claude/agents/` |
| Commands | `~/.claude/commands/` |
| Credentials | `~/.claude/.credentials.json` |
| Plugins | `~/.claude/plugins/`, see [Plugins](#plugins) |

- `~/.claude.json` is a file Claude Code writes for itself, and the docs say you don't need to edit it. Besides user and local MCP servers, it holds account details, per-project state such as trust decisions, and the global config keys that `/config` writes. See [settings](https://code.claude.com/docs/en/settings) and [MCP scopes](https://code.claude.com/docs/en/mcp).
- `.credentials.json` is Claude Code's own credential store, file mode `0600`, managed through `/login` and `/logout`. It also keeps the sensitive options of a plugin's `userConfig`. See [credential management](https://code.claude.com/docs/en/authentication) and [`pluginConfigs`](https://code.claude.com/docs/en/settings-reference).
- `CLAUDE_CONFIG_DIR` moves `~/.claude/`, `.credentials.json` included.
- Credentials belong to each machine. They never go in the repo and are never copied between machines.
- The harness's `apply.ts` adds three things to this folder: the link `rules/nen`, `nen-harness.applied.json`, its record of the settings it added, and `settings.json.nen-backup`, the copy it makes before writing. See [New machine](../README.md#new-machine) in the README.

## Plugins

Claude Code keeps installed plugins and its records of them under a plugins root, `~/.claude/plugins/`. `CLAUDE_CODE_PLUGIN_CACHE_DIR` moves that root, except `synced/` and `.trash/`, which stay in `~/.claude/plugins/`. See [plugin loading](https://code.claude.com/docs/en/plugins/loading#find-plugins-on-disk) and [env vars](https://code.claude.com/docs/en/env-vars).

| Path under the root | What it holds |
|---|---|
| `cache/<marketplace>/<plugin>/<version>/` | One copy per installed version of a plugin. `${CLAUDE_PLUGIN_ROOT}` points here. The harness plugin lands in `cache/nen-harness/nen/<version>/` |
| `data/<plugin-id>/` | The plugin's persistent folder, `${CLAUDE_PLUGIN_DATA}`. It survives updates, and by default it's deleted when the plugin is uninstalled from its last scope |
| `marketplaces/<name>/` | The clone of a marketplace added from GitHub, another git host or a URL. One added from a local path has no copy here |
| `mcpb/` | Files extracted from the MCP bundles that plugins declare |
| `synced/` and `.trash/` | Plugins synced from the claude.ai account, and the ones that sync removed |
| `installed_plugins.json` and `known_marketplaces.json` | What's installed, and which marketplaces were fetched. A marketplace hosted on claude.ai is recorded in `known_marketplaces_claudeai.json` instead |
| `flagged-plugins.json` | Plugins flagged as removed because their marketplace delisted them |

- Claude Code writes this folder itself. It also holds cache files the docs don't describe.
- What a machine should have lives in the user's `settings.json`: `extraKnownMarketplaces` and `enabledPlugins`. `claude plugin install --marketplace` writes both there, and with both set Claude Code clones the marketplaces and downloads the plugins at startup, so the folder never needs copying between machines. See [plugin loading](https://code.claude.com/docs/en/plugins/loading) and [settings reference](https://code.claude.com/docs/en/settings-reference).
- `CLAUDE_CONFIG_DIR` moves this folder along with the rest of `~/.claude/`. Tested on 2026-12-08: an install with it set went to `$CLAUDE_CONFIG_DIR/plugins/`.

## Project scope

| | Path |
|---|---|
| Settings | `.claude/settings.json`, plus personal `.claude/settings.local.json` |
| MCP servers | `.mcp.json` |
| Instructions | `CLAUDE.md` or `.claude/CLAUDE.md`, plus personal `CLAUDE.local.md`, and `.claude/rules/*.md` |
| Skills | `.claude/skills/` |
| Subagents | `.claude/agents/` |
| Commands | `.claude/commands/` |

- Claude Code reads `CLAUDE.md` and `.claude/rules/*.md` from the current folder and every parent folder, and combines them. See [memory](https://code.claude.com/docs/en/memory).
- Skills, subagents and commands load from the current folder and its parents up to the repository root. See [Claude Code features](https://code.claude.com/docs/en/agent-sdk/claude-code-features).
- The two "personal" files are meant for overrides that don't get committed.
- `AGENTS.md` can load instead of `CLAUDE.md` or alongside it. See [memory](https://code.claude.com/docs/en/memory).

## Managed (system) scope

Admin-level config that sits above the user's and the project's, and wins over everything else. See [managed settings](https://code.claude.com/docs/en/managed-settings).

- **File-based**, in `/etc/claude-code/`, the same path on Linux and WSL: `managed-settings.json`, drop-in files in `managed-settings.d/`, `managed-mcp.json` and a managed `CLAUDE.md`.
- **Server-managed**: Owners of a Claude for Teams or Enterprise organization set them in the claude.ai admin console. Claude Code fetches them at startup and refreshes them every hour. See [server-managed settings](https://code.claude.com/docs/en/server-managed-settings) and [admin setup](https://code.claude.com/docs/en/admin-setup).

## Antigravity

Where Google Antigravity's CLI, `agy`, keeps its configuration. Checked on 2026-12-13 against the docs linked here, and with `agy` 1.5.30 on WSL: in a throwaway home folder, and for the last three rows of the table in a signed-in session.

| | User scope | Project scope |
|---|---|---|
| Customizations folder | `~/.gemini/config/` | `.agents/` |
| Instructions | `~/.gemini/AGENTS.md`, `~/.gemini/GEMINI.md`, and the same two names in `~/.gemini/config/` | `AGENTS.md` and `GEMINI.md`, from the workspace up to the repository root |
| Rules | `~/.gemini/config/rules/*.md` | `.agents/rules/*.md` |
| Skills | `~/.gemini/config/skills/` | `.agents/skills/` |
| Agents | `~/.gemini/config/agents/` | `.agents/agents/` |
| Hooks | `~/.gemini/config/hooks.json` | `.agents/hooks.json` |
| MCP servers | `~/.gemini/config/mcp_config.json`, and the `mcp_config.json` at the root of each enabled plugin | `.agents/mcp_config.json` |
| Plugins | `~/.gemini/config/plugins/<name>/` | `.agents/plugins/` |
| Discovery manifests | `rules.json`, `skills.json`, `agents.json` and `plugins.json` in `~/.gemini/config/` | The same names in `.agents/` |
| CLI settings and permissions | `~/.gemini/antigravity-cli/settings.json` | None: per-project permissions belong to the App's projects |
| Sign-in | `~/.gemini/antigravity-cli/antigravity-oauth-token-unified` and `antigravity-oauth-token-unified-session` | |
| MCP sign-ins | `~/.gemini/antigravity/mcp_oauth_tokens.json` ([MCP](https://antigravity.google/docs/mcp/)) | |
| Transcripts | `~/.gemini/antigravity-cli/brain/<conversation id>/.system_generated/logs/transcript_full.jsonl` | |
| Subagent and swarm worktrees | `~/.gemini/antigravity-cli/worktrees/<id>/<branch>/`, for a subagent launched with `Workspace: branch`, and `~/.gemini/antigravity-cli/worktrees/<coordinator's conversation id>/swarm-<worker>-<id>/` for a swarm worker with `workspace: "branch"`, which gets none of the repo's ignored files | |

- Each folder is scanned one level deep, and a discovery manifest lists what sits elsewhere or deeper. See [customization discovery](https://antigravity.google/docs/customization-discovery/).
- The CLI also reads skills from `~/.gemini/antigravity-cli/skills/` and `~/.gemini/skills/`, which the App doesn't, and they win over every other skill of the same name ([customization discovery](https://antigravity.google/docs/customization-discovery/)).
- An `agy plugin` command creates `~/.gemini/config/` when it's missing, `agy plugin list` included, so a dry run of `apply.ts` leaves that empty folder behind. Besides the files above, `~/.gemini/antigravity-cli/` holds the CLI's own state: logs, conversations, a cache and `plugin_data/`.
- Which tools a machine uses is the harness's own file, `~/.config/nen/tools.json`, under `$XDG_CONFIG_HOME` when it's set. `apply.ts` writes it and reads it.
- The runs `/nen:orchestrate` gives to a tool's command line leave their logs in the harness's own folder, `~/.cache/nen/launch/<repo>/<change>/`, under `$XDG_CACHE_HOME` when it's set: each run's events in `<task>.<run>.ndjson`, what the tool wrote to its error output next to it, and one line per run in `runs.jsonl`. Nothing removes them.
- OpenSpec installs its skills for Antigravity in `~/.gemini/config/skills/`: as links into `~/.agents/skills/` on a machine that also has Claude Code's, and as real folders on one that doesn't. The model loads a skill with `read_file`, which refuses a path through such a link, "Matches hardcoded system protection boundary rule", and reads the file at its real path. From plugin `0.21.1`, a rule, [linked-skills.md](../user/antigravity/rules/linked-skills.md), says so to the model. The CLI also lists the skills it finds in `~/.agents/skills/`, a folder its docs don't name. Seen on 2026-12-14 with `agy` 1.5.30, and in [phase 9's decisions](decisions/phase-9.md) under "Plugin 0.21.0" and "Plugin 0.21.1".
- A background command's output is kept in `~/.gemini/antigravity-cli/brain/<conversation>/.system_generated/tasks/task-<n>.log`, and written again in full each second that brings more ([issue 1641](https://github.com/google-antigravity/antigravity-cli/issues/1641)). Measured on WSL on 2026-12-14 with `agy` 1.5.30. Both are in [phase 9's decisions](decisions/phase-9.md) under "Plugin 0.21.2".
- A swarm worker is given the rules that `~/.gemini/config/rules.json` lists and runs the hooks in `~/.gemini/config/hooks.json`, and gets none of a plugin's rules or hooks. A subagent started with `invoke_subagent` gets the plugin's too, and it and the session run that file's hooks as well. Seen on 2026-12-14 with `agy` 1.5.30, in [phase 9's decisions](decisions/phase-9.md) under "Plugin 0.22.0" and "Plugin 0.23.0".
- A plugin's MCP server is named `<plugin>_<its key>`, so the harness's Context7 is `nen_context7` ([build plugins](https://antigravity.google/docs/build-plugins/)). The CLI's `/mcp` panel lists it ([MCP](https://antigravity.google/docs/mcp/)); `agy mcp list` left out a plugin's server and a workspace's, seen on 2026-12-14. The CLI keeps the folders it trusts in `trustedWorkspaces`, in `~/.gemini/antigravity-cli/settings.json`.
- In a repo, the harness's kit adds one entry to `.agents/rules.json`, the path `.claude/rules`, so Antigravity loads the rules Claude Code reads there. It keeps no record: the file is the repo's.
- The harness's `apply.ts` adds to three of these files, and keeps a record, `nen-harness.applied.json`, and a backup beside each: two entries in `~/.gemini/config/rules.json`, the clone's `user/rules` and `user/antigravity/rules`; its two hooks in `~/.gemini/config/hooks.json`, each with its script's full path in the clone, from plugin `0.23.0`; and permission rules in `~/.gemini/antigravity-cli/settings.json`. The hooks file shares a folder with the rules manifest, so its record is `nen-harness.applied.hooks.json`. See [Antigravity](../README.md#antigravity) in the README.
- The other pages: [rules](https://antigravity.google/docs/rules/), [skills](https://antigravity.google/docs/skills/), [subagents](https://antigravity.google/docs/subagents/), [hooks](https://antigravity.google/docs/hooks/), [MCP](https://antigravity.google/docs/mcp/), [plugins](https://antigravity.google/docs/plugins/), [permissions](https://antigravity.google/docs/permissions/), [settings](https://antigravity.google/docs/settings/).

## Sources

[Settings](https://code.claude.com/docs/en/settings), [Settings reference](https://code.claude.com/docs/en/settings-reference), [Memory](https://code.claude.com/docs/en/memory), [The .claude directory](https://code.claude.com/docs/en/claude-directory), [Claude Code features](https://code.claude.com/docs/en/agent-sdk/claude-code-features), [MCP](https://code.claude.com/docs/en/mcp), [Authentication](https://code.claude.com/docs/en/authentication), [Managed settings](https://code.claude.com/docs/en/managed-settings), [Server-managed settings](https://code.claude.com/docs/en/server-managed-settings), [Admin setup](https://code.claude.com/docs/en/admin-setup), [Plugin loading](https://code.claude.com/docs/en/plugins/loading), [Env vars](https://code.claude.com/docs/en/env-vars)

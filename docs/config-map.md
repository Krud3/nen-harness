# Config map

Where Claude Code keeps its configuration on Linux, WSL included, by scope.

Checked on 2026-12-07 against the official docs linked in each section and under [Sources](#sources). These paths change, so check again before relying on them.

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

- `~/.claude.json` is a file Claude Code writes for itself, and the docs say you don't need to edit it. Besides user and local MCP servers, it holds account details, per-project state such as trust decisions, and the global config keys that `/config` writes. See [settings](https://code.claude.com/docs/en/settings) and [MCP scopes](https://code.claude.com/docs/en/mcp).
- `.credentials.json` is Claude Code's own credential store, file mode `0600`, managed through `/login` and `/logout`. It also keeps the sensitive options of a plugin's `userConfig`. See [credential management](https://code.claude.com/docs/en/authentication) and [`pluginConfigs`](https://code.claude.com/docs/en/settings-reference).
- `CLAUDE_CONFIG_DIR` moves `~/.claude/`, `.credentials.json` included.
- Credentials belong to each machine. They never go in the repo and are never copied between machines.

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

## Sources

[Settings](https://code.claude.com/docs/en/settings), [Settings reference](https://code.claude.com/docs/en/settings-reference), [Memory](https://code.claude.com/docs/en/memory), [The .claude directory](https://code.claude.com/docs/en/claude-directory), [Claude Code features](https://code.claude.com/docs/en/agent-sdk/claude-code-features), [MCP](https://code.claude.com/docs/en/mcp), [Authentication](https://code.claude.com/docs/en/authentication), [Managed settings](https://code.claude.com/docs/en/managed-settings), [Server-managed settings](https://code.claude.com/docs/en/server-managed-settings), [Admin setup](https://code.claude.com/docs/en/admin-setup)

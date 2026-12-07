# Config map

Where Claude Code, Codex, OpenCode and Gemini CLI keep their configuration, by scope and by OS.

Checked on 2026-12-07 against the docs under [Sources](#sources). Open questions are under [Not verified](#not-verified).

`~` means `%USERPROFILE%` on Windows and `$HOME` on macOS and Linux.

## User scope

| | Claude Code | Codex | OpenCode | Gemini CLI |
|---|---|---|---|---|
| Home folder | `~/.claude/` | `~/.codex/` | `~/.config/opencode/` | `~/.gemini/` |
| Settings | `~/.claude/settings.json` | `~/.codex/config.toml` | `~/.config/opencode/opencode.json` or `.jsonc` | `~/.gemini/settings.json` |
| MCP servers | `~/.claude.json` | `[mcp_servers.*]` in `config.toml` | `mcp` in `opencode.json` | `mcpServers` in `settings.json` |
| Instructions | `~/.claude/CLAUDE.md` | `~/.codex/AGENTS.md` | `~/.config/opencode/AGENTS.md` | `~/.gemini/GEMINI.md` |
| Skills | `~/.claude/skills/` | `~/.agents/skills/` | `~/.config/opencode/skills/` | `~/.gemini/skills/` or `~/.agents/skills/` |
| Credentials | macOS Keychain; `~/.claude/.credentials.json` on Linux and Windows | `~/.codex/auth.json` or the OS keyring | `~/.local/share/opencode/` | `~/.gemini/oauth_creds.json`, see [Not verified](#not-verified) |

- **Claude Code:** `~/.claude.json` holds more than MCP servers: it also keeps app state such as per-project settings, trust, caches and account info. On macOS, `~/.claude/.credentials.json` is only a fallback.
- **Codex:** `~/.codex/AGENTS.override.md` is read instead of `AGENTS.md` when it exists. Credentials go to `auth.json` when file storage is used, and to the OS keyring otherwise.
- **OpenCode:** also reads skills from `~/.claude/skills/` and `~/.agents/skills/`; `OPENCODE_DISABLE_EXTERNAL_SKILLS=1` turns that off. Credentials are `auth.json` in V1 and a SQLite `opencode.db` in V2.
- `CLAUDE_CONFIG_DIR` moves `~/.claude/`, and `CODEX_HOME` moves `~/.codex/`.

## Project scope

| | Claude Code | Codex | OpenCode | Gemini CLI |
|---|---|---|---|---|
| Settings | `.claude/settings.json`, plus personal `.claude/settings.local.json` | `.codex/config.toml` | `opencode.json(c)` or `.opencode/` | `.gemini/settings.json` |
| MCP servers | `.mcp.json` | not verified | `mcp` in `opencode.json` | `mcpServers` in `.gemini/settings.json` |
| Instructions | `CLAUDE.md` or `.claude/CLAUDE.md`, plus personal `CLAUDE.local.md` | `AGENTS.md` | `AGENTS.md` | `GEMINI.md` |
| Skills | `.claude/skills/` | `.agents/skills/` | `.opencode/skills/` | `.gemini/skills/` or `.agents/skills/` |

- **Claude Code:** reads `CLAUDE.md` files from the current folder upward and combines them. The two "personal" files are meant for overrides that don't get committed.
- **Codex:** loads `.codex/config.toml` only in trusted projects, and ignores some keys there. Reads `AGENTS.md` from the git root down to the current folder; `project_doc_fallback_filenames` adds other file names.
- **OpenCode:** looks for its config from the current folder up to the git root. Also reads project skills from `.claude/skills/` and `.agents/skills/`.
- **Gemini CLI:** looks for `GEMINI.md` from the current folder up to the git root. Loads project skills only in trusted folders.

## Managed (system) scope

Admin-level config that sits above the user's and the project's.

| | macOS | Linux | Windows |
|---|---|---|---|
| Claude Code | `/Library/Application Support/ClaudeCode/` | `/etc/claude-code/` | `C:\Program Files\ClaudeCode\` |
| Codex | `/etc/codex/requirements.toml` | `/etc/codex/requirements.toml` | `%ProgramData%\OpenAI\Codex\requirements.toml` |
| OpenCode | `/Library/Application Support/opencode/opencode.json` | `/etc/opencode/opencode.json` | `%ProgramData%\opencode\opencode.json(c)` |
| Gemini CLI | `/Library/Application Support/GeminiCli/settings.json` | `/etc/gemini-cli/settings.json` | `C:\ProgramData\gemini-cli\settings.json` |

- **Claude Code:** the folder holds `managed-settings.json`, drop-in files in `managed-settings.d/`, and a managed `CLAUDE.md`. Managed settings win over everything else. The Linux path also applies to WSL. The old `C:\ProgramData\ClaudeCode\` is no longer read. Policies can also come from MDM, the Windows registry or server-managed settings.
- **Codex:** `requirements.toml` is enforced. On Windows, the `RequirementsPath` value under `HKLM\SOFTWARE\Policies\OpenAI\Codex` can point to another file. On macOS, MDM can deliver it as `com.openai.codex:requirements_toml_base64`. Layers, lowest to highest: system `requirements.toml`, cloud-delivered enterprise requirements, legacy `managed_config.toml` fields, macOS MDM. `/etc/codex/config.toml` on macOS and Linux only sets defaults and isn't enforced.
- **OpenCode:** on macOS, MDM profiles under `/Library/Managed Preferences/` use the `ai.opencode.managed` domain. Policy precedence, highest first: macOS managed preferences, the system file, the Console workspace, global config, project config. Plain settings can't stop a user from adding providers, MCP servers, agents or plugins; that takes policies in managed config.
- **Gemini CLI:** a `system-defaults.json` in the same folder sets a baseline below user settings, while the system `settings.json` overrides user and project settings. `GEMINI_CLI_SYSTEM_SETTINGS_PATH` points to a different file.

## Takeaways for the harness

- No single skills folder reaches all four tools. `~/.agents/skills/` covers Codex, OpenCode and Gemini CLI, but Claude Code only reads `~/.claude/skills/` ([anthropics/claude-code#66352](https://github.com/anthropics/claude-code/issues/66352)).
- No single instructions file does either. Codex and OpenCode read `AGENTS.md`. Gemini CLI reads it only if `context.fileName` lists it. Claude Code doesn't read it, but a `CLAUDE.md` can import it with an `@AGENTS.md` line.
- There's no shared config format. Codex uses TOML; the other three use JSON, each with its own schema.
- Credentials belong to each machine. They never go in the repo and are never copied between machines.

## Not verified

- **Gemini CLI credentials in recent versions.** Every source found agrees the default is `~/.gemini/oauth_creds.json`, but none of them is official Gemini CLI documentation. A third-party PR says encrypted storage, which prefers the OS keychain, is opt-in with `GEMINI_FORCE_ENCRYPTED_FILE_STORAGE=true`. An unconfirmed comment in the Gemini CLI issue tracker says v0.50 moved tokens to the OS keyring, and another report says only `google_accounts.json` (the active account's email) is left after sign-in.
- **Codex project-level MCP servers.** Whether `[mcp_servers.*]` works in `.codex/config.toml`.
- **Codex legacy `managed_config.toml`.** One OpenAI page puts it at `/etc/codex/managed_config.toml` on macOS and Linux and at `~/.codex/managed_config.toml` on Windows; another treats it as a legacy mechanism with different precedence.
- **OpenCode V1 vs V2.** The docs mix both versions. The Windows managed path only appears on the V2 migration page and the policies page.
- **OpenCode and `CLAUDE.md`.** Whether OpenCode falls back to `~/.claude/CLAUDE.md` and a project `CLAUDE.md` when it finds no `AGENTS.md`.
- **Claude Code policy keys.** The MDM domain and registry key names weren't checked.

## Sources

- **Claude Code:** [Settings](https://code.claude.com/docs/en/settings), [Memory](https://code.claude.com/docs/en/memory), [Managed settings](https://code.claude.com/docs/en/managed-settings), [anthropics/claude-code#66352](https://github.com/anthropics/claude-code/issues/66352)
- **Codex:** [Config basics](https://developers.openai.com/codex/config-basic), [Advanced config](https://developers.openai.com/codex/config-advanced), [AGENTS.md](https://developers.openai.com/codex/guides/agents-md), [Managed configuration](https://developers.openai.com/codex/enterprise/managed-configuration)
- **OpenCode:** [Config](https://opencode.ai/docs/config/), [Enterprise](https://opencode.ai/docs/enterprise/), [Policies](https://opencode.ai/docs/policies/), [Skills](https://opencode.ai/docs/skills/), [Troubleshooting](https://opencode.ai/docs/troubleshooting/), [Migrate from V1](https://dev.opencode.ai/v2/docs/migrate-v1)
- **Gemini CLI:** [Configuration](https://geminicli.com/docs/reference/configuration/), [Skills](https://github.com/google-gemini/gemini-cli/blob/main/docs/cli/skills.md), [google-gemini/gemini-cli#28341](https://github.com/google-gemini/gemini-cli/issues/28341), [automic-vault/automic-vault#307](https://github.com/automic-vault/automic-vault/pull/307) (third party)
- **Agent Skills:** [Specification](https://agentskills.io/specification)

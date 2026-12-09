# Handoff

A snapshot of where the work stands, for the next session. Updated on 2026-12-08 at the end of phase 2, in WSL. Update or replace it as phases are approved and built.

## Status

- Phases 0, 1 and 2 are done. Phase 1 added the global rules in [user/rules/](../user/rules/), 11 files with one theme each, reviewed one by one with the owner, and [scripts/apply.ts](../scripts/apply.ts), which links them into the config folder.
- To install the rules, run `bun scripts/apply.ts` from the main checkout. Run from a worktree, it would link to a folder that disappears with the worktree; the script warns about that.
- Phase 2 added the empty `nen` plugin, [.claude-plugin/plugin.json](../.claude-plugin/plugin.json), and its `nen-harness` marketplace, [.claude-plugin/marketplace.json](../.claude-plugin/marketplace.json), with the decisions in the README. WSL has it installed from GitHub, version `0.1.0`; WSL is the only machine in use, and a native Linux, if it joins, installs with the README steps. Auto-update is still off on WSL, until phase 3 turns it on.
- `claude plugin validate .` passes with two expected findings: the root `CLAUDE.md` isn't loaded as plugin context, and there's no LICENSE, which only Anthropic's plugin directory requires.
- This repo follows its own rules. Work happens in a worktree under `.claude/worktrees/`, on its own branch, and reaches `main` through a pull request that the owner merges.
- The owner chats in English from 2026-12-08, to practice it.

## Next: phase 3, permissions and guardrails

- Done when the existing allow rules are sorted, a common base is agreed, and hooks cover what permissions can't.
- It starts by sorting the WSL allow rules and additional directories into the three groups under [WSL config today](#wsl-config-today), one decision at a time. Then the phase 3 items under [Carried to later phases](#carried-to-later-phases).
- Plugin components go at the repo root, never in a top-level `bin/`. `user/` stays the user-scope base.

## Carried to later phases

Decided or raised during phases 1 and 2, to pick up when the roadmap gets there.

- **Phase 3, settings merge:**
  - `"language": "english"`, which also sets voice dictation and session titles.
  - The `attribution` key: keep, change or remove the `Co-Authored-By` trailer and the PR line.
  - Backstops in case the subagent rule isn't enough: `CLAUDE_CODE_SUBAGENT_EFFORT`, or a user-level `Explore` agent with `model: haiku`. The built-in Explore and Plan ignore `CLAUDE_CODE_SUBAGENT_MODEL` unless it is forced.
  - Agreed in phase 2: `"autoUpdate": true` on `extraKnownMarketplaces.nen-harness`, so a new machine needs no `/plugin` toggle. Raised, not decided: `enabledPlugins` with `"nen@nen-harness": true`, so a new machine also skips the install command, and `CLAUDE_CODE_PLUGIN_PREFER_HTTPS` for machines without a GitHub SSH key.
- **Phase 3, guardrails:**
  - Raised in phase 2: a check that catches a plugin change merged without a `version` bump, since no machine receives such a change.
  - A hook behind "never push to the default branch", plus branch protection on the hosting side (check the GitHub plan for private repos).
  - Deny rules or a commit hook for secrets.
  - Where production credentials live, and how Claude's access to them is gated.
- **Phases 3 and 4, machine load:** per-machine limits for memory and parallel subagents. WSL's `.wslconfig` is a Windows file, outside the Linux-only scope; how to handle it is still open.
- **Phase 4, per-repo kit:**
  - Every new project starts with OpenSpec and the owner's schema.
  - Each project's `CLAUDE.md` declares its backlog and its decision log.
  - Ignore only `.claude/worktrees/` and personal files, not the whole `.claude/`, and protect the default branch.
  - Frontends run on the machine and backends in Docker.
  - Local test environments get cleaned up, starting from the cleanup scripts the owner already uses in one project.
  - Frontend projects get a template: semantic design tokens instead of hardcoded colors, and a mockup checklist (list every detail first, then build against the list).
- **Phase 5, hatsus:**
  - The owner's OpenSpec flow becomes the first hatsu. Each task carries a model tag next to its effort tag, chosen with criteria based on Anthropic's measurements, and the wave plan shows both for approval. The flow also covers:
    - TDD proof: a new test fails against the old code.
    - Reproducing review findings.
    - Docs and specs in the same pull request as the change.
    - The backlog mapping: one backlog item is one change, and its ID goes in the proposal, branch, commits and pull request.
  - `humanizador` stays invocable by Claude, as it is today.
  - Once Context7 ships in the plugin, decide whether `~/.claude/rules/context7.md` goes as a duplicate.
- **Other repos, not this one:** a few candidate rules belong in specific repos' own `CLAUDE.md`, such as not compiling LaTeX where the editor builds on save.

## WSL config today

Re-read on 2026-12-08. It is a baseline to review with the owner, not the target.

| | |
|---|---|
| Claude Code | CLI 2.1.334, installed with npm under nvm |
| Model and effort | `opus`; effort `xhigh`, set per model in `modelSettings` |
| Permissions | 13 allow rules and 3 additional directories |
| Personal skills | `context7-mcp`, `humanizador`, `security-audit` |
| Plugins | `skill-creator` and `vercel`, from the official marketplace; `nen`, from `nen-harness`, with auto-update off |
| User MCP servers | Context7, over HTTP, with its API key sent as a header |
| User rules | `~/.claude/rules/context7.md`; nen's rules get linked as `rules/nen` after the phase 1 merge |
| Other settings | `tui: fullscreen`, `switchModelsOnFlag` |
| Runtimes | Bun 1.4.2, Node 24; `jq` is not installed |

- There's no user-level `CLAUDE.md`, hooks, subagents, commands or keybindings.
- The 13 allow rules fall into three groups: general tool rules worth keeping everywhere, rules tied to one project, and one-off literal commands that were accepted once. Two of the additional directories are tied to projects too. Sorting them is where phase 3 starts.
- `humanizador` is the owner's own work and the first hatsu candidate. `dibujos-examen`, also the owner's, lives only in the Windows desktop app.
- The Windows desktop app keeps its own `.claude` folder (`fable[1m]`, 2 allow rules, 2 skills). It is out of scope, and the harness doesn't touch it.
- Project repos were not audited.

## Verified facts about Claude Code

These features change often, so check again before relying on them. File locations are in [config-map.md](config-map.md).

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

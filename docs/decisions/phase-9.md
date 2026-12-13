# Phase 9: Antigravity

Settled in phase 9, from 2026-12-13.

- **Where it comes from.** On 2026-12-13 the owner asked to extend the harness to Google Antigravity, which reverses phase 0's "Claude Code only". The same day they chose:
  - **The surface:** Antigravity's CLI, `agy`, on WSL first. The desktop App and the IDE stay out for now.
  - **The approach:** one repo with a manifest for each tool, and a second version only of what the two tools read differently. Chosen over a script that generates and syncs a second copy, since copies drift, and over Antigravity's own importer, `agy plugin import claude`, which is a one-time conversion that skips permissions and hooks ([migrate from Claude Code](https://antigravity.google/docs/migration/claude-code/)).
  - **The order:** four steps. 1, the manifest, the rules and `humanizador`. 2, the permissions base. 3, the kit's outputs. 4, the port of `/nen:orchestrate`.
- **How this phase was built.** The owner then left the session to work on its own. Steps 1 and 2 are built, in plugin `0.14.0`. Every choice made without the owner is under [Taken without the owner](#taken-without-the-owner-for-review), each with the alternative, for review in the pull request. Steps 3 and 4 are proposals, under [Proposed next](#proposed-next): both need new decisions and a trial in a signed-in session.
- **How it was checked.** Against Antigravity's docs, read on 2026-12-13 and linked below, which Context7 indexes as `/websites/antigravity_google`, and with `agy` 1.5.30 on WSL, run with a throwaway home folder. `agy` wasn't signed in, so nothing that needs a model session was tried: see [Not tried](#not-tried).

## What Antigravity reads

Read in the docs on 2026-12-13. "Tested" marks what `agy` 1.5.30 showed that day.

- **Folders.** Personal customizations live in `~/.gemini/config/`: `rules/`, `skills/`, `agents/`, `plugins/`, `hooks.json` and `mcp_config.json`. A project's live in `.agents/`. The CLI's own settings are in `~/.gemini/antigravity-cli/settings.json` ([customization discovery](https://antigravity.google/docs/customization-discovery/), [permissions](https://antigravity.google/docs/permissions/)).
- **Scan depth.** Each folder is scanned one level deep. A discovery manifest, `rules.json`, `skills.json`, `agents.json` or `plugins.json`, lists folders outside the standard ones, by absolute path or relative to the folder that holds it, and Antigravity doesn't expand `~` ([customization discovery](https://antigravity.google/docs/customization-discovery/)).
- **Rules.** Every file in a `rules/` folder needs frontmatter with a `trigger`: `always_on`, `model_decision`, `glob` or `manual`. Without one, the rule is dropped without a message. `AGENTS.md` and `GEMINI.md` take no frontmatter and are always on. A rule file is cut at 24,000 bytes, and the always-on rules share 20,000 tokens ([rules](https://antigravity.google/docs/rules/)). Tested: the plugin validator reports a rule without a trigger as an error, follows a symlinked rule file, and accepts other frontmatter fields next to `trigger`.
- **Skills.** The same `SKILL.md` format as Claude Code, the open Agent Skills one. Antigravity reads `name`, `description` and `disable-model-invocation`. A skill refers to its own scripts by paths relative to its folder; there's no variable like `${CLAUDE_SKILL_DIR}`. A skill invoked on demand is read up to 800 lines or 46,080 bytes per read, and a preloaded one is cut at 24,000 bytes ([skills](https://antigravity.google/docs/skills/), [build plugins](https://antigravity.google/docs/build-plugins/)).
- **Agents.** `agents/<name>.md`, with `tools` as a list of Antigravity's tool names, such as `read_file` and `run_command`, and `model` as a tier, `inherit`, `flash_lite`, `flash` or `pro`. There's no effort field. The docs warn that an unknown tool name can hang the subagent ([subagents](https://antigravity.google/docs/subagents/)). Tested: the validator rejects Claude Code's `tools: Read, Grep` as invalid YAML for a list, and accepts an unknown tool name without a word.
- **Plugins.** A plugin's manifest is `plugin.json` at its root, or `.antigravity-plugin/plugin.json` "for multi-provider repositories that also ship `.claude-plugin/plugin.json`", with `skills/`, `agents/`, `rules/`, `hooks.json` and `mcp_config.json` at the root ([build plugins](https://antigravity.google/docs/build-plugins/)). Tested:
  - The manifest's `skills` key adds folders to `skills/`; it doesn't replace it. On a shared name, the folder the manifest names wins, and the one in `skills/` is skipped with a warning.
  - `agy plugin install <folder>` copies the whole folder into `~/.gemini/config/plugins/<name>/`. Installing again replaces the copy. `agy plugin list --json` gives each plugin's `name`, `enabled`, `version` and `skills`.
  - `agy plugin install https://github.com/Krud3/nen-harness/tree/feat/antigravity`, the work branch's URL, cloned the repo over HTTPS and installed `nen` `0.14.0` with its three skills, into a throwaway home. The copy is the whole clone, `.git`, `docs/` and `scripts/` included.
  - `agy plugin validate` on the repo before this phase: "This looks like a Claude Code plugin: `plugin install` converts it, but it doesn't load as is".
- **Permissions.** Rules are `action(target)`, in `allow`, `ask` and `deny` lists, and deny wins over ask, which wins over allow. `command(...)` matches a command's first words; `read_file(...)` and `write_file(...)` take a path, absolute or relative to the workspace, and cover what the folder holds; `read_url(...)` takes a domain and covers its subdomains; `mcp(...)` takes `server/tool` ([permissions](https://antigravity.google/docs/permissions/)). The targets are paths and prefixes, not globs. For the CLI these lists exist only in the user's settings; per-project permissions are a feature of the App's projects ([settings](https://antigravity.google/docs/settings/)).
- **Sandbox.** Off by default in the CLI's settings, on in `auto` mode, which is the default mode "where available" from 1.5.7. Inside it there's no network except the domains under `read_url`, and `~/.ssh`, `.env`, `~/.git-credentials` and `~/.config` are blocked ([sandbox](https://antigravity.google/docs/sandbox/)).
- **Hooks.** `hooks.json`, in a plugin, in `.agents/` or in `~/.gemini/config/`. A `PreToolUse` hook gets the tool call as JSON on stdin and can answer `{"decision": "deny"}`. A hook that exits with a code other than 0 is ignored ([hooks](https://antigravity.google/docs/hooks/)).
- **Project instructions.** Antigravity reads `AGENTS.md` and `GEMINI.md`, from the workspace up to the repository root. The docs read don't mention `CLAUDE.md` or `.claude/` outside the importer. Claude Code reads an `AGENTS.md` when the folder has no `CLAUDE.md`, and a `CLAUDE.md` can import it with `@AGENTS.md` ([memory](https://code.claude.com/docs/en/memory)).

## Step 1: one plugin for both tools

- **The manifest.** [.antigravity-plugin/plugin.json](../../.antigravity-plugin/plugin.json), next to Claude Code's, with the same name and version. Both tools scan `skills/` at the root, so `/nen:humanizador` is one file for both.
- **Agents.** Both tools scan `agents/` at the root, and their formats don't agree. Antigravity's manifest has no key for agents, and Claude Code's `agents` key replaces the folder scan ([manifest reference](https://code.claude.com/docs/en/plugins/manifest-reference)). So Claude Code's two agents moved to [agents/claude/](../../agents/claude/), each named in `.claude-plugin/plugin.json`. Antigravity loads `agents/<name>.md` and `agents/<name>/agent.md`, and nothing deeper, so it doesn't see them. `agents/` at the root stays free for Antigravity's versions, when step 4 writes them. Their names in Claude Code don't change: `claude plugin validate` lists `nen:doc-writer` and `nen:task-reviewer`.
- **`kit` and `orchestrate`.** Both are written for Claude Code, and Antigravity would load them as they are. [antigravity/skills/](../../antigravity/skills/) holds a placeholder for each, which the Antigravity manifest names, so it wins over the one in `skills/`. Each placeholder says the hatsu isn't ported yet, and has `disable-model-invocation: true`, so Antigravity never picks it on its own. A ported hatsu loses its placeholder.
- **One version.** [scripts/check-version.ts](../../scripts/check-version.ts) fails when the two manifests carry different versions, and counts `antigravity/`, a root `rules/`, `hooks.json`, `mcp_config.json` and Antigravity's manifest as plugin files.
- **Validators,** on a clean copy of the commit: `agy plugin validate` passes with four warnings, the two skipped skills and the two bodies over 24,000 bytes, `humanizador`'s 40,782 and `orchestrate`'s 24,446. `claude plugin validate` passes with the two findings it had before, the root `CLAUDE.md` and the missing LICENSE.

## Step 2: the rules and the permissions base

- **Rules.** Each file in [user/rules/](../../user/rules/) now starts with a `trigger`. Claude Code reads only `paths` from a rule's frontmatter, ignores the rest and strips it before loading ([memory](https://code.claude.com/docs/en/memory)). Ten rules are `always_on`. [subagents.md](../../user/rules/subagents.md) is `manual`: it's about Claude's models and efforts and the Agent tool, and the CLI has no way to mention a manual rule, so it never loads there.
- **How Antigravity gets them.** `apply.ts` adds one entry to `~/.gemini/config/rules.json`, the path of `user/rules` in the checkout. It's the counterpart of the `~/.claude/rules/nen` link: a `git pull` updates the rules, and a new rule file needs no second run.
- **The permissions base,** [user/antigravity/settings.json](../../user/antigravity/settings.json), merged into `~/.gemini/antigravity-cli/settings.json` the way `user/settings.json` is merged into Claude Code's. It holds the rules of the Claude Code base that have an equivalent:

  | Claude Code base | Antigravity base |
  |---|---|
  | `Bash(openspec list *)` and the other 21 read-only commands | `command(openspec list)` and so on, which match by first words |
  | `WebFetch(domain:code.claude.com)` | `read_url(antigravity.google)`, the tool's own docs |
  | `Read(~/.ssh/**)` and the other six credential files | `read_file(~/.ssh)` and so on, with `~` written out as the home folder when applied |
  | `Bash(gh pr merge *)`, denied | `command(gh pr merge)`, denied |
  | `Read(//**/.env)` and its six variants | None: a rule takes a path, not a glob |
  | `mcp__plugin_context7_context7__*` | None yet: Antigravity has no Context7 server set up |
  | `sandbox`, `language`, `tui`, `env`, `worktree`, the plugin keys | None: left at Antigravity's defaults |

- **`apply.ts`.** Where `agy` is on the `PATH`, it also reports the CLI's version, adds the rules entry, merges the base, and says whether Antigravity has the `nen` plugin and at which version, with the install command when it's missing or older than the repo's. `prune` and `remove` cover both files. Each file has its own record of what apply added, `nen-harness.applied.json` beside it, and its own backup. A machine without `agy` gets nothing of Antigravity's. A run that stops at Claude Code's rules link, because `rules/nen` is something else, writes nothing for Antigravity either, as it writes nothing else for Claude Code. A shadowed allow rule is found with Antigravity's own matching, `antigravityDenyCovers` in [scripts/settings-merge.ts](../../scripts/settings-merge.ts).
- **Tests.** 421 across `scripts/`, up from 387. Tried on 2026-12-13 with the real `agy` and a throwaway home: a dry run wrote nothing of the harness's, a run wrote both files and both records, and a second run found everything in place.

## Taken without the owner, for review

Each is the reversible default, with the alternative.

1. **Worktrees stay under `.claude/worktrees/` in both tools.** [git.md](../../user/rules/git.md) is unchanged, so an Antigravity session reads the same line. One place for both tools keeps `git worktree list` whole, and the kit already ignores that folder. The alternative: a second folder for Antigravity, and a rule file for each tool.
2. **`subagents.md` is off in Antigravity, as a `manual` rule.** Its last item, turning repeated work into a skill, a script, an agent or a hook, isn't about Claude and doesn't reach Antigravity. The alternative: move that item to a file of its own.
3. **The rules reach Antigravity through `rules.json`, not through the plugin.** An Antigravity plugin can carry `rules/`, which would need no `apply.ts`, but the folder would have to sit at the repo root, and the rules would update with the plugin instead of with a `git pull`.
4. **Claude Code's agents moved to `agents/claude/`.** A new agent there must be added to `.claude-plugin/plugin.json` by hand; a test fails when one is missing.
5. **Placeholders hide `kit` and `orchestrate` in Antigravity.** The alternatives: a line at the top of each hatsu telling Antigravity to stop, which changes the hatsus, or moving both out of `skills/`, which moves every path the docs and tests name.
6. **`read_url(antigravity.google)` stands in for `WebFetch(domain:code.claude.com)`.** In Antigravity an allowed domain also opens the sandbox's network to it.
7. **The base sets no sandbox, mode or language.** The Claude Code sandbox went into its base after a trial; this one hasn't had one. Antigravity's `read_url` rules double as the sandbox's network list, so giving the sandbox `github.com` or `registry.npmjs.org`, as the Claude Code base does, would also let the agent fetch those sites without asking.
8. **`apply.ts` prints the plugin's install command and doesn't run it,** as it does for every tool.
9. **Plugin `0.14.0`,** a minor: nothing the owner types changes.

## Not carried over

- **The `.env` rules.** No permission rule can say "no `.env` anywhere". With the sandbox on, shell commands can't read `.env`, but the docs don't say the same of the agent's own file tools. A `PreToolUse` hook in the plugin could deny them; it needs a session to see the tools' argument names.
- **Context7.** [docs.md](../../user/rules/docs.md) asks for it "when it's available". Antigravity needs its MCP server set up, and then an `mcp(...)` allow rule.
- **Antigravity's own sign-in file.** The Claude Code base denies reading `~/.claude/.credentials.json`. Where `agy` keeps its sign-in wasn't looked up, since it wasn't signed in.
- **`humanizador`'s size.** Its file is 41,659 bytes: under the 46,080 a skill gets per read when it's invoked, over the 24,000 a preloaded skill's body gets. It has 4,421 bytes to grow before Antigravity needs it split.
- **`humanizador`'s description** says "Spanish text Claude drafted". Left as it is: changing a description calls for its trigger evals.

## Not tried

All of it needs `agy` signed in, which is the owner's to do.

- That an Antigravity session loads the rules through `rules.json`, and that `trigger: manual` keeps `subagents.md` out.
- That `/nen:humanizador` works there, and that the placeholders answer for `kit` and `orchestrate`.
- That `agy` accepts the merged `settings.json`, and how a `command(...)` rule treats a chained command, such as an allowed command followed by `&&` and another.
- `agy plugin install https://github.com/Krud3/nen-harness` itself, which needs the manifest on `main`; the same command worked with the branch's URL. And whether a plugin installed from GitHub updates on its own: the docs say plugins installed in the App update automatically, and say nothing of the CLI ([plugins](https://antigravity.google/docs/plugins/)). Until that's known, `apply.ts` says when the copy is behind the checkout.
- Claude Code with the moved agents, in a session: `claude plugin validate` lists both, and no run of `/nen:orchestrate` has launched them from the new path yet.

## Proposed next

Not built. Each needs the owner's decisions, the `skill-creator` pass that every hatsu change gets, and a trial.

- **Step 3, the kit.** What the docs allow, read on 2026-12-13:
  - **Instructions.** One `AGENTS.md` with what both tools need, and a `CLAUDE.md` that imports it with `@AGENTS.md` and adds what is Claude Code's alone. Antigravity reads the first, Claude Code the second.
  - **Project rules.** Keep them in `.claude/rules/`, each with `paths` for Claude Code and `trigger: glob` with `globs` for Antigravity, and add an `.agents/rules.json` that points at that folder, as `apply.ts` does for the global rules.
  - **Project settings.** The CLI has no per-project permissions file, so the allow rules for `scripts/check.sh` and the dev scripts have nowhere to go in the repo. Open: leave those commands to a prompt, add them to the user base, or approve them from a project hook in `.agents/hooks.json`.
  - **OpenSpec.** `openspec init --tools` takes `antigravity` and `antigravity-cli` (`openspec init --help`, OpenSpec 2.3.0), so `apply.ts` could install OpenSpec's skills for `agy` as it does for Claude Code.
  - **The hatsu itself.** `kit.ts` gains the outputs; its `SKILL.md` has to read well in both tools.
- **Step 4, `/nen:orchestrate`.** The parts that differ:
  - **Launching.** Claude Code's Agent tool takes a model and an effort per call. Antigravity's `invoke_subagent` takes `Prompt`, `Role`, `TypeName` and `Workspace`; the model is a tier set in the agent's definition, and there's no effort ([hooks](https://antigravity.google/docs/hooks/), [subagents](https://antigravity.google/docs/subagents/)). So "pick each task's model and effort" becomes "pick one of a few agent definitions", one per tier.
  - **Worktrees.** `Workspace: branch` gives a subagent its own git worktree, which stays on disk afterwards. From which commit it branches isn't in the docs read.
  - **Usage.** `usage.ts` reads Claude Code's transcripts. A hook's input names a `transcriptPath` for Antigravity's, whose format isn't documented in the pages read.
  - **What carries over as it is:** `plan.ts`, `merge.ts`, `worktree.ts`, the task guide's TDD rules, and the schema.
  - **Open:** one `SKILL.md` with a reference file per tool, or a second hatsu under `antigravity/skills/`; and the two agents, `task-reviewer` and `doc-writer`, written again in Antigravity's format at `agents/`.
  - **Its trial** is a run on a throwaway repo with `agy -p`, which spends the owner's Antigravity quota ([headless mode](https://antigravity.google/docs/cli/headless/)).
- **Also open:** the `.env` hook and Context7, under [Not carried over](#not-carried-over); and whether `subagents.md` gets an Antigravity counterpart once there's something measured to base it on.

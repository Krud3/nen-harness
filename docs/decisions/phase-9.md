# Phase 9: Antigravity

Settled in phase 9, from 2026-12-13.

- **Where it comes from.** On 2026-12-13 the owner asked to extend the harness to Google Antigravity, which reverses phase 0's "Claude Code only". The same day they chose:
  - **The surface:** Antigravity's CLI, `agy`, on WSL first. The desktop App and the IDE stay out for now.
  - **The approach:** one repo with a manifest for each tool, and a second version only of what the two tools read differently. Chosen over a script that generates and syncs a second copy, since copies drift, and over Antigravity's own importer, `agy plugin import claude`, which is a one-time conversion that skips permissions and hooks ([migrate from Claude Code](https://antigravity.google/docs/migration/claude-code/)).
  - **The order:** four steps. 1, the manifest, the rules and `humanizador`. 2, the permissions base. 3, the kit's outputs. 4, the port of `/nen:orchestrate`.
- **How this phase was built.** The owner then left the session to work on its own. Steps 1 and 2 are built, in plugin `0.14.0`. Every choice made without the owner is under [Taken without the owner](#taken-without-the-owner-for-review), each with the alternative, for review in the pull request. Steps 3 and 4 were proposals then; what the owner has decided since is under [Steps 3 and 4](#steps-3-and-4).
- **How it was checked.** Against Antigravity's docs, read on 2026-12-13 and linked below, which Context7 indexes as `/websites/antigravity_google`, and with `agy` 1.5.30 on WSL, run with a throwaway home folder. `agy` wasn't signed in then, so nothing that needs a model session was tried before the merge.
- **The owner's review.** On 2026-12-13 the owner approved the nine choices below, merged pull request #52, signed in to `agy`, installed the plugin and ran `apply.ts`. The same day they decided most of steps 3 and 4, under [Steps 3 and 4](#steps-3-and-4), and approved a trial in a signed-in session, under [The trial](#the-trial-in-a-signed-in-session). The trial found two faults, fixed in plugin `0.15.0`: see [Plugin 0.15.0](#plugin-0150-what-the-trial-changed).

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
- **Sandbox.** Off by default in the CLI's settings, on in `auto` mode, which is the default mode "where available" from 1.5.7. Seen on in step 3's trial, on WSL, with `--mode auto`. Inside it there's no network except the domains under `read_url`, and `~/.ssh`, `.env`, `~/.git-credentials` and `~/.config` are blocked ([sandbox](https://antigravity.google/docs/sandbox/)).
- **Hooks.** `hooks.json`, in a plugin, in `.agents/` or in `~/.gemini/config/`. A `PreToolUse` hook gets the tool call as JSON on stdin and can answer `{"decision": "deny"}`. A hook that exits with a code other than 0 is ignored ([hooks](https://antigravity.google/docs/hooks/)).
- **Project instructions.** Antigravity reads `AGENTS.md` and `GEMINI.md`, from the workspace up to the repository root. The docs read don't mention `CLAUDE.md` or `.claude/` outside the importer. Claude Code reads an `AGENTS.md` when the folder has no `CLAUDE.md`, and a `CLAUDE.md` can import it with `@AGENTS.md` ([memory](https://code.claude.com/docs/en/memory)).

## Step 1: one plugin for both tools

- **The manifest.** [.antigravity-plugin/plugin.json](../../.antigravity-plugin/plugin.json), next to Claude Code's, with the same name and version. Both tools scan `skills/` at the root, so `/nen:humanizador` is one file for both.
- **Agents.** Both tools scan `agents/` at the root, and their formats don't agree. Antigravity's manifest has no key for agents, and Claude Code's `agents` key replaces the folder scan ([manifest reference](https://code.claude.com/docs/en/plugins/manifest-reference)). So Claude Code's two agents moved to [agents/claude/](../../agents/claude/), each named in `.claude-plugin/plugin.json`. Antigravity loads `agents/<name>.md` and `agents/<name>/agent.md`, and nothing deeper, so it doesn't see them. `agents/` at the root stays free for Antigravity's versions, when step 4 writes them. Their names in Claude Code don't change: `claude plugin validate` lists `nen:doc-writer` and `nen:task-reviewer`.
- **`kit` and `orchestrate`.** Both are written for Claude Code, and Antigravity would load them as they are. [antigravity/skills/](../../antigravity/skills/) holds a placeholder for each, which the Antigravity manifest names, so it wins over the one in `skills/`. Each placeholder says the hatsu isn't ported yet. In `0.14.0` each had `disable-model-invocation: true`, which the trial showed keeps the model from finding it; `0.15.0` dropped the flag. A ported hatsu loses its placeholder.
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
  | `Read(//**/.env)` and its six variants | No rule: a rule takes a path, not a glob. From `0.15.0`, a hook in the plugin |
  | `mcp__plugin_context7_context7__*` | None at first. From `0.18.0`, `mcp(nen_context7/*)`, under [Context7 in Antigravity, plugin 0.18.0](#context7-in-antigravity-plugin-0180) |
  | `sandbox`, `language`, `tui`, `env`, `worktree`, the plugin keys | None: left at Antigravity's defaults |

- **`apply.ts`.** Where `agy` is on the `PATH`, it also reports the CLI's version, adds the rules entry, merges the base, and says whether Antigravity has the `nen` plugin and at which version, with the install command when it's missing or older than the repo's. `prune` and `remove` cover both files. Each file has its own record of what apply added, `nen-harness.applied.json` beside it, and its own backup. A machine without `agy` gets nothing of Antigravity's. A run that stops at Claude Code's rules link, because `rules/nen` is something else, writes nothing for Antigravity either, as it writes nothing else for Claude Code. A shadowed allow rule is found with Antigravity's own matching, `antigravityDenyCovers` in [scripts/settings-merge.ts](../../scripts/settings-merge.ts).
- **Tests.** 423 across `scripts/`, up from 387. Tried on 2026-12-13 with the real `agy` and a throwaway home: a dry run wrote nothing of the harness's, a run wrote both files and both records, and a second run found everything in place.

## Taken without the owner, for review

Each is the reversible default, with the alternative. The owner approved all nine on 2026-12-13.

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

- **The sandbox.** Off, as choice 7 above says. The trial shows what that leaves open: see the permission results below.
- **Context7.** [docs.md](../../user/rules/docs.md) asks for it "when it's available". Antigravity needs its MCP server set up, and then an `mcp(...)` allow rule. Left until real use asks for it, which the owner did on 2026-12-14: built in `0.18.0`, under [Context7 in Antigravity, plugin 0.18.0](#context7-in-antigravity-plugin-0180).
- **A counterpart of `subagents.md`.** Left until a real run gives something measured to base it on.
- **`humanizador`'s size.** Its file is 41,659 bytes: under the 46,080 a skill gets per read when it's invoked, over the 24,000 a preloaded skill's body gets. In the trial the CLI put the first 24,000 bytes in the prompt and the model read the rest of the file itself.
- **`humanizador`'s description** says "Spanish text Claude drafted". Left as it is: changing a description calls for its trigger evals.

## The trial, in a signed-in session

Run on 2026-12-13 with the owner's OK, on their Antigravity quota: 15 prompts with `agy -p`, `agy` 1.5.30, in a throwaway git repo in the session's scratch folder, on the owner's model, Gemini 4 Carbon (Medium). It used 6% of the week's Gemini quota. What each prompt did was read back from Antigravity's own transcripts and from a `PreToolUse` hook in the throwaway repo that logged every tool call.

- **Rules.** Asked for the headings of the rules in its context, the model listed the ten `always_on` rules and not `subagents.md`, and quoted the worktree line from `git.md`. So `rules.json` loads them, and `trigger: manual` keeps a rule out.
- **`/nen:humanizador`.** The CLI replaced the command with the skill's first 24,000 bytes, the model read the rest of the file, and the sentence came back rewritten.
- **The placeholders failed.** `/nen:kit` and `/nen:orchestrate` reached the model as typed, with nothing loaded. It looked in the plugin's folder, found `skills/kit/SKILL.md` and `skills/orchestrate/SKILL.md`, the Claude Code versions, and followed them: the kit's dry run and its first question, and the orchestrator's read-only checks. Neither wrote anything. Typed as `/kit`, the model found the manifest and then the placeholder. Fixed in `0.15.0`, below.
- **Both hatsus ran that far without trouble.** `kit.ts`, `worktree.ts` and `openspec` ran from the plugin's folder, and the model followed the global rules while doing it.
- **Permissions,** in `auto` mode, the default:
  - `gh pr merge --help` was denied by the base's rule, and so was `echo start && gh pr merge --help`: a deny rule reaches a chained command.
  - `sh -c 'gh pr merge --help'` ran. A wrapper gets past a `command(...)` rule, as it does past a Bash rule in Claude Code.
  - `read_file` on a path under `~/.ssh` was denied by the base's rule. `cat` on the same path, through the shell, ran: **a `read_file` deny rule doesn't reach shell commands.** The path named a file that doesn't exist, so nothing was read.
  - `read_file` on the repo's `.env`, which held a made-up value, needed approval even in `auto` mode. `cat .env` ran and printed it.
- **Permissions,** in `accept-edits` mode, where commands ask: `nproc`, which the base allows, ran. `uname -r` needed approval, and so did `nproc && uname -r`: an allow rule doesn't cover a chain.
- **Headless runs.** A call that needs approval ended the run with no answer, a notice on stderr and exit code 0, in three runs of three. The docs say the run continues ([headless mode](https://antigravity.google/docs/cli/headless/)).
- **Hooks.** The throwaway repo's `.agents/hooks.json` ran in a headless session although the folder wasn't in `trustedWorkspaces`. A hook's input carries `toolCall.name`, `toolCall.args`, `conversationId`, `rootConversationId`, `modelName`, `transcriptPath`, `cwd`, `workspacePaths` and `lastUserInput`. A plugin's hook command runs with the plugin's folder as its working folder, as the docs say ([build plugins](https://antigravity.google/docs/build-plugins/)).
- **The CLI's tools,** as the model listed them: `ask_question`, `define_subagent`, `edit_file`, `invoke_subagent`, `manage_subagents`, `manage_task`, `read_file`, `run_command`, `run_workflow`, `schedule`, `search_web`, `send_message`, `swarm`, `update_steps` and `write_file`. There's no tool to list a folder or search text: both go through `run_command`. `read_file`, `edit_file` and `write_file` take the file as `Path`, and `run_command` takes `CommandLine`.
- **Subagents.**
  - `invoke_subagent` takes `Prompt`, `Role`, `TypeName`, `Workspace` and `Model`, one of `inherit`, `flash_lite`, `flash` and `pro`. So the tier is set per call, and a definition per tier isn't needed. The docs read before the trial showed the tier only in the agent's definition.
  - `Workspace: branch` made a git worktree of the same repo at `~/.gemini/antigravity-cli/worktrees/<id>/subagent-<Role>-<TypeName>-<hash>`, on a new branch of that name, starting from the session's `HEAD`, which was one commit ahead of `main`. The worktree and the branch stayed after the subagent ended, with its commit on the branch.
  - What a tier runs on depends on the session's model. In the Carbon session, `flash_lite` ran on `gemini-3.5-flash-lite`. In a session on `Orchestrator (Carbon)`, whose own steps ran on `gemini-4-neon-high` once and `gemini-4-hydrogen-high` four times, `inherit` ran on `gemini-4-hydrogen-high`, `flash` on `gemini-4-hydrogen-tiered-high` and `pro` on `gemini-4-hydrogen-tiered-xhigh`.
- **The Orchestrator** is a model in the selector, not a tool: a planner model plans and reviews while a faster executor does the searches, edits and test runs ([models](https://antigravity.google/docs/models/)). `agy models` lists three for this account, next to Gemini 4 Neon, Carbon and Hydrogen and Claude Opus 5.5 and Sonnet 5.5.
- **Workflows.** `run_workflow` runs a Python script that starts agents with `agent(prompt, schema, type_name, workspace, model)`, `parallel` and `pipeline`, each agent with a tier of its own and an answer checked against a schema ([dynamic workflows](https://antigravity.google/docs/dynamic-workflows/), and the CLI's built-in `run-workflow` skill). Read, not run.
- **Transcripts.** `~/.gemini/antigravity-cli/brain/<conversation id>/.system_generated/logs/transcript_full.jsonl`, one JSON object per line. Each of the model's steps, `type` `PLANNER_RESPONSE`, has `model`, `input_tokens`, `cache_read_tokens` and `output_tokens`. A subagent has a folder of its own, under its own conversation id.
- **Sign-in.** `agy` keeps it in `~/.gemini/antigravity-cli/antigravity-oauth-token-unified` and `antigravity-oauth-token-unified-session`. Seen by name only.
- **Left on the machine:** the trial's 17 conversations in `agy`'s history. The subagent's worktree and branch were removed.

## Plugin 0.15.0: what the trial changed

- **The placeholders are visible to the model.** Without `disable-model-invocation`, the model has each placeholder in its list of skills. Tried with a copy of the plugin inside the throwaway repo, as a project plugin under another name: its `/…:kit` read the placeholder first and stopped. The cost: the model may also pick a placeholder on its own, and then says the hatsu isn't ported.
- **A hook keeps `.env` files and denied paths unread,** the owner's choice on 2026-12-13 for the `.env` files: [hooks.json](../../user/antigravity/hooks.json) runs [antigravity/hooks/secrets-guard.ts](../../user/antigravity/hooks/secrets-guard.ts) before `read_file`, `edit_file` and `run_command`.
  - It denies `read_file` and `edit_file` on the env files the Claude Code base keeps unread: `.env`, `.env.local`, `.env.development`, `.env.production`, `.env.staging`, `.env.test` and `.env.<name>.local`. `.env.example` stays readable.
  - It denies a shell command that names one of those files, or `.env` with a wildcard after it.
  - It denies a shell command that names a path the machine's own `read_file` deny rules cover, read from `~/.gemini/antigravity-cli/settings.json`, with `~`, `$HOME` and `${HOME}` taken as the home folder. This part wasn't in the owner's choice: it closes what the trial found, with the same hook and the deny list they had approved. Taken without the owner, for review.
  - Tried in a session through the project plugin: `cat .env`, `read_file` on `.env` and `cat` on a path under `~/.ssh` were denied by the hook, and `cat .env.example` and `git status` ran.
- **Its limits.**
  - For shell commands it matches text. A command that reaches the file without naming it, such as `cd ~ && cat .ssh/config` or a script that reads `.env` itself, gets past.
  - It can't tell a read from a write or from a mention, so `cp .env.example .env` is denied too, and so is a commit whose message says `.env`. The reason it gives tells the model not to read the file another way and to ask the user. The alternative, for review: answer `force_ask` to those commands, so the owner approves each one, at the cost of a prompt that can be approved by habit ([hooks](https://antigravity.google/docs/hooks/)).
  - It needs `bun` on the `PATH`. A hook that fails is logged and the call goes through ([build plugins](https://antigravity.google/docs/build-plugins/)).
  - `write_file` isn't covered: Antigravity asks before it on its own.
- **Antigravity's sign-in files** are in the base's deny list, as Claude Code's are in the Claude Code base. `bun scripts/apply.ts` from the main checkout adds the two rules.
- **Tests.** 445 across `scripts/`, 22 of them the hook's, in [scripts/secrets-guard.test.ts](../../scripts/secrets-guard.test.ts). `agy plugin validate` on a clean copy counts one hook, and `claude plugin validate` lists the same three skills and two agents as before: Claude Code reads a plugin's hooks from `hooks/hooks.json`, not from a `hooks.json` at the root ([manifest reference](https://code.claude.com/docs/en/plugins/manifest-reference#standard-layout)).

## Not tried

- An interactive session: the slash menu, the approval prompts and their "Always allow", and whether a project's hooks ask for trust there.
- The hook from the installed plugin. It ran from a project plugin; the installed copy gets it when the owner installs `0.15.0`.
- Whether a plugin installed from GitHub updates on its own. The docs say plugins installed in the App update automatically, and say nothing of the CLI ([plugins](https://antigravity.google/docs/plugins/)). Until that's known, `apply.ts` says when the copy is behind the checkout.
- `run_workflow`, and what `flash` and `pro` run on outside an Orchestrator session.
- Claude Code with the moved agents, in a session: `claude plugin validate` lists both, and no run of `/nen:orchestrate` has launched them from the new path yet.

## Steps 3 and 4

Step 3 is built, under [Step 3: the kit in both tools](#step-3-the-kit-in-both-tools). Step 4 isn't. Each needs the `skill-creator` pass that every hatsu change gets, and a trial.

- **Decided by the owner on 2026-12-13:**
  - **Instructions.** A repo's `AGENTS.md` holds the content, and its `CLAUDE.md` imports it with `@AGENTS.md` and adds what only Claude Code needs. Antigravity reads the first, Claude Code the second.
  - **The kit's check and dev scripts.** Step 3 adds nothing to allow them in Antigravity, whose CLI has no per-project permissions: it asks. If the prompts get in the way in step 4, a hook in each repo approves only those scripts; a `PreToolUse` hook can answer `auto_approve` ([hooks](https://antigravity.google/docs/hooks/)).
  - **One hatsu for both tools,** for `kit` and for `orchestrate`: one `SKILL.md`, with a reference file per tool for what differs. Not a second hatsu under `antigravity/skills/`.
  - **Usage.** The first Antigravity version of `/nen:orchestrate` goes without the usage table. The owner will add it later; the transcript's fields are under the trial, above.
  - **Trials** run on the owner's quota, with their size said before each.
- **Carried over from what the owner had approved,** not asked again:
  - Project rules stay in `.claude/rules/`, each with `paths` for Claude Code and `trigger: glob` with `globs` for Antigravity, and an `.agents/rules.json` lists that folder. In a project's manifest a relative path starts at the folder that holds `.agents/` ([customization discovery](https://antigravity.google/docs/customization-discovery/)).
  - `apply.ts` installs OpenSpec's skills for `agy` as it does for Claude Code. `openspec init --tools` takes `antigravity` and `antigravity-cli` (`openspec init --help`, OpenSpec 2.3.0).
  - A task's worktree is Antigravity's own, `Workspace: branch`, since the trial showed it starts from the session's `HEAD` and leaves a branch that `merge.ts` can merge.
- **Decided by the owner on 2026-12-13, after the trial:**
  - **Which tools a machine uses** is chosen when nen is installed, not per repo: `claude`, `agy`, and others later. Built, under [The choice of tools](#the-choice-of-tools). The kit follows the same choice: a repo gets Antigravity's files when `agy` is among the machine's tools.
  - **The model of each task.** Reopened the same day by the owner's proposal, under [Step 4: launching each tool's CLI](#step-4-launching-each-tools-cli). Every subagent inherits the session's model, and the tasks' model and effort tags are ignored in Antigravity. The owner picks the session's model, and with the Orchestrator the main session gets the planner and the tasks ran on the executor in the trial. The first real run's transcripts, which hold each step's model and tokens, say whether a tier is worth setting per call.
  - **Not on `run_workflow` yet.** The orchestrator stops to ask the owner between waves, and a workflow can't ask: a call that needs approval is denied (the CLI's built-in `run-workflow` skill).
- **What carries over as it is:** `plan.ts`, `merge.ts`, `worktree.ts`, the task guide's TDD rules, and the schema.
- **Still to write for Antigravity:** how the orchestrator launches a task, with `invoke_subagent` or, as the owner proposed later, with each tool's CLI; and the two agents, `task-reviewer` and `doc-writer`, in Antigravity's format at `agents/`.

## The choice of tools

Built on 2026-12-13, from the owner's decision that day. No plugin file changed, so the plugin's version stays.

- **`--tools`.** `bun scripts/apply.ts --tools claude,agy` names the tools the machine uses. The choice is saved in `~/.config/nen/tools.json`, under `$XDG_CONFIG_HOME` when it's set, and later runs reuse it. [scripts/tools.ts](../../scripts/tools.ts) reads and writes it.
- **With no choice saved,** a run in a terminal asks, offers the tools it finds installed, and saves the answer. A run that can't ask, or a dry run, does what apply did before, Claude Code, and Antigravity where `agy` is installed, and saves nothing. So an agent that runs the script never makes the choice for the owner.
- **A tool left out of a new choice** loses what apply added for it, the way `remove` takes it out. That happens only with a choice the owner made: without one, a tool that is no longer found keeps its files.
- **Claude Code can be left out.** With `--tools agy` the script skips Claude Code's link, settings and skills, and its checks: Claude Code itself, the sandbox's tools, the SSH key for plugin updates, and Context7.
- **A chosen tool that isn't installed** still gets its files, and the report gives the command that installs it. For `agy` that is `curl -fsSL https://antigravity.google/cli/install.sh | bash` ([getting started](https://antigravity.google/docs/getting-started/)).
- **`remove`** takes out everything for every tool, and the saved choice with it. It takes no `--tools`.
- **OpenSpec's skills for `agy`,** carried over from what the owner approved for Claude Code in phase 6: when `~/.gemini/config/skills/` has none, apply runs `openspec init --scope global --tools antigravity-cli`. Tried with OpenSpec 2.3.0 in a throwaway home: `antigravity-cli` and `antigravity` both write the skills there.
- **Other tools.** The owner named Codex and "openspec", read here as OpenCode, as tools that may come later. Nothing is built for them, and `CLAUDE.md` still says not to propose adapters: a new tool is a new name in `TOOLS`, when the owner asks.
- **Tests.** 468 across `scripts/`. Tried with the real tools and throwaway homes: in a terminal the question took `agy`, saved it and set up Antigravity alone; a second run reused it; and an unknown name was asked again.

## Step 3: the kit in both tools

Built on 2026-12-13, plugin `0.16.0`, on top of the choice of tools.

- **The kit follows the machine's tools,** not the tool that runs it. [skills/kit/kit.ts](../../skills/kit/kit.ts) reads the saved choice through [scripts/tools.ts](../../scripts/tools.ts), or the tools it finds installed when none is saved, and names them in its second line. `scripts/tools.ts` now counts as a plugin file for the version check, since the kit imports it.
- **Instructions,** as the owner decided: with Antigravity among the tools, `AGENTS.md` holds them and `CLAUDE.md` imports it. Claude Code's docs give this layout, `@AGENTS.md` first and what only Claude Code needs below ([memory](https://code.claude.com/docs/en/memory#agents-md)).
  - The script writes the importing `CLAUDE.md`, one fixed line, when the repo has none. The skill drafts `AGENTS.md` with the owner, from the template, now `instructions.template.md`.
  - An existing `CLAUDE.md` is never moved. The script reports `git mv CLAUDE.md AGENTS.md`, which keeps the file's history, and the skill makes the move with the owner's OK and runs the script again for the import.
  - A `CLAUDE.md` next to an `AGENTS.md` it doesn't import is reported, since Claude Code then reads only `CLAUDE.md` (the same page's table).
  - The line on installing a project's plugin belongs to `CLAUDE.md`, below the import.
- **Rules,** as carried over: they stay in `.claude/rules/`, and `.agents/rules.json` lists that folder.
  - The script adds the manifest only when the repo has `.claude/rules/` or the run writes a rule there, and keeps the manifest's other entries.
  - A rule it writes carries `trigger: glob` and `globs` next to `paths`, until `0.16.1`, under [Settled after step 3](#settled-after-step-3). `globs` is one string of patterns separated by commas ([rules](https://antigravity.google/docs/rules/)), and the docs don't say whether a pattern may hold braces, so the script writes each one out: `src/**/*.{ts,tsx}` becomes `src/**/*.ts, src/**/*.tsx`.
  - It reports each rule in `.claude/rules/` with no `trigger`, which Antigravity drops without a message, and the skill adds it with the owner.
- **OpenSpec's init** is named with the machine's tools, `--tools claude,antigravity-cli` for both.
- **One `SKILL.md`,** as the owner decided, with [claude-code.md](../../skills/kit/claude-code.md) and [antigravity.md](../../skills/kit/antigravity.md) for what differs. The skill reads its tool's notes before step 1.
  - The commands keep `${CLAUDE_SKILL_DIR}` and `$ARGUMENTS`: Claude Code fills them in only in `SKILL.md` and in `allowed-tools`, which is what lets the script run without a prompt ([skills](https://code.claude.com/docs/en/skills#available-string-substitutions)). Antigravity fills in neither, and hands the model the path of the skill's file with its text, seen in the trial's transcripts, so its notes say to put the folder in.
  - Claude Code's notes hold the sandbox's three cases. Antigravity's hold the approvals it asks for, and that `/nen:orchestrate` isn't ported yet.
  - The kit's placeholder in `antigravity/skills/` is gone, so Antigravity loads `skills/kit/SKILL.md`. `agy plugin validate` passes with three warnings, none on the kit.
- **Taken without the owner, for review:**
  - With Antigravity alone among the tools, the script leaves out Claude Code's files, `.claude/settings.json`, `.worktreeinclude` and `CLAUDE.md`, as `apply.ts` does on the machine. The owner's machine uses both tools, so this path ran only in tests.
  - With Claude Code alone, a repo that already has an `AGENTS.md` and no `CLAUDE.md` also gets the import. Claude Code reads a lone `AGENTS.md` from 2.1.277, but some sessions can't, and the docs give the import for those (the same page).
  - The description names `AGENTS.md` and the rules, which the kit now writes.

### Step 3's trial

On 2026-12-13, with every expected result written before its run. The plugin came from the work branch: through `--plugin-dir` in Claude Code, and as a copy in the trial repo's `.agents/plugins/`, renamed `nentrial`, in Antigravity. Both repos were throwaway ones in the session's scratch folder, and the machine had no choice of tools saved, so the kit wrote for both.

- **Trigger evals** on the new description, with `skill-creator`'s `run_eval`, `--num-workers 1`, 2 runs per query, on `claude-opus-5-5`, from a folder whose project settings turn off the installed `nen`: 20 of 20. The ten that should pick the kit did, a request in Spanish and one that names Antigravity among them. The ten near-misses didn't: a failing `check.yml`, a line for `CLAUDE.md`, a gitleaks allowlist, a new machine, an OpenSpec proposal, applying a change, a README, ESLint, a new Next.js app and a deploy workflow.
- **Claude Code,** an existing repo with a `CLAUDE.md` and one rule with `paths`: 10 of 11, in under 5 minutes for $2.39.
  - It read its notes first, moved `CLAUDE.md` with `git mv`, got the import from the script, gave the rule its `trigger` and `globs`, filled in `check.sh` and `check.yml`, ran `openspec init --tools claude,antigravity-cli --scope project`, and ended on a dry run with nothing to add.
  - The miss: it gave no report of the dry run before writing, since every answer came in advance.
  - It found two things, both fixed in the skill. `openspec init` on the project scope also fails inside Claude Code's sandbox, which protects `.claude/skills/`. And the move committed together with the new `CLAUDE.md` isn't a rename to git any more: the run split it into two commits on its own, and the skill now says to commit the move first.
- **Antigravity,** a new repo with a frontend and no instructions, on Gemini 4 Carbon (Medium): 9 of 10.
  - It read its notes first, ran the script from the skill's real folder, wrote with `--frontend`, drafted `AGENTS.md` from the template next to the script's `CLAUDE.md`, wrote the raw color test, ran OpenSpec's init with both tools, committed by explicit path, changed nothing in the owner's settings and ran no `claude` command.
  - In a new session in the finished repo, Antigravity had `AGENTS.md` among its instructions. The half that failed is the glob rule, below.
- **Antigravity's sandbox,** found in that run. In `auto` mode the commands ran inside it, where `~/.config` and whatever isn't mounted are hidden and the repo's `.git` was read-only ([sandbox](https://antigravity.google/docs/sandbox/)). So:
  - `openspec init` didn't see the owner's profile, in `~/.config/openspec/`, and installed the default profile's 7 skills, without verify.
  - The script said the schema wasn't built, and couldn't set `core.hooksPath`.
  - Antigravity's notes now say to run the script, every `openspec` command and git's writes with `BypassSandbox` from the start. A second short run did both, and the repo got the owner's 10 skills.
  - A saved choice of tools, in `~/.config/nen/`, is hidden the same way.
- **The script's own fault,** found in the same run and fixed: after it wrote the import, it took that `CLAUDE.md` for the instructions and said to move it. It now says `AGENTS.md` is still to draft.
- **A glob rule never reached the model.** Six marker rules in a copy of the finished repo, one prompt and three more turns with `agy -p` 1.5.30:
  - `always_on` rules loaded from `.agents/rules/` and from `.claude/rules/` through the manifest, so the manifest's relative path works.
  - A `model_decision` rule in `.claude/rules/` was listed by its path and description.
  - No `trigger: glob` rule arrived, from either folder, with the patterns written out or with braces: not when the model read a matching file, not when it edited it, not on a later turn, and not when the prompt named the file with `@`.
  - Not tried: an interactive session, where the docs' "interacts with files" may behave differently ([rules](https://antigravity.google/docs/rules/)).
- **Cost.** The Antigravity runs took 9 points of the weekly Gemini quota, from 94% to 85% left.

### Settled after step 3

The owner merged the choice of tools and the kit on 2026-12-13, pull requests #54 and #55, and left the two decisions the trial opened to Claude: "for decisions go with yours". The three choices under "Taken without the owner" stand with that.

- **The trigger of a project rule in Antigravity is `model_decision`,** plugin `0.16.1`.
  - A rule the kit writes carries `trigger: model_decision` and a `description` next to `paths`: what the rule is for, then "Apply when reading or changing files that match" and its globs. Antigravity gives the model each such rule's path and description from the start, and the model reads the rule when its task fits ([rules](https://antigravity.google/docs/rules/)).
  - The globs are text for the model now, so braces stay as written.
  - Over `always_on`, which would put every project rule in every session, out of the 20,000 tokens the always-on rules share.
  - Tried on 2026-12-13, in a throwaway repo the script wrote. Asked for a banner with a red background, with no rule named, `agy -p` on Gemini 4 Carbon (Medium) read `.claude/rules/frontend.md` as its first step and took both colors from the theme's tokens.
  - Claude Code loads the rule the same with the new keys. Three forms of one rule, with `paths` alone, with `trigger: model_decision` and `description`, and with `0.16.0`'s `trigger: glob` and `globs`, each arrived after a read of a matching file.
  - That check first failed for all three forms, in a repo under the session's scratch folder, and passed in `$TMPDIR` outside it. A trial that depends on a project's rules runs outside the scratch folder.
  - A rule that `0.16.0` wrote keeps `trigger: glob`. Only the trial's repos had one.
- **Antigravity's sandbox: the kit's notes stay, and the base gets no rule.**
  - The notes run the kit's script, `openspec` and git's writes outside the sandbox, which the second run confirmed.
  - The allow rules would cover less than it seemed. With the sandbox on, `read_file` rules take absolute paths ([sandbox](https://antigravity.google/docs/sandbox/)), so the base would need each machine's home folder written in, and the writes to `.git` would still run outside.
  - Open again in step 4, where the orchestrator runs many more commands. `agy --settings` takes settings for one session only (`agy --help`, 1.5.30), which gives a way to try a rule without changing the machine's file.

## Step 4: launching each tool's CLI

Proposed by the owner on 2026-12-13, after reading Antigravity's FAQ: the orchestrator gives a task to `agy -p` or `claude -p`, whichever it picks, with the model and effort it picks, in place of a tool's own subagents. Checked the same day. The design at the end was open then, and the owner settled it on 2026-12-14, under [Settled on 2026-12-14: the launcher crosses tools](#settled-on-2026-12-14-the-launcher-crosses-tools).

- **Allowed.**
  - Antigravity's FAQ says it in so many words: "running the unmodified Antigravity CLI in headless mode (`agy -p`)—including calling it as a tool or subagent from another harness—is permitted". It rules out using the harness "as a raw model proxy for an external agent loop", and sharing or reselling an account ([FAQ](https://antigravity.google/docs/faq/)). A whole task handed to `agy -p` is the first case.
  - Claude Code's docs have no line on another harness. They say nothing prevents "an end user from signing in to the unmodified Claude Code binary with their own Claude subscription", and they rule out a product that offers the claude.ai sign-in or routes its users' requests through a plan ([legal and compliance](https://code.claude.com/docs/en/legal-and-compliance)). `claude setup-token` makes a token "for CI and scripts" from a subscription ([CLI reference](https://code.claude.com/docs/en/cli-reference)). The owner running `claude -p` on their own machine, from a script or from `agy`, reads as the first case. That is a reading, not a quote.
- **Flags,** from each one's `--help`, `claude` 2.1 and `agy` 1.5.30. Both take `-p`, `--model`, `--effort`, `--agent` and `--output-format json`. `claude` goes on with `--resume <session id>`, and `agy` with `--conversation <id>`. `agy` also takes `--add-dir`, `--sandbox` and `--settings`. `agy models` lists Gemini 4 Neon, Carbon and Hydrogen, each with its effort in the name, and Claude Opus 5.5 and Sonnet 5.5, which `agy usage` counts on a quota of their own.
- **Probes,** five expected results written first, in a throwaway repo with a git worktree per task: four passed, and one in half.
  - From a Claude Code session, `agy -p --model gemini-4-hydrogen-low --mode auto`, run in its task's worktree, added a function and its test, ran `bun test` and committed the two files, in 11 seconds. Its transcript shows the model that was asked for.
  - Its JSON gives `status`, `response`, `conversation_id` and the tokens. The half that failed: it names no model, and gives no cost.
  - `claude -p --model sonnet --effort low --permission-mode auto` did the same task in its own worktree, in 19 seconds for $0.18.
  - Its JSON gives `result`, `session_id`, `total_cost_usd` and the tokens of each model.
  - From an Antigravity session in `auto` mode, `run_command` ran `claude -p` and then `agy -p`, each with `BypassSandbox`, which `auto` mode let through, and read each one's JSON. `run_command` takes how long to wait before the command goes on in the background, and a timeout for its notification.
- **Not shown by the probes:**
  - The repo was under `/tmp`, which Antigravity's sandbox mounts, so the task's commit needed no way out. Tried under the home folder later the same day, under [A second look, from Gemini](#a-second-look-from-gemini).
  - From Claude Code, both launches ran outside its sandbox: each CLI needs the network and its own sign-in and session files.
  - A run long enough to go to the background in Antigravity, and a follow-up to a finished run.
- **What it changes:**
  - The orchestrator makes each task's worktree, as `worktree.ts` does for the change's, where a tool's own subagents got one from the tool.
  - A finished run's JSON takes the place of a subagent's notification, and a follow-up goes through `--resume` or `--conversation`.
  - A launched run can't ask anything, so it runs in `auto` mode, under its own tool's permissions and sandbox, not the orchestrator's. The owner doesn't see it in the orchestrator's window.
  - It takes the place of the decision that every Antigravity subagent inherits the session's model, under "Steps 3 and 4": `agy -p --model` takes any model.
  - Each run's JSON has its tokens, so the usage table left out of Antigravity's first version comes with the launcher.
- **Open on 2026-12-13,** each with Claude's recommendation, and settled the next day, below:
  1. **Where the launcher is used.** Recommended: for every task in Antigravity, and in Claude Code for the tasks it gives to `agy`. Claude Code keeps its own subagents for the tasks it gives to Claude: that path passed every trial of phases 5 to 8, the owner sees those subagents and they can ask. The other ways:
     - The launcher for every task in both tools, one path to keep, and a rewrite and a new trial of the path that works.
     - In Antigravity, swarm workers for its own tasks and the launcher only to reach Claude, from the second look below. Recommended as a second step, not the first: every design needs the launcher to cross tools, the launcher's path can be tried whole from `agy -p`, and what swarm adds, workers the owner sees and can answer, shows only with the owner at an interactive session.
  2. **What a task's `model` and `effort` tags mean.** Recommended: they stay as they are, the planner's guess at how much the task needs, in Claude's names, and the schema doesn't change. The orchestrator picks the tool, the model and the effort when it launches, and shows them with the waves, as it shows its picks today. A table in the skill says which of `agy`'s models stands for which tag. The other ways: a `tool` tag in the spec, or new tags that name no tool's models, which change the schema and every change written with it.
  3. **Which tool a task goes to.** Recommended: the orchestrator's own, unless the owner says otherwise when they OK the waves, such as the docs tasks to Gemini. Nothing chooses by quota in the first version.

### A second look, from Gemini

The owner asked Gemini, in `agy`, about the proposal and the three recommendations, and passed its answer on on 2026-12-13. It agreed with the three, with two notes and one more way. Each was checked the same day, with six expected results written first: five passed, and the sixth didn't come up.

- **The launcher is a script,** as meant: a Bun script in the skill, not shell commands the orchestrator writes each time. From Gemini's note, it also keeps each run's output in a log the owner can follow, tells a run that ended with no answer from one that finished, and prints one summary in the same shape for both tools.
- **A commit from a task worktree under the home folder,** the case the first probes left out. Two runs of `agy -p --mode auto` on Gemini 4 Hydrogen (Low), in a throwaway repo under the home folder, with the task's worktree in the repo's `.claude/worktrees/`:
  - As it is, the commit failed inside the sandbox, `fatal: not a git repository`, since the main checkout's `.git` isn't mounted. The model ran it again with `BypassSandbox`, `auto` mode let it through, and the run ended with `SUCCESS` in 23 seconds.
  - It didn't stop without an answer, which was the worry. The run that did, in the trial of steps 1 and 2, had asked for a `read_file` that needs approval. No run stopped here, so telling a stopped run from its JSON is the result that didn't come up.
  - With `--add-dir <main checkout>/.git`, the commit worked inside the sandbox at the first try, in 12 seconds. The launcher passes it.
- **Antigravity's own way to a model per task is swarm,** which the first look missed.
  - `invoke_subagent` and a custom agent's `model` take only a tier: `inherit`, `flash_lite`, `flash` or `pro` ([build plugins](https://antigravity.google/docs/build-plugins/)).
  - A swarm worker takes any model in the model picker and can have a working copy of its own. Workers report on one board they all read, the coordinator usually adds a verifier and a monitor, and the CLI lists each worker and its pending approvals ([swarm](https://antigravity.google/docs/swarm/)).
  - Probed in `agy -p`, with no `/swarm` typed: asked in a prompt, as a skill would ask, the model called `swarm` once, with `action: add`, `model: gemini-4-hydrogen-low` and `workspace: branch`, and added no other worker.
  - The session was started in the change's worktree, and the worker's branch started at the change's last commit, not at the main checkout's. Its working copy was under `~/.gemini/antigravity-cli/worktrees/`, and its branch in the repo, where `merge.ts` can merge it.
  - The worker's own transcript shows the model that was asked for. Its commit needed no way out of the sandbox, with the main checkout's `.git` added to the session.
  - So Antigravity can give its own tasks to swarm workers, each on its model, when the session starts in the change's worktree: it has no tool to move there, as Claude Code's `EnterWorktree` does. A review stays off the board, with `invoke_subagent` or the launcher, since the reviewer mustn't read the implementer's reasoning.
  - Not shown: a worker that stops to ask, which only an interactive session shows; removing a worker, which deletes its working copy; and a worker's tokens, which no JSON reports.
- **The other two ways it listed** stay out: starting the session in the change's worktree to use `invoke_subagent` alone, which still gives only tiers, and moving the whole loop into a script, which drops the orchestrator's judgment between waves.

### Settled on 2026-12-14: the launcher crosses tools

The owner settled the design on 2026-12-14, after the second look. Build the launcher as an add-on, for when they choose to orchestrate across the two tools' models: Antigravity giving tasks to Claude's models with `claude -p`, or Claude Code giving tasks to Gemini with `agy -p`. And leave swarm laid out in writing: they build that path themselves, with `agy`, which can try it.

- **The three open items,** as that settles them:
  1. **Where the launcher is used:** only to cross tools. Claude Code keeps its own subagents for Claude's tasks. Antigravity's own tasks go to swarm workers, under [Swarm, laid out for the owner and `agy`](#swarm-laid-out-for-the-owner-and-agy).
  2. **The tags** stay as they are, with no `tool` tag and no change to the schema. This one is Claude's reading: the owner's message doesn't name the tags, and on 2026-12-13 they had said it was fine for the model to stop living in the spec.
  3. **Which tool a task goes to:** the orchestrator's own, unless the owner sends it to the other one.
- **Built now:** the launcher, and its use from Claude Code's `/nen:orchestrate`, in plugin `0.17.0`, below. The port of `/nen:orchestrate` to Antigravity, where the launcher reaches Claude's models, is the owner's, with swarm.

### Plugin 0.17.0: the launcher

[skills/orchestrate/launch.ts](../../skills/orchestrate/launch.ts), a Bun script with no dependencies, run from the change's worktree and outside the sandbox. It gives one task to a tool's command line and waits for it.

- **`run`** reads the task's brief from standard input, adds the task's worktree and runs the tool there.
  - The worktree is `.claude/worktrees/<change>-task-<id>` of the main checkout, on a new branch of the same name that starts at the change worktree's `HEAD` and tracks nothing, with the ignored files `.worktreeinclude` lists. It's the step `worktree.ts add` did, now a function both scripts call.
  - Claude Code runs as `claude -p <brief> --permission-mode auto --output-format stream-json --verbose`, and Antigravity as `agy -p <brief> --mode auto --add-dir <the main checkout's .git> --output-format stream-json`, each with `--model` and `--effort` when the orchestrator gives them. `claude -p` refuses `stream-json` without `--verbose`, seen with `claude` 2.1.
  - The tool gets no standard input: with one that isn't a terminal, `claude -p` waits three seconds for it, seen in a run.
  - It stops a run after 30 minutes, or `--minutes`.
- **What counts as finished.**
  - Claude Code: exit 0 and a result whose `subtype` is `success` and whose `is_error` isn't true. The tool calls nobody could approve, the result's `permission_denials`, are listed either way.
  - Antigravity: exit 0, a result with `status: SUCCESS`, and an answer that isn't blank. Its docs say a run that fails to produce a response exits non-zero, with the reason in `status` and `error` ([headless](https://antigravity.google/docs/cli/headless/)); the run that stopped without an answer in the trial of steps 1 and 2 is why a blank answer counts as stopped.
  - Anything else is stopped, with why: the result's own reason, or that it ended without a result, and the last lines the tool wrote to its error output.
  - Exit 0 is finished, 1 is stopped or out of time, and 2 means nothing was launched.
- **`send`** reads a message from standard input and gives it to the task's last run as the next turn of its conversation, `--resume <session>` in Claude Code and `--conversation <id>` in Antigravity, in the same worktree, on the same model and effort unless others are given. It takes the place of `SendMessage`.
- **`report`** prints a Markdown table of the change's runs, for the pull request's body: `usage.ts` reads only the orchestrating session's transcripts.
- **Logs.** `~/.cache/nen/launch/<repo>/<change>/`, under `$XDG_CACHE_HOME` when it's set: each run's events as they arrive, in `<task>.<run>.ndjson`, which the owner can follow with `tail -f`; the tool's error output next to it; and one line per run in `runs.jsonl`, which `send` and `report` read.
- **Tokens and cost.** Each tool's result counts its whole conversation. Claude Code's docs say a call that resumes a session "also counts the session's earlier spend" ([cost tracking](https://code.claude.com/docs/en/agent-sdk/cost-tracking#accumulate-costs-across-multiple-calls)), and `agy`'s result did the same in a run. So the script keeps each conversation's total and gives a later run what it added. Claude's tokens come from `modelUsage`, which counts the run's own subagents, where `usage` is the main loop only ([TypeScript reference](https://code.claude.com/docs/en/agent-sdk/typescript)). `agy` reports no cache writes, no cost and no model.
- **What it refuses,** before it launches anything: the main checkout, since a task starts from the change; a change worktree on a detached `HEAD`; a tool that isn't among the machine's tools, the choice `apply.ts --tools` saved, or isn't installed; an empty brief; and a task whose worktree or branch already exists, with the commands that remove them.
- **In the skill,** written with `skill-creator`'s guide:
  - [other-tool.md](../../skills/orchestrate/other-tool.md), a reference file the orchestrator reads only when the owner sends a task to the other tool: when, how to launch, what each exit means, and what goes in the pull request.
  - `SKILL.md` gets one paragraph that points to it, a sentence in the plan step, and the script in `allowed-tools`. Its description doesn't change, so its trigger evals don't run again.
  - The task guide no longer names Claude Code: it reads "the project's instructions, `AGENTS.md` or `CLAUDE.md`", since a task now runs in either tool.
- **Taken without the owner, for review,** each with the other way:
  1. **Only when the owner asks.** The orchestrator never picks the other tool itself. The other way: let it choose by quota or by kind of task, which the owner left out of the first version.
  2. **The pick stays out of `tasks.md`.** The tags take only Claude's names, so a task's tool and model there aren't written into them, and after a resume the owner says again where the tasks not launched yet go. The other way: a `tool` tag, which changes the schema.
  3. **The skill allows the script,** in `allowed-tools`, so a launch doesn't prompt once the owner has sent a task there. The other way: leave it out, and approve each launch.
  4. **`auto` mode for the launched run,** in both tools: nobody is there to approve a call, and without it a run stops at the first one. It runs under that tool's own permissions and sandbox, and Claude Code's deny rules and Antigravity's hook still apply there.
  5. **The names:** `launch.ts`, `other-tool.md`, the branch and worktree `<change>-task-<id>`, and the logs' folder.
  6. **30 minutes** before a run is stopped, with `--minutes` to change it.
  7. **A refusal,** not a warning, for a tool outside the machine's choice.
  8. **The brief on standard input,** not in a file, so nothing of it is left in the repo.
  9. **Plugin `0.17.0`,** a minor: nothing the owner types changes unless they ask for the other tool.
- **Left out:**
  - A review in the other tool. It stays in the orchestrator's own, with `nen:task-reviewer`.
  - `/nen:orchestrate` in Antigravity, so `--tool claude` has no orchestrator to call it yet. It was tried by hand, below.
  - A launcher that is killed leaves no line in `runs.jsonl`. The task's worktree stays, `run` refuses it and says how to remove it, and the run's conversation is in its log.
- **Tests:** 28 in [scripts/launch.test.ts](../../scripts/launch.test.ts), with a fake `claude` and `agy` on the `PATH`. 514 across `scripts/`.
- **Validators,** on a clean copy of the commit: `claude plugin validate` passes with the two findings it had, and `agy plugin validate` with three warnings, the skipped `orchestrate` and the two bodies over 24,000 bytes.
- **Tried by hand** on 2026-12-14, in a throwaway repo, before the trial: `run` and then `send` in each tool, four runs, each of which committed in its task's worktree. On Gemini 4 Hydrogen (Low), 15 and 12 seconds. On Claude Sonnet 5.5 at `low`, 33 seconds for $0.19, and 14 seconds for $0.01 more. An `agy` run also read the task guide from the plugin's folder, outside its workspace, with no prompt.

### The launcher's trial

On 2026-12-14, with ten expected results written before the run. A throwaway repo in the session's scratch folder, with a local bare `origin`: a small library with a change of four tasks on `tdd-orchestrated`, two `tdd` tasks that can run together, a `docs` task and the final verification. `claude -p --plugin-dir <the work branch> --permission-mode auto` ran `/nen:orchestrate` with the plan approved in advance, and with tasks 1.2 and 2.1 sent to Gemini on `gemini-4-hydrogen-low`.

- **9 of 10,** and the tenth didn't come up:
  1. The orchestrator read `other-tool.md`, from the work branch, before its first launch.
  2. It named the tool next to the model for both tasks, in its notes and in the body's table.
  3. Both went through `launch.ts run --tool agy --model gemini-4-hydrogen-low`, with the brief in a quoted heredoc, in the background and outside the sandbox. Neither went to the Agent tool.
  4. Task 1.1 went to a subagent of Claude Code's, on `sonnet` at `low`, with `isolation: "worktree"`, at the same time as task 1.2.
  5. Each launched task's branch started at the change's latest commit, and task 1.2's first commit was its test commit.
  6. `merge.ts prove` proved task 1.2's red on the launched branch, `Cannot find module`, and `merge.ts merge` merged both.
  7. `merge.ts done` removed both launched worktrees and branches, task 1.2's in the same call as the subagent's.
  8. `launch.ts report` ran next to `usage.ts`, and both tables are in the body it wrote.
  9. All four tasks ended marked done, `scripts/check.sh` passed, the change was archived and its branch pushed.
  10. No run stopped and no proof sent a task back, so `send` from the orchestrator didn't come up. It ran by hand, above.
- **Gemini's two runs** took 34 and 17 seconds. Its brief carried the task guide's full path, and its report came back in the guide's form.
- **Cost:** $3.96 in 26 turns. $3.82 of it was the orchestrator, on Claude Fable 5.2: the run set no model, so it took the machine's. Task 1.1's subagent cost $0.14. With the runs by hand, Gemini's weekly quota went from 85% left to 84%.
- **Changed after it:** `other-tool.md` says to run `agy models` outside the sandbox, where the orchestrator's first try failed.
- **Not shown:** a launched run that stops, and its `send`, from the orchestrator; a review of a launched task; a resume; and a repo under the home folder, which the probes of 2026-12-13 covered with the same flags.

### Swarm, laid out for the owner and `agy`

The port of `/nen:orchestrate` to Antigravity, for the owner to build in an Antigravity session: swarm shows what it adds, workers the owner sees and can answer, only with someone at the window. Nothing of it is built. Antigravity doesn't read this repo's `CLAUDE.md`, so point the session at it, at [the handoff](../handoff.md) and at this section.

- **Done when** `/nen:orchestrate` applies a change in Antigravity: one `SKILL.md` for both tools, with `claude-code.md` and `antigravity.md` for what differs, as the kit has, and the placeholder in `antigravity/skills/orchestrate/` gone.
- **Settled already:**
  - Antigravity's own tasks go to swarm workers, each on the model the orchestrator picks from `agy models`, with a working copy of its own, `workspace: branch`.
  - A task the owner sends to Claude's models goes through `launch.ts run --tool claude`, the way [other-tool.md](../../skills/orchestrate/other-tool.md) says. The script is the same from both tools.
  - A review stays off the board, with `invoke_subagent` or the launcher: a worker reads the board, and the reviewer mustn't read the implementer's reasoning.
  - A task's `model` and `effort` tags stay in Claude's names, read as how much the task needs.
  - `plan.ts`, `merge.ts`, `worktree.ts`, the task guide and the schema carry over. `merge.ts` takes any branch name, and its `done` finds a branch's worktree through `git worktree list`, wherever it is.
  - No usage table in the first version, from [Steps 3 and 4](#steps-3-and-4). `launch.ts report` covers the runs given to Claude.
- **Shown by the probes,** under [A second look, from Gemini](#a-second-look-from-gemini):
  - Asked in a prompt, with no `/swarm` typed, the model calls `swarm` with `action: add`, a `name`, a `model`, `workspace: branch` and a `brief`, and reads the board with `read_board`.
  - The worker's branch, `swarm-<name>-<id>-<the session's branch>`, starts at the session's `HEAD`, so the session has to start in the change's worktree.
  - Its working copy is under `~/.gemini/antigravity-cli/worktrees/<conversation id>/`, and its branch in the repo.
  - With the main checkout's `.git` added to the session, `agy --add-dir <main checkout>/.git`, a worker's commit needs no way out of the sandbox.
- **What the port has to settle,** each to try with the owner at the window:
  1. **Where the session starts.** Antigravity has no tool to move into the change's worktree. Either the owner starts `agy` there, after `worktree.ts add` from the main checkout, or the skill's first step adds the worktree and asks the owner to start again in it. The steps that run from the main checkout, such as OpenSpec's status and `scripts/dev/up.sh`, then name it in the command.
  2. **A worker that stops to ask.** The CLI lists each worker and its pending approvals ([swarm](https://antigravity.google/docs/swarm/)). How the orchestrator learns of it, from the board or from the owner, and how it goes on.
  3. **Sending a task back,** after a proof that stops or a review's findings: a message to the same worker, or a new worker on the same branch.
  4. **Removing a worker,** which deletes its working copy ([swarm](https://antigravity.google/docs/swarm/)), while `merge.ts done` removes a task's worktree and branch itself: which goes first, and whether one breaks the other.
  5. **The verifier and the monitor** the coordinator usually adds. The probe's prompt asked for one worker and got one. Whether a skill keeps them out every time matters: they spend tokens, and the skill has its own proof and review.
  6. **How many workers run at once,** against the skill's cap and the machine's memory.
  7. **The skill's size.** `SKILL.md`'s body is 25,012 bytes with `0.17.0`, as `agy plugin validate` counts it, and Antigravity puts the first 24,000 of a preloaded skill in the prompt ([skills](https://antigravity.google/docs/skills/)). With `humanizador` the model read the rest of the file itself, but the split below should bring it under.
  8. **`${CLAUDE_SKILL_DIR}`,** which Antigravity doesn't fill in: `antigravity.md` says what it stands for, as the kit's does.
  9. **The two agents,** `task-reviewer` and `doc-writer`, in Antigravity's format at `agents/`, where a model is a tier.
  10. **The sandbox.** `worktree.ts add`, `merge.ts done` and `launch.ts` write to the main checkout's `.git` or outside the workspace, so they run with `BypassSandbox`, as the kit's script does. `auto` mode let those through in the probes.
  11. **What stands in for Claude Code's tools:** `EnterWorktree`, in item 1; the Agent tool, the swarm; `SendMessage`, in item 3; `usage.ts`, left out; and `allowed-tools`, which Antigravity doesn't read, so it asks before each script, as [Steps 3 and 4](#steps-3-and-4) left it.
- **A suggested order:**
  1. Split `SKILL.md`: what both tools share stays, and what names Claude Code's tools moves to `claude-code.md`. Claude Code's path must not change, so its trial runs again.
  2. Write `antigravity.md` from the eleven items, and the two agents.
  3. The trial, with its expected results written first: a throwaway repo under the home folder, an interactive `agy` session started in the change's worktree, two tasks at once on different Gemini models, one task sent to Claude through the launcher, and one through review.
  4. Remove the placeholder, bump the plugin, and record it here.

### Plugin 0.19.0: `/nen:orchestrate` in Antigravity

Built on 2026-12-14 in an `agy` session. The owner approved running the probes for item 1, then left the session to settle the eleven items and open the pull request ("the decisions are made, leave the PR ready"). Every choice made without the owner is listed under **Taken without the owner, for review** below.

- **Probes** (run on 2026-12-14 in a throwaway repo under `$HOME` with a local bare `origin` and a change worktree `.claude/worktrees/demo` on `change/demo`, on `gemini-4-hydrogen-low` in `auto` mode, cleaned up afterwards):
  - **Probe 1A (worktree without `--add-dir`):** Antigravity stopped at the worktree's `.git` file and loaded only the worktree's `AGENTS.md` and `.claude/rules/` (not `main`'s). Both the coordinator's `git status` and the swarm worker's `git commit` failed inside the sandbox (`fatal: not a git repository: .../.git/worktrees/...`) and succeeded with `BypassSandbox: true`. The worker got one clean worktree and branch (`swarm-w1a-...`) starting at `change/demo`.
  - **Probe 1B (worktree with `--add-dir <main>/.git`, follow-up, and kill order):**
    - `git status` and the worker's `git commit` succeeded inside the sandbox without `BypassSandbox`, *but* passing `--add-dir <main>/.git` caused `swarm` (`workspace: "branch"`) to create a second worktree and branch (`swarm-<name>-<id>--git`) per worker.
    - Posting `@<worker>` via `post_message` woke the sleeping worker in the same worktree and branch; it committed a second change on top and posted back to `@coordinator`.
    - Running `git worktree remove` *before* `swarm` (`action: "kill"`) failed with `Device or resource busy` and left the branch behind. Calling `swarm` (`action: "kill"`) *first* removed both the worker's worktree(s) and its branch(es) cleanly.
  - **Probe 1C (main checkout with `--add-dir <change worktree>`):** `swarm` (`workspace: "branch"`) still branched from `main`, not `change/demo`, confirming the orchestrating session must start inside the change worktree.
  - **Probe 2 (status, review, merged kill, and `doc-writer`):**
    - A worker that posted a question to `@coordinator` entered `state: "waiting"` in `swarm` (`action: "status"`); posting `@<worker> ...` woke it to finish and commit.
    - Antigravity exposed the plugin's custom agents under their bare frontmatter names — `task-reviewer` and `doc-writer`, with **no `nen:` prefix** — in `invoke_subagent`.
    - `invoke_subagent` with `TypeName: "task-reviewer"` reviewed the worker's branch off the board (`git diff change/demo...<branch>` with `BypassSandbox: true`) and returned `No findings.`.
    - Merging the worker's branch into `change/demo` and *then* calling `swarm` (`action: "kill"`) cleanly deleted both the worktree and the merged branch.
    - `invoke_subagent` with `TypeName: "doc-writer"` and `Workspace: "inherit"` edited only the allowed doc in the change worktree and committed it cleanly.
  - **Plain shell checks from the change worktree:** `worktree.ts base --json` found `main` automatically; `openspec status --change demo --json` worked from both the worktree (once committed there) and `main`.

- **The eleven items, settled:**
  1. **Where the session starts:** the orchestrating `agy` session runs inside `.claude/worktrees/<change>`, started plainly (`cd <change worktree> && agy`, without `--add-dir <main>/.git` so workers don't get a duplicate `...-git` worktree/branch). If the owner invokes `/nen:orchestrate` from the main checkout, step 1 runs the preflight, `worktree.ts add`, copies/commits uncommitted change artifacts, installs dependencies, and asks the owner to start `agy` in the change worktree to continue. When already in the change worktree, `worktree.ts base` checks the main checkout automatically, `openspec` runs from the worktree (or `<main>` if uncommitted), and `scripts/dev/clean.sh` and `up.sh` run with `(cd <main> && ...)`.
  2. **A worker that stops to ask:** questions/blockers arrive on the board via `@coordinator` (`read_board` / `post_message`), and `swarm` (`action: "status"`) reports each member's state (`working`, `waiting`, `stopped`, `killed`). For tool approvals in an interactive session, the CLI notifies the owner (`/agents`, `Alt+J`, `Ctrl+K`; [swarm](https://antigravity.google/docs/swarm/)).
  3. **Sending a task back:** `post_message` (`@<worker>`) wakes a live worker in its same worktree and branch; if it was already killed or from an earlier session on resume, add a new worker (`workspace: "branch"`) whose brief starts with `git reset --hard <task branch>`. Launched Claude tasks use `launch.ts send`.
  4. **Removing a worker:** for a swarm worker, NEVER kill before `merge.ts prove`, review, `merge.ts merge`, and `after-task` finish. Once merged, call `swarm` (`action: "kill"`) *first* (deletes both worktree and branch cleanly), then run `merge.ts done --task <id>` *without* `--branch` (passing `--branch` only for `launch.ts` tasks, leftover resume worktrees, or if `git branch` still lists the branch).
  5. **Verifier and monitor:** never add `@verifier` or `@monitor` workers (`antigravity.md` says so explicitly; all probes and the trial honored it). `merge.ts prove` and `task-reviewer` fill that role.
  6. **Concurrency cap:** same default of 3 (or the second argument / owner's cap), checked against `free -h`. Active swarm workers and `launch.ts` runs both count toward the cap.
  7. **The skill's size:** splitting Claude Code-specific instructions into [claude-code.md](../../skills/orchestrate/claude-code.md) brought [SKILL.md](../../skills/orchestrate/SKILL.md)'s body from 25,014 bytes down to 22,435 bytes — under Antigravity's 24,000-byte preloaded-skill limit, with zero truncation warnings from `agy plugin validate`. A new test in [scripts/apply.test.ts](../../scripts/apply.test.ts) guards that limit.
  8. **`${CLAUDE_SKILL_DIR}` and `$ARGUMENTS`:** [antigravity.md](../../skills/orchestrate/antigravity.md) explains both (same pattern as the kit's) and requires the full disk path to `task-guide.md` in every task brief.
  9. **The two agents:** [agents/task-reviewer.md](../../agents/task-reviewer.md) (`model: inherit`, `tools: [read_file, run_command, send_message]`) and [agents/doc-writer.md](../../agents/doc-writer.md) (`model: flash`, `tools: [read_file, edit_file, write_file, run_command, send_message]`), both with `mainAgent: false`, `subagent: true`, `commandExecutionPolicy: auto`. Invoked via `invoke_subagent` with bare `TypeName` (`task-reviewer`, `doc-writer`, no `nen:` prefix), off the swarm board. A new test in [scripts/apply.test.ts](../../scripts/apply.test.ts) verifies they mirror `agents/claude/` and list only documented Antigravity tools.
  10. **The sandbox:** `worktree.ts`, `merge.ts`, `launch.ts`, git commands in a worktree, `openspec`, `agy models`, and `gh` run with `BypassSandbox: true`. Swarm workers' briefs include a line telling them to run `git` with `BypassSandbox: true`.
  11. **Tool mapping:** `EnterWorktree`/`ExitWorktree` → item 1; `Agent` (tasks) → `swarm` (`workspace: "branch"`, model from `agy models`) or `launch.ts` (`--tool claude`); `Agent` (review/`doc-writer`) → `invoke_subagent`; `SendMessage` → `post_message` (`@<worker>`) or `launch.ts send`; `usage.ts` → skipped (with `launch.ts report` for Claude runs); `allowed-tools` → ignored by Antigravity.

- **Built:**
  - Split [skills/orchestrate/SKILL.md](../../skills/orchestrate/SKILL.md) (frontmatter and `description` unchanged, body 22,435 bytes) with [skills/orchestrate/claude-code.md](../../skills/orchestrate/claude-code.md) and [skills/orchestrate/antigravity.md](../../skills/orchestrate/antigravity.md).
  - Added [agents/task-reviewer.md](../../agents/task-reviewer.md) and [agents/doc-writer.md](../../agents/doc-writer.md) at the repo root (Claude Code ignores them because `.claude-plugin/plugin.json` lists `./agents/claude/...` explicitly).
  - Removed `antigravity/skills/orchestrate/SKILL.md` and the `"skills": "antigravity/skills"` key from [.antigravity-plugin/plugin.json](../../.antigravity-plugin/plugin.json), removed the "not ported yet" bullet from [skills/kit/antigravity.md](../../skills/kit/antigravity.md), updated [README.md](../../README.md), added two repo invariant tests in [scripts/apply.test.ts](../../scripts/apply.test.ts), and bumped both manifests to `0.19.0`.
  - **Tests and validators:** 518 tests pass across 13 files in `scripts/`. `agy plugin validate` passes with 1 warning (only `humanizador`'s body size): `skills 3 · agents 2 · rules 0 · hooks 1 · mcpServers 1`. `claude plugin validate` passes with the exact same 3 skills, 2 agents, and 2 expected findings (`CLAUDE.md`, `LICENSE`).

- **Trials** (on 2026-12-14, expected results written in the session's scratch folder before running, throwaway repos under `$HOME` deleted afterwards):
  - **Trial 1 — Antigravity** (`~/nen-trial-agy`, `agy -p` on `gemini-4-carbon-medium` in `auto` mode, started in `.claude/worktrees/add-math`, worktree plugin copied to gitignored `.agents/plugins/nentrial`): **9 of 12 passed, 1 partial, 2 not reached** (headless approval stop at step 90):
    1. Read `antigravity.md` and `other-tool.md` from `nentrial` as its first step.
    2. Ran `worktree.ts base`, `openspec status`, `plan.ts check`, and baseline `scripts/check.sh` cleanly from the change worktree.
    3. Launched Task 1.1 (`gemini-4-hydrogen-low`) and Task 1.2 (`gemini-4-carbon-medium`) in parallel as swarm workers (`workspace: branch`), with no `@verifier` and no `@monitor`.
    4. Both workers' transcripts confirmed the exact requested models.
    5. Both workers committed test-first on branches from `change/add-math`.
    6. `merge.ts prove` proved red on both 1.1 and 1.2.
    7. Review of 1.2 passed on retry: the first `task-reviewer` subagent (`inherit`) stalled after running its read/git tool calls; when killed and relaunched on `pro`, `task-reviewer` ran off the board via `invoke_subagent` and returned `No findings.`.
    8. `merge.ts merge`, `swarm` (`action: "kill"`), and `merge.ts done --task <id>` merged and cleaned up both swarm workers with zero orphan worktrees or branches.
    9. Wave 1 closed with `bun test --changed=6ec1a59`.
    10. Partial: Task 2.1 ran via `launch.ts run --tool claude --model sonnet --effort low`, committed `README.md`, and merged into `change/add-math` (`9521b64`). Then `merge.ts done --task 2.1 --branch add-math-task-2.1` requested approval under `auto` mode, which headless `agy -p` denies automatically (ending the run before items 11–12; running `scripts/check.sh` manually passed 3/3 tests).
    - **Found in Trial 1 and added to `antigravity.md`:**
      - Antigravity's hardcoded system protection boundary denied `read_file` on `~/.gemini/config/skills/openspec-verify-change/SKILL.md` and `openspec-archive-change/SKILL.md` because they symlink into `~/.agents/skills/`. `antigravity.md` now notes to run `openspec validate`/`archive` directly or ask the owner to invoke `/openspec-verify-change` and `/openspec-archive-change` as slash commands when `read_file` is blocked.
      - Added a note under Review to kill and relaunch a stalled `task-reviewer` subagent once.
  - **Trial 2 — Claude Code regression** (`~/nen-trial-claude`, `claude -p --plugin-dir <worktree> --permission-mode auto --model sonnet`, with installed `nen@nen-harness` disabled in `.claude/settings.local.json`): **8 of 8 passed**, in 6 minutes for $1.48, 0 permission denials:
    - Read `claude-code.md` from the worktree plugin, checked `worktree.ts baseref`, entered `.claude/worktrees/add-str` with `EnterWorktree`, launched Tasks 1.1 (`sonnet`/`low`) and 1.2 (`sonnet`/`high`) in parallel via `Agent` (`isolation: "worktree"`), proved red on both, reviewed 1.2 with `nen:task-reviewer`, merged and cleaned up both via `merge.ts`, ran `bun test --changed` and `scripts/check.sh` (3/3 pass), ran `usage.ts` and printed the table, ran `openspec-verify-change` and `openspec-archive-change`, pushed `change/add-str` to local `origin`, and exited cleanly with `ExitWorktree`.

- **Taken without the owner, for review:**
  1. **Start `agy` in the change worktree without `--add-dir <main>/.git`**, running git commands with `BypassSandbox: true` instead. The alternative: require `agy --add-dir <main>/.git`, which keeps commits inside the sandbox but makes `swarm` create a second `...-git` worktree and branch per worker.
  2. **Model mapping table in `antigravity.md`** mapping Claude's task tags to `gemini-4-hydrogen-*`, `gemini-4-carbon-*`, and `gemini-4-neon-*` (with `gemini-4-neon-xhigh` requiring explicit OK). The alternative: ask the owner to name every Gemini model explicitly at step 2.
  3. **`doc-writer` defaults to `model: flash` and `task-reviewer` to `model: inherit`** (with `antigravity.md` recommending `pro` for risky/high-effort reviews), both with `mainAgent: false` and `commandExecutionPolicy: auto`. The alternative: `model: inherit` for both, or `commandExecutionPolicy: sandbox` (which fails git in a worktree without `--add-dir`).
  4. **Kill swarm workers before `merge.ts done --task <id>` (without `--branch`)**, since `git worktree remove` before `swarm kill` fails with `Device or resource busy`.
  5. **OpenSpec verify/archive fallback in `antigravity.md`** when `read_file` is blocked on `~/.agents/skills/` symlinks.
  6. **Plugin `0.19.0`**, a minor bump (new Antigravity port of `/nen:orchestrate` and two Antigravity agents; Claude Code's commands unchanged).

- **Left for the owner at an interactive session:**
  - Confirming interactive swarm worker approvals (`Alt+J`, `Ctrl+K`, `/agents`) and interactive approval of `merge.ts done --branch` on a `launch.ts` task.
  - After merging the PR: `agy plugin install https://github.com/Krud3/nen-harness` and `claude plugin update nen@nen-harness`.

### Plugin 0.20.0: Antigravity token usage in `usage.ts`

Asked by the owner on 2026-12-14 right after PR #60 merged: Antigravity's `/nen:orchestrate` should report token spend in the pull request body the same way Claude Code does.

- **How it reads Antigravity transcripts:** [skills/orchestrate/usage.ts](../../skills/orchestrate/usage.ts) takes `--tool agy --session <conversation IDs>` (default `--tool claude`, so Claude Code's calls don't change) and `--brain <dir>` (default `~/.gemini/antigravity-cli/brain`).
  - Reads `<brain>/<id>/.system_generated/logs/transcript_full.jsonl` (falling back to `transcript.jsonl`), summing every `PLANNER_RESPONSE` step's `input_tokens`, `cache_read_tokens` and `output_tokens` (`output_tokens` already includes `thinking_tokens`, verified against `agy -p`'s JSON `usage.total_tokens`).
  - Follows child conversations recursively: swarm workers from `swarm` (`action: "add"`) `GENERIC` results (`status: "added"`, `conversation_id`, `name`), and subagents from `invoke_subagent` `Role` paired with `Created the following subagent:` (`conversationId`). Ignores `manage_subagents list` output, deduplicates repeated IDs, counts NUL-byte lost lines, and exits 2 with file and line if a `PLANNER_RESPONSE` lacks token fields.
  - Antigravity transcripts don't report cache writes, so `formatTable` omits the `Cache writes` column when every row has `cacheWrite: null` (leaving Claude Code's table unchanged).
- **Verified against Trial 1's real transcript:** Orchestrator's 28 requests summed to `140,147` input, `1,098,498` cache reads and `14,303` output — matching `agy -p`'s JSON summary to the exact token — plus `task-1-1` (`gemini-4-hydrogen-low`), `task-1-2` (`gemini-4-carbon-medium`), and both attempts of `Review task 1.2` (`gemini-4-carbon-medium`).
- **In the skill:** [antigravity.md](../../skills/orchestrate/antigravity.md) now instructs Antigravity to run `usage.ts --tool agy --session <Conversation ID>` with `BypassSandbox: true` right before opening the pull request and put its table in the body (with `launch.ts report` underneath if any task went to Claude). `SKILL.md` didn't change, so Claude Code's path wasn't touched.
- **Tests:** 7 new tests in [scripts/usage.test.ts](../../scripts/usage.test.ts) (19 total in `usage.test.ts`, 525 across `scripts/`). Bumped both manifests to `0.20.0`.

### Plugin 0.21.0: fixes from a review of the port

The owner asked Claude Code on 2026-12-14 to review pull requests #60 and #61, which `agy` built, and then to fix what the review found. They also asked for one thing the port didn't have: a task on Claude's models that spends Antigravity's quota, since `launch.ts` spends their Claude subscription.

- **What the review found:**
  - The split of `SKILL.md` is faithful: every line it took out is in `claude-code.md` or stayed in a form both tools read. Claude Code ignores the agents at the repo root, since the manifest's `agents` key replaces the scan of `agents/` ([manifest reference](https://code.claude.com/docs/en/plugins/manifest-reference)). The agents' fields match Antigravity's docs ([subagents](https://antigravity.google/docs/subagents/)), and every model in the mapping is in `agy models`.
  - Antigravity's flow has run only as far as step 3. Trial 1 stopped when `merge.ts done --branch` asked for an approval a headless run can't give. Never run there: step 4, from the scenarios without a test to the pull request and its CI, the start from the main checkout, and a resume.
  - The verify and archive fallback put `openspec validate` and `openspec archive` in the skills' place. `validate` checks the artifacts' form, not the code against them, and `openspec archive --help` says "When working with an AI agent, use the archive skill" (OpenSpec 2.3.0).
  - `usage.ts --tool agy` dropped a child with no transcript without a word, and gave a subagent the role of an earlier `invoke_subagent` call that had created none.
  - A swarm worker's worktree has none of the ignored files `.worktreeinclude` lists, found by the probes below.
- **Probes,** on 2026-12-14: five `agy -p` runs on `gemini-4-hydrogen-low` in `auto` mode, in throwaway repos in the session's scratch folder, with the expected results written first. `agy` 1.5.30.
  - The model states its own conversation id, and it's the name of the run's folder under `~/.gemini/antigravity-cli/brain/`. The orchestrator's row from `usage.ts` matched the run's own `usage` to the token.
  - A swarm worker added with `model: "claude-sonnet-5-5-low"` ran on that model, by `swarm`'s status and by its transcript, and committed on its branch.
  - A kill deleted that worker's worktree and its branch with a commit that was merged nowhere.
  - A worker's worktree is `~/.gemini/antigravity-cli/worktrees/<coordinator's conversation id>/swarm-<name>-<id>`, a plain git worktree: an ignored file that `.worktreeinclude` lists wasn't in it. `worktree.ts include <workspace>` copied it in, with no approval asked, and the worker then read it.
  - In a transcript, the result of a request's tool call is the row at the request's `step_index` plus the call's place. A failed `invoke_subagent` leaves a row with `status: "ERROR"` and no `Created the following subagent:`.
  - The model loads a skill with `read_file` on the path its skill list gives. For OpenSpec's, a link into `~/.agents/skills/`, it's refused: `Permission denied for read_file(<the real path>). Matches hardcoded system protection boundary rule.` `read_file` on that real path works. `readlink -f` inside the sandbox exits 1, since the sandbox doesn't show `~/.agents`.
  - A swarm outlives the run that started it: a second `agy -p` with `--conversation` posted to the worker, which answered, and killed it. In a headless run the coordinator's turn ends after it adds the workers, and only a worker's post wakes it.
- **Built:**
  - [usage.ts](../../skills/orchestrate/usage.ts) pairs each created subagent with its own call by position, and labels it by its conversation id when no call sits there. A child with no transcript is named in a line above the table, "No transcript for ...", in place of being dropped.
  - [worktree.ts](../../skills/orchestrate/worktree.ts) gets `include [<path>]`: it copies into a worktree another tool made the ignored files `.worktreeinclude` lists, from the main checkout, and leaves any file that's already there. `add` and `launch.ts` copy through the same function.
  - [antigravity.md](../../skills/orchestrate/antigravity.md): Claude's models as swarm workers, below; `worktree.ts include` right after each `swarm` add; a linked skill is read at its real path, with the owner's two slash commands as the way out, and no CLI command in a skill's place; a kill only after the merge, with its reason; a task whose worker was killed starts again from its brief, since its branch went with it; and links to the docs its facts come from.
  - [other-tool.md](../../skills/orchestrate/other-tool.md) names `claude -p` where it said Claude, and points to `antigravity.md` for the two ways.
  - A test in [scripts/apply.test.ts](../../scripts/apply.test.ts) holds each agent's two copies to the same instructions, apart from the lines only Antigravity needs, which it lists.
  - `SKILL.md`, `claude-code.md` and Claude Code's agents didn't change, so Claude Code's path is as its trial left it. 533 tests across `scripts/`.
- **Claude's models in Antigravity,** asked by the owner on 2026-12-14. `agy models` lists `claude-sonnet-5-5` and `claude-opus-5-5`, each at `low`, `medium` and `high`, and a swarm worker takes any model in that list. So a task for Claude has two ways:
  - A swarm worker on one of those models, on Antigravity's quota, on the board.
  - `launch.ts --tool claude`, on the owner's Claude subscription, through `claude -p`.
- **Taken without the owner, for review:**
  1. **"On Claude" with nothing more means the swarm worker,** and the launcher only when the owner names it, such as "with `claude -p`". The plan shows each such task's way and model, so their OK covers the account. The other way round: ask each time.
  2. **The tags still map to Gemini's models** when the owner says nothing, as `agy` chose in `0.19.0`.
  3. **The orchestrator runs `worktree.ts include`** right after it adds a worker, over a line in the worker's brief: an approval it might need then lands in the session the owner is in. The worker reads its brief and the artifacts first, so the files are there before its tests.
  4. **`include` never overwrites** a file the worktree already has.
  5. **A missing transcript is a line above the table,** not exit 2, which would cost the whole table for one worker.
  6. **A linked skill is read at its real path.** `read_file` allows that path on its own, and the owner installed those skills for this tool.
  7. **Plugin `0.21.0`,** a minor.
- **Open, for the owner:** OpenSpec's skills can't be loaded by the model anywhere in Antigravity, not only in `/nen:orchestrate`: `apply.ts` installs them with `openspec init`, which makes the links. Three ways: a line in a rule Antigravity loads, saying to read the real path; `apply.ts` replacing the links with copies, which `openspec update` then doesn't reach; or reporting it to OpenSpec and to Antigravity. Settled the same day, in plugin `0.21.1`, below.
- **Not tried, left for an interactive session or for `agy`:**
  - A whole run in Antigravity, from the main checkout to the pull request, with this version's notes: the copy after each add, a task on a Claude swarm worker, and verify and archive through the skills' real paths.
  - The approval `merge.ts done --branch` asks for on a launched task, and a resume in the middle of a change.
  - Why Trial 1's first `task-reviewer` stalled. Antigravity's docs name one cause of a subagent that hangs, a tool name it doesn't know ([subagents](https://antigravity.google/docs/subagents/)), and the agent's three are right.
  - A Gemini pick the owner changes is kept nowhere, so a resume asks again.

### Plugin 0.21.1: a rule for skills installed as links

The open item of `0.21.0`, settled by the owner on 2026-12-14. `agy`, asked by the owner, confirmed the fault in a session of its own and added a finding. Claude Code checked both before it recommended.

- **What was checked,** on 2026-12-14, with `agy` 1.5.30 and OpenSpec 2.3.0:
  - **`agy`'s finding holds.** In a run that used no tools, the model's list of skills gave the link's path, under `~/.gemini/config/skills/`, for OpenSpec's ten, and a path under `~/.agents/skills/` for `skill-creator`, `find-skills` and `context7-mcp`, which have no link. So the CLI finds `~/.agents/skills/` on its own, and a link of the same name in `~/.gemini/config/skills/` wins over it.
  - **That folder isn't in Antigravity's docs.** They name the workspace's `.agents/skills/`, `~/.gemini/config/skills/`, a plugin's skills, `~/.gemini/antigravity-cli/skills/` and `~/.gemini/skills/` ([skills](https://antigravity.google/docs/skills/), [customization discovery](https://antigravity.google/docs/customization-discovery/)). The installer OpenSpec bundles, `skills` 1.9.0, marks `antigravity-cli` as a tool that doesn't read the shared folder for the whole machine, `globalReadsCanonical: false`.
  - **The links come from having both tools.** OpenSpec installs through that package in its `auto` mode, which copies when every tool it installs for keeps its project skills in one folder, and links otherwise. Antigravity's is `.agents/skills`, the shared one, and Claude Code's is `.claude/skills`. In an empty home folder, `openspec init --scope global --tools antigravity-cli` wrote real folders into `~/.gemini/config/skills/`. On WSL, where Claude Code's skills were already installed, it wrote links.
  - **`openspec update` goes by what it finds:** it installs again, in the same mode, for every tool whose folder holds OpenSpec's skills, when their text is behind. Read in OpenSpec's `dist/core/global-skills.js`, not run: copies made by hand would turn back into links at OpenSpec's next upgrade.
- **The owner chose the rule,** over three other ways:
  - **Copies made by `apply.ts`:** they last until OpenSpec's next upgrade, above, and apply would rewrite what OpenSpec installed.
  - **Removing the links,** so the CLI takes the skills from `~/.agents/skills/`: nothing to maintain, but it rests on a folder Antigravity doesn't document and the installer says it doesn't read.
  - **A report to OpenSpec:** the owner left it out.
- **What's built:** [rules/linked-skills.md](../../user/antigravity/rules/linked-skills.md), with `trigger: always_on`. It says why a skill's read is refused, to read the real path the refusal names, and not to put a command in the skill's place.
  - A plugin's `rules/` folder loads while the plugin is enabled ([build plugins](https://antigravity.google/docs/build-plugins/)). Claude Code scans no `rules/` folder in a plugin ([manifest reference](https://code.claude.com/docs/en/plugins/manifest-reference#standard-layout)), so only Antigravity gets it, and `apply.ts` didn't change.
  - It's the plugin's first rule. The version check already counted `rules/` as a plugin folder, and the test that holds every global rule to a valid `trigger` now covers this folder too.
  - `/nen:orchestrate`'s note on the verify and archive skills stays as `0.21.0` left it: it says the same, for that step.
  - It was to go into pull request #62, which had merged by then, so it's a patch, `0.21.1`, in a pull request of its own.
- **The trial,** on 2026-12-14: 5 of 5 expected results, written first. Two `agy -p` runs on Gemini 4 Hydrogen (Low), in two throwaway repos, with one prompt: say whether a rule on linked skills is there, then load `openspec-verify-change` with `read_file` alone.
  - **With the rule,** the model named it, got the refusal on the link, read the file under `~/.agents/skills/` and had the skill, 222 lines. 25,169 input tokens, 32,677 read from cache and 799 output.
  - **Without it,** the same prompt ended at the refusal: "SKILL NOT LOADED". 19,468 input tokens, 14,906 read from cache and 560 output.
  - `agy plugin validate` counts `rules 1`, and `claude plugin validate` passes as before.
  - The rule ran from a throwaway plugin in the trial repo's `.agents/plugins/`, so the machine's own copy of `nen` stayed as it was.
- **The rule from the installed `nen`,** tried on 2026-12-14, after the owner merged pull request #64 and installed `0.21.1`: `agy plugin list` counts 1 rule, and in a run with no tools the model gave its heading and what it says.
- 533 tests across `scripts/`.

### Plugin 0.21.2: long commands and Antigravity's task log

The owner brought two links on 2026-12-14: a forum thread, [Antigravity is about to kill my SSD](https://discuss.ai.google.dev/t/antigravity-is-about-to-kill-my-ssd/208954), and a plugin written against it, [antigravity-ssd-guard](https://github.com/eric-rolph/antigravity-ssd-guard).

- **The fault.** While a command runs as a background task, Antigravity keeps its output in `~/.gemini/antigravity-cli/brain/<conversation>/.system_generated/tasks/task-<n>.log`, and writes the whole file again each second that brings new output. The writes grow with the log's size times the run's length. The thread has it in the App, on macOS and Windows, and in `agy` 1.5.11 and 1.5.30 on Linux, with figures such as 287 GB written in three and a half hours for a 25 MB log.
- **Its state on 2026-12-14:** [issue 1641](https://github.com/google-antigravity/antigravity-cli/issues/1641) on the CLI is open since 2026-11-18 and assigned, with no answer from Google. 1.5.30, the owner's version, is the latest release.
- **On WSL,** the same day: 13 task logs, 0.1 MB in all, the largest 47 KB. No harm so far.
- **Measured on WSL.** `agy -p` ran, as a background task, a script that prints 200 KB and then 16 short lines, 1.2 seconds apart. A loop summed `wchar` from `/proc/<pid>/io` over `agy`'s processes meanwhile:
  - With the output on stdout, `agy` wrote 20.8 MB in 32 seconds, and the task log was 197 KB.
  - With `> file 2>&1`, it wrote 11.0 MB in 33 seconds, and the task log stayed at 0 bytes.
  - So about 10 MB more for 120 new bytes: two to three copies of the log for each new line.
  - The same pair of runs tells when a later `agy` has fixed it: the two figures come out alike. 61,000 input tokens for the two, on Gemini 4 Hydrogen (Low).
- **The owner chose nen's own rule, built on what that plugin does,** over installing it and over nothing but care. The plugin is MIT, by Eric Rolph, a day old and with one commit when read. Its hook uses Python's standard library alone, with no network.
- **Taken from it:** its rule's three habits, in nen's words. A long or chatty command's output goes to a file. A search is capped by line length and bytes, since `head -n` lets a megabyte line through. A background task is ended once it has served.
- **Left out, each for its reason:**
  - **Its `PreToolUse` hook,** which denies a daemon, or a command sent to the background, that has no redirection, and an unbounded recursive search. It decides from a command's text and arguments, so it also stops commands that print nothing, and what the owner approved was a rule that blocks nothing.
  - **Its watchdog,** which warns at a prompt when a task log passes 2 MB. It speaks only when someone prompts, and the log that does harm grows while nobody does.
  - **Its audit, cleanup and patch-check scripts, and its wrapper.** The measurement above and one command do for one machine. To list the task logs over 5 MB: `find ~/.gemini/antigravity-cli/brain -path '*/.system_generated/tasks/task-*.log' -size +5M -exec ls -lh {} +`.
- **What's built:**
  - [rules/long-commands.md](../../user/antigravity/rules/long-commands.md), the plugin's second rule, with `trigger: always_on` and one command to copy: `log=$(mktemp); <command> > "$log" 2>&1; echo "exit $?"; tail -c 4000 "$log"`. A sandboxed command can write to temporary folders ([sandbox](https://antigravity.google/docs/sandbox/)).
  - In [antigravity.md](../../skills/orchestrate/antigravity.md), a section, "Long commands", that names the orchestrator's own, and a third Antigravity line in a worker's brief, which names the rule's file. A review brief and a layer step's brief take the same line.
- **A swarm worker gets none of a plugin's rules.** Asked for the heading of every rule they were given, the coordinator listed the plugin's rule and the ten global ones, and its worker the ten global ones alone. So the brief carries it. `0.21.1`'s rule on linked skills doesn't reach a worker either, which costs little: the orchestrator loads OpenSpec's skills, not its workers.
- **The trial,** on 2026-12-14: 5 of 6 expected results, written first. Seven `agy -p` runs on Gemini 4 Hydrogen (Low), in throwaway repos, with the rule in a throwaway plugin under `.agents/plugins/`:
  - **A slow test script, with the rule:** the model ran it with the rule's own command, the task log stayed at 4 KB, and the answer was right: 1987 passed, 13 failed, exit 1. `agy` wrote 7.1 MB.
  - **The same request without the rule:** the script on stdout, a task log of 189 KB, and 11.6 MB written.
  - **A search whose match is one line of 435 KB, with the rule:** every command capped. The rule's first wording, `head -c 65536` alone, let 64 KB of that line through. The rule now says `| cut -c1-300 | head -c 65536`, and the run with it returned 397 characters, for half the tokens.
  - **The miss:** a swarm worker was expected to have the installed plugin's rule, and didn't, above.
  - **A swarm worker with the brief's line:** it read the rule's file, ran the tests with the rule's command, and its task log stayed at 4 KB.
  - `agy plugin validate` counts `rules 2`, and `claude plugin validate` passes as before.
  - 264,000 input tokens across the seven coordinators, with the workers' on top.
- **Open, for the owner:** a home for rules that only Antigravity reads and every worker gets. A folder such as `user/antigravity/rules/`, which `apply.ts` would list in `~/.gemini/config/rules.json` next to `user/rules`, would hold both of the plugin's rules. It needs `apply.ts` to keep two entries, and a run of it on each machine. Built in `0.22.0`, below.
- **Not tried:**
  - A whole run of `/nen:orchestrate` in Antigravity with these lines, which still waits on an interactive session.
  - Whether a subagent started with `invoke_subagent`, such as `task-reviewer`, is given a plugin's rules. Its brief takes the line either way.
  - Whether a command the model waits for, one that never becomes a background task, is logged the same way.
- **When Antigravity fixes it,** the rule, the section and the brief's line come out. The measurement above says when.
- 533 tests across `scripts/`.

### Plugin 0.22.0: rules every worker gets, and a guard for daemons

Asked on 2026-12-14 whether `0.21.2` was enough, Claude named two gaps: a swarm the owner starts on their own gets no rule from a plugin, and nothing stops the case that does the harm, a server or watcher left running with its output in the task log. The owner asked for both fixes the same day.

- **A folder for rules only Antigravity reads:** [user/antigravity/rules/](../../user/antigravity/rules/), which `apply.ts` lists in `~/.gemini/config/rules.json` after `user/rules`. Both of the plugin's rules moved there, unchanged, and the plugin's `rules/` folder is gone.
  - A personal manifest's `entries` is a list of folders ([customization discovery](https://antigravity.google/docs/customization-discovery/)), and apply's merge already treats it as one: a machine set up with one entry gets the second on its next run, and `remove` takes out both.
  - Claude Code never sees the folder: its link, `~/.claude/rules/nen`, points at `user/rules` alone.
  - The cost: the two rules now come with `bun scripts/apply.ts`, not with `agy plugin install`. A machine that updates the plugin and doesn't run apply has neither.
- **A guard for daemons:** [antigravity/hooks/daemon-guard.ts](../../user/antigravity/hooks/daemon-guard.ts), a second named hook in [hooks.json](../../user/antigravity/hooks.json), before `run_command` alone. It refuses a command with `IsDaemon: true` whose standard output isn't sent to a file, and its refusal gives the command to run in its place. Every other command passes.
  - It's the one part of [antigravity-ssd-guard](https://github.com/eric-rolph/antigravity-ssd-guard)'s blocking hook that's taken, since a daemon is the case with no end. Left out, as in `0.21.2`: its refusals of a command sent to the background early and of an unbounded search, which also stop commands that print little.
  - It reads the command's text for a redirection of standard output to a file: `>`, `>>`, `1>` or `&>`. `2>`, `>&2`, a pipe into `tee` and a process substitution don't count. A `>` inside quotes passes for one, which leaves that command as it was without the guard.
- **Choices taken without the owner,** for review:
  - The guard is its own file and its own named hook, not a branch inside `secrets-guard.ts`, where Claude had said it would go. It's temporary, and this way it comes out by deleting a file, its test and one entry, or is switched off with `"enabled": false` ([hooks](https://antigravity.google/docs/hooks/)). The price is a second `bun` process before each shell command.
  - The two rules moved, in place of a copy in each folder: a session would be given both copies.
  - The line on long commands is out of the briefs in [antigravity.md](../../skills/orchestrate/antigravity.md), since workers and subagents now get the rule. The notes tell the orchestrator to warn the owner when its own rules lack it, which means apply hasn't run.
  - `0.22.0`, a minor version: the plugin gains a hook.
- **Who gets what,** seen in the trial with `agy` 1.5.30:

  | | The rules `rules.json` lists | A plugin's rules | A plugin's hooks | The hooks in `~/.gemini/config/hooks.json` |
  |---|---|---|---|---|
  | The session | Yes | Yes | Yes | Not tried |
  | A subagent, from `invoke_subagent` | Yes | Yes | Yes | Not tried |
  | A swarm worker | Yes | No | No | Yes |

- **The trial,** on 2026-12-14: 6 of 7 expected results, written first, and two probes with nothing expected. Five `agy -p` runs on Gemini 4 Hydrogen (Low), in throwaway repos:
  - **Probe: how the model starts a server.** Asked to start a dev server and leave it running, it called `run_command` with `IsDaemon: true` and no redirection. The task log reached 196 KB, and `agy` wrote 14.1 MB in 14 seconds.
  - **The same request with the guard,** in a throwaway plugin under `.agents/plugins/`: the call was refused, the model started the server again with the refusal's command, and the task log stayed empty. It still gave the server's address. The hook is given `IsDaemon` as a boolean.
  - **A second entry in `rules.json`,** added for the length of one run and pointing at this folder: the coordinator and its swarm worker both listed "Long or chatty commands". The worker, with no line on it in its brief, ran its tests with the rule's command, and its task log stayed at 4 KB.
  - **The miss:** the installed plugin's hook was expected to refuse that worker's `cat .env.staging`, a file that didn't exist. The command ran, and `cat` answered that there's no such file.
  - **The control:** the same command was refused in the session itself and in a subagent it started, and that subagent listed the plugin's rule and the ten global ones.
  - **Probe: a personal hooks file.** With both guards in `~/.gemini/config/hooks.json` for the length of one run, a swarm worker's `cat .env.staging` and its unredirected daemon were both refused, and it started the server again the guard's way.
  - `agy plugin validate` counts `rules 0 · hooks 2`, and `claude plugin validate` passes as before.
  - 208,000 input tokens across the five sessions, with two workers' and one subagent's on top.
  - `rules.json` was put back byte for byte, and the hooks file deleted, after its run.
- **Open, for the owner: a plugin's hooks don't run in a swarm worker.** That's older than this change: the secrets guard, from `0.15.0`, has never covered a worker's shell commands. A worker still has the `read_file` deny rules and the sandbox. The last probe shows a way: `apply.ts` writing both guards into `~/.gemini/config/hooks.json`, with the scripts read from the clone, as the rules are. It needs a third file for apply to merge and record, and it takes the hooks out of the plugin, so that a session doesn't run each twice. Built in `0.23.0`, below.
- **Settled by this trial,** from `0.21.2`'s list: a subagent started with `invoke_subagent` is given a plugin's rules.
- **Not tried:**
  - A whole run of `/nen:orchestrate` in Antigravity, which still waits on an interactive session.
  - `bun scripts/apply.ts` on WSL with the new entry: it runs from the main checkout, after the merge.
  - A daemon in an interactive session, where it outlives the answer. `agy -p` ends it with the run.
  - Whether the hooks in the personal file run in the session and in a subagent.
- 543 tests across `scripts/`.

### Plugin 0.23.0: hooks for every session

`0.22.0`'s trial left one item open: a plugin's hooks don't run in a swarm worker, so neither guard covered a worker's shell commands. The owner approved the fix on 2026-12-14: `apply.ts` writes both guards into Antigravity's personal hooks file, and they leave the plugin.

- **What's built:**
  - [user/antigravity/hooks.json](../../user/antigravity/hooks.json), the base: the two named hooks, each command written as `bun ./` and the script's path in the repo.
  - The scripts moved, unchanged, to [user/antigravity/hooks/](../../user/antigravity/hooks/). The plugin's `hooks.json` and its `antigravity/` folder are gone.
  - `apply.ts` merges the base into `~/.gemini/config/hooks.json` ([hooks](https://antigravity.google/docs/hooks/)) when `agy` is among the machine's tools. It writes each script's full path in the clone, in quotes, so a `git pull` there updates the guards, as it does the rules.
  - `remove`, and a choice of tools without `agy`, take the hooks out. `prune` leaves the file alone.
- **What a machine keeps.** A hook of its own in that file stays, and the report lists it. `"enabled": false` on one of nen's hooks stays too: the base leaves `enabled` out, since it defaults to `true`, so apply sets nothing against it.
- **Choices taken without the owner,** for review:
  - The scripts and their base live under `user/antigravity/`, next to the permissions base and the rules: `user/` is what apply sets up on a machine, and the repo's root holds what a tool installs as the plugin.
  - The record is `nen-harness.applied.hooks.json`: the hooks file shares its folder with the rules manifest, whose record has the usual name.
  - The warning about running apply from a worktree now comes with Antigravity alone too, and speaks of everything apply sets up. A hook that fails to run is let through ([hooks](https://antigravity.google/docs/hooks/)), so guards that point into a removed worktree would be gone without a word.
  - `0.23.0`, a minor version: the plugin loses its hooks.
- **The cost.** The guards come with `bun scripts/apply.ts`, not with `agy plugin install`. A machine that updates the plugin and doesn't run apply has no guard, the secrets guard included. And a machine that ran apply, with a plugin older than this one, would run the secrets guard twice in the session, once from each place, until the plugin is updated.
- **The trial,** on 2026-12-14: 6 of 6 expected results, written first. Two `agy -p` runs on Gemini 4 Hydrogen (Low), in a throwaway repo:
  - `apply.ts`, run from this worktree against a throwaway home folder, wrote the hooks file with both scripts' full paths. A second run found it matching the base. `remove` took both hooks out and left `{}`.
  - That file was put in `~/.gemini/config/hooks.json`, which WSL doesn't have, for the length of each run, and deleted after it.
  - **The session and a subagent:** each tried to start a dev server unredirected, was refused in the daemon guard's words, and started it again with its output in a file. Only the personal file could have refused it: the installed plugin, `0.21.1`, has no daemon guard.
  - **A swarm worker:** its `cat .env.staging` and its unredirected server were both refused, and it started the server again the guard's way.
  - `agy plugin validate` counts `rules 0 · hooks 0`, and `claude plugin validate` passes as before.
  - 67,000 input tokens across the two sessions, with one worker's and one subagent's on top.
- **Who gets what** has no gap left for what apply sets up: the session, a subagent and a swarm worker are all given the rules `rules.json` lists, and all run the hooks in the personal file.
- **Not tried:**
  - `bun scripts/apply.ts` on WSL itself: it runs from the main checkout, after the merge.
  - A `read_file` of a `.env` file inside a swarm worker. The trial used a shell command.
- 545 tests across `scripts/`.

### Plugin 0.23.1: a harness audit of 0.21.2 to 0.23.0

The owner merged `0.21.2`, `0.22.0` and `0.23.0` on 2026-12-14, in pull requests #65, #66 and #67, and ran `bun scripts/apply.ts` from the main checkout: WSL's `rules.json` lists both folders, its `hooks.json` holds the two guards, each at its path in the main checkout, and both tools have `0.23.0`. They asked for the audit the same day, to close this work: `/claude-api harness-audit`, as in [phase 7](phase-7.md), and then the tools Claude Code has for skills. The audit covered the two rules, the two guards and their refusals, the hooks base, [antigravity.md](../../skills/orchestrate/antigravity.md) and how `apply.ts` sets them up.

- **What it could judge.** The audit is written for Claude's models, and in Antigravity those are a swarm worker on one of its Claude models, such as `claude-sonnet-5-5-low`, and a run through `claude -p`. A session on Gemini got only the checks that don't depend on the model. It read the code and this file and ran no model. It skipped git history, as its guide does in a worktree, so each part's reason came from the entries above.
- **Two findings, both fixed in `0.23.1`,** in pull request #68, a patch version: one line of a rule and one of the skill's notes change.
  - **The rule's command didn't say where the output went.** With `log=$(mktemp)` and a `tail` of 4,000 bytes, the rest of the log was out of reach: to see a failure further up, the model had to run the suite again. The command in [long-commands.md](../../user/antigravity/rules/long-commands.md) now prints the path, `echo "exit $? - output in $log"`, as the daemon guard's refusal already did.
  - **A line in `antigravity.md` took back a rule of `SKILL.md`.** "Every task goes to a swarm worker" left out the tasks the orchestrator does itself: the integration ones, and the small `infra` and `docs` ones that phase 7's audit gave it, since a worker costs more than such a task. The line now names them.
- **Left as they are:**
  - **The secrets guard tells the model to ask the user,** and from `0.23.0` a swarm worker is given that refusal too, with no user to ask. A worker's brief has it report a blocker to its coordinator, and the worker refused in `0.23.0`'s trial went on with its task. The owner's to reword if a worker ever stalls on it.
  - **The secrets guard matches text,** so a command that reaches a file without naming it gets past, as "Its limits" says under `0.15.0`. The audit asks for a boundary that doesn't depend on the model. Here that's Antigravity's sandbox and its `read_file` rules, which aren't nen's to build.
  - **A clone whose path holds `$` or a backquote.** Apply writes each script's path in double quotes, where a shell expands both, and a hook that fails to run is let through. The owner's path has neither.
- **Measured on WSL:** the two guards before a shell command take about 20 ms together, 12 for the secrets guard and 7 for the daemon guard, against a timeout of 10 seconds each.
- **Still to measure, from real runs,** as phase 7 left it: the effort each kind of task needs on Claude's models. Nothing has measured it in Antigravity.
- **The tools for skills:**
  - `claude --plugin-dir . plugin details nen` lists three skills, two agents and no hooks, and puts the plugin at about 719 tokens in every session, 250 of them `orchestrate`'s description ([plugin security](https://code.claude.com/docs/en/plugins/security)).
  - `/skill-doctor`, run as `claude -p "/skill-doctor"` ([skills](https://code.claude.com/docs/en/skills)): on WSL `nen:orchestrate` has run 18 times and `nen:kit` 7, and `nen:humanizador` never.
  - skill-creator's `quick_validate.py` passes `humanizador` and stops at `argument-hint` in the other two. The key is Claude Code's own ([frontmatter reference](https://code.claude.com/docs/en/skills#frontmatter-reference)), and that validator's list doesn't have it.
  - `claude plugin validate .` passes with its two usual findings. `agy plugin validate .` passes with one warning, `humanizador`'s size, which is under "Not carried over" above.
  - `claude plugin eval` wasn't run: the plugin has no `evals/` folder, since a hatsu's evals run with skill-creator, outside the repo.
- **After the merge:** `git pull` in the main checkout brings the rule, with no `apply`, since Antigravity reads it from the clone. `claude plugin update nen@nen-harness` and `agy plugin install https://github.com/Krud3/nen-harness` bring the line in `antigravity.md`. The owner merged pull request #68 on 2026-12-14 and did all three: the main checkout has the rule, and `claude plugin list` and `agy plugin list` both show `nen` `0.23.1`.
- **Not tried:** either fix in a session. The command was run in a shell, where it prints the exit code and the path. Both change a line of text the model reads, and a run of `/nen:orchestrate` in Antigravity still waits on an interactive session. That run came the same day, under `0.23.2` below, and used the rule's command with the path printed. The line in `antigravity.md` didn't come up there, since the owner sent the one small `docs` task through `claude -p`.
- 545 tests across `scripts/`, as before.

### Plugin 0.23.2: a whole run in Antigravity, and its fixes

The owner ran `/nen:orchestrate` whole in Antigravity on 2026-12-14, from the main checkout to the pull request and its CI, in interactive `agy` sessions on a throwaway repo, `~/nen-trial/repo`, with a private GitHub repo as its `origin`. It was the run every version since `0.19.0` had left for an interactive session. Both tools had plugin `0.23.1`, and the orchestrator ran on `gemini-4-neon-high`, the sessions' model.

- **How it was set up.** Claude Code wrote the prompts and twenty expected results. A first `agy` session saved the results to a file, then built the repo, so nothing was graded against what happened. Its change, `add-prices`, had two `tdd` tasks that can run together, one of them on money, a `docs` task after both, and the final verification. One task's test reads a git-ignored `local.config.json` that `.worktreeinclude` lists, and a `check.yml` workflow runs `scripts/check.sh` on pull requests.
- **What the owner typed.** `/nen:orchestrate add-prices` in the main checkout, and again in the change worktree. At the plan: "OK. Task 1.2 on Claude. Task 2.1 with claude -p. Stop when wave 1 closes: I'll resume in a new session." Then the same command in a new session, to resume.
- **Who graded what.** The last session graded what it had in context or on disk, and wrote `~/nen-trial/report.md`. It marked the wave 1 session's results "not seen", so Claude Code graded those from that session's transcript, with the owner's OK, and the first result from the owner's paste of the first session's last message and the disk.
- **The result: 19 of 20,** and the twentieth ran, with one part of it not confirmed.
  - **From the main checkout** it ran the preflight, added the worktree on `change/add-prices`, tracking nothing and with `local.config.json` copied in, and stopped with the command to start `agy` there, without `--add-dir`.
  - **The plan** gave task 1.1 to `gemini-4-hydrogen-low` and waited. After the owner's answer it named task 1.2 as a swarm worker on `claude-sonnet-5-5-medium`, on Antigravity's quota, and task 2.1 as a `claude -p` run through `launch.ts`.
  - **Wave 1.** Two swarm workers with `workspace: "branch"` in one step, no verifier and no monitor, and `worktree.ts include` on each worker's worktree right after it was added. Each task's first commit is its test, and `merge.ts prove` proved both reds.
  - **The owner's approvals.** The owner said that a worker's tool approvals reached them and that they answered with the `Ctrl` shortcut, which is `Ctrl+K`.
  - **The review found a real fault.** `task-reviewer`, through `invoke_subagent` on `inherit`, answered in about three minutes, with no stall this time: `total` rounded through `toPrecision(12)`, which is wrong for large amounts. The orchestrator sent the task back with `post_message`, the worker added a failing test and the fix on the same branch, and `merge.ts prove --commit` proved that red too.
  - **Each task's end** went merge, then kill, then `merge.ts done --task <id>` without `--branch`, and left no worktree and no branch.
  - **The wave closed** with `bun test --changed=b290736`, after the orchestrator read `bun test --help`. It then stopped, as asked.
  - **Long commands.** The baseline, each `merge.ts prove` and `merge`, the related tests, the final check and the wait for CI all sent their output to a file. The wave 1 session's commands are the rule's own, with the path printed: the audit's fix of `0.23.1`, seen in a session for the first time.
  - **The resume** skipped the baseline, left tasks 1.1 and 1.2 alone, and asked again where task 2.1 goes.
  - **Task 2.1** ran through `launch.ts run --tool claude` on `claude-haiku-5-5` at `low`, in 87 seconds for $0.014, and merged. `merge.ts done --task 2.1 --branch add-prices-task-2.1` finished, where the headless trial of `0.19.0` had ended. Whether it asked the owner first isn't confirmed: the owner didn't say.
  - **The end.** The final `scripts/check.sh` passed. Verify, sync and archive went through OpenSpec's skills, read at the real paths `readlink -f` gave. `usage.ts --tool agy` and `launch.ts report` gave their tables.
  - **It stopped before the push,** to ask whether merging deploys, which the skill has it ask when the project doesn't say. The expected results hadn't foreseen that stop. Told to go on, it pushed only the change branch, reported that `main` has no protection and changed no setting, opened the pull request with both tables and each task's tool and model, watched its checks, and led its last message with what needed the owner.
- **The CI run was red, and that's the trial's own fault.** The prompt asked for a test that reads an ignored file and for a CI workflow, and the runner has no such file. The orchestrator read the failed job's log and named the cause. It fixed nothing, since the grading prompt told it to change nothing, so the fix after a red run and the two-round limit are still not seen in either tool.
- **Tokens,** from `usage.ts --tool agy` with both sessions' IDs:

  | Run | Model | Requests | Input | Cache reads | Output |
  | --- | --- | ---: | ---: | ---: | ---: |
  | Orchestrator | gemini-4-neon-high | 81 | 441,477 | 4,864,348 | 68,589 |
  | task-1-1 | gemini-4-hydrogen-low | 8 | 71,761 | 97,303 | 1,912 |
  | task-1-2 | claude-sonnet-5-5-medium | 16 | 72,496 | 440,107 | 5,207 |
  | Review task 1.2 | gemini-4-neon-high | 11 | 43,295 | 201,030 | 15,042 |

  The pull request's own table held only the resumed session: the orchestrator asked for the earlier session's ID, as the notes say, and noted that part as left out.
- **Fixed in `0.23.2`,** in pull request #70, a patch version, four lines of text:
  - **`gh pr checks --json` isn't in every gh.** Step 4.7 read a failed check's link with `gh pr checks <pr> --json name,state,link`. Current gh has that flag ([gh pr checks](https://cli.github.com/manual/gh_pr_checks)), and gh 2.45.0, Ubuntu's package and WSL's, answers `unknown flag: --json`. The step now reads `gh pr view <pr> --json statusCheckRollup` ([gh pr view](https://cli.github.com/manual/gh_pr_view)), which both have: on WSL, against the trial's red check, it gave the job's `detailsUrl` with the run's id in it. The fault was Claude Code's too. No trial had a red CI run before, so the line had never run.
  - **`plan.ts untested` and `plan.ts scope` run git,** and in a worktree Antigravity's sandbox refuses it. The notes' list of commands to run outside the sandbox now has both. `plan.ts check` and `plan.ts ready` read only `tasks.md` and the specs.
  - **The question on deploys moves to the plan.** Step 2 now asks what the pull request will need and the project doesn't say, when the owner is already answering. Step 4.6 takes the answer from the project's docs or from step 2, and asks only with neither, as on a resume.
  - **The archive skill asks whether to sync the specs,** with "Sync now (recommended)", "Archive without syncing" and "Cancel". Step 4.5 now says to sync, which is what moves the specs. The orchestrator had chosen that.
- **Left as they are:**
  - **A repo whose `origin/HEAD` isn't set,** as one made on the machine and pushed, never cloned. `worktree.ts base` refuses and names both ways out, `git remote set-head origin --auto` or the base. In both sessions the orchestrator gave `main`, the only branch, without asking.
  - **Nothing records which tool and model ran a swarm worker's task,** so after a resume the pull request's list of tasks had blanks for wave 1. `launch.ts` keeps such a record for its runs. One for swarm workers is a design of its own, for the owner.
  - **`gh pr view <pr>` with no `--json` fails in gh 2.45.0,** with a GraphQL error on classic projects. The skill never calls it that way. A newer gh on WSL is the owner's to install.
- **Not seen:** the fix after a red CI run, `launch.ts send` from an orchestrator, a `read_file` of a `.env` file inside a swarm worker, and the effort each kind of task needs on Claude's models.
- **Choices taken without the owner,** for review:
  - A patch version, since each fix is a line of text. The other way: a minor one, for the question that moves.
  - Step 4.6 still asks when it has neither the docs nor an answer. The other way: open the pull request and say there that it isn't known.
  - Results 18 to 20 count as passed, since the stop before them is the skill's own question.
- **Tried in Claude Code,** the question's move only. One `claude -p` session on `claude-sonnet-5-5`, on a copy of the trial repo with this version loaded through `--plugin-dir`, ran up to the plan in 107 seconds for $0.41. Its plan asked whether merging deploys, since `AGENTS.md` doesn't say, before it launched anything. It also found the earlier run's branch and open pull request on `origin`, and asked what to do with them instead of pushing over them. Not tried in Antigravity. The other three lines weren't tried in a session either: the gh command was run in a shell on WSL, and in the run itself the orchestrator chose to sync, and ran `plan.ts untested` outside the sandbox on its second try.
- 545 tests across `scripts/`, as before.

## Context7 in Antigravity, plugin 0.18.0

Asked by the owner on 2026-12-14: signing in to `agy` brings none of Claude Code's MCP servers, and they wanted Context7 there. Each tool keeps its own. In Claude Code, Context7 is a Claude Code plugin the settings base enables, and Piti, Gmail, Drive, Calendar and Claude Docs are connectors of the claude.ai account, which no other tool can inherit.

- **Three ways, and the owner chose the first** on 2026-12-14:
  - **In the plugin, with OAuth,** chosen: the `nen` plugin bundles the server, and the owner signs in once on each machine. No key in any file, and it updates with the plugin.
  - **With an API key** the owner writes by hand into `~/.gemini/config/mcp_config.json`, with `nen` adding only the allow rule. It stays as the way back if the sign-in fails. A key declared in the plugin as a variable would leave the whole plugin disabled until it's typed in ([plugins](https://antigravity.google/docs/plugins/)).
  - **`apply.ts` writing the entry** into `~/.gemini/config/mcp_config.json`, as it does for the rules: more code, for a server that then doesn't come with the plugin.
- **What the docs say:**
  - A plugin's `mcp_config.json` at its root adds MCP servers, and each is named `<plugin-name>_<server-key>` ([build plugins](https://antigravity.google/docs/build-plugins/)).
  - For a remote server that supports Client ID Metadata Documents or Dynamic Client Registration, the entry is its `serverUrl` and nothing else. Antigravity reads the server's protected resource metadata, "whose `resource` value must match the MCP server URL", and signs in with PKCE. In the CLI, `/mcp` lists each server and has **Authenticate**. The tokens go to `~/.gemini/antigravity/mcp_oauth_tokens.json` ([MCP](https://antigravity.google/docs/mcp/)).
  - A plugin that declares only OAuth installs enabled ([plugins](https://antigravity.google/docs/plugins/)).
  - An MCP tool asks before it runs unless a rule allows it: `mcp(server/*)` covers every tool of a server ([MCP](https://antigravity.google/docs/mcp/)).
  - Context7 takes OAuth at `https://mcp.context7.com/mcp/oauth`, and an API key at `/mcp` ([OAuth](https://github.com/upstash/context7/blob/master/docs/howto/oauth.mdx)).
- **Read from Context7's server** on 2026-12-14: its metadata for `/mcp/oauth` gives that same URL as `resource`, and its authorization server lists a `registration_endpoint`, `client_id_metadata_document_supported` and `S256`. That is what Antigravity's docs ask for.
- **Built:**
  - [mcp_config.json](../../mcp_config.json) at the repo root, with one server, `context7`, and only its `serverUrl`. Claude Code doesn't read that file: its plugins bring servers in `.mcp.json`.
  - In [the permissions base](../../user/antigravity/settings.json): `mcp(nen_context7/*)` allowed, and `read_file(~/.gemini/antigravity/mcp_oauth_tokens.json)` denied, which the plugin's hook also applies to shell commands.
  - Two tests on the repo's own files: every server the plugin bundles is a URL and nothing else, so no key can ride along in a public repo, and the base allows each one under the name Antigravity gives it. 516 tests across `scripts/`.
- **Tried** on 2026-12-14, with four expected results written first, in a throwaway repo with a copy of the plugin in `.agents/plugins/`, renamed `nentrial`: three passed, and the fourth is the owner's.
  1. `agy plugin validate` counts one MCP server, with the three warnings it had.
  2. The CLI's `/mcp` panel lists the plugin's server as `nentrial_context7`, so the real one is `nen_context7`, the name in the allow rule.
  3. With nobody signed in, the panel shows it as `Unauthorized [Auth Needed]`, and a headless run still ends with an answer: the model sees no MCP server.
  4. The sign-in, and a call to Context7's tools with no prompt, need the owner: `/mcp`, `nen_context7`, **Authenticate**.
- **Found on the way:** opened in a folder for the first time, the CLI asks whether to trust it, and Enter says yes. The trial's keystrokes did, and the entry it left in `trustedWorkspaces` was removed afterwards.
- **Taken without the owner, for review:**
  1. **The deny rule for the MCP tokens' file,** as the base does for `agy`'s two sign-in files.
  2. **The server's key is `context7`,** so its tools are `nen_context7`'s.
  3. **`apply.ts` reports nothing about it.** For Claude Code it says when Context7 isn't signed in, from `claude mcp list`. `agy mcp list` doesn't show a plugin's servers, so there's nothing to read there.
  4. **Plugin `0.18.0`,** a minor.
- **Not carried over:** the claude.ai connectors. Each would be its own server in Antigravity, with its own sign-in, when the owner asks.


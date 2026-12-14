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
  | `mcp__plugin_context7_context7__*` | None yet: Antigravity has no Context7 server set up |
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
- **Context7.** [docs.md](../../user/rules/docs.md) asks for it "when it's available". Antigravity needs its MCP server set up, and then an `mcp(...)` allow rule. Left until real use asks for it.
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
- **A hook keeps `.env` files and denied paths unread,** the owner's choice on 2026-12-13 for the `.env` files: [hooks.json](../../hooks.json) runs [antigravity/hooks/secrets-guard.ts](../../antigravity/hooks/secrets-guard.ts) before `read_file`, `edit_file` and `run_command`.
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

Proposed by the owner on 2026-12-13, after reading Antigravity's FAQ: the orchestrator gives a task to `agy -p` or `claude -p`, whichever it picks, with the model and effort it picks, in place of a tool's own subagents. Checked the same day. The design at the end is open.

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
- **Open, waiting on the owner,** each with Claude's recommendation:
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

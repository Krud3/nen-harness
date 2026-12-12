# Phase 3: Permissions and guardrails

Settled in phase 3, on 2026-12-08.

- **Existing allow rules, sorted.** Of the 13 allow rules on WSL, the common base keeps:
  - the four read-only `openspec` commands: `list`, `status`, `instructions` and `validate`
  - `python3 -m json.tool`, an exact command that only pretty-prints JSON
  - `gh issue *`, narrowed to `gh issue view *` and `gh issue list *`, because the rest of `gh issue` writes to GitHub, and what others see there goes to the owner as a draft first

  `docker compose *` moves to the phase 4 kit, for projects with a backend in Docker, since it also covers `down -v`, which deletes volumes. Dropped:
  - `gh api *`, which writes as soon as a field or `-X` is added, anywhere in the command ([gh api](https://cli.github.com/manual/gh_api))
  - `docker run *`, which can mount any host folder
  - `python3 -c ' *`, which runs any code
  - the one-off and project-tied rules

  The project-tied additional directories and `/tmp` stay out of the base. This sorts the base only: apply never takes the dropped rules out of WSL's own `settings.json`; the owner does that by hand. A prefix rule never approves a chained command whose other parts aren't allowed ([permissions](https://code.claude.com/docs/en/permissions#compound-commands)).
- **New allow rules.** The base also allows, all read-only:
  - `gh pr view *`, `gh pr list *`, `gh pr diff *`, `gh pr checks *`, `gh run list *`, `gh run view *` and `gh repo view *`
  - `gh ruleset check *`, `gh ruleset list *` and `gh ruleset view *`, for the default-branch check below ([gh ruleset](https://cli.github.com/manual/gh_ruleset))
  - `openspec show *`, `openspec schemas *` and `openspec templates *`
  - `free -h` and `nproc`, for the rule on checking memory before parallel work
  - every Context7 tool, since the rules ask for Context7 before using any library: `mcp__context7` in phase 3, then `mcp__plugin_context7_context7__*` from phase 5, under **Context7** below
  - `WebFetch(domain:code.claude.com)`, the docs this repo checks its Claude Code facts against

  Left out on purpose:
  - `git push *`, which would also allow pushing to `main` wherever the host doesn't block it
  - `gh pr create *`, since a PR is visible to others
  - `bun test *` and `bun run *`, which run project code and belong to the phase 4 kit
  - `* --version`, which also matches commands that run anything

  Claude Code already runs a built-in set of read-only commands, such as `grep`, `cat` and read-only `git`, without asking ([permissions](https://code.claude.com/docs/en/permissions#read-only-commands)).
- **Deny rules.** The base denies:
  - reads of `.env` files anywhere on disk, by name: `.env`, `.env.local`, `.env.*.local`, `.env.development`, `.env.production`, `.env.staging` and `.env.test`, written as `Read(//**/<name>)`. A catch-all `.env.*` would also block `.env.example`, which Claude keeps up to date, and an allow can't undo a deny.
  - reads of credential files in the home folder: `~/.ssh/**`, `~/.git-credentials`, `~/.config/gh/hosts.yml`, `~/.claude/.credentials.json`, `~/.claude.json`, which holds personal MCP servers and any keys they carry, `~/.docker/config.json` and `~/.netrc`
  - `gh pr merge *`, because the owner merges

  A `Read` deny covers Claude's file tools and shell commands that name the file, such as `cat .env`. It doesn't cover `grep -r` over a folder or a script that opens files itself; the sandbox is what blocks those ([permissions](https://code.claude.com/docs/en/permissions#read-and-edit)). Pushes to `main` are left to the hosting side, under **Default branch** below, since no prefix rule catches them all: `Bash(git push *)` doesn't match `git -C . push`.
- **Language.** The base sets `"language": "english"`, so Claude answers in English in every project, for the owner's practice. Files still follow each project's language. The same value sets voice dictation and session titles ([settings reference](https://code.claude.com/docs/en/settings-reference#language)).
- **Plugins.** The base declares two marketplaces in `extraKnownMarketplaces`:
  - `nen-harness`, with `"autoUpdate": true`
  - `claude-plugins-official`, from `anthropics/claude-plugins-official`, because Claude Code only adds it by itself in the first interactive terminal session, not from the VS Code extension or the `claude plugin` commands ([Anthropic's marketplaces](https://code.claude.com/docs/en/plugins/anthropic-marketplaces))

  `enabledPlugins` turns on `nen@nen-harness` and `skill-creator@claude-plugins-official`, about 114 tokens a session. Claude Code fetches a plugin that user settings set to `true`, so a new machine gets both in its first session ([plugin loading](https://code.claude.com/docs/en/plugins/loading#enabled-in-project-settings-but-not-installed)). The `vercel` plugin stays out: about 5,650 tokens in every session, worth it only in projects that deploy to Vercel, so the phase 4 kit enables it per project. `CLAUDE_CODE_PLUGIN_PREFER_HTTPS` stays out too: only a machine without a GitHub SSH key needs it, in its shell profile. Phase 5 adds `context7@claude-plugins-official`, under **Context7** below.
- **Attribution.** The defaults stay, so the base has no `attribution` key: commits keep the `Co-Authored-By` trailer that names the model, and PR descriptions keep the Claude Code line ([settings reference](https://code.claude.com/docs/en/settings-reference#attribution)).
- **Model and effort.** The base sets no `model` and no effort level, so a new machine starts on Claude Code's defaults until the owner picks them in `/model` and `/effort`. Effort is saved per model in `modelSettings`; a top-level `effortLevel` in user settings is ignored by Opus 5.5 and later ([model config](https://code.claude.com/docs/en/model-config#adjust-effort-level)).
- **Subagent effort.** The base sets `"env": { "CLAUDE_CODE_SUBAGENT_EFFORT": "medium" }`, a backstop for the rule in [user/rules/subagents.md](../../user/rules/subagents.md). Without it, a subagent on the session's model that gets no effort level runs at the session's level, `xhigh` on WSL, the built-in Explore and Plan included. An `effort` passed on the call or set in the agent's definition still wins, and forks, forked skills and teammates keep their own ([sub-agents](https://code.claude.com/docs/en/sub-agents#choose-an-effort-level), [env vars](https://code.claude.com/docs/en/env-vars)). The model backstop, a user-level Explore agent on Haiku, waits until the need shows.
- **Screen.** The base sets `"tui": "fullscreen"`. `switchModelsOnFlag` stays out: unset, Claude Code already switches models on its own, so `true` adds nothing ([settings reference](https://code.claude.com/docs/en/settings-reference)).
- **Default branch.** The goal is that no change reaches `main` without the owner seeing it.
  - The hosting side is the guard, because it sees every push: from Claude, from the owner, from any tool. A rule in [user/rules/git.md](../../user/rules/git.md) has Claude check that protection the first time it pushes to a repo in a session, and draft the steps for the owner when it's missing. On GitHub, `gh ruleset check --default` lists the rules that apply.
  - Merges stay the owner's. Claude acts with the owner's `gh` login, so GitHub can't tell the two apart; that's why `gh pr merge` is denied and `gh api` asks.
  - In this repo, the owner turns on the existing `main` ruleset: no deletion, no force push, and a pull request with 0 approvals.
  - A Claude Code hook that blocks Claude's own pushes waits until a repo turns up where the host can't protect the branch. GitHub Free gives rulesets and branch protection to public repos only ([about rulesets](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/about-rulesets)).
- **Version check.** A GitHub Actions workflow runs `bun scripts/check-version.ts` on every pull request. It fails when the pull request changes what Claude Code loads from the plugin and the `version` in `plugin.json` didn't go up. That covers the folders `skills/`, `commands/`, `agents/`, `hooks/`, `output-styles/`, `workflows/`, `themes/`, `monitors/` and `bin/`, the files `.mcp.json` and `.lsp.json`, and the rest of `plugin.json` ([manifest reference](https://code.claude.com/docs/en/plugins/manifest-reference#standard-layout)). Docs, `user/rules/` and `scripts/` need no bump, except `scripts/settings-merge.ts`, which the kit imports.
  - The owner adds the check to the `main` ruleset as a required status check, so such a pull request can't merge.
  - The workflow has no path filter, and the script decides, since GitHub warns against path filters on a required workflow ([available rules for rulesets](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets#require-workflows-to-pass-before-merging)).
  - Bun comes from the `oven-sh/setup-bun` action; the script itself has no dependencies.
- **Secrets in commits.** Nothing new in phase 3.
  - Claude can't read `.env` files or credential files (the deny rules above), and [user/rules/secrets.md](../../user/rules/secrets.md) covers the rest.
  - On GitHub, push protection blocks pushes that contain known token formats. This repo has it on at repo level, and the owner's account has "push protection for yourself", which is on by default and covers every public repo ([push protection](https://docs.github.com/en/code-security/concepts/secret-security/push-protection)).
  - Neither catches arbitrary passwords, and nothing on GitHub's side covers private repos on GitHub Free. Those get a per-repo `pre-commit` scan in the phase 4 kit, which also catches the owner's own commits; the scanner is picked then.
- **Sandbox.** On in the base, after a trial on 2026-12-08 in a throwaway `CLAUDE_CONFIG_DIR`. It runs Claude's Bash commands inside an OS boundary: they write only to the working folder and the temp folder, and reach the network only through a proxy, to allowed domains ([sandboxing](https://code.claude.com/docs/en/sandboxing)). On Linux and WSL2 it needs `bubblewrap` and `socat`, a system install the owner makes on each machine.
  - `.env` files are blocked inside it as `~/**/.env` and the other names from the deny rules. On Linux and WSL2 a wildcard only works after the first folder name, so the `Read(//**/.env)` rules don't reach the sandbox ([sandbox path prefixes](https://code.claude.com/docs/en/settings-reference#sandbox-path-prefixes)). In the trial, `grep -r` and a Bun script couldn't read a `.env`.
  - The `gh` token is masked: commands see a placeholder, and the proxy puts the real token only on requests to `api.github.com` ([sandbox.credentials](https://code.claude.com/docs/en/settings-reference#sandbox-credentials)). That needs `tlsTerminate`, which the docs call experimental.
  - Git's own HTTPS login isn't masked, and SSH has no route out of the sandbox, so `git push`, `fetch`, `pull`, `clone` and `ls-remote` run outside it, still behind the usual permission prompts. `ssh` to a server stays blocked.
  - `~/.bun` is writable, for Bun's cache. GitHub, the npm registry and PyPI are pre-allowed; any other domain prompts the first time.
  - Prompts stay as before, since `autoAllowBashIfSandboxed` is off. When a command fails inside, Claude can ask to rerun it outside, behind a prompt, since `allowUnsandboxedCommands` keeps its default.
  - Bun loads `.env` on its own, and the sandbox blocks that, so a dev server or test that needs `.env` values runs outside it. Docker wasn't tested: projects with a backend in Docker get `docker *` as an excluded command in phase 4.
- **Production.** Claude may read production but never changes it, even when asked in the moment: it writes a script or the exact commands and the owner runs them ([user/rules/production.md](../../user/rules/production.md)). A change the app can't make on its own is a candidate feature for the app. Today the only way into the two production servers is SSH as `deploy`, which can run anything there, and the sandbox keeps `ssh` from reaching them.
- **Read access to production.** One pattern for any provider. Each project builds its own access when it needs it, as a change in its own repo, SAPERE first. Until then, Claude writes the read commands and the owner runs them.
  - Claude gets its own identity, separate from the owner's credentials and the deploy keys, and the provider enforces that it can only read:
    - a server reached by SSH, on any cloud: a key tied to a dedicated user with `restrict,command="…"`, so the server runs only a script that allows a fixed list of reads ([sshd](https://github.com/openssh/openssh-portable/blob/master/sshd.8))
    - a cloud API: an account with a read-only role, such as Azure's built-in Reader ([Azure built-in roles](https://learn.microsoft.com/en-us/azure/role-based-access-control/built-in-roles)) or a narrow Google Cloud viewer role such as `roles/logging.viewer` instead of the legacy `roles/viewer` ([Google Cloud roles](https://docs.cloud.google.com/iam/docs/roles-overview))
    - a database: a role with read rights only, such as Postgres's `pg_read_all_data` ([predefined roles](https://www.postgresql.org/docs/16/predefined-roles.html))
  - It sees only what the task needs. By default that means views without personal fields, and the owner widens them when a task needs more.
  - Claude never reads the secret. The sandbox denies or masks the credential file. The command that uses it either goes through the sandbox proxy, with the real value added only for that provider's hosts, or runs as an excluded command behind a prompt. Masking worked for `gh` but not for git's own login, so each project tests its case.
- **Settings merge.** The base lives in [user/settings.json](../../user/settings.json). Each run of [scripts/apply.ts](../../scripts/apply.ts) links the rules and merges the base into `<config>/settings.json`.
  - Lists, such as `permissions.allow`, get the base's missing entries, without duplicates. Objects get their missing keys, level by level.
  - When a single value differs, the machine's value stays and apply prints the conflict for the owner. It also prints any machine allow rule that a base deny cancels, since the deny wins without a word.
  - Apply records what it added in `<config>/nen-harness.applied.json`. `remove` takes out only those entries, and only while they still hold the value apply set, so what the machine had before stays. When the base drops an entry, the next apply takes it out the same way.
  - Before writing, apply copies the file to `settings.json.nen-backup`, then writes through a temporary file. `--dry-run` prints the changes and conflicts and writes nothing.
  - `prune` is an opt-in exception to never overwriting: it does what apply does, then takes every rule that isn't in the base out of `permissions.allow`, `ask` and `deny`, so a machine's permissions can go back to nen's alone. Everything else stays, `additionalDirectories` included.

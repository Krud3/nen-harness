# The kit in Antigravity

- **The script.** The commands and paths in `SKILL.md` carry two names that Claude Code fills in and Antigravity doesn't, so put them in yourself:
  - `${CLAUDE_SKILL_DIR}` is this skill's folder: the path Antigravity gave you for `SKILL.md`, without the file name. The script, `kit.ts`, and `templates/` are in it.
  - `$ARGUMENTS` is what the owner typed after `/nen:kit`: a repo's path, or nothing for the current folder.

  So the dry run is `bun "<this skill's folder>/kit.ts"`, with the repo's path after it when the owner gave one. The script needs Bun on the `PATH`.
- **The sandbox.** In `auto` mode Antigravity runs commands in its sandbox, where the owner's `~/.config` and anything else outside the workspace are hidden, and the repo's `.git` is read-only ([sandbox](https://antigravity.google/docs/sandbox/)). Three kinds of command here need what it hides. Run them with `BypassSandbox` from the start, since inside the sandbox two of them don't fail: they give a wrong answer.
  - The kit's script. It reads the machine's choice of tools under `~/.config/nen/`, asks OpenSpec which schemas are built, and sets `core.hooksPath` in git's config. Inside the sandbox it falls back to the tools it finds and says the schema isn't built.
  - Every `openspec` command. The owner's profile is in `~/.config/openspec/`, and without it `openspec init` installs the default profile's skills, which lack some the owner's flow uses, such as verify.
  - `git add` and `git commit`, which write to `.git`.
- **Approvals.** Antigravity's CLI has no permissions per project, so it asks before it runs the kit's script, `scripts/check.sh` or a dev script. That's expected. Don't add rules to the owner's settings to quiet it.
- **When a command can't read or write a file,** show the owner the error and stop there, instead of reaching the file another way.
- **Claude Code's files.** When Claude Code is among the machine's tools, the kit also writes its project settings, `.claude/settings.json`, and `--docker` and `--plugin` add to them. Running from Antigravity changes none of that. A command that starts with `claude`, such as `claude plugin disable`, is one to hand to the owner.
- **`/nen:orchestrate` isn't ported to Antigravity yet,** and neither is `nen:doc-writer`, the docs layer's agent. Where a step says `/nen:orchestrate` applies a change afterwards, such as a planned move to hexagonal or to FSD, tell the owner that part runs from Claude Code for now.

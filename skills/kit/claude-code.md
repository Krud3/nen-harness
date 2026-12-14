# The kit in Claude Code

- **The script.** The commands in `SKILL.md` are ready to run as they are: Claude Code has already filled in the skill's folder and the arguments, and the skill's `allowed-tools` lets `kit.ts` run without a prompt.
- **The sandbox** protects a session's `.claude/settings.json`, which the kit reads and writes, and it keeps commands inside the repo:
  - **Step 1.** If the dry run says it can't read a file here, the sandbox has put an unreadable placeholder where `.claude/settings.json` is missing. Run the dry run again outside the sandbox, so the report covers that file too.
  - **Step 3.** If the output says a write was blocked, run the same command again outside the sandbox.
  - **OpenSpec's init,** on the machine scope, writes the skills outside the repo, to `~/.agents/skills/` and to each tool's own skills folder, so run it outside the sandbox.

# nen-harness

A portable setup for one person's coding agents: Claude Code first, and Google Antigravity's CLI from phase 9. Skills, hooks, instructions and permission settings live in this repo and are applied on each Linux machine, WSL included, so the setup isn't rebuilt by hand every time.

## Scope

- Claude Code, and Google Antigravity's CLI, `agy`, which the owner added on 2026-12-13. One repo serves both: shared files stay single, and only what the two tools read differently gets a second version. Don't generate or sync a copy for either tool. Antigravity's desktop App and IDE stay out until the owner asks.
- Codex, OpenCode and Gemini CLI were dropped on 2026-12-07: don't propose adapters for them.
- Linux only: WSL and native Linux. macOS and Windows stay out until the owner needs them, and the Windows desktop app is out of scope.
- Theme: Hunter x Hunter. A "hatsu" is one of the owner's own skills.
- Credentials, API keys and tokens never go in this repo. It is public.

## How to work here

- Propose before building. Before creating files, folders, skills or scripts, or picking a default (language, package manager, names, rules), present the options with a recommendation and wait for the owner's OK. One phase at a time, and one decision at a time.
- The owner's current config is a starting point, not the target. Review each setting, rule, skill and permission with the owner before it goes into the repo; don't copy one just because it exists.
- Follow each tool's official documentation. Check every Claude Code fact against the docs at code.claude.com, and every Antigravity fact against the docs at antigravity.google/docs, in the same session, before it goes into the repo, and link the source next to it. Context7 indexes them as `/websites/code_claude` and `/websites/antigravity_google`. `agy plugin validate` shows how Antigravity's loader reads the plugin.
- Respect what a machine already has. Detect the existing setup and merge with it; never overwrite it.
- Repo files and docs are in English, and so is the chat with the owner, even when they write in Spanish: they want the practice.
- Write or change a hatsu with the `skill-creator` skill, from the `skill-creator@claude-plugins-official` plugin the base enables, as the owner settled on 2026-12-09. Follow its writing guide. Run its trigger evals on the description when Claude picks the hatsu on its own, and its output evals where one run is cheap. A hatsu whose run is a whole workflow, like `/nen:orchestrate`, gets a trial on a throwaway repo as its eval. Keep its workspace outside the repo, in the session's scratch folder, not next to the skill in `skills/`.
- The owner uses Bun, not npm or pip. Harness scripts are TypeScript for Bun, with no dependencies. Ask about the rest of the stack instead of guessing.
- The owner codes in WSL (Ubuntu), and that is where their real Claude Code config lives.

## Current state

@docs/handoff.md

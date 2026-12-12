# Phase 0: Repo base

Settled in phase 0, on 2026-12-07.

- **Working copy:** on the Linux filesystem, in WSL. Any other clone is kept in sync with `git pull`.
- **Systems:** Linux only, as the README's [scope](../../README.md#scope) says.
- **Scripts:** hooks, the apply script and the new-machine setup are written in TypeScript for Bun, with no dependencies. Hooks receive their input as JSON on stdin ([hooks](https://code.claude.com/docs/en/hooks)), and the apply script has to merge `settings.json`, so the work is mostly reading and writing JSON.
- **Config map:** [docs/config-map.md](../../docs/config-map.md) covers only Claude Code on Linux.

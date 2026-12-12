# Phase 1: Global instructions

Settled in phase 1, on 2026-12-08.

- **Rules:** one file per theme in [user/rules/](../../user/rules/), reviewed one by one with the owner. They are written for Claude, in English, and say only what Claude can't work out alone.
- **Sources:** each rule that states a Claude Code fact carries its source in an HTML comment beside it. Claude Code strips those comments before loading the file, so they cost no context; this was tested on 2026-12-08.
- **Apply script:** [scripts/apply.ts](../../scripts/apply.ts) links the rules folder into `$CLAUDE_CONFIG_DIR` or `~/.claude`. Phase 6 grew it into the new-machine command, under [New machine](../../README.md#new-machine).
- **Language:** repo files are in English, and so is the chat with the owner.

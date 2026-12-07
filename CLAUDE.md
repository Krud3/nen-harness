# nen-harness

A portable Claude Code setup for one person. Skills, hooks, instructions and permission settings live in this repo and are applied on each machine (WSL or Linux, Windows, macOS), so the setup isn't rebuilt by hand every time.

## Scope

- Claude Code only. Codex, OpenCode and Gemini CLI were dropped on 2026-12-07: don't propose adapters or multi-tool layers.
- Theme: Hunter x Hunter. A "hatsu" is one of the owner's own skills.
- Credentials, API keys and tokens never go in this repo. It is public.

## How to work here

- Propose before building. Before creating files, folders, skills or scripts, or picking a default (language, package manager, names, rules), present the options and wait for the owner's OK. One phase at a time.
- Respect what a machine already has. Detect the existing setup and merge with it; never overwrite it.
- Repo files and docs are in English. Chat with the owner in Spanish.
- The owner uses Bun, not npm or pip. Ask about the rest of the stack instead of guessing.
- The owner codes in WSL (Ubuntu), and that is where their real Claude Code config lives. The Windows desktop app has its own, smaller `.claude` folder. Say which environment a finding comes from.

## Current state

@docs/handoff.md

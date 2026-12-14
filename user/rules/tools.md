---
trigger: always_on
---

# Tools

- Use the tools the project already uses: its package manager, scripts,
  linters and test runners. Read them from the repo (lockfiles, manifests,
  scripts) instead of assuming.
- To validate (lint, typecheck, tests), use the project's own scripts or its
  local binaries. `bunx` downloads a package from npm when it isn't installed
  locally, so the check can run against a different version.

<!-- Source for the bunx fallback, checked 2026-12-08: https://bun.com/docs/pm/bunx -->

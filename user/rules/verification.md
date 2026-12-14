---
trigger: always_on
---

# Verification and tests

- A subagent runs only the tests its own task touches. The agent that closes
  the work, the orchestrator or a single session, runs what CI runs, the way
  CI runs it: lint, typecheck, build and the full test suite.
- When you rename a key, route or contract, search the whole repo for its old
  name. The typecheck catches symbols, not strings such as route names,
  config keys or JSON.
- Judge a command by its real exit code. Piping into `tail` or `head` hides a
  failure: use `set -o pipefail` or check `$?`.
- Check what a design doc, issue, note or code comment claims against the code
  before building on it. A closed issue may have been closed as "not planned".
- If a test fails once and then passes, rerun it once on its own. If the
  failure doesn't come back, report it as intermittent instead of loading the
  machine to hunt for it.

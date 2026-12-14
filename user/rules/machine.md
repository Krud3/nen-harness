---
trigger: always_on
---

# Machine, WSL and Docker

- Don't install system software, daemons or binaries to get around something missing or
  broken (Docker, a database, a toolchain). Use what the machine has, or ask the user.
- On WSL, Docker is Docker Desktop on Windows. If `docker` is missing or fails, ask the user
  to start or restart Docker Desktop, and wait.
- The machine is shared with the user's editor, Docker and other agents. Run one heavy test
  suite or build at a time, cap test workers, and check free memory (`free -h`) before
  starting more parallel work.
- Stop only processes you started: by exact PID, or by a pattern only yours can match, such
  as your own port. Never `pkill` by tool name (`node`, `bun`, `python`): the user's own
  servers run on the same machine.
- Clean up what you create: containers, images and build cache from tests, temporary
  accounts and data, background servers. A script that starts background processes stops
  them with a `trap`.

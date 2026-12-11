import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const CONNECTED = `printf 'plugin:context7:context7:\\n  Status: \\342\\234\\224 Connected\\n  Type: http\\n'`;

export function fakeClaude(version: string, mcpGet: string): string {
  return `case "$*" in
  --version) echo "${version} (Claude Code)" ;;
  "mcp get plugin:context7:context7") ${mcpGet} ;;
  *) exit 1 ;;
esac`;
}

export const FAKE_TOOLS: Record<string, string> = {
  claude: fakeClaude("2.1.337", CONNECTED),
  git: `echo "git version 2.43.0"`,
  gh: `echo "gh version 2.45.0 (2025-07-18)"; echo "https://github.com/cli/cli/releases/tag/v2.45.0"`,
  bwrap: `echo "bubblewrap 0.9.0"`,
  socat: `exit 0`,
  node: `echo v24.14.1`,
  openspec: `echo 2.3.0`,
  gitleaks: `echo 8.30.1`,
  ssh: `case "$*" in
  "-T -o BatchMode=yes -o ConnectTimeout=5 git@github.com") echo "Hi owner! You've successfully authenticated, but GitHub does not provide shell access." >&2; exit 1 ;;
  *) exit 255 ;;
esac`,
};

export const FAKE_TOOLS_IN_PLACE = [
  "Claude Code 2.1.337",
  `Bun ${Bun.version}`,
  "git 2.43.0",
  "gh 2.45.0",
  "bubblewrap and socat, for the sandbox",
  "Node 24.14.1",
  "OpenSpec 2.3.0",
  "gitleaks 8.30.1",
  "GitHub over SSH, for plugin updates",
  "Context7, connected",
];

export function writeTools(dir: string, tools: Record<string, string | undefined>): void {
  mkdirSync(dir, { recursive: true });
  for (const [name, body] of Object.entries(tools)) {
    if (body === undefined) continue;
    writeFileSync(join(dir, name), `#!/bin/sh\n${body}\n`);
    chmodSync(join(dir, name), 0o755);
  }
}

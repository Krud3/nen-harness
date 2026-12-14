import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const CONTEXT7_CONNECTED = "plugin:context7:context7: https://mcp.context7.com/mcp?client=claude-code-plugin (HTTP) - ✔ Connected";

const quoted = (line: string) => `'${line.replaceAll("'", `'\\''`)}'`;
const printLines = (lines: string[]) => `printf '%s\\n' ${lines.map(quoted).join(" ")}`;

export function fakeClaude(version: string, servers: string[] = [CONTEXT7_CONNECTED], plugins: object[] = []): string {
  return `case "$*" in
  --version) echo "${version} (Claude Code)" ;;
  "mcp list") ${printLines(["Checking MCP server health…", "", ...servers])} ;;
  "plugin list --json") ${printLines([JSON.stringify(plugins)])} ;;
  *) exit 1 ;;
esac`;
}

export function fakeAgy(plugins: object[] | string = [{ name: "nen", enabled: true, version: "0.1.0" }], version = "1.5.30"): string {
  return `case "$*" in
  --version) echo "${version}" ;;
  "plugin list --json") ${typeof plugins === "string" ? plugins : printLines([JSON.stringify(plugins)])} ;;
  *) exit 1 ;;
esac`;
}

export const FAKE_TOOLS: Record<string, string> = {
  claude: fakeClaude("2.1.337"),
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

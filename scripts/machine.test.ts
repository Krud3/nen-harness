import { afterAll, describe as group, expect, test } from "bun:test";
import { chmodSync, existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkMachine } from "./machine.ts";

const made: string[] = [];
afterAll(() => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
});

function temp(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  made.push(dir);
  return dir;
}

const CONNECTED = `printf 'plugin:context7:context7:\\n  Status: \\342\\234\\224 Connected\\n  Type: http\\n'`;

function claude(version: string, mcpGet: string): string {
  return `case "$*" in
  --version) echo "${version} (Claude Code)" ;;
  "mcp get plugin:context7:context7") ${mcpGet} ;;
  *) exit 1 ;;
esac`;
}

const GOOD: Record<string, string> = {
  claude: claude("2.1.337", CONNECTED),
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

function bin(tools: Record<string, string | undefined>): string {
  const dir = temp("machine-bin-");
  for (const [name, body] of Object.entries(tools)) {
    if (body === undefined) continue;
    writeFileSync(join(dir, name), `#!/bin/sh\n${body}\n`);
    chmodSync(join(dir, name), 0o755);
  }
  return dir;
}

const check = (tools: Record<string, string | undefined>, env: Record<string, string> = {}) =>
  checkMachine({ PATH: bin(tools), HOME: temp("machine-home-"), ...env });

const ALL_IN_PLACE = [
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

const GITLEAKS = "install the release binary as https://github.com/Krud3/nen-harness#gitleaks says";
const NODE = "install a newer one from https://nodejs.org or with your version manager";

group("checkMachine", () => {
  test("a machine with every tool, recent enough, has them all in place", () => {
    const { present, todo } = check(GOOD);
    expect(present).toEqual(ALL_IN_PLACE);
    expect(todo).toEqual([]);
  });

  test("a machine with none of them gets the command for each", () => {
    const { present, todo } = check({});
    expect(present).toEqual([`Bun ${Bun.version}`]);
    expect(todo).toEqual([
      "Claude Code: missing. Install it: curl -fsSL https://claude.ai/install.sh | bash",
      "git: missing. Install it: sudo apt-get install git",
      "gh: missing. Install it as https://github.com/cli/cli/blob/trunk/docs/install_linux.md says",
      "bubblewrap and socat: missing bubblewrap and socat. The sandbox needs both: sudo apt-get install bubblewrap socat",
      `Node: missing. OpenSpec needs 22.20.0 or later: ${NODE}`,
      "OpenSpec: missing. Install it: npm install -g @fission-ai/openspec@latest",
      `gitleaks: missing. The kit's pre-commit hook needs it: ${GITLEAKS}`,
      "GitHub over SSH: ssh is missing. Install it: sudo apt-get install openssh-client. Or set CLAUDE_CODE_PLUGIN_PREFER_HTTPS=1 in your shell profile, so plugin updates use HTTPS",
    ]);
  });

  test("a version below the minimum is named next to the minimum and the update command", () => {
    const { todo } = check({
      ...GOOD,
      claude: claude("2.1.300", CONNECTED),
      node: "echo v22.19.0",
      openspec: "echo 2.0.1",
      gitleaks: "echo 8.16.0",
    });
    expect(todo).toEqual([
      "Claude Code 2.1.300 is older than 2.1.315, which the settings base needs. Update it: claude update",
      `Node 22.19.0 is older than 22.20.0, which OpenSpec needs: ${NODE}`,
      "OpenSpec 2.0.1 is older than 2.1.0, which the kit needs. Update it: npm install -g @fission-ai/openspec@latest",
      `gitleaks 8.16.0 is older than 8.19.0, which the kit's pre-commit hook needs: ${GITLEAKS}`,
    ]);
  });

  test("the sandbox line names the one that's missing", () => {
    const { todo } = check({ ...GOOD, socat: undefined });
    expect(todo).toEqual(["bubblewrap and socat: missing socat. The sandbox needs both: sudo apt-get install bubblewrap socat"]);
  });

  test("an SSH key that GitHub doesn't accept is left to the owner", () => {
    const { present, todo } = check({ ...GOOD, ssh: `echo "git@github.com: Permission denied (publickey)." >&2; exit 255` });
    expect(present).not.toContain("GitHub over SSH, for plugin updates");
    expect(todo).toEqual([
      "GitHub over SSH: no key that GitHub accepts without a prompt. Add one (https://docs.github.com/en/authentication/connecting-to-github-with-ssh), or set CLAUDE_CODE_PLUGIN_PREFER_HTTPS=1 in your shell profile, so plugin updates use HTTPS",
    ]);
  });

  test("with CLAUDE_CODE_PLUGIN_PREFER_HTTPS set, it skips the SSH probe", () => {
    const home = temp("machine-home-");
    const marker = join(home, "ssh-ran");
    const result = checkMachine({ PATH: bin({ ...GOOD, ssh: `touch "${marker}"; exit 255` }), HOME: home, CLAUDE_CODE_PLUGIN_PREFER_HTTPS: "1" });
    expect(result.present).toContain("CLAUDE_CODE_PLUGIN_PREFER_HTTPS=1, so plugin updates use HTTPS");
    expect(result.todo).toEqual([]);
    expect(existsSync(marker)).toBe(false);
  });

  test("Context7 that needs a sign-in is left to the owner", () => {
    const { todo } = check({ ...GOOD, claude: claude("2.1.337", `printf 'plugin:context7:context7:\\n  Status: ! Needs authentication\\n'`) });
    expect(todo).toEqual(["Context7: not signed in. In a Claude Code session, run /mcp, select plugin:context7:context7 and sign in"]);
  });

  test("Context7 before its plugin is installed asks for a first session", () => {
    const { todo } = check({ ...GOOD, claude: claude("2.1.337", `echo 'No MCP server named "plugin:context7:context7".'; exit 1`) });
    expect(todo).toEqual([
      "Context7: its plugin isn't installed yet. Start Claude Code once, so it installs the plugins the settings enable, then run this again",
    ]);
  });

  test("Context7 in any other state is named as it is", () => {
    const { todo } = check({ ...GOOD, claude: claude("2.1.337", `printf 'plugin:context7:context7:\\n  Status: \\342\\234\\230 Failed to connect\\n'`) });
    expect(todo).toEqual(["Context7: ✘ Failed to connect. Check it with /mcp in a Claude Code session"]);
  });
});

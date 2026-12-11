import { afterAll, describe as group, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { CONTEXT7_CONNECTED, FAKE_TOOLS, FAKE_TOOLS_IN_PLACE, fakeClaude, writeTools } from "./fake-tools.ts";
import { checkMachine, inventory, type Setup } from "./machine.ts";

const made: string[] = [];
afterAll(() => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
});

function temp(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  made.push(dir);
  return dir;
}

function bin(tools: Record<string, string | undefined>): string {
  const dir = temp("machine-bin-");
  writeTools(dir, tools);
  return dir;
}

const check = (tools: Record<string, string | undefined>, env: Record<string, string> = {}) =>
  checkMachine({ PATH: bin(tools), HOME: temp("machine-home-"), ...env });

const GITLEAKS = "install the release binary as https://github.com/Krud3/nen-harness#gitleaks says";
const NODE = "install a newer one from https://nodejs.org or with your version manager";

group("checkMachine", () => {
  test("a machine with every tool, recent enough, has them all in place", () => {
    const { present, todo } = check(FAKE_TOOLS);
    expect(present).toEqual(FAKE_TOOLS_IN_PLACE);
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
      ...FAKE_TOOLS,
      claude: fakeClaude("2.1.300"),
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
    const { todo } = check({ ...FAKE_TOOLS, socat: undefined });
    expect(todo).toEqual(["bubblewrap and socat: missing socat. The sandbox needs both: sudo apt-get install bubblewrap socat"]);
  });

  test("an SSH key that GitHub doesn't accept is left to the owner", () => {
    const { present, todo } = check({ ...FAKE_TOOLS, ssh: `echo "git@github.com: Permission denied (publickey)." >&2; exit 255` });
    expect(present).not.toContain("GitHub over SSH, for plugin updates");
    expect(todo).toEqual([
      "GitHub over SSH: no key that GitHub accepts without a prompt. Add one (https://docs.github.com/en/authentication/connecting-to-github-with-ssh), or set CLAUDE_CODE_PLUGIN_PREFER_HTTPS=1 in your shell profile, so plugin updates use HTTPS",
    ]);
  });

  test("github.com missing from known_hosts is named as that, not as a missing key", () => {
    const { todo } = check({ ...FAKE_TOOLS, ssh: `echo "Host key verification failed." >&2; exit 255` });
    expect(todo).toEqual([
      "GitHub over SSH: github.com isn't in ~/.ssh/known_hosts yet. Run ssh -T git@github.com once, check the fingerprint it shows against https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/githubs-ssh-key-fingerprints, then run this again",
    ]);
  });

  test("a tool that fails to run is left to the owner, with no version read from its error", () => {
    const result = check({ ...FAKE_TOOLS, openspec: `echo "Error: OpenSpec needs a newer Node" >&2; echo "Node.js v18.19.1" >&2; exit 1` });
    expect(result.present).not.toContain("OpenSpec 18.19.1");
    expect(result.todo).toEqual(['OpenSpec: "openspec --version" failed: Error: OpenSpec needs a newer Node']);
    expect(result.openspecReady).toBe(false);
  });

  test("OpenSpec is ready only when it runs and is recent enough", () => {
    expect(check(FAKE_TOOLS).openspecReady).toBe(true);
    expect(check({ ...FAKE_TOOLS, openspec: "echo 2.0.1" }).openspecReady).toBe(false);
    expect(check({ ...FAKE_TOOLS, openspec: undefined }).openspecReady).toBe(false);
  });

  test("a warning on stderr doesn't hide claude's output", () => {
    const claude = fakeClaude("2.1.337").replace('"mcp list")', '"mcp list") echo "warning: slow server" >&2;');
    const { present } = check({ ...FAKE_TOOLS, claude });
    expect(present).toContain("Context7, connected");
  });

  test("when claude mcp list fails, it says so instead of guessing the plugin is missing", () => {
    const claude = fakeClaude("2.1.337").replace('"mcp list")', '"mcp list") echo "boom" >&2; exit 1;');
    const { todo, servers } = check({ ...FAKE_TOOLS, claude });
    expect(todo).toEqual(['Context7: couldn\'t check it: "claude mcp list" failed: boom']);
    expect(servers).toEqual([]);
  });

  test("with CLAUDE_CODE_PLUGIN_PREFER_HTTPS set, it skips the SSH probe", () => {
    const home = temp("machine-home-");
    const marker = join(home, "ssh-ran");
    const result = checkMachine({ PATH: bin({ ...FAKE_TOOLS, ssh: `touch "${marker}"; exit 255` }), HOME: home, CLAUDE_CODE_PLUGIN_PREFER_HTTPS: "1" });
    expect(result.present).toContain("CLAUDE_CODE_PLUGIN_PREFER_HTTPS=1, so plugin updates use HTTPS");
    expect(result.todo).toEqual([]);
    expect(existsSync(marker)).toBe(false);
  });

  test("Context7 that needs a sign-in is left to the owner", () => {
    const { todo } = check({ ...FAKE_TOOLS, claude: fakeClaude("2.1.337", ["plugin:context7:context7: https://mcp.context7.com/mcp?client=claude-code-plugin (HTTP) - ! Needs authentication"]) });
    expect(todo).toEqual(["Context7: not signed in. In a Claude Code session, run /mcp, select plugin:context7:context7 and sign in"]);
  });

  test("Context7 before its plugin is installed asks for a first session", () => {
    const { todo } = check({ ...FAKE_TOOLS, claude: fakeClaude("2.1.337", ["claude.ai Gmail: https://gmailmcp.googleapis.com/mcp/v1 - ✔ Connected"]) });
    expect(todo).toEqual([
      "Context7: its plugin isn't installed yet. Start Claude Code once, so it installs the plugins the settings enable, then run this again",
    ]);
  });

  test("Context7 in any other state is named as it is", () => {
    const { todo } = check({ ...FAKE_TOOLS, claude: fakeClaude("2.1.337", ["plugin:context7:context7: https://mcp.context7.com/mcp?client=claude-code-plugin (HTTP) - ✘ Failed to connect"]) });
    expect(todo).toEqual(["Context7: ✘ Failed to connect. Check it with /mcp in a Claude Code session"]);
  });
});

function write(path: string, content: string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

const BASE = {
  permissions: { allow: ["Bash(git status)"] },
  sandbox: { enabled: true },
  enabledPlugins: { "nen@nen-harness": true, "context7@claude-plugins-official": true },
};

function setup(overrides: Partial<Setup> = {}): Setup {
  const home = temp("inventory-home-");
  return {
    home,
    config: join(home, ".claude"),
    managedDir: join(home, "etc", "claude-code"),
    base: BASE,
    settings: {},
    nen: { skills: ["kit", "orchestrate"], agents: ["task-reviewer"] },
    ...overrides,
  };
}

const takeStock = (at: Setup, tools: Record<string, string | undefined> = FAKE_TOOLS) => {
  const env = { PATH: bin(tools), HOME: at.home };
  return inventory(at, env, checkMachine(env).servers);
};

group("inventory", () => {
  test("a machine with nothing of its own has nothing to list", () => {
    expect(takeStock(setup())).toEqual([]);
  });

  test("lists the machine's own instructions, skills, agents, commands and output styles", () => {
    const at = setup();
    write(join(at.config, "CLAUDE.md"), "# Mine\n");
    write(join(at.config, "skills", "notes", "SKILL.md"), "---\nname: notes\n---\n");
    write(join(at.config, "agents", "explorer.md"), "---\nname: explorer\n---\n");
    write(join(at.config, "commands", "deploy.md"), "Deploy.\n");
    write(join(at.config, "output-styles", "terse.md"), "---\nname: terse\n---\n");
    expect(takeStock(at)).toEqual([
      "~/.claude/CLAUDE.md, which loads in every session next to nen's rules: check that they agree",
      "~/.claude/skills/notes, a personal skill",
      "~/.claude/agents/explorer.md, a personal agent",
      "~/.claude/commands/deploy.md, a personal command",
      "~/.claude/output-styles/terse.md, an output style",
    ]);
  });

  test("flags a personal skill or agent with the name of one of nen's, since both load", () => {
    const at = setup();
    write(join(at.config, "skills", "kit", "SKILL.md"), "---\nname: kit\n---\n");
    write(join(at.config, "agents", "task-reviewer.md"), "---\nname: task-reviewer\n---\n");
    expect(takeStock(at)).toEqual([
      "! ~/.claude/skills/kit, a personal skill: nen has /nen:kit too, and both load. Keep one",
      "! ~/.claude/agents/task-reviewer.md, a personal agent: nen has nen:task-reviewer too, and both load. Keep one",
    ]);
  });

  test("leaves out OpenSpec's skills, the ones synced from claude.ai and hidden folders", () => {
    const at = setup();
    write(join(at.config, "skills", "openspec-propose", "SKILL.md"), "---\nname: openspec-propose\n---\n");
    write(join(at.config, "skills", "synced", "account", "pdf", "SKILL.md"), "---\nname: pdf\n---\n");
    write(join(at.config, "skills", ".trash", "old", "SKILL.md"), "---\nname: old\n---\n");
    expect(takeStock(at)).toEqual([]);
  });

  test("lists the machine's hooks, and flags allow rules the base doesn't have", () => {
    const settings = {
      hooks: { PreToolUse: [], Stop: [] },
      permissions: { allow: ["Bash(git status)", "Bash(ls)"] },
    };
    expect(takeStock(setup({ settings }))).toEqual([
      "~/.claude/settings.json: hooks on PreToolUse, Stop",
      '! ~/.claude/settings.json: permissions.allow "Bash(ls)" isn\'t in the base. bun scripts/apply.ts prune takes it out',
    ]);
  });

  test("lists the machine's plugins outside the base, leaving out built-in ones and the current project's", () => {
    const plugins = [
      { id: "nen@nen-harness", scope: "user", enabled: true },
      { id: "context7@claude-plugins-official", scope: "user", enabled: true },
      { id: "vercel@claude-plugins-official", scope: "user", enabled: true },
      { id: "expo@claude-plugins-official", scope: "project", enabled: false },
      { id: "supabase@claude-plugins-official", scope: "local", enabled: true },
      { id: "github@claude-plugins-official", scope: "user", enabled: false },
      { id: "cc-plugin-easel@builtin", scope: "user", enabled: true },
    ];
    expect(takeStock(setup(), { ...FAKE_TOOLS, claude: fakeClaude("2.1.337", [CONTEXT7_CONNECTED], plugins) })).toEqual([
      "plugin vercel@claude-plugins-official, enabled at user scope",
      "plugin github@claude-plugins-official, disabled at user scope",
    ]);
  });

  test("reads the plugin list from stdout, whatever claude writes to stderr", () => {
    const plugins = [{ id: "vercel@claude-plugins-official", scope: "user", enabled: true }];
    const claude = fakeClaude("2.1.337", [CONTEXT7_CONNECTED], plugins).replace('"plugin list --json")', '"plugin list --json") echo "Warning: couldn\'t refresh a marketplace" >&2;');
    expect(takeStock(setup(), { ...FAKE_TOOLS, claude })).toEqual(["plugin vercel@claude-plugins-official, enabled at user scope"]);
  });

  test("lists MCP servers other than the base's Context7, and flags a second Context7", () => {
    const servers = [
      "claude.ai Gmail: https://gmailmcp.googleapis.com/mcp/v1 - ✔ Connected",
      "plugin:vercel:vercel: https://mcp.vercel.com (HTTP) - ! Needs authentication",
      "context7: npx -y @upstash/context7-mcp - ✔ Connected",
      CONTEXT7_CONNECTED,
    ];
    expect(takeStock(setup(), { ...FAKE_TOOLS, claude: fakeClaude("2.1.337", servers) })).toEqual([
      "MCP server claude.ai Gmail, ✔ Connected",
      "MCP server plugin:vercel:vercel, ! Needs authentication",
      "! MCP server context7, ✔ Connected: a second Context7 next to the plugin's. Remove one",
    ]);
  });

  test("without Claude Code it lists no plugins or MCP servers", () => {
    const at = setup();
    write(join(at.config, "CLAUDE.md"), "# Mine\n");
    expect(takeStock(at, { ...FAKE_TOOLS, claude: undefined })).toEqual([
      "~/.claude/CLAUDE.md, which loads in every session next to nen's rules: check that they agree",
    ]);
  });

  test("lists managed settings, and flags the keys they share with the base", () => {
    const at = setup();
    write(join(at.managedDir, "managed-settings.json"), JSON.stringify({ permissions: { deny: ["Bash(curl *)"] }, model: "sonnet" }));
    write(join(at.managedDir, "managed-settings.d", "10-telemetry.json"), JSON.stringify({ env: { DISABLE_TELEMETRY: "1" } }));
    write(join(at.managedDir, "managed-mcp.json"), "{}");
    write(join(at.managedDir, "CLAUDE.md"), "# Policy\n");
    const managed = "~/etc/claude-code";
    expect(takeStock(at)).toEqual([
      `! ${managed}/managed-settings.json sets permissions, which the base sets too: where they differ, the managed value wins`,
      `${managed}/managed-settings.d/10-telemetry.json, managed settings, which take precedence over yours`,
      `${managed}/managed-mcp.json, managed MCP servers`,
      `${managed}/CLAUDE.md, managed instructions that load in every session`,
    ]);
  });
});

import { afterAll, describe as group, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { CONTEXT7_CONNECTED, FAKE_TOOLS, FAKE_TOOLS_IN_PLACE, fakeAgy, fakeClaude, writeTools } from "./fake-tools.ts";
import { antigravityInventory, checkAntigravity, checkMachine, inventory, type AntigravitySetup, type Setup } from "./machine.ts";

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

const INSTALL_NEN = "agy plugin install https://github.com/Krud3/nen-harness";
const checkAgy = (agy: string | undefined, pluginVersion: string | undefined = "0.1.0") =>
  checkAntigravity({ PATH: bin({ agy }), HOME: temp("machine-home-") }, pluginVersion);

group("checkMachine without Claude Code among the machine's tools", () => {
  test("checks only what every tool needs", () => {
    const result = checkMachine({ PATH: bin(FAKE_TOOLS), HOME: temp("machine-home-") }, { claude: false });
    expect(result).toEqual({
      present: [`Bun ${Bun.version}`, "git 2.43.0", "gh 2.45.0", "Node 24.14.1", "OpenSpec 2.3.0", "gitleaks 8.30.1"],
      todo: [],
      servers: [],
      openspecReady: true,
    });
  });

  test("doesn't ask for Claude Code, the sandbox's tools or an SSH key", () => {
    const { claude: _claude, bwrap: _bwrap, socat: _socat, ssh: _ssh, ...rest } = FAKE_TOOLS;
    expect(checkMachine({ PATH: bin(rest), HOME: temp("machine-home-") }, { claude: false }).todo).toEqual([]);
  });
});

group("checkAntigravity", () => {
  test("a machine without agy gets the command that installs it", () => {
    expect(checkAgy(undefined)).toEqual({
      present: [],
      todo: ["Antigravity CLI: missing. Install it: curl -fsSL https://antigravity.google/cli/install.sh | bash"],
      kept: [],
    });
  });

  test("agy with the repo's version of the nen plugin has both in place", () => {
    expect(checkAgy(fakeAgy())).toEqual({ present: ["Antigravity CLI 1.5.30", "Antigravity: the nen plugin, 0.1.0"], todo: [], kept: [] });
  });

  test("without the nen plugin it gives the install command", () => {
    expect(checkAgy(fakeAgy([]))?.todo).toEqual([`Antigravity: the nen plugin isn't installed. Install it: ${INSTALL_NEN}`]);
  });

  test("an older copy of the nen plugin is named next to the repo's version", () => {
    expect(checkAgy(fakeAgy(), "0.2.0")?.todo).toEqual([
      `Antigravity: the nen plugin is 0.1.0 and this repo has 0.2.0. Antigravity keeps its own copy of a plugin: bring it up to date with ${INSTALL_NEN}`,
    ]);
  });

  test("a disabled nen plugin is left for the owner to enable", () => {
    const report = checkAgy(fakeAgy([{ name: "nen", enabled: false, version: "0.1.0" }]));
    expect(report?.todo).toEqual(["Antigravity: the nen plugin is disabled. Enable it: agy plugin enable nen"]);
  });

  test("lists the machine's other plugins as kept", () => {
    const report = checkAgy(fakeAgy([{ name: "nen", enabled: true, version: "0.1.0" }, { name: "firebase", enabled: true }, { name: "old", enabled: false }]));
    expect(report?.kept).toEqual(["Antigravity plugin firebase, enabled", "Antigravity plugin old, disabled"]);
  });

  test("a plugin list that fails or isn't a list is reported with the command", () => {
    expect(checkAgy(fakeAgy("echo boom >&2; exit 3"))?.todo).toEqual(['Antigravity: its plugins are unknown: "agy plugin list --json" failed: boom']);
    expect(checkAgy(fakeAgy("echo not-json"))?.todo).toEqual(['Antigravity: its plugins are unknown: "agy plugin list --json" failed: not-json']);
  });
});

function antigravitySetup(overrides: Partial<AntigravitySetup> = {}): AntigravitySetup {
  const home = temp("antigravity-home-");
  return { home, gemini: join(home, ".gemini"), rulesDirs: ["/repo/user/rules", "/repo/user/antigravity/rules"], hooks: { base: { "nen-guard": {} }, machine: {} }, base: { permissions: { allow: ["command(nproc)"] } }, settings: {}, ...overrides };
}

group("antigravityInventory", () => {
  test("a machine with nothing of its own has nothing to list", () => {
    expect(antigravityInventory(antigravitySetup(), { entries: [{ path: "/repo/user/rules" }, { path: "/repo/user/antigravity/rules" }] })).toEqual([]);
  });

  test("lists the instructions and rules that load next to nen's, and the allow rules outside the base", () => {
    const at = antigravitySetup({ settings: { permissions: { allow: ["command(nproc)", "command(ls)"] } }, hooks: { base: { "nen-guard": {} }, machine: { "nen-guard": {}, "my-linter": {} } } });
    write(join(at.gemini, "GEMINI.md"), "# Mine\n");
    write(join(at.gemini, "config", "AGENTS.md"), "# Mine\n");
    write(join(at.gemini, "config", "rules", "style.md"), "---\ntrigger: always_on\n---\n");
    write(join(at.gemini, "config", "rules", "notes.txt"), "not a rule\n");
    const manifest = { entries: [{ path: "/repo/user/rules" }, { path: join(at.home, "work", "rules") }, { path: "/repo/user/antigravity/rules" }] };
    expect(antigravityInventory(at, manifest)).toEqual([
      "~/.gemini/GEMINI.md, which loads in every session next to nen's rules: check that they agree",
      "~/.gemini/config/AGENTS.md, which loads in every session next to nen's rules: check that they agree",
      "~/.gemini/config/rules/style.md, which loads next to nen's rules: check that they agree",
      "~/.gemini/config/rules.json: ~/work/rules, rules that load next to nen's: check that they agree",
      "~/.gemini/config/hooks.json: my-linter, a hook of this machine's own, which runs next to nen's",
      '! ~/.gemini/antigravity-cli/settings.json: permissions.allow "command(ls)" isn\'t in the base. bun scripts/apply.ts prune takes it out',
    ]);
  });
});

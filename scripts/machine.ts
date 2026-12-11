import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, join, sep } from "node:path";
import { isObject, type Json, type JsonObject } from "./settings-merge.ts";

export type Env = Record<string, string | undefined>;
export type McpServer = { name: string; target: string; status: string };
export type MachineReport = { present: string[]; todo: string[]; servers: McpServer[] };
export type Setup = {
  home: string;
  config: string;
  managedDir: string;
  base: JsonObject;
  settings: JsonObject;
  nen: { skills: string[]; agents: string[] };
  prune: boolean;
};

type Output = { code: number; text: string };
type Finding = { ok: boolean; line: string };

type Tool = {
  name: string;
  command: string;
  args: string[];
  install: string;
  minimum?: { version: string; neededBy: string; update: string };
};

const NODE_FIX = "install a newer one from https://nodejs.org or with your version manager";
const GITLEAKS_FIX = "install the release binary as https://github.com/Krud3/nen-harness#gitleaks says";
const OPENSPEC_INSTALL = "npm install -g @fission-ai/openspec@latest";
const HTTPS_FALLBACK = "set CLAUDE_CODE_PLUGIN_PREFER_HTTPS=1 in your shell profile, so plugin updates use HTTPS";
const SSH_PROBE = ["-T", "-o", "BatchMode=yes", "-o", "ConnectTimeout=5", "git@github.com"];
const CONTEXT7_PLUGIN = "plugin:context7";
const CONTEXT7 = `${CONTEXT7_PLUGIN}:context7`;

const CLAUDE: Tool = {
  name: "Claude Code",
  command: "claude",
  args: ["--version"],
  install: "Install it: curl -fsSL https://claude.ai/install.sh | bash",
  minimum: { version: "2.1.315", neededBy: "the settings base", update: ". Update it: claude update" },
};

const TOOLS_AFTER_BUN: Tool[] = [
  { name: "git", command: "git", args: ["--version"], install: "Install it: sudo apt-get install git" },
  { name: "gh", command: "gh", args: ["--version"], install: "Install it as https://github.com/cli/cli/blob/trunk/docs/install_linux.md says" },
];

const TOOLS_AFTER_SANDBOX: Tool[] = [
  {
    name: "Node",
    command: "node",
    args: ["--version"],
    install: `OpenSpec needs 22.20.0 or later: ${NODE_FIX}`,
    minimum: { version: "22.20.0", neededBy: "OpenSpec", update: `: ${NODE_FIX}` },
  },
  {
    name: "OpenSpec",
    command: "openspec",
    args: ["--version"],
    install: `Install it: ${OPENSPEC_INSTALL}`,
    minimum: { version: "2.1.0", neededBy: "the kit", update: `. Update it: ${OPENSPEC_INSTALL}` },
  },
  {
    name: "gitleaks",
    command: "gitleaks",
    args: ["version"],
    install: `The kit's pre-commit hook needs it: ${GITLEAKS_FIX}`,
    minimum: { version: "8.19.0", neededBy: "the kit's pre-commit hook", update: `: ${GITLEAKS_FIX}` },
  },
];

type Run = (command: string, args: string[], timeout?: number) => Output | null;

function runner(env: Env): Run {
  return (command, args, timeout = 15_000) => {
    const path = Bun.which(command, { PATH: env.PATH ?? "" });
    if (path === null) return null;
    const result = Bun.spawnSync([path, ...args], { env, stdin: "ignore", timeout });
    return { code: result.exitCode ?? -1, text: `${result.stdout.toString()}${result.stderr.toString()}` };
  };
}

function versionIn(text: string): string | undefined {
  return text.match(/\d+\.\d+(?:\.\d+)?/)?.[0];
}

function older(version: string, minimum: string): boolean {
  const have = version.split(".").map(Number);
  const need = minimum.split(".").map(Number);
  for (let index = 0; index < need.length; index++) {
    const a = have[index] ?? 0;
    const b = need[index] ?? 0;
    if (a !== b) return a < b;
  }
  return false;
}

function checkTool(tool: Tool, run: Run): Finding {
  const output = run(tool.command, tool.args);
  if (output === null) return { ok: false, line: `${tool.name}: missing. ${tool.install}` };
  const version = versionIn(output.text);
  if (version === undefined) return { ok: true, line: tool.name };
  if (tool.minimum && older(version, tool.minimum.version)) {
    const { version: needed, neededBy, update } = tool.minimum;
    return { ok: false, line: `${tool.name} ${version} is older than ${needed}, which ${neededBy} needs${update}` };
  }
  return { ok: true, line: `${tool.name} ${version}` };
}

const onPath = (command: string, env: Env) => Bun.which(command, { PATH: env.PATH ?? "" }) !== null;

function checkSandbox(env: Env): Finding {
  const missing = [
    { name: "bubblewrap", command: "bwrap" },
    { name: "socat", command: "socat" },
  ]
    .filter(({ command }) => !onPath(command, env))
    .map(({ name }) => name);
  if (missing.length === 0) return { ok: true, line: "bubblewrap and socat, for the sandbox" };
  return {
    ok: false,
    line: `bubblewrap and socat: missing ${missing.join(" and ")}. The sandbox needs both: sudo apt-get install bubblewrap socat`,
  };
}

function checkGitHub(env: Env, run: Run): Finding {
  if (env.CLAUDE_CODE_PLUGIN_PREFER_HTTPS === "1") return { ok: true, line: "CLAUDE_CODE_PLUGIN_PREFER_HTTPS=1, so plugin updates use HTTPS" };
  const output = run("ssh", SSH_PROBE);
  if (output === null) {
    return { ok: false, line: `GitHub over SSH: ssh is missing. Install it: sudo apt-get install openssh-client. Or ${HTTPS_FALLBACK}` };
  }
  if (output.text.includes("successfully authenticated")) return { ok: true, line: "GitHub over SSH, for plugin updates" };
  return {
    ok: false,
    line: `GitHub over SSH: no key that GitHub accepts without a prompt. Add one (https://docs.github.com/en/authentication/connecting-to-github-with-ssh), or ${HTTPS_FALLBACK}`,
  };
}

function listServers(run: Run): McpServer[] {
  const output = run("claude", ["mcp", "list"], 60_000);
  if (output === null) return [];
  const servers: McpServer[] = [];
  for (const line of output.text.split("\n")) {
    const match = line.match(/^(.+?): (.+) - (.+)$/);
    if (match) servers.push({ name: match[1]!, target: match[2]!, status: match[3]!.trim() });
  }
  return servers;
}

function checkContext7(servers: McpServer[]): Finding {
  const server = servers.find(({ name }) => name === CONTEXT7);
  if (server === undefined) {
    return { ok: false, line: "Context7: its plugin isn't installed yet. Start Claude Code once, so it installs the plugins the settings enable, then run this again" };
  }
  if (server.status.includes("Connected")) return { ok: true, line: "Context7, connected" };
  if (server.status.includes("Needs authentication")) {
    return { ok: false, line: `Context7: not signed in. In a Claude Code session, run /mcp, select ${CONTEXT7} and sign in` };
  }
  return { ok: false, line: `Context7: ${server.status}. Check it with /mcp in a Claude Code session` };
}

export function checkMachine(env: Env): MachineReport {
  const run = runner(env);
  const claudeInstalled = onPath(CLAUDE.command, env);
  const servers = claudeInstalled ? listServers(run) : [];
  const findings: Finding[] = [
    checkTool(CLAUDE, run),
    { ok: true, line: `Bun ${Bun.version}` },
    ...TOOLS_AFTER_BUN.map((tool) => checkTool(tool, run)),
    checkSandbox(env),
    ...TOOLS_AFTER_SANDBOX.map((tool) => checkTool(tool, run)),
    checkGitHub(env, run),
    ...(claudeInstalled ? [checkContext7(servers)] : []),
  ];
  return {
    present: findings.filter((finding) => finding.ok).map((finding) => finding.line),
    todo: findings.filter((finding) => !finding.ok).map((finding) => finding.line),
    servers,
  };
}

export function homeRelative(path: string, home: string): string {
  if (path === home) return "~";
  return path.startsWith(`${home}${sep}`) ? `~${path.slice(home.length)}` : path;
}

const entries = (dir: string) => (existsSync(dir) ? readdirSync(dir, { withFileTypes: true }) : []);

function markdownFiles(dir: string): string[] {
  const found: string[] = [];
  for (const entry of entries(dir)) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...markdownFiles(path));
    else if (entry.name.endsWith(".md")) found.push(path);
  }
  return found.sort();
}

function personalLines(at: Setup, show: (path: string) => string): string[] {
  const lines: string[] = [];
  const claudeMd = join(at.config, "CLAUDE.md");
  if (existsSync(claudeMd)) lines.push(`${show(claudeMd)}, which loads in every session next to nen's rules: check that they agree`);

  const skillsDir = join(at.config, "skills");
  for (const entry of entries(skillsDir).sort((a, b) => a.name.localeCompare(b.name))) {
    const path = join(skillsDir, entry.name);
    if (entry.name.startsWith("openspec") || !existsSync(join(path, "SKILL.md"))) continue;
    const clash = at.nen.skills.includes(entry.name);
    lines.push(clash ? `! ${show(path)}, a personal skill: nen has /nen:${entry.name} too, and both load. Keep one` : `${show(path)}, a personal skill`);
  }
  for (const path of markdownFiles(join(at.config, "agents"))) {
    const name = basename(path, ".md");
    const clash = at.nen.agents.includes(name);
    lines.push(clash ? `! ${show(path)}, a personal agent: nen has nen:${name} too, and both load. Keep one` : `${show(path)}, a personal agent`);
  }
  for (const path of markdownFiles(join(at.config, "commands"))) lines.push(`${show(path)}, a personal command`);
  for (const path of markdownFiles(join(at.config, "output-styles"))) lines.push(`${show(path)}, an output style`);
  return lines;
}

function settingsLines(at: Setup, show: (path: string) => string): string[] {
  const file = show(join(at.config, "settings.json"));
  const lines: string[] = [];
  const hooks = at.settings.hooks;
  if (isObject(hooks) && Object.keys(hooks).length > 0) lines.push(`${file}: hooks on ${Object.keys(hooks).join(", ")}`);
  if (at.prune) return lines;
  const allowed = (settings: JsonObject) => {
    const permissions = settings.permissions;
    const allow = isObject(permissions) ? permissions.allow : undefined;
    return Array.isArray(allow) ? allow.filter((rule): rule is string => typeof rule === "string") : [];
  };
  const base = new Set(allowed(at.base));
  for (const rule of allowed(at.settings)) {
    if (!base.has(rule)) lines.push(`! ${file}: permissions.allow ${JSON.stringify(rule)} isn't in the base. bun scripts/apply.ts prune takes it out`);
  }
  return lines;
}

function pluginLines(at: Setup, run: Run): string[] {
  const output = run("claude", ["plugin", "list", "--json"], 60_000);
  if (output === null) return [];
  let list: Json;
  try {
    list = JSON.parse(output.text);
  } catch {
    return [`claude plugin list --json gave no list: ${output.text.trim()}`];
  }
  if (!Array.isArray(list)) return [];
  const enabled = isObject(at.base.enabledPlugins) ? Object.keys(at.base.enabledPlugins) : [];
  const lines: string[] = [];
  for (const plugin of list) {
    if (!isObject(plugin) || typeof plugin.id !== "string") continue;
    if (plugin.id.endsWith("@builtin") || enabled.includes(plugin.id)) continue;
    lines.push(`plugin ${plugin.id}, ${plugin.enabled === true ? "enabled" : "disabled"} at ${String(plugin.scope)} scope`);
  }
  return lines;
}

function serverLines(list: McpServer[]): string[] {
  const lines: string[] = [];
  for (const { name, target, status } of list) {
    if (name.startsWith(`${CONTEXT7_PLUGIN}:`)) continue;
    const isContext7 = /context7/i.test(`${name} ${target}`);
    lines.push(
      isContext7 ? `! MCP server ${name}, ${status}: a second Context7 next to the plugin's. Remove one` : `MCP server ${name}, ${status}`,
    );
  }
  return lines;
}

function managedLines(at: Setup, show: (path: string) => string): string[] {
  const lines: string[] = [];
  const settingsFiles = [
    join(at.managedDir, "managed-settings.json"),
    ...entries(join(at.managedDir, "managed-settings.d"))
      .filter((entry) => entry.name.endsWith(".json"))
      .map((entry) => join(at.managedDir, "managed-settings.d", entry.name))
      .sort(),
  ];
  for (const path of settingsFiles) {
    if (!existsSync(path)) continue;
    let keys: string[] = [];
    try {
      const parsed: Json = JSON.parse(readFileSync(path, "utf8"));
      if (isObject(parsed)) keys = Object.keys(parsed);
    } catch {
      lines.push(`! ${show(path)}, managed settings that aren't valid JSON`);
      continue;
    }
    const shared = keys.filter((key) => key in at.base);
    lines.push(
      shared.length > 0
        ? `! ${show(path)} sets ${shared.join(", ")}, which the base sets too: where they differ, the managed value wins`
        : `${show(path)}, managed settings, which take precedence over yours`,
    );
  }
  const mcp = join(at.managedDir, "managed-mcp.json");
  if (existsSync(mcp)) lines.push(`${show(mcp)}, managed MCP servers`);
  const claudeMd = join(at.managedDir, "CLAUDE.md");
  if (existsSync(claudeMd)) lines.push(`${show(claudeMd)}, managed instructions that load in every session`);
  return lines;
}

export function inventory(at: Setup, env: Env, servers: McpServer[]): string[] {
  const show = (path: string) => homeRelative(path, at.home);
  const run = runner(env);
  const claudeInstalled = onPath(CLAUDE.command, env);
  return [
    ...personalLines(at, show),
    ...settingsLines(at, show),
    ...(claudeInstalled ? pluginLines(at, run) : []),
    ...serverLines(servers),
    ...managedLines(at, show),
  ];
}

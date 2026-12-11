export type Env = Record<string, string | undefined>;
export type MachineReport = { present: string[]; todo: string[] };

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
const CONTEXT7 = "plugin:context7:context7";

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

function checkContext7(run: Run): Finding {
  const output = run("claude", ["mcp", "get", CONTEXT7], 60_000);
  if (output === null) return { ok: false, line: "Context7: Claude Code is missing" };
  if (output.text.includes("No MCP server named")) {
    return { ok: false, line: "Context7: its plugin isn't installed yet. Start Claude Code once, so it installs the plugins the settings enable, then run this again" };
  }
  const status = output.text.match(/Status:\s*(.+)/)?.[1]?.trim() ?? "no status";
  if (status.includes("Connected")) return { ok: true, line: "Context7, connected" };
  if (status.includes("Needs authentication")) {
    return { ok: false, line: `Context7: not signed in. In a Claude Code session, run /mcp, select ${CONTEXT7} and sign in` };
  }
  return { ok: false, line: `Context7: ${status}. Check it with /mcp in a Claude Code session` };
}

export function checkMachine(env: Env): MachineReport {
  const run = runner(env);
  const findings: Finding[] = [
    checkTool(CLAUDE, run),
    { ok: true, line: `Bun ${Bun.version}` },
    ...TOOLS_AFTER_BUN.map((tool) => checkTool(tool, run)),
    checkSandbox(env),
    ...TOOLS_AFTER_SANDBOX.map((tool) => checkTool(tool, run)),
    checkGitHub(env, run),
    ...(onPath(CLAUDE.command, env) ? [checkContext7(run)] : []),
  ];
  return {
    present: findings.filter((finding) => finding.ok).map((finding) => finding.line),
    todo: findings.filter((finding) => !finding.ok).map((finding) => finding.line),
  };
}

import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, join, relative, resolve } from "node:path";
import { parseArgs } from "node:util";
import { applyBase, describe, isObject, type Json, type JsonObject } from "../../scripts/settings-merge.ts";
import { machineChoice, TOOL_NAMES, TOOLS, type Tool as CodingTool } from "../../scripts/tools.ts";

const USAGE = `Usage: bun kit.ts [--write] [--frontend <glob>... [--frontend-architecture <name>]] [--backend <glob>... --backend-architecture <name>] [--docker] [--dev] [--plugin <id>]... [repo]

  Shows what the per-repo kit would add to <repo>, the current folder by
  default. With --write it adds it. It never overwrites a file: the project's
  settings are merged, and every other file is created only when it's missing.
  It writes the files of the tools this machine uses, Claude Code,
  Antigravity's CLI or both: the choice bun scripts/apply.ts --tools saved, or
  the tools it finds installed.

  --frontend <glob>        a rule for the frontend's files: semantic tokens and the mockup checklist
  --frontend-architecture  the frontend's architecture: fsd writes the Feature-Sliced Design rule;
                           framework, for a framework's own conventions, or other write a stub to
                           fill in with the owner. Leave it out for a frontend moving to FSD
  --backend <glob>         the backend's files, which the architecture rule applies to
  --backend-architecture   the backend's architecture: hexagonal writes the hexagonal rule; framework,
                           for a framework's own conventions, or other write a stub to fill in with the owner
  --docker                 in Claude Code, allow docker compose, and run Docker and scripts/check.sh outside the sandbox
  --dev                    scripts/dev/up.sh, test.sh and clean.sh, for a project with local services
  --plugin <id>            turn on a Claude Code plugin for this project, such as vercel@claude-plugins-official`;

const TEMPLATES = join(import.meta.dir, "templates");
const README = "https://github.com/Krud3/nen-harness";
const OPENSPEC_MINIMUM = [2, 1, 0];
const FLOW_SCHEMA = "tdd-orchestrated";
const OPENSPEC_UPGRADE = "npm install -g @fission-ai/openspec@latest, which needs Node 22.20 or later";
const OPENSPEC_LEGACY_PATHS = [".claude/commands/openspec/", "openspec/AGENTS.md"];
const OPENSPEC_LEGACY_MARKED = ["CLAUDE.md", "AGENTS.md"];
const OPENSPEC_LEGACY_MARKER = "OPENSPEC:START";
const OPENSPEC_LEGACY_PROJECT = "openspec/project.md";
const SETTINGS = ".claude/settings.json";
const RULES = ".claude/rules";
const RULES_MANIFEST = ".agents/rules.json";
const SHARED_INSTRUCTIONS = "AGENTS.md";
const CLAUDE_INSTRUCTIONS = ["CLAUDE.md", ".claude/CLAUDE.md"];
const IMPORTS_SHARED = /^@(\.\.?\/)?AGENTS\.md[ \t]*$/m;
const OPENSPEC_TOOL: Record<CodingTool, string> = { claude: "claude", agy: "antigravity-cli" };
const HOOKS = ".githooks";
const PLUGIN_ID = /^[^@\s]+@[^@\s]+$/;
const DEV_SCRIPTS = [
  { name: "up.sh", detail: "the template: start the services and apply the migrations, from the main checkout" },
  { name: "test.sh", detail: "the template: run the tests named, or the full suite with none, on this checkout's test database" },
  { name: "clean.sh", detail: "the template: remove this project's test leftovers, and with --all reset the development database" },
];

const IGNORE_RULES = [
  { line: ".claude/worktrees/", probes: [".claude/worktrees/x"] },
  { line: ".claude/settings.local.json", probes: [".claude/settings.local.json"] },
  { line: "CLAUDE.local.md", probes: ["CLAUDE.local.md"] },
  { line: ".env*", probes: [".env", ".env.local", ".env.development.local", ".env.production"] },
];

export class KitError extends Error {}

class UnreadableError extends Error {}

export type Tools = { has: (tool: string) => boolean; openspecVersion: () => string | undefined; schemaBuilt: (name: string) => boolean };

export type Item =
  | { kind: "add"; target: string; detail: string; write: () => void }
  | { kind: "present"; target: string }
  | { kind: "note"; text: string };

export type ApplyResult = { done: string[]; failed: { target: string; reason: string }[] };

export type Variants = {
  frontend: string[];
  frontendArchitecture: string | undefined;
  backend: string[];
  backendArchitecture: string | undefined;
  docker: boolean;
  dev: boolean;
  plugins: string[];
};

export const NO_VARIANTS: Variants = { frontend: [], frontendArchitecture: undefined, backend: [], backendArchitecture: undefined, docker: false, dev: false, plugins: [] };

type Side = "frontend" | "backend";
type Architecture = { template: string; detail: string };

const STUBS: Record<string, Architecture> = {
  framework: { template: "architecture-stub.md", detail: "a stub: write the framework's conventions into it with the owner" },
  other: { template: "architecture-stub.md", detail: "a stub: write the chosen architecture into it with the owner" },
};

const ARCHITECTURES: Record<Side, Record<string, Architecture>> = {
  frontend: { fsd: { template: "architecture-fsd.md", detail: "Feature-Sliced Design, from the template: fill in its layout and test lines" }, ...STUBS },
  backend: { hexagonal: { template: "architecture-hexagonal.md", detail: "hexagonal, from the template: fill in its startup, layout and test lines" }, ...STUBS },
};

const GLOB_EXAMPLES: Record<Side, string> = { frontend: "src/**/*.{ts,tsx}", backend: "src/**/*.ts" };

const chosen = (variants: Variants, side: Side) => (side === "frontend" ? variants.frontendArchitecture : variants.backendArchitecture);

function choices(side: Side): string {
  const names = Object.keys(ARCHITECTURES[side]);
  return `${names.slice(0, -1).join(", ")} or ${names.at(-1)}`;
}

function git(root: string, args: string[], config: string[] = []): { status: number; stdout: string } {
  const result = spawnSync("git", [...config, "-C", root, ...args], { encoding: "utf8" });
  return { status: result.status ?? 1, stdout: result.stdout ?? "" };
}

function isIgnored(root: string, path: string): boolean {
  return git(root, ["check-ignore", "-q", "--no-index", path], ["-c", "core.excludesFile=/dev/null"]).status === 0;
}

function blocked(error: unknown): boolean {
  const code = (error as { code?: string }).code;
  const text = error instanceof Error ? error.message : String(error);
  return code === "EROFS" || code === "EACCES" || code === "EPERM" || /read-only file system|permission denied/i.test(text);
}

function readText(root: string, path: string): string | undefined {
  const full = join(root, path);
  if (!existsSync(full)) return undefined;
  try {
    return readFileSync(full, "utf8");
  } catch (error) {
    if (!blocked(error)) throw error;
    throw new UnreadableError(
      `can't read ${path} here: the sandbox or the file's permissions block it. Run the kit outside the sandbox to check it.`,
    );
  }
}

function template(name: string): string {
  return readFileSync(join(TEMPLATES, name), "utf8").replace(/^# nen:include (\S+)\n/gm, (_, included: string) => template(included));
}

function writeFile(root: string, path: string, text: string, mode?: number): void {
  const full = join(root, path);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, text);
  if (mode !== undefined) chmodSync(full, mode);
}

function missingIgnoreLines(root: string): string[] {
  const lines = IGNORE_RULES.filter((rule) => rule.probes.some((probe) => !isIgnored(root, probe))).map((rule) => rule.line);
  return lines.includes(".env*") ? [...lines, "!.env.example"] : lines;
}

function gitignoreItems(root: string, lines: string[]): Item[] {
  const items: Item[] = [];
  if (!lines.includes(".env*") && isIgnored(root, ".env.example")) {
    items.push({ kind: "note", text: ".gitignore ignores .env.example, which should be committed with the variable names and no values." });
  }
  if (isIgnored(root, SETTINGS)) {
    items.push({
      kind: "note",
      text: ".gitignore ignores all of .claude/, so the project's settings, rules and agents stay out of git. The kit leaves that line to the owner.",
    });
  }
  if (lines.length === 0) return [...items, { kind: "present", target: ".gitignore" }];
  const write = () => {
    const current = readText(root, ".gitignore") ?? "";
    const separator = current === "" || current.endsWith("\n") ? "" : "\n";
    writeFile(root, ".gitignore", `${current}${separator}${lines.join("\n")}\n`);
  };
  return [{ kind: "add", target: ".gitignore", detail: lines.join(", "), write }, ...items];
}

function ignoredEnvFiles(root: string, addingEnvRule: boolean): string[] {
  const extra = addingEnvRule ? ["--exclude=.env*"] : [];
  const listed = git(root, ["ls-files", "-z", "--others", "--ignored", "--exclude-standard", ...extra, "--directory"]).stdout;
  return listed
    .split("\0")
    .filter((path) => path !== "" && !path.endsWith("/"))
    .filter((path) => /^\.env(\..+)?$/.test(basename(path)) && basename(path) !== ".env.example")
    .sort();
}

function worktreeIncludeItems(root: string, addingEnvRule: boolean): Item[] {
  const envFiles = ignoredEnvFiles(root, addingEnvRule);
  if (envFiles.length === 0) return [];
  const current = readText(root, ".worktreeinclude");
  if (current === undefined) {
    const write = () => writeFile(root, ".worktreeinclude", `${envFiles.join("\n")}\n`);
    return [{ kind: "add", target: ".worktreeinclude", detail: envFiles.join(", "), write }];
  }
  const listed = new Set(current.split("\n").map((line) => line.trim()));
  const missing = envFiles.filter((path) => !listed.has(path));
  if (missing.length === 0) return [{ kind: "present", target: ".worktreeinclude" }];
  return [
    {
      kind: "note",
      text: `.worktreeinclude doesn't list ${missing.join(", ")}, so worktrees Claude creates won't get a copy.`,
    },
  ];
}

function settingsBase(variants: Variants): JsonObject {
  const parts: JsonObject[] = [JSON.parse(template("settings.json"))];
  if (variants.docker) parts.push(JSON.parse(template("settings.docker.json")));
  if (variants.dev) parts.push(JSON.parse(template("settings.dev.json")));
  if (variants.plugins.length > 0) parts.push({ enabledPlugins: Object.fromEntries(variants.plugins.map((plugin) => [plugin, true])) });
  return parts.reduce<JsonObject>((base, part) => applyBase(base, part, []).settings, {});
}

function mergedJsonItems(root: string, target: string, base: JsonObject): Item[] {
  const text = readText(root, target);
  let current: Json = {};
  if (text !== undefined) {
    try {
      current = JSON.parse(text);
    } catch {
      throw new KitError(`${target} isn't valid JSON: fix it, then run the kit again.`);
    }
  }
  if (!isObject(current)) throw new KitError(`${target} isn't a JSON object: fix it, then run the kit again.`);
  const result = applyBase(current, base, []);
  const items: Item[] = result.conflicts.map((conflict) => ({
    kind: "note",
    text: `${target}: ${conflict.path.join(".")} is ${JSON.stringify(conflict.machine)}, and the kit's value is ${JSON.stringify(conflict.base)}. The project's value stays.`,
  }));
  const added = result.added.filter((entry) => entry.kind !== "container");
  if (added.length === 0) return [{ kind: "present", target }, ...items];
  const write = () => writeFile(root, target, `${JSON.stringify(result.settings, null, 2)}\n`);
  return [{ kind: "add", target, detail: added.map(describe).join(", "), write }, ...items];
}

function settingsItems(root: string, variants: Variants, uses: CodingTool[]): Item[] {
  if (uses.includes("claude")) return mergedJsonItems(root, SETTINGS, settingsBase(variants));
  if (!variants.docker && variants.plugins.length === 0) return [];
  return [
    {
      kind: "note",
      text: `${SETTINGS} is Claude Code's, which isn't among this machine's tools, so --docker and --plugin add nothing here.`,
    },
  ];
}

function templateItem(root: string, target: string, name: string, detail: string, mode?: number): Item {
  if (existsSync(join(root, target))) return { kind: "present", target };
  return { kind: "add", target, detail, write: () => writeFile(root, target, template(name), mode) };
}

function scriptItems(root: string, target: string, name: string, detail: string): Item[] {
  const item = templateItem(root, target, name, detail, 0o755);
  if (item.kind === "present" && (statSync(join(root, target)).mode & 0o111) === 0) {
    return [item, { kind: "note", text: `${target} isn't executable: run chmod +x ${target}.` }];
  }
  return [item];
}

function devScriptItems(root: string, variants: Variants): Item[] {
  if (!variants.dev) return [];
  return DEV_SCRIPTS.flatMap(({ name, detail }) => scriptItems(root, `scripts/dev/${name}`, `dev/${name}`, detail));
}

type Rule = { name: string; globs: string[]; template: string; detail: string; subject: string };

function ruleScope(rule: Rule, uses: CodingTool[]): string {
  const paths = rule.globs.map((glob) => `  - ${JSON.stringify(glob)}\n`).join("");
  if (!uses.includes("agy")) return paths;
  const description = `${rule.subject}. Apply when reading or changing files that match ${rule.globs.join(", ")}.`;
  return `${paths}trigger: model_decision\ndescription: ${JSON.stringify(description)}\n`;
}

function ruleItems(root: string, rule: Rule, uses: CodingTool[]): Item[] {
  const target = `${RULES}/${rule.name}`;
  if (existsSync(join(root, target))) return [{ kind: "present", target }];
  const write = () => writeFile(root, target, template(rule.template).replace("# nen:paths\n", ruleScope(rule, uses)));
  return [{ kind: "add", target, detail: `${rule.detail}, for ${rule.globs.join(", ")}`, write }];
}

function frontendRuleItems(root: string, variants: Variants, uses: CodingTool[]): Item[] {
  if (variants.frontend.length === 0) return [];
  const rule: Rule = {
    name: "frontend.md",
    globs: variants.frontend,
    template: "frontend.md",
    detail: "semantic tokens and the mockup checklist",
    subject: "The frontend's semantic tokens and mockup checklist",
  };
  return ruleItems(root, rule, uses);
}

function architectureRuleItems(root: string, variants: Variants, side: Side, uses: CodingTool[]): Item[] {
  const name = chosen(variants, side);
  const architecture = name === undefined ? undefined : ARCHITECTURES[side][name];
  if (architecture === undefined) return [];
  return ruleItems(root, { name: `architecture-${side}.md`, globs: variants[side], ...architecture, subject: `The ${side}'s architecture` }, uses);
}

function frontmatter(text: string): string | undefined {
  return /^---\n([\s\S]*?)\n---[ \t]*(\n|$)/.exec(text)?.[1];
}

function untriggeredRuleItems(root: string): Item[] {
  const folder = join(root, RULES);
  if (!existsSync(folder)) return [];
  return readdirSync(folder)
    .filter((name) => name.endsWith(".md"))
    .sort()
    .filter((name) => !/^trigger:/m.test(frontmatter(readText(root, `${RULES}/${name}`) ?? "") ?? ""))
    .map((name) => ({
      kind: "note",
      text: `${RULES}/${name} has no trigger in its frontmatter, so Antigravity drops it without a message: add trigger: model_decision with a description that says when the rule applies, or trigger: always_on.`,
    }));
}

function ruleFolderItems(root: string, variants: Variants, uses: CodingTool[]): Item[] {
  const rules = [
    ...frontendRuleItems(root, variants, uses),
    ...architectureRuleItems(root, variants, "frontend", uses),
    ...architectureRuleItems(root, variants, "backend", uses),
  ];
  if (!uses.includes("agy")) return rules;
  if (rules.length === 0 && !existsSync(join(root, RULES))) return [];
  return [...rules, ...reported(() => mergedJsonItems(root, RULES_MANIFEST, { entries: [{ path: RULES }] })), ...reported(() => untriggeredRuleItems(root))];
}

function workflowItems(root: string): Item[] {
  const urls = git(root, ["remote", "-v"])
    .stdout.split("\n")
    .map((line) => line.split(/\s+/)[1])
    .filter((url): url is string => url !== undefined && url !== "");
  if (urls.length > 0 && !urls.some((url) => url.includes("github.com"))) {
    return [
      {
        kind: "note",
        text: `The repo isn't on GitHub (${urls[0]}), so the kit adds no .github/workflows/check.yml: set up the host's CI to run scripts/check.sh.`,
      },
    ];
  }
  return [templateItem(root, ".github/workflows/check.yml", "check.yml", "runs scripts/check.sh on every pull request")];
}

function preCommitItems(root: string): Item[] {
  const target = `${HOOKS}/pre-commit`;
  const current = readText(root, target);
  if (current === undefined) return [templateItem(root, target, "pre-commit", "runs gitleaks on the staged changes", 0o755)];
  if (current.includes("gitleaks")) return [{ kind: "present", target }];
  return [
    {
      kind: "note",
      text: `${target} has no secret scan: add gitleaks git --pre-commit --redact --staged --verbose to it.`,
    },
  ];
}

function hooksPathItems(root: string): Item[] {
  const current = git(root, ["config", "--get", "core.hooksPath"]).stdout.trim();
  if (current === HOOKS) return [{ kind: "present", target: "core.hooksPath" }];
  if (current !== "") {
    return [
      {
        kind: "note",
        text: `core.hooksPath is ${current}, so git runs the hooks there, not in ${HOOKS}/: move the gitleaks hook there or change the setting.`,
      },
    ];
  }
  const commonDir = resolve(root, git(root, ["rev-parse", "--git-common-dir"]).stdout.trim());
  const hooksDir = join(commonDir, "hooks");
  const active = existsSync(hooksDir) ? readdirSync(hooksDir).filter((name) => !name.endsWith(".sample")) : [];
  if (active.length > 0) {
    return active.map((name) => ({
      kind: "note",
      text: `${relative(root, join(hooksDir, name))} is a hook git runs today, and pointing core.hooksPath at ${HOOKS}/ would stop it: move it to ${HOOKS}/ first, then run the kit again.`,
    }));
  }
  const write = () => {
    execFileSync("git", ["-C", root, "config", "core.hooksPath", HOOKS], { stdio: ["ignore", "ignore", "pipe"] });
  };
  return [{ kind: "add", target: "core.hooksPath", detail: `git config core.hooksPath ${HOOKS}`, write }];
}

function versionAtLeast(version: string, minimum: number[]): boolean {
  const match = /(\d+)\.(\d+)\.(\d+)/.exec(version);
  if (!match) return false;
  const parts = [Number(match[1]), Number(match[2]), Number(match[3])];
  for (let index = 0; index < 3; index++) {
    if (parts[index] !== minimum[index]) return parts[index] > minimum[index];
  }
  return true;
}

function toolItems(tools: Tools): Item[] {
  const items: Item[] = [];
  if (!tools.has("gitleaks")) {
    items.push({
      kind: "note",
      text: `gitleaks isn't installed, so the pre-commit hook will stop every commit: install it with the steps in ${README}#gitleaks.`,
    });
  }
  if (!tools.has("openspec")) {
    items.push({ kind: "note", text: `OpenSpec isn't installed: ${OPENSPEC_UPGRADE}.` });
    return items;
  }
  const version = tools.openspecVersion();
  if (version === undefined || !versionAtLeast(version, OPENSPEC_MINIMUM)) {
    items.push({
      kind: "note",
      text: `OpenSpec is ${version ?? "of an unknown version"}, and the kit expects 2.1 or later: ${OPENSPEC_UPGRADE}.`,
    });
  }
  if (!tools.schemaBuilt(FLOW_SCHEMA)) {
    items.push({
      kind: "note",
      text: `The ${FLOW_SCHEMA} OpenSpec schema isn't built on this machine: run bun scripts/apply.ts from a nen-harness clone, as ${README}#global-rules-and-settings says.`,
    });
  }
  return items;
}

function legacyOpenSpecItems(root: string): Item[] {
  const leftovers = OPENSPEC_LEGACY_PATHS.filter((path) => existsSync(join(root, path)));
  const marked = OPENSPEC_LEGACY_MARKED.filter((path) => readText(root, path)?.includes(OPENSPEC_LEGACY_MARKER));
  if (marked.length > 0) {
    leftovers.push(`${marked.length === 1 ? "an OpenSpec block" : "OpenSpec blocks"} in ${marked.join(" and ")}`);
  }
  const items: Item[] = [];
  if (leftovers.length > 0) {
    items.push({
      kind: "note",
      text: `OpenSpec before 1.0 left ${leftovers.join(", ")}. openspec init removes them without asking when it runs with --tools or outside a terminal, edits inside the blocks included: show them to the owner, and run it only with their OK.`,
    });
  }
  if (existsSync(join(root, OPENSPEC_LEGACY_PROJECT))) {
    items.push({
      kind: "note",
      text: `${OPENSPEC_LEGACY_PROJECT} is from OpenSpec before 1.0, and init leaves it: move what's useful into the context in openspec/config.yaml, then delete it.`,
    });
  }
  return items;
}

function openspecItems(root: string, uses: CodingTool[]): Item[] {
  const init = `openspec init --tools ${uses.map((tool) => OPENSPEC_TOOL[tool]).join(",")}`;
  if (!existsSync(join(root, "openspec"))) {
    return [
      {
        kind: "note",
        text: `OpenSpec isn't set up here: run ${init}, or add --scope project for a repo shared with a team or CI.`,
      },
    ];
  }
  const items: Item[] = [];
  const config = readText(root, "openspec/config.yaml");
  if (config === undefined) {
    items.push({ kind: "note", text: `openspec/config.yaml is missing: run ${init}.` });
  } else {
    if (!/^context:/m.test(config)) {
      items.push({
        kind: "note",
        text: "openspec/config.yaml has no context: point it at openspec/context/vision.md, the decision log.",
      });
    }
    const schema = /^schema:\s*["']?([^\s"'#]+)/m.exec(config)?.[1] ?? "spec-driven";
    if (schema !== FLOW_SCHEMA && !schema.startsWith(`${FLOW_SCHEMA}-`)) {
      items.push({
        kind: "note",
        text: `openspec/config.yaml uses the ${schema} schema. The owner's flow is ${FLOW_SCHEMA}: a new repo sets schema: ${FLOW_SCHEMA}, or one of its combinations with layers, such as ${FLOW_SCHEMA}-docs. Moving a repo with work under way is a change of its own, the owner's call; each change keeps the schema it started with.`,
      });
    }
  }
  if (!existsSync(join(root, "openspec/context/vision.md"))) {
    items.push({
      kind: "note",
      text: "openspec/context/vision.md is missing: it holds the vision, the decisions with their reasons, and the roadmap.",
    });
  }
  return items;
}

function instructionsItems(root: string, variants: Variants, uses: CodingTool[]): Item[] {
  const claude = uses.includes("claude");
  const agy = uses.includes("agy");
  const claudeFile = CLAUDE_INSTRUCTIONS.find((path) => existsSync(join(root, path)));
  const claudeText = claudeFile === undefined ? "" : (readText(root, claudeFile) ?? "");
  const shared = readText(root, SHARED_INSTRUCTIONS);
  const imports = IMPORTS_SHARED.test(claudeText);
  const items: Item[] = [];

  if (claude && claudeFile === undefined && (agy || shared !== undefined)) {
    const write = () => writeFile(root, "CLAUDE.md", `@${SHARED_INSTRUCTIONS}\n`);
    items.push({ kind: "add", target: "CLAUDE.md", detail: `imports ${SHARED_INSTRUCTIONS}, which holds the instructions for every tool`, write });
  } else if (claude && claudeFile !== undefined && shared !== undefined) {
    if (imports) items.push({ kind: "present", target: claudeFile });
    else {
      items.push({
        kind: "note",
        text: `${claudeFile} doesn't import ${SHARED_INSTRUCTIONS}, so Claude Code reads only ${claudeFile}: put @${claudeFile === "CLAUDE.md" ? "" : "../"}${SHARED_INSTRUCTIONS} on its first line, and keep below it only what Claude Code alone needs.`,
      });
    }
  }

  const importsMissing = imports && shared === undefined;
  if (agy && shared === undefined) {
    items.push({
      kind: "note",
      text:
        claudeFile === undefined || importsMissing
          ? `There's no ${SHARED_INSTRUCTIONS} yet: draft one with the owner, in the project's language, from the kit's template.`
          : `Antigravity reads ${SHARED_INSTRUCTIONS}, and the instructions are in ${claudeFile}: with the owner's OK, move them with git mv ${claudeFile} ${SHARED_INSTRUCTIONS}${claude ? ", then run the kit again, which adds a CLAUDE.md that imports it" : ""}.`,
    });
  }
  if (!agy && shared === undefined && claudeFile === undefined) {
    items.push({ kind: "note", text: "There's no CLAUDE.md yet: draft one with the owner, in the project's language, from the kit's template." });
  }

  if (!agy && importsMissing) {
    items.push({ kind: "note", text: `${claudeFile} imports ${SHARED_INSTRUCTIONS}, which doesn't exist: draft it with the owner, from the kit's template.` });
  }
  const sharedHolds = shared !== undefined && (agy || imports || claudeFile === undefined);
  const file = sharedHolds ? SHARED_INSTRUCTIONS : claudeFile;
  if (file === undefined || importsMissing) return items;
  const text = sharedHolds ? `${shared}\n${claude ? claudeText : ""}` : claudeText;
  if (!text.includes("scripts/check.sh")) {
    items.push({ kind: "note", text: `${file} doesn't mention scripts/check.sh: list it under Commands.` });
  }
  if (!text.includes("core.hooksPath")) {
    items.push({ kind: "note", text: `${file} doesn't say to run git config core.hooksPath ${HOOKS} after a fresh clone.` });
  }
  if (variants.dev && !text.includes("scripts/dev/")) {
    items.push({
      kind: "note",
      text: `${file} doesn't mention the dev scripts: list scripts/dev/up.sh, test.sh and clean.sh under Commands, and say whether test runs from different worktrees can run side by side.`,
    });
  }
  if (!claude) return items;
  for (const plugin of variants.plugins.filter((plugin) => !text.includes(plugin))) {
    items.push({
      kind: "note",
      text: `${claudeFile ?? "CLAUDE.md"} doesn't say that a clone without ${plugin} runs claude plugin install ${plugin} --scope project once.`,
    });
  }
  return items;
}

function checkVariants(variants: Variants): void {
  const unnamed = variants.plugins.filter((plugin) => !PLUGIN_ID.test(plugin));
  if (unnamed.length > 0) {
    throw new KitError(`${unnamed.join(", ")}: name each plugin with its marketplace, such as vercel@claude-plugins-official.`);
  }
  for (const side of ["frontend", "backend"] as const) {
    const name = chosen(variants, side);
    if (variants[side].some((glob) => glob.trim() === "")) {
      throw new KitError(`--${side} needs a glob for the ${side}'s files, such as "${GLOB_EXAMPLES[side]}".`);
    }
    if (name !== undefined && !Object.hasOwn(ARCHITECTURES[side], name)) {
      throw new KitError(`--${side}-architecture ${name}: pick ${choices(side)}.`);
    }
    if (name !== undefined && variants[side].length === 0) {
      throw new KitError(`--${side}-architecture needs --${side} <glob> for the ${side}'s files, such as "${GLOB_EXAMPLES[side]}".`);
    }
  }
  if (variants.backend.length > 0 && variants.backendArchitecture === undefined) {
    throw new KitError(`--backend needs --backend-architecture ${choices("backend")}.`);
  }
}

function reported(items: () => Item[]): Item[] {
  try {
    return items();
  } catch (error) {
    if (error instanceof UnreadableError) return [{ kind: "note", text: error.message }];
    throw error;
  }
}

export function planKit(root: string, tools: Tools, variants: Variants = NO_VARIANTS, uses: CodingTool[] = ["claude"]): Item[] {
  checkVariants(variants);
  const ignoreLines = missingIgnoreLines(root);
  return [
    () => gitignoreItems(root, ignoreLines),
    () => (uses.includes("claude") ? worktreeIncludeItems(root, ignoreLines.includes(".env*")) : []),
    () => settingsItems(root, variants, uses),
    () => scriptItems(root, "scripts/check.sh", "check.sh", "the template: fill in the steps CI runs"),
    () => devScriptItems(root, variants),
    () => ruleFolderItems(root, variants, uses),
    () => workflowItems(root),
    () => preCommitItems(root),
    () => hooksPathItems(root),
    () => toolItems(tools),
    () => legacyOpenSpecItems(root),
    () => openspecItems(root, uses),
    () => instructionsItems(root, variants, uses),
  ].flatMap(reported);
}

function failureReason(error: unknown): string {
  if (blocked(error)) return "the sandbox or the file's permissions blocked the write: run the kit with --write outside the sandbox";
  const text = error instanceof Error ? error.message : String(error);
  return text.split("\n")[0];
}

export function applyItems(items: Item[]): ApplyResult {
  const result: ApplyResult = { done: [], failed: [] };
  for (const item of items) {
    if (item.kind !== "add") continue;
    try {
      item.write();
      result.done.push(item.target);
    } catch (error) {
      result.failed.push({ target: item.target, reason: failureReason(error) });
    }
  }
  return result;
}

function machineTools(): Tools {
  return {
    has: (tool) => Bun.which(tool) !== null,
    openspecVersion: () => {
      const result = spawnSync("openspec", ["--version"], { encoding: "utf8" });
      return result.status === 0 ? result.stdout.trim().split("\n").pop() : undefined;
    },
    schemaBuilt: (name) => {
      const result = spawnSync("openspec", ["schema", "which", name, "--json"], { cwd: tmpdir(), encoding: "utf8" });
      if (result.status !== 0 || !result.stdout.includes("{")) return false;
      try {
        return JSON.parse(result.stdout.slice(result.stdout.indexOf("{"))).source === "user";
      } catch {
        return false;
      }
    },
  };
}

function print(title: string, lines: string[]): void {
  if (lines.length === 0) return;
  console.log(`\n${title}`);
  for (const line of lines) console.log(`  ${line}`);
}

function parseCommandLine(): { help: boolean; write: boolean; variants: Variants; repo: string } | undefined {
  try {
    const { values, positionals } = parseArgs({
      args: process.argv.slice(2),
      options: {
        help: { type: "boolean", short: "h" },
        write: { type: "boolean" },
        frontend: { type: "string", multiple: true },
        "frontend-architecture": { type: "string" },
        backend: { type: "string", multiple: true },
        "backend-architecture": { type: "string" },
        docker: { type: "boolean" },
        dev: { type: "boolean" },
        plugin: { type: "string", multiple: true },
      },
      allowPositionals: true,
    });
    if (positionals.length > 1) return undefined;
    return {
      help: values.help ?? false,
      write: values.write ?? false,
      variants: {
        frontend: values.frontend ?? [],
        frontendArchitecture: values["frontend-architecture"],
        backend: values.backend ?? [],
        backendArchitecture: values["backend-architecture"],
        docker: values.docker ?? false,
        dev: values.dev ?? false,
        plugins: values.plugin ?? [],
      },
      repo: positionals[0] ?? ".",
    };
  } catch {
    return undefined;
  }
}

function main(): void {
  const command = parseCommandLine();
  if (command === undefined) {
    console.error(USAGE);
    process.exitCode = 2;
    return;
  }
  if (command.help) {
    console.log(USAGE);
    return;
  }
  const { write, variants } = command;
  const start = resolve(command.repo);
  const top = git(start, ["rev-parse", "--show-toplevel"]);
  if (top.status !== 0) {
    console.error(`Stopped: ${start} isn't in a git repository. Run git init there first.`);
    process.exitCode = 1;
    return;
  }
  const root = top.stdout.trim();

  const choice = machineChoice(process.env, homedir());
  let items: Item[];
  try {
    items = planKit(root, machineTools(), variants, choice.tools);
  } catch (error) {
    if (!(error instanceof KitError)) throw error;
    console.error(`Stopped: ${error.message}`);
    process.exitCode = 1;
    return;
  }

  const additions = items.flatMap((item) => (item.kind === "add" ? [`${item.target}: ${item.detail}`] : []));
  console.log(`Kit for ${root}${write ? "" : " (dry run: nothing written; run again with --write to add it)"}`);
  console.log(
    `For ${choice.tools.map((tool) => TOOL_NAMES[tool]).join(" and ")}, ${choice.saved ? "this machine's tools" : `the tools found on this machine. To choose them, run bun scripts/apply.ts --tools ${TOOLS.join(",")} from a nen-harness clone`}.`,
  );
  if (write) {
    const { done, failed } = applyItems(items);
    print("Added:", done);
    print("Couldn't write:", failed.map((failure) => `${failure.target}: ${failure.reason}`));
    if (failed.length > 0) process.exitCode = 1;
  } else {
    print("Would add:", additions);
  }
  if (additions.length === 0) console.log("\nNothing to add.");
  print("Already in place:", items.flatMap((item) => (item.kind === "present" ? [item.target] : [])));
  print("For the owner or the skill:", items.flatMap((item) => (item.kind === "note" ? [item.text] : [])));
}

if (import.meta.main) main();

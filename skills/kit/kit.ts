import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import { applyBase, describe, isObject, type Json, type JsonObject } from "../../scripts/settings-merge.ts";

const USAGE = `Usage: bun kit.ts [--write] [repo]

  Shows what the per-repo kit would add to <repo>, the current folder by
  default. With --write it adds it. It never overwrites a file: the project's
  settings are merged, and every other file is created only when it's missing.`;

const TEMPLATES = join(import.meta.dir, "templates");
const README = "https://github.com/Krud3/nen-harness";
const OPENSPEC_MINIMUM = [2, 1, 0];
const OPENSPEC_UPGRADE = "npm install -g @fission-ai/openspec@latest, which needs Node 22.20 or later";
const OPENSPEC_LEGACY_PATHS = [".claude/commands/openspec/", "openspec/AGENTS.md"];
const OPENSPEC_LEGACY_MARKED = ["CLAUDE.md", "AGENTS.md"];
const OPENSPEC_LEGACY_MARKER = "OPENSPEC:START";
const OPENSPEC_LEGACY_PROJECT = "openspec/project.md";
const SETTINGS = ".claude/settings.json";
const HOOKS = ".githooks";

const IGNORE_RULES = [
  { line: ".claude/worktrees/", probes: [".claude/worktrees/x"] },
  { line: ".claude/settings.local.json", probes: [".claude/settings.local.json"] },
  { line: "CLAUDE.local.md", probes: ["CLAUDE.local.md"] },
  { line: ".env*", probes: [".env", ".env.local", ".env.development.local", ".env.production"] },
];

export class KitError extends Error {}

export type Tools = { has: (tool: string) => boolean; openspecVersion: () => string | undefined };

export type Item =
  | { kind: "add"; target: string; detail: string; write: () => void }
  | { kind: "present"; target: string }
  | { kind: "note"; text: string };

export type ApplyResult = { done: string[]; failed: { target: string; reason: string }[] };

function git(root: string, args: string[], config: string[] = []): { status: number; stdout: string } {
  const result = spawnSync("git", [...config, "-C", root, ...args], { encoding: "utf8" });
  return { status: result.status ?? 1, stdout: result.stdout ?? "" };
}

function isIgnored(root: string, path: string): boolean {
  return git(root, ["check-ignore", "-q", "--no-index", path], ["-c", "core.excludesFile=/dev/null"]).status === 0;
}

function readText(root: string, path: string): string | undefined {
  const full = join(root, path);
  return existsSync(full) ? readFileSync(full, "utf8") : undefined;
}

function template(name: string): string {
  return readFileSync(join(TEMPLATES, name), "utf8");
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

function settingsItems(root: string): Item[] {
  const text = readText(root, SETTINGS);
  let current: Json = {};
  if (text !== undefined) {
    try {
      current = JSON.parse(text);
    } catch {
      throw new KitError(`${SETTINGS} isn't valid JSON: fix it, then run the kit again.`);
    }
  }
  if (!isObject(current)) throw new KitError(`${SETTINGS} isn't a JSON object: fix it, then run the kit again.`);
  const base = JSON.parse(template("settings.json")) as JsonObject;
  const result = applyBase(current, base, []);
  const items: Item[] = result.conflicts.map((conflict) => ({
    kind: "note",
    text: `${SETTINGS}: ${conflict.path.join(".")} is ${JSON.stringify(conflict.machine)}, and the kit's value is ${JSON.stringify(conflict.base)}. The project's value stays.`,
  }));
  const added = result.added.filter((entry) => entry.kind !== "container");
  if (added.length === 0) return [{ kind: "present", target: SETTINGS }, ...items];
  const write = () => writeFile(root, SETTINGS, `${JSON.stringify(result.settings, null, 2)}\n`);
  return [{ kind: "add", target: SETTINGS, detail: added.map(describe).join(", "), write }, ...items];
}

function templateItem(root: string, target: string, name: string, detail: string, mode?: number): Item {
  if (existsSync(join(root, target))) return { kind: "present", target };
  return { kind: "add", target, detail, write: () => writeFile(root, target, template(name), mode) };
}

function checkScriptItems(root: string): Item[] {
  const target = "scripts/check.sh";
  const item = templateItem(root, target, "check.sh", "the template: fill in the steps CI runs", 0o755);
  if (item.kind === "present" && (statSync(join(root, target)).mode & 0o111) === 0) {
    return [item, { kind: "note", text: `${target} isn't executable: run chmod +x ${target}.` }];
  }
  return [item];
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

function openspecItems(root: string): Item[] {
  if (!existsSync(join(root, "openspec"))) {
    return [
      {
        kind: "note",
        text: "OpenSpec isn't set up here: run openspec init --tools claude, or add --scope project for a repo shared with a team or CI.",
      },
    ];
  }
  const items: Item[] = [];
  const config = readText(root, "openspec/config.yaml");
  if (config === undefined) {
    items.push({ kind: "note", text: "openspec/config.yaml is missing: run openspec init --tools claude." });
  } else if (!/^context:/m.test(config)) {
    items.push({
      kind: "note",
      text: "openspec/config.yaml has no context: point it at openspec/context/vision.md, the decision log.",
    });
  }
  if (!existsSync(join(root, "openspec/context/vision.md"))) {
    items.push({
      kind: "note",
      text: "openspec/context/vision.md is missing: it holds the vision, the decisions with their reasons, and the roadmap.",
    });
  }
  return items;
}

function claudeMdItems(root: string): Item[] {
  const file = ["CLAUDE.md", ".claude/CLAUDE.md"].find((path) => existsSync(join(root, path)));
  if (file === undefined) {
    return [{ kind: "note", text: "There's no CLAUDE.md yet: draft one with the owner, in the project's language, from the kit's template." }];
  }
  const text = readText(root, file) ?? "";
  const items: Item[] = [];
  if (!text.includes("scripts/check.sh")) {
    items.push({ kind: "note", text: `${file} doesn't mention scripts/check.sh: list it under Commands.` });
  }
  if (!text.includes("core.hooksPath")) {
    items.push({ kind: "note", text: `${file} doesn't say to run git config core.hooksPath ${HOOKS} after a fresh clone.` });
  }
  return items;
}

export function planKit(root: string, tools: Tools): Item[] {
  const ignoreLines = missingIgnoreLines(root);
  return [
    ...gitignoreItems(root, ignoreLines),
    ...worktreeIncludeItems(root, ignoreLines.includes(".env*")),
    ...settingsItems(root),
    ...checkScriptItems(root),
    ...workflowItems(root),
    ...preCommitItems(root),
    ...hooksPathItems(root),
    ...toolItems(tools),
    ...legacyOpenSpecItems(root),
    ...openspecItems(root),
    ...claudeMdItems(root),
  ];
}

function failureReason(error: unknown): string {
  const code = (error as { code?: string }).code;
  const text = error instanceof Error ? error.message : String(error);
  if (code === "EROFS" || code === "EACCES" || code === "EPERM" || /read-only file system|permission denied/i.test(text)) {
    return "the sandbox or the file's permissions blocked the write: run the kit with --write outside the sandbox";
  }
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
  };
}

function print(title: string, lines: string[]): void {
  if (lines.length === 0) return;
  console.log(`\n${title}`);
  for (const line of lines) console.log(`  ${line}`);
}

function main(): void {
  const args = process.argv.slice(2);
  if (args.includes("--help") || args.includes("-h")) {
    console.log(USAGE);
    return;
  }
  const write = args.includes("--write");
  const rest = args.filter((arg) => arg !== "--write");
  if (rest.length > 1 || rest.some((arg) => arg.startsWith("-"))) {
    console.error(USAGE);
    process.exitCode = 2;
    return;
  }
  const start = resolve(rest[0] ?? ".");
  const top = git(start, ["rev-parse", "--show-toplevel"]);
  if (top.status !== 0) {
    console.error(`Stopped: ${start} isn't in a git repository. Run git init there first.`);
    process.exitCode = 1;
    return;
  }
  const root = top.stdout.trim();

  let items: Item[];
  try {
    items = planKit(root, machineTools());
  } catch (error) {
    if (!(error instanceof KitError)) throw error;
    console.error(`Stopped: ${error.message}`);
    process.exitCode = 1;
    return;
  }

  const additions = items.flatMap((item) => (item.kind === "add" ? [`${item.target}: ${item.detail}`] : []));
  console.log(`Kit for ${root}${write ? "" : " (dry run: nothing written; run again with --write to add it)"}`);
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

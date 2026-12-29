import {
  chmodSync,
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
import {
  antigravityDenyCovers,
  applyBase,
  describe,
  equal,
  isObject,
  parseEntries,
  removeApplied,
  type Covers,
  type Entry,
  type Json,
  type JsonObject,
} from "./settings-merge.ts";
import { antigravityInventory, checkAntigravity, checkMachine, homeRelative, inventory } from "./machine.ts";
import { COMBINATIONS_FILE, dataDir, openspecSource, syncSchemas } from "./schema-build.ts";
import { choiceFile, defaultTools, parseTools, readChoice, saveChoice, TOOL_NAMES, TOOLS, type Tool } from "./tools.ts";

const USAGE = `Usage: bun scripts/apply.ts [apply|prune|remove] [--dry-run] [--tools <list>]

  apply      Check the tools the harness needs and print the command for
             each one missing, then set the harness up for the tools this
             machine uses and report it, with what the machine has of its
             own (the default).
             For both tools: build each OpenSpec schema in
             user/openspec/schemas, and each combination of a schema and
             layers that user/openspec/combinations.yaml lists, into
             <data>/openspec/schemas, from the installed OpenSpec's own
             schema, and create <cache>/nen/heavy.lock.
             For Claude Code: link the harness rules as <config>/rules/nen,
             merge user/settings.json into <config>/settings.json, and
             install OpenSpec's skills when they're missing.
             For Antigravity's CLI, agy: link the start and orchestrate
             launchers as ~/.local/bin/nen-start and
             ~/.local/bin/nen-orchestrate, list the harness rules, and
             the ones in user/antigravity/rules that only it reads, in
             ~/.gemini/config/rules.json, merge
             user/antigravity/hooks.json into ~/.gemini/config/hooks.json,
             with each hook's script at its path in this repo, merge
             user/antigravity/settings.json into
             ~/.gemini/antigravity-cli/settings.json, install OpenSpec's
             skills when they're missing, and say whether Antigravity has
             the nen plugin.
  prune      Do what apply does, then take every rule that isn't in the base
             out of permissions.allow, ask and deny, in the settings of each
             tool this machine uses. Only the backup brings them back.
  remove     For every tool: delete the rules link and the Antigravity
             launcher links, only if they point to this repo, take out what
             apply added to the settings and to Antigravity's rules manifest
             and hooks file, only where it still holds apply's
             value, and delete the schemas apply built, unless they changed
             since, and the saved choice of tools. OpenSpec's skills and the
             lock stay.
  --dry-run  Print what would happen and change nothing.
  --tools    The tools this machine uses, separated by commas: claude, agy.
             The choice is saved in <config home>/nen/tools.json, and later
             runs reuse it. A tool left out of a new choice loses what apply
             added for it. With no choice saved, a run in a terminal asks,
             and any other run sets up Claude Code, and Antigravity's CLI
             where agy is installed, without saving.

<config> is $CLAUDE_CONFIG_DIR when it is set, otherwise ~/.claude.
<data> is $XDG_DATA_HOME when it is set, otherwise ~/.local/share.
<cache> is $XDG_CACHE_HOME when it is set, otherwise ~/.cache.
<config home> is $XDG_CONFIG_HOME when it is set, otherwise ~/.config.
Run it from your own terminal: inside Claude Code's sandbox the SSH key is
hidden and the network is filtered, so the GitHub and Context7 checks fail.
Run apply again after upgrading OpenSpec, to rebuild the schemas from it.`;

const RECORD_FILE = "nen-harness.applied.json";
const HOOKS_RECORD_FILE = "nen-harness.applied.hooks.json";
const BACKUP_SUFFIX = ".nen-backup";

type Mode = "apply" | "prune" | "remove";
type Parsed = { mode: Mode; dryRun: boolean; tools?: Tool[] };
type Args = Parsed | "help" | { problem: string } | null;
type Choice = { tools: Tool[]; chosen: boolean; save: boolean; note: string };

type LinkState =
  | { kind: "absent" }
  | { kind: "ours" }
  | { kind: "other-link"; target: string }
  | { kind: "broken-link"; target: string }
  | { kind: "not-a-link" };

function parseArgs(argv: string[]): Args {
  let mode: Mode | undefined;
  let dryRun = false;
  let tools: Tool[] | undefined;
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index]!;
    if (arg === "--help" || arg === "-h") return "help";
    if (arg === "--dry-run") dryRun = true;
    else if (arg === "--tools" || arg.startsWith("--tools=")) {
      const parsed = parseTools((arg === "--tools" ? argv[++index] : arg.slice("--tools=".length)) ?? "");
      if (typeof parsed === "string") return { problem: `--tools: ${parsed}` };
      tools = parsed;
    } else if ((arg === "apply" || arg === "prune" || arg === "remove") && mode === undefined) mode = arg;
    else return null;
  }
  if (mode === "remove" && tools !== undefined) {
    return { problem: "remove takes no --tools: it removes what apply added for every tool. To drop one tool, run apply with --tools and the tools you keep." };
  }
  return { mode: mode ?? "apply", dryRun, tools };
}

function configDir(): string {
  const fromEnv = process.env.CLAUDE_CONFIG_DIR;
  if (!fromEnv) return join(homedir(), ".claude");
  if (fromEnv === "~") return homedir();
  if (fromEnv.startsWith("~/")) return join(homedir(), fromEnv.slice(2));
  return resolve(fromEnv);
}

function inspect(linkPath: string, rulesDir: string): LinkState {
  let stats;
  try {
    stats = lstatSync(linkPath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return { kind: "absent" };
    throw error;
  }
  if (!stats.isSymbolicLink()) return { kind: "not-a-link" };
  const target = resolve(dirname(linkPath), readlinkSync(linkPath));
  if (!existsSync(linkPath)) return { kind: "broken-link", target };
  if (realpathSync(linkPath) === realpathSync(rulesDir)) return { kind: "ours" };
  return { kind: "other-link", target };
}

function otherRules(dir: string, skip: string): string[] {
  if (!existsSync(dir)) return [];
  const found: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (path === skip) continue;
    if (entry.isSymbolicLink()) found.push(`${path} -> ${readlinkSync(path)}`);
    else if (entry.isDirectory()) found.push(...otherRules(path, skip));
    else if (entry.name.endsWith(".md")) found.push(path);
  }
  return found;
}


type Group = "add" | "change" | "remove" | "present" | "nothing" | "todo" | "kept";
type Report = Record<Group, string[]>;

const ORDER: Group[] = ["add", "change", "remove", "present", "nothing", "todo", "kept"];

function emptyReport(): Report {
  return { add: [], change: [], remove: [], present: [], nothing: [], todo: [], kept: [] };
}

function title(group: Group, dryRun: boolean): string {
  switch (group) {
    case "add":
      return dryRun ? "Would add:" : "Added:";
    case "change":
      return dryRun ? "Would change:" : "Changed:";
    case "remove":
      return dryRun ? "Would remove:" : "Removed:";
    case "present":
      return "Already in place:";
    case "nothing":
      return "Nothing to remove:";
    case "todo":
      return "For you to do:";
    case "kept":
      return "On this machine (kept):";
  }
}

function printReport(report: Report, dryRun: boolean): void {
  for (const group of ORDER) {
    if (report[group].length === 0) continue;
    console.log(`\n${title(group, dryRun)}`);
    for (const line of report[group]) console.log(`  ${line}`);
  }
}

const tilde = (path: string) => homeRelative(path, homedir());

function stop(message: string): void {
  console.error(`Stopped: ${message}`);
  process.exitCode = 1;
}

function apply(state: LinkState, linkPath: string, rulesDir: string, dryRun: boolean, report: Report): boolean {
  const shown = `${tilde(linkPath)} -> ${tilde(rulesDir)}`;
  switch (state.kind) {
    case "ours":
      report.present.push(shown);
      return true;
    case "absent":
      if (!dryRun) {
        mkdirSync(dirname(linkPath), { recursive: true });
        symlinkSync(rulesDir, linkPath);
      }
      report.add.push(shown);
      return true;
    case "other-link":
      stop(`${linkPath} already links to ${state.target}. If that copy is stale, delete the link yourself and run this again.`);
      return false;
    case "broken-link":
      stop(`${linkPath} is a broken link to ${state.target}. Delete it yourself and run this again.`);
      return false;
    case "not-a-link":
      stop(`${linkPath} is a real file or folder, not a link. It was left untouched; move it away to install the harness rules.`);
      return false;
  }
}

function remove(state: LinkState, linkPath: string, dryRun: boolean, report: Report): boolean {
  switch (state.kind) {
    case "ours":
      if (!dryRun) unlinkSync(linkPath);
      report.remove.push(tilde(linkPath));
      return true;
    case "absent":
      report.nothing.push(tilde(linkPath));
      return true;
    case "other-link":
    case "broken-link":
      stop(`${linkPath} links to ${state.target}, not to this repo. It was left untouched.`);
      return false;
    case "not-a-link":
      stop(`${linkPath} is a real file or folder, not a link. It was left untouched.`);
      return false;
  }
}

function linkRules(mode: Mode, dryRun: boolean, repo: string, config: string, report: Report): boolean {
  const rulesDir = join(repo, "user", "rules");
  if (!existsSync(rulesDir)) {
    stop(`the harness rules folder ${rulesDir} is missing.`);
    return false;
  }
  const rulesRoot = join(config, "rules");
  const linkPath = join(rulesRoot, "nen");

  const state = inspect(linkPath, rulesDir);
  if (mode === "remove") return remove(state, linkPath, dryRun, report);
  if (!apply(state, linkPath, rulesDir, dryRun, report)) return false;

  for (const rule of otherRules(rulesRoot, linkPath)) report.kept.push(`${tilde(rule)}, which loads next to nen's rules: check that they agree`);
  return true;
}

function readJsonObject(path: string, what: string): JsonObject | undefined | null {
  if (!existsSync(path)) return undefined;
  let parsed: Json;
  try {
    parsed = JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    stop(`${what} ${path} isn't valid JSON (${(error as Error).message}). It was left untouched.`);
    return null;
  }
  if (!isObject(parsed)) {
    stop(`${what} ${path} isn't a JSON object. It was left untouched.`);
    return null;
  }
  return parsed;
}

function readRecord(path: string): Entry[] | null {
  const record = readJsonObject(path, "the record of applied settings");
  if (record === null) return null;
  if (record === undefined) return [];
  const entries = parseEntries(record.entries);
  if (entries === null) stop(`the record of applied settings ${path} isn't in the expected shape. It was left untouched.`);
  return entries;
}

function writeSettings(settingsPath: string, settings: JsonObject): void {
  const target = existsSync(settingsPath) ? realpathSync(settingsPath) : settingsPath;
  const temporary = `${target}.nen-tmp`;
  mkdirSync(dirname(target), { recursive: true });
  if (existsSync(target)) {
    copyFileSync(target, `${settingsPath}${BACKUP_SUFFIX}`);
    writeFileSync(temporary, `${JSON.stringify(settings, null, 2)}\n`);
    chmodSync(temporary, statSync(target).mode);
  } else {
    writeFileSync(temporary, `${JSON.stringify(settings, null, 2)}\n`);
  }
  renameSync(temporary, target);
}

function writeRecord(recordPath: string, entries: Entry[]): void {
  if (entries.length === 0) {
    if (existsSync(recordPath)) unlinkSync(recordPath);
    return;
  }
  writeFileSync(recordPath, `${JSON.stringify({ entries }, null, 2)}\n`);
}

const shown = (entries: Entry[]) => entries.filter((entry) => entry.kind !== "container").map(describe);

type Merged = { notes: string[]; base?: JsonObject; settings?: JsonObject };
type MergeTarget = { what: string; noun: string; base: JsonObject; path: string; recordPath: string; covers?: Covers };

function readBase(path: string): JsonObject | null {
  const base = readJsonObject(path, "the harness base");
  if (base === undefined) stop(`the harness base ${path} is missing.`);
  return base ?? null;
}

function mergeSettings(mode: Mode, dryRun: boolean, repo: string, config: string, report: Report): Merged {
  const base = readBase(join(repo, "user", "settings.json"));
  if (base === null) return { notes: [] };
  const target = { what: "the settings file", noun: "settings", base, path: join(config, "settings.json"), recordPath: join(config, RECORD_FILE) };
  return mergeFile(mode, dryRun, target, report);
}

function mergeFile(mode: Mode, dryRun: boolean, target: MergeTarget, report: Report): Merged {
  const { base, path: settingsPath, recordPath } = target;
  const file = tilde(settingsPath);
  const current = readJsonObject(settingsPath, target.what);
  const previous = readRecord(recordPath);
  if (current === null || previous === null) return { notes: [] };
  const settings = current ?? {};

  if (mode === "remove") {
    if (previous.length === 0) {
      report.nothing.push(`${file}: apply added nothing`);
      return { notes: [] };
    }
    const result = removeApplied(settings, previous);
    for (const entry of shown(result.removed)) report.remove.push(`${file}: ${entry}`);
    for (const entry of shown(result.kept)) report.kept.push(`${file}: ${entry}, which apply added but which changed since`);
    if (!dryRun) {
      if (!equal(result.settings, settings)) writeSettings(settingsPath, result.settings);
      writeRecord(recordPath, []);
    }
    return { notes: [] };
  }

  const result = applyBase(settings, base, previous, { prune: mode === "prune", covers: target.covers });
  const settingsChanged = current === undefined || !equal(result.settings, settings);
  const recordChanged = !equal(result.record, previous);

  for (const entry of shown(result.added)) report.add.push(`${file}: ${entry}`);
  for (const entry of shown(result.dropped)) report.change.push(`${file}: ${entry}, taken out: no longer in the base`);
  for (const entry of shown(result.pruned)) report.change.push(`${file}: ${entry}, pruned: not in the base`);
  for (const entry of shown(result.kept)) report.kept.push(`${file}: ${entry}, no longer in the base but changed since apply set it`);
  for (const conflict of result.conflicts) {
    report.todo.push(
      `${file}: ${conflict.path.join(".")} is ${JSON.stringify(conflict.machine)} here and ${JSON.stringify(conflict.base)} in the base. The machine's value stays: change it by hand if the base should win.`,
    );
  }
  for (const { allow, deny } of result.shadowed) report.kept.push(`! ${file}: permissions.allow ${JSON.stringify(allow)} never applies: the base denies it with ${JSON.stringify(deny)}`);

  const merged = { notes: [], base, settings: result.settings };
  if (!settingsChanged && !recordChanged) {
    if (result.conflicts.length === 0) report.present.push(`${file}, matching the base`);
    return merged;
  }
  if (dryRun) return merged;
  if (settingsChanged) writeSettings(settingsPath, result.settings);
  writeRecord(recordPath, result.record);
  return settingsChanged && current !== undefined ? { ...merged, notes: [`Backup of the previous ${target.noun}: ${file}${BACKUP_SUFFIX}`] } : merged;
}

const antigravityFiles = (gemini: string) => ({
  rules: join(gemini, "config", "rules.json"),
  rulesRecord: join(gemini, "config", RECORD_FILE),
  hooks: join(gemini, "config", "hooks.json"),
  hooksRecord: join(gemini, "config", HOOKS_RECORD_FILE),
  settings: join(gemini, "antigravity-cli", "settings.json"),
  settingsRecord: join(gemini, "antigravity-cli", RECORD_FILE),
});

const LAUNCHERS = [
  { bin: "nen-start", script: ["skills", "start", "start-agy.ts"], label: "start launcher" },
  { bin: "nen-orchestrate", script: ["skills", "orchestrate", "start-agy.ts"], label: "orchestrate launcher" },
] as const;

const launcherPath = (home: string, bin: string) => join(home, ".local", "bin", bin);
const launcherScript = (repo: string, parts: readonly string[]) => join(repo, ...parts);

function linkLaunchers(mode: Mode, dryRun: boolean, repo: string, home: string, report: Report): boolean {
  for (const launcher of LAUNCHERS) {
    const script = launcherScript(repo, launcher.script);
    if (!existsSync(script)) {
      stop(`the ${launcher.label} ${script} is missing.`);
      return false;
    }
    const linkPath = launcherPath(home, launcher.bin);
    const state = inspect(linkPath, script);
    const ok = mode === "remove" ? remove(state, linkPath, dryRun, report) : apply(state, linkPath, script, dryRun, report);
    if (!ok) return false;
  }
  return true;
}

function antigravityApplied(gemini: string, repo: string, home: string): boolean {
  const files = antigravityFiles(gemini);
  const hasLauncher = LAUNCHERS.some((launcher) => {
    const script = launcherScript(repo, launcher.script);
    return existsSync(script) && inspect(launcherPath(home, launcher.bin), script).kind === "ours";
  });
  return existsSync(files.rulesRecord) || existsSync(files.hooksRecord) || existsSync(files.settingsRecord) || hasLauncher;
}

function antigravityPluginVersion(repo: string): string | undefined {
  const manifest = readJsonObject(join(repo, ".antigravity-plugin", "plugin.json"), "Antigravity's plugin manifest");
  return manifest && typeof manifest.version === "string" ? manifest.version : undefined;
}

function expandHome(value: Json, home: string): Json {
  if (typeof value === "string") return value.replace(/\(~(?=[/)])/, () => `(${home}`);
  if (Array.isArray(value)) return value.map((item) => expandHome(item, home));
  return isObject(value) ? expandHomeIn(value, home) : value;
}

function expandHomeIn(base: JsonObject, home: string): JsonObject {
  return Object.fromEntries(Object.entries(base).map(([key, item]) => [key, expandHome(item, home)]));
}

function scriptsAt(value: Json, repo: string): Json {
  if (typeof value === "string") return value.replace(/^bun \.\/(.+)$/, (_, script: string) => `bun ${JSON.stringify(join(repo, script))}`);
  if (Array.isArray(value)) return value.map((item) => scriptsAt(item, repo));
  return isObject(value) ? scriptsAtIn(value, repo) : value;
}

function scriptsAtIn(base: JsonObject, repo: string): JsonObject {
  return Object.fromEntries(Object.entries(base).map(([key, item]) => [key, scriptsAt(item, repo)]));
}

function antigravity(mode: Mode, dryRun: boolean, repo: string, gemini: string, report: Report): string[] {
  if (!linkLaunchers(mode, dryRun, repo, homedir(), report)) return [];
  const files = antigravityFiles(gemini);
  const rulesDirs = [join(repo, "user", "rules"), join(repo, "user", "antigravity", "rules")];
  const rules = mergeFile(
    mode,
    dryRun,
    { what: "Antigravity's rules manifest", noun: "rules manifest", base: { entries: rulesDirs.map((path) => ({ path })) }, path: files.rules, recordPath: files.rulesRecord },
    report,
  );
  const hooksBase = readBase(join(repo, "user", "antigravity", "hooks.json"));
  if (hooksBase === null) return rules.notes;
  const hooks = mergeFile(
    mode,
    dryRun,
    { what: "Antigravity's hooks file", noun: "hooks file", base: scriptsAtIn(hooksBase, repo), path: files.hooks, recordPath: files.hooksRecord },
    report,
  );
  const base = readBase(join(repo, "user", "antigravity", "settings.json"));
  if (base === null) return [...rules.notes, ...hooks.notes];
  const settings = mergeFile(
    mode,
    dryRun,
    {
      what: "Antigravity's settings file",
      noun: "settings",
      base: expandHomeIn(base, homedir()),
      path: files.settings,
      recordPath: files.settingsRecord,
      covers: antigravityDenyCovers,
    },
    report,
  );
  if (rules.settings && hooks.base && hooks.settings && settings.base && settings.settings) {
    const setup = { home: homedir(), gemini, rulesDirs, hooks: { base: hooks.base, machine: hooks.settings }, base: settings.base, settings: settings.settings };
    report.kept.push(...antigravityInventory(setup, rules.settings));
  }
  return [...rules.notes, ...hooks.notes, ...settings.notes];
}

function buildSchemas(mode: Mode, dryRun: boolean, repo: string, report: Report): void {
  const outcomes = syncSchemas(mode === "remove" ? "remove" : "apply", {
    overlaysDir: join(repo, "user", "openspec", "schemas"),
    layersDir: join(repo, "user", "openspec", "layers"),
    combinationsFile: join(repo, "user", "openspec", COMBINATIONS_FILE),
    dataDir: dataDir(),
    dryRun,
    source: openspecSource(),
  });
  for (const outcome of outcomes) {
    const target = tilde(outcome.target);
    switch (outcome.status) {
      case "built":
        report.add.push(`${target}, from ${outcome.from}`);
        break;
      case "updated":
        report.change.push(`${target}, rebuilt from ${outcome.from}`);
        break;
      case "current":
        report.present.push(target);
        break;
      case "removed":
        if (mode === "remove") report.remove.push(target);
        else report.change.push(`${target}, removed: no longer in the harness`);
        break;
      case "absent":
        report.nothing.push(target);
        break;
      case "skipped":
        report.todo.push(`${target}: needs OpenSpec. Run this again once it's installed.`);
        break;
      case "failed":
        stop(outcome.message);
        break;
    }
  }
}

type SkillsTarget = { dir: string; tool: string };

const CORE_WORKFLOWS = ["propose", "explore", "apply", "update", "sync", "archive"];
const HATSU_WORKFLOWS = ["verify", "archive"];

function openspecConfig(openspec: string, key: string): string | undefined {
  const result = Bun.spawnSync([openspec, "config", "get", key], { stdin: "ignore" });
  if (result.exitCode !== 0) return undefined;
  return result.stdout.toString().trim().split("\n").at(-1)?.trim();
}

function checkProfile(openspec: string, where: string, report: Report): void {
  const profile = openspecConfig(openspec, "profile");
  if (profile === undefined) return;
  let workflows = CORE_WORKFLOWS;
  if (profile !== "core") {
    try {
      const parsed: Json = JSON.parse(openspecConfig(openspec, "workflows") ?? "[]");
      workflows = Array.isArray(parsed) ? parsed.filter((workflow): workflow is string => typeof workflow === "string") : [];
    } catch {
      workflows = [];
    }
  }
  const missing = HATSU_WORKFLOWS.filter((workflow) => !workflows.includes(workflow)).join(" and ");
  if (missing === "") return;
  report.todo.push(
    `${where}: OpenSpec's ${profile} profile has no ${missing}, which /nen:orchestrate runs. Run openspec config profile, add ${missing}, then openspec update`,
  );
}

function openSpecSkills(mode: Mode, dryRun: boolean, targets: SkillsTarget[], openspecReady: boolean, report: Report): void {
  const openspec = Bun.which("openspec");
  let profileChecked = false;
  for (const { dir, tool } of targets) {
    const where = tilde(dir);
    const found = existsSync(dir) ? readdirSync(dir).filter((name) => name.startsWith("openspec")) : [];
    if (mode === "remove") {
      if (found.length > 0) report.kept.push(`${where}: ${found.length} of OpenSpec's skills, which projects that use OpenSpec still need`);
      continue;
    }
    if (found.length > 0) report.present.push(`${where}: ${found.length} of OpenSpec's skills`);
    if (openspec === null || !openspecReady) {
      if (found.length === 0) {
        report.todo.push(
          openspec === null
            ? `${where}: OpenSpec's skills need OpenSpec. Run this again once it's installed.`
            : `${where}: OpenSpec's skills need OpenSpec 2.1 or later. Run this again once it's updated.`,
        );
      }
      continue;
    }
    if (found.length === 0 && (dryRun || runOpenSpecInit(openspec, tool))) {
      report.add.push(`${where}: OpenSpec's skills, from openspec init --scope global --tools ${tool}`);
    }
    if (!profileChecked) checkProfile(openspec, where, report);
    profileChecked = true;
  }
}

function runOpenSpecInit(openspec: string, tool: string): boolean {
  const folder = mkdtempSync(join(tmpdir(), "nen-openspec-"));
  try {
    const result = Bun.spawnSync([openspec, "init", "--scope", "global", "--tools", tool, "--no-animation", folder], { cwd: folder, stdin: "ignore" });
    if (result.exitCode === 0) return true;
    stop(`openspec init --scope global --tools ${tool} failed:\n${result.stdout.toString()}${result.stderr.toString()}`);
    return false;
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

function heavyLock(mode: Mode, dryRun: boolean, report: Report): void {
  const cache = process.env.XDG_CACHE_HOME || join(homedir(), ".cache");
  const lock = join(cache, "nen", "heavy.lock");
  const exists = existsSync(lock);
  if (mode === "remove") {
    if (exists) report.kept.push(`${tilde(lock)}, which the kit's scripts still use`);
    return;
  }
  if (exists) {
    report.present.push(tilde(lock));
    return;
  }
  if (!dryRun) {
    try {
      mkdirSync(dirname(lock), { recursive: true });
      writeFileSync(lock, "", { flag: "a" });
    } catch (error) {
      stop(`can't create ${tilde(lock)}: ${(error as Error).message}`);
      return;
    }
  }
  report.add.push(`${tilde(lock)}, the lock that lets one heavy run go at a time`);
}

const MANAGED_DIR = "/etc/claude-code";

function nenNames(repo: string): { skills: string[]; agents: string[] } {
  const skillsDir = join(repo, "skills");
  const agentsDir = join(repo, "agents", "claude");
  return {
    skills: existsSync(skillsDir) ? readdirSync(skillsDir).filter((name) => existsSync(join(skillsDir, name, "SKILL.md"))) : [],
    agents: existsSync(agentsDir) ? readdirSync(agentsDir).filter((name) => name.endsWith(".md")).map((name) => name.slice(0, -".md".length)) : [],
  };
}

function askTools(found: Tool[]): Tool[] | null {
  for (;;) {
    const answer = prompt(`Which tools does this machine use? (${TOOLS.join(", ")})`, found.join(","));
    if (answer === null) return null;
    const parsed = parseTools(answer);
    if (typeof parsed !== "string") return parsed;
    console.log(parsed);
  }
}

function chooseTools(args: Parsed, file: string): Choice | null {
  const where = tilde(file);
  if (args.tools) return { tools: args.tools, chosen: true, save: !args.dryRun, note: args.dryRun ? "from --tools" : `from --tools, saved in ${where}` };
  const saved = readChoice(file);
  if (typeof saved === "string") {
    stop(`${saved} Fix it, delete it, or pass --tools.`);
    return null;
  }
  if (saved) return { tools: saved, chosen: true, save: false, note: `saved in ${where}` };
  const found = defaultTools(process.env);
  if (!args.dryRun && process.stdin.isTTY && process.stdout.isTTY) {
    const asked = askTools(found);
    if (asked === null) {
      stop("no tools chosen.");
      return null;
    }
    return { tools: asked, chosen: true, save: true, note: `saved in ${where}` };
  }
  return { tools: found, chosen: false, save: false, note: `found on this machine. Choose with --tools ${TOOLS.join(",")}` };
}

function dropped(report: Report, remove: (scratch: Report) => void): void {
  const scratch = emptyReport();
  remove(scratch);
  report.remove.push(...scratch.remove);
  report.kept.push(...scratch.kept);
}

function removeChoice(file: string, dryRun: boolean, report: Report): void {
  if (!existsSync(file)) return;
  if (!dryRun) unlinkSync(file);
  report.remove.push(tilde(file));
}

function main(): void {
  const args = parseArgs(process.argv.slice(2));
  if (args === "help") {
    console.log(USAGE);
    return;
  }
  if (args === null || "problem" in args) {
    console.error(args === null ? USAGE : `Stopped: ${args.problem}`);
    process.exitCode = 2;
    return;
  }

  const repo = resolve(import.meta.dir, "..");
  const config = configDir();
  const gemini = join(homedir(), ".gemini");
  const report = emptyReport();
  const file = choiceFile(process.env, homedir());
  const removing = args.mode === "remove";
  const choice = removing ? undefined : chooseTools(args, file);
  if (choice === null) return;
  const applied = antigravityApplied(gemini, repo, homedir());
  const claudeOn = choice ? choice.tools.includes("claude") : true;
  const agyOn = choice ? choice.tools.includes("agy") : applied || Bun.which("agy") !== null;

  const folders = [...(claudeOn ? [`Config folder: ${tilde(config)}`] : []), ...(agyOn ? [`Antigravity's folder: ${tilde(gemini)}`] : [])];
  folders.forEach((line, index) => console.log(index === 0 && args.dryRun ? `${line} (dry run, nothing changes)` : line));
  if (choice) console.log(`Tools: ${choice.tools.map((tool) => TOOL_NAMES[tool]).join(" and ")}, ${choice.note}`);

  if (!removing && repo.includes(`${sep}.claude${sep}worktrees${sep}`)) {
    console.warn("Warning: this copy is a worktree. What apply sets up points into it and breaks when the worktree is removed; run this from the main checkout.");
  }

  const tools = removing ? undefined : checkMachine(process.env, { claude: claudeOn });
  const antigravityTools = agyOn && !removing ? checkAntigravity(process.env, antigravityPluginVersion(repo)) : undefined;
  for (const found of [tools, antigravityTools]) {
    if (found === undefined) continue;
    report.present.push(...found.present);
    report.todo.push(...found.todo);
  }
  let merged: Merged = { notes: [] };
  if (claudeOn) {
    if (!linkRules(args.mode, args.dryRun, repo, config, report)) {
      printReport(report, args.dryRun);
      return;
    }
    merged = mergeSettings(args.mode, args.dryRun, repo, config, report);
  } else if (choice?.chosen) {
    dropped(report, (scratch) => {
      if (linkRules("remove", args.dryRun, repo, config, scratch)) mergeSettings("remove", args.dryRun, repo, config, scratch);
    });
  }
  buildSchemas(args.mode, args.dryRun, repo, report);
  const skills: SkillsTarget[] = [
    ...(claudeOn ? [{ dir: join(config, "skills"), tool: "claude" }] : []),
    ...(agyOn ? [{ dir: join(gemini, "config", "skills"), tool: "antigravity-cli" }] : []),
  ];
  openSpecSkills(args.mode, args.dryRun, skills, tools?.openspecReady ?? false, report);
  heavyLock(args.mode, args.dryRun, report);
  if (claudeOn && tools && merged.base && merged.settings) {
    const setup = { home: homedir(), config, managedDir: MANAGED_DIR, base: merged.base, settings: merged.settings, nen: nenNames(repo) };
    report.kept.push(...inventory(setup, process.env, tools.servers));
  }
  let antigravityNotes: string[] = [];
  if (agyOn) antigravityNotes = antigravity(args.mode, args.dryRun, repo, gemini, report);
  else if (choice?.chosen && applied) dropped(report, (scratch) => void antigravity("remove", args.dryRun, repo, gemini, scratch));
  if (antigravityTools) report.kept.push(...antigravityTools.kept);
  if (removing) removeChoice(file, args.dryRun, report);
  else if (choice?.save && !process.exitCode) saveChoice(file, choice.tools);
  printReport(report, args.dryRun);
  for (const note of [...merged.notes, ...antigravityNotes]) console.log(`\n${note}`);
}

main();

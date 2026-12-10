import {
  chmodSync,
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  renameSync,
  statSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
import {
  applyBase,
  describe,
  equal,
  isObject,
  parseEntries,
  removeApplied,
  type Entry,
  type Json,
  type JsonObject,
} from "./settings-merge.ts";
import { COMBINATIONS_FILE, dataDir, openspecSource, syncSchemas } from "./schema-build.ts";

const USAGE = `Usage: bun scripts/apply.ts [apply|prune|remove] [--dry-run]

  apply      Link the harness rules as <config>/rules/nen, merge
             user/settings.json into <config>/settings.json, and build each
             OpenSpec schema in user/openspec/schemas, and each combination
             of a schema and layers that user/openspec/combinations.yaml
             lists, into <data>/openspec/schemas, from the installed
             OpenSpec's own schema (the default).
  prune      Do what apply does, then take every rule that isn't in the base
             out of permissions.allow, ask and deny. Only the backup brings
             them back.
  remove     Delete that link, only if it points to this repo, take out the
             settings apply added, only where they still hold its value, and
             delete the schemas apply built, unless they changed since.
  --dry-run  Print what would happen and change nothing.

<config> is $CLAUDE_CONFIG_DIR when it is set, otherwise ~/.claude.
<data> is $XDG_DATA_HOME when it is set, otherwise ~/.local/share.
Run apply again after upgrading OpenSpec, to rebuild the schemas from it.`;

const RECORD_FILE = "nen-harness.applied.json";
const BACKUP_SUFFIX = ".nen-backup";

type Mode = "apply" | "prune" | "remove";
type Args = { mode: Mode; dryRun: boolean } | "help" | null;

type LinkState =
  | { kind: "absent" }
  | { kind: "ours" }
  | { kind: "other-link"; target: string }
  | { kind: "broken-link"; target: string }
  | { kind: "not-a-link" };

function parseArgs(argv: string[]): Args {
  let mode: Mode | undefined;
  let dryRun = false;
  for (const arg of argv) {
    if (arg === "--help" || arg === "-h") return "help";
    if (arg === "--dry-run") dryRun = true;
    else if ((arg === "apply" || arg === "prune" || arg === "remove") && mode === undefined) mode = arg;
    else return null;
  }
  return { mode: mode ?? "apply", dryRun };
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

function stop(message: string): void {
  console.error(`Stopped: ${message}`);
  process.exitCode = 1;
}

function apply(state: LinkState, linkPath: string, rulesDir: string, dryRun: boolean): boolean {
  switch (state.kind) {
    case "ours":
      console.log(`Already linked: ${linkPath} -> ${rulesDir}`);
      return true;
    case "absent":
      if (dryRun) {
        console.log(`Would link ${linkPath} -> ${rulesDir}`);
      } else {
        mkdirSync(dirname(linkPath), { recursive: true });
        symlinkSync(rulesDir, linkPath);
        console.log(`Linked ${linkPath} -> ${rulesDir}`);
      }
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

function remove(state: LinkState, linkPath: string, dryRun: boolean): void {
  switch (state.kind) {
    case "ours":
      if (dryRun) {
        console.log(`Would remove ${linkPath}`);
      } else {
        unlinkSync(linkPath);
        console.log(`Removed ${linkPath}`);
      }
      return;
    case "absent":
      console.log(`Nothing to remove: ${linkPath} doesn't exist.`);
      return;
    case "other-link":
    case "broken-link":
      stop(`${linkPath} links to ${state.target}, not to this repo. It was left untouched.`);
      return;
    case "not-a-link":
      stop(`${linkPath} is a real file or folder, not a link. It was left untouched.`);
      return;
  }
}

function linkRules(mode: Mode, dryRun: boolean, repo: string, config: string): void {
  const rulesDir = join(repo, "user", "rules");
  if (!existsSync(rulesDir)) {
    stop(`the harness rules folder ${rulesDir} is missing.`);
    return;
  }
  const rulesRoot = join(config, "rules");
  const linkPath = join(rulesRoot, "nen");

  if (mode !== "remove" && rulesDir.includes(`${sep}.claude${sep}worktrees${sep}`)) {
    console.warn(`Warning: this copy is a worktree. The link breaks when the worktree is removed; run this from the main checkout.`);
  }

  const state = inspect(linkPath, rulesDir);
  if (mode === "remove") {
    remove(state, linkPath, dryRun);
    return;
  }
  if (!apply(state, linkPath, rulesDir, dryRun)) return;

  const others = otherRules(rulesRoot, linkPath);
  if (others.length > 0) {
    console.log(`\nOther rules in ${rulesRoot} load next to nen's. Neither set overrides the other, so check them for contradictions:`);
    for (const path of others) console.log(`  ${path}`);
  }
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

function printEntries(title: string, entries: Entry[]): void {
  const shown = entries.filter((entry) => entry.kind !== "container");
  if (shown.length === 0) return;
  console.log(title);
  for (const entry of shown) console.log(`  ${describe(entry)}`);
}

function mergeSettings(mode: Mode, dryRun: boolean, repo: string, config: string): void {
  const basePath = join(repo, "user", "settings.json");
  const settingsPath = join(config, "settings.json");
  const recordPath = join(config, RECORD_FILE);
  console.log(`\nSettings: ${settingsPath}`);

  const base = readJsonObject(basePath, "the harness base");
  if (base === undefined) {
    stop(`the harness base ${basePath} is missing.`);
    return;
  }
  const current = readJsonObject(settingsPath, "the settings file");
  const previous = readRecord(recordPath);
  if (base === null || current === null || previous === null) return;
  const settings = current ?? {};

  if (mode === "remove") {
    if (previous.length === 0) {
      console.log(`Nothing to remove: there's no record of settings apply added (${recordPath}).`);
      return;
    }
    const result = removeApplied(settings, previous);
    printEntries(dryRun ? "Would remove:" : "Removed:", result.removed);
    printEntries("Kept, because the value changed since apply set it:", result.kept);
    if (!dryRun) {
      if (!equal(result.settings, settings)) writeSettings(settingsPath, result.settings);
      writeRecord(recordPath, []);
    }
    return;
  }

  const result = applyBase(settings, base, previous, { prune: mode === "prune" });
  const settingsChanged = current === undefined || !equal(result.settings, settings);
  const recordChanged = !equal(result.record, previous);

  printEntries(dryRun ? "Would add:" : "Added:", result.added);
  printEntries(dryRun ? "Would take out, no longer in the base:" : "Took out, no longer in the base:", result.dropped);
  printEntries("No longer in the base, but kept because the value changed since apply set it:", result.kept);
  printEntries(dryRun ? "Would prune, not in the base:" : "Pruned, not in the base:", result.pruned);
  if (result.conflicts.length > 0) {
    console.log("Conflicts, the machine's value stays. Resolve them by hand if the base should win:");
    for (const conflict of result.conflicts) {
      console.log(`  ${conflict.path.join(".")}: machine ${JSON.stringify(conflict.machine)}, base ${JSON.stringify(conflict.base)}`);
    }
  }
  if (result.shadowed.length > 0) {
    console.log("Machine allow rules that a base deny cancels, since a deny always wins:");
    for (const { allow, deny } of result.shadowed) console.log(`  ${allow}  (denied by ${deny})`);
  }
  if (!settingsChanged && !recordChanged) {
    console.log("Settings already match the base.");
    return;
  }
  if (dryRun) return;
  if (settingsChanged) {
    writeSettings(settingsPath, result.settings);
    if (current !== undefined) console.log(`Backup of the previous file: ${settingsPath}${BACKUP_SUFFIX}`);
  }
  writeRecord(recordPath, result.record);
}

function buildSchemas(mode: Mode, dryRun: boolean, repo: string): void {
  const data = dataDir();
  console.log(`\nOpenSpec schemas: ${join(data, "openspec", "schemas")}`);
  const outcomes = syncSchemas(mode === "remove" ? "remove" : "apply", {
    overlaysDir: join(repo, "user", "openspec", "schemas"),
    layersDir: join(repo, "user", "openspec", "layers"),
    combinationsFile: join(repo, "user", "openspec", COMBINATIONS_FILE),
    dataDir: data,
    dryRun,
    source: openspecSource(),
  });
  if (outcomes.length === 0) console.log(mode === "remove" ? "Nothing to remove: apply built no schema here." : "The harness has no schemas.");
  for (const outcome of outcomes) {
    if (outcome.status === "failed") stop(outcome.message);
    else console.log(outcome.message);
  }
}

function main(): void {
  const args = parseArgs(process.argv.slice(2));
  if (args === "help") {
    console.log(USAGE);
    return;
  }
  if (args === null) {
    console.error(USAGE);
    process.exitCode = 2;
    return;
  }

  const repo = resolve(import.meta.dir, "..");
  const config = configDir();
  console.log(`Config folder: ${config}${args.dryRun ? " (dry run, nothing changes)" : ""}`);
  linkRules(args.mode, args.dryRun, repo, config);
  mergeSettings(args.mode, args.dryRun, repo, config);
  buildSchemas(args.mode, args.dryRun, repo);
}

main();

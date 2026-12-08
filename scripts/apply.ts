import { existsSync, lstatSync, mkdirSync, readdirSync, readlinkSync, realpathSync, symlinkSync, unlinkSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";

const USAGE = `Usage: bun scripts/apply.ts [apply|remove] [--dry-run]

  apply      Link the harness rules as <config>/rules/nen (the default).
  remove     Delete that link, only if it points to this repo.
  --dry-run  Print what would happen and change nothing.

<config> is $CLAUDE_CONFIG_DIR when it is set, otherwise ~/.claude.`;

type Mode = "apply" | "remove";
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
    else if ((arg === "apply" || arg === "remove") && mode === undefined) mode = arg;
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

  const rulesDir = resolve(import.meta.dir, "..", "user", "rules");
  if (!existsSync(rulesDir)) {
    stop(`the harness rules folder ${rulesDir} is missing.`);
    return;
  }
  const config = configDir();
  const rulesRoot = join(config, "rules");
  const linkPath = join(rulesRoot, "nen");

  console.log(`Config folder: ${config}${args.dryRun ? " (dry run, nothing changes)" : ""}`);
  if (args.mode === "apply" && rulesDir.includes(`${sep}.claude${sep}worktrees${sep}`)) {
    console.warn(`Warning: this copy is a worktree. The link breaks when the worktree is removed; run this from the main checkout.`);
  }

  const state = inspect(linkPath, rulesDir);
  if (args.mode === "remove") {
    remove(state, linkPath, args.dryRun);
    return;
  }
  if (!apply(state, linkPath, rulesDir, args.dryRun)) return;

  const others = otherRules(rulesRoot, linkPath);
  if (others.length > 0) {
    console.log(`\nOther rules in ${rulesRoot} load next to nen's. Neither set overrides the other, so check them for contradictions:`);
    for (const path of others) console.log(`  ${path}`);
  }
}

main();

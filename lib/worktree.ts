import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";

const USAGE = `Usage: bun worktree.ts <base|add|include|baseref|meta> [options]

  base [<base>]
      Check that the main checkout is on the base branch. Works from the main
      checkout or any of its worktrees.
  add <name> --branch <branch> [--base <base>] [--backlog <id>]
      Fetch the base from origin, then add a worktree at
      <main checkout>/.claude/worktrees/<name> on a new branch that starts at
      origin/<base> and tracks nothing, record branch.<branch>.nen-base (and
      nen-backlog when given) in local git config, and copy into it, from the
      main checkout, the ignored files .worktreeinclude lists. Run it outside
      the sandbox: git worktree add writes to .git/worktrees and .git/config,
      and the fetch may need ssh.
  include [<path>]
      Copy into the worktree at <path>, the current one by default, the
      ignored files .worktreeinclude lists, from the main checkout, leaving
      any that is already there. For a worktree another tool made, such as
      an Antigravity swarm worker's.
  baseref
      Print the worktree.baseRef setting in effect, and the file it comes
      from: the main checkout's .claude/settings.local.json, then its
      .claude/settings.json, then the user's settings.json, in
      $CLAUDE_CONFIG_DIR or ~/.claude. It reads only that key and prints
      nothing else from those files. Exits 0 when it's "head".
  meta [--branch <branch>]
      Read the local nen metadata (nen-base, nen-backlog) for the current
      branch, or the branch named, along with origin's default branch.

The base defaults to origin's default branch.

Options:
  --json  Print JSON.`;

const NAME = /^[A-Za-z0-9._-]+$/;

export class Refusal extends Error {}

export function git(cwd: string, args: string[]) {
  return spawnSync("git", args, { cwd, encoding: "utf8" });
}

export function gitOut(cwd: string, args: string[]): string {
  const result = git(cwd, args);
  if (result.status !== 0) throw new Refusal(`git ${args.join(" ")} failed: ${result.stderr.trim()}`);
  return result.stdout.trim();
}

export function mainCheckout(cwd: string): string {
  const common = gitOut(cwd, ["rev-parse", "--path-format=absolute", "--git-common-dir"]);
  if (basename(common) !== ".git") throw new Refusal(`${common} isn't a main checkout's .git folder, so there's no main checkout to work from.`);
  return dirname(common);
}

export function defaultBranch(main: string): string {
  const result = git(main, ["symbolic-ref", "--quiet", "--short", "refs/remotes/origin/HEAD"]);
  if (result.status !== 0) throw new Refusal("origin's default branch isn't known here: run git remote set-head origin --auto, or give the base.");
  return result.stdout.trim().replace(/^origin\//, "");
}

export function ensureWorktreeOf(worktree: string, main: string): string {
  const inside = git(worktree, ["rev-parse", "--path-format=absolute", "--git-common-dir", "--abbrev-ref", "HEAD"]);
  const [common, branch] = inside.status === 0 ? inside.stdout.trim().split("\n") : [];
  if (common !== join(main, ".git") || branch === undefined) {
    throw new Refusal(`${worktree} already exists but isn't a worktree of ${main}.`);
  }
  return branch;
}

export function ensureBasePushed(main: string, base: string): void {
  const fetch = git(main, ["fetch", "--quiet", "origin", base]);
  if (fetch.status !== 0) {
    if (/couldn't find remote ref/.test(fetch.stderr)) throw new Refusal(`origin has no branch ${base}.`);
    throw new Refusal(`git fetch origin ${base} failed: ${fetch.stderr.trim()}`);
  }
  const ahead = Number(gitOut(main, ["rev-list", "--count", `origin/${base}..${base}`]));
  if (ahead > 0) {
    throw new Refusal(`${base} has ${ahead} local commit${ahead === 1 ? "" : "s"} not on origin/${base}: push ${base} first so the worktree starts from the latest base.`);
  }
}

export type BaseCheck = { ok: boolean; main: string; branch: string; base: string };

export function checkBase(cwd: string, base?: string): BaseCheck {
  const main = mainCheckout(cwd);
  const wanted = base ?? defaultBranch(main);
  const branch = gitOut(main, ["branch", "--show-current"]);
  return { ok: branch === wanted, main, branch, base: wanted };
}

export type BranchMeta = { branch: string; base: string | null; backlog: string | null; defaultBase: string | null };

function gitConfigGet(cwd: string, key: string): string | null {
  const result = git(cwd, ["config", "--get", key]);
  if (result.status !== 0) return null;
  const value = result.stdout.trim();
  return value === "" ? null : value;
}

export function readBranchMeta(cwd: string, branch?: string): BranchMeta {
  const main = mainCheckout(cwd);
  const resolved = branch ?? gitOut(cwd, ["branch", "--show-current"]);
  if (resolved === "") throw new Refusal("This checkout is on a detached HEAD: pass --branch or check out a branch first.");
  let defaultBase: string | null = null;
  try {
    defaultBase = defaultBranch(main);
  } catch {
    defaultBase = null;
  }
  return {
    branch: resolved,
    base: gitConfigGet(main, `branch.${resolved}.nen-base`),
    backlog: gitConfigGet(main, `branch.${resolved}.nen-backlog`),
    defaultBase,
  };
}

function worktreeIncludes(main: string): string[] {
  const list = join(main, ".worktreeinclude");
  if (!existsSync(list)) return [];
  const matched = gitOut(main, ["ls-files", "-z", "--others", "--ignored", `--exclude-from=${list}`])
    .split("\0")
    .filter((path) => path !== "");
  if (matched.length === 0) return [];
  const ignored = spawnSync("git", ["check-ignore", "-z", "--stdin"], { cwd: main, encoding: "utf8", input: matched.join("\0") });
  if (ignored.status !== 0 && ignored.status !== 1) throw new Refusal(`git check-ignore failed: ${ignored.stderr.trim()}`);
  return ignored.stdout.split("\0").filter(Boolean).sort();
}

export type Unreadable = { path: string; reason: "blocked" | "not JSON" };
export type BaseRef = { ok: boolean; value: unknown; source: string | null; unreadable: Unreadable[] };

function blocked(error: unknown): boolean {
  const code = (error as { code?: string }).code;
  return code === "EACCES" || code === "EPERM";
}

export function checkBaseRef(cwd: string, configDir: string): BaseRef {
  const main = mainCheckout(cwd);
  const files = [join(main, ".claude", "settings.local.json"), join(main, ".claude", "settings.json"), join(configDir, "settings.json")];
  const unreadable: Unreadable[] = [];
  for (const path of files) {
    let text: string;
    try {
      text = readFileSync(path, "utf8");
    } catch (error) {
      if (blocked(error)) unreadable.push({ path, reason: "blocked" });
      else if ((error as { code?: string }).code !== "ENOENT") throw error;
      continue;
    }
    if (text.trim() === "") continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      unreadable.push({ path, reason: "not JSON" });
      continue;
    }
    const worktree = (parsed as { worktree?: unknown } | null)?.worktree;
    const value = typeof worktree === "object" && worktree !== null ? (worktree as { baseRef?: unknown }).baseRef : undefined;
    if (value !== undefined) return { ok: value === "head", value, source: path, unreadable };
  }
  return { ok: false, value: null, source: null, unreadable };
}

function copyIncludes(main: string, path: string): { copied: string[]; kept: string[] } {
  const copied: string[] = [];
  const kept: string[] = [];
  for (const rel of worktreeIncludes(main)) {
    if (existsSync(join(path, rel))) {
      kept.push(rel);
      continue;
    }
    mkdirSync(dirname(join(path, rel)), { recursive: true });
    cpSync(join(main, rel), join(path, rel), { preserveTimestamps: true });
    copied.push(rel);
  }
  return { copied, kept };
}

export function attachWorktree(main: string, path: string, branch: string, start: string): string[] {
  gitOut(main, ["worktree", "add", "--quiet", "--no-track", "-b", branch, path, start]);
  return copyIncludes(main, path).copied;
}

export type Included = { path: string; copied: string[]; kept: string[] };

export function includeInto(cwd: string, target?: string): Included {
  const main = mainCheckout(cwd);
  const folder = resolve(cwd, target ?? ".");
  if (!existsSync(folder)) throw new Refusal(`${folder} doesn't exist.`);
  const inside = git(folder, ["rev-parse", "--path-format=absolute", "--git-common-dir", "--show-toplevel"]);
  const [common, path] = inside.status === 0 ? inside.stdout.trim().split("\n") : [];
  if (common !== join(main, ".git") || path === undefined) throw new Refusal(`${folder} isn't a worktree of ${main}.`);
  if (path === main) throw new Refusal(`${path} is the main checkout, where those files already are: give a worktree's path.`);
  return { path, ...copyIncludes(main, path) };
}

export type Added = { path: string; branch: string; base: string; backlog?: string; start: string; copied: string[] };

export function addWorktree(cwd: string, name: string, branch: string, base?: string, backlog?: string): Added {
  const main = mainCheckout(cwd);
  const wanted = base ?? defaultBranch(main);
  const path = join(main, ".claude", "worktrees", name);
  if (existsSync(path)) throw new Refusal(`${path} already exists. To resume there, enter it instead.`);
  if (git(main, ["show-ref", "--verify", "--quiet", `refs/heads/${branch}`]).status === 0) throw new Refusal(`The branch ${branch} already exists. To resume on it, add its worktree with git worktree add ${path} ${branch}.`);

  const fetch = git(main, ["fetch", "--quiet", "origin", wanted]);
  if (fetch.status !== 0) {
    if (/couldn't find remote ref/.test(fetch.stderr)) throw new Refusal(`origin has no branch ${wanted}.`);
    throw new Refusal(`git fetch origin ${wanted} failed: ${fetch.stderr.trim()}`);
  }
  const start = gitOut(main, ["rev-parse", "--verify", `refs/remotes/origin/${wanted}^{commit}`]);
  const copied = attachWorktree(main, path, branch, `origin/${wanted}`);
  gitOut(main, ["config", `branch.${branch}.nen-base`, wanted]);
  if (backlog !== undefined && backlog !== "") gitOut(main, ["config", `branch.${branch}.nen-backlog`, backlog]);
  return { path, branch, base: wanted, ...(backlog ? { backlog } : {}), start, copied };
}

type Options = { command: "base" | "add" | "include" | "baseref" | "meta"; positional: string[]; branch?: string; base?: string; backlog?: string; json: boolean };

function parseArgs(argv: string[]): Options | "help" | string {
  const positional: string[] = [];
  let branch: string | undefined;
  let base: string | undefined;
  let backlog: string | undefined;
  let json = false;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--help" || arg === "-h") return "help";
    if (arg === "--json") json = true;
    else if (arg === "--branch" || arg === "--base" || arg === "--backlog") {
      const value = argv[index + 1];
      if (value === undefined || value.startsWith("--")) return `${arg} needs a value.`;
      index += 1;
      if (arg === "--branch") branch = value;
      else if (arg === "--base") base = value;
      else backlog = value;
    } else if (arg.startsWith("--")) return `Unknown option ${arg}.`;
    else positional.push(arg);
  }
  const [command, ...rest] = positional;
  if (command === "base") {
    if (rest.length > 1 || branch !== undefined || backlog !== undefined || (rest.length === 1 && base !== undefined)) return "base takes at most one branch.";
    return { command, positional: [], base: rest[0] ?? base, json };
  }
  if (command === "add") {
    const [name, ...extra] = rest;
    if (name === undefined || extra.length > 0) return "add takes one worktree name.";
    if (!NAME.test(name) || name === "." || name === "..") return `"${name}" isn't a folder name: use letters, digits, dots, dashes and underscores.`;
    if (branch === undefined) return "add needs --branch.";
    if (spawnSync("git", ["check-ref-format", "--branch", branch]).status !== 0) return `"${branch}" isn't a valid branch name.`;
    return { command, positional: [name], branch, base, backlog, json };
  }
  if (command === "include") {
    if (rest.length > 1 || branch !== undefined || base !== undefined || backlog !== undefined) return "include takes at most one path.";
    return { command, positional: rest, json };
  }
  if (command === "baseref") {
    if (rest.length > 0 || branch !== undefined || base !== undefined || backlog !== undefined) return "baseref takes no arguments.";
    return { command, positional: [], json };
  }
  if (command === "meta") {
    if (rest.length > 0 || base !== undefined || backlog !== undefined) return "meta takes only --branch and --json.";
    return { command, positional: [], branch, json };
  }
  return "Give a command: base, add, include, baseref or meta.";
}

function main(): number {
  const args = parseArgs(process.argv.slice(2));
  if (args === "help") {
    console.log(USAGE);
    return 0;
  }
  if (typeof args === "string") {
    console.error(`${args}\n\n${USAGE}`);
    return 2;
  }
  try {
    if (args.command === "base") {
      const check = checkBase(process.cwd(), args.base);
      if (args.json) console.log(JSON.stringify(check));
      else if (check.ok) console.log(`The main checkout, ${check.main}, is on ${check.base}.`);
      else console.log(`The main checkout, ${check.main}, is on ${check.branch || "a detached HEAD"}, not ${check.base}: check out ${check.base} there first, so the steps that run from it, such as scripts/dev/up.sh, use the base.`);
      return check.ok ? 0 : 1;
    }
    if (args.command === "baseref") {
      const check = checkBaseRef(process.cwd(), process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude"));
      if (args.json) console.log(JSON.stringify(check));
      else {
        if (check.source === null) console.log(`worktree.baseRef isn't set in any settings file it could read. Set it to "head", as nen-harness's settings base does with bun scripts/apply.ts, so each subagent's worktree starts from the change.`);
        else if (check.ok) console.log(`worktree.baseRef is "head", from ${check.source}.`);
        else console.log(`worktree.baseRef is ${JSON.stringify(check.value)}, from ${check.source}, not "head": each subagent's worktree would start from origin's default branch, without the change. Set it to "head" there.`);
        for (const file of check.unreadable) {
          if (file.reason === "blocked") console.log(`Couldn't read ${file.path}: the sandbox or the file's permissions block it, so run this outside the sandbox to read it.`);
          else console.log(`${file.path} isn't valid JSON, so it was skipped.`);
        }
      }
      return check.ok ? 0 : 1;
    }
    if (args.command === "meta") {
      const meta = readBranchMeta(process.cwd(), args.branch);
      if (args.json) console.log(JSON.stringify(meta));
      else {
        console.log(`Branch: ${meta.branch}`);
        console.log(`Base: ${meta.base ?? `(unset; default ${meta.defaultBase ?? "unknown"})`}`);
        if (meta.backlog !== null) console.log(`Backlog: ${meta.backlog}`);
      }
      return 0;
    }
    if (args.command === "include") {
      const included = includeInto(process.cwd(), args.positional[0]);
      if (args.json) console.log(JSON.stringify(included));
      else {
        if (included.copied.length > 0) console.log(`Copied from the main checkout into ${included.path}: ${included.copied.join(", ")}`);
        if (included.kept.length > 0) console.log(`Already in ${included.path}, left as they were: ${included.kept.join(", ")}`);
        if (included.copied.length === 0 && included.kept.length === 0) console.log("No ignored files to copy from the main checkout.");
      }
      return 0;
    }
    const added = addWorktree(process.cwd(), args.positional[0], args.branch!, args.base, args.backlog);
    if (args.json) console.log(JSON.stringify(added));
    else {
      console.log(`Added ${added.path}, on ${added.branch} from origin/${added.base} at ${added.start.slice(0, 7)}, tracking nothing.`);
      console.log(added.copied.length > 0 ? `Copied from the main checkout: ${added.copied.join(", ")}` : "No ignored files to copy from the main checkout.");
    }
    return 0;
  } catch (error) {
    if (!(error instanceof Refusal)) throw error;
    console.error(error.message);
    return 1;
  }
}

if (import.meta.main) process.exitCode = main();

import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync } from "node:fs";
import { basename, dirname, join } from "node:path";

const USAGE = `Usage: bun worktree.ts <base|add> [options]

  base [<base>]
      Check that the main checkout is on the base branch. Works from the main
      checkout or any of its worktrees.
  add <name> --branch <branch> [--base <base>]
      Fetch the base from origin, then add a worktree at
      <main checkout>/.claude/worktrees/<name> on a new branch that starts at
      origin/<base> and tracks nothing, and copy into it, from the main
      checkout, the ignored files .worktreeinclude lists. Run it outside the
      sandbox: git worktree add writes to .git/worktrees, and the fetch may
      need ssh.

The base defaults to origin's default branch.

Options:
  --json  Print JSON.`;

const NAME = /^[A-Za-z0-9._-]+$/;

class Refusal extends Error {}

function git(cwd: string, args: string[]) {
  return spawnSync("git", args, { cwd, encoding: "utf8" });
}

function gitOut(cwd: string, args: string[]): string {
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

export type BaseCheck = { ok: boolean; main: string; branch: string; base: string };

export function checkBase(cwd: string, base?: string): BaseCheck {
  const main = mainCheckout(cwd);
  const wanted = base ?? defaultBranch(main);
  const branch = gitOut(main, ["branch", "--show-current"]);
  return { ok: branch === wanted, main, branch, base: wanted };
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

export type Added = { path: string; branch: string; base: string; start: string; copied: string[] };

export function addWorktree(cwd: string, name: string, branch: string, base?: string): Added {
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
  gitOut(main, ["worktree", "add", "--quiet", "--no-track", "-b", branch, path, `origin/${wanted}`]);

  const copied = worktreeIncludes(main);
  for (const rel of copied) {
    mkdirSync(dirname(join(path, rel)), { recursive: true });
    cpSync(join(main, rel), join(path, rel), { preserveTimestamps: true });
  }
  return { path, branch, base: wanted, start, copied };
}

type Options = { command: "base" | "add"; positional: string[]; branch?: string; base?: string; json: boolean };

function parseArgs(argv: string[]): Options | "help" | string {
  const positional: string[] = [];
  let branch: string | undefined;
  let base: string | undefined;
  let json = false;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--help" || arg === "-h") return "help";
    if (arg === "--json") json = true;
    else if (arg === "--branch" || arg === "--base") {
      const value = argv[index + 1];
      if (value === undefined || value.startsWith("--")) return `${arg} needs a value.`;
      index += 1;
      if (arg === "--branch") branch = value;
      else base = value;
    } else if (arg.startsWith("--")) return `Unknown option ${arg}.`;
    else positional.push(arg);
  }
  const [command, ...rest] = positional;
  if (command === "base") {
    if (rest.length > 1 || branch !== undefined || (rest.length === 1 && base !== undefined)) return "base takes at most one branch.";
    return { command, positional: [], base: rest[0] ?? base, json };
  }
  if (command === "add") {
    const [name, ...extra] = rest;
    if (name === undefined || extra.length > 0) return "add takes one worktree name.";
    if (!NAME.test(name) || name === "." || name === "..") return `"${name}" isn't a folder name: use letters, digits, dots, dashes and underscores.`;
    if (branch === undefined) return "add needs --branch.";
    if (spawnSync("git", ["check-ref-format", "--branch", branch]).status !== 0) return `"${branch}" isn't a valid branch name.`;
    return { command, positional: [name], branch, base, json };
  }
  return "Give a command: base or add.";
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
    const added = addWorktree(process.cwd(), args.positional[0], args.branch!, args.base);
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

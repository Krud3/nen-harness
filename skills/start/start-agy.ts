#!/usr/bin/env bun
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { addWorktree, checkBase, defaultBranch, ensureBasePushed, ensureWorktreeOf, mainCheckout, readBranchMeta, Refusal } from "../../lib/worktree.ts";

const USAGE = `Usage: nen-start <name> [--base <branch>] [--backlog <id>] [-- <agy flags>...]

  Create or reuse the change worktree .claude/worktrees/<name> and launch an
  interactive Antigravity CLI session inside it with /nen:start <name>.

  Works with any method you choose next (direct prompt, hola-ai, grill-me,
  prototypes, or /nen:plan). Extra flags after -- are passed to agy.

Options:
  --base <branch>  Base branch to branch from and verify on the main checkout.
  --backlog <id>   Backlog item ID for the branch name and commit footers.`;

const NAME = /^[A-Za-z0-9._-]+$/;

type Options = {
  name: string;
  base?: string;
  backlog?: string;
  agyArgs: string[];
};

export function parseArgs(argv: string[]): Options | "help" | string {
  const sepIndex = argv.indexOf("--");
  const own = sepIndex === -1 ? argv : argv.slice(0, sepIndex);
  const agyArgs = sepIndex === -1 ? [] : argv.slice(sepIndex + 1);
  const positional: string[] = [];
  let base: string | undefined;
  let backlog: string | undefined;

  for (let index = 0; index < own.length; index += 1) {
    const arg = own[index]!;
    if (arg === "--help" || arg === "-h") return "help";
    if (arg === "--base" || arg.startsWith("--base=")) {
      const value = arg === "--base" ? own[++index] : arg.slice("--base=".length);
      if (value === undefined || value === "" || value.startsWith("--")) return "--base needs a branch name.";
      base = value;
    } else if (arg === "--backlog" || arg.startsWith("--backlog=")) {
      const value = arg === "--backlog" ? own[++index] : arg.slice("--backlog=".length);
      if (value === undefined || value === "" || value.startsWith("--")) return "--backlog needs an ID.";
      backlog = value;
    } else if (arg.startsWith("-")) {
      return `Unknown option ${arg}. Pass Antigravity flags after --.`;
    } else {
      positional.push(arg);
    }
  }

  const [name, ...extra] = positional;
  if (name === undefined) return "Give a change name.";
  if (extra.length > 0) return `Unexpected argument ${extra[0]}.`;
  if (!NAME.test(name) || name === "." || name === "..") {
    return `"${name}" isn't a valid change name: use letters, digits, dots, dashes and underscores.`;
  }

  return { name, base, backlog, agyArgs };
}

function start(options: Options): number {
  const main = mainCheckout(process.cwd());
  const worktree = join(main, ".claude", "worktrees", options.name);
  const worktreeExists = existsSync(worktree);

  let existingBranch: string | undefined;
  let storedBase: string | null = null;
  let storedBacklog: string | null = null;
  if (worktreeExists) {
    existingBranch = ensureWorktreeOf(worktree, main);
    const meta = readBranchMeta(main, existingBranch);
    storedBase = meta.base;
    storedBacklog = meta.backlog;
  }

  const base = options.base ?? storedBase ?? defaultBranch(main);
  const baseStatus = checkBase(main, base);
  if (!baseStatus.ok) {
    throw new Refusal(
      `The main checkout, ${baseStatus.main}, is on ${baseStatus.branch || "a detached HEAD"}, not ${baseStatus.base}: check out ${baseStatus.base} there first.`,
    );
  }

  const agy = Bun.which("agy");
  if (agy === null) throw new Refusal("agy isn't installed, or isn't on PATH.");

  if (worktreeExists) {
    console.log(`Resuming ${options.name} in ${worktree} (${existingBranch}).`);
  } else {
    ensureBasePushed(main, base);
    const branch = options.backlog ? `change/${options.backlog}-${options.name}` : `change/${options.name}`;
    const added = addWorktree(main, options.name, branch, base, options.backlog);
    console.log(`Added ${added.path}, on ${added.branch} from origin/${added.base} at ${added.start.slice(0, 7)}.`);
    if (added.copied.length > 0) console.log(`Copied from the main checkout: ${added.copied.join(", ")}`);
  }

  const parts = [`/nen:start ${options.name}`];
  if (options.base !== undefined) parts.push(`--base ${options.base}`);
  const effectiveBacklog = options.backlog ?? storedBacklog ?? undefined;
  if (effectiveBacklog !== undefined && options.backlog !== undefined) parts.push(`--backlog ${effectiveBacklog}`);
  const prompt = parts.join(" ");

  const launched = spawnSync(agy, ["-i", prompt, ...options.agyArgs], { cwd: worktree, stdio: "inherit" });
  if (launched.error !== undefined) throw new Refusal(`Couldn't start agy: ${launched.error.message}`);
  return launched.status ?? 1;
}

function main(): number {
  const parsed = parseArgs(process.argv.slice(2));
  if (parsed === "help") {
    console.log(USAGE);
    return 0;
  }
  if (typeof parsed === "string") {
    console.error(`${parsed}\n\n${USAGE}`);
    return 2;
  }
  try {
    return start(parsed);
  } catch (error) {
    if (!(error instanceof Refusal)) throw error;
    console.error(error.message);
    return 1;
  }
}

if (import.meta.main) process.exitCode = main();

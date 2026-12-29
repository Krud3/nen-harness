#!/usr/bin/env bun
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { addWorktree, checkBase, defaultBranch, git, gitOut, mainCheckout, Refusal } from "./worktree.ts";

const USAGE = `Usage: nen-orchestrate <change> [max-workers] [--base <branch>] [-- <agy flags>...]

  Create or reuse the change worktree .claude/worktrees/<change> for an
  OpenSpec change and launch an interactive Antigravity CLI session inside it
  with /nen:orchestrate <change>.

  Reads Backlog: and Base: from openspec/changes/<change>/proposal.md unless
  --base overrides the base branch. Extra flags after -- are passed to agy.

Options:
  --base <branch>  Base branch to branch from and verify on the main checkout.`;

const NAME = /^[A-Za-z0-9._-]+$/;
const POSITIVE_INT = /^[1-9]\d*$/;

type Options = {
  change: string;
  maxWorkers?: number;
  base?: string;
  agyArgs: string[];
};

export type ProposalMeta = { backlog?: string; base?: string };

export function parseProposalMeta(text: string): ProposalMeta {
  const meta: ProposalMeta = {};
  const lines = text.split(/\r?\n/);
  for (let index = 0; index < Math.min(lines.length, 6); index += 1) {
    const line = lines[index]!.trim();
    if (line === "") continue;
    if (line.startsWith("#")) break;
    const backlog = /^Backlog:\s*(\S+)\s*$/.exec(line);
    if (backlog && meta.backlog === undefined) {
      meta.backlog = backlog[1];
      continue;
    }
    const base = /^Base:\s*(\S+)\s*$/.exec(line);
    if (base && meta.base === undefined) {
      meta.base = base[1];
      continue;
    }
    break;
  }
  return meta;
}

export function parseArgs(argv: string[]): Options | "help" | string {
  const sepIndex = argv.indexOf("--");
  const own = sepIndex === -1 ? argv : argv.slice(0, sepIndex);
  const agyArgs = sepIndex === -1 ? [] : argv.slice(sepIndex + 1);
  const positional: string[] = [];
  let base: string | undefined;

  for (let index = 0; index < own.length; index += 1) {
    const arg = own[index]!;
    if (arg === "--help" || arg === "-h") return "help";
    if (arg === "--base" || arg.startsWith("--base=")) {
      const value = arg === "--base" ? own[++index] : arg.slice("--base=".length);
      if (value === undefined || value === "" || value.startsWith("--")) return "--base needs a branch name.";
      base = value;
    } else if (arg.startsWith("-")) {
      return `Unknown option ${arg}. Pass Antigravity flags after --.`;
    } else {
      positional.push(arg);
    }
  }

  const [change, workersRaw, ...extra] = positional;
  if (change === undefined) return "Give a change name.";
  if (extra.length > 0) return `Unexpected argument ${extra[0]}.`;
  if (!NAME.test(change) || change === "." || change === "..") {
    return `"${change}" isn't a valid change name: use letters, digits, dots, dashes and underscores.`;
  }

  let maxWorkers: number | undefined;
  if (workersRaw !== undefined) {
    if (!POSITIVE_INT.test(workersRaw)) return `max-workers must be a positive integer, got "${workersRaw}".`;
    maxWorkers = Number(workersRaw);
  }

  return { change, maxWorkers, base, agyArgs };
}

function readProposal(paths: string[]): ProposalMeta {
  for (const path of paths) {
    if (existsSync(path)) return parseProposalMeta(readFileSync(path, "utf8"));
  }
  return {};
}

function ensureWorktreeOf(worktree: string, main: string): string {
  const inside = git(worktree, ["rev-parse", "--path-format=absolute", "--git-common-dir", "--abbrev-ref", "HEAD"]);
  const [common, branch] = inside.status === 0 ? inside.stdout.trim().split("\n") : [];
  if (common !== join(main, ".git") || branch === undefined) {
    throw new Refusal(`${worktree} already exists but isn't a worktree of ${main}.`);
  }
  return branch;
}

function ensureBasePushed(main: string, base: string): void {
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

function start(options: Options): number {
  const main = mainCheckout(process.cwd());
  const worktree = join(main, ".claude", "worktrees", options.change);
  const worktreeExists = existsSync(worktree);
  const mainChangeDir = join(main, "openspec", "changes", options.change);

  if (!worktreeExists && !existsSync(mainChangeDir)) {
    throw new Refusal(`openspec/changes/${options.change} wasn't found in ${main}. Check the change name or the branch it was planned on.`);
  }

  const meta = readProposal([join(worktree, "openspec", "changes", options.change, "proposal.md"), join(mainChangeDir, "proposal.md")]);
  const base = options.base ?? meta.base ?? defaultBranch(main);
  const baseStatus = checkBase(main, base);
  if (!baseStatus.ok) {
    throw new Refusal(
      `The main checkout, ${baseStatus.main}, is on ${baseStatus.branch || "a detached HEAD"}, not ${baseStatus.base}: check out ${baseStatus.base} there first.`,
    );
  }

  const agy = Bun.which("agy");
  if (agy === null) throw new Refusal("agy isn't installed, or isn't on PATH.");

  if (worktreeExists) {
    const branch = ensureWorktreeOf(worktree, main);
    console.log(`Resuming ${options.change} in ${worktree} (${branch}).`);
  } else {
    ensureBasePushed(main, base);
    const branch = meta.backlog ? `change/${meta.backlog}-${options.change}` : `change/${options.change}`;
    const added = addWorktree(main, options.change, branch, base);
    console.log(`Added ${added.path}, on ${added.branch} from origin/${added.base} at ${added.start.slice(0, 7)}.`);
    if (added.copied.length > 0) console.log(`Copied from the main checkout: ${added.copied.join(", ")}`);
  }

  const workers = options.maxWorkers === undefined ? "" : ` ${options.maxWorkers}`;
  const baseNote = options.base !== undefined && options.base !== meta.base ? ` (base: ${options.base})` : "";
  const prompt = `/nen:orchestrate ${options.change}${workers}${baseNote}`;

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

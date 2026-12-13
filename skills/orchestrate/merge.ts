import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { parseTasks, taskScope, type Scope, type Task } from "./plan.ts";

const USAGE = `Usage: bun merge.ts <prove|merge|done> <change> [options]

Run it from the change worktree. Exit 0: go on. Exit 1: stop and look at what
it printed. Exit 2: a usage or git error.

  prove  For a tdd task: check its branch's scope, check out its test commit
         detached in the change worktree, run the test command there, and go
         back to the change branch. The tests must fail there.
  merge  Check the task branch's scope, merge it into the change branch with
         --no-ff and the task's footers, and run the task's tests.
  done   Mark the tasks done in tasks.md and commit that file alone, then
         remove each branch's worktree and the branch, never forcing either.
         Run it outside the sandbox, which keeps .git/worktrees read-only.

Options:
  --root <dir>      The change worktree. Default: the current folder.
  --task <id>       The task. For done, the tasks, separated by commas.
  --branch <name>   The task's branch. For done, the branches to remove,
                    separated by commas.
  --test <command>  For prove and merge: the command that runs the task's
                    tests. merge needs it for a tdd or test task.
  --commit <hash>   For prove: the test commit to prove in place of the
                    task's first, such as a review fix's.`;

const FAIL_LINES = 40;
const PASS_LINES = 5;
const TESTED = new Set(["tdd", "test"]);
const TASK_LINE = /^- \[([ xX])\] (\S+)(?=\s|$)/;

type Command = "prove" | "merge" | "done";
type Options = { command: Command; change: string; root: string; tasks: string[]; branches: string[]; test?: string; commit?: string };
type TestRun = { status: number; log: string; lines: string[] };

export function markTasks(text: string, ids: string[]): { text: string; marked: string[]; already: string[]; missing: string[] } {
  const wanted = new Set(ids);
  const marked: string[] = [];
  const already: string[] = [];
  const lines = text.split("\n").map((line) => {
    const match = TASK_LINE.exec(line);
    if (match === null || !wanted.has(match[2])) return line;
    if (match[1] !== " ") {
      already.push(match[2]);
      return line;
    }
    marked.push(match[2]);
    return `- [x]${line.slice(5)}`;
  });
  const found = new Set([...marked, ...already]);
  return { text: lines.join("\n"), marked, already, missing: ids.filter((id) => !found.has(id)) };
}

export function backlogId(proposal: string): string | null {
  const first = proposal.split("\n", 1)[0];
  return /^Backlog:\s*(\S.*?)\s*$/.exec(first)?.[1] ?? null;
}

function git(root: string, args: string[]) {
  return spawnSync("git", ["-C", root, ...args], { encoding: "utf8" });
}

function gitOut(root: string, args: string[]): string {
  const result = git(root, args);
  if (result.status !== 0) throw new Error(`git ${args.join(" ")} failed in ${root}: ${result.stderr.trim()}`);
  return result.stdout.trim();
}

function changeDir(options: Options): string {
  return join(options.root, "openspec", "changes", options.change);
}

function tasksPath(options: Options): string {
  return join(changeDir(options), "tasks.md");
}

function readTasks(options: Options): Task[] {
  const path = tasksPath(options);
  if (!existsSync(path)) throw new Error(`There's no ${path}.`);
  return parseTasks(readFileSync(path, "utf8")).tasks;
}

function findTask(options: Options): Task {
  const task = readTasks(options).find((item) => item.id === options.tasks[0]);
  if (task === undefined) throw new Error(`No task has the id ${options.tasks[0]}.`);
  return task;
}

function footers(options: Options, ids: string[]): string {
  const proposal = join(changeDir(options), "proposal.md");
  const backlog = existsSync(proposal) ? backlogId(readFileSync(proposal, "utf8")) : null;
  return [...ids.map((id) => `Task: ${id}`), ...(backlog ? [`Refs: ${backlog}`] : [])].join("\n");
}

function currentBranch(root: string): string {
  const result = git(root, ["symbolic-ref", "-q", "--short", "HEAD"]);
  if (result.status !== 0) throw new Error(`The change worktree, ${root}, isn't on a branch. Check out the change branch there first.`);
  return result.stdout.trim();
}

function uncommitted(root: string): string[] {
  return gitOut(root, ["status", "--porcelain", "--untracked-files=no"]).split("\n").filter(Boolean);
}

function scopeProblems(scope: Scope): string[] {
  const lines: string[] = [];
  if (scope.commits.length === 0) lines.push("It has no commits on top of the change.");
  if (scope.outside.length > 0) lines.push("Changed outside its touches:", ...scope.outside.map((file) => `  ${file}`));
  if (scope.testsFirst === false) lines.push("Its first commit isn't a test commit: in a tdd task the tests come first, alone.");
  return lines;
}

function checkScope(options: Options, task: Task, nothing: string): Scope | null {
  const branch = options.branches[0];
  const scope = taskScope(options.root, task, branch);
  const problems = scopeProblems(scope);
  if (problems.length === 0) return scope;
  console.log(`Task ${task.id} on ${branch}: ${scope.commits.length} commits, ${scope.files.length} files changed.`);
  for (const line of problems) console.log(line);
  console.log(nothing);
  return null;
}

function checkClean(root: string, nothing: string): boolean {
  const changes = uncommitted(root);
  if (changes.length === 0) return true;
  console.log(`The change worktree has uncommitted changes. Commit them or set them aside first:`);
  for (const line of changes) console.log(`  ${line}`);
  console.log(nothing);
  return false;
}

function runTests(options: Options, command: string, name: string): TestRun {
  const log = join(tmpdir(), "nen-merge", options.change, `${name}.log`);
  mkdirSync(dirname(log), { recursive: true });
  const result = spawnSync("sh", ["-c", `exec >"$NEN_MERGE_LOG" 2>&1\n${command}`], {
    cwd: options.root,
    env: { ...process.env, NEN_MERGE_LOG: log },
    stdio: "ignore",
  });
  if (result.error) throw result.error;
  const text = existsSync(log) ? readFileSync(log, "utf8").replace(/\n$/, "") : "";
  return { status: result.status ?? 128, log, lines: text === "" ? [] : text.split("\n") };
}

function printTail(run: TestRun, count: number): void {
  const tail = run.lines.slice(-count);
  console.log(`Log: ${run.log}. ${run.lines.length > count ? `Its last ${tail.length} lines:` : "Its output:"}`);
  for (const line of tail) console.log(`  ${line}`);
}

function testCommit(options: Options, scope: Scope): string {
  const branch = options.branches[0];
  if (options.commit === undefined) return scope.testCommit!;
  const resolved = git(options.root, ["rev-parse", "--verify", "-q", `${options.commit}^{commit}`]);
  if (resolved.status !== 0) throw new Error(`${options.commit} isn't a commit.`);
  const hash = resolved.stdout.trim();
  const onBranch = gitOut(options.root, ["rev-list", `HEAD..${branch}`]).split("\n");
  if (!onBranch.includes(hash)) throw new Error(`${options.commit} isn't one of ${branch}'s commits on top of the change.`);
  return hash;
}

function prove(options: Options): number {
  const task = findTask(options);
  const branch = options.branches[0];
  if (options.test === undefined) throw new Error("prove needs --test, the command that runs the task's tests.");
  if (task.type !== "tdd" && options.commit === undefined) throw new Error(`Task ${task.id} is a ${task.type ?? "untyped"} task, with no red to prove: its tests run with merge.`);
  const scope = checkScope(options, task, "Nothing ran.");
  if (scope === null) return 1;
  const commit = testCommit(options, scope);
  if (!checkClean(options.root, "Nothing ran.")) return 1;
  const current = currentBranch(options.root);
  const subject = gitOut(options.root, ["log", "-1", "--format=%h %s", commit]);
  gitOut(options.root, ["checkout", "-q", "--detach", commit]);
  let run: TestRun | undefined;
  let failure: unknown;
  try {
    run = runTests(options, options.test, `${task.id}-prove`);
  } catch (error) {
    failure = error;
  }
  const back = git(options.root, ["checkout", "-q", current]);
  if (back.status !== 0) {
    console.error(`Couldn't go back to ${current}: ${back.stderr.trim()}`);
    console.error(`The change worktree is detached at ${subject}. Look at git status there before anything else.`);
    return 2;
  }
  if (failure !== undefined) throw failure;
  console.log(`Task ${task.id} on ${branch}, test commit ${subject}.`);
  if (run!.status === 0) {
    console.log("The tests pass at the test commit, so they don't test the new behavior: send the task back.");
    printTail(run!, PASS_LINES);
    console.log(`Back on ${current}.`);
    return 1;
  }
  console.log(`The tests fail there, with exit code ${run!.status}. Check that they fail for the reason the report gave.`);
  printTail(run!, FAIL_LINES);
  console.log(`Back on ${current}.`);
  return 0;
}

function merge(options: Options): number {
  const task = findTask(options);
  const branch = options.branches[0];
  if (options.test === undefined && TESTED.has(task.type ?? "")) throw new Error(`Task ${task.id} is a ${task.type} task: give --test, the command that runs its tests.`);
  if (checkScope(options, task, "Nothing merged.") === null) return 1;
  if (!checkClean(options.root, "Nothing merged.")) return 1;
  const current = currentBranch(options.root);
  const result = git(options.root, ["merge", "--no-ff", "-m", `chore(${options.change}): merge task ${task.id}`, "-m", footers(options, [task.id]), branch]);
  if (result.status !== 0) {
    const conflicts = gitOut(options.root, ["diff", "--name-only", "--diff-filter=U"]).split("\n").filter(Boolean);
    if (conflicts.length === 0) throw new Error(`git merge ${branch} failed: ${(result.stderr || result.stdout).trim()}`);
    gitOut(options.root, ["merge", "--abort"]);
    console.log(`Merging ${branch} into ${current} conflicts in:`);
    for (const file of conflicts) console.log(`  ${file}`);
    console.log("The merge was aborted. A conflict means some task's touches was wrong: go through the plan with the owner.");
    return 1;
  }
  console.log(`Merged ${branch} into ${current} as ${gitOut(options.root, ["rev-parse", "--short", "HEAD"])}.`);
  if (options.test === undefined) {
    console.log("No test command was given, so no tests ran after the merge.");
    return 0;
  }
  const run = runTests(options, options.test, `${task.id}-merge`);
  if (run.status === 0) {
    console.log("The task's tests pass after the merge.");
    printTail(run, PASS_LINES);
    return 0;
  }
  console.log(`The task's tests fail after the merge, with exit code ${run.status}. The merge stays in place.`);
  printTail(run, FAIL_LINES);
  return 1;
}

function worktreeOf(root: string, branch: string): string | null {
  for (const block of gitOut(root, ["worktree", "list", "--porcelain"]).split("\n\n")) {
    const lines = block.split("\n");
    const path = lines.find((line) => line.startsWith("worktree "))?.slice("worktree ".length);
    if (path !== undefined && lines.includes(`branch refs/heads/${branch}`)) return path;
  }
  return null;
}

function done(options: Options): number {
  const path = tasksPath(options);
  if (!existsSync(path)) throw new Error(`There's no ${path}.`);
  const result = markTasks(readFileSync(path, "utf8"), options.tasks);
  if (result.missing.length > 0) throw new Error(`No task has the id ${result.missing.join(", ")}.`);
  const current = currentBranch(options.root);
  for (const branch of options.branches) {
    if (branch === current) throw new Error(`${branch} is the change branch: done removes only task branches.`);
    if (git(options.root, ["rev-parse", "--verify", "-q", `refs/heads/${branch}`]).status !== 0) throw new Error(`There's no branch ${branch}.`);
  }
  const relativePath = `openspec/changes/${options.change}/tasks.md`;
  if (result.marked.length > 0) {
    writeFileSync(path, result.text);
    const ids = result.marked;
    const subject = `chore(${options.change}): mark ${ids.length === 1 ? "task" : "tasks"} ${ids.join(", ")} done`;
    gitOut(options.root, ["commit", "-q", "-m", subject, "-m", footers(options, ids), "--", relativePath]);
    console.log(`Marked ${ids.join(", ")} done in ${relativePath}: ${gitOut(options.root, ["rev-parse", "--short", "HEAD"])} ${subject}.`);
  }
  if (result.already.length > 0) console.log(`${result.already.join(", ")} ${result.already.length === 1 ? "was" : "were"} already marked done.`);
  let stopped = false;
  for (const branch of options.branches) {
    if (git(options.root, ["merge-base", "--is-ancestor", branch, "HEAD"]).status !== 0) {
      console.log(`${branch} isn't merged into ${current}: its worktree and branch stay as they are.`);
      stopped = true;
      continue;
    }
    const worktree = worktreeOf(options.root, branch);
    if (worktree !== null) {
      const removed = git(options.root, ["worktree", "remove", worktree]);
      if (removed.status !== 0) {
        console.log(`Couldn't remove ${branch}'s worktree, ${worktree}: ${removed.stderr.trim()}`);
        console.log("Look at its files with the Read tool before you force it: they may be work the report didn't mention.");
        stopped = true;
        continue;
      }
    }
    const deleted = git(options.root, ["branch", "-d", branch]);
    if (deleted.status !== 0) {
      console.log(`Couldn't delete ${branch}: ${deleted.stderr.trim()}`);
      stopped = true;
      continue;
    }
    console.log(`Removed ${branch}${worktree === null ? "" : ` and its worktree, ${worktree}`}.`);
  }
  return stopped ? 1 : 0;
}

function splitList(value: string): string[] {
  return value.split(",").map((item) => item.trim()).filter(Boolean);
}

function parseArgs(argv: string[]): Options | "help" | string {
  const positional: string[] = [];
  const options = { root: process.cwd(), tasks: [] as string[], branches: [] as string[], test: undefined as string | undefined, commit: undefined as string | undefined };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const value = () => {
      const next = argv[index + 1];
      if (next === undefined || next.startsWith("--")) throw new Error(`${arg} needs a value.`);
      index += 1;
      return next;
    };
    try {
      if (arg === "--help" || arg === "-h") return "help";
      else if (arg === "--root") options.root = resolve(value());
      else if (arg === "--task") options.tasks = splitList(value());
      else if (arg === "--branch") options.branches = splitList(value());
      else if (arg === "--test") options.test = value();
      else if (arg === "--commit") options.commit = value();
      else if (arg.startsWith("--")) return `Unknown option ${arg}.`;
      else positional.push(arg);
    } catch (error) {
      return (error as Error).message;
    }
  }
  const [command, change, ...rest] = positional;
  if (command !== "prove" && command !== "merge" && command !== "done") return "Give a command: prove, merge or done.";
  if (change === undefined || rest.length > 0) return "Give one change name.";
  if (command === "done") {
    if (options.tasks.length === 0) return "done needs --task, the tasks to mark.";
  } else if (options.tasks.length !== 1 || options.branches.length !== 1) return `${command} needs one --task and its --branch.`;
  if (options.commit !== undefined && command !== "prove") return "--commit is for prove.";
  return { command, change, ...options };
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
    if (args.command === "prove") return prove(args);
    if (args.command === "merge") return merge(args);
    return done(args);
  } catch (error) {
    console.error((error as Error).message);
    return 2;
  }
}

if (import.meta.main) process.exitCode = main();

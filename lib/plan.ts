import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { basename, join, relative, resolve } from "node:path";

export const TYPES = ["tdd", "test", "infra", "docs", "integration", "user"] as const;
export const MODELS = ["haiku", "sonnet", "opus", "fable"] as const;
export const EFFORTS = ["low", "medium", "high", "xhigh", "max"] as const;
export const DEFAULT_MAX = 3;

const USAGE = `Usage: bun plan.ts <check|ready|untested|scope> <change> [options]

  check     Check .nen/changes/<change>/tasks.md against plan.md: every tag,
            every dependency, and that every scenario in plan.md is covered by
            a task. Print the waves, with the model and effort each task
            suggests.
  ready     Print the tasks that can start now, given the ones running.
  untested  Print the scenarios of tdd and test tasks that no test names yet.
  scope     Check a task's branch against the change: the files it changed
            that its touches don't cover, and, for a tdd task, that its first
            commit is the test commit. Run it from the change's worktree.

Options:
  --root <dir>     The project root, with .nen/changes/ in it. Default: current folder.
  --max <n>        At most this many subagent tasks at a time. Default: ${DEFAULT_MAX}.
  --running <ids>  For ready: the tasks running now, separated by commas.
  --task <ids>     For untested: only these tasks, separated by commas.
                   For scope: the one task.
  --branch <name>  For scope: the task's branch.
  --json           Print JSON.`;

const TAGS = ["type", "model", "effort", "agent", "touches", "resources", "after", "scenarios", "verify"];
const SUBAGENT_TYPES: string[] = ["tdd", "test", "infra", "docs"];
const TESTED_TYPES: string[] = ["tdd", "test"];
const NEEDS_VERIFY: string[] = ["infra", "docs", "integration", "user"];
const NONE = new Set(["—", "-"]);
const TYPE_LIST = `${TYPES.slice(0, -1).join(", ")} or ${TYPES[TYPES.length - 1]}`;
const APPROVE_MODELS = new Set(["fable"]);
const APPROVE_EFFORTS = new Set(["xhigh", "max"]);
const FULL_CHECK = "scripts/check.sh";

export type TaskType = (typeof TYPES)[number];

export type Task = {
  id: string;
  description: string;
  done: boolean;
  line: number;
  group: string;
  type?: TaskType;
  model?: string;
  effort?: string;
  agent?: string;
  touches: string[];
  resources: string[];
  after: string[];
  scenarios: string[];
  verify?: string;
};

export type Problem = { line: number; task?: string; message: string };
export type PlanMeta = { backlog?: string; base?: string };

type Draft = { task: Task; tags: Map<string, { value: string; line: number }> };

const GROUP = /^##\s+(.+)$/;
const TASK = /^- \[([ xX])\]\s+(.*)$/;
const TASK_ID = /^(\d+(?:\.\d+)+)\s+(.+)$/;
const NESTED_BOX = /^\s+[-*] \[[ xX]\]/;
const TAG = /^\s+- ([A-Za-z][A-Za-z_-]*):\s*(.*)$/;
const FENCE = /^ {0,3}(`{3,}|~{3,})/;
const SCENARIOS_SECTION = /^##\s+(?:scenarios|escenarios)\b/i;
const HEADING_SCENARIO = /^####\s+(?:Scenario:\s*)?(.+?)\s*$/i;
const BULLET_SCENARIO = /^-\s+\*\*([^*]+?):?\*\*(?:\s*:|\s|$)/;

export function isSubagentTask(task: Task): boolean {
  return task.type !== undefined && SUBAGENT_TYPES.includes(task.type);
}

export function normalizeScenario(name: string): string {
  return name.trim().replace(/\s+/g, " ");
}

export function parsePlanMeta(text: string): PlanMeta {
  const meta: PlanMeta = {};
  const lines = text.split(/\r?\n/);
  for (let index = 0; index < Math.min(lines.length, 6); index += 1) {
    const line = lines[index]!.trim();
    if (line === "") continue;
    if (line.startsWith("#")) break;
    const backlog = /^Backlog:\s*(\S.*?)\s*$/.exec(line);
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

function splitList(value: string, separator: string): string[] {
  return value
    .split(separator)
    .map((item) => item.trim())
    .filter((item) => item !== "");
}

function readTags(draft: Draft, problems: Problem[]): Task {
  const { task, tags } = draft;
  const problem = (message: string, line = task.line) => problems.push({ line, task: task.id, message });
  const tag = (name: string) => tags.get(name);
  const isNone = (name: string) => NONE.has(tag(name)?.value ?? "");

  const type = tag("type");
  if (type === undefined) problem(`needs a type: ${TYPE_LIST}.`);
  else if (!(TYPES as readonly string[]).includes(type.value)) problem(`has type "${type.value}"; use ${TYPE_LIST}.`, type.line);
  else task.type = type.value as TaskType;

  for (const [name, allowed] of [
    ["model", MODELS],
    ["effort", EFFORTS],
  ] as const) {
    const found = tag(name);
    if (task.type === undefined) continue;
    if (!SUBAGENT_TYPES.includes(task.type)) {
      if (found !== undefined) problem(`is a ${task.type} task, which no subagent runs, so it takes no ${name}.`, found.line);
      continue;
    }
    if (found === undefined) continue;
    if (!(allowed as readonly string[]).includes(found.value)) problem(`has ${name} "${found.value}"; use ${allowed.join(", ")}.`, found.line);
    else task[name] = found.value;
  }

  const agent = tag("agent");
  if (agent !== undefined) {
    if (task.type !== undefined && !SUBAGENT_TYPES.includes(task.type)) problem(`is a ${task.type} task, which no subagent runs, so it takes no agent.`, agent.line);
    else if (agent.value === "") problem("has an empty agent.", agent.line);
    else task.agent = agent.value;
  }

  const touches = tag("touches");
  if (touches === undefined || touches.value === "") {
    if (task.type !== "user") problem("needs touches: the files or globs it creates or changes.");
  } else if (isNone("touches")) {
    if (task.type !== "integration" && task.type !== "user") problem("touches nothing; only an integration task can, such as the final verification.", touches.line);
  } else {
    task.touches = splitList(touches.value, ",").map(normalizePath);
    const notTests = task.type === "test" ? task.touches.filter((path) => !isTestPath(path)) : [];
    if (notTests.length > 0) {
      const quoted = notTests.map((path) => `"${path}"`);
      const list = quoted.length === 1 ? quoted[0] : `${quoted.slice(0, -1).join(", ")} and ${quoted[quoted.length - 1]}`;
      problem(`is a test task, so it touches only test files; ${list} ${notTests.length === 1 ? "isn't" : "aren't"}.`, touches.line);
    }
  }

  const resources = tag("resources");
  if (resources !== undefined && !isNone("resources")) task.resources = splitList(resources.value, ",");

  const after = tag("after");
  if (after === undefined || after.value === "") problem("needs after: the ids of the tasks that come first, or —.");
  else if (!isNone("after")) task.after = splitList(after.value, ",");

  const scenarios = tag("scenarios");
  if (scenarios === undefined || scenarios.value === "") {
    if (task.type !== undefined && TESTED_TYPES.includes(task.type)) problem(`is a ${task.type} task, so it needs scenarios: scenario names from plan.md, separated by ;.`);
  } else {
    for (const item of splitList(scenarios.value, ";")) {
      const clean = normalizeScenario(item);
      if (clean !== "") task.scenarios.push(clean);
    }
  }

  const verify = tag("verify");
  if (verify !== undefined && verify.value !== "") task.verify = verify.value;
  else if (task.type !== undefined && NEEDS_VERIFY.includes(task.type)) problem(`is a ${task.type} task, so it needs verify: the command or check that shows it's done.`);

  return task;
}

export function parseTasks(text: string): { tasks: Task[]; problems: Problem[] } {
  const problems: Problem[] = [];
  const drafts: Draft[] = [];
  let group = "";
  let current: Draft | undefined;

  text.split("\n").forEach((raw, index) => {
    const line = index + 1;
    const content = raw.trimEnd();
    if (content.trim() === "") return;
    const heading = GROUP.exec(content);
    if (heading) {
      group = heading[1].trim();
      current = undefined;
      return;
    }
    const box = TASK.exec(content);
    if (box) {
      const id = TASK_ID.exec(box[2].trim());
      if (!id) {
        problems.push({ line, message: `"${content}" needs an id, as in "- [ ] 1.1 Description".` });
        current = undefined;
        return;
      }
      if (drafts.some((draft) => draft.task.id === id[1])) problems.push({ line, task: id[1], message: "uses an id another task already has." });
      current = {
        task: { id: id[1], description: id[2].trim(), done: box[1] !== " ", line, group, touches: [], resources: [], after: [], scenarios: [] },
        tags: new Map(),
      };
      drafts.push(current);
      return;
    }
    if (NESTED_BOX.test(content)) {
      problems.push({ line, task: current?.task.id, message: "has a checkbox under it: write tags as plain bullets." });
      return;
    }
    if (!/^\s/.test(content)) {
      current = undefined;
      return;
    }
    if (current === undefined) return;
    const tag = TAG.exec(content);
    if (!tag) {
      problems.push({ line, task: current.task.id, message: `has a line under it that isn't a tag: "${content.trim()}". Write tags as "- name: value".` });
      return;
    }
    const name = tag[1].toLowerCase();
    if (!TAGS.includes(name)) {
      problems.push({ line, task: current.task.id, message: `has an unknown tag "${tag[1]}". Tags: ${TAGS.join(", ")}.` });
    } else if (current.tags.has(name)) {
      problems.push({ line, task: current.task.id, message: `has the tag "${name}" twice.` });
    } else {
      current.tags.set(name, { value: tag[2].trim(), line });
    }
  });

  const tasks = drafts.map((draft) => readTags(draft, problems));
  return { tasks, problems };
}

export type Scenarios = Set<string>;

export function readPlanScenarios(planPath: string): Scenarios {
  const found: Scenarios = new Set();
  if (!existsSync(planPath)) return found;
  let inSection = false;
  let fenceChar: string | null = null;
  let fenceLen = 0;

  for (const rawLine of readFileSync(planPath, "utf8").split(/\r?\n/)) {
    const fence = FENCE.exec(rawLine);
    if (fence) {
      const marker = fence[1]!;
      if (fenceChar === null) {
        fenceChar = marker[0]!;
        fenceLen = marker.length;
        continue;
      }
      if (marker[0] === fenceChar && marker.length >= fenceLen && rawLine.slice(fence[0].length).trim() === "") {
        fenceChar = null;
        fenceLen = 0;
        continue;
      }
    }
    if (fenceChar !== null) continue;

    if (/^##\s+/.test(rawLine)) {
      inSection = SCENARIOS_SECTION.test(rawLine);
      continue;
    }
    if (!inSection) continue;

    const heading = HEADING_SCENARIO.exec(rawLine);
    if (heading) {
      const name = normalizeScenario(heading[1]!);
      if (name !== "") found.add(name);
      continue;
    }
    const bullet = BULLET_SCENARIO.exec(rawLine);
    if (bullet) {
      const name = normalizeScenario(bullet[1]!.replace(/:+$/, ""));
      if (name !== "") found.add(name);
    }
  }
  return found;
}

export function normalizePath(path: string): string {
  return path.trim().replace(/^\.\//, "").replace(/\/+$/, "");
}

const GLOB_CHARS = /[*?[{]/;

function staticPrefix(pattern: string): string {
  const segments: string[] = [];
  for (const segment of pattern.split("/")) {
    if (GLOB_CHARS.test(segment)) break;
    segments.push(segment);
  }
  return segments.join("/");
}

function within(outer: string, inner: string): boolean {
  return outer === "" || inner === outer || inner.startsWith(`${outer}/`);
}

function looksLikeFile(path: string): boolean {
  const last = basename(path);
  return last.lastIndexOf(".") > 0;
}

export function pathsOverlap(a: string, b: string): boolean {
  const aGlob = GLOB_CHARS.test(a);
  const bGlob = GLOB_CHARS.test(b);
  if (!aGlob && !bGlob) return within(a, b) || within(b, a);
  if (aGlob && bGlob) {
    const [pa, pb] = [staticPrefix(a), staticPrefix(b)];
    return within(pa, pb) || within(pb, pa);
  }
  const [glob, path] = aGlob ? [a, b] : [b, a];
  const prefix = staticPrefix(glob);
  if (within(path, prefix) && path !== prefix) return true;
  if (!within(prefix, path)) return false;
  return new Bun.Glob(glob).match(path) || !looksLikeFile(path);
}

export function conflict(a: Task, b: Task): string | null {
  for (const x of a.touches) {
    for (const y of b.touches) if (pathsOverlap(x, y)) return `${x} and ${y} overlap`;
  }
  const shared = a.resources.find((resource) => b.resources.includes(resource));
  return shared === undefined ? null : `both use ${shared}`;
}

export type Launch = { launch: Task[]; user: Task[]; reason?: string };

export function nextLaunch(tasks: Task[], done: Set<string>, running: Set<string>, max: number): Launch {
  const runningTasks = tasks.filter((task) => running.has(task.id));
  if (runningTasks.some((task) => task.type === "integration")) {
    return { launch: [], user: [], reason: "an integration task is running, and nothing runs next to it." };
  }
  const finished = new Set([...done, ...tasks.filter((task) => task.done).map((task) => task.id)]);
  const candidates = tasks.filter((task) => !finished.has(task.id) && !running.has(task.id) && task.after.every((id) => finished.has(id)));
  const integration = candidates.find((task) => task.type === "integration");
  if (integration !== undefined) {
    if (runningTasks.length > 0) return { launch: [], user: [], reason: `integration task ${integration.id} waits for the running tasks to finish.` };
    return { launch: [integration], user: [] };
  }
  const occupied = [...runningTasks];
  let slots = max - runningTasks.filter(isSubagentTask).length;
  const launch: Task[] = [];
  const user: Task[] = [];
  for (const task of candidates) {
    if (occupied.some((other) => conflict(task, other) !== null)) continue;
    if (task.type === "user") {
      user.push(task);
      occupied.push(task);
    } else if (isSubagentTask(task) && slots > 0) {
      launch.push(task);
      occupied.push(task);
      slots -= 1;
    }
  }
  return { launch, user };
}

export type Check = {
  problems: Problem[];
  uncovered: string[];
  waves: string[][];
  stuck: string[];
  suggested: { id: string; model?: string; effort?: string; flagged: boolean }[];
};

function dependencyProblems(tasks: Task[]): Problem[] {
  const problems: Problem[] = [];
  const byId = new Map(tasks.map((task) => [task.id, task]));
  for (const task of tasks) {
    for (const id of task.after) {
      if (id === task.id) problems.push({ line: task.line, task: task.id, message: "is after itself." });
      else if (!byId.has(id)) problems.push({ line: task.line, task: task.id, message: `is after ${id}, which isn't a task.` });
    }
  }
  const state = new Map<string, "visiting" | "visited">();
  const reported = new Set<string>();
  const visit = (task: Task, path: string[]) => {
    if (state.get(task.id) === "visited") return;
    if (state.get(task.id) === "visiting") {
      const cycle = [...path.slice(path.indexOf(task.id)), task.id];
      const key = [...cycle].sort().join(",");
      if (!reported.has(key)) {
        reported.add(key);
        problems.push({ line: task.line, task: task.id, message: `is in a dependency cycle: ${cycle.join(" → ")}.` });
      }
      return;
    }
    state.set(task.id, "visiting");
    for (const id of task.after) {
      const next = byId.get(id);
      if (next !== undefined && next.id !== task.id) visit(next, [...path, task.id]);
    }
    state.set(task.id, "visited");
  };
  for (const task of tasks) visit(task, []);
  return problems;
}

function ancestors(task: Task, byId: Map<string, Task>): Set<string> {
  const seen = new Set<string>();
  const stack = [...task.after];
  while (stack.length > 0) {
    const id = stack.pop()!;
    if (seen.has(id)) continue;
    seen.add(id);
    stack.push(...(byId.get(id)?.after ?? []));
  }
  return seen;
}

export function checkChange(tasks: Task[], parseProblems: Problem[], changeScenarios: Scenarios, max: number): Check {
  const problems = [...parseProblems, ...dependencyProblems(tasks)];
  const byId = new Map(tasks.map((task) => [task.id, task]));

  if (tasks.length === 0) {
    problems.push({ line: 1, message: "tasks.md has no tasks." });
  } else {
    const last = tasks[tasks.length - 1];
    if (last.type !== "integration") {
      problems.push({ line: last.line, task: last.id, message: "is the last task, which must be the integration task that runs the final verification." });
    } else {
      const before = ancestors(last, byId);
      const missing = tasks.filter((task) => task !== last && !before.has(task.id)).map((task) => task.id);
      if (missing.length > 0) problems.push({ line: last.line, task: last.id, message: `is the final verification, so it must come after every task; it isn't after ${missing.join(", ")}.` });
    }
    for (const task of tasks.slice(0, -1)) {
      if (task.verify?.includes(FULL_CHECK)) problems.push({ line: task.line, task: task.id, message: `runs ${FULL_CHECK}, which only the final verification runs; verify only what it touches.` });
    }
  }

  const cited = new Set<string>();
  for (const task of tasks) {
    for (const scenario of task.scenarios) {
      cited.add(scenario);
      if (!changeScenarios.has(scenario)) {
        problems.push({ line: task.line, task: task.id, message: `cites "${scenario}", which plan.md doesn't list under ## Scenarios. Check the scenario's exact name.` });
      }
    }
  }
  const uncovered = [...changeScenarios].filter((scenario) => !cited.has(scenario)).sort();

  const done = new Set(tasks.filter((task) => task.done).map((task) => task.id));
  const waves: string[][] = [];
  for (;;) {
    const { launch, user } = nextLaunch(tasks, done, new Set(), max);
    const wave = [...launch, ...user].map((task) => task.id);
    if (wave.length === 0) break;
    waves.push(wave);
    for (const id of wave) done.add(id);
  }
  const stuck = tasks.filter((task) => !done.has(task.id)).map((task) => task.id);

  const suggested = tasks
    .filter((task) => !task.done && (task.model !== undefined || task.effort !== undefined))
    .map((task) => ({
      id: task.id,
      model: task.model,
      effort: task.effort,
      flagged: APPROVE_MODELS.has(task.model ?? "") || APPROVE_EFFORTS.has(task.effort ?? ""),
    }));

  problems.sort((a, b) => a.line - b.line);
  return { problems, uncovered, waves, stuck, suggested };
}

const TEST_DIR = /(^|\/)(tests?|specs?|__tests__|e2e)\//i;
const TEST_FILE = [/^(test|spec)[_.-]/i, /[_.-](test|spec)s?\.[^./]+$/i, /[a-z0-9](Test|Tests|Spec)\.[^./]+$/];

export function isTestPath(path: string): boolean {
  if (TEST_DIR.test(path)) return true;
  const name = basename(path);
  return TEST_FILE.some((pattern) => pattern.test(name));
}

export function testFiles(root: string): string[] {
  const result = spawnSync("git", ["-C", root, "ls-files", "-z", "--cached", "--others", "--exclude-standard"], { encoding: "utf8" });
  if (result.status !== 0) throw new Error(`git ls-files failed in ${root}: ${result.stderr.trim()}`);
  return result.stdout
    .split("\0")
    .filter((path) => path !== "" && !path.startsWith(".nen/") && isTestPath(path))
    .filter((path) => {
      const full = join(root, path);
      return existsSync(full) && statSync(full).isFile() && statSync(full).size <= 1_000_000;
    })
    .sort();
}

export type Untested = { task: string; scenario: string };

export function findUntested(root: string, tasks: Task[], only: string[] = []): { files: number; untested: Untested[] } {
  const files = testFiles(root);
  const texts = files.map((path) => readFileSync(join(root, path), "utf8").toLowerCase());
  const untested: Untested[] = [];
  for (const task of tasks) {
    if (task.type === undefined || !TESTED_TYPES.includes(task.type) || (only.length > 0 && !only.includes(task.id))) continue;
    for (const scenario of task.scenarios) {
      const name = scenario.trim().toLowerCase();
      if (!texts.some((text) => text.includes(name))) untested.push({ task: task.id, scenario });
    }
  }
  return { files: files.length, untested };
}

export function covered(file: string, touches: string[]): boolean {
  return touches.some((pattern) => within(pattern, file) || (GLOB_CHARS.test(pattern) && new Bun.Glob(pattern).match(file)));
}

export type Commit = { hash: string; subject: string };
export type Scope = { files: string[]; outside: string[]; commits: Commit[]; testCommit: string | null; testsFirst: boolean | null };

function git(root: string, args: string[]): string {
  const result = spawnSync("git", ["-C", root, ...args], { encoding: "utf8" });
  if (result.status !== 0) throw new Error(`git ${args.join(" ")} failed in ${root}: ${result.stderr.trim()}`);
  return result.stdout;
}

export function taskScope(root: string, task: Task, branch: string): Scope {
  const files = git(root, ["diff", "--name-only", `HEAD...${branch}`]).split("\n").filter(Boolean).sort();
  const commits = git(root, ["log", "--reverse", "--format=%h%x09%s", `HEAD..${branch}`])
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const [hash, ...subject] = line.split("\t");
      return { hash, subject: subject.join("\t") };
    });
  const outside = files.filter((file) => !covered(file, task.touches));
  if (task.type !== "tdd") return { files, outside, commits, testCommit: null, testsFirst: null };
  const testsFirst = commits.length > 0 && /^test[(:!]/.test(commits[0].subject);
  return { files, outside, commits, testCommit: testsFirst ? commits[0].hash : null, testsFirst };
}

type Command = "check" | "ready" | "untested" | "scope";
type Options = { command: Command; change: string; root: string; max: number; running: string[]; only: string[]; branch?: string; json: boolean };

function parseArgs(argv: string[]): Options | "help" | string {
  const positional: string[] = [];
  const options = { root: process.cwd(), max: DEFAULT_MAX, running: [] as string[], only: [] as string[], branch: undefined as string | undefined, json: false };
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
      else if (arg === "--json") options.json = true;
      else if (arg === "--root") options.root = resolve(value());
      else if (arg === "--running") options.running = splitList(value(), ",");
      else if (arg === "--task") options.only = splitList(value(), ",");
      else if (arg === "--branch") options.branch = value();
      else if (arg === "--max") {
        const max = Number(value());
        if (!Number.isInteger(max) || max < 1) return "--max needs a whole number of 1 or more.";
        options.max = max;
      } else if (arg.startsWith("--")) return `Unknown option ${arg}.`;
      else positional.push(arg);
    } catch (error) {
      return (error as Error).message;
    }
  }
  const [command, change, ...rest] = positional;
  if (command !== "check" && command !== "ready" && command !== "untested" && command !== "scope") return "Give a command: check, ready, untested or scope.";
  if (change === undefined || rest.length > 0) return "Give one change name.";
  if (command === "scope" && (options.only.length !== 1 || options.branch === undefined)) return "scope needs one --task and its --branch.";
  return { command, change, ...options };
}

function suggestion(item: { model?: string; effort?: string }): string {
  return `${item.model ?? "—"}/${item.effort ?? "—"}`;
}

function describeTask(task: Task): string {
  const suggests = task.model !== undefined || task.effort !== undefined ? ` suggests ${suggestion(task)}` : "";
  const how = isSubagentTask(task) ? `${suggests}${task.agent ? ` ${task.agent}` : ""}` : "";
  return `${task.id} [${task.type ?? "?"}${how}] ${task.description}`;
}

function printProblems(problems: Problem[]): void {
  console.log(`Problems in tasks.md, ${problems.length}:`);
  for (const problem of problems) console.log(`  line ${problem.line}: ${problem.task ? `task ${problem.task} ` : ""}${problem.message}`);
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
  const changeDir = join(args.root, ".nen", "changes", args.change);
  const tasksPath = join(changeDir, "tasks.md");
  if (!existsSync(tasksPath)) {
    console.error(`There's no ${relative(process.cwd(), tasksPath) || tasksPath}. Create the change's tasks with /nen:plan first.`);
    return 1;
  }
  const { tasks, problems } = parseTasks(readFileSync(tasksPath, "utf8"));
  const byId = new Map(tasks.map((task) => [task.id, task]));

  if (args.command === "scope") {
    const task = byId.get(args.only[0]);
    if (task === undefined) {
      console.error(`No task has the id ${args.only[0]}.`);
      return 2;
    }
    let scope: Scope;
    try {
      scope = taskScope(args.root, task, args.branch!);
    } catch (error) {
      console.error((error as Error).message);
      return 2;
    }
    const ok = scope.outside.length === 0 && scope.testsFirst !== false && scope.commits.length > 0;
    if (args.json) {
      console.log(JSON.stringify({ ok, ...scope }, null, 2));
      return ok ? 0 : 1;
    }
    console.log(`Task ${task.id} on ${args.branch}: ${scope.commits.length} commits, ${scope.files.length} files changed.`);
    for (const commit of scope.commits) console.log(`  ${commit.hash} ${commit.subject}`);
    if (scope.commits.length === 0) console.log("It has no commits on top of the change.");
    if (scope.outside.length > 0) {
      console.log("Changed outside its touches:");
      for (const file of scope.outside) console.log(`  ${file}`);
    }
    if (scope.testsFirst === false) console.log("Its first commit isn't a test commit: in a tdd task the tests come first, alone.");
    if (scope.testCommit) console.log(`Test commit: ${scope.testCommit}`);
    if (ok) console.log("It stays inside its touches.");
    return ok ? 0 : 1;
  }

  if (args.command === "untested") {
    const unknown = args.only.filter((id) => !byId.has(id));
    if (unknown.length > 0) {
      console.error(`No task has the id ${unknown.join(", ")}.`);
      return 2;
    }
    const { files, untested } = findUntested(args.root, tasks, args.only);
    if (args.json) console.log(JSON.stringify({ testFiles: files, untested }, null, 2));
    else if (untested.length === 0) console.log(`Every scenario of these tdd and test tasks is named in a test, across ${files} test files.`);
    else {
      console.log(`Scenarios no test names yet, across ${files} test files:`);
      for (const item of untested) console.log(`  ${item.task}: ${item.scenario}`);
    }
    return untested.length === 0 ? 0 : 1;
  }

  const check = checkChange(tasks, problems, readPlanScenarios(join(changeDir, "plan.md")), args.max);
  const blocked = check.problems.length > 0 || check.uncovered.length > 0 || check.stuck.length > 0;

  if (args.command === "ready") {
    if (blocked) {
      if (args.json) console.log(JSON.stringify({ ok: false, ...check }, null, 2));
      else console.log(`The plan has problems; run check for them.`);
      return 1;
    }
    const unknown = args.running.filter((id) => !byId.has(id));
    if (unknown.length > 0) {
      console.error(`No task has the id ${unknown.join(", ")}.`);
      return 2;
    }
    const done = new Set(tasks.filter((task) => task.done).map((task) => task.id));
    const next = nextLaunch(tasks, done, new Set(args.running), args.max);
    const remaining = tasks.filter((task) => !task.done).map((task) => task.id);
    if (args.json) {
      console.log(JSON.stringify({ ok: true, launch: next.launch, user: next.user, reason: next.reason ?? null, running: args.running, remaining, allDone: remaining.length === 0 }, null, 2));
      return 0;
    }
    if (remaining.length === 0) console.log("Every task is done.");
    for (const task of next.launch) console.log(`Launch: ${describeTask(task)}`);
    for (const task of next.user) console.log(`For the user: ${describeTask(task)}`);
    if (next.reason) console.log(`Waiting: ${next.reason}`);
    else if (remaining.length > 0 && next.launch.length === 0 && next.user.length === 0) console.log("Nothing can start until a running task finishes.");
    return 0;
  }

  if (args.json) {
    console.log(JSON.stringify({ ok: !blocked, tasks, ...check }, null, 2));
    return blocked ? 1 : 0;
  }
  const done = tasks.filter((task) => task.done).length;
  console.log(`Change ${args.change}: ${tasks.length} tasks, ${done} done.`);
  if (check.problems.length > 0) printProblems(check.problems);
  if (check.uncovered.length > 0) {
    console.log("Scenarios no task covers:");
    for (const scenario of check.uncovered) console.log(`  ${scenario}`);
  }
  if (check.waves.length > 0) {
    console.log(`Waves, at most ${args.max} subagent tasks at a time:`);
    check.waves.forEach((wave, index) => {
      console.log(`  ${index + 1}.`);
      for (const id of wave) console.log(`     ${describeTask(byId.get(id)!)}`);
    });
  }
  if (check.stuck.length > 0) console.log(`Tasks that can never start: ${check.stuck.join(", ")}.`);
  const flagged = check.suggested.filter((item) => item.flagged);
  if (flagged.length > 0) {
    console.log("Suggested above the usual: the orchestrator launches these only with the owner's OK.");
    for (const item of flagged) console.log(`  ${item.id}: ${suggestion(item)}`);
  }
  if (!blocked) console.log("The plan is ready for approval.");
  return blocked ? 1 : 0;
}

if (import.meta.main) process.exitCode = main();

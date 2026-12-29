import { spawnSync } from "node:child_process";
import { appendFileSync, closeSync, existsSync, mkdirSync, openSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join, resolve } from "node:path";
import { machineChoice, TOOL_NAMES, TOOLS, type Tool } from "../../scripts/tools.ts";
import { attachWorktree, git, gitOut, mainCheckout, Refusal } from "../../lib/worktree.ts";

const USAGE = `Usage: bun launch.ts <run|send|report> <change> [options]

Gives a task of the change to a tool's command line, claude -p or agy -p, in
a git worktree of its own, and waits for it. For a task that goes to another
tool than the one orchestrating. Run it outside the sandbox: it adds a git
worktree, and each command line needs the network and its own sign-in.

Exit 0: the run finished, so read its last message. Exit 1: it stopped or ran
out of time, so read why. Exit 2: nothing was launched, a usage or git error.

  run     Read the task's brief from standard input. Add the worktree
          <main checkout>/.claude/worktrees/<change>-task-<id>, on a new
          branch of that name that starts at the change worktree's HEAD and
          tracks nothing, with the ignored files .worktreeinclude lists, and
          run the tool there on the brief.
  send    Read a message from standard input and send it to the task's last
          run as the next turn of its conversation, in its worktree, on the
          same model and effort unless others are given.
  report  Print a Markdown table of the change's runs: tool, model, time,
          tokens and, where the tool gives it, cost.

Each run's events go, as they arrive, to a log under
$XDG_CACHE_HOME/nen/launch, or ~/.cache/nen/launch, which a run's output
names: follow it with tail -f.

Options:
  --root <dir>      The change worktree. Default: the current folder.
  --task <id>       For run and send: the task.
  --tool <name>     For run: ${TOOLS.join(" or ")}.
  --model <name>    For run and send: the model, as the tool's --model takes
                    it. Default: the tool's own.
  --effort <level>  For run and send: the effort, as the tool's --effort
                    takes it.
  --minutes <n>     For run and send: stop the run after this long.
                    Default: 30.`;

const NAME = /^[A-Za-z0-9._-]+$/;
const DEFAULT_MINUTES = 30;
const ERROR_LINES = 5;

type Json = Record<string, unknown>;
type Command = "run" | "send" | "report";
type Options = { command: Command; change: string; root: string; task?: string; tool?: Tool; model?: string; effort?: string; minutes: number };
type Pick = { model: string | null; effort: string | null };
type Status = "finished" | "stopped" | "timed out";

export type Tokens = { input: number; output: number; cacheRead: number; cacheWrite: number | null };
export type Spend = { tokens: Tokens | null; costUsd: number | null };
export type Outcome = { status: Status; why: string | null; reply: string; session: string | null; ranOn: string | null; total: Spend; denied: string[] };
export type Run = Pick & {
  task: string;
  run: number;
  tool: Tool;
  status: Status;
  session: string | null;
  ranOn: string | null;
  worktree: string;
  branch: string;
  seconds: number;
  tokens: Tokens | null;
  costUsd: number | null;
  total: Spend;
  log: string;
};

type Cli = {
  command: string;
  args: (message: string, pick: Pick, session: string | null, gitDir: string) => string[];
  outcome: (events: Json[], exit: number | null) => Outcome;
};

const record = (value: unknown): Json | undefined => (typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Json) : undefined);
const text = (value: unknown): string | null => (typeof value === "string" && value !== "" ? value : null);
const count = (value: unknown): number => (typeof value === "number" ? value : 0);
const flag = (name: string, value: string | null): string[] => (value === null ? [] : [name, value]);
const plural = (amount: number, noun: string): string => `${amount} ${noun}${amount === 1 ? "" : "s"}`;

export function readEvents(log: string): Json[] {
  return log.split("\n").flatMap((line) => {
    try {
      const event = record(JSON.parse(line));
      return event === undefined ? [] : [event];
    } catch {
      return [];
    }
  });
}

function unanswered(session: string | null): Outcome {
  return { status: "stopped", why: "it ended without a result", reply: "", session, ranOn: null, total: { tokens: null, costUsd: null }, denied: [] };
}

function denial(value: unknown): string {
  const denied = record(value) ?? {};
  const input = record(denied.tool_input) ?? {};
  const what = text(input.command) ?? text(input.file_path) ?? JSON.stringify(input);
  return `${text(denied.tool_name) ?? "a tool"}: ${what.length > 120 ? `${what.slice(0, 120)}...` : what}`;
}

// modelUsage counts the run's own subagents too, which usage leaves out.
function claudeTokens(result: Json): Tokens {
  const models = Object.values(record(result.modelUsage) ?? {}).flatMap((model) => record(model) ?? []);
  const sum = (key: string) => models.reduce((total, model) => total + count(model[key]), 0);
  if (models.some((model) => typeof model.inputTokens === "number")) {
    return { input: sum("inputTokens"), output: sum("outputTokens"), cacheRead: sum("cacheReadInputTokens"), cacheWrite: sum("cacheCreationInputTokens") };
  }
  const usage = record(result.usage) ?? {};
  return {
    input: count(usage.input_tokens),
    output: count(usage.output_tokens),
    cacheRead: count(usage.cache_read_input_tokens),
    cacheWrite: count(usage.cache_creation_input_tokens),
  };
}

export function claudeOutcome(events: Json[], exit: number | null): Outcome {
  const result = events.findLast((event) => event.type === "result");
  const session = text(result?.session_id) ?? text(events.find((event) => text(event.session_id) !== null)?.session_id);
  if (result === undefined) return unanswered(session);
  const finished = exit === 0 && result.subtype === "success" && result.is_error !== true;
  const reasons = [text(result.subtype), text(result.terminal_reason), exit === 0 ? null : `claude exited with ${exit}`].filter((reason) => reason !== null);
  return {
    status: finished ? "finished" : "stopped",
    why: finished ? null : reasons.join(", "),
    reply: text(result.result) ?? "",
    session,
    ranOn: Object.keys(record(result.modelUsage) ?? {}).join(", ") || null,
    total: { tokens: claudeTokens(result), costUsd: typeof result.total_cost_usd === "number" ? result.total_cost_usd : null },
    denied: (Array.isArray(result.permission_denials) ? result.permission_denials : []).map(denial),
  };
}

export function agyOutcome(events: Json[], exit: number | null): Outcome {
  const result = record(events.findLast((event) => event.event === "result")?.result);
  const session = text(result?.conversation_id) ?? text(events.find((event) => event.event === "init")?.conversation_id);
  if (result === undefined) return unanswered(session);
  const usage = record(result.usage) ?? {};
  const reply = text(result.response) ?? "";
  const why =
    result.status !== "SUCCESS"
      ? [`status ${String(result.status)}`, text(result.error)].filter((part) => part !== null).join(": ")
      : reply.trim() === ""
        ? "it gave no answer"
        : exit === 0
          ? null
          : `agy exited with ${exit}`;
  return {
    status: why === null ? "finished" : "stopped",
    why,
    reply,
    session,
    ranOn: null,
    total: { tokens: { input: count(usage.input_tokens), output: count(usage.output_tokens), cacheRead: count(usage.cache_read_tokens), cacheWrite: null }, costUsd: null },
    denied: [],
  };
}

const CLIS: Record<Tool, Cli> = {
  claude: {
    command: "claude",
    // claude -p prints stream-json only with --verbose.
    args: (message, pick, session) => [
      "-p",
      message,
      ...flag("--resume", session),
      "--permission-mode",
      "auto",
      "--output-format",
      "stream-json",
      "--verbose",
      ...flag("--model", pick.model),
      ...flag("--effort", pick.effort),
    ],
    outcome: claudeOutcome,
  },
  agy: {
    command: "agy",
    // agy's sandbox mounts only the workspace, and a worktree's commits write to the main checkout's .git.
    args: (message, pick, session, gitDir) => [
      "-p",
      message,
      ...flag("--conversation", session),
      "--mode",
      "auto",
      "--add-dir",
      gitDir,
      "--output-format",
      "stream-json",
      ...flag("--model", pick.model),
      ...flag("--effort", pick.effort),
    ],
    outcome: agyOutcome,
  },
};

function runsFolder(main: string, change: string): string {
  return join(process.env.XDG_CACHE_HOME || join(homedir(), ".cache"), "nen", "launch", basename(main), change);
}

function readRuns(folder: string): Run[] {
  const file = join(folder, "runs.jsonl");
  return existsSync(file) ? (readEvents(readFileSync(file, "utf8")) as Run[]) : [];
}

function checkTool(tool: Tool): void {
  const choice = machineChoice(process.env, homedir());
  if (!choice.tools.includes(tool)) {
    throw new Refusal(`${TOOL_NAMES[tool]} isn't among this machine's tools, ${choice.tools.join(" and ")}. To add it, run bun scripts/apply.ts --tools ${TOOLS.join(",")} from a nen-harness clone.`);
  }
  if (Bun.which(CLIS[tool].command) === null) throw new Refusal(`${CLIS[tool].command} isn't installed, or isn't on PATH.`);
}

function readMessage(what: string): string {
  let message = "";
  try {
    message = readFileSync(0, "utf8");
  } catch {
    message = "";
  }
  if (message.trim() === "") throw new Refusal(`Give ${what} on standard input.`);
  return message;
}

type Place = { root: string; main: string };

function place(options: Options): Place {
  const root = gitOut(options.root, ["rev-parse", "--show-toplevel"]);
  return { root, main: mainCheckout(root) };
}

type Launched = { exit: number | null; timedOut: boolean; seconds: number };

function launch(tool: Tool, args: string[], cwd: string, log: string, minutes: number): Launched {
  const out = openSync(log, "w");
  const errors = openSync(`${log}.err`, "w");
  const started = Date.now();
  // claude -p waits three seconds for standard input when it isn't a terminal, so it gets none.
  const result = spawnSync(CLIS[tool].command, args, { cwd, stdio: ["ignore", out, errors], timeout: minutes * 60_000, killSignal: "SIGTERM" });
  closeSync(out);
  closeSync(errors);
  const timedOut = (result.error as { code?: string } | undefined)?.code === "ETIMEDOUT";
  if (result.error !== undefined && !timedOut) throw new Refusal(`Couldn't start ${CLIS[tool].command}: ${result.error.message}`);
  return { exit: result.status, timedOut, seconds: Math.round((Date.now() - started) / 1000) };
}

function lastLines(file: string, amount: number): string[] {
  return readFileSync(file, "utf8").split("\n").filter((line) => line.trim() !== "").slice(-amount);
}

function formatTokens(tokens: Tokens): string {
  const number = (value: number) => value.toLocaleString("en-US");
  const writes = tokens.cacheWrite === null ? "" : `, ${number(tokens.cacheWrite)} cache writes`;
  return `${number(tokens.input)} input, ${number(tokens.cacheRead)} cache reads${writes}, ${number(tokens.output)} output`;
}

// A tool's result counts its whole conversation, so a later run's own spend is what it added to the run before.
export function spentSince(total: Spend, before: Spend | null): Spend {
  const added = (now: number, earlier: number | null | undefined) => (now >= (earlier ?? 0) ? now - (earlier ?? 0) : now);
  const earlier = before?.tokens;
  return {
    tokens:
      total.tokens === null
        ? null
        : {
            input: added(total.tokens.input, earlier?.input),
            output: added(total.tokens.output, earlier?.output),
            cacheRead: added(total.tokens.cacheRead, earlier?.cacheRead),
            cacheWrite: total.tokens.cacheWrite === null ? null : added(total.tokens.cacheWrite, earlier?.cacheWrite),
          },
    costUsd: total.costUsd === null ? null : added(total.costUsd, before?.costUsd),
  };
}

type Turn = { options: Options; place: Place; task: string; tool: Tool; pick: Pick; before: Run | null; worktree: string; branch: string; message: string };

function turn({ options, place: { root, main }, task, tool, pick, before, worktree, branch, message }: Turn): number {
  const session = before?.session ?? null;
  const folder = runsFolder(main, options.change);
  mkdirSync(folder, { recursive: true });
  const number = readRuns(folder).filter((run) => run.task === task).length + 1;
  const log = join(folder, `${task}.${number}.ndjson`);
  const gitDir = gitOut(root, ["rev-parse", "--path-format=absolute", "--git-common-dir"]);

  const launched = launch(tool, CLIS[tool].args(message, pick, session, gitDir), worktree, log, options.minutes);
  const read = CLIS[tool].outcome(readEvents(readFileSync(log, "utf8")), launched.exit);
  const outcome: Outcome = launched.timedOut ? { ...read, status: "timed out", why: `it was stopped after ${plural(options.minutes, "minute")}` } : read;
  const earlier = before !== null && (outcome.session ?? session) === session ? (before.total ?? null) : null;
  const reported = outcome.total.tokens !== null || outcome.total.costUsd !== null;
  const run: Run = {
    task,
    run: number,
    tool,
    ...pick,
    status: outcome.status,
    session: outcome.session ?? session,
    ranOn: outcome.ranOn,
    worktree,
    branch,
    seconds: launched.seconds,
    ...spentSince(outcome.total, earlier),
    total: reported ? outcome.total : (earlier ?? outcome.total),
    log,
  };
  appendFileSync(join(folder, "runs.jsonl"), `${JSON.stringify(run)}\n`);

  const commits = Number(gitOut(root, ["rev-list", "--count", `HEAD..${branch}`]));
  const uncommitted = gitOut(worktree, ["status", "--porcelain"]).split("\n").filter((line) => line !== "").length;
  const on = [TOOL_NAMES[tool], run.ranOn ?? pick.model ?? "its own model", ...(pick.effort === null ? [] : [`effort ${pick.effort}`])].join(", ");
  console.log(`Task ${task}, run ${number}, on ${on}: ${outcome.status} after ${plural(run.seconds, "second")}.`);
  if (outcome.why !== null) {
    console.log(`Why: ${outcome.why}.`);
    for (const line of lastLines(`${log}.err`, ERROR_LINES)) console.log(`  ${line}`);
  }
  console.log(`Branch ${branch}, in ${worktree}: ${plural(commits, "commit")} ahead of the change, ${uncommitted === 0 ? "nothing uncommitted" : `${plural(uncommitted, "file")} uncommitted`}.`);
  if (outcome.denied.length > 0) {
    console.log(`Nobody could approve ${plural(outcome.denied.length, "tool call")}, so ${outcome.denied.length === 1 ? "it was" : "they were"} denied:`);
    for (const denied of outcome.denied) console.log(`  ${denied}`);
  }
  if (run.tokens !== null) console.log(`Tokens: ${formatTokens(run.tokens)}.${run.costUsd === null ? "" : ` Cost: $${run.costUsd.toFixed(2)}.`}`);
  console.log(run.session === null ? "It left no conversation to go on with." : `To go on with it: launch.ts send ${options.change} --task ${task}, with the message on standard input.`);
  console.log(`Log: ${log}`);
  console.log(`\nIts last message:\n${outcome.reply.trim() === "" ? "(none)" : outcome.reply.trim()}`);
  return outcome.status === "finished" ? 0 : 1;
}

function run(options: Options): number {
  const task = options.task!;
  const tool = options.tool!;
  const at = place(options);
  if (at.root === at.main) throw new Refusal("Run it from the change worktree, not from the main checkout: the task's branch starts at the change's latest commit.");
  if (gitOut(at.root, ["branch", "--show-current"]) === "") throw new Refusal("The change worktree is on a detached HEAD: go back to the change branch first.");
  checkTool(tool);
  const message = readMessage("the task's brief");

  const branch = `${options.change}-task-${task}`;
  const worktree = join(at.main, ".claude", "worktrees", branch);
  const again = `To go on with that run, use send. To start the task again, remove them first: git worktree remove ${worktree}, then git branch -D ${branch}.`;
  if (existsSync(worktree)) throw new Refusal(`${worktree} already exists. ${again}`);
  if (git(at.main, ["show-ref", "--verify", "--quiet", `refs/heads/${branch}`]).status === 0) throw new Refusal(`The branch ${branch} already exists. ${again}`);
  attachWorktree(at.main, worktree, branch, gitOut(at.root, ["rev-parse", "HEAD"]));

  return turn({ options, place: at, task, tool, pick: { model: options.model ?? null, effort: options.effort ?? null }, before: null, worktree, branch, message });
}

function send(options: Options): number {
  const task = options.task!;
  const at = place(options);
  const last = readRuns(runsFolder(at.main, options.change)).findLast((run) => run.task === task);
  if (last === undefined) throw new Refusal(`No run of task ${task} is on record for ${options.change}: launch it with run.`);
  if (last.session === null) throw new Refusal(`Task ${task}'s last run left no conversation to go on with: remove its worktree and branch, and launch it again with run.`);
  if (!existsSync(last.worktree)) throw new Refusal(`Task ${task}'s worktree, ${last.worktree}, is gone: launch it again with run.`);
  checkTool(last.tool);
  const message = readMessage("the message");
  const pick = { model: options.model ?? last.model, effort: options.effort ?? last.effort };
  return turn({ options, place: at, task, tool: last.tool, pick, before: last, worktree: last.worktree, branch: last.branch, message });
}

export function formatReport(change: string, runs: Run[]): string {
  const number = (value: number | null | undefined) => (value === null || value === undefined ? "" : value.toLocaleString("en-US"));
  const line = (run: Run) =>
    `| ${[
      run.task,
      run.run,
      run.tool,
      run.ranOn ?? run.model ?? "its own",
      run.effort ?? "",
      run.status,
      `${number(run.seconds)} s`,
      number(run.tokens?.input),
      number(run.tokens?.cacheRead),
      number(run.tokens?.cacheWrite),
      number(run.tokens?.output),
      run.costUsd === null ? "" : `$${run.costUsd.toFixed(2)}`,
    ].join(" | ")} |`;
  return [
    `Runs of ${change} in a tool's command line, from each run's own result. Antigravity reports no cache writes and no cost.`,
    "",
    "| Task | Run | Tool | Model | Effort | Status | Time | Input | Cache reads | Cache writes | Output | Cost |",
    "| --- | ---: | --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |",
    ...runs.map(line),
  ].join("\n");
}

function report(options: Options): number {
  const runs = readRuns(runsFolder(place(options).main, options.change));
  console.log(runs.length === 0 ? `No run is on record for ${options.change}.` : formatReport(options.change, runs));
  return 0;
}

function parseArgs(argv: string[]): Options | "help" | string {
  const values: Record<string, string> = {};
  const positional: string[] = [];
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--help" || arg === "-h") return "help";
    if (["--root", "--task", "--tool", "--model", "--effort", "--minutes"].includes(arg)) {
      const value = argv[index + 1];
      if (value === undefined || value.startsWith("--")) return `${arg} needs a value.`;
      values[arg] = value;
      index += 1;
    } else if (arg.startsWith("--")) return `Unknown option ${arg}.`;
    else positional.push(arg);
  }
  const [command, change, ...extra] = positional;
  if (command !== "run" && command !== "send" && command !== "report") return "Give a command: run, send or report.";
  if (change === undefined || extra.length > 0) return `${command} takes one change.`;
  if (!NAME.test(change)) return `"${change}" isn't a change's name: use letters, digits, dots, dashes and underscores.`;

  const given = (names: string[]) => names.filter((name) => values[name] !== undefined);
  if (command === "report" && given(["--task", "--tool", "--model", "--effort", "--minutes"]).length > 0) return "report takes only --root.";
  if (command === "send" && values["--tool"] !== undefined) return "send goes to the tool the task ran on: leave --tool out.";
  if (command !== "report" && values["--task"] === undefined) return `${command} needs --task.`;
  if (values["--task"] !== undefined && !NAME.test(values["--task"])) return `"${values["--task"]}" isn't a task's id.`;
  if (command === "run" && values["--tool"] === undefined) return "run needs --tool.";
  const tool = TOOLS.find((name) => name === values["--tool"]);
  if (values["--tool"] !== undefined && tool === undefined) return `"${values["--tool"]}" isn't a tool the harness knows. The tools are ${TOOLS.join(" and ")}.`;
  const minutes = values["--minutes"] === undefined ? DEFAULT_MINUTES : Number(values["--minutes"]);
  if (!Number.isFinite(minutes) || minutes <= 0) return "--minutes takes a number above 0.";

  return { command, change, root: resolve(values["--root"] ?? "."), task: values["--task"], tool, model: values["--model"], effort: values["--effort"], minutes };
}

function main(): number {
  const options = parseArgs(process.argv.slice(2));
  if (options === "help") {
    console.log(USAGE);
    return 0;
  }
  if (typeof options === "string") {
    console.error(`${options}\n\n${USAGE}`);
    return 2;
  }
  try {
    if (options.command === "run") return run(options);
    if (options.command === "send") return send(options);
    return report(options);
  } catch (error) {
    if (!(error instanceof Refusal)) throw error;
    console.error(error.message);
    return 2;
  }
}

if (import.meta.main) process.exitCode = main();

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const USAGE = `Usage: bun usage.ts --session <ids> [--projects <dir>]

Sums the tokens of the sessions' requests, and of their subagents', from the
transcripts Claude Code keeps, and prints a Markdown table by run and model:
the orchestrator, then each subagent under the description it was launched
with, then the totals by model. Each request counts once, even when several
sessions hold it, such as a resumed copy.

The transcripts' format isn't documented, so it exits 2 and names the file and
line when a request has no token counts, instead of printing a wrong sum. A
line of NUL bytes, which a crash can leave where a line was lost, is skipped
and counted, and the table says the sums may be low.

Options:
  --session <ids>   The sessions, separated by commas.
  --projects <dir>  Where the transcripts are. Default: the projects folder
                    in $CLAUDE_CONFIG_DIR or ~/.claude.`;

const COUNTS = ["input_tokens", "cache_read_input_tokens", "cache_creation_input_tokens", "output_tokens"] as const;

export type Row = { run: string; model: string; requests: number; input: number; cacheRead: number; cacheWrite: number; output: number };
export type Report = { sessions: string[]; lost: number; rows: Row[]; totals: Row[] };

type Request = { model: string; input: number; cacheRead: number; cacheWrite: number; output: number };
type Run = { label: string; first: string; lost: number; requests: Map<string, Request> };

function sessionFolder(projects: string, session: string): string {
  const folders = existsSync(projects) ? readdirSync(projects, { withFileTypes: true }).filter((entry) => entry.isDirectory()) : [];
  for (const folder of folders) {
    const dir = join(projects, folder.name);
    if (existsSync(join(dir, `${session}.jsonl`))) return dir;
  }
  throw new Error(`No transcript for session ${session} in ${projects}.`);
}

function readRun(path: string, label: string): Run {
  const run: Run = { label, first: "", lost: 0, requests: new Map() };
  readFileSync(path, "utf8").split("\n").forEach((text, index) => {
    if (text.trim() === "") return;
    if (/^\0+$/.test(text)) {
      run.lost += 1;
      return;
    }
    let line;
    try {
      line = JSON.parse(text);
    } catch {
      throw new Error(`${path}, line ${index + 1}: not JSON. The transcript's format may have changed.`);
    }
    if (line.type !== "assistant" || line.message?.model === "<synthetic>") return;
    const { id, model, usage } = line.message ?? {};
    const missing = COUNTS.filter((count) => typeof usage?.[count] !== "number");
    if (typeof id !== "string" || typeof model !== "string" || missing.length > 0) {
      throw new Error(`${path}, line ${index + 1}: a request without ${missing.length > 0 ? missing.join(", ") : "its message id or model"}. The transcript's format may have changed.`);
    }
    if (run.first === "" && typeof line.timestamp === "string") run.first = line.timestamp;
    run.requests.set(id, {
      model,
      input: usage.input_tokens,
      cacheRead: usage.cache_read_input_tokens,
      cacheWrite: usage.cache_creation_input_tokens,
      output: usage.output_tokens,
    });
  });
  return run;
}

function subagentLabel(dir: string, agent: string): string {
  const meta = join(dir, `${agent}.meta.json`);
  if (existsSync(meta)) {
    const description = JSON.parse(readFileSync(meta, "utf8")).description;
    if (typeof description === "string" && description.trim() !== "") return description.trim();
  }
  return agent.replace(/^agent-/, "agent ");
}

function sessionRuns(projects: string, session: string): Run[] {
  const dir = sessionFolder(projects, session);
  const main = readRun(join(dir, `${session}.jsonl`), "Orchestrator");
  const subagentsDir = join(dir, session, "subagents");
  const subagents = existsSync(subagentsDir)
    ? readdirSync(subagentsDir)
        .filter((file) => file.endsWith(".jsonl"))
        .map((file) => readRun(join(subagentsDir, file), subagentLabel(subagentsDir, file.slice(0, -".jsonl".length))))
    : [];
  return [main, ...subagents];
}

function add(rows: Map<string, Row>, run: string, request: Request): void {
  const key = `${run}\u0000${request.model}`;
  const row = rows.get(key) ?? { run, model: request.model, requests: 0, input: 0, cacheRead: 0, cacheWrite: 0, output: 0 };
  row.requests += 1;
  row.input += request.input;
  row.cacheRead += request.cacheRead;
  row.cacheWrite += request.cacheWrite;
  row.output += request.output;
  rows.set(key, row);
}

export function sumSessions(projects: string, sessions: string[]): Report {
  const runs = sessions.flatMap((session) => sessionRuns(projects, session));
  const mains = runs.filter((run) => run.label === "Orchestrator");
  const subagents = runs.filter((run) => run.label !== "Orchestrator").sort((a, b) => a.first.localeCompare(b.first));
  const counted = new Set<string>();
  const rows = new Map<string, Row>();
  const totals = new Map<string, Row>();
  for (const run of [...mains, ...subagents]) {
    for (const [id, request] of run.requests) {
      if (counted.has(id)) continue;
      counted.add(id);
      add(rows, run.label, request);
      add(totals, "Total", request);
    }
  }
  const lost = runs.reduce((sum, run) => sum + run.lost, 0);
  return { sessions, lost, rows: [...rows.values()], totals: [...totals.values()] };
}

function lostNote(lost: number): string {
  if (lost === 0) return "";
  return ` ${lost} ${lost === 1 ? "line" : "lines"} lost, left as NUL bytes, probably by a crash: the sums may be low.`;
}

export function formatTable(report: Report): string {
  const number = (value: number) => value.toLocaleString("en-US");
  const line = (row: Row) => `| ${row.run} | ${row.model} | ${number(row.requests)} | ${number(row.input)} | ${number(row.cacheRead)} | ${number(row.cacheWrite)} | ${number(row.output)} |`;
  return [
    `Tokens from the transcripts of session ${report.sessions.join(", ")} and its subagents, each request counted once.${lostNote(report.lost)}`,
    "",
    "| Run | Model | Requests | Input | Cache reads | Cache writes | Output |",
    "| --- | --- | ---: | ---: | ---: | ---: | ---: |",
    ...report.rows.map(line),
    ...report.totals.map(line),
  ].join("\n");
}

function parseArgs(argv: string[]): { sessions: string[]; projects: string } | "help" | string {
  let sessions: string[] = [];
  let projects = join(process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude"), "projects");
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const next = argv[index + 1];
    if (arg === "--help" || arg === "-h") return "help";
    if (arg !== "--session" && arg !== "--projects") return `Unknown argument ${arg}.`;
    if (next === undefined || next.startsWith("--")) return `${arg} needs a value.`;
    index += 1;
    if (arg === "--session") sessions = next.split(",").map((id) => id.trim()).filter(Boolean);
    else projects = resolve(next);
  }
  if (sessions.length === 0) return "Give --session, the sessions to sum.";
  return { sessions, projects };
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
    console.log(formatTable(sumSessions(args.projects, args.sessions)));
    return 0;
  } catch (error) {
    console.error((error as Error).message);
    return 2;
  }
}

if (import.meta.main) process.exitCode = main();

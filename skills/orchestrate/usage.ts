import { existsSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const USAGE = `Usage: bun usage.ts --session <ids> [--tool <claude|agy>] [--projects <dir>] [--brain <dir>]

Sums the tokens of the sessions' requests, and of their subagents' or swarm
workers', from the transcripts Claude Code or Antigravity keeps, and prints a
Markdown table by run and model: the orchestrator, then each child under the
description, role or worker name it was launched with, then the totals by
model. Each request counts once, even when several sessions hold it, such as a
resumed copy. A swarm worker or a subagent of Antigravity's whose transcript
isn't there is named above the table, since its tokens aren't in it.

The transcripts' format isn't documented, so it exits 2 and names the file and
line when a request has no token counts, instead of printing a wrong sum. A
line of NUL bytes, which a crash can leave where a line was lost, is skipped
and counted, and the table says the sums may be low.

Options:
  --session <ids>       The sessions or conversation IDs, separated by commas.
  --tool <claude|agy>   Which tool's transcripts to read. Default: claude.
  --projects <dir>      Claude Code's projects folder. Default: the projects
                        folder in $CLAUDE_CONFIG_DIR or ~/.claude.
  --brain <dir>         Antigravity's brain folder. Default:
                        ~/.gemini/antigravity-cli/brain.`;

const CLAUDE_COUNTS = ["input_tokens", "cache_read_input_tokens", "cache_creation_input_tokens", "output_tokens"] as const;
const AGY_COUNTS = ["input_tokens", "cache_read_tokens", "output_tokens"] as const;

export type Tool = "claude" | "agy";
export type Row = { run: string; model: string; requests: number; input: number; cacheRead: number; cacheWrite: number | null; output: number };
export type Report = { sessions: string[]; lost: number; missing: string[]; rows: Row[]; totals: Row[] };

type Request = { model: string; input: number; cacheRead: number; cacheWrite: number | null; output: number };
type Run = { label: string; first: string; lost: number; requests: Map<string, Request> };
type Child = { id: string; label: string };

function sessionFolder(projects: string, session: string): string {
  const folders = existsSync(projects) ? readdirSync(projects, { withFileTypes: true }).filter((entry) => entry.isDirectory()) : [];
  for (const folder of folders) {
    const dir = join(projects, folder.name);
    if (existsSync(join(dir, `${session}.jsonl`))) return dir;
  }
  throw new Error(`No transcript for session ${session} in ${projects}.`);
}

function readClaudeRun(path: string, label: string): Run {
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
    const missing = CLAUDE_COUNTS.filter((count) => typeof usage?.[count] !== "number");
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

function claudeSessionRuns(projects: string, session: string): Run[] {
  const dir = sessionFolder(projects, session);
  const main = readClaudeRun(join(dir, `${session}.jsonl`), "Orchestrator");
  const subagentsDir = join(dir, session, "subagents");
  const subagents = existsSync(subagentsDir)
    ? readdirSync(subagentsDir)
        .filter((file) => file.endsWith(".jsonl"))
        .map((file) => readClaudeRun(join(subagentsDir, file), subagentLabel(subagentsDir, file.slice(0, -".jsonl".length))))
    : [];
  return [main, ...subagents];
}

function agyTranscriptPath(brain: string, session: string): string | null {
  const logs = join(brain, session, ".system_generated", "logs");
  for (const file of ["transcript_full.jsonl", "transcript.jsonl"]) {
    const path = join(logs, file);
    if (existsSync(path)) return path;
  }
  return null;
}

function extractJsonObject(text: string): Record<string, unknown> | null {
  const start = text.indexOf("{");
  if (start === -1) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = start; index < text.length; index += 1) {
    const ch = text[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
    } else if (ch === '"') {
      inString = true;
    } else if (ch === "{") {
      depth += 1;
    } else if (ch === "}") {
      depth -= 1;
      if (depth === 0) {
        try {
          const parsed = JSON.parse(text.slice(start, index + 1));
          return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

function cleanArg(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (typeof parsed === "string") return parsed.trim();
    } catch {
      return trimmed;
    }
  }
  return trimmed;
}

function readAgyRun(path: string, conversationId: string, label: string): { run: Run; children: Child[] } {
  const run: Run = { label, first: "", lost: 0, requests: new Map() };
  const children: Child[] = [];
  const requests: { step: number; roles: (string | undefined)[] }[] = [];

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
    if (line.type === "PLANNER_RESPONSE") {
      const missing = AGY_COUNTS.filter((count) => typeof line[count] !== "number");
      if (typeof line.model !== "string" || typeof line.step_index !== "number" || missing.length > 0) {
        throw new Error(`${path}, line ${index + 1}: a request without ${missing.length > 0 ? missing.join(", ") : "its step_index or model"}. The transcript's format may have changed.`);
      }
      if (run.first === "" && typeof line.created_at === "string") run.first = line.created_at;
      run.requests.set(`${conversationId}:${line.step_index}`, {
        model: line.model,
        input: line.input_tokens,
        cacheRead: line.cache_read_tokens,
        cacheWrite: null,
        output: line.output_tokens,
      });
      const calls: unknown[] = Array.isArray(line.tool_calls) ? line.tool_calls : [];
      requests.push({
        step: line.step_index,
        roles: calls.map((call) => {
          const { name, args } = (call ?? {}) as { name?: unknown; args?: Record<string, unknown> | null };
          if (name !== "invoke_subagent" || typeof args !== "object" || args === null) return undefined;
          return cleanArg(args.Role) || cleanArg(args.TypeName);
        }),
      });
      return;
    }
    if (line.type === "GENERIC" && typeof line.content === "string") {
      const marker = "Created the following subagent:";
      const markerAt = line.content.indexOf(marker);
      if (markerAt !== -1) {
        const parsed = extractJsonObject(line.content.slice(markerAt + marker.length));
        const id = parsed?.conversationId;
        // A tool call's result is the row at the request's step_index plus the call's place in tool_calls, counted from one.
        const step: unknown = line.step_index;
        const request = typeof step === "number" ? requests.filter((candidate) => candidate.step < step).sort((a, b) => b.step - a.step)[0] : undefined;
        const role = request !== undefined && typeof step === "number" ? request.roles[step - request.step - 1] : undefined;
        if (typeof id === "string" && id !== "") {
          children.push({ id, label: role || `subagent ${id.slice(0, 8)}` });
        }
        return;
      }
      const parsed = extractJsonObject(line.content);
      if (parsed?.status === "added") {
        if (typeof parsed.conversation_id === "string" && parsed.conversation_id !== "") {
          const name = typeof parsed.name === "string" && parsed.name.trim() !== "" ? parsed.name.trim() : `worker ${parsed.conversation_id.slice(0, 8)}`;
          children.push({ id: parsed.conversation_id, label: name });
        }
        if (Array.isArray(parsed.workers)) {
          for (const worker of parsed.workers) {
            if (typeof worker === "object" && worker !== null && typeof (worker as Record<string, unknown>).conversation_id === "string") {
              const id = (worker as Record<string, unknown>).conversation_id as string;
              const name = (worker as Record<string, unknown>).name;
              children.push({ id, label: typeof name === "string" && name.trim() !== "" ? name.trim() : `worker ${id.slice(0, 8)}` });
            }
          }
        }
      }
    }
  });
  return { run, children };
}

function agySessionRuns(brain: string, sessions: string[]): { runs: Run[]; missing: string[] } {
  const runs: Run[] = [];
  const missing: string[] = [];
  const seen = new Set<string>();
  const queue: { id: string; label: string; required: boolean }[] = sessions.map((id) => ({ id, label: "Orchestrator", required: true }));

  while (queue.length > 0) {
    const current = queue.shift()!;
    if (seen.has(current.id)) continue;
    seen.add(current.id);
    const path = agyTranscriptPath(brain, current.id);
    if (path === null) {
      if (current.required) throw new Error(`No transcript for session ${current.id} in ${brain}.`);
      missing.push(current.label);
      continue;
    }
    const { run, children } = readAgyRun(path, current.id, current.label);
    runs.push(run);
    for (const child of children) {
      if (!seen.has(child.id)) queue.push({ id: child.id, label: child.label, required: false });
    }
  }
  return { runs, missing };
}

function add(rows: Map<string, Row>, run: string, request: Request): void {
  const key = `${run}\u0000${request.model}`;
  const row = rows.get(key) ?? { run, model: request.model, requests: 0, input: 0, cacheRead: 0, cacheWrite: request.cacheWrite === null ? null : 0, output: 0 };
  row.requests += 1;
  row.input += request.input;
  row.cacheRead += request.cacheRead;
  if (request.cacheWrite !== null) row.cacheWrite = (row.cacheWrite ?? 0) + request.cacheWrite;
  row.output += request.output;
  rows.set(key, row);
}

function aggregate(sessions: string[], runs: Run[], missing: string[] = []): Report {
  const mains = runs.filter((run) => run.label === "Orchestrator");
  const children = runs.filter((run) => run.label !== "Orchestrator").sort((a, b) => a.first.localeCompare(b.first));
  const counted = new Set<string>();
  const rows = new Map<string, Row>();
  const totals = new Map<string, Row>();
  for (const run of [...mains, ...children]) {
    for (const [id, request] of run.requests) {
      if (counted.has(id)) continue;
      counted.add(id);
      add(rows, run.label, request);
      add(totals, "Total", request);
    }
  }
  const lost = runs.reduce((sum, run) => sum + run.lost, 0);
  return { sessions, lost, missing, rows: [...rows.values()], totals: [...totals.values()] };
}

export function sumSessions(projects: string, sessions: string[]): Report {
  const runs = sessions.flatMap((session) => claudeSessionRuns(projects, session));
  return aggregate(sessions, runs);
}

export function sumAgySessions(brain: string, sessions: string[]): Report {
  const { runs, missing } = agySessionRuns(brain, sessions);
  return aggregate(sessions, runs, missing);
}

function lostNote(lost: number): string {
  if (lost === 0) return "";
  return ` ${lost} ${lost === 1 ? "line" : "lines"} lost, left as NUL bytes, probably by a crash: the sums may be low.`;
}

function missingNote(missing: string[]): string {
  if (missing.length === 0) return "";
  return ` No transcript for ${missing.join(", ")}: ${missing.length === 1 ? "its" : "their"} tokens aren't in the table.`;
}

export function formatTable(report: Report): string {
  const number = (value: number) => value.toLocaleString("en-US");
  const hasCacheWrite = [...report.rows, ...report.totals].some((row) => row.cacheWrite !== null);
  const header = hasCacheWrite
    ? "| Run | Model | Requests | Input | Cache reads | Cache writes | Output |"
    : "| Run | Model | Requests | Input | Cache reads | Output |";
  const divider = hasCacheWrite
    ? "| --- | --- | ---: | ---: | ---: | ---: | ---: |"
    : "| --- | --- | ---: | ---: | ---: | ---: |";
  const line = (row: Row) =>
    hasCacheWrite
      ? `| ${row.run} | ${row.model} | ${number(row.requests)} | ${number(row.input)} | ${number(row.cacheRead)} | ${row.cacheWrite === null ? "" : number(row.cacheWrite)} | ${number(row.output)} |`
      : `| ${row.run} | ${row.model} | ${number(row.requests)} | ${number(row.input)} | ${number(row.cacheRead)} | ${number(row.output)} |`;
  return [
    `Tokens from the transcripts of session ${report.sessions.join(", ")} and its subagents, each request counted once.${lostNote(report.lost)}${missingNote(report.missing)}`,
    "",
    header,
    divider,
    ...report.rows.map(line),
    ...report.totals.map(line),
  ].join("\n");
}

function parseArgs(argv: string[]): { tool: Tool; sessions: string[]; projects: string; brain: string } | "help" | string {
  let tool: Tool = "claude";
  let sessions: string[] = [];
  let projects = join(process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude"), "projects");
  let brain = join(homedir(), ".gemini", "antigravity-cli", "brain");
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const next = argv[index + 1];
    if (arg === "--help" || arg === "-h") return "help";
    if (arg !== "--session" && arg !== "--projects" && arg !== "--tool" && arg !== "--brain") return `Unknown argument ${arg}.`;
    if (next === undefined || next.startsWith("--")) return `${arg} needs a value.`;
    index += 1;
    if (arg === "--session") sessions = next.split(",").map((id) => id.trim()).filter(Boolean);
    else if (arg === "--projects") projects = resolve(next);
    else if (arg === "--brain") brain = resolve(next);
    else if (next === "claude" || next === "agy") tool = next;
    else return `Unknown tool ${next}: use claude or agy.`;
  }
  if (sessions.length === 0) return "Give --session, the sessions to sum.";
  return { tool, sessions, projects, brain };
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
    const report = args.tool === "agy" ? sumAgySessions(args.brain, args.sessions) : sumSessions(args.projects, args.sessions);
    console.log(formatTable(report));
    return 0;
  } catch (error) {
    console.error((error as Error).message);
    return 2;
  }
}

if (import.meta.main) process.exitCode = main();

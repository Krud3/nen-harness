import { afterAll, describe as group, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { formatTable, sumAgySessions, sumSessions } from "../skills/orchestrate/usage.ts";

const USAGE = join(import.meta.dir, "..", "skills", "orchestrate", "usage.ts");

const made: string[] = [];
afterAll(() => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
});

function temp(): string {
  const dir = mkdtempSync(join(tmpdir(), "usage-"));
  made.push(dir);
  return dir;
}

type Request = { id: string; model: string; input: number; cacheRead: number; cacheWrite: number; output: number; parts?: number; time?: string };

function lines(requests: Request[]): string {
  const out: string[] = [{ type: "user", message: { role: "user", content: "go" } }].map((line) => JSON.stringify(line));
  for (const request of requests) {
    const usage = { input_tokens: request.input, cache_read_input_tokens: request.cacheRead, cache_creation_input_tokens: request.cacheWrite, output_tokens: request.output };
    for (let part = 0; part < (request.parts ?? 1); part += 1) {
      out.push(JSON.stringify({ type: "assistant", timestamp: request.time ?? "2026-12-13T10:00:00Z", requestId: `req_${request.id}`, message: { id: request.id, model: request.model, role: "assistant", content: [{ type: "text", text: "x" }], usage } }));
    }
  }
  return `${out.join("\n")}\n`;
}

const OPUS = "claude-opus-5-5";
const HAIKU = "claude-haiku-5-5";

function session(projects: string, project: string, id: string, main: Request[], agents: Record<string, { requests: Request[]; description?: string }> = {}): void {
  const dir = join(projects, project);
  mkdirSync(join(dir, id, "subagents"), { recursive: true });
  writeFileSync(join(dir, `${id}.jsonl`), lines(main));
  for (const [agent, { requests, description }] of Object.entries(agents)) {
    writeFileSync(join(dir, id, "subagents", `agent-${agent}.jsonl`), lines(requests));
    if (description !== undefined) writeFileSync(join(dir, id, "subagents", `agent-${agent}.meta.json`), JSON.stringify({ agentType: "general-purpose", description }));
  }
}

function run(projects: string, ...args: string[]) {
  const result = spawnSync("bun", [USAGE, ...args, "--projects", projects], { encoding: "utf8" });
  return { status: result.status, out: result.stdout + result.stderr };
}

group("sumSessions", () => {
  test("counts each request once though its parts span several lines, by run and by model", () => {
    const projects = temp();
    session(projects, "-repo", "s1", [
      { id: "m1", model: OPUS, input: 2, cacheRead: 100, cacheWrite: 10, output: 5, parts: 3 },
      { id: "m2", model: OPUS, input: 1, cacheRead: 200, cacheWrite: 0, output: 7 },
    ], {
      a1: { description: "Task 1.1 receipt day", requests: [{ id: "h1", model: HAIKU, input: 1, cacheRead: 50, cacheWrite: 20, output: 3, parts: 2, time: "2026-12-13T10:01:00Z" }] },
    });
    const report = sumSessions(projects, ["s1"]);
    expect(report.rows).toEqual([
      { run: "Orchestrator", model: OPUS, requests: 2, input: 3, cacheRead: 300, cacheWrite: 10, output: 12 },
      { run: "Task 1.1 receipt day", model: HAIKU, requests: 1, input: 1, cacheRead: 50, cacheWrite: 20, output: 3 },
    ]);
    expect(report.totals).toEqual([
      { run: "Total", model: OPUS, requests: 2, input: 3, cacheRead: 300, cacheWrite: 10, output: 12 },
      { run: "Total", model: HAIKU, requests: 1, input: 1, cacheRead: 50, cacheWrite: 20, output: 3 },
    ]);
  });

  test("orders the subagents by their first request and names one without its meta file by its id", () => {
    const projects = temp();
    session(projects, "-repo", "s1", [{ id: "m1", model: OPUS, input: 1, cacheRead: 1, cacheWrite: 1, output: 1 }], {
      late: { description: "Task 1.2", requests: [{ id: "l1", model: HAIKU, input: 1, cacheRead: 1, cacheWrite: 1, output: 1, time: "2026-12-13T11:00:00Z" }] },
      early: { requests: [{ id: "e1", model: HAIKU, input: 1, cacheRead: 1, cacheWrite: 1, output: 1, time: "2026-12-13T10:30:00Z" }] },
    });
    expect(sumSessions(projects, ["s1"]).rows.map((row) => row.run)).toEqual(["Orchestrator", "agent early", "Task 1.2"]);
  });

  test("splits a run that used two models into a row for each", () => {
    const projects = temp();
    session(projects, "-repo", "s1", [
      { id: "m1", model: OPUS, input: 1, cacheRead: 10, cacheWrite: 0, output: 1 },
      { id: "m2", model: HAIKU, input: 1, cacheRead: 20, cacheWrite: 0, output: 1 },
    ]);
    expect(sumSessions(projects, ["s1"]).rows.map((row) => [row.run, row.model, row.cacheRead])).toEqual([
      ["Orchestrator", OPUS, 10],
      ["Orchestrator", HAIKU, 20],
    ]);
  });

  test("skips synthetic messages, which made no request", () => {
    const projects = temp();
    session(projects, "-repo", "s1", [
      { id: "m1", model: OPUS, input: 1, cacheRead: 10, cacheWrite: 0, output: 1 },
      { id: "syn", model: "<synthetic>", input: 0, cacheRead: 0, cacheWrite: 0, output: 0 },
    ]);
    expect(sumSessions(projects, ["s1"]).rows).toHaveLength(1);
  });

  test("finds each session in whichever project folder holds it, and counts a request two sessions share once", () => {
    const projects = temp();
    const shared: Request = { id: "m1", model: OPUS, input: 1, cacheRead: 100, cacheWrite: 0, output: 1 };
    session(projects, "-repo", "s1", [shared]);
    session(projects, "-other", "s2", [shared, { id: "m2", model: OPUS, input: 1, cacheRead: 5, cacheWrite: 0, output: 1 }]);
    const report = sumSessions(projects, ["s1", "s2"]);
    expect(report.totals).toEqual([{ run: "Total", model: OPUS, requests: 2, input: 2, cacheRead: 105, cacheWrite: 0, output: 2 }]);
  });

  test("fails loudly when a request has no token counts, since the transcript's format isn't documented", () => {
    const projects = temp();
    session(projects, "-repo", "s1", []);
    writeFileSync(join(projects, "-repo", "s1.jsonl"), `${JSON.stringify({ type: "assistant", message: { id: "m1", model: OPUS, usage: { tokens: 5 } } })}\n`);
    expect(() => sumSessions(projects, ["s1"])).toThrow(/s1\.jsonl.*line 1.*input_tokens/);
  });

  test("skips a line of NUL bytes, which a crash can leave in place of a lost line, and counts it", () => {
    const projects = temp();
    session(projects, "-repo", "s1", [{ id: "m1", model: OPUS, input: 1, cacheRead: 10, cacheWrite: 0, output: 1 }]);
    const path = join(projects, "-repo", "s1.jsonl");
    writeFileSync(path, `${"\u0000".repeat(1200)}\n${readFileSync(path, "utf8")}`);
    const report = sumSessions(projects, ["s1"]);
    expect(report.lost).toBe(1);
    expect(report.totals).toEqual([{ run: "Total", model: OPUS, requests: 1, input: 1, cacheRead: 10, cacheWrite: 0, output: 1 }]);
    expect(formatTable(report)).toContain("1 line lost");
  });

  test("fails when a session's transcript isn't there", () => {
    expect(() => sumSessions(temp(), ["missing"])).toThrow(/missing/);
  });
});

group("formatTable", () => {
  test("prints a Markdown table with thousands separators and the totals last", () => {
    const table = formatTable({
      sessions: ["s1"],
      lost: 0,
      missing: [],
      rows: [{ run: "Orchestrator", model: OPUS, requests: 38, input: 76, cacheRead: 3646004, cacheWrite: 137943, output: 14964 }],
      totals: [{ run: "Total", model: OPUS, requests: 38, input: 76, cacheRead: 3646004, cacheWrite: 137943, output: 14964 }],
    });
    expect(table).toContain("| Run | Model | Requests | Input | Cache reads | Cache writes | Output |");
    expect(table).toContain("| Orchestrator | claude-opus-5-5 | 38 | 76 | 3,646,004 | 137,943 | 14,964 |");
    expect(table.trim().split("\n").at(-1)).toBe("| Total | claude-opus-5-5 | 38 | 76 | 3,646,004 | 137,943 | 14,964 |");
    expect(table).toContain("s1");
    expect(table).not.toContain("lost");
  });
});

group("usage.ts command", () => {
  test("prints the table for a session", () => {
    const projects = temp();
    session(projects, "-repo", "s1", [{ id: "m1", model: OPUS, input: 1, cacheRead: 10, cacheWrite: 2, output: 3 }]);
    const result = run(projects, "--session", "s1");
    expect(result.status).toBe(0);
    expect(result.out).toContain("| Orchestrator | claude-opus-5-5 | 1 | 1 | 10 | 2 | 3 |");
  });

  test("exits 2 with the reason when the transcript can't be read, and without a session", () => {
    expect(run(temp(), "--session", "missing").status).toBe(2);
    expect(run(temp()).status).toBe(2);
  });

  test("prints its usage with --help", () => {
    const result = run(temp(), "--help");
    expect(result.status).toBe(0);
    expect(result.out).toContain("--session");
    expect(result.out).toContain("--tool");
  });

  test("rejects an unknown --tool", () => {
    const result = run(temp(), "--tool", "codex", "--session", "s1");
    expect(result.status).toBe(2);
    expect(result.out).toContain("Unknown tool codex");
  });
});

type AgyStep = {
  step: number;
  model: string;
  input: number;
  cacheRead: number;
  output: number;
  time?: string;
  toolCalls?: { name: string; args: Record<string, unknown> }[];
};

function agyTranscript(steps: AgyStep[], generics: { step: number; content: string }[] = []): string {
  const out: string[] = [JSON.stringify({ step_index: 0, type: "USER_INPUT", content: "go" })];
  for (const s of steps) {
    out.push(
      JSON.stringify({
        step_index: s.step,
        type: "PLANNER_RESPONSE",
        created_at: s.time ?? "2026-12-14T06:00:00Z",
        model: s.model,
        input_tokens: s.input,
        cache_read_tokens: s.cacheRead,
        output_tokens: s.output,
        ...(s.toolCalls ? { tool_calls: s.toolCalls } : {}),
      }),
    );
  }
  for (const g of generics) {
    out.push(JSON.stringify({ step_index: g.step, type: "GENERIC", content: g.content }));
  }
  return `${out.join("\n")}\n`;
}

function writeAgySession(brain: string, id: string, content: string, file = "transcript_full.jsonl"): void {
  const logs = join(brain, id, ".system_generated", "logs");
  mkdirSync(logs, { recursive: true });
  writeFileSync(join(logs, file), content);
}

const CARBON = "gemini-4-carbon-medium";
const HYDROGEN = "gemini-4-hydrogen-low";

group("sumAgySessions", () => {
  test("sums the orchestrator, swarm workers, and invoke_subagent children by model", () => {
    const brain = temp();
    writeAgySession(
      brain,
      "coord-1",
      agyTranscript(
        [
          {
            step: 1,
            model: CARBON,
            input: 1000,
            cacheRead: 500,
            output: 100,
            time: "2026-12-14T06:00:00Z",
            toolCalls: [
              { name: "swarm", args: { action: "add", name: "task-1-1", model: HYDROGEN, workspace: "branch" } },
              { name: "invoke_subagent", args: { Role: "Review task 1.1", TypeName: "task-reviewer", Model: "inherit" } },
            ],
          },
          { step: 4, model: CARBON, input: 200, cacheRead: 1200, output: 50, time: "2026-12-14T06:05:00Z" },
        ],
        [
          {
            step: 2,
            content: `Created At: 2026-12-14T01:00:01-05:00\nCompleted At: 2026-12-14T01:00:02-05:00\n${JSON.stringify({ status: "added", name: "task-1-1", model: HYDROGEN, conversation_id: "worker-1" })}`,
          },
          {
            step: 3,
            content: `Created At: 2026-12-14T01:00:03-05:00\nCreated the following subagent:\n{\n  "conversationId": "sub-1",\n  "logAbsoluteUri": "file:///tmp/sub-1"\n}`,
          },
        ],
      ),
    );
    writeAgySession(
      brain,
      "worker-1",
      agyTranscript([{ step: 1, model: HYDROGEN, input: 400, cacheRead: 100, output: 40, time: "2026-12-14T06:01:00Z" }]),
    );
    writeAgySession(
      brain,
      "sub-1",
      agyTranscript([{ step: 1, model: CARBON, input: 300, cacheRead: 50, output: 30, time: "2026-12-14T06:02:00Z" }]),
    );

    const report = sumAgySessions(brain, ["coord-1"]);
    expect(report.rows).toEqual([
      { run: "Orchestrator", model: CARBON, requests: 2, input: 1200, cacheRead: 1700, cacheWrite: null, output: 150 },
      { run: "task-1-1", model: HYDROGEN, requests: 1, input: 400, cacheRead: 100, cacheWrite: null, output: 40 },
      { run: "Review task 1.1", model: CARBON, requests: 1, input: 300, cacheRead: 50, cacheWrite: null, output: 30 },
    ]);
    expect(report.totals).toEqual([
      { run: "Total", model: CARBON, requests: 3, input: 1500, cacheRead: 1750, cacheWrite: null, output: 180 },
      { run: "Total", model: HYDROGEN, requests: 1, input: 400, cacheRead: 100, cacheWrite: null, output: 40 },
    ]);
    const table = formatTable(report);
    expect(table).toContain("| Run | Model | Requests | Input | Cache reads | Output |");
    expect(table).not.toContain("Cache writes");
    expect(table).toContain("| Orchestrator | gemini-4-carbon-medium | 2 | 1,200 | 1,700 | 150 |");
  });

  test("handles quoted tool_call args from compact transcript.jsonl and deduplicates repeated session IDs", () => {
    const brain = temp();
    writeAgySession(
      brain,
      "coord-compact",
      agyTranscript(
        [
          {
            step: 1,
            model: CARBON,
            input: 500,
            cacheRead: 0,
            output: 20,
            toolCalls: [{ name: "invoke_subagent", args: { Role: '"Doc Writer"', TypeName: '"doc-writer"' } }],
          },
        ],
        [{ step: 2, content: 'Created the following subagent:\n{"conversationId": "doc-1"}' }],
      ),
      "transcript.jsonl",
    );
    writeAgySession(
      brain,
      "doc-1",
      agyTranscript([{ step: 1, model: HYDROGEN, input: 100, cacheRead: 25, output: 10, time: "2026-12-14T06:01:00Z" }]),
    );
    const report = sumAgySessions(brain, ["coord-compact", "coord-compact"]);
    expect(report.rows.map((r) => [r.run, r.requests, r.input])).toEqual([
      ["Orchestrator", 1, 500],
      ["Doc Writer", 1, 100],
    ]);
  });

  test("ignores manage_subagents list output, and names a worker whose transcript isn't there instead of dropping it", () => {
    const brain = temp();
    writeAgySession(
      brain,
      "coord-2",
      agyTranscript(
        [{ step: 1, model: CARBON, input: 100, cacheRead: 0, output: 10 }],
        [
          { step: 2, content: 'You have 1 active subagent(s):\n[{"role":"Swarm Worker (x)","conversationId":"nonexistent-1"}]' },
          { step: 3, content: JSON.stringify({ status: "added", name: "never-started", conversation_id: "nonexistent-2" }) },
        ],
      ),
    );
    const report = sumAgySessions(brain, ["coord-2"]);
    expect(report.rows).toHaveLength(1);
    expect(report.totals[0].input).toBe(100);
    expect(report.missing).toEqual(["never-started"]);
    expect(formatTable(report)).toContain("No transcript for never-started: its tokens aren't in the table.");
  });

  test("labels a subagent with the role of the call that created it, when the call before it created none", () => {
    const brain = temp();
    writeAgySession(
      brain,
      "coord-3",
      agyTranscript(
        [
          {
            step: 1,
            model: CARBON,
            input: 100,
            cacheRead: 0,
            output: 10,
            toolCalls: [
              { name: "swarm", args: { action: "add", name: "task-2-1", model: HYDROGEN, workspace: "branch" } },
              { name: "invoke_subagent", args: { Role: "Review task 1.1", TypeName: "no-such-agent" } },
              { name: "invoke_subagent", args: { Role: "Review task 1.2", TypeName: "task-reviewer" } },
            ],
          },
        ],
        [
          { step: 2, content: JSON.stringify({ status: "added", name: "task-2-1", model: HYDROGEN, conversation_id: "worker-21" }) },
          { step: 3, content: 'Encountered error in step execution: subagent "no-such-agent" not found or not allowed to be invoked' },
          { step: 4, content: 'Created the following subagent:\n{\n  "conversationId":  "sub-12"\n}' },
        ],
      ),
    );
    writeAgySession(brain, "worker-21", agyTranscript([{ step: 1, model: HYDROGEN, input: 40, cacheRead: 0, output: 4, time: "2026-12-14T06:01:00Z" }]));
    writeAgySession(brain, "sub-12", agyTranscript([{ step: 1, model: CARBON, input: 30, cacheRead: 0, output: 3, time: "2026-12-14T06:02:00Z" }]));

    const report = sumAgySessions(brain, ["coord-3"]);
    expect(report.rows.map((row) => row.run)).toEqual(["Orchestrator", "task-2-1", "Review task 1.2"]);
    expect(report.missing).toEqual([]);
  });

  test("labels a subagent by its conversation when no call of the request before it sits at its place", () => {
    const brain = temp();
    writeAgySession(
      brain,
      "coord-4",
      agyTranscript(
        [{ step: 1, model: CARBON, input: 100, cacheRead: 0, output: 10, toolCalls: [{ name: "invoke_subagent", args: { Role: "Review task 1.1" } }] }],
        [{ step: 5, content: 'Created the following subagent:\n{"conversationId": "sub-99887766"}' }],
      ),
    );
    writeAgySession(brain, "sub-99887766", agyTranscript([{ step: 1, model: CARBON, input: 30, cacheRead: 0, output: 3 }]));
    expect(sumAgySessions(brain, ["coord-4"]).rows.map((row) => row.run)).toEqual(["Orchestrator", "subagent sub-9988"]);
  });

  test("fails loudly when a PLANNER_RESPONSE lacks token fields or the root session is missing", () => {
    const brain = temp();
    writeAgySession(brain, "bad", `${JSON.stringify({ step_index: 1, type: "PLANNER_RESPONSE", model: CARBON, input_tokens: 10 })}\n`);
    expect(() => sumAgySessions(brain, ["bad"])).toThrow(/bad.*line 1.*cache_read_tokens.*output_tokens/);
    expect(() => sumAgySessions(brain, ["missing"])).toThrow(/No transcript for session missing/);
  });

  test("counts NUL-byte lost lines in Antigravity transcripts", () => {
    const brain = temp();
    writeAgySession(
      brain,
      "nul-s",
      `${"\u0000".repeat(200)}\n${agyTranscript([{ step: 1, model: CARBON, input: 50, cacheRead: 10, output: 5 }])}`,
    );
    const report = sumAgySessions(brain, ["nul-s"]);
    expect(report.lost).toBe(1);
    expect(formatTable(report)).toContain("1 line lost");
  });

  test("CLI runs with --tool agy and --brain", () => {
    const brain = temp();
    writeAgySession(brain, "cli-1", agyTranscript([{ step: 1, model: HYDROGEN, input: 1234, cacheRead: 5678, output: 90 }]));
    const result = spawnSync("bun", [USAGE, "--tool", "agy", "--session", "cli-1", "--brain", brain], { encoding: "utf8" });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("| Orchestrator | gemini-4-hydrogen-low | 1 | 1,234 | 5,678 | 90 |");
  });
});

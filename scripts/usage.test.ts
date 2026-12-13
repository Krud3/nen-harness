import { afterAll, describe as group, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { formatTable, sumSessions } from "../skills/orchestrate/usage.ts";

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
  });
});

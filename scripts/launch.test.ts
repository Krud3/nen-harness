import { afterAll, describe as group, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { agyOutcome, claudeOutcome, readEvents, spentSince } from "../skills/orchestrate/launch.ts";

const LAUNCH = join(import.meta.dir, "..", "skills", "orchestrate", "launch.ts");
const IDENTITY = ["-c", "user.email=t@example.invalid", "-c", "user.name=t"];
const SYSTEM_PATH = "/usr/bin:/bin";
const BRIEF = "Task 1.1 of the OpenSpec change add-export.\nIt's a brief with \"quotes\" and $signs.\n";

const FAKE_TOOL = `#!/bin/bash
name=$(basename "$0")
printf '%s' "$PWD" > "$FAKE/$name.cwd"
printf '%s\\0' "$@" > "$FAKE/$name.args"
if [ -e "$FAKE/commit" ]; then
  echo made >> made.txt
  git add made.txt
  git -c user.email=t@example.invalid -c user.name=t commit -qm "feat: made"
fi
if [ -e "$FAKE/dirty" ]; then echo left > left.txt; fi
if [ -e "$FAKE/sleep" ]; then
  head -n 1 "$FAKE/$name.out"
  exec sleep "$(cat "$FAKE/sleep")"
fi
cat "$FAKE/$name.out"
if [ -e "$FAKE/stderr" ]; then cat "$FAKE/stderr" >&2; fi
if [ -e "$FAKE/exit" ]; then exit "$(cat "$FAKE/exit")"; fi
`;

const lines = (...events: unknown[]) => `${events.map((event) => JSON.stringify(event)).join("\n")}\n`;

const CLAUDE_USAGE = { input_tokens: 6, cache_creation_input_tokens: 42502, cache_read_input_tokens: 81614, output_tokens: 469 };
const claudeResult = (extra: Record<string, unknown> = {}) => ({
  type: "result",
  subtype: "success",
  is_error: false,
  result: "Task 1.1: done.",
  session_id: "sess-1",
  total_cost_usd: 0.1834,
  usage: CLAUDE_USAGE,
  modelUsage: { "claude-sonnet-5-5": {} },
  permission_denials: [],
  terminal_reason: "completed",
  ...extra,
});
const CLAUDE_INIT = { type: "system", subtype: "init", session_id: "sess-1" };
const CLAUDE_DONE = lines(CLAUDE_INIT, { type: "assistant", message: {} }, claudeResult());

const AGY_USAGE = { input_tokens: 24176, output_tokens: 699, thinking_tokens: 103, cache_read_tokens: 53337, total_tokens: 24875 };
const agyResult = (extra: Record<string, unknown> = {}) => ({
  event: "result",
  result: { conversation_id: "conv-1", status: "SUCCESS", response: "Task 1.1: done.\n", duration_seconds: 11.4, num_turns: 1, usage: AGY_USAGE, ...extra },
});
const AGY_INIT = { event: "init", conversation_id: "conv-1", init: {} };
const AGY_DONE = lines(AGY_INIT, { event: "step_update", step_update: {} }, agyResult());

const made: string[] = [];
afterAll(() => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
});

function temp(prefix: string): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
  made.push(dir);
  return dir;
}

function git(cwd: string, ...args: string[]): string {
  const result = spawnSync("git", [...IDENTITY, ...args], { cwd, encoding: "utf8" });
  if (result.status !== 0) throw new Error(`git ${args.join(" ")}: ${result.stderr}`);
  return result.stdout.trim();
}

function write(root: string, files: Record<string, string>): void {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
}

function commit(root: string, files: Record<string, string>, message: string): void {
  write(root, files);
  git(root, "add", ...Object.keys(files));
  git(root, "commit", "-qm", message);
}

type Machine = { main: string; change: string; home: string; bin: string; fake: string };

function machine(tools: string[] = ["claude", "agy"]): Machine {
  const dir = temp("launch-");
  const main = join(dir, "project");
  git(dir, "init", "-q", "-b", "main", main);
  commit(main, { ".gitignore": ".env\n.claude/worktrees/\n", ".worktreeinclude": ".env\n", "app.ts": "export {};\n" }, "base");
  write(main, { ".env": "SECRET=local\n" });
  const change = join(main, ".claude", "worktrees", "add-export");
  git(main, "worktree", "add", "-q", "-b", "add-export", change, "main");
  commit(change, { "openspec/changes/add-export/tasks.md": "- [ ] 1.1 Export\n" }, "docs: plan the change");

  const at = { main, change, home: join(dir, "home"), bin: join(dir, "bin"), fake: join(dir, "fake") };
  for (const tool of tools) write(at.bin, { [tool]: FAKE_TOOL });
  for (const tool of tools) chmodSync(join(at.bin, tool), 0o755);
  write(at.fake, { "claude.out": CLAUDE_DONE, "agy.out": AGY_DONE });
  mkdirSync(at.home, { recursive: true });
  return at;
}

type Result = { code: number | null; out: string; err: string };

function launch(at: Machine, args: string[], input: string = BRIEF, cwd: string = at.change): Result {
  const result = spawnSync(process.execPath, [LAUNCH, ...args], {
    cwd,
    input,
    encoding: "utf8",
    env: { HOME: at.home, PATH: `${at.bin}:${SYSTEM_PATH}`, FAKE: at.fake },
  });
  return { code: result.status, out: result.stdout, err: result.stderr };
}

const taskWorktree = (at: Machine, task = "1.1") => join(at.main, ".claude", "worktrees", `add-export-task-${task}`);
const sent = (at: Machine, tool: string) => readFileSync(join(at.fake, `${tool}.args`), "utf8").split("\0").slice(0, -1);
const ranIn = (at: Machine, tool: string) => readFileSync(join(at.fake, `${tool}.cwd`), "utf8");
const logOf = (at: Machine, name: string) => join(at.home, ".cache", "nen", "launch", "project", "add-export", name);
const saveChoice = (at: Machine, tools: string[]) => write(at.home, { ".config/nen/tools.json": JSON.stringify({ tools }) });

group("launch run", () => {
  test("gives the task to agy in a worktree of its own, from the change's latest commit", () => {
    const at = machine();
    write(at.fake, { commit: "" });
    const result = launch(at, ["run", "add-export", "--task", "1.1", "--tool", "agy", "--model", "gemini-4-hydrogen-low"]);
    expect(result.err).toBe("");
    expect(result.code).toBe(0);

    const worktree = taskWorktree(at);
    expect(ranIn(at, "agy")).toBe(worktree);
    expect(git(worktree, "branch", "--show-current")).toBe("add-export-task-1.1");
    expect(git(worktree, "rev-parse", "HEAD~1")).toBe(git(at.change, "rev-parse", "HEAD"));
    expect(readFileSync(join(worktree, ".env"), "utf8")).toBe("SECRET=local\n");
    expect(git(worktree, "config", "--default", "none", "--get", "branch.add-export-task-1.1.merge")).toBe("none");
    expect(sent(at, "agy")).toEqual(["-p", BRIEF, "--mode", "auto", "--add-dir", join(at.main, ".git"), "--output-format", "stream-json", "--model", "gemini-4-hydrogen-low"]);

    expect(result.out).toContain("Task 1.1, run 1, on Antigravity's CLI, gemini-4-hydrogen-low: finished after ");
    expect(result.out).toContain(`Branch add-export-task-1.1, in ${worktree}: 1 commit ahead of the change, nothing uncommitted.`);
    expect(result.out).toContain("Tokens: 24,176 input, 53,337 cache reads, 699 output.\n");
    expect(result.out).toContain("To go on with it: launch.ts send add-export --task 1.1, with the message on standard input.");
    expect(result.out).toContain(`Log: ${logOf(at, "1.1.1.ndjson")}`);
    expect(result.out.endsWith("\nIts last message:\nTask 1.1: done.\n")).toBe(true);
    expect(readFileSync(logOf(at, "1.1.1.ndjson"), "utf8")).toBe(AGY_DONE);
  });

  test("gives the task to claude with its own flags, and reports its model and cost", () => {
    const at = machine();
    const result = launch(at, ["run", "add-export", "--task", "1.1", "--tool", "claude", "--model", "sonnet", "--effort", "low"]);
    expect(result.code).toBe(0);
    expect(ranIn(at, "claude")).toBe(taskWorktree(at));
    expect(sent(at, "claude")).toEqual(["-p", BRIEF, "--permission-mode", "auto", "--output-format", "stream-json", "--verbose", "--model", "sonnet", "--effort", "low"]);
    expect(result.out).toContain("Task 1.1, run 1, on Claude Code, claude-sonnet-5-5, effort low: finished after ");
    expect(result.out).toContain("0 commits ahead of the change, nothing uncommitted.");
    expect(result.out).toContain("Tokens: 6 input, 81,614 cache reads, 42,502 cache writes, 469 output. Cost: $0.18.");
  });

  test("leaves the model and the effort to the tool when none is given, and counts what the run left uncommitted", () => {
    const at = machine();
    write(at.fake, { dirty: "" });
    const result = launch(at, ["run", "add-export", "--task", "1.1", "--tool", "agy", "--root", at.change], BRIEF, at.home);
    expect(result.code).toBe(0);
    expect(sent(at, "agy")).toEqual(["-p", BRIEF, "--mode", "auto", "--add-dir", join(at.main, ".git"), "--output-format", "stream-json"]);
    expect(result.out).toContain("on Antigravity's CLI, its own model: finished");
    expect(result.out).toContain("0 commits ahead of the change, 1 file uncommitted.");
  });
});

group("a run that doesn't finish", () => {
  test("agy's failed status stops it, with the error and what agy wrote to stderr", () => {
    const at = machine();
    write(at.fake, { "agy.out": lines(AGY_INIT, agyResult({ status: "ERROR", response: "", error: "quota exhausted" })), exit: "1", stderr: "one\ntwo\nError: no output produced\n" });
    const result = launch(at, ["run", "add-export", "--task", "1.1", "--tool", "agy"]);
    expect(result.code).toBe(1);
    expect(result.out).toContain("Task 1.1, run 1, on Antigravity's CLI, its own model: stopped after ");
    expect(result.out).toContain("Why: status ERROR: quota exhausted.\n  one\n  two\n  Error: no output produced\n");
    expect(result.out).toContain("Its last message:\n(none)");
  });

  test("an agy run that ends with no answer is stopped, not finished", () => {
    const at = machine();
    write(at.fake, { "agy.out": lines(AGY_INIT, agyResult({ response: "\n" })) });
    const result = launch(at, ["run", "add-export", "--task", "1.1", "--tool", "agy"]);
    expect(result.code).toBe(1);
    expect(result.out).toContain("Why: it gave no answer.");
  });

  test("a run that printed no result is stopped, and keeps the conversation its first event named", () => {
    const at = machine();
    write(at.fake, { "agy.out": `a warning that isn't JSON\n${lines(AGY_INIT)}`, exit: "3" });
    const result = launch(at, ["run", "add-export", "--task", "1.1", "--tool", "agy"]);
    expect(result.code).toBe(1);
    expect(result.out).toContain("Why: it ended without a result.");
    expect(result.out).toContain("To go on with it: launch.ts send add-export --task 1.1");
  });

  test("claude's error result stops it, and the tool calls nobody could approve are listed", () => {
    const at = machine();
    const denials = [
      { tool_name: "Bash", tool_input: { command: "docker compose up -d" } },
      { tool_name: "Write", tool_input: { file_path: "/etc/hosts" } },
    ];
    write(at.fake, { "claude.out": lines(CLAUDE_INIT, claudeResult({ subtype: "error_max_turns", is_error: true, result: null, terminal_reason: "max_turns", permission_denials: denials })) });
    const result = launch(at, ["run", "add-export", "--task", "1.1", "--tool", "claude"]);
    expect(result.code).toBe(1);
    expect(result.out).toContain("Why: error_max_turns, max_turns.");
    expect(result.out).toContain("Nobody could approve 2 tool calls, so they were denied:\n  Bash: docker compose up -d\n  Write: /etc/hosts\n");
  });

  test("a finished claude run still lists a denied tool call", () => {
    const at = machine();
    write(at.fake, { "claude.out": lines(CLAUDE_INIT, claudeResult({ permission_denials: [{ tool_name: "Bash", tool_input: { command: "git push" } }] })) });
    const result = launch(at, ["run", "add-export", "--task", "1.1", "--tool", "claude"]);
    expect(result.code).toBe(0);
    expect(result.out).toContain("Nobody could approve 1 tool call, so it was denied:\n  Bash: git push\n");
  });

  test("a run past its minutes is stopped, and can be gone on with", () => {
    const at = machine();
    write(at.fake, { sleep: "3" });
    const started = Date.now();
    const result = launch(at, ["run", "add-export", "--task", "1.1", "--tool", "claude", "--minutes", "0.01"]);
    expect(Date.now() - started).toBeLessThan(2500);
    expect(result.code).toBe(1);
    expect(result.out).toContain("on Claude Code, its own model: timed out after ");
    expect(result.out).toContain("Why: it was stopped after 0.01 minutes.");
    expect(result.out).toContain("To go on with it: launch.ts send add-export --task 1.1");
  });
});

group("what launch refuses", () => {
  const refused = (at: Machine, result: Result, message: string) => {
    expect(result.err).toContain(message);
    expect(result.code).toBe(2);
    expect(existsSync(taskWorktree(at))).toBe(false);
    expect(existsSync(join(at.fake, "agy.args"))).toBe(false);
  };

  test("the main checkout, since the task starts from the change", () => {
    const at = machine();
    refused(at, launch(at, ["run", "add-export", "--task", "1.1", "--tool", "agy"], BRIEF, at.main), "Run it from the change worktree, not from the main checkout");
  });

  test("a change worktree on a detached HEAD", () => {
    const at = machine();
    git(at.change, "checkout", "-q", "--detach");
    refused(at, launch(at, ["run", "add-export", "--task", "1.1", "--tool", "agy"]), "The change worktree is on a detached HEAD");
  });

  test("a tool the machine's saved choice leaves out", () => {
    const at = machine();
    saveChoice(at, ["claude"]);
    refused(at, launch(at, ["run", "add-export", "--task", "1.1", "--tool", "agy"]), "Antigravity's CLI isn't among this machine's tools, claude. To add it, run bun scripts/apply.ts --tools claude,agy");
  });

  test("a chosen tool that isn't installed", () => {
    const at = machine(["claude"]);
    saveChoice(at, ["claude", "agy"]);
    refused(at, launch(at, ["run", "add-export", "--task", "1.1", "--tool", "agy"]), "agy isn't installed, or isn't on PATH.");
  });

  test("an empty brief", () => {
    const at = machine();
    refused(at, launch(at, ["run", "add-export", "--task", "1.1", "--tool", "agy"], " \n"), "Give the task's brief on standard input.");
  });

  test("a task whose worktree or branch is already there", () => {
    const at = machine();
    git(at.main, "branch", "add-export-task-1.1", "main");
    const branch = launch(at, ["run", "add-export", "--task", "1.1", "--tool", "agy"]);
    refused(at, branch, "The branch add-export-task-1.1 already exists. To go on with that run, use send.");
    expect(branch.err).toContain(`git worktree remove ${taskWorktree(at)}, then git branch -D add-export-task-1.1`);

    expect(launch(at, ["run", "add-export", "--task", "1.2", "--tool", "agy"]).code).toBe(0);
    const again = launch(at, ["run", "add-export", "--task", "1.2", "--tool", "agy"]);
    expect(again.code).toBe(2);
    expect(again.err).toContain(`${taskWorktree(at, "1.2")} already exists.`);
  });

  test("commands it can't read", () => {
    const at = machine();
    const usage = (args: string[], message: string) => {
      const result = launch(at, args);
      expect(result.err).toContain(message);
      expect(result.err).toContain("Usage: bun launch.ts");
      expect(result.code).toBe(2);
    };
    usage([], "Give a command: run, send or report.");
    usage(["run"], "run takes one change.");
    usage(["run", "add-export", "--tool", "agy"], "run needs --task.");
    usage(["run", "add-export", "--task", "1.1"], "run needs --tool.");
    usage(["run", "add-export", "--task", "1.1", "--tool", "codex"], '"codex" isn\'t a tool the harness knows. The tools are claude and agy.');
    usage(["run", "add-export", "--task", "../1", "--tool", "agy"], '"../1" isn\'t a task\'s id.');
    usage(["run", "add export", "--task", "1.1", "--tool", "agy"], '"add export" isn\'t a change\'s name');
    usage(["run", "add-export", "--task", "1.1", "--tool", "agy", "--minutes", "0"], "--minutes takes a number above 0.");
    usage(["send", "add-export", "--task", "1.1", "--tool", "agy"], "send goes to the tool the task ran on: leave --tool out.");
    usage(["report", "add-export", "--task", "1.1"], "report takes only --root.");
    usage(["run", "add-export", "--task", "1.1", "--tool", "agy", "--force"], "Unknown option --force.");
    expect(existsSync(taskWorktree(at))).toBe(false);
  });

  test("help prints the usage and launches nothing", () => {
    const at = machine();
    const result = launch(at, ["--help"]);
    expect(result.out).toContain("Usage: bun launch.ts <run|send|report> <change> [options]");
    expect(result.code).toBe(0);
  });
});

group("launch send", () => {
  test("goes on with the task's conversation, in its worktree, on the run's model", () => {
    const at = machine();
    expect(launch(at, ["run", "add-export", "--task", "1.1", "--tool", "agy", "--model", "gemini-4-hydrogen-low"]).code).toBe(0);
    write(at.fake, { commit: "" });
    const result = launch(at, ["send", "add-export", "--task", "1.1"], "The review found a missing case.\n");
    expect(result.code).toBe(0);
    expect(ranIn(at, "agy")).toBe(taskWorktree(at));
    expect(sent(at, "agy")).toEqual([
      "-p",
      "The review found a missing case.\n",
      "--conversation",
      "conv-1",
      "--mode",
      "auto",
      "--add-dir",
      join(at.main, ".git"),
      "--output-format",
      "stream-json",
      "--model",
      "gemini-4-hydrogen-low",
    ]);
    expect(result.out).toContain("Task 1.1, run 2, on Antigravity's CLI, gemini-4-hydrogen-low: finished after ");
    expect(result.out).toContain("1 commit ahead of the change");
    expect(existsSync(logOf(at, "1.1.2.ndjson"))).toBe(true);
  });

  test("resumes claude's session, and takes another model or effort when given", () => {
    const at = machine();
    expect(launch(at, ["run", "add-export", "--task", "1.1", "--tool", "claude", "--model", "sonnet", "--effort", "low"]).code).toBe(0);
    expect(launch(at, ["send", "add-export", "--task", "1.1", "--effort", "high"], "Fix it.\n").code).toBe(0);
    expect(sent(at, "claude")).toEqual(["-p", "Fix it.\n", "--resume", "sess-1", "--permission-mode", "auto", "--output-format", "stream-json", "--verbose", "--model", "sonnet", "--effort", "high"]);
  });

  test("refuses a task with no run on record, a run that left no conversation, and a worktree that is gone", () => {
    const at = machine();
    const none = launch(at, ["send", "add-export", "--task", "1.1"], "Fix it.\n");
    expect(none.code).toBe(2);
    expect(none.err).toContain("No run of task 1.1 is on record for add-export: launch it with run.");

    write(at.fake, { "agy.out": "", exit: "1" });
    expect(launch(at, ["run", "add-export", "--task", "1.1", "--tool", "agy"]).code).toBe(1);
    const silent = launch(at, ["send", "add-export", "--task", "1.1"], "Fix it.\n");
    expect(silent.code).toBe(2);
    expect(silent.err).toContain("Task 1.1's last run left no conversation to go on with");

    rmSync(join(at.fake, "exit"));
    write(at.fake, { "agy.out": AGY_DONE });
    expect(launch(at, ["run", "add-export", "--task", "1.2", "--tool", "agy"]).code).toBe(0);
    git(at.main, "worktree", "remove", "--force", taskWorktree(at, "1.2"));
    const gone = launch(at, ["send", "add-export", "--task", "1.2"], "Fix it.\n");
    expect(gone.code).toBe(2);
    expect(gone.err).toContain(`Task 1.2's worktree, ${taskWorktree(at, "1.2")}, is gone: launch it again with run.`);
  });
});

group("launch report", () => {
  test("prints a row for each run of the change, with what each tool reported", () => {
    const at = machine();
    expect(launch(at, ["report", "add-export"]).out).toBe("No run is on record for add-export.\n");
    launch(at, ["run", "add-export", "--task", "1.1", "--tool", "agy", "--model", "gemini-4-hydrogen-low"]);
    launch(at, ["run", "add-export", "--task", "1.2", "--tool", "claude", "--model", "sonnet", "--effort", "low"]);
    write(at.fake, { "agy.out": lines(AGY_INIT), exit: "1" });
    launch(at, ["send", "add-export", "--task", "1.1"], "Fix it.\n");

    const result = launch(at, ["report", "add-export"], "", at.main);
    expect(result.code).toBe(0);
    const rows = result.out.split("\n").map((row) => row.replace(/\| \d+ s \|/, "| N s |"));
    expect(rows).toEqual([
      "Runs of add-export in a tool's command line, from each run's own result. Antigravity reports no cache writes and no cost.",
      "",
      "| Task | Run | Tool | Model | Effort | Status | Time | Input | Cache reads | Cache writes | Output | Cost |",
      "| --- | ---: | --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |",
      "| 1.1 | 1 | agy | gemini-4-hydrogen-low |  | finished | N s | 24,176 | 53,337 |  | 699 |  |",
      "| 1.2 | 1 | claude | claude-sonnet-5-5 | low | finished | N s | 6 | 81,614 | 42,502 | 469 | $0.18 |",
      "| 1.1 | 2 | agy | gemini-4-hydrogen-low |  | stopped | N s |  |  |  |  |  |",
      "",
    ]);
  });
});

group("what a run cost", () => {
  const models = (input: number, output: number, cacheRead: number, cacheWrite: number) => ({
    "claude-sonnet-5-5": { inputTokens: input, outputTokens: output, cacheReadInputTokens: cacheRead, cacheCreationInputTokens: cacheWrite },
  });

  test("a later agy run counts what it added to the conversation, not the conversation's total", () => {
    const at = machine();
    launch(at, ["run", "add-export", "--task", "1.1", "--tool", "agy"]);
    write(at.fake, { "agy.out": lines(AGY_INIT, agyResult({ usage: { input_tokens: 31053, output_tokens: 991, cache_read_tokens: 96992 }, num_turns: 2 })) });
    const result = launch(at, ["send", "add-export", "--task", "1.1"], "Fix it.\n");
    expect(result.out).toContain("Tokens: 6,877 input, 43,655 cache reads, 292 output.\n");
    expect(launch(at, ["report", "add-export"]).out).toContain("| 1.1 | 2 | agy | its own |  | finished |");
    expect(launch(at, ["report", "add-export"]).out).toMatch(/\| 1\.1 \| 2 \| .* \| 6,877 \| 43,655 \|  \| 292 \|  \|\n/);
  });

  test("a run that ended with no result leaves its spend to the run after it", () => {
    const at = machine();
    launch(at, ["run", "add-export", "--task", "1.1", "--tool", "agy"]);
    write(at.fake, { "agy.out": lines(AGY_INIT), exit: "1" });
    expect(launch(at, ["send", "add-export", "--task", "1.1"], "Fix it.\n").out).not.toContain("Tokens:");
    rmSync(join(at.fake, "exit"));
    write(at.fake, { "agy.out": lines(AGY_INIT, agyResult({ usage: { input_tokens: 31053, output_tokens: 991, cache_read_tokens: 96992 }, num_turns: 3 })) });
    expect(launch(at, ["send", "add-export", "--task", "1.1"], "Go on.\n").out).toContain("Tokens: 6,877 input, 43,655 cache reads, 292 output.\n");
  });

  test("a resumed claude run counts what it added to the session, in tokens and in cost", () => {
    const at = machine();
    write(at.fake, { "claude.out": lines(CLAUDE_INIT, claudeResult({ total_cost_usd: 0.1865, modelUsage: models(8, 458, 123728, 42371) })) });
    const first = launch(at, ["run", "add-export", "--task", "1.1", "--tool", "claude"]);
    expect(first.out).toContain("Tokens: 8 input, 123,728 cache reads, 42,371 cache writes, 458 output. Cost: $0.19.");
    write(at.fake, { "claude.out": lines(CLAUDE_INIT, claudeResult({ total_cost_usd: 0.1981, modelUsage: models(14, 660, 208584, 42660) })) });
    const second = launch(at, ["send", "add-export", "--task", "1.1"], "Fix it.\n");
    expect(second.out).toContain("Tokens: 6 input, 84,856 cache reads, 289 cache writes, 202 output. Cost: $0.01.");
  });

  test("a claude run with subagents counts every model's tokens", () => {
    const both = { ...models(8, 458, 123728, 42371), "claude-haiku-5-5": { inputTokens: 2, outputTokens: 42, cacheReadInputTokens: 272, cacheCreationInputTokens: 629 } };
    expect(claudeOutcome([claudeResult({ modelUsage: both })], 0).total.tokens).toEqual({ input: 10, output: 500, cacheRead: 124000, cacheWrite: 43000 });
    expect(claudeOutcome([claudeResult({ modelUsage: both })], 0).ranOn).toBe("claude-sonnet-5-5, claude-haiku-5-5");
  });

  test("a result with no tokens by model takes the result's own usage", () => {
    expect(claudeOutcome([claudeResult()], 0).total).toEqual({ tokens: { input: 6, output: 469, cacheRead: 81614, cacheWrite: 42502 }, costUsd: 0.1834 });
    expect(claudeOutcome([claudeResult({ total_cost_usd: undefined })], 0).total.costUsd).toBeNull();
    expect(agyOutcome([AGY_INIT, agyResult()], 0).total).toEqual({ tokens: { input: 24176, output: 699, cacheRead: 53337, cacheWrite: null }, costUsd: null });
  });

  test("a total below the run before's is taken as the run's own", () => {
    const before = { tokens: { input: 100, output: 50, cacheRead: 1000, cacheWrite: 10 }, costUsd: 0.5 };
    const total = { tokens: { input: 40, output: 80, cacheRead: 400, cacheWrite: 30 }, costUsd: 0.2 };
    expect(spentSince(total, before)).toEqual({ tokens: { input: 40, output: 30, cacheRead: 400, cacheWrite: 20 }, costUsd: 0.2 });
    expect(spentSince(total, null)).toEqual(total);
    expect(spentSince({ tokens: null, costUsd: null }, before)).toEqual({ tokens: null, costUsd: null });
  });
});

group("readEvents", () => {
  test("keeps the JSON objects of a log and skips every other line", () => {
    expect(readEvents('{"a":1}\nnot json\n[1,2]\n"text"\n\n{"b":2}')).toEqual([{ a: 1 }, { b: 2 }]);
  });
});

import { afterAll, describe as group, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import {
  checkChange,
  conflict,
  covered,
  findUntested,
  isTestPath,
  nextLaunch,
  parsePlanMeta,
  parseTasks,
  pathsOverlap,
  readPlanScenarios,
  taskScope,
  type Task,
} from "../lib/plan.ts";

const PLAN = join(import.meta.dir, "..", "lib", "plan.ts");

const made: string[] = [];
afterAll(() => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
});

function temp(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  made.push(dir);
  return dir;
}

function writeFiles(root: string, files: Record<string, string>): string {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  return root;
}

type TaskSpec = { id: string; done?: boolean; description?: string; tags: Record<string, string> };

function tdd(id: string, touches: string, after = "—", scenarios = "", extra: Record<string, string> = {}): TaskSpec {
  return { id, tags: { type: "tdd", model: "sonnet", effort: "medium", touches, after, ...(scenarios ? { scenarios } : {}), ...extra } };
}

function final(id: string, after: string): TaskSpec {
  return { id, tags: { type: "integration", touches: "—", after, verify: "scripts/check.sh passes" } };
}

function tasksMd(groups: Record<string, TaskSpec[]>): string {
  const lines = ["# Tasks", ""];
  let number = 0;
  for (const [name, specs] of Object.entries(groups)) {
    number += 1;
    lines.push(`## ${number}. ${name}`, "");
    for (const spec of specs) {
      lines.push(`- [${spec.done ? "x" : " "}] ${spec.id} ${spec.description ?? `Task ${spec.id}`}`);
      for (const [key, value] of Object.entries(spec.tags)) lines.push(`  - ${key}: ${value}`);
      lines.push("");
    }
  }
  return lines.join("\n");
}

function parsed(groups: Record<string, TaskSpec[]>): { tasks: Task[]; messages: string[] } {
  const { tasks, problems } = parseTasks(tasksMd(groups));
  return { tasks, messages: problems.map((problem) => `${problem.task ?? ""} ${problem.message}`.trim()) };
}

function one(tags: Record<string, string>): string[] {
  return parsed({ Work: [{ id: "1.1", tags }] }).messages;
}

function task(id: string, fields: Partial<Task> = {}): Task {
  return { id, description: id, done: false, line: 1, group: "", type: "tdd", model: "sonnet", effort: "medium", touches: [], resources: [], after: [], scenarios: [], ...fields };
}

group("parseTasks", () => {
  test("reads ids, descriptions, groups, done boxes and tags", () => {
    const { tasks, messages } = parsed({
      Setup: [{ id: "1.1", done: true, description: "Add the dependency", tags: { type: "integration", touches: "package.json, bun.lock", after: "—", verify: "bun install works" } }],
      Accounts: [tdd("2.1", "accounts/**, config/settings.py", "1.1", "Create an account; Superuser created from the console", { agent: "backend", resources: "local database" })],
    });
    expect(messages).toEqual([]);
    expect(tasks[0]).toMatchObject({ id: "1.1", done: true, description: "Add the dependency", group: "1. Setup", type: "integration", touches: ["package.json", "bun.lock"], after: [] });
    expect(tasks[0].model).toBeUndefined();
    expect(tasks[1]).toMatchObject({
      id: "2.1",
      done: false,
      group: "2. Accounts",
      type: "tdd",
      model: "sonnet",
      effort: "medium",
      agent: "backend",
      touches: ["accounts/**", "config/settings.py"],
      resources: ["local database"],
      after: ["1.1"],
      scenarios: ["Create an account", "Superuser created from the console"],
    });
  });

  test("takes - as well as — for none", () => {
    const { tasks, messages } = parsed({ Work: [tdd("1.1", "a.ts", "-", "Login works")] });
    expect(messages).toEqual([]);
    expect(tasks[0].after).toEqual([]);
  });

  test("normalizes touched paths", () => {
    expect(parsed({ Work: [tdd("1.1", "./src/, lib/a.ts", "—", "Login works")] }).tasks[0].touches).toEqual(["src", "lib/a.ts"]);
  });

  test("needs a known type", () => {
    expect(one({ touches: "a", after: "—" })).toContain("1.1 needs a type: tdd, test, infra, docs, integration or user.");
    expect(one({ type: "chore", touches: "a", after: "—" })[0]).toContain('has type "chore"; use tdd, test, infra, docs, integration or user.');
  });

  test("takes test tasks, run by a subagent, with scenarios and touches that are all test files", () => {
    expect(one({ type: "test", model: "sonnet", effort: "low", agent: "backend", touches: "supabase/functions/tests/**, src/a.test.ts", after: "—", scenarios: "Login works" })).toEqual([]);
    expect(one({ type: "test", touches: "src/a.test.ts", after: "—" })[0]).toContain("is a test task, so it needs scenarios");
    const outside = one({ type: "test", touches: "src/a.test.ts, src/a.ts, config.json", after: "—", scenarios: "Login works" });
    expect(outside).toEqual(['1.1 is a test task, so it touches only test files; "src/a.ts" and "config.json" aren\'t.']);
  });

  test("takes model and effort as optional suggestions on tasks a subagent runs, with known values", () => {
    expect(one({ type: "infra", touches: "a", after: "—", verify: "x" })).toEqual([]);
    expect(one({ type: "tdd", model: "haiku", touches: "a", after: "—", scenarios: "Login works" })).toEqual([]);
    expect(one({ type: "docs", model: "gpt", effort: "huge", touches: "a", after: "—", verify: "x" }).join("\n")).toMatch(/model "gpt"[\s\S]*effort "huge"/);
  });

  test("refuses model, effort and agent on tasks no subagent runs", () => {
    const messages = one({ type: "integration", model: "opus", effort: "high", agent: "x", touches: "—", after: "—", verify: "x" });
    expect(messages).toHaveLength(3);
    expect(messages.every((message) => message.includes("no subagent runs"))).toBe(true);
  });

  test("needs touches except on user tasks, and only integration tasks touch nothing", () => {
    expect(one({ type: "tdd", model: "haiku", effort: "low", after: "—", scenarios: "Login works" })[0]).toContain("needs touches");
    expect(one({ type: "tdd", model: "haiku", effort: "low", touches: "—", after: "—", scenarios: "Login works" })[0]).toContain("only an integration task");
    expect(one({ type: "user", after: "—", verify: "the key works" })).toEqual([]);
    expect(one({ type: "integration", touches: "—", after: "—", verify: "x" })).toEqual([]);
  });

  test("needs after", () => {
    expect(one({ type: "tdd", model: "haiku", effort: "low", touches: "a", scenarios: "Login works" })[0]).toContain("needs after");
  });

  test("needs scenarios on tdd tasks", () => {
    expect(one({ type: "tdd", model: "haiku", effort: "low", touches: "a", after: "—" })[0]).toContain("needs scenarios");
  });

  test("needs verify on infra, docs, integration and user tasks", () => {
    for (const type of ["infra", "docs"]) {
      expect(one({ type, model: "haiku", effort: "low", touches: "a", after: "—" })[0]).toContain("needs verify");
    }
    expect(one({ type: "integration", touches: "—", after: "—" })[0]).toContain("needs verify");
    expect(one({ type: "user", after: "—" })[0]).toContain("needs verify");
  });

  test("reports unknown and repeated tags, stray lines and checkboxes under a task", () => {
    const text = [
      "## 1. Work",
      "- [ ] 1.1 Do it",
      "  - type: tdd",
      "  - type: infra",
      "  - owner: me",
      "  some note",
      "  - [ ] a subtask",
      "  - model: haiku",
      "  - effort: low",
      "  - touches: a",
      "  - after: —",
      "  - scenarios: Login works",
    ].join("\n");
    const messages = parseTasks(text).problems.map((problem) => `${problem.line} ${problem.message}`);
    expect(messages).toEqual([
      '4 has the tag "type" twice.',
      '5 has an unknown tag "owner". Tags: type, model, effort, agent, touches, resources, after, scenarios, verify.',
      '6 has a line under it that isn\'t a tag: "some note". Write tags as "- name: value".',
      "7 has a checkbox under it: write tags as plain bullets.",
    ]);
  });

  test("reports tasks without an id and repeated ids", () => {
    const text = "- [ ] Do it\n- [ ] 1.1 A\n  - type: user\n  - after: —\n  - verify: x\n- [ ] 1.1 B\n  - type: user\n  - after: —\n  - verify: x\n";
    const messages = parseTasks(text).problems.map((problem) => problem.message);
    expect(messages[0]).toContain("needs an id");
    expect(messages[1]).toBe("uses an id another task already has.");
  });
});

group("parsePlanMeta and readPlanScenarios", () => {
  test("reads Backlog and Base headers before the first heading", () => {
    expect(parsePlanMeta("Backlog: BILL-42\nBase: integration\n\n# Export\n")).toEqual({ backlog: "BILL-42", base: "integration" });
    expect(parsePlanMeta("Base: integration\nBacklog: BILL-42\n# Export\n")).toEqual({ backlog: "BILL-42", base: "integration" });
    expect(parsePlanMeta("# Export\nBacklog: BILL-42\n")).toEqual({});
  });

  test("reads both heading and bold-bullet scenarios under ## Scenarios or ## Escenarios, skipping code fences", () => {
    const planDir = writeFiles(temp("plan-md-"), {
      "en.md": [
        "# Export",
        "## Design",
        "- **Not a scenario:** lives in Design",
        "## Scenarios",
        "- **Valid  credentials:** returns token",
        "- **Wrong password**: returns 401",
        "#### Scenario: Logout clears the session",
        "#### Invoice numbered",
        "```markdown",
        "- **Inside fence:** ignored",
        "#### Ignored heading",
        "```",
        "## Notes",
        "- **After section:** ignored",
      ].join("\n"),
      "es.md": "# Facturas\n\n## Escenarios\n\n- **Exporta CSV:** descarga filas\n",
    });
    expect([...readPlanScenarios(join(planDir, "en.md"))].sort()).toEqual([
      "Invoice numbered",
      "Logout clears the session",
      "Valid credentials",
      "Wrong password",
    ]);
    expect([...readPlanScenarios(join(planDir, "es.md"))]).toEqual(["Exporta CSV"]);
    expect(readPlanScenarios(join(planDir, "missing.md")).size).toBe(0);
  });
});

group("pathsOverlap", () => {
  const cases: [string, string, boolean][] = [
    ["src/a.ts", "src/a.ts", true],
    ["src/a.ts", "src/b.ts", false],
    ["src", "src/a.ts", true],
    ["src/a", "src/ab.ts", false],
    ["accounts/**", "accounts/models.py", true],
    ["accounts/**", "accounts", true],
    ["accounts/models/**", "accounts", true],
    ["accounts/**", "billing/models.py", false],
    ["src/*.ts", "src/a.ts", true],
    ["src/*.ts", "src/lib/a.ts", false],
    ["src/*.ts", "src/lib", true],
    ["**/*.test.ts", "README.md", false],
    ["**/*.test.ts", "src/a.test.ts", true],
    ["src/**/*.ts", "src/**/*.tsx", true],
    ["src/a/**", "src/b/**", false],
    ["src/**", "src/a/*.ts", true],
    ["src/{a,b}.ts", "src/b.ts", true],
    ["app/(app)/movimiento/[id].tsx", "app/(app)/movimiento/[id].tsx", true],
    ["app/(app)/movimiento/[id]", "app/(app)/movimiento/[id]/editar.tsx", true],
    ["app/(app)/movimiento", "app/(app)/movimiento/[id].tsx", true],
    ["app/(app)/movimiento/[id].tsx", "app/(app)/factura/[id].tsx", false],
    ["app/(app)/movimiento/[id].tsx", "app/(app)/movimiento/index.tsx", false],
    ["app/blog/[...slug].tsx", "app/blog/[...slug].tsx", true],
  ];
  for (const [a, b, expected] of cases) {
    test(`${a} and ${b}: ${expected ? "overlap" : "apart"}`, () => {
      expect(pathsOverlap(a, b)).toBe(expected);
      expect(pathsOverlap(b, a)).toBe(expected);
    });
  }
});

group("conflict", () => {
  test("finds touched paths and shared resources", () => {
    expect(conflict(task("1", { touches: ["src/**"] }), task("2", { touches: ["src/a.ts"] }))).toBe("src/** and src/a.ts overlap");
    expect(conflict(task("1", { resources: ["db"] }), task("2", { resources: ["cache", "db"] }))).toBe("both use db");
    expect(conflict(task("1", { touches: ["a"], resources: ["db"] }), task("2", { touches: ["b"], resources: ["cache"] }))).toBeNull();
  });
});

group("nextLaunch", () => {
  const ids = (tasks: Task[]) => tasks.map((item) => item.id);

  test("launches independent tasks up to the limit, in file order", () => {
    const tasks = ["1", "2", "3", "4"].map((id) => task(id, { touches: [`${id}.ts`] }));
    expect(ids(nextLaunch(tasks, new Set(), new Set(), 3).launch)).toEqual(["1", "2", "3"]);
    expect(ids(nextLaunch(tasks, new Set(), new Set(["1", "2"]), 3).launch)).toEqual(["3"]);
  });

  test("waits for what a task is after", () => {
    const tasks = [task("1", { touches: ["a"] }), task("2", { touches: ["b"], after: ["1"] })];
    expect(ids(nextLaunch(tasks, new Set(), new Set(), 3).launch)).toEqual(["1"]);
    expect(ids(nextLaunch(tasks, new Set(["1"]), new Set(), 3).launch)).toEqual(["2"]);
    expect(ids(nextLaunch([{ ...tasks[0], done: true }, tasks[1]], new Set(), new Set(), 3).launch)).toEqual(["2"]);
  });

  test("keeps tasks that conflict with running or picked ones apart", () => {
    const tasks = [task("1", { touches: ["src/**"] }), task("2", { touches: ["src/a.ts"] }), task("3", { touches: ["b"], resources: ["db"] }), task("4", { touches: ["c"], resources: ["db"] })];
    expect(ids(nextLaunch(tasks, new Set(), new Set(), 3).launch)).toEqual(["1", "3"]);
    expect(ids(nextLaunch(tasks, new Set(), new Set(["1"]), 3).launch)).toEqual(["3"]);
  });

  test("runs an integration task alone, once nothing is running", () => {
    const tasks = [task("1", { touches: ["a"] }), task("2", { type: "integration", model: undefined, effort: undefined }), task("3", { touches: ["b"] })];
    expect(nextLaunch(tasks, new Set(), new Set(["1"]), 3)).toMatchObject({ launch: [], reason: "integration task 2 waits for the running tasks to finish." });
    expect(ids(nextLaunch(tasks, new Set(["1"]), new Set(), 3).launch)).toEqual(["2"]);
    expect(nextLaunch(tasks, new Set(["1"]), new Set(["2"]), 3)).toMatchObject({ launch: [], reason: "an integration task is running, and nothing runs next to it." });
  });

  test("hands user tasks to the user without using a subagent slot", () => {
    const tasks = [task("1", { touches: ["a"] }), task("2", { type: "user", model: undefined, effort: undefined, verify: "x" }), task("3", { touches: ["b"] })];
    const next = nextLaunch(tasks, new Set(), new Set(), 2);
    expect(ids(next.launch)).toEqual(["1", "3"]);
    expect(ids(next.user)).toEqual(["2"]);
  });
});

function check(groups: Record<string, TaskSpec[]>, change: string[] = ["s"], max = 3) {
  const { tasks, problems } = parseTasks(tasksMd(groups));
  return checkChange(tasks, problems, new Set(change), max);
}

group("checkChange", () => {
  test("accepts a sound plan and lays out its waves", () => {
    const result = check(
      {
        Base: [tdd("1.1", "core/**", "—", "a")],
        Features: [tdd("2.1", "feature-a/**", "1.1", "b"), tdd("2.2", "feature-b/**", "1.1", "c", { model: "opus", effort: "xhigh" })],
        Docs: [{ id: "3.1", tags: { type: "docs", model: "haiku", effort: "low", touches: "docs/guide.md", after: "2.1, 2.2", verify: "the guide covers it" } }],
        Verification: [final("4.1", "3.1")],
      },
      ["a", "b", "c"],
    );
    expect(result.problems).toEqual([]);
    expect(result.uncovered).toEqual([]);
    expect(result.waves).toEqual([["1.1"], ["2.1", "2.2"], ["3.1"], ["4.1"]]);
    expect(result.stuck).toEqual([]);
    expect(result.suggested.map((item) => [item.id, item.flagged])).toEqual([
      ["1.1", false],
      ["2.1", false],
      ["2.2", true],
      ["3.1", false],
    ]);
  });

  test("accepts a refactor or infra plan with no scenarios", () => {
    const result = check(
      {
        Work: [{ id: "1.1", tags: { type: "infra", touches: "scripts/**", after: "—", verify: "script runs" } }, final("1.2", "1.1")],
      },
      [],
    );
    expect(result.problems).toEqual([]);
    expect(result.uncovered).toEqual([]);
  });

  test("splits a wave at the subagent limit", () => {
    const result = check({ Work: [tdd("1.1", "a", "—", "s"), tdd("1.2", "b", "—", "s"), tdd("1.3", "c", "—", "s"), final("1.4", "1.1, 1.2, 1.3")] }, ["s"], 2);
    expect(result.waves).toEqual([["1.1", "1.2"], ["1.3"], ["1.4"]]);
  });

  test("leaves done tasks out of the waves and the suggestions", () => {
    const result = check({ Work: [{ ...tdd("1.1", "a", "—", "s"), done: true }, tdd("1.2", "b", "1.1", "s"), final("1.3", "1.2")] });
    expect(result.waves).toEqual([["1.2"], ["1.3"]]);
    expect(result.suggested.map((item) => item.id)).toEqual(["1.2"]);
  });

  test("lists the suggestions a task has, and flags a suggested fable, xhigh or max", () => {
    const bare = { type: "tdd", touches: "a", after: "—", scenarios: "s" };
    const result = check({
      Work: [
        { id: "1.1", tags: bare },
        { id: "1.2", tags: { ...bare, touches: "b", model: "fable" } },
        { id: "1.3", tags: { ...bare, touches: "c", effort: "low" } },
        final("1.4", "1.1, 1.2, 1.3"),
      ],
    });
    expect(result.problems).toEqual([]);
    expect(result.suggested).toEqual([
      { id: "1.2", model: "fable", effort: undefined, flagged: true },
      { id: "1.3", model: undefined, effort: "low", flagged: false },
    ]);
  });

  test("reports unknown, self and circular dependencies", () => {
    const result = check({ Work: [tdd("1.1", "a", "1.2", "s"), tdd("1.2", "b", "1.1, 9.9", "s"), tdd("1.3", "c", "1.3", "s"), final("1.4", "1.1, 1.2, 1.3")] });
    const messages = result.problems.map((problem) => `${problem.task} ${problem.message}`);
    expect(messages).toContain("1.2 is after 9.9, which isn't a task.");
    expect(messages).toContain("1.3 is after itself.");
    expect(messages.some((message) => message.includes("dependency cycle: 1.1 → 1.2 → 1.1"))).toBe(true);
    expect(result.stuck).toEqual(["1.1", "1.2", "1.3", "1.4"]);
  });

  test("needs the last task to be the final verification, after every other task", () => {
    expect(check({ Work: [tdd("1.1", "a", "—", "s")] }).problems[0].message).toContain("must be the integration task");
    const late = check({ Work: [tdd("1.1", "a", "—", "s"), tdd("1.2", "b", "—", "s"), final("1.3", "1.1")] });
    expect(late.problems.map((problem) => problem.message)).toEqual(["is the final verification, so it must come after every task; it isn't after 1.2."]);
  });

  test("counts tasks reached through others as before the final verification", () => {
    expect(check({ Work: [tdd("1.1", "a", "—", "s"), tdd("1.2", "b", "1.1", "s"), final("1.3", "1.2")] }).problems).toEqual([]);
  });

  test("keeps the full check for the final verification", () => {
    const result = check({ Work: [{ id: "1.1", tags: { type: "infra", model: "haiku", effort: "low", touches: "a", after: "—", verify: "scripts/check.sh passes", scenarios: "s" } }, final("1.2", "1.1")] });
    expect(result.problems.map((problem) => problem.message)).toEqual(["runs scripts/check.sh, which only the final verification runs; verify only what it touches."]);
  });

  test("reports scenarios plan.md doesn't list", () => {
    const result = check({ Work: [tdd("1.1", "a", "—", "s; typo"), final("1.2", "1.1")] }, ["s"]);
    expect(result.problems.filter((problem) => problem.task === "1.1").map((problem) => problem.message)).toEqual([
      'cites "typo", which plan.md doesn\'t list under ## Scenarios. Check the scenario\'s exact name.',
    ]);
  });

  test("lists the change's scenarios no task covers", () => {
    const result = check({ Work: [tdd("1.1", "a", "—", "s"), final("1.2", "1.1")] }, ["s", "missing", "first"]);
    expect(result.uncovered).toEqual(["first", "missing"]);
  });

  test("needs at least one task", () => {
    expect(check({}).problems.map((problem) => problem.message)).toEqual(["tasks.md has no tasks."]);
  });
});

function git(root: string, ...args: string[]): void {
  const result = spawnSync("git", ["-C", root, ...args], { encoding: "utf8" });
  if (result.status !== 0) throw new Error(`git ${args.join(" ")}: ${result.stderr}`);
}

group("isTestPath", () => {
  const cases: [string, boolean][] = [
    ["src/a.test.ts", true],
    ["src/a.spec.tsx", true],
    ["pkg/a_test.go", true],
    ["tests/test_login.py", true],
    ["test_login.py", true],
    ["spec/models/user_spec.rb", true],
    ["app/__tests__/tema/sin-colores-a-mano-test.ts", true],
    ["src/test/java/LoginTest.java", true],
    ["supabase/tests/rls.sql", true],
    ["src/latest.ts", false],
    ["src/contest/rules.ts", false],
    ["docs/testing.md", false],
    ["src/login.ts", false],
  ];
  for (const [path, expected] of cases) {
    test(`${path}: ${expected ? "a test" : "not a test"}`, () => expect(isTestPath(path)).toBe(expected));
  }
});

group("findUntested", () => {
  function project(files: Record<string, string>, untracked: Record<string, string> = {}): string {
    const root = writeFiles(temp("plan-repo-"), files);
    git(root, "init", "-q");
    git(root, "add", ".");
    return writeFiles(root, untracked);
  }

  const tasks = [
    task("1.1", { scenarios: ["Valid credentials", "Wrong password"] }),
    task("1.2", { scenarios: ["Locked account"] }),
    task("1.3", { type: "infra", scenarios: ["Image builds"] }),
  ];

  test("finds scenarios named in test files, tracked or not, ignoring case", () => {
    const root = project({ "src/auth.test.ts": 'test("valid CREDENTIALS log in", () => {});' }, { "src/lock.test.ts": 'test("Locked account", () => {});' });
    expect(findUntested(root, tasks)).toEqual({ files: 2, untested: [{ task: "1.1", scenario: "Wrong password" }] });
  });

  test("ignores .nen/, source files and ignored files", () => {
    const root = project(
      {
        ".nen/changes/x/tests/a.test.ts": "Wrong password",
        "src/auth.ts": "Wrong password",
        ".gitignore": "build/\n",
        "src/auth.test.ts": "Valid credentials Locked account",
      },
      { "build/b.test.ts": "Wrong password" },
    );
    expect(findUntested(root, tasks).untested).toEqual([{ task: "1.1", scenario: "Wrong password" }]);
  });

  test("checks only the tasks asked for, and not infra tasks", () => {
    const root = project({ "src/x.test.ts": "" });
    expect(findUntested(root, tasks, ["1.2", "1.3"]).untested).toEqual([{ task: "1.2", scenario: "Locked account" }]);
  });

  test("checks test tasks like tdd tasks", () => {
    const root = project({ "tests/mcp.test.ts": 'test("Lists receipts", () => {});' });
    const tested = [task("2.1", { type: "test", scenarios: ["Lists receipts", "Reads a receipt"] })];
    expect(findUntested(root, tested).untested).toEqual([{ task: "2.1", scenario: "Reads a receipt" }]);
  });
});

group("covered", () => {
  const cases: [string, string[], boolean][] = [
    ["src/a.ts", ["src/a.ts"], true],
    ["src/a.ts", ["src"], true],
    ["src/a.ts", ["src/**"], true],
    ["src/lib/a.ts", ["src/*.ts"], false],
    ["src/ab.ts", ["src/a"], false],
    ["docs/x.md", ["src/**", "docs/*.md"], true],
    ["README.md", [], false],
    ["app/(app)/movimiento/[id].tsx", ["app/(app)/movimiento/[id].tsx"], true],
    ["app/blog/[...slug].tsx", ["app/blog/[...slug].tsx"], true],
    ["app/(app)/movimiento/[id]/editar.tsx", ["app/(app)/movimiento/[id]"], true],
    ["app/(app)/_layout.tsx", ["app/(app)/_layout.tsx"], true],
    ["app/(app)/movimiento/[id].tsx", ["app/**"], true],
    ["app/(app)/factura/[id].tsx", ["app/(app)/movimiento/[id].tsx"], false],
  ];
  for (const [file, touches, expected] of cases) {
    test(`${file} in [${touches.join(", ")}]: ${expected}`, () => expect(covered(file, touches)).toBe(expected));
  }
});

group("taskScope", () => {
  function changeWithTask(commits: [string, Record<string, string>][]): string {
    const root = writeFiles(temp("plan-scope-"), { "src/base.ts": "base\n" });
    git(root, "init", "-q", "-b", "change");
    git(root, "-c", "user.email=t@example.invalid", "-c", "user.name=t", "add", ".");
    git(root, "-c", "user.email=t@example.invalid", "-c", "user.name=t", "commit", "-qm", "base");
    git(root, "checkout", "-q", "-b", "task");
    for (const [subject, files] of commits) {
      writeFiles(root, files);
      git(root, "add", ".");
      git(root, "-c", "user.email=t@example.invalid", "-c", "user.name=t", "commit", "-qm", subject);
    }
    git(root, "checkout", "-q", "change");
    return root;
  }

  test("passes a tdd task whose test commit comes first and that stays inside its touches", () => {
    const root = changeWithTask([
      ["test(demo): cover login", { "src/login.test.ts": "t" }],
      ["feat(demo): log in", { "src/login.ts": "f" }],
    ]);
    const scope = taskScope(root, task("1.1", { touches: ["src/login*.ts"] }), "task");
    expect(scope.files).toEqual(["src/login.test.ts", "src/login.ts"]);
    expect(scope.outside).toEqual([]);
    expect(scope.commits.map((commit) => commit.subject)).toEqual(["test(demo): cover login", "feat(demo): log in"]);
    expect(scope.testsFirst).toBe(true);
    expect(scope.testCommit).toBe(scope.commits[0].hash);
  });

  test("lists files outside the touches and a tdd task without its test commit first", () => {
    const root = changeWithTask([["feat(demo): log in", { "src/login.ts": "f", "package.json": "{}" }]]);
    const scope = taskScope(root, task("1.1", { touches: ["src/**"] }), "task");
    expect(scope.outside).toEqual(["package.json"]);
    expect(scope.testsFirst).toBe(false);
    expect(scope.testCommit).toBeNull();
  });

  test("doesn't ask other task types for a test commit", () => {
    const root = changeWithTask([["chore(demo): config", { "config.json": "{}" }]]);
    expect(taskScope(root, task("1.1", { type: "infra", touches: ["config.json"] }), "task")).toMatchObject({ outside: [], testsFirst: null });
  });

  test("doesn't ask a test task for a test commit before code it doesn't write", () => {
    const root = changeWithTask([["test(demo): cover the receipts across the MCP", { "tests/mcp.test.ts": "t" }]]);
    expect(taskScope(root, task("1.1", { type: "test", touches: ["tests/**"] }), "task")).toMatchObject({ outside: [], testsFirst: null });
  });
});

group("plan.ts command", () => {
  function change(groups: Record<string, TaskSpec[]>, plan = "# Demo\n\n## Scenarios\n\n- **s:** works\n"): string {
    const root = writeFiles(temp("plan-cli-"), {
      ".nen/changes/demo/tasks.md": tasksMd(groups),
      ".nen/changes/demo/plan.md": plan,
    });
    git(root, "init", "-q");
    return root;
  }

  function run(root: string, ...args: string[]) {
    return spawnSync("bun", [PLAN, ...args, "--root", root], { encoding: "utf8" });
  }

  const sound = { Work: [tdd("1.1", "a", "—", "s"), tdd("1.2", "b", "—", "s"), final("1.3", "1.1, 1.2")] };

  test("check passes a sound plan and prints its waves", () => {
    const result = run(change(sound), "check", "demo");
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("1.1 [tdd suggests sonnet/medium] Task 1.1");
    expect(result.stdout).toContain("The plan is ready for approval.");
  });

  test("check prints a task without suggestions by its type, and the suggestions that need the owner's OK", () => {
    const bare = { type: "tdd", touches: "a", after: "—", scenarios: "s" };
    const result = run(change({ Work: [{ id: "1.1", tags: bare }, { id: "1.2", tags: { ...bare, touches: "b", effort: "xhigh" } }, final("1.3", "1.1, 1.2")] }), "check", "demo");
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("1.1 [tdd] Task 1.1");
    expect(result.stdout).toContain("1.2 [tdd suggests —/xhigh] Task 1.2");
    expect(result.stdout).toContain("Suggested above the usual: the orchestrator launches these only with the owner's OK.\n  1.2: —/xhigh");
  });

  test("check fails with the problems and the uncovered scenarios", () => {
    const result = run(change({ Work: [tdd("1.1", "a", "—", "other")] }, "# Demo\n\n## Scenarios\n\n- **s:** a\n- **other:** b\n- **third:** c\n"), "check", "demo");
    expect(result.status).toBe(1);
    expect(result.stdout).toContain("must be the integration task");
    expect(result.stdout).toContain("Scenarios no task covers:\n  s\n  third");
  });

  test("check --json gives the tasks, waves and suggestions", () => {
    const result = run(change(sound), "check", "demo", "--json", "--max", "1");
    const output = JSON.parse(result.stdout);
    expect(output.ok).toBe(true);
    expect(output.waves).toEqual([["1.1"], ["1.2"], ["1.3"]]);
    expect(output.tasks).toHaveLength(3);
  });

  test("ready lists what can start next to the running tasks", () => {
    const root = change(sound);
    expect(run(root, "ready", "demo").stdout).toBe("Launch: 1.1 [tdd suggests sonnet/medium] Task 1.1\nLaunch: 1.2 [tdd suggests sonnet/medium] Task 1.2\n");
    const output = JSON.parse(run(root, "ready", "demo", "--running", "1.1", "--json").stdout);
    expect(output.launch.map((item: Task) => item.id)).toEqual(["1.2"]);
    expect(output.allDone).toBe(false);
  });

  test("ready refuses a plan with problems", () => {
    const result = run(change({ Work: [tdd("1.1", "a", "—", "s")] }), "ready", "demo");
    expect(result.status).toBe(1);
    expect(result.stdout).toContain("run check");
  });

  test("ready rejects an unknown running task", () => {
    expect(run(change(sound), "ready", "demo", "--running", "7.7").status).toBe(2);
  });

  test("untested exits 1 until a test names each scenario", () => {
    const root = change(sound);
    expect(run(root, "untested", "demo", "--task", "1.1").status).toBe(1);
    writeFiles(root, { "tests/c.test.ts": 'test("s", () => {});' });
    expect(run(root, "untested", "demo", "--task", "1.1").status).toBe(0);
  });

  test("scope checks a task branch from the change's worktree", () => {
    const root = change(sound);
    git(root, "-c", "user.email=t@example.invalid", "-c", "user.name=t", "add", ".");
    git(root, "-c", "user.email=t@example.invalid", "-c", "user.name=t", "commit", "-qm", "plan");
    git(root, "checkout", "-q", "-b", "task-1.1");
    writeFiles(root, { "a": "x", "b": "y" });
    git(root, "add", "a", "b");
    git(root, "-c", "user.email=t@example.invalid", "-c", "user.name=t", "commit", "-qm", "test(demo): a");
    git(root, "checkout", "-q", "-");
    const result = run(root, "scope", "demo", "--task", "1.1", "--branch", "task-1.1");
    expect(result.status).toBe(1);
    expect(result.stdout).toContain("Changed outside its touches:\n  b");
    const output = JSON.parse(run(root, "scope", "demo", "--task", "1.1", "--branch", "task-1.1", "--json").stdout);
    expect(output).toMatchObject({ ok: false, outside: ["b"], testsFirst: true });
    expect(run(root, "scope", "demo", "--task", "1.1").status).toBe(2);
    expect(run(root, "scope", "demo", "--task", "1.1", "--branch", "missing").status).toBe(2);
  });

  test("usage errors exit 2 and a missing change exits 1", () => {
    const root = change(sound);
    expect(run(root, "plan", "demo").status).toBe(2);
    expect(run(root, "check").status).toBe(2);
    expect(run(root, "check", "demo", "--max", "0").status).toBe(2);
    expect(run(root, "check", "missing").status).toBe(1);
  });
});

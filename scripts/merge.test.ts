import { afterAll, describe as group, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { backlogId, markTasks } from "../skills/orchestrate/merge.ts";

const MERGE = join(import.meta.dir, "..", "skills", "orchestrate", "merge.ts");
const CHANGE = "change/demo";

const made: string[] = [];
afterAll(() => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
});

function temp(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  made.push(dir);
  return dir;
}

function writeFiles(root: string, files: Record<string, string>): void {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
}

function git(root: string, ...args: string[]): string {
  const result = spawnSync("git", ["-C", root, ...args], { encoding: "utf8" });
  if (result.status !== 0) throw new Error(`git ${args.join(" ")}: ${result.stderr}`);
  return result.stdout.trim();
}

const TASKS = `# Tasks

## 1. Work

- [ ] 1.1 Make a
  - type: tdd
  - touches: src/a*
  - after: —
  - scenarios: a

- [ ] 1.2 Make b
  - type: tdd
  - touches: src/b*
  - after: —
  - scenarios: b

- [ ] 1.3 Test a and b together
  - type: test
  - touches: tests/**
  - after: 1.1, 1.2
  - scenarios: a

- [ ] 1.4 Document a
  - type: docs
  - touches: docs/**
  - after: 1.1
  - verify: docs/a.md exists

- [ ] 1.5 Final verification
  - type: integration
  - touches: —
  - after: 1.3, 1.4
  - verify: scripts/check.sh passes
`;

const RED_TEST = 'grep -q done src/a.ts 2>/dev/null || { echo "FAIL: a is not done"; exit 1; }\necho "1 pass"\n';

type Fixture = { root: string; dir: string; logs: string };

function change(backlog = true): Fixture {
  const dir = temp("merge-");
  const root = join(dir, "change");
  mkdirSync(root);
  writeFiles(root, {
    "README.md": "base\n",
    ".nen/changes/demo/plan.md": `${backlog ? "Backlog: NEN-7\n" : ""}# Demo\n`,
    ".nen/changes/demo/tasks.md": TASKS,
  });
  git(root, "init", "-q", "-b", CHANGE);
  git(root, "config", "user.email", "t@example.invalid");
  git(root, "config", "user.name", "t");
  git(root, "add", ".");
  git(root, "commit", "-qm", "docs(demo): plan the change");
  const logs = join(dir, "tmp");
  mkdirSync(logs);
  return { root, dir, logs };
}

function taskBranch(fixture: Fixture, branch: string, commits: [string, Record<string, string>][]): string {
  const path = join(fixture.dir, branch);
  git(fixture.root, "worktree", "add", "-q", "-b", branch, path, CHANGE);
  for (const [subject, files] of commits) {
    writeFiles(path, files);
    git(path, "add", ".");
    git(path, "commit", "-qm", subject);
  }
  return path;
}

const TDD_A: [string, Record<string, string>][] = [
  ["test(demo): cover a", { "src/a.test.sh": RED_TEST }],
  ["feat(demo): make a", { "src/a.ts": "done\n" }],
];

function run(fixture: Fixture, ...args: string[]) {
  const result = spawnSync("bun", [MERGE, ...args, "--root", fixture.root], { encoding: "utf8", env: { ...process.env, TMPDIR: fixture.logs } });
  return { status: result.status, out: result.stdout + result.stderr };
}

function head(fixture: Fixture): string {
  return git(fixture.root, "rev-parse", "HEAD");
}

function branch(fixture: Fixture): string {
  return git(fixture.root, "symbolic-ref", "--short", "HEAD");
}

function branchExists(fixture: Fixture, name: string): boolean {
  return spawnSync("git", ["-C", fixture.root, "rev-parse", "--verify", "-q", `refs/heads/${name}`]).status === 0;
}

group("markTasks", () => {
  test("marks only the tasks named, and reports the ones already done or missing", () => {
    const text = "- [ ] 1.1 One\n  - type: tdd\n- [x] 1.2 Two\n- [ ] 1.10 Ten\n";
    const result = markTasks(text, ["1.1", "1.2", "1.3"]);
    expect(result.text).toBe("- [x] 1.1 One\n  - type: tdd\n- [x] 1.2 Two\n- [ ] 1.10 Ten\n");
    expect(result.marked).toEqual(["1.1"]);
    expect(result.already).toEqual(["1.2"]);
    expect(result.missing).toEqual(["1.3"]);
  });
});

group("backlogId", () => {
  test("reads the ID from the plan's header, and nothing from elsewhere", () => {
    expect(backlogId("Backlog: NEN-7\n# Demo\n")).toBe("NEN-7");
    expect(backlogId("Base: integration\nBacklog: NEN-7\n# Demo\n")).toBe("NEN-7");
    expect(backlogId("# Demo\n\nBacklog: NEN-7\n")).toBeNull();
  });
});

group("prove", () => {
  test("runs the tests at the test commit, where they fail, and goes back to the change branch", () => {
    const fixture = change();
    taskBranch(fixture, "task-a", TDD_A);
    const before = head(fixture);
    const result = run(fixture, "prove", "demo", "--task", "1.1", "--branch", "task-a", "--test", "sh src/a.test.sh");
    expect(result.status).toBe(0);
    expect(result.out).toContain("test(demo): cover a");
    expect(result.out).toContain("FAIL: a is not done");
    expect(branch(fixture)).toBe(CHANGE);
    expect(head(fixture)).toBe(before);
  });

  test("stops when the tests pass at the test commit", () => {
    const fixture = change();
    taskBranch(fixture, "task-a", [
      ["test(demo): cover a", { "src/a.test.sh": 'echo "1 pass"\n' }],
      ["feat(demo): make a", { "src/a.ts": "done\n" }],
    ]);
    const result = run(fixture, "prove", "demo", "--task", "1.1", "--branch", "task-a", "--test", "sh src/a.test.sh");
    expect(result.status).toBe(1);
    expect(result.out).toContain("pass at the test commit");
    expect(branch(fixture)).toBe(CHANGE);
  });

  test("runs nothing when the branch changed files outside its touches", () => {
    const fixture = change();
    taskBranch(fixture, "task-a", [...TDD_A, ["chore(demo): bump", { "package.json": "{}" }]]);
    const marker = join(fixture.dir, "ran");
    const result = run(fixture, "prove", "demo", "--task", "1.1", "--branch", "task-a", "--test", `touch ${marker}`);
    expect(result.status).toBe(1);
    expect(result.out).toContain("package.json");
    expect(existsSync(marker)).toBe(false);
  });

  test("runs nothing when a tdd task's first commit isn't its test commit", () => {
    const fixture = change();
    taskBranch(fixture, "task-a", [["feat(demo): make a", { "src/a.ts": "done\n", "src/a.test.sh": RED_TEST }]]);
    const marker = join(fixture.dir, "ran");
    const result = run(fixture, "prove", "demo", "--task", "1.1", "--branch", "task-a", "--test", `touch ${marker}`);
    expect(result.status).toBe(1);
    expect(result.out).toContain("isn't a test commit");
    expect(existsSync(marker)).toBe(false);
  });

  test("leaves the change worktree alone when it has uncommitted changes", () => {
    const fixture = change();
    taskBranch(fixture, "task-a", TDD_A);
    writeFileSync(join(fixture.root, "README.md"), "edited\n");
    const result = run(fixture, "prove", "demo", "--task", "1.1", "--branch", "task-a", "--test", "sh src/a.test.sh");
    expect(result.status).toBe(1);
    expect(result.out).toContain("uncommitted");
    expect(branch(fixture)).toBe(CHANGE);
    expect(readFileSync(join(fixture.root, "README.md"), "utf8")).toBe("edited\n");
  });

  test("goes back to the change branch when the test command can't run", () => {
    const fixture = change();
    taskBranch(fixture, "task-a", TDD_A);
    const result = run(fixture, "prove", "demo", "--task", "1.1", "--branch", "task-a", "--test", "no-such-command-here");
    expect(result.status).toBe(0);
    expect(result.out).toContain("not found");
    expect(branch(fixture)).toBe(CHANGE);
  });

  test("with --commit, proves a later test commit, such as a review fix's", () => {
    const fixture = change();
    const path = taskBranch(fixture, "task-a", [
      ...TDD_A,
      ["test(demo): cover a's edge", { "src/a-edge.test.sh": 'grep -q edge src/a.ts || { echo "FAIL: no edge"; exit 1; }\n' }],
      ["fix(demo): handle a's edge", { "src/a.ts": "done edge\n" }],
    ]);
    const edge = git(path, "rev-parse", "HEAD~1");
    const result = run(fixture, "prove", "demo", "--task", "1.1", "--branch", "task-a", "--test", "sh src/a-edge.test.sh", "--commit", edge);
    expect(result.status).toBe(0);
    expect(result.out).toContain("FAIL: no edge");
    expect(branch(fixture)).toBe(CHANGE);
  });

  test("refuses a --commit that isn't on the task's branch", () => {
    const fixture = change();
    taskBranch(fixture, "task-a", TDD_A);
    const result = run(fixture, "prove", "demo", "--task", "1.1", "--branch", "task-a", "--test", "true", "--commit", head(fixture));
    expect(result.status).toBe(2);
  });

  test("refuses a task with no red to prove", () => {
    const fixture = change();
    taskBranch(fixture, "task-t", [["test(demo): cover a and b", { "tests/ab.test.sh": "true\n" }]]);
    const result = run(fixture, "prove", "demo", "--task", "1.3", "--branch", "task-t", "--test", "sh tests/ab.test.sh");
    expect(result.status).toBe(2);
    expect(result.out).toContain("no red to prove");
  });

  test("keeps the whole run in a log and prints its path and the last 40 lines", () => {
    const fixture = change();
    taskBranch(fixture, "task-a", [
      ["test(demo): cover a", { "src/a.test.sh": 'for i in $(seq 1 100); do echo "line $i"; done\nexit 1\n' }],
      ["feat(demo): make a", { "src/a.ts": "done\n" }],
    ]);
    const result = run(fixture, "prove", "demo", "--task", "1.1", "--branch", "task-a", "--test", "sh src/a.test.sh");
    expect(result.status).toBe(0);
    expect(result.out).toContain("line 61\n");
    expect(result.out).toContain("line 100");
    expect(result.out).not.toContain("line 60\n");
    const log = result.out.match(/(\/\S+\.log)/)?.[1];
    expect(log?.startsWith(fixture.logs)).toBe(true);
    expect(readFileSync(log!, "utf8")).toContain("line 1\n");
  });
});

group("merge", () => {
  test("merges the task with --no-ff and its footers, then runs its tests", () => {
    const fixture = change();
    taskBranch(fixture, "task-a", TDD_A);
    const before = head(fixture);
    const result = run(fixture, "merge", "demo", "--task", "1.1", "--branch", "task-a", "--test", "sh src/a.test.sh");
    expect(result.status).toBe(0);
    expect(result.out).toContain("1 pass");
    expect(git(fixture.root, "log", "-1", "--format=%B")).toBe("chore(demo): merge task 1.1\n\nTask: 1.1\nRefs: NEN-7");
    expect(git(fixture.root, "log", "-1", "--format=%P").split(" ")).toEqual([before, git(fixture.root, "rev-parse", "task-a")]);
    expect(branch(fixture)).toBe(CHANGE);
  });

  test("leaves Refs out when the proposal has no Backlog line", () => {
    const fixture = change(false);
    taskBranch(fixture, "task-a", TDD_A);
    expect(run(fixture, "merge", "demo", "--task", "1.1", "--branch", "task-a", "--test", "sh src/a.test.sh").status).toBe(0);
    expect(git(fixture.root, "log", "-1", "--format=%B")).toBe("chore(demo): merge task 1.1\n\nTask: 1.1");
  });

  test("aborts on a conflict, and lists the files", () => {
    const fixture = change();
    taskBranch(fixture, "task-a", TDD_A);
    writeFiles(fixture.root, { "src/a.ts": "other\n" });
    git(fixture.root, "add", ".");
    git(fixture.root, "commit", "-qm", "feat(demo): another a");
    const before = head(fixture);
    const result = run(fixture, "merge", "demo", "--task", "1.1", "--branch", "task-a", "--test", "sh src/a.test.sh");
    expect(result.status).toBe(1);
    expect(result.out).toContain("src/a.ts");
    expect(result.out).toContain("aborted");
    expect(head(fixture)).toBe(before);
    expect(git(fixture.root, "status", "--porcelain", "--untracked-files=no")).toBe("");
  });

  test("keeps the merge and stops when the task's tests fail after it", () => {
    const fixture = change();
    taskBranch(fixture, "task-a", TDD_A);
    const result = run(fixture, "merge", "demo", "--task", "1.1", "--branch", "task-a", "--test", 'echo "FAIL: broken after the merge"; exit 1');
    expect(result.status).toBe(1);
    expect(result.out).toContain("FAIL: broken after the merge");
    expect(git(fixture.root, "log", "-1", "--format=%s")).toBe("chore(demo): merge task 1.1");
  });

  test("merges nothing when the branch changed files outside its touches", () => {
    const fixture = change();
    taskBranch(fixture, "task-a", [...TDD_A, ["chore(demo): bump", { "package.json": "{}" }]]);
    const before = head(fixture);
    const result = run(fixture, "merge", "demo", "--task", "1.1", "--branch", "task-a", "--test", "sh src/a.test.sh");
    expect(result.status).toBe(1);
    expect(result.out).toContain("package.json");
    expect(head(fixture)).toBe(before);
  });

  test("needs a test command for a tdd or test task, and merges a docs task without one", () => {
    const fixture = change();
    taskBranch(fixture, "task-a", TDD_A);
    taskBranch(fixture, "task-d", [["docs(demo): document a", { "docs/a.md": "a\n" }]]);
    expect(run(fixture, "merge", "demo", "--task", "1.1", "--branch", "task-a").status).toBe(2);
    const docs = run(fixture, "merge", "demo", "--task", "1.4", "--branch", "task-d");
    expect(docs.status).toBe(0);
    expect(docs.out).toContain("No test command");
    expect(git(fixture.root, "log", "-1", "--format=%s")).toBe("chore(demo): merge task 1.4");
  });
});

group("done", () => {
  function merged(fixture: Fixture, name: string, id: string, commits: [string, Record<string, string>][]): string {
    const path = taskBranch(fixture, name, commits);
    git(fixture.root, "merge", "-q", "--no-ff", name, "-m", `chore(demo): merge task ${id}`);
    return path;
  }

  test("marks the tasks, commits tasks.md alone, and removes their worktrees and branches", () => {
    const fixture = change();
    const a = merged(fixture, "task-a", "1.1", TDD_A);
    const b = merged(fixture, "task-b", "1.2", [
      ["test(demo): cover b", { "src/b.test.sh": "true\n" }],
      ["feat(demo): make b", { "src/b.ts": "b\n" }],
    ]);
    writeFileSync(join(fixture.root, "README.md"), "staged\n");
    git(fixture.root, "add", "README.md");
    const result = run(fixture, "done", "demo", "--task", "1.1,1.2", "--branch", "task-a,task-b");
    expect(result.status).toBe(0);
    const tasks = readFileSync(join(fixture.root, ".nen/changes/demo/tasks.md"), "utf8");
    expect(tasks).toContain("- [x] 1.1 Make a");
    expect(tasks).toContain("- [x] 1.2 Make b");
    expect(tasks).toContain("- [ ] 1.3 Test a and b together");
    expect(git(fixture.root, "log", "-1", "--format=%B")).toBe("chore(demo): mark tasks 1.1, 1.2 done\n\nTask: 1.1\nTask: 1.2\nRefs: NEN-7");
    expect(git(fixture.root, "show", "--name-only", "--format=", "HEAD")).toBe(".nen/changes/demo/tasks.md");
    expect(git(fixture.root, "diff", "--cached", "--name-only")).toBe("README.md");
    expect(existsSync(a)).toBe(false);
    expect(existsSync(b)).toBe(false);
    expect(branchExists(fixture, "task-a")).toBe(false);
    expect(branchExists(fixture, "task-b")).toBe(false);
  });

  test("names one task in the subject", () => {
    const fixture = change(false);
    merged(fixture, "task-a", "1.1", TDD_A);
    expect(run(fixture, "done", "demo", "--task", "1.1", "--branch", "task-a").status).toBe(0);
    expect(git(fixture.root, "log", "-1", "--format=%B")).toBe("chore(demo): mark task 1.1 done\n\nTask: 1.1");
  });

  test("stops without forcing when a task's worktree has changes", () => {
    const fixture = change();
    const a = merged(fixture, "task-a", "1.1", TDD_A);
    writeFileSync(join(a, "notes.txt"), "work the report didn't mention\n");
    const result = run(fixture, "done", "demo", "--task", "1.1", "--branch", "task-a");
    expect(result.status).toBe(1);
    expect(result.out).toContain(a);
    expect(existsSync(join(a, "notes.txt"))).toBe(true);
    expect(branchExists(fixture, "task-a")).toBe(true);
    expect(readFileSync(join(fixture.root, ".nen/changes/demo/tasks.md"), "utf8")).toContain("- [x] 1.1 Make a");
  });

  test("keeps the worktree and branch of a task that isn't merged", () => {
    const fixture = change();
    const a = taskBranch(fixture, "task-a", TDD_A);
    const result = run(fixture, "done", "demo", "--task", "1.1", "--branch", "task-a");
    expect(result.status).toBe(1);
    expect(result.out).toContain("isn't merged");
    expect(existsSync(a)).toBe(true);
    expect(branchExists(fixture, "task-a")).toBe(true);
  });

  test("refuses an unknown task and changes nothing", () => {
    const fixture = change();
    const before = head(fixture);
    const result = run(fixture, "done", "demo", "--task", "9.9");
    expect(result.status).toBe(2);
    expect(head(fixture)).toBe(before);
    expect(readFileSync(join(fixture.root, ".nen/changes/demo/tasks.md"), "utf8")).toBe(TASKS);
  });

  test("makes no commit when every task named is already marked", () => {
    const fixture = change();
    merged(fixture, "task-a", "1.1", TDD_A);
    expect(run(fixture, "done", "demo", "--task", "1.1").status).toBe(0);
    const before = head(fixture);
    const result = run(fixture, "done", "demo", "--task", "1.1", "--branch", "task-a");
    expect(result.status).toBe(0);
    expect(result.out).toContain("already");
    expect(head(fixture)).toBe(before);
    expect(branchExists(fixture, "task-a")).toBe(false);
  });
});

group("merge.ts command", () => {
  test("refuses an unknown command, a missing task and a missing branch", () => {
    const fixture = change();
    expect(run(fixture, "land", "demo").status).toBe(2);
    expect(run(fixture, "merge", "demo", "--branch", "x").status).toBe(2);
    expect(run(fixture, "prove", "demo", "--task", "1.1", "--test", "true").status).toBe(2);
  });

  test("prints its usage with --help", () => {
    const fixture = change();
    const result = run(fixture, "--help");
    expect(result.status).toBe(0);
    expect(result.out).toContain("prove");
    expect(result.out).toContain("done");
  });
});

import { afterAll, describe as group, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const WORKTREE = join(import.meta.dir, "..", "skills", "orchestrate", "worktree.ts");
const IDENTITY = ["-c", "user.email=t@example.invalid", "-c", "user.name=t"];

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

type Repo = { origin: string; main: string };

function repo(): Repo {
  const dir = temp("worktree-");
  const origin = join(dir, "origin.git");
  const main = join(dir, "project");
  git(dir, "init", "-q", "--bare", "-b", "main", origin);
  git(dir, "clone", "-q", origin, main);
  commit(main, { ".gitignore": ".env\nconfig/*.local.json\nnode_modules/\n", ".worktreeinclude": ".env\nconfig/*.local.json\nnotes.txt\n", "app.ts": "export {};\n" }, "base");
  git(main, "push", "-q", "-u", "origin", "main");
  git(main, "switch", "-q", "-c", "integration");
  commit(main, { "integration.ts": "export {};\n" }, "integration work");
  git(main, "push", "-q", "-u", "origin", "integration");
  git(main, "switch", "-q", "main");
  git(main, "remote", "set-head", "origin", "main");
  write(main, { ".env": "SECRET=local\n", "config/app.local.json": "{}\n", "node_modules/dep/index.js": "x\n", "notes.txt": "not ignored\n" });
  return { origin, main };
}

function run(cwd: string, ...args: string[]) {
  return spawnSync("bun", [WORKTREE, ...args], { cwd, encoding: "utf8" });
}

group("worktree.ts add", () => {
  test("adds the worktree under the main checkout's .claude/worktrees, from origin's base, without tracking it", () => {
    const { main } = repo();
    const result = run(main, "add", "demo", "--branch", "change/demo", "--base", "integration", "--json");
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
    const path = join(main, ".claude", "worktrees", "demo");
    expect(JSON.parse(result.stdout)).toMatchObject({ path, branch: "change/demo", base: "integration" });
    expect(git(path, "branch", "--show-current")).toBe("change/demo");
    expect(git(path, "rev-parse", "HEAD")).toBe(git(main, "rev-parse", "origin/integration"));
    expect(existsSync(join(path, "integration.ts"))).toBe(true);
    expect(spawnSync("git", ["rev-parse", "--abbrev-ref", "change/demo@{upstream}"], { cwd: path }).status).not.toBe(0);
  });

  test("puts the worktree under the main checkout even when it runs from inside another worktree", () => {
    const { main } = repo();
    expect(run(main, "add", "first", "--branch", "change/first", "--base", "main").status).toBe(0);
    const inside = join(main, ".claude", "worktrees", "first");
    const result = run(inside, "add", "second", "--branch", "change/second", "--base", "main", "--json");
    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({ path: join(main, ".claude", "worktrees", "second"), copied: [".env", "config/app.local.json"] });
    expect(existsSync(join(inside, ".claude", "worktrees", "second"))).toBe(false);
  });

  test("copies from the main checkout only the ignored files .worktreeinclude lists", () => {
    const { main } = repo();
    const result = run(main, "add", "demo", "--branch", "change/demo", "--base", "main", "--json");
    const path = join(main, ".claude", "worktrees", "demo");
    expect(JSON.parse(result.stdout).copied).toEqual([".env", "config/app.local.json"]);
    expect(readFileSync(join(path, ".env"), "utf8")).toBe("SECRET=local\n");
    expect(existsSync(join(path, "config", "app.local.json"))).toBe(true);
    expect(existsSync(join(path, "notes.txt"))).toBe(false);
    expect(existsSync(join(path, "node_modules"))).toBe(false);
  });

  test("copies nothing when the repo has no .worktreeinclude", () => {
    const { main } = repo();
    git(main, "rm", "-q", ".worktreeinclude");
    git(main, "commit", "-qm", "no includes");
    git(main, "push", "-q");
    const result = run(main, "add", "demo", "--branch", "change/demo", "--base", "main", "--json");
    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout).copied).toEqual([]);
  });

  test("fetches the base first, so the worktree starts from origin's latest commit", () => {
    const { origin, main } = repo();
    const other = join(dirname(main), "other");
    git(dirname(main), "clone", "-q", "-b", "integration", origin, other);
    commit(other, { "later.ts": "export {};\n" }, "pushed from elsewhere");
    git(other, "push", "-q");
    expect(run(main, "add", "demo", "--branch", "change/demo", "--base", "integration").status).toBe(0);
    expect(git(join(main, ".claude", "worktrees", "demo"), "rev-parse", "HEAD")).toBe(git(other, "rev-parse", "HEAD"));
  });

  test("takes origin's default branch when no base is given", () => {
    const { main } = repo();
    const result = run(main, "add", "demo", "--branch", "change/demo", "--json");
    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout).base).toBe("main");
    expect(git(join(main, ".claude", "worktrees", "demo"), "rev-parse", "HEAD")).toBe(git(main, "rev-parse", "origin/main"));
  });

  test.each([
    ["a path that exists", (main: string) => mkdirSync(join(main, ".claude", "worktrees", "demo"), { recursive: true }), "change/demo", "integration", "already exists"],
    ["a branch that exists", (main: string) => git(main, "branch", "change/demo"), "change/demo", "integration", "already exists"],
    ["a base origin doesn't have", () => {}, "change/demo", "nowhere", "origin has no branch nowhere"],
  ])("refuses %s, and adds nothing", (_, setup, branch, base, message) => {
    const { main } = repo();
    setup(main);
    const before = git(main, "worktree", "list");
    const result = run(main, "add", "demo", "--branch", branch, "--base", base);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(message);
    expect(git(main, "worktree", "list")).toBe(before);
  });

  test("rejects a name that would leave .claude/worktrees", () => {
    const { main } = repo();
    for (const name of ["../escape", "a/b", ".."]) expect(run(main, "add", name, "--branch", "change/x", "--base", "main").status).toBe(2);
  });
});

group("worktree.ts base", () => {
  test("passes when the main checkout is on the base, from the main checkout or a worktree", () => {
    const { main } = repo();
    const result = run(main, "base", "main");
    expect(result.status).toBe(0);
    expect(result.stdout).toContain(`The main checkout, ${main}, is on main.`);
    expect(run(main, "add", "demo", "--branch", "change/demo", "--base", "main").status).toBe(0);
    expect(run(join(main, ".claude", "worktrees", "demo"), "base", "main").status).toBe(0);
  });

  test("fails when the main checkout is on another branch, and says what to do", () => {
    const { main } = repo();
    const result = run(main, "base", "integration", "--json");
    expect(result.status).toBe(1);
    expect(JSON.parse(result.stdout)).toEqual({ ok: false, main, branch: "main", base: "integration" });
    expect(run(main, "base", "integration").stdout).toContain("check out integration there");
  });

  test("takes origin's default branch when no base is given", () => {
    const { main } = repo();
    expect(JSON.parse(run(main, "base", "--json").stdout)).toMatchObject({ ok: true, base: "main" });
  });
});

import { afterAll, describe as group, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const WORKTREE = join(import.meta.dir, "..", "lib", "worktree.ts");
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

  test("records nen-base and nen-backlog in local git config and reads them back with meta", () => {
    const { main } = repo();
    const added = run(main, "add", "demo", "--branch", "change/BILL-9-demo", "--base", "integration", "--backlog", "BILL-9", "--json");
    expect(added.status).toBe(0);
    expect(JSON.parse(added.stdout)).toMatchObject({ branch: "change/BILL-9-demo", base: "integration", backlog: "BILL-9" });

    const worktree = join(main, ".claude", "worktrees", "demo");
    const meta = run(worktree, "meta", "--json");
    expect(meta.status).toBe(0);
    expect(JSON.parse(meta.stdout)).toEqual({
      branch: "change/BILL-9-demo",
      base: "integration",
      backlog: "BILL-9",
      defaultBase: "main",
    });

    const plain = run(worktree, "meta");
    expect(plain.status).toBe(0);
    expect(plain.stdout).toContain("Base: integration");
    expect(plain.stdout).toContain("Backlog: BILL-9");

    const other = run(main, "meta", "--branch", "main", "--json");
    expect(other.status).toBe(0);
    expect(JSON.parse(other.stdout)).toEqual({ branch: "main", base: null, backlog: null, defaultBase: "main" });
  });
});

group("worktree.ts include", () => {
  function elsewhere(main: string, branch: string): string {
    const path = join(temp("swarm-"), branch);
    git(main, "worktree", "add", "-q", "-b", branch, path, "main");
    return path;
  }

  test("copies the listed ignored files into a worktree another tool made, outside the repo's folder", () => {
    const { main } = repo();
    const worker = elsewhere(main, "swarm-task-1-1");
    expect(existsSync(join(worker, ".env"))).toBe(false);
    const result = run(main, "include", worker, "--json");
    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout)).toEqual({ path: worker, copied: [".env", "config/app.local.json"], kept: [] });
    expect(readFileSync(join(worker, ".env"), "utf8")).toBe("SECRET=local\n");
    expect(existsSync(join(worker, "notes.txt"))).toBe(false);
    expect(existsSync(join(worker, "node_modules"))).toBe(false);
  });

  test("takes the worktree it runs in when no path is given, and finds the main checkout from there", () => {
    const { main } = repo();
    const worker = elsewhere(main, "swarm-task-1-2");
    const result = run(worker, "include");
    expect(result.status).toBe(0);
    expect(result.stdout).toContain(`Copied from the main checkout into ${worker}: .env, config/app.local.json`);
    expect(existsSync(join(worker, "config", "app.local.json"))).toBe(true);
  });

  test("leaves a file the worktree already has, and says so", () => {
    const { main } = repo();
    const worker = elsewhere(main, "swarm-task-1-3");
    write(worker, { ".env": "SECRET=the worker's own\n" });
    const result = run(main, "include", worker, "--json");
    expect(JSON.parse(result.stdout)).toEqual({ path: worker, copied: ["config/app.local.json"], kept: [".env"] });
    expect(readFileSync(join(worker, ".env"), "utf8")).toBe("SECRET=the worker's own\n");
  });

  test("says there's nothing to copy when the repo lists no files", () => {
    const { main } = repo();
    git(main, "rm", "-q", ".worktreeinclude");
    git(main, "commit", "-qm", "no includes");
    const worker = elsewhere(main, "swarm-task-1-4");
    const result = run(main, "include", worker);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("No ignored files to copy");
  });

  test("refuses the main checkout, another repo's folder and a path that isn't there", () => {
    const { main } = repo();
    const other = repo().main;
    expect(run(main, "include", main).stderr).toContain("is the main checkout");
    expect(run(main, "include").status).toBe(1);
    expect(run(main, "include", other).stderr).toContain(`isn't a worktree of ${main}`);
    expect(run(main, "include", join(main, "nowhere")).stderr).toContain("doesn't exist");
    expect(existsSync(join(other, ".claude"))).toBe(false);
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

group("worktree.ts baseref", () => {
  function settings(baseRef?: string, extra: Record<string, unknown> = {}): string {
    return JSON.stringify(baseRef === undefined ? extra : { ...extra, worktree: { baseRef } });
  }

  function runWith(env: Record<string, string | undefined>, cwd: string, ...args: string[]) {
    const merged: Record<string, string> = {};
    for (const [key, value] of Object.entries({ ...process.env, ...env })) if (value !== undefined) merged[key] = value;
    return spawnSync("bun", [WORKTREE, ...args], { cwd, encoding: "utf8", env: merged });
  }

  test("takes the value from the highest file that sets it: the project's local settings, its shared settings, then the user's", () => {
    const { main } = repo();
    const config = temp("config-");
    write(config, { "settings.json": settings("fresh") });
    write(main, { ".claude/settings.json": settings("head") });
    const shared = runWith({ CLAUDE_CONFIG_DIR: config }, main, "baseref", "--json");
    expect(shared.status).toBe(0);
    expect(JSON.parse(shared.stdout)).toEqual({ ok: true, value: "head", source: join(main, ".claude", "settings.json"), unreadable: [] });

    write(main, { ".claude/settings.local.json": settings("fresh") });
    const local = runWith({ CLAUDE_CONFIG_DIR: config }, main, "baseref");
    expect(local.status).toBe(1);
    expect(local.stdout).toContain(`worktree.baseRef is "fresh", from ${join(main, ".claude", "settings.local.json")}`);
  });

  test("reads the user's settings from ~/.claude when CLAUDE_CONFIG_DIR isn't set", () => {
    const { main } = repo();
    const home = temp("home-");
    write(home, { ".claude/settings.json": settings("head") });
    const result = runWith({ HOME: home, CLAUDE_CONFIG_DIR: undefined }, main, "baseref", "--json");
    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout).source).toBe(join(home, ".claude", "settings.json"));
  });

  test("prints only the key, never the rest of the files", () => {
    const { main } = repo();
    const config = temp("config-");
    write(config, { "settings.json": settings("head", { env: { API_TOKEN: "planted-secret-value" }, model: "opus" }) });
    for (const args of [["baseref"], ["baseref", "--json"]]) {
      const result = runWith({ CLAUDE_CONFIG_DIR: config }, main, ...args);
      expect(result.status).toBe(0);
      expect(result.stdout + result.stderr).not.toContain("planted-secret-value");
      expect(result.stdout + result.stderr).not.toContain("opus");
    }
  });

  test("fails when no file sets it, and says what to do", () => {
    const { main } = repo();
    const config = temp("config-");
    write(config, { "settings.json": settings(undefined, { worktree: {} }) });
    const result = runWith({ CLAUDE_CONFIG_DIR: config }, main, "baseref");
    expect(result.status).toBe(1);
    expect(result.stdout).toContain("worktree.baseRef isn't set");
    expect(result.stdout).toContain("bun scripts/apply.ts");
  });

  test("reads the main checkout's project settings when it runs from a worktree", () => {
    const { main } = repo();
    const config = temp("config-");
    write(main, { ".claude/settings.json": settings("head") });
    expect(run(main, "add", "demo", "--branch", "change/demo", "--base", "main").status).toBe(0);
    const result = runWith({ CLAUDE_CONFIG_DIR: config }, join(main, ".claude", "worktrees", "demo"), "baseref", "--json");
    expect(JSON.parse(result.stdout)).toMatchObject({ ok: true, source: join(main, ".claude", "settings.json") });
  });

  test("skips an empty file, as the sandbox's placeholder for a missing one reads", () => {
    const { main } = repo();
    const config = temp("config-");
    write(config, { "settings.json": settings("head") });
    write(main, { ".claude/settings.local.json": "" });
    const result = runWith({ CLAUDE_CONFIG_DIR: config }, main, "baseref", "--json");
    expect(JSON.parse(result.stdout)).toEqual({ ok: true, value: "head", source: join(config, "settings.json"), unreadable: [] });
  });

  test("lists a file it can't read or parse, and still reports what the others say", () => {
    const { main } = repo();
    const config = temp("config-");
    write(config, { "settings.json": settings("head") });
    write(main, { ".claude/settings.json": settings("fresh"), ".claude/settings.local.json": "{ not json" });
    chmodSync(join(main, ".claude", "settings.json"), 0o000);
    try {
      const json = runWith({ CLAUDE_CONFIG_DIR: config }, main, "baseref", "--json");
      expect(json.status).toBe(0);
      expect(JSON.parse(json.stdout)).toEqual({
        ok: true,
        value: "head",
        source: join(config, "settings.json"),
        unreadable: [
          { path: join(main, ".claude", "settings.local.json"), reason: "not JSON" },
          { path: join(main, ".claude", "settings.json"), reason: "blocked" },
        ],
      });
      const text = runWith({ CLAUDE_CONFIG_DIR: config }, main, "baseref").stdout;
      expect(text).toContain(`${join(main, ".claude", "settings.json")}: the sandbox or the file's permissions block it`);
      expect(text).toContain("run this outside the sandbox");
      expect(text).toContain(`${join(main, ".claude", "settings.local.json")} isn't valid JSON`);
    } finally {
      chmodSync(join(main, ".claude", "settings.json"), 0o644);
    }
  });
});

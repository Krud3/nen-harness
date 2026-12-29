import { afterAll, describe as group, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const START_AGY = join(import.meta.dir, "..", "skills", "orchestrate", "start-agy.ts");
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

type Fixture = { origin: string; main: string; bin: string; log: string };

function fixture(proposal?: { change: string; content: string; committed?: boolean; branch?: string }): Fixture {
  const dir = temp("start-agy-");
  const origin = join(dir, "origin.git");
  const main = join(dir, "project");
  const bin = join(dir, "bin");
  const log = join(dir, "agy.json");
  mkdirSync(bin, { recursive: true });

  const agy = join(bin, "agy");
  writeFileSync(
    agy,
    `#!/usr/bin/env bun
import { writeFileSync } from "node:fs";
writeFileSync(${JSON.stringify(log)}, JSON.stringify({ cwd: process.cwd(), args: process.argv.slice(2) }));
`,
  );
  chmodSync(agy, 0o755);

  git(dir, "init", "-q", "--bare", "-b", "main", origin);
  git(dir, "clone", "-q", origin, main);
  commit(main, { ".gitignore": ".env\n", ".worktreeinclude": ".env\n", "app.ts": "export {};\n" }, "base");
  git(main, "push", "-q", "-u", "origin", "main");
  git(main, "switch", "-q", "-c", "integration");
  commit(main, { "integration.ts": "export {};\n" }, "integration work");
  git(main, "push", "-q", "-u", "origin", "integration");
  git(main, "switch", "-q", "main");
  git(main, "remote", "set-head", "origin", "main");
  write(main, { ".env": "SECRET=local\n" });

  if (proposal) {
    if (proposal.branch) git(main, "switch", "-q", proposal.branch);
    const files = { [`openspec/changes/${proposal.change}/proposal.md`]: proposal.content };
    if (proposal.committed) {
      commit(main, files, `docs(${proposal.change}): plan`);
      git(main, "push", "-q");
    } else {
      write(main, files);
    }
  }

  return { origin, main, bin, log };
}

function run(at: Fixture, cwd: string, args: string[], env: Record<string, string> = {}) {
  const path = `${at.bin}:${process.env.PATH ?? ""}`;
  return spawnSync("bun", [START_AGY, ...args], { cwd, encoding: "utf8", env: { ...process.env, PATH: path, ...env } });
}

group("start-agy.ts", () => {
  test("creates the change worktree, copies .worktreeinclude, and launches agy -i inside it", () => {
    const at = fixture({ change: "add-billing", content: "# Add billing\n" });
    const result = run(at, at.main, ["add-billing"]);
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
    const worktree = join(at.main, ".claude", "worktrees", "add-billing");
    expect(existsSync(worktree)).toBe(true);
    expect(git(worktree, "branch", "--show-current")).toBe("change/add-billing");
    expect(readFileSync(join(worktree, ".env"), "utf8")).toBe("SECRET=local\n");
    expect(JSON.parse(readFileSync(at.log, "utf8"))).toEqual({
      cwd: worktree,
      args: ["-i", "/nen:orchestrate add-billing"],
    });
  });

  test("reads Backlog and Base from proposal.md, passes max workers and extra agy flags", () => {
    const at = fixture({
      change: "add-billing",
      content: "Backlog: PROJ-42\nBase: integration\n\n# Add billing\n",
      branch: "integration",
    });
    const result = run(at, at.main, ["add-billing", "2", "--", "--mode", "auto"]);
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
    const worktree = join(at.main, ".claude", "worktrees", "add-billing");
    expect(git(worktree, "branch", "--show-current")).toBe("change/PROJ-42-add-billing");
    expect(existsSync(join(worktree, "integration.ts"))).toBe(true);
    expect(JSON.parse(readFileSync(at.log, "utf8"))).toEqual({
      cwd: worktree,
      args: ["-i", "/nen:orchestrate add-billing 2", "--mode", "auto"],
    });
  });

  test("supports --base override and tells the orchestrator when proposal.md doesn't name it", () => {
    const at = fixture({ change: "add-billing", content: "# Add billing\n", branch: "integration" });
    const result = run(at, at.main, ["add-billing", "--base", "integration"]);
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
    const worktree = join(at.main, ".claude", "worktrees", "add-billing");
    expect(existsSync(join(worktree, "integration.ts"))).toBe(true);
    expect(JSON.parse(readFileSync(at.log, "utf8"))).toEqual({
      cwd: worktree,
      args: ["-i", "/nen:orchestrate add-billing (base: integration)"],
    });
  });

  test("reuses an existing change worktree on resume without failing on unpushed base commits", () => {
    const at = fixture({ change: "add-billing", content: "# Add billing\n", committed: true });
    expect(run(at, at.main, ["add-billing"]).status).toBe(0);
    commit(at.main, { "unpushed.ts": "export {};\n" }, "local commit on base");
    rmSync(at.log);

    const result = run(at, at.main, ["add-billing"]);
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
    const worktree = join(at.main, ".claude", "worktrees", "add-billing");
    expect(JSON.parse(readFileSync(at.log, "utf8"))).toEqual({
      cwd: worktree,
      args: ["-i", "/nen:orchestrate add-billing"],
    });
  });

  test("refuses when the main checkout isn't on the change's base branch", () => {
    const at = fixture({ change: "add-billing", content: "Base: integration\n\n# Add billing\n" });
    const result = run(at, at.main, ["add-billing"]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("check out integration");
    expect(existsSync(at.log)).toBe(false);
    expect(existsSync(join(at.main, ".claude", "worktrees", "add-billing"))).toBe(false);
  });

  test("refuses when the base branch has local commits not pushed to origin", () => {
    const at = fixture({ change: "add-billing", content: "# Add billing\n" });
    commit(at.main, { "unpushed.ts": "export {};\n" }, "unpushed base work");
    const result = run(at, at.main, ["add-billing"]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("not on origin/main");
    expect(existsSync(at.log)).toBe(false);
    expect(existsSync(join(at.main, ".claude", "worktrees", "add-billing"))).toBe(false);
  });

  test("refuses when the change doesn't exist in the main checkout or as a worktree", () => {
    const at = fixture();
    const result = run(at, at.main, ["missing-change"]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("openspec/changes/missing-change");
    expect(existsSync(at.log)).toBe(false);
  });

  test("works when invoked directly through a symlink on PATH, like ~/.local/bin/nen-orchestrate", () => {
    const at = fixture({ change: "add-billing", content: "# Add billing\n" });
    const link = join(at.bin, "nen-orchestrate");
    symlinkSync(START_AGY, link);
    const result = spawnSync(link, ["add-billing"], {
      cwd: at.main,
      encoding: "utf8",
      env: { ...process.env, PATH: `${at.bin}:${process.env.PATH ?? ""}` },
    });
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
    expect(JSON.parse(readFileSync(at.log, "utf8"))).toEqual({
      cwd: join(at.main, ".claude", "worktrees", "add-billing"),
      args: ["-i", "/nen:orchestrate add-billing"],
    });
  });

  test("rejects invalid arguments with exit 2", () => {
    const at = fixture({ change: "add-billing", content: "# Add billing\n" });
    for (const args of [[], ["../escape"], ["add-billing", "0"], ["add-billing", "abc"], ["add-billing", "--bogus"]]) {
      expect(run(at, at.main, args).status).toBe(2);
    }
    expect(run(at, at.main, ["--help"]).status).toBe(0);
  });
});

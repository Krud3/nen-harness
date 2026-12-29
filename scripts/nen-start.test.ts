import { afterAll, describe as group, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const NEN_START = join(import.meta.dir, "..", "skills", "start", "start-agy.ts");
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

function fixture(branch?: string): Fixture {
  const dir = temp("nen-start-");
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
  git(main, "switch", "-q", branch ?? "main");
  git(main, "remote", "set-head", "origin", "main");
  write(main, { ".env": "SECRET=local\n" });

  return { origin, main, bin, log };
}

function run(at: Fixture, cwd: string, args: string[]) {
  const path = `${at.bin}:${process.env.PATH ?? ""}`;
  return spawnSync("bun", [NEN_START, ...args], { cwd, encoding: "utf8", env: { ...process.env, PATH: path } });
}

group("skills/start/start-agy.ts (nen-start)", () => {
  test("creates the change worktree, records nen-base, copies .worktreeinclude, and launches agy -i", () => {
    const at = fixture();
    const result = run(at, at.main, ["fix-rounding"]);
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
    const worktree = join(at.main, ".claude", "worktrees", "fix-rounding");
    expect(existsSync(worktree)).toBe(true);
    expect(git(worktree, "branch", "--show-current")).toBe("change/fix-rounding");
    expect(git(at.main, "config", "--get", "branch.change/fix-rounding.nen-base")).toBe("main");
    expect(readFileSync(join(worktree, ".env"), "utf8")).toBe("SECRET=local\n");
    expect(JSON.parse(readFileSync(at.log, "utf8"))).toEqual({
      cwd: worktree,
      args: ["-i", "/nen:start fix-rounding"],
    });
  });

  test("supports --base, --backlog and extra agy flags after --", () => {
    const at = fixture("integration");
    const result = run(at, at.main, ["export-csv", "--base", "integration", "--backlog", "BILL-42", "--", "--mode", "auto"]);
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
    const worktree = join(at.main, ".claude", "worktrees", "export-csv");
    expect(git(worktree, "branch", "--show-current")).toBe("change/BILL-42-export-csv");
    expect(git(at.main, "config", "--get", "branch.change/BILL-42-export-csv.nen-base")).toBe("integration");
    expect(git(at.main, "config", "--get", "branch.change/BILL-42-export-csv.nen-backlog")).toBe("BILL-42");
    expect(existsSync(join(worktree, "integration.ts"))).toBe(true);
    expect(JSON.parse(readFileSync(at.log, "utf8"))).toEqual({
      cwd: worktree,
      args: ["-i", "/nen:start export-csv --base integration --backlog BILL-42", "--mode", "auto"],
    });
  });

  test("reuses an existing worktree on resume and remembers its stored nen-base without requiring --base again", () => {
    const at = fixture("integration");
    expect(run(at, at.main, ["export-csv", "--base", "integration"]).status).toBe(0);
    commit(at.main, { "unpushed.ts": "export {};\n" }, "local commit on integration");
    rmSync(at.log);

    const resumed = run(at, at.main, ["export-csv"]);
    expect(resumed.stderr).toBe("");
    expect(resumed.status).toBe(0);
    expect(JSON.parse(readFileSync(at.log, "utf8"))).toEqual({
      cwd: join(at.main, ".claude", "worktrees", "export-csv"),
      args: ["-i", "/nen:start export-csv"],
    });
  });

  test("refuses when the main checkout isn't on the base branch or has unpushed commits", () => {
    const at = fixture("main");
    const wrongBase = run(at, at.main, ["export-csv", "--base", "integration"]);
    expect(wrongBase.status).toBe(1);
    expect(wrongBase.stderr).toContain("check out integration");
    expect(existsSync(at.log)).toBe(false);

    commit(at.main, { "unpushed.ts": "export {};\n" }, "unpushed");
    const unpushed = run(at, at.main, ["export-csv"]);
    expect(unpushed.status).toBe(1);
    expect(unpushed.stderr).toContain("not on origin/main");
    expect(existsSync(at.log)).toBe(false);
  });

  test("works through a symlink on PATH, like ~/.local/bin/nen-start", () => {
    const at = fixture();
    chmodSync(NEN_START, 0o755);
    const link = join(at.bin, "nen-start");
    symlinkSync(NEN_START, link);
    const result = spawnSync(link, ["quick-fix"], {
      cwd: at.main,
      encoding: "utf8",
      env: { ...process.env, PATH: `${at.bin}:${process.env.PATH ?? ""}` },
    });
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
    expect(JSON.parse(readFileSync(at.log, "utf8"))).toEqual({
      cwd: join(at.main, ".claude", "worktrees", "quick-fix"),
      args: ["-i", "/nen:start quick-fix"],
    });
  });

  test("rejects invalid arguments with exit 2", () => {
    const at = fixture();
    for (const args of [[], ["../escape"], ["a", "b"], ["a", "--base"], ["a", "--backlog"], ["a", "--bogus"]]) {
      expect(run(at, at.main, args).status).toBe(2);
    }
    expect(run(at, at.main, ["--help"]).status).toBe(0);
  });
});

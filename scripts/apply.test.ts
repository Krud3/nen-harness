import { afterAll, describe as group, expect, test } from "bun:test";
import { chmodSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const SCRIPTS = import.meta.dir;
const made: string[] = [];
afterAll(() => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
});

function temp(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  made.push(dir);
  return dir;
}

function write(path: string, content: string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

const BASE = {
  env: { NEN_TEST: "1" },
  permissions: { allow: ["Bash(git status)"], deny: ["Read(//**/.env)"] },
};

const SPEC_DRIVEN = `name: spec-driven
version: 1
description: Default OpenSpec workflow
artifacts:
  - id: tasks
    generates: tasks.md
    description: Implementation checklist
    template: tasks.md
    instruction: |
      Create the task list.
    requires: []
apply:
  requires: [tasks]
  tracks: tasks.md
  instruction: |
    Work through the tasks.
`;

const OVERLAY = `name: tdd-orchestrated
version: 1
description: TDD on every task
base: spec-driven
replace:
  tasks:
    instruction: |
      Tag every task.
`;

type Machine = { repo: string; home: string; bin: string };

function machine(repoParent = temp("apply-repo-")): Machine {
  const repo = join(repoParent, "nen-harness");
  for (const file of ["apply.ts", "settings-merge.ts", "schema-build.ts"]) cpSync(join(SCRIPTS, file), join(repo, "scripts", file));
  write(join(repo, "user", "rules", "style.md"), "# Style\n");
  write(join(repo, "user", "settings.json"), `${JSON.stringify(BASE, null, 2)}\n`);
  write(join(repo, "user", "openspec", "schemas", "tdd-orchestrated", "overlay.yaml"), OVERLAY);

  const specDriven = join(temp("apply-openspec-"), "spec-driven");
  write(join(specDriven, "schema.yaml"), SPEC_DRIVEN);
  write(join(specDriven, "templates", "tasks.md"), "## 1. Group\n");
  const bin = temp("apply-bin-");
  write(
    join(bin, "openspec"),
    `#!/bin/sh
case "$*" in
  --version) echo 2.3.0 ;;
  "schema which spec-driven --json") echo '{"name":"spec-driven","source":"package","path":"${specDriven}"}' ;;
  *) exit 1 ;;
esac
`,
  );
  chmodSync(join(bin, "openspec"), 0o755);
  return { repo, home: temp("apply-home-"), bin };
}

type Run = { code: number; out: string; err: string };

function run(at: Machine, args: string[] = [], env: Record<string, string> = {}, path = `${at.bin}:/usr/bin:/bin`): Run {
  const result = Bun.spawnSync([process.execPath, join(at.repo, "scripts", "apply.ts"), ...args], {
    env: { HOME: at.home, PATH: path, ...env },
    cwd: at.home,
  });
  return { code: result.exitCode, out: result.stdout.toString(), err: result.stderr.toString() };
}

const config = (at: Machine) => join(at.home, ".claude");
const settingsPath = (at: Machine) => join(config(at), "settings.json");
const readSettings = (at: Machine) => JSON.parse(readFileSync(settingsPath(at), "utf8"));
const schemaDir = (at: Machine) => join(at.home, ".local", "share", "openspec", "schemas", "tdd-orchestrated");
const setSettings = (at: Machine, settings: object) => write(settingsPath(at), `${JSON.stringify(settings, null, 2)}\n`);

group("apply", () => {
  test("a dry run on a new machine says what it would do and writes nothing", () => {
    const at = machine();
    const { code, out } = run(at, ["--dry-run"]);
    expect(code).toBe(0);
    expect(out).toContain(`Would link ${join(config(at), "rules", "nen")} -> ${join(at.repo, "user", "rules")}`);
    expect(out).toContain('env.NEN_TEST = "1"');
    expect(out).toContain(`Would build ${schemaDir(at)}`);
    expect(existsSync(config(at))).toBe(false);
    expect(existsSync(join(at.home, ".local"))).toBe(false);
  });

  test("links the rules, merges the settings and builds the schema", () => {
    const at = machine();
    const { code } = run(at);
    expect(code).toBe(0);
    const link = join(config(at), "rules", "nen");
    expect(lstatSync(link).isSymbolicLink()).toBe(true);
    expect(readlinkSync(link)).toBe(join(at.repo, "user", "rules"));
    expect(readSettings(at)).toEqual(BASE);
    expect(existsSync(join(config(at), "nen-harness.applied.json"))).toBe(true);
    expect(readFileSync(join(schemaDir(at), "schema.yaml"), "utf8")).toContain("Tag every task.");
  });

  test("a second run finds everything in place", () => {
    const at = machine();
    run(at);
    const { code, out } = run(at);
    expect(code).toBe(0);
    expect(out).toContain("Already linked:");
    expect(out).toContain("Settings already match the base.");
    expect(out).toContain(`Already up to date: ${schemaDir(at)}`);
  });

  test("keeps the machine's own settings, and its value where it differs from the base", () => {
    const at = machine();
    const mine = { theme: "dark", env: { NEN_TEST: "0" }, permissions: { allow: ["Bash(ls)"] } };
    setSettings(at, mine);
    const { code, out } = run(at);
    expect(code).toBe(0);
    expect(out).toContain('env.NEN_TEST: machine "0", base "1"');
    const settings = readSettings(at);
    expect(settings.theme).toBe("dark");
    expect(settings.env.NEN_TEST).toBe("0");
    expect(settings.permissions.allow).toEqual(expect.arrayContaining(["Bash(ls)", "Bash(git status)"]));
    expect(JSON.parse(readFileSync(`${settingsPath(at)}.nen-backup`, "utf8"))).toEqual(mine);
  });

  test("stops and touches nothing when rules/nen is a real folder", () => {
    const at = machine();
    write(join(config(at), "rules", "nen", "mine.md"), "# Mine\n");
    const { code, err } = run(at);
    expect(code).toBe(1);
    expect(err).toContain("is a real file or folder, not a link");
    expect(readFileSync(join(config(at), "rules", "nen", "mine.md"), "utf8")).toBe("# Mine\n");
  });

  test("lists the machine's other rules, which load next to nen's", () => {
    const at = machine();
    write(join(config(at), "rules", "mine.md"), "# Mine\n");
    const { out } = run(at);
    expect(out).toContain(join(config(at), "rules", "mine.md"));
  });

  test("prune leaves the permission lists exactly the base's", () => {
    const at = machine();
    setSettings(at, { theme: "dark", permissions: { allow: ["Bash(ls)"] } });
    const { code, out } = run(at, ["prune"]);
    expect(code).toBe(0);
    expect(out).toContain("Bash(ls)");
    const settings = readSettings(at);
    expect(settings.permissions).toEqual(BASE.permissions);
    expect(settings.theme).toBe("dark");
  });

  test("remove takes out only what apply added", () => {
    const at = machine();
    setSettings(at, { theme: "dark" });
    run(at);
    const { code } = run(at, ["remove"]);
    expect(code).toBe(0);
    expect(existsSync(join(config(at), "rules", "nen"))).toBe(false);
    expect(readSettings(at)).toEqual({ theme: "dark" });
    expect(existsSync(join(config(at), "nen-harness.applied.json"))).toBe(false);
    expect(existsSync(schemaDir(at))).toBe(false);
  });

  test("without OpenSpec it skips the schema and says so", () => {
    const at = machine();
    const { code, out } = run(at, [], {}, "/usr/bin:/bin");
    expect(code).toBe(0);
    expect(out).toContain("OpenSpec isn't installed");
    expect(existsSync(schemaDir(at))).toBe(false);
  });

  test("CLAUDE_CONFIG_DIR moves the config folder", () => {
    const at = machine();
    const elsewhere = join(at.home, "claude-nen");
    run(at, [], { CLAUDE_CONFIG_DIR: elsewhere });
    expect(lstatSync(join(elsewhere, "rules", "nen")).isSymbolicLink()).toBe(true);
    expect(existsSync(config(at))).toBe(false);
  });

  test("warns when run from a worktree, whose link would break", () => {
    const parent = join(temp("apply-repo-"), ".claude", "worktrees");
    const at = machine(parent);
    const { err } = run(at, ["--dry-run"]);
    expect(err).toContain("this copy is a worktree");
  });
});

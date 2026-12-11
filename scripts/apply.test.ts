import { afterAll, describe as group, expect, test } from "bun:test";
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { FAKE_TOOLS, FAKE_TOOLS_IN_PLACE, writeTools } from "./fake-tools.ts";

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
  for (const file of ["apply.ts", "machine.ts", "settings-merge.ts", "schema-build.ts"]) cpSync(join(SCRIPTS, file), join(repo, "scripts", file));
  write(join(repo, "user", "rules", "style.md"), "# Style\n");
  write(join(repo, "user", "settings.json"), `${JSON.stringify(BASE, null, 2)}\n`);
  write(join(repo, "user", "openspec", "schemas", "tdd-orchestrated", "overlay.yaml"), OVERLAY);

  const specDriven = join(temp("apply-openspec-"), "spec-driven");
  write(join(specDriven, "schema.yaml"), SPEC_DRIVEN);
  write(join(specDriven, "templates", "tasks.md"), "## 1. Group\n");
  const bin = temp("apply-bin-");
  writeTools(bin, {
    ...FAKE_TOOLS,
    openspec: `case "$*" in
  --version) echo 2.3.0 ;;
  "schema which spec-driven --json") echo '{"name":"spec-driven","source":"package","path":"${specDriven}"}' ;;
  "config get profile") echo custom ;;
  "config get workflows") echo '["propose","apply","archive","verify"]' ;;
  "init --scope global --tools claude --no-animation "*)
    /bin/mkdir -p "\${CLAUDE_CONFIG_DIR:-$HOME/.claude}/skills/openspec-propose" "$7/openspec"
    echo "$7" > "$HOME/openspec-init-folder" ;;
  *) exit 1 ;;
esac`,
  });
  return { repo, home: temp("apply-home-"), bin };
}

type Run = { code: number; out: string; err: string };

function run(at: Machine, args: string[] = [], env: Record<string, string> = {}): Run {
  const result = Bun.spawnSync([process.execPath, join(at.repo, "scripts", "apply.ts"), ...args], {
    env: { HOME: at.home, PATH: at.bin, ...env },
    cwd: at.home,
  });
  return { code: result.exitCode, out: result.stdout.toString(), err: result.stderr.toString() };
}

const config = (at: Machine) => join(at.home, ".claude");
const settingsPath = (at: Machine) => join(config(at), "settings.json");
const readSettings = (at: Machine) => JSON.parse(readFileSync(settingsPath(at), "utf8"));
const schemaDir = (at: Machine) => join(at.home, ".local", "share", "openspec", "schemas", "tdd-orchestrated");
const setSettings = (at: Machine, settings: object) => write(settingsPath(at), `${JSON.stringify(settings, null, 2)}\n`);

const SCHEMA = "~/.local/share/openspec/schemas/tdd-orchestrated";
const SKILLS_ADDED = "~/.claude/skills: OpenSpec's skills, from openspec init --scope global --tools claude";
const LOCK = "~/.cache/nen/heavy.lock";
const LOCK_ADDED = `${LOCK}, the lock that lets one heavy run go at a time`;
const rulesLink = (at: Machine) => `~/.claude/rules/nen -> ${join(at.repo, "user", "rules")}`;

function section(out: string, title: string): string[] {
  const lines = out.split("\n");
  const start = lines.indexOf(title);
  if (start === -1) return [];
  const end = lines.findIndex((line, index) => index > start && line === "");
  return lines.slice(start + 1, end === -1 ? undefined : end).map((line) => line.trim());
}

const titles = (out: string) => out.split("\n").filter((line) => line.endsWith(":") && !line.startsWith(" "));

group("apply", () => {
  test("a dry run on a new machine says what it would add and writes nothing", () => {
    const at = machine();
    const { code, out } = run(at, ["--dry-run"]);
    expect(code).toBe(0);
    expect(out.split("\n")[0]).toBe("Config folder: ~/.claude (dry run, nothing changes)");
    expect(section(out, "Would add:")).toEqual([
      rulesLink(at),
      '~/.claude/settings.json: env.NEN_TEST = "1"',
      '~/.claude/settings.json: permissions.allow: "Bash(git status)"',
      '~/.claude/settings.json: permissions.deny: "Read(//**/.env)"',
      `${SCHEMA}, from OpenSpec 2.3.0's spec-driven`,
      SKILLS_ADDED,
      LOCK_ADDED,
    ]);
    expect(existsSync(config(at))).toBe(false);
    expect(existsSync(join(at.home, ".local"))).toBe(false);
    expect(existsSync(join(at.home, ".cache"))).toBe(false);
    expect(existsSync(join(at.home, "openspec-init-folder"))).toBe(false);
  });

  test("links the rules, merges the settings and builds the schema, and reports them as added", () => {
    const at = machine();
    const { code, out } = run(at);
    expect(code).toBe(0);
    expect(out.split("\n")[0]).toBe("Config folder: ~/.claude");
    expect(section(out, "Added:")).toContain(rulesLink(at));
    const link = join(config(at), "rules", "nen");
    expect(lstatSync(link).isSymbolicLink()).toBe(true);
    expect(readlinkSync(link)).toBe(join(at.repo, "user", "rules"));
    expect(readSettings(at)).toEqual(BASE);
    expect(existsSync(join(config(at), "nen-harness.applied.json"))).toBe(true);
    expect(readFileSync(join(schemaDir(at), "schema.yaml"), "utf8")).toContain("Tag every task.");
  });

  test("installs OpenSpec's skills from a temporary folder, which it deletes, and creates the lock", () => {
    const at = machine();
    const { code, out } = run(at);
    expect(code).toBe(0);
    expect(section(out, "Added:")).toEqual(expect.arrayContaining([SKILLS_ADDED, LOCK_ADDED]));
    expect(existsSync(join(config(at), "skills", "openspec-propose"))).toBe(true);
    const initFolder = readFileSync(join(at.home, "openspec-init-folder"), "utf8").trim();
    expect(initFolder).not.toBe(at.home);
    expect(existsSync(initFolder)).toBe(false);
    expect(readFileSync(join(at.home, ".cache", "nen", "heavy.lock"), "utf8")).toBe("");
  });

  test("leaves OpenSpec's skills and the lock alone when they're there", () => {
    const at = machine();
    write(join(config(at), "skills", "openspec-explore", "SKILL.md"), "mine\n");
    write(join(config(at), "skills", "openspec-propose", "SKILL.md"), "mine\n");
    write(join(at.home, ".cache", "nen", "heavy.lock"), "");
    const { out } = run(at);
    expect(section(out, "Already in place:")).toEqual(expect.arrayContaining(["~/.claude/skills: 2 of OpenSpec's skills", LOCK]));
    expect(existsSync(join(at.home, "openspec-init-folder"))).toBe(false);
  });

  test("leaves it to the owner when OpenSpec's profile lacks a workflow the hatsus run", () => {
    const at = machine();
    const openspec = readFileSync(join(at.bin, "openspec"), "utf8");
    writeTools(at.bin, { openspec: openspec.replace('"config get profile") echo custom ;;', '"config get profile") echo "Note: OpenSpec collects anonymous usage stats."; echo core ;;').replace(/^#!\/bin\/sh\n/, "") });
    expect(section(run(at, ["--dry-run"]).out, "For you to do:")).toEqual([
      "~/.claude/skills: OpenSpec's core profile has no verify, which /nen:orchestrate runs. Run openspec config profile, add verify, then openspec update",
    ]);
    writeTools(at.bin, { openspec: openspec.replace('["propose","apply","archive","verify"]', '["propose","apply"]').replace(/^#!\/bin\/sh\n/, "") });
    expect(section(run(at, ["--dry-run"]).out, "For you to do:")).toEqual([
      "~/.claude/skills: OpenSpec's custom profile has no verify and archive, which /nen:orchestrate runs. Run openspec config profile, add verify and archive, then openspec update",
    ]);
  });

  test("stops with OpenSpec's output when its init fails", () => {
    const at = machine();
    writeTools(at.bin, {
      openspec: `case "$1" in
  --version) echo 2.3.0 ;;
  init) echo "no space left" >&2; exit 1 ;;
  *) exit 1 ;;
esac`,
    });
    const { code, out, err } = run(at);
    expect(code).toBe(1);
    expect(err).toContain("openspec init --scope global --tools claude failed");
    expect(err).toContain("no space left");
    expect(section(out, "Added:")).not.toContain(SKILLS_ADDED);
  });

  test("with an OpenSpec too old for the kit, it leaves the skills to the owner and runs no init", () => {
    const at = machine();
    const openspec = readFileSync(join(at.bin, "openspec"), "utf8").replace(/^#!\/bin\/sh\n/, "");
    writeTools(at.bin, { openspec: openspec.replace("--version) echo 2.3.0 ;;", "--version) echo 2.0.1 ;;") });
    const { code, out } = run(at);
    expect(code).toBe(0);
    expect(section(out, "For you to do:")).toEqual([
      "OpenSpec 2.0.1 is older than 2.1.0, which the kit needs. Update it: npm install -g @fission-ai/openspec@latest",
      "~/.claude/skills: OpenSpec's skills need OpenSpec 2.1 or later. Run this again once it's updated.",
    ]);
    expect(existsSync(join(at.home, "openspec-init-folder"))).toBe(false);
  });

  test("a lock it can't create stops the run, and the report still prints", () => {
    const at = machine();
    write(join(at.home, "not-a-folder"), "");
    const { code, out, err } = run(at, [], { XDG_CACHE_HOME: join(at.home, "not-a-folder") });
    expect(code).toBe(1);
    expect(err).toContain("Stopped: can't create ~/not-a-folder/nen/heavy.lock");
    expect(section(out, "Added:")).toContain(rulesLink(at));
    expect(section(out, "Added:")).not.toContain("~/not-a-folder/nen/heavy.lock, the lock that lets one heavy run go at a time");
  });

  test("XDG_CACHE_HOME moves the lock", () => {
    const at = machine();
    const { out } = run(at, [], { XDG_CACHE_HOME: join(at.home, "cache") });
    expect(section(out, "Added:")).toContain("~/cache/nen/heavy.lock, the lock that lets one heavy run go at a time");
    expect(existsSync(join(at.home, "cache", "nen", "heavy.lock"))).toBe(true);
  });

  test("a second run finds everything in place", () => {
    const at = machine();
    run(at);
    const { code, out } = run(at);
    expect(code).toBe(0);
    expect(titles(out)).toEqual(["Already in place:"]);
    expect(section(out, "Already in place:")).toEqual([
      ...FAKE_TOOLS_IN_PLACE,
      rulesLink(at),
      "~/.claude/settings.json, matching the base",
      SCHEMA,
      "~/.claude/skills: 1 of OpenSpec's skills",
      LOCK,
    ]);
  });

  test("keeps the machine's own settings, and leaves a value that differs from the base to the owner", () => {
    const at = machine();
    const mine = { theme: "dark", env: { NEN_TEST: "0" }, permissions: { allow: ["Bash(ls)"] } };
    setSettings(at, mine);
    const { code, out } = run(at);
    expect(code).toBe(0);
    expect(section(out, "For you to do:")).toContain(
      '~/.claude/settings.json: env.NEN_TEST is "0" here and "1" in the base. The machine\'s value stays: change it by hand if the base should win.',
    );
    expect(out).toContain("Backup of the previous settings: ~/.claude/settings.json.nen-backup");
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
    expect(existsSync(settingsPath(at))).toBe(false);
    expect(existsSync(schemaDir(at))).toBe(false);
    expect(existsSync(join(config(at), "skills"))).toBe(false);
    expect(existsSync(join(at.home, ".cache"))).toBe(false);
  });

  test("lists the machine's other rules as kept, since they load next to nen's", () => {
    const at = machine();
    write(join(config(at), "rules", "mine.md"), "# Mine\n");
    const { out } = run(at);
    expect(section(out, "On this machine (kept):")).toContain("~/.claude/rules/mine.md, which loads next to nen's rules: check that they agree");
  });

  test("lists what the machine keeps, with nen's own names from the repo", () => {
    const at = machine();
    write(join(at.repo, "skills", "kit", "SKILL.md"), "---\nname: kit\n---\n");
    write(join(config(at), "skills", "kit", "SKILL.md"), "---\nname: kit\n---\n");
    setSettings(at, { permissions: { allow: ["Bash(ls)"] } });
    const { out } = run(at, ["--dry-run"]);
    expect(section(out, "On this machine (kept):")).toEqual([
      "! ~/.claude/skills/kit, a personal skill: nen has /nen:kit too, and both load. Keep one",
      '! ~/.claude/settings.json: permissions.allow "Bash(ls)" isn\'t in the base. bun scripts/apply.ts prune takes it out',
    ]);
  });

  test("prune leaves the permission lists exactly the base's, and reports what it took out as changed", () => {
    const at = machine();
    setSettings(at, { theme: "dark", permissions: { allow: ["Bash(ls)"] } });
    const { code, out } = run(at, ["prune"]);
    expect(code).toBe(0);
    expect(section(out, "Changed:")).toContain('~/.claude/settings.json: permissions.allow: "Bash(ls)", pruned: not in the base');
    expect(out).not.toContain("prune takes it out");
    const settings = readSettings(at);
    expect(settings.permissions).toEqual(BASE.permissions);
    expect(settings.theme).toBe("dark");
  });

  test("an allow rule the base dropped in this run isn't flagged as the machine's", () => {
    const at = machine();
    run(at);
    write(join(at.repo, "user", "settings.json"), `${JSON.stringify({ ...BASE, permissions: { deny: BASE.permissions.deny } }, null, 2)}\n`);
    const { out } = run(at);
    expect(section(out, "Changed:")).toContain('~/.claude/settings.json: permissions.allow: "Bash(git status)", taken out: no longer in the base');
    expect(out).not.toContain("prune takes it out");
  });

  test("a rebuilt schema is reported as changed", () => {
    const at = machine();
    run(at);
    write(join(at.repo, "user", "openspec", "schemas", "tdd-orchestrated", "overlay.yaml"), OVERLAY.replace("Tag every task.", "Tag each task."));
    const { out } = run(at, ["--dry-run"]);
    expect(section(out, "Would change:")).toEqual([`${SCHEMA}, rebuilt from OpenSpec 2.3.0's spec-driven`]);
  });

  test("remove takes out only what apply added, and reports it", () => {
    const at = machine();
    setSettings(at, { theme: "dark" });
    run(at);
    const { code, out } = run(at, ["remove"]);
    expect(code).toBe(0);
    expect(section(out, "Removed:")).toEqual([
      "~/.claude/rules/nen",
      '~/.claude/settings.json: env.NEN_TEST = "1"',
      '~/.claude/settings.json: permissions.allow: "Bash(git status)"',
      '~/.claude/settings.json: permissions.deny: "Read(//**/.env)"',
      SCHEMA,
    ]);
    expect(existsSync(join(config(at), "rules", "nen"))).toBe(false);
    expect(readSettings(at)).toEqual({ theme: "dark" });
    expect(existsSync(join(config(at), "nen-harness.applied.json"))).toBe(false);
    expect(existsSync(schemaDir(at))).toBe(false);
    expect(section(out, "On this machine (kept):")).toEqual([
      "~/.claude/skills: 1 of OpenSpec's skills, which projects that use OpenSpec still need",
      `${LOCK}, which the kit's scripts still use`,
    ]);
    expect(existsSync(join(config(at), "skills", "openspec-propose"))).toBe(true);
    expect(existsSync(join(at.home, ".cache", "nen", "heavy.lock"))).toBe(true);
  });

  test("remove on a machine without the harness has nothing to remove", () => {
    const at = machine();
    const { code, out } = run(at, ["remove", "--dry-run"]);
    expect(code).toBe(0);
    expect(titles(out)).toEqual(["Nothing to remove:"]);
    expect(section(out, "Nothing to remove:")).toEqual(["~/.claude/rules/nen", "~/.claude/settings.json: apply added nothing", SCHEMA]);
  });

  test("without OpenSpec it leaves the schema for the owner", () => {
    const at = machine();
    rmSync(join(at.bin, "openspec"));
    const { code, out } = run(at);
    expect(code).toBe(0);
    expect(section(out, "For you to do:")).toEqual([
      "OpenSpec: missing. Install it: npm install -g @fission-ai/openspec@latest",
      `${SCHEMA}: needs OpenSpec. Run this again once it's installed.`,
      "~/.claude/skills: OpenSpec's skills need OpenSpec. Run this again once it's installed.",
    ]);
    expect(existsSync(schemaDir(at))).toBe(false);
  });

  test("checks the machine's tools first, and leaves a missing one for the owner", () => {
    const at = machine();
    rmSync(join(at.bin, "gitleaks"));
    const { code, out } = run(at, ["--dry-run"]);
    expect(code).toBe(0);
    expect(section(out, "Already in place:")).toEqual(FAKE_TOOLS_IN_PLACE.filter((line) => !line.startsWith("gitleaks")));
    expect(section(out, "For you to do:")).toEqual([
      "gitleaks: missing. The kit's pre-commit hook needs it: install the release binary as https://github.com/Krud3/nen-harness#gitleaks says",
    ]);
  });

  test("the groups come in the report's order", () => {
    const at = machine();
    run(at);
    write(join(config(at), "rules", "mine.md"), "# Mine\n");
    write(join(at.repo, "user", "openspec", "schemas", "tdd-orchestrated", "overlay.yaml"), OVERLAY.replace("Tag every task.", "Tag each task."));
    setSettings(at, { ...readSettings(at), env: { NEN_TEST: "0" }, model: "opus" });
    write(join(at.repo, "user", "settings.json"), `${JSON.stringify({ ...BASE, model: "sonnet", spinnerTipsEnabled: false }, null, 2)}\n`);
    const { out } = run(at, ["--dry-run"]);
    expect(titles(out)).toEqual(["Would add:", "Would change:", "Already in place:", "For you to do:", "On this machine (kept):"]);
  });

  test("CLAUDE_CONFIG_DIR moves the config folder", () => {
    const at = machine();
    const elsewhere = join(at.home, "claude-nen");
    const { out } = run(at, [], { CLAUDE_CONFIG_DIR: elsewhere });
    expect(out.split("\n")[0]).toBe("Config folder: ~/claude-nen");
    expect(lstatSync(join(elsewhere, "rules", "nen")).isSymbolicLink()).toBe(true);
    expect(existsSync(join(elsewhere, "skills", "openspec-propose"))).toBe(true);
    expect(existsSync(config(at))).toBe(false);
  });

  test("warns when run from a worktree, whose link would break", () => {
    const parent = join(temp("apply-repo-"), ".claude", "worktrees");
    const at = machine(parent);
    const { err } = run(at, ["--dry-run"]);
    expect(err).toContain("this copy is a worktree");
  });
});

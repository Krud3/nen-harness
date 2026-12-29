import { afterAll, describe as group, expect, test } from "bun:test";
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { FAKE_TOOLS, FAKE_TOOLS_IN_PLACE, fakeAgy, writeTools } from "./fake-tools.ts";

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
  for (const file of ["apply.ts", "machine.ts", "settings-merge.ts", "schema-build.ts", "tools.ts"]) cpSync(join(SCRIPTS, file), join(repo, "scripts", file));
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
  "init --scope global --tools antigravity-cli --no-animation "*)
    /bin/mkdir -p "$HOME/.gemini/config/skills/openspec-propose" "$7/openspec" ;;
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
    expect(run(at, ["remove", "--dry-run"]).err).not.toContain("this copy is a worktree");
  });
});

const AGY_BASE = {
  permissions: { allow: ["command(gh pr view)", "read_url(antigravity.google)"], deny: ["read_file(~/.ssh)", "command(gh pr merge)"] },
};
const AGY_IN_PLACE = ["Antigravity CLI 1.5.30", "Antigravity: the nen plugin, 0.1.0"];
const agyHook = (script: string) => ({ matcher: "run_command", hooks: [{ type: "command", command: script, timeout: 10 }] });
const AGY_HOOKS = { "nen-guard": { PreToolUse: [agyHook("bun ./user/antigravity/hooks/guard.ts")] } };

function withAntigravity(at: Machine = machine(), agy = fakeAgy()): Machine {
  write(join(at.repo, "user", "antigravity", "settings.json"), `${JSON.stringify(AGY_BASE, null, 2)}\n`);
  write(join(at.repo, "user", "antigravity", "hooks.json"), `${JSON.stringify(AGY_HOOKS, null, 2)}\n`);
  write(join(at.repo, "skills", "start", "start-agy.ts"), "#!/usr/bin/env bun\n");
  write(join(at.repo, "skills", "orchestrate", "start-agy.ts"), "#!/usr/bin/env bun\n");
  write(join(at.repo, ".antigravity-plugin", "plugin.json"), `${JSON.stringify({ name: "nen", version: "0.1.0" })}\n`);
  writeTools(at.bin, { agy });
  return at;
}

const gemini = (at: Machine) => join(at.home, ".gemini");
const startLauncherLink = (at: Machine) => join(at.home, ".local", "bin", "nen-start");
const startLauncherTarget = (at: Machine) => join(at.repo, "skills", "start", "start-agy.ts");
const launcherLink = (at: Machine) => join(at.home, ".local", "bin", "nen-orchestrate");
const launcherTarget = (at: Machine) => join(at.repo, "skills", "orchestrate", "start-agy.ts");
const rulesManifest = (at: Machine) => join(gemini(at), "config", "rules.json");
const agySettings = (at: Machine) => join(gemini(at), "antigravity-cli", "settings.json");
const hooksFile = (at: Machine) => join(gemini(at), "config", "hooks.json");
const appliedHook = (at: Machine) => agyHook(`bun ${JSON.stringify(join(at.repo, "user", "antigravity", "hooks", "guard.ts"))}`);
const readJson = (path: string) => JSON.parse(readFileSync(path, "utf8"));
const rulesEntries = (at: Machine) => [join(at.repo, "user", "rules"), join(at.repo, "user", "antigravity", "rules")].map((path) => ({ path }));
const agyAdded = (at: Machine) => [
  `~/.local/bin/nen-start -> ${startLauncherTarget(at)}`,
  `~/.local/bin/nen-orchestrate -> ${launcherTarget(at)}`,
  ...rulesEntries(at).map((entry) => `~/.gemini/config/rules.json: entries: ${JSON.stringify(entry)}`),
  `~/.gemini/config/hooks.json: nen-guard.PreToolUse: ${JSON.stringify(appliedHook(at))}`,
  '~/.gemini/antigravity-cli/settings.json: permissions.allow: "command(gh pr view)"',
  '~/.gemini/antigravity-cli/settings.json: permissions.allow: "read_url(antigravity.google)"',
  `~/.gemini/antigravity-cli/settings.json: permissions.deny: "read_file(${at.home}/.ssh)"`,
  '~/.gemini/antigravity-cli/settings.json: permissions.deny: "command(gh pr merge)"',
];
const agyRemoved = (at: Machine) => [
  "~/.local/bin/nen-start",
  "~/.local/bin/nen-orchestrate",
  ...agyAdded(at).slice(2),
];

group("apply with Antigravity", () => {
  test("a machine without agy gets nothing of Antigravity's", () => {
    const at = machine();
    write(join(at.repo, "user", "antigravity", "settings.json"), `${JSON.stringify(AGY_BASE, null, 2)}\n`);
    const { code, out } = run(at);
    expect(code).toBe(0);
    expect(out).not.toContain("Antigravity");
    expect(existsSync(gemini(at))).toBe(false);
  });

  test("a dry run says what it would add to Antigravity's two files and writes nothing", () => {
    const at = withAntigravity();
    const { code, out } = run(at, ["--dry-run"]);
    expect(code).toBe(0);
    expect(out.split("\n").slice(0, 2)).toEqual(["Config folder: ~/.claude (dry run, nothing changes)", "Antigravity's folder: ~/.gemini"]);
    expect(section(out, "Would add:").slice(-agyAdded(at).length)).toEqual(agyAdded(at));
    expect(section(out, "Already in place:")).toEqual([...FAKE_TOOLS_IN_PLACE, ...AGY_IN_PLACE]);
    expect(existsSync(gemini(at))).toBe(false);
    expect(existsSync(startLauncherLink(at))).toBe(false);
    expect(existsSync(launcherLink(at))).toBe(false);
  });

  test("lists the harness rules in the rules manifest and merges the permissions, with the home folder written out", () => {
    const at = withAntigravity();
    const { code, out } = run(at);
    expect(code).toBe(0);
    expect(section(out, "Added:").slice(-agyAdded(at).length)).toEqual(agyAdded(at));
    expect(lstatSync(startLauncherLink(at)).isSymbolicLink()).toBe(true);
    expect(readlinkSync(startLauncherLink(at))).toBe(startLauncherTarget(at));
    expect(lstatSync(launcherLink(at)).isSymbolicLink()).toBe(true);
    expect(readlinkSync(launcherLink(at))).toBe(launcherTarget(at));
    expect(readJson(rulesManifest(at))).toEqual({ entries: rulesEntries(at) });
    expect(readJson(hooksFile(at))).toEqual({ "nen-guard": { PreToolUse: [appliedHook(at)] } });
    expect(readJson(agySettings(at))).toEqual({
      permissions: { allow: AGY_BASE.permissions.allow, deny: [`read_file(${at.home}/.ssh)`, "command(gh pr merge)"] },
    });
  });

  test("a home folder with a dollar sign in its name is written out as it is", () => {
    const at = withAntigravity();
    at.home = join(at.home, "we$&ird");
    mkdirSync(at.home);
    expect(run(at).code).toBe(0);
    expect(readJson(agySettings(at)).permissions.deny[0]).toBe(`read_file(${at.home}/.ssh)`);
  });

  test("when Claude Code's rules link stops the run, Antigravity's files aren't written either", () => {
    const at = withAntigravity();
    write(join(config(at), "rules", "nen", "mine.md"), "# Mine\n");
    const { code, err } = run(at);
    expect(code).toBe(1);
    expect(err).toContain("is a real file or folder, not a link");
    expect(existsSync(gemini(at))).toBe(false);
  });

  test("warns from a worktree when Antigravity is the only tool, since its rules and hooks point into the copy too", () => {
    const at = withAntigravity(machine(join(temp("apply-repo-"), ".claude", "worktrees")));
    expect(run(at, ["--tools=agy", "--dry-run"]).err).toContain("this copy is a worktree");
  });

  test("a second run finds Antigravity's files in place", () => {
    const at = withAntigravity();
    run(at);
    const { code, out } = run(at);
    expect(code).toBe(0);
    expect(titles(out)).toEqual(["Already in place:"]);
    expect(section(out, "Already in place:").slice(-5)).toEqual([
      `~/.local/bin/nen-start -> ${startLauncherTarget(at)}`,
      `~/.local/bin/nen-orchestrate -> ${launcherTarget(at)}`,
      "~/.gemini/config/rules.json, matching the base",
      "~/.gemini/config/hooks.json, matching the base",
      "~/.gemini/antigravity-cli/settings.json, matching the base",
    ]);
  });

  test("a machine applied when the base listed one rules folder gets the second on the next run", () => {
    const at = withAntigravity();
    run(at);
    const [global, antigravityOnly] = rulesEntries(at);
    const record = join(gemini(at), "config", "nen-harness.applied.json");
    const applied = readJson(record).entries.filter((entry: { item?: { path?: string } }) => entry.item?.path !== antigravityOnly.path);
    write(record, `${JSON.stringify({ entries: applied }, null, 2)}\n`);
    write(rulesManifest(at), `${JSON.stringify({ entries: [global] }, null, 2)}\n`);
    const { code, out } = run(at);
    expect(code).toBe(0);
    expect(section(out, "Added:")).toEqual([`~/.gemini/config/rules.json: entries: ${JSON.stringify(antigravityOnly)}`]);
    expect(readJson(rulesManifest(at))).toEqual({ entries: rulesEntries(at) });
  });

  test("keeps the machine's own hooks and a nen hook it switched off, and lists the first", () => {
    const at = withAntigravity();
    const linter = { PostToolUse: [{ matcher: "edit_file", hooks: [{ type: "command", command: "./lint.sh" }] }] };
    const mine = { "my-linter": linter, "nen-guard": { enabled: false } };
    write(hooksFile(at), `${JSON.stringify(mine)}\n`);
    const { code, out } = run(at);
    expect(code).toBe(0);
    expect(readJson(hooksFile(at))).toEqual({ "my-linter": linter, "nen-guard": { enabled: false, PreToolUse: [appliedHook(at)] } });
    expect(readJson(`${hooksFile(at)}.nen-backup`)).toEqual(mine);
    expect(out).toContain("Backup of the previous hooks file: ~/.gemini/config/hooks.json.nen-backup");
    expect(section(out, "On this machine (kept):")).toContain("~/.gemini/config/hooks.json: my-linter, a hook of this machine's own, which runs next to nen's");
    run(at, ["remove"]);
    expect(readJson(hooksFile(at))).toEqual(mine);
  });

  test("keeps what the machine has in both files, and lists it", () => {
    const at = withAntigravity();
    const mine = { entries: [{ path: "/srv/team/rules" }], exclude: ["drafts"] };
    write(rulesManifest(at), `${JSON.stringify(mine)}\n`);
    write(agySettings(at), `${JSON.stringify({ enableTerminalSandbox: true, permissions: { allow: ["command(gh pr merge --squash)"] } })}\n`);
    write(join(gemini(at), "GEMINI.md"), "# Mine\n");
    const { code, out } = run(at);
    expect(code).toBe(0);
    expect(readJson(rulesManifest(at))).toEqual({ entries: [{ path: "/srv/team/rules" }, ...rulesEntries(at)], exclude: ["drafts"] });
    const settings = readJson(agySettings(at));
    expect(settings.enableTerminalSandbox).toBe(true);
    expect(settings.permissions.allow).toEqual(["command(gh pr merge --squash)", ...AGY_BASE.permissions.allow]);
    expect(readJson(`${rulesManifest(at)}.nen-backup`)).toEqual(mine);
    expect(out).toContain("Backup of the previous rules manifest: ~/.gemini/config/rules.json.nen-backup");
    expect(out).toContain("Backup of the previous settings: ~/.gemini/antigravity-cli/settings.json.nen-backup");
    expect(section(out, "On this machine (kept):")).toEqual([
      '! ~/.gemini/antigravity-cli/settings.json: permissions.allow "command(gh pr merge --squash)" never applies: the base denies it with "command(gh pr merge)"',
      "~/.gemini/GEMINI.md, which loads in every session next to nen's rules: check that they agree",
      "~/.gemini/config/rules.json: /srv/team/rules, rules that load next to nen's: check that they agree",
      '! ~/.gemini/antigravity-cli/settings.json: permissions.allow "command(gh pr merge --squash)" isn\'t in the base. bun scripts/apply.ts prune takes it out',
    ]);
  });

  test("a rules manifest that isn't valid JSON stops that file and leaves it untouched", () => {
    const at = withAntigravity();
    write(rulesManifest(at), "{ not json");
    const { code, err } = run(at);
    expect(code).toBe(1);
    expect(err).toContain(`Antigravity's rules manifest ${rulesManifest(at)} isn't valid JSON`);
    expect(readFileSync(rulesManifest(at), "utf8")).toBe("{ not json");
  });

  test("without the nen plugin it leaves the install command for the owner", () => {
    const at = withAntigravity(machine(), fakeAgy([]));
    const { out } = run(at, ["--dry-run"]);
    expect(section(out, "For you to do:")).toEqual([
      "Antigravity: the nen plugin isn't installed. Install it: agy plugin install https://github.com/Krud3/nen-harness",
    ]);
  });

  test("prune leaves Antigravity's permission lists exactly the base's", () => {
    const at = withAntigravity();
    write(agySettings(at), `${JSON.stringify({ agentMode: "auto", permissions: { allow: ["command(ls)"] } })}\n`);
    const { code, out } = run(at, ["prune"]);
    expect(code).toBe(0);
    expect(section(out, "Changed:")).toContain('~/.gemini/antigravity-cli/settings.json: permissions.allow: "command(ls)", pruned: not in the base');
    const settings = readJson(agySettings(at));
    expect(settings.permissions.allow).toEqual(AGY_BASE.permissions.allow);
    expect(settings.agentMode).toBe("auto");
  });

  test("leaves an unrelated file at ~/.local/bin/nen-orchestrate untouched and stops Antigravity setup", () => {
    const at = withAntigravity();
    write(launcherLink(at), "#!/bin/sh\necho mine\n");
    const { code, err } = run(at);
    expect(code).toBe(1);
    expect(err).toContain("is a real file or folder, not a link");
    expect(readFileSync(launcherLink(at), "utf8")).toBe("#!/bin/sh\necho mine\n");
    expect(existsSync(rulesManifest(at))).toBe(false);
  });

  test("remove takes out only what apply added to Antigravity's files, even once agy is gone", () => {
    const at = withAntigravity();
    write(rulesManifest(at), `${JSON.stringify({ entries: [{ path: "/srv/team/rules" }] })}\n`);
    write(agySettings(at), `${JSON.stringify({ agentMode: "auto" })}\n`);
    run(at);
    rmSync(join(at.bin, "agy"));
    const { code, out } = run(at, ["remove"]);
    expect(code).toBe(0);
    expect(out.split("\n")[1]).toBe("Antigravity's folder: ~/.gemini");
    expect(section(out, "Removed:").slice(-agyRemoved(at).length)).toEqual(agyRemoved(at));
    expect(existsSync(startLauncherLink(at))).toBe(false);
    expect(existsSync(launcherLink(at))).toBe(false);
    expect(readJson(rulesManifest(at))).toEqual({ entries: [{ path: "/srv/team/rules" }] });
    expect(readJson(agySettings(at))).toEqual({ agentMode: "auto" });
    expect(existsSync(join(gemini(at), "config", "nen-harness.applied.json"))).toBe(false);
    expect(existsSync(join(gemini(at), "config", "nen-harness.applied.hooks.json"))).toBe(false);
    expect(existsSync(join(gemini(at), "antigravity-cli", "nen-harness.applied.json"))).toBe(false);
  });

  test("remove with agy installed and nothing applied has nothing to remove there", () => {
    const at = withAntigravity();
    const { out } = run(at, ["remove", "--dry-run"]);
    expect(section(out, "Nothing to remove:").slice(-5)).toEqual([
      "~/.local/bin/nen-start",
      "~/.local/bin/nen-orchestrate",
      "~/.gemini/config/rules.json: apply added nothing",
      "~/.gemini/config/hooks.json: apply added nothing",
      "~/.gemini/antigravity-cli/settings.json: apply added nothing",
    ]);
  });
});

const choiceFile = (at: Machine) => join(at.home, ".config", "nen", "tools.json");
const GENERAL_TOOLS_IN_PLACE = [`Bun ${Bun.version}`, "git 2.43.0", "gh 2.45.0", "Node 24.14.1", "OpenSpec 2.3.0", "gitleaks 8.30.1"];
const AGY_SKILLS_ADDED = "~/.gemini/config/skills: OpenSpec's skills, from openspec init --scope global --tools antigravity-cli";

group("apply with a choice of tools", () => {
  test("with no choice saved and no terminal, it sets up what it finds and saves nothing", () => {
    const alone = machine();
    expect(run(alone).out.split("\n")[1]).toBe("Tools: Claude Code, found on this machine. Choose with --tools claude,agy");
    expect(existsSync(choiceFile(alone))).toBe(false);

    const both = withAntigravity();
    expect(run(both).out.split("\n")[2]).toBe("Tools: Claude Code and Antigravity's CLI, found on this machine. Choose with --tools claude,agy");
    expect(existsSync(choiceFile(both))).toBe(false);
  });

  test("--tools saves the choice, and later runs reuse it even when another tool is installed", () => {
    const at = withAntigravity();
    const first = run(at, ["--tools", "claude"]);
    expect(first.code).toBe(0);
    expect(first.out.split("\n")[1]).toBe("Tools: Claude Code, from --tools, saved in ~/.config/nen/tools.json");
    expect(readJson(choiceFile(at))).toEqual({ tools: ["claude"] });

    const second = run(at);
    expect(second.out.split("\n")[1]).toBe("Tools: Claude Code, saved in ~/.config/nen/tools.json");
    expect(second.out).not.toContain("Antigravity");
    expect(existsSync(gemini(at))).toBe(false);
  });

  test("--tools agy sets up Antigravity alone, with none of Claude Code's checks or files", () => {
    const at = withAntigravity();
    const { code, out } = run(at, ["--tools=agy"]);
    expect(code).toBe(0);
    expect(out.split("\n").slice(0, 2)).toEqual(["Antigravity's folder: ~/.gemini", "Tools: Antigravity's CLI, from --tools, saved in ~/.config/nen/tools.json"]);
    expect(section(out, "Already in place:")).toEqual([...GENERAL_TOOLS_IN_PLACE, ...AGY_IN_PLACE]);
    expect(section(out, "Added:")).toEqual([`${SCHEMA}, from OpenSpec 2.3.0's spec-driven`, AGY_SKILLS_ADDED, LOCK_ADDED, ...agyAdded(at)]);
    expect(existsSync(config(at))).toBe(false);
    expect(readJson(rulesManifest(at))).toEqual({ entries: rulesEntries(at) });
    expect(existsSync(join(gemini(at), "config", "skills", "openspec-propose"))).toBe(true);
  });

  test("installs OpenSpec's skills for each tool the machine uses", () => {
    const at = withAntigravity();
    const { out } = run(at, ["--tools", "claude,agy"]);
    expect(section(out, "Added:")).toContain(SKILLS_ADDED);
    expect(section(out, "Added:")).toContain(AGY_SKILLS_ADDED);
    expect(section(run(at).out, "Already in place:")).toContain("~/.gemini/config/skills: 1 of OpenSpec's skills");
  });

  test("a tool left out of a new choice loses what apply added for it", () => {
    const at = withAntigravity();
    run(at, ["--tools", "claude,agy"]);
    const { code, out } = run(at, ["--tools", "claude"]);
    expect(code).toBe(0);
    expect(section(out, "Removed:")).toEqual(agyRemoved(at));
    expect(existsSync(startLauncherLink(at))).toBe(false);
    expect(existsSync(launcherLink(at))).toBe(false);
    expect(existsSync(join(gemini(at), "config", "nen-harness.applied.json"))).toBe(false);
    expect(existsSync(join(gemini(at), "config", "nen-harness.applied.hooks.json"))).toBe(false);
    expect(existsSync(join(gemini(at), "antigravity-cli", "nen-harness.applied.json"))).toBe(false);
    expect(lstatSync(join(config(at), "rules", "nen")).isSymbolicLink()).toBe(true);
    expect(section(run(at).out, "Removed:")).toEqual([]);
  });

  test("leaving Claude Code out takes its link and its settings out, and keeps the machine's own", () => {
    const at = withAntigravity();
    setSettings(at, { theme: "dark" });
    run(at, ["--tools", "claude,agy"]);
    const { code, out } = run(at, ["--tools", "agy"]);
    expect(code).toBe(0);
    expect(section(out, "Removed:")).toEqual([
      "~/.claude/rules/nen",
      '~/.claude/settings.json: env.NEN_TEST = "1"',
      '~/.claude/settings.json: permissions.allow: "Bash(git status)"',
      '~/.claude/settings.json: permissions.deny: "Read(//**/.env)"',
    ]);
    expect(existsSync(join(config(at), "rules", "nen"))).toBe(false);
    expect(readSettings(at)).toEqual({ theme: "dark" });
    expect(readJson(rulesManifest(at))).toEqual({ entries: rulesEntries(at) });
  });

  test("without a saved choice, a tool that is no longer found keeps what apply added for it", () => {
    const at = withAntigravity();
    run(at);
    rmSync(join(at.bin, "agy"));
    const { code, out } = run(at);
    expect(code).toBe(0);
    expect(section(out, "Removed:")).toEqual([]);
    expect(readJson(rulesManifest(at))).toEqual({ entries: rulesEntries(at) });
  });

  test("a chosen tool that isn't installed still gets its files, and the command that installs it", () => {
    const at = machine();
    write(join(at.repo, "user", "antigravity", "settings.json"), `${JSON.stringify(AGY_BASE, null, 2)}\n`);
    write(join(at.repo, "user", "antigravity", "hooks.json"), `${JSON.stringify(AGY_HOOKS, null, 2)}\n`);
    write(join(at.repo, "skills", "start", "start-agy.ts"), "#!/usr/bin/env bun\n");
    write(join(at.repo, "skills", "orchestrate", "start-agy.ts"), "#!/usr/bin/env bun\n");
    const { code, out } = run(at, ["--tools", "claude,agy"]);
    expect(code).toBe(0);
    expect(section(out, "For you to do:")).toContain("Antigravity CLI: missing. Install it: curl -fsSL https://antigravity.google/cli/install.sh | bash");
    expect(readJson(rulesManifest(at))).toEqual({ entries: rulesEntries(at) });
    expect(readJson(hooksFile(at))).toEqual({ "nen-guard": { PreToolUse: [appliedHook(at)] } });
  });

  test("a dry run with --tools shows that choice and saves nothing", () => {
    const at = withAntigravity();
    const { code, out } = run(at, ["--dry-run", "--tools", "agy"]);
    expect(code).toBe(0);
    expect(out.split("\n").slice(0, 2)).toEqual(["Antigravity's folder: ~/.gemini (dry run, nothing changes)", "Tools: Antigravity's CLI, from --tools"]);
    expect(existsSync(choiceFile(at))).toBe(false);
    expect(existsSync(gemini(at))).toBe(false);
  });

  test("a tool the harness doesn't know stops the run before anything is written", () => {
    const at = machine();
    for (const args of [["--tools", "claude,codex"], ["--tools="], ["--tools"]]) {
      const { code, err } = run(at, args);
      expect(code).toBe(2);
      expect(err).toStartWith("Stopped: --tools: ");
    }
    expect(run(at, ["--tools", "claude,codex"]).err).toContain(`"codex" isn't a tool the harness knows. The tools are claude and agy.`);
    expect(existsSync(config(at))).toBe(false);
    expect(existsSync(choiceFile(at))).toBe(false);
  });

  test("a saved choice it can't read stops the run", () => {
    const at = machine();
    write(choiceFile(at), "{ not json");
    const { code, err } = run(at);
    expect(code).toBe(1);
    expect(err).toContain("the saved choice of tools");
    expect(err).toContain("Fix it, delete it, or pass --tools.");
    expect(existsSync(config(at))).toBe(false);
  });

  test("XDG_CONFIG_HOME moves the saved choice", () => {
    const at = machine();
    const elsewhere = temp("apply-xdg-");
    run(at, ["--tools", "claude"], { XDG_CONFIG_HOME: elsewhere });
    expect(readJson(join(elsewhere, "nen", "tools.json"))).toEqual({ tools: ["claude"] });
    expect(existsSync(choiceFile(at))).toBe(false);
  });

  test("remove deletes the saved choice, and takes no --tools", () => {
    const at = machine();
    run(at, ["--tools", "claude"]);
    const refused = run(at, ["remove", "--tools", "claude"]);
    expect(refused.code).toBe(2);
    expect(refused.err).toContain("remove takes no --tools");
    const { code, out } = run(at, ["remove"]);
    expect(code).toBe(0);
    expect(section(out, "Removed:")).toContain("~/.config/nen/tools.json");
    expect(existsSync(choiceFile(at))).toBe(false);
  });
});

group("the harness's own files", () => {
  const repo = join(SCRIPTS, "..");
  const TRIGGERS = ["always_on", "model_decision", "glob", "manual"];

  test("every rule, the global ones and the ones only Antigravity reads, starts with frontmatter that gives Antigravity a valid trigger", () => {
    for (const folder of [join("user", "rules"), join("user", "antigravity", "rules")]) {
      const rules = readdirSync(join(repo, folder)).filter((name) => name.endsWith(".md"));
      expect({ folder, rules: rules.length > 0 }).toEqual({ folder, rules: true });
      for (const name of rules) {
        const rule = join(folder, name);
        const frontmatter = /^---\n([\s\S]*?)\n---\n/.exec(readFileSync(join(repo, rule), "utf8"))?.[1] ?? "";
        const trigger = /^trigger: (\S+)$/m.exec(frontmatter)?.[1];
        expect({ rule, valid: TRIGGERS.includes(trigger ?? "") }).toEqual({ rule, valid: true });
      }
    }
  });

  test("Claude Code's manifest lists every agent in agents/claude, since naming one replaces the folder scan", () => {
    const manifest = readJson(join(repo, ".claude-plugin", "plugin.json"));
    const files = readdirSync(join(repo, "agents", "claude")).filter((name) => name.endsWith(".md")).sort();
    expect([...manifest.agents].sort()).toEqual(files.map((name) => `./agents/claude/${name}`));
  });

  test("Antigravity's agents at agents/*.md mirror agents/claude and use only documented Antigravity tools", () => {
    const KNOWN_TOOLS = new Set(["read_file", "edit_file", "write_file", "run_command", "send_message", "search_web", "ask_question", "update_steps"]);
    const claudeFiles = readdirSync(join(repo, "agents", "claude")).filter((name) => name.endsWith(".md")).sort();
    const agyFiles = readdirSync(join(repo, "agents")).filter((name) => name.endsWith(".md")).sort();
    expect(agyFiles).toEqual(claudeFiles);
    for (const name of agyFiles) {
      const frontmatter = /^---\n([\s\S]*?)\n---\n/.exec(readFileSync(join(repo, "agents", name), "utf8"))?.[1] ?? "";
      expect({ name, subagent: /^subagent: true$/m.test(frontmatter), hiddenAsMain: /^mainAgent: false$/m.test(frontmatter) }).toEqual({
        name,
        subagent: true,
        hiddenAsMain: true,
      });
      const toolsBlock = /^tools:\n((?:  - \S+\n?)+)/m.exec(frontmatter)?.[1] ?? "";
      const tools = toolsBlock
        .split("\n")
        .map((line) => line.replace(/^  - /, "").trim())
        .filter(Boolean);
      expect(tools.length).toBeGreaterThan(0);
      for (const tool of tools) expect({ name, tool, valid: KNOWN_TOOLS.has(tool) }).toEqual({ name, tool, valid: true });
    }
  });

  test("each agent's instructions say the same in both tools, apart from what only Antigravity needs", () => {
    const ONLY_ANTIGRAVITY: [RegExp | string, string][] = [
      [/^- Run `git` commands with `BypassSandbox: true`[^\n]*\n/gm, ""],
      [" Run `git` commands with `BypassSandbox: true` if the worktree's `.git` points outside the sandbox.", ""],
      [" (or from the change worktree if `<worktree>` isn't reachable)", ""],
      ["`git -C <worktree> diff", "`git diff"],
      ["`AGENTS.md` or `CLAUDE.md`", "`CLAUDE.md`"],
      ["another worker implemented", "another subagent implemented"],
    ];
    const instructions = (path: string) =>
      ONLY_ANTIGRAVITY.reduce((text, [from, to]) => text.replaceAll(from, to), readFileSync(path, "utf8").replace(/^---\n[\s\S]*?\n---\n/, ""));
    for (const name of readdirSync(join(repo, "agents", "claude"))) {
      expect({ name, instructions: instructions(join(repo, "agents", name)) }).toEqual({ name, instructions: instructions(join(repo, "agents", "claude", name)) });
    }
  });

  test("orchestrate's SKILL.md body stays under Antigravity's 24,000-byte preloaded skill limit", () => {
    const text = readFileSync(join(repo, "skills", "orchestrate", "SKILL.md"), "utf8");
    const body = text.replace(/^---\n[\s\S]*?\n---\n/, "");
    expect(Buffer.byteLength(body, "utf8")).toBeLessThan(24000);
  });

  test("both plugin manifests carry the same name and version", () => {
    const claude = readJson(join(repo, ".claude-plugin", "plugin.json"));
    const antigravity = readJson(join(repo, ".antigravity-plugin", "plugin.json"));
    expect({ name: antigravity.name, version: antigravity.version }).toEqual({ name: claude.name, version: claude.version });
  });

  test("the plugin's MCP servers are a URL and nothing else, so no key can ride along in a public repo", () => {
    const servers = readJson(join(repo, "mcp_config.json")).mcpServers;
    expect(Object.keys(servers).length).toBeGreaterThan(0);
    for (const [name, server] of Object.entries<Record<string, unknown>>(servers)) {
      expect({ name, keys: Object.keys(server) }).toEqual({ name, keys: ["serverUrl"] });
      expect({ name, https: String(server.serverUrl).startsWith("https://") }).toEqual({ name, https: true });
    }
  });

  test("the Antigravity base allows each server the plugin bundles, under the name Antigravity gives it", () => {
    const plugin = readJson(join(repo, ".antigravity-plugin", "plugin.json")).name;
    const allow: string[] = readJson(join(repo, "user", "antigravity", "settings.json")).permissions.allow;
    for (const server of Object.keys(readJson(join(repo, "mcp_config.json")).mcpServers)) {
      expect(allow).toContain(`mcp(${plugin}_${server}/*)`);
    }
  });

  test("the Antigravity base's file rules start at the home folder or the root, never at a workspace", () => {
    const base = readJson(join(repo, "user", "antigravity", "settings.json"));
    const rules: string[] = [...base.permissions.allow, ...base.permissions.deny];
    const files = rules.filter((rule) => /^(read|write)_file\(/.test(rule));
    expect(files.length).toBeGreaterThan(0);
    for (const rule of files) expect({ rule, anchored: /^\w+\((~\/|\/)/.test(rule) }).toEqual({ rule, anchored: true });
  });
});

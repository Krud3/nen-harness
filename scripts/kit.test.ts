import { afterAll, describe as group, expect, test } from "bun:test";
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { applyItems, KitError, NO_VARIANTS, planKit, type Item, type Tools, type Variants } from "../skills/kit/kit.ts";

const made: string[] = [];
afterAll(() => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
});

function temp(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  made.push(dir);
  return dir;
}

function git(root: string, ...args: string[]): string {
  const result = spawnSync("git", ["-C", root, ...args], { encoding: "utf8" });
  if (result.status !== 0) throw new Error(`git ${args.join(" ")}: ${result.stderr}`);
  return result.stdout;
}

function repo(files: Record<string, string> = {}, remote = "git@github.com:someone/project.git"): string {
  const root = temp("kit-");
  git(root, "init", "-q");
  if (remote) git(root, "remote", "add", "origin", remote);
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}

const ready: Tools = { has: () => true, openspecVersion: () => "2.3.0", schemaBuilt: () => true };

function adds(items: Item[]): string[] {
  return items.flatMap((item) => (item.kind === "add" ? [item.target] : []));
}

function notes(items: Item[]): string {
  return items.flatMap((item) => (item.kind === "note" ? [item.text] : [])).join("\n");
}

function read(root: string, path: string): string {
  return readFileSync(join(root, path), "utf8");
}

function ignored(root: string, path: string): boolean {
  return spawnSync("git", ["-c", "core.excludesFile=/dev/null", "-C", root, "check-ignore", "-q", "--no-index", path]).status === 0;
}

function apply(root: string, tools: Tools = ready, variants: Variants = NO_VARIANTS): void {
  const { failed } = applyItems(planKit(root, tools, variants));
  expect(failed).toEqual([]);
}

function fill(root: string, path: string, steps: string): void {
  const lines = read(root, path).split("\n");
  const start = lines.findIndex((line) => line.startsWith(`echo "${path} has no steps`));
  writeFileSync(join(root, path), [...lines.slice(0, start), steps, ""].join("\n"));
}

async function holdingLock<T>(cache: string, run: () => T): Promise<T> {
  const lock = join(cache, "nen/heavy.lock");
  mkdirSync(dirname(lock), { recursive: true });
  writeFileSync(lock, "");
  const holder = spawn("flock", [lock, "sleep", "1"]);
  await Bun.sleep(200);
  const result = run();
  await new Promise((resolve) => holder.on("close", resolve));
  return result;
}

group("a new repo", () => {
  test("gets every file, and a second run finds nothing to add", () => {
    const root = repo();
    expect(adds(planKit(root, ready))).toEqual([
      ".gitignore",
      ".claude/settings.json",
      "scripts/check.sh",
      ".github/workflows/check.yml",
      ".githooks/pre-commit",
      "core.hooksPath",
    ]);
    apply(root);
    expect(adds(planKit(root, ready))).toEqual([]);

    expect(statSync(join(root, "scripts/check.sh")).mode & 0o777).toBe(0o755);
    expect(statSync(join(root, ".githooks/pre-commit")).mode & 0o777).toBe(0o755);
    expect(git(root, "config", "--get", "core.hooksPath").trim()).toBe(".githooks");
    expect(JSON.parse(read(root, ".claude/settings.json"))).toEqual({
      permissions: { allow: ["Bash(scripts/check.sh *)"] },
    });
    for (const path of [".claude/worktrees/x", ".claude/settings.local.json", "CLAUDE.local.md", ".env", ".env.local"]) {
      expect(ignored(root, path)).toBe(true);
    }
    for (const path of [".env.example", ".claude/settings.json"]) expect(ignored(root, path)).toBe(false);
  });

  test("is told about the parts that need judgment", () => {
    const text = notes(planKit(repo(), ready));
    expect(text).toContain("CLAUDE.md");
    expect(text).toContain("openspec init");
  });
});

group(".gitignore", () => {
  test("keeps what's there and adds only the missing lines", () => {
    const root = repo({ ".gitignore": "node_modules/\n.env" });
    apply(root);
    expect(read(root, ".gitignore")).toBe(
      "node_modules/\n.env\n.claude/worktrees/\n.claude/settings.local.json\nCLAUDE.local.md\n.env*\n!.env.example\n",
    );
  });

  test("adds no .env lines when every .env file is already ignored", () => {
    const root = repo({ ".gitignore": ".env*\n!.env.example\n.claude/worktrees/\n.claude/settings.local.json\nCLAUDE.local.md\n" });
    expect(adds(planKit(root, ready))).not.toContain(".gitignore");
  });

  test("reports a repo that ignores all of .claude/, and leaves the line alone", () => {
    const root = repo({ ".gitignore": ".claude/\n" });
    expect(notes(planKit(root, ready))).toContain("ignores all of .claude/");
    apply(root);
    expect(read(root, ".gitignore").startsWith(".claude/\n")).toBe(true);
  });

  test("reports an ignored .env.example", () => {
    const root = repo({ ".gitignore": ".env*\n" });
    expect(notes(planKit(root, ready))).toContain(".env.example");
  });
});

group(".worktreeinclude", () => {
  test("lists the ignored .env files", () => {
    const root = repo({
      ".gitignore": ".env*\n!.env.example\n",
      ".env": "",
      "apps/web/.env.local": "",
      ".env.example": "",
    });
    expect(adds(planKit(root, ready))).toContain(".worktreeinclude");
    apply(root);
    expect(read(root, ".worktreeinclude")).toBe(".env\napps/web/.env.local\n");
  });

  test("lists a .env file the same run starts ignoring", () => {
    const root = repo({ ".gitignore": "node_modules/\n", ".env.local": "" });
    apply(root);
    expect(read(root, ".worktreeinclude")).toBe(".env.local\n");
    expect(adds(planKit(root, ready))).toEqual([]);
  });

  test("isn't created when there are no ignored .env files", () => {
    expect(adds(planKit(repo(), ready))).not.toContain(".worktreeinclude");
  });

  test("is never rewritten, only reported when it misses a file", () => {
    const root = repo({ ".gitignore": ".env*\n", ".env": "", ".env.local": "", ".worktreeinclude": ".env\n" });
    const items = planKit(root, ready);
    expect(adds(items)).not.toContain(".worktreeinclude");
    expect(notes(items)).toContain(".env.local");
  });
});

group("project settings", () => {
  test("merge into the project's own entries", () => {
    const root = repo({
      ".claude/settings.json": JSON.stringify({ permissions: { allow: ["Bash(bun test *)"] }, env: { A: "1" } }),
    });
    apply(root);
    expect(JSON.parse(read(root, ".claude/settings.json"))).toEqual({
      permissions: { allow: ["Bash(bun test *)", "Bash(scripts/check.sh *)"] },
      env: { A: "1" },
    });
  });

  test("stop the run when the file isn't valid JSON", () => {
    const root = repo({ ".claude/settings.json": "{ nope" });
    expect(() => planKit(root, ready)).toThrow(KitError);
  });

  test("that can't be read are reported, and nothing is written over them", () => {
    const root = repo({ ".claude/settings.json": '{ "env": { "A": "1" } }\n' });
    chmodSync(join(root, ".claude/settings.json"), 0o000);
    const items = planKit(root, ready);
    expect(adds(items)).not.toContain(".claude/settings.json");
    expect(adds(items)).toContain("scripts/check.sh");
    expect(notes(items)).toContain("can't read .claude/settings.json here");
    expect(applyItems(items).failed).toEqual([]);
    chmodSync(join(root, ".claude/settings.json"), 0o644);
    expect(read(root, ".claude/settings.json")).toBe('{ "env": { "A": "1" } }\n');
  });
});

group("existing files", () => {
  test("are never overwritten", () => {
    const root = repo({ "scripts/check.sh": "#!/bin/sh\necho mine\n", ".githooks/pre-commit": "#!/bin/sh\necho hook\n" });
    const items = planKit(root, ready);
    expect(adds(items)).not.toContain("scripts/check.sh");
    expect(adds(items)).not.toContain(".githooks/pre-commit");
    expect(notes(items)).toContain("gitleaks");
    apply(root);
    expect(read(root, "scripts/check.sh")).toBe("#!/bin/sh\necho mine\n");
    expect(read(root, ".githooks/pre-commit")).toBe("#!/bin/sh\necho hook\n");
  });

  test("a check script that isn't executable is reported", () => {
    const root = repo({ "scripts/check.sh": "#!/bin/sh\n" });
    expect(notes(planKit(root, ready))).toContain("isn't executable");
  });
});

group("core.hooksPath", () => {
  test("set to another folder is reported, not changed", () => {
    const root = repo();
    git(root, "config", "core.hooksPath", ".husky");
    const items = planKit(root, ready);
    expect(adds(items)).not.toContain("core.hooksPath");
    expect(notes(items)).toContain(".husky");
  });

  test("a hook in .git/hooks is reported, since hooksPath hides it", () => {
    const root = repo();
    writeFileSync(join(root, ".git/hooks/pre-commit"), "#!/bin/sh\n");
    expect(notes(planKit(root, ready))).toContain(".git/hooks/pre-commit");
  });
});

group("CI workflow", () => {
  test("is added for a repo with no remote yet", () => {
    expect(adds(planKit(repo({}, ""), ready))).toContain(".github/workflows/check.yml");
  });

  test("isn't added for a repo hosted outside GitHub", () => {
    const items = planKit(repo({}, "https://dev.azure.com/org/project/_git/repo"), ready);
    expect(adds(items)).not.toContain(".github/workflows/check.yml");
    expect(notes(items)).toContain("GitHub");
  });
});

group("tools and judgment calls", () => {
  test("a missing gitleaks and an old OpenSpec are reported", () => {
    const text = notes(planKit(repo(), { ...ready, has: (name) => name !== "gitleaks", openspecVersion: () => "1.3.0" }));
    expect(text).toContain("gitleaks isn't installed");
    expect(text).toContain("2.1");
  });

  test("a missing OpenSpec is reported", () => {
    expect(notes(planKit(repo(), { ...ready, has: (name) => name !== "openspec", openspecVersion: () => undefined }))).toContain(
      "OpenSpec isn't installed",
    );
  });

  test("an OpenSpec setup without context or vision is reported", () => {
    const text = notes(planKit(repo({ "openspec/config.yaml": "schema: spec-driven\n" }), ready));
    expect(text).toContain("context");
    expect(text).toContain("openspec/context/vision.md");
    expect(text).not.toContain("openspec init");
  });

  test("an OpenSpec setup on the flow's schema, with context and vision, needs nothing", () => {
    const root = repo({
      "openspec/config.yaml": "schema: tdd-orchestrated\ncontext: |\n  Vision: openspec/context/vision.md\n",
      "openspec/context/vision.md": "# Vision\n",
    });
    expect(notes(planKit(root, ready))).not.toContain("OpenSpec");
    expect(notes(planKit(root, ready))).not.toContain("schema");
  });

  test("a combination of the flow's schema with layers needs nothing", () => {
    const root = repo({
      "openspec/config.yaml": "schema: tdd-orchestrated-docs\ncontext: |\n  Vision: openspec/context/vision.md\n",
      "openspec/context/vision.md": "# Vision\n",
    });
    expect(notes(planKit(root, ready))).not.toContain("schema");
  });

  test("an OpenSpec setup on another schema is reported, without moving it", () => {
    for (const config of ["schema: spec-driven\n", "context: |\n  Vision: openspec/context/vision.md\n"]) {
      const root = repo({ "openspec/config.yaml": config, "openspec/context/vision.md": "# Vision\n" });
      const text = notes(planKit(root, ready));
      expect(text).toContain("uses the spec-driven schema");
      expect(text).toContain("a new repo sets schema: tdd-orchestrated");
      expect(read(root, "openspec/config.yaml")).toBe(config);
    }
  });

  test("a machine without the flow's schema built is told how to build it", () => {
    const text = notes(planKit(repo(), { ...ready, schemaBuilt: () => false }));
    expect(text).toContain("tdd-orchestrated OpenSpec schema isn't built on this machine");
    expect(text).toContain("bun scripts/apply.ts");
  });

  test("leftovers from OpenSpec before 1.0 are reported, since init removes them without asking", () => {
    const block = "<!-- OPENSPEC:START -->\nOpenSpec instructions\n<!-- OPENSPEC:END -->\n";
    const root = repo({
      "openspec/AGENTS.md": "# OpenSpec instructions\n",
      "openspec/specs/auth/spec.md": "# Auth\n",
      ".claude/commands/openspec/proposal.md": "Propose a change\n",
      "CLAUDE.md": `# Project\n\n${block}`,
      "AGENTS.md": block,
    });
    const text = notes(planKit(root, ready));
    expect(text).toContain("before 1.0");
    for (const leftover of [".claude/commands/openspec/", "openspec/AGENTS.md", "CLAUDE.md", "AGENTS.md"]) {
      expect(text).toContain(leftover);
    }
    expect(text).toContain("without asking");
  });

  test("an openspec/project.md from before 1.0 is reported, to move into the context", () => {
    const text = notes(planKit(repo({ "openspec/project.md": "# Project context\n" }), ready));
    expect(text).toContain("openspec/project.md");
    expect(text).toContain("context");
  });

  test("a CLAUDE.md that doesn't mention the check script or the hooks is reported", () => {
    const text = notes(planKit(repo({ "CLAUDE.md": "# Project\n" }), ready));
    expect(text).toContain("scripts/check.sh");
    expect(text).toContain("core.hooksPath");
    expect(text).not.toContain("before 1.0");
  });
});

group("the machine's tools", () => {
  const BOTH = ["claude", "agy"] as const;
  const FILLED = "# Project\n\nscripts/check.sh\ngit config core.hooksPath .githooks\n";
  const frontend: Variants = { ...NO_VARIANTS, frontend: ["src/**/*.{ts,tsx}", "app/**/*.tsx"] };
  const plan = (root: string, uses: readonly ("claude" | "agy")[], variants: Variants = NO_VARIANTS) => planKit(root, ready, variants, [...uses]);
  const write = (root: string, uses: readonly ("claude" | "agy")[], variants: Variants = NO_VARIANTS) => {
    expect(applyItems(plan(root, uses, variants)).failed).toEqual([]);
  };

  test("with Antigravity, a new repo gets a CLAUDE.md that imports AGENTS.md, which is left to draft", () => {
    const root = repo();
    expect(adds(plan(root, BOTH))).toEqual([
      ".gitignore",
      ".claude/settings.json",
      "scripts/check.sh",
      ".github/workflows/check.yml",
      ".githooks/pre-commit",
      "core.hooksPath",
      "CLAUDE.md",
    ]);
    expect(notes(plan(root, BOTH))).toContain("There's no AGENTS.md yet");
    expect(notes(plan(root, BOTH))).not.toContain("There's no CLAUDE.md yet");
    write(root, BOTH);
    expect(read(root, "CLAUDE.md")).toBe("@AGENTS.md\n");
    expect(adds(plan(root, BOTH))).toEqual([]);
    expect(existsSync(join(root, ".agents"))).toBe(false);
  });

  test("once the import is written, AGENTS.md is still the file to draft, and the import isn't taken for the instructions", () => {
    const root = repo({ "CLAUDE.md": "@AGENTS.md\n" });
    const text = notes(plan(root, BOTH));
    expect(text).toContain("There's no AGENTS.md yet: draft one with the owner");
    expect(text).not.toContain("git mv");
    expect(text).not.toContain("CLAUDE.md doesn't");
    const alone = notes(plan(root, ["claude"]));
    expect(alone).toContain("CLAUDE.md imports AGENTS.md, which doesn't exist");
    expect(alone).not.toContain("CLAUDE.md doesn't");
  });

  test("an AGENTS.md that holds the instructions is the file the kit checks", () => {
    const root = repo({ "AGENTS.md": "# Project\n" });
    const text = notes(plan(root, BOTH));
    expect(text).toContain("AGENTS.md doesn't mention scripts/check.sh");
    expect(text).toContain("AGENTS.md doesn't say to run git config core.hooksPath");
    write(root, BOTH);
    expect(read(root, "CLAUDE.md")).toBe("@AGENTS.md\n");
    expect(read(root, "AGENTS.md")).toBe("# Project\n");

    const filled = repo({ "AGENTS.md": FILLED, "CLAUDE.md": "@AGENTS.md\n" });
    expect(notes(plan(filled, BOTH))).not.toContain("AGENTS.md doesn't");
    expect(plan(filled, BOTH)).toContainEqual({ kind: "present", target: "CLAUDE.md" });
  });

  test("an existing CLAUDE.md is never moved or rewritten: the move is left to the owner", () => {
    const root = repo({ "CLAUDE.md": FILLED });
    expect(adds(plan(root, BOTH))).not.toContain("CLAUDE.md");
    expect(notes(plan(root, BOTH))).toContain(
      "Antigravity reads AGENTS.md, and the instructions are in CLAUDE.md: with the owner's OK, move them with git mv CLAUDE.md AGENTS.md, then run the kit again, which adds a CLAUDE.md that imports it.",
    );
    write(root, BOTH);
    expect(read(root, "CLAUDE.md")).toBe(FILLED);
    expect(existsSync(join(root, "AGENTS.md"))).toBe(false);
  });

  test("a CLAUDE.md next to an AGENTS.md it doesn't import is reported, since Claude Code would read only CLAUDE.md", () => {
    const root = repo({ "AGENTS.md": FILLED, "CLAUDE.md": "# Claude\n" });
    expect(notes(plan(root, BOTH))).toContain("CLAUDE.md doesn't import AGENTS.md, so Claude Code reads only CLAUDE.md: put @AGENTS.md on its first line");
    const nested = repo({ "AGENTS.md": FILLED, ".claude/CLAUDE.md": "# Claude\n" });
    expect(notes(plan(nested, BOTH))).toContain("put @../AGENTS.md on its first line");
    expect(notes(plan(repo({ "AGENTS.md": FILLED, ".claude/CLAUDE.md": "@../AGENTS.md\n" }), BOTH))).not.toContain("doesn't import");
  });

  test("the line on a project's plugin belongs to CLAUDE.md, under the import", () => {
    const variants: Variants = { ...NO_VARIANTS, plugins: ["vercel@claude-plugins-official"] };
    const root = repo({ "AGENTS.md": FILLED, "CLAUDE.md": "@AGENTS.md\n" });
    expect(notes(plan(root, BOTH, variants))).toContain("CLAUDE.md doesn't say that a clone without vercel@claude-plugins-official runs claude plugin install");
    const told = repo({ "AGENTS.md": FILLED, "CLAUDE.md": "@AGENTS.md\n\nclaude plugin install vercel@claude-plugins-official --scope project\n" });
    expect(notes(plan(told, BOTH, variants))).not.toContain("claude plugin install");
  });

  test("Claude Code alone, with an AGENTS.md and no CLAUDE.md, also gets the import", () => {
    const root = repo({ "AGENTS.md": FILLED });
    expect(adds(plan(root, ["claude"]))).toContain("CLAUDE.md");
    expect(notes(plan(root, ["claude"]))).not.toContain("There's no CLAUDE.md yet");
    const imported = repo({ "AGENTS.md": "# Project\n", "CLAUDE.md": "@AGENTS.md\n" });
    expect(notes(plan(imported, ["claude"]))).toContain("AGENTS.md doesn't mention scripts/check.sh");
    const apart = repo({ "AGENTS.md": FILLED, "CLAUDE.md": "# Claude\n" });
    expect(notes(plan(apart, ["claude"]))).toContain("CLAUDE.md doesn't mention scripts/check.sh");
  });

  test("with Antigravity, a rule says when it applies next to its paths, and a manifest lists the rules folder", () => {
    const root = repo();
    expect(adds(plan(root, BOTH, frontend))).toContain(".agents/rules.json");
    write(root, BOTH, frontend);
    expect(read(root, ".claude/rules/frontend.md").startsWith(
      '---\npaths:\n  - "src/**/*.{ts,tsx}"\n  - "app/**/*.tsx"\ntrigger: model_decision\n' +
        'description: "The frontend\'s semantic tokens and mockup checklist. Apply when reading or changing files that match src/**/*.{ts,tsx}, app/**/*.tsx."\n---\n',
    )).toBe(true);
    expect(JSON.parse(read(root, ".agents/rules.json"))).toEqual({ entries: [{ path: ".claude/rules" }] });
    expect(adds(plan(root, BOTH, frontend))).toEqual([]);
    expect(notes(plan(root, BOTH, frontend))).not.toContain("has no trigger");
  });

  test("an architecture rule's description names its side and its files", () => {
    const root = repo();
    write(root, BOTH, { ...NO_VARIANTS, backend: ["api/**/*.ts"], backendArchitecture: "hexagonal" });
    expect(read(root, ".claude/rules/architecture-backend.md")).toContain(
      'trigger: model_decision\ndescription: "The backend\'s architecture. Apply when reading or changing files that match api/**/*.ts."\n',
    );
  });

  test("the manifest keeps the project's own entries", () => {
    const root = repo({ ".agents/rules.json": '{ "entries": [{ "path": "docs/rules" }] }\n', ".claude/rules/own.md": "---\ntrigger: always_on\n---\n\n# Own\n" });
    write(root, BOTH);
    expect(JSON.parse(read(root, ".agents/rules.json"))).toEqual({ entries: [{ path: "docs/rules" }, { path: ".claude/rules" }] });
    expect(plan(root, BOTH)).toContainEqual({ kind: "present", target: ".agents/rules.json" });
  });

  test("a manifest that isn't valid JSON stops the run", () => {
    const root = repo({ ".agents/rules.json": "{ not json", ".claude/rules/own.md": "# Own\n" });
    expect(() => plan(root, BOTH)).toThrow(KitError);
  });

  test("a rule Antigravity would drop for its missing trigger is reported", () => {
    const root = repo({
      ".claude/rules/scoped.md": '---\npaths:\n  - "src/**"\n---\n\n# Scoped\n',
      ".claude/rules/bare.md": "# Bare\n",
      ".claude/rules/ready.md": '---\npaths:\n  - "src/**"\ntrigger: model_decision\ndescription: "Apply when changing src."\n---\n\n# Ready\ntrigger: in the body\n',
      ".claude/rules/notes.txt": "not a rule\n",
    });
    const text = notes(plan(root, BOTH));
    expect(text).toContain(".claude/rules/scoped.md has no trigger in its frontmatter, so Antigravity drops it without a message");
    expect(text).toContain(".claude/rules/bare.md has no trigger");
    expect(text).not.toContain("ready.md");
    expect(text).not.toContain("notes.txt");
    expect(notes(plan(root, ["claude"]))).not.toContain("has no trigger");
    expect(adds(plan(root, ["claude"]))).not.toContain(".agents/rules.json");
  });

  test("OpenSpec's init is named with the machine's tools", () => {
    expect(notes(plan(repo(), BOTH))).toContain("run openspec init --tools claude,antigravity-cli, or add --scope project");
    expect(notes(plan(repo(), ["agy"]))).toContain("run openspec init --tools antigravity-cli, or");
    expect(notes(plan(repo({ "openspec/specs/.gitkeep": "" }), BOTH))).toContain("openspec/config.yaml is missing: run openspec init --tools claude,antigravity-cli.");
  });

  test("Antigravity alone gets none of Claude Code's files", () => {
    const root = repo({ ".env": "KEY=value\n" });
    expect(adds(plan(root, ["agy"], frontend))).toEqual([
      ".gitignore",
      "scripts/check.sh",
      ".claude/rules/frontend.md",
      ".agents/rules.json",
      ".github/workflows/check.yml",
      ".githooks/pre-commit",
      "core.hooksPath",
    ]);
    expect(notes(plan(root, ["agy"]))).toContain("There's no AGENTS.md yet");
    const moved = notes(plan(repo({ "CLAUDE.md": FILLED }), ["agy"]));
    expect(moved).toContain("move them with git mv CLAUDE.md AGENTS.md.");
    const variants: Variants = { ...NO_VARIANTS, docker: true, plugins: ["vercel@claude-plugins-official"] };
    const text = notes(plan(repo({ "AGENTS.md": FILLED }), ["agy"], variants));
    expect(text).toContain(".claude/settings.json is Claude Code's, which isn't among this machine's tools, so --docker and --plugin add nothing here.");
    expect(text).not.toContain("claude plugin install");
  });
});

group("the kit's command", () => {
  const KIT = join(import.meta.dir, "..", "skills", "kit", "kit.ts");
  function run(home: string, path: string, args: string[] = []): string {
    const root = repo();
    const result = spawnSync(process.execPath, [KIT, ...args, root], { encoding: "utf8", env: { HOME: home, PATH: path } });
    expect(result.status).toBe(0);
    return result.stdout;
  }
  function binWith(...commands: string[]): string {
    const dir = temp("kit-bin-");
    for (const command of ["git", ...commands]) {
      const real = command === "git" ? Bun.which("git") : undefined;
      writeFileSync(join(dir, command), real ? `#!/bin/sh\nexec ${real} "$@"\n` : "#!/bin/sh\nexit 0\n");
      chmodSync(join(dir, command), 0o755);
    }
    return dir;
  }

  test("says which tools it writes for, and how to choose them when no choice is saved", () => {
    const out = run(temp("kit-home-"), binWith("agy"));
    expect(out.split("\n")[1]).toBe(
      "For Claude Code and Antigravity's CLI, the tools found on this machine. To choose them, run bun scripts/apply.ts --tools claude,agy from a nen-harness clone.",
    );
    expect(out).toContain("CLAUDE.md: imports AGENTS.md");
    expect(run(temp("kit-home-"), binWith()).split("\n")[1]).toStartWith("For Claude Code, the tools found on this machine.");
  });

  test("follows the choice apply saved over what is installed", () => {
    const home = temp("kit-home-");
    mkdirSync(join(home, ".config", "nen"), { recursive: true });
    writeFileSync(join(home, ".config", "nen", "tools.json"), '{ "tools": ["claude"] }\n');
    const out = run(home, binWith("agy"));
    expect(out.split("\n")[1]).toBe("For Claude Code, this machine's tools.");
    expect(out).not.toContain("AGENTS.md");
  });
});

group("check.sh template", () => {
  function checkScript(steps?: string): { root: string; cache: string } {
    const root = repo();
    apply(root);
    if (steps !== undefined) fill(root, "scripts/check.sh", steps);
    return { root, cache: temp("kit-cache-") };
  }

  function run(root: string, cache: string) {
    return spawnSync(join(root, "scripts/check.sh"), { encoding: "utf8", env: { ...process.env, XDG_CACHE_HOME: cache } });
  }

  test("stops until it has steps", () => {
    const { root, cache } = checkScript();
    const result = run(root, cache);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("no steps yet");
  });

  test("runs its steps and stops at the first failure", () => {
    const { root, cache } = checkScript('step "First" true\nstep "Second" false\nstep "Third" true');
    const result = run(root, cache);
    expect(result.status).toBe(1);
    expect(result.stdout).toContain("==> Second");
    expect(result.stdout).not.toContain("==> Third");
    expect(result.stderr).toContain("Check failed at: Second");
  });

  test("waits while another heavy run holds the lock", async () => {
    const { root, cache } = checkScript('step "Only" true');
    const result = await holdingLock(cache, () => run(root, cache));
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("Waiting for another heavy run");
  });
});

group("stack variants", () => {
  const frontend: Variants = { ...NO_VARIANTS, frontend: ["src/**/*.{ts,tsx}", "app/**/*.tsx"] };

  test("--frontend writes a rule scoped to the frontend's files, and a second run finds nothing to add", () => {
    const root = repo();
    expect(adds(planKit(root, ready, frontend))).toContain(".claude/rules/frontend.md");
    apply(root, ready, frontend);
    expect(adds(planKit(root, ready, frontend))).toEqual([]);
    const rule = read(root, ".claude/rules/frontend.md");
    expect(rule.startsWith('---\npaths:\n  - "src/**/*.{ts,tsx}"\n  - "app/**/*.tsx"\n---\n')).toBe(true);
    expect(rule).toContain("semantic tokens");
    expect(rule).toContain("mockup");
  });

  test("--docker allows docker compose, and runs Docker and the check script outside the sandbox", () => {
    const root = repo();
    apply(root, ready, { ...NO_VARIANTS, docker: true });
    expect(JSON.parse(read(root, ".claude/settings.json"))).toEqual({
      permissions: { allow: ["Bash(scripts/check.sh *)", "Bash(docker compose *)"] },
      sandbox: { excludedCommands: ["docker *", "scripts/check.sh *"] },
    });
  });

  test("--dev adds the three dev scripts, executable, allowed and outside the sandbox", () => {
    const root = repo();
    const dev: Variants = { ...NO_VARIANTS, dev: true };
    const scripts = ["scripts/dev/up.sh", "scripts/dev/test.sh", "scripts/dev/clean.sh"];
    expect(adds(planKit(root, ready, dev))).toEqual(expect.arrayContaining(scripts));
    apply(root, ready, dev);
    expect(adds(planKit(root, ready, dev))).toEqual([]);
    for (const script of scripts) expect(statSync(join(root, script)).mode & 0o777).toBe(0o755);
    const settings = JSON.parse(read(root, ".claude/settings.json"));
    expect(settings.permissions.allow).toEqual(["Bash(scripts/check.sh *)", ...scripts.map((script) => `Bash(${script} *)`)]);
    expect(settings.sandbox.excludedCommands).toEqual(["scripts/check.sh *", ...scripts.map((script) => `${script} *`)]);
  });

  test("--docker with --dev lists each sandbox exclusion once", () => {
    const root = repo();
    apply(root, ready, { ...NO_VARIANTS, docker: true, dev: true });
    const excluded: string[] = JSON.parse(read(root, ".claude/settings.json")).sandbox.excludedCommands;
    expect(excluded.filter((entry) => entry === "scripts/check.sh *")).toHaveLength(1);
    expect(excluded).toContain("docker *");
    expect(excluded).toContain("scripts/dev/test.sh *");
  });

  test("--dev reports a CLAUDE.md that doesn't mention the dev scripts", () => {
    const root = repo({ "CLAUDE.md": "# Project\n\nscripts/check.sh\ngit config core.hooksPath .githooks\n" });
    expect(notes(planKit(root, ready, { ...NO_VARIANTS, dev: true }))).toContain("scripts/dev/");
    expect(notes(planKit(root, ready))).not.toContain("scripts/dev/");
  });

  test("--plugin enables the plugin for the project, and CLAUDE.md is told how a clone installs it", () => {
    const root = repo({ "CLAUDE.md": "# Project\n" });
    const variants: Variants = { ...NO_VARIANTS, plugins: ["vercel@claude-plugins-official"] };
    apply(root, ready, variants);
    expect(JSON.parse(read(root, ".claude/settings.json")).enabledPlugins).toEqual({ "vercel@claude-plugins-official": true });
    expect(notes(planKit(root, ready, variants))).toContain("claude plugin install vercel@claude-plugins-official --scope project");
  });

  test("a project that turns a plugin off keeps its value", () => {
    const root = repo({ ".claude/settings.json": JSON.stringify({ enabledPlugins: { "vercel@claude-plugins-official": false } }) });
    const items = planKit(root, ready, { ...NO_VARIANTS, plugins: ["vercel@claude-plugins-official"] });
    expect(notes(items)).toContain("enabledPlugins.vercel@claude-plugins-official is false");
  });

  test("a plugin without its marketplace stops the run", () => {
    expect(() => planKit(repo(), ready, { ...NO_VARIANTS, plugins: ["vercel"] })).toThrow(KitError);
  });

  const hexagonal: Variants = { ...NO_VARIANTS, backend: ["src/**/*.ts", "server/**/*.ts"], backendArchitecture: "hexagonal" };
  const backendPaths = '---\npaths:\n  - "src/**/*.ts"\n  - "server/**/*.ts"\n---\n';
  const fsd: Variants = { ...NO_VARIANTS, frontend: ["web/src/**/*.{ts,tsx}"], frontendArchitecture: "fsd" };
  const frontendPaths = '---\npaths:\n  - "web/src/**/*.{ts,tsx}"\n---\n';

  test("--backend-architecture hexagonal writes the hexagonal rule scoped to the backend's files, and a second run finds nothing to add", () => {
    const root = repo();
    expect(adds(planKit(root, ready, hexagonal))).toContain(".claude/rules/architecture-backend.md");
    apply(root, ready, hexagonal);
    expect(adds(planKit(root, ready, hexagonal))).toEqual([]);
    const rule = read(root, ".claude/rules/architecture-backend.md");
    expect(rule.startsWith(backendPaths)).toBe(true);
    expect(rule).toContain("https://alistair.cockburn.us/hexagonal-architecture/");
    expect(rule).toContain("`adapters/driving/`");
    expect(rule).toContain("`adapters/driven/`");
    expect(rule).toContain("This project's conventions (not from the source)");
  });

  test("--frontend-architecture fsd writes the FSD rule scoped to the frontend's files, next to the frontend rule, and a second run finds nothing to add", () => {
    const root = repo();
    expect(adds(planKit(root, ready, fsd))).toEqual(expect.arrayContaining([".claude/rules/frontend.md", ".claude/rules/architecture-frontend.md"]));
    apply(root, ready, fsd);
    expect(adds(planKit(root, ready, fsd))).toEqual([]);
    const rule = read(root, ".claude/rules/architecture-frontend.md");
    expect(rule.startsWith(frontendPaths)).toBe(true);
    expect(rule).toContain("https://feature-sliced.design/docs/reference/layers");
    for (const layer of ["`app/`", "`pages/`", "`widgets/`", "`features/`", "`entities/`", "`shared/`"]) expect(rule).toContain(layer);
    expect(rule).toContain("@x");
  });

  test("a backend and a frontend get one architecture rule each", () => {
    const root = repo();
    apply(root, ready, { ...hexagonal, frontend: fsd.frontend, frontendArchitecture: "fsd" });
    expect(read(root, ".claude/rules/architecture-backend.md")).toContain("Cockburn");
    expect(read(root, ".claude/rules/architecture-frontend.md")).toContain("Feature-Sliced Design");
  });

  test.each([
    ["backend", { ...hexagonal, backendArchitecture: "framework" }, ".claude/rules/architecture-backend.md", backendPaths],
    ["backend", { ...hexagonal, backendArchitecture: "other" }, ".claude/rules/architecture-backend.md", backendPaths],
    ["frontend", { ...fsd, frontendArchitecture: "framework" }, ".claude/rules/architecture-frontend.md", frontendPaths],
    ["frontend", { ...fsd, frontendArchitecture: "other" }, ".claude/rules/architecture-frontend.md", frontendPaths],
  ] as const)("a %s's framework or other architecture gets a stub scoped to its files, to write with the owner", (_, variants, target, paths) => {
    const root = repo();
    apply(root, ready, variants);
    const rule = read(root, target);
    expect(rule.startsWith(paths)).toBe(true);
    expect(rule).toContain("# Architecture");
    expect(rule).not.toContain("Cockburn");
    expect(rule).not.toContain("Feature-Sliced");
  });

  test("--frontend alone writes the frontend rule and no architecture rule, as for a frontend moving to FSD", () => {
    const root = repo();
    apply(root, ready, { ...NO_VARIANTS, frontend: fsd.frontend });
    expect(existsSync(join(root, ".claude/rules/frontend.md"))).toBe(true);
    expect(existsSync(join(root, ".claude/rules/architecture-frontend.md"))).toBe(false);
  });

  test.each([".claude/rules/architecture-backend.md", ".claude/rules/architecture-frontend.md"])("a project's own %s is kept", (target) => {
    const root = repo({ [target]: "# Ours\n" });
    const variants = { ...hexagonal, frontend: fsd.frontend, frontendArchitecture: "fsd" };
    expect(planKit(root, ready, variants)).toContainEqual({ kind: "present", target });
    apply(root, ready, variants);
    expect(read(root, target)).toBe("# Ours\n");
  });

  test.each([
    ["--backend without --backend-architecture", { ...NO_VARIANTS, backend: ["src/**/*.ts"] }, "--backend needs --backend-architecture"],
    ["--backend-architecture without --backend", { ...NO_VARIANTS, backendArchitecture: "hexagonal" }, "--backend-architecture needs --backend"],
    ["an unknown backend architecture", { ...hexagonal, backendArchitecture: "onion" }, "hexagonal, framework or other"],
    ["an empty backend glob", { ...hexagonal, backend: [" "] }, "--backend needs a glob"],
    ["--frontend-architecture without --frontend", { ...NO_VARIANTS, frontendArchitecture: "fsd" }, "--frontend-architecture needs --frontend"],
    ["an unknown frontend architecture", { ...fsd, frontendArchitecture: "feature-sliced" }, "fsd, framework or other"],
    ["hexagonal for a frontend", { ...fsd, frontendArchitecture: "hexagonal" }, "fsd, framework or other"],
  ])("%s stops the run", (_, variants, message) => {
    expect(() => planKit(repo(), ready, variants)).toThrow(message);
  });
});

group("dev script templates", () => {
  function devRepo(): string {
    const root = repo();
    apply(root, ready, { ...NO_VARIANTS, dev: true });
    return root;
  }

  function dockerBin(responds: boolean): string {
    const bin = temp("kit-bin-");
    writeFileSync(join(bin, "docker"), `#!/bin/sh\nexit ${responds ? 0 : 1}\n`, { mode: 0o755 });
    return bin;
  }

  function run(root: string, script: string, args: string[] = [], options: { responds?: boolean; cache?: string } = {}) {
    const env = { ...process.env, PATH: `${dockerBin(options.responds ?? true)}:${process.env.PATH}`, XDG_CACHE_HOME: options.cache ?? temp("kit-cache-") };
    return spawnSync(join(root, `scripts/dev/${script}.sh`), args, { encoding: "utf8", env, timeout: 10_000 });
  }

  function committedWithWorktree(root: string): string {
    git(root, "config", "user.email", "test@example.com");
    git(root, "config", "user.name", "Test");
    git(root, "add", "scripts");
    git(root, "-c", "core.hooksPath=/dev/null", "commit", "-q", "-m", "scripts");
    const worktree = join(temp("kit-wt-"), "copy");
    git(root, "worktree", "add", "-q", worktree);
    return worktree;
  }

  test("each stops when Docker isn't responding", () => {
    const root = devRepo();
    for (const script of ["up", "test", "clean"]) {
      const result = run(root, script, [], { responds: false });
      expect(result.status).toBe(1);
      expect(result.stderr).toContain("Docker isn't responding");
    }
  });

  test("each stops until it has steps", () => {
    const root = devRepo();
    for (const script of ["up", "test", "clean"]) {
      const result = run(root, script);
      expect(result.status).toBe(1);
      expect(result.stderr).toContain("no steps yet");
    }
  });

  test("up.sh runs only from the main checkout", () => {
    const root = devRepo();
    const worktree = committedWithWorktree(root);
    const result = run(worktree, "up");
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("main checkout");
  });

  test("test.sh names a test database for each checkout", () => {
    const root = devRepo();
    fill(root, "scripts/dev/test.sh", 'echo "$TEST_DB_NAME"');
    const worktree = committedWithWorktree(root);
    const names = [root, worktree].map((checkout) => run(checkout, "test", ["unit"]).stdout.trim());
    for (const name of names) expect(name).toMatch(/^test_[a-z0-9_]+_[0-9a-f]{8}$/);
    expect(names[0]).not.toBe(names[1]);
  });

  test("test.sh takes the lock for the full suite, not for a scoped run", async () => {
    const root = devRepo();
    fill(root, "scripts/dev/test.sh", "echo ran");
    const cache = temp("kit-cache-");
    const scoped = await holdingLock(cache, () => run(root, "test", ["unit"], { cache }));
    expect(scoped.stdout).not.toContain("Waiting");
    const full = await holdingLock(cache, () => run(root, "test", [], { cache }));
    expect(full.status).toBe(0);
    expect(full.stdout).toContain("Waiting for another heavy run");
  });

  test("check.sh that runs test.sh for the full suite doesn't wait on its own lock", () => {
    const root = devRepo();
    fill(root, "scripts/check.sh", 'step "Tests" scripts/dev/test.sh');
    fill(root, "scripts/dev/test.sh", "echo suite-ran");
    const env = { ...process.env, PATH: `${dockerBin(true)}:${process.env.PATH}`, XDG_CACHE_HOME: temp("kit-cache-") };
    const result = spawnSync(join(root, "scripts/check.sh"), { encoding: "utf8", env, timeout: 10_000 });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("suite-ran");
    expect(result.stdout).not.toContain("Waiting");
  });

  test("clean.sh takes only --all", () => {
    const result = run(devRepo(), "clean", ["--everything"]);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain("Usage: scripts/dev/clean.sh [--all]");
  });
});

group("raw color test reference", () => {
  function frontendProject(files: Record<string, string>): string {
    const root = temp("kit-front-");
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), text);
    }
    mkdirSync(join(root, "tests"));
    copyFileSync(join(import.meta.dir, "../skills/kit/templates/no-raw-colors.template.ts"), join(root, "tests/no-raw-colors.test.ts"));
    return root;
  }

  function runTest(root: string) {
    return spawnSync("bun", ["test", "./tests/no-raw-colors.test.ts"], { cwd: root, encoding: "utf8", timeout: 20_000 });
  }

  test("fails on a raw color outside the theme, and names the line", () => {
    const root = frontendProject({
      "src/theme/colors.ts": 'export const primary = "#1a73e8";\n',
      "src/button.tsx": 'export const style = { color: "#fff" };\n',
      "src/card.css": ".card { background: hsl(210 40% 98%); }\n",
    });
    const result = runTest(root);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("button.tsx:1");
    expect(result.stderr).toContain("card.css:1");
    expect(result.stderr).not.toContain("colors.ts");
  });

  test("passes when every color comes from the theme", () => {
    const root = frontendProject({
      "src/theme/colors.ts": 'export const primary = "rgb(26, 115, 232)";\n',
      "src/button.tsx": 'import { primary } from "./theme/colors";\nexport const style = { color: primary };\n',
    });
    expect(runTest(root).status).toBe(0);
  });
});

const TEMPLATES = join(import.meta.dir, "../skills/kit/templates");

function architectureProject(side: "backend" | "frontend", template: string, files: Record<string, string>, edits: [string, string][]): string {
  const root = temp(`kit-${side}-`);
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  let test = readFileSync(join(TEMPLATES, template), "utf8");
  for (const [from, to] of edits) {
    expect(test).toContain(from);
    test = test.replace(from, to);
  }
  mkdirSync(join(root, "tests/architecture"), { recursive: true });
  copyFileSync(join(TEMPLATES, "architecture-imports.template.ts"), join(root, "tests/architecture/imports.ts"));
  writeFileSync(join(root, `tests/architecture/${side}.test.ts`), test);
  return root;
}

function runArchitectureTest(root: string, side: "backend" | "frontend") {
  return spawnSync("bun", ["test", `./tests/architecture/${side}.test.ts`], { cwd: root, encoding: "utf8", timeout: 20_000 });
}

group("hexagonal architecture test reference", () => {
  const HEXAGON = {
    "src/main.ts": 'import { placeOrder } from "./orders/application/place-order";\nimport { orders } from "./orders/adapters/driven/pg";\nimport { routes } from "./orders/adapters/driving/http";\n',
    "src/orders/application/place-order.ts": 'import type { Orders } from "./orders";\nimport { join } from "node:path";\nexport const placeOrder = (orders: Orders) => join("a", "b");\n',
    "src/orders/application/orders.ts": "export interface Orders { save(id: string): void }\n",
    "src/orders/adapters/driving/http.ts": 'import { Hono } from "hono";\nimport { placeOrder } from "../../application/place-order";\nexport const routes = new Hono();\n',
    "src/orders/adapters/driven/client.ts": 'import { Pool } from "pg";\nexport const pool = new Pool();\n',
    "src/orders/adapters/driven/pg.ts": 'import type { Orders } from "../../application/orders";\nimport { pool } from "./client";\nexport const orders: Orders = { save: () => pool };\n',
    "src/orders/application/place-order.test.ts": 'import { orders } from "../adapters/driven/pg";\nimport { placeOrder } from "./place-order";\n',
  };

  function backendProject(files: Record<string, string>, edits: [string, string][] = []): string {
    return architectureProject("backend", "architecture-hexagonal.template.ts", { ...HEXAGON, ...files }, edits);
  }

  function runTest(root: string) {
    return runArchitectureTest(root, "backend");
  }

  test("passes on a hexagon whose dependencies point into the application", () => {
    const result = runTest(backendProject({}));
    expect(result.stderr).toContain("2 pass");
    expect(result.status).toBe(0);
  });

  test("fails when the application imports a driven adapter, and names the line and both parts", () => {
    const root = backendProject({
      "src/orders/application/place-order.ts": 'import type { Orders } from "./orders";\nimport { pool } from "../adapters/driven/client";\n',
    });
    const result = runTest(root);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('src/orders/application/place-order.ts:2: application → adapters/driven ("../adapters/driven/client")');
  });

  test("counts type-only, multi-line, re-exported, dynamic and required imports", () => {
    const root = backendProject({
      "src/orders/application/types.ts": 'import type {\n  Row,\n} from "../adapters/driven/pg";\n',
      "src/orders/application/index.ts": 'export * from "../adapters/driving/http";\n',
      "src/orders/application/lazy.ts": 'export const load = () => import("../adapters/driven/pg");\n',
      "src/orders/application/legacy.ts": 'const pg = require("../adapters/driven/client");\n',
    });
    const result = runTest(root);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('src/orders/application/types.ts:3: application → adapters/driven ("../adapters/driven/pg")');
    expect(result.stderr).toContain('src/orders/application/index.ts:1: application → adapters/driving ("../adapters/driving/http")');
    expect(result.stderr).toContain('src/orders/application/lazy.ts:1: application → adapters/driven ("../adapters/driven/pg")');
    expect(result.stderr).toContain('src/orders/application/legacy.ts:1: application → adapters/driven ("../adapters/driven/client")');
  });

  test("resolves path aliases from a tsconfig.json with comments, relative to the file", () => {
    const root = backendProject({
      "tsconfig.json": '{\n  // aliases\n  "compilerOptions": { "paths": { "@/*": ["./src/*"] } },\n}\n',
      "src/orders/application/place-order.ts": 'import { pool } from "@/orders/adapters/driven/client";\n',
    });
    const result = runTest(root);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('src/orders/application/place-order.ts:1: application → adapters/driven ("@/orders/adapters/driven/client")');
  });

  test("resolves path aliases relative to baseUrl, with the longest prefix winning", () => {
    const root = backendProject({
      "tsconfig.json": '{ "compilerOptions": { "baseUrl": "./src", "paths": { "@/*": ["unused/*"], "@/orders/*": ["orders/*"] } } }\n',
      "src/orders/application/place-order.ts": 'import { pool } from "@/orders/adapters/driven/client";\n',
    });
    const result = runTest(root);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('src/orders/application/place-order.ts:1: application → adapters/driven ("@/orders/adapters/driven/client")');
  });

  test("lets the application import six pure built-in modules and the allowed modules only", () => {
    const files = {
      "src/orders/application/place-order.ts":
        'import { join } from "node:path";\nimport { format } from "util";\nimport { strict } from "node:assert/strict";\nimport { randomUUID } from "node:crypto";\nimport { readFileSync } from "fs";\nimport { Database } from "bun:sqlite";\nimport { Decimal } from "decimal.js/decimal";\nimport { z } from "zod";\n',
    };
    const strict = runTest(backendProject(files));
    expect(strict.status).not.toBe(0);
    expect(strict.stderr).toContain('src/orders/application/place-order.ts:4: application → built-in ("node:crypto")');
    expect(strict.stderr).toContain('src/orders/application/place-order.ts:5: application → built-in ("fs")');
    expect(strict.stderr).toContain('src/orders/application/place-order.ts:6: application → built-in ("bun:sqlite")');
    expect(strict.stderr).toContain('src/orders/application/place-order.ts:7: application → package ("decimal.js/decimal")');
    expect(strict.stderr).toContain('src/orders/application/place-order.ts:8: application → package ("zod")');
    for (const pure of ['("node:path")', '("util")', '("node:assert/strict")']) expect(strict.stderr).not.toContain(pure);

    const allowed = runTest(
      backendProject(files, [['"node:buffer"]', '"node:buffer", "node:crypto", "fs", "bun:sqlite", "decimal.js", "zod"]']]),
    );
    expect(allowed.stderr).toContain("2 pass");
    expect(allowed.status).toBe(0);
  });

  test("fails on a backend file outside every part, unless it's listed as an exception", () => {
    const files = {
      "src/db.ts": 'import { Pool } from "pg";\nexport const pool = new Pool();\n',
      "src/generated/schema.ts": "export type Row = { id: string };\n",
    };
    const strict = runTest(backendProject(files));
    expect(strict.status).not.toBe(0);
    expect(strict.stderr).toContain('"src/db.ts"');
    expect(strict.stderr).toContain('"src/generated/schema.ts"');

    const excepted = runTest(backendProject(files, [["EXCEPTIONS: string[] = []", 'EXCEPTIONS: string[] = ["db.ts", "generated"]']]));
    expect(excepted.status).toBe(0);
  });

  test("keeps the application away from files outside every part, and from startup", () => {
    const root = backendProject(
      {
        "src/generated/schema.ts": "export type Row = { id: string };\n",
        "src/orders/application/place-order.ts": 'import type { Row } from "../../generated/schema";\nimport { start } from "../../main";\n',
      },
      [["EXCEPTIONS: string[] = []", 'EXCEPTIONS: string[] = ["generated"]']],
    );
    const result = runTest(root);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('src/orders/application/place-order.ts:1: application → outside every part ("../../generated/schema")');
    expect(result.stderr).toContain('src/orders/application/place-order.ts:2: application → startup ("../../main")');
  });

  test("across modules, allows application to application and stops a driving adapter reaching a driven one", () => {
    const root = backendProject({
      "src/billing/application/charge.ts": 'import { placeOrder } from "../../orders/application/place-order";\n',
      "src/billing/adapters/driving/http.ts": 'import { orders } from "../../../orders/adapters/driven/pg";\n',
    });
    const result = runTest(root);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('src/billing/adapters/driving/http.ts:1: adapters/driving → adapters/driven ("../../../orders/adapters/driven/pg")');
    expect(result.stderr).not.toContain("charge.ts");
  });
});

group("FSD architecture test reference", () => {
  const FSD_APP = {
    "tsconfig.json": '{ "compilerOptions": { "paths": { "@/*": ["./src/*"] } } }\n',
    "src/app/providers/index.tsx": 'import { HomePage } from "@/pages/home";\nimport { CartPage } from "@/pages/cart";\nexport const routes = [HomePage, CartPage];\n',
    "src/pages/home/index.ts": 'export { HomePage } from "./ui/HomePage";\n',
    "src/pages/home/ui/HomePage.tsx": 'import { AddToCart } from "@/features/add-to-cart";\nimport { Button } from "@/shared/ui";\nimport { title } from "../model/title";\nexport const HomePage = [AddToCart, Button, title];\n',
    "src/pages/home/model/title.ts": 'export const title = "Home";\n',
    "src/pages/cart/index.ts": 'export { CartPage } from "./ui/CartPage";\n',
    "src/pages/cart/ui/CartPage.tsx": 'import { AddToCart } from "../../../features/add-to-cart";\nimport { useQuery } from "@tanstack/react-query";\nexport const CartPage = [AddToCart, useQuery];\n',
    "src/features/add-to-cart/index.ts": 'export { AddToCart } from "./ui/AddToCart";\n',
    "src/features/add-to-cart/ui/AddToCart.tsx": 'import type { Product } from "@/entities/product";\nimport { Button } from "@/shared/ui/index";\nexport const AddToCart = (product?: Product) => [product, Button];\n',
    "src/features/add-to-cart/ui/AddToCart.test.tsx": 'import { title } from "@/pages/home/model/title";\nimport { User } from "@/entities/user/model/user";\n',
    "src/entities/product/index.ts": 'export type { Product } from "./model/product";\n',
    "src/entities/product/model/product.ts": 'import type { User } from "@/entities/user/@x/product";\nexport type Product = { id: string; owner?: User };\n',
    "src/entities/user/index.ts": 'export type { User } from "./model/user";\n',
    "src/entities/user/model/user.ts": "export type User = { id: string };\n",
    "src/entities/user/@x/product.ts": 'export type { User } from "../model/user";\n',
    "src/shared/ui/index.ts": 'export { Button } from "./button";\n',
    "src/shared/ui/button.tsx": 'import { classes } from "../lib";\nexport const Button = classes("button");\n',
    "src/shared/lib/index.ts": 'export { classes } from "./classes";\n',
    "src/shared/lib/classes.ts": "export const classes = (name: string) => name;\n",
  };

  const GENERIC = ["lib/classes", "ui/button"];

  function sharedLists(generic: string[], business: string[] = []): [string, string][] {
    return [
      ["SHARED_GENERIC: string[] = []", `SHARED_GENERIC: string[] = ${JSON.stringify(generic)}`],
      ["SHARED_BUSINESS: string[] = []", `SHARED_BUSINESS: string[] = ${JSON.stringify(business)}`],
    ];
  }

  function fsdProject(files: Record<string, string>, edits: [string, string][] = [], generic = GENERIC, business: string[] = []): string {
    return architectureProject("frontend", "architecture-fsd.template.ts", { ...FSD_APP, ...files }, [...sharedLists(generic, business), ...edits]);
  }

  function runTest(root: string) {
    return runArchitectureTest(root, "frontend");
  }

  test("passes on an app whose imports follow the import rule and the public APIs", () => {
    const result = runTest(fsdProject({}));
    expect(result.stderr).toContain("5 pass");
    expect(result.status).toBe(0);
  });

  test("fails on an import from a higher layer, and names the line, the slices and the reason", () => {
    const root = fsdProject({
      "src/features/add-to-cart/model/after.ts": 'import { CartPage } from "@/pages/cart";\nimport { routes } from "../../../app/providers";\n',
    });
    const result = runTest(root);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('src/features/add-to-cart/model/after.ts:1: features/add-to-cart → pages/cart, a higher layer ("@/pages/cart")');
    expect(result.stderr).toContain('src/features/add-to-cart/model/after.ts:2: features/add-to-cart → app/providers, a higher layer ("../../../app/providers")');
  });

  test("fails on a cross-import between slices on one layer, and allows an entity's @x file only to the entity it names", () => {
    const root = fsdProject({
      "src/pages/home/model/cart.ts": 'export { CartPage } from "@/pages/cart";\n',
      "src/entities/order/index.ts": 'export type { Order } from "./model/order";\n',
      "src/entities/order/model/order.ts": 'import type { User } from "@/entities/user/@x/product";\nimport type { Product } from "@/entities/product";\nexport type Order = { user: User; product: Product };\n',
    });
    const result = runTest(root);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('src/pages/home/model/cart.ts:1: pages/home → pages/cart, a slice on the same layer ("@/pages/cart")');
    expect(result.stderr).toContain('src/entities/order/model/order.ts:1: entities/order → entities/user/@x/product, a slice on the same layer ("@/entities/user/@x/product")');
    expect(result.stderr).toContain('src/entities/order/model/order.ts:2: entities/order → entities/product, a slice on the same layer ("@/entities/product")');
    expect(result.stderr).not.toContain("entities/product/model/product.ts");
  });

  test("fails on an import past a slice's public API, or past a segment's in shared", () => {
    const root = fsdProject({
      "src/pages/home/ui/HomePage.tsx": 'import { AddToCart } from "@/features/add-to-cart/ui/AddToCart";\nexport const HomePage = AddToCart;\n',
      "src/shared/ui/button.tsx": 'import { classes } from "../lib/classes";\nexport const Button = classes("button");\n',
    });
    const result = runTest(root);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('src/pages/home/ui/HomePage.tsx:1: pages/home → features/add-to-cart/ui/AddToCart, past its public API ("@/features/add-to-cart/ui/AddToCart")');
    expect(result.stderr).toContain('src/shared/ui/button.tsx:1: shared/ui → shared/lib/classes, past its public API ("../lib/classes")');
  });

  test("fails on a file outside every layer, slice or segment, unless it's listed as an exception", () => {
    const files = {
      "src/main.tsx": 'import { routes } from "./app/providers";\n',
      "src/features/checkout.ts": "export const checkout = 1;\n",
      "src/entities/user/helpers.ts": "export const helper = 1;\n",
      "src/shared/index.ts": 'export * from "./ui";\n',
      "src/app/App.tsx": "export const App = 1;\n",
      "src/generated/api.ts": "export type Api = {};\n",
    };
    const strict = runTest(fsdProject(files));
    expect(strict.status).not.toBe(0);
    for (const file of Object.keys(files)) expect(strict.stderr).toContain(`"${file}"`);

    const excepted = runTest(
      fsdProject(files, [["EXCEPTIONS: string[] = []", 'EXCEPTIONS: string[] = ["main.tsx", "features/checkout.ts", "entities/user/helpers.ts", "shared/index.ts", "app/App.tsx", "generated"]']]),
    );
    expect(excepted.status).toBe(0);
  });

  test("fails on an import into a file outside every layer, unless it's an exception", () => {
    const files = {
      "src/generated/api.ts": "export type Api = {};\n",
      "src/shared/api/index.ts": 'export type { Api } from "../../generated/api";\n',
    };
    const strict = runTest(fsdProject(files, [["EXCEPTIONS: string[] = []", 'EXCEPTIONS: string[] = ["generated/api.ts"]']], [...GENERIC, "api"]));
    expect(strict.status).toBe(0);
    const stray = runTest(fsdProject({ "src/config.ts": "export const url = 1;\n", "src/shared/api/index.ts": 'export { url } from "../../config";\n' }));
    expect(stray.status).not.toBe(0);
    expect(stray.stderr).toContain('src/shared/api/index.ts:1: shared/api → config, outside every layer ("../../config")');
  });

  test("works with the layers renamed, as Next.js's _app and _pages", () => {
    const renamed = Object.fromEntries(
      Object.entries(FSD_APP).map(([path, text]) => [path.replace("src/app/", "src/_app/").replace("src/pages/", "src/_pages/"), text.replaceAll("@/pages/", "@/_pages/")]),
    );
    const root = architectureProject("frontend", "architecture-fsd.template.ts", renamed, [...sharedLists(GENERIC), ['app: "app", pages: "pages"', 'app: "_app", pages: "_pages"']]);
    const clean = runArchitectureTest(root, "frontend");
    expect(clean.status).toBe(0);
    mkdirSync(join(root, "src/features/add-to-cart/model"), { recursive: true });
    writeFileSync(join(root, "src/features/add-to-cart/model/up.ts"), 'import { HomePage } from "@/_pages/home";\n');
    const up = runArchitectureTest(root, "frontend");
    expect(up.stderr).toContain('src/features/add-to-cart/model/up.ts:1: features/add-to-cart → _pages/home, a higher layer ("@/_pages/home")');
  });

  test("passes the listed violations, and fails on an unlisted one and on a listed one that no longer happens", () => {
    const files = {
      "src/pages/home/model/cart.ts": 'export { CartPage } from "@/pages/cart";\n',
      "src/entities/user/model/session.ts": 'import { AddToCart } from "@/features/add-to-cart";\n',
    };
    const listed = runTest(
      fsdProject(files, [
        ["KNOWN_VIOLATIONS: string[] = []", 'KNOWN_VIOLATIONS: string[] = [\'src/pages/home/model/cart.ts → "@/pages/cart"\', \'src/entities/user/model/session.ts → "@/features/add-to-cart"\']'],
      ]),
    );
    expect(listed.stderr).toContain("5 pass");
    expect(listed.status).toBe(0);

    const unlisted = runTest(fsdProject(files, [["KNOWN_VIOLATIONS: string[] = []", 'KNOWN_VIOLATIONS: string[] = [\'src/pages/home/model/cart.ts → "@/pages/cart"\']']]));
    expect(unlisted.status).not.toBe(0);
    expect(unlisted.stderr).toContain('src/entities/user/model/session.ts:1: entities/user → features/add-to-cart, a higher layer ("@/features/add-to-cart")');
    expect(unlisted.stderr).not.toContain("src/pages/home/model/cart.ts:1");

    const stale = runTest(
      fsdProject({}, [["KNOWN_VIOLATIONS: string[] = []", 'KNOWN_VIOLATIONS: string[] = [\'src/pages/home/model/cart.ts → "@/pages/cart"\']']]),
    );
    expect(stale.status).not.toBe(0);
    expect(stale.stderr).toContain('"src/pages/home/model/cart.ts → "@/pages/cart""');
  });

  test("fails on a module of shared on neither list, and on a listed one that no longer exists", () => {
    const orders = { "src/shared/api/index.ts": 'export { orders } from "./orders";\n', "src/shared/api/orders.ts": "export const orders = 1;\n" };
    const unlisted = runTest(fsdProject(orders));
    expect(unlisted.status).not.toBe(0);
    expect(unlisted.stderr).toContain("shared/api/orders is on neither SHARED_GENERIC nor SHARED_BUSINESS");

    const stale = runTest(fsdProject({}, [], [...GENERIC, "config/env"], ["api/orders"]));
    expect(stale.status).not.toBe(0);
    expect(stale.stderr).toContain("SHARED_GENERIC lists shared/config/env, which no longer exists");
    expect(stale.stderr).toContain("SHARED_BUSINESS lists shared/api/orders, which no longer exists");
  });

  test("passes business code in shared listed as debt in SHARED_BUSINESS, and fails on a module on both lists", () => {
    const orders = { "src/shared/api/index.ts": 'export { orders } from "./orders";\n', "src/shared/api/orders.ts": "export const orders = 1;\n" };
    expect(runTest(fsdProject(orders, [], GENERIC, ["api/orders"])).status).toBe(0);
    const both = runTest(fsdProject(orders, [], [...GENERIC, "api/orders"], ["api/orders"]));
    expect(both.status).not.toBe(0);
    expect(both.stderr).toContain("shared/api/orders is on both SHARED_GENERIC and SHARED_BUSINESS");
  });

  test("takes a segment with only its public API as one module, each folder in a segment as one, and leaves out tests and hidden folders", () => {
    const files = {
      "src/shared/config/index.ts": "export const env = 1;\n",
      "src/shared/i18n/index.ts": 'export { es } from "./es";\n',
      "src/shared/i18n/es/index.ts": 'export { common as es } from "./common";\n',
      "src/shared/i18n/es/common.ts": "export const common = {};\n",
      "src/shared/lib/classes.test.ts": "export {};\n",
      "src/shared/lib/__tests__/more.ts": "export {};\n",
      "src/shared/.claude/.cc-writes/placeholder.ts": "export {};\n",
      "src/shared/ui/.cache/build.ts": "export {};\n",
    };
    const listed = runTest(fsdProject(files, [], [...GENERIC, "config", "i18n/es"]));
    expect(listed.stderr).toContain("5 pass");
    expect(listed.status).toBe(0);
  });
});

group("pre-commit template", () => {
  function hookRepo(): string {
    const root = repo();
    apply(root);
    git(root, "config", "user.email", "test@example.com");
    git(root, "config", "user.name", "Test");
    return root;
  }

  test("stops the commit when gitleaks is missing", () => {
    const root = hookRepo();
    const result = spawnSync(join(root, ".githooks/pre-commit"), {
      cwd: root,
      encoding: "utf8",
      env: { ...process.env, PATH: "/usr/bin:/bin" },
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("gitleaks isn't installed");
  });

  test.skipIf(Bun.which("gitleaks") === null)("blocks a staged secret and lets a clean change through", () => {
    const root = hookRepo();
    const alphabet = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
    const token = `ghp_${[...randomBytes(36)].map((byte) => alphabet[byte % alphabet.length]).join("")}`;
    writeFileSync(join(root, "config.ts"), `export const token = "${token}";\n`);
    git(root, "add", "config.ts");
    expect(spawnSync("git", ["-C", root, "commit", "-q", "-m", "secret"]).status).not.toBe(0);

    git(root, "rm", "-q", "--cached", "config.ts");
    writeFileSync(join(root, "clean.ts"), "export const answer = 42;\n");
    git(root, "add", "clean.ts");
    expect(spawnSync("git", ["-C", root, "commit", "-q", "-m", "clean"]).status).toBe(0);
  });
});

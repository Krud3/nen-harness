import { afterAll, describe as group, expect, test } from "bun:test";
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { applyItems, KitError, planKit, type Item, type Tools } from "../skills/kit/kit.ts";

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

const ready: Tools = { has: () => true, openspecVersion: () => "2.3.0" };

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

function apply(root: string, tools: Tools = ready): void {
  const { failed } = applyItems(planKit(root, tools));
  expect(failed).toEqual([]);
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
    const text = notes(planKit(repo(), { has: (name) => name !== "gitleaks", openspecVersion: () => "1.3.0" }));
    expect(text).toContain("gitleaks isn't installed");
    expect(text).toContain("2.1");
  });

  test("a missing OpenSpec is reported", () => {
    expect(notes(planKit(repo(), { has: (name) => name !== "openspec", openspecVersion: () => undefined }))).toContain(
      "OpenSpec isn't installed",
    );
  });

  test("an OpenSpec setup without context or vision is reported", () => {
    const text = notes(planKit(repo({ "openspec/config.yaml": "schema: spec-driven\n" }), ready));
    expect(text).toContain("context");
    expect(text).toContain("openspec/context/vision.md");
    expect(text).not.toContain("openspec init");
  });

  test("an OpenSpec setup with context and vision needs nothing", () => {
    const root = repo({
      "openspec/config.yaml": "schema: spec-driven\ncontext: |\n  Vision: openspec/context/vision.md\n",
      "openspec/context/vision.md": "# Vision\n",
    });
    expect(notes(planKit(root, ready))).not.toContain("OpenSpec");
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

group("check.sh template", () => {
  function checkScript(steps?: string): { root: string; cache: string } {
    const root = repo();
    apply(root);
    if (steps !== undefined) {
      const lines = read(root, "scripts/check.sh").split("\n");
      writeFileSync(join(root, "scripts/check.sh"), [...lines.slice(0, lines.findIndex((line) => line.startsWith('echo "scripts/check.sh has no steps'))), steps, ""].join("\n"));
    }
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
    const lock = join(cache, "nen/heavy.lock");
    mkdirSync(dirname(lock), { recursive: true });
    writeFileSync(lock, "");
    const holder = spawn("flock", [lock, "sleep", "1"]);
    await Bun.sleep(200);
    const result = run(root, cache);
    await new Promise((resolve) => holder.on("close", resolve));
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("Waiting for another heavy run");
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

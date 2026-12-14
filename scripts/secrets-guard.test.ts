import { afterAll, describe as group, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { decide, deniedPathIn, deniedPaths, envFileIn, machineDeniedPaths } from "../user/antigravity/hooks/secrets-guard.ts";

const REPO = join(import.meta.dir, "..");
const HOME = "/home/someone";
const DENIED = [`${HOME}/.ssh`, `${HOME}/.netrc`, `${HOME}/.config/gh/hosts.yml`];

const made: string[] = [];
afterAll(() => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
});

function command(line: string) {
  return decide({ toolCall: { name: "run_command", args: { CommandLine: line } } }, HOME, DENIED);
}

function file(tool: string, path: string) {
  return decide({ toolCall: { name: tool, args: { Path: path } } }, HOME, DENIED);
}

group("envFileIn", () => {
  test("finds the env files the Claude Code base keeps unread", () => {
    for (const name of [".env", ".env.local", ".env.development", ".env.production", ".env.staging", ".env.test", ".env.production.local"]) {
      expect({ name, found: envFileIn(`cat ${name}`) }).toEqual({ name, found: name });
    }
  });

  test("finds one behind a folder, a quote, a redirect or a wrapper", () => {
    expect(envFileIn("cat ./.env")).toBe(".env");
    expect(envFileIn("cat apps/web/.env.local | head -1")).toBe(".env.local");
    expect(envFileIn(`sh -c 'grep KEY "/srv/app/.env"'`)).toBe(".env");
    expect(envFileIn("sort <.env")).toBe(".env");
    expect(envFileIn("docker compose --env-file=.env.production up")).toBe(".env.production");
    expect(envFileIn("echo done && source .env; echo ok")).toBe(".env");
  });

  test("treats a glob after .env as an env file", () => {
    expect(envFileIn("cat .env*")).toBe(".env*");
    expect(envFileIn("head -1 .env.*")).toBe(".env.*");
  });

  test("leaves the example file and names that only look alike", () => {
    for (const line of [
      "cat .env.example",
      "direnv allow .envrc",
      "cat config.env",
      `node -e "console.log(process.env.HOME)"`,
      "bun run env:check",
      "ls src/environment",
      "printenv PATH",
    ]) {
      expect({ line, found: envFileIn(line) }).toEqual({ line, found: undefined });
    }
  });
});

group("deniedPaths", () => {
  test("keeps the file rules of the deny list, with the home folder written out", () => {
    expect(
      deniedPaths(
        { permissions: { deny: ["read_file(~/.ssh)", "read_file(/etc/secret/)", "command(gh pr merge)", "read_file(~)", "read_url(example.com)"] } },
        HOME,
      ),
    ).toEqual([`${HOME}/.ssh`, "/etc/secret", HOME]);
  });

  test("skips rules that name no absolute path", () => {
    expect(deniedPaths({ permissions: { deny: ["read_file(*)", "read_file(regex:.*key.*)", "read_file(/)", 7] } }, HOME)).toEqual([]);
  });

  test("gives nothing for settings without a deny list", () => {
    for (const settings of [null, {}, { permissions: {} }, { permissions: { deny: "read_file(~/.ssh)" } }]) {
      expect(deniedPaths(settings, HOME)).toEqual([]);
    }
  });
});

group("deniedPathIn", () => {
  test("finds a denied path however the home folder is spelled", () => {
    expect(deniedPathIn("cat ~/.ssh/id_ed25519", HOME, DENIED)).toBe(`${HOME}/.ssh`);
    expect(deniedPathIn("cat $HOME/.ssh/config", HOME, DENIED)).toBe(`${HOME}/.ssh`);
    expect(deniedPathIn('cat "${HOME}/.netrc"', HOME, DENIED)).toBe(`${HOME}/.netrc`);
    expect(deniedPathIn(`ls ${HOME}/.ssh`, HOME, DENIED)).toBe(`${HOME}/.ssh`);
    expect(deniedPathIn("sh -c 'head -1 ~/.config/gh/hosts.yml'", HOME, DENIED)).toBe(`${HOME}/.config/gh/hosts.yml`);
    expect(deniedPathIn("tar czf out.tgz --directory=~/.ssh .", HOME, DENIED)).toBe(`${HOME}/.ssh`);
  });

  test("leaves paths that only start the same and commands that name none", () => {
    for (const line of ["ls ~/.sshfoo", "ls ~/.ssh-backup", "cat ~/.config/gh/config.yml", "ssh -T git@github.com", "git push origin work", "echo a~/.ssh"]) {
      expect({ line, found: deniedPathIn(line, HOME, DENIED) }).toEqual({ line, found: undefined });
    }
  });
});

group("decide", () => {
  test("denies a shell command that names an env file, and says why", () => {
    const decision = command("cat .env");
    expect(decision.decision).toBe("deny");
    expect(decision).toHaveProperty("reason", expect.stringContaining('".env"'));
  });

  test("denies a shell command that names a path the permissions deny", () => {
    const decision = command("cat ~/.ssh/id_ed25519");
    expect(decision.decision).toBe("deny");
    expect(decision).toHaveProperty("reason", expect.stringContaining(`${HOME}/.ssh`));
  });

  test("denies copying over an env file too, since it can't tell a write from a read", () => {
    expect(command("cp .env.example .env").decision).toBe("deny");
  });

  test("allows other shell commands", () => {
    for (const line of ["git status", "cat .env.example", "bun test scripts/", "ssh -T git@github.com"]) {
      expect({ line, ...command(line) }).toEqual({ line, decision: "allow" });
    }
  });

  test("denies reading or editing an env file with the file tools", () => {
    expect(file("read_file", "/repo/.env").decision).toBe("deny");
    expect(file("read_file", "/repo/apps/api/.env.test").decision).toBe("deny");
    expect(file("edit_file", "/repo/.env.local").decision).toBe("deny");
  });

  test("allows the file tools on other files", () => {
    for (const path of ["/repo/.env.example", "/repo/src/env.ts", "/repo/.gitignore", "/repo/.envrc"]) {
      expect({ path, ...file("read_file", path) }).toEqual({ path, decision: "allow" });
    }
  });

  test("leaves an edit whose text, not its path, is an env file's name", () => {
    expect(
      decide({ toolCall: { name: "edit_file", args: { Path: "/repo/.gitignore", Target: "node_modules", Replacement: ".env" } } }, HOME, DENIED),
    ).toEqual({ decision: "allow" });
  });

  test("leaves writing a file and every other tool to Antigravity's own prompt", () => {
    expect(file("write_file", "/repo/.env")).toEqual({ decision: "allow" });
    expect(decide({ toolCall: { name: "invoke_subagent", args: { Prompt: "cat .env" } } }, HOME, DENIED)).toEqual({ decision: "allow" });
  });

  test("allows input it can't read as a tool call", () => {
    for (const input of [null, {}, { toolCall: {} }, { toolCall: { name: "run_command" } }, { toolCall: { name: "run_command", args: { CommandLine: 7 } } }]) {
      expect(decide(input, HOME, DENIED)).toEqual({ decision: "allow" });
    }
  });
});

group("the hook as Antigravity runs it", () => {
  function home(settings?: string) {
    const dir = mkdtempSync(join(tmpdir(), "nen-guard-"));
    made.push(dir);
    if (settings !== undefined) {
      mkdirSync(join(dir, ".gemini", "antigravity-cli"), { recursive: true });
      writeFileSync(join(dir, ".gemini", "antigravity-cli", "settings.json"), settings);
    }
    return dir;
  }

  function run(dir: string, input: string) {
    const result = Bun.spawnSync([process.execPath, join(REPO, "user", "antigravity", "hooks", "secrets-guard.ts")], {
      stdin: Buffer.from(input),
      env: { ...process.env, HOME: dir },
    });
    return { code: result.exitCode, out: result.stdout.toString() };
  }

  const call = (line: string) => JSON.stringify({ toolCall: { name: "run_command", args: { CommandLine: line } }, hookEventName: "PreToolUse" });

  test("reads the machine's own deny list", () => {
    const dir = home(JSON.stringify({ permissions: { deny: ["read_file(~/.ssh)"] } }));
    expect(machineDeniedPaths(dir)).toEqual([`${dir}/.ssh`]);
    const { code, out } = run(dir, call("cat ~/.ssh/id_ed25519"));
    expect(code).toBe(0);
    expect(JSON.parse(out).decision).toBe("deny");
  });

  test("still guards env files on a machine with no settings or broken ones", () => {
    for (const dir of [home(), home("{ not json")]) {
      expect(machineDeniedPaths(dir)).toEqual([]);
      expect(JSON.parse(run(dir, call("cat .env")).out).decision).toBe("deny");
      expect(JSON.parse(run(dir, call("cat ~/.ssh/id_ed25519")).out)).toEqual({ decision: "allow" });
    }
  });

  test("exits with an error on input that isn't JSON, which Antigravity logs and lets through", () => {
    expect(run(home(), "not json").code).not.toBe(0);
  });
});

group("the hooks base", () => {
  const hooks = JSON.parse(readFileSync(join(REPO, "user", "antigravity", "hooks.json"), "utf8"));

  test("runs the guard before the tools that read", () => {
    const [entry] = hooks["nen-secrets-guard"].PreToolUse;
    expect(entry.matcher.split("|").sort()).toEqual(["edit_file", "read_file", "run_command"]);
    const [hook] = entry.hooks;
    expect(hook.type).toBe("command");
    const script = /^bun \.\/(\S+)$/.exec(hook.command)?.[1];
    expect(script).toBeDefined();
    expect(existsSync(join(REPO, script as string))).toBe(true);
  });
});

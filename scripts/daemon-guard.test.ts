import { describe as group, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { decide, sendsOutputToFile } from "../user/antigravity/hooks/daemon-guard.ts";

const REPO = join(import.meta.dir, "..");

function daemon(line: string, args: Record<string, unknown> = { IsDaemon: true }) {
  return decide({ toolCall: { name: "run_command", args: { CommandLine: line, WaitMsBeforeAsync: 2000, ...args } } });
}

group("sendsOutputToFile", () => {
  test("finds a redirection of standard output to a file", () => {
    for (const line of [
      "bun run dev > /tmp/dev.log 2>&1",
      "bun run dev >/dev/null 2>&1",
      "bun run dev >> dev.log",
      "bun run dev &> dev.log",
      "bun run dev 1> dev.log 2> errors.log",
      'log=$(mktemp); echo "$log"; bun run dev > "$log" 2>&1',
      "cd web && bun run dev 2>&1 > dev.log",
    ]) {
      expect({ line, toFile: sendsOutputToFile(line) }).toEqual({ line, toFile: true });
    }
  });

  test("doesn't count what leaves standard output in the task log", () => {
    for (const line of [
      "bun run dev",
      "bun run dev 2>&1",
      "bun run dev 2> errors.log",
      "bun run dev >&2",
      "bun run dev | tee dev.log",
      "bun run dev > >(tee dev.log)",
      "bun test --watch < /dev/null",
    ]) {
      expect({ line, toFile: sendsOutputToFile(line) }).toEqual({ line, toFile: false });
    }
  });
});

group("decide", () => {
  test("denies a daemon whose output stays in the task log, and says how to run it", () => {
    const decision = daemon("bash ./dev-server.sh");
    expect(decision.decision).toBe("deny");
    expect(decision.decision === "deny" && decision.reason).toContain('log=$(mktemp); echo "$log"; <the command> > "$log" 2>&1');
  });

  test("lets a daemon through when its output goes to a file", () => {
    expect(daemon('log=$(mktemp); echo "$log"; bash ./dev-server.sh > "$log" 2>&1')).toEqual({ decision: "allow" });
  });

  test("leaves every command that isn't a daemon alone, redirected or not", () => {
    expect(daemon("bun test", {})).toEqual({ decision: "allow" });
    expect(daemon("bun test", { IsDaemon: false })).toEqual({ decision: "allow" });
    expect(daemon("bun test", { WaitMsBeforeAsync: 500 })).toEqual({ decision: "allow" });
  });

  test("leaves other tools and unexpected input alone", () => {
    expect(decide({ toolCall: { name: "schedule", args: { IsDaemon: true, Prompt: "check the build" } } })).toEqual({ decision: "allow" });
    expect(decide({ toolCall: { name: "run_command" } })).toEqual({ decision: "allow" });
    expect(decide({})).toEqual({ decision: "allow" });
    expect(decide(null)).toEqual({ decision: "allow" });
  });
});

group("the script", () => {
  function run(input: string) {
    const result = Bun.spawnSync([process.execPath, join(REPO, "user", "antigravity", "hooks", "daemon-guard.ts")], { stdin: Buffer.from(input) });
    return { code: result.exitCode, out: result.stdout.toString() };
  }

  const call = (args: Record<string, unknown>) => JSON.stringify({ toolCall: { name: "run_command", args }, hookEventName: "PreToolUse" });

  test("prints its decision for the call Antigravity gives it", () => {
    const denied = run(call({ CommandLine: "bun run dev", IsDaemon: true }));
    expect(denied.code).toBe(0);
    expect(JSON.parse(denied.out).decision).toBe("deny");
    expect(JSON.parse(run(call({ CommandLine: "bun run dev > /tmp/dev.log 2>&1", IsDaemon: true })).out)).toEqual({ decision: "allow" });
    expect(JSON.parse(run(call({ CommandLine: "bun test" })).out)).toEqual({ decision: "allow" });
  });

  test("exits with an error on input that isn't JSON, which Antigravity logs and lets through", () => {
    expect(run("not json").code).not.toBe(0);
  });
});

group("the hooks base", () => {
  const hooks = JSON.parse(readFileSync(join(REPO, "user", "antigravity", "hooks.json"), "utf8"));

  test("runs the guard before a shell command, and before no other tool", () => {
    const [entry] = hooks["nen-daemon-guard"].PreToolUse;
    expect(entry.matcher).toBe("run_command");
    const [hook] = entry.hooks;
    expect(hook.type).toBe("command");
    const script = /^bun \.\/(\S+)$/.exec(hook.command)?.[1];
    expect(script).toBeDefined();
    expect(existsSync(join(REPO, script as string))).toBe(true);
  });
});

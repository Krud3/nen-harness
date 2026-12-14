import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";

export type Decision = { decision: "allow" } | { decision: "deny"; reason: string };

const ALLOW: Decision = { decision: "allow" };
const ENV_FILE = /^\.env(\.(local|development|production|staging|test)|\..+\.local)?$/;
const ENV_IN_COMMAND = /(?<![\w.~-])\.env([\w.*?-]*)/g;
const READING_TOOLS = ["read_file", "edit_file"];

function denyEnv(name: string): Decision {
  return {
    decision: "deny",
    reason: `nen: reading .env files is off, and "${name}" is one. Don't read it another way. If the task needs it, ask the user to run the step.`,
  };
}

export function envFileIn(command: string): string | undefined {
  for (const match of command.matchAll(ENV_IN_COMMAND)) {
    const suffix = match[1].replace(/\.+$/, "");
    if (suffix !== "" && /^[\w-]/.test(suffix)) continue;
    const name = `.env${suffix}`;
    if (/[*?]/.test(suffix) || ENV_FILE.test(name)) return name;
  }
  return undefined;
}

export function deniedPaths(settings: unknown, home: string): string[] {
  const deny = (settings as { permissions?: { deny?: unknown } } | null)?.permissions?.deny;
  if (!Array.isArray(deny)) return [];
  const paths: string[] = [];
  for (const rule of deny) {
    const target = typeof rule === "string" ? /^read_file\((.+)\)$/.exec(rule)?.[1] : undefined;
    if (target === undefined) continue;
    const path = target === "~" || target.startsWith("~/") ? home + target.slice(1) : target;
    if (path.startsWith("/") && path !== "/") paths.push(path.replace(/\/+$/, ""));
  }
  return paths;
}

export function deniedPathIn(command: string, home: string, denied: string[]): string | undefined {
  const text = command
    .replaceAll("${HOME}", home)
    .replaceAll("$HOME", home)
    .replace(/(^|[\s'"=:(<>|;&])~(?=\/|$|[\s'");|&])/g, (_, before: string) => before + home);
  return denied.find((path) => {
    let at = text.indexOf(path);
    while (at !== -1) {
      const next = text[at + path.length];
      if (next === undefined || !/[\w.-]/.test(next)) return true;
      at = text.indexOf(path, at + 1);
    }
    return false;
  });
}

export function decide(input: unknown, home: string, denied: string[]): Decision {
  const call = (input as { toolCall?: { name?: unknown; args?: unknown } } | null)?.toolCall;
  const args = (call?.args ?? {}) as Record<string, unknown>;
  if (call?.name === "run_command") {
    const command = typeof args.CommandLine === "string" ? args.CommandLine : "";
    const env = envFileIn(command);
    if (env !== undefined) return denyEnv(env);
    const path = deniedPathIn(command, home, denied);
    if (path !== undefined) {
      return {
        decision: "deny",
        reason: `nen: this command names ${path}, which your permissions deny reading. Don't read it another way.`,
      };
    }
    return ALLOW;
  }
  if (typeof call?.name === "string" && READING_TOOLS.includes(call.name)) {
    if (typeof args.Path === "string" && ENV_FILE.test(basename(args.Path))) return denyEnv(basename(args.Path));
  }
  return ALLOW;
}

export function machineDeniedPaths(home: string): string[] {
  const file = join(home, ".gemini", "antigravity-cli", "settings.json");
  if (!existsSync(file)) return [];
  try {
    return deniedPaths(JSON.parse(readFileSync(file, "utf8")), home);
  } catch {
    return [];
  }
}

if (import.meta.main) {
  const home = process.env.HOME ?? homedir();
  const input = JSON.parse(await Bun.stdin.text());
  console.log(JSON.stringify(decide(input, home, machineDeniedPaths(home))));
}

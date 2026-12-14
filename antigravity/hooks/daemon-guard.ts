import type { Decision } from "./secrets-guard.ts";

const ALLOW: Decision = { decision: "allow" };
const REDIRECT = /(\d+|&)?>{1,2}\s*(&[\d-]|>?\()?/g;

export function sendsOutputToFile(command: string): boolean {
  for (const [, descriptor, notAFile] of command.matchAll(REDIRECT)) {
    if (notAFile === undefined && (descriptor === undefined || descriptor === "1" || descriptor === "&")) return true;
  }
  return false;
}

export function decide(input: unknown): Decision {
  const call = (input as { toolCall?: { name?: unknown; args?: unknown } } | null)?.toolCall;
  const args = (call?.args ?? {}) as Record<string, unknown>;
  if (call?.name !== "run_command" || args.IsDaemon !== true) return ALLOW;
  if (sendsOutputToFile(typeof args.CommandLine === "string" ? args.CommandLine : "")) return ALLOW;
  return {
    decision: "deny",
    reason:
      'nen: a daemon\'s output goes to a task log that Antigravity writes again in full each second it grows, which wears the disk (antigravity-cli issue 1641). Start it again with its output in a file, and print the file\'s path first: log=$(mktemp); echo "$log"; <the command> > "$log" 2>&1. Read what you need from that file with tail -c 4000.',
  };
}

if (import.meta.main) {
  console.log(JSON.stringify(decide(JSON.parse(await Bun.stdin.text()))));
}

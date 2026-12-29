import { execFileSync } from "node:child_process";
import { equal, isObject, type Json, type JsonObject } from "./settings-merge.ts";

const USAGE = `Usage: bun scripts/check-version.ts [base-ref]

  Fails when the commits since <base-ref> change what Claude Code or
  Antigravity loads from the plugin and the version in
  .claude-plugin/plugin.json didn't go up, or when
  .antigravity-plugin/plugin.json carries a different version.
  <base-ref> defaults to origin/main.`;

export const MANIFEST = ".claude-plugin/plugin.json";
export const ANTIGRAVITY_MANIFEST = ".antigravity-plugin/plugin.json";
export const PLUGIN_FOLDERS = [
  "skills",
  "commands",
  "agents",
  "hooks",
  "output-styles",
  "workflows",
  "themes",
  "monitors",
  "bin",
  "lib",
  "antigravity",
  "rules",
];
export const PLUGIN_FILES = [".mcp.json", ".lsp.json", "hooks.json", "mcp_config.json"];
export const SHARED_FILES = ["scripts/settings-merge.ts", "scripts/tools.ts"];

export type CheckInput = {
  changed: string[];
  baseManifest: JsonObject | undefined;
  headManifest: JsonObject;
  antigravity?: { base: JsonObject | undefined; head: JsonObject | undefined };
};

export type CheckResult = { ok: boolean; lines: string[] };

type Version = { core: number[]; prerelease: string };

export function parseVersion(value: Json | undefined): Version | undefined {
  if (typeof value !== "string") return undefined;
  const match = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(value);
  if (!match) return undefined;
  return { core: [Number(match[1]), Number(match[2]), Number(match[3])], prerelease: match[4] ?? "" };
}

export function compareVersions(a: Version, b: Version): number {
  for (let index = 0; index < 3; index++) {
    if (a.core[index] !== b.core[index]) return a.core[index] - b.core[index];
  }
  if (a.prerelease === b.prerelease) return 0;
  if (a.prerelease === "") return 1;
  if (b.prerelease === "") return -1;
  return a.prerelease < b.prerelease ? -1 : 1;
}

export function pluginFiles(changed: string[]): string[] {
  return changed.filter(
    (file) =>
      PLUGIN_FILES.includes(file) ||
      SHARED_FILES.includes(file) ||
      PLUGIN_FOLDERS.some((folder) => file.startsWith(`${folder}/`)),
  );
}

function withoutVersion(manifest: JsonObject): JsonObject {
  const { version: _version, ...rest } = manifest;
  return rest;
}

function manifestChanged(base: JsonObject | undefined, head: JsonObject | undefined): boolean {
  if (base === undefined || head === undefined) return base !== head;
  return !equal(withoutVersion(base), withoutVersion(head));
}

export function checkVersion({ changed, baseManifest, headManifest, antigravity }: CheckInput): CheckResult {
  const head = parseVersion(headManifest.version);
  if (head === undefined) {
    return { ok: false, lines: [`${MANIFEST} has no valid version: ${JSON.stringify(headManifest.version)}.`] };
  }
  if (antigravity?.head !== undefined && antigravity.head.version !== headManifest.version) {
    return {
      ok: false,
      lines: [
        `${ANTIGRAVITY_MANIFEST} has version ${JSON.stringify(antigravity.head.version)} and ${MANIFEST} has ${JSON.stringify(headManifest.version)}.`,
        "The plugin has one version for both tools: set both manifests to the same one.",
      ],
    };
  }
  if (baseManifest === undefined) {
    return { ok: true, lines: [`${MANIFEST} is new; nothing to compare against.`] };
  }

  const touched = pluginFiles(changed);
  if (manifestChanged(baseManifest, headManifest)) touched.push(MANIFEST);
  if (antigravity !== undefined && manifestChanged(antigravity.base, antigravity.head)) touched.push(ANTIGRAVITY_MANIFEST);
  if (touched.length === 0) {
    return { ok: true, lines: ["No plugin files changed, so no version bump is needed."] };
  }

  const baseVersion = parseVersion(baseManifest.version);
  const from = JSON.stringify(baseManifest.version);
  const to = JSON.stringify(headManifest.version);
  if (baseVersion === undefined || compareVersions(head, baseVersion) > 0) {
    return { ok: true, lines: [`Plugin files changed and the version went from ${from} to ${to}.`] };
  }
  return {
    ok: false,
    lines: [
      `Plugin files changed, but the version went from ${from} to ${to}. Machines keep their copy until it goes up.`,
      `Bump "version" in ${MANIFEST}: a patch for a fix, a minor for a new hatsu, hook, agent or MCP server, a major for a rename or removal that changes what you type.`,
      "Changed plugin files:",
      ...touched.map((file) => `  ${file}`),
    ],
  };
}

function git(args: string[]): string {
  return execFileSync("git", args, { encoding: "utf8" });
}

function manifestAt(ref: string, manifest = MANIFEST): JsonObject | undefined {
  let text: string;
  try {
    text = execFileSync("git", ["show", `${ref}:${manifest}`], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  } catch {
    return undefined;
  }
  const parsed: Json = JSON.parse(text);
  return isObject(parsed) ? parsed : undefined;
}

function main(): void {
  const args = process.argv.slice(2);
  if (args.includes("--help") || args.includes("-h") || args.length > 1) {
    console.log(USAGE);
    process.exitCode = args.length > 1 ? 2 : 0;
    return;
  }
  const baseRef = args[0] ?? "origin/main";
  const changed = git(["diff", "--name-only", `${baseRef}...HEAD`]).split("\n").filter(Boolean);
  const headManifest = manifestAt("HEAD");
  if (headManifest === undefined) {
    console.error(`${MANIFEST} is missing or isn't a JSON object at HEAD.`);
    process.exitCode = 1;
    return;
  }
  const result = checkVersion({
    changed,
    baseManifest: manifestAt(baseRef),
    headManifest,
    antigravity: { base: manifestAt(baseRef, ANTIGRAVITY_MANIFEST), head: manifestAt("HEAD", ANTIGRAVITY_MANIFEST) },
  });
  for (const line of result.lines) (result.ok ? console.log : console.error)(line);
  if (!result.ok) process.exitCode = 1;
}

if (import.meta.main) main();

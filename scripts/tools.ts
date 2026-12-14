import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

export const TOOLS = ["claude", "agy"] as const;
export type Tool = (typeof TOOLS)[number];
export type ToolsEnv = Record<string, string | undefined>;

export const TOOL_NAMES: Record<Tool, string> = { claude: "Claude Code", agy: "Antigravity's CLI" };

const isTool = (name: string): name is Tool => (TOOLS as readonly string[]).includes(name);

export function choiceFile(env: ToolsEnv, home: string): string {
  return join(env.XDG_CONFIG_HOME || join(home, ".config"), "nen", "tools.json");
}

export function parseTools(text: string): Tool[] | string {
  const names = text
    .split(",")
    .map((name) => name.trim())
    .filter((name) => name !== "");
  const unknown = names.filter((name) => !isTool(name));
  if (unknown.length > 0) return `${unknown.map((name) => `"${name}"`).join(" and ")} isn't a tool the harness knows. The tools are ${TOOLS.join(" and ")}.`;
  if (names.length === 0) return `name at least one tool: ${TOOLS.join(" or ")}.`;
  return TOOLS.filter((tool) => names.includes(tool));
}

export function readChoice(file: string): Tool[] | undefined | string {
  if (!existsSync(file)) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    return `the saved choice of tools ${file} isn't valid JSON (${(error as Error).message}).`;
  }
  const tools = (parsed as { tools?: unknown } | null)?.tools;
  if (!Array.isArray(tools) || tools.some((tool) => typeof tool !== "string")) return `the saved choice of tools ${file} isn't in the expected shape.`;
  const chosen = parseTools(tools.join(","));
  return typeof chosen === "string" ? `the saved choice of tools ${file}: ${chosen}` : chosen;
}

export function saveChoice(file: string, tools: Tool[]): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify({ tools }, null, 2)}\n`);
}

export function defaultTools(env: ToolsEnv): Tool[] {
  return TOOLS.filter((tool) => tool === "claude" || Bun.which(tool, { PATH: env.PATH ?? "" }) !== null);
}

export function machineChoice(env: ToolsEnv, home: string): { tools: Tool[]; saved: boolean } {
  const saved = readChoice(choiceFile(env, home));
  return Array.isArray(saved) ? { tools: saved, saved: true } : { tools: defaultTools(env), saved: false };
}

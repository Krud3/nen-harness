import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";

export const DEFAULT_WIKI_DIR = "docs/wiki";
export const DEFAULT_MAX_LINES = 200;

const USAGE = `Usage: bun lib/wiki.ts check [repo] [options]

  Check the repository's wiki under docs/wiki:
  - fails (exit 1) when docs/wiki or docs/wiki/index.md is missing, any
    Markdown link targets a missing file or folder, or any page isn't
    reachable from docs/wiki/index.md;
  - warns (still exit 0) when a page exceeds the line budget.

Options:
  --wiki <dir>       Wiki folder relative to the repo root. Default: ${DEFAULT_WIKI_DIR}.
  --max-lines <n>    Soft line limit per page. Default: ${DEFAULT_MAX_LINES}.
  --json             Print JSON.`;

export type BrokenLink = { file: string; line: number; target: string; reason: string };
export type OversizedPage = { file: string; lines: number; maxLines: number };
export type WikiReport = {
  ok: boolean;
  wikiDir: string;
  pages: string[];
  brokenLinks: BrokenLink[];
  orphans: string[];
  oversized: OversizedPage[];
  error?: string;
};

type ExtractedLink = { line: number; target: string };

const FENCE = /^ {0,3}(`{3,}|~{3,})/;
const SCHEME = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;
const LINK = /!?\[[^\]]*\]\(([^)\n]+)\)/g;

function stripInlineCode(line: string): string {
  let result = "";
  let index = 0;
  while (index < line.length) {
    if (line[index] !== "`") {
      result += line[index];
      index += 1;
      continue;
    }
    let ticks = 0;
    while (index + ticks < line.length && line[index + ticks] === "`") ticks += 1;
    const close = line.indexOf("`".repeat(ticks), index + ticks);
    if (close === -1) {
      result += line.slice(index, index + ticks);
      index += ticks;
    } else {
      index = close + ticks;
    }
  }
  return result;
}

function parseLinkTarget(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith("<")) {
    const end = trimmed.indexOf(">");
    return end === -1 ? trimmed.slice(1).trim() : trimmed.slice(1, end).trim();
  }
  const space = trimmed.search(/\s/);
  return space === -1 ? trimmed : trimmed.slice(0, space);
}

export function extractLinks(markdown: string): ExtractedLink[] {
  const found: ExtractedLink[] = [];
  let fenceChar: string | null = null;
  let fenceLen = 0;

  markdown.split(/\r?\n/).forEach((rawLine, idx) => {
    const match = FENCE.exec(rawLine);
    if (match) {
      const marker = match[1]!;
      if (fenceChar === null) {
        fenceChar = marker[0]!;
        fenceLen = marker.length;
        return;
      }
      if (marker[0] === fenceChar && marker.length >= fenceLen && rawLine.slice(match[0].length).trim() === "") {
        fenceChar = null;
        fenceLen = 0;
        return;
      }
    }
    if (fenceChar !== null) return;

    const clean = stripInlineCode(rawLine);
    for (const hit of clean.matchAll(LINK)) {
      const target = parseLinkTarget(hit[1]!);
      if (target !== "") found.push({ line: idx + 1, target });
    }
  });

  return found;
}

function collectMarkdown(dir: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...collectMarkdown(full));
    else if (entry.isFile() && entry.name.endsWith(".md")) found.push(full);
  }
  return found.sort();
}

function countLines(text: string): number {
  if (text === "") return 0;
  return text.replace(/\r?\n$/, "").split(/\r?\n/).length;
}

function within(outer: string, inner: string): boolean {
  return inner === outer || inner.startsWith(`${outer}${sep}`);
}

function toPosix(path: string): string {
  return path.split(sep).join("/");
}

function decodeTarget(path: string): string {
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

export function checkWiki(root: string, options: { wikiDir?: string; maxLines?: number } = {}): WikiReport {
  const repoRoot = resolve(root);
  const wikiDir = options.wikiDir ?? DEFAULT_WIKI_DIR;
  const maxLines = options.maxLines ?? DEFAULT_MAX_LINES;
  const wikiAbs = resolve(repoRoot, wikiDir);

  if (!within(repoRoot, wikiAbs)) {
    return { ok: false, wikiDir, pages: [], brokenLinks: [], orphans: [], oversized: [], error: `${wikiDir} points outside the repository.` };
  }
  if (!existsSync(wikiAbs) || !statSync(wikiAbs).isDirectory()) {
    return { ok: false, wikiDir, pages: [], brokenLinks: [], orphans: [], oversized: [], error: `${wikiDir} does not exist.` };
  }

  const indexAbs = join(wikiAbs, "index.md");
  const pagePaths = collectMarkdown(wikiAbs);
  const pages = pagePaths.map((path) => toPosix(relative(repoRoot, path)));

  if (!existsSync(indexAbs) || !statSync(indexAbs).isFile()) {
    return { ok: false, wikiDir, pages, brokenLinks: [], orphans: [], oversized: [], error: `${toPosix(relative(repoRoot, indexAbs))} is missing.` };
  }

  const pageSet = new Set(pagePaths);
  const edges = new Map<string, Set<string>>(pagePaths.map((path) => [path, new Set()]));
  const brokenLinks: BrokenLink[] = [];
  const oversized: OversizedPage[] = [];

  for (const page of pagePaths) {
    const relPage = toPosix(relative(repoRoot, page));
    const text = readFileSync(page, "utf8");
    const lines = countLines(text);
    if (lines > maxLines) oversized.push({ file: relPage, lines, maxLines });

    for (const { line, target } of extractLinks(text)) {
      if (target.startsWith("#") || SCHEME.test(target)) continue;
      const withoutFragment = target.split("#", 1)[0]!.split("?", 1)[0]!;
      if (withoutFragment === "") continue;
      const decoded = decodeTarget(withoutFragment);
      const resolved = decoded.startsWith("/") ? resolve(repoRoot, decoded.slice(1)) : resolve(dirname(page), decoded);

      if (!within(repoRoot, resolved)) {
        brokenLinks.push({ file: relPage, line, target, reason: "points outside the repository" });
        continue;
      }
      if (!existsSync(resolved)) {
        brokenLinks.push({ file: relPage, line, target, reason: "target does not exist" });
        continue;
      }
      if (!within(wikiAbs, resolved)) continue;

      if (statSync(resolved).isDirectory()) {
        const dirIndex = join(resolved, "index.md");
        if (pageSet.has(dirIndex)) edges.get(page)!.add(dirIndex);
      } else if (pageSet.has(resolved)) {
        edges.get(page)!.add(resolved);
      }
    }
  }

  const visited = new Set<string>([indexAbs]);
  const queue = [indexAbs];
  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const next of edges.get(current) ?? []) {
      if (visited.has(next)) continue;
      visited.add(next);
      queue.push(next);
    }
  }

  const orphans = pagePaths.filter((path) => !visited.has(path)).map((path) => toPosix(relative(repoRoot, path)));
  const ok = brokenLinks.length === 0 && orphans.length === 0;
  return { ok, wikiDir, pages, brokenLinks, orphans, oversized };
}

type CliOptions = { repo: string; wikiDir: string; maxLines: number; json: boolean };

function parseCli(argv: string[]): CliOptions | "help" | string {
  const positional: string[] = [];
  let wikiDir = DEFAULT_WIKI_DIR;
  let maxLines = DEFAULT_MAX_LINES;
  let json = false;

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]!;
    if (arg === "--help" || arg === "-h") return "help";
    if (arg === "--json") {
      json = true;
      continue;
    }
    if (arg === "--wiki" || arg.startsWith("--wiki=")) {
      const value = arg === "--wiki" ? argv[++index] : arg.slice("--wiki=".length);
      if (!value || value.startsWith("--")) return "--wiki needs a folder path.";
      wikiDir = value;
      continue;
    }
    if (arg === "--max-lines" || arg.startsWith("--max-lines=")) {
      const value = arg === "--max-lines" ? argv[++index] : arg.slice("--max-lines=".length);
      const parsed = Number(value);
      if (!value || !Number.isInteger(parsed) || parsed < 1) return "--max-lines needs a positive integer.";
      maxLines = parsed;
      continue;
    }
    if (arg.startsWith("--")) return `Unknown option ${arg}.`;
    positional.push(arg);
  }

  const [command, repo, ...extra] = positional;
  if (command !== "check") return "Give the command: check.";
  if (extra.length > 0) return `Unexpected argument ${extra[0]}.`;
  return { repo: repo ?? process.cwd(), wikiDir, maxLines, json };
}

function main(): number {
  const parsed = parseCli(process.argv.slice(2));
  if (parsed === "help") {
    console.log(USAGE);
    return 0;
  }
  if (typeof parsed === "string") {
    console.error(`${parsed}\n\n${USAGE}`);
    return 2;
  }

  const report = checkWiki(parsed.repo, { wikiDir: parsed.wikiDir, maxLines: parsed.maxLines });
  if (parsed.json) {
    console.log(JSON.stringify(report, null, 2));
    return report.ok ? 0 : 1;
  }

  if (report.error !== undefined) {
    console.error(`Wiki check failed: ${report.error}`);
    return 1;
  }

  console.log(`Wiki check (${report.wikiDir}): ${report.pages.length} page${report.pages.length === 1 ? "" : "s"}.`);
  if (report.brokenLinks.length > 0) {
    console.log(`Broken links (${report.brokenLinks.length}):`);
    for (const item of report.brokenLinks) console.log(`  ${item.file}:${item.line} -> ${item.target} (${item.reason})`);
  }
  if (report.orphans.length > 0) {
    console.log(`Orphan pages not reachable from ${report.wikiDir}/index.md (${report.orphans.length}):`);
    for (const page of report.orphans) console.log(`  ${page}`);
  }
  if (report.oversized.length > 0) {
    console.log(`Size warnings (${report.oversized.length}):`);
    for (const item of report.oversized) {
      console.log(`  ${item.file}: ${item.lines} lines (limit ${item.maxLines}) — trim detail that belongs in code/tests, or split into a folder with its own index.md.`);
    }
  }
  if (report.ok && report.oversized.length === 0) console.log("All links resolve and every page is reachable.");
  return report.ok ? 0 : 1;
}

if (import.meta.main) process.exitCode = main();

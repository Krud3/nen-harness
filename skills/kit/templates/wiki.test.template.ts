import { expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";

const ROOT = resolve(import.meta.dir, "..");
const WIKI = join(ROOT, "docs", "wiki");
const INDEX = join(WIKI, "index.md");
const FENCE = /^ {0,3}(`{3,}|~{3,})/;
const SCHEME = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;
const LINK = /!?\[[^\]]*\]\(([^)\n]+)\)/g;

function stripInlineCode(line: string): string {
  let out = "";
  let index = 0;
  while (index < line.length) {
    if (line[index] !== "`") {
      out += line[index];
      index += 1;
      continue;
    }
    let ticks = 0;
    while (index + ticks < line.length && line[index + ticks] === "`") ticks += 1;
    const close = line.indexOf("`".repeat(ticks), index + ticks);
    if (close === -1) {
      out += line.slice(index, index + ticks);
      index += ticks;
    } else {
      index = close + ticks;
    }
  }
  return out;
}

function parseTarget(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith("<")) {
    const end = trimmed.indexOf(">");
    return end === -1 ? trimmed.slice(1).trim() : trimmed.slice(1, end).trim();
  }
  const space = trimmed.search(/\s/);
  return space === -1 ? trimmed : trimmed.slice(0, space);
}

function extractLinks(markdown: string): { line: number; target: string }[] {
  const found: { line: number; target: string }[] = [];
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
    for (const hit of stripInlineCode(rawLine).matchAll(LINK)) {
      const target = parseTarget(hit[1]!);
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

function within(outer: string, inner: string): boolean {
  return inner === outer || inner.startsWith(`${outer}${sep}`);
}

function toPosix(path: string): string {
  return path.split(sep).join("/");
}

function decode(path: string): string {
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

function inspectWiki() {
  expect(existsSync(WIKI) && statSync(WIKI).isDirectory()).toBe(true);
  expect(existsSync(INDEX) && statSync(INDEX).isFile()).toBe(true);

  const pages = collectMarkdown(WIKI);
  const pageSet = new Set(pages);
  const edges = new Map<string, Set<string>>(pages.map((page) => [page, new Set()]));
  const broken: string[] = [];

  for (const page of pages) {
    const relPage = toPosix(relative(ROOT, page));
    for (const { line, target } of extractLinks(readFileSync(page, "utf8"))) {
      if (target.startsWith("#") || SCHEME.test(target)) continue;
      const clean = target.split("#", 1)[0]!.split("?", 1)[0]!;
      if (clean === "") continue;
      const decoded = decode(clean);
      const resolved = decoded.startsWith("/") ? resolve(ROOT, decoded.slice(1)) : resolve(dirname(page), decoded);
      if (!within(ROOT, resolved)) {
        broken.push(`${relPage}:${line} -> ${target} (points outside the repository)`);
        continue;
      }
      if (!existsSync(resolved)) {
        broken.push(`${relPage}:${line} -> ${target} (target does not exist)`);
        continue;
      }
      if (!within(WIKI, resolved)) continue;
      if (statSync(resolved).isDirectory()) {
        const dirIndex = join(resolved, "index.md");
        if (pageSet.has(dirIndex)) edges.get(page)!.add(dirIndex);
      } else if (pageSet.has(resolved)) {
        edges.get(page)!.add(resolved);
      }
    }
  }

  const visited = new Set<string>([INDEX]);
  const queue = [INDEX];
  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const next of edges.get(current) ?? []) {
      if (visited.has(next)) continue;
      visited.add(next);
      queue.push(next);
    }
  }

  const orphans = pages.filter((page) => !visited.has(page)).map((page) => toPosix(relative(ROOT, page)));
  return { broken, orphans };
}

test("every Markdown link in docs/wiki resolves", () => {
  expect(inspectWiki().broken).toEqual([]);
});

test("every page in docs/wiki is reachable from docs/wiki/index.md", () => {
  expect(inspectWiki().orphans).toEqual([]);
});

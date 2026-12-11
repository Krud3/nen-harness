import { expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { builtinModules } from "node:module";
import { dirname, join, relative, resolve, sep } from "node:path";

const ROOT = join(import.meta.dir, "..");
const BACKEND = join(ROOT, "src");
const STARTUP: string[] = ["main.ts"];
const EXCEPTIONS: string[] = [];
const MODULES_THE_APPLICATION_MAY_IMPORT: string[] = ["node:path", "node:url", "node:util", "node:events", "node:assert", "node:buffer"];
const TSCONFIG = join(ROOT, "tsconfig.json");

type Part = "application" | "adapters/driving" | "adapters/driven" | "startup";
const FOLDERS: Part[] = ["application", "adapters/driving", "adapters/driven"];
const MAY_IMPORT: Record<Part, Part[]> = {
  application: ["application"],
  "adapters/driving": ["application", "adapters/driving"],
  "adapters/driven": ["application", "adapters/driven"],
  startup: ["application", "adapters/driving", "adapters/driven", "startup"],
};

const SOURCE = /\.[cm]?[jt]sx?$/;
const TEST = /\.(?:test|spec)\.[cm]?[jt]sx?$/;
const IMPORTS = [/\b(?:import|export)\s+(?:[^'"`;]*?\bfrom\s*)?(["'])([^"'\n]+)\1/g, /\b(?:import|require)\s*\(\s*(["'])([^"'\n]+)\1\s*\)/g];

type Alias = { prefix: string; suffix: string; wildcard: boolean; target: string };
const tsconfig = existsSync(TSCONFIG) ? (await import(TSCONFIG)).default : {};
const base = resolve(dirname(TSCONFIG), tsconfig.compilerOptions?.baseUrl ?? ".");
const ALIASES: Alias[] = Object.entries<string[]>(tsconfig.compilerOptions?.paths ?? {}).map(([pattern, targets]) => {
  const [prefix = "", suffix = ""] = pattern.split("*");
  return { prefix, suffix, wildcard: pattern.includes("*"), target: resolve(base, targets[0] ?? "") };
});

const posix = (path: string) => path.split(sep).join("/");
const bare = (path: string) => path.replace(SOURCE, "");
const excepted = (rel: string) => EXCEPTIONS.some((entry) => rel === entry || rel.startsWith(`${entry}/`));
const builtIn = (specifier: string) => specifier.startsWith("node:") || specifier.startsWith("bun:") || specifier === "bun" || builtinModules.includes(specifier);
const moduleName = (specifier: string) => specifier.split("/").slice(0, specifier.startsWith("@") ? 2 : 1).join("/").replace(/^node:/, "");
const mayImport = (specifier: string) => MODULES_THE_APPLICATION_MAY_IMPORT.some((entry) => moduleName(entry) === moduleName(specifier));

function inBackend(path: string): string | undefined {
  const rel = posix(relative(BACKEND, path));
  return rel === "" || rel.startsWith("../") || rel === ".." ? undefined : rel;
}

function partOf(rel: string): Part | undefined {
  if (STARTUP.some((file) => bare(file) === bare(rel))) return "startup";
  const path = `/${rel}/`;
  let found: Part | undefined;
  let at = -1;
  for (const part of FOLDERS) {
    const index = path.lastIndexOf(`/${part}/`);
    if (index > at) [found, at] = [part, index];
  }
  return found;
}

function alias(specifier: string): string | undefined {
  const best = ALIASES.filter(({ prefix, suffix, wildcard }) =>
    wildcard ? specifier.length >= prefix.length + suffix.length && specifier.startsWith(prefix) && specifier.endsWith(suffix) : specifier === prefix,
  ).sort((a, b) => b.prefix.length - a.prefix.length)[0];
  if (!best) return undefined;
  return best.wildcard ? best.target.replace("*", specifier.slice(best.prefix.length, specifier.length - best.suffix.length)) : best.target;
}

function resolveImport(file: string, specifier: string): string | undefined {
  if (specifier.startsWith(".")) return resolve(dirname(file), specifier);
  if (specifier.startsWith("/")) return specifier;
  return alias(specifier);
}

function crossing(from: Part, file: string, specifier: string): string | undefined {
  const target = resolveImport(file, specifier);
  if (target === undefined) {
    if (from !== "application" || mayImport(specifier)) return undefined;
    return builtIn(specifier) ? "built-in" : "package";
  }
  const rel = inBackend(target);
  const to = rel === undefined ? undefined : partOf(rel);
  if (to === undefined) return from !== "application" ? undefined : rel === undefined ? "outside the backend" : "outside every part";
  return MAY_IMPORT[from].includes(to) ? undefined : to;
}

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name === "node_modules" || entry.name.startsWith(".")) return [];
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return files(path);
    return SOURCE.test(entry.name) ? [path] : [];
  });
}

const sources = files(BACKEND)
  .map((path) => ({ path, rel: posix(relative(BACKEND, path)), shown: posix(relative(ROOT, path)) }))
  .filter(({ rel }) => !TEST.test(rel) && !rel.split("/").includes("__tests__"));

test("every backend file belongs to a part", () => {
  const outside = sources.filter(({ rel }) => partOf(rel) === undefined && !excepted(rel)).map(({ shown }) => shown);
  expect(outside).toEqual([]);
});

test("dependencies point into the application", () => {
  const found = sources.flatMap(({ path, rel, shown }) => {
    const from = partOf(rel);
    if (from === undefined) return [];
    const text = readFileSync(path, "utf8");
    return IMPORTS.flatMap((pattern) =>
      [...text.matchAll(pattern)].flatMap((match) => {
        const specifier = match[2] ?? "";
        const to = crossing(from, path, specifier);
        if (to === undefined) return [];
        const line = text.slice(0, (match.index ?? 0) + match[0].lastIndexOf(specifier)).split("\n").length;
        return [{ shown, line, text: `${shown}:${line}: ${from} → ${to} ("${specifier}")` }];
      }),
    );
  });
  found.sort((a, b) => a.shown.localeCompare(b.shown) || a.line - b.line);
  expect(found.map(({ text }) => text)).toEqual([]);
});

import { expect, test } from "bun:test";
import { builtinModules } from "node:module";
import { join } from "node:path";
import { bare, imports, inside, listed, resolver, sources } from "./imports";

const ROOT = join(import.meta.dir, "../..");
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

const resolveImport = await resolver(TSCONFIG);
const builtIn = (specifier: string) => specifier.startsWith("node:") || specifier.startsWith("bun:") || specifier === "bun" || builtinModules.includes(specifier);
const moduleName = (specifier: string) => specifier.split("/").slice(0, specifier.startsWith("@") ? 2 : 1).join("/").replace(/^node:/, "");
const mayImport = (specifier: string) => MODULES_THE_APPLICATION_MAY_IMPORT.some((entry) => moduleName(entry) === moduleName(specifier));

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

function crossing(from: Part, file: string, specifier: string): string | undefined {
  const target = resolveImport(file, specifier);
  if (target === undefined) {
    if (from !== "application" || mayImport(specifier)) return undefined;
    return builtIn(specifier) ? "built-in" : "package";
  }
  const rel = inside(BACKEND, target);
  const to = rel === undefined ? undefined : partOf(rel);
  if (to === undefined) return from !== "application" ? undefined : rel === undefined ? "outside the backend" : "outside every part";
  return MAY_IMPORT[from].includes(to) ? undefined : to;
}

const backend = sources(ROOT, BACKEND);

test("every backend file belongs to a part", () => {
  const outside = backend.filter(({ rel }) => partOf(rel) === undefined && !listed(EXCEPTIONS, rel)).map(({ shown }) => shown);
  expect(outside).toEqual([]);
});

test("dependencies point into the application", () => {
  const found = backend.flatMap(({ path, rel, shown }) => {
    const from = partOf(rel);
    if (from === undefined) return [];
    return imports(path).flatMap(({ specifier, line }) => {
      const to = crossing(from, path, specifier);
      return to === undefined ? [] : [{ shown, line, text: `${shown}:${line}: ${from} → ${to} ("${specifier}")` }];
    });
  });
  found.sort((a, b) => a.shown.localeCompare(b.shown) || a.line - b.line);
  expect(found.map(({ text }) => text)).toEqual([]);
});

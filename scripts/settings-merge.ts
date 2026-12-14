export type Json = null | boolean | number | string | Json[] | JsonObject;
export type JsonObject = { [key: string]: Json };
export type Path = string[];

export type Entry =
  | { kind: "value"; path: Path; value: Json }
  | { kind: "item"; path: Path; item: Json }
  | { kind: "container"; path: Path };

export type Conflict = { path: Path; machine: Json; base: Json };
export type Shadowed = { allow: string; deny: string };

export type MergeResult = {
  settings: JsonObject;
  record: Entry[];
  added: Entry[];
  dropped: Entry[];
  kept: Entry[];
  pruned: Entry[];
  conflicts: Conflict[];
  shadowed: Shadowed[];
};

export type Covers = (deny: string, allow: string) => boolean;
export type MergeOptions = { prune?: boolean; covers?: Covers };

export const PRUNED_LISTS: Path[] = [
  ["permissions", "allow"],
  ["permissions", "ask"],
  ["permissions", "deny"],
];

export type RemoveResult = {
  settings: JsonObject;
  removed: Entry[];
  kept: Entry[];
};

type UndoOutcome = "removed" | "changed" | "missing" | "in-use";

export function isObject(value: Json | undefined): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isEmpty(value: Json): boolean {
  return (isObject(value) && Object.keys(value).length === 0) || (Array.isArray(value) && value.length === 0);
}

function isPath(value: Json | undefined): value is Path {
  return Array.isArray(value) && value.length > 0 && value.every((key) => typeof key === "string");
}

export function parseEntries(value: Json | undefined): Entry[] | null {
  if (!Array.isArray(value)) return null;
  const entries: Entry[] = [];
  for (const item of value) {
    if (!isObject(item) || !isPath(item.path)) return null;
    if (item.kind === "value" && "value" in item) entries.push({ kind: "value", path: item.path, value: item.value });
    else if (item.kind === "item" && "item" in item) entries.push({ kind: "item", path: item.path, item: item.item });
    else if (item.kind === "container") entries.push({ kind: "container", path: item.path });
    else return null;
  }
  return entries;
}

export function equal(a: Json | undefined, b: Json | undefined): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, index) => equal(item, b[index]));
  }
  if (isObject(a) && isObject(b)) {
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every((key) => key in b && equal(a[key], b[key]));
  }
  return false;
}

function getAt(root: JsonObject, path: Path): Json | undefined {
  let node: Json | undefined = root;
  for (const key of path) {
    if (!isObject(node)) return undefined;
    node = node[key];
  }
  return node;
}

function parentOf(root: JsonObject, path: Path): JsonObject | undefined {
  const parent = getAt(root, path.slice(0, -1));
  return isObject(parent) ? parent : undefined;
}

function holds(root: JsonObject, entry: Entry): boolean {
  const node = getAt(root, entry.path);
  switch (entry.kind) {
    case "value":
      return equal(node, entry.value);
    case "item":
      return Array.isArray(node) && node.some((item) => equal(item, entry.item));
    case "container":
      return isObject(node) || Array.isArray(node);
  }
}

function sameEntry(a: Entry, b: Entry): boolean {
  if (a.kind !== b.kind || !equal(a.path, b.path)) return false;
  if (a.kind === "value" && b.kind === "value") return equal(a.value, b.value);
  if (a.kind === "item" && b.kind === "item") return equal(a.item, b.item);
  return true;
}

function undo(root: JsonObject, entry: Entry): UndoOutcome {
  const parent = parentOf(root, entry.path);
  const key = entry.path[entry.path.length - 1];
  if (parent === undefined || !(key in parent)) return "missing";
  const node = parent[key];
  switch (entry.kind) {
    case "value":
      if (!equal(node, entry.value)) return "changed";
      delete parent[key];
      return "removed";
    case "item": {
      if (!Array.isArray(node)) return "missing";
      const index = node.findIndex((item) => equal(item, entry.item));
      if (index === -1) return "missing";
      node.splice(index, 1);
      return "removed";
    }
    case "container": {
      const empty = (isObject(node) && Object.keys(node).length === 0) || (Array.isArray(node) && node.length === 0);
      if (!empty) return "in-use";
      delete parent[key];
      return "removed";
    }
  }
}

function undoAll(root: JsonObject, entries: Entry[]): { removed: Entry[]; kept: Entry[] } {
  const removed: Entry[] = [];
  const kept: Entry[] = [];
  const leaves = entries.filter((entry) => entry.kind !== "container");
  const containers = entries
    .filter((entry) => entry.kind === "container")
    .sort((a, b) => b.path.length - a.path.length);
  for (const entry of [...leaves, ...containers]) {
    const outcome = undo(root, entry);
    if (outcome === "removed") removed.push(entry);
    else if (outcome === "changed") kept.push(entry);
  }
  return { removed, kept };
}

function mergeObject(target: JsonObject, base: JsonObject, path: Path, added: Entry[], conflicts: Conflict[]): void {
  for (const [key, baseValue] of Object.entries(base)) {
    const here = [...path, key];
    const current = target[key];
    if (current === undefined) {
      if (isEmpty(baseValue)) {
        target[key] = structuredClone(baseValue);
        added.push({ kind: "value", path: here, value: baseValue });
      } else if (isObject(baseValue)) {
        target[key] = {};
        added.push({ kind: "container", path: here });
        mergeObject(target[key] as JsonObject, baseValue, here, added, conflicts);
      } else if (Array.isArray(baseValue)) {
        target[key] = [];
        added.push({ kind: "container", path: here });
        mergeArray(target[key] as Json[], baseValue, here, added);
      } else {
        target[key] = baseValue;
        added.push({ kind: "value", path: here, value: baseValue });
      }
    } else if (isObject(baseValue)) {
      if (isObject(current)) mergeObject(current, baseValue, here, added, conflicts);
      else conflicts.push({ path: here, machine: current, base: baseValue });
    } else if (Array.isArray(baseValue)) {
      if (Array.isArray(current)) mergeArray(current, baseValue, here, added);
      else conflicts.push({ path: here, machine: current, base: baseValue });
    } else if (!equal(current, baseValue)) {
      conflicts.push({ path: here, machine: current, base: baseValue });
    }
  }
}

function mergeArray(target: Json[], base: Json[], path: Path, added: Entry[]): void {
  for (const item of base) {
    if (target.some((existing) => equal(existing, item))) continue;
    target.push(item);
    added.push({ kind: "item", path, item });
  }
}

function parseRule(rule: string): { tool: string; spec?: string } {
  const match = /^([^(]+)\((.*)\)$/.exec(rule);
  return match ? { tool: match[1], spec: match[2] } : { tool: rule };
}

function stripTrailingWildcard(spec: string): { prefix: string; wildcard: boolean } {
  if (spec.endsWith(" *")) return { prefix: spec.slice(0, -2), wildcard: true };
  if (spec.endsWith(":*")) return { prefix: spec.slice(0, -2), wildcard: true };
  return { prefix: spec, wildcard: false };
}

export function denyCovers(deny: string, allow: string): boolean {
  if (deny === allow) return true;
  const d = parseRule(deny);
  const a = parseRule(allow);
  if (d.tool !== a.tool) return false;
  if (d.spec === undefined || a.spec === undefined) return true;
  const denied = stripTrailingWildcard(d.spec);
  if (!denied.wildcard) return false;
  const allowed = stripTrailingWildcard(a.spec).prefix;
  return allowed === denied.prefix || allowed.startsWith(`${denied.prefix} `);
}

const words = (text: string) => text.trim().split(/\s+/).filter(Boolean);

export function antigravityDenyCovers(deny: string, allow: string): boolean {
  if (deny === allow) return true;
  const d = parseRule(deny);
  const a = parseRule(allow);
  if (d.tool !== a.tool || d.spec === undefined || a.spec === undefined) return false;
  if (d.spec === "*") return true;
  if (a.spec === "*" || d.spec.startsWith("regex:") || a.spec.startsWith("regex:")) return false;
  switch (d.tool) {
    case "command":
    case "unsandboxed": {
      const denied = words(d.spec);
      const allowed = words(a.spec);
      return denied.length <= allowed.length && denied.every((word, index) => word === allowed[index]);
    }
    case "read_file":
    case "write_file": {
      const folder = d.spec.replace(/\/+$/, "");
      return a.spec === folder || a.spec.startsWith(`${folder}/`);
    }
    case "read_url":
    case "execute_url":
    case "download_url":
      return a.spec.endsWith(`.${d.spec}`);
    case "mcp":
      return d.spec.endsWith("/*") && a.spec.startsWith(d.spec.slice(0, -1));
    default:
      return false;
  }
}

function stringsAt(root: JsonObject, path: Path): string[] {
  const node = getAt(root, path);
  return Array.isArray(node) ? node.filter((item): item is string => typeof item === "string") : [];
}

export function findShadowed(settings: JsonObject, base: JsonObject, covers: Covers = denyCovers): Shadowed[] {
  const baseAllows = new Set(stringsAt(base, ["permissions", "allow"]));
  const machineAllows = stringsAt(settings, ["permissions", "allow"]).filter((rule) => !baseAllows.has(rule));
  const shadowed: Shadowed[] = [];
  for (const deny of stringsAt(base, ["permissions", "deny"])) {
    for (const allow of machineAllows) {
      if (covers(deny, allow)) shadowed.push({ allow, deny });
    }
  }
  return shadowed;
}

function pruneLists(root: JsonObject, base: JsonObject): Entry[] {
  const pruned: Entry[] = [];
  for (const path of PRUNED_LISTS) {
    const list = getAt(root, path);
    if (!Array.isArray(list)) continue;
    const allowed = getAt(base, path);
    const keep = Array.isArray(allowed) ? allowed : [];
    for (const item of [...list]) {
      if (keep.some((other) => equal(other, item))) continue;
      list.splice(list.findIndex((existing) => equal(existing, item)), 1);
      pruned.push({ kind: "item", path, item });
    }
  }
  return pruned;
}

export function applyBase(settings: JsonObject, base: JsonObject, previous: Entry[], options: MergeOptions = {}): MergeResult {
  const result = structuredClone(settings);
  const stale = previous.filter((entry) => !holds(base, entry));
  const { removed: dropped, kept } = undoAll(result, stale);
  const added: Entry[] = [];
  const conflicts: Conflict[] = [];
  mergeObject(result, base, [], added, conflicts);
  const pruned = options.prune ? pruneLists(result, base) : [];
  const carried = previous.filter(
    (entry) => holds(base, entry) && holds(result, entry) && !added.some((other) => sameEntry(other, entry)),
  );
  return {
    settings: result,
    record: [...carried, ...added],
    added,
    dropped,
    kept,
    pruned,
    conflicts,
    shadowed: findShadowed(result, base, options.covers),
  };
}

export function removeApplied(settings: JsonObject, previous: Entry[]): RemoveResult {
  const result = structuredClone(settings);
  const { removed, kept } = undoAll(result, previous);
  return { settings: result, removed, kept };
}

export function describe(entry: Entry): string {
  const path = entry.path.join(".");
  switch (entry.kind) {
    case "value":
      return `${path} = ${JSON.stringify(entry.value)}`;
    case "item":
      return `${path}: ${JSON.stringify(entry.item)}`;
    case "container":
      return `${path} (created by apply)`;
  }
}

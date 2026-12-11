import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, isAbsolute, join, relative } from "node:path";
import { equal, isObject, type Json, type JsonObject } from "./settings-merge.ts";

export class SchemaBuildError extends Error {}

export type Files = Record<string, string>;

export const SCHEMA_FILE = "schema.yaml";
export const OVERLAY_FILE = "overlay.yaml";
export const TEMPLATES = "templates/";
export const COMBINATIONS_FILE = "combinations.yaml";
export const HOOK_POINTS = ["after-task", "before-final"] as const;
type HookPoint = (typeof HOOK_POINTS)[number];

const HOOK_POINT_WHEN: Record<HookPoint, string> = {
  "after-task": "right after each task merges into the change and its tests pass, before another task merges",
  "before-final": "after every other task has merged, before the final verification",
};

type Overlay = {
  name: string;
  version: number;
  description: string;
  base: string;
  add: Record<string, string>;
  replace: Record<string, JsonObject>;
  apply: JsonObject;
};

type Layer = {
  name: string;
  description: string;
  add: Record<string, string>;
  steps: Partial<Record<HookPoint, string>>;
};

const REPLACEABLE = ["description", "template", "instruction"];
const LAYER_KEYS = ["name", "description", "add", "steps"];

function parseYaml(text: string, what: string): JsonObject {
  let parsed: unknown;
  try {
    parsed = Bun.YAML.parse(text);
  } catch (error) {
    throw new SchemaBuildError(`${what} isn't valid YAML: ${(error as Error).message}`);
  }
  if (!isObject(parsed as Json)) throw new SchemaBuildError(`${what} isn't a YAML mapping.`);
  return parsed as JsonObject;
}

function stringMap(value: Json | undefined, what: string): Record<string, string> {
  if (value === undefined) return {};
  if (!isObject(value)) throw new SchemaBuildError(`${what} must be a mapping.`);
  const result: Record<string, string> = {};
  for (const [key, text] of Object.entries(value)) {
    if (typeof text !== "string") throw new SchemaBuildError(`${what}.${key} must be text.`);
    result[key] = text;
  }
  return result;
}

export function readOverlay(text: string): Overlay {
  const raw = parseYaml(text, OVERLAY_FILE);
  for (const key of ["name", "description", "base"]) {
    if (typeof raw[key] !== "string" || raw[key] === "") throw new SchemaBuildError(`${OVERLAY_FILE} needs a "${key}".`);
  }
  if (typeof raw.version !== "number") throw new SchemaBuildError(`${OVERLAY_FILE} needs a numeric "version".`);
  const replace: Record<string, JsonObject> = {};
  if (raw.replace !== undefined) {
    if (!isObject(raw.replace)) throw new SchemaBuildError(`${OVERLAY_FILE} "replace" must be a mapping.`);
    for (const [id, fields] of Object.entries(raw.replace)) {
      if (!isObject(fields)) throw new SchemaBuildError(`${OVERLAY_FILE} replace.${id} must be a mapping.`);
      for (const [field, value] of Object.entries(fields)) {
        if (!REPLACEABLE.includes(field)) {
          throw new SchemaBuildError(`${OVERLAY_FILE} replace.${id}.${field} can't be replaced; only ${REPLACEABLE.join(", ")}.`);
        }
        if (typeof value !== "string") throw new SchemaBuildError(`${OVERLAY_FILE} replace.${id}.${field} must be text.`);
      }
      replace[id] = fields;
    }
  }
  if (raw.apply !== undefined && !isObject(raw.apply)) throw new SchemaBuildError(`${OVERLAY_FILE} "apply" must be a mapping.`);
  return {
    name: raw.name as string,
    version: raw.version,
    description: raw.description as string,
    base: raw.base as string,
    add: stringMap(raw.add, `${OVERLAY_FILE} add`),
    replace,
    apply: (raw.apply as JsonObject | undefined) ?? {},
  };
}

export function readLayer(text: string): Layer {
  const raw = parseYaml(text, `A layer's ${OVERLAY_FILE}`);
  for (const key of ["name", "description"]) {
    if (typeof raw[key] !== "string" || raw[key] === "") throw new SchemaBuildError(`A layer's ${OVERLAY_FILE} needs a "${key}".`);
  }
  const where = `The ${raw.name} layer's ${OVERLAY_FILE}`;
  const extra = Object.keys(raw).filter((key) => !LAYER_KEYS.includes(key));
  if (extra.length > 0) {
    throw new SchemaBuildError(`${where} has ${extra.map((key) => `"${key}"`).join(", ")}, but a layer only adds: it takes ${LAYER_KEYS.join(", ")}.`);
  }
  const steps = stringMap(raw.steps, `${where} steps`);
  for (const point of Object.keys(steps)) {
    if (!(HOOK_POINTS as readonly string[]).includes(point)) {
      throw new SchemaBuildError(`${where} has steps for "${point}", which isn't a hook point. The orchestrator has ${HOOK_POINTS.join(" and ")}.`);
    }
  }
  return { name: raw.name as string, description: raw.description as string, add: stringMap(raw.add, `${where} add`), steps };
}

function readLayerFiles(files: Files): Layer {
  const text = files[OVERLAY_FILE];
  if (text === undefined) throw new SchemaBuildError(`A layer has no ${OVERLAY_FILE}.`);
  const layer = readLayer(text);
  const others = Object.keys(files).filter((path) => path !== OVERLAY_FILE);
  if (others.length > 0) {
    throw new SchemaBuildError(`The ${layer.name} layer has ${others.join(", ")}; a layer holds only an ${OVERLAY_FILE}.`);
  }
  return layer;
}

function appendText(artifact: JsonObject, addition: string, id: string, baseName: string): void {
  if (typeof artifact.instruction !== "string") {
    throw new SchemaBuildError(`OpenSpec's ${baseName} schema has no instruction for "${id}" to add to.`);
  }
  artifact.instruction = `${artifact.instruction.trimEnd()}\n\n${addition.trim()}\n`;
}

function layerSteps(layers: Layer[], coreName: string): string | null {
  const sections = HOOK_POINTS.flatMap((point) => {
    const steps = layers.filter((layer) => layer.steps[point] !== undefined);
    if (steps.length === 0) return [];
    return [
      `\`${point}\`, ${HOOK_POINT_WHEN[point]}:`,
      ...steps.map((layer) => `From the ${layer.name} layer:\n${layer.steps[point]!.trim()}`),
    ];
  });
  if (sections.length === 0) return null;
  const names = layers.map((layer) => layer.name).join(", ");
  return [
    `LAYER STEPS. This schema is ${coreName} with these layers: ${names}. The \`nen:orchestrate\` skill, from the \`nen\` plugin version 0.6.0 or later, runs the steps below in the change worktree, at their hook points, in the order given.`,
    ...sections,
  ].join("\n\n");
}

function artifactsOf(schema: JsonObject, baseName: string): JsonObject[] {
  const artifacts = schema.artifacts;
  if (!Array.isArray(artifacts) || !artifacts.every((artifact) => isObject(artifact) && typeof artifact.id === "string")) {
    throw new SchemaBuildError(`OpenSpec's ${baseName} schema has no list of artifacts with ids. Its format changed: update the overlay.`);
  }
  return artifacts as JsonObject[];
}

function findArtifact(artifacts: JsonObject[], id: string, baseName: string): JsonObject {
  const artifact = artifacts.find((candidate) => candidate.id === id);
  if (artifact === undefined) {
    throw new SchemaBuildError(`OpenSpec's ${baseName} schema no longer has a "${id}" artifact. Update the overlay to match it.`);
  }
  return artifact;
}

export function buildSchema(base: Files, overlayFiles: Files, layerFiles: Files[] = []): Files {
  const overlayText = overlayFiles[OVERLAY_FILE];
  if (overlayText === undefined) throw new SchemaBuildError(`The overlay has no ${OVERLAY_FILE}.`);
  const overlay = readOverlay(overlayText);
  const baseText = base[SCHEMA_FILE];
  if (baseText === undefined) throw new SchemaBuildError(`OpenSpec's ${overlay.base} schema has no ${SCHEMA_FILE}.`);
  const baseSchema = parseYaml(baseText, `OpenSpec's ${overlay.base} ${SCHEMA_FILE}`);
  const artifacts = structuredClone(artifactsOf(baseSchema, overlay.base));

  const layers = layerFiles.map(readLayerFiles);
  const names = layers.map((layer) => layer.name);
  const repeated = names.find((name, index) => names.indexOf(name) !== index);
  if (repeated !== undefined) throw new SchemaBuildError(`The ${repeated} layer is listed twice.`);

  for (const [id, addition] of Object.entries(overlay.add)) {
    appendText(findArtifact(artifacts, id, overlay.base), addition, id, overlay.base);
  }
  for (const [id, fields] of Object.entries(overlay.replace)) {
    Object.assign(findArtifact(artifacts, id, overlay.base), fields);
  }
  for (const layer of layers) {
    for (const [id, addition] of Object.entries(layer.add)) {
      appendText(findArtifact(artifacts, id, overlay.base), addition, id, overlay.base);
    }
  }

  if (!isObject(baseSchema.apply)) {
    throw new SchemaBuildError(`OpenSpec's ${overlay.base} schema has no apply section. Its format changed: update the overlay.`);
  }
  const apply: JsonObject = { ...baseSchema.apply, ...overlay.apply };
  const steps = layerSteps(layers, overlay.name);
  if (steps !== null) {
    if (typeof apply.instruction !== "string") throw new SchemaBuildError("The schema has no apply instruction for the layers' steps.");
    apply.instruction = `${apply.instruction.trimEnd()}\n\n${steps}\n`;
  }
  const schema: JsonObject = {
    ...baseSchema,
    name: layers.length === 0 ? overlay.name : `${overlay.name}-${names.join("-")}`,
    version: overlay.version,
    description: layers.length === 0 ? overlay.description : `${overlay.description}; layers: ${names.join(", ")}`,
    artifacts,
    apply,
  };

  const files: Files = { [SCHEMA_FILE]: toYaml(schema) };
  for (const source of [base, overlayFiles]) {
    for (const [path, content] of Object.entries(source)) {
      if (path.startsWith(TEMPLATES)) files[path] = content;
    }
  }
  for (const artifact of artifacts) {
    if (typeof artifact.template === "string" && files[`${TEMPLATES}${artifact.template}`] === undefined) {
      throw new SchemaBuildError(`The "${artifact.id}" artifact uses template ${artifact.template}, which neither OpenSpec's ${overlay.base} schema nor the overlay has.`);
    }
  }
  const reparsed = Bun.YAML.parse(files[SCHEMA_FILE]);
  if (!equal(reparsed as Json, schema)) throw new SchemaBuildError("The built schema.yaml doesn't read back as the schema it was built from.");
  return files;
}

export function hashFiles(files: Files): string {
  const hash = createHash("sha256");
  for (const path of Object.keys(files).sort()) {
    hash.update(`${path}\0${files[path]}\0`);
  }
  return hash.digest("hex");
}

const PLAIN_KEY = /^[A-Za-z_][A-Za-z0-9_-]*$/;

function key(name: string): string {
  return PLAIN_KEY.test(name) ? name : JSON.stringify(name);
}

function blockLines(text: string, indent: string): string[] | null {
  if (!text.includes("\n") || text.startsWith(" ") || text.startsWith("\n")) return null;
  let header = "|-";
  let body = text;
  if (text.endsWith("\n")) {
    body = text.slice(0, -1);
    header = body.endsWith("\n") ? "|+" : "|";
  }
  return [header, ...body.split("\n").map((line) => (line === "" ? "" : `${indent}${line}`))];
}

function scalar(value: Json): string {
  if (value === null) return "null";
  if (typeof value === "string") return JSON.stringify(value);
  return String(value);
}

function mappingLines(object: JsonObject, indent: string): string[] {
  const lines: string[] = [];
  for (const [name, value] of Object.entries(object)) {
    lines.push(...entryLines(`${indent}${key(name)}:`, value, indent));
  }
  return lines;
}

function entryLines(head: string, value: Json, indent: string): string[] {
  const inner = `${indent}  `;
  if (typeof value === "string") {
    const block = blockLines(value, inner);
    if (block === null) return [`${head} ${scalar(value)}`];
    const [header, ...body] = block;
    return [`${head} ${header}`, ...body];
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return [`${head} []`];
    return [head, ...value.flatMap((item) => itemLines(item, inner))];
  }
  if (isObject(value)) {
    if (Object.keys(value).length === 0) return [`${head} {}`];
    return [head, ...mappingLines(value, inner)];
  }
  return [`${head} ${scalar(value)}`];
}

function itemLines(item: Json, indent: string): string[] {
  if (Array.isArray(item)) throw new SchemaBuildError("Nested lists aren't supported in a schema.");
  if (isObject(item)) {
    if (Object.keys(item).length === 0) return [`${indent}- {}`];
    const lines = mappingLines(item, `${indent}  `);
    lines[0] = `${indent}- ${lines[0].slice(indent.length + 2)}`;
    return lines;
  }
  return entryLines(`${indent}-`, item, indent);
}

export function toYaml(value: JsonObject): string {
  return `${mappingLines(value, "").join("\n")}\n`;
}

export const MARKER_FILE = ".nen-harness.json";
const BUILT_BY = "nen-harness scripts/apply.ts";

export type BaseSource = {
  version: () => string | null;
  locate: (name: string) => string | null;
};

export type SchemaStatus = "built" | "updated" | "current" | "removed" | "absent" | "skipped" | "failed";
export type SchemaOutcome = { name: string; target: string; status: SchemaStatus; message: string; from?: string };
export type SyncOptions = {
  overlaysDir: string;
  dataDir: string;
  dryRun: boolean;
  source: BaseSource;
  layersDir?: string;
  combinationsFile?: string;
};

type Target = { name: string; core: string; layers: string[] };

type Marker = { builtBy: string; base: string; openspec: string; sha256: string };

function runOpenspec(args: string[]): string | null {
  const result = spawnSync("openspec", args, { cwd: tmpdir(), encoding: "utf8" });
  return result.status === 0 ? result.stdout : null;
}

export function openspecSource(): BaseSource {
  return {
    version: () => runOpenspec(["--version"])?.trim() || null,
    locate: (name) => {
      const output = runOpenspec(["schema", "which", name, "--json"]);
      if (output === null || !output.includes("{")) return null;
      let found: unknown;
      try {
        found = JSON.parse(output.slice(output.indexOf("{")));
      } catch {
        return null;
      }
      const candidates = [found, ...((found as { shadows?: unknown[] }).shadows ?? [])] as { source?: string; path?: string }[];
      return candidates.find((candidate) => candidate.source === "package" && typeof candidate.path === "string")?.path ?? null;
    },
  };
}

export function dataDir(): string {
  const fromEnv = process.env.XDG_DATA_HOME;
  return fromEnv && isAbsolute(fromEnv) ? fromEnv : join(homedir(), ".local", "share");
}

export function readFiles(dir: string): Files {
  const files: Files = {};
  const walk = (current: string) => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const path = join(current, entry.name);
      if (entry.isDirectory()) walk(path);
      else files[relative(dir, path)] = readFileSync(path, "utf8");
    }
  };
  walk(dir);
  return files;
}

function readMarker(target: string): Marker | null {
  const path = join(target, MARKER_FILE);
  if (!existsSync(path)) return null;
  try {
    const marker = JSON.parse(readFileSync(path, "utf8"));
    return marker?.builtBy === BUILT_BY && typeof marker.sha256 === "string" ? marker : null;
  } catch {
    return null;
  }
}

function builtFiles(target: string): Files {
  const files = readFiles(target);
  delete files[MARKER_FILE];
  return files;
}

function writeSchema(target: string, files: Files, marker: Marker): void {
  const temporary = `${target}.nen-tmp`;
  rmSync(temporary, { recursive: true, force: true });
  for (const [path, content] of Object.entries({ ...files, [MARKER_FILE]: `${JSON.stringify(marker, null, 2)}\n` })) {
    mkdirSync(dirname(join(temporary, path)), { recursive: true });
    writeFileSync(join(temporary, path), content);
  }
  rmSync(target, { recursive: true, force: true });
  renameSync(temporary, target);
}

function markedSchemas(schemasDir: string): string[] {
  if (!existsSync(schemasDir)) return [];
  return readdirSync(schemasDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && readMarker(join(schemasDir, entry.name)) !== null)
    .map((entry) => entry.name);
}

function overlayNames(overlaysDir: string): string[] {
  if (!existsSync(overlaysDir)) return [];
  return readdirSync(overlaysDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(overlaysDir, entry.name, OVERLAY_FILE)))
    .map((entry) => entry.name)
    .sort();
}

function changedByHand(name: string, target: string, marker: Marker): SchemaOutcome | null {
  if (hashFiles(builtFiles(target)) === marker.sha256) return null;
  return {
    name,
    target,
    status: "failed",
    message: `${target} changed since apply built it. It was left untouched; move it away and run this again to rebuild it.`,
  };
}

function removeSchema(name: string, target: string, dryRun: boolean): SchemaOutcome {
  if (!existsSync(target)) return { name, target, status: "absent", message: `Nothing to remove: ${target} doesn't exist.` };
  const marker = readMarker(target);
  if (marker === null) return { name, target, status: "failed", message: `${target} wasn't built by apply. It was left untouched.` };
  const changed = changedByHand(name, target, marker);
  if (changed !== null) return changed;
  if (!dryRun) rmSync(target, { recursive: true });
  return { name, target, status: "removed", message: `${dryRun ? "Would remove" : "Removed"} ${target}` };
}

export function readCombinations(text: string): { core: string; layers: string[] }[] {
  const raw = parseYaml(text, COMBINATIONS_FILE);
  const combinations: { core: string; layers: string[] }[] = [];
  for (const [core, list] of Object.entries(raw)) {
    if (!Array.isArray(list)) throw new SchemaBuildError(`${COMBINATIONS_FILE}: "${core}" must be a list of combinations, such as [[docs]].`);
    for (const layers of list) {
      if (!Array.isArray(layers) || layers.length === 0 || !layers.every((name) => typeof name === "string" && name !== "")) {
        throw new SchemaBuildError(`${COMBINATIONS_FILE}: each combination under "${core}" must be a list of layer names, such as [docs].`);
      }
      const repeated = layers.find((name, index) => layers.indexOf(name) !== index);
      if (repeated !== undefined) throw new SchemaBuildError(`${COMBINATIONS_FILE}: a combination under "${core}" lists ${repeated} twice.`);
      combinations.push({ core, layers: layers as string[] });
    }
  }
  return combinations;
}

function buildOne(spec: Target, target: string, options: SyncOptions, version: string): SchemaOutcome {
  const { name, core } = spec;
  const fail = (message: string): SchemaOutcome => ({ name, target, status: "failed", message });
  const overlayDir = join(options.overlaysDir, core);
  if (!existsSync(join(overlayDir, OVERLAY_FILE))) return fail(`The harness has no core schema named "${core}" in ${options.overlaysDir}.`);
  const overlayFiles = readFiles(overlayDir);
  let files: Files;
  let base: string;
  try {
    const overlay = readOverlay(overlayFiles[OVERLAY_FILE]);
    if (overlay.name !== core) return fail(`${join(overlayDir, OVERLAY_FILE)} is named "${overlay.name}", but its folder is "${core}".`);
    const layerFiles: Files[] = [];
    for (const layerName of spec.layers) {
      const layerDir = join(options.layersDir ?? "", layerName);
      if (options.layersDir === undefined || !existsSync(join(layerDir, OVERLAY_FILE))) {
        return fail(`The harness has no layer named "${layerName}" in ${options.layersDir ?? "its layers folder"}.`);
      }
      const files = readFiles(layerDir);
      const layer = readLayer(files[OVERLAY_FILE]);
      if (layer.name !== layerName) return fail(`${join(layerDir, OVERLAY_FILE)} is named "${layer.name}", but its folder is "${layerName}".`);
      layerFiles.push(files);
    }
    base = overlay.base;
    const basePath = options.source.locate(base);
    if (basePath === null) return fail(`OpenSpec ${version} has no ${base} schema of its own. Its schemas changed: update the overlay.`);
    files = buildSchema(readFiles(basePath), overlayFiles, layerFiles);
  } catch (error) {
    if (error instanceof SchemaBuildError) return fail(error.message);
    throw error;
  }
  const marker: Marker = { builtBy: BUILT_BY, base, openspec: version, sha256: hashFiles(files) };
  const from = `OpenSpec ${version}'s ${base}`;

  if (!existsSync(target)) {
    if (!options.dryRun) {
      mkdirSync(dirname(target), { recursive: true });
      writeSchema(target, files, marker);
    }
    return { name, target, status: "built", message: `${options.dryRun ? "Would build" : "Built"} ${target} from ${from}`, from };
  }
  const previous = readMarker(target);
  if (previous === null) return fail(`${target} wasn't built by apply. It was left untouched; move it away to install the harness's ${name} schema.`);
  const changed = changedByHand(name, target, previous);
  if (changed !== null) return changed;
  if (previous.sha256 === marker.sha256) {
    if (previous.openspec !== version && !options.dryRun) {
      writeFileSync(join(target, MARKER_FILE), `${JSON.stringify(marker, null, 2)}\n`);
    }
    return { name, target, status: "current", message: `Already up to date: ${target}` };
  }
  if (!options.dryRun) writeSchema(target, files, marker);
  return {
    name,
    target,
    status: "updated",
    message: `${options.dryRun ? "Would rebuild" : "Rebuilt"} ${target} from ${from}`,
    from,
  };
}

function targetsOf(options: SyncOptions, mode: "apply" | "remove"): { targets: Target[]; failure: SchemaOutcome | null } {
  const targets: Target[] = overlayNames(options.overlaysDir).map((name) => ({ name, core: name, layers: [] }));
  const file = options.combinationsFile;
  if (file === undefined || !existsSync(file)) return { targets, failure: null };
  try {
    for (const { core, layers } of readCombinations(readFileSync(file, "utf8"))) {
      targets.push({ name: `${core}-${layers.join("-")}`, core, layers });
    }
  } catch (error) {
    if (!(error instanceof SchemaBuildError)) throw error;
    const consequence = mode === "apply" ? "No combination was built or taken out." : "Every schema apply built is still taken out.";
    return { targets, failure: { name: COMBINATIONS_FILE, target: file, status: "failed", message: `${error.message} ${consequence}` } };
  }
  return { targets, failure: null };
}

export function syncSchemas(mode: "apply" | "remove", options: SyncOptions): SchemaOutcome[] {
  const schemasDir = join(options.dataDir, "openspec", "schemas");
  const { targets: all, failure } = targetsOf(options, mode);
  const targets = failure === null ? all : all.filter((target) => target.layers.length === 0);
  const names = targets.map((target) => target.name);
  const marked = markedSchemas(schemasDir);
  if (mode === "remove") {
    const removed = [...new Set([...names, ...marked])].map((name) => removeSchema(name, join(schemasDir, name), options.dryRun));
    return failure === null ? removed : [failure, ...removed];
  }

  const outcomes = failure === null
    ? marked
        .filter((name) => !names.includes(name))
        .map((name) => {
          const outcome = removeSchema(name, join(schemasDir, name), options.dryRun);
          return outcome.status === "removed" ? { ...outcome, message: `${outcome.message}, no longer in the harness` } : outcome;
        })
    : [failure];
  if (targets.length === 0) return outcomes;
  const version = options.source.version();
  if (version === null) {
    return [
      ...outcomes,
      ...targets.map((target) => ({
        name: target.name,
        target: join(schemasDir, target.name),
        status: "skipped" as const,
        message: `Skipped the ${target.name} schema: OpenSpec isn't installed. Install it and run this again.`,
      })),
    ];
  }
  return [...outcomes, ...targets.map((target) => buildOne(target, join(schemasDir, target.name), options, version))];
}

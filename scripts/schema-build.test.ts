import { afterAll, describe as group, expect, test } from "bun:test";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import {
  buildSchema,
  hashFiles,
  MARKER_FILE,
  openspecSource,
  readFiles,
  SchemaBuildError,
  syncSchemas,
  toYaml,
  type BaseSource,
  type Files,
  type SyncOptions,
} from "./schema-build.ts";
import type { JsonObject } from "./settings-merge.ts";

const made: string[] = [];
afterAll(() => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
});

function temp(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  made.push(dir);
  return dir;
}

function writeFiles(dir: string, files: Files): string {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), content);
  }
  return dir;
}

const BASE_SCHEMA = `name: spec-driven
version: 1
description: Default OpenSpec workflow - proposal → specs → design → tasks
artifacts:
  - id: proposal
    generates: proposal.md
    description: Initial proposal document
    template: proposal.md
    instruction: |
      Create the proposal.

      Keep it short.
    requires: []
  - id: tasks
    generates: tasks.md
    description: Implementation checklist
    template: tasks.md
    instruction: |
      Create the task list.
    requires:
      - proposal
apply:
  requires: [tasks]
  tracks: tasks.md
  instruction: |
    Read context files, work through pending tasks.
`;

function base(schema = BASE_SCHEMA): Files {
  return { "schema.yaml": schema, "templates/proposal.md": "## Why\n", "templates/tasks.md": "## 1. Group\n" };
}

const OVERLAY = `name: tdd-orchestrated
version: 1
description: TDD on every task
base: spec-driven
add:
  proposal: |
    BACKLOG. Put the ID first.
replace:
  tasks:
    description: Tagged task list
    instruction: |
      Tag every task.
apply:
  instruction: |
    Invoke the orchestrator.
`;

function overlay(text = OVERLAY, files: Files = { "templates/tasks.md": "# Tasks\n- [ ] 1.1 <!-- task -->\n" }): Files {
  return { "overlay.yaml": text, ...files };
}

function schemaOf(files: Files): JsonObject {
  return Bun.YAML.parse(files["schema.yaml"]) as JsonObject;
}

function artifact(files: Files, id: string): JsonObject {
  return (schemaOf(files).artifacts as JsonObject[]).find((candidate) => candidate.id === id)!;
}

group("buildSchema", () => {
  test("names the schema after the overlay and keeps the base's other keys", () => {
    const schema = schemaOf(buildSchema(base(), overlay()));
    expect(schema.name).toBe("tdd-orchestrated");
    expect(schema.description).toBe("TDD on every task");
    expect((schema.artifacts as JsonObject[]).map((item) => item.id)).toEqual(["proposal", "tasks"]);
    expect((schema.apply as JsonObject).tracks).toBe("tasks.md");
    expect((schema.apply as JsonObject).requires).toEqual(["tasks"]);
  });

  test("adds the overlay's text after the base instruction", () => {
    const proposal = artifact(buildSchema(base(), overlay()), "proposal");
    expect(proposal.instruction).toBe("Create the proposal.\n\nKeep it short.\n\nBACKLOG. Put the ID first.\n");
    expect(proposal.requires).toEqual([]);
  });

  test("replaces only the fields the overlay names", () => {
    const tasks = artifact(buildSchema(base(), overlay()), "tasks");
    expect(tasks.description).toBe("Tagged task list");
    expect(tasks.instruction).toBe("Tag every task.\n");
    expect(tasks.generates).toBe("tasks.md");
    expect(tasks.requires).toEqual(["proposal"]);
  });

  test("replaces the apply instruction", () => {
    const apply = schemaOf(buildSchema(base(), overlay())).apply as JsonObject;
    expect(apply.instruction).toBe("Invoke the orchestrator.\n");
  });

  test("takes the base's templates, with the overlay's winning", () => {
    const files = buildSchema(base(), overlay());
    expect(Object.keys(files).sort()).toEqual(["schema.yaml", "templates/proposal.md", "templates/tasks.md"]);
    expect(files["templates/proposal.md"]).toBe("## Why\n");
    expect(files["templates/tasks.md"]).toStartWith("# Tasks");
  });

  test("picks up a change in the base", () => {
    const changed = BASE_SCHEMA.replace("Keep it short.", "Keep it to one page.");
    expect(artifact(buildSchema(base(changed), overlay()), "proposal").instruction).toContain("Keep it to one page.");
  });

  test("stops when the base lost an artifact the overlay changes", () => {
    const withoutTasks = BASE_SCHEMA.replace(/  - id: tasks[\s\S]*?(?=apply:)/, "");
    expect(() => buildSchema(base(withoutTasks), overlay())).toThrow(/no longer has a "tasks" artifact/);
  });

  test("stops when the base has no apply section", () => {
    expect(() => buildSchema(base(BASE_SCHEMA.replace(/apply:[\s\S]*$/, "")), overlay())).toThrow(SchemaBuildError);
  });

  test("stops when a template is missing", () => {
    const files = overlay(OVERLAY.replace("description: Tagged task list", "description: Tagged task list\n    template: missing.md"));
    expect(() => buildSchema(base(), files)).toThrow(/missing\.md/);
  });

  test("refuses to replace a field other than description, template or instruction", () => {
    const files = overlay(OVERLAY.replace("description: Tagged task list", "generates: other.md"));
    expect(() => buildSchema(base(), files)).toThrow(/can't be replaced/);
  });

  test("needs a name, a description, a base and a version", () => {
    expect(() => buildSchema(base(), overlay(OVERLAY.replace("base: spec-driven\n", "")))).toThrow(/"base"/);
    expect(() => buildSchema(base(), overlay(OVERLAY.replace("version: 1\n", "")))).toThrow(/"version"/);
  });
});

const DOCS_LAYER = `name: docs
description: Keeps the docs in step
add:
  proposal: |
    DOCS. List the docs.
  tasks: |
    No docs tasks.
steps:
  after-task: |
    Launch the doc-writer.
  before-final: |
    Update the decision log.
`;

const API_LAYER = `name: api
description: Keeps the API contract
add:
  proposal: |
    API. Name the endpoints.
steps:
  after-task: |
    Regenerate the client.
`;

function layer(text = DOCS_LAYER, files: Files = {}): Files {
  return { "overlay.yaml": text, ...files };
}

function applyText(files: Files): string {
  return (schemaOf(files).apply as JsonObject).instruction as string;
}

group("buildSchema with layers", () => {
  test("names the combination after its core and its layers, in order", () => {
    const schema = schemaOf(buildSchema(base(), overlay(), [layer(), layer(API_LAYER)]));
    expect(schema.name).toBe("tdd-orchestrated-docs-api");
    expect(schema.description).toBe("TDD on every task; layers: docs, api");
    expect(schema.version).toBe(1);
  });

  test("adds each layer's text after the core's, in the combination's order", () => {
    const files = buildSchema(base(), overlay(), [layer(), layer(API_LAYER)]);
    expect(artifact(files, "proposal").instruction).toBe(
      "Create the proposal.\n\nKeep it short.\n\nBACKLOG. Put the ID first.\n\nDOCS. List the docs.\n\nAPI. Name the endpoints.\n",
    );
  });

  test("adds to an instruction the core replaced", () => {
    expect(artifact(buildSchema(base(), overlay(), [layer()]), "tasks").instruction).toBe("Tag every task.\n\nNo docs tasks.\n");
  });

  test("puts each hook point's steps in the apply instruction, in the combination's order", () => {
    const text = applyText(buildSchema(base(), overlay(), [layer(), layer(API_LAYER)]));
    expect(text.startsWith("Invoke the orchestrator.\n\n")).toBe(true);
    const order = ["`after-task`", "From the docs layer:\nLaunch the doc-writer.", "From the api layer:\nRegenerate the client.", "`before-final`", "From the docs layer:\nUpdate the decision log."];
    const positions = order.map((part) => text.indexOf(part));
    expect(positions.every((position) => position >= 0)).toBe(true);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
    expect(text).toContain("0.6.0");
  });

  test("leaves out a hook point no layer uses", () => {
    const text = applyText(buildSchema(base(), overlay(), [layer(API_LAYER)]));
    expect(text).toContain("`after-task`");
    expect(text).not.toContain("`before-final`");
  });

  test("leaves the apply instruction alone when no layer has steps", () => {
    const quiet = "name: quiet\ndescription: Planning text only\nadd:\n  proposal: |\n    QUIET.\n";
    expect(applyText(buildSchema(base(), overlay(), [layer(quiet)]))).toBe("Invoke the orchestrator.\n");
  });

  test("builds the core alone when there are no layers", () => {
    expect(buildSchema(base(), overlay(), [])).toEqual(buildSchema(base(), overlay()));
  });

  test("refuses a layer that replaces or sets anything", () => {
    for (const extra of ["replace:\n  tasks:\n    instruction: x\n", "apply:\n  instruction: x\n", "base: spec-driven\n", "version: 2\n"]) {
      expect(() => buildSchema(base(), overlay(), [layer(DOCS_LAYER + extra)])).toThrow(/only adds/);
    }
  });

  test("refuses a hook point the orchestrator doesn't have", () => {
    expect(() => buildSchema(base(), overlay(), [layer(API_LAYER.replace("after-task", "before-task"))])).toThrow(/before-task/);
  });

  test("refuses files other than overlay.yaml in a layer", () => {
    expect(() => buildSchema(base(), overlay(), [layer(DOCS_LAYER, { "templates/docs.md": "# Docs\n" })])).toThrow(/only an overlay.yaml/);
  });

  test("needs a name and a description", () => {
    expect(() => buildSchema(base(), overlay(), [layer(DOCS_LAYER.replace("name: docs\n", ""))])).toThrow(/"name"/);
    expect(() => buildSchema(base(), overlay(), [layer(DOCS_LAYER.replace("description: Keeps the docs in step\n", ""))])).toThrow(/"description"/);
  });

  test("stops when a layer adds to an artifact the base doesn't have", () => {
    expect(() => buildSchema(base(), overlay(), [layer(API_LAYER.replace("proposal:", "nope:"))])).toThrow(/"nope"/);
  });

  test("refuses the same layer twice", () => {
    expect(() => buildSchema(base(), overlay(), [layer(), layer()])).toThrow(/twice/);
  });
});

group("toYaml", () => {
  const cases: [string, JsonObject][] = [
    ["block text with one final newline", { text: "a\n\nb\n" }],
    ["block text with no final newline", { text: "a\nb" }],
    ["block text with extra final newlines", { text: "a\nb\n\n" }],
    ["text that starts with spaces", { text: "  indented\nline\n" }],
    ["text that starts with a newline", { text: "\nafter\n" }],
    ["text YAML would read as something else", { a: "true", b: "1.0", c: "null", d: "- item", e: "key: value", f: "# hash", g: "" }],
    ["unicode and quotes", { text: "proposal → specs \"quoted\" 'single'" }],
    ["numbers, booleans and null", { a: 1, b: 2.5, c: true, d: false, e: null }],
    ["empty lists and mappings", { a: [], b: {} }],
    ["lists of mappings with block text", { items: [{ id: "x", text: "a\nb\n", list: ["y", "z"] }, { id: "w" }] }],
    ["nested mappings", { a: { b: { c: "d\ne\n" } } }],
    ["keys that need quotes", { "with space": 1, "with:colon": 2 }],
  ];
  for (const [name, value] of cases) {
    test(`reads back ${name}`, () => {
      expect(Bun.YAML.parse(toYaml(value))).toEqual(value);
    });
  }

  test("writes multi-line text as a block", () => {
    expect(toYaml({ text: "a\nb\n" })).toBe("text: |\n  a\n  b\n");
  });
});

function source(baseDir: string, version: string | null = "2.3.0"): BaseSource {
  return { version: () => version, locate: (name) => (name === "spec-driven" ? baseDir : null) };
}

function setup(overrides: Partial<SyncOptions> = {}): SyncOptions {
  const overlaysDir = temp("overlays-");
  writeFiles(join(overlaysDir, "tdd-orchestrated"), overlay());
  return {
    overlaysDir,
    dataDir: temp("data-"),
    dryRun: false,
    source: source(writeFiles(temp("base-"), base())),
    ...overrides,
  };
}

function target(options: SyncOptions, name = "tdd-orchestrated"): string {
  return join(options.dataDir, "openspec", "schemas", name);
}

group("syncSchemas", () => {
  test("builds the schema with a marker", () => {
    const options = setup();
    const [outcome] = syncSchemas("apply", options);
    expect(outcome.status).toBe("built");
    const files = readFiles(target(options));
    const marker = JSON.parse(files[MARKER_FILE]);
    delete files[MARKER_FILE];
    expect(files).toEqual(buildSchema(base(), overlay()));
    expect(marker).toMatchObject({ base: "spec-driven", openspec: "2.3.0", sha256: hashFiles(files) });
  });

  test("a dry run writes nothing", () => {
    const options = setup({ dryRun: true });
    expect(syncSchemas("apply", options)[0].status).toBe("built");
    expect(existsSync(target(options))).toBe(false);
  });

  test("a built or rebuilt schema names what it was built from", () => {
    const options = setup();
    expect(syncSchemas("apply", options)[0].from).toBe("OpenSpec 2.3.0's spec-driven");
    const newer = writeFiles(temp("base-"), base(BASE_SCHEMA.replace("Keep it short.", "Keep it brief.")));
    expect(syncSchemas("apply", { ...options, source: source(newer, "2.4.0") })[0].from).toBe("OpenSpec 2.4.0's spec-driven");
  });

  test("a second run finds it up to date", () => {
    const options = setup();
    syncSchemas("apply", options);
    expect(syncSchemas("apply", options)[0].status).toBe("current");
  });

  test("rebuilds when OpenSpec's base changes", () => {
    const options = setup();
    syncSchemas("apply", options);
    const newer = writeFiles(temp("base-"), base(BASE_SCHEMA.replace("Keep it short.", "Keep it brief.")));
    const [outcome] = syncSchemas("apply", { ...options, source: source(newer, "2.4.0") });
    expect(outcome.status).toBe("updated");
    expect(readFileSync(join(target(options), "schema.yaml"), "utf8")).toContain("Keep it brief.");
    expect(JSON.parse(readFileSync(join(target(options), MARKER_FILE), "utf8")).openspec).toBe("2.4.0");
  });

  test("records a new OpenSpec version even when the base didn't change", () => {
    const options = setup();
    syncSchemas("apply", options);
    expect(syncSchemas("apply", { ...options, source: source(writeFiles(temp("base-"), base()), "2.4.0") })[0].status).toBe("current");
    expect(JSON.parse(readFileSync(join(target(options), MARKER_FILE), "utf8")).openspec).toBe("2.4.0");
  });

  test("leaves a folder it didn't build untouched", () => {
    const options = setup();
    writeFiles(target(options), { "schema.yaml": "name: mine\n" });
    const [outcome] = syncSchemas("apply", options);
    expect(outcome.status).toBe("failed");
    expect(outcome.message).toContain("wasn't built by apply");
    expect(readFileSync(join(target(options), "schema.yaml"), "utf8")).toBe("name: mine\n");
  });

  test("leaves a built folder that changed by hand untouched, on apply and on remove", () => {
    const options = setup();
    syncSchemas("apply", options);
    const edited = join(target(options), "templates", "proposal.md");
    writeFileSync(edited, "## Mine\n");
    expect(syncSchemas("apply", options)[0].status).toBe("failed");
    expect(syncSchemas("remove", options)[0].status).toBe("failed");
    expect(readFileSync(edited, "utf8")).toBe("## Mine\n");
  });

  test("skips the build when OpenSpec isn't installed", () => {
    const options = setup({ source: { version: () => null, locate: () => null } });
    const [outcome] = syncSchemas("apply", options);
    expect(outcome.status).toBe("skipped");
    expect(existsSync(target(options))).toBe(false);
  });

  test("fails when OpenSpec has no base schema of that name", () => {
    const options = setup({ source: { version: () => "3.0.0", locate: () => null } });
    expect(syncSchemas("apply", options)[0]).toMatchObject({ status: "failed" });
  });

  test("fails when the overlay's name doesn't match its folder", () => {
    const options = setup();
    writeFiles(join(options.overlaysDir, "other"), overlay());
    const outcomes = syncSchemas("apply", options);
    expect(outcomes.find((outcome) => outcome.name === "other")?.message).toContain('its folder is "other"');
  });

  test("a failed build leaves the previous build in place", () => {
    const options = setup();
    syncSchemas("apply", options);
    const before = readFiles(target(options));
    const broken = writeFiles(temp("base-"), base(BASE_SCHEMA.replace(/apply:[\s\S]*$/, "")));
    expect(syncSchemas("apply", { ...options, source: source(broken, "3.0.0") })[0].status).toBe("failed");
    expect(readFiles(target(options))).toEqual(before);
  });

  test("takes out a built schema that is no longer in the harness", () => {
    const options = setup();
    syncSchemas("apply", options);
    rmSync(join(options.overlaysDir, "tdd-orchestrated"), { recursive: true });
    const [outcome] = syncSchemas("apply", options);
    expect(outcome).toMatchObject({ status: "removed" });
    expect(outcome.message).toContain("no longer in the harness");
    expect(existsSync(target(options))).toBe(false);
  });

  test("remove deletes what apply built and nothing else", () => {
    const options = setup();
    syncSchemas("apply", options);
    writeFiles(target(options, "mine"), { "schema.yaml": "name: mine\n" });
    expect(syncSchemas("remove", { ...options, dryRun: true })[0].status).toBe("removed");
    expect(existsSync(target(options))).toBe(true);
    expect(syncSchemas("remove", options)[0].status).toBe("removed");
    expect(existsSync(target(options))).toBe(false);
    expect(existsSync(target(options, "mine"))).toBe(true);
    expect(syncSchemas("remove", options)[0].status).toBe("absent");
  });
});

function setupLayers(combinations: string | null, overrides: Partial<SyncOptions> = {}): SyncOptions {
  const root = temp("openspec-");
  const layersDir = join(root, "layers");
  writeFiles(join(layersDir, "docs"), layer());
  writeFiles(join(layersDir, "api"), layer(API_LAYER));
  const combinationsFile = join(root, "combinations.yaml");
  if (combinations !== null) writeFileSync(combinationsFile, combinations);
  return setup({ layersDir, combinationsFile, ...overrides });
}

function statuses(outcomes: { name: string; status: string }[]): string[][] {
  return outcomes.map((outcome) => [outcome.name, outcome.status]);
}

group("syncSchemas with combinations", () => {
  test("builds the core and each combination, in the file's order", () => {
    const options = setupLayers("tdd-orchestrated:\n  - [docs]\n  - [docs, api]\n");
    expect(statuses(syncSchemas("apply", options))).toEqual([
      ["tdd-orchestrated", "built"],
      ["tdd-orchestrated-docs", "built"],
      ["tdd-orchestrated-docs-api", "built"],
    ]);
    const files = readFiles(target(options, "tdd-orchestrated-docs"));
    const marker = JSON.parse(files[MARKER_FILE]);
    delete files[MARKER_FILE];
    expect(files).toEqual(buildSchema(base(), overlay(), [layer()]));
    expect(marker).toMatchObject({ base: "spec-driven", openspec: "2.3.0", sha256: hashFiles(files) });
  });

  test("rebuilds only the combinations whose layer changed", () => {
    const options = setupLayers("tdd-orchestrated:\n  - [docs]\n  - [api]\n");
    syncSchemas("apply", options);
    writeFiles(join(options.layersDir!, "api"), layer(API_LAYER.replace("Regenerate", "Rebuild")));
    expect(statuses(syncSchemas("apply", options))).toEqual([
      ["tdd-orchestrated", "current"],
      ["tdd-orchestrated-docs", "current"],
      ["tdd-orchestrated-api", "updated"],
    ]);
  });

  test("takes out a combination that is no longer listed", () => {
    const options = setupLayers("tdd-orchestrated:\n  - [docs]\n");
    syncSchemas("apply", options);
    writeFileSync(options.combinationsFile!, "tdd-orchestrated: []\n");
    expect(statuses(syncSchemas("apply", options))).toEqual([
      ["tdd-orchestrated-docs", "removed"],
      ["tdd-orchestrated", "current"],
    ]);
    expect(existsSync(target(options, "tdd-orchestrated-docs"))).toBe(false);
  });

  test("fails a combination whose layer or core doesn't exist, and builds the rest", () => {
    const options = setupLayers("tdd-orchestrated:\n  - [nope]\n  - [docs]\nother:\n  - [docs]\n");
    const outcomes = syncSchemas("apply", options);
    expect(statuses(outcomes)).toEqual([
      ["tdd-orchestrated", "built"],
      ["tdd-orchestrated-nope", "failed"],
      ["tdd-orchestrated-docs", "built"],
      ["other-docs", "failed"],
    ]);
    expect(outcomes[1].message).toContain('no layer named "nope"');
    expect(outcomes[3].message).toContain('no core schema named "other"');
  });

  test("fails a layer whose name doesn't match its folder", () => {
    const options = setupLayers("tdd-orchestrated:\n  - [docs]\n");
    writeFiles(join(options.layersDir!, "docs"), layer(DOCS_LAYER.replace("name: docs", "name: documents")));
    const outcomes = syncSchemas("apply", options);
    expect(outcomes[1]).toMatchObject({ name: "tdd-orchestrated-docs", status: "failed" });
    expect(outcomes[1].message).toContain('named "documents"');
  });

  test("fails an unreadable combinations file and takes nothing out", () => {
    const options = setupLayers("tdd-orchestrated:\n  - [docs]\n");
    syncSchemas("apply", options);
    for (const text of ["tdd-orchestrated: docs\n", "tdd-orchestrated:\n  - docs\n", "tdd-orchestrated:\n  - []\n", "tdd-orchestrated:\n  - [docs, docs]\n", ": [\n"]) {
      writeFileSync(options.combinationsFile!, text);
      const outcomes = syncSchemas("apply", options);
      expect(outcomes.find((outcome) => outcome.name === "combinations.yaml")?.status).toBe("failed");
      expect(existsSync(target(options, "tdd-orchestrated-docs"))).toBe(true);
    }
  });

  test("builds only the cores when there is no combinations file", () => {
    expect(statuses(syncSchemas("apply", setupLayers(null)))).toEqual([["tdd-orchestrated", "built"]]);
  });

  test("remove deletes the combinations too", () => {
    const options = setupLayers("tdd-orchestrated:\n  - [docs]\n");
    syncSchemas("apply", options);
    expect(statuses(syncSchemas("remove", options))).toEqual([
      ["tdd-orchestrated", "removed"],
      ["tdd-orchestrated-docs", "removed"],
    ]);
  });
});

group("openspecSource", () => {
  function fakeOpenspec(which: string): string {
    const bin = temp("bin-");
    const script = `#!/bin/sh
if [ "$1" = "--version" ]; then echo 2.3.0; exit 0; fi
echo "Note: Schema commands are experimental and may change." >&2
cat <<'JSON'
${which}
JSON
`;
    writeFileSync(join(bin, "openspec"), script);
    chmodSync(join(bin, "openspec"), 0o755);
    return bin;
  }

  function withPath<T>(bin: string, run: () => T): T {
    const previous = process.env.PATH;
    process.env.PATH = `${bin}:${previous}`;
    try {
      return run();
    } finally {
      process.env.PATH = previous;
    }
  }

  test("finds the package's own schema", () => {
    const bin = fakeOpenspec(JSON.stringify({ name: "spec-driven", source: "package", path: "/pkg/spec-driven", shadows: [] }));
    const found = withPath(bin, () => openspecSource());
    expect(withPath(bin, () => found.version())).toBe("2.3.0");
    expect(withPath(bin, () => found.locate("spec-driven"))).toBe("/pkg/spec-driven");
  });

  test("skips a user or project schema that shadows the package's", () => {
    const which = { name: "spec-driven", source: "user", path: "/user/spec-driven", shadows: [{ source: "package", path: "/pkg/spec-driven" }] };
    const bin = fakeOpenspec(JSON.stringify(which));
    expect(withPath(bin, () => openspecSource().locate("spec-driven"))).toBe("/pkg/spec-driven");
  });

  test("finds nothing when no package schema has that name", () => {
    const bin = fakeOpenspec(JSON.stringify({ name: "mine", source: "user", path: "/user/mine", shadows: [] }));
    expect(withPath(bin, () => openspecSource().locate("mine"))).toBeNull();
  });
});

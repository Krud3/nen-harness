import { afterAll, describe as group, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { writeTools } from "./fake-tools.ts";
import { choiceFile, defaultTools, machineChoice, parseTools, readChoice, saveChoice } from "./tools.ts";

const made: string[] = [];
afterAll(() => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
});

function temp(): string {
  const dir = mkdtempSync(join(tmpdir(), "nen-tools-"));
  made.push(dir);
  return dir;
}

function bin(tools: string[]): string {
  const dir = temp();
  writeTools(dir, Object.fromEntries(tools.map((tool) => [tool, "exit 0"])));
  return dir;
}

function saved(content: string): string {
  const file = join(temp(), "nen", "tools.json");
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
  return file;
}

group("parseTools", () => {
  test("reads a list in any order, with spaces, and gives it in the harness's order", () => {
    expect(parseTools("agy, claude")).toEqual(["claude", "agy"]);
    expect(parseTools("agy")).toEqual(["agy"]);
    expect(parseTools("claude,claude,")).toEqual(["claude"]);
  });

  test("names what it doesn't know", () => {
    expect(parseTools("claude,codex")).toBe(`"codex" isn't a tool the harness knows. The tools are claude and agy.`);
    expect(parseTools("Claude")).toBe(`"Claude" isn't a tool the harness knows. The tools are claude and agy.`);
  });

  test("asks for at least one tool", () => {
    expect(parseTools("")).toBe("name at least one tool: claude or agy.");
    expect(parseTools(" , ")).toBe("name at least one tool: claude or agy.");
  });
});

group("the saved choice", () => {
  test("sits in the config home, which XDG_CONFIG_HOME moves", () => {
    expect(choiceFile({}, "/home/someone")).toBe("/home/someone/.config/nen/tools.json");
    expect(choiceFile({ XDG_CONFIG_HOME: "/srv/config" }, "/home/someone")).toBe("/srv/config/nen/tools.json");
  });

  test("is read back as it was saved", () => {
    const file = join(temp(), "deep", "nen", "tools.json");
    saveChoice(file, ["agy"]);
    expect(readFileSync(file, "utf8")).toBe('{\n  "tools": [\n    "agy"\n  ]\n}\n');
    expect(readChoice(file)).toEqual(["agy"]);
  });

  test("is undefined when nothing was saved", () => {
    expect(readChoice(join(temp(), "tools.json"))).toBeUndefined();
  });

  test("says what is wrong with a file it can't use", () => {
    expect(readChoice(saved("{ not json"))).toContain("isn't valid JSON");
    for (const content of ["[]", "{}", '{"tools":"claude"}', '{"tools":[1]}']) {
      expect(readChoice(saved(content))).toContain("isn't in the expected shape.");
    }
    expect(readChoice(saved('{"tools":["codex"]}'))).toContain(`"codex" isn't a tool the harness knows.`);
    expect(readChoice(saved('{"tools":[]}'))).toContain("name at least one tool");
  });
});

group("the tools of a machine with no choice saved", () => {
  test("are Claude Code, and Antigravity's CLI where agy is installed", () => {
    expect(defaultTools({ PATH: bin([]) })).toEqual(["claude"]);
    expect(defaultTools({ PATH: bin(["agy"]) })).toEqual(["claude", "agy"]);
    expect(defaultTools({})).toEqual(["claude"]);
  });
});

group("machineChoice", () => {
  test("gives the saved choice over what is installed", () => {
    const home = temp();
    saveChoice(choiceFile({}, home), ["claude"]);
    expect(machineChoice({ PATH: bin(["agy"]) }, home)).toEqual({ tools: ["claude"], saved: true });
  });

  test("falls back to what is installed with no choice saved, or one it can't use", () => {
    expect(machineChoice({ PATH: bin(["agy"]) }, temp())).toEqual({ tools: ["claude", "agy"], saved: false });
    const home = temp();
    mkdirSync(join(home, ".config", "nen"), { recursive: true });
    writeFileSync(choiceFile({}, home), "{ not json");
    expect(machineChoice({ PATH: bin([]) }, home)).toEqual({ tools: ["claude"], saved: false });
  });
});

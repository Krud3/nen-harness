import { describe as group, expect, test } from "bun:test";
import { checkVersion, compareVersions, parseVersion, pluginFiles, type CheckInput } from "./check-version.ts";

const manifest = { name: "nen", version: "0.1.0", description: "A harness." };

function run(overrides: Partial<CheckInput>) {
  return checkVersion({ changed: [], baseManifest: manifest, headManifest: manifest, ...overrides });
}

group("pluginFiles", () => {
  test("keeps only what Claude Code loads from the plugin", () => {
    expect(
      pluginFiles([
        "skills/x/SKILL.md",
        "hooks/hooks.json",
        "bin/tool",
        "lib/wiki.ts",
        ".mcp.json",
        "README.md",
        "docs/handoff.md",
        "user/rules/git.md",
        "scripts/apply.ts",
        "scripts/settings-merge.ts",
        "skillset/x.md",
        ".claude-plugin/marketplace.json",
      ]),
    ).toEqual(["skills/x/SKILL.md", "hooks/hooks.json", "bin/tool", "lib/wiki.ts", ".mcp.json", "scripts/settings-merge.ts"]);
  });

  test("keeps what Antigravity loads from the plugin too", () => {
    expect(
      pluginFiles([
        "antigravity/skills/kit/SKILL.md",
        "agents/claude/doc-writer.md",
        "rules/git.md",
        "hooks.json",
        "mcp_config.json",
        "user/antigravity/settings.json",
        "docs/hooks.json",
      ]),
    ).toEqual(["antigravity/skills/kit/SKILL.md", "agents/claude/doc-writer.md", "rules/git.md", "hooks.json", "mcp_config.json"]);
  });
});

group("versions", () => {
  test("compare by semver", () => {
    const v = (text: string) => parseVersion(text)!;
    expect(compareVersions(v("0.2.0"), v("0.1.9"))).toBeGreaterThan(0);
    expect(compareVersions(v("0.10.0"), v("0.9.0"))).toBeGreaterThan(0);
    expect(compareVersions(v("1.0.0"), v("1.0.0-rc.1"))).toBeGreaterThan(0);
    expect(compareVersions(v("0.1.0"), v("0.1.0"))).toBe(0);
    expect(parseVersion("1.0")).toBeUndefined();
    expect(parseVersion(1)).toBeUndefined();
  });
});

group("checkVersion", () => {
  test("passes when only docs and rules changed", () => {
    expect(run({ changed: ["README.md", "user/rules/git.md", "scripts/apply.ts"] }).ok).toBe(true);
  });

  test("fails when a plugin file changed without a bump", () => {
    const result = run({ changed: ["hooks/hooks.json"] });
    expect(result.ok).toBe(false);
    expect(result.lines).toContain("  hooks/hooks.json");
  });

  test("passes when a plugin file changed and the version went up", () => {
    expect(run({ changed: ["hooks/hooks.json"], headManifest: { ...manifest, version: "0.2.0" } }).ok).toBe(true);
  });

  test("fails when the version went down", () => {
    expect(run({ changed: ["skills/a/SKILL.md"], headManifest: { ...manifest, version: "0.0.9" } }).ok).toBe(false);
  });

  test("counts a manifest change other than the version as a plugin change", () => {
    const result = run({ changed: [".claude-plugin/plugin.json"], headManifest: { ...manifest, description: "New." } });
    expect(result.ok).toBe(false);
    expect(result.lines).toContain("  .claude-plugin/plugin.json");
  });

  test("passes a version-only manifest change", () => {
    expect(run({ changed: [".claude-plugin/plugin.json"], headManifest: { ...manifest, version: "0.1.1" } }).ok).toBe(true);
  });

  test("fails on a missing or invalid version", () => {
    expect(run({ headManifest: { name: "nen" } }).ok).toBe(false);
    expect(run({ headManifest: { ...manifest, version: "next" } }).ok).toBe(false);
  });

  test("passes when the base has no manifest yet", () => {
    expect(run({ changed: ["hooks/hooks.json"], baseManifest: undefined }).ok).toBe(true);
  });

  test("fails when Antigravity's manifest carries another version, and names both", () => {
    const result = run({ antigravity: { base: undefined, head: { name: "nen", version: "0.0.9" } } });
    expect(result.ok).toBe(false);
    expect(result.lines[0]).toBe('.antigravity-plugin/plugin.json has version "0.0.9" and .claude-plugin/plugin.json has "0.1.0".');
  });

  test("counts a new Antigravity manifest as a plugin change", () => {
    const antigravity = { base: undefined, head: { name: "nen", version: "0.1.0" } };
    const result = run({ antigravity });
    expect(result.ok).toBe(false);
    expect(result.lines).toContain("  .antigravity-plugin/plugin.json");
    const bumped = { name: "nen", version: "0.2.0" };
    expect(run({ headManifest: { ...manifest, version: "0.2.0" }, antigravity: { base: undefined, head: bumped } }).ok).toBe(true);
  });

  test("counts a change in Antigravity's manifest other than the version as a plugin change", () => {
    const base = { name: "nen", version: "0.1.0", skills: "antigravity/skills" };
    const result = run({ antigravity: { base, head: { name: "nen", version: "0.1.0" } } });
    expect(result.ok).toBe(false);
    expect(result.lines).toContain("  .antigravity-plugin/plugin.json");
  });

  test("passes when Antigravity's manifest only follows the version", () => {
    const base = { name: "nen", version: "0.1.0" };
    const head = { name: "nen", version: "0.1.1" };
    expect(run({ changed: ["README.md"], headManifest: { ...manifest, version: "0.1.1" }, antigravity: { base, head } }).ok).toBe(true);
  });

  test("a repo without Antigravity's manifest is checked as before", () => {
    expect(run({ changed: ["README.md"], antigravity: { base: undefined, head: undefined } }).ok).toBe(true);
  });
});

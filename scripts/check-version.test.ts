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
        ".mcp.json",
        "README.md",
        "docs/handoff.md",
        "user/rules/git.md",
        "scripts/apply.ts",
        "scripts/settings-merge.ts",
        "skillset/x.md",
        ".claude-plugin/marketplace.json",
      ]),
    ).toEqual(["skills/x/SKILL.md", "hooks/hooks.json", "bin/tool", ".mcp.json", "scripts/settings-merge.ts"]);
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
});

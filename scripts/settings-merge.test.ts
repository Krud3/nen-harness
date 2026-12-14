import { describe as group, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { antigravityDenyCovers, applyBase, denyCovers, findShadowed, parseEntries, removeApplied, type JsonObject } from "./settings-merge.ts";

const base: JsonObject = {
  language: "english",
  env: { CLAUDE_CODE_SUBAGENT_EFFORT: "medium" },
  permissions: {
    allow: ["Bash(nproc)", "Bash(free -h)"],
    deny: ["Bash(gh pr merge *)"],
  },
  extraKnownMarketplaces: {
    "nen-harness": { source: { source: "github", repo: "Krud3/nen-harness" }, autoUpdate: true },
  },
};

group("applyBase", () => {
  test("adds the whole base to empty settings", () => {
    const result = applyBase({}, base, []);
    expect(result.settings).toEqual(base);
    expect(result.conflicts).toEqual([]);
    expect(result.record).toContainEqual({ kind: "value", path: ["language"], value: "english" });
    expect(result.record).toContainEqual({ kind: "container", path: ["env"] });
    expect(result.record).toContainEqual({ kind: "item", path: ["permissions", "allow"], item: "Bash(nproc)" });
  });

  test("keeps the machine's list entries and adds only the missing ones", () => {
    const settings: JsonObject = { permissions: { allow: ["Bash(ls *)", "Bash(nproc)"] } };
    const result = applyBase(settings, base, []);
    expect(result.settings.permissions).toEqual({
      allow: ["Bash(ls *)", "Bash(nproc)", "Bash(free -h)"],
      deny: ["Bash(gh pr merge *)"],
    });
    expect(result.added).not.toContainEqual({ kind: "item", path: ["permissions", "allow"], item: "Bash(nproc)" });
  });

  test("keeps a differing single value and reports it", () => {
    const result = applyBase({ language: "spanish" }, base, []);
    expect(result.settings.language).toBe("spanish");
    expect(result.conflicts).toEqual([{ path: ["language"], machine: "spanish", base: "english" }]);
    expect(result.record).not.toContainEqual({ kind: "value", path: ["language"], value: "english" });
  });

  test("fills a missing nested key inside an existing object", () => {
    const settings: JsonObject = {
      extraKnownMarketplaces: { "nen-harness": { source: { source: "github", repo: "Krud3/nen-harness" } } },
    };
    const result = applyBase(settings, base, []);
    expect(result.settings.extraKnownMarketplaces).toEqual(base.extraKnownMarketplaces);
    expect(result.added).toContainEqual({
      kind: "value",
      path: ["extraKnownMarketplaces", "nen-harness", "autoUpdate"],
      value: true,
    });
    expect(result.added).not.toContainEqual({ kind: "container", path: ["extraKnownMarketplaces"] });
  });

  test("reports a value of another type as a conflict", () => {
    const result = applyBase({ env: "oops" }, base, []);
    expect(result.settings.env).toBe("oops");
    expect(result.conflicts).toEqual([{ path: ["env"], machine: "oops", base: base.env }]);
  });

  test("a second run changes nothing", () => {
    const first = applyBase({ permissions: { allow: ["Bash(ls *)"] } }, base, []);
    const second = applyBase(first.settings, base, first.record);
    expect(second.settings).toEqual(first.settings);
    expect(second.added).toEqual([]);
    expect(second.dropped).toEqual([]);
    expect(second.record).toEqual(first.record);
  });

  test("takes out what an earlier apply added once the base drops it", () => {
    const older: JsonObject = { ...base, tui: "fullscreen" };
    const first = applyBase({}, older, []);
    const second = applyBase(first.settings, base, first.record);
    expect(second.settings.tui).toBeUndefined();
    expect(second.dropped).toEqual([{ kind: "value", path: ["tui"], value: "fullscreen" }]);
    expect(second.record).not.toContainEqual({ kind: "value", path: ["tui"], value: "fullscreen" });
  });

  test("keeps a dropped entry the owner changed since", () => {
    const older: JsonObject = { ...base, tui: "fullscreen" };
    const first = applyBase({}, older, []);
    const second = applyBase({ ...first.settings, tui: "default" }, base, first.record);
    expect(second.settings.tui).toBe("default");
    expect(second.kept).toEqual([{ kind: "value", path: ["tui"], value: "fullscreen" }]);
  });

  test("follows a base value that changed when the machine still holds the old one", () => {
    const first = applyBase({}, base, []);
    const second = applyBase(first.settings, { ...base, language: "spanish" }, first.record);
    expect(second.settings.language).toBe("spanish");
    expect(second.conflicts).toEqual([]);
  });

  test("records an empty object as a value, so remove keeps it once the owner fills it", () => {
    const withEmpty: JsonObject = { sandbox: { network: { tlsTerminate: {} } } };
    const applied = applyBase({}, withEmpty, []);
    expect(applied.added).toContainEqual({ kind: "value", path: ["sandbox", "network", "tlsTerminate"], value: {} });
    expect(removeApplied(applied.settings, applied.record).settings).toEqual({});
    const filled: JsonObject = structuredClone(applied.settings);
    ((filled.sandbox as JsonObject).network as JsonObject).tlsTerminate = { caCertPath: "/ca.pem" };
    expect(removeApplied(filled, applied.record).settings).toEqual({
      sandbox: { network: { tlsTerminate: { caCertPath: "/ca.pem" } } },
    });
  });

  test("leaves a pre-existing value out of the record", () => {
    const result = applyBase({ language: "english" }, base, []);
    expect(result.record).not.toContainEqual({ kind: "value", path: ["language"], value: "english" });
  });
});

group("applyBase with prune", () => {
  const machine: JsonObject = {
    model: "opus",
    permissions: {
      allow: ["Bash(gh api *)", "Bash(nproc)", "Bash(gh pr merge 5)"],
      ask: ["Bash(git push *)"],
      deny: ["Bash(rm -rf *)"],
      additionalDirectories: ["/tmp"],
    },
  };

  test("leaves the permission lists exactly the base's", () => {
    const result = applyBase(machine, base, [], { prune: true });
    const permissions = result.settings.permissions as JsonObject;
    expect(permissions.allow).toEqual(["Bash(nproc)", "Bash(free -h)"]);
    expect(permissions.ask).toEqual([]);
    expect(permissions.deny).toEqual(["Bash(gh pr merge *)"]);
    expect(result.shadowed).toEqual([]);
  });

  test("reports what it pruned and leaves everything else alone", () => {
    const result = applyBase(machine, base, [], { prune: true });
    expect(result.pruned).toEqual([
      { kind: "item", path: ["permissions", "allow"], item: "Bash(gh api *)" },
      { kind: "item", path: ["permissions", "allow"], item: "Bash(gh pr merge 5)" },
      { kind: "item", path: ["permissions", "ask"], item: "Bash(git push *)" },
      { kind: "item", path: ["permissions", "deny"], item: "Bash(rm -rf *)" },
    ]);
    expect(result.settings.model).toBe("opus");
    expect((result.settings.permissions as JsonObject).additionalDirectories).toEqual(["/tmp"]);
    expect(result.record).not.toContainEqual({ kind: "item", path: ["permissions", "allow"], item: "Bash(gh api *)" });
  });

  test("prunes nothing without the option", () => {
    expect(applyBase(machine, base, []).pruned).toEqual([]);
  });
});

group("removeApplied", () => {
  test("restores the settings apply started from", () => {
    const original: JsonObject = {
      model: "opus",
      permissions: { allow: ["Bash(ls *)", "Bash(nproc)"] },
      extraKnownMarketplaces: { "nen-harness": { source: { source: "github", repo: "Krud3/nen-harness" } } },
    };
    const applied = applyBase(original, base, []);
    const removed = removeApplied(applied.settings, applied.record);
    expect(removed.settings).toEqual(original);
    expect(removed.kept).toEqual([]);
  });

  test("keeps a value the owner changed and a container the owner added to", () => {
    const applied = applyBase({}, base, []);
    const edited: JsonObject = structuredClone(applied.settings);
    edited.language = "spanish";
    (edited.env as JsonObject).OTHER = "1";
    const removed = removeApplied(edited, applied.record);
    expect(removed.settings).toEqual({ language: "spanish", env: { OTHER: "1" } });
    expect(removed.kept).toEqual([{ kind: "value", path: ["language"], value: "english" }]);
  });

  test("leaves nothing behind for the real base", () => {
    const realBase = JSON.parse(readFileSync(join(import.meta.dir, "..", "user", "settings.json"), "utf8"));
    const applied = applyBase({}, realBase, []);
    expect(applied.conflicts).toEqual([]);
    expect(removeApplied(applied.settings, applied.record).settings).toEqual({});
  });
});

group("deny rules over machine allow rules", () => {
  test("denyCovers matches prefixes, exact rules and bare tools", () => {
    expect(denyCovers("Bash(gh pr merge *)", "Bash(gh pr merge 5)")).toBe(true);
    expect(denyCovers("Bash(gh pr merge *)", "Bash(gh pr merge *)")).toBe(true);
    expect(denyCovers("Bash(gh pr merge *)", "Bash(gh pr merge:*)")).toBe(true);
    expect(denyCovers("Bash(gh pr merge *)", "Bash(gh pr mergeable)")).toBe(false);
    expect(denyCovers("Bash(gh pr merge *)", "Bash(gh pr view *)")).toBe(false);
    expect(denyCovers("Bash(gh pr merge *)", "Bash")).toBe(true);
    expect(denyCovers("Read(~/.netrc)", "Read(~/.netrc)")).toBe(true);
    expect(denyCovers("Read(~/.netrc)", "Edit(~/.netrc)")).toBe(false);
  });

  test("findShadowed reports only the machine's own allow rules", () => {
    const settings: JsonObject = {
      permissions: { allow: ["Bash(gh pr merge 5)", "Bash(nproc)"], deny: ["Bash(gh pr merge *)"] },
    };
    expect(findShadowed(settings, base)).toEqual([{ allow: "Bash(gh pr merge 5)", deny: "Bash(gh pr merge *)" }]);
  });
});

group("Antigravity deny rules over machine allow rules", () => {
  test("a command rule covers the commands that start with its words", () => {
    expect(antigravityDenyCovers("command(gh pr merge)", "command(gh pr merge)")).toBe(true);
    expect(antigravityDenyCovers("command(gh pr merge)", "command(gh pr merge --squash)")).toBe(true);
    expect(antigravityDenyCovers("command(gh pr merge)", "command(gh pr mergeable)")).toBe(false);
    expect(antigravityDenyCovers("command(gh pr merge)", "command(gh pr)")).toBe(false);
    expect(antigravityDenyCovers("command(gh pr merge)", "read_file(gh pr merge)")).toBe(false);
  });

  test("a file rule covers the folder and what it holds", () => {
    expect(antigravityDenyCovers("read_file(/home/me/.ssh)", "read_file(/home/me/.ssh/id_ed25519)")).toBe(true);
    expect(antigravityDenyCovers("read_file(/home/me/.ssh/)", "read_file(/home/me/.ssh)")).toBe(true);
    expect(antigravityDenyCovers("read_file(/home/me/.ssh)", "read_file(/home/me/.sshd)")).toBe(false);
    expect(antigravityDenyCovers("read_file(/home/me/.ssh)", "write_file(/home/me/.ssh)")).toBe(false);
  });

  test("a domain covers its subdomains, and a server its tools", () => {
    expect(antigravityDenyCovers("read_url(example.com)", "read_url(docs.example.com)")).toBe(true);
    expect(antigravityDenyCovers("read_url(example.com)", "read_url(notexample.com)")).toBe(false);
    expect(antigravityDenyCovers("mcp(sql/*)", "mcp(sql/execute_mutation)")).toBe(true);
    expect(antigravityDenyCovers("mcp(sql/*)", "mcp(sqlite/read)")).toBe(false);
  });

  test("a star covers every target, and a regex only its own text", () => {
    expect(antigravityDenyCovers("command(*)", "command(git status)")).toBe(true);
    expect(antigravityDenyCovers("command(git push)", "command(*)")).toBe(false);
    expect(antigravityDenyCovers("command(regex:curl .*)", "command(curl example.com)")).toBe(false);
    expect(antigravityDenyCovers("command(regex:curl .*)", "command(regex:curl .*)")).toBe(true);
  });

  test("applyBase reports shadowed rules with the check it's given", () => {
    const settings = { permissions: { allow: ["command(gh pr merge --squash)", "command(git status)"] } };
    const base = { permissions: { deny: ["command(gh pr merge)"] } };
    expect(applyBase(settings, base, []).shadowed).toEqual([]);
    expect(applyBase(settings, base, [], { covers: antigravityDenyCovers }).shadowed).toEqual([
      { allow: "command(gh pr merge --squash)", deny: "command(gh pr merge)" },
    ]);
  });
});

group("parseEntries", () => {
  test("accepts what apply writes", () => {
    const { record } = applyBase({}, base, []);
    expect(parseEntries(JSON.parse(JSON.stringify(record)))).toEqual(record);
  });

  test("rejects an unknown shape", () => {
    expect(parseEntries({ entries: [] })).toBeNull();
    expect(parseEntries([{ kind: "value", path: [], value: 1 }])).toBeNull();
    expect(parseEntries([{ kind: "item", path: ["a"] }])).toBeNull();
  });
});

import { afterAll, describe as group, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { checkWiki, extractLinks } from "../lib/wiki.ts";

const WIKI_CLI = join(import.meta.dir, "..", "lib", "wiki.ts");
const made: string[] = [];

afterAll(() => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
});

function workspace(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "wiki-"));
  made.push(root);
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}

group("extractLinks", () => {
  test("extracts Markdown links and ignores fenced code blocks and inline code", () => {
    const md = [
      "# Wiki",
      "- [Decisions](decisions.md)",
      '- [With title](areas/billing.md "Billing")',
      "- [Spaces](<areas/my area.md>)",
      "- Example in inline code: `[fake](missing.md)` and ``[fake2](also-missing.md)``",
      "```markdown",
      "- [Inside fence](not-real.md)",
      "```",
      "~~~",
      "- [Inside tilde fence](not-real-2.md)",
      "~~~",
      "- [Code](../../src/index.ts#L10)",
    ].join("\n");

    expect(extractLinks(md)).toEqual([
      { line: 2, target: "decisions.md" },
      { line: 3, target: "areas/billing.md" },
      { line: 4, target: "areas/my area.md" },
      { line: 12, target: "../../src/index.ts#L10" },
    ]);
  });
});

group("checkWiki", () => {
  test("passes when all links resolve to files or folders and every page is reachable from index.md", () => {
    const root = workspace({
      "src/billing/charge.ts": "export const charge = 1;\n",
      "docs/wiki/index.md": "# Wiki\n- [Decisions](decisions.md)\n- [Billing](areas/billing/)\n- [External](https://example.com)\n- [Anchor](#top)\n",
      "docs/wiki/decisions.md": "# Decisions\n- [Mail](mailto:a@example.com)\n",
      "docs/wiki/areas/billing/index.md": "# Billing\n- [Taxes](taxes.md#vat)\n- [Source](../../../../src/billing/)\n",
      "docs/wiki/areas/billing/taxes.md": "# Taxes\n- [charge.ts](../../../../src/billing/charge.ts)\n",
    });

    const report = checkWiki(root);
    expect(report.ok).toBe(true);
    expect(report.brokenLinks).toEqual([]);
    expect(report.orphans).toEqual([]);
    expect(report.oversized).toEqual([]);
    expect(report.pages).toEqual([
      "docs/wiki/areas/billing/index.md",
      "docs/wiki/areas/billing/taxes.md",
      "docs/wiki/decisions.md",
      "docs/wiki/index.md",
    ]);
  });

  test("fails on broken wiki links, broken code pointers, and links escaping the repo", () => {
    const root = workspace({
      "docs/wiki/index.md": [
        "# Wiki",
        "- [Missing page](decisions.md)",
        "- [Missing code](../../src/nope.ts)",
        "- [Escape](../../../../../../etc/passwd)",
      ].join("\n"),
    });

    const report = checkWiki(root);
    expect(report.ok).toBe(false);
    expect(report.brokenLinks).toEqual([
      { file: "docs/wiki/index.md", line: 2, target: "decisions.md", reason: "target does not exist" },
      { file: "docs/wiki/index.md", line: 3, target: "../../src/nope.ts", reason: "target does not exist" },
      { file: "docs/wiki/index.md", line: 4, target: "../../../../../../etc/passwd", reason: "points outside the repository" },
    ]);
  });

  test("detects orphan pages including disconnected subfolder trees", () => {
    const root = workspace({
      "docs/wiki/index.md": "# Wiki\n- [Decisions](decisions.md)\n",
      "docs/wiki/decisions.md": "# Decisions\n",
      "docs/wiki/areas/stray.md": "# Stray\n",
      "docs/wiki/areas/old/index.md": "# Old\n- [Detail](detail.md)\n",
      "docs/wiki/areas/old/detail.md": "# Detail\n",
    });

    const report = checkWiki(root);
    expect(report.ok).toBe(false);
    expect(report.orphans).toEqual([
      "docs/wiki/areas/old/detail.md",
      "docs/wiki/areas/old/index.md",
      "docs/wiki/areas/stray.md",
    ]);
  });

  test("warns on oversized pages without failing the check", () => {
    const longPage = Array.from({ length: 205 }, (_, i) => `line ${i + 1}`).join("\n");
    const root = workspace({
      "docs/wiki/index.md": "# Wiki\n- [Long](long.md)\n",
      "docs/wiki/long.md": `${longPage}\n`,
    });

    const report = checkWiki(root);
    expect(report.ok).toBe(true);
    expect(report.oversized).toEqual([{ file: "docs/wiki/long.md", lines: 205, maxLines: 200 }]);
  });

  test("fails when docs/wiki or docs/wiki/index.md is missing", () => {
    expect(checkWiki(workspace({})).ok).toBe(false);
    expect(checkWiki(workspace({})).error).toContain("docs/wiki does not exist");

    const missingIndex = checkWiki(workspace({ "docs/wiki/decisions.md": "# Decisions\n" }));
    expect(missingIndex.ok).toBe(false);
    expect(missingIndex.error).toContain("docs/wiki/index.md is missing");
  });

  test("resolves repo-root-relative links starting with /", () => {
    const root = workspace({
      "src/app.ts": "export {};\n",
      "docs/wiki/index.md": "# Wiki\n- [App](/src/app.ts)\n- [Decisions](/docs/wiki/decisions.md)\n",
      "docs/wiki/decisions.md": "# Decisions\n",
    });
    const report = checkWiki(root);
    expect(report.ok).toBe(true);
    expect(report.orphans).toEqual([]);
  });
});

group("wiki.ts CLI", () => {
  test("exits 0 with warnings on oversized pages and exits 1 on broken links", () => {
    const root = workspace({
      "docs/wiki/index.md": "# Wiki\n- [Big](big.md)\n",
      "docs/wiki/big.md": `${Array.from({ length: 12 }, (_, i) => `line ${i + 1}`).join("\n")}\n`,
    });

    const warn = spawnSync(process.execPath, [WIKI_CLI, "check", root, "--max-lines", "10"], { encoding: "utf8" });
    expect(warn.status).toBe(0);
    expect(warn.stdout).toContain("Size warnings (1):");
    expect(warn.stdout).toContain("docs/wiki/big.md: 12 lines (limit 10)");

    writeFileSync(join(root, "docs/wiki/index.md"), "# Wiki\n- [Missing](missing.md)\n");
    const broken = spawnSync(process.execPath, [WIKI_CLI, "check", root, "--json"], { encoding: "utf8" });
    expect(broken.status).toBe(1);
    const parsed = JSON.parse(broken.stdout);
    expect(parsed.ok).toBe(false);
    expect(parsed.brokenLinks).toHaveLength(1);
    expect(parsed.orphans).toEqual(["docs/wiki/big.md"]);
  });

  test("exits 2 on bad CLI arguments", () => {
    const bad = spawnSync(process.execPath, [WIKI_CLI, "unknown"], { encoding: "utf8" });
    expect(bad.status).toBe(2);
  });
});

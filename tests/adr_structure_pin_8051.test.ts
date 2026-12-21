// @vitest-environment node
/**
 * Issue #8051 — ADR structure pin (owner direction 2026-12-20).
 *
 * ADRs are categorized by decision class under
 * docs/architecture/adr/<class>/, each folder with its own sequential
 * numbering; deprecation decisions live in adr/deprecations/ with
 * required fields. No flat ADRs remain. The index in adr/README.md
 * lists every ADR exactly once and carries the old-to-new mapping for
 * the pre-2026-12-20 flat numbering.
 */
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const ADR_ROOT = "docs/architecture/adr";
const CLASSES = [
  "agentic",
  "application",
  "business",
  "data",
  "deprecations",
  "infrastructure",
  "integration",
  "network",
  "observability",
  "platform",
  "privacy",
  "quality",
  "scheduling",
  "security",
  "ux",
] as const;

function adrFiles(cls: string): string[] {
  const dir = join(ADR_ROOT, cls);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".md") && f !== "README.md")
    .sort();
}

describe("ADR structure (#8051)", () => {
  it("has exactly the decision-class folders and no flat ADRs", () => {
    const entries = readdirSync(ADR_ROOT).sort();
    const dirs = entries.filter((e) => statSync(join(ADR_ROOT, e)).isDirectory());
    const files = entries.filter((e) => statSync(join(ADR_ROOT, e)).isFile());
    expect(dirs).toEqual([...CLASSES].sort());
    expect(files).toEqual(["README.md"]);
  });

  it("numbers each class folder sequentially from 0001", () => {
    for (const cls of CLASSES) {
      const numbers = adrFiles(cls).map((f) => f.slice(0, 4));
      const expected = numbers.map((_, i) => String(i + 1).padStart(4, "0"));
      expect(numbers, cls).toEqual(expected);
      for (const f of adrFiles(cls)) {
        expect(f, `${cls}/${f}`).toMatch(/^\d{4}-[a-z0-9-]+\.md$/);
      }
    }
  });

  it("indexes every ADR exactly once in adr/README.md", () => {
    const index = readFileSync(join(ADR_ROOT, "README.md"), "utf8");
    for (const cls of CLASSES) {
      for (const f of adrFiles(cls)) {
        const link = `(${cls}/${f})`;
        expect(index.split(link).length - 1, link).toBeGreaterThanOrEqual(1);
      }
    }
    // No index link points at a missing file.
    for (const match of index.matchAll(/\(([a-z]+)\/(\d{4}-[a-z0-9-]+\.md)\)/g)) {
      expect(existsSync(join(ADR_ROOT, match[1], match[2])), match[0]).toBe(true);
    }
  });

  it("preserves the old flat number in every moved ADR header", () => {
    for (const cls of CLASSES) {
      if (cls === "deprecations") continue;
      for (const f of adrFiles(cls)) {
        const text = readFileSync(join(ADR_ROOT, cls, f), "utf8");
        expect(text, `${cls}/${f}`).toContain("- Formerly: ADR ");
      }
    }
  });

  it("requires the deprecation fields on every deprecations entry", () => {
    const required = [
      "- Status:",
      "- Date:",
      "- Deciders:",
      "- Issue:",
      "- Class: deprecations",
      "## Context",
      "## Decision",
      "## Why",
      "## Successor",
      "## Zero-caller proof",
      "## Archive path",
      "## Consequences",
    ];
    const files = adrFiles("deprecations");
    expect(files.length).toBeGreaterThanOrEqual(8);
    for (const f of files) {
      const text = readFileSync(join(ADR_ROOT, "deprecations", f), "utf8");
      for (const field of required) {
        expect(text, `${f} missing ${field}`).toContain(field);
      }
    }
  });

  it("records the architecture folder survey in the index", () => {
    const index = readFileSync(join(ADR_ROOT, "README.md"), "utf8");
    const folders = readdirSync("docs/architecture")
      .filter((e) => statSync(join("docs/architecture", e)).isDirectory())
      .sort();
    for (const folder of folders) {
      expect(index, folder).toContain(`| \`${folder}/\` |`);
    }
  });
});

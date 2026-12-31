// @vitest-environment node
/**
 * Issue #8051 — ADR structure pin (harvested from #8058, adapted to the
 * domain layout that landed in #8222 and the documentation taxonomy).
 *
 * ADRs live by architectural domain under docs/architecture/adr/<domain>/,
 * mirroring the architecture domain folders, with deprecation decisions in
 * adr/deprecations/. No ADR file sits flat at the adr/ root (only README.md
 * and index.md live there). Numbering is per domain: a number is unique
 * within its domain and may repeat across domains, so an ADR is cited as
 * domain plus number. The README listing indexes every ADR and no listing
 * link points at a missing file.
 */
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const ADR_ROOT = "docs/architecture/adr";
const DOMAINS = [
  "UX",
  "agentic",
  "application",
  "business",
  "cicd",
  "data",
  "deprecations",
  "integration",
  "observability",
  "platform",
  "quality",
  "scheduling",
  "security",
] as const;

// Decision records that predate per-domain numbering and keep their
// established unnumbered name; every other non-deprecation ADR is numbered.
const UNNUMBERED = new Set(["security/iaaa-decisions-1757.md"]);

function adrFiles(domain: string): string[] {
  return readdirSync(join(ADR_ROOT, domain))
    .filter((f) => f.endsWith(".md") && f !== "README.md" && f !== "index.md")
    .sort();
}

describe("ADR structure (#8051)", () => {
  it("has exactly the domain folders and no flat ADRs", () => {
    const entries = readdirSync(ADR_ROOT).sort();
    const dirs = entries.filter((e) => statSync(join(ADR_ROOT, e)).isDirectory());
    const files = entries.filter((e) => statSync(join(ADR_ROOT, e)).isFile());
    expect(dirs).toEqual([...DOMAINS].sort());
    expect(files).toEqual(["README.md", "index.md"]);
  });

  it("gives every domain a README, a generated index, and at least one ADR", () => {
    for (const domain of DOMAINS) {
      expect(existsSync(join(ADR_ROOT, domain, "README.md")), `${domain}/README.md`).toBe(true);
      expect(existsSync(join(ADR_ROOT, domain, "index.md")), `${domain}/index.md`).toBe(true);
      expect(adrFiles(domain).length, domain).toBeGreaterThanOrEqual(1);
    }
  });

  it("numbers ADRs uniquely within each domain", () => {
    for (const domain of DOMAINS) {
      if (domain === "deprecations") continue;
      const numbers: string[] = [];
      for (const f of adrFiles(domain)) {
        if (UNNUMBERED.has(`${domain}/${f}`)) continue;
        expect(f, `${domain}/${f}`).toMatch(/^\d{4}-[a-z0-9-]+\.md$/);
        numbers.push(f.slice(0, 4));
      }
      expect(new Set(numbers).size, `${domain} duplicate ADR number`).toBe(numbers.length);
    }
    for (const f of adrFiles("deprecations")) {
      expect(f, `deprecations/${f}`).toMatch(/^[a-z0-9-]+\.md$/);
    }
  });

  it("indexes every ADR in adr/README.md and every listing link resolves", () => {
    const index = readFileSync(join(ADR_ROOT, "README.md"), "utf8");
    for (const domain of DOMAINS) {
      for (const f of adrFiles(domain)) {
        const link = `(${domain}/${f})`;
        expect(index.split(link).length - 1, link).toBeGreaterThanOrEqual(1);
      }
    }
    for (const match of index.matchAll(/\(([A-Za-z]+)\/([a-z0-9-]+\.md)\)/g)) {
      expect(existsSync(join(ADR_ROOT, match[1], match[2])), match[0]).toBe(true);
    }
  });

  it("maps every domain folder in adr/index.md", () => {
    const index = readFileSync(join(ADR_ROOT, "index.md"), "utf8");
    for (const domain of DOMAINS) {
      expect(index, domain).toContain(`| \`${domain}/\` |`);
    }
  });

  it("requires status, context, and decision or successor on deprecations entries", () => {
    const files = adrFiles("deprecations");
    expect(files.length).toBeGreaterThanOrEqual(6);
    for (const f of files) {
      const text = readFileSync(join(ADR_ROOT, "deprecations", f), "utf8");
      expect(text, `${f} missing status`).toMatch(/^(- Status:|\*\*Status:\*\*)/m);
      expect(
        text.includes("## Context") || text.includes("## What is deprecated"),
        `${f} missing context`,
      ).toBe(true);
      expect(
        text.includes("## Decision") || text.includes("## Successor"),
        `${f} missing decision/successor`,
      ).toBe(true);
    }
  });
});
// GENERATED — converted from tests/adr_structure_pin_8051.test.ts; assertions preserved.

/**
 * One-Way census (#7610, epic #7048 S2).
 *
 * The register (tests/one_way_register.json) names one canonical
 * implementation per slot. This test is the machine check behind
 * "defined once and only once":
 *
 * - Drift: docs/architecture/one-way-register.md's table must match
 *   the JSON (id, slot, capability, canonical, status per row).
 * - Census: every entry carrying a census rule is measured against
 *   the tree. Clear entries are zero-tolerance (baseline 0);
 *   live-duplicate entries carry a shrink-only baseline — the count
 *   may fall as duplicates are retired, never rise. Raising a
 *   baseline needs a recorded disposition in the same PR.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

interface CensusRule {
  pattern: string;
  scope: string;
  baselineFiles: number;
  excludePaths?: string[];
}
interface Entry {
  id: string;
  name: string;
  capability: string;
  canonical: string;
  status: string;
  census?: CensusRule;
}

const ROOT = join(__dirname, "..");
const register = JSON.parse(
  readFileSync(join(ROOT, "tests", "one_way_register.json"), "utf8"),
) as { entries: Entry[] };

function filesUnder(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...filesUnder(p));
    else if (/\.(ts|tsx)$/.test(name)) out.push(p);
  }
  return out;
}

describe("One-Way register (#7610)", () => {
  it("ids are unique and well-formed", () => {
    const ids = register.entries.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^OW-\d{2}$/);
  });

  it("doc table matches the JSON (drift test)", () => {
    const doc = readFileSync(
      join(ROOT, "docs", "architecture", "one-way-register.md"),
      "utf8",
    );
    for (const e of register.entries) {
      const row = `| ${e.id} | ${e.name} | ${e.capability} | \`${e.canonical}\` | ${e.status} |`;
      expect(doc, `missing register row for ${e.id}`).toContain(row);
    }
  });

  for (const entry of register.entries) {
    if (!entry.census) continue;
    const rule = entry.census;
    it(`${entry.id} ${entry.name}: duplicate count within shrink-only baseline`, () => {
      const re = new RegExp(rule.pattern);
      const excluded = new Set(
        (rule.excludePaths ?? []).map((p) => join(ROOT, p)),
      );
      const hits = filesUnder(join(ROOT, rule.scope)).filter(
        (f) => !excluded.has(f) && re.test(readFileSync(f, "utf8")),
      );
      expect(
        hits.length,
        `${entry.id}: ${hits.length} files match /${rule.pattern}/ in ${rule.scope}, baseline ${rule.baselineFiles}. ` +
          `Use the canonical implementation (${entry.canonical}) or record a disposition and raise the baseline in the same PR.`,
      ).toBeLessThanOrEqual(rule.baselineFiles);
    });
  }
});

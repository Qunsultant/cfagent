import { existsSync, readFileSync, existsSync as existsSync7827 } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SEED_INDEX as SEED_INDEX_7827 } from "../../../../src/supra/suprareg/seeding/seedIndex.generated";

/**
 * Generated mirrored contract (#8621): cases generated from the
 * residency matrix (#7800) — the D1 canonical report store lives in
 * the SupraDoc home, SupraKno barrels no longer export it.
 */

describe("canonical store residency contract (#7800/#8621)", () => {
  it.each([
    "src/supra/suprakno/index.ts",
    "src/supra/suprakno/adapters/index.ts",
  ])("%s does not export the moved store", (path) => {
    expect(readFileSync(join(process.cwd(), path), "utf8")).not.toContain(
      "d1CanonicalReportStoreAdapter",
    );
  });
  it("successor lives in the SupraDoc home and old live path is gone", () => {
    expect(
      existsSync(join(process.cwd(), "src/supra/supradoc/adapters/d1CanonicalReportStoreAdapter.ts")),
    ).toBe(true);
    expect(
      existsSync(join(process.cwd(), "src/supra/suprakno/adapters/d1CanonicalReportStoreAdapter.ts")),
    ).toBe(false);
  });
});

describe("suprakno seeding conformance (#7827)", () => {
  it("exactly one generated seed-index entry, path exists", () => {
    const entries = SEED_INDEX_7827.filter((e) => e.owner === "suprakno");
    expect(entries).toHaveLength(1);
    expect(existsSync7827(entries[0].path)).toBe(true);
  });
});

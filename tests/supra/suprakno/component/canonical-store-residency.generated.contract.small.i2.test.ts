/**
 * Generated mirrored contract (#8621): cases generated from the
 * residency matrix (#7800) — the D1 canonical report store lives in
 * the SupraDoc home, SupraKno barrels no longer export it.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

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

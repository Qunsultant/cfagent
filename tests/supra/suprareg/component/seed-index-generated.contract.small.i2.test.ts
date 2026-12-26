// @vitest-environment node
/**
 * Retired from flat tests/seed_index_7827.test.ts into the mirrored
 * generated suite (#8645, policy check (r) #8621), titles preserved.
 * The seed index is generated from the one definition set by
 * scripts/generate-seed-index.mjs in the gen:all/gen:check set.
 */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { SEED_INDEX } from "../../../../src/supra/suprareg/seeding/seedIndex.generated";
describe("seed index #7827", () => {
  it("every capability seeds/ is registered with id/owner/deps/version", () => {
    for (const cap of readdirSync("src/supra")) {
      if (!existsSync(`src/supra/${cap}/seeds/index.ts`)) continue;
      const e = SEED_INDEX.find((x) => x.owner === cap);
      expect(e, cap).toBeTruthy();
      expect(e!.id).toBeTruthy();
      expect(e!.version).toBeGreaterThan(0);
      expect(Array.isArray(e!.dependencies)).toBe(true);
    }
  });
  it("migrations carry no seed INSERT..VALUES; legacy-copy/backfill DML preserved", () => {
    for (const f of readdirSync("src/data/migrations").filter((x) => x.endsWith(".sql"))) {
      const sql = readFileSync(`src/data/migrations/${f}`, "utf8").replace(/--.*$/gm, "");
      // Per statement: seed INSERT/REPLACE..VALUES is forbidden;
      // INSERT OR IGNORE default rows and INSERT..SELECT backfill
      // (ENEO S8 #6128) are not seed loading.
      const seedInsert = sql
        .split(";")
        .some(
          (stmt) =>
            /^\s*(INSERT|REPLACE)\s+(?!OR\s+IGNORE\b)/i.test(stmt) && /\bVALUES\b/i.test(stmt),
        );
      expect(seedInsert, f).toBe(false);
    }
    // 0006/0011 INSERT..SELECT preserves 124 legacy rows; stripping it loses data.
    const m6 = readFileSync("src/data/migrations/0006_key_atomization_6117.sql", "utf8");
    expect((m6.match(/INSERT INTO/g) ?? []).length).toBe(7);
  });
});

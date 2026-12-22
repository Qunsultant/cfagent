import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { SEED_INDEX } from "../src/supra/suprareg/seeding/seedIndex.generated";
describe("seed index #7827", () => {
  it("every capability seeds/ is registered with id/owner/deps/version", () => {
    for (const cap of readdirSync("src/supra")) {
      if (!existsSync(`src/supra/${cap}/seeds/index.ts`)) continue;
      const e = SEED_INDEX.find((x) => x.owner === cap);
      expect(e, cap).toBeTruthy();
      expect(e!.id).toBeTruthy(); expect(e!.version).toBeGreaterThan(0);
      expect(Array.isArray(e!.dependencies)).toBe(true);
    }
  });
  it("migrations are structure-only: zero DML in every migration file (#7827 item 2)", () => {
    for (const f of readdirSync("src/data/migrations").filter((x)=>x.endsWith(".sql"))) {
      const sql = readFileSync(`src/data/migrations/${f}`,"utf8").replace(/--.*$/gm,"");
      // No INSERT/UPDATE/DELETE/REPLACE anywhere — seed rows and
      // legacy transforms (0006/0011 copies, 0012 backfill) run
      // in the seeding job against the retained *_legacy tables.
      expect(/^\s*(INSERT|UPDATE|DELETE|REPLACE)\b/im.test(sql), f).toBe(false);
      expect(/\b(INSERT|UPDATE|DELETE|REPLACE)\b[\s\S]*?;/i.test(sql.replace(/^\s*(CREATE|ALTER|DROP)[\s\S]*?;/gim,"")), f).toBe(false);
    }
    // Legacy tables are retained by the migrations, never dropped
    // before seeding has copied and count-verified their rows.
    for (const f of ["0006_key_atomization_6117.sql","0011_join_tables_6118.sql"]) {
      const sql = readFileSync(`src/data/migrations/${f}`,"utf8");
      expect(sql, f).not.toMatch(/DROP TABLE[^;]*_legacy/);
      expect(sql, f).toMatch(/RENAME TO `\w+_legacy`/);
    }
  });
});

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
  it("migrations structure-only, no DML", () => {
    for (const f of readdirSync("src/data/migrations").filter((x)=>x.endsWith(".sql"))) {
      const sql = readFileSync(`src/data/migrations/${f}`,"utf8").replace(/--.*$/gm,"");
      expect(/^\s*(INSERT|UPDATE|DELETE)\b/im.test(sql), f).toBe(false);
    }
  });
});

// Generated contract (#8399): baseline is idempotent — every
// CREATE TABLE/INDEX uses IF NOT EXISTS, no ALTER/DROP history, so
// reapplying the baseline twice is a no-op. Regenerated each PR.
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("baseline idempotent (#8399)", () => {
  it("all CREATE TABLE/INDEX use IF NOT EXISTS, no ALTER/DROP", () => {
    const dir = "src/data/migrations";
    for (const f of readdirSync(dir).filter((x) => x.endsWith(".sql"))) {
      const sql = readFileSync(`${dir}/${f}`, "utf8");
      expect(sql.match(/CREATE (?:UNIQUE )?(?:TABLE|INDEX) (?!IF NOT EXISTS)/g) ?? []).toEqual([]);
      expect(sql.match(/^(?:ALTER TABLE|DROP TABLE|DROP INDEX)/gm) ?? []).toEqual([]);
    }
  });
});

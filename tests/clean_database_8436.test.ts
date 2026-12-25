import { describe, expect, it } from "vitest";
// @ts-ignore node sqlite
import { DatabaseSync } from "node:sqlite";
import { cleanDatabase } from "../src/data/cleanDatabase";

function adapter(db: any) {
  return {
    prepare(sql: string) {
      return {
        async all() { return { results: db.prepare(sql).all() }; },
        async run() { db.exec(sql); },
      };
    },
  };
}
describe("cleanDatabase S7 (#8436)", () => {
  it("drops, recreates, FK clean", async () => {
    const db = new DatabaseSync(":memory:");
    db.exec("CREATE TABLE junk (id INTEGER); INSERT INTO junk VALUES (1)");
    const r = await cleanDatabase(adapter(db) as any);
    expect(r.tablesDropped).toBe(1);
    expect(r.migrationsApplied).toBeGreaterThan(10);
    expect(r.foreignKeyViolations).toBe(0);
    expect(db.prepare("SELECT count(*) n FROM __drizzle_migrations").get().n).toBe(r.migrationsApplied);
  });
  it("refuses unbound", async () => {
    await expect(cleanDatabase(undefined)).rejects.toThrow("CLEAN_DB_UNBOUND");
  });
});

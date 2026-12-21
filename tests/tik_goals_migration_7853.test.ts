import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Census pin (#7853, SW-23 derived invariant): every table/index the
// drizzle schema declares for SupraTik goals must exist in migrations.
describe("tik_goals migration census (#7853)", () => {
  const schema = readFileSync("src/data/drizzleSchema.ts", "utf8");
  const migrations = readdirSync("src/data/migrations")
    .filter((f) => f.endsWith(".sql"))
    .map((f) => readFileSync(`src/data/migrations/${f}`, "utf8"))
    .join("\n");
  it("schema tables have migrations", () => {
    for (const table of ["tik_goals", "tik_goal_provenance"]) {
      expect(schema).toContain(`sqliteTable("${table}"`);
      expect(migrations).toContain(`CREATE TABLE IF NOT EXISTS \`${table}\``);
    }
  });
  it("schema indexes have migrations", () => {
    const declared = [...schema.matchAll(/index\("(tik_goals_[a-z_]+)"\)/g)].map((m) => m[1]);
    expect(declared.length).toBeGreaterThan(0);
    for (const idx of declared) expect(migrations).toContain(`\`${idx}\``);
  });
});

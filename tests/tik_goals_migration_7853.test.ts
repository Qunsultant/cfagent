import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Census pin (#7853, SW-23 derived invariant): every table/index the
// drizzle schema declares for SupraTik goals must exist in migrations.
describe("tik_goals migration census (#7853)", () => {
  // #7895 schema split: declarations live in per-capability files
  // under src/data/schema/<hub>/; drizzleSchema.ts is a barrel.
  const schema = readdirSync("src/data/schema", { recursive: true })
    .filter((f) => String(f).endsWith(".ts"))
    .map((f) => readFileSync(`src/data/schema/${f}`, "utf8"))
    .join("\n");
  const migrations = readdirSync("src/data/migrations")
    .filter((f) => f.endsWith(".sql"))
    .map((f) => readFileSync(`src/data/migrations/${f}`, "utf8"))
    .join("\n");
  it("schema tables have migrations", () => {
    for (const table of ["tik_goals", "tik_goal_provenance"]) {
      expect(schema).toMatch(new RegExp(`sqliteTable\\(\\s*"${table}"`));
      expect(migrations).toContain(`CREATE TABLE IF NOT EXISTS \`${table}\``);
    }
  });
  it("schema indexes have migrations", () => {
    const declared = [...schema.matchAll(/index\("(tik_goals_[a-z_]+)"\)/g)].map((m) => m[1]);
    expect(declared.length).toBeGreaterThan(0);
    for (const idx of declared) expect(migrations).toContain(`\`${idx}\``);
  });
});

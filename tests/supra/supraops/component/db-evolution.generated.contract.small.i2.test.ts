// GENERATED contract (#8399): complete DB evolution wiring stays integrated.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(p, "utf8");

describe("db evolution generated contract", () => {
  it("entrypoint evolves with coded errors, CI proof wired", () => {
    expect(read("scripts/docker/docker-entrypoint.mjs")).toContain("db-evolution.mjs");
    expect(read("scripts/supraops/run-all.mjs")).toContain("db-evolution");
    expect(JSON.parse(read("package.json")).scripts["qa:db-evolution"]).toContain("--proof");
    const cfg = JSON.parse(read("config/db-evolution.json"));
    expect(cfg.codes.schemaDiverged).toBe("DB_EVOLUTION_SCHEMA_DIVERGED");
  });
  it("no comment-only migrations (drizzle-kit exit 1 RCA)", () => {
    const journal = JSON.parse(read("src/data/migrations/meta/_journal.json"));
    for (const e of journal.entries) {
      const sql = read(`src/data/migrations/${e.tag}.sql`);
      expect(sql.split("\n").some((l) => l.trim() && !l.trim().startsWith("--")), e.tag).toBe(true);
    }
  });
});

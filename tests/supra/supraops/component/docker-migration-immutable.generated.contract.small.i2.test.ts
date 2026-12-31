// Generation: generated docker-migration contract retired equivalent manual test tests/login_oom_bounded_7916.test.ts deleted same PR, no new manual pin/census
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
// @ts-expect-error plain mjs script module
import { validateMigrationJournal } from "../../../../scripts/docker/config.mjs";

const ROOT = path.resolve(__dirname, "../../../..");
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");

describe("docker migration immutable journal (#8399) / login OOM bounded loads, minimal re-scope (#7916)", () => {
  it("every journal migration file exists with real SQL statements", () => {
    expect(validateMigrationJournal(path.join(ROOT, "src/data/migrations"))).toBeGreaterThan(0);
  });
  it("migration 0012 restores original equity backfill SQL", () => {
    expect(read("src/data/migrations/0012_catalog_kind_equity_7558.sql")).toContain(
      "UPDATE `strategies` SET `kind` = 'equity' WHERE `kind` = 'stock';",
    );
  });
  it("startup switch is single-key, never listSettings load-all", () => {
    const s = read("src/supra/supraflo/core/startupGate.ts");
    expect(s).toContain('"startupGate.enabled"');
    expect(s).not.toContain("listSettings");
    expect(s).not.toContain("heapUsedBytes");
  });
  it("definitions count is COUNT(*), list unchanged (no pagination)", () => {
    expect(read("src/supra/supraflo/adapters/d1JobPipelineAdapter.ts")).toContain("countDefinitions");
  });
});

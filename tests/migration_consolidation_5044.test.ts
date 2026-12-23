/**
 * Consolidation checks (#5044, updated for #7279 Drizzle Kit single schema).
 */
import { describe, expect, it } from "vitest";
import { getTableName } from "drizzle-orm";
import * as drizzleSchema from "../src/data/drizzleSchema";
import { listExternalTableNames } from "../src/data/externalDdl";
import * as migrationRunner from "../src/data/migrationRunner.deprecated";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("#5044 migration mechanism consolidation", () => {
  it("D-15: DO adapters opt into applyDoSchemaMigrations cleanly", () => {
    const dataDir = resolve("src/data");
    const optedIn = readdirSync(dataDir)
      .filter((f) => f.startsWith("do") && f.endsWith(".ts"))
      .filter((f) =>
        readFileSync(resolve(dataDir, f), "utf8").includes("applyDoSchemaMigrations"),
      );
    // #8170 archived the opted-in dataset/pending DO adapters; the
    // remaining opted-in files are the schema-migrations ledger plus
    // the job-pipeline and screen-run-lock adapters.
    expect(optedIn.length).toBeGreaterThanOrEqual(3);
  });

  it("D-13: zero hardcoded MIGRATION_00* constants remain in migrationRunner", () => {
    const legacyExports = Object.keys(migrationRunner).filter((k) =>
      /^MIGRATION_0\d+_/.test(k),
    );
    expect(legacyExports).toEqual([]);
  });

  it("D-13: every CREATE TABLE in generated Drizzle SQL maps to a sqliteTable in drizzleSchema", () => {
    const drizzleTables = new Set<string>();
    for (const val of Object.values(drizzleSchema)) {
      if (val && typeof val === "object") {
        try {
          drizzleTables.add(getTableName(val as never));
        } catch {
          // ignore non-table exports
        }
      }
    }
    const sqlTables = listExternalTableNames();
    expect(sqlTables.length).toBeGreaterThanOrEqual(220);
    for (const tbl of sqlTables) {
      expect(drizzleTables.has(tbl), `missing Drizzle table for ${tbl}`).toBe(true);
    }
  });
});

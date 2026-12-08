/**
 * #4282 P1 / #7279 — D1 catalogue: Drizzle-generated SQL is the single D1 schema home.
 */
import { describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { DRIZZLE_MIGRATIONS } from "../src/data/migrationRunner";
import {
  GENERATED_SQL_MIGRATIONS,
  INITIAL_SCHEMA_SQL,
  RECREATE_SEEDS_SQL,
  SEEDS_SQL,
  splitSqlBreakpoints,
} from "../src/data/migrations";
import {
  buildD1Catalogue,
  D1_CATALOGUE_ENTRIES,
  D1_MIGRATION_CODES,
  d1MigrationSql,
} from "../src/data/schemaComponent/d1Catalogue";
import { validateCatalogueEntry } from "../src/data/schemaComponent/catalogue";
import {
  introspectSchema,
  type SchemaModel,
} from "../src/data/schemaComponent/recreateRunner";
import { diffSchema } from "../src/data/schemaComponent/equalityHarness";

async function buildModelFromSql(statements: string[]): Promise<SchemaModel> {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = OFF;");
  for (const stmt of statements) {
    db.exec(stmt);
  }
  db.exec("PRAGMA foreign_keys = ON;");
  const model = await introspectSchema({
    query: async (sql) => db.prepare(sql).all() as Record<string, unknown>[],
  });
  db.close();
  return model;
}

describe("D1 catalogue — Drizzle-generated SQL (#7279, retires #4282 P1)", () => {
  it("catalogues every statement generated in 0000_initial_schema.sql, 0001_seeds.sql, and recreate_seeds.sql", () => {
    const catalogue = buildD1Catalogue();
    const expectedSchemaCount =
      splitSqlBreakpoints(INITIAL_SCHEMA_SQL).length +
      GENERATED_SQL_MIGRATIONS.filter((m) => m.version > 2).reduce(
        (n, m) => n + splitSqlBreakpoints(m.sql).length,
        0,
      );
    const expectedSeedCount =
      splitSqlBreakpoints(SEEDS_SQL).length +
      splitSqlBreakpoints(RECREATE_SEEDS_SQL).length;
    const expectedTotal = expectedSchemaCount + expectedSeedCount;

    expect(D1_CATALOGUE_ENTRIES.length).toBe(expectedTotal);
    expect(catalogue.size()).toBe(expectedTotal);
    expect(catalogue.byKind("schema").length).toBe(expectedSchemaCount);
    expect(catalogue.byKind("seed").length).toBe(expectedSeedCount);

    for (const entry of D1_CATALOGUE_ENTRIES) {
      const validation = validateCatalogueEntry(entry);
      expect(validation.valid, entry.code).toBe(true);
      expect(catalogue.get(entry.code).statement).toBe(entry.statement);
    }

    const codes = new Set(D1_CATALOGUE_ENTRIES.map((e) => e.code));
    expect(codes.size).toBe(expectedTotal);
  });

  it("maps migration versions [1, 2, 3] contiguously to DRIZZLE_MIGRATIONS with only recreate seeds excluded", () => {
    const versions = Object.keys(D1_MIGRATION_CODES)
      .map(Number)
      .sort((a, b) => a - b);
    expect(versions).toEqual([1, 2, 3]);

    const allCodes = new Set<string>();
    for (const version of versions) {
      for (const code of D1_MIGRATION_CODES[version]) {
        expect(allCodes.has(code)).toBe(false);
        allCodes.add(code);
      }
    }
    const runtimeCodes = new Set(
      D1_CATALOGUE_ENTRIES.filter((e) => !e.code.includes(".recreate_")).map(
        (e) => e.code,
      ),
    );
    expect(allCodes).toEqual(runtimeCodes);
  });

  it("seed entries match 0001_seeds.sql and recreate_seeds.sql statements", () => {
    const catalogue = buildD1Catalogue();
    const seedStatements = catalogue
      .byKind("seed")
      .map((entry) => entry.statement.trim().replace(/;+$/, ""))
      .sort();
    expect(seedStatements).toEqual(
      [
        ...splitSqlBreakpoints(SEEDS_SQL),
        ...splitSqlBreakpoints(RECREATE_SEEDS_SQL),
      ]
        .map((s) => s.trim().replace(/;+$/, ""))
        .sort(),
    );
    for (const entry of catalogue.byKind("seed")) {
      expect(entry.code.startsWith("seed.d1.")).toBe(true);
      expect(entry.form).toBe("literal");
    }
  });

  it("assembles each DRIZZLE_MIGRATIONS SQL script from its catalogue codes", () => {
    const catalogue = buildD1Catalogue();
    expect(DRIZZLE_MIGRATIONS.map((m) => m.version)).toEqual([1, 2, 3]);
    for (const migration of DRIZZLE_MIGRATIONS) {
      const codes = D1_MIGRATION_CODES[migration.version];
      const assembled = codes
        .map((code) => catalogue.get(code).statement.trim().replace(/;+$/, ""))
        .join(";\n");
      const actual = d1MigrationSql(migration.version).trim().replace(/;+$/, "");
      expect(actual).toBe(assembled);
    }
  });

  it("equality pin: executing the D1 catalogue on real SQLite matches 0000_initial_schema.sql + later schema migrations in 3NF", async () => {
    const catalogue = buildD1Catalogue();
    const fromCatalogue = await buildModelFromSql(
      catalogue.byKind("schema").map((e) => e.statement),
    );
    const fromExternalSql = await buildModelFromSql([
      ...splitSqlBreakpoints(INITIAL_SCHEMA_SQL),
      ...GENERATED_SQL_MIGRATIONS.filter((m) => m.version > 2).flatMap(
        (m) => splitSqlBreakpoints(m.sql),
      ),
    ]);
    const diff = diffSchema(fromCatalogue, fromExternalSql);
    expect(diff.missingTables).toEqual([]);
    expect(diff.extraTables).toEqual([]);
    expect(diff.missingIndexes).toEqual([]);
    expect(diff.extraIndexes).toEqual([]);
    expect(diff.missingColumns).toEqual([]);
    expect(diff.extraColumns).toEqual([]);
    expect(diff.changedColumns).toEqual([]);
    expect(diff.changedIndexes).toEqual([]);
    expect(diff.missingConstraints).toEqual([]);
    expect(diff.extraConstraints).toEqual([]);

    expect(fromCatalogue.tables["mas_index_members"]).toBeDefined();
    expect(
      fromCatalogue.tables["mas_index_lists"]?.columns.some(
        (c) => c.name === "members_json",
      ),
    ).toBe(false);
    expect(fromCatalogue.tables["mas_feed_datasets"]).toBeDefined();
  });
});

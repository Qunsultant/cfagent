/**
 * #4282 P1 / #7279 — D1 catalogue: Drizzle-generated SQL is the single D1 schema home.
 */
import { describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { DRIZZLE_MIGRATIONS } from "../src/data/migrationRunner";
import { classifyDdlStatement, makeIdempotentDdlStatement } from "../src/data/externalDdl";
import {
  GENERATED_SQL_MIGRATIONS,
  INITIAL_SCHEMA_SQL,
  RECREATE_SEEDS_SQL,
  SEEDS_SQL,
  splitSqlBreakpoints,
} from "../src/data/migrations/index";
import {
  buildD1Catalogue,
  D1_CATALOGUE_ENTRIES,
  D1_MIGRATION_CODES,
  d1MigrationSql,
} from "../src/data/schemaComponent/d1Catalogue";
import { validateCatalogueEntry } from "../src/data/schemaComponent/catalogue";
import { introspectSchema, type SchemaModel } from "../src/data/schemaComponent/recreateRunner";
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
  it("catalogues every statement generated in 0000_initial_schema.sql, 0001_seeds.sql, 0002_restore_stock_market_screen.sql, 0003_schedule_tick_history.sql, 0004_spine_default_parents.sql, 0005_useful_princess_powerful.sql, 0006_key_atomization_6117.sql, 0007_job_definition_seeds.sql, 0009_strategy_profiles_broker.sql, 0010_same_exodus.sql, 0012_catalog_kind_equity_7558.sql, and recreate_seeds.sql", () => {
    const catalogue = buildD1Catalogue();
    // Post-0001 migrations, classified the same way the catalogue
    // classifies them: CREATE TABLE/INDEX and ALTER TABLE statements are schema
    // entries, every other statement is a seed entry. Version 3
    // (0002 restore, data-only) contributes one seed statement;
    // version 4 (0003 tick history, DDL) contributes two schema
    // statements; version 5 (0004 spine parents, data-only)
    // contributes two seed statements; version 6 (0005 loop settings, DDL)
    // contributes one schema statement. Version 7 (0006 atomic keys)
    // is upgrade-only and excluded below: the fresh schema already
    // has atomic keys. Version 8 (0007 job definition seeds, data-only)
    // contributes 104 seed statements. Version 9 (0008 async jobs ledger); version 10 (0009 profile broker)
    // contributes one ALTER schema entry (the broker ADD COLUMN) only — no new
    // table, no data migration. Version 11 (0010 same exodus, DDL, #7424)
    // contributes two schema statements. (Issue #7353, #7320 slice 2, #7146, #7481, #6117, #7402 S3, #7424.)
    const laterStatements = GENERATED_SQL_MIGRATIONS.filter(
      (m) =>
        m.version > 2 &&
        m.tag !== "0006_key_atomization_6117" &&
        m.tag !== "0011_join_tables_6118" &&
        m.tag !== "20261220044000_job_enriched_datasets_7838" &&
        m.tag !== "20261224150000_eneo_s6_tenant_fk_6122",
    ).flatMap((m) => m.statements);
    const laterSchemaStatements = laterStatements.filter(
      (s) =>
        ["create_table", "create_index", "alter_table"].includes(classifyDdlStatement(s).kind) &&
        // A rebuild RENAME alter is not a catalogue entry; the
        // final table's create entry carries it (ENEO S8 #6128).
        !/ALTER\s+TABLE\s+["`]?\w+["`]?\s+RENAME\s+TO/i.test(s),
    );
    // A table-rebuild rename (ENEO S8 #6128:
    // agent_billing_policy__s8 -> agent_billing_policy) supersedes
    // the legacy table's initial create entry: the catalogue
    // holds one create per final table, so each rename whose
    // target was created in the initial schema subtracts one.
    const initialTables = new Set(
      splitSqlBreakpoints(INITIAL_SCHEMA_SQL)
        .map((s) => s.match(/CREATE TABLE(?: IF NOT EXISTS)?\s+["`]?(\w+)["`]?/i)?.[1])
        .filter((n) => n !== undefined),
    );
    const supersededCreates = laterStatements.filter((s) => {
      const m = s.match(/ALTER\s+TABLE\s+["`]?(\w+)["`]?\s+RENAME\s+TO\s+["`]?(\w+)["`]?/i);
      return m !== null && initialTables.has(m[2]);
    }).length;
    const expectedSchemaCount =
      splitSqlBreakpoints(INITIAL_SCHEMA_SQL).length +
      laterSchemaStatements.length -
      supersededCreates;
    // Issue #7353 — version 3 (the 0002 restore) enters the
    // catalogue as seed entries under its migration version.
    const restoreStatements = DRIZZLE_MIGRATIONS.find((m) => m.version === 3)?.statements ?? [];
    const spineParentsStatements =
      DRIZZLE_MIGRATIONS.find((m) => m.version === 5)?.statements ?? [];
    const jobDefinitionSeedStatements =
      DRIZZLE_MIGRATIONS.find((m) => m.version === 8)?.statements ?? [];
    // Version 13 (0012 catalog kind equity, #7558; 0011 is CDO S4 join tables) contributes one
    // data (seed-kind) UPDATE statement.
    const kindEquityStatements = DRIZZLE_MIGRATIONS.find((m) => m.version === 13)?.statements ?? [];
    const expectedSeedCount =
      splitSqlBreakpoints(SEEDS_SQL).length +
      splitSqlBreakpoints(RECREATE_SEEDS_SQL).length +
      restoreStatements.length +
      spineParentsStatements.length +
      jobDefinitionSeedStatements.length +
      kindEquityStatements.length;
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

  it("maps migration versions [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24] contiguously to DRIZZLE_MIGRATIONS with only recreate seeds excluded", () => {
    const versions = Object.keys(D1_MIGRATION_CODES)
      .map(Number)
      .sort((a, b) => a - b);
    expect(versions).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24,
    ]);

    const allCodes = new Set<string>();
    for (const version of versions) {
      for (const code of D1_MIGRATION_CODES[version]) {
        expect(allCodes.has(code)).toBe(false);
        allCodes.add(code);
      }
    }
    const runtimeCodes = new Set(
      D1_CATALOGUE_ENTRIES.filter((e) => !e.code.includes(".recreate_")).map((e) => e.code),
    );
    expect(allCodes).toEqual(runtimeCodes);
  });

  it("seed entries match 0001_seeds.sql, 0002_restore_stock_market_screen.sql, 0004_spine_default_parents.sql, 0007_job_definition_seeds.sql, 0012_catalog_kind_equity_7558.sql, and recreate_seeds.sql statements", () => {
    const catalogue = buildD1Catalogue();
    const seedStatements = catalogue
      .byKind("seed")
      .map((entry) => entry.statement.trim().replace(/;+$/, ""))
      .sort();
    const restoreStatements = DRIZZLE_MIGRATIONS.find((m) => m.version === 3)?.statements ?? [];
    const spineParentsStatements =
      DRIZZLE_MIGRATIONS.find((m) => m.version === 5)?.statements ?? [];
    const jobDefinitionSeedStatements =
      DRIZZLE_MIGRATIONS.find((m) => m.version === 8)?.statements ?? [];
    const kindEquityStatements = DRIZZLE_MIGRATIONS.find((m) => m.version === 13)?.statements ?? [];
    expect(seedStatements).toEqual(
      [
        ...splitSqlBreakpoints(SEEDS_SQL),
        ...splitSqlBreakpoints(RECREATE_SEEDS_SQL),
        ...restoreStatements,
        ...spineParentsStatements,
        ...jobDefinitionSeedStatements,
        ...kindEquityStatements,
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
    expect(DRIZZLE_MIGRATIONS.map((m) => m.version)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24,
    ]);
    for (const migration of DRIZZLE_MIGRATIONS) {
      if (
        migration.tag === "0006_key_atomization_6117" ||
        migration.tag === "0011_join_tables_6118" ||
        migration.tag === "20261220044000_job_enriched_datasets_7838" ||
        migration.tag === "20261224150000_eneo_s6_tenant_fk_6122" ||
        // ENEO S8 (#6128) is a table-rebuild migration like
        // 0006/0011: its SQL (PRAGMA, INSERT..SELECT copies,
        // DROP + RENAME) is not assemblable from the
        // current-schema catalogue entries, whose billing-policy
        // create already carries the final name/shape. The
        // equality pin below still executes its full SQL.
        migration.tag === "20261225160000_eneo_s8_json_6128" ||
        migration.version === 1
      ) {
        continue;
      }
      const codes = D1_MIGRATION_CODES[migration.version];
      const assembled = codes
        .map((code) => catalogue.get(code).statement.trim().replace(/;+$/, ""))
        .join(";\n")
        // The catalogue create shape folds in the ENEO S6
        // tenant FK added by the later excluded rebuild
        // migration; the creating migration's own SQL does not
        // carry it yet. The equality pin verifies the FK.
        .replace(/\n, FOREIGN KEY \("tenant_id"\) REFERENCES "tenants"\("id"\)\)/g, "\n)");
      const actual = d1MigrationSql(migration.version)
        .trim()
        .replace(/;+$/, "")
        .replace(/\n, FOREIGN KEY \("tenant_id"\) REFERENCES "tenants"\("id"\)\)/g, "\n)");
      expect(actual).toBe(assembled);
      // Issue #7353 — the assembly is a real content pin, not just
      // a codes round-trip: the catalogue-assembled SQL equals the
      // migration's own SQL (breakpoints normalized, idempotence
      // applied the same way the runner applies it).
      const migrationSql = migration.sql
        .split("--> statement-breakpoint")
        .map((s) =>
          makeIdempotentDdlStatement(s.replace(/^\s*(--[^\n]*\n\s*)+/, ""))
            .trim()
            .replace(/;+$/, ""),
        )
        // #7654 comment-only DDL migrations assemble to empty.
        .filter(
          (s) =>
            s.replace(/--.*$/gm, "").trim().length > 0 &&
            !/^SELECT\s+1;?$/i.test(s.replace(/^\s*(--[^\n]*\n\s*)+/, "").trim()),
        )
        .join(";\n");
      expect(assembled).toBe(migrationSql);
    }
  });

  it("equality pin: executing the D1 catalogue on real SQLite matches 0000_initial_schema.sql + later schema migrations in 3NF", async () => {
    const catalogue = buildD1Catalogue();
    const fromCatalogue = await buildModelFromSql(
      catalogue
        .byKind("schema")
        // Create entries carry the folded current shape:
        // ALTER-added columns are already in the create, and
        // dropped columns already out of it, so executing the
        // alter entries again would duplicate / fail.
        .filter(
          (e) =>
            !e.code.includes(".alter_table_drop_column_") &&
            !e.code.includes(".alter_table_add_column_"),
        )
        .map((e) => e.statement),
    );
    const fromExternalSql = await buildModelFromSql([
      ...splitSqlBreakpoints(INITIAL_SCHEMA_SQL),
      ...GENERATED_SQL_MIGRATIONS
        // ENEO S6 tenant-FK rebuilds are included here: the
        // catalogue folds their FKs into the current shapes,
        // so the external model must execute them to compare
        // like with like (they stay excluded from catalogue
        // entry derivation above, where they would duplicate
        // create codes).
        .filter(
          (m) =>
            m.version > 2 &&
            m.tag !== "0006_key_atomization_6117" &&
            m.tag !== "0011_join_tables_6118" &&
            m.tag !== "20261220044000_job_enriched_datasets_7838",
        )
        .flatMap((m) => splitSqlBreakpoints(m.sql)),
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
      fromCatalogue.tables["mas_index_lists"]?.columns.some((c) => c.name === "members_json"),
    ).toBe(false);
    expect(fromCatalogue.tables["mas_feed_datasets"]).toBeDefined();
  });
});

/**
 * Canonical live home (#8142 batch cutover, data/schema 8 (#8369)): this file is
 * the live implementation formerly at src/data/schemaComponent/d1Catalogue.deprecated.ts;
 * body, selectors/exports and behaviour are unchanged (parity by
 * construction); every importer was rewired to this path in the
 * same PR and the deprecated copy is archived path-mirrored at
 * archive/src/data/schemaComponent/d1Catalogue.deprecated.ts with a superseded-by marker
 */

/**
 * @deprecated Issue #7279 — superseded by src/data/drizzleSchema.ts and
 * src/data/externalDdl.ts (`drizzle-kit generate` files in `src/data/migrations/*.sql`).
 *
 * This module retains only lightweight compatibility shims derived
 * dynamically from the externalized `.sql` files so existing callers
 * (`d1TableSql`, `d1IndexSql`, `D1_CATALOGUE_ENTRIES`, recreate step
 * assembly) continue to resolve from one source with zero duplicated DDL.
 */
import { createCatalogue, type SchemaCatalogue } from "./catalogue";
import type { CatalogueEntry } from "./catalogueTypes";
import {
  buildExternalD1CatalogueEntries,
  externalIndexSql,
  externalTableSql,
} from "../externalDdl";
import { GENERATED_SQL_MIGRATIONS, splitSqlBreakpoints } from "../migrations/index";
import { BusinessError } from "../../outcomes/outcomeAspects";

/** @deprecated Derived from `src/data/migrations/*.sql` (#7279). */
export const D1_CATALOGUE_ENTRIES: CatalogueEntry[] = buildExternalD1CatalogueEntries();

/**
 * Normalize a DDL statement for comparison: the catalogue injects
 * `IF NOT EXISTS` into CREATE TABLE/INDEX statements
 * (ensureIfNotExists) while the migration SQL carries the raw
 * generated text. Both sides normalize the same way, so a
 * catalogue entry matches exactly the migration statement it came
 * from.
 */
function normalizeDdlStatement(statement: string): string {
  return statement
    .replace(/^\s*(--[^\n]*\n\s*)+/, "")
    .trim()
    .replace(/;+$/, "")
    .replace(/\bIF NOT EXISTS\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Derived from the Drizzle journal (#7279, #7320 slice 2): each
 * journal version's codes are the catalogue entries whose statement
 * appears in that version's SQL — so a new migration (version 3+)
 * maps itself with no hand-listed table names. The recreate-seed
 * entries belong to no journal version and stay out of every
 * version's list, as before.
 */
const codesByVersion: Record<number, readonly string[]> = {};
// Tables whose current shape comes from a rebuild rename
// (ENEO S8 #6128) belong to the renaming migration, not to
// version 1's name-only create match.
const rebuildRenameTargets = new Set(
  GENERATED_SQL_MIGRATIONS.filter(
    (migration) =>
      migration.tag !== "0006_key_atomization_6117" &&
      migration.tag !== "0011_join_tables_6118" &&
      migration.tag !== "20261220044000_job_enriched_datasets_7838" &&
      migration.tag !== "20261224150000_eneo_s6_tenant_fk_6122",
  ).flatMap((migration) =>
    splitSqlBreakpoints(migration.sql)
      .map((s) => s.match(/ALTER\s+TABLE\s+["`]?(\w+)["`]?\s+RENAME\s+TO\s+["`]?(\w+)["`]?/i))
      .filter((m) => m !== null)
      .map((m) => (m as RegExpMatchArray)[2]),
  ),
);
for (const migration of GENERATED_SQL_MIGRATIONS) {
  if (
    migration.tag === "0006_key_atomization_6117" ||
    migration.tag === "0011_join_tables_6118" ||
    migration.tag === "20261220044000_job_enriched_datasets_7838" ||
    migration.tag === "20261224150000_eneo_s6_tenant_fk_6122"
  ) {
    codesByVersion[migration.version] = [];
    continue;
  }
  const statements = new Set(splitSqlBreakpoints(migration.sql).map(normalizeDdlStatement));
  // A rebuild rename's final-table create entry (ENEO S8
  // #6128: agent_billing_policy__s8 -> agent_billing_policy)
  // belongs to the migration that renames it; its statement
  // carries the final name, so it cannot match by text.
  const renameTargets = splitSqlBreakpoints(migration.sql)
    .map((s) => s.match(/ALTER\s+TABLE\s+["`]?(\w+)["`]?\s+RENAME\s+TO\s+["`]?(\w+)["`]?/i))
    .filter((m) => m !== null)
    .map((m) => (m as RegExpMatchArray)[2]);
  codesByVersion[migration.version] = D1_CATALOGUE_ENTRIES.filter(
    (entry) =>
      statements.has(normalizeDdlStatement(entry.statement)) ||
      (entry.code.endsWith(".create_table") && renameTargets.includes(entry.table)) ||
      (migration.tag.includes("eneo_s5") &&
        entry.code.includes(".alter_table_drop_column_") &&
        [...statements].some((s) =>
          s.toLowerCase().includes(entry.code.split("_drop_column_")[1]),
        )) ||
      // A create entry's folded current shape (ALTER-added
      // columns, rebuild FKs) need not match its creating
      // migration's text; it belongs to the version that
      // creates the table. Rename targets belong to the
      // renaming version above, not their legacy create.
      (entry.code.endsWith(".create_table") &&
        !rebuildRenameTargets.has(entry.table) &&
        [...statements].some((s) =>
          new RegExp(
            `CREATE TABLE\\s+(?:IF NOT EXISTS\\s+)?["\x60]?${entry.table}["\x60]?\\s*\\(`,
            "i",
          ).test(s),
        )),
  ).map((entry) => entry.code);
}
export const D1_MIGRATION_CODES: Record<number, readonly string[]> = codesByVersion;

/** @deprecated Derived from the Drizzle journal (#7279, #7320 slice 2) — superseded by src/data/migrations/*.sql. */
export const D1_MIGRATION_VERSIONS: readonly number[] = GENERATED_SQL_MIGRATIONS.map(
  (migration) => migration.version,
);

/** @deprecated Kept for recreate / diagnostic API compatibility. */
export interface D1MigrationSqlShape {
  prefix: string;
  separator: string;
  suffix: string;
}

/** @deprecated Kept for compatibility. */
export const DEFAULT_D1_MIGRATION_SQL_SHAPE: D1MigrationSqlShape = {
  prefix: "",
  separator: ";\n",
  suffix: ";",
};

/** @deprecated Empty shape override map post-Drizzle cutover (#7279). */
export const D1_MIGRATION_SQL_SHAPES: Readonly<Partial<Record<number, D1MigrationSqlShape>>> = {};

/** @deprecated Build a catalogue backed by `src/data/migrations/*.sql`. */
export function buildD1Catalogue(): SchemaCatalogue {
  const catalogue = createCatalogue();
  for (const entry of D1_CATALOGUE_ENTRIES) {
    catalogue.register(entry);
  }
  return catalogue;
}

/** @deprecated Backed by `src/data/migrations/*.sql` (#7279). */
export const D1_CATALOGUE: SchemaCatalogue = buildD1Catalogue();

/** @deprecated Resolve a single externalized statement by code. */
export function d1StatementSql(code: string): string {
  return D1_CATALOGUE.get(code).statement;
}

/** @deprecated Prefer `externalTableSql` in `src/data/externalDdl.ts`. */
export function d1TableSql(table: string): string {
  return externalTableSql(table);
}

/** @deprecated Prefer `externalIndexSql` in `src/data/externalDdl.ts`. */
export function d1IndexSql(indexName: string): string {
  return externalIndexSql(indexName);
}

function stripForeignKeyConstraints(sqlText: string): string {
  return sqlText
    .replace(
      /,\s*(?:CONSTRAINT\s+\w+\s+)?FOREIGN\s+KEY\s*\([^)]+\)\s*REFERENCES\s+[\w"`]+(?:\s*\([^)]+\))?(?:\s+ON\s+(?:DELETE|UPDATE)\s+(?:CASCADE|RESTRICT|NO\s+ACTION|SET\s+NULL|SET\s+DEFAULT))*/gi,
      "",
    )
    .replace(
      /\s+REFERENCES\s+[\w"`]+(?:\s*\([^)]+\))?(?:\s+ON\s+(?:DELETE|UPDATE)\s+(?:CASCADE|RESTRICT|NO\s+ACTION|SET\s+NULL|SET\s+DEFAULT))*/gi,
      "",
    );
}

/**
 * Look up the externalized `create_table` entry for a table, stripping
 * cross-table FK constraints for single-table DO/SQLite fallback callers.
 */
export function findLatestD1CreateTableEntry(table: string): CatalogueEntry | undefined {
  for (let i = D1_CATALOGUE_ENTRIES.length - 1; i >= 0; i--) {
    const candidate = D1_CATALOGUE_ENTRIES[i];
    if (candidate.table === table && candidate.code.endsWith(".create_table")) {
      return {
        ...candidate,
        statement: stripForeignKeyConstraints(candidate.statement),
      };
    }
  }
  return undefined;
}

/** @deprecated Assemble externalized SQL for migration version 1, 2, or 3. Superseded by DRIZZLE_MIGRATIONS in src/data/migrationRunner.ts — use that instead. */
export function d1MigrationSql(version: number): string {
  const codes = D1_MIGRATION_CODES[version];
  if (!codes) {
    throw new BusinessError(`no D1 catalogue section for migration version ${version}`);
  }
  const statements = codes.map((code) =>
    D1_CATALOGUE.get(code).statement.trim().replace(/;+$/, ""),
  );
  return statements.join(";\n") + ";";
}

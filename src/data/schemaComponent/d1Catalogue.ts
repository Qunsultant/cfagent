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
  classifyDdlStatement,
  externalIndexSql,
  externalTableSql,
} from "../externalDdl";
import { GENERATED_SQL_MIGRATIONS } from "../migrations";

/** @deprecated Derived from `src/data/migrations/*.sql` (#7279). */
export const D1_CATALOGUE_ENTRIES: CatalogueEntry[] =
  buildExternalD1CatalogueEntries();

/**
 * Issue #7424 — the tables a later DDL migration creates, by
 * version (version 4: `schedule_watchdog_first_seen`,
 * `goal_firing_markers`). A table belongs to the migration that
 * created it; schema codes carry no version, so the version → codes
 * map below derives each later version's set from that migration's
 * own CREATE TABLE statements.
 */
const LATER_DDL_TABLES_BY_VERSION = new Map<number, ReadonlySet<string>>(
  GENERATED_SQL_MIGRATIONS.filter((m) => m.version > 2).map((m) => [
    m.version,
    new Set(
      m.statements
        .map((s) => classifyDdlStatement(s))
        .filter((info) => info.kind === "create_table" && info.name)
        .map((info) => info.name as string),
    ),
  ]),
);

function schemaCodesForVersion(version: number): readonly string[] {
  const tables = LATER_DDL_TABLES_BY_VERSION.get(version) ?? new Set<string>();
  return D1_CATALOGUE_ENTRIES.filter(
    (e) => e.kind === "schema" && tables.has(e.table),
  ).map((e) => e.code);
}

/** @deprecated Derived from generated Drizzle migrations (#7279). */
export const D1_MIGRATION_CODES: Record<number, readonly string[]> = {
  1: D1_CATALOGUE_ENTRIES.filter(
    (e) =>
      e.kind === "schema" &&
      ![...LATER_DDL_TABLES_BY_VERSION.values()].some((tables) =>
        tables.has(e.table),
      ),
  ).map((e) => e.code),
  2: D1_CATALOGUE_ENTRIES.filter(
    (e) => e.kind === "seed" && /\.seed_\d+$/.test(e.code),
  ).map((e) => e.code),
  // Issue #7353 — version 3: the post-0001 data-only restore
  // migration (0002_restore_stock_market_screen.sql). Its catalogue
  // codes carry the `.v3_seed_` infix (see
  // buildExternalD1CatalogueEntries in externalDdl.ts).
  3: D1_CATALOGUE_ENTRIES.filter(
    (e) => e.kind === "seed" && e.code.includes(".v3_seed_"),
  ).map((e) => e.code),
  // Issue #7424 — version 4: the first later DDL migration
  // (0003_same_exodus.sql creates the watchdog marker tables).
  // Its statements are schema entries, so version 4 maps to the
  // schema codes of the tables migration 4 creates, and version 1
  // above excludes them.
  4: schemaCodesForVersion(4),
};

/** @deprecated Derived from generated Drizzle migrations (#7279). */
export const D1_MIGRATION_VERSIONS: readonly number[] = [1, 2, 3, 4];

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
export const D1_MIGRATION_SQL_SHAPES: Readonly<
  Partial<Record<number, D1MigrationSqlShape>>
> = {};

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
export function findLatestD1CreateTableEntry(
  table: string,
): CatalogueEntry | undefined {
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
    throw new Error(`no D1 catalogue section for migration version ${version}`);
  }
  const statements = codes.map((code) =>
    D1_CATALOGUE.get(code).statement.trim().replace(/;+$/, ""),
  );
  return statements.join(";\n") + ";";
}

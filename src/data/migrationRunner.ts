/**
 * Externalized Drizzle Kit SQL migration runner (#7279).
 *
 * Schema DDL lives exclusively in the Drizzle schema (`src/data/drizzleSchema.ts`)
 * and its `drizzle-kit generate` `.sql` files (`src/data/migrations/*.sql`).
 * This module contains zero hardcoded DDL statements and no hand-maintained
 * migration registry.
 *
 * Concurrency & safety properties preserved across the Drizzle cutover:
 *  - Marker-last discipline (`__drizzle_migrations` for Drizzle migrations,
 *    `_migrations` for custom test/caller `DataMigration[]` arrays).
 *  - Lock-free hot path: autocommit marker scan first; acquires per-binding
 *    serializing lock only when unapplied migrations remain (#7245).
 *  - Pre-cutover DB compatibility: if `_migrations` already reached version
 *    115 before cutover, `0000_initial_schema` applies idempotently with
 *    `IF NOT EXISTS` and `0001_seeds` is marked applied without overwriting live rows.
 *  - `PRAGMA foreign_keys = OFF` during migration execution, resetting the
 *    binding's FK gate memo afterward so subsequent runtime queries honor
 *    the `d1_fk_enforcement` flag (#6115).
 */
import { sql } from "drizzle-orm";
import {
  resetD1ForeignKeysGate,
  resolveD1ForeignKeysKey,
} from "./d1ForeignKeys";
import {
  getRunnerBookkeepingStatements,
  makeIdempotentDdlStatement,
} from "./externalDdl";
import {
  GENERATED_SQL_MIGRATIONS,
  splitSqlBreakpoints,
  type GeneratedSqlMigration,
} from "./migrations";

/** Legacy migration descriptor shape retained for explicit test migrations. */
export interface DataMigration {
  readonly version: number;
  readonly name: string;
  readonly sql: string;
}

/** Minimal D1 / SQLite runner handle required by the migration runner. */
export interface MigrationDb {
  run(query: unknown): Promise<unknown>;
  all<T = unknown>(query: unknown): Promise<T[]>;
}

/** Re-export generated Drizzle SQL migrations assembled from `_journal.json`. */
export const DRIZZLE_MIGRATIONS: GeneratedSqlMigration[] =
  GENERATED_SQL_MIGRATIONS;

/** Statements per atomic batch chunk (#7245 — stays within D1's batch limits). */
export const MIGRATION_BATCH_CHUNK_SIZE = 50;

const PRE_CUTOVER_LEGACY_VERSION = 115;

interface RawBatchClient {
  prepare(sqlText: string): {
    bind(...params: unknown[]): { run(): Promise<unknown> };
  };
  batch(statements: Array<{ run(): Promise<unknown> }>): Promise<unknown[]>;
}

function batchClientFor(db: MigrationDb): RawBatchClient | undefined {
  const raw = (db as unknown as { $client?: unknown }).$client;
  if (!raw || typeof raw !== "object") return undefined;
  const target = resolveD1ForeignKeysKey(raw) as Partial<RawBatchClient>;
  if (
    typeof target.prepare !== "function" ||
    typeof target.batch !== "function"
  ) {
    return undefined;
  }
  return raw as RawBatchClient;
}

const bindingLocks = new WeakMap<object, Promise<void>>();

async function withBindingLock<T>(
  key: object,
  fn: () => Promise<T>,
): Promise<T> {
  const prev = bindingLocks.get(key) ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  bindingLocks.set(
    key,
    prev.then(
      () => current,
      () => current,
    ),
  );
  await prev;
  try {
    return await fn();
  } finally {
    release();
  }
}

async function ensureBookkeepingTables(db: MigrationDb): Promise<void> {
  for (const stmt of getRunnerBookkeepingStatements()) {
    await db.run(sql.raw(stmt));
  }
}

async function executeChunkedStatements(
  client: RawBatchClient,
  statements: string[],
  finalMarkerSql?: { sqlText: string; params: unknown[] },
): Promise<void> {
  const chunks: string[][] = [];
  for (let i = 0; i < statements.length; i += MIGRATION_BATCH_CHUNK_SIZE) {
    chunks.push(statements.slice(i, i + MIGRATION_BATCH_CHUNK_SIZE));
  }
  if (chunks.length === 0 && finalMarkerSql) {
    await client
      .prepare(finalMarkerSql.sqlText)
      .bind(...finalMarkerSql.params)
      .run();
    return;
  }
  for (let c = 0; c < chunks.length; c++) {
    const chunk = chunks[c];
    const isLast = c === chunks.length - 1;
    let prepared: Array<{ run(): Promise<unknown> }>;
    try {
      prepared = chunk.map((s) => client.prepare(s).bind());
      if (isLast && finalMarkerSql) {
        prepared.push(
          client.prepare(finalMarkerSql.sqlText).bind(...finalMarkerSql.params),
        );
      }
    } catch {
      const lazy = (sqlText: string, params: unknown[] = []) => ({
        async run(): Promise<unknown> {
          return client.prepare(sqlText).bind(...params).run();
        },
      });
      prepared = chunk.map((s) => lazy(s));
      if (isLast && finalMarkerSql) {
        prepared.push(lazy(finalMarkerSql.sqlText, finalMarkerSql.params));
      }
    }
    await client.batch(prepared);
  }
}

/* ------------------------------------------------------------------ */
/* Drizzle Kit migration path (`__drizzle_migrations`)                 */
/* ------------------------------------------------------------------ */

interface DrizzleMigrationRow {
  hash: string;
}

interface LegacyMaxVersionRow {
  max_ver: number | null;
}

async function readAppliedDrizzleTags(db: MigrationDb): Promise<Set<string>> {
  const rows = await db.all<DrizzleMigrationRow>(
    sql`SELECT hash FROM __drizzle_migrations`,
  );
  return new Set(rows.map((r) => r.hash));
}

async function recordDrizzleTag(
  db: MigrationDb,
  tag: string,
  nowMs: number,
): Promise<void> {
  await db.run(
    sql`INSERT INTO __drizzle_migrations (hash, created_at) VALUES (${tag}, ${nowMs})`,
  );
}

async function hasLegacyCutoverState(db: MigrationDb): Promise<boolean> {
  try {
    const rows = await db.all<LegacyMaxVersionRow>(
      sql`SELECT MAX(version) AS max_ver FROM _migrations`,
    );
    const maxVer = rows[0]?.max_ver;
    return typeof maxVer === "number" && maxVer >= PRE_CUTOVER_LEGACY_VERSION;
  } catch {
    return false;
  }
}

async function applyDrizzleMigration(
  db: MigrationDb,
  migration: GeneratedSqlMigration,
  preCutover: boolean,
  nowMs: number,
): Promise<boolean> {
  const applied = await readAppliedDrizzleTags(db);
  if (applied.has(migration.tag)) {
    return false;
  }
  // Pre-cutover v115 DBs already contain seeded live data: mark 0001_seeds
  // recorded without overwriting existing rows while still applying
  // 0000_initial_schema idempotently (IF NOT EXISTS) so new 3NF tables/indexes land.
  if (preCutover && migration.tag === "0001_seeds") {
    await recordDrizzleTag(db, migration.tag, nowMs);
    return true;
  }
  const statements = migration.statements.map(makeIdempotentDdlStatement);
  const client = batchClientFor(db);
  try {
    if (!client) {
      for (const stmt of statements) {
        await db.run(sql.raw(stmt));
      }
      await recordDrizzleTag(db, migration.tag, nowMs);
    } else {
      await executeChunkedStatements(client, statements, {
        sqlText:
          "INSERT INTO __drizzle_migrations (hash, created_at) VALUES (?, ?)",
        params: [migration.tag, nowMs],
      });
    }
  } catch (error) {
    const recheck = await readAppliedDrizzleTags(db);
    if (recheck.has(migration.tag)) {
      return false;
    }
    throw error;
  }
  return true;
}

async function applyDrizzleMigrationsInner(
  db: MigrationDb,
  nowMs: number,
): Promise<number[]> {
  const preCutover = await hasLegacyCutoverState(db);
  const appliedVersions: number[] = [];
  for (const migration of GENERATED_SQL_MIGRATIONS) {
    const didApply = await applyDrizzleMigration(
      db,
      migration,
      preCutover,
      nowMs,
    );
    if (didApply) {
      appliedVersions.push(migration.version);
    }
  }
  return appliedVersions;
}

/* ------------------------------------------------------------------ */
/* Custom DataMigration[] path (`_migrations` for isolated unit tests) */
/* ------------------------------------------------------------------ */

interface MigrationMarkerRow {
  version: number;
  name: string;
}

function migrationMarkerMismatchError(
  migration: DataMigration,
  recordedName: string,
): Error {
  return new Error(
    `Migration ${migration.version} is recorded in _migrations with a different name ("${recordedName}") than expected ("${migration.name}").`,
  );
}

async function readMigrationMarker(
  db: MigrationDb,
  migration: DataMigration,
): Promise<MigrationMarkerRow | undefined> {
  const rows = await db.all<MigrationMarkerRow>(sql`
    SELECT version, name FROM _migrations WHERE version = ${migration.version}
  `);
  return rows[0];
}

async function recordMigrationMarker(
  db: MigrationDb,
  migration: DataMigration,
  nowMs: number,
): Promise<void> {
  let markerError: unknown;
  let markerInserted = true;
  try {
    await db.run(sql`
      INSERT INTO _migrations (version, name, applied_at_ms)
      VALUES (${migration.version}, ${migration.name}, ${nowMs})
    `);
  } catch (err) {
    markerInserted = false;
    markerError = err;
  }
  if (!markerInserted) {
    const recorded = await readMigrationMarker(db, migration);
    if (!recorded) throw markerError;
    if (recorded.name !== migration.name) {
      throw migrationMarkerMismatchError(migration, recorded.name);
    }
  }
}

function splitCustomStatements(sqlText: string): string[] {
  if (sqlText.includes("--> statement-breakpoint")) {
    return splitSqlBreakpoints(sqlText);
  }
  return sqlText
    .split(";")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

async function applyOneCustomMigration(
  db: MigrationDb,
  migration: DataMigration,
  nowMs: number,
): Promise<void> {
  const statements = splitCustomStatements(migration.sql);
  const client = batchClientFor(db);
  if (!client) {
    for (const statement of statements) {
      await db.run(sql.raw(statement));
    }
    await recordMigrationMarker(db, migration, nowMs);
    return;
  }
  try {
    await executeChunkedStatements(client, statements, {
      sqlText:
        "INSERT INTO _migrations (version, name, applied_at_ms) VALUES (?, ?, ?)",
      params: [migration.version, migration.name, nowMs],
    });
  } catch (error) {
    const recorded = await readMigrationMarker(db, migration);
    if (recorded) {
      if (recorded.name !== migration.name) {
        throw migrationMarkerMismatchError(migration, recorded.name);
      }
      return;
    }
    throw error;
  }
}

async function hasUnappliedCustomMigrations(
  db: MigrationDb,
  migrations: DataMigration[],
): Promise<boolean> {
  if (migrations.length === 0) return false;
  const sorted = [...migrations].sort((a, b) => a.version - b.version);
  let rows: MigrationMarkerRow[];
  try {
    rows = await db.all<MigrationMarkerRow>(
      sql`SELECT version, name FROM _migrations`,
    );
  } catch {
    return true;
  }
  const byVersion = new Map<number, string>();
  for (const row of rows) {
    byVersion.set(row.version, row.name);
  }
  for (const m of sorted) {
    const recorded = byVersion.get(m.version);
    if (recorded === undefined) return true;
    if (recorded !== m.name) {
      throw migrationMarkerMismatchError(m, recorded);
    }
  }
  return false;
}

async function applyCustomMigrationsInner(
  db: MigrationDb,
  migrations: DataMigration[],
  nowMs: number,
): Promise<number[]> {
  const sorted = [...migrations].sort((a, b) => a.version - b.version);
  const appliedVersions: number[] = [];
  for (const migration of sorted) {
    const existing = await readMigrationMarker(db, migration);
    if (existing) {
      if (existing.name !== migration.name) {
        throw migrationMarkerMismatchError(migration, existing.name);
      }
      continue;
    }
    await applyOneCustomMigration(db, migration, nowMs);
    appliedVersions.push(migration.version);
  }
  return appliedVersions;
}

/* ------------------------------------------------------------------ */
/* Public runner entry points                                          */
/* ------------------------------------------------------------------ */

/**
 * Apply all Drizzle Kit externalized D1 migrations (`0000_initial_schema`,
 * `0001_seeds`). Idempotent on empty, pre-cutover, and already-migrated DBs.
 */
export async function migrateD1Database(
  db: MigrationDb,
  nowMs: number = Date.now(),
): Promise<number[]> {
  return applyMigrations(db, undefined, nowMs);
}

/**
 * Apply pending database migrations in order. Idempotent.
 *
 * When `migrations` is omitted, applies the Drizzle Kit generated SQL
 * migrations from `src/data/migrations/*.sql` (tracked in `__drizzle_migrations`).
 * When an explicit `migrations` array is passed (used by isolated runner tests),
 * applies those custom migrations using `_migrations`.
 */
export async function applyMigrations(
  db: MigrationDb,
  migrations?: DataMigration[],
  nowMs: number = Date.now(),
): Promise<number[]> {
  await db.run(sql.raw("PRAGMA foreign_keys = OFF"));
  const client = (db as unknown as { $client?: object }).$client ?? db;
  const bindingKey = resolveD1ForeignKeysKey(client as object);
  try {
    await ensureBookkeepingTables(db);

    if (migrations !== undefined) {
      if (!(await hasUnappliedCustomMigrations(db, migrations))) {
        return [];
      }
      return await withBindingLock(bindingKey, () =>
        applyCustomMigrationsInner(db, migrations, nowMs),
      );
    }

    try {
      const appliedTags = await readAppliedDrizzleTags(db);
      if (GENERATED_SQL_MIGRATIONS.every((m) => appliedTags.has(m.tag))) {
        return [];
      }
    } catch {
      // Fall through to locked migration path.
    }

    return await withBindingLock(bindingKey, () =>
      applyDrizzleMigrationsInner(db, nowMs),
    );
  } finally {
    resetD1ForeignKeysGate(bindingKey);
  }
}

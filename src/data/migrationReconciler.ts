/**
 * Live D1 migration home: the externalized Drizzle Kit SQL
 * migration runner (#7279) plus the referential-spine reconciler
 * facade over it. Schema DDL lives exclusively in the Drizzle
 * schema (`src/data/drizzleSchema.ts`) and its
 * `drizzle-kit generate` `.sql` files (`src/data/migrations/*.sql`,
 * loaded by `src/data/externalDdl.ts`); this module contains zero
 * hardcoded DDL statements and no hand-maintained migration
 * registry. Production schema creation is pre-deploy only
 * (`scripts/ci/predeploy-d1-migrate.mjs`); the in-process runner
 * serves the SupraPod migration job and test database setup.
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
  GENERATED_SQL_MIGRATIONS,
  getRunnerBookkeepingStatements,
  listExternalIndexNames,
  listExternalTableNames,
  makeIdempotentDdlStatement,
  splitSqlBreakpoints,
  type GeneratedSqlMigration,
} from "./externalDdl";
import { BusinessError } from "../outcomes/outcomeAspects";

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

async function hasCompositePrimaryKey(
  db: MigrationDb,
  table: string,
  expectedColumns: string[],
): Promise<boolean> {
  const rows = await db.all<{ name: string; pk: number }>(
    sql.raw(`PRAGMA table_info(${table})`),
  );
  const actualColumns = rows
    .filter((row) => row.pk > 0)
    .sort((a, b) => a.pk - b.pk)
    .map((row) => row.name);
  return (
    actualColumns.length === expectedColumns.length &&
    actualColumns.every((column, index) => column === expectedColumns[index])
  );
}

async function hasForeignKey(
  db: MigrationDb,
  table: string,
  referencedTable: string,
  expectedColumns: Array<{ from: string; to: string }>,
): Promise<boolean> {
  const rows = await db.all<{
    id: number;
    seq: number;
    table: string;
    from: string;
    to: string;
  }>(sql.raw(`PRAGMA foreign_key_list(${table})`));
  const matchingRows = rows
    .filter((row) => row.table === referencedTable)
    .sort((a, b) => a.seq - b.seq);
  return (
    matchingRows.length === expectedColumns.length &&
    matchingRows.every(
      (row, index) =>
        row.from === expectedColumns[index].from &&
        row.to === expectedColumns[index].to,
    )
  );
}

async function hasKeyAtomizationSchema(db: MigrationDb): Promise<boolean> {
  const primaryKeys = await Promise.all([
    hasCompositePrimaryKey(db, "job_pipeline_artifacts", ["run_id", "artifact_key"]),
    hasCompositePrimaryKey(db, "job_pipeline_definition_versions", ["job_id", "version"]),
    hasCompositePrimaryKey(db, "agent_price_catalogue", ["product_id", "segment", "version"]),
    hasCompositePrimaryKey(db, "mas_delivery_claims", ["run_id", "destination"]),
    hasCompositePrimaryKey(db, "job_pipeline_instances", ["job_id", "run_key"]),
  ]);
  if (primaryKeys.some((isPresent) => !isPresent)) return false;
  const foreignKeys = await Promise.all([
    hasForeignKey(db, "job_pipeline_instances", "job_pipeline_definition_versions", [
      { from: "job_id", to: "job_id" },
      { from: "run_definition_version", to: "version" },
    ]),
    hasForeignKey(db, "job_stage_events", "job_pipeline_definition_versions", [
      { from: "job_id", to: "job_id" },
      { from: "definition_version", to: "version" },
    ]),
    hasForeignKey(db, "job_delivery_datasets", "job_generated_datasets", [
      { from: "input_artifact_id", to: "id" },
    ]),
  ]);
  return foreignKeys.every(Boolean);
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
  if (migration.tag === "0006_key_atomization_6117") {
    if (await hasKeyAtomizationSchema(db)) {
      await recordDrizzleTag(db, migration.tag, nowMs);
      return true;
    }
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
  if (migration.tag === "0006_key_atomization_6117") {
    if (!client) {
      throw new BusinessError("FAILURE_UNEXPECTED_ERROR", {
        reason:
          "Migration 0006_key_atomization_6117 requires an atomic D1 batch client.",
      });
    }
    if (statements.length + 1 > MIGRATION_BATCH_CHUNK_SIZE) {
      throw new BusinessError("FAILURE_UNEXPECTED_ERROR", {
        reason: `Migration 0006_key_atomization_6117 exceeds the atomic batch limit of ${MIGRATION_BATCH_CHUNK_SIZE} statements.`,
      });
    }
  }
  try {
    if (!client) {
      for (const stmt of statements) {
        await runMigrationStatement(db, stmt);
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
    if (!client || migration.tag === "0006_key_atomization_6117") {
      throw error;
    }
    // Batch path has no statement-level already-achieved skip: a DB
    // whose schema already carries a migration's effect (e.g. local
    // D1 reconciled by predeploy, 0008 parent_job_id present, tag
    // unrecorded) fails the whole atomic batch on duplicate column
    // and wedges every retry / startup health gate. Converge by
    // replaying statement-by-statement through the verified
    // already-achieved skip, then record the tag.
    for (const stmt of statements) {
      await runMigrationStatement(db, stmt);
    }
    await recordDrizzleTag(db, migration.tag, nowMs);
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

// #7249 — statement-level already-achieved skips.
//
// In the non-batch fallback path (see applyOneMigration), the runner
// executes a migration's statements one by one, NOT in a transaction,
// and writes the marker LAST. A half-applied migration
// (a statement failed, or two concurrent ensures raced — both read
// "not applied" and both ran the DDL, e.g. the pin run's
// "duplicate column name: tier_source" 3ms after the same statement
// succeeded) has no marker, so the next ensure re-runs every
// statement — and the non-idempotent shapes wedge the retry forever:
// a bare `ALTER TABLE … ADD COLUMN` (95 in the catalogue), a bare
// `ALTER TABLE … RENAME TO …` (29 — the live 0109 Schedules wedge),
// a bare `CREATE TABLE …` (the 0109 version-move recreates), a bare
// `DROP TABLE …` (28 — the version-move legacy drops), and the
// 0109 copy `INSERT INTO … SELECT … FROM <legacy>` (a re-run hits a
// UNIQUE violation on the already-copied rows). The header contract
// ("statements are all `IF NOT EXISTS` / `OR IGNORE` shaped, so a
// partial apply converges on retry") is false for these shapes.
//
// The fix is error-based, never a pre-check: a pre-check has a
// check-then-act race against a concurrent ensure (both see "column
// missing", both ALTER, one throws). Instead the statement is
// attempted, and on failure the runner verifies — against the live
// catalog — that the statement's effect already landed. Only then is
// it skipped; any other failure, or a verification that does not
// prove the effect, rethrows the original error. A statement is
// therefore never silently skipped, and a genuinely-failing
// statement still fails loudly on every retry until it is fixed.
// Single SQLite statements are atomic, so there is no partial-copy
// stuck state for the INSERT case: either all rows landed (skip) or
// none did (the INSERT runs cleanly).

const SAFE_IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;

function unquoteIdentifier(raw: string): string | null {
  const name = raw.replace(/^[`"]|[`"]$/g, "");
  return SAFE_IDENTIFIER.test(name) ? name : null;
}

async function tableExists(db: MigrationDb, table: string): Promise<boolean> {
  const rows = await db.all<{ name: string }>(sql`
    SELECT name FROM sqlite_master WHERE type = 'table' AND name = ${table}
  `);
  return rows.length > 0;
}

interface PragmaTableInfoRow {
  name: string;
  pk: number;
}

async function tableColumns(
  db: MigrationDb,
  table: string,
): Promise<PragmaTableInfoRow[]> {
  // PRAGMA takes no bound parameters: the table name is interpolated
  // only after the SAFE_IDENTIFIER check in unquoteIdentifier.
  return db.all<PragmaTableInfoRow>(
    sql.raw(`PRAGMA table_info("${table}")`),
  );
}

async function columnExists(
  db: MigrationDb,
  table: string,
  column: string,
): Promise<boolean> {
  const columns = await tableColumns(db, table);
  return columns.some((c) => c.name === column);
}

/**
 * True when a failed statement's effect is provably already in the
 * catalog. `errorMessage` is the message of the error the statement
 * threw. Never returns true on an unverifiable shape — the caller
 * then rethrows the original error.
 */
async function isAlreadyAchieved(
  db: MigrationDb,
  statement: string,
  errorMessage: string,
): Promise<boolean> {
  const normalized = statement.replace(/\s+/g, " ").trim();
  const lowerError = errorMessage.toLowerCase();
  try {
    const addColumn =
      /^ALTER TABLE\s+([`"]?[A-Za-z_][A-Za-z0-9_]*[`"]?)\s+ADD\s+(?:COLUMN\s+)?([`"]?[A-Za-z_][A-Za-z0-9_]*[`"]?)(?:\s|$)/i.exec(
        normalized,
      );
    if (addColumn) {
      const table = unquoteIdentifier(addColumn[1]);
      const column = unquoteIdentifier(addColumn[2]);
      if (!table || !column || !lowerError.includes("duplicate column")) {
        return false;
      }
      return columnExists(db, table, column);
    }
    const rename =
      /^ALTER TABLE\s+("?[A-Za-z_][A-Za-z0-9_]*"?)\s+RENAME TO\s+("?[A-Za-z_][A-Za-z0-9_]*"?)(?:\s|$)/i.exec(
        normalized,
      );
    if (rename) {
      const source = unquoteIdentifier(rename[1]);
      const target = unquoteIdentifier(rename[2]);
      // Two SQLite wordings for the same already-renamed state:
      // "no such table: <source>" (the source is gone) and "there
      // is already another table or index with this name: <target>"
      // (the legacy table is already there). The proof is that
      // EITHER name exists at check time — and the check is
      // race-free, because the version-move sequence never has
      // both names absent at once: initial (source present),
      // renamed (target present), recreated (both present), dropped
      // (source present). A throw-time verification would race: a
      // concurrent ensure can DROP the target between this
      // caller's throw and its check. Both-absent means the source
      // never existed at all — a real error, rethrown. (A
      // `<name>_legacy` target is created only by this migration's
      // own RENAME, so its existence means the rename landed.)
      if (
        !source ||
        !target ||
        (!lowerError.includes("no such table") &&
          !lowerError.includes("already another table or index with this name"))
      ) {
        return false;
      }
      return (
        (await tableExists(db, target)) || (await tableExists(db, source))
      );
    }
    const createTable =
      /^CREATE TABLE\s+(?:IF NOT EXISTS\s+)?("?[A-Za-z_][A-Za-z0-9_]*"?)\s*\(/i.exec(
        normalized,
      );
    if (createTable) {
      const table = unquoteIdentifier(createTable[1]);
      if (!table || !lowerError.includes("already exists")) return false;
      return tableExists(db, table);
    }
    const dropTable =
      /^DROP TABLE\s+(?:IF EXISTS\s+)?("?[A-Za-z_][A-Za-z0-9_]*"?)(?:\s|$)/i.exec(
        normalized,
      );
    if (dropTable) {
      const table = unquoteIdentifier(dropTable[1]);
      if (!table || !lowerError.includes("no such table")) return false;
      return !(await tableExists(db, table));
    }
    const copyInsert =
      /^INSERT INTO\s+("?[A-Za-z_][A-Za-z0-9_]*"?)\s*\(([^)]*)\)\s*SELECT\s+([A-Za-z0-9_,\s"]+)\s+FROM\s+("?[A-Za-z_][A-Za-z0-9_]*"?)\s*$/i.exec(
        normalized,
      );
    if (copyInsert) {
      const target = unquoteIdentifier(copyInsert[1]);
      const source = unquoteIdentifier(copyInsert[4]);
      const columns = copyInsert[2]
        .split(",")
        .map((c) => unquoteIdentifier(c.trim()))
        .filter((c): c is string => c !== null);
      const selected = copyInsert[3]
        .split(",")
        .map((c) => unquoteIdentifier(c.trim()))
        .filter((c): c is string => c !== null);
      if (
        !target ||
        !source ||
        columns.length === 0 ||
        columns.length !== selected.length
      ) {
        return false;
      }
      // The source table is gone: the version-move's DROP already
      // ran, and that DROP runs only after the copy in this same
      // migration (the `<name>_legacy` source is created only by
      // this migration's RENAME and dropped only by its DROP). A
      // concurrent ensure completed the copy; this caller's copy is
      // redundant. The target must exist — a missing target means
      // the CREATE never ran, which is a real failure, not a skip.
      if (
        lowerError.includes("no such table") &&
        lowerError.includes(source.toLowerCase())
      ) {
        return !(await tableExists(db, source)) && (await tableExists(db, target));
      }
      if (!lowerError.includes("unique constraint failed")) {
        return false;
      }
      // The copy is achieved when every source row is already in the
      // target, keyed on the target's single-column primary key (the
      // first listed column in every version-move copy). If the key
      // is not the PK, or the source lacks it, the effect is not
      // provable — rethrow.
      const key = columns[0];
      const targetColumns = await tableColumns(db, target);
      const pkColumns = targetColumns.filter((c) => c.pk !== 0);
      if (pkColumns.length !== 1 || pkColumns[0].name !== key) return false;
      if (!(await columnExists(db, source, key))) return false;
      const missing = await db.all<{ n: number }>(
        sql.raw(
          `SELECT COUNT(*) AS n FROM "${source}" WHERE "${key}" NOT IN (SELECT "${key}" FROM "${target}")`,
        ),
      );
      return (missing[0]?.n ?? -1) === 0;
    }
    return false;
  } catch {
    // A verification failure is not proof of achievement: rethrow the
    // original statement error.
    return false;
  }
}

async function runMigrationStatement(
  db: MigrationDb,
  statement: string,
): Promise<void> {
  try {
    await db.run(sql.raw(statement));
  } catch (err) {
    // Drizzle wraps the SQLite error: the wrapper message is only
    // "Failed query: <sql>" and the reason ("duplicate column
    // name: …", "no such table: …") lives in `cause`. The
    // already-achieved check matches on the reason, so walk the
    // cause chain — matching on the wrapper message alone would
    // rethrow every convergent retry (and the floating ensure that
    // triggered it surfaces as an unhandled rejection).
    const messages: string[] = [];
    let current: unknown = err;
    while (current instanceof Error && messages.length < 5) {
      messages.push(current.message);
      current = (current as { cause?: unknown }).cause;
    }
    if (messages.length === 0) messages.push(String(err));
    if (await isAlreadyAchieved(db, statement, messages.join("\n"))) return;
    throw err;
  }
}

/**
 * Insert a migration's `_migrations` marker row (commit marker LAST).
 * A concurrent ensure may have won the PRIMARY KEY race after this
 * caller's initial read. Verify the winning row before treating that
 * loss as "already applied": no row means this insert failed for
 * another reason, and a row under another name is bookkeeping drift,
 * not this migration.
 */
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
      // #7249: a statement whose effect already landed (half-applied
      // migration, or a concurrent ensure racing the same DDL) is
      // skipped after catalog verification — see
      // runMigrationStatement / isAlreadyAchieved above.
      await runMigrationStatement(db, statement);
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
    // Same batch convergence as the Drizzle path: replay through
    // the verified already-achieved skip, then record the marker.
    for (const statement of statements) {
      await runMigrationStatement(db, statement);
    }
    await recordMigrationMarker(db, migration, nowMs);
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

/* ------------------------------------------------------------------ */
/* Referential-spine reconciler facade over the runner above          */
/* ------------------------------------------------------------------ */

export const REFERENTIAL_SPINE_MIGRATION_VERSION = 109;

/** Summary of what the reconciler ran (zero-filled on an already-complete DB). */
export interface ReferentialSpineReconcileSummary {
  mastersCreated: number;
  tablesRecreated: number;
  copiesRun: number;
  legacyDropped: number;
  indexesCreated: number;
  /** #7296 — preserved on the post-Drizzle summary contract (always 0 under consolidated DDL). */
  emptyShellsDropped: number;
  alreadyComplete: number;
}

export async function reconcileReferentialSpine(
  db: MigrationDb,
): Promise<ReferentialSpineReconcileSummary> {
  const applied = await migrateD1Database(db);
  const tableCount = listExternalTableNames().length;
  const indexCount = listExternalIndexNames().length;
  return {
    mastersCreated: applied.length > 0 ? tableCount : 0,
    tablesRecreated: 0,
    copiesRun: 0,
    legacyDropped: 0,
    indexesCreated: applied.length > 0 ? indexCount : 0,
    emptyShellsDropped: 0,
    alreadyComplete: applied.length === 0 ? tableCount + indexCount : 0,
  };
}

export async function isReferentialSpineComplete(
  db: MigrationDb,
): Promise<boolean> {
  const rows = await db.all<{ type: string; name: string }>(
    (await import("drizzle-orm")).sql`SELECT type, name FROM sqlite_master WHERE type IN ('table', 'index')`,
  );
  const tables = new Set(
    rows.filter((r) => r.type === "table").map((r) => r.name),
  );
  const indexes = new Set(
    rows.filter((r) => r.type === "index").map((r) => r.name),
  );
  for (const t of listExternalTableNames()) {
    if (!tables.has(t)) return false;
  }
  for (const ix of listExternalIndexNames()) {
    if (!indexes.has(ix)) return false;
  }
  return true;
}

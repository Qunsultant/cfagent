/**
 * @deprecated Issue #7279 — Post-Drizzle cutover, superseded by src/data/drizzleSchema.ts
 * and src/data/migrationRunner.ts (natively in `src/data/migrations/0000_initial_schema.sql`).
 * Retained as a lightweight facade over `migrateD1Database` and `src/data/externalDdl.ts`.
 */
import { listExternalIndexNames, listExternalTableNames } from "./externalDdl";
import { migrateD1Database, type MigrationDb } from "./migrationRunner.deprecated";

/** @deprecated Version marker retained for diagnostic callers. */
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

/** @deprecated Delegates to `migrateD1Database` (#7279). */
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

/** @deprecated Verifies every externalized Drizzle table exists in `sqlite_master`. */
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

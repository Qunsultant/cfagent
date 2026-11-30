/**
 * Issue #6879 (Epic #6853) — Data-layer D1 adapter for Worker API
 * id-resolve, schema table query, and session-memory operations.
 */
import type { ResolveIdResult } from "./runRegistryPorts";
import { listD1CatalogueTableMetadata } from "./schemaComponent/d1Catalogue";

export async function resolveRunIdInD1(
  db: D1Database,
  id: string,
): Promise<ResolveIdResult> {
  try {
    const aliasRow = await db
      .prepare("SELECT alias, run_id, created_at FROM mas_run_aliases WHERE alias = ? LIMIT 1")
      .bind(id)
      .first<{ alias: string; run_id: string; created_at: string }>();
    const targetRunId = aliasRow?.run_id ?? id;
    const runRow = await db
      .prepare("SELECT run_id, family, job_kind, trigger, created_at FROM mas_runs WHERE run_id = ? LIMIT 1")
      .bind(targetRunId)
      .first<{ run_id: string; family: string; job_kind: string; trigger: string | null; created_at: string }>();
    if (runRow) {
      const row = {
        run_id: runRow.run_id,
        family: runRow.family as never,
        job_kind: runRow.job_kind,
        trigger: runRow.trigger,
        created_at: runRow.created_at,
      };
      return aliasRow
        ? { found: true, kind: "alias", runId: runRow.run_id, alias: aliasRow.alias, row }
        : { found: true, kind: "run", runId: runRow.run_id, row };
    }
  } catch {
    // Table may not exist yet in D1; unknown id returns found: false.
  }
  return { found: false, id };
}

export async function queryD1TableData(
  db: D1Database,
  tableName: string,
  allowedTables: Set<string>,
  opts: { limit?: number; offset?: number },
): Promise<{ table: string; total: number; limit: number; offset: number; rows: Record<string, unknown>[] }> {
  const knownTables = new Set(listD1CatalogueTableMetadata().map((t) => t.name));
  if (!knownTables.has(tableName) && !allowedTables.has(tableName)) {
    throw new Error(`Table '${tableName}' is not available in D1 catalogue.`);
  }
  const limit = Math.max(1, Math.min(200, Number(opts.limit ?? 50) || 50));
  const offset = Math.max(0, Number(opts.offset ?? 0) || 0);
  try {
    const countRow = await db.prepare(`SELECT COUNT(*) AS n FROM ${tableName}`).first<{ n: number }>();
    const rowsRes = await db
      .prepare(`SELECT * FROM ${tableName} LIMIT ? OFFSET ?`)
      .bind(limit, offset)
      .all<Record<string, unknown>>();
    return {
      table: tableName,
      total: Number(countRow?.n ?? 0),
      limit,
      offset,
      rows: rowsRes.results ?? [],
    };
  } catch {
    return { table: tableName, total: 0, limit, offset, rows: [] };
  }
}

export async function listD1SessionMemory(
  db: D1Database,
): Promise<Array<{ key: string; value: string; updatedAt: string }>> {
  await db
    .prepare("CREATE TABLE IF NOT EXISTS mas_memory (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL)")
    .run();
  const res = await db
    .prepare("SELECT key, value, updated_at AS updatedAt FROM mas_memory ORDER BY updated_at DESC")
    .all<{ key: string; value: string; updatedAt: string }>();
  return res.results ?? [];
}

export async function upsertD1SessionMemory(
  db: D1Database,
  key: string,
  value: string,
  now: string,
): Promise<void> {
  await db
    .prepare("CREATE TABLE IF NOT EXISTS mas_memory (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL)")
    .run();
  await db
    .prepare(
      "INSERT INTO mas_memory (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
    )
    .bind(key, value, now)
    .run();
}

export async function deleteD1SessionMemoryKey(db: D1Database, key: string): Promise<boolean> {
  await db
    .prepare("CREATE TABLE IF NOT EXISTS mas_memory (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL)")
    .run();
  const res = await db.prepare("DELETE FROM mas_memory WHERE key = ?").bind(key).run();
  return (res.meta?.changes ?? 0) > 0;
}

export async function clearD1SessionMemory(db: D1Database): Promise<void> {
  await db
    .prepare("CREATE TABLE IF NOT EXISTS mas_memory (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL)")
    .run();
  await db.prepare("DELETE FROM mas_memory").run();
}

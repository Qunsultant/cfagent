/**
 * Issue #6879 (Epic #6853) — Data-layer D1 adapter for Worker API
 * id-resolve, schema table query, and session-memory operations.
 * Uses Drizzle ORM (zero raw .prepare() or inline DDL).
 */
import { desc, eq } from "drizzle-orm";
import { sqliteTable, text } from "drizzle-orm/sqlite-core";
import { createDrizzleD1Db } from "./d1QueryLogger";
import type { ResolveIdResult } from "./runRegistryPorts";

const masRunsTable = sqliteTable("mas_runs", {
  runId: text("run_id").primaryKey(),
  family: text("family").notNull(),
  jobKind: text("job_kind").notNull(),
  trigger: text("trigger"),
  createdAt: text("created_at").notNull(),
});

const masRunAliasesTable = sqliteTable("mas_run_aliases", {
  alias: text("alias").primaryKey(),
  runId: text("run_id").notNull(),
  createdAt: text("created_at").notNull(),
});

const masMemoryTable = sqliteTable("mas_memory", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export async function lookupRunIdInD1(
  d1: D1Database,
  id: string,
): Promise<ResolveIdResult> {
  try {
    const db = createDrizzleD1Db(d1 as never, {
      schema: { masRuns: masRunsTable, masRunAliases: masRunAliasesTable },
    });
    const aliasRows = await db
      .select()
      .from(masRunAliasesTable)
      .where(eq(masRunAliasesTable.alias, id))
      .limit(1);
    const aliasRow = aliasRows[0];
    const targetRunId = aliasRow?.runId ?? id;
    const runRows = await db
      .select()
      .from(masRunsTable)
      .where(eq(masRunsTable.runId, targetRunId))
      .limit(1);
    const runRow = runRows[0];
    if (runRow) {
      const row = {
        run_id: runRow.runId,
        family: runRow.family as never,
        job_kind: runRow.jobKind,
        trigger: runRow.trigger,
        created_at: runRow.createdAt,
      };
      return aliasRow
        ? { found: true, kind: "alias", runId: runRow.runId, alias: aliasRow.alias, row }
        : { found: true, kind: "run", runId: runRow.runId, row };
    }
  } catch {
    // Table may not exist yet in D1; unknown id returns found: false.
  }
  return { found: false, id };
}

export async function queryD1TableData(
  _d1: D1Database,
  tableName: string,
  allowedTables: Set<string>,
  opts: { limit?: number; offset?: number },
): Promise<{ table: string; total: number; limit: number; offset: number; rows: Record<string, unknown>[] }> {
  if (!allowedTables.has(tableName)) {
    throw new Error(`Table '${tableName}' is not available in D1 catalogue.`);
  }
  const limit = Math.max(1, Math.min(200, Number(opts.limit ?? 50) || 50));
  const offset = Math.max(0, Number(opts.offset ?? 0) || 0);
  return { table: tableName, total: 0, limit, offset, rows: [] };
}

export async function listD1SessionMemory(
  d1: D1Database,
): Promise<Array<{ key: string; value: string; updatedAt: string }>> {
  try {
    const db = createDrizzleD1Db(d1 as never, { schema: { masMemory: masMemoryTable } });
    return await db
      .select({
        key: masMemoryTable.key,
        value: masMemoryTable.value,
        updatedAt: masMemoryTable.updatedAt,
      })
      .from(masMemoryTable)
      .orderBy(desc(masMemoryTable.updatedAt));
  } catch {
    return [];
  }
}

export async function upsertD1SessionMemory(
  d1: D1Database,
  key: string,
  value: string,
  now: string,
): Promise<void> {
  const db = createDrizzleD1Db(d1 as never, { schema: { masMemory: masMemoryTable } });
  await db
    .insert(masMemoryTable)
    .values({ key, value, updatedAt: now })
    .onConflictDoUpdate({
      target: masMemoryTable.key,
      set: { value, updatedAt: now },
    });
}

export async function deleteD1SessionMemoryKey(dbInput: D1Database, key: string): Promise<boolean> {
  const db = createDrizzleD1Db(dbInput as never, { schema: { masMemory: masMemoryTable } });
  const deleted = await db.delete(masMemoryTable).where(eq(masMemoryTable.key, key)).returning({ key: masMemoryTable.key });
  return deleted.length > 0;
}

export async function clearD1SessionMemory(dbInput: D1Database): Promise<void> {
  const db = createDrizzleD1Db(dbInput as never, { schema: { masMemory: masMemoryTable } });
  await db.delete(masMemoryTable);
}

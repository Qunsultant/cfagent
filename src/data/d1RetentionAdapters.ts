/**
 * Issue #7216 (SupraTik retention-data move, parent #6861) — D1
 * adapters for the retention pass's tables.
 *
 * The tables already live in D1: mas_messages, mas_memory,
 * mas_job_outcomes (+ mas_job_outcomes_meta), mas_settings and
 * agent_reports are all created by 0000_initial_schema.sql on
 * main (CDO S2 / #6101 era) — so this slice adds NO new table and
 * NO new schema file. What moves here is the retention pass's
 * reads/writes: the prune legs, the tamper-checkpoint settings,
 * the orphan-sweep referenced keys, the snapshot export, and the
 * IDP-profile config read.
 *
 * Async twins, not port implementations: like the D1 audit-events
 * adapter (d1AuditEventAdapter.ts), a D1 adapter cannot literally
 * implement the sync MessagePort / MemoryPort / JobOutcomeStore /
 * SettingsPort because DO SQLite is synchronous and D1 is async.
 * These are narrow retention-only async interfaces over the same
 * tables, with the same oldest-first / batched / capped contract
 * as the DO legs they twin (storageRetention.ts,
 * doSqliteJobOutcomeAdapter.ts).
 *
 * Drain-era note (see the PR body): the DO prune legs stay in the
 * pass until the writer moves land (follow-up sub-issues under
 * #7216 move the mas_messages / mas_memory / mas_job_outcomes
 * writers to D1). The D1 legs prune the D1 home; the DO legs prune
 * the still-live DO home. Neither is a fallback for the other —
 * each prunes its own home — the same dual-leg shape #6102
 * established for mas_events. The DO adapters stay, deprecated in
 * place, never deleted (2026-12-08 decision).
 *
 * Tables are migration-managed (0000): no ensureSchema here — the
 * versioned migration runner creates them before deploy, and the
 * test mock (tests/mock-d1.ts) applies the same baseline.
 */
import { asc, eq, getTableName, isNotNull, lt, sql } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { SQLiteTable } from "drizzle-orm/sqlite-core";
import { createDrizzleD1Db } from "./d1QueryLogger";
import * as drizzleSchema from "./drizzleSchema";
import {
  agentReports,
  masJobOutcomes,
  masJobOutcomesMeta,
  masMemory,
  masMessages,
  masSettings,
} from "./drizzleSchema";
import {
  JOB_OUTCOMES_KEEP_ROWS,
  JOB_OUTCOMES_PRUNE_INTERVAL_MS,
  JOB_OUTCOMES_RETENTION_DEFAULT_DAYS,
  type PruneJobOutcomesOptions,
  type PruneJobOutcomesResult  } from "@supra/flo/data/ports/jobOutcomePorts";
import {
  createStructuredLogger,
  type StructuredLogger,
} from "../observability/structuredLogger";
import {
  ConsoleObservabilitySink,
  type ObservabilitySink,
} from "../observability/observabilityPorts";

/** Retention-only async twin of the MessagePort prune surface. */
export interface AsyncRetentionMessagesPort {
  /** Ids with created_at < cutoffIso, oldest first, ≤ limit. */
  idsCreatedBefore(cutoffIso: string, limit: number): Promise<string[]>;
  /** Delete one row by id; true only when a row was removed. */
  delete(id: string): Promise<boolean>;
}

/** Retention-only async twin of the MemoryPort prune surface. */
export interface AsyncRetentionMemoryPort {
  /** Keys with updated_at < cutoffIso, oldest first, ≤ limit. */
  keysUpdatedBefore(cutoffIso: string, limit: number): Promise<string[]>;
  /** Delete one row by key; true only when a row was removed. */
  delete(key: string): Promise<boolean>;
}

/** Retention-only async twin of the SettingsPort read/write surface. */
export interface AsyncRetentionSettingsPort {
  /** Stored value, or null when the key is absent. */
  get(key: string): Promise<string | null>;
  /** Upsert one key (value + updated_at). */
  set(key: string, value: string): Promise<void>;
}

/** Drizzle D1 database object carrying the retention tables. */
export type RetentionD1Db = DrizzleD1Database<{
  masMessages: typeof masMessages;
  masMemory: typeof masMemory;
  masJobOutcomes: typeof masJobOutcomes;
  masJobOutcomesMeta: typeof masJobOutcomesMeta;
  masSettings: typeof masSettings;
  agentReports: typeof agentReports;
}>;

/** Build the Drizzle D1 database object from a bound D1 client. */
export function createD1RetentionDb(d1: D1Database): RetentionD1Db {
  return createDrizzleD1Db(d1, {
    schema: {
      masMessages,
      masMemory,
      masJobOutcomes,
      masJobOutcomesMeta,
      masSettings,
      agentReports,
    },
  });
}

/** D1 mas_messages prune surface (twin of DoSqliteMessageAdapter). */
export function createRetentionMessagesD1(
  db: RetentionD1Db,
): AsyncRetentionMessagesPort {
  return {
    async idsCreatedBefore(cutoffIso: string, limit: number): Promise<string[]> {
      const rows = await db
        .select({ id: masMessages.id })
        .from(masMessages)
        .where(lt(masMessages.createdAt, cutoffIso))
        .orderBy(asc(masMessages.createdAt))
        .limit(limit);
      return rows
        .map((r) => r.id)
        .filter((id): id is string => typeof id === "string" && id.length > 0);
    },
    async delete(id: string): Promise<boolean> {
      const result = (await db
        .delete(masMessages)
        .where(eq(masMessages.id, id))) as unknown as {
        meta?: { changes?: number };
      };
      const changes = result?.meta?.changes;
      if (typeof changes === "number") return changes > 0;
      const remaining = await db
        .select({ id: masMessages.id })
        .from(masMessages)
        .where(eq(masMessages.id, id))
        .limit(1);
      return remaining.length === 0;
    },
  };
}

/** D1 mas_memory prune surface (twin of DoSqliteMemoryAdapter). */
export function createRetentionMemoryD1(
  db: RetentionD1Db,
): AsyncRetentionMemoryPort {
  return {
    async keysUpdatedBefore(cutoffIso: string, limit: number): Promise<string[]> {
      const rows = await db
        .select({ key: masMemory.key })
        .from(masMemory)
        .where(lt(masMemory.updatedAt, cutoffIso))
        .orderBy(asc(masMemory.updatedAt))
        .limit(limit);
      return rows
        .map((r) => r.key)
        .filter((k): k is string => typeof k === "string" && k.length > 0);
    },
    async delete(key: string): Promise<boolean> {
      const result = (await db
        .delete(masMemory)
        .where(eq(masMemory.key, key))) as unknown as {
        meta?: { changes?: number };
      };
      const changes = result?.meta?.changes;
      if (typeof changes === "number") return changes > 0;
      const remaining = await db
        .select({ key: masMemory.key })
        .from(masMemory)
        .where(eq(masMemory.key, key))
        .limit(1);
      return remaining.length === 0;
    },
  };
}

/** D1 mas_settings read/write surface (twin of the SettingsPort). */
export function createRetentionSettingsD1(
  db: RetentionD1Db,
): AsyncRetentionSettingsPort {
  return {
    async get(key: string): Promise<string | null> {
      const rows = await db
        .select({ value: masSettings.value })
        .from(masSettings)
        .where(eq(masSettings.key, key))
        .limit(1);
      return rows[0]?.value ?? null;
    },
    async set(key: string, value: string): Promise<void> {
      const now = new Date().toISOString();
      await db
        .insert(masSettings)
        .values({ key, value, updatedAt: now })
        .onConflictDoUpdate({
          target: masSettings.key,
          set: { value, updatedAt: now },
        });
    },
  };
}

/**
 * #7577 (Thin Orchestrator slice 3, #7456) — general async settings
 * port over D1 mas_settings. The retention-only port above stays
 * exactly as it was (its #7216 tests pin it); this is the general
 * twin of the sync SettingsPort (get/has/set/delete), same upsert
 * shape (onConflictDoUpdate), same fail-closed reads (absent reads
 * as null). No new table, no new migration: mas_settings exists
 * since 0000. The port is deliberately dumb — key policy (the
 * adaptation.killSwitch refusal, login scoping) lives in the
 * SupraSet service layer, not here.
 */
export interface AsyncSettingsPort {
  /** Stored value, or null when the key is absent. */
  get(key: string): Promise<string | null>;
  /** Upsert one key (value + updatedAt). */
  set(key: string, value: string): Promise<void>;
  /** Whether a value is stored for key. */
  has(key: string): Promise<boolean>;
  /** Delete one key; true only when a row was removed. */
  delete(key: string): Promise<boolean>;
}

/** Drizzle D1 database object carrying only mas_settings. */
export type SettingsD1Db = DrizzleD1Database<{
  masSettings: typeof masSettings;
}>;

/** Build the Drizzle D1 database object for the settings table. */
export function createSettingsD1Db(d1: D1Database): SettingsD1Db {
  return createDrizzleD1Db(d1, { schema: { masSettings } });
}

/** General D1 mas_settings port (twin of the SettingsPort). */
export function createSettingsD1(db: SettingsD1Db): AsyncSettingsPort {
  const get = async (key: string): Promise<string | null> => {
    const rows = await db
      .select({ value: masSettings.value })
      .from(masSettings)
      .where(eq(masSettings.key, key))
      .limit(1);
    return rows[0]?.value ?? null;
  };
  const set = async (key: string, value: string): Promise<void> => {
    const now = new Date().toISOString();
    await db
      .insert(masSettings)
      .values({ key, value, updatedAt: now })
      .onConflictDoUpdate({
        target: masSettings.key,
        set: { value, updatedAt: now },
      });
  };
  return {
    get,
    set,
    has: async (key: string): Promise<boolean> =>
      (await get(key)) !== null,
    delete: async (key: string): Promise<boolean> => {
      const result = (await db
        .delete(masSettings)
        .where(eq(masSettings.key, key))) as unknown as {
        meta?: { changes?: number };
      };
      const changes = result?.meta?.changes;
      if (typeof changes === "number") return changes > 0;
      const remaining = await db
        .select({ value: masSettings.value })
        .from(masSettings)
        .where(eq(masSettings.key, key))
        .limit(1);
      return remaining.length === 0;
    },
  };
}

/**
 * Resolve the general D1 settings port from a bound AGENT_DB, or
 * null when it is unbound — the caller answers 503 with a named
 * reason (the #7131 shape), never a TypeError, never a silent
 * fallback to the DO store.
 */
/** The bound AGENT_DB D1 binding, or null when unbound (composition roots
 * resolve through this port instead of reading env directly). */
export function resolveAgentDbBinding(
  env: { AGENT_DB?: unknown } | null | undefined,
): D1Database | null {
  return env?.AGENT_DB ? (env.AGENT_DB as D1Database) : null;
}

export function resolveSettingsD1(
  env: { AGENT_DB?: unknown } | null | undefined,
): AsyncSettingsPort | null {
  if (!env?.AGENT_DB) return null;
  return createSettingsD1(createSettingsD1Db(env.AGENT_DB as D1Database));
}

function parseJobOutcomeDays(value: number | string | null | undefined): number {
  const parsed =
    typeof value === "number" ? value : Number.parseInt(String(value ?? ""), 10);
  return Number.isFinite(parsed) ? parsed : JOB_OUTCOMES_RETENTION_DEFAULT_DAYS;
}

async function countJobOutcomes(db: RetentionD1Db): Promise<number> {
  const rows = await db
    .select({ n: sql<number>`count(*)` })
    .from(masJobOutcomes);
  return Number(rows[0]?.n ?? 0);
}

/**
 * D1 twin of DoSqliteJobOutcomeStore.prune: delete every row older
 * than the window (uncapped by age), then cap the table to the keep
 * rows, oldest first. Statement-for-statement the same contract —
 * the age delete is one DELETE WHERE, the cap selects the oldest
 * ids and deletes them one by one.
 */
export async function pruneJobOutcomesD1(
  db: RetentionD1Db,
  options: PruneJobOutcomesOptions = {},
): Promise<PruneJobOutcomesResult> {
  const days = parseJobOutcomeDays(options.retentionDays);
  const keep = Math.max(1, Math.floor(options.keepRows ?? JOB_OUTCOMES_KEEP_ROWS));
  let deletedByAge = 0;

  if (days > 0) {
    const cutoff = new Date(
      (options.now?.() ?? Date.now()) - days * 86_400_000,
    ).toISOString();
    const before = await countJobOutcomes(db);
    await db.delete(masJobOutcomes).where(lt(masJobOutcomes.createdAt, cutoff));
    deletedByAge = Math.max(0, before - (await countJobOutcomes(db)));
  }

  const total = await countJobOutcomes(db);
  let deletedByCap = 0;
  if (total > keep) {
    const ids = await db
      .select({ id: masJobOutcomes.id })
      .from(masJobOutcomes)
      .orderBy(asc(masJobOutcomes.createdAt))
      .limit(total - keep);
    for (const row of ids) {
      await db.delete(masJobOutcomes).where(eq(masJobOutcomes.id, row.id));
      deletedByCap += 1;
    }
  }

  return { deletedByAge, deletedByCap };
}

function d1RetentionLogger(sink?: ObservabilitySink): StructuredLogger {
  return createStructuredLogger(
    sink ?? new ConsoleObservabilitySink(),
    { component: "data/d1RetentionAdapters" },
  );
}

/**
 * D1 twin of DoSqliteJobOutcomeStore.maybePrune: prune at most
 * once per JOB_OUTCOMES_PRUNE_INTERVAL_MS, guarded by the
 * mas_job_outcomes_meta pruned_at watermark. A failed prune logs
 * and returns false (the watermark is not advanced).
 */
export async function maybePruneJobOutcomesD1(
  db: RetentionD1Db,
  nowMs: number = Date.now(),
  options?: { sink?: ObservabilitySink },
): Promise<boolean> {
  const log = d1RetentionLogger(options?.sink);
  const existing = await db
    .select({ v: masJobOutcomesMeta.v })
    .from(masJobOutcomesMeta)
    .where(eq(masJobOutcomesMeta.k, "pruned_at"))
    .limit(1);
  const last = existing[0]?.v ? Date.parse(existing[0].v) : Number.NaN;
  if (Number.isFinite(last) && nowMs - last < JOB_OUTCOMES_PRUNE_INTERVAL_MS) {
    return false;
  }
  try {
    await pruneJobOutcomesD1(db, { now: () => nowMs });
  } catch (err) {
    log.warn("d1RetentionAdapters.prune_failed", {
      message: "[job-outcomes] D1 prune failed:",
      error: err instanceof Error ? err.message : String(err),
    });
    return false;
  }
  const stamp = new Date(nowMs).toISOString();
  await db
    .insert(masJobOutcomesMeta)
    .values({ k: "pruned_at", v: stamp })
    .onConflictDoUpdate({ target: masJobOutcomesMeta.k, set: { v: stamp } });
  return true;
}

/**
 * Referenced report-body keys from the live home: every non-null
 * body_r2_key in D1 agent_reports. The orphan sweep matches the
 * reports/ bucket listing against this set (unioned with the frozen
 * DO mas_reports set — see the route).
 */
export async function listReportBodyKeysD1(db: RetentionD1Db): Promise<string[]> {
  const rows = await db
    .select({ bodyR2Key: agentReports.bodyR2Key })
    .from(agentReports)
    .where(isNotNull(agentReports.bodyR2Key));
  return rows
    .map((r) => r.bodyR2Key)
    .filter((k): k is string => typeof k === "string" && k.length > 0);
}

/**
 * Every table the D1 snapshot covers: the drizzle schema is the
 * single source of truth for D1 (#7279), so the enumeration is the
 * schema's tables — not a sqlite_master probe. Migration
 * bookkeeping (_migrations, __drizzle_migrations) is not data and
 * is excluded by construction (it is not in the schema module).
 */
export function d1SnapshotTables(): Array<{ name: string; table: SQLiteTable }> {
  return (Object.values(drizzleSchema) as unknown[])
    .filter((v): v is SQLiteTable => v instanceof SQLiteTable)
    .map((table) => ({ name: getTableName(table), table }));
}

/**
 * Dump one D1 snapshot pass over the given tables: up to
 * `selectLimit` rows per table (the caller passes
 * SNAPSHOT_ROW_LIMIT + 1 so buildSnapshotManifest can flag the
 * truncated tables, exactly like the DO leg's LIMIT 5001). Rows
 * are drizzle-mapped (camelCase keys); the DO leg's rows are raw
 * SQLite rows (snake_case) — the manifest carries no consumer
 * that joins on column names (restore is manual per the #1766
 * doc), and the difference is recorded here, not hidden.
 */
export async function dumpD1SnapshotTables(
  db: RetentionD1Db,
  tables: Array<{ name: string; table: SQLiteTable }>,
  selectLimit: number,
): Promise<Array<{ table: string; rows: unknown[] }>> {
  const out: Array<{ table: string; rows: unknown[] }> = [];
  const anyDb = db as unknown as DrizzleD1Database<Record<string, unknown>>;
  for (const { name, table } of tables) {
    const rows = await anyDb.select().from(table).limit(selectLimit);
    out.push({ table: name, rows: rows as unknown[] });
  }
  return out;
}

/** The resolved D1 retention bundle for one request env. */
export interface RetentionD1Ports {
  messages: AsyncRetentionMessagesPort;
  memory: AsyncRetentionMemoryPort;
  settings: AsyncRetentionSettingsPort;
  db: RetentionD1Db;
}

/**
 * Resolve the D1 retention bundle from a bound AGENT_DB, or null
 * when it is unbound — the caller skips the D1 legs and reports
 * them skipped (the auditEventPort shape). No memoization: the
 * retention pass runs once a night per host.
 */
export function resolveRetentionD1(
  env: { AGENT_DB?: unknown } | null | undefined,
): RetentionD1Ports | null {
  if (!env?.AGENT_DB) return null;
  const db = createD1RetentionDb(env.AGENT_DB as D1Database);
  return {
    messages: createRetentionMessagesD1(db),
    memory: createRetentionMemoryD1(db),
    settings: createRetentionSettingsD1(db),
    db,
  };
}

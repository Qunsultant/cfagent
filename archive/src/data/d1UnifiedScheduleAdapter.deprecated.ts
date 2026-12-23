/**
 * ARCHIVED 2026-12-23 (SupraTik data-ports home move): zero callers on the
 * old path after consumer repointing in the same PR. Superseded by
 * `src/supra/supratik/adapters/d1UnifiedScheduleAdapter.ts` behind the `@supra/tik` barrel. Never deleted, never a
 * fallback (deprecation-process.md, gitops section 22).
 */
/**
 * Issue #6503 — Drizzle D1 adapter for the unified schedule port.
 * The one unified schedule store lives in D1 ONLY (owner direction
 * 2026-11-25): schedule data is in D1 and nowhere else — not in
 * Durable Object SQLite. This module is the ONLY place slice code
 * touches the D1 schedule store: all query-builder code lives here,
 * behind the async `ScheduleStore` port (the interface is unchanged;
 * D1 is async-only, so there is no sync surface here).
 *
 * Pattern: `D1ChainScheduleAdapter` (#1651) — Drizzle over
 * `env.AGENT_DB` via `createD1ChainScheduleDb` + `createDrizzleD1Db`,
 * schema-ensure = `applyMigrations(db)`, called
 * lazily and memoized per adapter instance (one adapter per host).
 *
 * Fail-closed (owner decision 2026-11-25, FAIL CLOSED tap): there is
 * no DO fallback. The factory in createUnifiedSchedulePorts.ts
 * throws when AGENT_DB is unbound; this adapter never reads a DO
 * table. Deploy must bind AGENT_DB on both DO hosts.
 *
 * No rows are copied — D1 starts empty (NO-COPY, owner
 * direction 2026-11-25). #7530: the row mapping lives here;
 * the DO adapter is gone.
 *
 * Transactions: every operation is a single statement (one upsert,
 * one SELECT, one DELETE), which is atomic on any store — the same
 * reasoning as the slice-1 chain adapter. `clearPaused` is a
 * list-then-delete pair.
 *
 * #CDO-mha7
 */
import { type DrizzleD1Database } from "drizzle-orm/d1";
import { createDrizzleD1Db } from "./d1QueryLogger";
import { and, asc, eq } from "drizzle-orm";
import { unifiedSchedules } from "./drizzleSchema";
import {
  type ScheduleStore,
  type UnifiedScheduleKind,
  type UnifiedScheduleRecord,
  type UnifiedScheduleState,
} from "./unifiedSchedulePorts";

/** Drizzle D1 database object carrying the schedule schema. */
export type UnifiedScheduleDb = DrizzleD1Database<{
  unifiedSchedules: typeof unifiedSchedules;
}>;

/** Build the Drizzle D1 database object from a bound D1 client. */
export function createD1UnifiedScheduleDb(d1: D1Database): UnifiedScheduleDb {
  return createDrizzleD1Db(d1, {
    schema: { unifiedSchedules },
  });
}

/** Idempotent schema-ensure: applies pending migrations, if any.
 * @deprecated S4 (#6118) — runtime schema migration is deprecated, superseded by scripts/ci/predeploy-d1-migrate.mjs (D1 DDL runs pre-deploy only). Do not call from new code.
 */
export async function ensureUnifiedScheduleSchema(
  db: UnifiedScheduleDb,
): Promise<number[]> {
  void db;
  return []; // D1 DDL runs pre-deployment (#7331)
}

function toValues(record: UnifiedScheduleRecord) {
  return {
    id: record.id,
    kind: record.kind,
    state: record.state,
    callback: record.callback ?? null,
    operation: record.operation ?? null,
    definitionJson: JSON.stringify(record.definition),
    ownerLogin: record.ownerLogin ?? null,
    provenanceJson:
      record.provenance === undefined ? null : JSON.stringify(record.provenance),
    alarmId: record.alarmId ?? null,
    pausedAt: record.pausedAt ?? null,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

/**
 * Row → record, semantics identical to the former shared
 * mapper: malformed definition JSON reads as {}, malformed
 * provenance JSON reads as absent, null optionals are omitted.
 */
function toRecord(
  row: typeof unifiedSchedules.$inferSelect,
): UnifiedScheduleRecord {
  let definition: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(String(row.definitionJson ?? "{}"));
    definition =
      parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {};
  } catch {
    definition = {};
  }
  let provenance: unknown;
  try {
    provenance =
      row.provenanceJson != null ? JSON.parse(String(row.provenanceJson)) : undefined;
  } catch {
    provenance = undefined;
  }
  return {
    id: String(row.id),
    kind: String(row.kind) as UnifiedScheduleRecord["kind"],
    state: String(row.state) as UnifiedScheduleRecord["state"],
    ...(row.callback != null ? { callback: String(row.callback) } : {}),
    ...(row.operation != null ? { operation: String(row.operation) } : {}),
    definition,
    ...(row.ownerLogin != null ? { ownerLogin: String(row.ownerLogin) } : {}),
    ...(provenance !== undefined ? { provenance } : {}),
    ...(row.alarmId != null ? { alarmId: String(row.alarmId) } : {}),
    ...(row.pausedAt != null ? { pausedAt: String(row.pausedAt) } : {}),
    createdAt: String(row.createdAt),
    updatedAt: String(row.updatedAt),
  };
}

/** The unified schedule store over D1 via Drizzle. */
export class D1UnifiedScheduleAdapter implements ScheduleStore {
  private ensured: Promise<number[]> | null = null;

  constructor(readonly db: UnifiedScheduleDb) {}

  /** Lazy schema-ensure, memoized: one applyMigrations per instance. */
  private ensureSchema(): Promise<number[]> {
    if (!this.ensured) {
      this.ensured = ensureUnifiedScheduleSchema(this.db);
    }
    return this.ensured;
  }

  async save(record: UnifiedScheduleRecord): Promise<void> {
    await this.ensureSchema();
    const values = toValues(record);
    await this.db
      .insert(unifiedSchedules)
      .values(values)
      .onConflictDoUpdate({
        target: unifiedSchedules.id,
        set: {
          kind: values.kind,
          state: values.state,
          callback: values.callback,
          operation: values.operation,
          definitionJson: values.definitionJson,
          ownerLogin: values.ownerLogin,
          provenanceJson: values.provenanceJson,
          alarmId: values.alarmId,
          pausedAt: values.pausedAt,
          createdAt: values.createdAt,
          updatedAt: values.updatedAt,
        },
      });
  }

  async get(id: string): Promise<UnifiedScheduleRecord | undefined> {
    await this.ensureSchema();
    const rows = await this.db
      .select()
      .from(unifiedSchedules)
      .where(eq(unifiedSchedules.id, id))
      .limit(1);
    return rows.length === 0 ? undefined : toRecord(rows[0]);
  }

  async list(): Promise<UnifiedScheduleRecord[]> {
    await this.ensureSchema();
    const rows = await this.db
      .select()
      .from(unifiedSchedules)
      .orderBy(asc(unifiedSchedules.createdAt), asc(unifiedSchedules.id));
    return rows.map(toRecord);
  }

  async listByKind(kind: UnifiedScheduleKind): Promise<UnifiedScheduleRecord[]> {
    await this.ensureSchema();
    const rows = await this.db
      .select()
      .from(unifiedSchedules)
      .where(eq(unifiedSchedules.kind, kind))
      .orderBy(asc(unifiedSchedules.createdAt), asc(unifiedSchedules.id));
    return rows.map(toRecord);
  }

  async listByState(
    state: UnifiedScheduleState,
  ): Promise<UnifiedScheduleRecord[]> {
    await this.ensureSchema();
    const rows = await this.db
      .select()
      .from(unifiedSchedules)
      .where(eq(unifiedSchedules.state, state))
      .orderBy(asc(unifiedSchedules.createdAt), asc(unifiedSchedules.id));
    return rows.map(toRecord);
  }

  async remove(id: string): Promise<boolean> {
    await this.ensureSchema();
    const existing = await this.get(id);
    if (!existing) return false;
    await this.db
      .delete(unifiedSchedules)
      .where(eq(unifiedSchedules.id, id));
    return true;
  }

  /**
   * Compare-and-swap claim: one conditional UPDATE keyed on the
   * updatedAt the caller read. D1 executes it atomically, so of two
   * concurrent firer ticks exactly one sees a changed row.
   */
  async claim(
    record: UnifiedScheduleRecord,
    expectedUpdatedAt: string,
  ): Promise<boolean> {
    await this.ensureSchema();
    const values = toValues(record);
    const result = await this.db
      .update(unifiedSchedules)
      .set({
        kind: values.kind,
        state: values.state,
        callback: values.callback,
        operation: values.operation,
        definitionJson: values.definitionJson,
        ownerLogin: values.ownerLogin,
        provenanceJson: values.provenanceJson,
        alarmId: values.alarmId,
        pausedAt: values.pausedAt,
        updatedAt: values.updatedAt,
      })
      .where(
        and(
          eq(unifiedSchedules.id, record.id),
          eq(unifiedSchedules.updatedAt, expectedUpdatedAt),
        ),
      );
    const meta = (result as { meta?: { changes?: number } }).meta;
    return (meta?.changes ?? 0) > 0;
  }

  async clear(): Promise<void> {
    await this.ensureSchema();
    // eslint-disable-next-line drizzle/enforce-delete-with-where -- clear() intentionally deletes every row in the table.
    await this.db.delete(unifiedSchedules);
  }

  async clearPaused(): Promise<number> {
    await this.ensureSchema();
    const paused = await this.listByState("paused");
    await this.db
      .delete(unifiedSchedules)
      .where(eq(unifiedSchedules.state, "paused"));
    return paused.length;
  }
}

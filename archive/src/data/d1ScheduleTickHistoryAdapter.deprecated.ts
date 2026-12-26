/**
 * ARCHIVED 2026-12-23 (SupraTik data-ports home move): zero callers on the
 * old path after consumer repointing in the same PR. Superseded by
 * `src/supra/supratik/adapters/d1ScheduleTickHistoryAdapter.ts` behind the `@supra/tik` barrel. Never deleted, never a
 * fallback (deprecation-process.md, gitops section 22).
 */
/**
 * Issue #7320 slice 2 — the D1 adapter for the schedule tick
 * history (`schedule_tick_history`, migration 0002). One row per
 * alarm-tick aggregate (timestamp, goals evaluated, jobs
 * created/skipped, errors). Replaces the DO `tickHistory` KV list
 * (a capped 50-entry ScheduleTick[] in ScheduledAgent storage).
 * The ONLY module (with its in-memory test double) that may import
 * drizzle-orm for the schedule_tick_history rows, and the only
 * module that knows their column names.
 *
 * Append-only: record + listRecent only — no DELETE, no sweep in
 * this slice. The 50-entry cap moves to the read (LIMIT 50, the
 * same cap the list path applied); at the 30-minute default
 * heartbeat cadence the table grows ~48 rows/day, and retention
 * is future data-layer work. No rows are copied from the DO list
 * — D1 starts empty (NO-COPY, owner direction).
 */
import { desc } from "drizzle-orm";
import { createDrizzleD1Db } from "./d1QueryLogger";
import { scheduleTickHistory } from "./drizzleSchema";
import type { ScheduleTick } from "../schedule";

/** Drizzle D1 database object carrying the tick-history schema. */
export type D1ScheduleTickHistoryDb = ReturnType<
  typeof createD1ScheduleTickHistoryDb
>;

/** Build the Drizzle D1 database object from a bound D1 client. */
export function createD1ScheduleTickHistoryDb(d1: unknown) {
  return createDrizzleD1Db(d1 as never, {
    schema: { scheduleTickHistory },
  });
}

/**
 * @deprecated S4 (#6118) — runtime schema migration is deprecated, superseded by scripts/ci/predeploy-d1-migrate.mjs (D1 DDL runs pre-deploy only). Do not call from new code.
 * Idempotent schema-ensure: the table is migration 0002; D1 DDL
 * runs pre-deployment (#7331).
 */
export async function ensureScheduleTickHistorySchema(
  db: D1ScheduleTickHistoryDb,
): Promise<number[]> {
  void db;
  return [];
}

function toTick(
  row: typeof scheduleTickHistory.$inferSelect,
): ScheduleTick {
  return {
    timestamp: row.recordedAt,
    goalsEvaluated: row.goalsEvaluated,
    jobsCreated: row.jobsCreated,
    jobsSkipped: row.jobsSkipped,
    errors: JSON.parse(row.errorsJson) as string[],
  };
}

/**
 * The async D1 implementation of the tick-history store: record
 * one tick aggregate, list the most recent ticks newest-first.
 */
export class D1ScheduleTickHistoryAdapter {
  constructor(readonly db: D1ScheduleTickHistoryDb) {}

  private ensured: Promise<number[]> | null = null;
  private ensure(): Promise<number[]> {
    if (!this.ensured)
      this.ensured = ensureScheduleTickHistorySchema(this.db);
    return this.ensured;
  }

  async ensureSchema(): Promise<void> {
    await this.ensure();
  }

  async recordTick(tick: ScheduleTick): Promise<void> {
    await this.ensure();
    await this.db.insert(scheduleTickHistory).values({
      id: `tick_${crypto.randomUUID()}`,
      recordedAt: tick.timestamp,
      goalsEvaluated: tick.goalsEvaluated,
      jobsCreated: tick.jobsCreated,
      jobsSkipped: tick.jobsSkipped,
      errorsJson: JSON.stringify(tick.errors),
    });
  }

  async listRecent(limit: number): Promise<ScheduleTick[]> {
    await this.ensure();
    const capped = Math.max(1, Math.min(50, limit));
    const rows = await this.db
      .select()
      .from(scheduleTickHistory)
      .orderBy(desc(scheduleTickHistory.recordedAt))
      .limit(capped);
    return rows.map(toTick);
  }
}

/**
 * Fail-closed factory (#6503 shape): an unbound AGENT_DB throws a
 * named error — tick history lives in D1 only (#7320 slice 2).
 * The tick writer (recordTick in the alarm path) catches this and
 * logs instead of crashing the alarm; the tick reader lets it
 * surface so a failed load renders error + Retry.
 */
export function createD1ScheduleTickHistoryAdapter(inputs: {
  d1: D1Database | undefined | null;
}): D1ScheduleTickHistoryAdapter {
  if (!inputs.d1) {
    throw new Error(
      "Schedule tick history unavailable: AGENT_DB is not bound on this host. " +
        "Tick history lives in D1 only (#7320 slice 2, fail-closed); " +
        "configure the binding rather than reading a DO store.",
    );
  }
  return new D1ScheduleTickHistoryAdapter(
    createD1ScheduleTickHistoryDb(inputs.d1),
  );
}

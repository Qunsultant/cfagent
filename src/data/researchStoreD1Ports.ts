/**
 * Issue #6892 — the async D1 twin of the ResearchExecutor-private store
 * ports (`researchStorePorts.ts`): FOUR ports, one per table the
 * research stage bodies own (research_settings, research_task_store,
 * research_runs, research_evaluations). Same methods, same
 * projections, same orders — but async, because D1 is async, and the
 * rows live in D1, so workflow residency can read and write them
 * with no DO sql handle. The DO tables are frozen and unread.
 *
 * This module carries the port interfaces ONLY (ADR 0002 R1/R2).
 * Adapters: `d1ResearchStoreAdapter.ts` (production).
 * Composition: `createResearchStoreD1Ports.ts`. The record types
 * (`ResearchRunInsert`, `ResearchEvaluationInsert`,
 * `ResearchRunRef`) are reused from `researchStorePorts.ts` —
 * one definition, not a copy.
 *
 * FAIL-SOFT READS ARE CONTRACT, carried over from the DO ports:
 * the settings/task reads return null / [] on any storage error
 * (including a not-yet-created table); the run/evaluation reads
 * keep the legacy shape (their callers wrap in try/catch, so those
 * ports may throw — insert-or-throw per ADR D-E.1).
 *
 * TRANSACTION SEAM (ADR D-C): deliberately none, same as the DO
 * ports. The two multi-statement upserts (settings/task set, run
 * replace) are sequential DELETE then INSERT pairs — the legacy
 * statements, verbatim — whose interleaving is excluded by the
 * workflow residency's single-writer step execution; a crash
 * between the pair has the same exposure it had inline (named
 * here, not hidden). No wrap is claimed.
 */
import type {
  ResearchEvaluationInsert,
  ResearchRunInsert,
  ResearchRunRef,
} from "./researchStorePorts";

// ---------------------------------------------------------------------------
// research_settings — the mas_settings-idiom KV, async.
// ---------------------------------------------------------------------------

export interface ResearchSettingsPortAsync {
  /** The table's ONE DDL home. Ensure-style; idempotent. */
  ensureSchema(): Promise<void>;
  /** FAIL-SOFT: the stored value, or null when absent OR on any
   *  storage error (including a not-yet-created table). */
  get(key: string): Promise<string | null>;
  /** DELETE+INSERT overwrite (not INSERT OR REPLACE — the legacy
   *  statement pair, kept verbatim); updated_at is stamped inside
   *  the operation. */
  set(key: string, value: string): Promise<void>;
}

// ---------------------------------------------------------------------------
// research_task_store — the KV behind the durable ResearchTaskLedger.
// ---------------------------------------------------------------------------

export interface ResearchTaskStorePortAsync {
  /** The table's ONE DDL home. Ensure-style; idempotent. */
  ensureSchema(): Promise<void>;
  /** FAIL-SOFT: the stored value, or null when absent OR on any
   *  storage error (including a not-yet-created table). */
  get(key: string): Promise<string | null>;
  /** DELETE+INSERT overwrite; updated_at stamped inside. */
  set(key: string, value: string): Promise<void>;
  /** Delete the key's row (no-op when absent). */
  delete(key: string): Promise<void>;
  /** FAIL-SOFT: rows whose key starts with `prefix`, in storage
   *  order; [] on any storage error. */
  list(prefix: string): Promise<Array<{ key: string; value: string }>>;
}

// ---------------------------------------------------------------------------
// research_runs — one row per published run; report_json is the record.
// ---------------------------------------------------------------------------

export interface ResearchRunPortAsync {
  /** The table's ONE DDL home. Ensure-style; idempotent. */
  ensureSchema(): Promise<void>;
  /** Upsert by run_id: DELETE the existing row, INSERT the new
   *  one (the legacy persist pair, verbatim). */
  replaceRun(record: ResearchRunInsert): Promise<void>;
  /** Every row's report_json cell, newest run first
   *  (ORDER BY created_at DESC — the track-record feed order). */
  listReportJsonValues(): Promise<unknown[]>;
  /** Issue #8389: one tenant's report_json cells, newest first,
   *  capped at `limit` — the latest/history successor to the
   *  ResearchExecutor DO KV copy (research:latest/research:history).
   *  Tenant isolation is the user_login predicate, never instance
   *  storage. */
  listReportJsonValuesForUser(
    userLogin: string,
    limit: number,
  ): Promise<unknown[]>;
  /** The report_json cell for one run, or undefined when absent. */
  getReportJsonValue(runId: string): Promise<unknown>;
  /** Every row's (run_id, created_at), in storage order — the
   *  due-evaluation scan's input. */
  listRunRefs(): Promise<ResearchRunRef[]>;
}

// ---------------------------------------------------------------------------
// research_evaluations — append-only §9 evaluation rows per run.
// ---------------------------------------------------------------------------

export interface ResearchEvaluationPortAsync {
  /** The table's ONE DDL home. Ensure-style; idempotent. */
  ensureSchema(): Promise<void>;
  /** Append one evaluation row. Insert-or-throw (ADR D-E.1): a
   *  duplicate id surfaces the storage error, never overwrites. */
  insertEvaluation(record: ResearchEvaluationInsert): Promise<void>;
  /** Every row's evaluation_json cell, oldest evaluation first
   *  (ORDER BY evaluated_at ASC — the track-record join order). */
  listEvaluationJsonValues(): Promise<unknown[]>;
  /** Every row's run_id cell, in storage order. */
  listEvaluatedRunIds(): Promise<unknown[]>;
}

// ---------------------------------------------------------------------------
// The family aggregate the workflow stage services compose.
// ---------------------------------------------------------------------------

export interface ResearchStorePortsAsync {
  settings: ResearchSettingsPortAsync;
  tasks: ResearchTaskStorePortAsync;
  runs: ResearchRunPortAsync;
  evaluations: ResearchEvaluationPortAsync;
  /** Ensure all four tables (the legacy ensureTables order:
   *  settings, runs, evaluations, tasks). */
  ensureSchema(): Promise<void>;
}

/**
 * Issue #7167 (#6935 S6 pre-work, D7 source home) — composition root
 * for the synthesized-records source-home ports. This is the ONLY
 * module that maps a Worker binding to a port implementation: domain
 * code imports this helper and the port types, never a store client.
 *
 * Absence of the binding is a normal, non-error state:
 * `createSynthesizedSourceAdapter` returns null and callers keep
 * their legacy behavior (the DO KV already committed; the D1 home
 * is a best-effort mirror). A sync failure never throws to the
 * save caller — it is logged and reported, and the next save
 * re-syncs the full array, so a partial sync self-heals.
 */
import {
  createD1SynthesizedSourceDb,
  D1SynthesizedSourceAdapter,
  ensureSynthesizedSourceSchema,
} from "./d1SynthesizedSourceAdapter";
import type { SynthesizedSourceRow } from "./synthesizedSourcePorts";
import type { SynthesizedSchedule } from "../agentic/jobSynthesis";

import { createStructuredLogger } from "../observability/structuredLogger";
import { createObservabilitySink } from "../observability/createObservabilityPorts";

/** Build the source-home adapter from Worker env, or null if unbound. */
export function createSynthesizedSourceAdapter(env: {
  AGENT_DB?: unknown;
}): D1SynthesizedSourceAdapter | null {
  if (!env.AGENT_DB) return null;
  return new D1SynthesizedSourceAdapter(
    createD1SynthesizedSourceDb(env.AGENT_DB as D1Database),
  );
}

const SOURCE_DO = "ScheduledAgent";
const SOURCE_VERSION = "1";
const SOURCE_WRITER = "scheduled-agent:saveSynthesized";

function createdAtMs(record: SynthesizedSchedule): number {
  const parsed = Date.parse(record.createdAt);
  return Number.isFinite(parsed) ? parsed : 0;
}

export interface SourceRowOptions {
  tenantId: string;
  workspaceId: string;
  nowMs: number;
}

/**
 * One source-home row from a synthesized record. The record JSON is
 * the lossless record; the scalar columns are the queryable
 * projection the S6 reconcile reads (tenant, status, kind, cron).
 */
export function sourceRowFromRecord(
  record: SynthesizedSchedule,
  opts: SourceRowOptions,
): SynthesizedSourceRow {
  return {
    tenantId: opts.tenantId,
    workspaceId: opts.workspaceId,
    id: record.id,
    status: record.status,
    kind: record.kind,
    cron: record.cron,
    createdAtMs: createdAtMs(record),
    updatedAtMs: opts.nowMs,
    provenanceWriter: SOURCE_WRITER,
    provenanceSourceDo: SOURCE_DO,
    provenanceSourceVersion: SOURCE_VERSION,
    recordJson: JSON.stringify(record),
  };
}

export interface SyncSynthesizedSourceInput {
  tenantId: string;
  workspaceId: string;
  records: SynthesizedSchedule[];
  nowMs: number;
}

export interface SyncSynthesizedSourceResult {
  synced: boolean;
  skipped?: boolean;
  error?: string;
}

/**
 * Best-effort mirror of the caller's full current record set into
 * the D1 source home. Never throws: unbound env is a no-op, and a
 * store failure is logged and reported for the next save to heal.
 */
export async function syncSynthesizedSource(
  env: { AGENT_DB?: unknown; OBSERVABILITY?: unknown },
  input: SyncSynthesizedSourceInput,
): Promise<SyncSynthesizedSourceResult> {
  const sink = createObservabilitySink(env);
  const structuredLog = createStructuredLogger(sink, {
    component: "data/createSynthesizedSourcePorts",
  });
  try {
    const adapter = createSynthesizedSourceAdapter(env);
    if (!adapter) {
      return { synced: false, skipped: true };
    }
    await ensureSynthesizedSourceSchema(adapter.db);
    const rows = input.records.map((record) =>
      sourceRowFromRecord(record, {
        tenantId: input.tenantId,
        workspaceId: input.workspaceId,
        nowMs: input.nowMs,
      }),
    );
    await adapter.syncRecords(input.tenantId, rows);
    return { synced: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    structuredLog.error("createSynthesizedSourcePorts.sync_failed", {
      message:
        "[data-foundation] Synthesized source-home sync failed; KV save already committed, next save re-syncs:",
      error: message,
      tenantId: input.tenantId,
      recordCount: input.records.length,
    });
    return { synced: false, error: message };
  }
}

export type { SynthesizedSourceStore } from "./synthesizedSourcePorts";

/**
 * Issue #7617 (#7606 host-surface slice) — D1 is now the authoritative
 * home for synthesized records. Load/save fail closed when AGENT_DB is
 * unbound: no DO KV fallback, no silent empty set. Existing DO KV rows
 * are not copied (no-copy rule); the D1 source home has been dual-written
 * since #7167, so records saved since then are already present.
 */
export async function loadSynthesizedRecords(
  env: { AGENT_DB?: unknown },
  tenantId: string,
): Promise<SynthesizedSchedule[]> {
  const adapter = createSynthesizedSourceAdapter(env);
  if (!adapter) {
    throw new Error(
      "synthesized_records_unavailable: AGENT_DB is not bound — synthesized records live in D1 (issue #7617).",
    );
  }
  await ensureSynthesizedSourceSchema(adapter.db);
  const rows = await adapter.listSource(tenantId);
  return rows.map((row) => JSON.parse(row.recordJson) as SynthesizedSchedule);
}

export async function saveSynthesizedRecords(
  env: { AGENT_DB?: unknown },
  input: SyncSynthesizedSourceInput,
): Promise<void> {
  const adapter = createSynthesizedSourceAdapter(env);
  if (!adapter) {
    throw new Error(
      "synthesized_records_unavailable: AGENT_DB is not bound — synthesized records live in D1 (issue #7617).",
    );
  }
  await ensureSynthesizedSourceSchema(adapter.db);
  const rows = input.records.map((record) =>
    sourceRowFromRecord(record, {
      tenantId: input.tenantId,
      workspaceId: input.workspaceId,
      nowMs: input.nowMs,
    }),
  );
  await adapter.syncRecords(input.tenantId, rows);
}

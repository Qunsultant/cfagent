/**
 * Issue #6935 (slice 6, D7) — Worker-side chain/schedule reconcile service.
 *
 * The D7 call site (POST /api/chains/reconcile in src/server/routes/privacy.ts)
 * used to construct a durable-object stub for the scheduling agent and ask it
 * to reconcile the chain/schedule projection from its in-isolate synthesized
 * records. That is a deterministic route-to-agent call, which the
 * unidirectional program (#6928) removes. The reconcile now runs here, in a
 * Worker service over D1, and the agent's method is a thin delegating wrapper
 * over the same service (it supplies its own records instead of the D1 home).
 *
 * The move is a call move, not a logic move: the projection logic stays in
 * `reconcileChainSchedules` (src/data/chainScheduleProjection.ts) and the
 * audit write stays in `recordAuditEventBestEffort`; this service only
 * composes them over the right source. The route reads the D1 synthesized
 * source home (`agent_synthesized_source`, landed by #7167); the agent
 * path reads its own in-isolate records. Either way the reconcile compares
 * the projection against an independent source — never against itself.
 *
 * Issue #6935 (slice 6, D9) — the same service hosts the usage-events
 * reconcile (POST /api/ops/usage-events-reconcile): the route used to stub
 * the OrchestratorAgent for its per-instance DO rows. Usage-event writes
 * are D1-primary now, so the sweep runs here over the D1 primary store
 * (`agent_usage_events`), with no transaction lookup — no D1 transaction
 * record exists, so the ladder's deterministic leg is skipped and
 * NULL-tenant rows resolve through the approximate leg.
 *
 * Empty-start edge, named honestly: the D1 home holds only rows written
 * since the dual-write landed (#7167, 2026-12-04); there is no backfill.
 * The reconcile is additive-only, so rows missing from the home are a
 * coverage gap, not a correctness risk: `checked: 0` on an old tenant means
 * "nothing in the home yet", not "nothing exists".
 *
 * This service makes no durable-object call: it holds no gateway stub or
 * dispatch, no namespace idFromName/idFromString, and no `env.*_AGENT.get(`
 * (pinned by tests/services_zero_do_6930.test.ts).
 */

import { createChainScheduleAdapter } from "../data/createChainSchedulePorts";
import { ensureChainScheduleSchema } from "../data/d1ChainScheduleAdapter";
import { recordAuditEventBestEffort } from "../data/createAuditReportPorts";
import { ensureSynthesizedSourceSchema } from "../data/d1SynthesizedSourceAdapter";
import { createSynthesizedSourceAdapter } from "../data/createSynthesizedSourcePorts";
import type { SynthesizedSourceRow } from "../data/synthesizedSourcePorts";
import {
  reconcileChainSchedules,
  type DoScheduleRecord,
  type ReconcileReport,
} from "../data/chainScheduleProjection";
import { createUsageEventMirrorAdapter } from "../data/createUsageEventMirrorPorts";
import {
  toUsageEventDetailRow,
  type D1UsageEventMirrorAdapter,
} from "../data/d1UsageEventMirrorAdapter";
import {
  reconcileUsageEventsProjection,
  type ReconcileUsageEventsResult,
  type UsageEventsReconcileSource,
} from "../agents/orchestrator/usageEventsReconcile";
import { DEPLOYMENT_DEFAULT_WORKSPACE_ID } from "../config/tenantDefaults";

/** Actor recorded when no operator login is threaded in. */
export const CHAIN_RECONCILE_DEFAULT_ACTOR = "scheduled-agent";

/**
 * Provenance writer for every reconcile audit row. A constant, not a
 * parameter: the writer is this service's reconcile, whichever caller
 * asked for it.
 */
export const RECONCILE_PROVENANCE_WRITER =
  "scheduled-agent:reconcileChainScheduleProjection";

/** What a read of the D1 synthesized-source home returns. */
export interface D1SourceReadResult {
  /** Records that parsed and validated, in home order. */
  records: DoScheduleRecord[];
  /** One `<row id>: <reason>` entry per home row that could not be used. */
  errors: string[];
}

/**
 * Read the D1 synthesized-source home for a tenant and map each row's
 * `recordJson` back into a `DoScheduleRecord`. Returns null when AgentDB
 * is unbound (the caller answers with the empty report). A bound-D1 read
 * failure throws — the caller turns it into a 500.
 */
export async function listD1SynthesizedSourceRecords(
  env: any,
  tenantId: string,
): Promise<D1SourceReadResult | null> {
  const adapter = createSynthesizedSourceAdapter(env);
  if (!adapter) {
    return null;
  }
  await ensureSynthesizedSourceSchema(adapter.db);
  const rows = await adapter.listSource(tenantId);
  const records: DoScheduleRecord[] = [];
  const errors: string[] = [];
  for (const row of rows) {
    const mapped = parseSourceRow(row);
    if ("record" in mapped) {
      records.push(mapped.record);
    } else {
      errors.push(mapped.error);
    }
  }
  return { records, errors };
}

/**
 * Map one source-home row into the record it holds. The row's `recordJson`
 * is the record — the scalar columns are its queryable projection, so the
 * JSON is the mapping's source and the row id is only a cross-check.
 * A row failing any check is reported as `<id>: <reason>` and skipped;
 * a bad row never throws and never blocks the other rows.
 */
function parseSourceRow(
  row: SynthesizedSourceRow,
): { record: DoScheduleRecord } | { error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(row.recordJson);
  } catch {
    return { error: `${row.id}: recordJson is not valid JSON` };
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return { error: `${row.id}: record is not an object` };
  }
  const candidate = parsed as Record<string, unknown>;
  const id = candidate.id;
  if (typeof id !== "string" || id.length === 0) {
    return { error: `${row.id}: id is missing or empty` };
  }
  if (id !== row.id) {
    return { error: `${row.id}: id does not match the row id` };
  }
  if (typeof candidate.goal !== "string") {
    return { error: `${row.id}: goal is not a string` };
  }
  if (candidate.kind !== "recurring" && candidate.kind !== "one-shot") {
    return { error: `${row.id}: kind is neither recurring nor one-shot` };
  }
  if (
    candidate.status !== "pending" &&
    candidate.status !== "approved" &&
    candidate.status !== "killed"
  ) {
    return { error: `${row.id}: status is neither pending, approved, nor killed` };
  }
  if (candidate.cron !== null && typeof candidate.cron !== "string") {
    return { error: `${row.id}: cron is neither null nor a string` };
  }
  if (typeof candidate.createdAt !== "string") {
    return { error: `${row.id}: createdAt is not a string` };
  }
  if (!Array.isArray(candidate.steps)) {
    return { error: `${row.id}: steps is not an array` };
  }
  const steps: Array<{ capabilityId: string; stage: string }> = [];
  for (const step of candidate.steps) {
    if (typeof step !== "object" || step === null || Array.isArray(step)) {
      return { error: `${row.id}: step is not an object` };
    }
    const s = step as Record<string, unknown>;
    if (typeof s.capabilityId !== "string" || typeof s.stage !== "string") {
      return { error: `${row.id}: step lacks a string capabilityId and stage` };
    }
    steps.push({ capabilityId: s.capabilityId, stage: s.stage });
  }
  return {
    record: {
      id,
      goal: candidate.goal,
      kind: candidate.kind,
      steps,
      cron: candidate.cron,
      status: candidate.status,
      createdAt: candidate.createdAt,
    },
  };
}

/** Input for a reconcile pass over caller-supplied records. */
export interface ReconcileFromSourceInput {
  tenantId: string;
  /** Operator login threaded in by the route; absent on the agent path. */
  actor?: string;
  /** The independent source records to reconcile the projection against. */
  records: DoScheduleRecord[];
  /** Which source the records came from (route path: the D1 home). */
  provenanceSourceDo: string;
  /** Per-record read errors from the source, merged into the report. */
  sourceErrors?: string[];
  workspaceId?: string;
}

/**
 * Reconcile the chain/schedule projection from caller-supplied records
 * and write the one tenant-wide audit event carrying the report.
 *
 * The actor rule is preserved verbatim (issue #2426): the operator's
 * login when threaded in, else the named agent identity — never the
 * `"system"` literal. When AgentDB is unbound the empty report is
 * returned with NO audit write, matching the agent method's old shape.
 */
export async function reconcileChainSchedulesFromSource(
  env: any,
  input: ReconcileFromSourceInput,
): Promise<ReconcileReport> {
  const adapter = createChainScheduleAdapter(env);
  if (!adapter) {
    return { checked: 0, reconciled: 0, alreadyCurrent: 0, errors: [] };
  }
  const workspaceId = input.workspaceId ?? DEPLOYMENT_DEFAULT_WORKSPACE_ID;
  // Issue #2426: the audit row names its real actor — the operator the
  // route threaded in, or this agent's own named identity when no actor
  // was supplied (never "system").
  const auditActor =
    typeof input.actor === "string" && input.actor.trim().length > 0
      ? input.actor.trim()
      : CHAIN_RECONCILE_DEFAULT_ACTOR;
  await ensureChainScheduleSchema(adapter.db);
  const report = await reconcileChainSchedules({
    store: adapter,
    tenantId: input.tenantId,
    workspaceId,
    nowMs: Date.now(),
    records: input.records,
  });
  if (input.sourceErrors && input.sourceErrors.length > 0) {
    report.errors.push(...input.sourceErrors);
  }
  // Issue #1688 (slice 3, R5): a reconcile pass writes one tenant-wide
  // audit event carrying its report counts. Best-effort and never
  // blocking: the helper never throws.
  await recordAuditEventBestEffort(
    env,
    {
      tenantId: input.tenantId,
      workspaceId,
      chainId: null,
      eventKind: "reconcile",
      subjectType: "chain",
      subjectId: input.tenantId,
      actor: auditActor,
      detailJson: JSON.stringify(report),
      occurredAtMs: Date.now(),
      provenanceWriter: RECONCILE_PROVENANCE_WRITER,
      provenanceSourceDo: input.provenanceSourceDo,
      provenanceSourceVersion: "1",
    },
    Date.now(),
  );
  return report;
}

/** Provenance label the D1-source usage-events sweep stamps on rows it projects. */
export const D1_USAGE_EVENTS_SOURCE_INSTANCE = "d1:agent_usage_events";

/**
 * Issue #6935 (slice 6, D9) — the D1 source for the usage-events
 * sweep: the primary store's rows, oldest first, plus its retention
 * prune. The mirror prune is the same table, so the sweep passes
 * pruneMirror:false and the source prune is the only prune.
 */
export function createD1UsageEventsSource(
  adapter: D1UsageEventMirrorAdapter,
): UsageEventsReconcileSource {
  return {
    listAllWithDetail: async () =>
      (await adapter.listAllOldestFirst()).map(toUsageEventDetailRow),
    pruneBefore: async (cutoffIso: string) => adapter.pruneBefore(cutoffIso),
  };
}

/**
 * Issue #6935 (slice 6, D9) — reconcile usage events Worker-side
 * over the D1 primary store. The shared sweep runs over the D1
 * source with no transaction lookup: no D1 transaction record
 * exists (the D1 journal keys by runRequestId/checkoutRequestId,
 * never receiptId), so the ladder's deterministic leg is skipped
 * and NULL-tenant rows resolve through the approximate leg
 * (login → current account tenant) or stay unattributed. Unbound
 * AGENT_DB is a named refusal, never a silent zero-row pass.
 */
export async function reconcileUsageEventsFromD1Source(
  env: any,
  args?: { limit?: number; nowMs?: number },
): Promise<ReconcileUsageEventsResult> {
  const adapter = createUsageEventMirrorAdapter(env);
  if (!adapter) {
    return {
      checked: 0,
      reconciled: 0,
      alreadyCurrent: 0,
      tenantDeterministic: 0,
      tenantApproximate: 0,
      tenantUnattributed: 0,
      prunedDo: 0,
      prunedMirror: -1,
      errors: [],
      refused:
        "AGENT_DB unbound: no D1 usage-events store to reconcile; D1 rows untouched.",
    };
  }
  return reconcileUsageEventsProjection({
    env,
    source: createD1UsageEventsSource(adapter),
    sourceInstance: D1_USAGE_EVENTS_SOURCE_INSTANCE,
    limit: args?.limit,
    pruneMirror: false,
    // nowMs is a test seam only: the route never passes it, so
    // production always uses Date.now(). It pins the 365d prune
    // window in tests instead of letting it drift with real time.
    nowMs: args?.nowMs,
  });
}

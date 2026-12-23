/**
 * #7790 (Thin Orchestrator slice 4, #7456) — the D1-source
 * usage-events reconcile leg, moved from
 * src/services/privacyReconcileService.ts into SupraLin core.
 * Worker-side sweep over the D1 primary store
 * (`agent_usage_events`) with no transaction lookup: no D1
 * transaction record exists, so the ladder's deterministic leg
 * is skipped and NULL-tenant rows resolve through the
 * approximate leg. Unbound AGENT_DB is a named refusal, never a
 * silent zero-row pass.
 */
import { createUsageEventMirrorAdapter } from "../../../data/createUsageEventMirrorPorts";
import {
  toUsageEventDetailRow,
  type D1UsageEventMirrorAdapter,
} from "../../../data/d1UsageEventMirrorAdapter";
import {
  reconcileUsageEventsProjection,
  type ReconcileUsageEventsResult,
  type UsageEventsReconcileSource,
} from "./usageEventsReconcile";

/** Provenance label the D1-source usage-events sweep stamps on rows it projects. */
export const D1_USAGE_EVENTS_SOURCE_INSTANCE = "d1:agent_usage_events";

export function createD1UsageEventsSource(
  adapter: D1UsageEventMirrorAdapter,
): UsageEventsReconcileSource {
  return {
    listAllWithDetail: async () =>
      (await adapter.listAllOldestFirst()).map(toUsageEventDetailRow),
    pruneBefore: async (cutoffIso: string) => adapter.pruneBefore(cutoffIso),
  };
}

export async function reconcileUsageEventsFromD1Source(
  env: { AGENT_DB?: unknown },
  args?: { limit?: number; nowMs?: number },
): Promise<ReconcileUsageEventsResult> {
  const adapter = createUsageEventMirrorAdapter(env as never);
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
    env: env as never,
    source: createD1UsageEventsSource(adapter),
    sourceInstance: D1_USAGE_EVENTS_SOURCE_INSTANCE,
    limit: args?.limit,
    pruneMirror: false,
    nowMs: args?.nowMs,
  });
}

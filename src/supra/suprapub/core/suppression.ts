/**
 * Issue #2867 (Phase 2 Slice 7 under #2764) — (runId, destination)
 * delivery suppression, the adopted Phase 1 decision.
 *
 * GRASP Information Expert / Pure Fabrication: this module owns
 * the single definition of a duplicate delivery — the same run
 * delivered twice to the same destination — and the claim
 * operation that suppresses the second send. It owns no
 * transport, no job store, and no new delivery bridge: the
 * followup.deliver executor (src/supra/supraflo/core/asyncJobs.ts)
 * consults it before sending, after the existing pipeline-policy
 * gates, and the existing delivery port still performs the send.
 *
 * Key shape (#6117): the (runId, destination) pair — the
 * composite key of mas_delivery_claims. The runId is the run's
 * stable delivery id (ScreenerRunOutcome.deliveryId) when one
 * exists, else the deliver job's own id. The destination is the
 * channel ("slack" | "email" | "webhook"), except email, where
 * the recipient distinguishes destinations
 * (`email:<lowercased recipient>`) — two recipients for one run
 * are two different deliveries, not duplicates.
 *
 * Store scope, stated plainly: the suppressor's store is
 * injected; the executor default is an in-memory set held on
 * the executor context (the same per-instance pattern as the
 * context's scheduled slot sets), which suppresses retries
 * and duplicate submissions within one agent instance.
 * Issue #2913 (G6) adds the durable store
 * (mas_delivery_claims in the durable store, wired by the
 * orchestrator's asyncJobsContext, so claims survive an
 * instance eviction) — its SQL lives in
 * src/data/deliveryClaimsStore.ts, the data-layer home for
 * this table — and stamps the REST bridge's outcomes with
 * the stable deliveryId the legacy path already uses,
 * so a resubmitted deliver job carrying that deliveryId is
 * matched across instances. A resubmitted deliver job that
 * carries no deliveryId at all is still keyed by its own job
 * id — the mas_async_jobs completion marking remains the
 * durable guard against re-executing a completed deliver job.
 */

import type {
  AsyncDeliverySuppressionStore,
  AsyncDeliverySuppressor,
  DeliverySuppressionStore,
  DeliverySuppressor,
} from "../ports/claimStorePorts";

export type {
  AsyncDeliverySuppressionStore,
  AsyncDeliverySuppressor,
  DeliverySuppressionStore,
  DeliverySuppressor,
} from "../ports/claimStorePorts";

/**
 * Issue #6117 (S3 key atomization) — a claim is identified by
 * the pair (runId, destination); the encoded
 * `<runId>::<destination>` key (deliverySuppressionKey) is
 * retired as a storage key. The stores below take the pair,
 * and the in-memory default keys by the pair (a nested map),
 * never by a joined string.
 */
export function createDeliverySuppressor(
  store?: DeliverySuppressionStore,
): DeliverySuppressor {
  // In-memory default: keyed by the (runId, destination) pair
  // (a nested map), never by a joined key string.
  const seen = new Map<string, Set<string>>();
  const backing: DeliverySuppressionStore = store ?? {
    has: (runId, destination) => seen.get(runId)?.has(destination) ?? false,
    add: (runId, destination) => {
      let dests = seen.get(runId);
      if (!dests) {
        dests = new Set();
        seen.set(runId, dests);
      }
      dests.add(destination);
    },
    delete: (runId, destination) => {
      seen.get(runId)?.delete(destination);
    },
  };
  return {
    tryClaim(runId, destination) {
      // The retired key function trimmed both parts; the
      // suppressor keeps that normalization (#6117, #2867).
      const run = runId.trim();
      const dest = destination.trim();
      if (backing.has(run, dest)) return false;
      backing.add(run, dest);
      return true;
    },
    wasClaimed(runId, destination) {
      return backing.has(runId.trim(), destination.trim());
    },
    release(runId, destination) {
      backing.delete?.(runId.trim(), destination.trim());
    },
  };
}

/**
 * Issue #4438 — the async seam: the same claim discipline
 * over an async backing store, for residencies whose durable
 * claims live behind a door (an RPC), where no sync store
 * exists. The key shape, the claim/release discipline, and
 * the module ownership are unchanged — only the backing
 * call is awaited. The sync seam above stays the seam for
 * DO residencies with local SQLite; the door-backed
 * suppressor (src/supra/suprapub/doors/deliveryClaimsDoor.ts) is the
 * async seam's production backing.
 */
export function createAsyncDeliverySuppressor(
  store?: AsyncDeliverySuppressionStore,
): AsyncDeliverySuppressor {
  // In-memory default: keyed by the (runId, destination) pair
  // (a nested map), never by a joined key string.
  const seen = new Map<string, Set<string>>();
  const backing: AsyncDeliverySuppressionStore = store ?? {
    has: async (runId, destination) => seen.get(runId)?.has(destination) ?? false,
    add: async (runId, destination) => {
      let dests = seen.get(runId);
      if (!dests) {
        dests = new Set();
        seen.set(runId, dests);
      }
      dests.add(destination);
    },
    delete: async (runId, destination) => {
      seen.get(runId)?.delete(destination);
    },
  };
  return {
    async tryClaim(runId, destination) {
      // Same normalization as the sync seam (#6117, #2867).
      const run = runId.trim();
      const dest = destination.trim();
      if (await backing.has(run, dest)) return false;
      await backing.add(run, dest);
      return true;
    },
    async wasClaimed(runId, destination) {
      return backing.has(runId.trim(), destination.trim());
    },
    async release(runId, destination) {
      await backing.delete?.(runId.trim(), destination.trim());
    },
  };
}

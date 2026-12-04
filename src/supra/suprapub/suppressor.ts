/**
 * SupraPub — the claim store behind `deliverOnce` (issue #7165).
 *
 * The ONE suppressor, built over the platform's existing claim
 * discipline (src/workflows/screenDeliverySuppression.ts). The durable
 * store is D1 (`mas_delivery_claims`, migration 0097) when AGENT_DB is
 * bound — that is the production store, shared across Worker isolates,
 * so a run delivered by two paths on two isolates is still sent once.
 *
 * The D1 leg calls the first-wins `claim` directly (an atomic insert
 * with onConflictDoNothing), NOT the check-then-act `has`-then-`add`
 * shape: two concurrent claims for the same pair must not both win.
 * The in-memory fallback keeps the check-then-act shape (a single
 * isolate is single-threaded between awaits on one key — the same
 * shape the existing suppressor already uses).
 *
 * When AGENT_DB is not bound, the fallback is a process-shared in-memory
 * claim set: one Worker isolate still cannot double-send. Cross-isolate
 * dedup needs the D1 store, and the fallback is honest about that — it
 * never refuses a delivery (the pre-SupraPub paths sent with NO claim at
 * all, so a claim-with-in-memory-fallback is strictly better), and it
 * never pretends to be durable.
 *
 * No DO dependency: no Durable Object, no DO storage, no DO binding.
 */

import { createD1DeliveryClaims } from "../../data/d1DeliveryClaimsAdapter";
import {
  createAsyncDeliverySuppressor,
  deliverySuppressionKey,
  type AsyncDeliverySuppressor,
} from "../../workflows/screenDeliverySuppression";

/** The process-shared in-memory fallback (one Worker isolate). */
const fallbackSuppressor: AsyncDeliverySuppressor =
  createAsyncDeliverySuppressor();

/**
 * Build the SupraPub suppressor for this environment. Prefer the D1
 * claims store; fall back to the process-shared in-memory set when
 * AGENT_DB is unbound.
 */
export function createSupraPubSuppressor(
  env: unknown,
): AsyncDeliverySuppressor {
  const d1 = (env as { AGENT_DB?: unknown } | null | undefined)?.AGENT_DB;
  if (!d1) {
    return fallbackSuppressor;
  }
  const claims = createD1DeliveryClaims(d1 as D1Database);
  return {
    async tryClaim(runId, destination) {
      return claims.claim(
        deliverySuppressionKey(runId, destination),
        new Date().toISOString(),
      );
    },
    async wasClaimed(runId, destination) {
      return claims.has(deliverySuppressionKey(runId, destination));
    },
    async release(runId, destination) {
      return claims.release(deliverySuppressionKey(runId, destination));
    },
  };
}

/**
 * Whether the durable (D1) claim store is bound in this environment.
 * Tests and diagnostics use this to say which dedup the run had.
 */
export function hasDurableClaimStore(env: unknown): boolean {
  return Boolean(
    (env as { AGENT_DB?: unknown } | null | undefined)?.AGENT_DB,
  );
}

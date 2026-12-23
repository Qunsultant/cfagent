/**
 * SupraPub — the claim store behind `deliverOnce` (issue #7165).
 *
 * The ONE suppressor, built over the platform's existing claim
 * discipline (src/supra/suprapub/core/suppression.ts). The store is
 * D1 (`mas_delivery_claims`, migration 0097) — that is the production
 * store, shared across Worker isolates, so a run delivered by two paths
 * on two isolates is still sent once.
 *
 * The D1 leg calls the first-wins `claim` directly (an atomic insert
 * with onConflictDoNothing), NOT the check-then-act `has`-then-`add`
 * shape: two concurrent claims for the same pair must not both win.
 *
 * D1 ONLY (owner correction 2026-12-04): SupraPub has one store and
 * one store only. When AGENT_DB is not bound, `createSupraPubSuppressor`
 * throws — delivery is refused, no claim is made, and the missing
 * store is visible as an explicit failure, not hidden behind a second
 * store. A process-shared in-memory claim set would only dedup
 * within one isolate and would hide a misconfigured environment.
 *
 * No DO dependency: no Durable Object, no DO storage, no DO binding.
 */

import { createD1DeliveryClaims } from "../../../data/d1DeliveryClaimsAdapter";
import { BusinessError } from "../../../outcomes/outcomeAspects";
import {
  type AsyncDeliverySuppressor,
} from "../ports/claimStorePorts";

/**
 * Build the SupraPub suppressor for this environment. The D1 claims
 * store is the ONLY store. When AGENT_DB is unbound, throw — fail
 * closed (no delivery, no claim, explicit failure) instead of using
 * an in-memory set.
 */
export function createSupraPubSuppressor(
  env: unknown,
): AsyncDeliverySuppressor {
  const d1 = (env as { AGENT_DB?: unknown } | null | undefined)?.AGENT_DB;
  if (!d1) {
    throw new Error(
      "SupraPub requires AGENT_DB: the D1 delivery-claim store " +
        "(mas_delivery_claims) is not bound — delivery refused, D1 " +
        "only, no second store (#7165)",
    );
  }
  return claimsSuppressor(createD1DeliveryClaims(d1 as D1Database));
}

/** The one claim mapping over mas_delivery_claims, shared by every factory. */
function claimsSuppressor(
  claims: ReturnType<typeof createD1DeliveryClaims>,
): AsyncDeliverySuppressor {
  return {
    async tryClaim(runId, destination) {
      return claims.claim(runId, destination, new Date().toISOString());
    },
    async wasClaimed(runId, destination) {
      return claims.has(runId, destination);
    },
    async release(runId, destination) {
      await claims.release(runId, destination);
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

/**
 * #7893: lazy form — construction never touches the binding (fresh
 * instance doors build contexts freely); the first claim resolves
 * the D1 suppressor and fails closed when AGENT_DB is unbound.
 * No DO store, no in-memory substitute.
 */
export function createLazySupraPubSuppressor(env: unknown): AsyncDeliverySuppressor {
  return createD1DeliverySuppressor(env);
}

/**
 * The D1 delivery-claims suppressor: first-wins claims in
 * mas_delivery_claims (migration 0097). An unbound AGENT_DB
 * refuses by name at claim time — a delivery is never sent
 * unclaimed.
 */
export function createD1DeliverySuppressor(env: unknown): AsyncDeliverySuppressor {
  const refuse = (): never => {
    throw new BusinessError("FAILURE_SETTINGS_STORE_UNAVAILABLE", {
      reason:
        "DELIVERY_CLAIMS_D1_UNBOUND: AGENT_DB is not bound, so workflow-resident delivery cannot claim suppression durably",
    });
  };
  const claims = () => {
    const d1 = (env as { AGENT_DB?: D1Database } | null | undefined)?.AGENT_DB;
    if (!d1) refuse();
    return createD1DeliveryClaims(d1 as D1Database);
  };
  return {
    async tryClaim(runId, destination) {
      return claimsSuppressor(claims()).tryClaim(runId, destination);
    },
    async wasClaimed(runId, destination) {
      return claimsSuppressor(claims()).wasClaimed(runId, destination);
    },
    async release(runId, destination) {
      return claimsSuppressor(claims()).release(runId, destination);
    },
  };
}


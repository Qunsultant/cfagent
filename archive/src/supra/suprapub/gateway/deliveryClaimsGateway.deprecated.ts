/** @deprecated Superseded by D1 mas_delivery_claims suppressor createD1DeliverySuppressor (#7884 zero-DO). Archived path-mirrored per gitops §22; zero callers. */
/**
 * Issue #4438 — the durable delivery-suppression claims gateway
 * (audit item E-3 from #3943's §15): the seam + gateway + both
 * ends' adapters, in one leaf module (the canonical leg's
 * shape, src/supra/supradoc/core/canonicalReportLeg.ts).
 *
 * The problem: the workflow residency has no host SQLite of
 * its own, so its deliver stage claimed into a bare
 * in-memory suppressor — a restart/retry of the run could
 * re-send a pair an earlier attempt already delivered. The
 * host residency claims into its own DO's mas_delivery_claims
 * and the orchestrator executor into the Orchestrator DO's
 * — three tables, no sharing. The gateway ends that: every
 * residency claims through the shared Orchestrator
 * instance's gateway, into the ONE mas_delivery_claims table
 * that instance owns (src/data/deliveryClaimsStore.ts, the
 * #2913 store — reused, not re-invented).
 *
 * The gateway is check-and-set inside the DO: the handler below
 * claims through the sync suppressor over the DO's SQL
 * store, so the claim lands durably before the caller sends,
 * under the per-instance serialization the DO residency
 * provides (the store header's rule, unchanged). A gateway
 * failure fails the claim closed: the caller must not send
 * without a claim, so the error propagates and the run
 * fails with a named error instead of duplicating.
 *
 * The key discipline stays in the ONE module
 * (src/supra/suprapub/core/suppression.ts): the gateway
 * takes the structured (runId, destination) pair and names
 * the pair in its results, so no caller parses a key
 * string back apart. No joined key string exists anywhere
 * in the claims path (#6117).
 */
import { type AsyncDeliverySuppressor } from "../ports/claimStorePorts";

/** One (runId, destination) pair, structured — never a parsed key string. */
export interface DeliveryClaimInput {
  runId: string;
  destination: string;
}

/** A claim check's outcome: whether the pair is/was claimed, and the pair itself. */
export interface DeliveryClaimResult {
  claimed: boolean;
  runId: string;
  destination: string;
}

/**
 * The orchestrator gateway the workflow residency claims
 * through (#4438): the deliver stage never touches
 * mas_delivery_claims directly — it calls the shared
 * Orchestrator instance's gateway, which claims through the
 * one seam (the sync suppressor over the DO's SQL store)
 * inside that DO. One method per operation, the same shape
 * as the generate leg's recordPipelineGenerateReport gateway.
 */
export interface DeliveryClaimsGateway {
  tryClaimDelivery(input: DeliveryClaimInput): Promise<DeliveryClaimResult>;
  wasClaimedDelivery(input: DeliveryClaimInput): Promise<DeliveryClaimResult>;
  releaseDeliveryClaim(input: DeliveryClaimInput): Promise<void>;
}

/**
 * The gateway handler (orchestrator side): claim through the
 * given sync suppressor — the DO's own durable store — and
 * name the claimed pair in every result. The
 * OrchestratorAgent gateway methods are thin wrappers over
 * this factory, like recordPipelineGenerateReport over its
 * seam.
 */
export function createDeliveryClaimsGateway(
  suppressor: AsyncDeliverySuppressor, // #7893 D1 only
): DeliveryClaimsGateway {
  return {
    async tryClaimDelivery(input) {
      return {
        claimed: await suppressor.tryClaim(input.runId, input.destination),
        runId: input.runId,
        destination: input.destination,
      };
    },
    async wasClaimedDelivery(input) {
      return {
        claimed: await suppressor.wasClaimed(input.runId, input.destination),
        runId: input.runId,
        destination: input.destination,
      };
    },
    async releaseDeliveryClaim(input) {
      await suppressor.release(input.runId, input.destination);
    },
  };
}

/**
 * The gateway-backed suppressor (caller side): an async
 * suppressor whose backing is the gateway. The gateway is
 * resolved lazily on the first claim and memoized — deps
 * objects build without touching the DO namespace (the
 * generate leg's lazy-record idiom), and an unbound
 * namespace fails the first claim closed with the gateway's
 * named error, never a silent in-memory send.
 */
export function createGatewayDeliverySuppressor(
  getGateway: () => DeliveryClaimsGateway,
): AsyncDeliverySuppressor {
  let gateway: DeliveryClaimsGateway | undefined;
  const resolve = (): DeliveryClaimsGateway => (gateway ??= getGateway());
  return {
    async tryClaim(runId, destination) {
      return (await resolve().tryClaimDelivery({ runId, destination })).claimed;
    },
    async wasClaimed(runId, destination) {
      return (await resolve().wasClaimedDelivery({ runId, destination })).claimed;
    },
    async release(runId, destination) {
      await resolve().releaseDeliveryClaim({ runId, destination });
    },
  };
}

/**
 * SupraQue public surface — the ONE capability barrel
 * (docs/supra/suprahub.md §4: one barrel per capability,
 * implementation under src/supra/supraque/).
 *
 * Owner: TekHub (CTO). Structure created 2026-12-15 so every
 * capability has its folder defined (owner directive);
 * implementation lands with the owning lane's slices.
 * Consumers import via the barrel alias only;
 * no deep imports into capability internals.
 */
export { SUPRAQUE_IDENTITY } from "./core/identity";
// Failed-delivery retry claim-check envelope (#7890, #7859).
export {
  DELIVERY_RETRY_DLQ,
  DELIVERY_RETRY_EVENT_TYPE,
  DELIVERY_RETRY_QUEUE,
  buildDeliveryRetryEnvelope,
  extractDeliveryRetryClaimCheck,
  type DeliveryRetryClaimCheck,
} from "./core/deliveryRetryEnvelope";

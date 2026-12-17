/** SupraRec adapters — delivery-outcome event-log adapter (#7890); D1 run-ledger adapters landing per DO-exit census 2026-12-15 (#7530). */
export const SUPRAREC_ADAPTERS = ["deliveryOutcomeAuditAdapter"] as const;
export {
  DELIVERY_OUTCOME_EVENT_TYPE,
  createDeliveryOutcomeStore,
  type DeliveryOutcomeStore,
} from "./deliveryOutcomeAuditAdapter";

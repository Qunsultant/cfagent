/** SupraRec adapters — delivery-outcome event-log adapter (#7890); D1 adapters landing per DO-exit census 2026-12-15 (#7530): RunRegistry, JobOutcome, ScreeningActivity, ScreenRunLock. */
export const SUPRAREC_ADAPTERS = ["deliveryOutcomeAuditAdapter"] as const;
export {
  DELIVERY_OUTCOME_EVENT_TYPE,
  createDeliveryOutcomeStore,
  type DeliveryOutcomeStore,
} from "./deliveryOutcomeAuditAdapter";
export * from "./d1JobOutcomeAdapter";
export * from "./d1RunRegistryAdapter";
export * from "./d1ScreenRunLockAdapter";
export * from "./d1ScreeningActivityAdapter";

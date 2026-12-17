/**
 * SupraRec public surface — the barrel, only importable entry.
 * Consumers import via the @supra/rec alias; no deep imports (SW-45).
 * Identity export is the #7631 directory-structure marker.
 */
export * from "./core/seedingRunRecord";
export { SUPRAREC_IDENTITY } from "./core/identity";
// Delivery-outcome record port + event-log adapter (#7890, #7861).
export {
  deliveryOutcomeRecordId,
  isDeliveryOutcomeRecord,
  type DeliveryOutcomeReader,
  type DeliveryOutcomeRecord,
  type DeliveryOutcomeRecorder,
  type DeliveryOutcomeStatus,
  type DeliveryRetryPayload,
} from "./ports/deliveryOutcome";
export {
  DELIVERY_OUTCOME_EVENT_TYPE,
  createDeliveryOutcomeStore,
  type DeliveryOutcomeStore,
} from "./adapters/deliveryOutcomeAuditAdapter";

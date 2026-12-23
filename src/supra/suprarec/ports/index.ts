/**
 * SupraRec ports (#7631 structure; delivery-outcome port
 * #7890). Outside code imports SupraRec only through the
 * @supra/rec barrel.
 */
export const SUPRAREC_PORTS = ["deliveryOutcome"] as const;
export {
  deliveryOutcomeRecordId,
  isDeliveryOutcomeRecord,
  type DeliveryOutcomeReader,
  type DeliveryOutcomeRecord,
  type DeliveryOutcomeRecorder,
  type DeliveryOutcomeStatus,
  type DeliveryRetryPayload,
} from "./deliveryOutcome";

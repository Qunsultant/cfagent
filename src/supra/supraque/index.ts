/**
 * SupraQue public surface — the ONE capability barrel
 * (docs/supra/suprahub.md §4: one barrel per capability,
 * implementation under src/supra/supraque/).
 *
 * Owner: TekHub (CTO). Structure created 2026-12-15 so every
 * capability has its folder defined (owner directive);
 * queue transport implementation resident here since #7665 slice 1 (messaging home exit).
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

// Queue transport resident in SupraQue (#7665 slice 1): ports,
// adapters (Adapter pattern over CF Queues / in-memory), DLQ core
// Event consumers live on @supra/que/consumers (they compose SupraFlo/SupraPub
// bodies; keeping them off this barrel breaks the import cycle).
export * from "./ports/messagingPorts";
export * from "./ports/deadLetterStorePorts";
export * from "./adapters/cfQueueMessagingAdapter";
export * from "./adapters/inMemoryMessagingAdapter";
export * from "./adapters/createMessagingPorts";
export * from "./adapters/createJobPipelineMessaging";
export * from "./core/deadLetter";
export * from "./core/deadLetterPersist";
export * from "./core/deadLetterReplay";
export * from "./core/dlqDepthAlert";

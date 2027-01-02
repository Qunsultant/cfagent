/**
 * SupraQue failed-delivery retry envelope (#7890 slice C,
 * refs #7859, parent #7579) — the claim-check message a
 * failed SupraPub send publishes through the existing
 * MessageProducer port (src/supra/supraque/ports/messagingPorts.ts).
 *
 * Claim-check discipline (messagingPorts.ts header): the
 * envelope carries references only — the SupraRec outcome
 * record id, the claim identity, channel, and attempt. The
 * retry payload itself lives on the Rec record
 * (@supra/rec deliveryOutcome), never in the envelope, so no
 * message text crosses the bus.
 *
 * Queue/DLQ naming is the existing screener-events work
 * queue the producer already targets: retries ride
 * `screener-events`, platform redelivery exhausts into the
 * named DLQ `screener-events-dlq` (wrangler.jsonc consumer
 * config, pinned in screenerEventsConsumer.ts). No new queue
 * is invented for this slice.
 */
import type { MessageEnvelope } from "../ports/messagingPorts";

/** The one envelope type for a failed-delivery retry. */
export const DELIVERY_RETRY_EVENT_TYPE = "suprapub.delivery_retry";

/** Queue the retry envelope rides (existing work queue). */
export const DELIVERY_RETRY_QUEUE = "screener-events";
/** Named DLQ exhausted retries land in (existing, pinned). */
export const DELIVERY_RETRY_DLQ = "screener-events-dlq";

/** Claim-check data: references only, never the payload. */
export interface DeliveryRetryClaimCheck {
  /** SupraRec outcome record id holding the retry payload. */
  recordId: string;
  /** Scoped claim identity of the failed delivery. */
  deliveryKey: string;
  channel: string;
  /** Attempt that failed (1 = original send). */
  attempt: number;
}

/** Build the claim-check envelope for one failed attempt. */
export function buildDeliveryRetryEnvelope(input: {
  claimCheck: DeliveryRetryClaimCheck;
  correlationId?: string | null;
  nowIso?: string;
}): MessageEnvelope {
  const { claimCheck } = input;
  return {
    specversion: "1.0",
    // Idempotent-receiver key: one envelope per failed attempt.
    id: `pub-retry:${claimCheck.recordId}`,
    source: "suprapub",
    type: DELIVERY_RETRY_EVENT_TYPE,
    time: input.nowIso ?? new Date().toISOString(),
    subject: claimCheck.deliveryKey,
    ...(input.correlationId
      ? { correlationid: input.correlationId }
      : {}),
    stage: "deliver",
    data: { ...claimCheck },
  };
}

/** Extract the claim-check from an envelope, or null. */
export function extractDeliveryRetryClaimCheck(
  envelope: MessageEnvelope,
): DeliveryRetryClaimCheck | null {
  if (envelope.type !== DELIVERY_RETRY_EVENT_TYPE) return null;
  const data = envelope.data;
  if (!data || typeof data !== "object") return null;
  const d = data as Record<string, unknown>;
  if (
    typeof d.recordId !== "string" ||
    d.recordId.length === 0 ||
    typeof d.deliveryKey !== "string" ||
    typeof d.channel !== "string" ||
    typeof d.attempt !== "number" ||
    !Number.isInteger(d.attempt) ||
    d.attempt < 1
  ) {
    return null;
  }
  return {
    recordId: d.recordId,
    deliveryKey: d.deliveryKey,
    channel: d.channel,
    attempt: d.attempt,
  };
}

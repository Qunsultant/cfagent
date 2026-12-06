/**
 * Issue #7156 — SupraQue delivery for managed webhook events.
 *
 * A verified webhook receipt crosses SupraQue as one CloudEvents
 * envelope on the job-pipeline-events queue. The envelope is a
 * claim-check: it carries the receipt id, endpoint, event type, and
 * payload hash — never the payload itself (the messaging port's
 * claim-check discipline). The payload lives on the SupraRec receipt
 * record the receipt id names, so a replayed envelope re-reads the
 * same recorded payload instead of carrying a second copy.
 */
import type { MessageEnvelope } from "../../messaging/messagingPorts";
import type { WebhookEndpointTargetKind } from "../../config/webhookEndpoints";

/** The one envelope type managed webhook deliveries carry. */
export const WEBHOOK_RECEIVED_EVENT_TYPE = "webhook.received";

/** One managed webhook delivery: the claim-check the queue carries. */
export interface WebhookDelivery {
  receiptId: string;
  endpointId: string;
  eventType: string;
  origin: "webhook";
  targetKind: WebhookEndpointTargetKind;
  payloadHash: string;
  receivedAt: string;
}

/**
 * A delivery no registered consumer can take yet. The queue consumer
 * dead-letters it by name (`no_handler`) so it stays replayable when
 * the consumer lands — a named landing, never a silent drop.
 */
export class WebhookNoHandlerError extends Error {
  readonly code = "webhook_no_handler";
  constructor(delivery: WebhookDelivery) {
    super(
      `No managed webhook consumer is registered for target "${delivery.targetKind}" (endpoint "${delivery.endpointId}", event "${delivery.eventType}").`,
    );
    this.name = "WebhookNoHandlerError";
  }
}

export function isWebhookNoHandlerError(error: unknown): boolean {
  return (
    error instanceof WebhookNoHandlerError ||
    (typeof error === "object" &&
      error !== null &&
      (error as { code?: unknown }).code === "webhook_no_handler")
  );
}

/** Build the SupraQue envelope for one verified receipt. */
export function buildWebhookEnvelope(delivery: WebhookDelivery): MessageEnvelope {
  return {
    specversion: "1.0",
    id: delivery.receiptId,
    source: `supravia:webhook:${delivery.endpointId}`,
    type: WEBHOOK_RECEIVED_EVENT_TYPE,
    time: delivery.receivedAt,
    data: delivery,
    subject: delivery.endpointId,
    correlationid: delivery.receiptId,
  };
}

/** Read a delivery back off an envelope; null when the shape is not one. */
export function parseWebhookDelivery(envelope: MessageEnvelope): WebhookDelivery | null {
  if (envelope.type !== WEBHOOK_RECEIVED_EVENT_TYPE) return null;
  const data = envelope.data;
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  const d = data as Record<string, unknown>;
  if (
    typeof d.receiptId !== "string" || d.receiptId === "" ||
    typeof d.endpointId !== "string" || d.endpointId === "" ||
    typeof d.eventType !== "string" || d.eventType === "" ||
    d.origin !== "webhook" ||
    typeof d.targetKind !== "string" || d.targetKind === "" ||
    typeof d.payloadHash !== "string" || d.payloadHash === "" ||
    typeof d.receivedAt !== "string" || d.receivedAt === ""
  ) {
    return null;
  }
  return {
    receiptId: d.receiptId,
    endpointId: d.endpointId,
    eventType: d.eventType,
    origin: "webhook",
    targetKind: d.targetKind as WebhookEndpointTargetKind,
    payloadHash: d.payloadHash,
    receivedAt: d.receivedAt,
  };
}

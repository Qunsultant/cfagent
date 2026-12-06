/**
 * Issue #7156 — SupraVia managed webhook ingress.
 *
 * The one managed path an external webhook takes into SupraHub:
 * resolve the registered endpoint (SupraReg), verify the signature
 * fail-closed (SupraSec, #140), validate the registered event type
 * and timestamp window, claim the replay nonce, record the receipt
 * (SupraRec), and hand the claim-check envelope to SupraQue. Every
 * refusal is coded by name; nothing is dropped silently and no
 * unverified event is ever queued.
 *
 * This module is the ingress core only: it names no Worker route and
 * no store client. The route (src/server/routes/managedWebhooks.ts)
 * supplies the ports; the queue consumer
 * (src/messaging/jobPipelineEventsConsumer.ts) owns delivery.
 */
import { pickWebhookSignature } from "../../api/ingress";
import type { WebhookEndpointConfig } from "../../config/webhookEndpoints";
import type { MessageProducer } from "../../messaging/messagingPorts";
import { verifyHmacSha256Signature } from "../../security/webhookSecurity";
import type { ReplayStore } from "../../security/webhookReplay";
import {
  buildWebhookEnvelope,
  type WebhookDelivery,
} from "../supraque/webhookDelivery";

/** One verified receipt, as recorded before delivery. */
export interface WebhookReceipt extends WebhookDelivery {
  /** The verified payload, recorded so delivery and replay re-read one copy. */
  payload: unknown;
}

/** One recorded delivery outcome for a receipt. */
export interface WebhookOutcome {
  receiptId: string;
  endpointId: string;
  eventType: string;
  outcome: "queued" | "queue_send_failed";
  at: string;
}

/** The SupraRec record port ingress writes through. */
export interface WebhookReceiptRecorder {
  recordReceipt(receipt: WebhookReceipt): Promise<void>;
  recordOutcome(outcome: WebhookOutcome): Promise<void>;
}

export interface WebhookIngressDeps {
  resolveEndpoint: (id: string) => WebhookEndpointConfig | null;
  resolveSecret: (endpoint: WebhookEndpointConfig) => string | undefined;
  replayStore: ReplayStore;
  /** SupraQue producer; absent ⇒ ingress refuses by name, never queues. */
  producer?: MessageProducer | null;
  /** SupraRec recorder; absent ⇒ ingress refuses by name, never queues. */
  recorder?: WebhookReceiptRecorder | Promise<WebhookReceiptRecorder | null> | null;
  nowMs?: () => number;
}

export type WebhookIngressResult =
  | { ok: true; status: 202; receiptId: string; eventType: string; outcome: "queued" }
  | { ok: false; status: number; code: string; error: string; receiptId?: string };

async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function refuse(status: number, code: string, error: string, receiptId?: string): WebhookIngressResult {
  return receiptId
    ? { ok: false, status, code, error, receiptId }
    : { ok: false, status, code, error };
}

function timestampMs(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    // Epoch seconds and epoch milliseconds both name an instant;
    // a value below the millisecond range of the current era is seconds.
    return value < 100_000_000_000 ? value * 1000 : value;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function providerEventId(payload: Record<string, unknown>, headers: Headers): string | null {
  for (const candidate of [payload.eventId, payload.id, headers.get("x-webhook-event-id")]) {
    if (typeof candidate === "string" && candidate.trim() !== "") return candidate.trim();
    if (typeof candidate === "number" && Number.isFinite(candidate)) return String(candidate);
  }
  return null;
}

/**
 * Run one webhook delivery through managed ingress. The raw body is
 * verified before it is parsed: an unverified body is never read as
 * JSON, exactly as the per-feature gates already hold (#140/#147).
 */
export async function handleManagedWebhookIngress(
  input: { endpointId: string; headers: Headers; rawBody: string },
  deps: WebhookIngressDeps,
): Promise<WebhookIngressResult> {
  const endpoint = deps.resolveEndpoint(input.endpointId);
  if (!endpoint) {
    return refuse(404, "webhook_endpoint_unknown", `Webhook endpoint "${input.endpointId}" is not registered.`);
  }
  const secret = deps.resolveSecret(endpoint);
  if (!secret) {
    return refuse(503, "webhook_secret_not_configured", `${endpoint.secretEnv} is not configured.`);
  }
  if (new TextEncoder().encode(input.rawBody).length > endpoint.maxBodyBytes) {
    return refuse(413, "webhook_payload_too_large", "Webhook payload exceeds the registered limit.");
  }
  const picked = pickWebhookSignature(input.headers);
  const verified = await verifyHmacSha256Signature(input.rawBody, picked?.value ?? null, secret);
  if (!verified) {
    return refuse(401, "webhook_signature_invalid", "Invalid webhook signature.");
  }
  let payload: unknown;
  try {
    payload = JSON.parse(input.rawBody);
  } catch {
    return refuse(400, "webhook_payload_invalid_json", "Request body must be valid JSON.");
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return refuse(400, "webhook_payload_invalid", "Webhook body must be a JSON object.");
  }
  const body = payload as Record<string, unknown>;
  const eventType =
    typeof body.type === "string" && body.type.trim() !== ""
      ? body.type.trim()
      : input.headers.get("x-webhook-event-type")?.trim() ?? "";
  if (!eventType) {
    return refuse(400, "webhook_event_type_missing", "Webhook event type is missing.");
  }
  if (!endpoint.eventTypes.includes(eventType)) {
    return refuse(
      422,
      "webhook_event_type_unregistered",
      `Webhook event type "${eventType}" is not registered for endpoint "${endpoint.id}".`,
    );
  }
  const nowMs = deps.nowMs ? deps.nowMs() : Date.now();
  const eventMs = timestampMs(body.timestamp ?? input.headers.get("x-webhook-timestamp"));
  if (eventMs === null || Math.abs(nowMs - eventMs) > endpoint.timestampWindowMs) {
    return refuse(401, "webhook_timestamp_invalid", "Webhook timestamp is missing, invalid, or expired.");
  }
  const recorder = await deps.recorder;
  if (!recorder) {
    return refuse(503, "webhook_record_unavailable", "Webhook receipt recording is not available.");
  }
  if (!deps.producer) {
    return refuse(503, "webhook_queue_not_configured", "Webhook delivery queue is not configured.");
  }
  const payloadHash = await sha256Hex(input.rawBody);
  const eventId = providerEventId(body, input.headers);
  const nonceSource = eventId
    ? `managed-webhook|${endpoint.id}|${eventType}|${eventId}`
    : `managed-webhook|${endpoint.id}|${picked?.value ?? ""}|${input.rawBody}`;
  const receiptId = `wh-${(await sha256Hex(nonceSource)).slice(0, 32)}`;
  if (await deps.replayStore.claim(receiptId, `managed-webhook:${endpoint.id}`, endpoint.replayTtlMs)) {
    return refuse(409, "webhook_replay_detected", "Duplicate webhook event rejected (replay protection).", receiptId);
  }
  const receivedAt = new Date(nowMs).toISOString();
  const delivery: WebhookDelivery = {
    receiptId,
    endpointId: endpoint.id,
    eventType,
    origin: "webhook",
    targetKind: endpoint.target.kind,
    payloadHash,
    receivedAt,
  };
  try {
    await recorder.recordReceipt({ ...delivery, payload });
  } catch {
    return refuse(503, "webhook_record_failed", "Webhook receipt could not be recorded.", receiptId);
  }
  try {
    await deps.producer.send(buildWebhookEnvelope(delivery));
  } catch {
    try {
      await recorder.recordOutcome({
        receiptId,
        endpointId: endpoint.id,
        eventType,
        outcome: "queue_send_failed",
        at: new Date(nowMs).toISOString(),
      });
    } catch {
      // The send failure is the refusal; a failed outcome record
      // does not replace it with a second, less true refusal.
    }
    return refuse(503, "webhook_queue_send_failed", "Webhook event could not be queued for delivery.", receiptId);
  }
  try {
    await recorder.recordOutcome({
      receiptId,
      endpointId: endpoint.id,
      eventType,
      outcome: "queued",
      at: new Date(nowMs).toISOString(),
    });
  } catch {
    return refuse(503, "webhook_outcome_record_failed", "Webhook delivery outcome could not be recorded.", receiptId);
  }
  return { ok: true, status: 202, receiptId, eventType, outcome: "queued" };
}

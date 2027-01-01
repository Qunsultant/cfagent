/**
 * Issue #7156 — managed webhook ingress, SupraQue delivery, DLQ/replay.
 *
 * Pins:
 *  - the endpoint registry is data, validated by name;
 *  - ingress verifies before parsing, refuses by name, records the
 *    receipt, and queues a claim-check envelope (never the payload);
 *  - replayed deliveries refuse; queue failures record their outcome;
 *  - the queue consumer routes deliveries, dead-letters unrouted
 *    ones with their envelope for replay, and retries real failures;
 *  - a job-pipeline-events dead letter replays to its source queue.
 */
import {
  readWebhookEndpoints,
  resolveWebhookEndpoint,
  validateWebhookEndpointRegistry,
  type WebhookEndpointConfig,
  buildWebhookEnvelope,
  type WebhookDelivery,
} from "@supra/pub";
import { handleManagedWebhookRequest } from "@supra/pub/edge";
import { describe, expect, it, vi } from "vitest";
import { InMemoryDeadLetterStoreAdapter } from "../src/data/inMemoryDeadLetterStoreAdapter";
import { createJobPipelineEventsHandler } from "@supra/que/consumers";
import type { MessageEnvelope, MessageProducer } from "@supra/que";
import { MemoryReplayStore } from "@supra/sec/throttle/webhookReplay";
import { handleDlqRoutes } from "../src/server/routes/handlers/dlq";
import {
  handleManagedWebhookIngress,
  type WebhookIngressDeps,
  type WebhookOutcome,
  type WebhookReceipt,
} from "../src/supra/supravia/webhookIngress";

const SECRET = "test-managed-webhook-secret";
const NOW = Date.parse("2026-12-06T15:00:00.000Z");

const ENDPOINT: WebhookEndpointConfig = {
  id: "platform-events",
  label: "Platform events",
  secretEnv: "INBOUND_MANAGED_WEBHOOK_SECRET",
  eventTypes: ["platform.test"],
  target: { kind: "stage-event" },
  maxBodyBytes: 65536,
  timestampWindowMs: 300000,
  replayTtlMs: 86400000,
  throttle: { maxRequests: 30, windowMs: 60000 },
};

async function sign(rawBody: string, secret = SECRET): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const digest = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(rawBody));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function body(over: Record<string, unknown> = {}): string {
  return JSON.stringify({
    type: "platform.test",
    timestamp: new Date(NOW).toISOString(),
    eventId: "evt-1",
    detail: "hello",
    ...over,
  });
}

async function headersFor(rawBody: string, secret = SECRET): Promise<Headers> {
  return new Headers({ "x-signature-256": await sign(rawBody, secret) });
}

function recorder() {
  const receipts: WebhookReceipt[] = [];
  const outcomes: WebhookOutcome[] = [];
  return {
    receipts,
    outcomes,
    recordReceipt: async (receipt: WebhookReceipt) => {
      receipts.push(receipt);
    },
    recordOutcome: async (outcome: WebhookOutcome) => {
      outcomes.push(outcome);
    },
  };
}

function producer(sent: MessageEnvelope[] = []): MessageProducer {
  return {
    send: async (envelope) => {
      sent.push(envelope);
    },
    sendBatch: async (envelopes) => {
      sent.push(...envelopes);
    },
  };
}

function deps(over: Partial<WebhookIngressDeps> = {}): WebhookIngressDeps {
  return {
    resolveEndpoint: (id) => (id === ENDPOINT.id ? ENDPOINT : null),
    resolveSecret: () => SECRET,
    replayStore: new MemoryReplayStore(),
    producer: producer(),
    recorder: recorder(),
    nowMs: () => NOW,
    ...over,
  };
}

describe("webhook endpoint registry (#7156)", () => {
  it("the file registry registers the platform endpoint", () => {
    expect(readWebhookEndpoints().map((e) => e.id)).toContain("platform-events");
    expect(resolveWebhookEndpoint("platform-events")?.secretEnv).toBe(
      "INBOUND_MANAGED_WEBHOOK_SECRET",
    );
    expect(resolveWebhookEndpoint("nope")).toBeNull();
  });

  it("validation refuses duplicates, unknown targets, and short replay TTLs by name", () => {
    const base = { version: 1, endpoints: [ENDPOINT] };
    expect(() =>
      validateWebhookEndpointRegistry({
        version: 1,
        endpoints: [ENDPOINT, ENDPOINT],
      }),
    ).toThrow(/duplicates endpoint id/);
    expect(() =>
      validateWebhookEndpointRegistry({
        version: 1,
        endpoints: [{ ...ENDPOINT, target: { kind: "elsewhere" } }],
      }),
    ).toThrow(/target\.kind/);
    expect(() =>
      validateWebhookEndpointRegistry({
        version: 1,
        endpoints: [{ ...ENDPOINT, replayTtlMs: 1 }],
      }),
    ).toThrow(/replayTtlMs/);
    expect(validateWebhookEndpointRegistry(base).endpoints).toHaveLength(1);
  });
});

describe("managed webhook ingress (#7156)", () => {
  it("a verified event records its receipt and queues a claim-check envelope", async () => {
    const sent: MessageEnvelope[] = [];
    const rec = recorder();
    const rawBody = body();
    const result = await handleManagedWebhookIngress(
      { endpointId: ENDPOINT.id, headers: await headersFor(rawBody), rawBody },
      deps({ producer: producer(sent), recorder: rec }),
    );
    expect(result).toMatchObject({
      ok: true,
      status: 202,
      eventType: "platform.test",
      outcome: "queued",
    });
    expect(rec.receipts).toHaveLength(1);
    expect(rec.receipts[0].payload).toMatchObject({ detail: "hello" });
    expect(rec.outcomes.map((o) => o.outcome)).toEqual(["queued"]);
    expect(sent).toHaveLength(1);
    expect(sent[0].type).toBe("webhook.received");
    expect(sent[0].data).toMatchObject({
      endpointId: "platform-events",
      eventType: "platform.test",
      targetKind: "stage-event",
    });
    expect(JSON.stringify(sent[0].data)).not.toContain("hello");
  });

  it("refuses by name: unknown endpoint, missing secret, bad signature, unregistered type, stale timestamp", async () => {
    const rawBody = body();
    const headers = await headersFor(rawBody);
    await expect(
      handleManagedWebhookIngress({ endpointId: "nope", headers, rawBody }, deps()),
    ).resolves.toMatchObject({
      ok: false,
      status: 404,
      code: "webhook_endpoint_unknown",
    });
    await expect(
      handleManagedWebhookIngress(
        { endpointId: ENDPOINT.id, headers, rawBody },
        deps({ resolveSecret: () => undefined }),
      ),
    ).resolves.toMatchObject({
      ok: false,
      status: 503,
      code: "webhook_secret_not_configured",
    });
    await expect(
      handleManagedWebhookIngress(
        {
          endpointId: ENDPOINT.id,
          headers: await headersFor(rawBody, "wrong"),
          rawBody,
        },
        deps(),
      ),
    ).resolves.toMatchObject({
      ok: false,
      status: 401,
      code: "webhook_signature_invalid",
    });
    const other = body({ type: "other.event" });
    await expect(
      handleManagedWebhookIngress(
        {
          endpointId: ENDPOINT.id,
          headers: await headersFor(other),
          rawBody: other,
        },
        deps(),
      ),
    ).resolves.toMatchObject({
      ok: false,
      status: 422,
      code: "webhook_event_type_unregistered",
    });
    const stale = body({ timestamp: new Date(NOW - 3_600_000).toISOString() });
    await expect(
      handleManagedWebhookIngress(
        {
          endpointId: ENDPOINT.id,
          headers: await headersFor(stale),
          rawBody: stale,
        },
        deps(),
      ),
    ).resolves.toMatchObject({
      ok: false,
      status: 401,
      code: "webhook_timestamp_invalid",
    });
  });

  it("a replayed delivery refuses and queues nothing twice", async () => {
    const sent: MessageEnvelope[] = [];
    const shared = deps({ producer: producer(sent) });
    const rawBody = body();
    const headers = await headersFor(rawBody);
    const first = await handleManagedWebhookIngress(
      { endpointId: ENDPOINT.id, headers, rawBody },
      shared,
    );
    const second = await handleManagedWebhookIngress(
      { endpointId: ENDPOINT.id, headers, rawBody },
      shared,
    );
    expect(first.ok).toBe(true);
    expect(second).toMatchObject({
      ok: false,
      status: 409,
      code: "webhook_replay_detected",
    });
    expect(sent).toHaveLength(1);
  });

  it("missing record/queue ports refuse by name; a send failure records its outcome", async () => {
    const rawBody = body();
    const headers = await headersFor(rawBody);
    await expect(
      handleManagedWebhookIngress(
        { endpointId: ENDPOINT.id, headers, rawBody },
        deps({ recorder: null }),
      ),
    ).resolves.toMatchObject({ ok: false, code: "webhook_record_unavailable" });
    await expect(
      handleManagedWebhookIngress(
        { endpointId: ENDPOINT.id, headers, rawBody },
        deps({ producer: null }),
      ),
    ).resolves.toMatchObject({
      ok: false,
      code: "webhook_queue_not_configured",
    });
    const rec = recorder();
    const failing: MessageProducer = {
      send: async () => {
        throw new Error("queue down");
      },
      sendBatch: async () => {
        throw new Error("queue down");
      },
    };
    await expect(
      handleManagedWebhookIngress(
        { endpointId: ENDPOINT.id, headers, rawBody },
        deps({ producer: failing, recorder: rec }),
      ),
    ).resolves.toMatchObject({ ok: false, code: "webhook_queue_send_failed" });
    expect(rec.outcomes.map((o) => o.outcome)).toEqual(["queue_send_failed"]);
  });

  it("the route renders the coded result", async () => {
    const rawBody = body();
    const request = new Request("https://worker.test/api/webhooks/platform-events", {
      method: "POST",
      headers: await headersFor(rawBody),
      body: rawBody,
    });
    const res = await handleManagedWebhookRequest(request, {} as never, ENDPOINT.id, () => null, {
      resolveEndpoint: (id) => (id === ENDPOINT.id ? ENDPOINT : null),
      resolveSecret: () => SECRET,
      replayStore: new MemoryReplayStore(),
      producer: producer(),
      recorder: recorder(),
      nowMs: () => NOW,
    });
    expect(res.status).toBe(202);
    expect(await res.json()).toMatchObject({
      eventType: "platform.test",
      outcome: "queued",
    });
  });
});

const DELIVERY: WebhookDelivery = {
  receiptId: "wh-test",
  endpointId: "platform-events",
  eventType: "platform.test",
  origin: "webhook",
  targetKind: "stage-event",
  payloadHash: "abc",
  receivedAt: new Date(NOW).toISOString(),
};

describe("webhook queue delivery (#7156)", () => {
  it("routes a delivery to its registered consumer", async () => {
    const routed: WebhookDelivery[] = [];
    const handler = createJobPipelineEventsHandler({
      routeCompletion: async () => {},
      routeWebhookEvent: async (delivery) => {
        routed.push(delivery);
      },
    });
    await expect(handler(buildWebhookEnvelope(DELIVERY))).resolves.toBe("processed");
    expect(routed).toEqual([DELIVERY]);
  });

  it("dead-letters an unrouted delivery with its envelope for replay", async () => {
    const persisted: Array<{
      reason: string;
      envelope: MessageEnvelope | null;
    }> = [];
    const handler = createJobPipelineEventsHandler({
      routeCompletion: async () => {},
      persistDeadLetter: async (record, envelope) => {
        persisted.push({ reason: record.reason, envelope });
      },
    });
    await expect(handler(buildWebhookEnvelope(DELIVERY))).resolves.toBe("drop");
    expect(persisted).toHaveLength(1);
    expect(persisted[0].reason).toBe("no_handler");
    expect(persisted[0].envelope?.id).toBe("wh-test");
  });

  it("retries a real routing failure and drops a shapeless delivery", async () => {
    const retrying = createJobPipelineEventsHandler({
      routeCompletion: async () => {},
      routeWebhookEvent: async () => {
        throw new Error("consumer down");
      },
    });
    await expect(retrying(buildWebhookEnvelope(DELIVERY))).resolves.toBe("retry");
    const shapeless = createJobPipelineEventsHandler({
      routeCompletion: async () => {},
    });
    await expect(
      shapeless({ ...buildWebhookEnvelope(DELIVERY), data: { nope: true } }),
    ).resolves.toBe("drop");
  });

  it("a job-pipeline-events dead letter replays to its source queue", async () => {
    const store = new InMemoryDeadLetterStoreAdapter();
    const envelope = buildWebhookEnvelope(DELIVERY);
    const row = await store.insert({
      queue: "job-pipeline-events",
      reason: "no_handler",
      messageId: envelope.id,
      envelope: envelope as unknown as Record<string, unknown>,
      createdAtMs: NOW,
    });
    const sent: unknown[] = [];
    const res = await handleDlqRoutes(
      undefined,
      undefined,
      {
        env: {
          COMMERCIAL_STORE_OPERATORS: "op1",
          JOB_PIPELINE_EVENTS: {
            send: async (b: unknown) => {
              sent.push(b);
            },
          },
        },
        store,
        sendAlert: vi.fn(async () => {}),
      },
      new Request("https://worker.test/api/ops/dlq/replay", {
        method: "POST",
        headers: { "x-user-login": "op1" },
        body: JSON.stringify({ recordId: row.id }),
      }),
      new URL("https://worker.test/api/ops/dlq/replay"),
      "/api/ops/dlq/replay",
      "session-1",
    );
    expect(res!.status).toBe(200);
    expect(sent).toEqual([envelope]);
  });
});

/**
 * Issue #7156 — managed webhook ingress core, behind the
 * registry operation `pub_managed_webhook_ingress` (#7884).
 * The external callback URL POST /api/webhooks/:endpointId
 * must stay (HMAC-signed external contract), so the thin
 * ingress adapter in ./webhookDoors.ts delegates to the
 * registry operation handler, which calls this envelope core
 * — no separate schema or dispatch logic at the edge.
 *
 * The route is a thin SupraVia door over the ingress core
 * (src/supra/supravia/webhookIngress.ts): it resolves the registered
 * endpoint for throttling, supplies the production ports (SupraQue
 * producer, SupraRec recorder over the D1 event log, replay store),
 * and renders the core's coded result. Verification, routing, and
 * refusal semantics live in the core, once.
 */
import {
  resolveWebhookEndpoint,
  resolveWebhookEndpointSecret,
  type WebhookEndpointConfig,
} from "../core/config";
import { auditEventPort } from "../../../data/createAuditEventPorts";
import { createJobPipelineMessaging } from "../../../messaging/createJobPipelineMessaging";
import type { ReplayStore } from "@supra/sec/throttle/webhookReplay";
import { createD1ReplayStore } from "../adapters/d1ReplayStore";
import {
  handleManagedWebhookIngress,
  type WebhookReceiptRecorder,
} from "../../supravia/webhookIngress";
import type { Env } from "../../../types";

/** The one explicit route family for managed webhook ingress. */
export const MANAGED_WEBHOOK_ROUTE_PREFIX = "/api/webhooks/";

export interface ManagedWebhookHandlerDeps {
  resolveEndpoint?: (id: string) => WebhookEndpointConfig | null;
  resolveSecret?: (endpoint: WebhookEndpointConfig, env: Env) => string | undefined;
  replayStore?: ReplayStore;
  producer?: Parameters<typeof handleManagedWebhookIngress>[1]["producer"];
  recorder?: Parameters<typeof handleManagedWebhookIngress>[1]["recorder"];
  nowMs?: () => number;
}

/** The SupraRec recorder over the D1 event log (`mas_events`, #6102). */
async function recorderFromEnv(env: Env): Promise<WebhookReceiptRecorder | null> {
  const port = await auditEventPort(env);
  if (!port) return null;
  return {
    recordReceipt: async (receipt) => {
      await port.create({
        id: receipt.receiptId,
        sessionId: receipt.endpointId,
        type: "webhook.received",
        agent: "webhook",
        payload: { ...receipt },
        createdAt: receipt.receivedAt,
        correlationId: receipt.receiptId,
      });
    },
    recordOutcome: async (outcome) => {
      await port.create({
        id: `${outcome.receiptId}:outcome:${outcome.outcome}`,
        sessionId: outcome.endpointId,
        type: "webhook.outcome",
        agent: "webhook",
        payload: { ...outcome },
        createdAt: outcome.at,
        correlationId: outcome.receiptId,
      });
    },
  };
}

/** Envelope result: HTTP status + JSON body fields. */
export interface ManagedWebhookEnvelopeResult {
  status: number;
  receiptId?: string;
  eventType?: string;
  outcome?: string;
  error?: string;
  code?: string;
}

/**
 * The one managed-webhook ingress core. The registry operation
 * handler (./webhookOps.ts) and the thin external ingress
 * adapter both reach exactly this code; throttle is supplied
 * by the edge surface when it has one.
 */
export async function handleManagedWebhookEnvelope(
  env: Env,
  input: { endpointId: string; headers: Headers; rawBody: string },
  throttle?:
    | ((route: string, maxRequests: number, windowMs: number) => Response | null)
    | undefined,
  deps: ManagedWebhookHandlerDeps = {},
): Promise<ManagedWebhookEnvelopeResult> {
  const resolveEndpoint = deps.resolveEndpoint ?? resolveWebhookEndpoint;
  const endpoint = resolveEndpoint(input.endpointId);
  if (endpoint && throttle) {
    const limited = throttle(
      `managed_webhook:${endpoint.id}`,
      endpoint.throttle.maxRequests,
      endpoint.throttle.windowMs,
    );
    if (limited) {
      return { status: limited.status, error: await limited.text(), code: "throttled" };
    }
  }
  const messaging = createJobPipelineMessaging(env);
  const result = await handleManagedWebhookIngress(
    { endpointId: input.endpointId, headers: input.headers, rawBody: input.rawBody },
    {
      resolveEndpoint,
      resolveSecret: deps.resolveSecret
        ? (candidate) => deps.resolveSecret!(candidate, env)
        : (candidate) =>
            resolveWebhookEndpointSecret(candidate, env as unknown as Record<string, unknown>),
      replayStore: deps.replayStore ?? createD1ReplayStore(env),
      producer: deps.producer ?? messaging.ports?.producer ?? null,
      recorder: deps.recorder ?? recorderFromEnv(env),
      nowMs: deps.nowMs,
    },
  );
  if (result.ok) {
    return {
      status: result.status,
      receiptId: result.receiptId,
      eventType: result.eventType,
      outcome: result.outcome,
    };
  }
  return {
    status: result.status,
    error: result.error,
    code: result.code,
    ...(result.receiptId ? { receiptId: result.receiptId } : {}),
  };
}

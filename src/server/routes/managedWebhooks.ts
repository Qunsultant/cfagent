/**
 * Issue #7156 — the Worker-edge route for managed webhooks:
 * POST /api/webhooks/:endpointId.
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
} from "../../config/webhookEndpoints";
import { auditEventPort } from "../../data/createAuditEventPorts";
import { createJobPipelineMessaging } from "../../messaging/createJobPipelineMessaging";
import { sharedMemoryReplayStore, type ReplayStore } from "../../security/webhookReplay";
import {
  handleManagedWebhookIngress,
  type WebhookReceiptRecorder,
} from "../../supra/supravia/webhookIngress";
import type { Env } from "../../types";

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

export async function handleManagedWebhookRequest(
  request: Request,
  env: Env,
  endpointId: string,
  throttle: (route: string, maxRequests: number, windowMs: number) => Response | null,
  deps: ManagedWebhookHandlerDeps = {},
): Promise<Response> {
  const resolveEndpoint = deps.resolveEndpoint ?? resolveWebhookEndpoint;
  const endpoint = resolveEndpoint(endpointId);
  if (endpoint) {
    const limited = throttle(
      `managed_webhook:${endpoint.id}`,
      endpoint.throttle.maxRequests,
      endpoint.throttle.windowMs,
    );
    if (limited) return limited;
  }
  const messaging = createJobPipelineMessaging(env);
  const result = await handleManagedWebhookIngress(
    { endpointId, headers: request.headers, rawBody: await request.text() },
    {
      resolveEndpoint,
      resolveSecret: deps.resolveSecret
        ? (candidate) => deps.resolveSecret!(candidate, env)
        : (candidate) =>
            resolveWebhookEndpointSecret(candidate, env as unknown as Record<string, unknown>),
      replayStore: deps.replayStore ?? sharedMemoryReplayStore(),
      producer: deps.producer ?? messaging.ports?.producer ?? null,
      recorder: deps.recorder ?? recorderFromEnv(env),
      nowMs: deps.nowMs,
    },
  );
  if (result.ok) {
    return Response.json(
      { receiptId: result.receiptId, eventType: result.eventType, outcome: result.outcome },
      { status: result.status },
    );
  }
  return Response.json(
    {
      error: result.error,
      code: result.code,
      ...(result.receiptId ? { receiptId: result.receiptId } : {}),
    },
    { status: result.status },
  );
}

/**
 * Worker dispatch branch for managed webhooks. Returns null when the
 * path does not match, so handleFetch falls through exactly as the
 * other route families do. The route condition is written literally
 * so the route-inventory pin reconstructs it.
 */
export async function handleManagedWebhookRoutes(
  request: Request,
  env: Env,
  _url: URL,
  path: string,
  throttle: (route: string, maxRequests: number, windowMs: number) => Response | null,
): Promise<Response | null> {
    if (path.startsWith("/api/webhooks/") && request.method === "POST") {
      const endpointId = path.slice(MANAGED_WEBHOOK_ROUTE_PREFIX.length);
      if (!endpointId || endpointId.includes("/")) return null;
      return handleManagedWebhookRequest(request, env, endpointId, throttle);
    }
  return null;
}

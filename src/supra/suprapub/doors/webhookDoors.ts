/**
 * SupraPub webhook edge barrel (@supra/pub/edge, #7884): the
 * thin ingress adapter for the external HMAC callback URLs
 * that must stay —
 *   POST /api/webhooks/:endpointId
 *   POST /api/schedules/webhook/followup
 * The adapter only matches the path, captures the raw body +
 * headers, and delegates to the registry operation handler
 * (`mcp_pub_managed_webhook_ingress` /
 * `mcp_pub_schedule_webhook_followup` in ./operations.ts). No
 * separate schema or dispatch logic lives at the edge;
 * verification, replay protection, and routing are the
 * operation handlers' envelope cores, reached identically
 * from REST, MCP, and this adapter.
 */
import type { Env } from "../../../types";
import { MANAGED_WEBHOOK_ROUTE_PREFIX, type ManagedWebhookHandlerDeps } from "./managedWebhooks";
import { SCHEDULE_WEBHOOK_ROUTE, type ScheduleWebhookHandlerDeps } from "./scheduleWebhook";
import { SUPRAPUB_DOOR_OPERATIONS } from "./operations";
import { SupraPubDoorError } from "./doorError";

export {
  MANAGED_WEBHOOK_ROUTE_PREFIX,
  type ManagedWebhookEnvelopeResult,
  type ManagedWebhookHandlerDeps,
} from "./managedWebhooks";
export {
  SCHEDULE_WEBHOOK_EDGE_MARKER,
  SCHEDULE_WEBHOOK_ROUTE,
  type ScheduleWebhookEnvelopeResult,
  type ScheduleWebhookHandlerDeps,
} from "./scheduleWebhook";

type Throttle = (route: string, maxRequests: number, windowMs: number) => Response | null;

function operationHandler(name: string) {
  const op = SUPRAPUB_DOOR_OPERATIONS.find((o) => o.name === name);
  if (!op)
    throw new SupraPubDoorError(
      500,
      "operation_not_registered",
      `SupraPub operation ${name} is not registered.`,
    );
  return op;
}

function headersRecord(request: Request): Record<string, string> {
  return Object.fromEntries(request.headers.entries());
}

/**
 * Managed webhook ingress: delegate the external callback to
 * the registry operation handler and render its envelope.
 * `deps` is the test-injection seam, carried through the door
 * context — production passes none.
 */
export async function handleManagedWebhookRequest(
  request: Request,
  env: Env,
  endpointId: string,
  throttle: Throttle,
  deps: ManagedWebhookHandlerDeps = {},
): Promise<Response> {
  const op = operationHandler("mcp_pub_managed_webhook_ingress");
  const input = op.inputSchema.parse({
    endpointId,
    rawBody: await request.text(),
    headers: headersRecord(request),
  });
  const output = op.outputSchema.parse(
    await op.handler(env, input, null, { throttle, webhookDeps: deps }),
  ) as {
    status: number;
    receiptId?: string;
    eventType?: string;
    outcome?: string;
    error?: string;
    code?: string;
  };
  const { status, ...body } = output;
  return Response.json(body, { status });
}

/**
 * Schedule webhook ingress: delegate the external callback to
 * the registry operation handler and render its envelope.
 */
export async function handleScheduleWebhookRequest(
  request: Request,
  env: Env,
  throttle: Throttle,
  deps: ScheduleWebhookHandlerDeps = {},
): Promise<Response> {
  const op = operationHandler("mcp_pub_schedule_webhook_followup");
  const input = op.inputSchema.parse({
    rawBody: await request.text(),
    headers: headersRecord(request),
  });
  const output = op.outputSchema.parse(
    await op.handler(env, input, null, { throttle, webhookDeps: deps }),
  ) as { status: number; body: unknown };
  if (typeof output.body === "string") {
    return new Response(output.body, { status: output.status });
  }
  return Response.json(output.body, { status: output.status });
}

/**
 * Worker dispatch branch for managed webhooks. Returns null
 * when the path does not match. The route condition is
 * written literally so the route-inventory pin reconstructs
 * it.
 */
export async function handleManagedWebhookRoutes(
  request: Request,
  env: Env,
  _url: URL,
  path: string,
  throttle: Throttle,
): Promise<Response | null> {
  if (path.startsWith("/api/webhooks/") && request.method === "POST") {
    const endpointId = path.slice(MANAGED_WEBHOOK_ROUTE_PREFIX.length);
    if (!endpointId || endpointId.includes("/")) return null;
    return handleManagedWebhookRequest(request, env, endpointId, throttle);
  }
  return null;
}

/** Worker dispatch branch for the schedule webhook. */
export async function handleScheduleWebhookRoutes(
  request: Request,
  env: Env,
  _url: URL,
  path: string,
  throttle: Throttle,
): Promise<Response | null> {
  if (path === SCHEDULE_WEBHOOK_ROUTE && request.method === "POST") {
    return handleScheduleWebhookRequest(request, env, throttle);
  }
  return null;
}

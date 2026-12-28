/**
 * Issue #3311 — webhook-triggered scheduling ingress core,
 * behind the registry operation
 * `mcp_pub_schedule_webhook_followup` (#7884). The external
 * callback URL POST /api/schedules/webhook/followup must
 * stay (HMAC-signed external contract), so the thin ingress
 * adapter in ./webhookDoors.ts delegates to the registry
 * operation handler, which calls this envelope core — no
 * separate schema or dispatch logic at the edge.
 *
 * A workflow step calls this route; ScheduledAgent's follow-up is
 * minted on the async-job chain by the OrchestratorAgent DO route
 * (src/supra/supratik/doors/schedulesHandler.ts) through the one submitAsyncJob
 * minter. This module is the single-owner edge handler, following
 * the NLQ webhook precedent (src/server/routes/messaging.ts,
 * handleNlqWebhookRequest) exactly:
 *
 *  1. Per-source-IP throttle, before touching the body.
 *  2. 503 when INBOUND_SCHEDULE_WEBHOOK_SECRET is not configured
 *     (fail-closed, #140: an unconfigured verifier never verifies).
 *  3. 128 KB body cap (413).
 *  4. HMAC-SHA256 over the raw body (any known carrier spelling via
 *     pickWebhookSignature); missing/invalid → 401.
 *  5. Zod shape validation (400).
 *  6. 5-minute timestamp window (401, same message as the NLQ route).
 *  7. Nonce replay claim, 24h TTL (409 on a replayed delivery).
 *  8. Forward a REBUILT request to the asserted owner's
 *     OrchestratorAgent instance — validated body only, with
 *     x-user-login stamped from the verified body and the
 *     x-schedule-webhook edge marker. No signature or secret header
 *     ever reaches the DO, and the DO route refuses calls without
 *     the marker. The DO's response is returned as-is (its non-OK
 *     responses included — the NLQ precedent).
 *
 * Trust model (recorded for review): the HMAC secret is
 * platform-held — our own workflows and operator-configured callers.
 * The signed body asserts userLogin, the run-as owner (#2331); the
 * edge stamps it, never a caller header, and the DO route
 * PDP-authorizes that principal for task:create (#3122).
 */
import type { Env } from "../../../types";
import { verifyHmacSha256Signature } from "@supra/sec/throttle/webhookSecurity";
import { pickWebhookSignature } from "../../../api/ingress";
import { scheduleWebhookFollowupBodySchema } from "../../../api/ingressSchemas";
import { deriveScheduleWebhookNonce } from "@supra/sec/throttle/webhookReplay";
import { createD1ReplayStore } from "../adapters/d1ReplayStore";
import { handleSchedulesRoutes } from "@supra/tik";
import { createWorkerAuditFn } from "../../../server/routes/workerApiDispatch";

/** The one canonical spelling for the schedule webhook (no legacy aliases). */
export const SCHEDULE_WEBHOOK_ROUTE = "/api/schedules/webhook/followup";

/** Edge marker the DO route requires: a call that did not pass this handler is refused. */
export const SCHEDULE_WEBHOOK_EDGE_MARKER = "1";

export interface ScheduleWebhookHandlerDeps {
  /** Injectable dispatch for tests; defaults to the real actor gateway. */
  dispatch?: (userLogin: string, request: Request) => Promise<Response>;
  /** Injectable replay store for tests; defaults to the D1 claim store (fail-closed). */
  replayStore?: { claim(nonce: string, source: string, ttlMs?: number): Promise<boolean> };
  /** Injectable clock for tests; defaults to Date.now. */
  nowMs?: () => number;
}

/** Envelope result: HTTP status + response body (JSON value or text). */
export interface ScheduleWebhookEnvelopeResult {
  status: number;
  body: unknown;
}

function envelope(status: number, body: unknown): ScheduleWebhookEnvelopeResult {
  return { status, body };
}

/**
 * The one schedule-webhook ingress core. The registry
 * operation handler (./webhookOps.ts) and the thin external
 * ingress adapter both reach exactly this code; throttle is
 * supplied by the edge surface when it has one.
 */
export async function handleScheduleWebhookEnvelope(
  env: Env,
  input: { headers: Headers; rawBody: string },
  throttle?:
    ((route: string, maxRequests: number, windowMs: number) => Response | null) | undefined,
  deps: ScheduleWebhookHandlerDeps = {},
): Promise<ScheduleWebhookEnvelopeResult> {
  if (throttle) {
    const limited = throttle("schedule_webhook", 30, 60_000);
    if (limited) return envelope(limited.status, await limited.text());
  }
  if (!env.INBOUND_SCHEDULE_WEBHOOK_SECRET) {
    return envelope(503, {
      error: "INBOUND_SCHEDULE_WEBHOOK_SECRET is not configured.",
    });
  }
  const rawBody = input.rawBody;
  if (rawBody.length > 128_000) {
    return envelope(413, { error: "Webhook payload exceeds 128 KB." });
  }
  const pickedSignature = pickWebhookSignature(input.headers);
  const isValid = await verifyHmacSha256Signature(
    rawBody,
    pickedSignature?.value ?? null,
    env.INBOUND_SCHEDULE_WEBHOOK_SECRET,
  );
  if (!isValid) {
    return envelope(401, { error: "Invalid schedule webhook signature." });
  }
  let body: unknown;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return envelope(400, { error: "Request body must be valid JSON." });
  }
  const shaped = scheduleWebhookFollowupBodySchema.safeParse(body);
  if (!shaped.success) {
    const field = shaped.error.issues[0]?.path[0];
    if (field === "timestamp") {
      return envelope(401, { error: "Webhook timestamp is missing, invalid, or expired." });
    }
    if (field === "userLogin") {
      return envelope(400, { error: "userLogin must be a login-shaped string." });
    }
    if (field === "capability") {
      return envelope(400, {
        error: "capability must be followup.report, followup.deliver, or followup.notify.",
      });
    }
    return envelope(400, { error: "Webhook body is invalid." });
  }
  const validBody = shaped.data;
  const nowMs = deps.nowMs ? deps.nowMs() : Date.now();
  if (
    typeof validBody.timestamp !== "string" ||
    !Number.isFinite(Date.parse(validBody.timestamp)) ||
    Math.abs(nowMs - Date.parse(validBody.timestamp)) > 5 * 60 * 1000
  ) {
    return envelope(401, { error: "Webhook timestamp is missing, invalid, or expired." });
  }
  const nonce = await deriveScheduleWebhookNonce(pickedSignature?.value ?? null, rawBody);
  const replayStore = deps.replayStore ?? createD1ReplayStore(env);
  if (await replayStore.claim(nonce, "schedule-webhook")) {
    return envelope(409, {
      error: "Duplicate schedule webhook event rejected (replay protection).",
    });
  }
  const userLogin = validBody.userLogin;
  const target = new URL("/schedules/webhook/followup", "https://agent.internal");
  const forwarded = new Request(target, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-user-login": userLogin,
      "x-schedule-webhook": SCHEDULE_WEBHOOK_EDGE_MARKER,
    },
    body: JSON.stringify(validBody),
  });
  const dispatch =
    deps.dispatch ??
    (async (login: string, req: Request) =>
      (await handleSchedulesRoutes(
        undefined,
        undefined,
        { env, audit: createWorkerAuditFn(env, login) } as never,
        req,
        target,
        "/schedules/webhook/followup",
        login,
      )) ?? Response.json({ error: "Schedule webhook handler unavailable" }, { status: 500 }));
  const response = await dispatch(userLogin, forwarded);
  const text = await response.text();
  let responseBody: unknown = text;
  try {
    responseBody = JSON.parse(text);
  } catch {
    // Non-JSON dispatch body passes through as text.
  }
  return envelope(response.status, responseBody);
}

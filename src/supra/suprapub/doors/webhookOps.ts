/**
 * SupraPub webhook operations (#7884, #7579 registry
 * completion slice A): managed webhook ingress and schedule
 * webhook followup as registry operations — one strict
 * field-level Zod input + output schema each, generating REST
 * `/api/v2/pub/webhooks/*` and MCP `pub_*_webhook_*` from
 * SUPRAPUB_DOOR_OPERATIONS.
 *
 * Why a thin ingress adapter remains: the external callback
 * URLs (`POST /api/webhooks/:endpointId`,
 * `POST /api/schedules/webhook/followup`) are HMAC-signed
 * external contracts that must stay. The adapter
 * (./webhookDoors.ts) only matches the path, captures the raw
 * body + headers, and delegates to these registry operation
 * handlers — no separate schema or dispatch logic at the
 * edge. Verification, replay protection, and routing live in
 * the envelope cores (./managedWebhooks.ts,
 * ./scheduleWebhook.ts), reached identically from REST, MCP,
 * and the ingress adapter. The generated REST/MCP surfaces
 * are caller-authenticated AND still require a valid HMAC
 * signature inside the handler; the ingress adapter is
 * HMAC-authenticated, as before.
 */
import { z } from "zod";
import type { SupraPubDoorContext } from "./doorError";
import type {
  ManagedWebhookEnvelopeResult,
  ManagedWebhookHandlerDeps,
} from "./managedWebhooks";
import type {
  ScheduleWebhookEnvelopeResult,
  ScheduleWebhookHandlerDeps,
} from "./scheduleWebhook";

const HeadersSchema = z.record(z.string(), z.string());

export const SupraPubManagedWebhookInputSchema = z
  .object({
    endpointId: z.string().min(1),
    rawBody: z.string(),
    headers: HeadersSchema,
  })
  .strict();

export const SupraPubManagedWebhookOutputSchema = z
  .object({
    status: z.number().int(),
    receiptId: z.string().optional(),
    eventType: z.string().optional(),
    outcome: z.string().optional(),
    error: z.string().optional(),
    code: z.string().optional(),
  })
  .strict();

export const SupraPubScheduleWebhookInputSchema = z
  .object({
    rawBody: z.string(),
    headers: HeadersSchema,
  })
  .strict();

export const SupraPubScheduleWebhookOutputSchema = z
  .object({
    status: z.number().int(),
    body: z.unknown(),
  })
  .strict();

type ManagedInput = z.infer<typeof SupraPubManagedWebhookInputSchema>;
type ScheduleInput = z.infer<typeof SupraPubScheduleWebhookInputSchema>;

export async function supraPubManagedWebhookIngress(
  env: unknown,
  input: ManagedInput,
  _caller?: unknown,
  context?: SupraPubDoorContext,
): Promise<ManagedWebhookEnvelopeResult> {
  const { handleManagedWebhookEnvelope } = await import(
    "./managedWebhooks"
  );
  return handleManagedWebhookEnvelope(
    env as never,
    {
      endpointId: input.endpointId,
      headers: new Headers(input.headers),
      rawBody: input.rawBody,
    },
    context?.throttle,
    (context?.webhookDeps as ManagedWebhookHandlerDeps | undefined) ?? {},
  );
}

export async function supraPubScheduleWebhookFollowup(
  env: unknown,
  input: ScheduleInput,
  _caller?: unknown,
  context?: SupraPubDoorContext,
): Promise<ScheduleWebhookEnvelopeResult> {
  const { handleScheduleWebhookEnvelope } = await import(
    "./scheduleWebhook"
  );
  return handleScheduleWebhookEnvelope(
    env as never,
    { headers: new Headers(input.headers), rawBody: input.rawBody },
    context?.throttle,
    (context?.webhookDeps as ScheduleWebhookHandlerDeps | undefined) ?? {},
  );
}

/**
 * SupraPub send door operation (#7858, #7579 slice 6): the one
 * real delivery operation behind REST `POST /api/v2/pub/send`
 * and MCP `pub_send`, generated from the operations registry
 * (./operations.ts) — one strict field-level Zod input schema
 * and one strict output schema for both surfaces. Short
 * capability slug standard (owner ruling 2026-12-12).
 *
 * Authorization: an authenticated caller is required on both
 * surfaces (REST 401s before the handler; the MCP server is
 * built per authenticated request). The caller identity is
 * threaded into the handler as defense in depth — no caller,
 * no send. Slack additionally passes through the tenant
 * channel gate inside the gated delivery
 * (adapters/gatedSlackDelivery.ts) keyed by the caller's
 * verified login: a tenant with Slack disabled is refused
 * there, never sent around. Email recipients are validated by
 * SupraSec `validateEmailRecipient` (format + the
 * EMAIL_TO_ALLOWED_DOMAINS allowlist when configured). No
 * secret value ever appears in the output.
 *
 * Real sends only, through the one delivery contract:
 * `deliverOnce(createSupraPubSuppressor(env), …)` claims
 * (deliveryKey, channel, destination) in the D1 claim store
 * before sending, so a repeated deliveryKey returns
 * `already_delivered` without re-sending; AGENT_DB unbound
 * fails closed (`failed`, nothing sent, #7165).
 *
 * Channels:
 *  - slack: gated Slack transport, destination = channel.
 *  - email: Cloudflare EMAIL transport, destination =
 *    recipient; unconfigured binding => `not_configured`.
 *  - webhook: `not_configured` — an arbitrary caller-supplied
 *    URL is never dispatched through this generic door;
 *    webhook delivery stays on the registered-endpoint paths.
 *  - social: `not_configured` — publishing is approval-gated
 *    (draft -> approval -> publish pipeline), never a direct
 *    generic send.
 * Webhook/social refusals are explicit results, never faked
 * deliveries.
 *
 * Operator defaults (no new settings family): when
 * `destination` is absent, the default resolves from the
 * existing SupraSet `pipeline` family for the caller's scope
 * (`pipeline.delivery.slackChannel` /
 * `pipeline.delivery.emailTo` — the settings > env precedent
 * of supraset/core/pipelinePolicy.ts). AGENT_DB absent or a
 * settings read failure means no default: Slack then falls
 * back to the gated delivery's env channel resolution, email
 * returns `not_configured` for want of a recipient.
 *
 * The heavy adapters (Slack/email transports, claim store,
 * SupraSet/SupraSec) load lazily inside the real dependency
 * resolution so the doors barrel stays light for catalogue /
 * OpenAPI generation and the tekhub composition, which import
 * @supra/pub/doors without the send graph.
 */
import { z } from "zod";
import { deliverOnce } from "../core/deliver";
import type { SupraPubChannel } from "../core/channels";
import type { AsyncDeliverySuppressor } from "../ports/claimStorePorts";
import type { EmailMessage } from "../ports/emailPorts";
import type { DeliveryTransportPort } from "../ports/transportPorts";

/** The one door definition; registry and catalogue derive from it. */
export const SUPRAPUB_SEND_DOOR = {
  name: "pub_send",
  path: "/api/v2/pub/send",
  description:
    "SupraPub send door: deliver one message once per deliveryKey (slack/email; webhook/social not_configured).",
} as const;

/** Bounded text: one message, never an unbounded payload. */
export const SUPRAPUB_SEND_TEXT_MAX = 10_000;

export const SupraPubSendInputSchema = z
  .object({
    channel: z.enum(["slack", "email", "webhook", "social"]),
    destination: z
      .string()
      .trim()
      .min(1)
      .max(512)
      .regex(/^[^\u0000-\u001f\u007f]+$/, "destination must not contain control characters")
      .optional(),
    subject: z
      .string()
      .trim()
      .min(1)
      .max(256)
      .regex(/^[^\u0000-\u001f\u007f]+$/, "subject must not contain control characters")
      .optional(),
    text: z.string().min(1).max(SUPRAPUB_SEND_TEXT_MAX),
    deliveryKey: z.string().trim().min(1).max(256),
  })
  .strict();

export type SupraPubSendInput = z.infer<typeof SupraPubSendInputSchema>;

export const SupraPubSendOutputSchema = z
  .object({
    ok: z.boolean(),
    status: z.enum([
      "delivered",
      "already_delivered",
      "failed",
      "not_configured",
    ]),
    channel: z.enum(["slack", "email", "webhook", "social"]),
    error: z.string().optional(),
  })
  .strict();

export type SupraPubSendOutput = z.infer<typeof SupraPubSendOutputSchema>;

/**
 * Authenticated caller identity threaded from the surface
 * (REST `c.get("caller")`, MCP `createV2McpServer` caller).
 * Only the identity fields the door authorizes on — never a
 * session or credential.
 */
export interface SupraPubDoorCaller {
  userLogin: string;
  principalKind: string;
}

/** Slack send shape the door invokes (gated delivery payload). */
export interface SupraPubSendSlackDelivery {
  text: string;
  channel?: string;
  userLogin: string;
}

/**
 * Injectable dependencies for tests; the registry handler
 * passes none and the real adapters resolve lazily. An
 * explicitly-null `emailTransport` means unconfigured.
 */
export interface SupraPubSendDeps {
  suppressor?: AsyncDeliverySuppressor;
  slackSend?: (
    delivery: SupraPubSendSlackDelivery,
  ) => Promise<{ ok: boolean; error?: string }>;
  emailTransport?: DeliveryTransportPort<EmailMessage> | null;
  resolveDefaultDestination?: (
    channel: "slack" | "email",
  ) => Promise<string | undefined>;
  validateEmailRecipient?: (
    email: string,
    allowedDomainsCsv?: string,
  ) => { ok: true } | { ok: false; reason: string };
}

const DEFAULT_EMAIL_SUBJECT = "SupraPub message";

function result(
  channel: SupraPubChannel,
  status: SupraPubSendOutput["status"],
  error?: string,
): SupraPubSendOutput {
  return {
    ok: status === "delivered" || status === "already_delivered",
    status,
    channel,
    ...(error ? { error: error.slice(0, 500) } : {}),
  };
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/**
 * Operator default destination from the existing SupraSet
 * pipeline family for the caller's scope. No AGENT_DB or a
 * read failure => no default (never a throw, never an
 * invented destination).
 */
async function supraSetDefaultDestination(
  env: unknown,
  caller: SupraPubDoorCaller,
  channel: "slack" | "email",
): Promise<string | undefined> {
  const db = (env as { AGENT_DB?: unknown } | null | undefined)?.AGENT_DB;
  if (!db) return undefined;
  try {
    const { createSupraSetSettingsStore, readSupraSetSettings } =
      await import("@supra/set");
    const read = await readSupraSetSettings(
      createSupraSetSettingsStore(db as never),
      caller.userLogin,
      "pipeline",
    );
    const key =
      channel === "slack"
        ? "pipeline.delivery.slackChannel"
        : "pipeline.delivery.emailTo";
    const value = read.settings[key]?.trim();
    return value ? value : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Deliver one message through the send door. Pure given
 * `deps`; with no deps the real transports, claim store,
 * SupraSet defaults and SupraSec recipient validation resolve
 * from `env`.
 */
export async function supraPubSend(
  env: unknown,
  input: SupraPubSendInput,
  caller: SupraPubDoorCaller | null | undefined,
  deps?: SupraPubSendDeps,
): Promise<SupraPubSendOutput> {
  const { channel } = input;
  // Defense in depth: both surfaces authenticate before the
  // handler, but the door itself never sends unauthenticated.
  if (!caller?.userLogin?.trim()) {
    return result(channel, "failed", "unauthenticated: caller identity required");
  }
  if (channel === "webhook") {
    return result(
      channel,
      "not_configured",
      "webhook send is not available through the generic send door: " +
        "arbitrary URLs are never dispatched; use a registered webhook endpoint",
    );
  }
  if (channel === "social") {
    return result(
      channel,
      "not_configured",
      "social send is not available through the generic send door: " +
        "publishing is approval-gated (draft -> approval -> publish)",
    );
  }

  const destination =
    input.destination ??
    (deps?.resolveDefaultDestination
      ? await deps.resolveDefaultDestination(channel)
      : await supraSetDefaultDestination(env, caller, channel));

  // Resolve the channel send before claiming: an unconfigured
  // or invalid destination must not burn the deliveryKey.
  let send: () => Promise<{ ok: boolean; error?: string }>;
  if (channel === "slack") {
    const slackSend =
      deps?.slackSend ??
      (async (delivery: SupraPubSendSlackDelivery) => {
        const { createSlackTransport } = await import(
          "../adapters/slackTransport"
        );
        return createSlackTransport(env).send(delivery);
      });
    send = () =>
      slackSend({
        text: input.text,
        ...(destination ? { channel: destination } : {}),
        userLogin: caller.userLogin,
      });
  } else {
    if (!destination) {
      return result(
        channel,
        "not_configured",
        "no email recipient: destination absent and no " +
          "pipeline.delivery.emailTo operator default for the caller",
      );
    }
    const validate =
      deps?.validateEmailRecipient ??
      (await import("@supra/sec/throttle/webhookReplay"))
        .validateEmailRecipient;
    const allowedDomains = (
      env as { EMAIL_TO_ALLOWED_DOMAINS?: string } | null | undefined
    )?.EMAIL_TO_ALLOWED_DOMAINS;
    const check = validate(destination, allowedDomains);
    if (!check.ok) {
      return result(channel, "failed", check.reason);
    }
    const emailTransport =
      deps && "emailTransport" in deps
        ? deps.emailTransport
        : (await import("../adapters/emailTransport")).createEmailTransport(
            env as never,
          );
    if (!emailTransport) {
      return result(
        channel,
        "not_configured",
        "email transport is not configured (EMAIL binding absent)",
      );
    }
    const message: EmailMessage = {
      to: destination,
      subject: input.subject ?? DEFAULT_EMAIL_SUBJECT,
      text: input.text,
      html: `<p>${escapeHtml(input.text).replaceAll("\n", "<br>")}</p>`,
    };
    send = () => emailTransport.send(message);
  }

  // The one claim store; AGENT_DB unbound fails closed.
  let suppressor = deps?.suppressor;
  if (!suppressor) {
    try {
      const { createSupraPubSuppressor } = await import(
        "../core/suppressor"
      );
      suppressor = createSupraPubSuppressor(env);
    } catch (err) {
      return result(
        channel,
        "failed",
        err instanceof Error ? err.message : String(err),
      );
    }
  }
  const delivered = await deliverOnce(suppressor, {
    // Caller-scoped claim identity: one caller's deliveryKey can
    // never squat/suppress another caller's send.
    deliveryKey: `pub-send:${caller.userLogin}:${channel}:${input.deliveryKey}`,
    channel,
    ...(destination ? { destination } : {}),
    send,
  });
  return result(channel, delivered.status, delivered.error);
}

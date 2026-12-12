/**
 * SupraSet (#7627) — manual delivery configuration resolution,
 * moved from src/supra/supraflo/config/pipelinePolicy.ts (#6761).
 * SupraSet owns the configuration resolution; SupraPub owns the
 * publishing outcome. Precedence: request envelope > settings >
 * env > recorded default; no deliverable channel records a coded
 * skip reason instead of failing the run.
 */
import { resolvePipelinePolicy } from "./pipelinePolicy";

/**
 * Issue #6761 — the coded reasons a manual run's delivery is
 * skipped. A skipped delivery is a named, recorded state on
 * the run (never "unknown", never a failed run).
 */
export type DeliverSkipReason =
  | "followups_disabled"
  | "delivery_opted_out"
  | "email_recipient_not_configured"
  | "slack_transport_not_configured"
  | "delivery_not_configured"
  | "delivery_not_requested"
  | "duplicate_suppressed";

/** The per-request delivery envelope fields the resolver reads. */
export interface ManualDeliveryEnvelope {
  emailTo?: string;
  pushToSlack?: boolean;
  slackChannel?: string;
  webhookUrl?: string;
}

export interface ManualDeliveryResolution {
  deliver: boolean;
  emailTo?: string;
  pushToSlack?: boolean;
  slackChannel?: string;
  webhookUrl?: string;
  deliverSkipReason?: DeliverSkipReason;
}

/**
 * Issue #6761 — resolve a manual/panel stock run's delivery:
 * request envelope > settings > env > default. Explicit
 * recipients and an explicit Slack opt-out
 * (`pushToSlack === false`) win over the defaults. A channel
 * delivers only when it is requested AND configured (email:
 * a recipient resolves; Slack: a webhook or a channel
 * resolves; webhook: a URL is named). When no channel is
 * deliverable the run still succeeds — delivery records the
 * coded skip reason instead of failing or reading unknown.
 * Recipient allowlist/tenant verification still applies at
 * delivery time (the follow-up planner's gates are unchanged).
 */
export function resolveManualDelivery(
  env: Record<string, unknown>,
  settings: Record<string, string | undefined> | undefined,
  envelope: ManualDeliveryEnvelope,
): ManualDeliveryResolution {
  const policy = resolvePipelinePolicy(env, settings);
  const followupsEnabled = String(env.SCREENER_FOLLOWUPS ?? "").trim() !== "off";
  if (!followupsEnabled) {
    return { deliver: false, deliverSkipReason: "followups_disabled" };
  }
  const emailRequested = envelope.emailTo !== undefined || policy.delivery.email;
  const slackRequested =
    envelope.pushToSlack === true ||
    envelope.slackChannel !== undefined ||
    (envelope.pushToSlack !== false && policy.delivery.slack);
  const webhookRequested = envelope.webhookUrl !== undefined;
  const emailTo = envelope.emailTo ?? policy.delivery.emailTo;
  const slackChannel = envelope.slackChannel ?? policy.delivery.slackChannel;
  const slackTransportConfigured =
    String(env.SLACK_WEBHOOK_URL ?? "").trim() !== "" || slackChannel !== undefined;
  const emailDeliverable = emailRequested && emailTo !== undefined;
  const slackDeliverable = slackRequested && slackTransportConfigured;
  if (emailDeliverable || slackDeliverable || webhookRequested) {
    return {
      deliver: true,
      ...(emailDeliverable ? { emailTo } : {}),
      ...(slackDeliverable ? { pushToSlack: true } : {}),
      ...(slackDeliverable && slackChannel !== undefined ? { slackChannel } : {}),
      ...(webhookRequested ? { webhookUrl: envelope.webhookUrl } : {}),
    };
  }
  const deliverSkipReason: DeliverSkipReason =
    envelope.pushToSlack === false && !emailRequested && !webhookRequested
      ? "delivery_opted_out"
      : emailRequested && emailTo === undefined
        ? "email_recipient_not_configured"
        : slackRequested && !slackTransportConfigured
          ? "slack_transport_not_configured"
          : envelope.pushToSlack === false
            ? "delivery_opted_out"
            : "delivery_not_configured";
  return { deliver: false, deliverSkipReason };
}

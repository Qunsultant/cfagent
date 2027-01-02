/** Screener digest/publish (split from screenerPublishers.ts, #8446). */
import {
  registeredBuses,
  resolveAndVerifyPublisherSlackChannel,
  resolveAndVerifyPublisherEmailTo,
  resolveAndVerifyPublisherWebhookUrl,
  fetchScreenerPdf,
  type ScreenerPublisherDeps,
} from "./screenerPublishers";
import { BusinessError } from "../../../outcomes/outcomeAspects";
import { ETradeWebhookService } from "./tradingWebhooks";
import { configuredAppBaseUrl } from "../../../config/envBindings";
import { deliverScreenerToSlack } from "./screenerSlackDelivery";
import { deliverGatedSlack } from "./gatedSlackDelivery";
import { createSupraPubSuppressor } from "../core/suppressor";
import { deliverOnce } from "../core/deliver";
import {
  ScreenerEventBus,
  type ScreenerCompletedEvent,
  type ScreenerFailedEvent,
} from "../../../events/screenerEvents";
import { createStructuredLogger } from "../../../observability/structuredLogger";
import { createObservabilitySink } from "../../../observability/createObservabilityPorts";
import { getReportPdf } from "@supra/doc/storage";
import { ETradeSlackTradingService } from "../../../trading";
import { defaultUniverseId } from "../../../config/defaultUniverse";
import { ETradeEmailTradingService } from "../../../trading";
import { absoluteReportUrl, screenerReportUrl } from "../../suprares/core/screenerReportUrl";
import { requireGatewayPorts } from "../../../gateway/createGatewayPorts";
import { chainModels } from "../../../models/router";
import type { Env } from "../../../types";
import type { DatabaseORM } from "../../../orm";
import { auditEventPort } from "@supra/aud";
import {
  getCfpayConfig,
  cfpayPostToSlack,
  cfpaySendEmail,
  cfpaySendEmailWithAttachments,
} from "../../../services/cfpayA2A";
import { checkScreenerDeliveryConfig } from "../core/screenerDeliveryConfig";
import { getStoredEmailDestination, resolveEmailDestination } from "./userEmailDestination";
import {
  inferTenantFromDeliveryId,
  resolveAndVerifySlackRecipientAtDelivery,
  resolveAndVerifyWebhookRecipientAtDelivery,
  resolveEnvChannelRecipientBinding,
  verifyChannelRecipient,
  verifyEmailRecipientAtDelivery,
  type ChannelRecipientBinding,
  type ChannelRecipientRunScope,
} from "./channelRecipientVerification";
import type { AsyncJobChannel } from "../../../types";

export function registerScreenerPublishers(
  bus: ScreenerEventBus,
  deps: ScreenerPublisherDeps,
): void {
  if (registeredBuses.has(bus)) return;
  registeredBuses.add(bus);

  bus.subscribe("screener.completed", (event) =>
    publishCompleted(deps, event as ScreenerCompletedEvent),
  );
  bus.subscribe("screener.failed", (event) => publishFailed(deps, event as ScreenerFailedEvent));
}

/**
 * Issue #218: LLM-generated digest of screener opportunities.
 * Best-effort — returns null if the model is unavailable. The structured
 * delivery path stays deterministic; this only adds a human-readable lead.
 */
export async function generateScreenerDigest(
  env: Env,
  event: ScreenerCompletedEvent,
): Promise<string | null> {
  if (event.opportunities.length === 0) return null;
  const summary = event.opportunities
    .slice(0, 5)
    .map(
      (o) =>
        `${o.symbol} (${o.companyName}) — ${o.signal}, momentum ${o.momentumScore.toFixed(0)}, $${o.lastPrice.toFixed(2)} (${o.changePercent >= 0 ? "+" : ""}${o.changePercent.toFixed(2)}%)`,
    )
    .join("\n");
  const prompt =
    `Summarize these screener results in one sentence for a trader. ` +
    `Lead with the count and the top names. Be specific, no hype.\n\n` +
    `Universe: ${event.universe || defaultUniverseId()}\n${summary}`;
  try {
    // #1741: summarize-chain failover now lives in the gateway port.
    const gateway = requireGatewayPorts(env);
    const result = (
      await gateway.generate({
        models: chainModels("summarize"),
        prompt,
        caller: "screener-digest",
      })
    ).text.trim();
    return result || null;
  } catch {
    return null;
  }
}

function formatOpportunities(event: ScreenerCompletedEvent): { text: string; html: string } {
  const lines = event.opportunities.map(
    (o, i) =>
      `${i + 1}. *${o.symbol}* (${o.companyName}) — ${o.signal} | ` +
      `momentum ${o.momentumScore.toFixed(0)} | $${o.lastPrice.toFixed(2)} ` +
      `(${o.changePercent >= 0 ? "+" : ""}${o.changePercent.toFixed(2)}%)`,
  );
  const universe = event.universe || defaultUniverseId();
  const sectorLabel = event.sector && event.sector !== "ALL" ? ` · ${event.sector}` : "";
  const triggerLabel = event.trigger === "manual" ? "Manual" : "Scheduled";
  const scanned =
    event.expectedCount && event.expectedCount > event.totalScanned
      ? `Scanned ${event.totalScanned} of ${event.expectedCount} ${universe} stocks, ${event.matchedCount} matched.`
      : `Scanned ${event.totalScanned} ${universe} stocks, ${event.matchedCount} matched.`;
  const filterLine = event.filterSummary ? `Criteria: ${event.filterSummary}` : null;
  // Issue #462: a partial quote set yields a qualified partial report — the
  // qualification rides every delivery so it never reads as a complete screen.
  const partialLine = event.partial
    ? `⚠️ Partial screen — qualified results: ${event.partial.quotedCount} of ${event.partial.requestedCount} symbols quoted; ` +
      `${event.partial.failedSymbols.length} unavailable (${event.partial.failedSymbols.slice(0, 5).join(", ")}${event.partial.failedSymbols.length > 5 ? "…" : ""}). ` +
      `Results cover the quoted subset only; no fallback data substituted.`
    : null;
  const text = [
    `📊 Market Screen — ${universe}${sectorLabel} · ${triggerLabel}`,
    scanned,
    ...(filterLine ? [filterLine] : []),
    ...(partialLine ? [partialLine] : []),
    // Issue #728: rejection breakdown — when few or zero match, show why.
    ...(event.rejections?.length
      ? [
          `Rejections: ${Object.entries(
            event.rejections.reduce((acc: Record<string, number>, r) => {
              // Group by the gate: take the first clause before " (" or " for".
              const gate = r.reason.split(" (")[0].split(" for ")[0].trim();
              acc[gate] = (acc[gate] || 0) + 1;
              return acc;
            }, {}),
          )
            .sort((a, b) => b[1] - a[1])
            .map(([gate, n]) => `${n} ${gate}`)
            .join(", ")}`,
        ]
      : []),
    ``,
    ...(event.opportunities.length > 0
      ? lines
      : ["No standout opportunities met the screening criteria."]),
    ``,
    `_Completed ${event.timestamp}_`,
  ].join("\n");

  const htmlRows = event.opportunities
    .map(
      (o) =>
        `<tr><td><b>${o.symbol}</b></td><td>${o.companyName}</td>` +
        `<td>${o.signal}</td><td>${o.momentumScore.toFixed(0)}</td>` +
        `<td>$${o.lastPrice.toFixed(2)}</td>` +
        `<td>${o.changePercent >= 0 ? "+" : ""}${o.changePercent.toFixed(2)}%</td></tr>`,
    )
    .join("");
  const html = [
    `<h2>📊 Market Screen — ${universe}${sectorLabel} · ${triggerLabel}</h2>`,
    `<p>${scanned}</p>`,
    ...(filterLine ? [`<p><b>Criteria:</b> ${event.filterSummary}</p>`] : []),
    ...(partialLine ? [`<p><b>${partialLine}</b></p>`] : []),
    ...(event.opportunities.length > 0
      ? [
          `<table border="1" cellpadding="6" cellspacing="0">`,
          `<tr><th>Symbol</th><th>Company</th><th>Signal</th><th>Momentum</th><th>Price</th><th>Change</th></tr>`,
          htmlRows,
          `</table>`,
        ]
      : [`<p><i>No standout opportunities met the screening criteria.</i></p>`]),
    `<p><i>Completed ${event.timestamp}</i></p>`,
  ].join("\n");
  return { text, html };
}

async function publishCompleted(
  deps: ScreenerPublisherDeps,
  event: ScreenerCompletedEvent,
): Promise<void> {
  // #3515 S3 batch 9 — env-wired logger (see fetchScreenerPdf).
  const log = createStructuredLogger(createObservabilitySink(deps.env), {
    component: "events/screenerPublishers",
  });
  const { text, html } = formatOpportunities(event);
  const plainText = text.replace(/\*/g, "");

  // Issue #218: prepend an LLM-generated digest (best-effort).
  const digest = await generateScreenerDigest(deps.env, event);
  const textWithDigest = digest ? `💡 ${digest}\n\n${text}` : text;

  // 1. Resolve the exact run's PDF before sending one A2A Slack file
  // notification. Sending a separate summary and then a file generated a
  // duplicate pair of Slack messages for each screen.
  const cfpay = getCfpayConfig(deps.env);
  const { slackChannel, allowed: slackAllowed } = await resolveAndVerifyPublisherSlackChannel(
    deps,
    event,
  );
  const pdf = await fetchScreenerPdf(deps, event.pdfKey, event.pdfStatus, event.pdfError);
  const reportUrl = event.pdfKey
    ? screenerReportUrl(configuredAppBaseUrl(deps.env), event.pdfKey)
    : absoluteReportUrl(configuredAppBaseUrl(deps.env), "/api/v2/screener/reports.pdf");
  const plainTextWithDigest = digest ? `💡 ${digest}\n\n${plainText}` : plainText;
  const slackBody =
    pdf || cfpay
      ? plainTextWithDigest
      : `${plainTextWithDigest}${event.pdfKey ? `\n\n📄 PDF report: ${reportUrl}` : ""}`;
  // Issue #7165 (SupraPub): one delivery invocation per run per channel.
  // The bus publisher and the followup chain both deliver this run; the
  // shared deliveryKey (the event's deliveryId) makes the second
  // invocation a no-op instead of a duplicate. The suppressor is the ONE
  // SupraPub suppressor (D1 claims, the only store — no fallback: it
  // throws when AGENT_DB is unbound and the bus logs the failure).
  // It is built LAZILY, only when a delivery is actually attempted:
  // constructing it eagerly would abort the whole publish (including
  // the skip paths) in an environment without AGENT_DB, even when no
  // channel is configured and nothing is delivered. When construction
  // fails (AGENT_DB unbound), the getter returns a REFUSING suppressor
  // whose tryClaim re-throws the construction error — deliverOnce turns
  // that into a failed result (logged per channel), so the refusal is
  // explicit and the publish continues to the next channel and the
  // skip audit instead of aborting.
  let suprapubSuppressor: ReturnType<typeof createSupraPubSuppressor> | undefined;
  const getSupraPubSuppressor = () => {
    if (!suprapubSuppressor) {
      try {
        suprapubSuppressor = createSupraPubSuppressor(deps.env);
      } catch (err) {
        const error = err instanceof Error ? err : new Error(String(err));
        suprapubSuppressor = {
          tryClaim: async () => {
            throw error;
          },
          wasClaimed: async () => false,
          release: async () => {},
        };
      }
    }
    return suprapubSuppressor;
  };
  const deliveryKey = event.deliveryId ?? `screener:${event.timestamp}:${event.universe ?? "ALL"}`;
  const tenantId = event.tenantId ?? null;
  if (slackAllowed) {
    const slackDelivery = await deliverOnce(getSupraPubSuppressor(), {
      deliveryKey,
      channel: "slack",
      destination: slackChannel,
      tenantId,
      send: () =>
        deliverScreenerToSlack(deps.env, {
          text: slackBody,
          channel: slackChannel,
          ...(pdf
            ? {
                pdf: {
                  ...pdf,
                  title: `Market Screen — ${event.universe || defaultUniverseId()} ${event.timestamp.slice(0, 10)}`,
                  comment: plainTextWithDigest,
                },
              }
            : {}),
        }),
    });
    if (slackDelivery.status === "already_delivered") {
      log.warn("screenerPublishers.slack_already_delivered", {
        message:
          "[ScreenerPublishers] Slack delivery already delivered for this run (SupraPub) — not sent again.",
        deliveryKey,
      });
    } else if (!slackDelivery.ok) {
      log.warn("screenerPublishers.slack_delivery_failed", {
        message: "[ScreenerPublishers] Slack delivery failed:",
        error: slackDelivery.error,
      });
    }
  }

  // 2. Email — try cfpay via A2A first, fall back to local.
  // Issue #1770 (slice B, F-63): when no email transport is
  // configured, skip with the named reason instead of attempting
  // sends that cannot succeed and dropping the failure silently.
  const { emailTo, allowed: emailAllowed } = await resolveAndVerifyPublisherEmailTo(deps, event);
  if (emailTo && emailAllowed) {
    const deliveryConfig = checkScreenerDeliveryConfig(deps.env);
    if (!deliveryConfig.emailConfigured) {
      log.warn("screenerPublishers.email_delivery_skipped", {
        message: `[ScreenerPublishers] Email delivery skipped for ${event.universe || event.sector}: ${deliveryConfig.emailMissingReason}`,
        universe: event.universe || event.sector,
        reason: deliveryConfig.emailMissingReason,
      });
    } else {
      // Issue #7165 (SupraPub): the whole email attempt (A2A, then
      // local fallback) is ONE delivery invocation — claimed once
      // under the run's deliveryKey, so the followup chain's email
      // for the same run does not send a second copy.
      const emailDelivery = await deliverOnce(getSupraPubSuppressor(), {
        deliveryKey,
        channel: "email",
        destination: emailTo,
        tenantId,
        send: async () => {
          let emailOk = false;
          let lastError: string | undefined;
          if (cfpay) {
            let r;
            if (pdf) {
              let binary = "";
              for (let i = 0; i < pdf.bytes.length; i += 8192)
                binary += String.fromCharCode(...pdf.bytes.subarray(i, i + 8192));
              r = await cfpaySendEmailWithAttachments(cfpay, {
                to: emailTo,
                subject: `📊 Market Screen [${event.universe || event.sector}] — ${event.opportunities.length} opportunities`,
                body: plainText,
                attachments: [
                  {
                    filename: pdf.fileName,
                    contentB64: btoa(binary),
                    contentType: "application/pdf",
                  },
                ],
              });
            } else {
              r = await cfpaySendEmail(
                cfpay,
                emailTo,
                `📊 Market Screen [${event.universe || event.sector}] — ${event.opportunities.length} opportunities`,
                plainText,
              );
            }
            emailOk = r.ok;
            if (!r.ok) {
              lastError = r.error;
              log.warn("screenerPublishers.cfpay_email_failed", {
                message: "[ScreenerPublishers] cfpay Email failed, falling back to local:",
                error: r.error,
              });
            }
          }
          if (!emailOk) {
            try {
              const email = new ETradeEmailTradingService(deps.env, deps.orm, deps.userLogin);
              const sent = await email.sendOutboundEmail(
                emailTo,
                `📊 Market Screen [${event.universe || event.sector}] — ${event.opportunities.length} opportunities`,
                `${html}${pdf ? `<p>Full report attached: ${pdf.fileName}</p>` : ""}`,
                `${plainText}${reportUrl ? `\n\nPDF report: ${reportUrl}` : ""}`,
                pdf
                  ? (() => {
                      let binary = "";
                      for (let i = 0; i < pdf.bytes.length; i += 8192)
                        binary += String.fromCharCode(...pdf.bytes.subarray(i, i + 8192));
                      return {
                        fileName: pdf.fileName,
                        contentType: "application/pdf",
                        contentBase64: btoa(binary),
                      };
                    })()
                  : undefined,
              );
              // Issue #1770 (slice B): the local send's false return used
              // to be dropped silently — a missing EMAIL binding looked
              // exactly like a delivered email. Name it.
              if (!sent) {
                lastError =
                  "Local email send failed (EMAIL binding is not configured or send failed).";
                log.warn("screenerPublishers.local_email_send_failed", {
                  message:
                    "[ScreenerPublishers] Local email send failed (EMAIL binding is not configured or send failed) — email not delivered.",
                });
              } else {
                emailOk = true;
              }
            } catch (err) {
              lastError = err instanceof Error ? err.message : String(err);
              log.warn("screenerPublishers.email_publish_failed", {
                message: "[ScreenerPublishers] Email publish failed:",
                error: err instanceof Error ? err.message : String(err),
              });
            }
          }
          return emailOk
            ? { ok: true }
            : { ok: false, error: lastError ?? "Email delivery failed on all transports." };
        },
      });
      if (emailDelivery.status === "already_delivered") {
        log.warn("screenerPublishers.email_already_delivered", {
          message:
            "[ScreenerPublishers] Email delivery already delivered for this run (SupraPub) — not sent again.",
          deliveryKey,
        });
      } else if (!emailDelivery.ok) {
        log.warn("screenerPublishers.email_delivery_failed", {
          message: "[ScreenerPublishers] Email delivery failed:",
          error: emailDelivery.error,
        });
      }
    }
  }

  // 3. Webhook — one SupraPub invocation per run (issue #7165).
  const { webhookUrl, allowed: webhookAllowed } = await resolveAndVerifyPublisherWebhookUrl(
    deps,
    event,
  );
  if (webhookAllowed && webhookUrl) {
    const webhookDelivery = await deliverOnce(getSupraPubSuppressor(), {
      deliveryKey,
      channel: "webhook",
      destination: webhookUrl,
      tenantId,
      send: async () => {
        const webhook = new ETradeWebhookService(deps.orm, deps.env, deps.userLogin);
        await webhook.dispatchOutboundWebhook(
          "screener.completed",
          {
            sector: event.sector,
            totalScanned: event.totalScanned,
            matchedCount: event.matchedCount,
            opportunities: event.opportunities,
            reportUrl: event.pdfKey ? reportUrl : undefined,
            timestamp: event.timestamp,
          },
          webhookUrl,
        );
        return { ok: true };
      },
    });
    if (webhookDelivery.status === "already_delivered") {
      log.warn("screenerPublishers.webhook_already_delivered", {
        message:
          "[ScreenerPublishers] Webhook delivery already delivered for this run (SupraPub) — not sent again.",
        deliveryKey,
      });
    } else if (!webhookDelivery.ok) {
      log.warn("screenerPublishers.webhook_delivery_failed", {
        message: "[ScreenerPublishers] Webhook delivery failed:",
        error: webhookDelivery.error,
      });
    }
  }
}

async function publishFailed(
  deps: ScreenerPublisherDeps,
  event: ScreenerFailedEvent,
): Promise<void> {
  // #3515 S3 batch 9 — env-wired logger (see fetchScreenerPdf).
  const log = createStructuredLogger(createObservabilitySink(deps.env), {
    component: "events/screenerPublishers",
  });
  const triggerLabel = event.trigger === "manual" ? "Manual" : "Scheduled";
  const text = `⚠️ Market Screen FAILED — ${event.universe || defaultUniverseId()}${event.sector && event.sector !== "ALL" ? ` · ${event.sector}` : ""} · ${triggerLabel}\nError: ${event.error}\n_Time: ${event.timestamp}_`;

  const cfpay = getCfpayConfig(deps.env);
  let attempted = false;
  // #3177: one gated dispatch replaces the A2A-only branch and the
  // ETradeSlackTradingService fallback. The fallback is provably
  // equivalent-or-better: same channel, same text, same auth sources
  // (bot token / webhook / cfpay A2A) — and the master sender adds the
  // A2A->direct fallback the old branch lacked (an A2A failure used to
  // end the attempt), and never double-posts when both a webhook and a
  // bot token are configured (the ETrade sender tried both).
  // `attempted` keeps its #424 meaning ("a notification channel was
  // available"): a gate refusal is a deliberate, logged outcome, not
  // a missing channel, so a configured Slack counts as attempted even
  // when the tenant disabled it.
  const slackConfigured = Boolean(
    cfpay || deps.env["SLACK_BOT_TOKEN"] || deps.env["SLACK_WEBHOOK_URL"],
  );
  const { slackChannel: resolvedSlackChannel, allowed: slackAllowed } =
    await resolveAndVerifyPublisherSlackChannel(deps, event);
  // Issue #7165 (SupraPub): the failure notice is one delivery
  // invocation per run per channel, like the completed path — the
  // followup chain's failure notification for the same run must not
  // send a second copy. The suppressor is built LAZILY, only when a
  // delivery is actually attempted: constructing it eagerly would abort
  // the whole publish (including the #424 skip audit) in an environment
  // without AGENT_DB, even when no channel is configured and nothing
  // is delivered. When construction fails (AGENT_DB unbound), the
  // getter returns a REFUSING suppressor whose tryClaim re-throws the
  // construction error — deliverOnce turns that into a failed result
  // (logged per channel), so the refusal is explicit and the publish
  // continues to the next channel and the skip audit instead of
  // aborting.
  let suprapubSuppressor: ReturnType<typeof createSupraPubSuppressor> | undefined;
  const getSupraPubSuppressor = () => {
    if (!suprapubSuppressor) {
      try {
        suprapubSuppressor = createSupraPubSuppressor(deps.env);
      } catch (err) {
        const error = err instanceof Error ? err : new Error(String(err));
        suprapubSuppressor = {
          tryClaim: async () => {
            throw error;
          },
          wasClaimed: async () => false,
          release: async () => {},
        };
      }
    }
    return suprapubSuppressor;
  };
  const deliveryKey =
    event.deliveryId ?? `screener-failed:${event.timestamp}:${event.universe ?? "ALL"}`;
  const tenantId = event.tenantId ?? null;
  if (slackAllowed) {
    const result = await deliverOnce(getSupraPubSuppressor(), {
      deliveryKey,
      channel: "slack",
      destination: resolvedSlackChannel,
      tenantId,
      send: () =>
        deliverGatedSlack(deps.env, {
          userLogin: deps.userLogin,
          text,
          channel: resolvedSlackChannel,
          tenantId: event.tenantId,
          runId: event.deliveryId,
          scheduleId: event.scheduleId,
          recipientBinding: event.recipientBinding,
        }),
    });
    if (result.status === "already_delivered") {
      log.warn("screenerPublishers.slack_failure_notify_already_delivered", {
        message:
          "[ScreenerPublishers] Slack failure-notify already delivered for this run (SupraPub) — not sent again.",
        deliveryKey,
      });
    } else if (!result.ok)
      log.warn("screenerPublishers.slack_failure_notify_failed", {
        message: "[ScreenerPublishers] Slack failure-notify failed:",
        error: result.error,
      });
  }
  attempted = attempted || slackConfigured;

  const { emailTo, allowed: emailAllowed } = await resolveAndVerifyPublisherEmailTo(deps, event);
  if (emailTo) {
    attempted = true;
    if (emailAllowed) {
      // Issue #1770 (slice B, F-63): same named skip as the completed
      // path — a missing transport must warn with its reason, not
      // silently drop the failure notice.
      const deliveryConfig = checkScreenerDeliveryConfig(deps.env);
      if (!deliveryConfig.emailConfigured) {
        log.warn("screenerPublishers.email_failure_notify_skipped", {
          message: `[ScreenerPublishers] Email failure-notify skipped for ${event.universe || defaultUniverseId()}: ${deliveryConfig.emailMissingReason}`,
          universe: event.universe || defaultUniverseId(),
          reason: deliveryConfig.emailMissingReason,
        });
      } else if (cfpay) {
        const emailDelivery = await deliverOnce(getSupraPubSuppressor(), {
          deliveryKey,
          channel: "email",
          destination: emailTo,
          tenantId,
          send: () =>
            cfpaySendEmail(
              cfpay,
              emailTo,
              `⚠️ Market Screen FAILED — ${event.universe || defaultUniverseId()}`,
              text,
            ),
        });
        if (emailDelivery.status === "already_delivered") {
          log.warn("screenerPublishers.email_failure_notify_already_delivered", {
            message:
              "[ScreenerPublishers] Email failure-notify already delivered for this run (SupraPub) — not sent again.",
            deliveryKey,
          });
        } else if (!emailDelivery.ok)
          log.warn("screenerPublishers.cfpay_email_failure_notify_failed", {
            message: "[ScreenerPublishers] cfpay Email failure-notify failed:",
            error: emailDelivery.error,
          });
      } else {
        const emailDelivery = await deliverOnce(getSupraPubSuppressor(), {
          deliveryKey,
          channel: "email",
          destination: emailTo,
          tenantId,
          send: async () => {
            const email = new ETradeEmailTradingService(deps.env, deps.orm, deps.userLogin);
            const sent = await email.sendOutboundEmail(
              emailTo,
              `⚠️ Market Screen FAILED — ${event.universe || defaultUniverseId()}`,
              `<p>${text}</p>`,
              text,
            );
            return sent
              ? { ok: true }
              : {
                  ok: false,
                  error:
                    "Local email send failed (EMAIL binding is not configured or send failed).",
                };
          },
        });
        if (emailDelivery.status === "already_delivered") {
          log.warn("screenerPublishers.email_failure_notify_already_delivered", {
            message:
              "[ScreenerPublishers] Email failure-notify already delivered for this run (SupraPub) — not sent again.",
            deliveryKey,
          });
        } else if (!emailDelivery.ok) {
          log.warn("screenerPublishers.local_email_failure_notify_failed", {
            message:
              "[ScreenerPublishers] Local email failure-notify failed (EMAIL binding is not configured or send failed) — notice not delivered.",
            error: emailDelivery.error,
          });
        }
      }
    }
  }

  const {
    webhookUrl,
    allowed: webhookAllowed,
    attempted: webhookAttempted,
  } = await resolveAndVerifyPublisherWebhookUrl(deps, event);
  if (webhookAttempted) {
    attempted = true;
    if (webhookAllowed && webhookUrl) {
      const webhookDelivery = await deliverOnce(getSupraPubSuppressor(), {
        deliveryKey,
        channel: "webhook",
        destination: webhookUrl,
        tenantId,
        send: async () => {
          const webhook = new ETradeWebhookService(deps.orm, deps.env, deps.userLogin);
          await webhook.dispatchOutboundWebhook(
            "screener.failed",
            { sector: event.sector, error: event.error, timestamp: event.timestamp },
            webhookUrl,
          );
          return { ok: true };
        },
      });
      if (webhookDelivery.status === "already_delivered") {
        log.warn("screenerPublishers.webhook_failure_notify_already_delivered", {
          message:
            "[ScreenerPublishers] Webhook failure-notify already delivered for this run (SupraPub) — not sent again.",
          deliveryKey,
        });
      } else if (!webhookDelivery.ok) {
        log.warn("screenerPublishers.webhook_failure_notify_failed", {
          message: "[ScreenerPublishers] Webhook failure-notify failed:",
          error: webhookDelivery.error,
        });
      }
    }
  }

  // Issue #424: with no channel configured the failure used to vanish
  // silently — the exact complaint behind the issue. Audit the skip so
  // the silence is on the record and diagnosable.
  if (!attempted) {
    try {
      const auditPort = await auditEventPort(deps.env as { AGENT_DB?: unknown });
      if (!auditPort)
        throw new BusinessError("AGENT_DB unbound: failure-notify skip audit cannot be recorded");
      await auditPort.create({
        id: crypto.randomUUID(),
        sessionId: deps.userLogin,
        type: "screener.failure_notify_skipped",
        agent: "orchestrator",
        payload: {
          sector: event.sector,
          universe: event.universe,
          error: event.error,
          reason: "no notification channel configured",
        },
        createdAt: new Date().toISOString(),
      });
    } catch (err) {
      // Issue #1999 (D2): #424 put this audit on the record so the
      // skip is diagnosable — a lost insert must warn, not
      // re-introduce the exact silence #424 fixed.
      log.warn("screenerPublishers.audit_insertion_failed", {
        message: `[screener-publishers] Audit insertion failed (type=screener.failure_notify_skipped, login=${deps.userLogin}): ${err instanceof Error ? err.message : String(err)}`,
        type: "screener.failure_notify_skipped",
        login: deps.userLogin,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
}

/** Shared entry points for manual routes; scheduled runs use the same bus subscribers. */
export function publishScreenerCompleted(
  deps: ScreenerPublisherDeps,
  event: ScreenerCompletedEvent,
): Promise<void> {
  return publishCompleted(deps, event);
}

export function publishScreenerFailed(
  deps: ScreenerPublisherDeps,
  event: ScreenerFailedEvent,
): Promise<void> {
  return publishFailed(deps, event);
}

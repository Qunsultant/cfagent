/**
 * Issue #210: Screener result publishers (Slack, email, webhook).
 *
 * These are the pub/sub subscribers that harvest the screener's value.
 * Each subscribes to the screener event bus; when a screen completes
 * (or fails), the publisher notifies its channel independently — a
 * failure in one never blocks the others (the bus catches per-handler
 * errors).
 *
 * Configuration (env vars):
 * - CFPAY_A2A_TOKEN: use cfpay's agents via A2A (tried first)
 * - SLACK_BOT_TOKEN or SLACK_WEBHOOK_URL: local Slack fallback
 * - SCREENER_EMAIL_TO: enables email publishing (local fallback).
 *   Issue #488: the per-user stored destination (see
 *   src/supra/suprapub/adapters/userEmailDestination.ts) outranks both env vars;
 *   the run's explicit emailTo outranks the stored destination.
 * - OUTBOUND_WEBHOOK_URL: enables webhook publishing (local only;
 *   cfpay has no outbound webhook dispatch via A2A)
 *
 * Issue #215: cfpay via A2A is tried first; local services are the fallback.
 */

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

export interface ScreenerPublisherDeps {
  env: Env;
  orm?: DatabaseORM;
  userLogin: string;
  /** Issue #4608: optional recipient binding lookup for publisher-layer verification. */
  getRecipientBinding?: (
    run: ChannelRecipientRunScope,
  ) => ChannelRecipientBinding | null | undefined;
}

async function recordPublisherRecipientRefusal(
  deps: ScreenerPublisherDeps,
  type: "delivery.recipient_refused",
  payload: Record<string, unknown>,
): Promise<void> {
  try {
    const port = await auditEventPort(deps.env as { AGENT_DB?: unknown });
    await port?.create({
      id: crypto.randomUUID(),
      sessionId: deps.userLogin,
      type,
      agent: "orchestrator",
      payload,
      createdAt: new Date().toISOString(),
    });
  } catch {
    // verifyChannelRecipient always emits structuredLog.warn("delivery.recipient_refused", ...).
  }
}

function checkPublisherChannelRecipient(
  deps: ScreenerPublisherDeps,
  channel: AsyncJobChannel,
  recipient: string | undefined,
  event: {
    deliveryId?: string;
    scheduleId?: string;
    tenantId?: string | null;
    recipientBinding?: ChannelRecipientBinding | null;
  },
): boolean {
  const runScope: ChannelRecipientRunScope = {
    tenantId: event.tenantId ?? inferTenantFromDeliveryId(event.deliveryId),
    runId: event.deliveryId ?? null,
    scheduleId: event.scheduleId ?? null,
    userLogin: deps.userLogin,
  };
  const binding =
    event.recipientBinding ??
    deps.getRecipientBinding?.(runScope) ??
    resolveEnvChannelRecipientBinding(deps.env, runScope);
  const check = verifyChannelRecipient({
    channel,
    recipient,
    run: runScope,
    binding,
    layer: "publisher",
    audit: (type, payload) => {
      void recordPublisherRecipientRefusal(deps, type, payload);
    },
  });
  return check.allowed;
}

export async function resolveAndVerifyPublisherSlackChannel(
  deps: ScreenerPublisherDeps,
  event: {
    slackChannel?: string;
    deliveryId?: string;
    scheduleId?: string;
    tenantId?: string | null;
    recipientBinding?: ChannelRecipientBinding | null;
  },
): Promise<{ slackChannel?: string; allowed: boolean }> {
  const envFallback = (deps.env as any).SCREENER_SLACK_CHANNEL || (deps.env as any).SLACK_CHANNEL;
  const runScope: ChannelRecipientRunScope = {
    tenantId: event.tenantId ?? inferTenantFromDeliveryId(event.deliveryId),
    runId: event.deliveryId ?? null,
    scheduleId: event.scheduleId ?? null,
    userLogin: deps.userLogin,
  };
  const explicitBinding = event.recipientBinding ?? deps.getRecipientBinding?.(runScope) ?? null;
  const check = await resolveAndVerifySlackRecipientAtDelivery({
    requestedChannel: event.slackChannel,
    envFallbackChannel: envFallback,
    env: deps.env,
    run: runScope,
    binding: explicitBinding,
    layer: "publisher",
    audit: (type, payload) => {
      void recordPublisherRecipientRefusal(deps, type, payload);
    },
  });
  return {
    slackChannel: check.allowed ? check.channel : undefined,
    allowed: check.allowed,
  };
}

export async function resolveAndVerifyPublisherWebhookUrl(
  deps: ScreenerPublisherDeps,
  event: {
    webhookUrl?: string;
    deliveryId?: string;
    scheduleId?: string;
    tenantId?: string | null;
    recipientBinding?: ChannelRecipientBinding | null;
  },
): Promise<{ webhookUrl?: string; allowed: boolean; attempted: boolean }> {
  const envFallback = (deps.env as any).OUTBOUND_WEBHOOK_URL;
  const hasTenantWebhookJson =
    typeof (deps.env as any)?.TENANT_WEBHOOK_URLS_JSON === "string" &&
    (deps.env as any).TENANT_WEBHOOK_URLS_JSON.trim().length > 0;
  if (!event.webhookUrl && !envFallback && !hasTenantWebhookJson) {
    return { webhookUrl: undefined, allowed: false, attempted: false };
  }
  const runScope: ChannelRecipientRunScope = {
    tenantId: event.tenantId ?? inferTenantFromDeliveryId(event.deliveryId),
    runId: event.deliveryId ?? null,
    scheduleId: event.scheduleId ?? null,
    userLogin: deps.userLogin,
  };
  const explicitBinding = event.recipientBinding ?? deps.getRecipientBinding?.(runScope) ?? null;
  const check = await resolveAndVerifyWebhookRecipientAtDelivery({
    requestedUrl: event.webhookUrl,
    envFallbackUrl: envFallback,
    env: deps.env,
    run: runScope,
    binding: explicitBinding,
    layer: "publisher",
    audit: (type, payload) => {
      void recordPublisherRecipientRefusal(deps, type, payload);
    },
  });
  return {
    webhookUrl: check.allowed ? check.url : undefined,
    allowed: check.allowed,
    attempted: true,
  };
}

export const registeredBuses = new WeakSet<ScreenerEventBus>();

/**
 * Issue Qunsultant/cfagent#488 — per-user email destination as data.
 * Resolution for every publisher email send: the run's explicit emailTo,
 * then the user's stored destination, then the deployment-global env
 * vars (OPTIONS_EMAIL_TO, SCREENER_EMAIL_TO). A store failure degrades
 * to the env fallback inside getStoredEmailDestination, never to a
 * failed delivery.
 */
export async function resolveAndVerifyPublisherEmailTo(
  deps: ScreenerPublisherDeps,
  event: {
    emailTo?: string;
    ownerEmail?: string | null;
    deliveryId?: string;
    scheduleId?: string;
    tenantId?: string | null;
    recipientBinding?: ChannelRecipientBinding | null;
  },
): Promise<{ emailTo?: string; allowed: boolean }> {
  const stored = await getStoredEmailDestination(deps.env, deps.userLogin);
  const emailTo = resolveEmailDestination({
    eventEmailTo: event.emailTo,
    storedEmailTo: stored,
    env: deps.env as unknown as Record<string, unknown>,
  });
  if (!emailTo) {
    return { emailTo: undefined, allowed: false };
  }
  const runScope: ChannelRecipientRunScope = {
    tenantId: event.tenantId ?? inferTenantFromDeliveryId(event.deliveryId),
    runId: event.deliveryId ?? null,
    scheduleId: event.scheduleId ?? null,
    userLogin: deps.userLogin,
  };
  const explicitBinding = event.recipientBinding ?? deps.getRecipientBinding?.(runScope) ?? null;
  const check = await verifyEmailRecipientAtDelivery({
    recipient: emailTo,
    env: deps.env,
    run: runScope,
    ownerEmail: event.ownerEmail,
    storedEmailTo: stored,
    binding: explicitBinding,
    layer: "publisher",
    audit: (type, payload) => {
      void recordPublisherRecipientRefusal(deps, type, payload);
    },
  });
  return { emailTo, allowed: check.allowed };
}

interface ScreenerPdf {
  bytes: Uint8Array;
  fileName: string;
}

/** Fetch this run's PDF, never another concurrent run's latest PDF.
 * #333: errors are logged, not swallowed — a null return means "no PDF
 * stored", never "something broke silently".
 * Issue #6935 S1 (D29): reads the bytes from R2 directly via
 * getReportPdf with the R2-only meta shim — no ScreenerAgent DO stub.
 * The PDF was stored in R2 by putReportPdf, so the direct-R2 fallback
 * serves it by key. Pre-migration blobs stored base64-only in the
 * ScreenerAgent DO storage cannot be served here (no per-instance DO
 * storage exists Worker-side); they stay readable through the agent's
 * own getters. */
export async function fetchScreenerPdf(
  deps: ScreenerPublisherDeps,
  pdfKey?: string,
  pdfStatus?: "generated" | "failed" | "skipped",
  pdfError?: string,
): Promise<ScreenerPdf | null> {
  // #3515 S3 batch 9 — env-wired logger: the sink is built from the
  // request's env so the events reach the Analytics Engine
  // `observability` dataset (never an empty-env sink, #5587).
  const log = createStructuredLogger(createObservabilitySink(deps.env), {
    component: "events/screenerPublishers",
  });
  try {
    // Issue #822: if PDF generation failed, log the reason and do NOT fall back
    // to a stale PDF. The failure is already recorded in the result.
    if (pdfStatus === "failed") {
      log.error("screenerPublishers.pdf_generation_failed", {
        message: `[ScreenerPublishers] PDF generation failed for this run: ${pdfError || "unknown"}. Skipping attachment (not falling back to stale).`,
      });
      return null;
    }
    if (!pdfKey) {
      log.warn("screenerPublishers.pdf_key_missing", {
        message: "[ScreenerPublishers] No pdfKey on event — skipping PDF attachment.",
      });
      return null;
    }
    return await getReportPdf(deps.env, pdfKey);
  } catch (err) {
    log.warn("screenerPublishers.fetch_screener_pdf_failed", {
      message: "[ScreenerPublishers] fetchScreenerPdf failed:",
      error: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}

/**
 * Upload the PDF to Slack via files.getUploadURLExternal (issue #269).
 * Falls back to posting the download link when no bot token is configured.
 */
async function deliverPdfToSlack(
  deps: ScreenerPublisherDeps,
  pdf: ScreenerPdf,
  event: ScreenerCompletedEvent,
  plainText: string,
): Promise<void> {
  // #3515 S3 batch 9 — env-wired logger (see fetchScreenerPdf).
  const log = createStructuredLogger(createObservabilitySink(deps.env), {
    component: "events/screenerPublishers",
  });
  const botToken = deps.env.SLACK_BOT_TOKEN;
  const channel = (deps.env as any).SCREENER_SLACK_CHANNEL || (deps.env as any).SLACK_CHANNEL;
  const reportUrl = event.pdfKey
    ? screenerReportUrl(configuredAppBaseUrl(deps.env), event.pdfKey)
    : absoluteReportUrl(configuredAppBaseUrl(deps.env), "/api/v2/screener/reports.pdf");

  if (!botToken) {
    // No bot token: link the downloadable report in the channel message.
    if (channel) {
      try {
        const slack = new ETradeSlackTradingService(deps.env, deps.orm, deps.userLogin);
        await slack.postSlackMessage({
          text: `📄 Screener report PDF: ${reportUrl}`,
          channel,
        } as any);
      } catch (err) {
        log.warn("screenerPublishers.slack_pdf_link_failed", {
          message: "[ScreenerPublishers] Slack PDF link failed:",
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
    return;
  }

  try {
    // Step 1: get upload URL.
    const getUrl = await fetch("https://slack.com/api/files.getUploadURLExternal", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${botToken}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        filename: pdf.fileName,
        length: String(pdf.bytes.length),
      }),
    });
    const urlData = (await getUrl.json()) as any;
    if (!urlData.ok) throw new Error(urlData.error || "getUploadURLExternal failed");

    // Step 2: upload bytes.
    const put = await fetch(urlData.upload_url, {
      method: "PUT",
      headers: { "Content-Type": "application/pdf" },
      body: pdf.bytes as unknown as BodyInit,
    });
    if (!put.ok) throw new Error(`upload PUT failed: ${put.status}`);

    // Step 3: complete.
    const complete = await fetch("https://slack.com/api/files.completeUploadExternal", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${botToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        files: [
          {
            id: urlData.file_id,
            title: `Screener report — ${event.sector} ${event.timestamp.slice(0, 10)}`,
          },
        ],
        channel_id: channel,
        initial_comment: `📄 Screener report PDF — ${event.opportunities.length} opportunities`,
      }),
    });
    const doneData = (await complete.json()) as any;
    if (!doneData.ok) throw new Error(doneData.error || "completeUploadExternal failed");
  } catch (err) {
    log.warn("screenerPublishers.slack_pdf_upload_failed", {
      message: "[ScreenerPublishers] Slack PDF upload failed:",
      error: err instanceof Error ? err.message : String(err),
    });
    // Fallback: link.
    try {
      const slack = new ETradeSlackTradingService(deps.env, deps.orm, deps.userLogin);
      await slack.postSlackMessage({
        text: `${plainText}\n\n📄 Report PDF: ${reportUrl}`,
        channel,
      } as any);
    } catch {
      // Already warned above; don't cascade.
    }
  }
}

/** Attach the PDF to the screener email (issue #269). */
async function deliverPdfToEmail(
  deps: ScreenerPublisherDeps,
  pdf: ScreenerPdf,
  event: ScreenerCompletedEvent,
  html: string,
  plainText: string,
): Promise<void> {
  const { emailTo, allowed } = await resolveAndVerifyPublisherEmailTo(deps, event);
  if (!emailTo || !allowed) return;
  // #3515 S3 batch 9 — env-wired logger, built after the guard so
  // no-op calls never construct a sink (batch-6 core.ts precedent).
  const log = createStructuredLogger(createObservabilitySink(deps.env), {
    component: "events/screenerPublishers",
  });
  try {
    let base64 = "";
    const chunk = 8192;
    for (let i = 0; i < pdf.bytes.length; i += chunk) {
      base64 += String.fromCharCode(...pdf.bytes.subarray(i, i + chunk));
    }
    const email = new ETradeEmailTradingService(deps.env, deps.orm, deps.userLogin);
    await email.sendOutboundEmail(
      emailTo,
      `📊 Market Screen [${event.sector}] — ${event.opportunities.length} opportunities (PDF attached)`,
      `${html}<p>Full report attached as PDF.</p>`,
      `${plainText}\n\nFull report attached as PDF.`,
      { fileName: pdf.fileName, contentType: "application/pdf", contentBase64: btoa(base64) },
    );
  } catch (err) {
    log.warn("screenerPublishers.email_pdf_delivery_failed", {
      message: "[ScreenerPublishers] Email PDF delivery failed:",
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

/**
 * Register all screener publishers on the bus. Idempotent — call once
 * per service instance.
 */

export {
  registerScreenerPublishers,
  generateScreenerDigest,
  publishScreenerCompleted,
  publishScreenerFailed,
} from "./screenerDigest";

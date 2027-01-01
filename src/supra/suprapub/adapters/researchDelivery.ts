/**
 * Research report delivery shared by the agent and workflow paths.
 * Kept in services so workflow residency can reuse delivery behavior
 * without importing the orchestrator's Durable Object composition.
 */
import type { DatabaseORM } from "../../../orm";
import type { Env } from "../../../types";
import { ETradeEmailTradingService } from "../../../trading";
import { deliverGatedSlack } from "./gatedSlackDelivery";
import { createStructuredLogger } from "../../../observability/structuredLogger";
import { createObservabilitySink } from "../../../observability/createObservabilityPorts";
import type { ExecutionContext } from "@supra/sec/doors/executionContext";
import type { UniversalEnvContext } from "../../../config/environment";

const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "services/researchDelivery",
});

/**
 * Issue #6892 — the narrow deps `deliverResearchReport` actually
 * consumes. The publish leg passes its full `ResearchPublishDeps`
 * (structurally compatible); the workflow-resident deliver stage
 * composes this from env + the D1 confirmations port, with no
 * agent context, no DO sql, no agent stub, and no ORM: the email
 * service sends through the EmailSender port and the webhook
 * service audits through the D1 port, so neither outbound path
 * uses the ORM it is constructed with.
 */
export interface ResearchDeliverDeps {
  env: Env;
  getReportDispatchHitl: () => Promise<boolean>;
  createReportConfirmation: (
    kind: "email" | "webhook",
    payloadJson: string,
    reportId?: string | null,
    createdBy?: string | null,
  ) => string | Promise<string>;
  /** Optional: the DO ORM the email/webhook services were built with. Absent in workflow residency. */
  getOrm?: () => DatabaseORM | undefined;
}

/**
 * Issue #6416 — the full delivery outcome: which channels fired, which
 * did not and why, whether the run was HITL-held (with its confirmation
 * id), and whether the PDF was attached. The deliver leg returns this
 * whole object instead of `emailed` alone: the leg previously dropped
 * every channel except email, and the stage artifact could never say
 * whether Slack posted, the webhook dispatched, or delivery was held.
 */
export interface ResearchDeliveryOutcome {
  emailed: boolean;
  slack: boolean;
  webhook: boolean;
  held: boolean;
  /** The HITL confirmation id, present only when held. */
  confirmationId?: string;
  /** The configured email recipient, when the email leg read one. */
  emailTo?: string | null;
  /** Whether the run PDF was fetched and attached to a channel. */
  pdfAttached: boolean;
  /** Per-channel failure reasons, present only for channels that did not fire. */
  reasons?: { slack?: string; email?: string; webhook?: string };
}

/**
 * #336: dispatch a research run's report through the #308 delivery seams
 * (Slack, email, webhook), delivering the canonical stored copy — never a
 * regenerated one. Respects the #277 HITL setting; attaches the run PDF
 * where the channel supports files; flags pre-entry-refresh outcomes.
 * Best-effort: delivery never fails the run.
 */
export async function deliverResearchReport(
  // #6983: the composed pair leads every handler signature (see runResearchAndPublish).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ResearchDeliverDeps,
  agent: {
    getResearchPdfByKey(k: string): Promise<{ bytes: Uint8Array; fileName: string } | null>;
    refreshIdeaQuotes(
      r: unknown,
      u?: string,
    ): Promise<Array<{ symbol: string; status: string; detail: string }>>;
    getResearchConfig(): Promise<{ autoEmail?: boolean; emailTo?: string }>;
  },
  report: {
    runId: string;
    trigger: string;
    createdAt: string;
    summary: string;
    ideas: Array<{
      rank: number;
      symbol: string;
      outlook: string;
      structure: string;
      score: number;
      thesis: string;
    }>;
    watchlist: Array<{ symbol: string }>;
    rejected: Array<unknown>;
    userLogin?: string;
  },
  opts: { reportId: string | null; pdfKey: string | null; trigger: string; userLogin: string },
): Promise<ResearchDeliveryOutcome> {
  void execution;
  void universal;
  const result: ResearchDeliveryOutcome = {
    emailed: false,
    slack: false,
    webhook: false,
    held: false,
    pdfAttached: false,
  };

  // Pre-entry refresh: flag ideas that moved or went stale.
  const refreshFlags = await agent.refreshIdeaQuotes(report as never, opts.userLogin);
  const flagLines = refreshFlags.map((f) => `⚠ ${f.symbol}: ${f.detail}`);

  // Delivery text from the canonical report.
  const ideaLines = report.ideas
    .slice(0, 5)
    .map(
      (i) => `• #${i.rank} ${i.symbol} (${i.outlook}, ${i.structure}, score ${i.score.toFixed(1)})`,
    );
  const text = [
    `🔬 Options research — ${report.trigger} run ${report.runId}`,
    report.summary,
    "",
    `Qualified ideas (${report.ideas.length}):`,
    ...ideaLines,
    ...(report.watchlist.length > 0
      ? ["", `Watchlist: ${report.watchlist.map((w) => w.symbol).join(", ")}`]
      : []),
    ...(flagLines.length > 0 ? ["", "Pre-entry refresh:", ...flagLines] : []),
    "",
    "Research only; no trades were placed.",
  ].join("\n");

  // #277 HITL: hold for approval instead of delivering.
  if (await deps.getReportDispatchHitl()) {
    try {
      // Issue #6416 — keep the confirmation id: the deliver leg returns
      // it so the stage artifact can name the hold instead of recording
      // three silent not-sents.
      result.confirmationId = await deps.createReportConfirmation(
        "email",
        JSON.stringify({
          kind: "research",
          runId: report.runId,
          reportId: opts.reportId,
          pdfKey: opts.pdfKey,
          trigger: opts.trigger,
          userLogin: opts.userLogin,
        }),
        opts.reportId,
        opts.userLogin,
      );
      result.held = true;
    } catch (err) {
      structuredLog.warn("researchPublish.research_hitl_hold_failed", {
        message: "[OrchestratorAgent] HITL hold failed:",
        error: err instanceof Error ? err.message : String(err),
      });
    }
    return result;
  }

  const pdf = opts.pdfKey ? await agent.getResearchPdfByKey(opts.pdfKey).catch(() => null) : null;
  // Issue #6416 — whether a channel could attach the PDF at all.
  result.pdfAttached = pdf !== null;
  const reportUrl = `${deps.env.APP_BASE_URL || "https://agent.openaimp.com"}/api/research/report.pdf${opts.pdfKey ? `?key=${encodeURIComponent(opts.pdfKey)}` : ""}`;

  // 1. Slack via the gated dispatch (#3177): the tenant gate refuses a
  // disabled Slack before any sender is attempted; otherwise the master
  // sender tries A2A first and falls back to direct (previously nothing
  // was sent at all when cfpay was unconfigured).
  try {
    const delivery = await deliverGatedSlack(deps.env, {
      userLogin: opts.userLogin,
      text,
      ...(pdf
        ? {
            pdf: {
              ...pdf,
              title: `Options research — ${report.trigger} ${report.createdAt.slice(0, 10)}`,
              comment: text,
            },
          }
        : {}),
    });
    result.slack = delivery.ok;
    if (!delivery.ok) {
      // Issue #6416 — name why Slack did not fire; the ledger reads this.
      result.reasons = { ...result.reasons, slack: delivery.error ?? "slack delivery refused" };
      structuredLog.warn("researchPublish.research_slack_delivery_failed", {
        message: "[OrchestratorAgent] Research Slack delivery failed:",
        error: delivery.error,
      });
    }
  } catch (err) {
    result.reasons = {
      ...result.reasons,
      slack: err instanceof Error ? err.message : String(err),
    };
    structuredLog.warn("researchPublish.research_slack_delivery_failed", {
      message: "[OrchestratorAgent] Research Slack delivery failed:",
      error: err instanceof Error ? err.message : String(err),
    });
  }

  // 2. Email (opt-in via research config), with PDF attachment.
  try {
    const cfg = await agent.getResearchConfig();
    // Issue #6416 — the recipient the email leg read, when it read one.
    result.emailTo = cfg.emailTo ?? null;
    if (!cfg.autoEmail) {
      result.reasons = { ...result.reasons, email: "email opt-in off" };
    } else if (!cfg.emailTo) {
      result.reasons = { ...result.reasons, email: "no recipient configured" };
    } else {
      const { validateEmailRecipient } = await import("@supra/sec");
      const check = validateEmailRecipient(cfg.emailTo, deps.env.EMAIL_TO_ALLOWED_DOMAINS);
      if (!check.ok) {
        result.reasons = { ...result.reasons, email: check.reason ?? "recipient rejected" };
      } else {
        const { getCfpayConfig, cfpaySendEmail, cfpaySendEmailWithAttachments } =
          await import("@supra/pay");
        const cfpay = getCfpayConfig(deps.env);
        const subject = `🔬 Options research — ${report.ideas.length} qualified idea(s)${flagLines.length > 0 ? " (⚠ refresh flags)" : ""}`;
        let sent = false;
        if (cfpay) {
          let r;
          if (pdf) {
            let binary = "";
            for (let i = 0; i < pdf.bytes.length; i += 8192)
              binary += String.fromCharCode(...pdf.bytes.subarray(i, i + 8192));
            r = await cfpaySendEmailWithAttachments(cfpay, {
              to: cfg.emailTo,
              subject,
              body: `${text}\n\nPDF report: ${reportUrl}`,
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
              cfg.emailTo,
              subject,
              `${text}\n\nPDF report: ${reportUrl}`,
            );
          }
          sent = r.ok;
        }
        if (!sent) {
          const emailService = new ETradeEmailTradingService(
            deps.env,
            deps.getOrm?.(),
            opts.userLogin,
          );
          sent = await emailService.sendOutboundEmail(
            cfg.emailTo,
            subject,
            `<p>${text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/\n/g, "<br/>")}</p>`,
            `${text}\n\nPDF report: ${reportUrl}`,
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
        }
        result.emailed = sent;
        // Issue #6416 — name why email did not fire; the ledger reads this.
        if (!sent) result.reasons = { ...result.reasons, email: "email send failed" };
      }
    }
  } catch (err) {
    result.reasons = {
      ...result.reasons,
      email: err instanceof Error ? err.message : String(err),
    };
    structuredLog.warn("researchPublish.research_email_delivery_failed", {
      message: "[OrchestratorAgent] Research email delivery failed:",
      error: err instanceof Error ? err.message : String(err),
    });
  }

  // 3. Webhook.
  try {
    const webhookUrl = (deps.env as any).OUTBOUND_WEBHOOK_URL;
    if (webhookUrl) {
      const { ETradeWebhookService } = await import("@supra/pub");
      const webhook = new ETradeWebhookService(deps.getOrm?.(), deps.env, opts.userLogin);
      await webhook.dispatchOutboundWebhook("research.completed", {
        runId: report.runId,
        trigger: report.trigger,
        qualified: report.ideas.length,
        watchlist: report.watchlist.length,
        rejected: report.rejected.length,
        refreshFlags,
        reportUrl,
        reportId: opts.reportId,
      });
      result.webhook = true;
    } else {
      // Issue #6416 — "not configured" is a named outcome, not a silence.
      result.reasons = { ...result.reasons, webhook: "not configured" };
    }
  } catch (err) {
    result.reasons = {
      ...result.reasons,
      webhook: err instanceof Error ? err.message : String(err),
    };
    structuredLog.warn("researchPublish.research_webhook_delivery_failed", {
      message: "[OrchestratorAgent] Research webhook delivery failed:",
      error: err instanceof Error ? err.message : String(err),
    });
  }

  return result;
}

/**
 * Issue #1123: the screener follow-up pipeline — one harmonized path by
 * which EVERY completed screener (stock or options) schedules its
 * follow-up work as tracked sub-jobs of the main job: report generation
 * (S2), channel deliveries (S3), lifecycle notifications (S4).
 *
 * This module is the pure core: the typed config, the run-outcome
 * record, the http-job adapter that recognizes screener completions, and
 * the planner that turns an outcome into sub-job specs. Execution lives
 * in the async-job executor (src/supra/supraflo/core/asyncJobs.ts),
 * which owns the job store; spawn points beyond the job executor (bus
 * sources) join in S5.
 *
 * Assessment alignment (archive/docs/Assessment.deprecated.md): email recipients are
 * allowlisted (cross-channel exfiltration), generation runs on the job
 * queue (CPU-heavy work off the request path), and every transition is
 * audited by the executor into mas_events.
 */

import type { AsyncJobChannel, AsyncJobSubmission, StageChainConfig } from "../../../types";
import type { LedgerLinkage, JobRunTrigger   } from "@supra/flo/data/ports/jobRunRecordPorts";
import type { OptionsPartialQualification } from "../../../trading";
import {
  formatTraceBlock,
  type ScreenerTrace,
} from "../../../services/screenerTrace";
import { codedMessage } from "../../../outcomes/outcomeAspects";
import {
  absoluteReportUrl,
  optionsReportUrl,
  screenerReportUrl,
} from "../../../services/screenerReportUrl";

/** Consolidation C4 (#1329): discovery + goal runs join the bridge, so
 *  the outcome kind covers them too. kindLabel (below) names each. */
export type ScreenerKind = "stock" | "options" | "discovery" | "goal";

export function screenerKindLabel(kind: ScreenerKind): string {
  switch (kind) {
    case "stock":
      return "Stock";
    case "options":
      return "Options";
    case "discovery":
      return "Discovery";
    case "goal":
      return "Goal";
  }
}

/**
 * Consolidation #1236 (discovery notifications): the email subject
 * for a followup delivery. Stock/options/goal keep exactly today's
 * subjects (goal still renders "Options", as the port's else branch
 * always did — this PR does not change goal behavior); discovery
 * renders "Discovery" instead of inheriting the "Options" fallback.
 */
export function followupDeliveryEmailSubject(outcome: ScreenerRunOutcome): string {
  const kindLabel = outcome.kind === "stock"
    ? "Stock"
    : outcome.kind === "discovery"
      ? "Discovery"
      : "Options";
  const scope = outcome.kind === "stock" ? outcome.universe : outcome.thesis;
  return `📊 ${kindLabel} Screen${scope ? ` [${scope}]` : ""} — ${outcome.matchedCount ?? "?"} matched`;
}

/** One standout opportunity, as carried for delivery content (S3). */
export interface ScreenerOutcomeOpportunity {
  symbol: string;
  companyName?: string;
  signal?: string;
  momentumScore?: number;
  lastPrice?: number;
  changePercent?: number;
}

/** The canonical record of a finished screener run, from any source. */
export interface ScreenerRunOutcome {
  kind: ScreenerKind;
  trigger: JobRunTrigger;
  success: boolean;
  /**
   * Issue #3121 S1 — the §4 consolidated-ledger linkage, where the
   * run's producer knows it. `scheduleId` is the originating
   * schedule (SDK schedule id / goal id / cron expression) when the
   * run was fired from one; `workflowId` is the workflow instance
   * when the run executed through one. Both are optional because no
   * producer stamps them yet — absent reads as an explicit null at
   * the bridge record, never a missing column. Threading the
   * originating ids from the firing into the outcome landed in
   * sub-issue #3313 (screenerOutcomeFromEvent /
   * screenerOutcomeFromRunResult stamp them from the event /
   * run-result record; the workflow path still cannot — see #3313's
   * [Out-of-Scope] sub-issue). The run's own async-job id is the
   * bridge record's main job id (see recordScreenerRunMainJob).
   */
  scheduleId?: string;
  workflowId?: string;
  /** Stored report artifact keys (one per universe for sharded runs). */
  pdfKeys: string[];
  pdfStatus?: "generated" | "failed" | "skipped";
  pdfError?: string;
  /** Issue #1191 (#1173 R3): the run's XLSX artifact, carried so
   *  deliveries attach text + PDF + XLSX (the pre-R3 outcome dropped
   *  it, which is why XLSX never reached email/Slack). */
  xlsxKey?: string;
  xlsxStatus?: "generated" | "failed" | "skipped";
  xlsxError?: string;
  /** Issue #1346: the run's CSV artifact, carried so the serve
   *  stage adopts it and deliveries attach text + PDF + XLSX + CSV. */
  csvKey?: string;
  csvStatus?: "generated" | "failed" | "skipped";
  csvError?: string;
  reportUrl?: string;
  matchedCount?: number;
  totalScanned?: number;
  universe?: string;
  thesis?: string;
  summary?: string;
  /** Top opportunities for delivery content (stock screens). */
  opportunities?: ScreenerOutcomeOpportunity[];
  /**
   * Issue #4436: the run's explicit data mode, carried from
   * the event / run result so the report body records the mode.
   */
  yahooDataMode?: import("../../../workflows/stockScreenPlanner").YahooDataMode;
  /** Per-task channel overrides (scheduled tasks may name their own
   *  recipients — the bus events carry them; S5b). Honored by the
   *  delivery planner/port; the email allowlist still applies. */
  emailTo?: string;
  slackChannel?: string;
  webhookUrl?: string;
  /** Stable per-run delivery id (dedupe for notifications/deliveries). */
  deliveryId?: string;
  /**
   * Issue #1718: the options run's partial qualification, when the scan
   * could not judge its whole requested universe. Carried so the
   * broadcast coverage floor can degrade (not success-broadcast)
   * below-floor runs at notification time. Stock/goal/discovery runs
   * never carry it, so their notifications are unchanged.
   */
  partial?: OptionsPartialQualification;
  /** Consolidation C3 (#1277): the schedule record's stage-chain
   *  config, when the run opted into stage-layered scheduling. The
   *  bridge stamps the chain's stage jobs from it; absent = the
   *  fused immediate chain (the degenerate case). */
  stageChain?: StageChainConfig;
  /** Consolidation C4 (#1329): the canonical mas_reports row this run
   *  published (discovery/goal runs, whose artifact is the canonical
   *  row rather than a PDF). The serve stage verifies this row. */
  canonicalReportId?: string;
  /**
   * Issue #2091: the chain's run timestamp + symbol list, carried so
   * the serve stage can record the run (canonical row + history row)
   * without re-deriving them. Absent on outcomes that predate #2091 —
   * the recorder skips those.
   */
  timestamp?: string;
  symbols?: string[];
  /** The scan-store run id this outcome is about, when the producing
   *  path carried it (run-result / HTTP options adapters). The serve
   *  recorder stamps it into the canonical body so
   *  mergeRunSummaries() can absorb the scan-store row into the
   *  canonical row instead of listing the run twice. Absent on
   *  outcomes that predate the stamp — the recorder skips it. */
  scanRunId?: string;
  /** Consolidation C4 (#1329): false when the run's delivery stays on
   *  its direct path and the chain must NOT plan deliveries (discovery
   *  chains before #1236 notifications — the chain covered generate +
   *  serve only). Absent/true = the chain delivers. Discovery chains
   *  flip to true in #1236 when the run carries stageChain (with a
   *  deliveryChannels allowlist from the task's own fields; an empty
   *  allowlist plans nothing). Goal chains flipped to true in #1236. */
  deliverViaChain?: boolean;
  /** Consolidation #1236: chain-delivery channel allowlist. When set,
   *  the delivery planner sends only to these channels — a goal chain
   *  mirrors its direct path's recipients instead of adding
   *  env-configured channels the direct path never used. Absent =
   *  config channels + per-task overrides (legacy). */
  deliveryChannels?: AsyncJobChannel[];
  error?: string;
  /** Issue #2216: the run's human-readable trace, rendered onto every
   *  outbound message for the run (failure legs, delivery legs) so a
   *  single message attributes its schedule, run, workflow, and stage. */
  trace?: ScreenerTrace;
  /** Issue #4608: resolved tenant id for the run, when known at outcome construction. */
  tenantId?: string | null;
  /** Issue #4608: optional tenant+run recipient binding verified at every delivery layer. */
  recipientBinding?: import("../adapters/channelRecipientVerification").ChannelRecipientBinding | null;
  /** Issue #4609 (G14): optional owner email bound to the run's tenant+owner, verified at delivery time. */
  ownerEmail?: string | null;
}

export interface ScreenerChannelConfig {
  configured: boolean;
  to?: string;
  channel?: string;
  url?: string;
}

export interface ScreenerFollowupConfig {
  enabled: boolean;
  reportEnabled: boolean;
  channels: Record<AsyncJobChannel, ScreenerChannelConfig>;
  /** Assessment rule: email may only go to allowlisted addresses. */
  emailAllowlist: string[];
  /** True when the allowlist was set explicitly (SCREENER_EMAIL_ALLOWLIST);
   *  an explicit list gates even per-task override recipients. */
  emailAllowlistExplicit: boolean;
}

function envFlag(env: Record<string, unknown>, name: string): boolean {
  const value = env[name];
  return typeof value === "string" && value.trim() !== "";
}

function envStr(env: Record<string, unknown>, name: string): string | undefined {
  const value = env[name];
  return typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;
}

export function resolveScreenerFollowupConfig(
  env: Record<string, unknown>,
): ScreenerFollowupConfig {
  const emailTo = envStr(env, "SCREENER_EMAIL_TO") ?? envStr(env, "OPTIONS_EMAIL_TO");
  const allowlistRaw = envStr(env, "SCREENER_EMAIL_ALLOWLIST");
  const emailAllowlist = allowlistRaw
    ? allowlistRaw.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean)
    : emailTo
      ? [emailTo.toLowerCase()]
      : [];
  return {
    enabled: envStr(env, "SCREENER_FOLLOWUPS") !== "off",
    reportEnabled: envStr(env, "SCREENER_FOLLOWUP_REPORT") !== "off",
    channels: {
      email: { configured: Boolean(emailTo), to: emailTo },
      slack: {
        configured:
          envFlag(env, "SLACK_WEBHOOK_URL") ||
          envFlag(env, "SCREENER_SLACK_CHANNEL") ||
          envFlag(env, "SLACK_CHANNEL"),
        channel: envStr(env, "SCREENER_SLACK_CHANNEL") ?? envStr(env, "SLACK_CHANNEL"),
      },
      webhook: {
        configured: envFlag(env, "SCREENER_WEBHOOK_URL"),
        url: envStr(env, "SCREENER_WEBHOOK_URL"),
      },
    },
    emailAllowlist,
    emailAllowlistExplicit: Boolean(allowlistRaw),
  };
}

/** True when an email recipient is permitted for screener delivery:
 *  the configured allowlist — plus, when no owner email or explicit
 *  allowlist is bound, the run's own per-task recipient (S5b).
 *  Issue #4609 (G14): when an ownerEmail is bound on the run/outcome,
 *  a schedule created with someone else's emailTo is refused at
 *  delivery time unless it matches ownerEmail or the explicit allowlist. */
export function isEmailAllowed(
  config: ScreenerFollowupConfig,
  address: string,
  outcome?: ScreenerRunOutcome,
  ownerEmail?: string | null,
): boolean {
  const normalized = address.trim().toLowerCase();
  if (!normalized) return false;
  const boundOwnerEmail = (ownerEmail ?? outcome?.ownerEmail)?.trim().toLowerCase();
  const allowlist = config.emailAllowlist ?? [];
  if (boundOwnerEmail) {
    if (normalized === boundOwnerEmail) return true;
    return Boolean(config.emailAllowlistExplicit) && allowlist.includes(normalized);
  }
  if (allowlist.includes(normalized)) return true;
  if (config.emailAllowlistExplicit) return false;
  return Boolean(outcome?.emailTo && outcome.emailTo.trim().toLowerCase() === normalized);
}

export type FollowupReportSubmission = Extract<
  AsyncJobSubmission,
  { capability: "followup.report" }
>;

export type FollowupDeliverySubmission = Extract<
  AsyncJobSubmission,
  { capability: "followup.deliver" }
>;

/** The report sub-job's result, as consumed by the delivery planner. */
export interface FollowupReportResult {
  status: "ready" | "skipped" | string;
  artifacts?: Array<{ key: string; fileName: string; kind?: "pdf" | "xlsx" | "csv" }>;
  reason?: string;
  /** Consolidation C4 (#1329): the canonical mas_reports row the serve
   *  stage verified. A ready result carrying it is deliverable content
   *  even with no file artifacts (goal chains, #1236). */
  canonicalReportId?: string;
}

const CHANNEL_ORDER: AsyncJobChannel[] = ["slack", "email", "webhook"];
const CHANNEL_LABEL: Record<AsyncJobChannel, string> = {
  slack: "Slack",
  email: "email",
  webhook: "webhook",
};

/** Display label for a channel ("Slack" / "email" / "webhook"). */
export function followupChannelLabel(channel: AsyncJobChannel): string {
  return CHANNEL_LABEL[channel];
}

/**
 * Issue #3121 S1 — the §4 linkage stamped into a follow-up
 * submission's payload (inventory §4 Q(c): every follow-up row
 * carries trigger, scheduleId, asyncJobId, workflowId). The step is
 * minted by the chain, so its trigger is `async-chain`;
 * `scheduleId`/`workflowId` are the run's (null when the run names
 * none); `asyncJobId` is the chain-parent main job id — the
 * follow-up's own id is minted at submit time and is the row's own
 * job_id, while parent_job_id already links the row to this parent.
 * Executors read their own payload keys; the extra top-level key is
 * inert to them. The payload is stored verbatim, so a retry resubmit
 * carries the linkage forward unchanged.
 */
export function followupLedgerLinkage(
  outcome: ScreenerRunOutcome,
  mainJobId: string,
): LedgerLinkage {
  return {
    trigger: "async-chain",
    scheduleId:
      typeof outcome.scheduleId === "string" && outcome.scheduleId
        ? outcome.scheduleId
        : null,
    asyncJobId: mainJobId,
    workflowId:
      typeof outcome.workflowId === "string" && outcome.workflowId
        ? outcome.workflowId
        : null,
  };
}

/**
 * Issue #1123 S3: when the report sub-job completes, plan one delivery
 * sub-job per configured channel, parented to the MAIN job (the tree
 * reads main → report / deliveries / notifications as siblings). A
 * skipped report still plans its deliveries, each carrying the skip
 * reason so the tree shows them completing as 'skipped' instead of
 * silently vanishing — and nothing is sent.
 */
/**
 * Issue #1228 (#1209 F2): the channels a run's deliver jobs will be
 * planned on — a channel counts when configured via env OR named by a
 * per-task override on the outcome (scheduled tasks, S5b), the same
 * precedence the legacy publishers applied. Shared by the delivery
 * planner and the lifecycle planner (which suppresses the text-only
 * 'completed' notify on exactly these channels: the delivery message
 * IS the completion message there).
 */
export function plannedDeliveryChannels(
  outcome: ScreenerRunOutcome,
  config: ScreenerFollowupConfig,
): AsyncJobChannel[] {
  if (!config.enabled) return [];
  const channels: AsyncJobChannel[] = [];
  for (const channel of CHANNEL_ORDER) {
    // Consolidation #1236: an outcome allowlist restricts the planner
    // to the run's own recipients (goal chains mirror their direct
    // path); env-configured channels outside it are not added.
    if (outcome.deliveryChannels && !outcome.deliveryChannels.includes(channel)) continue;
    const override = channel === "email"
      ? outcome.emailTo
      : channel === "slack"
        ? outcome.slackChannel
        : outcome.webhookUrl;
    if (config.channels[channel].configured || override) channels.push(channel);
  }
  return channels;
}

/** Consolidation C3 (#1277): chain context for one planning hop —
 *  the chain the stage jobs belong to and the predecessor's
 *  completion time the stage's delay counts from. */
export interface StageChainPlanContext {
  chainId: string;
  nowIso?: string;
}

export function stageRunAt(chain: StageChainPlanContext, delaySeconds: number | undefined): string {
  const base = chain.nowIso ? Date.parse(chain.nowIso) : Date.now();
  const from = Number.isFinite(base) ? base : Date.now();
  return new Date(from + Math.max(0, delaySeconds ?? 0) * 1000).toISOString();
}

export function planDeliveryFollowups(
  outcome: ScreenerRunOutcome,
  config: ScreenerFollowupConfig,
  reportResult: FollowupReportResult,
  mainJobId: string,
  userLogin: string,
  chain?: StageChainPlanContext,
): FollowupDeliverySubmission[] {
  if (!config.enabled) return [];
  // Consolidation C4 (#1329): a run whose delivery stays on its direct
  // path plans no chain deliveries — the chain covers generate + serve.
  if (outcome.deliverViaChain === false) return [];
  const kindLabel = screenerKindLabel(outcome.kind);
  const artifacts = reportResult.artifacts ?? [];
  // Consolidation #1236: a ready result whose serve stage verified a
  // canonical row is deliverable content (the canonical row IS the
  // artifact for goal chains) — no "no artifact" skipReason. A ready
  // result with neither artifacts nor a verified row keeps the
  // undeliverable notice; a skipped report keeps its reason.
  const skipReason = reportResult.status === "skipped"
    ? reportResult.reason || "Report was skipped."
    : artifacts.length === 0 && !reportResult.canonicalReportId
      ? "Report produced no artifact to deliver."
      : undefined;
  const specs: FollowupDeliverySubmission[] = [];
  for (const channel of plannedDeliveryChannels(outcome, config)) {
    specs.push({
      capability: "followup.deliver",
      payload: {
        outcome,
        userLogin,
        channel,
        artifacts,
        skipReason,
        ledgerLinkage: followupLedgerLinkage(outcome, mainJobId),
      },
      parentJobId: mainJobId,
      jobKind: "delivery",
      channel,
      displayName: `Deliver by ${CHANNEL_LABEL[channel]} — ${kindLabel} screen`,
      // Consolidation C3 (#1277): in chain mode the delivery is the
      // chain's deliver stage, deferred by its own delay. Without a
      // chain context the spec is byte-identical to the legacy one.
      ...(chain && outcome.stageChain
        ? {
            stage: "deliver" as const,
            chainId: chain.chainId,
            runAt: stageRunAt(chain, outcome.stageChain.deliverDelaySeconds),
          }
        : {}),
    });
  }
  return specs;
}

export type FollowupNotifySubmission = Extract<
  AsyncJobSubmission,
  { capability: "followup.notify" }
>;

/** Lifecycle transitions that emit notification sub-jobs (S4). */
export type FollowupLifecycleEvent = "started" | "completed" | "failed" | "delivered";

const NOTIFICATION_CHANNELS: AsyncJobChannel[] = ["slack", "email"];
const EVENT_LABEL: Record<FollowupLifecycleEvent, string> = {
  started: "screen started",
  completed: "screen completed",
  failed: "screen failed",
  delivered: "report delivered",
};

/**
 * Issue #1123 S4: plan the notification sub-jobs for one lifecycle
 * transition — Slack + email only (the webhook is a delivery
 * channel). Each transition is planned exactly once by the executor
 * that claims the job, so (main job, event, channel) is the natural
 * dedupe key; no duplicates by construction.
 */
export function planLifecycleNotifications(
  event: FollowupLifecycleEvent,
  outcome: ScreenerRunOutcome,
  config: ScreenerFollowupConfig,
  mainJobId: string,
  userLogin: string,
  detail?: string,
  options?: { suppressChannels?: readonly AsyncJobChannel[] },
): FollowupNotifySubmission[] {
  if (!config.enabled) return [];
  const specs: FollowupNotifySubmission[] = [];
  for (const channel of NOTIFICATION_CHANNELS) {
    // Issue #1228 (#1209 F2): on 'completed', channels that will
    // receive a deliver job get NO text-only notify — the delivery
    // message (text + artifacts, or the held / undeliverable notice
    // the deliver executor sends) is the completion message there.
    // Callers pass plannedDeliveryChannels(...) only when the report
    // chain will actually run for the run.
    // Issue #7165 (SupraPub): the same rule holds for 'delivered' —
    // a channel that just received the delivery gets NO "delivered
    // via <channel>" notification on that same channel (the delivery
    // IS the message there); the other channels are still told.
    // Callers pass the delivered channel(s) as suppressChannels.
    // 'failed' is untouched: a failed run's notification is never
    // suppressed by a delivery that may not have happened.
    if (
      (event === "completed" || event === "delivered") &&
      options?.suppressChannels?.includes(channel)
    )
      continue;
    // Issue #1191 (#1173 R3): a per-task override destination counts
    // for notifications too (mirroring the delivery planner) — a
    // scheduled task that names its own Slack channel / email
    // recipient hears about failures there, not only via env config.
    const override = channel === "email" ? outcome.emailTo : outcome.slackChannel;
    if (!config.channels[channel].configured && !override) continue;
    specs.push({
      capability: "followup.notify",
      payload: {
        event,
        outcome,
        userLogin,
        channel,
        detail,
        ledgerLinkage: followupLedgerLinkage(outcome, mainJobId),
      },
      parentJobId: mainJobId,
      jobKind: "notification",
      channel,
      displayName: `Notify: ${EVENT_LABEL[event]} via ${CHANNEL_LABEL[channel]}`,
    });
  }
  return specs;
}

/**
 * Issue #1718: the single broadcast coverage floor for options runs.
 * A partial run below this fraction of its requested universe evaluated
 * must NOT be broadcast as a success ("✅ Screen completed" + report
 * link) on any notification surface — its notification degrades instead
 * (formatDegradedCoverageNotice). The run record and report are still
 * persisted as evidence; only the broadcast changes. Owner-adjustable:
 * change this one constant, not the call sites.
 */
export const OPTIONS_BROADCAST_COVERAGE_FLOOR = 0.5;

/** True when a partial qualification sits below the broadcast floor.
 *  No partial (complete coverage) or an empty universe never degrades. */
export function optionsCoverageBelowBroadcastFloor(
  partial: OptionsPartialQualification | undefined,
): boolean {
  if (!partial || partial.consideredCount <= 0) return false;
  return partial.evaluatedCount / partial.consideredCount < OPTIONS_BROADCAST_COVERAGE_FLOOR;
}

/**
 * Issue #1718: the degraded notice replacing a success broadcast for a
 * below-floor partial run. Names coverage (evaluated of considered,
 * failures, truncated) and the top skip reason when stamped. Deliberately
 * carries no success mark, no "completed" text, and no report link — the
 * report stays stored as evidence, it is just not broadcast.
 */
export function formatDegradedCoverageNotice(
  partial: OptionsPartialQualification,
  kindLabel: string,
  scope?: string,
): string {
  const parts = [
    `⚠️ ${kindLabel}${scope ? ` — ${scope}` : ""}: degraded coverage — ${partial.evaluatedCount} of ${partial.consideredCount} underlyings evaluated (${partial.coverageErrors} failures, ${partial.truncatedCount} truncated).`,
  ];
  if (partial.topSkipReason) {
    parts.push(
      `Top skip reason: "${partial.topSkipReason}"${partial.topSkipCount ? ` (${partial.topSkipCount} symbols)` : ""}.`,
    );
  }
  parts.push(
    `No report broadcast: coverage is below the ${Math.round(OPTIONS_BROADCAST_COVERAGE_FLOOR * 100)}% broadcast floor. The run record and report remain stored as evidence.`,
  );
  return parts.join(" ");
}

/** Notification text for one lifecycle transition. */
export function formatLifecycleNotification(
  event: FollowupLifecycleEvent,
  outcome: ScreenerRunOutcome,
  detail?: string,
): string {
  const kindLabel = `${screenerKindLabel(outcome.kind)} screen`;
  const scope = outcome.kind === "stock" ? outcome.universe : outcome.thesis;
  const scopeText = scope ? ` — ${scope}` : "";
  switch (event) {
    case "started":
      return `🔔 ${kindLabel}${scopeText} started`;
    case "completed":
      // Issue #1718: a below-floor options partial never posts as a
      // success — the degraded notice replaces the completed text on
      // every channel the notify job reaches. Other kinds carry no
      // partial, so their completed text is byte-identical to before.
      if (outcome.kind === "options" && optionsCoverageBelowBroadcastFloor(outcome.partial)) {
        return formatDegradedCoverageNotice(outcome.partial!, kindLabel, scope);
      }
      return `✅ Screen completed\n${formatFollowupDeliveryText(outcome)}`;
    case "failed": {
      // Issue #1252 (#1173 R4): run failures carry the catalog code
      // (FAILURE_SCREEN_RUN_FAILED) in the notification, as in the job record.
      // Issue #2248 (AOP P1): the code renders FROM the catalog via
      // codedMessage — not a hand-built literal — so the failure
      // email (notify subject = first line) and the Slack failed leg
      // carry the same catalog message. The #2216 trace behavior is
      // preserved: the trace block still appends when carried.
      const traceBlock = formatTraceBlock(outcome.trace);
      const detail = `${kindLabel}${scopeText}${outcome.error ? ` — ${outcome.error}` : ""}`;
      return `❌ ${codedMessage("FAILURE_SCREEN_RUN_FAILED", detail)}${traceBlock ? `\n${traceBlock}` : ""}`;
    }
    case "delivered":
      return `📬 Report delivered${detail ? ` ${detail}` : ""} — ${kindLabel}${scopeText}${outcome.reportUrl ? `\n📄 Report: ${outcome.reportUrl}` : ""}`;
  }
}

/**
 * Issue #1191 (#1173 R3): the announcement sent when the #277 gate
 * holds a delivery — before R3 a held delivery was silent, which is
 * how completed runs on 2026-10-23 produced no message of any kind.
 */
export function formatHeldNotification(
  outcome: ScreenerRunOutcome,
  options?: { expiresAtIso?: string },
): string {
  const kindLabel = `${screenerKindLabel(outcome.kind)} screen`;
  const scope = outcome.kind === "stock" ? outcome.universe : outcome.thesis;
  const lines = [
    `⏸️ ${kindLabel}${scope ? ` — ${scope}` : ""} completed — delivery held for approval`,
    "",
    formatFollowupDeliveryText(outcome),
    ...(outcome.reportUrl ? ["", `📄 Report: ${outcome.reportUrl}`] : []),
    "",
    "The report (text + PDF + XLSX) is ready but the report-dispatch confirmation gate (#277) is on. Approve it in the Reports panel's pending-review list to send." +
      (options?.expiresAtIso
        ? ` The held delivery expires ${options.expiresAtIso} — approve before then or it is discarded unsent.`
        : ""),
  ];
  return lines.join("\n");
}

/**
 * Issue #1228 (#1209 F2): the message a deliver job sends when the
 * report produced nothing deliverable — the completion text plus the
 * reason, so a channel whose 'completed' notify was suppressed in
 * favor of the delivery still hears the outcome (with why no report
 * is attached) instead of going silent.
 */
export function formatUndeliverableNotification(outcome: ScreenerRunOutcome, reason: string): string {
  // Issue #1718: same floor as the completed notice — a below-floor
  // partial must not post a success header through this surface either.
  if (outcome.kind === "options" && optionsCoverageBelowBroadcastFloor(outcome.partial)) {
    const kindLabel = `${screenerKindLabel(outcome.kind)} screen`;
    return formatDegradedCoverageNotice(outcome.partial!, kindLabel, outcome.thesis);
  }
  return `✅ Screen completed\n${formatFollowupDeliveryText(outcome)}\n⚠️ No report is attached: ${reason}`;
}

/** Delivery/notification text for a run outcome (S3; reused by S4). */
export function formatFollowupDeliveryText(outcome: ScreenerRunOutcome): string {
  const kindLabel = `${screenerKindLabel(outcome.kind)} screen`;
  const scope = outcome.kind === "stock" ? outcome.universe : outcome.thesis;
  const lines: string[] = [
    `📊 ${kindLabel}${scope ? ` — ${scope}` : ""}`,
  ];
  if (outcome.matchedCount !== undefined || outcome.totalScanned !== undefined) {
    lines.push(`${outcome.matchedCount ?? "?"} matched · ${outcome.totalScanned ?? "?"} scanned`);
  }
  if (outcome.summary) lines.push(outcome.summary);
  if (outcome.opportunities && outcome.opportunities.length > 0) {
    lines.push("");
    for (const opp of outcome.opportunities.slice(0, 10)) {
      const price = opp.lastPrice !== undefined ? ` @ $${opp.lastPrice}` : "";
      const change = opp.changePercent !== undefined ? ` (${opp.changePercent > 0 ? "+" : ""}${opp.changePercent}%)` : "";
      lines.push(`• ${opp.symbol}${opp.companyName ? ` — ${opp.companyName}` : ""}${opp.signal ? ` [${opp.signal}]` : ""}${price}${change}`);
    }
  }
  if (outcome.reportUrl) {
    lines.push("", `📄 Report: ${outcome.reportUrl}`);
  }
  return lines.join("\n");
}

/**
 * Issue #1123 S5b: adapt a screener bus event (the scheduled tasks'
 * publish shape) into the canonical outcome.
 */


export { screenerOutcomeFromEvent, screenerOutcomeFromRunResult, planInitialFollowups, resolveHttpJobChain, screenerKindForPath, type HttpOutcomeAdapter, registerHttpOutcomeAdapter, screenerOutcomeFromHttpJob } from "./screenerOutcomeAdapters";

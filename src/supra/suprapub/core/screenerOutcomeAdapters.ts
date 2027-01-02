/** Screener outcome adapters (split from screenerFollowups.ts, #8446). */
import { screenerKindLabel, followupLedgerLinkage, stageRunAt, type ScreenerRunOutcome, type ScreenerKind, type ScreenerFollowupConfig, type StageChainPlanContext, type FollowupReportSubmission, type ScreenerOutcomeOpportunity } from "./screenerFollowups";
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

export function screenerOutcomeFromEvent(
  event: import("../../../events/screenerEvents").ScreenerEvent,
  appBaseUrl?: string,
): ScreenerRunOutcome {
  const trigger = event.trigger === "manual" ? "manual" : "scheduled";
  switch (event.type) {
    case "screener.completed":
      return {
        kind: "stock",
        trigger,
        success: true,
        pdfKeys: event.pdfKey ? [event.pdfKey] : [],
        pdfStatus: event.pdfStatus,
        pdfError: event.pdfError,
        xlsxKey: event.xlsxKey,
        xlsxStatus: event.xlsxStatus,
        xlsxError: event.xlsxError,
        csvKey: event.csvKey,
        csvStatus: event.csvStatus,
        csvError: event.csvError,
        reportUrl: event.pdfKey ? screenerReportUrl(appBaseUrl, event.pdfKey) : undefined,
        matchedCount: event.matchedCount,
        totalScanned: event.totalScanned,
        universe: event.universe,
        opportunities: asOpportunities(event.opportunities as unknown),
        yahooDataMode: event.yahooDataMode,
        emailTo: event.emailTo,
        slackChannel: event.slackChannel,
        webhookUrl: event.webhookUrl,
        deliveryId: event.deliveryId,
        stageChain: event.stageChain,
        // Issue #3313: the originating ids ride the event so the
        // outcome joins the bridge record to its schedule/workflow.
        scheduleId: event.scheduleId,
        workflowId: event.workflowId,
      };
    case "screener.failed":
      return {
        kind: "stock",
        trigger,
        success: false,
        pdfKeys: [],
        universe: event.universe,
        emailTo: event.emailTo,
        slackChannel: event.slackChannel,
        webhookUrl: event.webhookUrl,
        deliveryId: event.deliveryId,
        stageChain: event.stageChain,
        scheduleId: event.scheduleId,
        workflowId: event.workflowId,
        error: event.error,
      };
    case "options.completed":
      return {
        kind: "options",
        trigger,
        success: true,
        // Consolidation C4 (#1329): the options run's PDF key rides
        // the event now, so a chained options run's serve stage can
        // adopt the same artifact its direct path used to deliver —
        // and the chain, not the direct path, delivers in chain mode.
        pdfKeys: event.pdfKey ? [event.pdfKey] : [],
        pdfStatus: event.pdfStatus,
        pdfError: event.pdfError,
        // Options run-record fix: carry every produced format (and its failure)
        // into the recorded outcome — the job-tree outcome is what
        // Workflow Runs reads its artifact list from.
        xlsxKey: event.xlsxKey,
        xlsxStatus: event.xlsxStatus,
        xlsxError: event.xlsxError,
        csvKey: event.csvKey,
        csvStatus: event.csvStatus,
        csvError: event.csvError,
        reportUrl: event.reportUrl
          ? absoluteReportUrl(appBaseUrl, event.reportUrl)
          : undefined,
        // The options event names matches "withTrades"; the ledger
        // calls the same fact matchedCount. Dropping it rendered every
        // options run with a null match count.
        matchedCount: event.withTrades,
        totalScanned: event.totalScanned,
        thesis: event.thesis,
        summary: event.summary,
        stageChain: event.stageChain,
        // Issue #3313: the originating ids ride the event (see the
        // stock completed branch).
        scheduleId: event.scheduleId,
        workflowId: event.workflowId,
        // Issue #1718: the qualification rides the event so the
        // lifecycle completed notice can apply the broadcast floor.
        partial: event.partial,
      };
    case "options.failed":
      return {
        kind: "options",
        trigger,
        success: false,
        pdfKeys: [],
        thesis: event.thesis,
        error: event.error,
        stageChain: event.stageChain,
        scheduleId: event.scheduleId,
        workflowId: event.workflowId,
      };
  }
}

/**
 * Issue #1123 S5a: adapt a run-result object (ScreenerRunResult from
 * the agent/routes, or the options screen's result fields) into the
 * canonical outcome — the bridge entry for sources that did not run
 * as async jobs.
 */
export function screenerOutcomeFromRunResult(
  kind: ScreenerKind,
  result: Record<string, unknown>,
  appBaseUrl?: string,
): ScreenerRunOutcome {
  // Issue #2545: an explicit generatePdf:false on the run result is a
  // DELIVERY-projection instruction (the manual route stamps it from
  // the caller's delivery selection): the outcome carries no report
  // artifacts, so deliveries send text without attachments. The run
  // record itself — and its stored report — are untouched.
  const includeReportArtifacts = result.generatePdf !== false;
  const pdfKey = includeReportArtifacts && typeof result.pdfKey === "string" ? result.pdfKey : undefined;
  const reportUrl = !includeReportArtifacts
    ? undefined
    : typeof result.reportUrl === "string"
      ? absoluteReportUrl(appBaseUrl, result.reportUrl)
      : pdfKey
        ? kind === "stock"
          ? screenerReportUrl(appBaseUrl, pdfKey)
          : optionsReportUrl(appBaseUrl, pdfKey)
        : undefined;
  return {
    kind,
    trigger: result.trigger === "scheduled" ? "scheduled" : "manual",
    success: result.success !== false,
    pdfKeys: pdfKey ? [pdfKey] : [],
    pdfStatus: !includeReportArtifacts
      ? "skipped"
      : result.pdfStatus === "generated" || result.pdfStatus === "failed" || result.pdfStatus === "skipped"
        ? result.pdfStatus
        : pdfKey
          ? "generated"
          : undefined,
    pdfError: includeReportArtifacts && typeof result.pdfError === "string" ? result.pdfError : undefined,
    xlsxKey: includeReportArtifacts && typeof result.xlsxKey === "string" ? result.xlsxKey : undefined,
    xlsxStatus: includeReportArtifacts && (result.xlsxStatus === "generated" || result.xlsxStatus === "failed" || result.xlsxStatus === "skipped")
      ? result.xlsxStatus
      : undefined,
    xlsxError: includeReportArtifacts && typeof result.xlsxError === "string" ? result.xlsxError : undefined,
    csvKey: includeReportArtifacts && typeof result.csvKey === "string" ? result.csvKey : undefined,
    csvStatus: includeReportArtifacts && (result.csvStatus === "generated" || result.csvStatus === "failed" || result.csvStatus === "skipped")
      ? result.csvStatus
      : undefined,
    csvError: includeReportArtifacts && typeof result.csvError === "string" ? result.csvError : undefined,
    reportUrl,
    matchedCount: asNumber(result.matchedCount),
    totalScanned: asNumber(result.totalScanned) ?? asNumber(result.totalUnderlyingsScanned),
    universe: typeof result.universe === "string" ? result.universe : undefined,
    thesis: typeof result.thesis === "string" ? result.thesis : undefined,
    summary: typeof result.summary === "string" ? result.summary : undefined,
    opportunities: asOpportunities(result.opportunities),
    yahooDataMode: asYahooDataMode(result.yahooDataMode),
    ...(typeof result.scanRunId === "string" && result.scanRunId ? { scanRunId: result.scanRunId } : {}),
    // Issue #3313: the originating ids ride the run-result record
    // (producers that know them stamp them; a record with none
    // keeps the outcome unjoined and the bridge stamps nulls).
    ...(typeof result.scheduleId === "string" && result.scheduleId ? { scheduleId: result.scheduleId } : {}),
    ...(typeof result.workflowId === "string" && result.workflowId ? { workflowId: result.workflowId } : {}),
    ...(typeof result.emailTo === "string" && result.emailTo.trim() !== "" ? { emailTo: result.emailTo.trim() } : {}),
    // Issue #2545: the manual route's delivery selection rides the
    // enriched run result — the same per-task overrides the scheduled
    // path's bus events carry into this outcome (S5b), plus the
    // channel allowlist an explicit selection stamps (#1236 field).
    ...(typeof result.slackChannel === "string" && result.slackChannel.trim() !== "" ? { slackChannel: result.slackChannel.trim() } : {}),
    ...(typeof result.webhookUrl === "string" && result.webhookUrl.trim() !== "" ? { webhookUrl: result.webhookUrl.trim() } : {}),
    ...(Array.isArray(result.deliveryChannels)
      ? {
          deliveryChannels: result.deliveryChannels.filter(
            (c): c is AsyncJobChannel => c === "slack" || c === "email" || c === "webhook",
          ),
        }
      : {}),
    error: typeof result.error === "string" ? result.error : undefined,
    partial: asPartialQualification(result.partial),
  };
}

/**
 * The initial plan for a completed run: exactly one report sub-job.
 * Deliveries are planned when the report completes (S3) and lifecycle
 * notifications at their transitions (S4) — the chain keeps each step
 * dependent on the artifact it consumes instead of racing siblings.
 */
export function planInitialFollowups(
  outcome: ScreenerRunOutcome,
  config: ScreenerFollowupConfig,
  mainJobId: string,
  userLogin: string,
  chain?: StageChainPlanContext,
): FollowupReportSubmission[] {
  if (!config.enabled || !config.reportEnabled || !outcome.success) return [];
  const kindLabel = screenerKindLabel(outcome.kind);
  const scope = outcome.kind === "stock" ? outcome.universe : outcome.thesis;
  // Consolidation C3 (#1277): in chain mode the report job is the
  // chain's serve stage — deferred by its own delay, with the chain
  // config riding its payload so the deliver hop planned at its
  // completion reads its delay from the completed stage's record.
  // Without a chain context the spec is byte-identical to the
  // legacy one (the degenerate case).
  const chained = chain && outcome.stageChain ? chain : undefined;
  return [
    {
      capability: "followup.report",
      payload: {
        outcome,
        userLogin,
        ledgerLinkage: followupLedgerLinkage(outcome, mainJobId),
        ...(chained
          ? { stageChain: outcome.stageChain, chainId: chained.chainId }
          : {}),
      },
      parentJobId: mainJobId,
      jobKind: "report",
      displayName: `Generate report — ${kindLabel} screen${scope ? ` (${scope})` : ""}`,
      ...(chained
        ? {
            stage: "serve" as const,
            chainId: chained.chainId,
            runAt: stageRunAt(chained, outcome.stageChain?.serveDelaySeconds),
          }
        : {}),
    },
  ];
}

/**
 * Consolidation C4 (#1329): the chain context of a staged http.request
 * job — a job submitted as a chain's generate stage (stage +
 * chain_id on the row) whose payload carries the stageChain config.
 * Undefined unless all three are present: an unstaged job, or a staged
 * job without a config, plans the legacy immediate chain. The executor
 * completion hook resolves this and hands the context to the planners;
 * only recognized screener completions yield an outcome to plan from,
 * so a generic http job gains chain identity + generate-stage status
 * while serve/deliver planning for arbitrary routes applies only when
 *  a registered outcome adapter produces an outcome for the route
 *  (#1236); unregistered routes keep the legacy chain.
 */
export function resolveHttpJobChain(
  job: { stage?: string | null; chainId?: string | null },
  payload: { stageChain?: StageChainConfig },
): { chainId: string; stageChain: StageChainConfig } | undefined {
  if (job.stage !== "generate") return undefined;
  if (typeof job.chainId !== "string" || !job.chainId) return undefined;
  if (!payload.stageChain || typeof payload.stageChain !== "object") return undefined;
  return { chainId: job.chainId, stageChain: payload.stageChain };
}

/** Path recognition for screener main-jobs among http.request jobs. */
export function screenerKindForPath(pathAndQuery: string): ScreenerKind | null {
  const path = pathAndQuery.split("?")[0];
  if (path.endsWith("/etrade/screen")) return "stock";
  if (path.endsWith("/trading/options/screen")) return "options";
  return null;
}

function pdfKeyFromReportUrl(reportUrl: unknown): string | undefined {
  if (typeof reportUrl !== "string") return undefined;
  const match = reportUrl.match(/[?&]key=([^&]+)/);
  return match ? decodeURIComponent(match[1]) : undefined;
}

function asNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

/**
 * Issue #1718: accept only a well-shaped partial qualification from an
 * untyped run result — a malformed stamp must not arm the floor (nor
 * crash the bridge); it is dropped, leaving today's behavior.
 */
function asPartialQualification(value: unknown): OptionsPartialQualification | undefined {
  if (!value || typeof value !== "object") return undefined;
  const p = value as Record<string, unknown>;
  const evaluatedCount = asNumber(p.evaluatedCount);
  const consideredCount = asNumber(p.consideredCount);
  const coverageErrors = asNumber(p.coverageErrors);
  const truncatedCount = asNumber(p.truncatedCount);
  if (
    evaluatedCount === undefined ||
    consideredCount === undefined ||
    coverageErrors === undefined ||
    truncatedCount === undefined
  ) {
    return undefined;
  }
  return {
    evaluatedCount,
    consideredCount,
    coverageErrors,
    truncatedCount,
    ...(typeof p.topSkipReason === "string" && p.topSkipReason ? { topSkipReason: p.topSkipReason } : {}),
    ...(asNumber(p.topSkipCount) !== undefined ? { topSkipCount: asNumber(p.topSkipCount)! } : {}),
  };
}

function asOpportunities(value: unknown): ScreenerOutcomeOpportunity[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const out: ScreenerOutcomeOpportunity[] = [];
  for (const item of value as Array<Record<string, unknown>>) {
    if (!item || typeof item.symbol !== "string") continue;
    out.push({
      symbol: item.symbol,
      companyName: typeof item.companyName === "string" ? item.companyName : undefined,
      signal: typeof item.signal === "string" ? item.signal : undefined,
      momentumScore: asNumber(item.momentumScore),
      lastPrice: asNumber(item.lastPrice),
      changePercent: asNumber(item.changePercent),
    });
  }
  return out.length > 0 ? out : undefined;
}

/** Issue #1527: validate a provider-fallback marker off an untyped run result. */
function asYahooDataMode(
  value: unknown,
): import("../../../workflows/stockScreenPlanner").YahooDataMode | undefined {
  return value === "gap-fill" || value === "full-dataset" ? value : undefined;
}

/**
 * Consolidation #1236: opt-in outcome adapters for arbitrary
 * http.request routes. screenerKindForPath recognizes only the two
 * screener routes; a route outside them has no outcome semantics the
 * pipeline may invent (what "success" means for an arbitrary POST is
 * the route owner's design decision). A route owner registers an
 * adapter — a path matcher plus an extractor from (status, parsed
 * body) to the canonical outcome — and screenerOutcomeFromHttpJob
 * consults adapters, in registration order, only when no builtin kind
 * matches. Unregistered routes keep the legacy chain (null: no
 * follow-ups). Adapters are code, not config: registering one is a
 * deliberate per-route decision, recorded with the route owner.
 */
export interface HttpOutcomeAdapter {
  match: (pathAndQuery: string) => boolean;
  adapt: (input: {
    pathAndQuery: string;
    responseStatus: number | undefined;
    body: Record<string, unknown>;
  }) => ScreenerRunOutcome | null;
}

const httpOutcomeAdapters: HttpOutcomeAdapter[] = [];

export function registerHttpOutcomeAdapter(adapter: HttpOutcomeAdapter): void {
  httpOutcomeAdapters.push(adapter);
}

/**
 * Adapt a completed http.request job (path, response status, body) into
 * the canonical outcome. Returns null when the job is not a screener
 * completion or the body is unparseable — follow-ups simply don't apply.
 */
export function screenerOutcomeFromHttpJob(
  pathAndQuery: string,
  responseStatus: number | undefined,
  bodyText: string,
): ScreenerRunOutcome | null {
  const kind = screenerKindForPath(pathAndQuery);
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(bodyText) as Record<string, unknown>;
  } catch {
    return null;
  }
  // Consolidation #1236: builtins win; adapters cover only routes no
  // builtin recognizes. An adapter that declines (null) leaves the job
  // without follow-ups — the same as an unregistered route.
  if (!kind) {
    for (const adapter of httpOutcomeAdapters) {
      if (!adapter.match(pathAndQuery)) continue;
      const adapted = adapter.adapt({ pathAndQuery, responseStatus, body });
      if (adapted) return adapted;
    }
    return null;
  }
  const failed = (responseStatus !== undefined && responseStatus >= 400) || typeof body.error === "string";
  if (failed) {
    return {
      kind,
      trigger: "manual",
      success: false,
      pdfKeys: [],
      error: typeof body.error === "string" ? body.error : `screen request failed (${responseStatus})`,
    };
  }
  if (kind === "stock") {
    if (body.sharded === true && Array.isArray(body.universes)) {
      const shards = body.universes as Array<Record<string, unknown>>;
      const pdfKeys = shards
        .map((s) => (typeof s.pdfKey === "string" ? s.pdfKey : pdfKeyFromReportUrl(s.reportUrl)))
        .filter((k): k is string => Boolean(k));
      const shardOpportunities = shards.flatMap((s) => asOpportunities(s.opportunities) ?? []);
      return {
        kind,
        trigger: "manual",
        success: shards.some((s) => s.success !== false),
        pdfKeys,
        pdfStatus: pdfKeys.length > 0 ? "generated" : undefined,
        matchedCount: shards.reduce((n, s) => n + (asNumber(s.matchedCount) ?? 0), 0),
        totalScanned: shards.reduce((n, s) => n + (asNumber(s.totalScanned) ?? 0), 0),
        universe: "ALL",
        opportunities: shardOpportunities.length > 0 ? shardOpportunities : undefined,
        reportUrl: typeof body.reportUrl === "string" ? body.reportUrl : undefined,
      };
    }
    const pdfKey = typeof body.pdfKey === "string" ? body.pdfKey : pdfKeyFromReportUrl(body.reportUrl);
    return {
      kind,
      trigger: "manual",
      success: true,
      pdfKeys: pdfKey ? [pdfKey] : [],
      pdfStatus: body.pdfStatus === "generated" || body.pdfStatus === "failed" || body.pdfStatus === "skipped"
        ? body.pdfStatus
        : pdfKey
          ? "generated"
          : undefined,
      pdfError: typeof body.pdfError === "string" ? body.pdfError : undefined,
      xlsxKey: typeof body.xlsxKey === "string" ? body.xlsxKey : undefined,
      xlsxStatus: body.xlsxStatus === "generated" || body.xlsxStatus === "failed" || body.xlsxStatus === "skipped"
        ? body.xlsxStatus
        : undefined,
      xlsxError: typeof body.xlsxError === "string" ? body.xlsxError : undefined,
      matchedCount: asNumber(body.matchedCount),
      totalScanned: asNumber(body.totalScanned),
      universe: typeof body.universe === "string" ? body.universe : undefined,
      opportunities: asOpportunities(body.opportunities),
      reportUrl: typeof body.reportUrl === "string" ? body.reportUrl : undefined,
    };
  }
  const data = (body.data ?? {}) as Record<string, unknown>;
  const pdfKey = typeof body.pdfKey === "string" ? body.pdfKey : pdfKeyFromReportUrl(body.reportUrl);
  const statusOf = (v: unknown): "generated" | "failed" | "skipped" | undefined =>
    v === "generated" || v === "failed" || v === "skipped" ? v : undefined;
  const strOf = (v: unknown): string | undefined => (typeof v === "string" && v ? v : undefined);
  const xlsxKey = strOf(body.xlsxKey) ?? strOf(data.xlsxKey);
  const csvKey = strOf(body.csvKey) ?? strOf(data.csvKey);
  return {
    kind,
    trigger: "manual",
    success: true,
    pdfKeys: pdfKey ? [pdfKey] : [],
    pdfStatus: statusOf(body.pdfStatus) ?? (pdfKey ? "generated" : undefined),
    pdfError: strOf(body.pdfError) ?? strOf(data.pdfError),
    xlsxKey,
    xlsxStatus: statusOf(body.xlsxStatus) ?? statusOf(data.xlsxStatus) ?? (xlsxKey ? "generated" : undefined),
    xlsxError: strOf(body.xlsxError) ?? strOf(data.xlsxError),
    csvKey,
    csvStatus: statusOf(body.csvStatus) ?? statusOf(data.csvStatus) ?? (csvKey ? "generated" : undefined),
    csvError: strOf(body.csvError) ?? strOf(data.csvError),
    matchedCount: asNumber(body.matchedCount) ?? asNumber(data.matchedCount),
    totalScanned: asNumber(body.totalUnderlyingsScanned) ?? asNumber(body.totalScanned) ?? asNumber(data.totalScanned),
    thesis: typeof body.thesis === "string" ? body.thesis : undefined,
    summary: typeof body.summary === "string" ? body.summary : undefined,
    reportUrl: typeof body.reportUrl === "string" ? body.reportUrl : undefined,
    ...(strOf(body.scanRunId) ?? strOf(data.scanRunId) ? { scanRunId: (strOf(body.scanRunId) ?? strOf(data.scanRunId))! } : {}),
  };
}

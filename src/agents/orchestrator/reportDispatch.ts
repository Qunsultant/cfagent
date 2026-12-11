/**
 * Issue #992: Report dispatch (settings, HITL confirmations, canonical report delivery) — extracted from
 * OrchestratorAgent (src/agents/orchestrator.ts) with no behaviour
 * change. The class keeps state/lifecycle ownership and composes
 * these functions through the context builder in orchestrator.ts;
 * each function receives its dependencies explicitly via
 * ReportDispatchContext.
 */

import type { AgentContext } from "agents";
import { createOrchestratorTablePorts, type OrchestratorTablePorts } from "../../data/createOrchestratorTablePorts";
import { createReportConfirmationInD1 } from "../../data/createReportConfirmationPorts";
import { createSettingsPort } from "../../data/createSettingsPorts";
import type { SettingsPort } from "../../data/settingsReadPorts";
import type { DatabaseORM } from "../../orm";
import type { Env } from "../../types";
import { defaultStockScreenProvider, ETradeEmailTradingService } from "../../trading";
import { ETradeWebhookService } from "../../services/tradingWebhooks";
import type { ParentScreenReportInput } from "../../workflows/workflowPorts";
import { resolveStockReportFormatStatus } from "../../services/stockReportFormatStatus";
import {
  getCanonicalReport,
  isCanonicalReportOwnedBy,
  parseResearchReportBody,
  refreshCanonicalReportPdfFields,
  resolveCanonicalReportBodyWithBackfill,
  sha256Hex,
  storeReportAtGeneration,
  storeReportAtGenerationWithR2,
  type CanonicalStoreResult,
  type RefreshCanonicalPdfFieldsResult,
  type ResolvedRunContext,
  type ScheduledReportInput,
} from "../../services/scheduledReports";
import { createStructuredLogger } from "../../observability/structuredLogger";
import { createObservabilitySink } from "../../observability/createObservabilityPorts";
import { recordOptionsServeReport } from "../../services/optionsServeRecord";
import { storeParentScreenReportCanonical } from "../../services/parentScreenReportStore";
import type { ScreenerRunOutcome } from "../../services/screenerFollowups";
import type { UniversalEnvContext } from "../../config/environment";
import type { ExecutionContext } from "../../security/executionContext";

/** Issue #3515 S3 — module logger on the S2 structured-logging seam. */
const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "agents/orchestrator/reportDispatch",
});

/**
 * Issue #7215 — the report-dispatch HITL settings key is one
 * exported constant now: the module functions take it by value so
 * the stored key is unchanged, and any host that reads the flag
 * (OrchestratorAgent, ScheduledAgent's direct research publish)
 * names the same key instead of carrying its own copy.
 */
export const REPORT_DISPATCH_HITL_KEY = "report_dispatch_hitl";

/**
 * Ports the report-dispatch functions receive from the class. The
 * confirmation TTL lives in orchestrator/reportConfirmationTtl.ts
 * (REPORT_CONFIRMATION_TTL_MS), passed by value so stored keys and
 * expiry math are unchanged.
 */
export interface ReportDispatchDeps {
  env: Env;
  ensureTables: () => AgentContext["storage"]["sql"];
  getOrm: () => DatabaseORM;
  storage?: AgentContext["storage"];
  /**
   * Issue #7146 (Gap 4b) — the D1 report-confirmation store
   * (migration 0110). When composed, createReportConfirmation
   * writes the hold here (new holds land in D1 from cutover
   * forward); when absent, the DO port is the fallback (old
   * callers/tests that compose no D1 store). The DO table is
   * frozen and unread — the fallback is a composition seam, not
   * a runtime DO dependency in production, where the context
   * always composes the D1 store.
   */
  reportConfirmationStore?: import("../../data/d1ReportConfirmationAdapter").D1ReportConfirmationAdapter | null;
  /**
   * The two delivery legs stay class-boundary calls: the class's
   * sendReportEmail is the observed #308 delivery seam (tests spy on
   * it), so deliverStored* reach it through these bound wrappers —
   * the same dispatch the original this.* calls made. The module's
   * own sendReportEmail/sendReportWebhook functions below are what
   * the class wrappers delegate to.
   */
  sendReportEmail: (recipient: string, title: string, fileName: string, attachmentBase64: string, userLogin: string) => Promise<boolean>;
  sendReportWebhook: (title: string, query: string, sheets: Array<{ name: string; rows: Array<Record<string, unknown>> }>, userLogin: string) => Promise<{ success: boolean; status?: number; error?: string; notConfigured?: boolean }>;
}

/**
 * The settings doors delegate to the dedicated settings port
 * (#2390, step 4g — the G-7 ruling): mas_settings is owned by
 * its adapter (src/data/doSqliteOrmAdapters.ts, composed via
 * createSettingsPorts); these functions keep the ctx-shaped
 * façade the routes consume. ctx.ensureTables() still runs
 * first, exactly as before.
 */
function settingsPort(
  // #6983: the composed pair leads every handler signature. This
  // function reads no mode values and no identity, so the pair is
  // unused here.
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ReportDispatchDeps,
): SettingsPort {
  void execution;
  void universal;
  return createSettingsPort(deps.ensureTables() as never);
}

export function readSettingRaw(
  // #6983: the composed pair leads every handler signature (see settingsPort).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ReportDispatchDeps,
  key: string,
): string | null {
  void execution;
  void universal;
  try {
    return settingsPort(execution, universal, deps).get(key);
  } catch {
    return null;
  }
}

export function writeSetting(
  // #6983: the composed pair leads every handler signature (see settingsPort).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ReportDispatchDeps,
  key: string,
  value: string,
): void {
  void execution;
  void universal;
  settingsPort(execution, universal, deps).set(key, value);
}

/** Issue #277: true when report dispatch requires human confirmation.
 *  Default ON (owner decision 2026-10-23, #1144): an unset setting
 *  means enabled; only an explicit "0" (the settings toggle) opts out. */
export function getReportDispatchHitl(
  // #6983: the composed pair leads every handler signature (see settingsPort).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ReportDispatchDeps,
  reportDispatchHitlKey: string,
): boolean {
  void execution;
  void universal;
  return readSettingRaw(execution, universal, deps, reportDispatchHitlKey) !== "0";
}

export function setReportDispatchHitl(
  // #6983: the composed pair leads every handler signature (see settingsPort).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ReportDispatchDeps,
  reportDispatchHitlKey: string,
  enabled: boolean,
): void {
  void execution;
  void universal;
  writeSetting(execution, universal, deps, reportDispatchHitlKey, enabled ? "1" : "0");
}

/**
 * Stores a pending report-dispatch confirmation; returns its confirmation id.
 * Issue #308: payloadJson carries delivery metadata only (recipient /
 * fileName / title — never report bytes); the canonical report copy
 * lives once in mas_reports and is referenced by reportId.
 */
/** The family's ports over the context's sql handle (#2359).
 *  Only the confirmations port is used here; the settings pair
 *  above composes the settings port (#2390, gate G-7 ruled). */
function ports(
  // #6983: the composed pair leads every handler signature (see settingsPort).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ReportDispatchDeps,
): OrchestratorTablePorts {
  void execution;
  void universal;
  return createOrchestratorTablePorts(deps.ensureTables() as never);
}

export async function createReportConfirmation(
  // #6983: the composed pair leads every handler signature (see settingsPort).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ReportDispatchDeps,
  reportConfirmationTtlMs: number,
  kind: "email" | "webhook" | "screener",
  payloadJson: string,
  reportId?: string | null,
  /** Issue #2664: the login creating the hold; null for legacy callers. */
  createdBy?: string | null,
): Promise<string> {
  void execution;
  void universal;
  // Issue #7146 (Gap 4b) — D1-first: a composed D1 store takes
  // the hold (same sweep + insert as the DO path below). The DO
  // fallback runs only for callers that compose no D1 store.
  if (deps.reportConfirmationStore) {
    return createReportConfirmationInD1(
      deps.reportConfirmationStore,
      reportConfirmationTtlMs,
      kind,
      payloadJson,
      reportId,
      createdBy,
    );
  }
  const now = new Date().toISOString();
  const id = `rc_${crypto.randomUUID().slice(0, 8)}`;
  const confirmations = ports(execution, universal, deps).confirmations;
  // Lazy sweep: drop confirmations that expired unconfirmed.
  confirmations.sweepExpiredPending(
    new Date(Date.now() - reportConfirmationTtlMs).toISOString()
  );
  confirmations.insertConfirmation({
    id,
    kind,
    payloadJson,
    status: "pending",
    createdAt: now,
    reportId: reportId ?? null,
    createdBy: createdBy ?? null,
  });
  return id;
}

export function getReportConfirmation(
  // #6983: the composed pair leads every handler signature (see settingsPort).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ReportDispatchDeps,
  id: string,
): any | null {
  void execution;
  void universal;
  try {
    return ports(execution, universal, deps).confirmations.getById(id);
  } catch {
    return null;
  }
}

export function decideReportConfirmation(
  // #6983: the composed pair leads every handler signature (see settingsPort).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ReportDispatchDeps,
  id: string,
  status: "approved" | "rejected" | "expired",
  decidedBy: string | null,
): void {
  void execution;
  void universal;
  try {
    ports(execution, universal, deps).confirmations.decide(
      id,
      status,
      new Date().toISOString(),
      decidedBy
    );
  } catch (err) {
    structuredLog.warn("reportDispatch.report_confirmation_decide_failed", {
      message: "[OrchestratorAgent] Failed to decide report confirmation:",
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

/**
 * Issue #308: store the canonical report copy at generation time via the
 * single seam. The generation id is a content hash, so re-posts and
 * re-deliveries of the same report dedupe to one row. Returns the
 * mas_reports row id, or null when the store failed (dispatch routes
 * fail closed in that case — no copy is sent that search cannot see).
 */
export async function storeResearchReportCanonicalAsync(
  // #6983: the composed pair leads every handler signature (see settingsPort).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ReportDispatchDeps,
  bodyJson: string,
  meta: { title: string; summary: string; userLogin?: string },
): Promise<{ reportId: string; generationId: string } | null> {
  void execution;
  void universal;
  if (!meta.userLogin) {
    structuredLog.error("reportDispatch.research_report_store_refused", {
      message: `[reportDispatch] Research report store refused: no owning userLogin (title: ${meta.title}).`,
      title: meta.title,
    });
    return null;
  }
  const generationId = await sha256Hex(bodyJson);
  // Issue #338 S2: the canonical body goes to R2 (pointer in the row)
  // when REPORTS_BUCKET is bound; the store falls back to the legacy
  // inline shape when it is not, so the seam's contract is unchanged.
  const stored = await storeReportAtGenerationWithR2(deps.env, {
    runId: generationId,
    generationId,
    title: meta.title,
    source: "research_report",
    summary: meta.summary,
    body: JSON.parse(bodyJson),
    createdAt: new Date().toISOString(),
    userLogin: meta.userLogin,
  });
  return stored ? { reportId: stored.reportId, generationId } : null;
}

/**
 * Issue #308: delivery metadata from a confirmation row. For #308 rows
 * this is exactly what was stored (no report bytes); for legacy rows
 * (pre-#308) it is parsed from the embedded full payload.
 */
export function confirmationDeliveryMeta(row: any): { recipient?: string } {
  try {
    const payload = JSON.parse(String(row.payload_json)) as any;
    if (payload && typeof payload === "object") {
      return {
        recipient:
          typeof payload.recipient === "string" ? payload.recipient : undefined,
      };
    }
  } catch {
    // fall through
  }
  return {};
}

/**
 * Issue #308: deliver the STORED canonical copy by email. Returns
 * "sent" | "missing" (stored row gone) | "failed" (email service).
 */
export async function deliverStoredReportEmail(
  // #6983: the composed pair leads every handler signature (see settingsPort).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ReportDispatchDeps,
  reportId: string,
  recipient: string,
  userLogin: string,
): Promise<"sent" | "missing" | "failed"> {
  void execution;
  void universal;
  const stored = await getCanonicalReport(deps.env, reportId);
  if (!stored) return "missing";
  // Issue #2664: the stored row's owner must equal the calling login;
  // a mismatch returns "missing" (never the row, never a leak signal —
  // the route layer refuses cross-user delivery attempts with a typed
  // 403 before this seam). Resolved through the read port, never a
  // raw storage query.
  if (!(await isCanonicalReportOwnedBy(deps.env, reportId, userLogin))) return "missing";
  // Issue #338 S2+S4: resolve the body through the pointer (inline rows
  // resolve to themselves and backfill to R2 on this read; a lost R2
  // object resolves to null = missing).
  const body = await resolveCanonicalReportBodyWithBackfill(deps.env, stored);
  if (body === null) return "missing";
  const delivery = parseResearchReportBody(body);
  if (!delivery || !delivery.attachmentBase64) return "missing";
  const sent = await deps.sendReportEmail(
    recipient,
    delivery.title,
    delivery.fileName,
    delivery.attachmentBase64,
    userLogin
  );
  return sent ? "sent" : "failed";
}

/**
 * Issue #308: deliver the STORED canonical copy by webhook. Returns
 * "sent" | "missing" (stored row gone) | "failed" (dispatch failed).
 */
export async function deliverStoredReportWebhook(
  // #6983: the composed pair leads every handler signature (see settingsPort).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ReportDispatchDeps,
  reportId: string,
  userLogin: string,
): Promise<{ outcome: "sent" | "missing" | "failed"; result?: { success: boolean; status?: number; error?: string; notConfigured?: boolean } }> {
  void execution;
  void universal;
  const stored = await getCanonicalReport(deps.env, reportId);
  if (!stored) return { outcome: "missing" };
  // Issue #2664: same owner rule as the email leg (see above).
  if (!(await isCanonicalReportOwnedBy(deps.env, reportId, userLogin))) return { outcome: "missing" };
  // Issue #338 S2+S4: resolve the body through the pointer (see email leg).
  const body = await resolveCanonicalReportBodyWithBackfill(deps.env, stored);
  if (body === null) return { outcome: "missing" };
  const delivery = parseResearchReportBody(body);
  if (!delivery || !Array.isArray(delivery.sheets) || delivery.sheets.length === 0) {
    return { outcome: "missing" };
  }
  const result = await deps.sendReportWebhook(
    delivery.title,
    delivery.query,
    delivery.sheets,
    userLogin
  );
  return { outcome: result.success ? "sent" : "failed", result };
}

/**
 * Issue #308: persist a screener run's canonical report copy in the
 * orchestrator instance's mas_reports (the store the AI Search read
 * path queries — issue #307). ScreenerAgent.persistRun() keeps writing
 * the delivery cache (latest/history/per-run PDFs) in the screener
 * instance's own DO storage; the SEARCHABLE copy is written once here,
 * keyed by generationId `screener:<timestamp>`, so the scheduled
 * wrapper and manual runs cannot create duplicate rows for one run.
 */
export async function persistScreenerReportCanonical(
  // #6983: the composed pair leads every handler signature (see settingsPort).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ReportDispatchDeps,
  result: {
  timestamp: string;
  universe?: unknown;
  sector?: unknown;
  /** Issue #1007: data provider provenance (#5516: absent → the externalized default). */
  provider?: unknown;
  success: boolean;
  totalScanned: number;
  matchedCount: number;
  opportunities: unknown[];
  allStocks: unknown[];
  /**
   * Issue #2369: the run's narrative fields, carried so the
   * canonical body is a complete read-back source (the chat
   * workflow path reads its results back from this body).
   * Additive: older readers ignore them.
   */
  discoveryMessage?: string;
  filterSummary?: string;
  rejections?: Array<{ symbol: string; reason: string }>;
  pdfKey?: string;
  /** Issue #2062: the workbook/CSV artifacts this run recorded. */
  xlsxKey?: string;
  xlsxStatus?: unknown;
  xlsxError?: unknown;
  csvKey?: string;
  csvStatus?: unknown;
  csvError?: unknown;
  /** Issue #2062: the screener-workflow family that produced the run. */
  runSource?: unknown;
  error?: string;
  trigger?: unknown;
  userLogin?: string;
  /** Issue #2863: replay criteria/refs — recorded in the body so future replays can show them. Additive: older readers ignore. */
  criteria?: unknown;
  patternRef?: unknown;
  presetRef?: unknown;
  /** Issue #2908 (G1): spec provenance — recorded in the body when the caller carries it. Additive: older readers ignore. */
  scheduleId?: unknown;
  jobId?: unknown;
  goalId?: unknown;
  /** Issue #2909 (G2): run qualifications for unmapped pattern guardrails — recorded in the body when the caller carries them. Additive: older readers ignore. */
  patternQualifications?: unknown;
  /** Issue #2773: post-screening Pareto evaluation, recorded in the body when the run computed one. Additive. */
  pareto?: unknown;
  /** Issue #6762: broker/mode provenance the result already carries, widened so the store seam stamps it. */
  broker?: unknown;
  mode?: unknown;
  modeSource?: unknown;
  environment?: unknown;
  /** Issue #6762: feed capture linkage, when the caller carries it. */
  captureIds?: unknown;
  /** Issue #6762: caller-built resolved context; merged over the writer-built one. */
  resolvedRunContext?: ResolvedRunContext;
},
): Promise<void> {
  void execution;
  void universal;
  if (!result.userLogin) {
    structuredLog.error("reportDispatch.screen_report_store_refused", {
      message: `[reportDispatch] Screen report store refused: no owning userLogin (run: ${result.timestamp}).`,
      runTimestamp: result.timestamp,
    });
    return;
  }
  try {
    const generationId = `screener:${result.timestamp}`;
    // Issue #6762: the resolved dispatch context for this
    // child run, built from what the result already carries
    // (provider/broker/mode/spec provenance) so the store
    // seam stamps input/defaults/provenance/lineage instead
    // of dropping them. A caller-built context merges over it.
    const providerResolved = result.provider ?? defaultStockScreenProvider();
    const symbols = [
      ...new Set(
        (result.allStocks ?? [])
          .map((s) =>
            s && typeof s === "object" && typeof (s as { symbol?: unknown }).symbol === "string"
              ? ((s as { symbol: string }).symbol)
              : null,
          )
          .filter((s): s is string => s !== null),
      ),
    ];
    const captureIds = Array.isArray(result.captureIds)
      ? result.captureIds.filter((id): id is string => typeof id === "string")
      : [];
    const writerContext: ResolvedRunContext = {
      input: {
        ...(symbols.length > 0 ? { symbols } : {}),
        ...(typeof result.universe === "string" && result.universe
          ? { universe: result.universe }
          : {}),
        ...(typeof result.sector === "string" && result.sector
          ? { sector: result.sector }
          : {}),
      },
      defaultsApplied:
        result.provider === undefined || result.provider === null
          ? [{ field: "provider", value: providerResolved }]
          : [],
      provenance: {
        executionMode: "sync",
        syncAsync: "sync",
        interface: typeof result.trigger === "string" ? result.trigger : "screener",
        parallelism: "sequential",
        submittedVia: typeof result.trigger === "string" ? result.trigger : "screener",
        ...(typeof result.scheduleId === "string" && result.scheduleId
          ? { scheduleId: result.scheduleId }
          : {}),
        ...(typeof result.goalId === "string" && result.goalId
          ? { goalId: result.goalId }
          : {}),
        jobType: "screener",
        ...(typeof result.broker === "string" && result.broker
          ? { brokerId: result.broker }
          : {}),
        ...(typeof result.mode === "string" && result.mode
          ? { tradingMode: result.mode }
          : {}),
        ...(typeof result.modeSource === "string" && result.modeSource
          ? { bindingSource: result.modeSource }
          : {}),
      },
      lineage: {
        ...(typeof providerResolved === "string" && providerResolved
          ? { connector: providerResolved }
          : {}),
        captureIds,
      },
    };
    const callerContext = result.resolvedRunContext;
    const resolvedRunContext: ResolvedRunContext = callerContext
      ? {
          input: { ...writerContext.input, ...callerContext.input },
          defaultsApplied: [
            ...(writerContext.defaultsApplied ?? []),
            ...(callerContext.defaultsApplied ?? []),
          ],
          provenance: { ...writerContext.provenance, ...callerContext.provenance },
          lineage: { ...writerContext.lineage, ...callerContext.lineage },
        }
      : writerContext;
    // Issue #338 S2b: store through the R2 seam (pointer row when
    // REPORTS_BUCKET is bound, inline fallback otherwise) — the same
    // flip the research path took in S2.
    const stored = await storeReportAtGenerationWithR2(deps.env, {
      resolvedRunContext,
      runId: generationId,
      generationId,
      title: `Market screen — ${String(result.universe ?? result.sector ?? "ALL")} (${String(result.trigger ?? "scheduled")})`,
      source: "screener",
      summary: result.success
        ? `Scanned ${result.totalScanned} symbols, ${result.matchedCount} matched, ${result.opportunities.length} opportunities.`
        : `Screen failed: ${result.error ?? "unknown error"}.`,
      userLogin: result.userLogin,
      body: {
        timestamp: result.timestamp,
        universe: result.universe,
        sector: result.sector,
        // Issue #1007: provider provenance — a Yahoo-provider run is
        // identifiable as such in Reports; E*TRADE runs record the
        // default they have always implied.
        provider: result.provider ?? defaultStockScreenProvider(),
        trigger: result.trigger,
        success: result.success,
        totalScanned: result.totalScanned,
        matchedCount: result.matchedCount,
        opportunities: result.opportunities,
        allStocks: result.allStocks,
        // Issue #2369: narrative fields ride the body so a
        // read-back (chat workflow path) loses nothing the
        // direct path had in hand.
        discoveryMessage: result.discoveryMessage,
        filterSummary: result.filterSummary,
        rejections: result.rejections,
        pdfKey: result.pdfKey,
        xlsxKey: result.xlsxKey,
        xlsxStatus: result.xlsxStatus,
        xlsxError: result.xlsxError,
        csvKey: result.csvKey,
        csvStatus: result.csvStatus,
        csvError: result.csvError,
        runSource: result.runSource ?? "stock",
        // Issue #2863: replay criteria/refs ride the body.
        ...(result.criteria !== undefined ? { criteria: result.criteria } : {}),
        ...(result.patternRef !== undefined ? { patternRef: result.patternRef } : {}),
        ...(result.presetRef !== undefined ? { presetRef: result.presetRef } : {}),
        // Issue #2908 (G1): spec provenance rides the body.
        ...(result.scheduleId !== undefined ? { scheduleId: result.scheduleId } : {}),
        ...(result.jobId !== undefined ? { jobId: result.jobId } : {}),
        ...(result.goalId !== undefined ? { goalId: result.goalId } : {}),
        // Issue #2909 (G2): pattern qualifications ride the body.
        ...(result.patternQualifications !== undefined ? { patternQualifications: result.patternQualifications } : {}),
        // Issue #2773: Pareto evaluation rides the body when present.
        ...(result.pareto !== undefined ? { pareto: result.pareto } : {}),
        reportUrl: result.pdfKey
          ? `${deps.env.APP_BASE_URL || "https://agent.openaimp.com"}/api/screener/report.pdf?key=${encodeURIComponent(result.pdfKey)}`
          : undefined,
        error: result.error,
      },
      createdAt: result.timestamp,
    });
    // Issue #2869 slice 1 — publish AFTER the canonical row
    // lands, never before: persist-then-publish ordering from
    // the stageMessage contract. Only successful runs with a
    // full analysis set publish (a failed/empty run has no
    // persisted analysis for the consumer to generate from,
    // and the consumer refuses to regenerate it). The parent
    // row (persistParentScreenReportCanonical) does NOT
    // publish: it carries no single analysis key, and its
    // children already published their own messages. A
    // publish failure never fails the run — the row is
    // durable and the in-process PDF leg already ran
    // (publishAnalysisDone reports, never throws).
    if (
      result.success &&
      Array.isArray(result.allStocks) &&
      result.allStocks.length > 0 &&
      result.userLogin
    ) {
      const { publishAnalysisDone } = await import("../../workflows/stageQueueTransport");
      await publishAnalysisDone({
        queue: deps.env.SCREENER_EVENTS as never,
        timestamp: result.timestamp,
        userLogin: result.userLogin,
      });
    }
  } catch {
    // Non-critical: persistence failure must not break the screen.
  }
}

/**
 * Issue #3940 (#3550 precondition (a)) — store a pipeline
 * generate report's canonical copy through the one seam. The
 * J generate stage's tenant-aware leg calls this through the
 * OrchestratorAgent.recordPipelineGenerateReport door, so the
 * canonical row lands in THIS (the report-owning tenant's)
 * Orchestrator DO's mas_reports — the store the Reports read
 * path queries — in both pipeline residencies. The input
 * already carries its resolved owner (the leg resolved it
 * per job); an owner-less input is refused with null, never
 * filed under a default tenant.
 */
export async function persistPipelineGenerateReportCanonical(
  // #6983: the composed pair leads every handler signature (see settingsPort).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ReportDispatchDeps,
  input: ScheduledReportInput,
): Promise<CanonicalStoreResult | null> {
  void execution;
  void universal;
  if (!input?.userLogin) {
    structuredLog.error("reportDispatch.pipeline_generate_report_store_refused", {
      message:
        "[reportDispatch] Pipeline generate report store refused: no owning userLogin.",
    });
    return null;
  }
  const stored = await storeReportAtGeneration(input, deps.env);
  return stored;
}

/**
 * Issue #5170 — door for the engine options chain's serve step to write the
 * `recordOptionsServeReport` summary row through this DO's `DatabaseORM`
 * and `storage`. Never throws (`recordOptionsServeReport` warns and continues).
 */
export async function persistOptionsServeReport(
  // #6983: the composed pair leads every handler signature (see settingsPort).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ReportDispatchDeps,
  outcome: ScreenerRunOutcome & { userLogin?: string },
): Promise<boolean> {
  void execution;
  void universal;
  if (!outcome?.userLogin) {
    structuredLog.warn("reportDispatch.options_serve_report_skipped_no_login", {
      message: "[reportDispatch] Options serve summary skipped: no owning userLogin.",
    });
    return false;
  }
  return recordOptionsServeReport(
    { orm: deps.getOrm() as never, storage: deps.storage, env: deps.env },
    outcome,
  );
}

/**
 * Issue #6699 — the env-only report-dispatch context: the
 * canonical persists above read only ctx.env (the store seam is
 * D1/R2), so workflow residency runs them directly instead of
 * through the Orchestrator door. DO-bound members refuse by
 * name if a future persist reaches for one.
 */
export function envOnlyReportDispatchContext(env: Env): ReportDispatchDeps {
  const refuse = (): never => {
    throw new Error(
      "REPORT_DISPATCH_ENV_ONLY: this report-dispatch leg needs DO state and cannot run in workflow residency",
    );
  };
  return {
    env,
    ensureTables: refuse,
    getOrm: refuse,
    storage: undefined,
    sendReportEmail: refuse,
    sendReportWebhook: refuse,
  };
}

/** Issue #6699 — recordPipelineGenerateReport without the door. */
export async function recordPipelineGenerateReportFromEnv(
  env: Env,
  input: ScheduledReportInput,
): Promise<CanonicalStoreResult | null> {
  return persistPipelineGenerateReportCanonical(undefined, undefined, envOnlyReportDispatchContext(env), input);
}

/** Issue #6699 — recordWorkflowScreenReport without the door. */
export async function persistScreenerReportCanonicalFromEnv(
  env: Env,
  result: Parameters<typeof persistScreenerReportCanonical>[3],
): Promise<void> {
  return persistScreenerReportCanonical(undefined, undefined, envOnlyReportDispatchContext(env), result);
}

/**
 * Issue #6699 — recordOptionsServeSummary without the door: the
 * canonical leg threads env into the D1 store seam; the DO
 * history leg records nothing (storage undefined — the workflow
 * chain already passed no storage through the door).
 */
export async function persistOptionsServeReportFromEnv(
  env: Env,
  outcome: ScreenerRunOutcome & { userLogin?: string },
): Promise<boolean> {
  if (!outcome?.userLogin) {
    structuredLog.warn("reportDispatch.options_serve_report_skipped_no_login", {
      message: "[reportDispatch] Options serve summary skipped: no owning userLogin.",
    });
    return false;
  }
  return recordOptionsServeReport(
    {
      orm: {
        storeCanonicalReport: async (input) =>
          storeReportAtGeneration(input as unknown as ScheduledReportInput, env),
      },
      storage: undefined,
      env,
    },
    outcome,
  );
}

/**
 * Issue #2910 (G3): persist a workflow parent run's ONE
 * canonical row in mas_reports. The parent row is a
 * summary + linkage record, not a second screen result:
 * it carries the collation (lifecycle, qualified partial,
 * coverage, per-shard outcomes, per-format keys/statuses)
 * and the child linkage (childRunIds / childReportIds),
 * and it carries NO opportunities, NO bulk results, NO
 * fabricated counts — the children already stored their
 * own full rows, which stay in mas_reports and stay
 * reachable by id. The Runs merge absorbs the child rows
 * into this row (see mergeRunSummaries), so one parent
 * run is one top-level Docs row.
 *
 * Keying: generationId = runId = the parent jobId, so a
 * re-execution under the same job id adopts the existing
 * parent row (the shard generation-dedupe rule) instead
 * of writing a second parent row. Per-format statuses use
 * the G4 target vocabulary in its narrow sense: generated
 * when a key exists, failed when the run failed with no
 * key, missing when no key and no failure (G4 unifies the
 * full language, including never-attempted/skipped, for
 * every format leg). Returns the stored report id, or
 * null when the row was refused (no owner) or the store
 * seam returned nothing — callers record that outcome,
 * they do not claim a store that never landed. Unlike
 * the sibling persist this function swallows nothing: the
 * store seam itself returns null (and logs) on failure,
 * and any other throw propagates to the parent flow's
 * store-parent step, which records it as a storeError —
 * a persistence failure never breaks the screen, and it
 * is never silently dropped either.
 */
/**
 * Issue #2869 slice 1 follow-up — refresh a canonical
 * D1 agent_reports row's PDF fields after a queued consume
 * generated them. Thin wrapper over
 * scheduledReports.refreshCanonicalReportPdfFields, so
 * the one recorder owns the update: update-only (never
 * creates a row), monotonic (missing fills, failed may
 * upgrade to generated, generated never overwritten),
 * owner re-checked. Called by the OrchestratorAgent
 * door (refreshCanonicalPdfFields) from the queue
 * handler, never by the ScreenerAgent — the screener
 * keeps zero canonical-store references.
 */
export async function refreshCanonicalPdfFields(
  // #6983: the composed pair leads every handler signature (see settingsPort).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ReportDispatchDeps,
  input: {
    generationId: string;
    userLogin: string;
    pdfKey: string;
    pdfStatus?: string;
    pdfError?: string;
  },
): Promise<RefreshCanonicalPdfFieldsResult> {
  void execution;
  void universal;
  return refreshCanonicalReportPdfFields(deps.env, input);
}

export async function persistParentScreenReportCanonical(
  // #6983: the composed pair leads every handler signature (see settingsPort).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ReportDispatchDeps,
  input: ParentScreenReportInput,
): Promise<{ reportId: string } | null> {
  void execution;
  void universal;
  // Issue #6835: the implementation lives in the D1 service
  // seam (services/parentScreenReportStore); this door-facing
  // wrapper keeps the ctx-shaped signature for the
  // Orchestrator surface.
  return storeParentScreenReportCanonical(deps.env, input);
}

/** Shared send leg for POST /trading/reports/email (immediate + confirmed paths). */
export async function sendReportEmail(
  // #6983: the composed pair leads every handler signature (see settingsPort).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ReportDispatchDeps,
  recipient: string,
  title: string,
  fileName: string,
  attachmentBase64: string,
  userLogin: string,
): Promise<boolean> {
  void execution;
  void universal;
  const emailService = new ETradeEmailTradingService(deps.env, deps.getOrm(), userLogin);
  return emailService.sendOutboundEmail(
    recipient,
    `Research report: ${title}`,
    "<p>Your requested research workbook is attached.</p><p>Research only; no trades were placed.</p>",
    "Your requested research workbook is attached.\nResearch only; no trades were placed.",
    {
      fileName,
      contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      contentBase64: attachmentBase64,
    }
  );
}

/** Shared send leg for POST /trading/reports/webhook (immediate + confirmed paths). */
export async function sendReportWebhook(
  // #6983: the composed pair leads every handler signature (see settingsPort).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ReportDispatchDeps,
  title: string,
  query: string,
  sheets: Array<{ name: string; rows: Array<Record<string, unknown>> }>,
  userLogin: string,
): Promise<{ success: boolean; status?: number; error?: string; notConfigured?: boolean }> {
  void execution;
  void universal;
  const reportData = JSON.stringify({ title: title || "Research report", query: query || "", sheets });
  if (reportData.length > 512_000) {
    return { success: false, error: "The recommendation report exceeds the 512 KB webhook limit." };
  }
  if (!deps.env.OUTBOUND_WEBHOOK_URL || !deps.env.OUTBOUND_WEBHOOK_SECRET) {
    return {
      success: false,
      notConfigured: true,
      error: "Configure OUTBOUND_WEBHOOK_URL and OUTBOUND_WEBHOOK_SECRET to publish recommendations.",
    };
  }
  const webhook = new ETradeWebhookService(deps.getOrm(), deps.env, userLogin);
  return webhook.dispatchOutboundWebhook("research.recommendations", JSON.parse(reportData));
}

/**
 * Issue #359-15: screener + autonomous research routes extracted from
 * OrchestratorAgent.routeRequest (src/agents/orchestrator.ts). Pure move -
 * no behavior change.
 *
 * Owns the contiguous screener and research block (invoked at the EXACT
 * original position in routeRequest's sequential matching sequence, after
 * the market-data compare/screen delegation and before the task schedules block):
 *   GET         /screener/latest                    (issue #212/#261)
 *   GET         /screener/report.pdf                (issue #269)
 *   POST        /screener/report/regenerate         (issue #1278, #1173 R5)
 *   GET         /screener/report.xlsx               (issue #953)
 *   GET         /screener/report.csv                (issue #1346)
 *   GET         /options/report.pdf                 (issue #361)
 *   POST        /research/run                       (issue #319, manual)
 *   GET         /research/latest
 *   GET         /research/history
 *   GET         /research/settings
 *   POST        /research/settings
 *   POST        /research/evaluate
 *   GET         /screening/activity                 (issue #1162, epic #1096 Phase 6)
 *   GET|POST    /screening/controls                 (issue #1162)
 *
 * Every handler ends with an explicit `return null` - never undefined.
 *
 * Handlers that used OrchestratorAgent state receive it via the explicit
 * ScreenerResearchRouteContext parameter; there are no new globals and no
 * back-references into the class. The #308 canonical-report seam is
 * untouched: these blocks never called the store seam directly - the
 * runResearchAndPublish pipeline stays orchestrator-owned and arrives via
 * the context. Issue #6503 — the scheduled tick is retired: nightly
 * research is a real stored schedule now, fired through
 * runResearchSchedule when the stored schedule fires.
 */

import { unauthenticatedResponse } from "./routeIdentity";
import { codedMessage, resolveOutcome } from "../../../outcomes/outcomeAspects";
import {
  triggerManualResearch,
  runWithResearchRunId,
} from "../../../services/researchTriggers";
import { createAgentResearchStepDeps } from "../../../services/researchPipelineJobs";
import {
  NIGHTLY_RESEARCH_RECORD_ID,
} from "../../../services/researchScheduleGuard";
import { resolveResearchJobConfig } from "../../../config/researchJobConfig";
import { getScreenerConfig } from "../../../trading/screenerConfig";
import { auditEventPort } from "../../../data/createAuditEventPorts";
import { createAuditReportAdapter } from "../../../data/createAuditReportPorts";
import { resolveIaaaTenant } from "../../../security/iaaaGithubEndToEnd";
import { screenerRunResultFromReportBody } from "../../../services/runSummaries";
import { resolveCanonicalReportBody } from "../../../services/scheduledReports";
import { projectedReportHit } from "../../../services/runLedgerReads";
import { createBlobStore, type BlobStoreEnv } from "../../../services/blobStoreR2Adapter";
import { r2KeyForStorageKey } from "../../../services/reportBlobStore";
import { describeResearchExecution } from "../../../services/researchExecutionView";
import { researchUniverseIds } from "../../../trading";
import type { ScreenerExecutionContext } from "../../../agents/orchestrator/scheduleMaintenance";
import type {
  ResearchStageModes,
  ResearchStageRetryBuckets,
  ResearchStageTimeouts,
} from "../../../config/researchJobConfig";
import { isResearchVenueRefusal, resolveResearchVenue } from "../../../services/researchVenue";
import {
  recordLedgerRunD1,
  type D1JobRunRecordStore,
  type LedgerAttribution,
} from "../../../data/createJobRunRecordPorts";
import { resolveScheduledJobAlertThreshold } from "../../../config/scheduledJobAlert";
import {
  recordScheduledJobOutcome,
  scheduledJobOutcomeStoreFromAuditEvents,
  type ScheduledJobId,
  type ScheduledJobOutcomeInput,
} from "../../../observability/scheduledJobOutcomes";
import { postSlackText, resourceSlackPost } from "../../../agents/resourceGoals";
import type { SlackDeliveryEnv } from "../../../agents/social/delivery";
import type { Env } from "../../../types";
import type { ScreenerAgent } from "../../../agents/screener-agent";
import type { ResearchAgent } from "../../../agents/research-agent";
import type { DatabaseORM, SqlStorage } from "../../../orm";

import { createStructuredLogger } from "../../../observability/structuredLogger";
import { createObservabilitySink } from "../../../observability/createObservabilityPorts";
import {
  controlResearchStage,
  dispatchResearchEngineRun,
  executeResearchStageControl,
  readResearchStages,
  type ResearchStageOp,
} from "../../../workflows/researchScreenEngine";
import type { UniversalEnvContext } from "../../../config/environment";
import type { ExecutionContext } from "../../../security/executionContext";

/** Issue #3515 S3 — module logger on the S2 structured-logging seam. */
const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "agents/routes/screenerResearch",
});

/**
 * Issue #7131 — the Stock Hub's run shape, as the D1 canonical rows
 * carry it. Mirrors the client's ScreenRun (src/client/StockHub.tsx):
 * the response is JSON, so the shape is declared here, not imported
 * from the client. A field the stored body never carried stays
 * absent (never invented); the client renders the absence.
 */
interface D1ScreenRun {
  timestamp: string;
  pdfKey?: string;
  reportUrl?: string;
  pdfStatus?: "generated" | "failed" | "skipped";
  pdfError?: string;
  xlsxKey?: string;
  xlsxStatus?: "generated" | "failed" | "skipped";
  xlsxError?: string;
  /** Issue #1346 — the CSV key (not rendered by the Stock Hub; the report.csv route reads it). */
  csvKey?: string;
  trigger?: "manual" | "scheduled";
  universe?: string;
  sector: string;
  success: boolean;
  totalScanned: number;
  matchedCount: number;
  partial?: {
    quotedCount: number;
    requestedCount: number;
    failedSymbols: string[];
    failureReasons: Record<string, number>;
  };
  opportunities: Array<{
    symbol: string;
    companyName: string;
    signal: string;
    momentumScore: number;
    lastPrice: number;
    changePercent: number;
  }>;
  allStocks?: Array<{
    symbol: string;
    companyName: string;
    signal: string;
    momentumScore: number;
    lastPrice: number;
    changePercent: number;
    rsi14: number | null;
    source: string;
  }>;
  error?: string;
}

/**
 * Issue #7146 — resolve one D1 canonical row's body. Pointer rows
 * (body "" + bodyR2Key, the storeReportAtGenerationWithR2 shape)
 * resolve from R2 through the one access point (the same pattern
 * runLedgerReads uses for the Runs list); inline rows use their
 * stored body. A missing/unreadable body resolves to "" so the
 * caller skips the row, never a fabricated run.
 */
async function resolveScreenerRowBody(
  env: Record<string, any>,
  row: import("../../../data/auditReportPorts").CanonicalReportRow,
): Promise<string> {
  if (!row.bodyR2Key) return row.body;
  try {
    return (
      (await resolveCanonicalReportBody(
        env as { REPORTS_BUCKET?: R2Bucket },
        projectedReportHit(row),
      )) ?? ""
    );
  } catch {
    return "";
  }
}

/**
 * Issue #7146 — map one D1 canonical PARENT screener row (the
 * JobPipelineWorkflow collation body) to the Stock Hub's run shape.
 * The parent body carries no `timestamp` (createdAt is a store
 * parameter, not a body field), so the run's timestamp is the row's
 * createdAtMs; the universe/totalScanned/opportunityCount/format
 * keys ride the parent body. Returns null when the body is not a
 * parent collation (no parentJobId). Opportunities ride the child
 * rows and are merged by the caller (see latestScreenerRunsFromD1).
 */
function screenRunFromParentReportRow(
  row: import("../../../data/auditReportPorts").CanonicalReportRow,
  body: string,
): D1ScreenRun | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body) as unknown;
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object") return null;
  const b = parsed as Record<string, unknown>;
  if (typeof b.parentJobId !== "string" || !b.parentJobId) return null;
  const timestamp = new Date(row.createdAtMs).toISOString();
  const universe =
    typeof b.universe === "string" && b.universe ? b.universe : undefined;
  const totalScanned = typeof b.totalScanned === "number" ? b.totalScanned : 0;
  const opportunityCount =
    typeof b.opportunityCount === "number" ? b.opportunityCount : 0;
  const pdfKey =
    typeof b.pdfKey === "string" && b.pdfKey ? b.pdfKey : undefined;
  const xlsxKey =
    typeof b.xlsxKey === "string" && b.xlsxKey ? b.xlsxKey : undefined;
  const csvKey =
    typeof b.csvKey === "string" && b.csvKey ? b.csvKey : undefined;
  const trigger =
    b.trigger === "manual" || b.trigger === "scheduled" ? b.trigger : undefined;
  const success = b.success === true;
  const pdfStatus: D1ScreenRun["pdfStatus"] = pdfKey
    ? "generated"
    : typeof b.pdfStatus === "string" &&
        (b.pdfStatus === "generated" || b.pdfStatus === "failed" || b.pdfStatus === "skipped")
      ? b.pdfStatus
      : success
        ? "skipped"
        : "failed";
  const xlsxStatus: D1ScreenRun["xlsxStatus"] = xlsxKey
    ? "generated"
    : typeof b.xlsxStatus === "string" &&
        (b.xlsxStatus === "generated" || b.xlsxStatus === "failed" || b.xlsxStatus === "skipped")
      ? b.xlsxStatus
      : success
        ? "skipped"
        : "failed";
  return {
    timestamp,
    ...(pdfKey
      ? {
          pdfKey,
          reportUrl: `/api/screener/report.pdf?key=${encodeURIComponent(pdfKey)}`,
        }
      : {}),
    pdfStatus,
    ...(typeof b.pdfError === "string" && b.pdfError ? { pdfError: b.pdfError } : {}),
    ...(xlsxKey ? { xlsxKey } : {}),
    xlsxStatus,
    ...(typeof b.xlsxError === "string" && b.xlsxError ? { xlsxError: b.xlsxError } : {}),
    ...(csvKey ? { csvKey } : {}),
    ...(trigger ? { trigger } : {}),
    ...(universe ? { universe } : {}),
    sector: "ALL",
    success,
    totalScanned,
    matchedCount: opportunityCount,
    opportunities: [],
    ...(typeof b.error === "string" && b.error ? { error: b.error } : {}),
  };
}

/**
 * Issue #7146 — the child shard opportunities for one parent run.
 * The parent body names its child report ids; each child row's body
 * is a per-shard ScreenerRunResult carrying the opportunities array.
 * A child that cannot be read or parsed contributes nothing — the
 * parent still appears with its counts.
 */
async function childOpportunitiesForParent(
  env: Record<string, any>,
  adapter: NonNullable<ReturnType<typeof createAuditReportAdapter>>,
  tenantId: string,
  parentBody: string,
): Promise<D1ScreenRun["opportunities"]> {
  let childReportIds: string[] = [];
  try {
    const parsed = JSON.parse(parentBody) as { childReportIds?: unknown };
    if (Array.isArray(parsed.childReportIds)) {
      childReportIds = parsed.childReportIds.filter(
        (id): id is string => typeof id === "string" && id.length > 0,
      );
    }
  } catch {
    return [];
  }
  const opportunities: D1ScreenRun["opportunities"] = [];
  for (const reportId of childReportIds) {
    try {
      const child = await adapter.latestReport(tenantId, reportId);
      if (!child) continue;
      const body = await resolveScreenerRowBody(env, child);
      const result = screenerRunResultFromReportBody(body);
      if (!result || !Array.isArray(result.opportunities)) continue;
      for (const o of result.opportunities) {
        opportunities.push({
          symbol: typeof o.symbol === "string" ? o.symbol : "",
          companyName: typeof o.companyName === "string" ? o.companyName : "",
          signal: typeof o.signal === "string" ? o.signal : "",
          momentumScore: typeof o.momentumScore === "number" ? o.momentumScore : 0,
          lastPrice: typeof o.lastPrice === "number" ? o.lastPrice : 0,
          changePercent: typeof o.changePercent === "number" ? o.changePercent : 0,
        });
      }
    } catch {
      // One unreadable child never hides the parent run.
      continue;
    }
  }
  return opportunities;
}

/**
 * Issue #7131 — map one D1 canonical screener row to the Stock Hub's
 * run shape. Returns null when the row's body is not a screener
 * result (the row is skipped, never a fabricated run). The run id is
 * the canonical `screener:<timestamp>` (see runSummaries.ts).
 * Issue #7146 — `body` is the RESOLVED body (R2 pointers resolved
 * by the caller); it defaults to the row's stored body.
 */
function screenRunFromReportRow(
  row: import("../../../data/auditReportPorts").CanonicalReportRow,
  body: string = row.body,
): D1ScreenRun | null {
  const parsed = screenerRunResultFromReportBody(body);
  if (!parsed) return null;
  const success = parsed.success === true;
  const pdfKey =
    typeof parsed.pdfKey === "string" && parsed.pdfKey ? parsed.pdfKey : undefined;
  const xlsxKey =
    typeof parsed.xlsxKey === "string" && parsed.xlsxKey ? parsed.xlsxKey : undefined;
  const csvKey =
    typeof parsed.csvKey === "string" && parsed.csvKey ? parsed.csvKey : undefined;
  const trigger =
    parsed.trigger === "manual" || parsed.trigger === "scheduled" ? parsed.trigger : undefined;
  const opportunities = Array.isArray(parsed.opportunities)
    ? parsed.opportunities.map((o) => ({
        symbol: typeof o.symbol === "string" ? o.symbol : "",
        companyName: typeof o.companyName === "string" ? o.companyName : "",
        signal: typeof o.signal === "string" ? o.signal : "",
        momentumScore: typeof o.momentumScore === "number" ? o.momentumScore : 0,
        lastPrice: typeof o.lastPrice === "number" ? o.lastPrice : 0,
        changePercent: typeof o.changePercent === "number" ? o.changePercent : 0,
      }))
    : [];
  const allStocks = Array.isArray(parsed.allStocks)
    ? parsed.allStocks.map((s) => ({
        symbol: typeof s.symbol === "string" ? s.symbol : "",
        companyName: typeof s.companyName === "string" ? s.companyName : "",
        signal: typeof s.signal === "string" ? s.signal : "",
        momentumScore: typeof s.momentumScore === "number" ? s.momentumScore : 0,
        lastPrice: typeof s.lastPrice === "number" ? s.lastPrice : 0,
        changePercent: typeof s.changePercent === "number" ? s.changePercent : 0,
        rsi14: typeof s.rsi14 === "number" ? s.rsi14 : null,
        source: typeof s.source === "string" ? s.source : "",
      }))
    : undefined;
  return {
    timestamp: parsed.timestamp,
    ...(pdfKey ? { pdfKey } : {}),
    ...(pdfKey
      ? { reportUrl: `/api/screener/report.pdf?key=${encodeURIComponent(pdfKey)}` }
      : {}),
    pdfStatus: pdfKey ? "generated" : parsed.pdfStatus ?? (success ? "skipped" : "failed"),
    ...(parsed.pdfError ? { pdfError: parsed.pdfError } : {}),
    ...(xlsxKey ? { xlsxKey } : {}),
    xlsxStatus: xlsxKey ? "generated" : parsed.xlsxStatus ?? (success ? "skipped" : "failed"),
    ...(parsed.xlsxError ? { xlsxError: parsed.xlsxError } : {}),
    ...(csvKey ? { csvKey } : {}),
    ...(trigger ? { trigger } : {}),
    ...(typeof parsed.universe === "string" && parsed.universe ? { universe: parsed.universe } : {}),
    sector: typeof parsed.sector === "string" && parsed.sector ? parsed.sector : "ALL",
    success,
    totalScanned: typeof parsed.totalScanned === "number" ? parsed.totalScanned : 0,
    matchedCount: typeof parsed.matchedCount === "number" ? parsed.matchedCount : 0,
    ...(parsed.partial ? { partial: parsed.partial } : {}),
    opportunities,
    ...(allStocks ? { allStocks } : {}),
    ...(typeof parsed.error === "string" && parsed.error ? { error: parsed.error } : {}),
  };
}

/**
 * Issue #7131 — the latest screener runs from the D1 canonical rows
 * (source "screener", the SupraRec D1 ledger), newest first. An
 * unbound AGENT_DB is a coded 503 (the ledger is unavailable), never
 * a TypeError 500 and never a silent empty history.
 */
async function latestScreenerRunsFromD1(
  env: Record<string, any>,
  userLogin: string,
): Promise<D1ScreenRun[]> {
  const adapter = createAuditReportAdapter(env as unknown as { AGENT_DB?: unknown });
  if (!adapter) {
    throw new Error("Screener run ledger unavailable: AGENT_DB is not bound");
  }
  const tenantId = resolveIaaaTenant(env as { IAAA_TENANT_ID?: string } | null | undefined);
  const historyLimit = getScreenerConfig(env).acquisition.historyLimit;
  // Issue #7146 — fetch wider than the 20-run window: parent rows
  // and their child shard rows share the source, so 20 rows may hold
  // fewer than 20 runs. Bodies resolve from R2 where they are
  // pointers (see resolveScreenerRowBody); a row whose body cannot
  // be resolved or parsed is skipped, never a fabricated run.
  const rows = await adapter.listReports(tenantId, {
    userLogin,
    limit: 40,
    source: "screener",
  });
  const resolved = await Promise.all(
    rows.map(async (row) => ({ row, body: await resolveScreenerRowBody(env, row) })),
  );
  // Partition: parent collation rows are runs; per-shard result rows
  // are either a run's children (referenced by a parent's
  // childReportIds) or standalone runs (old DO runs, never a child).
  const childIds = new Set<string>();
  const parents: Array<{
    row: (typeof resolved)[number]["row"];
    body: string;
    run: D1ScreenRun;
  }> = [];
  const standalone: Array<{ row: (typeof resolved)[number]["row"]; body: string }> = [];
  for (const item of resolved) {
    const parentRun = screenRunFromParentReportRow(item.row, item.body);
    if (parentRun) {
      parents.push({ row: item.row, body: item.body, run: parentRun });
      try {
        const parsedBody = JSON.parse(item.body) as { childReportIds?: unknown };
        if (Array.isArray(parsedBody.childReportIds)) {
          for (const id of parsedBody.childReportIds) {
            if (typeof id === "string" && id) childIds.add(id);
          }
        }
      } catch {
        // No child linkage on this parent; its opportunities stay empty.
      }
      continue;
    }
    if (screenerRunResultFromReportBody(item.body)) standalone.push(item);
  }
  const runs: Array<{ run: D1ScreenRun; atMs: number }> = [];
  for (const parent of parents) {
    const opportunities = await childOpportunitiesForParent(
      env,
      adapter,
      tenantId,
      parent.body,
    );
    parent.run.opportunities = opportunities;
    if (opportunities.length > parent.run.matchedCount) {
      parent.run.matchedCount = opportunities.length;
    }
    runs.push({ run: parent.run, atMs: parent.row.createdAtMs });
  }
  for (const item of standalone) {
    // A result row referenced by a parent is a shard, not a run.
    if (childIds.has(item.row.reportId)) continue;
    const run = screenRunFromReportRow(item.row, item.body);
    if (run) runs.push({ run, atMs: item.row.createdAtMs });
  }
  // Newest first, within the configured Stock Hub history window.
  runs.sort((a, b) => b.atMs - a.atMs);
  return runs.slice(0, historyLimit).map((entry) => entry.run);
}

/**
 * Issue #7131 — read one report blob (PDF/XLSX) from R2 by its
 * storage key (the pdfKey/xlsxKey the canonical body carries).
 * Returns null when R2 is unbound or the key is not stored — never
 * the DO blob store.
 */
async function reportBlobFromR2(
  env: Record<string, any>,
  key: string,
  fallbackExt: "pdf" | "xlsx" | "csv",
): Promise<{ bytes: Uint8Array; fileName: string } | null> {
  const store = createBlobStore(env as unknown as BlobStoreEnv);
  if (!store) return null;
  const obj = await store.get(r2KeyForStorageKey(key)).catch(() => null);
  if (!obj) return null;
  const fileName =
    obj.customMetadata?.fileName || `${key.split(":").pop() || "report"}.${fallbackExt}`;
  return { bytes: obj.bytes, fileName };
}

/** The subset of OrchestratorAgent surface the screener/research handlers need. */
/**
 * Issue #5975 - the owner's stored per-stage modes, resolved once per
 * dispatch. A missing agent or a config read failure answers undefined, which
 * leaves the deployment default (`RESEARCH_STAGE_MODES`) in force: the run
 * never fails because a preference could not be read, and no mode is
 * invented in its place.
 */
async function storedStageModesFor(
  deps: ScreenerResearchRouteDeps,
  userLogin: string,
): Promise<ResearchStageModes | undefined> {
  try {
    const agent = deps.getResearchAgent?.(userLogin);
    if (!agent) return undefined;
    const config = await agent.getResearchConfig();
    return config.stageModes && Object.keys(config.stageModes).length > 0
      ? config.stageModes
      : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Issue #6466 parts 3–4 — the owner's stored execution limits for a
 * dispatch: per-stage timeouts, per-stage retry buckets, and the settlement
 * wait. Same fail-open shape as `storedStageModesFor`: a missing agent or a
 * config read failure answers undefined, which leaves the deployment
 * carriers in force — the run never fails because a preference could not
 * be read, and no limit is invented in its place.
 */
async function storedResearchLimitsFor(
  deps: ScreenerResearchRouteDeps,
  userLogin: string,
): Promise<
  | {
      stageTimeouts?: ResearchStageTimeouts;
      stageRetryBuckets?: ResearchStageRetryBuckets;
      settlementWaitMs?: number | null;
    }
  | undefined
> {
  try {
    const agent = deps.getResearchAgent?.(userLogin);
    if (!agent) return undefined;
    const config = await agent.getResearchConfig();
    const limits: {
      stageTimeouts?: ResearchStageTimeouts;
      stageRetryBuckets?: ResearchStageRetryBuckets;
      settlementWaitMs?: number | null;
    } = {};
    if (config.stageTimeouts && Object.keys(config.stageTimeouts).length > 0) {
      limits.stageTimeouts = config.stageTimeouts;
    }
    if (config.stageRetryBuckets && Object.keys(config.stageRetryBuckets).length > 0) {
      limits.stageRetryBuckets = config.stageRetryBuckets;
    }
    if (config.settlementWaitMs !== null && config.settlementWaitMs !== undefined) {
      limits.settlementWaitMs = config.settlementWaitMs;
    }
    return Object.keys(limits).length > 0 ? limits : undefined;
  } catch {
    return undefined;
  }
}

export interface ScreenerResearchRouteDeps {
  stores?: import("../../../services/jobPipelineEngine").JobPipelineDeps["stores"];
  /**
   * Issue #7131 — the DO-bound members are OPTIONAL. The Worker
   * dispatcher (brokerScreenerWorkerApi) passes only `{ env }` (the
   * D1-backed read surface); the mount (routeRequest) passes the full
   * set. A route that needs a DO-bound member guards for its absence
   * (503 with a named reason), never a TypeError. The screener read
   * surface (latest / report.pdf / report.xlsx / report.csv) is D1/R2
   * and needs none of these.
   */
  /** ScreenerAgent accessor (owner: OrchestratorAgent.getScreenerAgent - was `this.getScreenerAgent`). */
  getScreenerAgent?(userLogin?: string): ScreenerAgent;
  /** Execution-context accessor (owner: OrchestratorAgent.getScreenerExecutionContext - was `this.getScreenerExecutionContext`). */
  getScreenerExecutionContext?(): Promise<ScreenerExecutionContext | undefined>;
  /** ResearchAgent accessor (owner: OrchestratorAgent.getResearchAgent - was `this.getResearchAgent`). */
  getResearchAgent?(userLogin?: string): ResearchAgent | null;
  /** Single-owner research run pipeline (owner: OrchestratorAgent.runResearchAndPublish - was `(t, u) => this.runResearchAndPublish(t, u)`); the #308 canonical store lives inside it. */
  runResearchAndPublish?(
    trigger: "manual" | "scheduled",
    userLogin?: string,
    selection?: {
      brokerId?: string;
      mode?: string;
      runId?: string;
      stage?: "analyze" | "generate" | "deliver";
      report?: import("../../../services/researchPipeline").ResearchReport;
      publication?: unknown;
    },
  ): Promise<{
    success: boolean;
    error?: string;
    reportId?: string | null;
    created?: boolean;
    emailed?: boolean;
    report?: unknown;
  }>;
  /** ORM accessor (owner: OrchestratorAgent.getOrm - was `this.getOrm()`); the #754 adaptation services take it as their SqlStorage (post-#887 the ORM satisfies that interface). */
  getOrm?: () => DatabaseORM;
  /**
   * Issue #1661: DO blob handle for full capture (mirrors the
   * getStorageSql idiom). Optional — mock ctxs without it degrade
   * to today's outcome-only contract via `deps.getStorage?.()`.
   */
  getStorage?(): any;
  /** Worker environment (owner: OrchestratorAgent - `this.env`); the Phase 6 tick delivery builds its channel senders from it. */
  env: Record<string, any>;
  /** mas_settings raw read (owner: OrchestratorAgent.readSettingRaw - was `this.readSettingRaw`). */
  readSettingRaw?(key: string): string | null;
  /** mas_settings write (owner: OrchestratorAgent.writeSetting - was `this.writeSetting`). */
  writeSetting?(key: string, value: string): void;
  /**
   * Issue Qunsultant/cfagent#2037 — tick trace id carried from the
   * dispatch's traceparent (set by the OrchestratorAgent delegation
   * from the request headers; null when the dispatch carried none).
   */
  traceId?: string | null;
}

/**
 * Issue Qunsultant/cfagent#2037 — record one tick-job outcome in the
 * single mas_events sink (with streak/alert via the existing Slack
 * route). Never throws and never changes the handler's response:
 * the outcome row is observation, not the job. The ORM events port
 * is read lazily so a mock context without it degrades to a
 * recorded:false no-op instead of failing the tick.
 */
async function recordTickJobOutcome(
  deps: ScreenerResearchRouteDeps,
  sessionId: string,
  input: Omit<ScheduledJobOutcomeInput, "job"> & { job: ScheduledJobId },
): Promise<void> {
  try {
    await recordScheduledJobOutcome(
      {
        store: scheduledJobOutcomeStoreFromAuditEvents(
          () => auditEventPort(deps.env as unknown as { AGENT_DB?: unknown }),
          sessionId,
        ),
        alert: async (text: string) => {
          await postSlackText({
            post: resourceSlackPost,
            env: deps.env as unknown as SlackDeliveryEnv,
            text,
          });
        },
        threshold: resolveScheduledJobAlertThreshold(
          deps.env as unknown as Record<string, unknown>,
        ),
      },
      input,
    );
  } catch {
    // Observation never fails the response.
  }
}

/**
 * Issue #3121 #4241 — record one ledger row for a fired nightly
 * research run (jobId = scheduleId = the record id, so the Schedules
 * home's runs routes join on the record id with no mapping). The row
 * is the single entry the one ledger carries for the run; the
 * #2037 tick-outcome sink still records the run's mas_events outcome
 * (ran / skipped / failed). Best-effort and total: a missing store
 * (a null D1 store) is a no-op, and a failed write never throws —
 * recording never fails the tick. Only successful firings are
 * recorded here; a failed run is observable via the tick-outcome sink.
 *
 * Issue #6101 — the row lands in D1 (the store resolves from the
 * caller's env); the DO writer is gone.
 */
export async function recordNightlyResearchLedgerRun(
  store: D1JobRunRecordStore | null | undefined,
  started: string,
  finished: string,
  attribution?: Partial<LedgerAttribution>,
): Promise<void> {
  if (!store) return;
  try {
    await recordLedgerRunD1(
      store,
      {
        system: "orchestrator-schedule",
        jobId: NIGHTLY_RESEARCH_RECORD_ID,
        operation: "nightly-research",
        started,
        finished,
        outcome: "success",
        triggeredBy: "scheduled",
        scheduleId: NIGHTLY_RESEARCH_RECORD_ID,
      },
      attribution,
    );
  } catch {
    // Recording never fails the tick.
  }
}

/**
 * Screener + autonomous research routes. Invoked from routeRequest at the
 * exact position the original blocks occupied (after the
 * handleMarketDataCompareScreenRoutes delegation, before the task schedules
 * block); returns a Response when one of the owned paths matches, or null
 * to continue sequential matching.
 */
/**
 * Issue #6378 — one stage's output, on demand. The page asks for the stage an
 * operator opened, so six stages' artifacts never ride one page load; the
 * requested stage keeps its `output`, every other stage's is dropped (not set
 * to undefined: the key is absent, so a reader cannot mistake it for an empty
 * artifact). `""` and `"1"` keep every stage's output — the whole-read form.
 */
export function withRequestedStageOutput<
  T extends { stages: Array<{ stageId: string; output?: unknown }> },
>(read: T, wanted: string): T {
  if (!wanted || wanted === "1") return read;
  return {
    ...read,
    stages: read.stages.map((row) => {
      if (row.stageId === wanted) return row;
      const copy: { stageId: string; output?: unknown } = { ...row };
      delete copy.output;
      return copy as T["stages"][number];
    }),
  };
}

export async function handleScreenerResearchRoutes(
  // #6983: the composed pair leads every handler signature.
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScreenerResearchRouteDeps,
  request: Request,
  url: URL,
  path: string,
  sessionId: string,
): Promise<Response | null> {
  void execution;
  void universal;
  if (
    execution instanceof Request &&
    universal instanceof URL &&
    typeof deps === "string" &&
    typeof request === "string" &&
    url && typeof (url as any) === "object"
  ) {
    const legacyDeps = url as unknown as ScreenerResearchRouteDeps;
    return handleScreenerResearchRoutes(
      undefined,
      undefined,
      legacyDeps,
      execution,
      universal,
      deps,
      request,
    );
  }
    // Issue #212/#261: latest screener runs (GET /api/screener/latest).
    // Issue #7131 — served from the D1 canonical report rows (source
    // "screener", the SupraRec D1 ledger), never the ScreenerAgent DO
    // history. The DO history (screener:history) stays frozen and
    // unread; new runs land in D1 from the cutover forward. An
    // unbound ledger is a coded 503, never a TypeError 500 and never
    // a silent empty history (the client renders error + Retry).
    // Note: server.ts strips the /api prefix before forwarding, so the DO
    // sees /screener/latest.
    if (path.endsWith("/screener/latest") && request.method === "GET") {
      try {
        const ownerLogin = request.headers.get("x-user-login") || sessionId;
        if (!ownerLogin) return unauthenticatedResponse();
        const runs = await latestScreenerRunsFromD1(deps.env, ownerLogin);
        return Response.json({
          count: runs.length,
          runs,
          latest: runs[0] ?? null,
          historyLimit: getScreenerConfig(deps.env).acquisition.historyLimit,
          timestamp: new Date().toISOString(),
        });
      } catch (err: any) {
        const message = err?.message || "Failed to load screener runs";
        const unavailable = /AGENT_DB is not bound/.test(message);
        return Response.json(
          { error: message, runs: [] },
          { status: unavailable ? 503 : 500 },
        );
      }
    }

    // Issue #269: downloadable PDF report of the latest screener run.
    // Issue #7131 — served from R2 by the storage key the D1 canonical
    // row carries (pdfKey), never the ScreenerAgent DO blob store.
    if (path.endsWith("/screener/report.pdf") && request.method === "GET") {
      try {
        const url = new URL(request.url);
        const key = url.searchParams.get("key");
        const ownerLogin = request.headers.get("x-user-login") || sessionId;
        if (!ownerLogin) return unauthenticatedResponse();
        let pdfKey = key ?? undefined;
        if (!pdfKey) {
          const runs = await latestScreenerRunsFromD1(deps.env, ownerLogin);
          pdfKey = runs[0]?.pdfKey;
        }
        const pdf = pdfKey ? await reportBlobFromR2(deps.env, pdfKey, "pdf") : null;
        if (!pdf) {
          return Response.json({ error: "No screener report available yet" }, { status: 404 });
        }
        return new Response(pdf.bytes as unknown as BodyInit, {
          headers: {
            "Content-Type": "application/pdf",
            "Content-Disposition": `attachment; filename="${pdf.fileName}"`,
            "Content-Length": String(pdf.bytes.length),
          },
        });
      } catch (err: any) {
        return Response.json({ error: err.message || "Failed to load report" }, { status: 500 });
      }
    }

    // Issue #1278 (#1173 R5): regenerate the latest run's PDF (the
    // recovery path for a run whose PDF generation failed). No
    // re-screen — the ScreenerAgent re-runs the report pipeline for
    // its stored latest run and records the outcome on it.
    // Issue #7131 — the DO report pipeline is retired from the Worker
    // path: when no agent is bound (the Worker dispatcher), this
    // answers 501 with a named reason instead of throwing a
    // TypeError. Regeneration through the workflow's generate stage
    // is a follow-on (see the issue's Loose-ends register).
    if (path.endsWith("/screener/report/regenerate") && request.method === "POST") {
      try {
        const ownerLogin = request.headers.get("x-user-login") || sessionId;
        if (!ownerLogin) return unauthenticatedResponse();
        const agent = deps.getScreenerAgent?.(ownerLogin);
        if (!agent) {
          return Response.json(
            { error: "Report regeneration is unavailable: the DO report pipeline is retired and no workflow regeneration exists yet." },
            { status: 501 },
          );
        }
        const out = await agent.regenerateLatestReport();
        if (!out.timestamp) {
          return Response.json({ error: out.pdfError || "No screener run to regenerate" }, { status: 404 });
        }
        return Response.json({
          pdfStatus: out.pdfStatus,
          pdfKey: out.pdfKey,
          pdfError: out.pdfError,
          timestamp: out.timestamp,
          reportUrl: out.pdfKey ? `/api/screener/report.pdf?key=${encodeURIComponent(out.pdfKey)}` : undefined,
        }, { status: out.pdfStatus === "generated" ? 200 : 502 });
      } catch (err: any) {
        return Response.json({ error: err.message || "Failed to regenerate report" }, { status: 500 });
      }
    }

    // Downloadable XLSX report of the screener run (multi-tab: Screened Stocks + Formulas & Methodology).
    // Issue #7131 — served from R2 by the storage key the D1 canonical
    // row carries (xlsxKey), never the ScreenerAgent DO blob store.
    if (path.endsWith("/screener/report.xlsx") && request.method === "GET") {
      try {
        const url = new URL(request.url);
        const key = url.searchParams.get("key");
        const ownerLogin = request.headers.get("x-user-login") || sessionId;
        if (!ownerLogin) return unauthenticatedResponse();
        let xlsxKey = key ?? undefined;
        if (!xlsxKey) {
          const runs = await latestScreenerRunsFromD1(deps.env, ownerLogin);
          xlsxKey = runs[0]?.xlsxKey;
        }
        const xlsx = xlsxKey ? await reportBlobFromR2(deps.env, xlsxKey, "xlsx") : null;
        if (!xlsx) {
          return Response.json({ error: "No screener XLSX report available yet" }, { status: 404 });
        }
        return new Response(xlsx.bytes as unknown as BodyInit, {
          headers: {
            "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            "Content-Disposition": `attachment; filename="${xlsx.fileName}"`,
            "Content-Length": String(xlsx.bytes.length),
          },
        });
      } catch (err: any) {
        return Response.json({ error: err.message || "Failed to load XLSX report" }, { status: 500 });
      }
    }

    // Issue #1346: downloadable CSV report of the screener run
    // (mirrors the XLSX route; the key must be screener:csv: —
    // enforced in the agent getter — so this route cannot serve a
    // PDF/XLSX blob as CSV).
    // Issue #7131 — served from R2 by the storage key the D1 canonical
    // row carries (csvKey), never the ScreenerAgent DO blob store.
    if (path.endsWith("/screener/report.csv") && request.method === "GET") {
      try {
        const url = new URL(request.url);
        const key = url.searchParams.get("key");
        const ownerLogin = request.headers.get("x-user-login") || sessionId;
        if (!ownerLogin) return unauthenticatedResponse();
        let csvKey = key ?? undefined;
        if (!csvKey) {
          const runs = await latestScreenerRunsFromD1(deps.env, ownerLogin);
          csvKey = runs[0]?.csvKey;
        }
        const csv = csvKey ? await reportBlobFromR2(deps.env, csvKey, "csv") : null;
        if (!csv) {
          return Response.json({ error: "No screener CSV report available yet" }, { status: 404 });
        }
        return new Response(csv.bytes as unknown as BodyInit, {
          headers: {
            "Content-Type": "text/csv",
            "Content-Disposition": `attachment; filename="${csv.fileName}"`,
            "Content-Length": String(csv.bytes.length),
          },
        });
      } catch (err: any) {
        return Response.json({ error: err.message || "Failed to load CSV report" }, { status: 500 });
      }
    }

    // Issue #1335: goal-screen report artifacts (PDF + XLSX + CSV) —
    // served from the ScreenerAgent blob store. The key must be
    // goal_screen-namespaced (enforced again in the agent getter), so
    // a goal-screen link cannot read stock/options blobs.
    if (
      (path.endsWith("/screening/goal-screen/report.pdf") ||
        path.endsWith("/screening/goal-screen/report.xlsx") ||
        path.endsWith("/screening/goal-screen/report.csv")) &&
      request.method === "GET"
    ) {
      try {
        const url = new URL(request.url);
        const key = url.searchParams.get("key");
        if (!key) {
          return Response.json({ error: "A report key is required" }, { status: 400 });
        }
        const ownerLogin = request.headers.get("x-user-login") || (await deps.getScreenerExecutionContext?.())?.userLogin;
        if (!ownerLogin) return unauthenticatedResponse();
        const agent = deps.getScreenerAgent?.(ownerLogin);
        if (!agent) {
          return Response.json({ error: "Goal-screen report unavailable: no screener agent is bound." }, { status: 503 });
        }
        const artifact = await agent.getGoalScreenArtifactByKey(key);
        if (!artifact) {
          return Response.json({ error: "No goal-screen report found for that key" }, { status: 404 });
        }
        // NB: do NOT branch on path.endsWith here — the thin-router
        // inventory test extracts every such condition in this
        // handler, and these would duplicate the route's own entries.
        const ext = path.slice(path.lastIndexOf("."));
        const contentType =
          ext === ".pdf"
            ? "application/pdf"
            : ext === ".xlsx"
              ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              : "text/csv";
        return new Response(artifact.bytes as unknown as BodyInit, {
          headers: {
            "Content-Type": contentType,
            "Content-Disposition": `attachment; filename="${artifact.fileName}"`,
            "Content-Length": String(artifact.bytes.length),
          },
        });
      } catch (err: any) {
        return Response.json({ error: err.message || "Failed to load goal-screen report" }, { status: 500 });
      }
    }

    // Issue #1195 (#1173 R3b): Options XLSX download endpoint (mirrors stock).
    if (path.endsWith("/options/report.xlsx") && request.method === "GET") {
      try {
        const url = new URL(request.url);
        const key = url.searchParams.get("key");
        const ownerLogin = request.headers.get("x-user-login") || (await deps.getScreenerExecutionContext?.())?.userLogin;
        if (!ownerLogin) return unauthenticatedResponse();
        const agent = deps.getScreenerAgent?.(ownerLogin);
        if (!agent) {
          return Response.json({ error: "Options XLSX report unavailable: no screener agent is bound." }, { status: 503 });
        }
        const xlsx = key ? await agent.getOptionsXlsxByKey(key) : await agent.getLatestOptionsXlsx();
        if (!xlsx) {
          return Response.json({ error: "No options XLSX report available yet" }, { status: 404 });
        }
        return new Response(xlsx.bytes as unknown as BodyInit, {
          headers: {
            "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            "Content-Disposition": `attachment; filename="${xlsx.fileName}"`,
            "Content-Length": String(xlsx.bytes.length),
          },
        });
      } catch (err: any) {
        return Response.json({ error: err.message || "Failed to load XLSX report" }, { status: 500 });
      }
    }

    // Issue #1346: Options CSV download endpoint (mirrors options
    // XLSX; the key must be options:csv: — enforced in the agent
    // getter).
    if (path.endsWith("/options/report.csv") && request.method === "GET") {
      try {
        const url = new URL(request.url);
        const key = url.searchParams.get("key");
        const ownerLogin = request.headers.get("x-user-login") || (await deps.getScreenerExecutionContext?.())?.userLogin;
        if (!ownerLogin) return unauthenticatedResponse();
        const agent = deps.getScreenerAgent?.(ownerLogin);
        if (!agent) {
          return Response.json({ error: "Options CSV report unavailable: no screener agent is bound." }, { status: 503 });
        }
        const csv = key ? await agent.getOptionsCsvByKey(key) : await agent.getLatestOptionsCsv();
        if (!csv) {
          return Response.json({ error: "No options CSV report available yet" }, { status: 404 });
        }
        return new Response(csv.bytes as unknown as BodyInit, {
          headers: {
            "Content-Type": "text/csv",
            "Content-Disposition": `attachment; filename="${csv.fileName}"`,
            "Content-Length": String(csv.bytes.length),
          },
        });
      } catch (err: any) {
        return Response.json({ error: err.message || "Failed to load CSV report" }, { status: 500 });
      }
    }

    // Issue #361: Options PDF download endpoint (mirrors stock).
    if (path.endsWith("/options/report.pdf") && request.method === "GET") {
      try {
        const url = new URL(request.url);
        const key = url.searchParams.get("key") || url.searchParams.get("filename");
        const ownerLogin = request.headers.get("x-user-login") || (await deps.getScreenerExecutionContext?.())?.userLogin;
        if (!ownerLogin) return unauthenticatedResponse();
        if (!deps.getScreenerAgent) {
          return Response.json({ error: "Options report unavailable: no screener agent is bound." }, { status: 503 });
        }
        const pdf = key
          ? await deps.getScreenerAgent?.(ownerLogin).getOptionsPdfByKey(key)
          : await deps.getScreenerAgent?.(ownerLogin).getLatestOptionsPdf();
        if (!pdf) {
          return Response.json({ error: "No options report available yet" }, { status: 404 });
        }
        return new Response(pdf.bytes as unknown as BodyInit, {
          headers: {
            "Content-Type": "application/pdf",
            "Content-Disposition": `attachment; filename="${pdf.fileName}"`,
            "Content-Length": String(pdf.bytes.length),
          },
        });
      } catch (err: any) {
        return Response.json({ error: err.message || "Failed to load report" }, { status: 500 });
      }
    }

    // Issue #335: research-run PDF download (mirrors screener/options PDFs).
    if (path.endsWith("/research/report.pdf") && request.method === "GET") {
      try {
        const url = new URL(request.url);
        const key = url.searchParams.get("key") || "latest";
        const userLogin =
          request.headers.get("x-user-login") ||
          (await deps.getScreenerExecutionContext?.())?.userLogin;
        if (!userLogin) return unauthenticatedResponse();
        const agent = deps.getResearchAgent?.(userLogin);
        if (!agent) {
          return Response.json(
            { error: "ResearchAgent binding not configured." },
            { status: 503 }
          );
        }
        const pdf = await agent.getResearchPdfByKey(key);
        if (!pdf) {
          return Response.json(
            { error: "No research report PDF available yet" },
            { status: 404 }
          );
        }
        return new Response(pdf.bytes as unknown as BodyInit, {
          headers: {
            "Content-Type": "application/pdf",
            "Content-Disposition": `attachment; filename="${pdf.fileName}"`,
            "Content-Length": String(pdf.bytes.length),
          },
        });
      } catch (err: any) {
        return Response.json(
          { error: err.message || "Failed to load research report" },
          { status: 500 }
        );
      }
    }

    // Issue #2167: research-run workbook and CSV downloads (mirror the PDF
    // route). Keys carry the report:xlsx:research: / report:csv:research:
    // families the run records; there is no "latest" pointer for these, so a
    // missing key is an explicit 404 rather than a guess.
    if (path.endsWith("/research/report.xlsx") && request.method === "GET") {
      try {
        const url = new URL(request.url);
        const key = url.searchParams.get("key");
        const userLogin =
          request.headers.get("x-user-login") ||
          (await deps.getScreenerExecutionContext?.())?.userLogin;
        if (!userLogin) return unauthenticatedResponse();
        const agent = deps.getResearchAgent?.(userLogin);
        if (!agent) {
          return Response.json(
            { error: "ResearchAgent binding not configured." },
            { status: 503 }
          );
        }
        const xlsx = key ? await agent.getResearchXlsxByKey(key) : null;
        if (!xlsx) {
          return Response.json(
            { error: "No research report XLSX available yet" },
            { status: 404 }
          );
        }
        return new Response(xlsx.bytes as unknown as BodyInit, {
          headers: {
            "Content-Type":
              "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            "Content-Disposition": `attachment; filename="${xlsx.fileName}"`,
            "Content-Length": String(xlsx.bytes.length),
          },
        });
      } catch (err: any) {
        return Response.json(
          { error: err.message || "Failed to load research report XLSX" },
          { status: 500 }
        );
      }
    }

    // Issue #2167: research-run CSV download (same contract as the workbook).
    if (path.endsWith("/research/report.csv") && request.method === "GET") {
      try {
        const url = new URL(request.url);
        const key = url.searchParams.get("key");
        const userLogin =
          request.headers.get("x-user-login") ||
          (await deps.getScreenerExecutionContext?.())?.userLogin;
        if (!userLogin) return unauthenticatedResponse();
        const agent = deps.getResearchAgent?.(userLogin);
        if (!agent) {
          return Response.json(
            { error: "ResearchAgent binding not configured." },
            { status: 503 }
          );
        }
        const csv = key ? await agent.getResearchCsvByKey(key) : null;
        if (!csv) {
          return Response.json(
            { error: "No research report CSV available yet" },
            { status: 404 }
          );
        }
        return new Response(csv.bytes as unknown as BodyInit, {
          headers: {
            "Content-Type": "text/csv",
            "Content-Disposition": `attachment; filename="${csv.fileName}"`,
            "Content-Length": String(csv.bytes.length),
          },
        });
      } catch (err: any) {
        return Response.json(
          { error: err.message || "Failed to load research report CSV" },
          { status: 500 }
        );
      }
    }

    // ==========================================    // Issue #319: autonomous options research.
    // The manual route and the scheduled tick are thin triggers over the
    // single runResearchAndPublish entry (amendment 2) — only the trigger
    // source differs. Note: server.ts strips the /api prefix before
    // forwarding, so the DO sees /research/*.
    // ==========================================

    // Manual run (dashboard "Run now") — dispatches research:<runId> via #5120.
    const resolveResearchSql = (): SqlStorage | undefined => {
      try {
        return deps.getOrm?.() as unknown as SqlStorage | undefined;
      } catch {
        return undefined;
      }
    };
    const resolveResearchD1 = (): D1Database | undefined =>
      (deps.env as Record<string, unknown> | undefined)?.AGENT_DB as D1Database | undefined;

    if (path.endsWith("/research/run") && request.method === "POST") {
      const userLogin = request.headers.get("x-user-login") || sessionId;
      // Issue #7131 — the research pipeline is mount-provided; the
      // Worker dispatcher passes no runResearchAndPublish, so this
      // answers 503 with a named reason instead of a TypeError.
      if (!deps.runResearchAndPublish) {
        return Response.json(
          { success: false, error: "Research run unavailable: no research pipeline is bound." },
          { status: 503 },
        );
      }
      const runResearchAndPublish = deps.runResearchAndPublish;
      // Issue #5912 — the run may name its venue/mode; unset = the default.
      const selectionBody = (await request.json().catch(() => ({}))) as {
        brokerId?: string;
        mode?: string;
      };
      // Issue #6036 — the venue is resolved (and refused) here, before
      // dispatch: a misspelt mode or an unsupported broker × mode pair
      // comes back as a coded 400 instead of a paper run whose record
      // claims the requested string.
      let selection: { brokerId: string; mode: string } | undefined;
      try {
        const venue = resolveResearchVenue({
          brokerId: typeof selectionBody.brokerId === "string" ? selectionBody.brokerId : undefined,
          mode: typeof selectionBody.mode === "string" ? selectionBody.mode : undefined,
        });
        selection = { brokerId: venue.brokerId, mode: venue.mode };
      } catch (error) {
        if (isResearchVenueRefusal(error)) {
          return Response.json(
            { ok: false, code: error.code, error: error.message },
            { status: 400 },
          );
        }
        throw error;
      }
      try {
        // Issue #5975 - the owner's stored stage modes win over the
        // deployment default for this dispatch.
        const storedStageModes = await storedStageModesFor(deps, userLogin);
        // Issue #6466 parts 3–4 — the owner's stored execution limits win
        // over the deployment carriers for this dispatch, same rule.
        const storedLimits = await storedResearchLimitsFor(deps, userLogin);
        const dispatched = await dispatchResearchEngineRun({
          userLogin,
          trigger: "manual",
          ...(storedStageModes ? { stageModes: storedStageModes } : {}),
          ...(storedLimits ?? {}),
          sql: resolveResearchSql(),
          d1: resolveResearchD1(),
          env: deps.env as Record<string, string | undefined>,
          // Issue #6035 (b) — the full env, so a deployment hosting the
          // job-pipeline workflow executes the run durably, one step per stage.
          durableEnv: deps.env as unknown as Env,
          ...selection,
          // Issue #6040 — the six stage bodies come from the ONE in-process
          // builder the MCP host also uses; the route no longer carries its
          // own copy of the OODA stage wiring.
          researchDeps: createAgentResearchStepDeps({
            getResearchAgent: (login) => deps.getResearchAgent?.(login),
            runResearchAndPublish: runResearchAndPublish,
          }),
          execute: (runCtx) =>
            runCtx
              ? runWithResearchRunId(runCtx.runId, () =>
                  triggerManualResearch(runResearchAndPublish, userLogin, {
                    ...selection,
                    runId: runCtx.runId,
                    ...(runCtx.feed ? { feed: runCtx.feed } : {}),
                    ...(runCtx.enrich ? { enrich: runCtx.enrich } : {}),
                    ...(runCtx.deferPublication ? { stage: "analyze" as const } : {}),
                  }),
                )
              : triggerManualResearch(runResearchAndPublish, userLogin, selection),
        });
        return Response.json({
          ...dispatched.outcome,
          engineJobId: dispatched.engineJobId,
          runId: dispatched.runId,
          trigger: dispatched.trigger,
          stages: dispatched.stageVisibility,
          storageMode: dispatched.storageMode,
          cutoverMode: dispatched.cutoverMode,
        });
      } catch (err: any) {
        return Response.json(
          { success: false, error: err?.message || "Research run failed." },
          { status: 500 }
        );
      }
    }

    // Issue #5917 — the stage list for one run, so the page can gate each
    // stage's actions on its real status (GET /research/runs/:runId/stages).
    const stagesListMatch = path.match(/\/research\/runs\/([^/]+)\/stages$/);
    if (stagesListMatch && request.method === "GET") {
      const userLogin = request.headers.get("x-user-login") || sessionId;
      // Issue #6378 — `?includeOutput=<stageId>` is the inline viewer's read:
      // the SAME stage read, under the same owner scoping, with the one
      // stage's persisted output attached. No second route, no second store.
      const includeOutput = (new URL(request.url).searchParams.get("includeOutput") || "").trim();
      try {
        const stages = await readResearchStages(
          {
            runId: decodeURIComponent(stagesListMatch[1]),
            userLogin,
            sql: resolveResearchSql(),
            d1: resolveResearchD1(),
            env: deps.env as Record<string, string | undefined>,
          },
          includeOutput ? { includeStageOutputs: true } : undefined,
        );
        return Response.json(withRequestedStageOutput(stages, includeOutput));
      } catch (err: any) {
        return Response.json({ error: err?.message || "Failed to read research stages." }, { status: 503 });
      }
    }

    // Per-stage control for research:<runId> (#5120): POST /research/runs/:runId/stages/:stageId
    const stageMatch = path.match(/\/research\/runs\/([^/]+)\/stages\/([^/]+)$/);
    if (stageMatch && request.method === "POST") {
      const userLogin = request.headers.get("x-user-login") || sessionId;
      let op: ResearchStageOp = "status";
      try {
        const body = (await request.json().catch(() => ({}))) as { op?: ResearchStageOp };
        if (body.op) op = body.op;
      } catch {
        // default op = status
      }
      try {
        const result = await executeResearchStageControl({
          runId: decodeURIComponent(stageMatch[1]),
          stageId: decodeURIComponent(stageMatch[2]),
          op,
          userLogin,
          ...(deps.stores ? { stores: deps.stores } : {}),
          sql: resolveResearchSql(),
          d1: resolveResearchD1(),
          env: deps.env as Record<string, string | undefined>,
          researchDeps: {
            runOodaAnalysis: (runCtx) => {
              // Issue #5911 — the run id the step already holds is THE id:
              // the pipeline must not mint a second one.
              // Issue #7131 — the research pipeline is mount-provided;
              // without it the stage control fails with a named error
              // instead of a TypeError.
              const runResearchAndPublish = deps.runResearchAndPublish;
              if (!runResearchAndPublish) {
                throw new Error("Research run unavailable: no research pipeline is bound.");
              }
              return runWithResearchRunId(runCtx.runId, () =>
                triggerManualResearch(runResearchAndPublish, runCtx.userLogin, {
                  runId: runCtx.runId,
                  ...(runCtx.brokerId ? { brokerId: runCtx.brokerId } : {}),
                  ...(runCtx.mode ? { mode: runCtx.mode } : {}),
                }),
              );
            },
            runEvaluateStage: async (evalCtx) => {
              const agent = deps.getResearchAgent?.(evalCtx.userLogin);
              if (!agent?.evaluateRun) return null;
              return (await agent.evaluateRun(evalCtx.runId, evalCtx.userLogin)) as any;
            },
          },
        });
        return Response.json(result);
      } catch (err: any) {
        return Response.json(
          { ok: false, error: err?.message || "Research stage control failed." },
          { status: 400 }
        );
      }
    }

    // Latest + history (trigger-labeled; one view serves both run types).
    if (path.endsWith("/research/latest") && request.method === "GET") {
      const userLogin = request.headers.get("x-user-login") || sessionId;
      const agent = deps.getResearchAgent?.(userLogin);
      if (!agent) return Response.json({ latest: null });
      const latest = await agent.getLatest();
      return Response.json({ latest });
    }
    if (path.endsWith("/research/history") && request.method === "GET") {
      const userLogin = request.headers.get("x-user-login") || sessionId;
      const agent = deps.getResearchAgent?.(userLogin);
      if (!agent) return Response.json({ history: [] });
      const history = await agent.getHistory();
      return Response.json({ history });
    }
    // Issue #340: track record — published ideas joined to evaluations.
    if (path.endsWith("/research/track-record") && request.method === "GET") {
      const userLogin = request.headers.get("x-user-login") || sessionId;
      const agent = deps.getResearchAgent?.(userLogin);
      if (!agent) {
        return Response.json({ error: "ResearchAgent binding not configured." }, { status: 503 });
      }
      const trackRecord = await agent.getTrackRecord();
      return Response.json({ trackRecord });
    }

    // Issue #654: calibration dashboard — direction accuracy over the
    // #340 track record, per thesis, per strategy, per regime, per
    // month. Measurement only: this reads the recorded evaluations,
    // never recomputes outcomes and never touches thresholds or
    // weights (those stay behind #17's reviewed-config rule).
    if (path.endsWith("/research/track-record/calibration") && request.method === "GET") {
      const userLogin = request.headers.get("x-user-login") || sessionId;
      const agent = deps.getResearchAgent?.(userLogin);
      if (!agent) {
        return Response.json({ error: "ResearchAgent binding not configured." }, { status: 503 });
      }
      const { buildCalibrationFromTrackRecord } = await import("../../../services/calibrationReport");
      const trackRecord = await agent.getTrackRecord();
      return Response.json({ calibration: buildCalibrationFromTrackRecord(trackRecord.ideas) });
    }

    // Issue #754: strategy weights — read path. Current weights plus the
    // policy evaluation (weighted vs unweighted win rate + proposals).
    // Measurement surface; reading weights here changes no ranking —
    // production consumption stays behind #17's reviewed-config rule.
    if (path.endsWith("/adaptation/weights") && request.method === "GET") {
      const userLogin = request.headers.get("x-user-login") || sessionId;
      const agent = deps.getResearchAgent?.(userLogin);
      if (!agent) {
        return Response.json({ error: "ResearchAgent binding not configured." }, { status: 503 });
      }
      const { buildWeightPolicyEvaluation } = await import("../../../services/strategyWeightsV2");
      const trackRecord = await agent.getTrackRecord();
      // Consolidation #1257 flip (C5's flag is retired): v2 always
      // (collapsed to plain strategy keys so the hub renders
      // unchanged, plus the full regime map for transparency); the
      // evaluation builder is the same, fed the collapsed map.
      const { getStrategyWeightsV2, getStrategyWeightsV2Collapsed } = await import("../../../services/strategyWeightsV2");
      const weights = getStrategyWeightsV2Collapsed(deps.getOrm?.() as DatabaseORM);
      return Response.json({
        weights,
        weightsByRegime: getStrategyWeightsV2(deps.getOrm?.() as DatabaseORM),
        weightsSource: "v2",
        evaluation: buildWeightPolicyEvaluation(trackRecord, weights),
      });
    }

    // Issue #754: run the calibration-driven weight adjustment job.
    // Fire/no-fire for the scheduled ride is decided inside the job
    // (ISO-week guard + the #756 kill switch); a manual call may pass
    // { force: true }. Every application is budget-checked and audited
    // via #755's seam.
    if (path.endsWith("/adaptation/weights/run") && request.method === "POST") {
      const userLogin = request.headers.get("x-user-login") || sessionId;
      const agent = deps.getResearchAgent?.(userLogin);
      if (!agent) {
        return Response.json({ error: "ResearchAgent binding not configured." }, { status: 503 });
      }
      const body = (await request.json().catch(() => null)) as { force?: boolean } | null;
      // Consolidation #1257 flip (C5's flag is retired): the v2
      // adjustment runs behind the SAME fire/no-fire semantics as
      // the old v1 job — ISO-week guard (same settings key, so one
      // adjustment per week regardless of engine) + kill switch
      // inside the v2 job. The v2 result carries regime per entry;
      // the v1-only skipped detail fields are absent (documented
      // C5 delta).
      const { buildWeightsV2Slices, runWeightsV2Adjustment } = await import("../../../services/strategyWeightsV2");
      const { isoWeekKey, WEIGHTS_LAST_RUN_WEEK_KEY } = await import("../../../services/strategyWeightsV2");
      const { RESEARCH_CONFIG_DEFAULTS } = await import("../../../services/researchConfig");
      const trackRecord = await agent.getTrackRecord();
      const researchConfig = await agent.getResearchConfig().catch(() => null);
      const costs = {
        feePerContract: researchConfig?.feePerContract ?? RESEARCH_CONFIG_DEFAULTS.feePerContract,
        slippagePerContract: researchConfig?.slippagePerContract ?? RESEARCH_CONFIG_DEFAULTS.slippagePerContract,
      };
      const slices = buildWeightsV2Slices(
        trackRecord.ideas.map((idea: any) => ({
          structure: idea.structure,
          regime: idea.regime,
          contractsPerUnit: idea.contractsPerUnit,
          evaluation: idea.evaluation
            ? {
                pnlEstimatePerUnit: idea.evaluation.pnlEstimatePerUnit,
                rMultiple: idea.evaluation.rMultiple,
                evaluatedAt: idea.evaluation.evaluatedAt,
              }
            : null,
        })),
        costs
      );
      const now = new Date();
      if (body?.force !== true && deps.readSettingRaw?.(WEIGHTS_LAST_RUN_WEEK_KEY) === isoWeekKey(now)) {
        // Issue Qunsultant/cfagent#2037 — the already-ran skip leaves
        // a mas_events row like every other job outcome. Response
        // shape unchanged.
        await recordTickJobOutcome(deps, sessionId, {
          job: "adaptation",
          outcome: "skipped",
          traceId: deps.traceId ?? null,
          reason: "already ran this week",
        });
        return Response.json({
          success: true,
          considered: slices.length,
          adjusted: [],
          blocked: [],
          skipped: "already ran this week",
          weightsSource: "v2",
          timestamp: now.toISOString(),
        });
      }
      const result = runWeightsV2Adjustment(deps.getOrm?.() as DatabaseORM, slices, { now });
      if (!result.halted && body?.force !== true) {
        deps.writeSetting?.(WEIGHTS_LAST_RUN_WEEK_KEY, isoWeekKey(now));
      }
      // Issue Qunsultant/cfagent#2037 — the ran outcome, recorded
      // after the durable week marker like the research ran above.
      // A throw inside the adjustment still propagates (no catch
      // added): the DO dispatch wrap emits the AE error event and
      // scheduled()'s observer records the failure — same sink.
      await recordTickJobOutcome(deps, sessionId, {
        job: "adaptation",
        outcome: "ran",
        traceId: deps.traceId ?? null,
      });
      return Response.json({ success: true, ...result, weightsSource: "v2", timestamp: now.toISOString() });
    }

    // Issue #757: improvement candidates — the Phase 5 queue. Listing is
    // read-only; generation converts track-record anomalies, reflection
    // findings (recovered from reflection learnings), and human
    // learnings into structured candidates. Generation applies
    // nothing — candidates reach production only via #758 → #759 → #760.
    // Consolidation #1257 (challenger re-point): the inbox lists
    // challengers, tenant-scoped. The envelope key stays "candidates"
    // so the panel changes only its item type; the items ARE
    // challengers (kind/title/regime/spec/status/evaluation).
    if (path.endsWith("/adaptation/candidates") && request.method === "GET") {
      const userLogin = request.headers.get("x-user-login") || sessionId;
      const { listChallengers } = await import("../../../services/championChallenger");
      const candidates = listChallengers(deps.getOrm?.() as DatabaseORM, userLogin);
      return Response.json({ candidates });
    }
    // Consolidation #1257: generate creates challengers from the
    // latest re-selection proposals (deduped on sourceProposalId).
    // The old #757 generation has no production caller and is retired
    // with its store; proposals are the only generation source.
    if (path.endsWith("/adaptation/candidates/generate") && request.method === "POST") {
      const userLogin = request.headers.get("x-user-login") || sessionId;
      const { generateChallengersFromProposals } = await import("../../../services/proposalChallengerBridge");
      const result = generateChallengersFromProposals(deps.getOrm?.() as DatabaseORM, userLogin);
      return Response.json({
        success: true,
        created: result.created,
        skipped: result.skipped,
        timestamp: new Date().toISOString(),
      });
    }

    // Consolidation #1257: evaluate runs the challenger's frozen-set
    // evaluation (walk-forward, holdout decides). The specs come
    // from the bridge mapping — champion = current state, challenger
    // differing only in what its kind changes — never invented here.
    // Gate runs the same evaluation and returns its verdict.
    async function evaluateChallengerRoute(candidateId: string, userLogin: string) {
      const { getChallenger, evaluateChallenger, getActiveStrategySet } = await import("../../../services/championChallenger");
      const { getStrategyWeightsV2ForRegime } = await import("../../../services/strategyWeightsV2");
      const { buildEvaluationSpecs } = await import("../../../services/proposalChallengerBridge");
      const orm = deps.getOrm?.() as DatabaseORM;
      const challenger = getChallenger(orm, userLogin, candidateId);
      if (!challenger) {
        return Response.json({ error: `challenger ${candidateId} not found.` }, { status: 404 });
      }
      const activeSet = getActiveStrategySet(orm, userLogin);
      const specs = buildEvaluationSpecs(challenger, {
        weightsForRegime: challenger.regime
          ? getStrategyWeightsV2ForRegime(orm, challenger.regime)
          : {},
        activeSet: activeSet ? activeSet.strategies : null,
      });
      const evaluation = await evaluateChallenger(orm, userLogin, candidateId, {
        championSpec: specs.championSpec,
        challengerSpec: specs.challengerSpec,
      });
      return { evaluation };
    }
    if (path.endsWith("/adaptation/candidates/evaluate") && request.method === "POST") {
      let body: any = {};
      try {
        body = await request.json();
      } catch {
        /* empty body */
      }
      const candidateId = typeof body?.candidateId === "string" ? body.candidateId : "";
      if (!candidateId) {
        return Response.json({ error: "candidateId is required." }, { status: 400 });
      }
      const userLogin = request.headers.get("x-user-login") || sessionId;
      const out = await evaluateChallengerRoute(candidateId, userLogin);
      if (out instanceof Response) return out;
      return Response.json({ success: true, evaluation: out.evaluation, timestamp: new Date().toISOString() });
    }
    if (path.endsWith("/adaptation/candidates/evaluations") && request.method === "GET") {
      const candidateId = url.searchParams.get("candidateId") || "";
      if (!candidateId) {
        return Response.json({ error: "candidateId query parameter is required." }, { status: 400 });
      }
      const userLogin = request.headers.get("x-user-login") || sessionId;
      const { getChallenger } = await import("../../../services/championChallenger");
      const challenger = getChallenger(deps.getOrm?.() as DatabaseORM, userLogin, candidateId);
      // Fail-soft read (the panel idiom): an unknown challenger has
      // no evaluations, not an error.
      return Response.json({ evaluations: challenger?.evaluation ? [challenger.evaluation] : [] });
    }

    // Consolidation C2 inbox reads, re-pointed to challenger records.
    // Reads are fail-soft (unknown challenger → empty); writes below
    // 404 on an unknown challenger.
    if (path.endsWith("/adaptation/candidates/approvals") && request.method === "GET") {
      const candidateId = url.searchParams.get("candidateId") || "";
      if (!candidateId) {
        return Response.json({ error: "candidateId query parameter is required." }, { status: 400 });
      }
      const userLogin = request.headers.get("x-user-login") || sessionId;
      const { listChallengerApprovals } = await import("../../../services/championChallenger");
      return Response.json({ approvals: listChallengerApprovals(deps.getOrm?.() as DatabaseORM, userLogin, candidateId) });
    }
    if (path.endsWith("/adaptation/candidates/verdicts") && request.method === "GET") {
      const candidateId = url.searchParams.get("candidateId") || "";
      if (!candidateId) {
        return Response.json({ error: "candidateId query parameter is required." }, { status: 400 });
      }
      const userLogin = request.headers.get("x-user-login") || sessionId;
      const { getChallenger } = await import("../../../services/championChallenger");
      const { verdictReasons } = await import("../../../services/proposalChallengerBridge");
      const challenger = getChallenger(deps.getOrm?.() as DatabaseORM, userLogin, candidateId);
      if (!challenger?.evaluation) {
        return Response.json({ verdicts: [] });
      }
      return Response.json({
        verdicts: [{
          id: challenger.id,
          challengerId: challenger.id,
          passed: challenger.evaluation.verdict === "pass",
          reasons: verdictReasons(challenger.evaluation),
          evaluatedAt: challenger.evaluation.evaluatedAt,
        }],
      });
    }

    // Consolidation #1257: recording an approval IS the decision.
    // The old #759 request-then-decide two-step (and its pending
    // state) is retired with the panel rework: approve takes the
    // decision directly, and the challenger locks (non-creator,
    // non-system approver) still apply inside recordChallengerApproval.
    if (path.endsWith("/adaptation/candidates/approve") && request.method === "POST") {
      let body: any = {};
      try {
        body = await request.json();
      } catch {
        /* empty body */
      }
      const candidateId = typeof body?.candidateId === "string" ? body.candidateId : "";
      const decision = body?.decision;
      if (!candidateId) {
        return Response.json({ error: "candidateId is required." }, { status: 400 });
      }
      if (decision !== "approved" && decision !== "rejected") {
        return Response.json({ error: "decision (approved|rejected) is required." }, { status: 400 });
      }
      const userLogin = request.headers.get("x-user-login") || sessionId;
      const { getChallenger, recordChallengerApproval } = await import("../../../services/championChallenger");
      if (!getChallenger(deps.getOrm?.() as DatabaseORM, userLogin, candidateId)) {
        return Response.json({ error: `challenger ${candidateId} not found.` }, { status: 404 });
      }
      const result = recordChallengerApproval(deps.getOrm?.() as DatabaseORM, userLogin, candidateId, {
        approver: userLogin,
        decision,
      });
      return Response.json({ success: result.ok, reason: result.reason ?? null, timestamp: new Date().toISOString() });
    }
    if (path.endsWith("/adaptation/candidates/gate") && request.method === "POST") {
      let body: any = {};
      try {
        body = await request.json();
      } catch {
        /* empty body */
      }
      const candidateId = typeof body?.candidateId === "string" ? body.candidateId : "";
      if (!candidateId) {
        return Response.json({ error: "candidateId is required." }, { status: 400 });
      }
      const userLogin = request.headers.get("x-user-login") || sessionId;
      const { verdictReasons } = await import("../../../services/proposalChallengerBridge");
      const out = await evaluateChallengerRoute(candidateId, userLogin);
      if (out instanceof Response) return out;
      return Response.json({
        success: true,
        verdict: {
          passed: out.evaluation.verdict === "pass",
          reasons: verdictReasons(out.evaluation),
        },
        timestamp: new Date().toISOString(),
      });
    }

    // #1257 post-hoc live check (owner go-ahead 2026-11-03). Landed AND
    // LEFT IN PLACE per the owner's 2026-11-03 direction ("don't remove
    // it"), which supersedes the draft's "never ship permanently" line:
    // the route stays until the owner directs removal. Read-only by
    // construction: SELECT only, no drain, no advance, no rollback, no
    // mutation of any kind. Same session auth as the surrounding
    // adaptation routes (x-user-login header or sessionId) — a standing
    // read path into the DO mas_promotions store for any authenticated
    // session, not operator-only.
    if (path.endsWith("/adaptation/promotions/active-check") && request.method === "GET") {
      const userLogin = request.headers.get("x-user-login") || sessionId;
      if (!userLogin) return unauthenticatedResponse();
      try {
        const sql = (deps.getOrm?.() as DatabaseORM | undefined)?.getSql();
        const { readPromotionsActiveCheck } = await import("../../../data/promotionsReadAdapter");
        const { inFlight, byStage } = readPromotionsActiveCheck(sql);
        return Response.json({
          inFlight,
          inFlightCount: inFlight.length,
          byStage,
          timestamp: new Date().toISOString(),
        });
      } catch {
        // AOP: the query failure is a coded outcome, never raw store
        // text to the client (outcome catalog + single resolver, #2381).
        const outcome = resolveOutcome("FAILURE_PROMOTIONS_ACTIVE_CHECK_QUERY");
        return Response.json(
          {
            code: outcome.code,
            error: codedMessage("FAILURE_PROMOTIONS_ACTIVE_CHECK_QUERY"),
          },
          { status: outcome.entry?.httpStatus ?? 500 }
        );
      }
    }
    if (path.endsWith("/adaptation/promotions") && request.method === "GET") {
      const candidateId = url.searchParams.get("candidateId") || "";
      if (!candidateId) {
        return Response.json({ error: "candidateId query parameter is required." }, { status: 400 });
      }
      const userLogin = request.headers.get("x-user-login") || sessionId;
      const { listPromotionRecords } = await import("../../../services/championChallenger");
      return Response.json({ promotions: listPromotionRecords(deps.getOrm?.() as DatabaseORM, userLogin, candidateId) });
    }
    // Consolidation #1257: challenger promotion + rollback. The
    // promoter/actor must be the approver of record (enforced inside
    // promoteChallenger); a refusal names the lock that held.
    if (path.endsWith("/adaptation/promotions/promote") && request.method === "POST") {
      let body: any = {};
      try {
        body = await request.json();
      } catch {
        /* empty body */
      }
      const candidateId = typeof body?.candidateId === "string" ? body.candidateId : "";
      if (!candidateId) {
        return Response.json({ error: "candidateId is required." }, { status: 400 });
      }
      const userLogin = request.headers.get("x-user-login") || sessionId;
      const { getChallenger, promoteChallenger } = await import("../../../services/championChallenger");
      if (!getChallenger(deps.getOrm?.() as DatabaseORM, userLogin, candidateId)) {
        return Response.json({ error: `challenger ${candidateId} not found.` }, { status: 404 });
      }
      // Issue #2346: the DO storage argument turns on the
      // transaction wrap for the promotion transition (the deps
      // getStorage idiom, #1661); mock ctxs without it keep the
      // sequential legacy execution.
      const result = promoteChallenger(deps.getOrm?.() as DatabaseORM, userLogin, candidateId, { actor: userLogin }, deps.getStorage?.());
      return Response.json({ success: result.ok, reason: result.reason ?? null, timestamp: new Date().toISOString() });
    }
    if (path.endsWith("/adaptation/promotions/rollback") && request.method === "POST") {
      let body: any = {};
      try {
        body = await request.json();
      } catch {
        /* empty body */
      }
      const candidateId = typeof body?.candidateId === "string" ? body.candidateId : "";
      if (!candidateId) {
        return Response.json({ error: "candidateId is required." }, { status: 400 });
      }
      const userLogin = request.headers.get("x-user-login") || sessionId;
      const { getChallenger, rollbackChallengerPromotion } = await import("../../../services/championChallenger");
      if (!getChallenger(deps.getOrm?.() as DatabaseORM, userLogin, candidateId)) {
        return Response.json({ error: `challenger ${candidateId} not found.` }, { status: 404 });
      }
      // Issue #2346: as the promote handler above — the storage
      // argument turns on the transaction wrap for the rollback.
      const result = rollbackChallengerPromotion(deps.getOrm?.() as DatabaseORM, userLogin, candidateId, { actor: userLogin }, deps.getStorage?.());
      return Response.json({ success: result.ok, reason: result.reason ?? null, timestamp: new Date().toISOString() });
    }

    // Typed filter/config API (amendment 1; mirrors the #277 settings pattern).
    if (path.endsWith("/research/settings") && request.method === "GET") {
      const userLogin = request.headers.get("x-user-login") || sessionId;
      const agent = deps.getResearchAgent?.(userLogin);
      if (!agent) {
        return Response.json({ error: "ResearchAgent binding not configured." }, { status: 503 });
      }
      const config = await agent.getResearchConfig();
      // Issue #6032 — the accepted set is served with the settings so the
      // editor renders a select fed from the registry (no client-side copy).
      //
      // Issue #5975 (UX slice) — the execution group is served the same way:
      // the stage/axis lists, the deployment default, the stored merge and the
      // venue catalogue come from their declaring modules, so the page shows
      // what a run will execute instead of holding a second copy. A broken
      // deployment default is reported (`deploymentErrors`) rather than
      // failing the read: the stored map still governs the run.
      const execution = describeResearchExecution(
        deps.env as Record<string, string | undefined>,
        config,
      );
      return Response.json({ config, universes: researchUniverseIds(), execution });
    }
    if (path.endsWith("/research/settings") && request.method === "POST") {
      const userLogin = request.headers.get("x-user-login") || sessionId;
      const agent = deps.getResearchAgent?.(userLogin);
      if (!agent) {
        return Response.json({ error: "ResearchAgent binding not configured." }, { status: 503 });
      }
      const patch = (await request.json().catch(() => null)) as Partial<import("../../../services/researchConfig").ResearchConfig> | null;
      const out = await agent.saveConfig(patch ?? {});
      // Issue #6032 — an unknown universe is refused here with the accepted
      // set, not persisted to fail later as an empty run.
      if (Array.isArray(out.errors) && out.errors.length > 0) {
        return Response.json({ ...out, universes: researchUniverseIds() }, { status: 400 });
      }
      return Response.json(out);
    }

    // §9 evaluation pass over a published run.
    if (path.endsWith("/research/evaluate") && request.method === "POST") {
      const userLogin = request.headers.get("x-user-login") || sessionId;
      const agent = deps.getResearchAgent?.(userLogin);
      if (!agent) {
        return Response.json({ error: "ResearchAgent binding not configured." }, { status: 503 });
      }
      const body = (await request.json().catch(() => null)) as { runId?: string } | null;
      if (!body?.runId) {
        return Response.json({ error: "runId is required." }, { status: 400 });
      }
      const evaluation = await agent.evaluateRun(body.runId, userLogin);
      return Response.json({ evaluation });
    }

    // Issue #1162 (epic #1096 Phase 6): the screening activity log —
    // one tenant-scoped feed over the autonomous screening system's
    // own records (activity entries, Phase 3 re-selection proposals,
    // Phase 5 challenger promotions).
    if (path.endsWith("/screening/activity") && request.method === "GET") {
      const userLogin = request.headers.get("x-user-login") || sessionId;
      const limitParam = Number(url.searchParams.get("limit") || 50);
      const { buildScreeningActivityFeed } = await import("../../../services/screeningActivity");
      const feed = buildScreeningActivityFeed(deps.getOrm?.() as DatabaseORM, userLogin, limitParam);
      return Response.json({ count: feed.length, feed });
    }

    // Issue #1162: screening controls — the mas_settings flags behind
    // the rollout (stage, channels, NLQ fit discovery, v2-ranking,
    // scheduled pause). Reads report the effective values with their
    // fail-safes applied; writes are validated, and every change is
    // recorded in the activity log with the session as actor.
    if (path.endsWith("/screening/controls") && request.method === "GET") {
      const { readScreeningControls } = await import("../../../services/screeningFlags");
      return Response.json(readScreeningControls((key) => deps.readSettingRaw?.(key) ?? null));
    }
    if (path.endsWith("/screening/controls") && request.method === "POST") {
      const userLogin = request.headers.get("x-user-login") || sessionId;
      const body = (await request.json().catch(() => null)) as {
        rolloutStage?: string;
        channelsEnabled?: boolean;
        nlqFitDiscovery?: boolean;
        weightsV2Ranking?: boolean;
        scheduledPaused?: boolean;
      } | null;
      if (!body || typeof body !== "object") {
        return Response.json({ error: "A JSON body with at least one control is required." }, { status: 400 });
      }
      // Issue #7131 — the settings store is mount-provided; the Worker
      // dispatcher passes no writeSetting, so a write here answers 503
      // with a named reason instead of a TypeError.
      if (!deps.writeSetting) {
        return Response.json({ error: "Screening controls unavailable: no settings store is bound." }, { status: 503 });
      }
      const writeSetting = deps.writeSetting;
      const flags = await import("../../../services/screeningFlags");
      const { SCREENING_FLAG_KEYS, isScreeningRolloutStage, readScreeningControls } = flags;
      if (body.rolloutStage !== undefined && !isScreeningRolloutStage(body.rolloutStage)) {
        return Response.json(
          { error: `rolloutStage must be one of: internal, paper, broader.` },
          { status: 400 }
        );
      }
      const changes: string[] = [];
      // The change label derives from the flag key itself
      // ("screening.scheduledPaused" → "scheduledPaused") so the log
      // line can never drift from the key it describes.
      const applyBool = (value: boolean | undefined, key: string) => {
        if (typeof value === "boolean") {
          writeSetting(key, value ? "on" : "off");
          changes.push(`${key.replace(/^screening\./, "")}=${value ? "on" : "off"}`);
        }
      };
      if (body.rolloutStage !== undefined) {
        writeSetting(SCREENING_FLAG_KEYS.rolloutStage, body.rolloutStage);
        changes.push(`rolloutStage=${body.rolloutStage}`);
      }
      applyBool(body.channelsEnabled, SCREENING_FLAG_KEYS.channelsEnabled);
      applyBool(body.nlqFitDiscovery, SCREENING_FLAG_KEYS.nlqFitDiscovery);
      applyBool(body.weightsV2Ranking, SCREENING_FLAG_KEYS.weightsV2Ranking);
      applyBool(body.scheduledPaused, SCREENING_FLAG_KEYS.scheduledPaused);
      if (changes.length === 0) {
        return Response.json({ error: "No recognized control was supplied." }, { status: 400 });
      }
      const { recordScreeningActivity } = await import("../../../services/screeningActivity");
      recordScreeningActivity(deps.getOrm?.() as DatabaseORM, {
        userLogin,
        kind: "schedule_control",
        summary: `Screening controls updated: ${changes.join(", ")}.`,
        detail: { changes },
        actor: sessionId,
      });
      return Response.json({
        success: true,
        changes,
        ...readScreeningControls((key) => deps.readSettingRaw?.(key) ?? null),
      });
    }

    // Consolidation C2 (issue #1246, epic #1151): the hub Review
    // inbox's goal-proposal reads + decision, over the Phase 0
    // goal/scenario store. Tenant-scoped exactly like the sibling
    // routes; a decision is the store's status transition only
    // (proposed → active on activate, proposed → archived on
    // dismiss) — nothing else about the goal moves, and only a
    // proposed goal can be decided (409 otherwise). The decision is
    // recorded in the screening activity log with the session as
    // actor.
    if (path.endsWith("/screening/goals") && request.method === "GET") {
      const userLogin = request.headers.get("x-user-login") || sessionId;
      const statusParam = url.searchParams.get("status") || undefined;
      const GOAL_STATUSES = ["proposed", "active", "paused", "completed", "archived"];
      if (statusParam !== undefined && !GOAL_STATUSES.includes(statusParam)) {
        return Response.json(
          { error: `status must be one of: ${GOAL_STATUSES.join(", ")}.` },
          { status: 400 }
        );
      }
      const store = await import("../../../services/goalScenarioStore");
      const orm = deps.getOrm?.() as DatabaseORM as any;
      store.ensureGoalScenarioTables(orm);
      const goals = store
        .listGoals(orm, userLogin, statusParam as any)
        .map((goal) => ({ ...goal, scenarios: store.listScenarios(orm, userLogin, goal.id) }));
      return Response.json({ goals });
    }
    if (path.endsWith("/screening/goals/decide") && request.method === "POST") {
      const userLogin = request.headers.get("x-user-login") || sessionId;
      const body = (await request.json().catch(() => null)) as {
        id?: string;
        decision?: string;
      } | null;
      if (!body?.id || (body.decision !== "activate" && body.decision !== "dismiss")) {
        return Response.json(
          { error: "id and decision (activate|dismiss) are required." },
          { status: 400 }
        );
      }
      const store = await import("../../../services/goalScenarioStore");
      const orm = deps.getOrm?.() as DatabaseORM as any;
      store.ensureGoalScenarioTables(orm);
      const goal = store.getGoal(orm, userLogin, body.id);
      if (!goal) {
        return Response.json({ error: `goal ${body.id} not found.` }, { status: 404 });
      }
      if (goal.status !== "proposed") {
        return Response.json(
          { error: `goal ${body.id} is ${goal.status}; only proposed goals can be decided.` },
          { status: 409 }
        );
      }
      const nextStatus = body.decision === "activate" ? "active" : "archived";
      if (!store.updateGoalStatus(orm, userLogin, body.id, nextStatus as any)) {
        return Response.json({ error: `goal ${body.id} could not be updated.` }, { status: 500 });
      }
      const { recordScreeningActivity } = await import("../../../services/screeningActivity");
      recordScreeningActivity(orm, {
        userLogin,
        kind: "goal_decision",
        summary:
          `Goal proposal '${goal.title}' ${body.decision === "activate" ? "activated" : "dismissed (archived)"} ` +
          `from the hub Review inbox.`,
        detail: { goalId: goal.id, decision: body.decision, from: "proposed", to: nextStatus },
        refId: goal.id,
        actor: sessionId,
      });
      return Response.json({ success: true, goal: { ...goal, status: nextStatus } });
    }

    // Consolidation C2 (issue #1246): the Review inbox's read of the
    // Phase 3 re-selection transparency log. Read-only by design —
    // proposals carry governance proposal_only_not_promoted; the
    // promotion path is the champion/challenger gate, not this route.
    if (path.endsWith("/screening/reselection-proposals") && request.method === "GET") {
      const userLogin = request.headers.get("x-user-login") || sessionId;
      const limitParam = Number(url.searchParams.get("limit") || 20);
      const limit = Math.max(1, Math.min(Math.floor(limitParam) || 20, 100));
      const { listReselectionProposals } = await import("../../../services/strategyBankReselection");
      const proposals = listReselectionProposals(deps.getOrm?.() as DatabaseORM, userLogin, limit);
      return Response.json({ proposals });
    }

    // Consolidation C2 (issue #1246): the hub Track record tab's read
    // of the Phase 5 outcome ledger (listOutcomeTracking) — the
    // per-recommendation outcomes with their honest quality states
    // (pending / verified / unverified). Distinct from the #340
    // research track record above; the two stores are not merged.
    if (path.endsWith("/screening/outcomes") && request.method === "GET") {
      const userLogin = request.headers.get("x-user-login") || sessionId;
      const { listOutcomeTracking } = await import("../../../services/outcomeTracking");
      const outcomes = listOutcomeTracking(deps.getOrm?.() as DatabaseORM, userLogin);
      return Response.json({ outcomes });
    }

    // Consolidation C1 (issue #1201, epic #1151 R1): the goal-driven
    // screen's production entry — the #1096 unified stack (Phase 0
    // registry + Phase 3 goal-driven semantics) reachable from the
    // hub and this route. The run executes via ScreenerAgent and is
    // recorded on the canonical seams inside executeGoalScreenRun
    // (mas_reports + screening activity log + optional Phase 6
    // channel delivery). A stored scenario is resolved tenant-scoped
    // through the Phase 0 store; otherwise the scenario is built
    // from the goal kind (+ optional direction).
    if (path.endsWith("/screening/goal-screen") && request.method === "POST") {
      const userLogin = request.headers.get("x-user-login") || sessionId;
      const body = (await request.json().catch(() => null)) as {
        goalKind?: string;
        direction?: string;
        scenarioId?: string;
        symbols?: string[];
        assetClasses?: string[];
        environment?: string;
        deliver?: string[];
        emailTo?: string;
        async?: unknown;
        // Issue #2186 (slice 10): checkout contact for the paid path
        // only — caller-supplied like the submit route (no verified
        // email exists in the session). Required when monetization
        // is ON; ignored when it is OFF.
        email?: string;
      } | null;
      if (!body || typeof body !== "object") {
        return Response.json({ error: "A JSON body with goalKind or scenarioId is required." }, { status: 400 });
      }
      const { GOAL_KINDS, buildScenario } = await import("../../../services/goalScenarioEngine");
      const runtime = await import("../../../services/screeningRuntime");
      const orm = deps.getOrm?.() as DatabaseORM;
      let scenario: ReturnType<typeof buildScenario>;
      let scenarioSource: "built" | "stored";
      if (body.scenarioId) {
        const store = await import("../../../services/goalScenarioStore");
        store.ensureGoalScenarioTables(orm as any);
        const record = store.getScenario(orm as any, userLogin, body.scenarioId);
        if (!record) {
          return Response.json(
            { error: `Stored scenario '${body.scenarioId}' was not found for this account.` },
            { status: 404 }
          );
        }
        const goal = store.getGoal(orm as any, userLogin, record.goalId);
        if (!goal) {
          return Response.json(
            { error: `The goal owning scenario '${body.scenarioId}' was not found for this account.` },
            { status: 404 }
          );
        }
        scenario = runtime.scenarioFromStoredRecord(goal, record);
        scenarioSource = "stored";
      } else {
        if (!body.goalKind || !(GOAL_KINDS as readonly string[]).includes(body.goalKind)) {
          return Response.json(
            { error: `goalKind must be one of: ${GOAL_KINDS.join(", ")}.` },
            { status: 400 }
          );
        }
        const outlooks = ["bullish", "bearish", "volatile", "range_bound", "unknown"];
        if (body.direction !== undefined && !outlooks.includes(body.direction)) {
          return Response.json(
            { error: `direction must be one of: ${outlooks.join(", ")}.` },
            { status: 400 }
          );
        }
        scenario = buildScenario({
          goalKind: body.goalKind as (typeof GOAL_KINDS)[number],
          portfolioRef: { kind: "hypothetical" },
          ...(body.direction
            ? { direction: body.direction as ReturnType<typeof buildScenario>["direction"] }
            : {}),
        });
        scenarioSource = "built";
      }
      if (
        body.symbols !== undefined &&
        (!Array.isArray(body.symbols) ||
          body.symbols.some((s) => typeof s !== "string" || !/^[A-Z0-9./-]{1,16}$/i.test(s)))
      ) {
        return Response.json({ error: "symbols must be an array of valid ticker strings." }, { status: 400 });
      }
      if (
        body.assetClasses !== undefined &&
        (!Array.isArray(body.assetClasses) ||
          body.assetClasses.some((c) => c !== "stocks" && c !== "options"))
      ) {
        return Response.json(
          { error: "assetClasses must be a subset of [\"stocks\", \"options\"]." },
          { status: 400 }
        );
      }
      const channels = ["slack", "email", "webhook", "voice"];
      if (
        body.deliver !== undefined &&
        (!Array.isArray(body.deliver) || body.deliver.some((c) => !channels.includes(c)))
      ) {
        return Response.json(
          { error: `deliver must be a subset of: ${channels.join(", ")}.` },
          { status: 400 }
        );
      }
      // Issue #4279 (#3550 S4): the workflow path is now THE path —
      // the goal_workflow flag gate is retired for this entry, and
      // the synchronous direct path below is gone. Every manual goal
      // screen answers the 202 workflow acceptance (the panel
      // already sends async: true and tracks the staged run); a
      // failed start answers the coded 500, never a silent
      // fallback to direct. Monetization ON still routes through
      // PaymentWorkflow inside the workflow path below.
      const monetizationOn = await (
        await import("../../../features/createFeatureFlagPort")
      ).createFeatureFlagPort(deps.env).isEnabled("monetization");
      {
        const { buildGoalScreenCommand, startGoalScreenWorkflow } =
          await import("../../../services/goalScreenWorkflowSubmission");
        const { workflowAcceptedResponse, workflowTenantId } =
          await import("../../../workflows/screenerWorkflowRoutes");
        const { createObservabilitySink } =
          await import("../../../observability/createObservabilityPorts");
        const { WorkflowError } =
          await import("../../../workflows/workflowPorts");
        const idempotencyKey = `goal-screen:manual:${userLogin}:${scenario.goalKind}:${new Date().toISOString()}`;
        // Issue #2186 (slice 10): monetization ON routes the workflow
        // submission through PaymentWorkflow instead of starting the
        // screener workflow directly. The payment workflow gate-checks
        // (coverage first), consumes coverage, and starts the screener
        // itself when covered or paid — this branch never starts a
        // screener, and a payment-workflow start failure answers 503
        // with no run started. CROSS-LANE (CTO review): this branch
        // sits inside the CTO-owned goal-workflow submission path
        // (#1997); it adds a branch only and does not change the
        // free-path start, audit, or failure mapping below.
        if (monetizationOn) {
          const checkoutEmail = typeof body.email === "string" ? body.email.trim() : "";
          if (!checkoutEmail) {
            return Response.json(
              { error: "email (checkout contact) is required when monetization is on." },
              { status: 400 },
            );
          }
          try {
            const { createCommercialAdapter, ensureCommercialSchema } =
              await import("../../../data/createCommercialPorts");
            const { createSubscriptionAdapter, ensureSubscriptionSchema } =
              await import("../../../data/createSubscriptionPorts");
            const { resolvePaidScreenAccount, buildPaidScreenSubmission } =
              await import("../../../services/paidScreenSubmission");
            const { startPaymentWorkflowViaBinding } =
              await import("../../../services/paymentWorkflowSubmission");
            const commercial = createCommercialAdapter(deps.env as { AGENT_DB?: unknown });
            const subscriptions = createSubscriptionAdapter(deps.env as { AGENT_DB?: unknown });
            if (!commercial || !subscriptions) {
              return Response.json(
                { error: "Commercial account store is unavailable; no run started." },
                { status: 503 },
              );
            }
            await ensureCommercialSchema(commercial.db);
            await ensureSubscriptionSchema(subscriptions.db);
            const { account } = await resolvePaidScreenAccount(
              { commercial, subscriptions },
              { userId: userLogin, email: checkoutEmail, tenantId: workflowTenantId(deps.env), nowMs: Date.now() },
            );
            const paidCommand = buildGoalScreenCommand({
              jobId: idempotencyKey,
              source: "manual",
              trigger: "manual",
              userLogin,
              tenantId: workflowTenantId(deps.env),
              scenario,
              scenarioSource,
              ...(body.assetClasses
                ? { assetClasses: body.assetClasses as ("stocks" | "options")[] }
                : {}),
              ...(body.symbols ? { symbols: body.symbols } : {}),
              ...(body.deliver
                ? { deliverChannels: body.deliver as ("slack" | "email" | "webhook" | "voice")[] }
                : {}),
              ...(body.emailTo ? { emailTo: body.emailTo } : {}),
              ...(body.environment === "paper" || body.environment === "live"
                ? { environment: body.environment }
                : {}),
            });
            const params = buildPaidScreenSubmission({
              runRequestId: idempotencyKey,
              family: "goal",
              trigger: "manual",
              tenantId: workflowTenantId(deps.env),
              userId: userLogin,
              email: checkoutEmail,
              account,
              screenerCommand: paidCommand,
            });
            const started = await startPaymentWorkflowViaBinding(
              deps.env.PAYMENT_WORKFLOW as unknown as
                | import("../../../services/paymentWorkflowSubmission").PaymentWorkflowBinding
                | undefined,
              params,
            );
            try {
              // #6102: the audit row writes to D1 now; a null port
              // (AGENT_DB unbound) skips, and a failed write warns
              // exactly as before.
              const port = await auditEventPort(deps.env as unknown as { AGENT_DB?: unknown });
              if (port) {
                await port.create({
                  id: crypto.randomUUID(),
                  sessionId: userLogin,
                  type: "goal_screen.payment_started",
                  agent: "orchestrator",
                  payload: { principalKind: "session", jobId: idempotencyKey, trigger: "manual", workflowId: started.workflowId },
                  createdAt: new Date().toISOString(),
                });
              }
            } catch (auditErr) {
              structuredLog.warn("screenerResearch.goal_screen_audit_insertion_failed", {
                message: `[goal-screen-workflow] Audit insertion failed (type=goal_screen.payment_started, login=${userLogin}): ${auditErr instanceof Error ? auditErr.message : String(auditErr)}`,
                type: "goal_screen.payment_started",
                login: userLogin,
                error: auditErr instanceof Error ? auditErr.message : String(auditErr),
              });
            }
            return Response.json(
              { runRequestId: idempotencyKey, workflowId: started.workflowId, status: "payment_started" },
              { status: 202 },
            );
          } catch (err) {
            const message = err instanceof Error ? err.message : String(err);
            if (/Tenant mismatch/.test(message)) {
              const { TENANT_MISMATCH_HTTP_STATUS } = await import("../../../services/paidScreenSubmission");
              return Response.json({ error: message }, { status: TENANT_MISMATCH_HTTP_STATUS });
            }
            structuredLog.warn("screenerResearch.goal_screen_paid_start_failed", {
              message: `[goal-screen-workflow] Paid start failed for job ${idempotencyKey}: ${message}`,
              jobId: idempotencyKey,
              error: message,
            });
            return Response.json(
              { error: "Payment workflow could not start; no screener started.", jobId: idempotencyKey },
              { status: 503 },
            );
          }
        }
        try {
          const handle = await startGoalScreenWorkflow(
            deps.env,
            buildGoalScreenCommand({
              jobId: idempotencyKey,
              source: "manual",
              trigger: "manual",
              userLogin,
              tenantId: workflowTenantId(deps.env),
              scenario,
              scenarioSource,
              ...(body.assetClasses
                ? { assetClasses: body.assetClasses as ("stocks" | "options")[] }
                : {}),
              ...(body.symbols ? { symbols: body.symbols } : {}),
              ...(body.deliver
                ? { deliverChannels: body.deliver as ("slack" | "email" | "webhook" | "voice")[] }
                : {}),
              ...(body.emailTo ? { emailTo: body.emailTo } : {}),
              ...(body.environment === "paper" || body.environment === "live"
                ? { environment: body.environment }
                : {}),
            }),
            createObservabilitySink(deps.env),
          );
          // Issue #1999 (D7): manual (route) submissions leave a
          // session-principal audit row, symmetric with the
          // scheduled path's system-principal rows. A lost row
          // warns and never fails the 202: the audit store is the
          // record, not the run.
          try {
            // #6102: D1 audit row (see goal_screen.payment_started
            // above for the null-port contract).
            const port = await auditEventPort(deps.env as unknown as { AGENT_DB?: unknown });
            if (port) {
              await port.create({
                id: crypto.randomUUID(),
                sessionId: userLogin,
                type: "goal_screen.workflow_submitted",
                agent: "orchestrator",
                // Issue #2989: the started workflow id, mirroring
                // the scheduled path (which already records it) —
                // the manual submit's job record at start time.
                payload: { principalKind: "session", jobId: idempotencyKey, trigger: "manual", workflowId: handle.workflowId },
                createdAt: new Date().toISOString(),
              });
            }
          } catch (auditErr) {
            structuredLog.warn("screenerResearch.goal_screen_audit_insertion_failed", {
              message: `[goal-screen-workflow] Audit insertion failed (type=goal_screen.workflow_submitted, login=${userLogin}): ${auditErr instanceof Error ? auditErr.message : String(auditErr)}`,
              type: "goal_screen.workflow_submitted",
              login: userLogin,
              error: auditErr instanceof Error ? auditErr.message : String(auditErr),
            });
          }
          return workflowAcceptedResponse(handle);
        } catch (err) {
          // Issue #2065 (remainder): the typed failure replaces the
          // null-swallow. The coded response keeps ddd019a9's reason
          // + generic detail and adds the failure code, so the failure
          // is diagnosable without worker-log access. The panel reads
          // only data.error; the raw message stays in the server log.
          const { workflowPortsUnavailableReason } = await import(
            "../../../workflows/createWorkflowPorts"
          );
          const reason = workflowPortsUnavailableReason(deps.env) ?? "start_failed";
          const code = err instanceof WorkflowError ? err.code : "start_failed";
          structuredLog.warn("screenerResearch.goal_screen_async_start_failed", {
            message: `[goal-screen-workflow] Async start failed (${code}) for job ${idempotencyKey}: ${err instanceof Error ? err.message : String(err)}`,
            jobId: idempotencyKey,
            code,
            error: err instanceof Error ? err.message : String(err),
          });
          // Issue #1999 (D7): the start failure leaves a
          // session-principal audit row, like the scheduled path's
          // run_failed rows. A lost row warns and never changes
          // the coded 500 below.
          try {
            // #6102: D1 audit row (see goal_screen.payment_started
            // above for the null-port contract).
            const port = await auditEventPort(deps.env as unknown as { AGENT_DB?: unknown });
            if (port) {
              await port.create({
                id: crypto.randomUUID(),
                sessionId: userLogin,
                type: "goal_screen.run_failed",
                agent: "orchestrator",
                payload: {
                  principalKind: "session",
                  jobId: idempotencyKey,
                  code,
                  reason,
                  error: err instanceof Error ? err.message : String(err),
                },
                createdAt: new Date().toISOString(),
              });
            }
          } catch (auditErr) {
            structuredLog.warn("screenerResearch.goal_screen_audit_insertion_failed", {
              message: `[goal-screen-workflow] Audit insertion failed (type=goal_screen.run_failed, login=${userLogin}): ${auditErr instanceof Error ? auditErr.message : String(auditErr)}`,
              type: "goal_screen.run_failed",
              login: userLogin,
              error: auditErr instanceof Error ? auditErr.message : String(auditErr),
            });
          }
          return Response.json(
            {
              error: "goal_workflow_start_failed",
              code,
              reason,
              detail: "Goal workflow could not be started in this environment.",
              jobId: idempotencyKey,
            },
            { status: 500 },
          );
        }
      }
    }

    // Consolidation C1 (issue #1201, epic #1151 R1): backtest-on-
    // screen's production entry — walk-forward over live Yahoo daily
    // history (services/screeningRuntime.executeScreenBacktest). A
    // symbol without fetchable history is excluded by the engine
    // with its reason; nothing is fabricated.
    if (path.endsWith("/screening/backtest") && request.method === "POST") {
      const userLogin = request.headers.get("x-user-login") || sessionId;
      const body = (await request.json().catch(() => null)) as {
        symbols?: unknown;
        folds?: number;
        holdingBars?: number;
        capital?: number;
      } | null;
      if (!body || typeof body !== "object" || !Array.isArray(body.symbols) || body.symbols.length === 0) {
        return Response.json(
          { error: "symbols must be a non-empty array of ticker strings." },
          { status: 400 }
        );
      }
      if (body.symbols.some((s) => typeof s !== "string" || !/^[A-Z0-9./-]{1,16}$/i.test(s))) {
        return Response.json(
          { error: "symbols must be an array of valid ticker strings." },
          { status: 400 }
        );
      }
      const { executeScreenBacktest } = await import("../../../services/screeningRuntime");
      // Issue #1331: backtest bars through the platform — route-
      // resolved + outcome-tracked under a per-request run id.
      // Issue #1661: the route deps now carries a blob handle
      // (getStorage), so this binding writes capture rows when
      // present and keeps the outcome-only contract otherwise.
      const { resolveYahooHistoryDeps } = await import("../../../trading");
      // Issue #1331 (fix): resolution failure degrades to undefined
      // deps, so fetchLivePriceBars returns null and the engine
      // excludes the symbol with its reason — the route never 500s
      // on a history outage. See resolveYahooHistoryDeps.
      const historyDeps = await resolveYahooHistoryDeps({
        sql: deps.getOrm?.() as DatabaseORM as any,
        env: deps.env as any,
        userLogin,
        runId: crypto.randomUUID(),
        blobStorage: deps.getStorage?.(),
      });
      const result = await executeScreenBacktest({
        symbols: body.symbols as string[],
        historyDeps,
        ...(typeof body.folds === "number" ? { folds: body.folds } : {}),
        ...(typeof body.holdingBars === "number" ? { holdingBars: body.holdingBars } : {}),
        ...(typeof body.capital === "number" ? { capital: body.capital } : {}),
      });
      const { recordScreeningActivity } = await import("../../../services/screeningActivity");
      recordScreeningActivity(deps.getOrm?.() as DatabaseORM as any, {
        userLogin,
        kind: "screen_run",
        summary:
          `Backtest-on-screen — ${(body.symbols as string[]).length} symbol(s), ` +
          `${result.aggregate.totalTrades} trade(s), net $${result.aggregate.totalNetPnl} ` +
          `(provenance ${result.provenance}).`,
        detail: { symbols: body.symbols, aggregate: result.aggregate, provenance: result.provenance },
        actor: sessionId,
      });
      return Response.json({ success: true, ...result });
    }
  return null;
}


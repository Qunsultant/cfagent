/**
 * Issue #359-01: reports + HITL routes extracted from OrchestratorAgent.routeRequest
 * (src/agents/orchestrator.ts). Pure move — no behavior change.
 *
 * The module handles the report generation/dispatch routes, the #277 HITL
 * confirmation routes (pending list + confirm), and the report-settings routes.
 * It is invoked from routeRequest at the EXACT position the original blocks
 * occupied in the sequential path.endsWith matching sequence. It returns a
 * Response when one of its paths matches, or null when none does — matching
 * order relative to all other handlers is preserved by the call site.
 *
 * Handlers that used OrchestratorAgent private helpers/state receive them via
 * the explicit ReportsRouteDeps parameter; there are no new globals and no
 * back-references into the class.
 */

import type { AgentName, AsyncJobSubmission } from "../../../types";
import {
  createCommercialAdapter,
  ensureCommercialSchema,
} from "../../../data/createCommercialPorts";
import { resolveIaaaTenant } from "../../../security/iaaaGithubEndToEnd";
import { resolveEnvironmentConfig } from "../../../config/environment";
import type { SqlStorage } from "../../../orm";
import type { ScreenerAgent } from "../../../agents/screener-agent";
import type { ScreenerExecutionContext } from "../../../agents/orchestrator/scheduleMaintenance";
import type { RunSummary } from "../../../services/runSummaries";
import type { JobRunRecord } from "../../../services/jobRunRecords";
import {
  canonicalResearchEmailBody,
  canonicalResearchWebhookBody,
  type ScheduledReportHit,
} from "../../../services/scheduledReports";
import type { SettingsChangeNotifier } from "../../../agents/settingsWebhookNotify";
import { createOrchestratorTablePorts } from "../../../data/createOrchestratorTablePorts";
import { REPORT_CONFIRMATION_TTL_MS } from "../../../agents/orchestrator/reportConfirmationTtl";
import {
  runCanonicalIndexBackfillPage,
  shouldFireReportsIndexBackfillTick,
  REPORTS_BACKFILL_FAILED_CODE,
} from "../../../services/reportSemanticIndex";
// Issue #3527 S5 — the reports canonical-index sweep is a
// registered scheduled job now: its outcomes record into the same
// #2037 sink + #1333 run store as the other tick jobs. Helpers
// live below the context type; recording never changes a response.
import {
  recordScheduledJobOutcome,
  sanitizeScheduledJobErrorCode,
  scheduledJobOutcomeStoreFromAuditEvents,
  type ScheduledJobOutcomeInput,
} from "../../../observability/scheduledJobOutcomes";
import { parseTraceparent } from "../../../observability/observabilityPorts";
import { auditEventPort } from "../../../data/createAuditEventPorts";
import { createObservabilitySink } from "../../../observability/createObservabilityPorts";
import { createStructuredLogger } from "../../../observability/structuredLogger";

/** Issue #3515 S3 — module logger on the S2 structured-logging seam. */
const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "agents/routes/reports",
});
import { resolveScheduledJobAlertThreshold } from "../../../config/scheduledJobAlert";
import { postSlackText, resourceSlackPost } from "../../../agents/resourceGoals";
import type { SlackDeliveryEnv } from "../../../agents/social/delivery";
import type { Env } from "../../../types";
import { resolveActorAttribution } from "../../../security/backgroundAttribution";
import { getServiceUserLogin } from "../../../security/serviceIdentity";
import { unauthenticatedResponse } from "./routeIdentity";
import {
  POLLING_CONFIG_DEFAULTS,
  clampAutoRefreshIntervalS,
  resolvePollingConfigFromEnv,
  type PollingEnvVars,
} from "../../../pollingConfig";
import type { UniversalEnvContext } from "../../../config/environment";
import type { ExecutionContext } from "../../../security/executionContext";

/** The subset of OrchestratorAgent surface the reports/HITL handlers need. */
export interface ReportsRouteDeps {
  ensureTables?: () => SqlStorage;
  /** Worker bindings for the semantic-search handler (#2120 slice 0):
   *  AI + Vectorize arrive via the orchestrator mount deps. Optional so
   *  older callers without bindings keep working; the handler falls
   *  back to lexical-only when they are absent.
   *  Issue #1169 S4-1: REPORTS_BUCKET joins them (type-only widening)
   *  so the index-backfill hook can resolve R2 bodies for WithR2 rows;
   *  the orchestrator mount already passes the full env. */
  env?: {
    AI?: any;
    VECTOR_MEMORY?: any;
    REPORTS_BUCKET?: any;
    /** Issue #2481: D1 binding for the tenant settings store.
     *  Issue #6101 (step 8): typed as the real D1Database (was
     *  unknown) — the report seam's env param requires it, and the
     *  mount passes the worker Env whose binding is D1Database. */
    AGENT_DB?: D1Database;
    /** Issue #2481: server-resolved tenant id (see resolveIaaaTenant). */
    IAAA_TENANT_ID?: string;
    /** Issue #3527 S5: the service identity joins the narrow env
     *  so the sweep's run records can attribute a background
     *  dispatch vs a manual invocation (mounts pass the full env). */
    SERVICE_USER_LOGIN?: string;
  };
  /**
   * Issue #3946 (Option B): the engine's D1 run-record reader.
   * Production builds this from env (listD1JobRunRecords); tests
   * inject a mock list. A failing read is named in storeErrors and
   * never hides the other ledgers.
   */
  jobRunRecordReader?: (limit: number) => Promise<JobRunRecord[]>;
  /**
   * Issue #3527 S5 — ORM accessor (owner: OrchestratorAgent.getOrm)
   * for the sweep's scheduled-job outcome recording (#2037 sink).
   * Optional so older callers keep working; without it the
   * recording degrades to a no-op, never to a changed response.
   */
  getOrm?: () => {
    events?: { create?: unknown; findMany?: unknown };
  } | null | undefined;
  /**
   * Issue #3471: after a tenant provider (broker) selection write
   * commits, notify the caller's own orchestrator instance through
   * the webhook channel (the push leg). Optional: hosts without
   * the notifier keep the pre-#3471 behavior (the observe floor
   * bounds the staleness). Fire-and-forget; never throws; the
   * write's response never depends on it.
   */
  notifySettingsChanged?: SettingsChangeNotifier;
  /**
   * Issue #7131 — the DO/store-bound members are OPTIONAL. The Worker
   * dispatcher (copilotSchedulesWorkerApi) passes only `{ env, audit }`
   * (the D1-backed read surface: /runs, /tenant/*); the mount
   * (routeRequest) passes the full set. A route that needs a DO-bound
   * member guards for its absence (503 with a named reason), never a
   * TypeError. getScreenerAgent / getScreenerExecutionContext are
   * unused by this handler (kept for interface compatibility).
   */
  /** ScreenerAgent accessor (owner: OrchestratorAgent.getScreenerAgent) —
   *  the #1057 Runs merge reads the agent's latest/history feed via it. */
  getScreenerAgent?(userLogin?: string): ScreenerAgent;
  /** Execution-context accessor (owner: OrchestratorAgent.getScreenerExecutionContext). */
  getScreenerExecutionContext?(): Promise<ScreenerExecutionContext | undefined>;
  getReportDispatchHitl?(): boolean;
  setReportDispatchHitl?(enabled: boolean): void;
  getReportConfirmation?(id: string): any | null;
  decideReportConfirmation?(
    id: string,
    status: "approved" | "rejected" | "expired",
    decidedBy: string | null
  ): void;
  createReportConfirmation?(
    kind: "email" | "webhook" | "screener",
    payloadJson: string,
    reportId?: string | null,
    /** Issue #2664: the login creating the hold. */
    createdBy?: string | null
  ): string | Promise<string>;
  /** Issue #1123 S5c: resubmit a held screener follow-up delivery on
   *  approval (the resubmitted job carries the approval marker). */
  submitFollowupDelivery?: (
    delivery: {
      outcome: import("../../../services/screenerFollowups").ScreenerRunOutcome;
      userLogin: string;
      channel: import("../../../types").AsyncJobChannel;
      artifacts: Array<{ key: string; fileName: string }>;
      parentJobId?: string;
      displayName?: string;
    },
    confirmationId: string
  ) => Promise<boolean>;
  confirmationDeliveryMeta?(row: any): { recipient?: string };
  deliverStoredReportEmail?(
    reportId: string,
    recipient: string,
    userLogin: string
  ): Promise<"sent" | "missing" | "failed">;
  deliverStoredReportWebhook?(
    reportId: string,
    userLogin: string
  ): Promise<{
    outcome: "sent" | "missing" | "failed";
    result?: { success: boolean; status?: number; error?: string; notConfigured?: boolean };
  }>;
  sendReportEmail?(
    recipient: string,
    title: string,
    fileName: string,
    attachmentBase64: string,
    userLogin: string
  ): Promise<boolean>;
  sendReportWebhook?(
    title: string,
    query: string,
    sheets: Array<{ name: string; rows: Array<Record<string, unknown>> }>,
    userLogin: string
  ): Promise<{ success: boolean; status?: number; error?: string; notConfigured?: boolean }>;
  storeResearchReportCanonicalAsync?(
    bodyJson: string,
    meta: { title: string; summary: string; userLogin?: string }
  ): Promise<{ reportId: string; generationId: string } | null>;
  audit(
    type: string,
    agent: AgentName | "judge" | "nlq" | "orchestrator",
    payload: Record<string, unknown>
  ): void;
  /** REPORT_CONFIRMATION_TTL_MS (src/agents/orchestrator/reportConfirmationTtl.ts) */
  reportConfirmationTtlMs?(): number;
  /**
   * Issue #7146 (Gap 4b) — the D1 report-confirmation store
   * (migration 0106). D1 is the single store: every confirmation
   * route (pending list, per-report list, confirm) uses this
   * store whenever it is present, in the Worker AND in the DO
   * mount (creation is D1-first too). The DO ports below are the
   * fallback only when AGENT_DB is unbound and this store is null.
   */
  reportConfirmationStore?: import("../../../data/d1ReportConfirmationAdapter").D1ReportConfirmationAdapter | null;
}

/**
 * Issue #1170 (E3): the followup-delivery resubmission closure that
 * used to be built inline in OrchestratorAgent.routeRequest's
 * reports context now lives here with the routes it serves (the
 * #992 extraction pattern — this is what keeps orchestrator.ts
 * inside its size budget as new dispatch blocks land). Behaviour is
 * identical to the inline closure: on a #277 approval it submits
 * the held delivery as a followup.deliver job carrying the
 * approved-confirmation marker, and reports success.
 */
export function makeSubmitFollowupDelivery(
  submitAsyncJob: (job: AsyncJobSubmission) => Promise<unknown>
): NonNullable<ReportsRouteDeps["submitFollowupDelivery"]> {
  return async (delivery, confirmationId) => {
    await submitAsyncJob({
      capability: "followup.deliver",
      payload: {
        outcome: delivery.outcome,
        userLogin: delivery.userLogin,
        channel: delivery.channel,
        artifacts: delivery.artifacts,
        approvedConfirmationId: confirmationId,
      },
      parentJobId: delivery.parentJobId,
      jobKind: "delivery",
      channel: delivery.channel,
      displayName: delivery.displayName,
    });
    return true;
  };
}

/**
 * Handles the reports + HITL routes. Returns a Response on match, null when no
 * reports path matches (the orchestrator then continues its sequential matching).
 */
/**
 * Issue #3527 S5 — record one reports-sweep outcome in the single
 * mas_events sink (the #2037 idiom: streak + Slack alert through
 * the existing routes). Recording is observation, never the job:
 * every failure degrades to a no-op so the response the caller is
 * owed (the tick's fire-and-forget dispatch) is never changed.
 */
async function recordReportsBackfillOutcome(
  deps: ReportsRouteDeps,
  sessionId: string,
  input: Omit<ScheduledJobOutcomeInput, "job">
): Promise<void> {
  try {
    await recordScheduledJobOutcome(
      {
        store: scheduledJobOutcomeStoreFromAuditEvents(
          () => auditEventPort((deps.env ?? {}) as unknown as { AGENT_DB?: unknown }),
          sessionId,
        ),
        alert: async (text: string) => {
          await postSlackText({
            post: resourceSlackPost,
            env: (deps.env ?? {}) as unknown as SlackDeliveryEnv,
            text,
          });
        },
        threshold: resolveScheduledJobAlertThreshold(
          (deps.env ?? {}) as Record<string, unknown>
        ),
      },
      { job: "reports-index-backfill", ...input }
    );
  } catch {
    // Observation never fails the response.
  }
}

export async function handleReportsRoutes(
  // #6983: the composed pair leads every handler signature.
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ReportsRouteDeps,
  request: Request,
  url: URL,
  path: string,
  sessionId: string,
): Promise<Response | null> {
  void execution;
  void universal;
  // Issue #277: list pending report-dispatch confirmations for the
  // Settings UI. Summaries only — payloads stay server-side until decided.
  // Issue #1324: the same list feeds the Reports panel's pending-review
  // queue, so items carry expiry (for the countdown) and artifact
  // metadata (file names/links, never payload bytes). Expired rows are
  // marked expired with an audit row — mirroring the confirm path —
  // so they leave the queue instead of lingering past their window.
/**
 * Issue #7146 (Gap 4b) — one pending-confirmation row (DO or D1
 * store — same projection) as the queue item the client renders.
 * Shared by the DO path and the D1 path below so the two stores
 * cannot drift apart in shape.
 */
function pendingConfirmationToItem(
  row: { id: string; kind: string; payload_json: string; created_at: string },
  ttlMs: number,
) {
  let payload: any = {};
  try {
    payload = JSON.parse(String(row.payload_json));
  } catch {
    payload = {};
  }
  // Issue #308: new rows carry delivery metadata in payload_json
  // (sheetCount); legacy rows carry the full payload (sheets).
  const sheetCount =
    (payload.sheets || []).length || payload.sheetCount || 0;
  const delivery = (payload as any).delivery ?? {};
  const artifacts = Array.isArray(delivery.artifacts)
    ? delivery.artifacts.map((a: any) => String(a.fileName || a.key || "")).filter(Boolean)
    : row.kind === "email" && payload.fileName
      ? [String(payload.fileName)]
      : [];
  const createdMs = new Date(String(row.created_at)).getTime();
  return {
    confirmationId: String(row.id),
    kind: String(row.kind),
    createdAt: String(row.created_at),
    expiresAt: Number.isFinite(createdMs) ? new Date(createdMs + ttlMs).toISOString() : null,
    detail:
      row.kind === "email"
        ? `${payload.recipient || "?"} · ${payload.fileName || "?"}`
        : row.kind === "screener"
          ? `${delivery.displayName || "Screener delivery"} · ${delivery.channel || "?"}`
          : `${payload.title || "Research report"} · ${sheetCount} sheets`,
    artifacts,
    ...(row.kind === "screener"
      ? {
          channel: typeof delivery.channel === "string" ? delivery.channel : undefined,
          displayName: typeof delivery.displayName === "string" ? delivery.displayName : undefined,
          reportUrl: typeof delivery.outcome?.reportUrl === "string" ? delivery.outcome.reportUrl : undefined,
        }
      : {}),
  };
}

/**
 * Issue #7146 (Gap 4b) — one per-report confirmation row (DO or D1
 * store — same projection) as the item the client renders. Shared
 * by the DO path and the D1 path so the two stores cannot drift
 * apart in shape.
 */
function runConfirmationToItem(row: {
  id: string;
  kind: string;
  status: string;
  created_at: string;
  decided_at: string | null;
  decided_by: string | null;
  payload_json: string;
}) {
  let payload: any = {};
  try {
    payload = JSON.parse(String(row.payload_json));
  } catch {
    payload = {};
  }
  const sheetCount =
    (payload.sheets || []).length || payload.sheetCount || 0;
  return {
    confirmationId: String(row.id),
    kind: String(row.kind),
    status: String(row.status),
    createdAt: String(row.created_at),
    decidedAt: row.decided_at ? String(row.decided_at) : null,
    decidedBy: row.decided_by ? String(row.decided_by) : null,
    detail:
      row.kind === "email"
        ? `${payload.recipient || "?"} · ${payload.fileName || "?"}`
        : `${payload.title || "Research report"} · ${sheetCount} sheets`,
  };
}

  if (path.endsWith("/trading/reports/pending") && request.method === "GET") {
    try {
      // Issue #7146 (Gap 4b) — the D1 path: the holds read from
      // the D1 store (migration 0106) whenever it is present —
      // creation is D1-first too, so the read must agree with the
      // write or the confirm route finds nothing. Same projection,
      // same TTL expiry, same audit rows as the DO path below; the
      // TTL dep is optional here (the 24h constant is the default)
      // because the Worker dispatcher does not compose it.
      const ttlMs = deps.reportConfirmationTtlMs?.() ?? REPORT_CONFIRMATION_TTL_MS;
      if (deps.reportConfirmationStore) {
        const store = deps.reportConfirmationStore;
        const rows = await store.listPending();
        const nowMs = Date.now();
        const live: Array<{ id: string; kind: string; payload_json: string; created_at: string }> = [];
        for (const row of rows) {
          const ageMs = nowMs - new Date(String(row.created_at)).getTime();
          if (Number.isFinite(ageMs) && ageMs <= ttlMs) {
            live.push(row);
            continue;
          }
          await store.decide(String(row.id), "expired", new Date(nowMs).toISOString(), null);
          deps.audit("research_report.confirmation_expired", "trading", { confirmationId: String(row.id) });
        }
        return Response.json({
          pending: live.map((row) => pendingConfirmationToItem(row, ttlMs)),
        });
      }
      // Issue #7131 — the confirmations store (mas_report_confirmations)
      // lives in the DO SQLite; the Worker dispatcher passes no
      // ensureTables. Answering 503 with a named reason (the client
      // renders error + Retry) instead of a TypeError 500 and instead
      // of a false empty list (held items may exist in the DO store).
      if (!deps.ensureTables || !deps.reportConfirmationTtlMs || !deps.decideReportConfirmation) {
        return Response.json(
          { error: "Held items unavailable: the confirmations store is not reachable from this path (DO-only, no D1 home yet)." },
          { status: 503 },
        );
      }
      // Narrowed for the filter closure below (narrowing does not
      // persist into closures).
      const decideReportConfirmation = deps.decideReportConfirmation;
      // Issue #2359 (#1976 step 4d): the read serves through
      // the report-confirmation port (same projection, same
      // newest-first order) instead of raw SQL.
      const rows = createOrchestratorTablePorts((deps.ensureTables?.() as any) as never)
        .confirmations.listPending() as any[];
      const nowMs = Date.now();
      const live = rows.filter((row) => {
        const ageMs = nowMs - new Date(String(row.created_at)).getTime();
        if (Number.isFinite(ageMs) && ageMs <= ttlMs) return true;
        decideReportConfirmation(String(row.id), "expired", null);
        deps.audit("research_report.confirmation_expired", "trading", { confirmationId: String(row.id) });
        return false;
      });
      return Response.json({
        pending: live.map((row) => pendingConfirmationToItem(row, ttlMs)),
      });
    } catch (err) {
      return Response.json({ error: "Failed to list pending confirmations." }, { status: 500 });
    }
  }

  // Issue #1326: confirmations for ONE run, joined exactly — the run's
  // canonical mas_reports row (run_id = `screener:<timestamp>`) → its id
  // → mas_report_confirmations rows for that report. Summaries only;
  // payload bytes stay server-side until decided, as in the pending list.
  // A run with no canonical row returns an empty list, not an error:
  // pre-canonical runs have no delivery record to link.
  if (path.endsWith("/trading/reports/confirmations") && request.method === "GET") {
    try {
      const runId = url.searchParams.get("runId");
      if (!runId) {
        return Response.json({ error: "runId is required." }, { status: 400 });
      }
      const sql = (deps.ensureTables?.() as any);
      // Issue #2359 (#1976 step 4d): both halves of the join
      // serve through their ports — the canonical-report read
      // for the run's row id, the confirmation port for
      // its confirmations (same projections and order).
      // Issue #6101 (step 8): the canonical half reads D1
      // agent_reports now (getScheduledReportByRunId). Issue
      // #7146 migrates the confirmations half to D1 too
      // (migration 0106); the DO half below is the fallback
      // only when AGENT_DB is unbound.
      const { getScheduledReportByRunId } = await import(
        "../../../services/scheduledReports"
      );
      const hit = await getScheduledReportByRunId(deps.env ?? {}, runId);
      const reportId = hit?.id ?? null;
      if (!reportId) {
        return Response.json({ confirmations: [] });
      }
      // Issue #7146 (Gap 4b) — the D1 path: the confirmations half
      // reads the D1 store (migration 0106) whenever it is present
      // (creation is D1-first, so the read must agree with the
      // write). Same projection and order as the DO path.
      if (deps.reportConfirmationStore) {
        const rows = await deps.reportConfirmationStore.listByReportId(reportId);
        return Response.json({
          confirmations: rows.map((row) => runConfirmationToItem(row)),
        });
      }
      // Issue #7131 — the confirmations half of this join is the DO
      // store (mas_report_confirmations has no D1 home); without
      // ensureTables the route answers 503 instead of a TypeError.
      if (!deps.ensureTables) {
        return Response.json(
          { error: "Confirmations unavailable: the confirmations store is not reachable from this path (DO-only, no D1 home yet)." },
          { status: 503 },
        );
      }
      const rows = createOrchestratorTablePorts(sql as never)
        .confirmations.listByReportId(reportId) as any[];
      return Response.json({
        confirmations: rows.map((row) => runConfirmationToItem(row)),
      });
    } catch (err) {
      return Response.json({ error: "Failed to list run confirmations." }, { status: 500 });
    }
  }

  // Issue #277: server-side setting for HITL confirmation on report
  // dispatch. Default ON (#1144) — held for confirmation unless the
  // setting explicitly opts out.
  if (path.endsWith("/trading/settings/report-dispatch-hitl") && request.method === "GET") {
    if (!deps.getReportDispatchHitl) {
      return Response.json({ error: "Report-dispatch HITL unavailable: no HITL store is bound." }, { status: 503 });
    }
    return Response.json({ enabled: deps.getReportDispatchHitl() });
  }

  if (path.endsWith("/trading/settings/report-dispatch-hitl") && request.method === "POST") {
    const body = (await request.json().catch(() => null)) as { enabled?: unknown } | null;
    if (!body || typeof body.enabled !== "boolean") {
      return Response.json({ error: "enabled (boolean) is required." }, { status: 400 });
    }
    if (!deps.setReportDispatchHitl) {
      return Response.json({ error: "Report-dispatch HITL unavailable: no HITL store is bound." }, { status: 503 });
    }
    deps.setReportDispatchHitl(body.enabled);
    deps.audit("report_dispatch_hitl.changed", "orchestrator", { enabled: body.enabled });
    return Response.json({ enabled: body.enabled });
  }

  // Issue #2481: per-tenant auto-refresh setting (owner decision
  // 2026-10-30: the switch is a per-tenant setting whose source
  // of truth is the tenant store, edited via the dynamic panel).
  // Reached as /api/tenant/settings/auto-refresh through the
  // Worker's generic /api/ forwarder (server.ts: authenticated,
  // /api prefix stripped, forwarded to the caller's agent
  // instance, whose routeRequest reaches this handler before
  // the queue decision — the same path the HITL setting above
  // takes). Tenancy does NOT come from the serving instance:
  // the row lives in shared D1 agent_tenant_settings
  // (migration 0026) and the tenant is server-resolved with
  // resolveIaaaTenant (env IAAA_TENANT_ID, else "primary"),
  // never from a client-supplied value, so a caller can only
  // ever read or write its own tenant's row. The dynamic panel
  // is the editor, not the truth: the app shell loads this
  // value at boot into the single client auto-refresh module.
  // Absent row = OFF, interval 15s (the existing client
  // default, preserved — not an owner-approved default).
  if (path.endsWith("/tenant/settings/auto-refresh")) {
    try {
      const adapter = deps.env
        ? createCommercialAdapter(deps.env as { AGENT_DB?: unknown })
        : null;
      if (!adapter) {
        return Response.json({ error: "Tenant store unavailable: AGENT_DB is not bound." }, { status: 503 });
      }
      await ensureCommercialSchema(adapter.db);
      const tenantId = resolveIaaaTenant(deps.env as { IAAA_TENANT_ID?: string } | null | undefined);
      if (request.method === "GET") {
        const current = await adapter.getTenantAutoRefresh(tenantId);
        return Response.json({ tenantId, enabled: current.enabled, intervalS: current.intervalS });
      }
      if (request.method === "POST") {
        const body = (await request.json().catch(() => null)) as {
          enabled?: unknown;
          intervalS?: unknown;
        } | null;
        if (!body || typeof body.enabled !== "boolean") {
          return Response.json({ error: "enabled (boolean) is required." }, { status: 400 });
        }
        // Issue #2513 — clamp to the configured auto-refresh min/max
        // (defaults 10/300s from pollingConfig) instead of accepting any
        // finite interval > 0. When env config is unavailable, the
        // defaults below are the fallback, per the task spec.
        const polling = deps.env
          ? resolvePollingConfigFromEnv(
              deps.env as unknown as PollingEnvVars,
              // Phase 3 (#6550): the moved polling cadences resolve
              // from environment.config.json; the auto-refresh keys
              // below are env-only.
              resolveEnvironmentConfig(deps.env as unknown as Partial<Env>).workerSettings.polling,
            )
          : POLLING_CONFIG_DEFAULTS;
        const storedIntervalS = (await adapter.getTenantAutoRefresh(tenantId)).intervalS;
        const requestedIntervalS =
          typeof body.intervalS === "number" && Number.isFinite(body.intervalS) && body.intervalS > 0
            ? Math.floor(body.intervalS)
            : storedIntervalS;
        const intervalS = clampAutoRefreshIntervalS(requestedIntervalS, polling);
        const record = await adapter.setTenantAutoRefresh(tenantId, {
          enabled: body.enabled,
          intervalS,
        });
        deps.audit("tenant_auto_refresh.changed", "orchestrator", {
          tenantId,
          enabled: record.autoRefreshEnabled,
          intervalS: record.autoRefreshIntervalS,
        });
        return Response.json({
          tenantId: record.tenantId,
          enabled: record.autoRefreshEnabled,
          intervalS: record.autoRefreshIntervalS,
          updatedAtMs: record.updatedAtMs,
        });
      }
      return Response.json({ error: "Method not allowed" }, { status: 405 });
    } catch (err) {
      return Response.json(
        { error: err instanceof Error ? err.message : "Failed to load tenant auto-refresh setting" },
        { status: 500 },
      );
    }
  }

  // Per-tenant data-provider / broker selection (slice 1 of the
  // provider/broker agnosticism programme). Two independent
  // selections, stored on the existing agent_tenant_settings row
  // (migration 0027), tenant server-resolved via resolveIaaaTenant,
  // never from a client value. Absent row = the platform defaults
  // (#3812/#3990: alpaca data provider / alpaca broker —
  // DEFAULT_TENANT_PROVIDERS, applied by the adapters).
  // This route does not touch the auto-refresh handler above.
  if (path.endsWith("/tenant/settings/providers")) {
    try {
      const adapter = deps.env
        ? createCommercialAdapter(deps.env as { AGENT_DB?: unknown })
        : null;
      if (!adapter) {
        return Response.json({ error: "Tenant store unavailable: AGENT_DB is not bound." }, { status: 503 });
      }
      await ensureCommercialSchema(adapter.db);
      const tenantId = resolveIaaaTenant(deps.env as { IAAA_TENANT_ID?: string } | null | undefined);
      if (request.method === "GET") {
        const current = await adapter.getTenantProviders(tenantId);
        // Issue #3751: the resolved provider identity rides the
        // response — display names from the one identity map via
        // the composed context resolver, over the SAME row this
        // handler already read (no second store read). The
        // adapter has already applied the platform defaults per
        // field, so an absent row serves the default identities;
        // the fellBack flags carry the context's resolution state.
        const { resolveTenantProviderContext } = await import("../../../services/optionsProviderContext");
        const providerContext = resolveTenantProviderContext(current);
        return Response.json({
          tenantId,
          dataProviderId: current.dataProviderId,
          brokerId: current.brokerId,
          identity: {
            dataProviderDisplayName: providerContext.dataProviderDisplayName,
            brokerDisplayName: providerContext.brokerDisplayName,
            dataProviderFellBack: providerContext.dataProviderFellBack,
            brokerFellBack: providerContext.brokerFellBack,
          },
        });
      }
      if (request.method === "POST") {
        const body = (await request.json().catch(() => null)) as {
          dataProviderId?: unknown;
          brokerId?: unknown;
        } | null;
        const { normalizeTenantProviders } = await import("../../../services/tenantProviders");
        const normalized = body ? normalizeTenantProviders(body) : null;
        if (!normalized) {
          return Response.json({ error: "dataProviderId and brokerId are required and must be known ids." }, { status: 400 });
        }
        const record = await adapter.setTenantProviders(tenantId, normalized);
        deps.audit("tenant_providers.changed", "orchestrator", {
          tenantId,
          dataProviderId: record.dataProviderId,
          brokerId: record.brokerId,
        });
        // Issue #3471: the write has committed — notify the
        // caller's own instance (the session login server.ts
        // stamps on the request), whose copilot resolves this
        // tenant's broker row. No login, no instance to notify:
        // the write still stands and the observe floor owns
        // convergence.
        const login = request.headers.get("x-user-login")?.trim();
        if (deps.notifySettingsChanged && login) {
          try {
            deps.notifySettingsChanged({
              kind: "broker_selection_changed",
              login,
              changedAt: new Date().toISOString(),
            });
          } catch {
            // Notification is best-effort by contract; a notifier
            // that throws anyway must never fail the write.
          }
        }
        return Response.json({
          tenantId: record.tenantId,
          dataProviderId: record.dataProviderId,
          brokerId: record.brokerId,
          updatedAtMs: record.updatedAtMs,
        });
      }
      return Response.json({ error: "Method not allowed" }, { status: 405 });
    } catch (err) {
      return Response.json(
        { error: err instanceof Error ? err.message : "Failed to load tenant provider selection" },
        { status: 500 },
      );
    }
  }

  // Issue #277: confirm (or reject) a pending report dispatch. Mirrors
  // POST /payments/confirm: the stored payload is executed only on
  // "approved"; nothing is sent on "rejected" or for unknown/expired ids.
  if (path.endsWith("/trading/reports/confirm") && request.method === "POST") {
    const body = (await request.json().catch(() => ({}))) as {
      confirmationId?: string;
      decision?: "approved" | "rejected";
      note?: string;
    };
    const confirmationId = (body.confirmationId || "").trim();
    const decision = body.decision || "approved";
    const note = (body.note || "").trim();
    if (!confirmationId) {
      return Response.json({ error: "confirmationId is required" }, { status: 400 });
    }
    // Issue #7131 — the confirmation store + delivery legs are
    // DO-bound; without them this answers 503 instead of a TypeError.
    // Issue #7146 — the D1 store (migration 0106) substitutes for
    // the two DO confirmation ports: creation is D1-first, so the
    // confirm read/decide must use the same store or the row is
    // "not found" (the DO table is frozen and unread).
    const confirmationStore = deps.reportConfirmationStore ?? null;
    const hasConfirmationPorts =
      (!!deps.getReportConfirmation && !!deps.decideReportConfirmation) ||
      !!confirmationStore;
    if (
      !hasConfirmationPorts ||
      !deps.confirmationDeliveryMeta ||
      !deps.deliverStoredReportEmail ||
      !deps.deliverStoredReportWebhook ||
      !deps.sendReportEmail ||
      !deps.sendReportWebhook ||
      !deps.reportConfirmationTtlMs
    ) {
      return Response.json(
        { error: "Report confirmation unavailable: the confirmation store is not reachable from this path." },
        { status: 503 },
      );
    }
    const getConfirmationRow = confirmationStore
      ? (id: string) => confirmationStore.getById(id)
      : (id: string) => Promise.resolve(deps.getReportConfirmation!(id));
    const decideConfirmation = confirmationStore
      ? (id: string, status: "approved" | "rejected" | "expired", by: string | null) =>
          confirmationStore.decide(id, status, new Date().toISOString(), by)
      : (id: string, status: "approved" | "rejected" | "expired", by: string | null) =>
          Promise.resolve(deps.decideReportConfirmation!(id, status, by));
    const row = await getConfirmationRow(confirmationId);
    if (!row) {
      return Response.json({ error: "Report confirmation not found." }, { status: 404 });
    }
    // Issue #2664: a held dispatch is its creator's HITL — no other
    // user may approve, reject, or trigger it, and no operator bypass
    // exists. The creator is the stored created_by; legacy rows fall
    // back to the linked canonical report's owner through the read
    // port (getRowByIdForOwner). Pre-#308 rows with neither a creator
    // nor a linked report keep the pinned embedded-payload fallback
    // (canonical-report.test.ts: legacy rows still approve): they
    // predate ownership tracking, are age-bounded by the TTL check
    // below, and live in the creator's per-user instance store. The
    // gate runs before any status/expiry read so a non-owner learns
    // nothing about the row.
    const callerLogin = request.headers.get("x-user-login") || sessionId;
    const { isCanonicalReportOwnedBy } = await import("../../../services/scheduledReports");
    if (typeof (row as any).created_by === "string" && (row as any).created_by) {
      if ((row as any).created_by !== callerLogin) {
        deps.audit("research_report.confirmation_denied", "trading", { confirmationId });
        return Response.json(
          { error: "Forbidden: this confirmation belongs to another user." },
          { status: 403 }
        );
      }
    } else if (row.report_id) {
      if (!(await isCanonicalReportOwnedBy(deps.env ?? {}, String(row.report_id), callerLogin))) {
        deps.audit("research_report.confirmation_denied", "trading", { confirmationId });
        return Response.json(
          { error: "Forbidden: this confirmation's report belongs to another user or is no longer available; re-submit the delivery." },
          { status: 403 }
        );
      }
    }
    // else: pre-#308 orphan row — pinned legacy fallback below.
    if (row.status !== "pending") {
      return Response.json(
        { error: `Report confirmation already ${row.status}.`, confirmationId },
        { status: 409 }
      );
    }
    const ageMs = Date.now() - new Date(String(row.created_at)).getTime();
    if (!Number.isFinite(ageMs) || ageMs > deps.reportConfirmationTtlMs()) {
      await decideConfirmation(confirmationId, "expired", null);
      deps.audit("research_report.confirmation_expired", "trading", { confirmationId });
      return Response.json({ error: "Report confirmation expired.", confirmationId }, { status: 410 });
    }
    const userLogin = callerLogin;
    if (decision === "approved") {
      // Issue #1123 S5c: a held screener follow-up delivery. Approval
      // resubmits the delivery job with the approval marker so the
      // executor sends it; the spec rides the confirmation payload.
      if (row.kind === "screener") {
        if (!deps.submitFollowupDelivery) {
          return Response.json({ error: "Screener delivery release is unavailable in this host." }, { status: 500 });
        }
        let delivery: Parameters<NonNullable<typeof deps.submitFollowupDelivery>>[0] | undefined;
        try {
          delivery = (JSON.parse(String(row.payload_json)) as { delivery?: typeof delivery })?.delivery;
        } catch {
          delivery = undefined;
        }
        if (!delivery || typeof delivery !== "object") {
          return Response.json({ error: "The confirmation has no delivery payload." }, { status: 500 });
        }
        const submitted = await deps.submitFollowupDelivery(delivery, confirmationId);
        if (!submitted) {
          return Response.json({ error: "Could not resubmit the held delivery." }, { status: 500 });
        }
        await decideConfirmation(confirmationId, "approved", userLogin);
        deps.audit("screener.followup_delivery_released", "orchestrator", { confirmationId, channel: delivery.channel });
        return Response.json({ success: true, status: "dispatched", confirmationId });
      }
      // Issue #308: deliver the STORED canonical copy. New rows
      // reference mas_reports via report_id; legacy rows (pre-#308)
      // carry the full payload in payload_json (fallback below).
      if (row.report_id) {
        const reportId = String(row.report_id);
        const meta = deps.confirmationDeliveryMeta(row);
        if (row.kind === "email") {
          const recipient = meta.recipient || "";
          if (!recipient) {
            return Response.json({ error: "The confirmation has no delivery recipient." }, { status: 500 });
          }
          const outcome = await deps.deliverStoredReportEmail(reportId, recipient, userLogin);
          if (outcome === "missing") {
            return Response.json({ error: "The stored report is no longer available." }, { status: 500 });
          }
          if (outcome !== "sent") {
            return Response.json({ error: "Email delivery is unavailable; check the configured email binding." }, { status: 503 });
          }
          await decideConfirmation(confirmationId, "approved", userLogin);
          deps.audit("research_report.emailed", "trading", {
            confirmationId,
            recipient,
            reportId,
            via: "hitl_confirmation",
          });
          return Response.json({ success: true, status: "dispatched", confirmationId });
        }
        const delivered = await deps.deliverStoredReportWebhook(reportId, userLogin);
        if (delivered.outcome === "missing") {
          return Response.json({ error: "The stored report is no longer available." }, { status: 500 });
        }
        const result = delivered.result!;
        if (!result.success) {
          const status = result.notConfigured ? 503 : 502;
          return Response.json({ error: result.error || `Webhook returned HTTP ${result.status}.` }, { status });
        }
        await decideConfirmation(confirmationId, "approved", userLogin);
        deps.audit("research_report.webhook_dispatched", "trading", {
          confirmationId,
          status: result.status,
          reportId,
          via: "hitl_confirmation",
        });
        return Response.json({ success: true, status: "dispatched", confirmationId });
      }
      const payload = JSON.parse(String(row.payload_json)) as any;
      if (row.kind === "email") {
        const sent = await deps.sendReportEmail(
          String(payload.recipient),
          String(payload.title),
          String(payload.fileName),
          String(payload.attachmentBase64),
          userLogin
        );
        if (!sent) {
          return Response.json({ error: "Email delivery is unavailable; check the configured email binding." }, { status: 503 });
        }
        await decideConfirmation(confirmationId, "approved", userLogin);
        deps.audit("research_report.emailed", "trading", {
          confirmationId,
          recipient: payload.recipient,
          fileName: payload.fileName,
          via: "hitl_confirmation",
        });
        return Response.json({ success: true, status: "dispatched", confirmationId });
      }
      const result = await deps.sendReportWebhook(
        String(payload.title),
        String(payload.query || ""),
        payload.sheets,
        userLogin
      );
      if (!result.success) {
        const status = result.notConfigured ? 503 : 502;
        return Response.json({ error: result.error || `Webhook returned HTTP ${result.status}.` }, { status });
      }
      await decideConfirmation(confirmationId, "approved", userLogin);
      deps.audit("research_report.webhook_dispatched", "trading", {
        confirmationId,
        status: result.status,
        sheets: (payload.sheets || []).length,
        via: "hitl_confirmation",
      });
      return Response.json({ success: true, status: "dispatched", confirmationId });
    }
    await decideConfirmation(confirmationId, "rejected", userLogin);
    deps.audit("research_report.confirmation_rejected", "trading", { confirmationId, note });
    return Response.json({ success: true, status: "rejected", confirmationId });
  }

  if (path.endsWith("/trading/reports/email") && request.method === "POST") {
    const body = await request.json().catch(() => null) as {
      to?: string;
      fileName?: string;
      attachmentBase64?: string;
      title?: string;
    } | null;
    const recipient = typeof body?.to === "string" ? body.to.trim() : "";
    const fileName = typeof body?.fileName === "string" ? body.fileName.replace(/[^a-zA-Z0-9._-]/g, "_") : "";
    const attachmentBase64 = typeof body?.attachmentBase64 === "string" ? body.attachmentBase64 : "";
    if (!body || !/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(recipient)) {
      return Response.json({ error: "A valid email recipient is required." }, { status: 400 });
    }
    if (!fileName.toLowerCase().endsWith(".xlsx") || !/^[A-Za-z0-9+/]+={0,2}$/.test(attachmentBase64) || attachmentBase64.length > 7_000_000) {
      return Response.json({ error: "A valid .xlsx workbook under 5 MB is required." }, { status: 400 });
    }
    let workbookBytes: Uint8Array;
    try {
      const binary = atob(attachmentBase64);
      workbookBytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    } catch {
      return Response.json({ error: "The workbook attachment is not valid base64." }, { status: 400 });
    }
    if (workbookBytes.length > 5 * 1024 * 1024 || workbookBytes[0] !== 0x50 || workbookBytes[1] !== 0x4b) {
      return Response.json({ error: "The attachment must be a valid .xlsx workbook under 5 MB." }, { status: 400 });
    }
    const userLogin = request.headers.get("x-user-login") || sessionId;
    const title = (typeof body.title === "string" ? body.title : "Research report").replace(/[\r\n]/g, " ").slice(0, 120);
    // Issue #308: store the canonical copy FIRST — every channel
    // delivers the stored report, never the request in memory.
    const reportBodyJson = canonicalResearchEmailBody({ title, fileName, attachmentBase64 });
    // Issue #7131 — the canonical store + dispatch legs are
    // mount-provided; without them this answers 503 instead of a TypeError.
    if (
      !deps.storeResearchReportCanonicalAsync ||
      !deps.getReportDispatchHitl ||
      !deps.createReportConfirmation ||
      !deps.deliverStoredReportEmail
    ) {
      return Response.json(
        { error: "Report email dispatch unavailable: the report store is not reachable from this path." },
        { status: 503 },
      );
    }
    const stored = await deps.storeResearchReportCanonicalAsync(reportBodyJson, {
      title,
      summary: `Research report workbook: ${fileName} (${title})`,
      userLogin,
    });
    if (!stored) {
      return Response.json({ error: "The report could not be stored; dispatch aborted." }, { status: 500 });
    }
    if (deps.getReportDispatchHitl()) {
      // Issue #277: hold for human confirmation instead of sending.
      // Issue #308: the pending row references the stored report id;
      // payload_json carries delivery metadata only (no report bytes).
      const confirmationId = await deps.createReportConfirmation(
        "email",
        JSON.stringify({ recipient, title, fileName }),
        stored.reportId,
        userLogin
      );
      deps.audit("research_report.pending_confirmation", "trading", { confirmationId, recipient, fileName, reportId: stored.reportId });
      return Response.json({ success: true, status: "pending_confirmation", confirmationId });
    }
    const outcome = await deps.deliverStoredReportEmail(stored.reportId, recipient, userLogin);
    if (outcome === "missing") {
      return Response.json({ error: "The stored report is unavailable; dispatch aborted." }, { status: 500 });
    }
    if (outcome !== "sent") return Response.json({ error: "Email delivery is unavailable; check the configured email binding." }, { status: 503 });
    deps.audit("research_report.emailed", "trading", { recipient, fileName, reportId: stored.reportId });
    return Response.json({ success: true });
  }

  if (path.endsWith("/trading/reports/webhook") && request.method === "POST") {
    const body = await request.json().catch(() => null) as {
      title?: string;
      query?: string;
      sheets?: Array<{ name: string; rows: Array<Record<string, unknown>> }>;
    } | null;
    if (!body || !Array.isArray(body.sheets) || body.sheets.length === 0 ||
      body.sheets.some((sheet) => !sheet || typeof sheet.name !== "string" || !Array.isArray(sheet.rows))) {
      return Response.json({ error: "A research report with named data sheets is required." }, { status: 400 });
    }
    // Issue #308: store the canonical copy FIRST — every channel
    // delivers the stored report, never the request in memory.
    const wtitle = (typeof body.title === "string" ? body.title : "Research report").replace(/[\r\n]/g, " ").slice(0, 120);
    const wuserLogin = request.headers.get("x-user-login") || sessionId;
    const reportBodyJson = canonicalResearchWebhookBody({
      title: wtitle,
      query: typeof body.query === "string" ? body.query : "",
      sheets: body.sheets,
    });
    // Issue #7131 — the canonical store + dispatch legs are
    // mount-provided; without them this answers 503 instead of a TypeError.
    if (
      !deps.storeResearchReportCanonicalAsync ||
      !deps.getReportDispatchHitl ||
      !deps.createReportConfirmation ||
      !deps.deliverStoredReportWebhook
    ) {
      return Response.json(
        { error: "Report webhook dispatch unavailable: the report store is not reachable from this path." },
        { status: 503 },
      );
    }
    const stored = await deps.storeResearchReportCanonicalAsync(reportBodyJson, {
      title: wtitle,
      summary: `Research report: ${wtitle} (${body.sheets.length} sheets)`,
      userLogin: wuserLogin,
    });
    if (!stored) {
      return Response.json({ error: "The report could not be stored; dispatch aborted." }, { status: 500 });
    }
    if (deps.getReportDispatchHitl()) {
      // Issue #277: hold for human confirmation instead of dispatching.
      // Issue #308: the pending row references the stored report id;
      // payload_json carries delivery metadata only (no report bytes).
      const confirmationId = await deps.createReportConfirmation(
        "webhook",
        JSON.stringify({ title: wtitle, query: typeof body.query === "string" ? body.query : "", sheetCount: body.sheets.length }),
        stored.reportId,
        wuserLogin
      );
      deps.audit("research_report.pending_confirmation", "trading", {
        confirmationId,
        sheets: body.sheets.length,
        reportId: stored.reportId,
      });
      return Response.json({ success: true, status: "pending_confirmation", confirmationId });
    }
    const userLogin = request.headers.get("x-user-login") || sessionId;
    const delivered = await deps.deliverStoredReportWebhook(stored.reportId, userLogin);
    if (delivered.outcome === "missing") {
      return Response.json({ error: "The stored report is unavailable; dispatch aborted." }, { status: 500 });
    }
    const result = delivered.result!;
    if (!result.success) {
      const status = result.notConfigured ? 503 : 502;
      return Response.json({ error: result.error || `Webhook returned HTTP ${result.status}.` }, { status });
    }
    deps.audit("research_report.webhook_dispatched", "trading", { status: result.status, sheets: body.sheets.length, reportId: stored.reportId });
    return Response.json({ success: true, status: result.status });
  }

  // Issue #1169 S4-1: one-off semantic-index backfill for canonical
  // rows stored before their write-time hook existed, or written by
  // call sites without bindings at call time (optionsServeRecord's
  // recordOptionsOrchestratorRun, screeningRuntime, bundle rows).
  // Session-gated: the x-user-login header is set by server.ts from
  // the verified session (same gate as the knowledge-corpus route).
  // Paginated ({limit, offset}); re-runnable — re-upserts the same
  // `report:<id>` vector ids, so no duplicates. Skips `retention`.
  // NOT /api/reports/*, deliberately: the /api/reports/<id> detail
  // regex would swallow a same-shaped path (slice 0's 404-first fix).
  if (path.endsWith("/trading/reports/index-backfill") && request.method === "POST") {
    const login = request.headers.get("x-user-login") || "";
    if (!login) return unauthenticatedResponse();
    const body = (await request.json().catch(() => ({}))) as {
      limit?: number;
      offset?: number;
    };
    const limit = Math.min(500, Math.max(1, Math.floor(Number(body.limit) || 100)));
    const offset = Math.max(0, Math.floor(Number(body.offset) || 0));
    try {
      // Issue #1169 S4-4: the page logic lives in
      // runCanonicalIndexBackfillPage (reportSemanticIndex.ts),
      // shared with the sweep below — this handler only parses
      // limit/offset and returns the page result as-is.
      // Issue #7131 — the backfill reads the DO report store; without
      // ensureTables it answers 503 instead of a TypeError.
      if (!deps.ensureTables) {
        return Response.json(
          { error: "Index backfill unavailable: the report store is not reachable from this path." },
          { status: 503 },
        );
      }
      const page = await runCanonicalIndexBackfillPage(
        deps.env,
        (deps.ensureTables?.() as any),
        { limit, offset }
      );
      return Response.json(page);
    } catch (err) {
      return Response.json(
        { error: `Index backfill failed: ${err instanceof Error ? err.message : String(err)}` },
        { status: 500 }
      );
    }
  }

  // Issue #3527 S4: the weekly canonical-index sweep — the full
  // backfill as the reports workflow's own scheduled job. Until S4
  // this sweep rode the corpus sync (injected into runCorpusSync,
  // gated by the corpus marker); it is reports machinery, so it
  // now has its own route, its own tick rider (queue.ts, beside
  // the corpus rider), and its own weekly guard. Issue #6798
  // (D12): the guard reads the D1 run ledger (the last successful
  // backfill run row), NOT the DO mas_settings marker
  // (reports_index_backfill_last_run) — that marker is retired,
  // left unread and unwritten. Fire/no-fire is decided here; the
  // dispatch is unconditional and skips are cheap and explicit.
  // The run row is folded by the workflow executor itself; a
  // dispatch failure answers 500 (the paged route's shape) with
  // no run row, so the next tick retries instead of waiting a week.
  // Session-gated exactly like the paged route above (the tick
  // dispatch carries the service identity via x-user-login).
  if (path.endsWith("/trading/reports/index-backfill-sweep") && request.method === "POST") {
    const login = request.headers.get("x-user-login") || "";
    if (!login) return unauthenticatedResponse();
    // Issue #3527 S5: every dispatch of this registered job —
    // fired, guard-skipped, or failed — records its outcome in
    // the system sink; only an actual run adds a #1333 run row.
    // Recording never changes the responses below.
    const traceId =
      parseTraceparent(request.headers.get("traceparent"))?.traceId ?? null;
    const { latestSuccessfulBackfillRunAt } = await import(
      "../../../services/discreteJobExecutors"
    );
    const decision = shouldFireReportsIndexBackfillTick(
      new Date(),
      await latestSuccessfulBackfillRunAt(deps.env as Env),
    );
    if (!decision.fire) {
      await recordReportsBackfillOutcome(deps, sessionId, {
        outcome: "skipped",
        traceId,
        reason: decision.reason,
      });
      return Response.json({
        success: true,
        skipped: true,
        reason: decision.reason,
        lastFiredAt: decision.lastFiredAt,
      });
    }
    const ranAt = new Date().toISOString();
    try {
      // Issue #6798 (D12) — the backfill executes on the
      // discrete-job workflow (R2), not inline in this route: the
      // executor runs the full backfill and folds its own run row
      // onto the D1 ledger, so this route folds nothing (a route
      // fold would double-row with a different ranAt). The trigger
      // rides the same actor attribution the deleted
      // reportsBackfillTrigger helper used (background → scheduled).
      const trigger =
        resolveActorAttribution(
          request.headers,
          getServiceUserLogin((deps.env ?? {}) as unknown as Parameters<typeof getServiceUserLogin>[0]),
        ).actorKind === "background"
          ? "scheduled"
          : "manual";
      const { startDiscreteJob } = await import(
        "../../../services/discreteJobDispatch"
      );
      const { instanceId } = await startDiscreteJob(deps.env as Env, "reports-index-backfill", {
        trigger,
      });
      await recordReportsBackfillOutcome(deps, sessionId, {
        outcome: "ran",
        traceId,
      });
      return Response.json({ success: true, queued: true, workflowInstanceId: instanceId, ranAt });
    } catch (err) {
      const fromErr = sanitizeScheduledJobErrorCode(
        (err as { code?: unknown } | null)?.code
      );
      const errorCode =
        fromErr !== "unknown" ? fromErr : REPORTS_BACKFILL_FAILED_CODE;
      await recordReportsBackfillOutcome(deps, sessionId, {
        outcome: "failed",
        traceId,
        errorCode,
      });
      return Response.json(
        { error: `Index backfill sweep failed: ${err instanceof Error ? err.message : String(err)}` },
        { status: 500 }
      );
    }
  }

  // Issue #341: watchlist & rejected-ideas browser — the §8 outputs of
  // every stored research run, flattened with provenance and filterable
  // by kind, rejected-gate code, and symbol search. Sourced entirely
  // from the stored canonical reports; nothing is recomputed.
  if (path.endsWith("/reports/research/browse") && request.method === "GET") {
    try {
      const { listScheduledReports } = await import("../../../services/scheduledReports");
      const { extractResearchBrowseEntries, researchBrowseGates } = await import("../../../services/researchBrowse");
      const headerLogin = request.headers.get("x-user-login");
      const userLogin = headerLogin && headerLogin.trim() ? headerLogin : undefined;
      const reports = await listScheduledReports(deps.env ?? {}, {
        userLogin,
        sourceFilter: "research_report",
        limit: 100,
      });
      const allEntries = extractResearchBrowseEntries(reports);
      const gates = researchBrowseGates(allEntries);
      let entries = allEntries;
      const kind = url.searchParams.get("kind");
      if (kind === "watchlist" || kind === "rejected") {
        entries = entries.filter((e) => e.kind === kind);
      }
      const gate = url.searchParams.get("gate");
      if (gate) {
        entries = entries.filter((e) => e.gate === gate);
      }
      const q = (url.searchParams.get("q") || "").trim().toLowerCase();
      if (q) {
        entries = entries.filter((e) => e.symbol.toLowerCase().includes(q));
      }
      return Response.json({
        count: entries.length,
        gates,
        entries,
      });
    } catch {
      return Response.json({ error: "Failed to load research browse" }, { status: 500 });
    }
  }

  // Issue #7146 (Gap 4a): the Runs list read surface. GET /api/runs
  // returns the merged run list the Reports panel and the Docs
  // panel read ({runs, storeErrors}) — the same D1 Runs rows the
  // detail endpoint reads, through the same merge
  // (listProjectedReportSummaries + D1 job run records +
  // mergeRunSummaries). Before this fix no Worker route served
  // /api/runs at all, so both panels 404'd. Scoping matches
  // /api/runs/details: canonical rows use the header login or stay
  // unscoped. An unreadable ledger is named in storeErrors, never
  // swallowed as an empty list and never a 500. kind=all (or an
  // unknown kind) returns every kind; a known kind filters.
  if ((path === "/runs" || path === "/api/runs" || path.endsWith("/runs")) && request.method === "GET") {
    const limitRaw = Number(url.searchParams.get("limit") ?? "100");
    const limit = Number.isFinite(limitRaw)
      ? Math.min(200, Math.max(1, Math.floor(limitRaw)))
      : 100;
    const kind = (url.searchParams.get("kind") || "all").trim();
    const headerLogin = request.headers.get("x-user-login");
    const reportLogin = headerLogin && headerLogin.trim() ? headerLogin : undefined;
    const storeErrors: Record<string, string> = {};
    const lists: RunSummary[][] = [];
    try {
      const { listProjectedReportSummaries } = await import("../../../services/runLedgerReads");
      const tenantId = resolveIaaaTenant((deps as any).env as { IAAA_TENANT_ID?: string } | null | undefined);
      const projected = await listProjectedReportSummaries((deps as any).env || {}, {
        tenantId,
        userLogin: reportLogin,
        limit,
      });
      lists.push(projected.summaries);
    } catch (err) {
      storeErrors.canonical =
        err instanceof Error ? err.message : String(err);
    }
    try {
      const { listD1JobRunRecords } = await import("../../../services/jobRunRecordReads");
      const { runSummaryFromJobRunRecord } = await import("../../../services/runSummaries");
      const records = deps.jobRunRecordReader
        ? await deps.jobRunRecordReader(limit)
        : await listD1JobRunRecords(deps.env, limit);
      lists.push(records.map(runSummaryFromJobRunRecord));
    } catch (err) {
      storeErrors.jobRunRecords =
        err instanceof Error ? err.message : String(err);
    }
    const { mergeRunSummaries } = await import("../../../services/runSummaries");
    let runs = mergeRunSummaries(lists, limit);
    if (kind !== "all") {
      const filtered = runs.filter((r) => r.kind === kind);
      // An unknown kind is not a filter that matches nothing by
      // accident: only a known RunKind narrows the list.
      if (filtered.length > 0 || ["screener", "options_scanner", "discovery", "goal", "report"].includes(kind)) {
        runs = filtered;
      }
    }
    return Response.json({ runs, storeErrors });
  }

  // Issue #2534: Run Details read surface. GET /api/runs/details
  // returns the traceability model for one run (request, provenance,
  // lineage, stage trace, why-no-data reasons) built from the same
  // D1 Runs rows the Docs list reads — never a second divergent
  // copy, never a new run, never a record. Scoping matches /api/runs:
  // canonical rows use the header login or stay unscoped.
  if (path.endsWith("/runs/details") && request.method === "GET") {
    try {
      const wanted = (url.searchParams.get("runId") || url.searchParams.get("id") || "").trim();
      if (!wanted) return Response.json({ error: "runId is required" }, { status: 400 });
      const headerLogin = request.headers.get("x-user-login");
      const reportLogin = headerLogin && headerLogin.trim() ? headerLogin : undefined;
      const { buildRunDetail } = await import("../../../services/runDetails");
      // Issue #6103 — the detail lookup reads the D1 ledgers alone
      // (no DO read in the path, no mode switch); scan/discovery
      // detail is absent there (not projected).
      const { listProjectedReportSummaries, dropLinkedJobRunRecords } =
        await import("../../../services/runLedgerReads");
      const lists: RunSummary[][] = [];
      const bodies = new Map<string, unknown>();
      let links: Array<{ reportId: string; jobRunId: string }> = [];
      {
        const tenantId = resolveIaaaTenant((deps as any).env as { IAAA_TENANT_ID?: string } | null | undefined);
        const projected = await listProjectedReportSummaries((deps as any).env || {}, {
          tenantId,
          userLogin: reportLogin,
          limit: 100,
        });
        lists.push(projected.summaries);
        for (const h of projected.hits) bodies.set(h.id, h.body);
        links = projected.links;
      }
      // Issue #3946 (Option B): the engine's D1 run records join the
      // detail lookup. Best-effort like scan/discovery above — the
      // list surface names an unreadable D1 ledger in storeErrors.
      try {
        const { listD1JobRunRecords } = await import("../../../services/jobRunRecordReads");
        const { runSummaryFromJobRunRecord } = await import("../../../services/runSummaries");
        const records = deps.jobRunRecordReader
          ? await deps.jobRunRecordReader(100)
          : await listD1JobRunRecords(deps.env, 100);
        const rows = records.map(runSummaryFromJobRunRecord);
        lists.push(dropLinkedJobRunRecords(rows, new Set(links.map((l) => l.jobRunId))));
      } catch {
        // Unreadable D1 ledger: the row stays unfound here; the list
        // surface names the failure in storeErrors.
      }
      const { mergeRunSummaries } = await import("../../../services/runSummaries");
      const merged = mergeRunSummaries(lists, 100);
      // Issue #4259 (FOLD): an absorbed scan id stays addressable —
      // the folded row rides the ledger row's id/runId, so a lookup
      // by the old scan id matches the row's scanRunId and resolves
      // to the ledger-backed detail (lineage.captureIds carries the
      // scan id, formats carry the scan's documents).
      let summary = merged.find((r) => r.runId === wanted || r.id === wanted || r.scanRunId === wanted);
      if (!summary) {
        // Issue #6372 (D1, #6103) — the Docs panel fetches this
        // endpoint by the canonical row's REPORT id, and the lists
        // above are a newest-100 window: a row that exists but sits
        // outside that window would 404 by construction (the lookup
        // also never matched a bare report id). Read the row by its
        // own id from the D1 ledger, under the same owner scope as
        // the DO fallback this replaces (resolve regardless when no
        // login is present; require row.userLogin === reportLogin
        // when one is), and treat it exactly as a listed row. The
        // body resolves from R2, read-only — never the DO backfill.
        try {
          // Read the row by its own id from the D1 ledger via the
          // existing readReports seam (latestReport + schema ensure).
          const { readReports } = await import("../../../data/createAuditReportPorts");
          const { projectedReportHit } = await import("../../../services/runLedgerReads");
          const { resolveCanonicalReportBody } = await import("../../../services/scheduledReports");
          const { runSummaryFromReport } = await import("../../../services/runSummaries");
          const tenantId = resolveIaaaTenant((deps as any).env as { IAAA_TENANT_ID?: string } | null | undefined);
          const rows = await readReports((deps as any).env || {}, tenantId, wanted);
          const direct = rows?.[0] ?? null;
          if (direct && (!reportLogin || direct.userLogin === reportLogin)) {
            const hit = projectedReportHit(direct);
            const withBody = {
              ...hit,
              body: (await resolveCanonicalReportBody((deps as any).env || {}, hit)) ?? "",
            };
            bodies.set(withBody.id, withBody.body);
            summary = runSummaryFromReport(withBody);
          }
        } catch {
          // Unreadable D1 ledger: the row stays unfound; the 404
          // below names it.
        }
      }
      if (!summary) {
        // A twin job-run-record id resolves to the canonical
        // report's detail — the twin is absorbed into it in
        // D1-only mode, so the run is still found by its old id.
        const link = links.find((l) => l.jobRunId === wanted);
        if (link) summary = merged.find((r) => r.reportId === link.reportId || r.id === link.reportId);
      }
      // The 404 carries no read mode — there is one mode now. A live
      // 404 for a row the panel just listed is a projection vs. read
      // window vs. owner scope question (#6372), answered by the
      // lists above, not by the response.
      if (!summary) return Response.json({ error: "run not found" }, { status: 404 });
      const body = summary.reportId ? bodies.get(summary.reportId) : undefined;
      return Response.json({ detail: buildRunDetail({ ...summary, body }) });
    } catch (err: any) {
      return Response.json({ error: err?.message || "Failed to load run details" }, { status: 500 });
    }
  }

  // Issue #2862: Options report replay from stored captures + stored body.
  if (path.endsWith("/runs/replay") && request.method === "POST") {
    try {
      const headerLogin = request.headers.get("x-user-login")?.trim() || "";
      if (!headerLogin) {
        return Response.json({ error: "x-user-login is required to replay a report" }, { status: 401 });
      }
      const body = (await request.json().catch(() => ({}))) as { sourceRunId?: string; replayRunId?: string };
      const sourceRunId = typeof body?.sourceRunId === "string" ? body.sourceRunId.trim() : "";
      if (!sourceRunId) {
        return Response.json({ error: "sourceRunId is required" }, { status: 400 });
      }
      // Issue #7131 — the replay reads the DO report store; without
      // ensureTables it answers 503 instead of a TypeError.
      if (!deps.ensureTables) {
        return Response.json(
          { error: "Report replay unavailable: the report store is not reachable from this path." },
          { status: 503 },
        );
      }
      const sql = (deps.ensureTables?.() as any);
      const { listScheduledReports } = await import("../../../services/scheduledReports");
      const { replayOptionsReport } = await import("../../../services/optionsReportReplay");
      const tenantId = resolveIaaaTenant((deps as any).env as { IAAA_TENANT_ID?: string } | null | undefined);
      const result = await replayOptionsReport(
        {
          sql,
          orm: (deps.getOrm?.() ?? null) as any,
          env: ((deps as any).env ?? {}) as Record<string, unknown>,
          findSourceReport: async (wanted, owner) => {
            const hits = await listScheduledReports(deps.env ?? {}, { userLogin: owner, limit: 100 });
            return hits.find((h) => h.runId === wanted || h.id === wanted) ?? null;
          },
        },
        {
          sourceRunId,
          replayRunId: body.replayRunId,
          tenantId,
          userLogin: headerLogin,
        },
      );
      if (!result.ok) {
        const status = result.code === "FAILURE_REPLAY_RUN_NOT_FOUND" ? 404 : 422;
        return Response.json(result, { status });
      }
      return Response.json(result, { status: 201 });
    } catch (err: any) {
      return Response.json({ error: err?.message || "Failed to replay report" }, { status: 500 });
    }
  }

  // Issue #2903: Timestamped recommendation portfolio snapshots & construction.
  if (path.endsWith("/recommendation-snapshots") && request.method === "GET") {
    try {
      const headerLogin = request.headers.get("x-user-login")?.trim() || "";
      if (!headerLogin) {
        return Response.json({ error: "x-user-login is required" }, { status: 401 });
      }
      const { listRecommendationSnapshots } = await import("../../../services/recommendationPortfolios");
      const tenantId = resolveIaaaTenant((deps as any).env as { IAAA_TENANT_ID?: string } | null | undefined);
      const limit = Math.max(1, Math.min(parseInt(url.searchParams.get("limit") || "50", 10) || 50, 200));
      return Response.json({
        snapshots: await listRecommendationSnapshots(deps.env ?? {}, tenantId, headerLogin, limit),
      });
    } catch (err: any) {
      return Response.json({ error: err?.message || "Failed to list recommendation snapshots" }, { status: 500 });
    }
  }

  if (path.endsWith("/recommendation-snapshots/construct") && request.method === "POST") {
    try {
      const headerLogin = request.headers.get("x-user-login")?.trim() || "";
      if (!headerLogin) {
        return Response.json({ error: "x-user-login is required" }, { status: 401 });
      }
      const body = (await request.json().catch(() => ({}))) as {
        snapshotId?: string;
        runId?: string;
        sourceSnapshotIds?: string[];
        thesis?: string | null;
      };
      const { constructPortfolioFromSnapshots } = await import("../../../services/recommendationPortfolios");
      const tenantId = resolveIaaaTenant((deps as any).env as { IAAA_TENANT_ID?: string } | null | undefined);
      const result = await constructPortfolioFromSnapshots(deps.env ?? {}, {
        snapshotId: body.snapshotId,
        runId: typeof body.runId === "string" && body.runId.trim() ? body.runId.trim() : `portfolio-run:${crypto.randomUUID()}`,
        userLogin: headerLogin,
        tenantId,
        sourceSnapshotIds: Array.isArray(body.sourceSnapshotIds) ? body.sourceSnapshotIds : [],
        thesis: body.thesis,
      });
      if (!result.ok) {
        return Response.json(result, { status: 422 });
      }
      return Response.json(result, { status: 201 });
    } catch (err: any) {
      return Response.json({ error: err?.message || "Failed to construct portfolio" }, { status: 500 });
    }
  }

  // Issue #1057 (consolidation S5): the one Runs read surface. Merges
  // run summaries from all five run stores (mas_reports,
  // mas_opportunity_scans, mas_discovery_runs, the ScreenerAgent
  // latest/history feed, and the engine's D1 job run records —
  // #3946 Option B) into the single normalized shape defined in
  // src/services/runSummaries.ts — newest first, de-duplicated on the
  // exact canonical joins (the canonical row wins). Scoping matches
  // each store's own route: canonical reports use the header login or
  // stay unscoped; the scan/discovery stores use the header login; the
  // screener feed uses header or execution context. Issue #1185: there
  // is no synthetic fallback identity — when no identity is available
  // for a store, that store is skipped and the skip is named in
  // storeErrors. A store that fails to read is likewise named in
  // storeErrors — never silently presented as empty.
  if (path.endsWith("/runs") && request.method === "GET") {
    try {
      const { parseRunsListKind } = await import("../../../trading");
      const kindResult = parseRunsListKind(url.searchParams.get("kind") || "all");
      if (!kindResult.ok) {
        return Response.json({ error: kindResult.error, runs: [] }, { status: 400 });
      }
      const kind = kindResult.value;
      const limit = Math.max(1, Math.min(parseInt(url.searchParams.get("limit") || "50", 10) || 50, 100));
      // Issue #5102 (F5 of #5094): the optional binding filter —
      // broker / mode / account-type / accountId / binding-scope —
      // validated against the registry; an invalid value is a 400,
      // never a silent empty page. Applied after the merge (so the
      // ledger-twin inheritance has run) and before the response.
      const { parseBindingFilter, isEmptyBindingFilter, matchesBindingFilter } = await import(
        "../../../services/bindingFilter"
      );
      const bindingResult = parseBindingFilter(url.searchParams);
      if (!bindingResult.ok) {
        return Response.json({ error: bindingResult.error, runs: [] }, { status: 400 });
      }
      const bindingFilter = bindingResult.filter;
      const headerLogin = request.headers.get("x-user-login");
      const reportLogin = headerLogin && headerLogin.trim() ? headerLogin : undefined;
      const lists: RunSummary[][] = [];
      const storeErrors: Record<string, string> = {};
      // Issue #6103 — the reports list reads the D1 ledgers alone
      // (no DO read in the path, no mode switch).
      const { listProjectedReportSummaries, dropLinkedJobRunRecords } =
        await import("../../../services/runLedgerReads");
      const tenantId = resolveIaaaTenant((deps as any).env as { IAAA_TENANT_ID?: string } | null | undefined);
      let linkedJobRunIds = new Set<string>();
      const readStore = async (name: string, read: () => Promise<RunSummary[]>) => {
        try {
          const rows = await read();
          lists.push(kind === "all" ? rows : rows.filter((row) => row.kind === kind));
        } catch (err: any) {
          storeErrors[name] = err?.message || String(err);
        }
      };
      if (kind === "all" || kind === "screener" || kind === "options_scanner" || kind === "goal") {
        await readStore("reports", async () => {
          const projected = await listProjectedReportSummaries((deps as any).env || {}, {
            tenantId,
            userLogin: reportLogin,
            limit,
          });
          linkedJobRunIds = projected.linkedJobRunIds;
          return projected.summaries;
        });
      }
      if (kind === "all" || kind === "options_scanner") {
        // Issue #6103 — options scans are not projected (their
        // locations map via #4069, not built here): the list is
        // empty, named here, never silent.
        storeErrors["scans"] = "not projected: options scans are not part of the D1 run ledger (see #4069)";
      }
      if (kind === "all" || kind === "discovery") {
        // Issue #6103 — discovery runs are not projected: the
        // list is empty, named here, never silent.
        storeErrors["discovery"] = "not projected: discovery runs are not part of the D1 run ledger";
      }
      if (kind === "all" || kind === "screener") {
        // Issue #6103 — the screener feed is in-memory, not a DO
        // ledger, so it is not projected: the list is empty,
        // named here, never silent. Canonical screener rows still
        // arrive via the reports store above.
        storeErrors["screener"] = "not projected: the screener feed is in-memory, not a DO ledger, so it has no D1 projection";
      }
      // Issue #3946: the engine's D1 run records join the merge
      // under kind=all only — their kind is "report", which no
      // other kind filter accepts, so they never leak into a
      // kind-scoped read. An unreadable D1 ledger is named in
      // storeErrors by readStore, never silently empty.
      if (kind === "all") {
        await readStore("jobRunRecords", async () => {
          const { listD1JobRunRecordSummaries, runSummaryFromJobRunRecord } = await import(
            "../../../services/runSummaries"
          );
          const { isInnerShardScanJobId } = await import("../../../workflows/optionsScreenEngine");
          let rows: RunSummary[];
          if (deps.jobRunRecordReader) {
            const records = await deps.jobRunRecordReader(limit);
            rows = records
              .filter((r) => !isInnerShardScanJobId(r.jobId))
              .map(runSummaryFromJobRunRecord);
          } else {
            rows = await listD1JobRunRecordSummaries(deps.env, limit);
          }
          // Issue #6103 — a job-run-record twin named by a
          // projected report's link is absorbed into the canonical
          // row (one run, one row).
          return dropLinkedJobRunRecords(rows, linkedJobRunIds);
        });
      }
      const { mergeRunSummaries } = await import("../../../services/runSummaries");
      const merged = mergeRunSummaries(lists, limit);
      // Issue #5102 (F5 of #5094): the binding filter narrows the
      // merged list; an unbound row never matches a present field.
      const runs = isEmptyBindingFilter(bindingFilter)
        ? merged
        : merged.filter((row) => matchesBindingFilter(row, bindingFilter));
      return Response.json({
        count: runs.length,
        kind,
        runs,
        ...(Object.keys(storeErrors).length ? { storeErrors } : {}),
        timestamp: new Date().toISOString(),
      });
    } catch (err: any) {
      return Response.json({ error: err.message || "Failed to list runs", runs: [] }, { status: 500 });
    }
  }

  // Issue #339: one stored report by id for the Reports-tab detail view
  // (research run detail renders the canonical body client-side). The
  // attachment payload of email-delivery bodies is stripped — the detail
  // view needs metadata, not a base64 PDF. Owner scoping matches the
  // list (#584 EP-003).
  const reportDetailMatch = path.match(/\/api\/reports\/([^/]+)$/);
  // #2120 slice 0: "semantic-search" is a route, not a report id. Without
  // this exclusion the detail regex matches it first and 404s, so the
  // semantic-search branch below never runs.
  if (reportDetailMatch && reportDetailMatch[1] !== "semantic-search" && request.method === "GET") {
    try {
      const { getScheduledReportById, scheduledReportPdfUrl, resolveCanonicalReportBodyWithBackfill } = await import("../../../services/scheduledReports");
      const headerLogin = request.headers.get("x-user-login");
      const userLogin = headerLogin && headerLogin.trim() ? headerLogin : undefined;
      const hit = await getScheduledReportById(deps.env ?? {}, decodeURIComponent(reportDetailMatch[1]), { userLogin });
      if (!hit) {
        return Response.json({ error: "Report not found" }, { status: 404 });
      }
      // Issue #338 S2: the canonical body may live in R2 behind the
      // body_r2_key pointer — resolve it before parsing (inline rows
      // resolve to themselves; a lost object resolves to null and the
      // detail view renders body: null, as for an unparseable body).
      const reportEnv = (deps as any).env || {};
      const bodyText = (await resolveCanonicalReportBodyWithBackfill(reportEnv, hit)) ?? "";
      let body: unknown = null;
      let hasAttachment = false;
      try {
        const parsed = JSON.parse(bodyText);
        if (parsed && typeof parsed === "object" && typeof (parsed as any).attachmentBase64 === "string" && (parsed as any).attachmentBase64) {
          hasAttachment = true;
          body = { ...(parsed as Record<string, unknown>), attachmentBase64: "" };
        } else {
          body = parsed;
        }
      } catch {
        body = null;
      }
      return Response.json({
        id: hit.id,
        runId: hit.runId,
        title: hit.title,
        source: hit.source,
        summary: hit.summary,
        createdAt: hit.createdAt,
        reportUrl: scheduledReportPdfUrl(hit.source, bodyText),
        hasAttachment,
        body,
      });
    } catch {
      return Response.json({ error: "Failed to load report" }, { status: 500 });
    }
  }

  // List persisted reports (issue #309). Queries mas_reports (populated by #278, #308).
  // Supports ?q=search query and ?source=screener|options_scanner|iv_collection
  if ((path.endsWith("/reports") || path === "/reports" || path === "/api/reports") && request.method === "GET") {
    try {
      const { searchScheduledReports, listScheduledReports, ensureScheduledReportsTable, scheduledReportPdfUrl } = await import("../../../services/scheduledReports");
      const query = url.searchParams.get("q") || "";
      const sourceFilter = url.searchParams.get("source") || undefined;
      const limit = Math.max(1, Math.min(parseInt(url.searchParams.get("limit") || "50", 10), 100));
      // #584 EP-003: tenant scoping from the caller's login. No header →
      // undefined → legacy unfiltered behavior (identity strings are not
      // yet unified; see scheduledReports.ts).
      const headerLogin = request.headers.get("x-user-login");
      const userLogin = headerLogin && headerLogin.trim() ? headerLogin : undefined;

      let reports: any[];
      if (query.trim()) {
        // Search with query (user-scoped)
        reports = await searchScheduledReports(deps.env ?? {}, query, limit, { userLogin });
      } else {
        // List all (user-scoped), newest first
        // Note: agent_reports has no report_url column (see #307 R2 discussion).
        // The PDF URL is constructed from the runId via /api/screener/report.pdf
        reports = await listScheduledReports(deps.env ?? {}, { userLogin, sourceFilter, limit });
      }

      // Apply source filter to search results (search doesn't support it natively)
      if (sourceFilter && query.trim()) {
        reports = reports.filter((r: any) => r.source === sourceFilter);
      }

      // #638: surface the generated PDF's download URL when the stored
      // canonical body carries one. The PDF itself stays in
      // ScreenerAgent storage behind the report.pdf endpoints
      // (#269/#361); mas_reports has no URL column (#307).
      return Response.json({
        count: reports.length,
        reports: reports.map((r: any) => ({
          id: r.id,
          runId: r.runId,
          title: r.title,
          source: r.source,
          summary: r.summary,
          createdAt: r.createdAt,
          reportUrl: scheduledReportPdfUrl(r.source, r.body),
        })),
        timestamp: new Date().toISOString(),
      });
    } catch (err: any) {
      return Response.json({ error: err.message || "Failed to list reports", reports: [] }, { status: 500 });
    }
  }

  // Issue #2863: report replay from persisted data only.
  // POST /api/reports/replay { reportId?, runId?, symbol? }.
  // A replay is NOT a run: it reads one canonical row (plus
  // its R2 body) and returns the persisted report with replay
  // provenance — zero live re-fetch, no re-charge (the handler
  // never touches any payment/monetization path, starts no
  // workflow, and writes no new canonical report). Loud
  // failures only: unknown/missing row -> 404, unavailable
  // body -> 500, unreplayable body -> 422. Never a fabricated
  // report. Lookup keys, in order: reportId (exact canonical
  // row id, owner-scoped), runId (stored run_id, owner-scoped
  // — the key RunDetailView knows: screener:<timestamp>),
  // symbol (newest stored research report for that symbol,
  // the key the Research Report subtab knows).
  if (path.endsWith("/reports/replay") && request.method === "POST") {
    const login = request.headers.get("x-user-login") || "";
    if (!login) return unauthenticatedResponse();
    const userLogin = login.trim();
    const body = (await request.json().catch(() => ({}))) as {
      reportId?: unknown;
      runId?: unknown;
      generationId?: unknown;
      symbol?: unknown;
    };
    const reportId = typeof body.reportId === "string" ? body.reportId.trim() : "";
    const runId =
      typeof body.runId === "string"
        ? body.runId.trim()
        : typeof body.generationId === "string"
          ? body.generationId.trim()
          : "";
    const symbol = typeof body.symbol === "string" ? body.symbol.trim() : "";
    if (!reportId && !runId && !symbol) {
      return Response.json(
        { error: "Replay requires reportId, runId, or symbol." },
        { status: 400 },
      );
    }
    try {
      const {
        getScheduledReportById,
        getScheduledReportByRunId,
        listScheduledReports,
        resolveCanonicalReportBody,
      } = await import("../../../services/scheduledReports");
      const { buildReplayFromRecord } = await import("../../../workflows/reportReplay");
      let hit: ScheduledReportHit | null = null;
      if (reportId) {
        hit = await getScheduledReportById(deps.env ?? {}, reportId, { userLogin });
      } else if (runId) {
        hit = await getScheduledReportByRunId(deps.env ?? {}, runId, { userLogin });
      } else {
        // Newest stored research report for the symbol: resolve
        // bodies newest-first until one names the symbol.
        const rows = await listScheduledReports(deps.env ?? {}, {
          userLogin,
          sourceFilter: "research_report",
          limit: 100,
        });
        for (const row of rows) {
          const rowBody = await resolveCanonicalReportBody(deps.env ?? {}, row);
          if (!rowBody) continue;
          try {
            const parsed = JSON.parse(rowBody) as { symbol?: unknown };
            if (typeof parsed.symbol === "string" && parsed.symbol.toLowerCase() === symbol.toLowerCase()) {
              hit = row;
              break;
            }
          } catch {
            continue;
          }
        }
      }
      if (!hit) {
        return Response.json(
          { error: "Report not found or not owned by the caller." },
          { status: 404 },
        );
      }
      const bodyJson = await resolveCanonicalReportBody(deps.env ?? {}, hit);
      if (!bodyJson) {
        return Response.json(
          { error: "Persisted report body is unavailable." },
          { status: 500 },
        );
      }
      let parsedBody: unknown;
      try {
        parsedBody = JSON.parse(bodyJson);
      } catch {
        return Response.json(
          { error: "Persisted report body is not valid JSON." },
          { status: 500 },
        );
      }
      let replay: unknown;
      try {
        replay = buildReplayFromRecord({
          id: hit.id,
          runId: hit.runId,
          source: hit.source,
          body: parsedBody,
          userLogin,
        });
      } catch (replayErr) {
        const message = replayErr instanceof Error ? replayErr.message : String(replayErr);
        const status = message.startsWith("not replayable") ? 422 : 500;
        return Response.json({ error: message }, { status });
      }
      deps.audit("report.replayed", "orchestrator", {
        reportId: hit.id,
        runId: hit.runId,
        userLogin,
        partial: (replay as { partial?: boolean }).partial ?? false,
      });
      return Response.json({ replay });
    } catch (err) {
      return Response.json(
        { error: err instanceof Error ? err.message : "Failed to replay report." },
        { status: 500 },
      );
    }
  }

  // Issue #649: semantic search over reports (Vectorize).
  // Reachability (#2120 slice 0): the /api/reports/<id> detail branch
  // above explicitly skips id "semantic-search", so this branch runs
  // for the panel's semantic-search path. env arrives via
  // ReportsRouteDeps from the orchestrator mount; the {} fallback
  // keeps lexical-only when the bindings are absent.
  if (path.endsWith("/reports/semantic-search") && request.method === "GET") {
    try {
      const { semanticSearchReports, mergeSearchHits } = await import("../../../services/reportSemanticIndex");
      const { searchScheduledReports } = await import("../../../services/scheduledReports");
      const query = url.searchParams.get("q") || "";
      if (!query.trim()) {
        return Response.json({ hits: [], semantic: false });
      }
      const env = deps.env || {};
      const semantic = await semanticSearchReports(env, query, 8);
      // Merge with lexical for the hybrid ranking.
      const lexical = (await searchScheduledReports(deps.env ?? {}, query, 20)).map((r: any) => String(r.id));
      const merged = mergeSearchHits(lexical, semantic);
      return Response.json({
        hits: merged,
        semantic: semantic.length > 0,
        timestamp: new Date().toISOString(),
      });
    } catch (err: any) {
      return Response.json({ error: err.message || "Semantic search failed", hits: [] }, { status: 500 });
    }
  }

  return null;
}

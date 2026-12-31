/**
 * @deprecated Legacy schedules/runs v2 routes superseded by SupraTik api_tik_* gateway
 * (src/supra/supratik/gateway/operations.ts). Archived path-mirrored per #7865;
 * zero live callers after jobsApi/panel caller migration. Never delete.
 */
/**
 * Unified OpenAPIHono Schedules, Jobs & Runs routes
 * (Domain #2 of docs/architecture/application/api-domains.md; #7347 / #7352 Wave 3B).
 *
 * #7388 slice 6: every route carries a strict per-field z.object
 * request/response schema (src/api/v2/domainSchemas.ts). POST/PUT
 * bodies are `.partial()` at the route site: every handler family
 * here session-gates (401) before reading the body and enforces
 * presence with its own statuses/messages, so the route layer must
 * not pre-empt it with a validator 400 — and nested objects in those
 * bodies are presence-free too (the slice-5 transaction-snap lesson).
 * Routes with no requestBody are routes whose handler reads no body
 * (slice-3 versionApprove precedent).
 *
 * Verified corrections in this slice (handler-served + UI-called,
 * spec did not declare them): GET /api/schedule/builtin-goals, GET
 * /api/schedule/goals/approvals, POST
 * /api/schedule/goals/approvals/{id}/approve|reject, POST
 * /api/schedule/goals/{id}/enabled, POST
 * /api/schedule/goals/{id}/trigger, DELETE /api/schedule/goals/{id},
 * GET /api/schedules/callbacks, POST
 * /api/schedules/approvals/{id}/reject.
 */
import { OpenAPIHono, z } from "@hono/zod-openapi";
import { handleCopilotSchedulesWorkerRoutes } from "../../../server/routes/copilotSchedulesWorkerApi";
import { handleOpsAuditWorkerRoutes } from "../../../server/routes/opsAuditWorkerApi";
import { handlePrivacyChainsRoutes } from "../../../server/routes/privacy";
import {
  handleTradingOmniRoutes,
  handleTradingScheduleRoutes,
} from "../../../server/routes/trading";
import type { Env } from "../../../types";
import {
  AsyncJobIdParamsSchema,
  AsyncJobsListQuerySchema,
  AsyncJobsListResponseSchema,
  AsyncJobSummarySchema,
  BulkScheduleBodySchema,
  BulkScheduleResponseSchema,
  ChainIdQuerySchema,
  ChainStatusResponseSchema,
  JobHistoryResponseSchema,
  MergedLedgerRunsQuerySchema,
  MergedLedgerRunsResponseSchema,
  MeshTraceResponseSchema,
  ReconcileReportSchema,
  RetentionPurgeReportSchema,
  ScheduleApprovalDecisionResponseSchema,
  ScheduleApprovalsResponseSchema,
  ScheduleBuiltinGoalsResponseSchema,
  ScheduleCallbacksResponseSchema,
  ScheduleCancelAllBodySchema,
  ScheduleCancelAllResponseSchema,
  ScheduleCancelBodySchema,
  ScheduleCancelQuerySchema,
  ScheduleCancelResponseSchema,
  ScheduleControlsPatchBodySchema,
  ScheduleControlsResponseSchema,
  ScheduleCreateBodySchema,
  ScheduleCreateResponseSchema,
  ScheduleFlagsBodySchema,
  ScheduleFlagsResponseSchema,
  GoalApprovalDecisionResponseSchema,
  ScheduleGoalCreateBodySchema,
  ScheduleGoalCreateResponseSchema,
  ScheduleGoalEnabledBodySchema,
  ScheduleGoalsListResponseSchema,
  ScheduleGoalTriggerResponseSchema,
  ScheduleIdParamsSchema,
  ScheduleListItemSchema,
  ScheduleOperationsResponseSchema,
  SchedulePauseResponseSchema,
  ScheduleResumeResponseSchema,
  SchedulesListQuerySchema,
  SchedulesListResponseSchema,
  ScheduleSystemsResponseSchema,
  ScheduleTicksQuerySchema,
  ScheduleTicksResponseSchema,
  ScheduleTriggerDiscoveryBodySchema,
  ScheduleTriggerDiscoveryResponseSchema,
  ScheduleTriggerResponseSchema,
  ScheduleUpdateBodySchema,
  ScheduleUpdateResponseSchema,
  ScheduleWorkflowStageBodySchema,
  ScheduleWorkflowStageResponseSchema,
  TracesQuerySchema,
  WorkflowRunsListResponseSchema,
  WorkflowRunsQuerySchema,
  GoalApprovalsResponseSchema,
  OkStatusResponseSchema,
  ScheduleWebhookFollowupResponseSchema,
} from "../domainSchemas";
import {
  createDomainOpenApiApp,
  dispatchOpenApiDomainApp,
  registerBridgedDomainRoute,
  type DomainHandlerFn,
  type DomainHonoEnv,
} from "./domainBridge";
import { registerWorkflowRunGatewayRoutes } from "./workflowRunGatewayRoutes";

const TAG = "Schedules, jobs & runs";

import { createIngressThrottle } from "../../ingress";
import { scheduleWebhookFollowupBodySchema } from "../../ingressSchemas";
import { handleScheduleWebhookRoutes } from "@supra/pub/edge";
const wrapScheduleWebhook: DomainHandlerFn = (req, env, url, path) =>
  handleScheduleWebhookRoutes(req, env, url, path, createIngressThrottle(req));
const wrapSchedulesHandler: DomainHandlerFn = async (req, env, url, path) => {
  const res = await handleCopilotSchedulesWorkerRoutes(req, env, url, path);
  if (res) return res;
  return handleTradingOmniRoutes(req, env, url, path);
};

export function registerSchedulesRunsRoutes(app: OpenAPIHono<DomainHonoEnv>): void {
  const routes: Array<{
    method: "get" | "post" | "put" | "delete";
    path: string;
    summary: string;
    handler: DomainHandlerFn;
    requestParams?: z.ZodTypeAny;
    requestQuery?: z.ZodTypeAny;
    requestBody?: z.ZodTypeAny;
    responseSchema: z.ZodTypeAny;
  }> = [
    {
      method: "get",
      path: "/api/schedule/goals",
      summary: "List scheduled goals",
      handler: (req, env, url, path) => handleTradingScheduleRoutes(req, env, url, path),
      responseSchema: ScheduleGoalsListResponseSchema,
    },
    {
      method: "post",
      path: "/api/schedule/goals",
      summary: "Create or update a scheduled goal",
      handler: (req, env, url, path) => handleTradingScheduleRoutes(req, env, url, path),
      requestBody: ScheduleGoalCreateBodySchema.partial(),
      responseSchema: ScheduleGoalCreateResponseSchema,
    },
    {
      method: "get",
      path: "/api/schedule/builtin-goals",
      summary: "List built-in scheduled goals minus owner-removed ones",
      handler: (req, env, url, path) => handleTradingScheduleRoutes(req, env, url, path),
      responseSchema: ScheduleBuiltinGoalsResponseSchema,
    },
    {
      method: "get",
      path: "/api/schedule/operations",
      summary: "List schedule operations catalog",
      handler: (req, env, url, path) => handleTradingScheduleRoutes(req, env, url, path),
      responseSchema: ScheduleOperationsResponseSchema,
    },
    {
      method: "get",
      path: "/api/schedule/ticks",
      summary: "List recent schedule tick provenance",
      handler: (req, env, url, path) => handleTradingScheduleRoutes(req, env, url, path),
      requestQuery: ScheduleTicksQuerySchema,
      responseSchema: ScheduleTicksResponseSchema,
    },
    {
      method: "get",
      path: "/api/schedule/runs",
      summary: "List merged schedule and SupraFlo job runs",
      handler: (req, env, url, path) => handleTradingScheduleRoutes(req, env, url, path),
      requestQuery: MergedLedgerRunsQuerySchema,
      responseSchema: MergedLedgerRunsResponseSchema,
    },
    {
      method: "get",
      path: "/api/schedule/systems",
      summary: "Inventory of schedule and trigger subsystems",
      handler: (req, env, url, path) => handleTradingScheduleRoutes(req, env, url, path),
      responseSchema: ScheduleSystemsResponseSchema,
    },
    {
      method: "get",
      path: "/api/schedule/goals/approvals",
      summary: "List pending goal approvals",
      handler: (req, env, url, path) => handleTradingScheduleRoutes(req, env, url, path),
      responseSchema: GoalApprovalsResponseSchema,
    },
    {
      method: "post",
      path: "/api/schedule/goals/approvals/{id}/approve",
      summary: "Approve a pending goal schedule",
      handler: (req, env, url, path) => handleTradingScheduleRoutes(req, env, url, path),
      requestParams: ScheduleIdParamsSchema,
      responseSchema: GoalApprovalDecisionResponseSchema,
    },
    {
      method: "post",
      path: "/api/schedule/goals/approvals/{id}/reject",
      summary: "Reject a pending goal schedule",
      handler: (req, env, url, path) => handleTradingScheduleRoutes(req, env, url, path),
      requestParams: ScheduleIdParamsSchema,
      responseSchema: GoalApprovalDecisionResponseSchema,
    },
    {
      method: "post",
      path: "/api/schedule/goals/{id}/enabled",
      summary: "Enable or disable a scheduled goal",
      handler: (req, env, url, path) => handleTradingScheduleRoutes(req, env, url, path),
      requestParams: ScheduleIdParamsSchema,
      requestBody: ScheduleGoalEnabledBodySchema.partial(),
      responseSchema: OkStatusResponseSchema,
    },
    {
      method: "post",
      path: "/api/schedule/goals/{id}/trigger",
      summary: "Trigger a scheduled goal now",
      handler: (req, env, url, path) => handleTradingScheduleRoutes(req, env, url, path),
      requestParams: ScheduleIdParamsSchema,
      responseSchema: ScheduleGoalTriggerResponseSchema,
    },
    {
      method: "delete",
      path: "/api/schedule/goals/{id}",
      summary: "Delete a scheduled goal",
      handler: (req, env, url, path) => handleTradingScheduleRoutes(req, env, url, path),
      requestParams: ScheduleIdParamsSchema,
      responseSchema: OkStatusResponseSchema,
    },
    {
      method: "get",
      path: "/api/schedules",
      summary: "List unified schedules",
      handler: wrapSchedulesHandler,
      requestQuery: SchedulesListQuerySchema,
      responseSchema: SchedulesListResponseSchema,
    },
    {
      method: "post",
      path: "/api/schedules/create",
      summary: "Create a schedule",
      handler: wrapSchedulesHandler,
      requestBody: ScheduleCreateBodySchema.partial(),
      responseSchema: ScheduleCreateResponseSchema,
    },
    {
      method: "post",
      path: "/api/schedules/cancel",
      summary: "Cancel a schedule",
      handler: wrapSchedulesHandler,
      requestQuery: ScheduleCancelQuerySchema,
      requestBody: ScheduleCancelBodySchema.partial(),
      responseSchema: ScheduleCancelResponseSchema,
    },
    {
      method: "post",
      path: "/api/schedules/cancel-all",
      summary: "Cancel all active schedules",
      handler: wrapSchedulesHandler,
      requestBody: ScheduleCancelAllBodySchema.partial(),
      responseSchema: ScheduleCancelAllResponseSchema,
    },
    {
      method: "post",
      path: "/api/schedules/pause",
      summary: "Bulk pause schedules",
      handler: wrapSchedulesHandler,
      requestBody: BulkScheduleBodySchema.partial(),
      responseSchema: BulkScheduleResponseSchema,
    },
    {
      method: "post",
      path: "/api/schedules/resume",
      summary: "Bulk resume schedules",
      handler: wrapSchedulesHandler,
      requestBody: BulkScheduleBodySchema.partial(),
      responseSchema: BulkScheduleResponseSchema,
    },
    {
      method: "post",
      path: "/api/schedules/trigger",
      summary: "Bulk trigger schedules",
      handler: wrapSchedulesHandler,
      requestBody: BulkScheduleBodySchema.partial(),
      responseSchema: BulkScheduleResponseSchema,
    },
    {
      method: "post",
      path: "/api/schedules/trigger-discovery",
      summary: "Trigger options discovery schedule",
      handler: wrapSchedulesHandler,
      requestBody: ScheduleTriggerDiscoveryBodySchema.partial(),
      responseSchema: ScheduleTriggerDiscoveryResponseSchema,
    },
    {
      method: "post",
      path: "/api/schedules/workflow-stages",
      summary: "Create stage-chain schedule",
      handler: wrapSchedulesHandler,
      requestBody: ScheduleWorkflowStageBodySchema.partial(),
      responseSchema: ScheduleWorkflowStageResponseSchema,
    },
    {
      method: "get",
      path: "/api/schedules/approvals",
      summary: "List schedule approvals",
      handler: wrapSchedulesHandler,
      responseSchema: ScheduleApprovalsResponseSchema,
    },
    {
      method: "post",
      path: "/api/schedules/approvals/{id}/approve",
      summary: "Approve a pending schedule",
      handler: wrapSchedulesHandler,
      requestParams: ScheduleIdParamsSchema,
      responseSchema: ScheduleApprovalDecisionResponseSchema,
    },
    {
      method: "post",
      path: "/api/schedules/approvals/{id}/reject",
      summary: "Reject a pending schedule",
      handler: wrapSchedulesHandler,
      requestParams: ScheduleIdParamsSchema,
      responseSchema: ScheduleApprovalDecisionResponseSchema,
    },
    {
      method: "get",
      path: "/api/schedules/flags",
      summary: "Read schedule runtime flags",
      handler: wrapSchedulesHandler,
      responseSchema: ScheduleFlagsResponseSchema,
    },
    {
      method: "post",
      path: "/api/schedules/flags",
      summary: "Update schedule runtime flags",
      handler: wrapSchedulesHandler,
      requestBody: ScheduleFlagsBodySchema.partial(),
      responseSchema: ScheduleFlagsResponseSchema,
    },
    {
      method: "get",
      path: "/api/schedules/controls",
      summary: "Read schedule controls",
      handler: wrapSchedulesHandler,
      responseSchema: ScheduleControlsResponseSchema,
    },
    {
      method: "post",
      path: "/api/schedules/controls",
      summary: "Update schedule controls",
      handler: wrapSchedulesHandler,
      requestBody: ScheduleControlsPatchBodySchema.partial(),
      responseSchema: ScheduleControlsResponseSchema,
    },
    {
      method: "get",
      path: "/api/schedules/callbacks",
      summary: "List creatable schedule callbacks",
      handler: wrapSchedulesHandler,
      responseSchema: ScheduleCallbacksResponseSchema,
    },
    {
      method: "get",
      path: "/api/schedules/{id}",
      summary: "Get schedule by ID",
      handler: wrapSchedulesHandler,
      requestParams: ScheduleIdParamsSchema,
      responseSchema: ScheduleListItemSchema,
    },
    {
      method: "put",
      path: "/api/schedules/{id}",
      summary: "Update schedule by ID",
      handler: wrapSchedulesHandler,
      requestParams: ScheduleIdParamsSchema,
      requestBody: ScheduleUpdateBodySchema.partial(),
      responseSchema: ScheduleUpdateResponseSchema,
    },
    {
      method: "delete",
      path: "/api/schedules/{id}",
      summary: "Delete schedule by ID",
      handler: wrapSchedulesHandler,
      requestParams: ScheduleIdParamsSchema,
      responseSchema: ScheduleCancelResponseSchema,
    },
    {
      method: "post",
      path: "/api/schedules/{id}/pause",
      summary: "Pause schedule by ID",
      handler: wrapSchedulesHandler,
      requestParams: ScheduleIdParamsSchema,
      responseSchema: SchedulePauseResponseSchema,
    },
    {
      method: "post",
      path: "/api/schedules/{id}/resume",
      summary: "Resume schedule by ID",
      handler: wrapSchedulesHandler,
      requestParams: ScheduleIdParamsSchema,
      responseSchema: ScheduleResumeResponseSchema,
    },
    {
      method: "post",
      path: "/api/schedules/{id}/trigger",
      summary: "Trigger schedule by ID",
      handler: wrapSchedulesHandler,
      requestParams: ScheduleIdParamsSchema,
      responseSchema: ScheduleTriggerResponseSchema,
    },
    {
      method: "get",
      path: "/api/jobs",
      summary: "List async jobs from SupraFlo and D1 ledger",
      handler: (req, env, url, path) => handlePrivacyChainsRoutes(req, env, url, path),
      requestQuery: AsyncJobsListQuerySchema,
      responseSchema: AsyncJobsListResponseSchema,
    },
    {
      method: "get",
      path: "/api/jobs/history",
      summary: "Read job history by chain",
      handler: (req, env, url, path) => handlePrivacyChainsRoutes(req, env, url, path),
      requestQuery: ChainIdQuerySchema,
      responseSchema: JobHistoryResponseSchema,
    },
    {
      method: "post",
      path: "/api/jobs/reconcile",
      summary: "Reconcile stale async job rows",
      handler: (req, env, url, path) => handlePrivacyChainsRoutes(req, env, url, path),
      responseSchema: ReconcileReportSchema,
    },
    {
      method: "get",
      path: "/api/jobs/{jobId}",
      summary: "Get async job or SupraFlo run status by ID",
      handler: (req, env, url, path) => handlePrivacyChainsRoutes(req, env, url, path),
      requestParams: AsyncJobIdParamsSchema,
      responseSchema: AsyncJobSummarySchema,
    },
    {
      method: "get",
      path: "/api/chains/status",
      summary: "Get chain run status",
      handler: (req, env, url, path) => handlePrivacyChainsRoutes(req, env, url, path),
      requestQuery: ChainIdQuerySchema,
      responseSchema: ChainStatusResponseSchema,
    },
    {
      method: "post",
      path: "/api/chains/reconcile",
      summary: "Reconcile chain status",
      handler: (req, env, url, path) => handlePrivacyChainsRoutes(req, env, url, path),
      responseSchema: ReconcileReportSchema,
    },
    {
      method: "get",
      path: "/api/traces",
      summary: "Read execution trace ledger",
      handler: (req, env, url, path) => handlePrivacyChainsRoutes(req, env, url, path),
      requestQuery: TracesQuerySchema,
      responseSchema: MeshTraceResponseSchema,
    },
    {
      method: "post",
      path: "/api/retention/purge",
      summary: "Trigger retention purge sweep",
      handler: (req, env, url, path) => handlePrivacyChainsRoutes(req, env, url, path),
      responseSchema: RetentionPurgeReportSchema,
    },
    {
      method: "get",
      path: "/api/workflow-runs",
      summary: "List SupraFlo workflow run ledgers",
      handler: (req, env, url, path) => handleOpsAuditWorkerRoutes(req, env, url, path),
      requestQuery: WorkflowRunsQuerySchema,
      responseSchema: WorkflowRunsListResponseSchema,
    },
    // #7706: HMAC webhook gateway registered with its own wrap (the
    // schedules wrap would session-auth the signed caller).
    { method: "post", path: "/api/schedules/webhook/followup", summary: "Mint a schedule follow-up from a signed webhook", handler: wrapScheduleWebhook, requestBody: scheduleWebhookFollowupBodySchema.partial(), responseSchema: ScheduleWebhookFollowupResponseSchema },
  ];

  for (const r of routes) {
    registerBridgedDomainRoute(app, { ...r, tag: TAG, responseSchema: r.responseSchema });
  }
  // #7523 — the Workflows run gateway: catalogue + run, strict, over
  // the one dispatch gateway (workflowRunGatewayRoutes.ts).
  registerWorkflowRunGatewayRoutes(app);
}

const schedulesRunsApp = createDomainOpenApiApp();
registerSchedulesRunsRoutes(schedulesRunsApp);

export async function handleUnifiedSchedulesRunsRoutes(
  request: Request,
  env: Env,
  _url: URL,
  _path: string,
  ctx?: ExecutionContext,
): Promise<Response | null> {
  return dispatchOpenApiDomainApp(schedulesRunsApp, request, env, ctx);
}

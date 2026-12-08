/**
 * Unified OpenAPIHono Schedules, Jobs & Runs routes
 * (Domain #2 of docs/architecture/application/api-domains.md; #7347 / #7352 Wave 3B).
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
  AsyncJobsListResponseSchema,
  AsyncJobSummarySchema,
  ChainStatusResponseSchema,
  GenericDomainRecordSchema,
  GenericDomainRequestSchema,
  ScheduleMutationBodySchema,
  SchedulesListResponseSchema,
} from "../domainSchemas";
import {
  createDomainOpenApiApp,
  dispatchOpenApiDomainApp,
  registerBridgedDomainRoute,
  type DomainHandlerFn,
  type DomainHonoEnv,
} from "./domainBridge";

const TAG = "Schedules, jobs & runs";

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
    requestBody?: z.ZodTypeAny;
    responseSchema?: z.ZodTypeAny;
  }> = [
    {
      method: "get",
      path: "/api/schedule/goals",
      summary: "List scheduled goals",
      handler: (req, env, url, path) => handleTradingScheduleRoutes(req, env, url, path),
      responseSchema: SchedulesListResponseSchema,
    },
    {
      method: "post",
      path: "/api/schedule/goals",
      summary: "Create or update a scheduled goal",
      handler: (req, env, url, path) => handleTradingScheduleRoutes(req, env, url, path),
      requestBody: ScheduleMutationBodySchema,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "get",
      path: "/api/schedule/operations",
      summary: "List schedule operations catalog",
      handler: (req, env, url, path) => handleTradingScheduleRoutes(req, env, url, path),
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "get",
      path: "/api/schedule/ticks",
      summary: "List recent schedule tick provenance",
      handler: (req, env, url, path) => handleTradingScheduleRoutes(req, env, url, path),
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "get",
      path: "/api/schedule/runs",
      summary: "List merged schedule and SupraFlo job runs",
      handler: (req, env, url, path) => handleTradingScheduleRoutes(req, env, url, path),
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "get",
      path: "/api/schedule/systems",
      summary: "Inventory of schedule and trigger subsystems",
      handler: (req, env, url, path) => handleTradingScheduleRoutes(req, env, url, path),
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "get",
      path: "/api/schedules",
      summary: "List unified schedules",
      handler: wrapSchedulesHandler,
      responseSchema: SchedulesListResponseSchema,
    },
    {
      method: "post",
      path: "/api/schedules/create",
      summary: "Create a schedule",
      handler: wrapSchedulesHandler,
      requestBody: ScheduleMutationBodySchema,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "post",
      path: "/api/schedules/cancel",
      summary: "Cancel a schedule",
      handler: wrapSchedulesHandler,
      requestBody: ScheduleMutationBodySchema,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "post",
      path: "/api/schedules/cancel-all",
      summary: "Cancel all active schedules",
      handler: wrapSchedulesHandler,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "post",
      path: "/api/schedules/pause",
      summary: "Bulk pause schedules",
      handler: wrapSchedulesHandler,
      requestBody: GenericDomainRequestSchema,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "post",
      path: "/api/schedules/resume",
      summary: "Bulk resume schedules",
      handler: wrapSchedulesHandler,
      requestBody: GenericDomainRequestSchema,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "post",
      path: "/api/schedules/trigger",
      summary: "Bulk trigger schedules",
      handler: wrapSchedulesHandler,
      requestBody: GenericDomainRequestSchema,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "post",
      path: "/api/schedules/trigger-discovery",
      summary: "Trigger options discovery schedule",
      handler: wrapSchedulesHandler,
      requestBody: GenericDomainRequestSchema,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "post",
      path: "/api/schedules/workflow-stages",
      summary: "Create stage-chain schedule",
      handler: wrapSchedulesHandler,
      requestBody: GenericDomainRequestSchema,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "get",
      path: "/api/schedules/approvals",
      summary: "List schedule approvals",
      handler: wrapSchedulesHandler,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "post",
      path: "/api/schedules/approvals/{id}/approve",
      summary: "Approve a pending schedule",
      handler: wrapSchedulesHandler,
      requestBody: GenericDomainRequestSchema,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "get",
      path: "/api/schedules/flags",
      summary: "Read schedule runtime flags",
      handler: wrapSchedulesHandler,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "post",
      path: "/api/schedules/flags",
      summary: "Update schedule runtime flags",
      handler: wrapSchedulesHandler,
      requestBody: GenericDomainRequestSchema,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "get",
      path: "/api/schedules/controls",
      summary: "Read schedule controls",
      handler: wrapSchedulesHandler,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "post",
      path: "/api/schedules/controls",
      summary: "Update schedule controls",
      handler: wrapSchedulesHandler,
      requestBody: GenericDomainRequestSchema,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "get",
      path: "/api/schedules/{id}",
      summary: "Get schedule by ID",
      handler: wrapSchedulesHandler,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "put",
      path: "/api/schedules/{id}",
      summary: "Update schedule by ID",
      handler: wrapSchedulesHandler,
      requestBody: ScheduleMutationBodySchema,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "delete",
      path: "/api/schedules/{id}",
      summary: "Delete schedule by ID",
      handler: wrapSchedulesHandler,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "post",
      path: "/api/schedules/{id}/pause",
      summary: "Pause schedule by ID",
      handler: wrapSchedulesHandler,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "post",
      path: "/api/schedules/{id}/resume",
      summary: "Resume schedule by ID",
      handler: wrapSchedulesHandler,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "post",
      path: "/api/schedules/{id}/trigger",
      summary: "Trigger schedule by ID",
      handler: wrapSchedulesHandler,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "get",
      path: "/api/jobs",
      summary: "List async jobs from SupraFlo and D1 ledger",
      handler: (req, env, url, path) => handlePrivacyChainsRoutes(req, env, url, path),
      responseSchema: AsyncJobsListResponseSchema,
    },
    {
      method: "get",
      path: "/api/jobs/history",
      summary: "Read job history by chain",
      handler: (req, env, url, path) => handlePrivacyChainsRoutes(req, env, url, path),
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "post",
      path: "/api/jobs/reconcile",
      summary: "Reconcile stale async job rows",
      handler: (req, env, url, path) => handlePrivacyChainsRoutes(req, env, url, path),
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "get",
      path: "/api/jobs/{jobId}",
      summary: "Get async job or SupraFlo run status by ID",
      handler: (req, env, url, path) => handlePrivacyChainsRoutes(req, env, url, path),
      responseSchema: AsyncJobSummarySchema,
    },
    {
      method: "get",
      path: "/api/chains/status",
      summary: "Get chain run status",
      handler: (req, env, url, path) => handlePrivacyChainsRoutes(req, env, url, path),
      responseSchema: ChainStatusResponseSchema,
    },
    {
      method: "post",
      path: "/api/chains/reconcile",
      summary: "Reconcile chain status",
      handler: (req, env, url, path) => handlePrivacyChainsRoutes(req, env, url, path),
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "get",
      path: "/api/traces",
      summary: "Read execution trace ledger",
      handler: (req, env, url, path) => handlePrivacyChainsRoutes(req, env, url, path),
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "post",
      path: "/api/retention/purge",
      summary: "Trigger retention purge sweep",
      handler: (req, env, url, path) => handlePrivacyChainsRoutes(req, env, url, path),
      requestBody: GenericDomainRequestSchema,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "get",
      path: "/api/workflow-runs",
      summary: "List SupraFlo workflow run ledgers",
      handler: (req, env, url, path) => handleOpsAuditWorkerRoutes(req, env, url, path),
      responseSchema: GenericDomainRecordSchema,
    },
  ];

  for (const r of routes) {
    registerBridgedDomainRoute(app, { ...r, tag: TAG, responseSchema: r.responseSchema ?? GenericDomainRecordSchema });
  }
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

/**
 * Unified OpenAPIHono Observability & Ops routes
 * (Domain #11 of docs/architecture/application/api-domains.md; #7347 / #7352 Wave 3B).
 */
import { OpenAPIHono, z } from "@hono/zod-openapi";
import { handleAuthIaaaRoutes } from "../../../server/routes/auth";
import { handleCoreHealthRoutes } from "../../../server/routes/core";
import { handleNavRoutes } from "../../../server/routes/nav";
import { handleOpsAuditWorkerRoutes } from "../../../server/routes/opsAuditWorkerApi";
import { handleOtelRoutes } from "../../../server/routes/otel";
import { handleOtelArchiveRoutes } from "../../../server/routes/otelArchive";
import { handleOtelConfigRoutes } from "../../../server/routes/otelConfig";
import { handleSloRoutes } from "../../../server/routes/otelSlo";
import {
  handlePlatformBrowserRoutes,
  handlePlatformTelemetryRoutes,
} from "../../../server/routes/platform";
import { handlePlatformAdminWorkerRoutes } from "../../../server/routes/platformAdminApi";
import { handlePrivacyChainsRoutes, handlePrivacyReportsRoutes } from "../../../server/routes/privacy";
import type { Env } from "../../../types";
import {
  GenericDomainRecordSchema,
  GenericDomainRequestSchema,
  ROUTE_SCHEMAS,
} from "../domainSchemas";
import {
  createDomainOpenApiApp,
  dispatchOpenApiDomainApp,
  registerBridgedDomainRoute,
  type DomainHandlerFn,
  type DomainHonoEnv,
} from "./domainBridge";

const TAG = "Observability & ops";

const wrapTelemetry: DomainHandlerFn = (req, env, url, path) =>
  handlePlatformTelemetryRoutes(req, env, url, path);

const wrapOpsAudit: DomainHandlerFn = (req, env, url, path) =>
  handleOpsAuditWorkerRoutes(req, env, url, path);

const wrapPlatformAdmin: DomainHandlerFn = (req, env, url, path, waiter) =>
  handlePlatformAdminWorkerRoutes(req, env, url, path, waiter);

export function registerOpsRoutes(app: OpenAPIHono<DomainHonoEnv>): void {
  const routes: Array<{
    method: "get" | "post" | "delete";
    path: string;
    summary: string;
    handler: DomainHandlerFn;
    requestBody?: z.ZodTypeAny;
    responseSchema?: z.ZodTypeAny;
  }> = [
    {
      method: "get",
      path: "/health",
      summary: "Service health probe",
      handler: (req, env, url, path) => handleCoreHealthRoutes(req, env, url, path),
      responseSchema: ROUTE_SCHEMAS.HealthResponse as unknown as z.ZodTypeAny,
    },
    {
      method: "get",
      path: "/api/health",
      summary: "API health probe alias",
      handler: (req, env, url, path) => handleCoreHealthRoutes(req, env, url, path),
      responseSchema: ROUTE_SCHEMAS.HealthResponse as unknown as z.ZodTypeAny,
    },
    {
      method: "get",
      path: "/api/platform/nav-availability",
      summary: "Compute role & feature navigation availability",
      handler: (req, env, url, path) => handleNavRoutes(req, env, url, path),
    },
    { method: "get", path: "/api/telemetry/summary", summary: "Read telemetry & calibration summary", handler: wrapTelemetry },
    { method: "get", path: "/api/telemetry/decisions", summary: "List calibration decisions", handler: wrapTelemetry },
    { method: "post", path: "/api/telemetry/reconcile", summary: "Reconcile track-record telemetry", handler: wrapTelemetry, requestBody: GenericDomainRequestSchema },
    { method: "post", path: "/api/telemetry/decisions/{id}/decide", summary: "Decide a calibration recommendation", handler: wrapTelemetry, requestBody: GenericDomainRequestSchema },
    { method: "get", path: "/api/otel/v1/archive", summary: "List archived OTel R2 batches", handler: (req, env, url, path) => handleOtelArchiveRoutes(req, env, url, path) },
    { method: "get", path: "/api/otel/v1/archive/object", summary: "Read an archived OTel R2 batch", handler: (req, env, url, path) => handleOtelArchiveRoutes(req, env, url, path) },
    { method: "post", path: "/api/otel/v1/logs", summary: "Ingest OTLP JSON logs", handler: (req, env, url, path) => handleOtelRoutes(req, env, url, path), requestBody: GenericDomainRequestSchema },
    { method: "get", path: "/api/otel/v1/config", summary: "Read OTel runtime configuration", handler: (req, env, url, path) => handleOtelConfigRoutes(req, env, url, path) },
    { method: "post", path: "/api/otel/v1/config", summary: "Update OTel runtime configuration", handler: (req, env, url, path) => handleOtelConfigRoutes(req, env, url, path), requestBody: GenericDomainRequestSchema },
    { method: "get", path: "/api/otel/v1/slo", summary: "Evaluate platform API SLOs", handler: (req, env, url, path) => handleSloRoutes(req, env, url, path) },
    { method: "get", path: "/api/audit/history", summary: "Read D1 security & ops audit history", handler: (req, env, url, path) => handlePrivacyReportsRoutes(req, env, url, path) },
    { method: "post", path: "/api/ids/resolve", summary: "Resolve canonical SupraHub entity ID", handler: wrapOpsAudit, requestBody: GenericDomainRequestSchema },
    { method: "get", path: "/api/schema/tables", summary: "Inspect allow-listed SQLite tables", handler: wrapOpsAudit },
    { method: "post", path: "/api/schema/query", summary: "Query allow-listed SQLite tables", handler: wrapOpsAudit, requestBody: GenericDomainRequestSchema },
    { method: "get", path: "/api/admin/tenants", summary: "List tenants for queue/ops admin", handler: wrapPlatformAdmin },
    { method: "post", path: "/api/maintenance/kv-wipe", summary: "Controlled maintenance KV wipe", handler: wrapPlatformAdmin, requestBody: GenericDomainRequestSchema },
    { method: "post", path: "/api/ops/usage-events-reconcile", summary: "Reconcile usage metering ledger events", handler: (req, env, url, path) => handlePrivacyChainsRoutes(req, env, url, path), requestBody: GenericDomainRequestSchema },
    { method: "post", path: "/api/browser/snapshot", summary: "Capture rendered URL snapshot", handler: (req, env, url, path) => handlePlatformBrowserRoutes(req, env, url, path), requestBody: GenericDomainRequestSchema },
    { method: "post", path: "/browser/snapshot", summary: "Capture rendered URL snapshot (bare alias)", handler: (req, env, url, path) => handlePlatformBrowserRoutes(req, env, url, path), requestBody: GenericDomainRequestSchema },
    { method: "post", path: "/api/browser/transaction-snap", summary: "Capture and deliver browser transaction snapshot", handler: (req, env, url, path) => handlePlatformBrowserRoutes(req, env, url, path), requestBody: GenericDomainRequestSchema },
    { method: "post", path: "/browser/transaction-snap", summary: "Capture browser transaction snapshot (bare alias)", handler: (req, env, url, path) => handlePlatformBrowserRoutes(req, env, url, path), requestBody: GenericDomainRequestSchema },
    { method: "post", path: "/api/browser/snap/transaction", summary: "Capture browser transaction snapshot (canonical snap alias)", handler: (req, env, url, path) => handlePlatformBrowserRoutes(req, env, url, path), requestBody: GenericDomainRequestSchema },
    { method: "get", path: "/api/api-keys", summary: "List user API keys", handler: (req, env, url, path) => handleAuthIaaaRoutes(req, env, url, path) },
    { method: "post", path: "/api/api-keys", summary: "Mint a new per-user API key", handler: (req, env, url, path) => handleAuthIaaaRoutes(req, env, url, path), requestBody: GenericDomainRequestSchema },
  ];

  for (const r of routes) {
    registerBridgedDomainRoute(app, { ...r, tag: TAG, responseSchema: r.responseSchema ?? GenericDomainRecordSchema });
  }
}

const opsApp = createDomainOpenApiApp();
registerOpsRoutes(opsApp);

export async function handleUnifiedOpsRoutes(
  request: Request,
  env: Env,
  _url: URL,
  _path: string,
  ctx?: ExecutionContext,
): Promise<Response | null> {
  return dispatchOpenApiDomainApp(opsApp, request, env, ctx);
}

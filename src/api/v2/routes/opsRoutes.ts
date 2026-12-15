/**
 * Unified OpenAPIHono Observability & Ops routes
 * (Domain #11 of docs/architecture/application/api-domains.md; #7347 / #7352 Wave 3B).
 *
 * #7388 slice 5: every route carries strict per-field z.object request
 * and response schemas from src/api/v2/domainSchemas.ts (responses
 * strict + `.catchall(z.unknown())`), derived from the handlers.
 * Request bodies are `.partial()` at the route site (the slice-1
 * auth-first rule — schemas document field names/types, the handlers
 * enforce presence with their own statuses/messages).
 *
 * Verified corrections riding with this slice (handler-served
 * behavior, not the old declarations): POST /api/ids/resolve is
 * declared GET (the handler serves GET only, returning the id
 * resolution directly) and POST /api/telemetry/reconcile carries
 * no requestBody (its handler reads no body). The archive-object
 * download answers bytes, not JSON, so it stays on
 * PassthroughResponseSchema.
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
  AdminTenantsResponseSchema,
  ApiKeyMintBodySchema,
  ApiKeyMintResponseSchema,
  ApiKeysResponseSchema,
  AuditHistoryQuerySchema,
  AuditHistoryResponseSchema,
  BrowserSnapshotBodySchema,
  BrowserSnapshotResponseSchema,
  BrowserTransactionSnapBodySchema,
  BrowserTransactionSnapResponseSchema,
  IdsResolveQuerySchema,
  IdsResolveResponseSchema,
  KvWipeBodySchema,
  KvWipeResponseSchema,
  NavAvailabilityResponseSchema,
  OtelArchiveObjectQuerySchema,
  OtelArchiveQuerySchema,
  OtelArchiveResponseSchema,
  OtelConfigBodySchema,
  OtelConfigResponseSchema,
  OtelConfigWriteResponseSchema,
  OtelLogsBodySchema,
  OtelLogsResponseSchema,
  OtelSloQuerySchema,
  OtelSloResponseSchema,
  PassthroughResponseSchema,
  ROUTE_SCHEMAS,
  SchemaQueryBodySchema,
  SchemaQueryResponseSchema,
  SchemaTablesResponseSchema,
  TelemetryDecideBodySchema,
  TelemetryDecideResponseSchema,
  TelemetryDecisionIdParamsSchema,
  TelemetryDecisionsQuerySchema,
  TelemetryDecisionsResponseSchema,
  TelemetryReconcileResponseSchema,
  TelemetrySummaryResponseSchema,
  UsageEventsReconcileBodySchema,
  UsageEventsReconcileResponseSchema,
  ApiKeyIdParamsSchema, ManagedWebhookParamsSchema,
  ManagedWebhookResponseSchema, OkStatusResponseSchema,
} from "../domainSchemas";
import {
  createDomainOpenApiApp,
  dispatchOpenApiDomainApp,
  registerBridgedDomainRoute,
  type DomainHandlerFn,
  type DomainHonoEnv,
} from "./domainBridge";

const TAG = "Observability & ops";

import { createIngressThrottle } from "../../ingress";
import { handleManagedWebhookRoutes } from "@supra/pub/edge";
const wrapManagedWebhook: DomainHandlerFn = (req, env, url, path) =>
  handleManagedWebhookRoutes(req, env, url, path, createIngressThrottle(req));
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
    requestParams?: z.ZodTypeAny;
    requestQuery?: z.ZodTypeAny;
    requestBody?: z.ZodTypeAny;
    responseSchema: z.ZodTypeAny;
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
      responseSchema: NavAvailabilityResponseSchema,
    },
    {
      method: "get",
      path: "/api/telemetry/summary",
      summary: "Read telemetry & calibration summary",
      handler: wrapTelemetry,
      responseSchema: TelemetrySummaryResponseSchema,
    },
    {
      method: "get",
      path: "/api/telemetry/decisions",
      summary: "List calibration decisions",
      handler: wrapTelemetry,
      requestQuery: TelemetryDecisionsQuerySchema,
      responseSchema: TelemetryDecisionsResponseSchema,
    },
    // No requestBody: the reconcile handler reads no body (its
    // track-record load is server-side); the old generic body is
    // dropped, the slice-3 versionApprove precedent.
    {
      method: "post",
      path: "/api/telemetry/reconcile",
      summary: "Reconcile track-record telemetry",
      handler: wrapTelemetry,
      responseSchema: TelemetryReconcileResponseSchema,
    },
    {
      method: "post",
      path: "/api/telemetry/decisions/{id}/decide",
      summary: "Decide a calibration recommendation",
      handler: wrapTelemetry,
      requestParams: TelemetryDecisionIdParamsSchema,
      // The handler 400s a verdict other than approved/rejected
      // with its own message; .partial() keeps presence with it.
      requestBody: TelemetryDecideBodySchema.partial(),
      responseSchema: TelemetryDecideResponseSchema,
    },
    {
      method: "get",
      path: "/api/otel/v1/archive",
      summary: "List archived OTel R2 batches",
      handler: (req, env, url, path) => handleOtelArchiveRoutes(req, env, url, path),
      requestQuery: OtelArchiveQuerySchema,
      responseSchema: OtelArchiveResponseSchema,
    },
    {
      // Binary download (application/x-ndjson), not JSON: the
      // passthrough documents the bytes; the query documents the key.
      method: "get",
      path: "/api/otel/v1/archive/object",
      summary: "Read an archived OTel R2 batch",
      handler: (req, env, url, path) => handleOtelArchiveRoutes(req, env, url, path),
      requestQuery: OtelArchiveObjectQuerySchema,
      responseSchema: PassthroughResponseSchema,
    },
    {
      method: "post",
      path: "/api/otel/v1/logs",
      summary: "Ingest OTLP JSON logs",
      handler: (req, env, url, path) => handleOtelRoutes(req, env, url, path),
      // The handler parses the raw OTLP body and requires the
      // resourceLogs array; .partial() keeps presence with it.
      requestBody: OtelLogsBodySchema.partial(),
      responseSchema: OtelLogsResponseSchema,
    },
    {
      method: "get",
      path: "/api/otel/v1/config",
      summary: "Read OTel runtime configuration",
      handler: (req, env, url, path) => handleOtelConfigRoutes(req, env, url, path),
      responseSchema: OtelConfigResponseSchema,
    },
    {
      method: "post",
      path: "/api/otel/v1/config",
      summary: "Update OTel runtime configuration",
      handler: (req, env, url, path) => handleOtelConfigRoutes(req, env, url, path),
      // The handler 400s a missing key with its own message;
      // .partial() keeps presence with it.
      requestBody: OtelConfigBodySchema.partial(),
      responseSchema: OtelConfigWriteResponseSchema,
    },
    {
      method: "get",
      path: "/api/otel/v1/slo",
      summary: "Evaluate platform API SLOs",
      handler: (req, env, url, path) => handleSloRoutes(req, env, url, path),
      requestQuery: OtelSloQuerySchema,
      responseSchema: OtelSloResponseSchema,
    },
    {
      method: "get",
      path: "/api/audit/history",
      summary: "Read D1 security & ops audit history",
      handler: (req, env, url, path) => handlePrivacyReportsRoutes(req, env, url, path),
      requestQuery: AuditHistoryQuerySchema,
      responseSchema: AuditHistoryResponseSchema,
    },
    {
      // Verified correction (slice-3 export precedent): the
      // handler serves GET only — the old POST declaration never
      // reached it — and returns the resolution directly.
      method: "get",
      path: "/api/ids/resolve",
      summary: "Resolve canonical SupraHub entity ID",
      handler: wrapOpsAudit,
      requestQuery: IdsResolveQuerySchema,
      responseSchema: IdsResolveResponseSchema,
    },
    {
      method: "get",
      path: "/api/schema/tables",
      summary: "Inspect allow-listed SQLite tables",
      handler: wrapOpsAudit,
      responseSchema: SchemaTablesResponseSchema,
    },
    {
      method: "post",
      path: "/api/schema/query",
      summary: "Query allow-listed SQLite tables",
      handler: wrapOpsAudit,
      // The handler defaults the table and clamps limit/offset
      // itself; .partial() keeps presence with it.
      requestBody: SchemaQueryBodySchema.partial(),
      responseSchema: SchemaQueryResponseSchema,
    },
    {
      method: "get",
      path: "/api/admin/tenants",
      summary: "List tenants for queue/ops admin",
      handler: wrapPlatformAdmin,
      responseSchema: AdminTenantsResponseSchema,
    },
    {
      method: "post",
      path: "/api/maintenance/kv-wipe",
      summary: "Controlled maintenance KV wipe",
      handler: wrapPlatformAdmin,
      // The handler refuses an unconfirmed wipe with its own
      // shape; .partial() keeps presence with it.
      requestBody: KvWipeBodySchema.partial(),
      responseSchema: KvWipeResponseSchema,
    },
    {
      method: "post",
      path: "/api/ops/usage-events-reconcile",
      summary: "Reconcile usage metering ledger events",
      handler: (req, env, url, path) => handlePrivacyChainsRoutes(req, env, url, path),
      requestBody: UsageEventsReconcileBodySchema.partial(),
      responseSchema: UsageEventsReconcileResponseSchema,
    },
    {
      method: "post",
      path: "/api/browser/snapshot",
      summary: "Capture rendered URL snapshot",
      handler: (req, env, url, path) => handlePlatformBrowserRoutes(req, env, url, path),
      requestBody: BrowserSnapshotBodySchema.partial(),
      responseSchema: BrowserSnapshotResponseSchema,
    },
    {
      method: "post",
      path: "/browser/snapshot",
      summary: "Capture rendered URL snapshot (bare alias)",
      handler: (req, env, url, path) => handlePlatformBrowserRoutes(req, env, url, path),
      requestBody: BrowserSnapshotBodySchema.partial(),
      responseSchema: BrowserSnapshotResponseSchema,
    },
    {
      method: "post",
      path: "/api/browser/transaction-snap",
      summary: "Capture and deliver browser transaction snapshot",
      handler: (req, env, url, path) => handlePlatformBrowserRoutes(req, env, url, path),
      // The handler reads body.transaction || body and 400s a
      // transaction without a symbol; .partial() keeps presence
      // with it.
      requestBody: BrowserTransactionSnapBodySchema.partial(),
      responseSchema: BrowserTransactionSnapResponseSchema,
    },
    {
      method: "post",
      path: "/browser/transaction-snap",
      summary: "Capture browser transaction snapshot (bare alias)",
      handler: (req, env, url, path) => handlePlatformBrowserRoutes(req, env, url, path),
      requestBody: BrowserTransactionSnapBodySchema.partial(),
      responseSchema: BrowserTransactionSnapResponseSchema,
    },
    {
      method: "post",
      path: "/api/browser/snap/transaction",
      summary: "Capture browser transaction snapshot (canonical snap alias)",
      handler: (req, env, url, path) => handlePlatformBrowserRoutes(req, env, url, path),
      requestBody: BrowserTransactionSnapBodySchema.partial(),
      responseSchema: BrowserTransactionSnapResponseSchema,
    },
    {
      method: "get",
      path: "/api/api-keys",
      summary: "List user API keys",
      handler: (req, env, url, path) => handleAuthIaaaRoutes(req, env, url, path),
      responseSchema: ApiKeysResponseSchema,
    },
    {
      method: "post",
      path: "/api/api-keys",
      summary: "Mint a new per-user API key",
      handler: (req, env, url, path) => handleAuthIaaaRoutes(req, env, url, path),
      // The handler defaults a missing label to ""; .partial()
      // keeps presence with it. The mint answers 201; the body is
      // documented under 200 (the saga-202 precedent).
      requestBody: ApiKeyMintBodySchema.partial(),
      responseSchema: ApiKeyMintResponseSchema,
    },
    // #7706: live legacy ops routes registered.
    { method: "delete", path: "/api/api-keys/{id}", summary: "Revoke a per-user API key", handler: (req, env, url, path) => handleAuthIaaaRoutes(req, env, url, path), requestParams: ApiKeyIdParamsSchema, responseSchema: OkStatusResponseSchema },
    { method: "post", path: "/api/telemetry/decisions/{id}/apply", summary: "Apply an approved calibration decision", handler: wrapTelemetry, requestParams: TelemetryDecisionIdParamsSchema, responseSchema: TelemetryDecideResponseSchema },
    { method: "post", path: "/api/telemetry/decisions/{id}/supersede", summary: "Supersede a calibration decision", handler: wrapTelemetry, requestParams: TelemetryDecisionIdParamsSchema, responseSchema: TelemetryDecideResponseSchema },
    { method: "post", path: "/api/telemetry/decisions/{id}/expire", summary: "Expire a calibration decision", handler: wrapTelemetry, requestParams: TelemetryDecisionIdParamsSchema, responseSchema: TelemetryDecideResponseSchema },
    { method: "post", path: "/api/webhooks/{endpointId}", summary: "Receive a managed webhook delivery", handler: wrapManagedWebhook, requestParams: ManagedWebhookParamsSchema, responseSchema: ManagedWebhookResponseSchema },
  ];

  for (const r of routes) {
    registerBridgedDomainRoute(app, { ...r, tag: TAG, responseSchema: r.responseSchema });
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

/**
 * #7790 (Thin Orchestrator slice 4, #7456) — SupraLin v2 Hono API.
 * Same zod schemas and same in-process services as the MCP tools
 * — one schema, two surfaces. All writes platform-admin only;
 * AGENT_DB unbound fails closed with a named reason, never a
 * silent DO fallback.
 */
import { createRoute, OpenAPIHono } from "@hono/zod-openapi";
import type { V2HonoEnv } from "@supra/sec/gateway/callerMiddleware";
import { isV2PlatformAdmin } from "@supra/sec/gateway/callerMiddleware";
import { V2ErrorSchema } from "../schemas";
import type { Env } from "../../../types";
import {
  SupraLinAuditEventRecordSchema,
  SupraLinAuditEventWriteSchema,
  SupraLinGatewayCatalogueSchema,
  SupraLinShardReconcileReportSchema,
  SupraLinShardReconcileWriteSchema,
  SupraLinUsageReconcileResultSchema,
  SupraLinUsageReconcileWriteSchema,
  recordSupraLinAudit,
  reconcileUsageEventsFromD1Source,
  runShardJobReconcile,
  supraLinGatewayCatalogue,
  supraLinOperation,
} from "@supra/lin";

const FORBIDDEN_BODY = {
  ok: false as const,
  code: "forbidden",
  error: "This operation requires platform-admin membership.",
};

const UNAUTHENTICATED_BODY = {
  ok: false as const,
  code: "unauthenticated",
  error: "Authentication required.",
};

export function registerV2SupraLinRoutes(app: OpenAPIHono<V2HonoEnv>): void {
  app.openapi(
    createRoute({
      method: supraLinOperation("lin_gateway_catalogue").method,
      path: supraLinOperation("lin_gateway_catalogue").path,
      tags: ["SupraLin"],
      summary: supraLinOperation("lin_gateway_catalogue").summary,
      responses: {
        200: {
          description: "SupraLin gateway catalogue",
          content: { "application/json": { schema: SupraLinGatewayCatalogueSchema } },
        },
        401: {
          description: "Authentication required",
          content: { "application/json": { schema: V2ErrorSchema } },
        },
      },
    }),
    (c) => {
      if (!c.get("caller")) return c.json(UNAUTHENTICATED_BODY, 401);
      return c.json(supraLinGatewayCatalogue(), 200);
    },
  );

  app.openapi(
    createRoute({
      method: supraLinOperation("lin_record_audit_event").method,
      path: supraLinOperation("lin_record_audit_event").path,
      tags: ["SupraLin"],
      summary: supraLinOperation("lin_record_audit_event").summary,
      request: {
        body: {
          content: { "application/json": { schema: SupraLinAuditEventWriteSchema } },
        },
      },
      responses: {
        200: {
          description: "The stored audit record",
          content: { "application/json": { schema: SupraLinAuditEventRecordSchema } },
        },
        401: {
          description: "Authentication required",
          content: { "application/json": { schema: V2ErrorSchema } },
        },
        403: {
          description: "Platform-admin membership required",
          content: { "application/json": { schema: V2ErrorSchema } },
        },
        503: {
          description: "Audit store is not bound",
          content: { "application/json": { schema: V2ErrorSchema } },
        },
      },
    }),
    async (c) => {
      if (!c.get("caller")) return c.json(UNAUTHENTICATED_BODY, 401);
      if (!(await isV2PlatformAdmin(c.env as Env, c.get("caller")?.session?.internalUserId))) {
        return c.json(FORBIDDEN_BODY, 403);
      }
      const body = c.req.valid("json");
      try {
        const record = await recordSupraLinAudit(
          c.env as Env,
          {
            sessionId: c.get("caller")?.session?.internalUserId ?? "api:v2",
            principalId: c.get("caller")?.session?.internalUserId ?? null,
          },
          body.type,
          body.agent,
          body.payload,
          body.envelope,
        );
        return c.json(record, 200);
      } catch (err) {
        return c.json(
          {
            ok: false as const,
            code: "store_unavailable",
            error: err instanceof Error ? err.message : String(err),
          },
          503,
        );
      }
    },
  );

  app.openapi(
    createRoute({
      method: supraLinOperation("lin_reconcile_usage_events").method,
      path: supraLinOperation("lin_reconcile_usage_events").path,
      tags: ["SupraLin"],
      summary: supraLinOperation("lin_reconcile_usage_events").summary,
      request: {
        body: {
          content: { "application/json": { schema: SupraLinUsageReconcileWriteSchema } },
        },
      },
      responses: {
        200: {
          description: "Reconcile report",
          content: { "application/json": { schema: SupraLinUsageReconcileResultSchema } },
        },
        401: {
          description: "Authentication required",
          content: { "application/json": { schema: V2ErrorSchema } },
        },
        403: {
          description: "Platform-admin membership required",
          content: { "application/json": { schema: V2ErrorSchema } },
        },
      },
    }),
    async (c) => {
      if (!c.get("caller")) return c.json(UNAUTHENTICATED_BODY, 401);
      if (!(await isV2PlatformAdmin(c.env as Env, c.get("caller")?.session?.internalUserId))) {
        return c.json(FORBIDDEN_BODY, 403);
      }
      const body = c.req.valid("json");
      const result = await reconcileUsageEventsFromD1Source(c.env as Env, {
        limit: body.limit,
      });
      return c.json(result, 200);
    },
  );

  app.openapi(
    createRoute({
      method: supraLinOperation("lin_reconcile_shard_jobs").method,
      path: supraLinOperation("lin_reconcile_shard_jobs").path,
      tags: ["SupraLin"],
      summary: supraLinOperation("lin_reconcile_shard_jobs").summary,
      request: {
        body: {
          content: { "application/json": { schema: SupraLinShardReconcileWriteSchema } },
        },
      },
      responses: {
        200: {
          description: "Reconcile report",
          content: { "application/json": { schema: SupraLinShardReconcileReportSchema } },
        },
        401: {
          description: "Authentication required",
          content: { "application/json": { schema: V2ErrorSchema } },
        },
        403: {
          description: "Platform-admin membership required",
          content: { "application/json": { schema: V2ErrorSchema } },
        },
        503: {
          description: "Shard-job store is not bound",
          content: { "application/json": { schema: V2ErrorSchema } },
        },
      },
    }),
    async (c) => {
      if (!c.get("caller")) return c.json(UNAUTHENTICATED_BODY, 401);
      if (!(await isV2PlatformAdmin(c.env as Env, c.get("caller")?.session?.internalUserId))) {
        return c.json(FORBIDDEN_BODY, 403);
      }
      const body = c.req.valid("json");
      try {
        const report = await runShardJobReconcile(
          undefined,
          undefined,
          { env: c.env as Env, listRailsJobs: async () => body.railsJobs },
          body.tenantId,
          Date.now(),
        );
        return c.json(report, 200);
      } catch (err) {
        return c.json(
          {
            ok: false as const,
            code: "store_unavailable",
            error: err instanceof Error ? err.message : String(err),
          },
          503,
        );
      }
    },
  );
}

/**
 * Unified SupraFlo async-job and ID-resolution REST routes (#7349).
 * Calls `src/supra/supraflo/gateway/supraFloJobs.ts` directly in-process (shared with `/mcp/v2`).
 */
import { createRoute, OpenAPIHono } from "@hono/zod-openapi";
import {
  getSupraFloJobStatus,
  listSupraFloJobs,
  lookupSupraFloId,
  submitSupraFloJob,
} from "../../../supra/supraflo/gateway/supraFloJobs";
import { UNAUTHENTICATED_V2_BODY, type V2HonoEnv } from "@supra/sec/gateway/callerMiddleware";
import {
  V2ErrorSchema,
  V2GetJobParamsSchema,
  V2GetJobResponseSchema,
  V2ListJobsQuerySchema,
  V2ListJobsResponseSchema,
  V2ResolveIdQuerySchema,
  V2ResolveIdResponseSchema,
  V2SubmitJobBodySchema,
  V2SubmitJobResponseSchema,
} from "../schemas";

export function registerV2JobRoutes(app: OpenAPIHono<V2HonoEnv>): void {
  app.openapi(
    createRoute({
      method: "post",
      path: "/api/v2/jobs/submit",
      tags: ["SupraFlo Jobs"],
      summary: "Submit an async job to SupraFlo",
      description:
        "Dispatches a discrete SupraFlo job (DiscreteJobWorkflow or inline SupraFlo executor + D1 job_run_records + mas_runs). Never uses parallel waitUntil job tables.",
      request: {
        body: {
          required: true,
          content: { "application/json": { schema: V2SubmitJobBodySchema } },
        },
      },
      responses: {
        200: {
          description: "Job submitted to SupraFlo",
          content: { "application/json": { schema: V2SubmitJobResponseSchema } },
        },
        400: { description: "Unknown job or invalid payload", content: { "application/json": { schema: V2ErrorSchema } } },
        401: { description: "Unauthenticated", content: { "application/json": { schema: V2ErrorSchema } } },
        500: { description: "SupraFlo submit failed", content: { "application/json": { schema: V2ErrorSchema } } },
      },
    }),
    async (c) => {
      const caller = c.get("caller");
      if (!caller) return c.json(UNAUTHENTICATED_V2_BODY, 401);
      const body = c.req.valid("json");
      try {
        const res = await submitSupraFloJob({
          env: c.env,
          job: body.job,
          userLogin: caller.userLogin,
          trigger: body.trigger,
          scheduleId: body.scheduleId,
        });
        return c.json({ ok: true as const, ...res }, 200);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.startsWith("supraflo_unknown_job")) {
          return c.json({ ok: false as const, code: "unknown_job", error: msg }, 400);
        }
        return c.json({ ok: false as const, code: "job_submit_failed", error: msg }, 500);
      }
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/api/v2/jobs",
      tags: ["SupraFlo Jobs"],
      summary: "List SupraFlo run records",
      request: { query: V2ListJobsQuerySchema },
      responses: {
        200: {
          description: "SupraFlo job run records",
          content: { "application/json": { schema: V2ListJobsResponseSchema } },
        },
        401: { description: "Unauthenticated", content: { "application/json": { schema: V2ErrorSchema } } },
      },
    }),
    async (c) => {
      const caller = c.get("caller");
      if (!caller) return c.json(UNAUTHENTICATED_V2_BODY, 401);
      const query = c.req.valid("query");
      const out = await listSupraFloJobs({
        env: c.env,
        jobId: query.jobId,
        limit: query.limit,
      });
      return c.json({ ok: true as const, ...out }, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/api/v2/jobs/{runId}",
      tags: ["SupraFlo Jobs"],
      summary: "Get SupraFlo run status by runId",
      request: { params: V2GetJobParamsSchema },
      responses: {
        200: {
          description: "SupraFlo run lookup",
          content: { "application/json": { schema: V2GetJobResponseSchema } },
        },
        401: { description: "Unauthenticated", content: { "application/json": { schema: V2ErrorSchema } } },
      },
    }),
    async (c) => {
      const caller = c.get("caller");
      if (!caller) return c.json(UNAUTHENTICATED_V2_BODY, 401);
      const { runId } = c.req.valid("param");
      const out = await getSupraFloJobStatus({ env: c.env, runId });
      return c.json({ ok: true as const, ...out }, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/api/v2/ids/resolve",
      tags: ["SupraFlo Jobs"],
      summary: "Resolve a canonical run, derived, or alias ID",
      description: "Shares `src/services/idResolution.ts` (`toIdResolution`) over D1 `mas_runs` with MCP `v2_resolve_id`.",
      request: { query: V2ResolveIdQuerySchema },
      responses: {
        200: {
          description: "ID resolution result",
          content: { "application/json": { schema: V2ResolveIdResponseSchema } },
        },
        401: { description: "Unauthenticated", content: { "application/json": { schema: V2ErrorSchema } } },
      },
    }),
    async (c) => {
      const caller = c.get("caller");
      if (!caller) return c.json(UNAUTHENTICATED_V2_BODY, 401);
      const { id } = c.req.valid("query");
      const out = await lookupSupraFloId({ env: c.env, id });
      return c.json({ ok: true as const, storeAvailable: out.storeAvailable, resolution: out.resolution }, 200);
    },
  );
}

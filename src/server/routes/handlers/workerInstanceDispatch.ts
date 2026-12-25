/**
 * Issue #8559 — the per-login instance fan-out, in the Worker.
 *
 * The admin tenant-queue routes (#2457) and the data-lifecycle
 * routes fan out per resolved login to three own-instance
 * targets: GET /schedules, POST /schedules/cancel-all, and
 * POST /maintenance/clear-table (plus the recreate-schema
 * preview/execute door). Those targets' state is D1 now —
 * schedules in the unified D1 store, clearable tables in D1
 * (#7530) — so the fan-out dispatches in process instead of
 * stub-fetching a per-login instance:
 *
 * - /schedules* runs the SupraTik schedules handler over the
 *   Worker schedules context (D1 arm/cancel/list), with the
 *   forwarded request's verified admin identity intact — the
 *   handler's own platform-admin gate re-verifies it, exactly
 *   as the forwarded hop did.
 * - /maintenance/clear-table runs the maintenance handler with
 *   the target login as session scope (mas_async_jobs) and a
 *   D1 audit funnel under that login; the gated tables are
 *   D1-global, as they already were behind the forwarded hop.
 * - /maintenance/recreate-schema has NO Worker home: it probes
 *   and recreates a per-instance DO SQLite schema. It answers
 *   a named 503 blocker instead of fabricating a report; the
 *   D1 leg of recreate runs in the data-lifecycle route itself.
 *
 * The fetchInstance test seams on both callers are unchanged —
 * this is only the production default they fall back to.
 */
import type { Env } from "../../../types";
import { handleSchedulesRoutes } from "@supra/tik";
import { handleMaintenanceRoutes } from "./maintenance";
import { createWorkerSchedulesRouteContext } from "../workerSchedulesContext";
import { createWorkerAuditFn } from "../workerApiDispatch";
import { BusinessError } from "../../../outcomes/outcomeAspects";

export interface WorkerInstanceStub {
  fetch(req: Request): Promise<Response>;
}

/** The production per-login dispatch (login = session scope). */
export function workerInstanceStub(env: Env, login: string): WorkerInstanceStub {
  return {
    async fetch(req: Request): Promise<Response> {
      const url = new URL(req.url);
      const path = url.pathname;
      if (path === "/maintenance/recreate-schema") {
        return Response.json(
          {
            error:
              "recreate-schema DO leg has no Worker home (#8559): it probes a per-instance DO SQLite schema; the D1 leg runs in the data-lifecycle route.",
            code: "RECREATE_SCHEMA_DO_LEG_NO_WORKER_HOME",
          },
          { status: 503 },
        );
      }
      if (path === "/maintenance/clear-table") {
        const audit = createWorkerAuditFn(env, login);
        const res = await handleMaintenanceRoutes(
          undefined,
          undefined,
          {
            // Clear-table never touches agentCtx (D1 legs only,
            // #7530); events-export/recreate-schema are not
            // dispatched here. The throwing sql keeps any future
            // DO-sql reach loud instead of silent.
            agentCtx: {
              storage: {
                sql: {
                  exec: () => {
                    throw new BusinessError("FAILURE_SCHEDULE_WORKER_HOST_UNAVAILABLE", { entry: "maintenance-worker-dispatch" });
                  },
                },
              },
            } as never,
            env,
            audit: (type, agent, payload) => audit(type, agent, payload),
          },
          req,
          url,
          path,
          login,
        );
        return res ?? Response.json({ error: "Not found" }, { status: 404 });
      }
      if (path === "/schedules" || path.startsWith("/schedules/")) {
        const adminLogin = req.headers.get("x-user-login") || login;
        const audit = createWorkerAuditFn(env, login);
        const res = await handleSchedulesRoutes(
          undefined,
          undefined,
          createWorkerSchedulesRouteContext({
            env,
            userLogin: adminLogin,
            audit: (type, agent, payload) => audit(type, agent, payload),
          }),
          req,
          url,
          path,
          login,
        );
        return res ?? Response.json({ error: "Not found" }, { status: 404 });
      }
      return Response.json(
        { error: `no Worker instance dispatch for ${path} (#8559)` },
        { status: 404 },
      );
    },
  };
}

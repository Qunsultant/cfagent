/**
 * SupraTik core — the alarm tick's rider dispatches, direct (#7215).
 *
 * The tick's riders used to POST every rider to the shared
 * OrchestratorAgent stub fetch. The dispatch LIST is unchanged
 * (one list, pinned order: reflection, adaptation, corpus-sync,
 * reports-index-backfill, digest — see dispatchTickRiders); only
 * the TRANSPORT per rider moves, through the fetch-like door
 * below. A rider whose route has a direct door runs in process
 * on this host; a rider whose route has none yet falls through
 * to the deprecated DO stub fetch, named in the open-decision
 * table — never silently dropped, never re-implemented.
 *
 * Direct today:
 * - reflection → `handleReflectionRun` in process (the module
 *   `runReflection` + the D1 outcome sink, same as the route).
 * - reports-index-backfill → `dispatchDiscreteJob` (registered
 *   discrete job, R2 workflow residency).
 * - lifecycle digest → `dispatchDiscreteJob` (registered discrete
 *   job, R2 workflow residency).
 * - the outcome recorder (`POST /scheduled-job-outcome`) →
 *   `handleScheduledJobOutcomeRoute` in process (the D1 outcome
 *   sink the tick observer records failures through).
 *
 * - adaptation — `handleScreenerResearchRoutes` in process
 *   (#8559): the ResearchExecutor is Worker-constructible
 *   (env + login, D1 track record) and the week marker is the
 *   D1 settings port, so the route needs no stub hop.
 *
 * Still on the legacy fetch, named blocker (#8559):
 * - corpus-sync — the knowledge record store
 *   (`knowledge:<category>:<sha256>` meta records) lives in DO
 *   blob KV with no D1 record-store adapter; the Worker corpus
 *   route passes no storage today, so there is no honest Worker
 *   home to dispatch to. The legacy fetch the host supplies
 *   answers that blocker by name (Worker tick) or the stub
 *   (alarm tick, sibling leg) — never a fabricated sync.
 */
import type { DatabaseORM } from "../../../orm";
import type { Env } from "../../../types";
import type { EtradeBrokerRouteDeps } from "../../../server/routes/handlers/etradeBroker";
import { dispatchDiscreteJob } from "../../supraflo/core/discreteJobDispatch";
import { handleReflectionRun } from "../../../server/routes/handlers/etradeBrokerLearning";
import { handleScheduledJobOutcomeRoute } from "../../../server/routes/handlers/scheduledJobOutcome";
import { handleScreenerResearchRoutes } from "../../../server/routes/handlers/screenerResearch";
import { ResearchExecutor } from "../../suprares/core/researchExecutor";
import { createSettingsPort } from "../../../data/createSettingsPorts";
import { resolveAgentDbBinding } from "../../../data/d1RetentionAdapters";
import { BusinessError } from "../../../outcomes/outcomeAspects";

/**
 * The broker-route legs the reflection route handler requires.
 * `handleReflectionRun` only reads `getOrm` / `env` / `audit`,
 * but its signature is the full `EtradeBrokerRouteDeps` — the
 * legs below are the host's real ones (same construction the
 * orchestrator's routeRequest uses), never stubs, so the route
 * runs exactly as it does on the orchestrator.
 */
export type ReflectionBrokerDeps = Pick<
  EtradeBrokerRouteDeps,
  | "getScreenerDoors"
  | "persistScreenerReportCanonical"
  | "getAutopilotState"
  | "incrementAutopilotOrdersToday"
  | "schedule"
  | "cancelSchedule"
>;

/** The host surface the direct tick fetch is built from. */
export interface DirectTickFetchHost extends ReflectionBrokerDeps {
  env: Env;
  /** The service login the tick runs as (background attribution). */
  userLogin: string;
  getOrm: () => DatabaseORM;
  readSettingRaw: (key: string) => Promise<string | null>;
  audit: (type: string, agent: string, payload: Record<string, unknown>) => void;
  /** The deprecated DO stub fetch — the fallback for riders with no direct door yet. */
  legacyFetch: (request: Request) => Promise<unknown>;
}

/** A fetch-like door: direct where a door exists, legacy stub where it does not. */
export type TickFetch = (request: Request) => Promise<unknown>;

function okResponse(): Response {
  return new Response(JSON.stringify({ success: true }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

/**
 * Build the tick's fetch door. The paths are the rider paths
 * `dispatchTickRiders` POSTs (see src/services/tickRiders.ts);
 * the transport decides where each lands, the engine names the
 * path, never the agent.
 */
export function createDirectTickFetch(host: DirectTickFetchHost): TickFetch {
  return async (request: Request): Promise<unknown> => {
    const url = new URL(request.url);
    const path = url.pathname;
    // The outcome recorder: the tick observer's failure record
    // lands in D1 through the route handler, in process.
    if (path.endsWith("/scheduled-job-outcome")) {
      return handleScheduledJobOutcomeRoute(
        undefined,
        undefined,
        {
        audit: (type, agent, payload) => host.audit(type, agent, payload),
        getOrm: () => host.getOrm(),
        env: host.env as unknown as Record<string, unknown>,
        },
        request,
      );
    }
    if (path.endsWith("/reflection/run") && request.method === "POST") {
      return handleReflectionRun({
        env: host.env,
        getOrm: () => host.getOrm(),
        readSettingRaw: (key) => host.readSettingRaw(key),
        audit: (type, agent, payload) => host.audit(type, agent, payload),
        getScreenerDoors: (userLogin) => host.getScreenerDoors(userLogin),
        persistScreenerReportCanonical: (result) => host.persistScreenerReportCanonical(result),
        getAutopilotState: () => host.getAutopilotState(),
        incrementAutopilotOrdersToday: () => host.incrementAutopilotOrdersToday(),
        schedule: (when, callback, payload) => host.schedule(when, callback, payload),
        cancelSchedule: (id) => host.cancelSchedule(id),
      });
    }
    if (path.endsWith("/trading/reports/index-backfill-sweep") && request.method === "POST") {
      await dispatchDiscreteJob(host.env, "reports-index-backfill", {
        userLogin: host.userLogin,
        trigger: "scheduled",
      });
      return okResponse();
    }
    // The lifecycle digest (commercial path): the registered
    // discrete job, same params the tick's digest rider carried.
    // The path is the catalog's bare path for
    // `lifecycleDigestRunDue` (src/data/commercialUrlCatalog.ts).
    if (path.endsWith("/lifecycle/digest/run-due") && request.method === "POST") {
      await dispatchDiscreteJob(host.env, "lifecycle-digest", {
        userLogin: host.userLogin,
        trigger: "scheduled",
      });
      return okResponse();
    }
    if (path.endsWith("/adaptation/weights/run") && request.method === "POST") {
      const settings = () => createSettingsPort(resolveAgentDbBinding(host.env));
      let res: Response | null;
      try {
        res = await handleScreenerResearchRoutes(
          undefined,
          undefined,
          {
            env: host.env as unknown as Record<string, unknown>,
            getResearchExecutor: (login?: string) =>
              new ResearchExecutor(host.env, login ?? host.userLogin),
            readSettingRaw: async (key: string) => settings().get(key),
            writeSetting: async (key: string, value: string) => {
              await settings().set(key, value);
            },
            traceId: request.headers.get("traceparent"),
          },
          request,
          url,
          path,
          host.userLogin,
        );
      } catch (err) {
        // Throw, not a 503 response: the tick observer records
        // thrown rider failures only (#2037).
        throw new BusinessError(
          "FAILURE_ADAPTATION_ROUTE_UNAVAILABLE",
          { detail: err instanceof Error ? err.message : String(err) },
          err,
        );
      }
      return (
        res ??
        new Response(JSON.stringify({ error: "adaptation route unavailable (#8559)" }), {
          status: 503,
          headers: { "content-type": "application/json" },
        })
      );
    }
    // No direct door yet (corpus-sync — named blocker in the
    // header): the legacy fetch, explicit and grep-able — never
    // a silent second path.
    return host.legacyFetch(request);
  };
}

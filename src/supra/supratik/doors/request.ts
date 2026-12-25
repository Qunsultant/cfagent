/**
 * SupraTik doors — Request hosting for the schedules route family (#7614).
 *
 * Extracted verbatim from src/agents/scheduled-agent.ts in the
 * #7606 one-PR thin-agent extraction: the agent file is a thin
 * wrapper delegating to this service through the host port
 * (../ports/host.ts). Behaviour, records, and provenance are
 * unchanged; only the code home moved.
 */
import type { ScheduledAgentRuntime } from "../ports/host";
import { createD1UnifiedSchedulePorts } from "../adapters/createUnifiedSchedulePorts";
import { createD1ScheduleAlarms, createD1SchedulingPort } from "../adapters/d1Alarms";
import { resolveEffectiveScheduleFloor } from "../../../services/scheduleControls";
import {
  ACCOUNT_SCOPED_SCHEDULE_CALLBACKS,
  CREATABLE_SCHEDULE_CALLBACKS,
} from "../core/scheduleCallbacks";
import {
  getStoredExecutionContext as getScreenerExecutionContext,
  type ScheduleMaintenanceDeps,
} from "../core/scheduleMaintenance";
import {
  SCREENER_EXECUTION_CONTEXT_KEY,
  type ScreenerExecutionContext,
} from "../../../agents/orchestrator/scheduleMaintenance";
import { isLoginShaped } from "@supra/sec/identity/serviceIdentity";
import {
  handleSchedulesRoutes,
  isDelegatedScheduleExecutionPath,
  makeRunScheduleCallback,
  type SchedulesRouteDeps,
} from "./schedulesHandler";

export const scheduledAgentRequestService = {
  // ---------------------------------------------------------------------
  // Issue #3121 (SupraTik phase 1, item 1) — the /api/schedules route
  // family, mounted on this host. The routes module
  // (src/supra/supratik/doors/schedulesHandler.ts) is unchanged; only the host
  // changed, so the paths and contracts are the same ones the
  // orchestrator served. The management surface (list/create/cancel/
  // pause/resume/controls/flags/runs) executes here against the D1
  // unified store and this host's settings/alarms. The execution
  // branches whose data still lives on the orchestrator (retention)
  // delegate to the
  // shared orchestrator instance instead — see
  // isDelegatedScheduleExecutionPath below — until their data moves
  // (item 5, or P5/#4239 for retention). The manual callback triggers
  // (:id/trigger, bulk trigger) and trigger-screen/trigger-renew run
  // here through the callback methods (item 2).
  // ---------------------------------------------------------------------

  async onRequest(this: ScheduledAgentRuntime, request: Request): Promise<Response> {
    // Mirror the orchestrator's per-request baseline
    // (orchestrator.ts onRequest): the settings table this host's
    // schedule reads need, then the authenticated screener context
    // for this request. No migrateLegacyScreenSchedules here (item 6
    // decided: it stays on the orchestrator — host-bound legacy
    // cleanup) and no copilot re-reconcile (item 4) — the
    // orchestrator keeps both for its own requests until then.
    const userLogin = request.headers.get("x-user-login") || "";
    const rawEnvironment = (request.headers.get("x-environment") || "").toLowerCase();
    const storage = this.host.storage;
    if (isLoginShaped(userLogin) && storage && typeof storage.put === "function") {
      const previous = await this.getScreenerExecutionContext();
      const context: ScreenerExecutionContext = {
        userLogin,
        environment:
          rawEnvironment === "paper" || rawEnvironment === "live"
            ? rawEnvironment
            : previous?.environment,
      };
      await storage.put(SCREENER_EXECUTION_CONTEXT_KEY, context);
    }

    const url = new URL(request.url);
    const path = url.pathname;
    if (request.method === "POST" && isDelegatedScheduleExecutionPath(path)) {
      return this.delegateScheduleExecutionToOrchestrator(request);
    }
    const response = await handleSchedulesRoutes(undefined, undefined, this.schedulesRouteContext(), request, url, path, this.sessionKey());
    if (response) return response;
    return new Response("Not found", { status: 404 });
  },

  /**
   * The schedules routes' context on this host — the same construction
   * the orchestrator's routeRequest built (routeRequest.ts:949-978),
   * with each owner rebound to this class. submitAsyncJob is wired
   * since item 5 (the feed-snapshot route mints feed jobs against
   * this host's async-job surface). scheduleScreenerFollowups stays
   * unwired by design (item 5): the followup jobs it mints need the
   * orchestrator-owned followup ports, and no non-delegated route
   * consumes the field — the service keeps its event-bus behavior
   * on this host. The trigger routes that need the followups
   * (options analysis/discovery/IV) delegate to the orchestrator
   * (see isDelegatedScheduleExecutionPath). The trigger-screen/renew
   * routes run through the real callback methods below; their
   * execution RPCs to the orchestrator, where the follow-ups are wired.
   */
  schedulesRouteContext(this: ScheduledAgentRuntime): SchedulesRouteDeps {
    const scheduling = createD1SchedulingPort(
      createD1UnifiedSchedulePorts({ d1: this.host.bindings.agentDb })
        .unifiedSchedules,
      {
        resolveFloor: async () =>
          (await resolveEffectiveScheduleFloor(this.host.workerEnv())).seconds,
      },
    );
    return {
      alarms: scheduling.alarms,
      env: this.host.workerEnv(),
      agentCtx: this.host.ctx,
      audit: (type, agent, payload) => this.audit(type, agent, payload),
      listSchedules: () => scheduling.listSchedules() as never,
      cancelSchedule: (id) => scheduling.cancelSchedule(id),
      getScheduleById: (id) => scheduling.getScheduleById(id) as never,
      schedule: (when, callback, payload, options) =>
        scheduling.schedule(when, callback, payload, options) as never,
      scheduleEvery: (intervalSeconds, callback, payload) =>
        scheduling.scheduleEvery(intervalSeconds, callback, payload) as never,
      getScreenerExecutionContext: () => this.getScreenerExecutionContext(),
      getOrm: () => this.getOrm(),
      autonomousMarketScreen: (payload) => this.autonomousMarketScreen(payload),
      autoRenewETradeTokens: (payload) => this.autoRenewETradeTokens(payload),
      // Issue #3121 (SupraTik phase 1, item 5) — the feed-snapshot
      // route mints feed jobs against this host's async-job surface.
      submitAsyncJob: (spec) => this.submitAsyncJob(spec),
      // Issue #4351 — a resumed declared task must be declared again
      // now, not on the next host start; the agent owns the SDK's
      // reconcile hook (same shape as the orchestrator's context).
      reconcileScheduledTasks: async () => {
        await this.host.reconcileDeclaredTasks?.();
      },
      creatableScheduleCallbacks: CREATABLE_SCHEDULE_CALLBACKS,
      accountScopedScheduleCallbacks: ACCOUNT_SCOPED_SCHEDULE_CALLBACKS,
      runScheduleCallback: makeRunScheduleCallback(this),
    };
  },

  /** The maintenance context the schedule-maintenance module functions receive. */
  scheduleMaintenanceContext(this: ScheduledAgentRuntime): ScheduleMaintenanceDeps {
    const scheduling = createD1SchedulingPort(
      createD1UnifiedSchedulePorts({ d1: this.host.bindings.agentDb })
        .unifiedSchedules,
      {
        // System maintenance arms config-declared system duties
        // (hourly strategy-scan baseline, src/supra/supratik/config/system-schedules.json);
        // the frequency floor guards user-created schedules, and the
        // schedules route context above enforces the effective floor.
        resolveFloor: async () => 0,
      },
    );
    return {
      agentCtx: this.host.ctx,
      env: this.host.workerEnv(),
      listSchedules: () => scheduling.listSchedules() as never,
      cancelSchedule: (id) => scheduling.cancelSchedule(id),
      schedule: (when, callback, payload, options) =>
        scheduling.schedule(when, callback, payload, options) as never,
      audit: (type, agent, payload) => this.audit(type, agent, payload),
    };
  },
};

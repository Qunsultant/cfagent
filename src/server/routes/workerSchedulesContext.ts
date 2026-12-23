/**
 * Issue #7007 / #7838 — the D1-backed SchedulesRouteDeps for the
 * Worker schedules handler (`handleCopilotSchedulesWorkerRoutes`).
 *
 * DO-free arm/fire (owner go #7838): arming and cancellation are
 * real D1 record writes through the SupraTik D1 ScheduleAlarms
 * port, dispatch executes through the orchestrator's existing
 * executeScheduleCallback entry, and the schedule-controls
 * settings resolve from a D1 snapshot (unified_schedule_settings)
 * preloaded by the caller. No throwing Proxy, no agentCtx, no
 * ScheduledAgent leg: create/resume/pause/delete/trigger all run
 * in the Worker against D1.
 */
import type { Schedule, ScheduleCriteria } from "agents";
import { agentDbBinding } from "../../config/envBindings";
import type { Env } from "../../types";
import type { SchedulesRouteDeps } from "./handlers/schedules";
import { createD1UnifiedSchedulePorts } from "../../data/createUnifiedSchedulePorts";
import { resolveEffectiveScheduleFloor } from "../../services/scheduleControls";
import {
  ACCOUNT_SCOPED_SCHEDULE_CALLBACKS,
  CREATABLE_SCHEDULE_CALLBACKS,
} from "../../agents/orchestrator/scheduleCallbacks";
import { createD1ScheduleAlarms, createD1SchedulingPort } from "../../supra/supratik/adapters/d1Alarms";
import { dispatchScheduleCallbackFromWorker } from "../../supra/supratik/core/dispatchScheduleCallback";

/**
 * Build the schedules context for the Worker handler: real D1
 * arm/cancel/list/get, real dispatch, D1 settings snapshot.
 */
export function createWorkerSchedulesRouteContext(input: {
  env: Env;
  userLogin: string;
  audit: SchedulesRouteDeps["audit"];
}): SchedulesRouteDeps {
  const { env, userLogin, audit } = input;
  const store = () =>
    createD1UnifiedSchedulePorts({ d1: agentDbBinding(env) }).unifiedSchedules;
  const alarms = createD1ScheduleAlarms(
    // The port reads/writes through the store per call; a lazy
    // proxy-free delegating store keeps construction fail-soft
    // when AGENT_DB is unbound (the handler's own store factory
    // fails closed with the named error).
    {
      save: (record) => store().save(record),
      get: (id) => store().get(id),
      list: () => store().list(),
      listByKind: (kind) => store().listByKind(kind),
      listByState: (state) => store().listByState(state),
      remove: (id) => store().remove(id),
      clear: () => store().clear(),
      clearPaused: () => store().clearPaused(),
      claim: (record, expected) =>
        store().claim?.(record, expected) ?? Promise.resolve(false),
    },
    {
      resolveFloor: async () =>
        (await resolveEffectiveScheduleFloor(env)).seconds,
    },
  );
  const scheduling = createD1SchedulingPort(
    {
      save: (record) => store().save(record),
      get: (id) => store().get(id),
      list: () => store().list(),
      listByKind: (kind) => store().listByKind(kind),
      listByState: (state) => store().listByState(state),
      remove: (id) => store().remove(id),
      clear: () => store().clear(),
      clearPaused: () => store().clearPaused(),
      claim: (record, expected) =>
        store().claim?.(record, expected) ?? Promise.resolve(false),
    },
    {
      resolveFloor: async () =>
        (await resolveEffectiveScheduleFloor(env)).seconds,
    },
  );
  const dispatch = (callback: string, payload: unknown) =>
    dispatchScheduleCallbackFromWorker(env, callback, payload);
  return {
    env,
    alarms,
    audit,
    listSchedules: async (criteria?: ScheduleCriteria) => {
      const items = await scheduling.listSchedules();
      const filtered = items.filter((item) => {
        if (criteria?.id !== undefined && item.id !== criteria.id) return false;
        if (criteria?.type !== undefined && item.type !== criteria.type)
          return false;
        return true;
      });
      return filtered as unknown as Schedule<unknown>[];
    },
    cancelSchedule: (id) => alarms.cancel(id),
    getScheduleById: async (id) =>
      (await scheduling.getScheduleById(id)) as unknown as Schedule<unknown> | undefined,
    schedule: async (when, callback, payload, options) => {
      const timing =
        typeof when === "string"
          ? { type: "cron" as const, cron: when }
          : {
              type: "scheduled" as const,
              time: Math.floor(
                (when instanceof Date ? when.getTime() : Number(when)) / 1000,
              ),
            };
      return (await alarms.arm(
        timing,
        callback,
        payload,
        options,
      )) as unknown as Schedule<unknown>;
    },
    scheduleEvery: async (intervalSeconds, callback, payload) =>
      (await alarms.arm(
        { type: "interval", intervalSeconds },
        callback,
        payload,
      )) as unknown as Schedule<unknown>,
    getScreenerExecutionContext: async () => ({ userLogin }),
    autonomousMarketScreen: async (payload) => {
      await dispatch("autonomousMarketScreen", payload);
    },
    autoRenewETradeTokens: async (payload) => {
      await dispatch("autoRenewETradeTokens", payload);
    },
    creatableScheduleCallbacks: CREATABLE_SCHEDULE_CALLBACKS,
    accountScopedScheduleCallbacks: ACCOUNT_SCOPED_SCHEDULE_CALLBACKS,
    runScheduleCallback: dispatch,
  };
}

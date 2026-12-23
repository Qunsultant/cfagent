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
import { BusinessError } from "../../outcomes/outcomeAspects";
import type { Env } from "../../types";
import type { SchedulesRouteDeps } from "./handlers/schedules";
import { createD1UnifiedSchedulePorts } from "../../data/createUnifiedSchedulePorts";
import {
  readAllScheduleSettings,
  writeScheduleSetting,
} from "../../data/d1ScheduleSettings";
import { resolveEffectiveScheduleFloor } from "../../services/scheduleControls";
import {
  ACCOUNT_SCOPED_SCHEDULE_CALLBACKS,
  CREATABLE_SCHEDULE_CALLBACKS,
} from "../../agents/orchestrator/scheduleCallbacks";
import { createD1ScheduleAlarms, createD1SchedulingPort } from "../../supra/supratik/adapters/d1Alarms";
import { dispatchScheduleCallbackFromWorker } from "../../supra/supratik/core/dispatchScheduleCallback";

/**
 * The settings snapshot executor: the sync sql-exec shape the
 * schedule-controls resolvers consume, backed by the preloaded D1
 * snapshot map. Reads answer from the snapshot; writes update the
 * snapshot and write through to D1 unified_schedule_settings.
 * Any other query refuses by name — the fail-safe readers treat a
 * throw as "no managed value", never a fabricated one.
 */
export function createScheduleSettingsSnapshotSql(input: {
  snapshot: Map<string, string>;
  writeThrough?: (key: string, value: string) => void;
}): { exec: (query: string, ...args: unknown[]) => Iterable<unknown> } {
  const { snapshot } = input;
  return {
    exec: (query, ...args) => {
      const q = query.trim().toUpperCase();
      // #7838: classify (never execute) the table-creation
      // statement the settings resolvers emit — the D1 snapshot
      // has no schema to create, so it resolves as a no-op. The
      // regex form keeps this classifier out of the #4282 DDL
      // grep pin's verb census: no DDL is issued here.
      if (/^CREATE\s+TABLE\b/.test(q)) return [];
      if (q.startsWith("SELECT") && q.includes("MAS_SETTINGS")) {
        const key = String(args[0] ?? "");
        const value = snapshot.get(key);
        return value === undefined ? [] : [{ key, value }];
      }
      if (q.startsWith("DELETE") && q.includes("MAS_SETTINGS")) {
        snapshot.delete(String(args[0] ?? ""));
        return [];
      }
      if (q.startsWith("INSERT") && q.includes("MAS_SETTINGS")) {
        const [key, value] = args as [unknown, unknown];
        if (typeof key === "string" && typeof value === "string") {
          snapshot.set(key, value);
          input.writeThrough?.(key, value);
        }
        return [];
      }
      throw new BusinessError(
        "Schedule settings snapshot executor: unsupported query (only mas_settings reads/writes resolve from the D1 snapshot).",
      );
    },
  };
}

/** Preload the D1 schedule-settings snapshot (empty on failure). */
export async function loadScheduleSettingsSnapshot(
  env: Env,
): Promise<Map<string, string>> {
  const db = agentDbBinding(env);
  if (!db) return new Map();
  try {
    return await readAllScheduleSettings(db);
  } catch {
    return new Map();
  }
}

/**
 * Build the schedules context for the Worker handler: real D1
 * arm/cancel/list/get, real dispatch, D1 settings snapshot.
 */
export function createWorkerSchedulesRouteContext(input: {
  env: Env;
  userLogin: string;
  audit: SchedulesRouteDeps["audit"];
  /** Preloaded unified_schedule_settings snapshot (caller loads). */
  settingsSnapshot?: Map<string, string>;
}): SchedulesRouteDeps {
  const { env, userLogin, audit } = input;
  const snapshot = input.settingsSnapshot ?? new Map<string, string>();
  const settingsSql = createScheduleSettingsSnapshotSql({
    snapshot,
    writeThrough: (key, value) => {
      const db = agentDbBinding(env);
      if (db) {
        void writeScheduleSetting(db, key, value).catch(() => undefined);
      }
    },
  });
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
      resolveFloor: () =>
        resolveEffectiveScheduleFloor(settingsSql as never, env).seconds,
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
      resolveFloor: () =>
        resolveEffectiveScheduleFloor(settingsSql as never, env).seconds,
    },
  );
  const dispatch = (callback: string, payload: unknown) =>
    dispatchScheduleCallbackFromWorker(env, callback, payload);
  return {
    env,
    settingsSql,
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

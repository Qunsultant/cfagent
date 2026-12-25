/**
 * SupraTik adapters — the Worker host (#8473, ScheduledAgent DO
 * exit).
 *
 * SupraTik is the one scheduling capability, as a service: this
 * adapter binds the one extracted service composition
 * (./serviceRuntime.ts) to a Worker host port — env bindings,
 * D1 state, and the D1 alarm plane (./d1Alarms.ts) as the
 * scheduler. Goal trigger (mesh door, agent schedule executor)
 * and firer `__goal` dispatch execute here, in the Worker,
 * with no ScheduledAgent DO RPC, no SDK alarm, and no DO
 * storage. SupraFlo still executes the dispatched jobs (R2);
 * SupraTik only decides when.
 *
 * Host legs with no Worker home fail closed by name, never
 * fabricate: Think turn legs (agentic-loop goals, runAgentTool)
 * and sync DO SQL DDL. An agentic-loop goal firing on this host
 * records a failed outcome naming the missing Think host (the
 * loop's own catch), it does not silently complete. Exact
 * remaining DO residency is filed under #8473.
 */
import type { Env } from "../../../types";
import { BusinessError } from "../../../outcomes/outcomeAspects";
import { resolveEffectiveScheduleFloor } from "../../../services/scheduleControls";
import {
  agentDbBinding,
  orchestratorAgentBinding,
} from "../../../config/envBindings";
import {
  createScheduledAgentHostState,
  type ScheduledAgentHostPort,
  type ScheduledAgentRuntime,
} from "../ports/host";
import { createScheduledServiceRuntime } from "./serviceRuntime";
import { createD1SchedulingPort } from "./d1Alarms";
import { createD1UnifiedSchedulePorts } from "./createUnifiedSchedulePorts";
import {
  readScheduleSetting,
  writeScheduleSetting,
} from "./d1ScheduleSettings";

/** Session identity the Worker host records under (no DO instance id). */
export const WORKER_SCHEDULED_HOST_SESSION_ID = "supratik-worker-host";

function unavailable(leg: string): BusinessError {
  return new BusinessError("FAILURE_SCHEDULE_WORKER_HOST_UNAVAILABLE", {
    detail:
      `SupraTik Worker host has no ${leg} leg (#8473): ` +
      "the ScheduledAgent DO host is retired for this path and no " +
      "Worker home exists yet; refusing by name instead of fabricating.",
  });
}

/**
 * D1-backed key/value storage for the host `storage` leg
 * (slot-dedup markers, copilot probe state): JSON values in
 * `unified_schedule_settings` under a host prefix — D1 state,
 * no DO storage, no data migration (starts empty).
 */
function createWorkerHostStorage(env: Env) {
  const prefix = "supratik-worker-host:";
  const db = () => {
    const bound = agentDbBinding(env);
    if (!bound) throw unavailable("D1 storage (AGENT_DB unbound)");
    return bound;
  };
  return {
    async get<T>(key: string): Promise<T | undefined> {
      const raw = await readScheduleSetting(db(), prefix + key);
      if (raw === null) return undefined;
      try {
        return JSON.parse(raw) as T;
      } catch {
        return undefined;
      }
    },
    async put(key: string, value: unknown): Promise<void> {
      await writeScheduleSetting(db(), prefix + key, JSON.stringify(value));
    },
    async delete(key: string): Promise<boolean> {
      await writeScheduleSetting(db(), prefix + key, "null");
      return true;
    },
  };
}

/** Build the Worker host port over env + D1 + D1 alarms. */
export function createWorkerScheduledHostPort(
  env: Env,
): ScheduledAgentHostPort {
  const store = () =>
    createD1UnifiedSchedulePorts({ d1: agentDbBinding(env) }).unifiedSchedules;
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
  const storage = createWorkerHostStorage(env);
  const sql = new Proxy(
    {},
    {
      get: () => () => {
        throw unavailable("sync DO SQL");
      },
    },
  );
  return {
    get bindings() {
      return {
        agentDb: agentDbBinding(env) as D1Database,
        orchestratorAgent: orchestratorAgentBinding<DurableObjectNamespace>(env),
      };
    },
    workerEnv: () => env as Env & Record<string, unknown>,
    slackEnv: () =>
      Object.fromEntries(
        Object.entries(env ?? {}).filter(
          (entry): entry is [string, string] =>
            typeof entry[1] === "string",
        ),
      ),
    ctx: {
      id: { toString: () => WORKER_SCHEDULED_HOST_SESSION_ID },
      storage: { ...storage, sql },
      waitUntil: () => undefined,
    } as unknown as ScheduledAgentHostPort["ctx"],
    storage: storage as unknown as ScheduledAgentHostPort["storage"],
    sql: sql as unknown as ScheduledAgentHostPort["sql"],
    sessionId: () => WORKER_SCHEDULED_HOST_SESSION_ID,
    schedule: (when, callback, payload, options) =>
      scheduling.schedule(
        when,
        callback,
        payload,
        options as { idempotent?: boolean } | undefined,
      ),
    scheduleEvery: (intervalSeconds, callback, payload) =>
      scheduling.scheduleEvery(intervalSeconds, callback, payload),
    listSchedules: () => scheduling.listSchedules(),
    getScheduleById: (id) => scheduling.getScheduleById(id),
    cancelSchedule: (id) => scheduling.cancelSchedule(id),
    reconcileScheduledTasks: async () => {
      throw unavailable("Think declared-task reconcile");
    },
    superBeforeTurn: async () => undefined,
    activeTurn: null,
    lifecycleStart: async () => {
      throw unavailable("Think lifecycle");
    },
    runTurn: async () => {
      throw unavailable("Think turn");
    },
    runAgentTool: async () => {
      throw unavailable("Think agent tool");
    },
    keepAliveWhile: async (work) => work(),
  };
}

/**
 * The SupraTik service runtime on the Worker host: the same
 * 122-method composition the DO adapter binds, executed in the
 * Worker isolate against D1. One runtime per call (isolate
 * state is per-firing; durable state is D1).
 */
export function createWorkerScheduledRuntime(
  env: Env,
): ScheduledAgentRuntime {
  return createScheduledServiceRuntime(
    createWorkerScheduledHostPort(env),
    createScheduledAgentHostState(),
  );
}

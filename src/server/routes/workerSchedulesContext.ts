/**
 * Issue #7007 — the D1-backed SchedulesRouteDeps for the Worker
 * schedules handler (`handleCopilotSchedulesWorkerRoutes`).
 *
 * The defect: the handler called handleSchedulesRoutes with
 * `{ env, audit } as never`, so the list path called
 * ctx.listSchedules() on a stub that has no Agents SDK schedule
 * methods, and the Schedules list failed live with
 * "e.listSchedules is not a function". The `as never` cast hid the
 * missing methods from TypeScript; this factory builds the full
 * context, typed, so the cast is gone.
 *
 * What it supplies (reads, from the D1 unified schedule store —
 * #6503: every schedule is a real stored schedule, the store is
 * the source of truth):
 * - listSchedules / getScheduleById: stored records mapped through
 *   the existing unifiedRecordToAgentSdkScheduleItem (the same
 *   mapping the DO hosts' routes already use for stored rows).
 * - getScreenerExecutionContext: the request's signed-in login
 *   (the Worker-established identity, same as the copilot routes).
 * - creatableScheduleCallbacks / accountScopedScheduleCallbacks:
 *   the one allow-lists from scheduleCallbacks.ts (reused, not
 *   re-declared — the GET list response spreads the first).
 *
 * What it deliberately does NOT supply (named gaps, fail-closed):
 * live-alarm arming and cancellation (schedule, scheduleEvery,
 * cancelSchedule), callback execution (runScheduleCallback and the
 * screen/token-renewal callbacks), and the DO agent storage
 * (agentCtx). Those still live with SupraTik on the
 * Durable Object; a Worker route that reaches one fails with a
 * named error instead of a cryptic TypeError, and never silently
 * writes a store-only change that leaves the live alarm armed.
 * Do not "fix" a gap by routing back to the DO — that trips the
 * #6858 zero-API-in-DO boundary gate.
 */
import type { AgentContext, Schedule, ScheduleCriteria } from "agents";
import type { Env } from "../../types";
import type { SchedulesRouteDeps } from "./handlers/schedules";
import { BusinessError } from "../../outcomes/outcomeAspects";
import { createD1UnifiedSchedulePorts } from "../../data/createUnifiedSchedulePorts";
import { unifiedRecordToAgentSdkScheduleItem } from "../../services/agentScheduleCapability";
import {
  ACCOUNT_SCOPED_SCHEDULE_CALLBACKS,
  CREATABLE_SCHEDULE_CALLBACKS,
} from "../../agents/orchestrator/scheduleCallbacks";

/**
 * A live-alarm operation the Worker handler cannot perform: fail
 * closed with the catalog-coded error that says which host still
 * owns it (#7491 — the code, not a raw sentence, so the panels
 * render the coded message and the #7007 reference no longer
 * leaks into the UI as free text).
 */
function workerHostUnavailable(method: string): never {
  throw new BusinessError("FAILURE_SCHEDULE_WORKER_HOST_UNAVAILABLE", {
    operation: method,
  });
}

/**
 * The one remaining cast in this factory, and why it is not
 * `as never`: SchedulesRouteDeps requires agentCtx (29 use
 * sites in the routes, all outside the list/detail reads), and the
 * Worker host has no agent object. The value is typed as
 * AgentContext, and any route that touches it throws the
 * catalog-coded error below instead of reading DO storage that is
 * not there (#7491 — the code, not a raw sentence, so the panels
 * render the coded message and the #7007 reference no longer
 * leaks into the UI as free text).
 * Making agentCtx optional would weaken the DO hosts' contract
 * across all 29 sites; that is SupraTik's move, not this slice.
 */
function createUnavailableAgentCtx(): AgentContext {
  const unavailable = (prop: string | symbol): never => {
    throw new BusinessError("FAILURE_SCHEDULE_WORKER_HOST_UNAVAILABLE", {
      operation: `agentCtx.${String(prop)}`,
    });
  };
  return new Proxy({} as AgentContext, {
    get: (_target, prop) => unavailable(prop),
    set: (_target, prop) => unavailable(prop),
    has: (_target, prop) => unavailable(prop),
  });
}

/**
 * The stored schedules as SDK-shaped alarm items: the same mapping
 * the routes already use for stored rows, so the alarms port joins
 * them with the records exactly as it joins live alarms. A stored
 * record has no live alarm, so it carries no next-run time — the
 * SDK Schedule union requires `time` on every variant, hence the
 * narrow cast; the alarms port only reads the alarm-like fields
 * (id, callback, type, cron/intervalSeconds, payload).
 */
async function listWorkerSchedules(
  env: Env,
  criteria?: ScheduleCriteria,
): Promise<Schedule<unknown>[]> {
  const store = createD1UnifiedSchedulePorts({ d1: env.AGENT_DB }).unifiedSchedules;
  const items = (await store.list()).map((record) =>
    unifiedRecordToAgentSdkScheduleItem(record),
  );
  const filtered = items.filter((item) => {
    if (criteria?.id !== undefined && item.id !== criteria.id) return false;
    if (criteria?.type !== undefined && item.type !== criteria.type) return false;
    // A time range can only place items that carry a next-run time;
    // a stored record without one is kept — there is no live alarm
    // to prove it falls outside the range.
    if (criteria?.timeRange !== undefined && item.time !== undefined) {
      const t = item.time * 1000;
      if (criteria.timeRange.start !== undefined && t < criteria.timeRange.start.getTime())
        return false;
      if (criteria.timeRange.end !== undefined && t > criteria.timeRange.end.getTime())
        return false;
    }
    return true;
  });
  return filtered as unknown as Schedule<unknown>[];
}

async function getWorkerSchedule(
  env: Env,
  id: string,
): Promise<Schedule<unknown> | undefined> {
  const store = createD1UnifiedSchedulePorts({ d1: env.AGENT_DB }).unifiedSchedules;
  const record = await store.get(id);
  if (!record) return undefined;
  return unifiedRecordToAgentSdkScheduleItem(record) as unknown as Schedule<unknown>;
}

/**
 * Build the schedules context for the Worker handler: typed, with
 * reads from the D1 unified store and fail-closed stubs for the
 * live-alarm operations that still belong to the agent host.
 */
export function createWorkerSchedulesRouteContext(input: {
  env: Env;
  userLogin: string;
  audit: SchedulesRouteDeps["audit"];
}): SchedulesRouteDeps {
  const { env, userLogin, audit } = input;
  return {
    env,
    agentCtx: createUnavailableAgentCtx(),
    audit,
    listSchedules: (criteria) => listWorkerSchedules(env, criteria),
    cancelSchedule: async () => workerHostUnavailable("cancellation"),
    getScheduleById: (id) => getWorkerSchedule(env, id),
    schedule: async () => workerHostUnavailable("arming"),
    scheduleEvery: async () => workerHostUnavailable("arming"),
    getScreenerExecutionContext: async () => ({ userLogin }),
    autonomousMarketScreen: async () => workerHostUnavailable("autonomousMarketScreen"),
    autoRenewETradeTokens: async () => workerHostUnavailable("autoRenewETradeTokens"),
    creatableScheduleCallbacks: CREATABLE_SCHEDULE_CALLBACKS,
    accountScopedScheduleCallbacks: ACCOUNT_SCOPED_SCHEDULE_CALLBACKS,
    runScheduleCallback: async () => workerHostUnavailable("runScheduleCallback"),
  };
}

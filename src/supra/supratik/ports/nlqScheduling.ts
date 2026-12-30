/**
 * SupraTik ports — NLQ scheduling port (#7406 slice B).
 *
 * Moved verbatim from src/supra/supravia/core/copilotPorts.ts into the
 * SupraTik capability home (COO owns SupraTik; CFO optimizing).
 * Behaviour unchanged; only the code home moved. The stock-screen
 * and social-brief NLQ ports are product ports and stay with the
 * orchestrator.
 *
 * Gang of Four patterns, named explicitly:
 * - Proxy: `ScheduledAgentScheduleStub` is the remote scheduler
 *   stub — a typed stand-in for the ScheduledAgent host's SDK
 *   scheduler surface, so callers arm/list/cancel through the
 *   proxy without holding the host.
 * - Adapter: `nlqSchedulingPort` adapts the SDK scheduler surface
 *   (schedule/scheduleEvery/cancelSchedule/listSchedules) to the
 *   narrow `NLQSchedulingPort` interface the NLQ executor
 *   consumes.
 * - Facade: this module is exported only through the capability
 *   Facade — the `@supra/tik` barrel (../index.ts via ./index.ts).
 *   External consumers address the barrel, never this file.
 */
import type { ScheduleOptions } from "agents";
import type { AgentScheduleItem } from "../../../types";
import type { NLQSchedulingPort } from "../../../agents/nlq";
import type { SchedulesRouteDeps } from "../doors/schedulesHandler";
import type { UniversalEnvContext } from "../../../config/environment";
import type { ExecutionContext } from "@supra/sec/doors/executionContext";

/**
 * Issue #3121 (SupraTik phase 1, item 7) — Proxy pattern: the SDK
 * scheduler surface on ScheduledAgent "default", as a typed remote
 * stub. The orchestrator's NLQ scheduling port arms through it
 * (remote arming): NLQ-created schedules land on the scheduler
 * host, where the callbacks resolve (item 2). The five methods are
 * the Agent base-class scheduler surface, already abstracted by
 * SchedulesRouteDeps (callback as a plain string — no `keyof this`
 * cast needed at the call site). Type-only import of the routes
 * context: no runtime cycle.
 */
export type ScheduledAgentScheduleStub = Pick<
  SchedulesRouteDeps,
  "listSchedules" | "getScheduleById" | "cancelSchedule" | "schedule" | "scheduleEvery"
>;

/**
 * The scheduler surface the Adapter binds. Callers pass their full
 * NLQ ports context; only these four members are read.
 */
export interface NlqSchedulingPortDeps {
  schedule: (
    when: Date | number | string,
    callback: string,
    payload?: unknown,
    options?: ScheduleOptions,
  ) => Promise<unknown>;
  scheduleEvery: (intervalSeconds: number, callback: string, payload?: unknown) => Promise<unknown>;
  cancelSchedule: (id: string) => Promise<boolean>;
  listSchedules: () => Promise<unknown[]>;
}

/**
 * Issue #109: Adapter pattern — binds the Cloudflare Agents
 * scheduling API into the narrow port the NLQ executor consumes,
 * so schedules created/listed/cancelled from natural language are
 * real SDK schedules with real ids.
 *
 * Issue #108: the bindings call the typed Agent methods directly —
 * schedule/scheduleEvery/cancelSchedule/listSchedules are typed
 * members of the Agent base class, so the old `(this as any)` +
 * typeof-guard layer is gone. The port receives callback names as
 * plain strings from NLQ plan parsing; the narrow `as keyof this`
 * assertion is the one cast that remains, because the SDK signature
 * requires a method-name key. It cannot fabricate success: an
 * unknown name makes the SDK call throw, and the NLQ executor
 * converts any throw into an honest failure reply.
 */
export function nlqSchedulingPort(
  // #6983: the composed pair leads every handler signature. This
  // function reads no mode values and no identity, so the pair is
  // unused here.
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: NlqSchedulingPortDeps,
): NLQSchedulingPort {
  void execution;
  void universal;
  return {
    schedule: async (when, callback, payload, options) =>
      (await deps.schedule(when, callback, payload, options)) as AgentScheduleItem,
    scheduleEvery: async (intervalSeconds, callback, payload) =>
      (await deps.scheduleEvery(intervalSeconds, callback, payload)) as AgentScheduleItem,
    cancelSchedule: async (id) => await deps.cancelSchedule(id),
    listSchedules: async () => (await deps.listSchedules()) as AgentScheduleItem[],
  };
}

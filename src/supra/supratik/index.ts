/**
 * SupraTik — the scheduling capability (#7215, #6861).
 *
 * The ONLY importable entry for the capability (decision 12,
 * docs/architecture/design/single-registry-module-resolution.md):
 * consumers address `@supra/tik`, never a file inside this tree.
 * Everything inside can be reorganized behind this barrel;
 * nothing outside ever imports an internal file.
 *
 * The capability's shape:
 * - ports/ — the engine's seams (tick dispatch, budget check,
 *   D1 schedule store, D1 run ledger). The engine never calls a
 *   Durable Object, never reads `ctx.storage`, never touches an
 *   `*_AGENT` binding, never arms an alarm — the host adapter
 *   wires the ports, the engine only consumes them.
 * - adapters/ — D1 first (production), DO deprecated (the drain).
 * - config/ — the externalized configuration, one home per value.
 * - core/ — the direct doors: callbacks, research, copilot,
 *   retention, tick, tickEngine (the portable goal-tick
 *   loop, #7603), audit, jobs, goals, autopilot.
 * - doors/ — schedules routes, discrete-job dispatch, MCP.
 *
 * The DO host stays in this slice (dispatcher move deferred):
 * the ScheduledAgent DO class is a thin host adapter
 * (alarm()/fetch() → engine with DO-wired ports for now); data
 * flows through the D1 adapters. The non-scheduling pieces
 * (copilot cycle, autopilot evaluate, NLQ ports, A2A, budget
 * checks) move out to their owning capabilities/services — the
 * core modules here are the direct doors those moves land on.
 */
export * from "./ports";
/**
 * The D1 adapters are exported through the ports above (same
 * functions, same homes) — re-exporting `./adapters` wholesale
 * would collide on `createD1UnifiedSchedulePorts` and silently
 * drop it from the barrel. The barrel therefore names the
 * adapter exports that live ONLY in the adapters: the D1
 * discovery-family factories and the deprecated DO adapters.
 */
export {
  createD1DiscoveryRunDb,
  createD1IndexListStore,
  createD1IvHistoryDb,
  createD1ScanRunDb,
} from "./adapters/d1";
export {
  createDeprecatedDoBudgetCheckPort,
  createDeprecatedDoTickDispatchPort,
  DoSqliteUnifiedScheduleStore,
} from "./adapters/do";
export * from "./config";
export * from "./core/callbacks";
export * from "./core/research";
export * from "./core/copilot";
export * from "./core/retention";
export * from "./core/tick";
export * from "./core/tickEngine";
export * from "./core/audit";
export * from "./core/jobs";
export * from "./core/goals";
export * from "./core/autopilot";
export * from "./core/feedSchedules";
export * from "./doors/schedules";
export * from "./doors/jobs";
export * from "./doors/mcp";
export {
  retireAsyncJobAlarms,
  retireAsyncJobAlarmsOnStart,
  ASYNC_JOB_ALARM_CALLBACKS,
  AsyncJobRecoveryResultSchema,
  AsyncJobAlarmRetirementSchema,
  type AsyncJobRecoveryResult,
  type AsyncJobAlarmRetirement,
  type AsyncJobAlarmRetirementHost,
  type AsyncJobAlarmRetirementOnStartHost,
} from "./asyncJobAlarmRetirement";
export { createLazyScheduledAgentStub } from "./scheduledAgentDoor";
export {
  SUPRATIK_ASYNC_JOB_ALARM_OPERATIONS,
  SupraTikAsyncJobAlarmCatalogueSchema,
  supraTikAsyncJobAlarmCatalogue,
  SUPRATIK_REGISTRY_ENTRY,
  type SupraTikAsyncJobAlarmCatalogue,
} from "./supratikCatalogue";

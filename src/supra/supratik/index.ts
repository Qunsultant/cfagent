/**
 * SupraTik — the scheduling capability (#7215, #6861).
 *
 * The ONLY importable entry for the capability (decision 12,
 * docs/architecture/solution/single-registry-module-resolution.md):
 * consumers address `@supra/tik`, never a file inside this tree.
 * Everything inside can be reorganized behind this barrel;
 * nothing outside ever imports an internal file.
 *
 * The capability's shape:
 * - ports/ — the engine's seams (tick dispatch, budget check,
 *   D1 schedule store, D1 run ledger, and the ScheduledAgent
 *   host port, #7606). The engine never calls a Durable Object,
 *   never reads DO storage, never touches an `*_AGENT` binding,
 *   never arms an alarm — the host adapter wires the ports, the
 *   engine only consumes them.
 * - adapters/ — D1 first (production), DO deprecated (the
 *   drain), the DO host adapter that wires the extracted
 *   services to the ScheduledAgent DO, and the deprecated
 *   orchestrator delegations (never deleted).
 * - config/ — the owned configuration, physically in-folder:
 *   job catalogue, built-in goals, system schedules (JSON +
 *   readers), schedule modes/vocabularies, and firing guards,
 *   behind the client-safe `@supra/tik/config` entry; plus the
 *   host config/types the agent file no longer owns (#7606).
 * - core/ — the deterministic services: tick/tickEngine,
 *   callbacks and callback execution, goals/stores, synthesized
 *   schedules, approvals, agentic loop, watchdog, service triggers,
 *   async jobs, settings, contexts, research, copilot,
 *   retention, audit, jobs, autopilot.
 * - doors/ — schedules routes, discrete-job dispatch, MCP,
 *   pipeline delegates, request hosting, research/report,
 *   A2A, NLQ, and the ScreenerAgent door.
 *
 * The ScheduledAgent DO class is a thin wrapper (#7606): it
 * installs delegates into these services and owns nothing
 * deterministic. Residency, stated plainly: until the firer
 * cutover (#7604), the alarm plane (#7605), and host
 * retirement (#7607) — all owner-gated — alarm/RPC-invoked
 * service code still executes in the DO isolate, and DO
 * storage/SQL/settings/ORM surfaces still arrive through the
 * host adapter. The extraction makes those swaps wiring
 * changes, not rewrites.
 */
export * from "./ports";
// Data-ports home move (2026-12-23): the unified schedule store,
// settings/tick/pending/tikGoal adapters and the chain schedule
// ports/projection/authority/status door live in this capability;
// external consumers address them only through this barrel.
export * from "./adapters/d1UnifiedScheduleAdapter";
export * from "./adapters/inMemoryUnifiedScheduleAdapter";
export * from "./adapters/unifiedScheduleIndexSchema";
export * from "./adapters/d1ScheduleSettings";
export * from "./adapters/d1AgentScheduleLoopSettingsAdapter";
export * from "./adapters/d1ScheduleTickHistoryAdapter";
export * from "./adapters/d1PendingScheduleApprovalsAdapter";
export * from "./adapters/tikGoalStore";
export * from "./adapters/createChainSchedulePorts";
export * from "./adapters/d1ChainScheduleAdapter";
export * from "./adapters/inMemoryChainScheduleAdapter";
export * from "./core/chainScheduleProjection";
export * from "./core/chainAuthority";
export * from "./core/researchTaskHeartbeat";
export * from "./doors/chainStatusRoute";
/**
 * The D1 adapters are exported through the ports above (same
 * functions, same homes) — re-exporting `./adapters` wholesale
 * would collide on `createD1UnifiedSchedulePorts` and silently
 * drop it from the barrel. The barrel therefore names the
 * adapter exports that live ONLY in the adapters: the D1
 * discovery-family factories, the D1 budget/tick adapters, the
 * DO host adapter, and the deprecated delegations.
 */
export {
  createD1DiscoveryRunDb,
  createD1IndexListStore,
  createD1IvHistoryDb,
  createD1ScanRunDb,
} from "./adapters/d1";
export { createD1BudgetCheckPort, createFailClosedTickDispatchPort } from "./adapters/do";
export {
  createScheduledServiceRuntime,
  scheduledAgentService,
  SCHEDULED_AGENT_SERVICE_METHODS,
} from "./adapters/serviceRuntime";
export {
  createWorkerScheduledRuntime,
  createWorkerScheduledHostPort,
  WORKER_SCHEDULED_HOST_SESSION_ID,
} from "./adapters/workerHost";
export { scheduledAgentBudgetService } from "./adapters/budget";
export * from "./config";
/**
 * Host config/types (#7606) and the managed floor resolver keep
 * their barrel names here, not in `./config`: the config entry is
 * client-safe pure config, host wiring and the managed-settings
 * service are not.
 */
export {
  SCHEDULED_AGENT_AUDIT_ACTOR,
  boundedPipelineHostStartupLeg,
  type ActiveAgenticLoop,
  type AgenticLoopRunOutcome,
  type AgenticLoopStopReason,
  type ScheduledAgentCronOpts,
} from "./config/host";
export { resolveEffectiveScheduleFloor } from "../../services/scheduleControls";
export * from "./config/agentScheduleLoopSettings";
export * from "./core/callbacks";
export * from "./core/research";
export * from "./core/copilot";
export * from "./core/retention";
export * from "./core/tick";
export { createWorkerTickFetch } from "./core/workerTick";
export * from "./core/tickEngine";
export * from "./core/audit";
export * from "./core/jobs";
export * from "./core/goals";
export * from "./core/autopilot";
export * from "./core/feedSchedules";
/** Feed schedule interval declaration — SupraTik owns schedules (slice A). */
export * from "./config/feedScheduleDeclaration";
export { scheduledAgentStoresService } from "./core/stores";
export { scheduledAgentWatchdogService } from "./core/watchdog";
export { scheduledAgentServiceTriggerService } from "./core/serviceTriggers";
export * from "./core/declaredTaskObserve";
// Schedule maintenance (#7406): generic maintenance lifecycle
// (Template Method arm/adopt, record-builder Strategy, D1 Adapter)
// behind this barrel Facade; product screener context/broker
// binding stays in the orchestrator, delegating.
export * from "./core/scheduleMaintenance";
export { createD1ScheduleAlarms, isD1AlarmRecord, d1RecordToAlarm } from "./adapters/d1Alarms";
export {
  fireDueUnifiedSchedules,
  type UnifiedFirerDeps,
  type UnifiedFirerResult,
} from "./core/fireDueUnifiedSchedules";
export { dispatchScheduleCallbackFromWorker } from "./core/dispatchScheduleCallback";
export { scheduledAgentContextsService } from "./core/contexts";
export { scheduledAgentAsyncJobsService } from "./core/asyncJobsHost";
export { scheduledAgentSettingsService } from "./core/settings";
export { scheduledAgentCallbackDepsService } from "./core/callbackDeps";
export { scheduledAgentCallbackExecutionService } from "./core/callbackExecution";
export { scheduledAgentAgenticLoopService } from "./core/agenticLoop";
export { scheduledAgentGoalExecutionService } from "./core/goalExecution";
export { scheduledAgentSynthesizedService } from "./core/synthesized";
export { scheduledAgentApprovalsService } from "./core/approvals";
export * from "./doors/schedules";
export * from "./core/goalScheduleService";
export * from "./doors/scheduledA2aDispatch";
export * from "./doors/scheduledGoalsDoor";
export * from "./doors/jobs";
export * from "./doors/mcp";
export { scheduledAgentPipelineService } from "./doors/pipeline";
export { scheduledAgentRequestService } from "./doors/request";
export { scheduledAgentResearchService } from "./doors/research";
export { scheduledAgentA2aService } from "./doors/a2a";
export { scheduledAgentNlqService } from "./doors/nlq";
export { scheduledAgentScreenerService } from "./doors/screener";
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
} from "./core/asyncJobAlarmRetirement";
export {
  SUPRATIK_ASYNC_JOB_ALARM_OPERATIONS,
  SupraTikAsyncJobAlarmCatalogueSchema,
  supraTikAsyncJobAlarmCatalogue,
  SUPRATIK_REGISTRY_ENTRY,
  type SupraTikAsyncJobAlarmCatalogue,
} from "./supratikCatalogue";

// Orchestrator schedule* move (#8303 slice C): callback allow-lists,
// run recording, missed-schedule watchdog, scheduler census, alarm
// inventory, fire-time binding guard, agent-schedule executor deps,
// callback contract types, and the scheduled A2A dispatch door live
// in the capability home. Rider callback bodies stay with owners.
export * from "./core/scheduleCallbacks";
export * from "./core/scheduleCallbackTypes";
export * from "./core/scheduleCallbackRunRecords";
export * from "./core/scheduleWatchdog";
export * from "./core/schedulerCensus";
export * from "./core/alarmInventory";
export * from "./core/scheduleBindingGuard";
export * from "./core/agentScheduleExecutor";

// One-schema doors (#7853): registry SSOT generating API + MCP.
export * from "./doors/operations";
/** Built-in scheduled goals (#7827): seed definitions consume through the barrel only. */
export { getBuiltinScheduledGoals } from "./config/builtinScheduledGoals";
/** Seed areas (#7951): SupraReg seeding consumes through the barrel only. */
export { SEED_AREAS as SUPRATIK_SEED_AREAS } from "./seeds/index";
// Callback dispatch (#7614 architecture conformance): cross-capability
// scheduled handlers resolve dispatch through this barrel, never a deep
// core import.
export { auditCallbackDenial, resolveCallbackDispatch } from "./core/callbackDispatch";

// Schedule-channel flag values (#7665 slice 1): the flags gate
// SupraTik channels, so their values/authorization live here;
// resolution mechanism is SupraSet (@supra/set).
export * from "./core/scheduleChannelFlags";

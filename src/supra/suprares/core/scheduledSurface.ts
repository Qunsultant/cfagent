/**
 * Narrow scheduled entry (@supra/res/scheduled) — cycle evidence
 * (#7614 architecture conformance): SupraTik contexts/triggers and
 * the scheduled-callback facade importing the full @supra/res
 * barrel cycle through the scheduled handlers back into SupraTik
 * and TDZ-fail at load. This entry re-exports only the scheduled
 * screener surface; the barrel remains the public surface.
 * ScreenerDoors stays type-only (#5828 client-bundle boundary).
 */
export {
  getScreenerExecutionContext,
  migrateLegacyScreenSchedules,
  removeUnownedBaselineSchedules,
  ensureIvHistoryCollectionRecord,
  ensureStrategyScanSchedule,
  resolveScheduledLogin,
  SCREENER_EXECUTION_CONTEXT_KEY,
  LEGACY_SCHEDULE_MIGRATION_KEY,
  STRATEGY_SCAN_CRON,
  type ScheduleMaintenanceDeps,
  type ScheduledAgentMaintenanceStub,
  type ScreenerExecutionContext,
} from "./screenerBaselineBinding";
export {
  STOCK_COPILOT_SCHEDULE,
  recordCopilotCycleFiringAttempt,
  runStockCopilotCycleCore,
  declareStockCopilotTasks,
  type CopilotCycleExecutionArgs,
  type ScheduledTasksCopilotDeps,
} from "./stockCopilotCycle";
export {
  declareStrategyScanObserveTasks,
  type ScheduledTasksObserveDeps,
} from "./strategyScanObserve";
export type { ScreenerRunRequest } from "../ports/screenerPorts";
export type { ScreenerDoors } from "./screenerService";

/**
 * SupraTik config — the scheduling capability's owned configuration,
 * physically inside the capability folder (folder-move slice A).
 *
 * One home per value, behind this barrel, addressed externally as
 * `@supra/tik/config`. This entry is client-safe by construction:
 * every module below is a pure config reader/resolver (JSON data,
 * env-var resolvers, vocabularies) with no Worker, DOM, node, host,
 * or service imports — the client bundle (create-form picker,
 * schedules home) imports this entry directly, never the full
 * `@supra/tik` estate barrel.
 *
 * - Catalogue data: the built-in scheduled goals
 *   (`builtin-scheduled-goals.json` + `builtinScheduledGoals.ts`,
 *   #4253), and the system schedules (`system-schedules.json` +
 *   `systemSchedules.ts`, #7420). SupraTik config is capability
 *   data; the platform catalogue remains SupraReg.
 * - Modes/vocabularies: schedule list/row/source/sections and the
 *   run-ledger kinds.
 * - Guards/gates: due guard, firing kill-switch, firing-rate alert,
 *   frequency floor, paused trigger, start-paused, heartbeat
 *   watchdog, missed-schedule grace, goal-run retention,
 *   scheduled-job alert threshold, stale async-job reap policy.
 *
 * The ScheduledAgent host config/types (`./host.ts`, #7606) are NOT
 * re-exported here — host wiring is not client-safe config; the
 * capability barrel (`../index.ts`) names those exports directly.
 */
export * from "./builtinScheduledGoals";
export * from "./systemSchedules";
export * from "./scheduleListModes";
export * from "./scheduleRowModes";
export * from "./scheduleSourceModes";
export * from "./scheduleSections";
export * from "./runLedgerModes";
export * from "./scheduleDueGuard";
export * from "./scheduleFiringKillSwitch";
export * from "./scheduleFiringRateAlert";
export * from "./scheduleFrequencyFloor";
export * from "./schedulePausedTrigger";
export * from "./scheduleStartPaused";
export * from "./heartbeatWatchdog";
export * from "./missedScheduleAlert";
export * from "./goalRunRetention";
export * from "./scheduledJobAlert";
export * from "./staleAsyncJobReap";
// The job catalogue reader is NOT aggregated here: it is homed in
// SupraFlo (`src/supra/supraflo/core/jobCatalogue.ts`, merged
// slice) and imports the trading client; catalogue consumers
// import that home directly. The agent schedule loop settings
// (`./agentScheduleLoopSettings.ts`) likewise keep their barrel
// names on the capability barrel, not this client-safe entry.

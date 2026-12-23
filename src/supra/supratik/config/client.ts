/**
 * SupraTik config — the light, client-safe entry (`@supra/tik/config`,
 * #7585 owned-code move slice 1).
 *
 * The scheduling capability's externalized configuration now lives
 * inside its folder (`src/supra/supratik/config/`): the one job
 * catalogue (`job-catalogue.json`, capability config data — not the
 * SupraReg platform catalogue, and conforming to the #8116 generated
 * catalogue direction as its capability-definition input), the
 * builtin-goals and system-schedules seed files, and every schedule
 * config mode/gate reader that used to sit in `src/config/`.
 *
 * Consumers outside the folder import this entry, never a file
 * inside the tree and never the full `@supra/tik` barrel: the barrel
 * pulls the engine/doors graph, which cycles back into the pipeline
 * and client graphs (scheduleKinds header, #7523). This entry
 * re-exports only the pure config modules — no host config
 * (`./host`, observability/tap wiring), no server-only catalogue
 * resolution (`./jobCatalogueResolution`, which imports the
 * management service and is exported from the main barrel), and no
 * schedule-controls service. Nothing here touches the Worker, the
 * DOM, or node APIs, so the client bundle may import it.
 */
// The job catalogue is NOT here: its broker-registry import
// (src/trading) reaches schedule services that read pure config at
// top level, so it rides its own light entry
// (`@supra/tik/catalogue`, ./catalogue.ts). Pure-config consumers
// never pull the trading graph; no evaluation-order cycle forms.
export * from "./builtinScheduledGoals";
export * from "./systemSchedules";
export * from "./scheduleListModes";
export * from "./scheduleSourceModes";
export * from "./scheduleSections";
export * from "./scheduleRowModes";
export * from "./heartbeatWatchdog";
export * from "./goalRunRetention";
export * from "./missedScheduleAlert";
export * from "./scheduleDueGuard";
export * from "./scheduleFiringKillSwitch";
export * from "./scheduleFiringRateAlert";
export * from "./scheduleFrequencyFloor";
export * from "./schedulePausedTrigger";
export * from "./scheduleStartPaused";
export * from "./scheduledJobAlert";
export * from "./cronV2";

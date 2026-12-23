/**
 * SupraTik config (#7215, #7585 slice 1) — the scheduling
 * capability's externalized configuration, one home per value,
 * now physically inside the capability folder.
 *
 * - Catalogue/config modules: the one job catalogue, builtin
 *   goals, system schedules, schedule list/source/section/row
 *   modes, and every firing gate reader (heartbeat, retention,
 *   missed-schedule grace, due guard, kill switch, firing-rate
 *   alert, frequency floor, paused trigger, start-paused,
 *   scheduled-job alert, cron evaluation) — re-exported through
 *   the light client-safe entry (`./client`, `@supra/tik/config`)
 *   so outside consumers never pull the engine graph.
 * - Host config/types (#7606): cron options, audit actor,
 *   agentic-loop types, bounded startup leg (./host.ts). The
 *   agent file owns no config. Host stays out of the light entry.
 * - Catalogue resolution (`./jobCatalogueResolution`) is
 *   server-only (imports the management service); it is exported
 *   from the main barrel, not from here or the light entry, so
 *   no config -> service -> config cycle can form.
 */
export * from "./client";
export * from "./catalogue";
export {
  SCHEDULED_AGENT_AUDIT_ACTOR,
  boundedPipelineHostStartupLeg,
  type ActiveAgenticLoop,
  type AgenticLoopRunOutcome,
  type AgenticLoopStopReason,
  type ScheduledAgentCronOpts,
} from "./host";

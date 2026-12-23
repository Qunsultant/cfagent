/**
 * SupraTik config (#7215) — the scheduling capability's
 * externalized configuration, one home per value (no literals in
 * the engine; SupraSet owns the values, this module owns the
 * address).
 *
 * - Schedule floor / start-paused / paused-trigger: the firing
 *   gates every schedule reads (src/services/scheduleControls).
 * - Goal-run retention caps: how many run rows + tick rows a goal
 *   keeps (src/config/goalRunRetention).
 * - Missed-schedule grace: the watchdog's late-fire window
 *   (src/config/missedScheduleAlert).
 * - Heartbeat: the alarm cadence + origin (src/config/heartbeatWatchdog).
 * - Built-in goals: the seeded goal catalogue (src/config/builtinScheduledGoals).
 * - Host config/types (#7606): cron options, audit actor,
 *   agentic-loop types, bounded startup leg (./host.ts). The
 *   agent file owns no config.
 */
export { resolveEffectiveScheduleFloor } from "../../../services/scheduleControls";
export {
  GOAL_RUN_JOB_RUN_RECORD_CAP_ENV_VAR,
  GOAL_RUN_TICK_HISTORY_CAP_ENV_VAR,
  resolveGoalRunJobRunRecordCap,
  resolveGoalRunTickHistoryCap,
} from "../../../config/goalRunRetention";
export { resolveMissedScheduleGraceMs } from "../../../config/missedScheduleAlert";
export { HEARTBEAT_ALARM_CALLBACK } from "../../../config/heartbeatWatchdog";
export { isBuiltinScheduledGoalId } from "../../../config/builtinScheduledGoals";
export {
  SCHEDULED_AGENT_AUDIT_ACTOR,
  boundedPipelineHostStartupLeg,
  type ActiveAgenticLoop,
  type AgenticLoopRunOutcome,
  type AgenticLoopStopReason,
  type ScheduledAgentCronOpts,
} from "./host";
export * from "./agentScheduleLoopSettings";

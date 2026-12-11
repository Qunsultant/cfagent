/**
 * SupraTik doors — schedules (#7215).
 *
 * The schedules route family, mounted on the scheduling host.
 * The routes module is unchanged; only the host changed, so the
 * paths and contracts are the same ones the orchestrator served.
 * This door is the barrel's re-export of that one home — no
 * second route table lives here.
 */
export {
  handleSchedulesRoutes,
  isDelegatedScheduleExecutionPath,
  makeRunScheduleCallback,
  makeScheduleAlarmsPort,
  type SchedulesRouteDeps,
} from "../../../server/routes/handlers/schedules";

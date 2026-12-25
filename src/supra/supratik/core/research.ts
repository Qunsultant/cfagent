/**
 * SupraTik core — research schedule runs (#7215).
 *
 * The direct door for `runResearchSchedule`: the module function
 * `executeResearchScheduleRun` (src/supra/suprares/adapters/researchScheduleRun.ts, via @supra/pub/research) runs IN PROCESS on the firing host
 * through the deps below — no `executeScheduleCallback` RPC.
 * The deps are the REAL research deps, not fail-closed defaults:
 * `getResearchExecutor` stubs the ResearchExecutor DO (the same rule
 * the orchestrator uses — null for a missing/blank/"default"
 * login), and `runResearchAndPublish` is the host's bound publish
 * entry. The engine dispatch runs the job on the workflow
 * residency (R2) via `dispatchResearchEngineRun`, exactly as the
 * manual route does.
 *
 * Known behavior change on a non-orchestrator host (reported in
 * the #7215 PR body, not hidden): the Phase 6 steps
 * (`runScheduledScreeningSteps`) read the `screening.scheduledPaused`
 * flag from the HOST's `mas_settings` — absent on ScheduledAgent,
 * so the flag defaults paused (fail-closed: the steps skip and
 * record a skip in the screening activity log). The research run
 * itself is NOT gated by the flag. The flag needs a shared D1 home
 * (named follow-up) before the steps behave identically on both
 * hosts.
 */
import { researchExecutorForLogin, type ResearchExecutor } from "../../suprares/core/researchExecutor";
import type { Env } from "../../../types";
import { executeResearchScheduleRun, type ResearchScheduleRunDeps } from "@supra/res/research-schedule";
export { executeResearchScheduleRun };
export type { ResearchScheduleRunDeps };

/** The host surface the research schedule run executes against. */
export interface ResearchScheduleRunHost {
  env: ResearchScheduleRunDeps["env"];
  getResearchExecutor: ResearchScheduleRunDeps["getResearchExecutor"];
  getOrm: ResearchScheduleRunDeps["getOrm"];
  readSettingRaw: ResearchScheduleRunDeps["readSettingRaw"];
  writeSetting: ResearchScheduleRunDeps["writeSetting"];
  runResearchAndPublish: ResearchScheduleRunDeps["runResearchAndPublish"];
}

/** Build the research-run deps from the firing host. No DO binding is read here. */
export function createResearchScheduleRunDeps(
  host: ResearchScheduleRunHost,
): ResearchScheduleRunDeps {
  return {
    env: host.env,
    getResearchExecutor: host.getResearchExecutor,
    getOrm: host.getOrm,
    readSettingRaw: host.readSettingRaw,
    writeSetting: host.writeSetting,
    runResearchAndPublish: host.runResearchAndPublish,
  };
}

/**
 * The ResearchExecutor stub rule, shared by both schedule hosts
 * (#2327): no identity, no instance. A missing, blank, or
 * retired-literal login resolves NO stub — callers fail closed
 * on the null — instead of silently landing on the shared
 * `research:default` instance.
 */
export function researchExecutorForHost(
  env: Env,
  userLogin?: string,
): ResearchExecutor | null {
  return researchExecutorForLogin(env, userLogin);
}
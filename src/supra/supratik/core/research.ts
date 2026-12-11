/**
 * SupraTik core — research schedule runs (#7215).
 *
 * The direct door for `runResearchSchedule`: the module function
 * `executeResearchScheduleRun` (src/agents/orchestrator/
 * researchScheduleRun.ts) runs IN PROCESS on the firing host
 * through the deps below — no `executeScheduleCallback` RPC.
 * The deps are the REAL research deps, not fail-closed defaults:
 * `getResearchAgent` stubs the ResearchAgent DO (the same rule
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
import type { ResearchAgent } from "../../../agents/research-agent";
import { actorGateway } from "../../../services/cloudflareActorGateway";
import {
  executeResearchScheduleRun,
  type ResearchScheduleRunDeps,
} from "../../../agents/orchestrator/researchScheduleRun";

export { executeResearchScheduleRun };
export type { ResearchScheduleRunDeps };

/** The host surface the research schedule run executes against. */
export interface ResearchScheduleRunHost {
  env: ResearchScheduleRunDeps["env"];
  getResearchAgent: ResearchScheduleRunDeps["getResearchAgent"];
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
    getResearchAgent: host.getResearchAgent,
    getOrm: host.getOrm,
    readSettingRaw: host.readSettingRaw,
    writeSetting: host.writeSetting,
    runResearchAndPublish: host.runResearchAndPublish,
  };
}

/**
 * The ResearchAgent stub rule, shared by both schedule hosts
 * (#2327): no identity, no instance. A missing, blank, or
 * retired-literal login resolves NO stub — callers fail closed
 * on the null — instead of silently landing on the shared
 * `research:default` instance.
 */
export function researchAgentForLogin(
  namespace: unknown,
  userLogin?: string,
): ResearchAgent | null {
  if (!namespace) return null;
  const trimmed = typeof userLogin === "string" ? userLogin.trim() : "";
  if (!trimmed || trimmed === "default") return null;
  return actorGateway.stub<ResearchAgent>(
    namespace as never,
    `research:${trimmed}`,
  );
}

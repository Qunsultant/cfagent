/** #7798 (Thin Orchestrator slice 5 residual, #7456) — moved from src/agents/orchestrator/researchScheduleRun.ts into SupraPub adapters, beside researchPublish/reportDispatch (#7579); execution unchanged, deps stay injected. Scheduling stays SupraTik — it fires this run, it does not own it. */
/**
 * The `runResearchSchedule` execution core (#7215).
 *
 * Moved unchanged out of `OrchestratorAgent.executeResearchScheduleRun`
 * (the private method it was) so any firing host can run it in
 * process through the deps below — no `executeScheduleCallback` RPC.
 * `OrchestratorAgent.executeScheduleCallback` still calls this module
 * function; `ScheduledAgent` calls it directly with its own deps.
 *
 * The deps are the REAL research deps, not the fail-closed defaults
 * the old ScheduledAgent comment warned about: `getResearchExecutor`
 * stubs the ResearchExecutor DO (the same code the orchestrator uses —
 * a null for a missing/blank/"default" login), and
 * `runResearchAndPublish` is the host's bound publish entry. The
 * engine dispatch runs the job on the workflow residency (R2) via
 * `dispatchResearchEngineRun`, exactly as the manual route does.
 *
 * Known behavior change on a non-orchestrator host (reported in the
 * #7215 PR body, not hidden): the Phase 6 steps
 * (`runScheduledScreeningSteps`) read the `screening.scheduledPaused`
 * flag from the HOST's `mas_settings` — absent on ScheduledAgent, so
 * the flag defaults paused (fail-closed: the steps skip and record
 * a skip in the screening activity log). The research run itself is
 * NOT gated by the flag. The flag needs a shared D1 home (named
 * follow-up) before the steps behave identically on both hosts.
 */
import type { ExecutionContext } from "@supra/sec/doors/executionContext";
import type { UniversalEnvContext } from "../../../config/environment";
import type { DatabaseORM } from "../../../orm";
import type { Env } from "../../../types";
import type { ResearchExecutor } from "../../suprares/core/researchExecutor";
import type { ScheduledCallbackOutcome } from "../../supratik/core/scheduleCallbackTypes";
import { agentDb } from "../../../config/agentDb";
import { createStructuredLogger } from "../../../observability/structuredLogger";
import { createObservabilitySink } from "../../../observability/createObservabilityPorts";
import { dispatchResearchEngineRun } from "../../supraflo/workflows/researchScreenEngine";
import {
  runWithResearchRunId,
  storedResearchLimitsFor,
  storedStageModesFor,
  triggerScheduledResearch,
  type PublishEntry,
  type ResearchRunSelection,
} from "../../../services/researchTriggers";
import { createAgentResearchStepDeps } from "../../supraflo/adapters/researchPipelineJobs";
import { runScheduledScreeningSteps } from "../../../services/scheduledScreeningSteps";

const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "supra/suprapub/researchScheduleRun",
});

/** The host surface the research schedule run executes against. */
export interface ResearchScheduleRunDeps {
  env: Env;
  /** Same stub rule as the orchestrator: null for a missing/blank/"default" login. */
  getResearchExecutor: (login: string) => ResearchExecutor | null;
  getOrm: () => DatabaseORM;
  readSettingRaw: (key: string) => Promise<string | null>;
  writeSetting: (key: string, value: string) => Promise<void> | Promise<void>;
  /**
   * The host's bound publish entry (module `runResearchAndPublish`
   * + host deps). The record shape (not `unknown`): the engine's
   * `execute` leg returns it as the run outcome, so the entry's
   * result must be a record — `PublishEntry<unknown>` leaves the
   * `execute` leg unassignable to the step deps.
   */
  runResearchAndPublish: PublishEntry<Record<string, unknown>>;
}

export async function executeResearchScheduleRun(
  // #6983: the composed pair leads every handler signature.
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ResearchScheduleRunDeps,
  payload: {
    userLogin?: string;
    jobId?: string;
    trigger?: string;
  },
): Promise<ScheduledCallbackOutcome> {
  void execution;
  void universal;
  let outcome: ScheduledCallbackOutcome = { outcome: "skipped", detail: "callback did not run" };
  const userLogin = typeof payload?.userLogin === "string" ? payload.userLogin : "";
  if (!userLogin) {
    structuredLog.warn("orchestrator.unowned_scheduled_research_skipped", {
      message: "[OrchestratorAgent] Skipping unowned scheduled research run.",
    });
    return (outcome = { outcome: "skipped", detail: "unowned scheduled research run" });
  }
  // The publish entry, bound once: the engine's execute leg and the
  // step deps both call it. The trigger contract carries
  // `publication?: unknown`; the method narrows it — the runtime
  // forwards selection verbatim, so the cast only bridges the types.
  const publish = (
    trigger: "manual" | "scheduled",
    login?: string,
    selection?: ResearchRunSelection,
  ) => deps.runResearchAndPublish(trigger, login, selection);
  let success = false;
  let reportId: string | null = null;
  let failureError: string | undefined;
  try {
    // Issue #5975 / #6466 — the owner's stored stage modes + limits
    // win over the deployment carriers for this dispatch, same rule
    // as the manual route.
    const researchConfigSource = {
      getResearchExecutor: (login: string) => deps.getResearchExecutor(login),
    };
    const storedStageModes = await storedStageModesFor(researchConfigSource, userLogin);
    const storedLimits = await storedResearchLimitsFor(researchConfigSource, userLogin);
    const dispatched = await dispatchResearchEngineRun({
      userLogin,
      trigger: "scheduled",
      ...(storedStageModes ? { stageModes: storedStageModes } : {}),
      ...(storedLimits ?? {}),
      d1: agentDb(deps.env),
      env: deps.env as unknown as Record<string, string | undefined>,
      // Issue #6035 (b) — the full env, so a deployment hosting the
      // job-pipeline workflow executes the run durably, one step per stage.
      durableEnv: deps.env as unknown as Env,
      researchDeps: createAgentResearchStepDeps({
        getResearchExecutor: (login) => deps.getResearchExecutor(login),
        runResearchAndPublish: publish,
        trigger: "scheduled",
      }),
      execute: (runCtx) =>
        runCtx
          ? runWithResearchRunId(runCtx.runId, () =>
              triggerScheduledResearch(
                publish,
                userLogin,
                runCtx.feed,
                runCtx.enrich,
                runCtx.deferPublication,
                runCtx.runId,
              ),
            )
          : triggerScheduledResearch(publish, userLogin),
    });
    const dispatchedOutcome = dispatched.outcome as {
      success?: unknown;
      reportId?: unknown;
      state?: unknown;
    };
    success =
      typeof dispatchedOutcome.success === "boolean"
        ? dispatchedOutcome.success
        : dispatchedOutcome.state === "completed";
    reportId =
      typeof dispatchedOutcome.reportId === "string" ? dispatchedOutcome.reportId : null;
  } catch (err) {
    failureError = err instanceof Error ? err.message : String(err);
  }
  // Issue #6503 — the #1096 Phase 6 autonomous steps rode the
  // retired scheduled-tick route; they are the nightly research
  // job's work, so they run here after a successful scheduled
  // run — the same ordering the route had (a failed run never
  // ran them). A Run-now click (payload trigger "triggered") is
  // not a scheduled firing, so it never runs them either, exactly
  // as a manual research run never did. Best-effort: the steps
  // never fail the callback run.
  if (success && payload?.trigger !== "triggered") {
    try {
      await runScheduledScreeningSteps({
        userLogin,
        agent: deps.getResearchExecutor(userLogin),
        orm: deps.getOrm(),
        readSetting: (key) => deps.readSettingRaw(key),
        writeSetting: (key, value) => deps.writeSetting(key, value),
        env: deps.env as unknown as Record<string, string | undefined>,
      });
    } catch {
      // Phase 6 steps are best-effort; the research run already succeeded.
    }
  }
  return (outcome = success
    ? {
        outcome: "success",
        descriptor: reportId ?? "research run published",
      }
    : { outcome: "failure", error: failureError ?? "research run failed" });
}
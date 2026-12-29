/** One-home extraction #7614: scheduledCallbacks -> src/supra/supratik/core/scheduledCallbackHandlers (Facade/Adapter/Strategy seams preserved, deps injected). */
import { screenerEventsQueue } from "../../../config/screenerEventsQueue";
import { appBaseUrl } from "../../../config/envBindings";
import type { TradingMode } from "../../../config/modeSwitch";
import {
  ScheduledTasksService,
  type AutonomousOptionsAnalysisOptions,
  type AutonomousStrategyDiscoveryOptions,
} from "../../../services/scheduledTasks";
import { buildOptionsDiscoveryPorts } from "../../../data/createOptionsDiscoveryPorts";
import { buildDataProviderPorts } from "../../../data/buildDataProviderPorts";
import { defaultStockScreenProvider } from "../../../trading";
import { defaultUniverseId } from "../../../config/defaultUniverse";
import type { ScheduleWatchdogSweepResult } from "../../supratik/core/scheduleWatchdog";
import { resolveScheduledLogin } from "./screenerBaselineBinding";
import { getPipelineDispatcher } from "../../supraflo/doors/pipelineDispatcher";
import { workflowStageId } from "../../supraflo/core/workflowStageSchedule";
import { deliverGatedSlack } from "@supra/pub";
import { recordBlockingAuditAsync } from "@supra/sec/audit/auditChain";
import { auditEventPort } from "@supra/aud";
import type { JobRunOutcome, JobRunTrigger } from "../../../data/jobRunRecordPorts";
import { normalizeJobRunTrigger } from "../../../data/jobRunRecordPorts";
import type { EffectiveModeSource } from "../../../services/scheduledEffectiveMode";
import { createStructuredLogger } from "../../../observability/structuredLogger";
import { createObservabilitySink } from "../../../observability/createObservabilityPorts";
import type { UniversalEnvContext } from "../../../config/environment";
import type {
  ScheduledCallbackBroker,
  ScheduledCallbackOutcome,
} from "../../supratik/core/scheduleCallbackTypes";
import {
  auditCallbackDenial,
  resolveCallbackDispatch,
} from "../../supratik/core/callbackDispatch";
import type { ScheduledCallbacksDeps } from "../../supratik/ports/scheduledCallbackDeps";
import { structuredLog, ETradeEnvironment } from "../../supraexe/core/scheduledTokenRenewal";
import { autonomousMarketScreen } from "./scheduledMarketScreen";
/**
 * Cloudflare Agents Scheduled Callback: Goal-Driven Screen
 * (consolidation C1, issue #1201, epic #1151 R1). Runs the schedule
 * payload's goal/scenario screen through the Phase 0 registry +
 * Phase 3 semantics via ScheduledTasksService.autonomousGoalScreen.
 * Mirrors the autonomousMarketScreen wrapper: the payload login and
 * environment win when present, with the saved execution context as
 * the legacy fallback (#1965); unowned scheduled fires are
 * skipped, and results AND failures are broadcast (issue #112) — the
 * service itself audits, records the canonical report + activity
 * entry, and delivers over the Phase 6 channels when the payload
 * asks. Deliberately no throw: see the failure contract on
 * ScheduledTasksService.
 */
export async function autonomousGoalScreen(
  // #6983: the composed pair leads every handler signature (see resolveCallbackDispatch).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledCallbacksDeps,
  payload?: {
    goalKind?: string;
    direction?: string;
    scenarioId?: string;
    symbols?: string[];
    assetClasses?: ("stocks" | "options")[];
    trigger?: "manual" | "scheduled";
    userLogin?: string;
    environment?: ETradeEnvironment;
    emailTo?: string;
    slackChannel?: string;
    pushToSlack?: boolean;
    /** Consolidation C4 (#1329): stage-chain config from the schedule
     *  payload, forwarded to the service (spread into the service call
     *  below) so a completed goal screen bridges generate + serve. */
    stageChain?: import("../../../types").StageChainConfig;
    /** Issue #2373 (slice C): schedule kind + submission
     *  authorization, carried through the {...payload} spread to
     *  ScheduledTasksService.autonomousGoalScreen (which already
     *  declared these options; the wrapper type did not). Absent
     *  fails closed to recurring at the tick. */
    scheduleKind?: "one_off" | "recurring";
    authorizedAtSubmission?: boolean;
  },
): Promise<ScheduledCallbackOutcome> {
  void execution;
  void universal;
  try {
    await deps.waitUntilStable({ timeout: 30_000 });
  } catch {
    // Continue if timeout or unhandled
  }
  // Issue #2964: outcome stash, same pattern as autonomousMarketScreen.
  let outcome: ScheduledCallbackOutcome = { outcome: "skipped", detail: "callback did not run" };
  const runGoalScreen = async (): Promise<ScheduledCallbackOutcome> => {
    const trigger = payload?.trigger || "scheduled";
    const savedContext = await deps.getScreenerExecutionContext();
    const userLogin = resolveScheduledLogin(payload?.userLogin, savedContext?.userLogin);
    const environment = payload?.environment || savedContext?.environment;
    // #2331 slice 2: dispatch enforcement, before the service. A
    // denied dispatch audits and returns; the unowned scheduled case
    // keeps its existing remove-the-schedule behavior, now audited.
    const dispatch = await resolveCallbackDispatch(execution, universal, deps, userLogin, false);
    if ("denied" in dispatch) {
      auditCallbackDenial(execution, universal, deps, "autonomousGoalScreen", dispatch);
      if (trigger === "scheduled" && dispatch.reason === "NO_IDENTITY") {
        await deps.removeUnownedBaselineSchedules();
        structuredLog.warn("scheduledCallbacks.goal_screen_skipped_no_owner", {
          message: "[OrchestratorAgent] Skipping unowned scheduled goal screen.",
        });
      }
      return (outcome = { outcome: "skipped", detail: `dispatch denied (${dispatch.reason})` });
    }
    const resolvedLogin = dispatch.login;
    const service = new ScheduledTasksService(
      deps.env,
      deps.getOrm(),
      resolvedLogin,
      (await buildOptionsDiscoveryPorts(deps.env)).scanRuns,
      undefined,
      undefined,
      undefined,
      deps.scheduleScreenerFollowups,
      {
        blobStorage: deps.agentCtx.storage as any,
        env: deps.env,
        capturePort: (await buildDataProviderPorts(deps.env)).captures,
      },
      undefined,
      screenerEventsQueue(deps.env),
      undefined,
      undefined,
      undefined,
      {},
    );
    const res = await service.autonomousGoalScreen({
      ...payload,
      userLogin: resolvedLogin,
      environment,
      trigger,
    });
    if ((res as any).skipped) {
      return (outcome = { outcome: "skipped", detail: "service skipped" });
    }
    if (typeof (deps.self as any).broadcast === "function") {
      try {
        (deps.self as any).broadcast(
          JSON.stringify(
            res.success
              ? {
                  type: "goal_screen_alert",
                  title: "Autonomous Goal Screen",
                  success: true,
                  goalKind: res.data?.goalKind || payload?.goalKind,
                  status: res.data?.status,
                  hits: res.data?.hits,
                  taskId: res.data?.taskId,
                  timestamp: res.timestamp,
                }
              : {
                  type: "goal_screen_alert",
                  title: "Autonomous Goal Screen Failed",
                  success: false,
                  goalKind: payload?.goalKind,
                  error: res.error,
                  timestamp: res.timestamp,
                },
          ),
        );
      } catch {
        // Non-critical broadcast error
      }
    }
    // Issue #2964: the run's outcome for the recording wrapper.
    return (outcome = res.success
      ? {
          outcome: "success",
          descriptor:
            `goal screen ${res.data?.goalKind || payload?.goalKind || ""} ${res.data?.status || ""} (hits: ${res.data?.hits ?? 0})`.trim(),
        }
      : { outcome: "failure", error: res.error ?? "goal screen failed" });
  };

  if (typeof (deps.self as any).keepAliveWhile === "function") {
    await (deps.self as any).keepAliveWhile(runGoalScreen);
  } else {
    await runGoalScreen();
  }
  return outcome;
}

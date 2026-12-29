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
import { structuredLog } from "../../supraexe/core/scheduledTokenRenewal";
import { autonomousMarketScreen } from "./scheduledMarketScreen";
import { autonomousOptionsAnalysis } from "./scheduledOptionsAnalysis";
/**
 * Cloudflare Agents Scheduled Callback: Scheduled Strategy Discovery
 * (issue #126, PR-E). Re-runs the schedule payload's SAVED
 * StrategyRequests verbatim through the discovery pipeline and
 * persists the run (SqlDiscoveryRunStore) for the panel to read
 * back. Mirrors the autonomousOptionsAnalysis wrapper: the payload
 * login and environment win when present, with the saved execution
 * context as the legacy fallback (#1965); unowned
 * scheduled fires are skipped, duplicate fires within the same
 * minute slot for the same saved-request set are suppressed, and
 * results AND failures are broadcast (issue #112) — the service
 * itself audits and records the session message. Deliberately no
 * throw: see the failure contract on ScheduledTasksService.
 */
export async function autonomousStrategyDiscovery(
  // #6983: the composed pair leads every handler signature (see resolveCallbackDispatch).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledCallbacksDeps,
  payload?: AutonomousStrategyDiscoveryOptions,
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
  const runDiscovery = async (): Promise<ScheduledCallbackOutcome> => {
    const savedContext = await deps.getScreenerExecutionContext();
    const userLogin = resolveScheduledLogin(payload?.userLogin, savedContext?.userLogin);
    const environment = payload?.environment || savedContext?.environment;
    // #2331 slice 2: dispatch enforcement, before the slot logic, so a
    // denied dispatch writes no slot keys and constructs no service.
    // The unowned non-manual case keeps its existing remove behavior,
    // now audited; a denied service dispatch preserves the schedule.
    const dispatch = await resolveCallbackDispatch(execution, universal, deps, userLogin, false);
    if ("denied" in dispatch) {
      auditCallbackDenial(execution, universal, deps, "autonomousStrategyDiscovery", dispatch);
      if (payload?.trigger !== "manual" && dispatch.reason === "NO_IDENTITY") {
        await deps.removeUnownedBaselineSchedules();
        structuredLog.warn("scheduledCallbacks.strategy_discovery_skipped_no_owner", {
          message: "[OrchestratorAgent] Skipping unowned scheduled strategy discovery.",
        });
      }
      return (outcome = { outcome: "skipped", detail: `dispatch denied (${dispatch.reason})` });
    }
    const resolvedLogin = dispatch.login;
    if (payload?.trigger !== "manual") {
      // Duplicate-fire suppression, keyed on the saved-request set
      // (not a thesis): the same schedule re-firing inside one
      // minute slot is a platform duplicate; a different request
      // set in the same minute is a different run and proceeds.
      // Issue #533: profile-derived payloads carry no requests —
      // the slot keys on the derived identity (input model, symbol
      // source, profile) instead, so two different derived
      // schedules in the same minute never suppress each other.
      // Saved-request payloads hash exactly as before. Issue #534:
      // no-view payloads carry no requests either — their
      // constraint sets join the key the same way (absent on the
      // other models, where JSON.stringify drops the key and the
      // hash is unchanged).
      const slot = new Date().toISOString().slice(0, 16);
      const requestsJson = JSON.stringify(
        payload?.requests ?? {
          inputModel: payload?.inputModel,
          symbols: payload?.symbols,
          watchlistName: payload?.watchlistName,
          profileId: payload?.profileId,
          constraintSets: payload?.constraintSets,
        },
      );
      let hash = 0;
      for (let i = 0; i < requestsJson.length; i++) {
        hash = ((hash << 5) - hash + requestsJson.charCodeAt(i)) | 0;
      }
      const slotKey = `${resolvedLogin}:${slot}:${(hash >>> 0).toString(36)}`;
      deps.scheduledDiscoverySlots ??= new Set<string>();
      if (deps.scheduledDiscoverySlots.has(slotKey)) {
        return (outcome = { outcome: "skipped", detail: "duplicate minute slot (in-memory)" });
      }
      if (deps.scheduledDiscoverySlots.size > 32) deps.scheduledDiscoverySlots.clear();
      deps.scheduledDiscoverySlots.add(slotKey);
      const key = `discovery:scheduled:last-slot:${(hash >>> 0).toString(36)}`;
      const last = await deps.agentCtx.storage.get<{ slot: string; userLogin: string }>(key);
      if (last?.slot === slot && last?.userLogin === resolvedLogin) {
        structuredLog.warn("scheduledCallbacks.strategy_discovery_duplicate_suppressed", {
          message: `[OrchestratorAgent] Suppressing duplicate scheduled strategy discovery in ${slot}Z`,
          slot,
        });
        return (outcome = { outcome: "skipped", detail: "duplicate minute slot (persistent)" });
      }
      await deps.agentCtx.storage.put(key, { slot, userLogin: resolvedLogin });
    }
    // Issue #1661: platformDeps threads the DO storage handle so scheduled
    // discovery listings fetch live + capture (behavior change from the
    // missing-seam throw — disclosed, Q3).
    // Issue #6926 (migration 0100) — the discovery-run store comes
    // from the same env-aware build as scanRuns: D1 whenever
    // AGENT_DB is bound, so scheduled discovery writes land in the
    // D1 run ledger (and the Discovery panel reads them back).
    // Issue #7402 (S3) — the profile store comes from the same
    // build: D1 whenever AGENT_DB is bound.
    const discoveryPorts = await buildOptionsDiscoveryPorts(deps.env);
    const service = new ScheduledTasksService(
      deps.env,
      deps.getOrm(),
      resolvedLogin,
      (await buildOptionsDiscoveryPorts(deps.env)).scanRuns,
      undefined,
      (await buildOptionsDiscoveryPorts(deps.env)).discoveryRuns,
      discoveryPorts.strategyProfiles,
      deps.scheduleScreenerFollowups,
      {
        blobStorage: deps.agentCtx.storage as any,
        env: deps.env,
        capturePort: (await buildDataProviderPorts(deps.env)).captures,
      },
      (await buildOptionsDiscoveryPorts(deps.env)).feedSnapshots,
      screenerEventsQueue(deps.env),
      // Issue #4275: the firer's engine run record is durable in
      // the host DO (runStockScreenViaEngine seam: none).
      undefined,
      undefined,
      undefined,
      {},
    );
    const res = await service.autonomousStrategyDiscovery({
      ...payload,
      userLogin: resolvedLogin,
      environment,
    });
    if ((res as any).skipped) {
      return (outcome = { outcome: "skipped", detail: "service skipped" });
    }
    if (typeof (deps.self as any).broadcast === "function") {
      try {
        if (res.success && res.data) {
          (deps.self as any).broadcast(
            JSON.stringify({
              type: "discovery_alert",
              title: "Scheduled Strategy Discovery",
              success: true,
              runId: res.data.runId,
              status: res.data.status,
              symbols: res.data.symbols,
              requestCount: res.data.requestCount,
              completedCount: res.data.completedCount,
              failedCount: res.data.failedCount,
              timestamp: res.timestamp,
            }),
          );
        } else if (!res.success) {
          (deps.self as any).broadcast(
            JSON.stringify({
              type: "discovery_alert",
              title: "Scheduled Strategy Discovery Failed",
              success: false,
              symbols: payload?.requests?.length
                ? payload.requests.map((r) => r?.symbol)
                : (payload?.symbols ?? (payload?.constraintSets ?? []).map((s) => s?.symbol)),
              error: res.error,
              timestamp: res.timestamp,
            }),
          );
        }
      } catch {
        // Non-critical broadcast error
      }
    }
    // Issue #2964: the run's outcome for the recording wrapper.
    return (outcome = res.success
      ? {
          outcome: "success",
          descriptor:
            `discovery run ${res.data?.runId || ""} ${res.data?.status || ""} (${res.data?.completedCount ?? 0} completed, ${res.data?.failedCount ?? 0} failed)`.trim(),
        }
      : { outcome: "failure", error: res.error ?? "strategy discovery failed" });
  };

  if (typeof (deps.self as any).keepAliveWhile === "function") {
    await (deps.self as any).keepAliveWhile(runDiscovery);
  } else {
    await runDiscovery();
  }
  return outcome;
}

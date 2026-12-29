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
import { structuredLog, ETradeEnvironment, recordReportStoreFailure } from "../../supraexe/core/scheduledTokenRenewal";
import type { MarketScreenPayload } from "./scheduledMarketScreenPayload";
/**
 * Cloudflare Agents Scheduled Callback: Runs periodic market screening
 * Protected with keepAliveWhile to avoid DO inactivity eviction
 */
export async function autonomousMarketScreen(
  // #6983: the composed pair leads every handler signature (see resolveCallbackDispatch).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledCallbacksDeps,
  payload?: MarketScreenPayload,
): Promise<ScheduledCallbackOutcome> {
  void execution;
  void universal;
  try {
    await deps.waitUntilStable({ timeout: 30_000 });
  } catch {
    // Continue if timeout or unhandled
  }
  // Issue #2964: the outcome stash. runScreen assigns it on every
  // return; the outer function returns the stashed value after
  // awaiting, whatever keepAliveWhile returns (its return type is
  // not the callback's outcome).
  let outcome: ScheduledCallbackOutcome = { outcome: "skipped", detail: "callback did not run" };
  const runScreen = async (): Promise<ScheduledCallbackOutcome> => {
    const trigger = payload?.trigger || "scheduled";
    const universe = payload?.universe || defaultUniverseId();
    const savedContext = await deps.getScreenerExecutionContext();
    const userLogin = resolveScheduledLogin(payload?.userLogin, savedContext?.userLogin);
    const environment = payload?.environment || savedContext?.environment;
    // #2331 slice 2: dispatch enforcement, before the slot logic. A
    // denied dispatch audits and returns without running; the schedule
    // is preserved (unlike the unowned case) so a provisioned-later
    // retry still fires. The resolved login replaces the old ""
    // fallback below.
    const dispatch = await resolveCallbackDispatch(execution, universal, deps, userLogin, false);
    if ("denied" in dispatch) {
      auditCallbackDenial(execution, universal, deps, "autonomousMarketScreen", dispatch);
      if (trigger === "scheduled" && dispatch.reason === "NO_IDENTITY") {
        // A pre-auth startup schedule has no safe account mapping.
        // Remove it before it can emit the same Slack failure every hour.
        await deps.removeUnownedBaselineSchedules();
        structuredLog.warn("scheduledCallbacks.market_screen_skipped_no_owner", {
          message: "[OrchestratorAgent] Skipping unowned scheduled market screen.",
        });
      }
      return (outcome = { outcome: "skipped", detail: `dispatch denied (${dispatch.reason})` });
    }
    const resolvedLogin = dispatch.login;
    // Issue #7165 (SupraPub): the per-minute dedup guard that used to
    // live here is REMOVED, not moved. It suppressed a second RUN to
    // hide a second DELIVERY; the cause was SupraPub delivering twice
    // (the event-bus publisher, then the followup chain over A2A).
    // Delivery is now once, through the one SupraPub implementation
    // (src/supra/suprapub/), so the guard is extraneous.
    const orm = deps.getOrm();
    // Scheduled callbacks have no authenticated HTTP headers. Use the
    // identity and environment saved from the user's schedules requests.
    const service = new ScheduledTasksService(
      deps.env,
      orm,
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
    const res = await service.autonomousMarketScreen({
      ...payload,
      userLogin: resolvedLogin,
      environment,
      trigger,
    });
    if ((res as any).skipped) {
      return (outcome = { outcome: "skipped", detail: "service skipped" });
    }
    // Issue #7146 (Gap 5) — the `screener:last_runs` DO write is
    // gone: no reader remains (the Equity Hub reads D1 since
    // #7131), so the write was a DO dependency with no consumers.
    // The `run` object below still feeds the canonical summary.
    try {
      const run = {
        timestamp: res.timestamp,
        // Issue #2062: the scheduled callback records its own trigger so
        // the run's type is data, not a guess from its provenance.
        trigger: "scheduled",
        // Issue #2908 (G1): the schedule id rides the canonical
        // body when the schedule payload carries one — never
        // fabricated when it does not.
        ...(typeof payload?.scheduleId === "string" ? { scheduleId: payload.scheduleId } : {}),
        sector: res.data?.sector || payload?.sector || "ALL",
        universe: res.data?.universe || payload?.universe || defaultUniverseId(),
        // Issue #1007: provider provenance rides into the stored run
        // and the canonical report body below.
        provider: res.data?.provider || payload?.provider || defaultStockScreenProvider(),
        // Issue #3655: broker + data-provider + mode provenance rides
        // the stored run too (result first, stored payload second —
        // never a fresh ambient read at record time).
        ...(typeof res.data?.brokerId === "string"
          ? { brokerId: res.data.brokerId }
          : typeof payload?.brokerId === "string"
            ? { brokerId: payload.brokerId }
            : {}),
        ...(typeof res.data?.dataProviderId === "string"
          ? { dataProviderId: res.data.dataProviderId }
          : typeof payload?.dataProviderId === "string"
            ? { dataProviderId: payload.dataProviderId }
            : {}),
        ...(typeof res.data?.mode === "string"
          ? { mode: res.data.mode }
          : typeof payload?.mode === "string"
            ? { mode: payload.mode }
            : {}),
        // Issue #3655 (effective mode): the resolver source rides the
        // stored run with the mode (result first, payload second).
        ...(typeof res.data?.modeSource === "string"
          ? { modeSource: res.data.modeSource }
          : typeof payload?.modeSource === "string"
            ? { modeSource: payload.modeSource }
            : {}),
        success: res.success,
        totalScanned: res.data?.totalScanned ?? 0,
        matchedCount: res.data?.matchedCount ?? 0,
        // Issue #261: opportunities arrive pre-shaped from ScreenerAgent.
        opportunities: res.data?.opportunities || [],
        // Issue #253: full scanned set so the panel can render the
        // per-symbol data table. Already shaped by the shared pipeline.
        allStocks: res.data?.allStocks || [],
        pdfKey: res.data?.pdfKey,
        pdfStatus: res.data?.pdfStatus,
        pdfError: res.data?.pdfError,
        xlsxKey: res.data?.xlsxKey,
        xlsxStatus: res.data?.xlsxStatus,
        xlsxError: res.data?.xlsxError,
        csvKey: res.data?.csvKey,
        csvStatus: res.data?.csvStatus,
        csvError: res.data?.csvError,
        // Issue #1355: a queued sharded chain has no outcome yet —
        // last_runs records the chain id, and the canonical row is
        // skipped (the chain's store shards write the per-format
        // rows when they run).
        queued: res.data?.sharded ? true : undefined,
        chainId: res.data?.chainId,
        error: res.success ? undefined : res.error,
      };
      // Issue #278: persist the scheduled run's report durably
      // (mas_reports) so the NextGenTP agent can surface it later.
      // Issue #308: through the single generate→store seam — one
      // canonical row per generation (generationId = run id).
      // Skipped for queued sharded chains (see above).
      if (!res.data?.sharded && userLogin) {
        const stored = await orm.storeCanonicalReport(
          {
            runId: `screener:${res.timestamp}`,
            generationId: `screener:${res.timestamp}`,
            title: `Autonomous market screen — ${res.data?.universe || payload?.universe || defaultUniverseId()}`,
            source: "screener",
            summary: res.success
              ? `Scanned ${run.totalScanned} symbols, ${run.matchedCount} matched, ${run.opportunities.length} opportunities.`
              : `Scheduled screen failed: ${res.error ?? "unknown error"}.`,
            body: {
              ...run,
              pdfKey: run.pdfKey,
              runSource: "stock",
              reportUrl: run.pdfKey
                ? `${appBaseUrl(deps.env)}/api/v2/screener/reports.pdf?key=${encodeURIComponent(String(run.pdfKey))}`
                : undefined,
            },
            createdAt: res.timestamp,
            userLogin,
          },
          // Issue #1169 S4-1: thread ctx.env so the seam indexes this
          // screener row at write time.
          deps.env,
        );
        // Issue #2178 (Q7 S2): the canonical store never throws — null
        // IS its failure signal. Ignoring it (the old behavior) made a
        // run with no stored report read exactly like a stored one.
        // Record the failure visibly instead; no throw, preserving
        // this callback's deliberate no-throw contract.
        if (!stored) {
          await recordReportStoreFailure(deps.env as unknown as { AGENT_DB?: unknown }, {
            runId: `screener:${res.timestamp}`,
            userLogin,
          });
        }
      }
    } catch {
      // Non-critical: persistence failure must not break the screen.
    }
    if (res.success && res.data?.opportunities && res.data.opportunities.length > 0) {
      if (typeof (deps.self as any).broadcast === "function") {
        try {
          (deps.self as any).broadcast(
            JSON.stringify({
              type: "market_alert",
              title: "Autonomous Screener Alert",
              count: res.data.opportunities.length,
              opportunities: res.data.opportunities,
              timestamp: res.timestamp,
            }),
          );
        } catch {
          // Non-critical broadcast error
        }
      }
    } else if (!res.success) {
      // Failure surfacing (issue #112): a failed screen used to vanish
      // silently. The service now audits it and records a session
      // message; broadcast the failure too so live clients see it.
      // Deliberately no throw: platform callback retry is not used
      // for scheduled jobs — see the failure contract on
      // ScheduledTasksService.
      if (typeof (deps.self as any).broadcast === "function") {
        try {
          (deps.self as any).broadcast(
            JSON.stringify({
              type: "market_alert",
              title: "Autonomous Screener Failed",
              success: false,
              sector: payload?.sector,
              error: res.error,
              timestamp: res.timestamp,
            }),
          );
        } catch {
          // Non-critical broadcast error
        }
      }
    }
    // Issue #2964: the run's outcome for the recording wrapper.
    return (outcome = res.success
      ? {
          outcome: "success",
          descriptor: `Scanned ${res.data?.totalScanned ?? 0} symbols, ${res.data?.matchedCount ?? 0} matched, ${res.data?.opportunities?.length ?? 0} opportunities.`,
          artifactRefs: [res.data?.pdfKey, res.data?.xlsxKey, res.data?.csvKey].filter(
            (k): k is string => typeof k === "string",
          ),
        }
      : { outcome: "failure", error: res.error ?? "scheduled screen failed" });
  };

  if (typeof (deps.self as any).keepAliveWhile === "function") {
    await (deps.self as any).keepAliveWhile(runScreen);
  } else {
    await runScreen();
  }
  return outcome;
}

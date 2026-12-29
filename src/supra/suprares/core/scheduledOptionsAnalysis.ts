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
import { ETradeEnvironment } from "../../supraexe/core/scheduledTokenRenewal";
/**
 * Issue #8628 (Orchestrator DO exit) — the autonomousOptionsAnalysis
 * execution core, moved verbatim from OrchestratorAgent's private
 * executeOptionsAnalysisRun so the SupraTik Worker runtime runs it
 * in process over D1 (the ORM, options-discovery ports and run
 * recorder are D1; blobStorage is the host storage leg). The owner
 * login and environment arrive resolved in the payload; the guard,
 * unowned check and duplicate-slot suppression run in the recording
 * wrapper before this is called. Broadcast is best-effort through
 * the host self leg when present (Worker host: absent, no-op).
 */
export async function autonomousOptionsAnalysis(
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledCallbacksDeps,
  payload: AutonomousOptionsAnalysisOptions & {
    userLogin: string;
    environment?: ETradeEnvironment;
  },
): Promise<ScheduledCallbackOutcome> {
  void execution;
  void universal;
  // Best-effort pending-turn wait (trivially stable on hosts that
  // run no chat turns); a timeout never fails the run.
  try {
    await deps.waitUntilStable({ timeout: 30_000 });
  } catch {
    // Continue if timeout or unhandled
  }
  const userLogin = payload.userLogin;
  const environment = payload.environment;
  const service = new ScheduledTasksService(
    deps.env,
    deps.getOrm(),
    userLogin,
    (await buildOptionsDiscoveryPorts(deps.env)).scanRuns,
    undefined,
    undefined,
    undefined,
    deps.scheduleScreenerFollowups,
    {
      blobStorage: deps.agentCtx?.storage,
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
  const res = await service.autonomousOptionsAnalysis({
    ...payload,
    userLogin,
    environment,
    sharded: payload?.sharded,
  });
  if ((res as any).skipped) {
    return { outcome: "skipped", detail: "service skipped" };
  }
  if (res.data?.sharded) {
    return {
      outcome: "success",
      descriptor:
        "sharded to the one engine; the chain job's stages carry the outcome",
    };
  }
  const { recordOptionsOrchestratorRun } = await import(
    "../../../services/optionsServeRecord"
  );
  await recordOptionsOrchestratorRun(
    { orm: deps.getOrm() as never, storage: deps.agentCtx?.storage, env: deps.env },
    {
      timestamp: res.timestamp,
      success: res.success,
      trigger: payload?.trigger,
      thesis: payload?.thesis || "bullish",
      symbols: res.data?.symbols || payload?.symbols || [],
      withTrades: res.data?.withTrades ?? 0,
      summary: res.data?.summary || "",
      opportunities: res.data?.opportunities || [],
      error: res.error,
      pdfKey: res.data?.pdfKey ?? null,
      xlsxKey: res.data?.xlsxKey ?? null,
      csvKey: res.data?.csvKey ?? null,
      reportUrl: res.data?.reportUrl ?? null,
      canonicalReportId: res.data?.canonicalReportId ?? null,
      scanRunId:
        (res.data as unknown as { scanRunId?: string } | undefined)?.scanRunId ??
        null,
      userLogin: userLogin || undefined,
    },
  );
  if (typeof (deps.self as any)?.broadcast === "function") {
    try {
      (deps.self as any).broadcast(
        JSON.stringify({
          type: "options_alert",
          title: res.success
            ? "Autonomous Options Intelligence Alert"
            : "Autonomous Options Intelligence Failed",
          ...(res.success
            ? {
                summary: res.data?.summary,
                symbols: res.data?.symbols,
                withTrades: res.data?.withTrades,
                opportunities: res.data?.opportunities,
                notifications: res.data?.notifications,
              }
            : { error: res.error }),
          timestamp: res.timestamp,
        }),
      );
    } catch {
      // Non-critical broadcast error
    }
  }
  return res.success
    ? {
        outcome: "success",
        descriptor: res.data?.summary || "options analysis complete",
      }
    : { outcome: "failure", error: res.error ?? "options analysis failed" };
}

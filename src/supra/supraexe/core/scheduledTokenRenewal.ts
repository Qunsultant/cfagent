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
import { resolveScheduledLogin } from "../../suprares/core/screenerBaselineBinding";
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

/** Issue #3515 S3 — module logger on the S2 structured-logging seam. */
export const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "agents/orchestrator/scheduledCallbacks",
});

export type ETradeEnvironment = TradingMode;

/**
 * Issue #2178 (Q7 S2) — report family: make a failed canonical
 * report store visible. The store's failure signal is a null
 * return, not a throw, so the caller checks and calls this. The
 * failure record is a chained audit row (retrievable through
 * the audit read path); if the audit store itself is down, the
 * failure falls back to the worker log rather than vanishing.
 * Never throws, so scheduled callbacks keep their no-throw
 * contract even when both stores fail.
 * #6102: the row writes to D1 now; a null port (AGENT_DB unbound)
 * logs the same fallback error instead of writing.
 */
export async function recordReportStoreFailure(
  env: { AGENT_DB?: unknown } | undefined,
  input: { runId: string; userLogin: string },
): Promise<void> {
  try {
    const port = await auditEventPort(env);
    if (!port) throw new Error("no audit event port (AGENT_DB unbound)");
    await port.create({
      id: crypto.randomUUID(),
      sessionId: input.userLogin,
      type: "screener.report_store_failed",
      agent: "orchestrator",
      payload: { runId: input.runId, userLogin: input.userLogin },
      createdAt: new Date().toISOString(),
    });
  } catch (err) {
    structuredLog.error("scheduledCallbacks.report_store_failure_audit_failed", {
      message: `[scheduledCallbacks] report store failure for run ${input.runId} could not be audited:`,
      runId: input.runId,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

/**
 * Cloudflare Agents Scheduled Callback: Proactively renews E*TRADE tokens before midnight ET
 */
export async function autoRenewETradeTokens(
  // #6983: the composed pair leads every handler signature (see resolveCallbackDispatch).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledCallbacksDeps,
  payload?: { userLogin?: string; env?: string },
): Promise<void> {
  void execution;
  void universal;
  try {
    await deps.waitUntilStable({ timeout: 30_000 });
  } catch {
    // Continue if timeout or unhandled
  }
  const context = await deps.getScreenerExecutionContext();
  const user = context?.userLogin || payload?.userLogin;
  // #2331 slice 2: dispatch enforcement. Token renewal is brokerage
  // work: a service identity never renews, and an unresolvable
  // identity keeps the existing skip-and-remove behavior, now audited.
  const dispatch = await resolveCallbackDispatch(execution, universal, deps, user, true);
  if ("denied" in dispatch) {
    auditCallbackDenial(execution, universal, deps, "autoRenewETradeTokens", dispatch);
    if (dispatch.reason === "NO_IDENTITY") {
      await deps.removeUnownedBaselineSchedules();
      structuredLog.warn("scheduledCallbacks.token_renewal_skipped_no_owner", {
        message:
          "[OrchestratorAgent] Skipping token renewal without an authenticated account owner.",
      });
    }
    return;
  }
  const userLogin = dispatch.login;
  const environment = context?.environment || payload?.env;
  const service = new ScheduledTasksService(
    deps.env,
    deps.getOrm(),
    userLogin,
    (await buildOptionsDiscoveryPorts(deps.env)).scanRuns,
    undefined,
    undefined,
    undefined,
    deps.scheduleScreenerFollowups,
    undefined,
    undefined,
    screenerEventsQueue(deps.env),
  );
  const res = await service.autoRenewETradeTokens(userLogin, environment);
  if (!res.success) {
    structuredLog.warn("scheduledCallbacks.token_renewal_failed", {
      message: "[OrchestratorAgent] autoRenewETradeTokens error:",
      error: res.error,
    });
    // Issue #1174 (#1173 S1): a failed renewal is tonight's outage
    // warning — raise the deduplicated reconnect alert NOW (shared
    // episode flag with the run-time guard) instead of leaving it as
    // a log line nobody reads until six runs have failed.
    const { etradeAuthEpisodeKey, fireAuthEpisodeAlertOnce } =
      await import("../../../services/etradeAuthPreflight");
    await fireAuthEpisodeAlertOnce(
      deps.agentCtx.storage as any,
      etradeAuthEpisodeKey(userLogin, Date.now()),
      async () => {
        // #3177: system auth alert — ungated (no login passed, the gate
        // is never consulted), but master-routed so the alert no longer
        // depends on cfpay being configured. Exact text and dedupe kept.
        await deliverGatedSlack(deps.env, {
          text: "⚠️ E*TRADE connection expired — automatic token renewal failed. Reconnect your account in Settings to keep scheduled runs working. Runs stay blocked (quietly) until you reconnect.",
        });
      },
    );
  }
  // Issue #2178 (Q7 S2) — token-ops family: the renewal OUTCOME
  // claim goes through the blocking helper. This row is distinct
  // from the service's own warn-path outcome notes
  // (etrade.token_auto_renewed/failed/error), which stay — the
  // service is also called from the NLQ path, where no callback
  // exists. A throwing store propagates out of the callback: the
  // renewal surfaces as an error (the next scheduled renewal
  // retries it), never as a success with no record.
  // #6102: the blocking claim writes to D1 now; a null port
  // (AGENT_DB unbound) throws — the renewal surfaces as an error,
  // never as a success with no record.
  await recordBlockingAuditAsync(
    await auditEventPort(deps.env as unknown as { AGENT_DB?: unknown }),
    {
      id: crypto.randomUUID(),
      sessionId: userLogin,
      type: "etrade.token_renewal_claim",
      agent: "orchestrator",
      payload: {
        userLogin: userLogin,
        environment: environment ?? "default",
        success: res.success,
        renewed: (res as { data?: { renewed?: boolean } }).data?.renewed ?? false,
        ...(res.success ? {} : { error: res.error }),
      },
      createdAt: new Date().toISOString(),
    },
  );
}

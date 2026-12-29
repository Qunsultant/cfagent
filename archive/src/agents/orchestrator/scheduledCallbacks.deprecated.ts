// superseded-by: src/supra/supratik/core/scheduledCallbackHandlers.ts (one-home extraction #7614); zero callers, archived proof-based.
/**
 * Issue #992: Scheduled callbacks (E*TRADE token renewal, scheduled market screen, strategy discovery, IV collection, order-draft expiry, reminders) — extracted from
 * OrchestratorAgent (src/agents/orchestrator.ts) with no behaviour
 * change. The class keeps state/lifecycle ownership and composes
 * these functions through the context builder in orchestrator.ts;
 * each function receives its dependencies explicitly via
 * ScheduledCallbacksContext.
 *
 * #7406 slice C: the outcome/broker/dispatch-stub contract types
 * moved to SupraTik (`src/supra/supratik/core/scheduleCallbackTypes.ts`);
 * the callback bodies below are riders and stay with their owners.
 *
 * #7406 scheduledCallbacks split: the SupraTik-owned dispatch guard
 * (GoF Chain of Responsibility) moved to
 * `src/supra/supratik/core/callbackDispatch.ts` and the host deps
 * contract (Hexagonal Port; SOLID Dependency Inversion) to
 * `src/supra/supratik/ports/scheduledCallbackDeps.ts`. Product bodies
 * below stay with their owners and delegate the dispatch decision.
 * GRASP: Information Expert + Low Coupling — firing policy with
 * SupraTik, product work with the product. COO owns SupraTik; CFO
 * optimizing. Contested wiring (orchestrator.ts, supratik barrel,
 * adapters barrel, registry, three SupraTik docs) is held for COO
 * #8473; the type re-export below keeps existing importers unchanged.
 */

import { screenerEventsQueue } from "../../config/screenerEventsQueue";
import { appBaseUrl } from "../../config/envBindings";
import type { TradingMode } from "../../config/modeSwitch";
import {
  ScheduledTasksService,
  type AutonomousOptionsAnalysisOptions,
  type AutonomousStrategyDiscoveryOptions,
} from "../../services/scheduledTasks";
import { buildOptionsDiscoveryPorts } from "../../data/createOptionsDiscoveryPorts";
import { buildDataProviderPorts } from "../../data/buildDataProviderPorts";
import { defaultStockScreenProvider } from "../../trading";
import { defaultUniverseId } from "../../config/defaultUniverse";
import type { ScheduleWatchdogSweepResult } from "../../supra/supratik/core/scheduleWatchdog";
import { resolveScheduledLogin } from "./scheduleMaintenance";
import { getPipelineDispatcher } from "../../supra/supraflo/doors/pipelineDispatcher";

import { workflowStageId } from "../../supra/supraflo/core/workflowStageSchedule";
import { deliverGatedSlack } from "@supra/pub";
import { recordBlockingAuditAsync } from "@supra/sec/audit/auditChain";
import { auditEventPort } from "@supra/aud";
import type { JobRunOutcome, JobRunTrigger } from "../../data/jobRunRecordPorts";
import { normalizeJobRunTrigger } from "../../data/jobRunRecordPorts";
import type { EffectiveModeSource } from "../../services/scheduledEffectiveMode";
import { createStructuredLogger } from "../../observability/structuredLogger";
import { createObservabilitySink } from "../../observability/createObservabilityPorts";
import type { UniversalEnvContext } from "../../config/environment";
import type {
  ScheduledCallbackBroker,
  ScheduledCallbackOutcome,
} from "../../supra/supratik/core/scheduleCallbackTypes";
import {
  auditCallbackDenial,
  resolveCallbackDispatch,
} from "../../supra/supratik/core/callbackDispatch";
import type { ScheduledCallbacksDeps } from "../../supra/supratik/ports/scheduledCallbackDeps";
export type { ScheduledCallbacksDeps } from "../../supra/supratik/ports/scheduledCallbackDeps";

/** Issue #3515 S3 — module logger on the S2 structured-logging seam. */
const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "agents/orchestrator/scheduledCallbacks",
});

type ETradeEnvironment = TradingMode;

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
      await import("../../services/etradeAuthPreflight");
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

/**
 * Cloudflare Agents Scheduled Callback: Runs periodic market screening
 * Protected with keepAliveWhile to avoid DO inactivity eviction
 */
export async function autonomousMarketScreen(
  // #6983: the composed pair leads every handler signature (see resolveCallbackDispatch).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledCallbacksDeps,
  payload?: {
    sector?: string;
    universe?: string;
    maxItems?: number;
    broadcast?: boolean;
    trigger?: JobRunTrigger;
    userLogin?: string;
    environment?: ETradeEnvironment;
    emailTo?: string;
    slackChannel?: string;
    webhookUrl?: string;
    pushToSlack?: boolean;
    filters?: import("../../types").StockScreenerFilter;
    /** Issue #1499 (#940-E): id of a stored preset, resolved at RUN time
     *  by the service (preset edits apply to future runs; the preset's
     *  criteria replace filters). Carried through the {...payload} spread
     *  below — including Trigger-Now dispatches of the same schedule. */
    presetId?: string;
    /** Issue #2908 (G1): the arming schedule's id, when the caller knows it — rides the canonical body (see run below). */
    scheduleId?: string;
    /** Issue #1007: data provider for the scheduled run (#5516: absent → the externalized default). */
    provider?: import("../../trading").StockScreenProvider;
    /** Issue #3655: broker + data provider + mode recorded on the schedule
     *  at creation (server-stamped). Read for the run record only — the
     *  service re-resolves the live selections at run time. */
    brokerId?: string;
    dataProviderId?: string;
    mode?: "live" | "paper";
    /** Issue #3655 (effective mode): which resolver leg produced the mode — pin | selection | inference. */
    modeSource?: "pin" | "selection" | "inference";
    /** Consolidation C3 (#1277): stage-chain config from the schedule
     *  payload, forwarded to the service so the run's stage jobs are
     *  stamped at the follow-up bridge. */
    stageChain?: import("../../types").StageChainConfig;
    /** Issue #1355: run this scheduled screen as sharded jobs
     *  (validated by marketScreenScheduleCriteriaSchema). */
    sharded?: boolean;
    /** Issue #2373 (slice C): schedule kind + submission
     *  authorization, carried through the {...payload} spread to
     *  ScheduledTasksService.autonomousMarketScreen. Absent fails
     *  closed to recurring at the tick. */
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
    stageChain?: import("../../types").StageChainConfig;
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

/**
 * Cloudflare Agents Scheduled Callback: Daily IV History Collection
 * (issue #15). Persists one ATM IV record per tracked name per day;
 * names whose chains fail are reported failed in the run's audit —
 * no record is ever fabricated for a missing day.
 */
export async function collectIvHistory(
  // #6983: the composed pair leads every handler signature (see resolveCallbackDispatch).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledCallbacksDeps,
  payload?: { symbols?: string[]; environment?: TradingMode; userLogin?: string },
): Promise<void> {
  void execution;
  void universal;
  try {
    await deps.waitUntilStable({ timeout: 30_000 });
  } catch {
    // Continue if timeout or unhandled
  }
  const runCollection = async () => {
    const context = await deps.getScreenerExecutionContext();
    const userLogin = context?.userLogin || payload?.userLogin;
    // #2331 slice 2: IV history is options-chain work, so a service
    // identity never collects it (broker legs fail closed downstream,
    // but denial at dispatch is explicit and audited). The unowned
    // case keeps its existing remove behavior, now audited.
    const dispatch = await resolveCallbackDispatch(execution, universal, deps, userLogin, true);
    if ("denied" in dispatch) {
      auditCallbackDenial(execution, universal, deps, "collectIvHistory", dispatch);
      if (dispatch.reason === "NO_IDENTITY") {
        await deps.removeUnownedBaselineSchedules();
        structuredLog.warn("scheduledCallbacks.iv_collection_skipped_no_owner", {
          message:
            "[OrchestratorAgent] Skipping IV collection without an authenticated account owner.",
        });
      }
      return;
    }
    const resolvedLogin = dispatch.login;
    const environment = context?.environment || payload?.environment;
    // Issue #2337 cutover (R-2): the collector writes through
    // the env-aware build's IV store — D1 when AGENT_DB is
    // bound — so collected days land in the post-cutover
    // store the read paths serve.
    const service = new ScheduledTasksService(
      deps.env,
      deps.getOrm(),
      resolvedLogin,
      (await buildOptionsDiscoveryPorts(deps.env)).scanRuns,
      (await buildOptionsDiscoveryPorts(deps.env)).ivHistory,
      undefined,
      undefined,
      deps.scheduleScreenerFollowups,
      undefined,
      undefined,
      screenerEventsQueue(deps.env),
    );
    const res = await service.collectDailyIvHistory({ symbols: payload?.symbols, environment });
    if (!res.success) {
      structuredLog.warn("scheduledCallbacks.iv_collection_failed", {
        message: "[OrchestratorAgent] collectIvHistory error:",
        error: res.error,
      });
    } else if (typeof (deps.self as any).broadcast === "function") {
      try {
        (deps.self as any).broadcast(
          JSON.stringify({
            type: "iv_collection",
            title: "Daily IV History Collection",
            date: res.data?.date,
            recorded: res.data?.recorded,
            alreadyRecorded: res.data?.alreadyRecorded,
            failed: res.data?.failed,
            tracked: res.data?.trackedCount,
            timestamp: res.timestamp,
          }),
        );
      } catch {
        // Non-critical broadcast error
      }
    }
  };

  if (typeof (deps.self as any).keepAliveWhile === "function") {
    await (deps.self as any).keepAliveWhile(runCollection);
  } else {
    await runCollection();
  }
}

/**
 * Cloudflare Agents Scheduled Callback: Auto-expires a stale unconfirmed order draft
 */
export async function expireStaleOrderDraft(
  // #6983: the composed pair leads every handler signature (see resolveCallbackDispatch).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledCallbacksDeps,
  payload: { orderId: string; userLogin?: string },
): Promise<void> {
  void execution;
  void universal;
  if (!payload?.orderId) return;
  // #2331 slice 2: dispatch enforcement, before construction. Order
  // state is owner-attached: a service identity never expires drafts,
  // and the shared address is never an identity.
  const dispatch = await resolveCallbackDispatch(
    execution,
    universal,
    deps,
    payload.userLogin || deps.sessionKey(),
    true,
  );
  if ("denied" in dispatch) {
    auditCallbackDenial(execution, universal, deps, "expireStaleOrderDraft", dispatch);
    return;
  }
  const service = new ScheduledTasksService(
    deps.env,
    deps.getOrm(),
    dispatch.login,
    (await buildOptionsDiscoveryPorts(deps.env)).scanRuns,
    undefined,
    undefined,
    undefined,
    deps.scheduleScreenerFollowups,
    undefined,
    undefined,
    screenerEventsQueue(deps.env),
  );
  await service.expireStaleOrderDraft(payload.orderId);
}

/**
 * Cloudflare Agents Scheduled Callback: Dispatches a user reminder
 */
export async function sendScheduledReminder(
  // #6983: the composed pair leads every handler signature (see resolveCallbackDispatch).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledCallbacksDeps,
  payload: { reminderId: string; message: string; userLogin?: string },
): Promise<void> {
  void execution;
  void universal;
  if (!payload?.reminderId) return;
  // #2331 slice 2: dispatch enforcement, before construction. Chat
  // delivery is not brokerage, so a provisioned service identity may
  // deliver; an unprovisioned one and the shared address may not.
  const dispatch = await resolveCallbackDispatch(
    execution,
    universal,
    deps,
    payload.userLogin || deps.sessionKey(),
    false,
  );
  if ("denied" in dispatch) {
    auditCallbackDenial(execution, universal, deps, "sendScheduledReminder", dispatch);
    return;
  }
  const service = new ScheduledTasksService(
    deps.env,
    deps.getOrm(),
    dispatch.login,
    (await buildOptionsDiscoveryPorts(deps.env)).scanRuns,
    undefined,
    undefined,
    undefined,
    deps.scheduleScreenerFollowups,
    undefined,
    undefined,
    screenerEventsQueue(deps.env),
  );
  const res = await service.dispatchReminder(payload.reminderId, payload.message);
  if (typeof (deps.self as any).broadcast === "function") {
    try {
      // Issue #123 (F19): the broadcast mirrors the dispatch result —
      // a reminder whose chat-history delivery failed is broadcast in
      // the same message family with success: false + the error (the
      // #112 failure-surfacing pattern), never as a fired reminder.
      (deps.self as any).broadcast(
        JSON.stringify(
          res.success
            ? {
                type: "scheduled_reminder",
                reminderId: payload.reminderId,
                message: payload.message,
                timestamp: res.timestamp,
              }
            : {
                type: "scheduled_reminder",
                reminderId: payload.reminderId,
                message: payload.message,
                success: false,
                error: res.error,
                timestamp: res.timestamp,
              },
        ),
      );
    } catch {
      // Non-critical broadcast error
    }
  }
}

/**
 * Issue #3121 #3310 — the per-stage workflow firing callback
 * (internal-only, recorded). An SDK alarm on a stage-schedule
 * carries the stage address (jobId + nodePath + stageId) and the
 * schedule id; the delegate dispatches the scoped run through
 * the ScheduledAgent door (`runPipelineStage`) and reports the
 * run id as the descriptor, so the wrapper's per-run row and the
 * engine's terminal record join on the same run. Dispatch
 * enforcement runs first (#2331 slice 2): a firing with no
 * identity is skipped, never run. A retired or missing stage
 * fails the firing with the named refusal (the engine's
 * assertScopeNotRetired) — returned as a failure outcome, never
 * thrown, so the alarm does not retry a stage that can never run.
 * The callback never throws for a failed or skipped run (the
 * #2964 contract: platform callback retry is not used for
 * scheduled jobs).
 */
export async function runWorkflowStage(
  // #6983: the composed pair leads every handler signature (see resolveCallbackDispatch).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledCallbacksDeps,
  payload?: {
    jobId?: string;
    nodePath?: string;
    stageId?: string;
    scheduleId?: string;
    trigger?: JobRunTrigger;
    userLogin?: string;
  },
  schedule?: { id?: unknown },
): Promise<ScheduledCallbackOutcome> {
  void execution;
  void universal;
  const jobId = typeof payload?.jobId === "string" ? payload.jobId.trim() : "";
  const nodePath = typeof payload?.nodePath === "string" ? payload.nodePath : "";
  if (!jobId) {
    return { outcome: "failure", error: "A stage firing requires a jobId naming its workflow." };
  }
  if (!nodePath) {
    return { outcome: "failure", error: "A stage firing requires a nodePath naming its stage." };
  }
  // Issue #4767 — the stage firing's trigger, all five modes;
  // an absent trigger means the schedule fired it ("scheduled"
  // is the default caller), never a silent "manual".
  const trigger = normalizeJobRunTrigger(payload?.trigger ?? "scheduled");
  const savedContext = await deps.getScreenerExecutionContext();
  const userLogin = resolveScheduledLogin(payload?.userLogin, savedContext?.userLogin);
  const dispatch = await resolveCallbackDispatch(execution, universal, deps, userLogin, false);
  if ("denied" in dispatch) {
    auditCallbackDenial(execution, universal, deps, "runWorkflowStage", dispatch);
    return { outcome: "skipped", detail: `dispatch denied (${dispatch.reason})` };
  }
  const scheduleId =
    (typeof payload?.scheduleId === "string" && payload.scheduleId) ||
    (typeof schedule?.id === "string" ? schedule.id : undefined);
  const stageId =
    typeof payload?.stageId === "string" && payload.stageId
      ? payload.stageId
      : workflowStageId(nodePath);
  try {
    const dispatcher = getPipelineDispatcher(deps.env);
    const result = await dispatcher.runPipelineStage(jobId, {
      nodePath,
      userLogin: dispatch.login,
      ...(scheduleId ? { scheduleId } : {}),
      trigger,
    });
    if (result.state === "failed" || result.error) {
      return {
        outcome: "failure",
        descriptor: result.runId,
        error: result.error ?? `Stage run ${result.runId} failed.`,
      };
    }
    return {
      outcome: "success",
      descriptor: result.runId,
      detail: `stage ${stageId} of job ${jobId} ran as ${result.runId}`,
    };
  } catch (err) {
    return { outcome: "failure", error: err instanceof Error ? err.message : String(err) };
  }
}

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
    "../../services/optionsServeRecord"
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

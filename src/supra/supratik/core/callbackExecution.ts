/**
 * SupraTik core — Recorded schedule-callback wrappers (#7615). Callback names are contract: stored SDK schedule rows resolve them by string on the agent instance.
 *
 * Extracted verbatim from src/agents/scheduled-agent.ts in the
 * #7606 one-PR thin-agent extraction: the agent file is a thin
 * wrapper delegating to this service through the host port
 * (../ports/host.ts). Behaviour, records, and provenance are
 * unchanged; only the code home moved.
 */
import { BusinessError } from "../../../outcomes/outcomeAspects";
import type { ScheduledAgentRuntime } from "../ports/host";
import {
  enforceScheduleBinding,
  outcomeWithBinding,
} from "./scheduleBindingGuard";
import {
  payloadRunProvenance,
  recordCronDispatchRun,
  recordScheduleCallbackRun,
} from "./scheduleCallbackRunRecords";
import type {
  ScheduleCallbackExecutionResult,
  ScheduledCallbackBroker,
  ScheduledCallbackOutcome,
} from "./scheduleCallbackTypes";
import {
  getStoredExecutionContext as getScreenerExecutionContext,
  removeUnownedBaselineSchedules,
  resolveScheduledLogin,
} from "./scheduleMaintenance";
import { runPipelineJob } from "../../supraflo/core/scheduledTasksPipeline";
import type { TradingMode } from "../../../config/modeSwitch";
import {
  createJobRunRecordAdapter,
  resolveLedgerAttribution  } from "@supra/flo/data/ports/createJobRunRecordPorts";
import type { JobRunTrigger   } from "@supra/flo/data/ports/jobRunRecordPorts";
import { isPlatformServiceProvisioned } from "@supra/sec/authz/serviceDispatch";
import { getServiceUserLogin } from "@supra/sec/identity/serviceIdentity";
import { wiredMembershipStore } from "@supra/sec";
import { handleSchedulesRoutes } from "../doors/schedulesHandler";
import type {
  AutonomousOptionsAnalysisOptions,
  AutonomousStrategyDiscoveryOptions,
} from "../../../services/scheduledTasks";
import {
  STALE_ASYNC_JOB_SWEEP_RECORD_ID,
  STALE_LEDGER_SWEEP_RECORD_ID,
  staleAsyncJobSweepOutcome,
  staleLedgerSweepOutcome,
} from "../../../services/sweepWatchdogSchedule";
import type { AsyncJobPayload } from "../../../types";
import { structuredLog } from "../config/host";
import {
  autonomousGoalScreen as autonomousGoalScreenModule,
  autonomousMarketScreen as autonomousMarketScreenModule,
  autonomousOptionsAnalysis as autonomousOptionsAnalysisModule,
  autonomousStrategyDiscovery as autonomousStrategyDiscoveryModule,
  autoRenewETradeTokens as autoRenewETradeTokensModule,
  collectIvHistory as collectIvHistoryModule,
  expireStaleOrderDraft as expireStaleOrderDraftModule,
  runWorkflowStage as runWorkflowStageModule,
  sendScheduledReminder as sendScheduledReminderModule,
} from "../core/callbacks";
import { sweepStaleLedgerTasksDirect } from "../core/ledgerSweep";
import {
  executeAsyncJobOnHost,
  isAsyncJobLocal,
  sweepStaleAsyncJobsOnHost,
} from "../core/jobs";
import { executeResearchScheduleRun } from "../core/research";
import { runRetentionDirect } from "../core/retention";

export const scheduledAgentCallbackExecutionService = {
  async runPipelineJobSchedule(this: ScheduledAgentRuntime, payload: unknown, schedule?: { id?: unknown }): Promise<void> {
    // Issue #6482 — this callback's SDK firings were unrecorded (no
    // recordScheduleCallbackRun wrapper, unlike the other thirteen
    // schedule callbacks), so the kill-switch choke point did not
    // cover it. It now runs through the same wrapper as
    // runResearchSchedule: the firing is recorded, and the
    // kill-switch halts it like every other scheduled firing. A
    // manual trigger (payload.trigger "manual") is never halted.
    const record =
      payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {};
    const jobId = typeof record.jobId === "string" ? record.jobId.trim() : "";
    if (!jobId) {
      throw new BusinessError("FAILURE_SCHEDULE_CALLBACK_PAYLOAD_INVALID", {
        callback: "runPipelineJobSchedule",
        detail: "requires a jobId in its payload; none was supplied, and no job is guessed or invented",
      });
    }
    const userLogin =
      typeof record.userLogin === "string" && record.userLogin.trim()
        ? record.userLogin.trim()
        : undefined;
    // Issue #6557 — the firing payload's broker/provider/mode facts ride
    // the dispatch onto the run's instance, so the terminal record can
    // carry them. A payload that names none dispatches with none, and the
    // run records explicit nulls — never an inferred value.
    const provenance = payloadRunProvenance(payload);
    await recordScheduleCallbackRun("runPipelineJobSchedule",
      payload,
      schedule,
      async () => {
        // Item 2: the execution already lived on this host behind the
        // door — a direct call now, no RPC hop.
        await this.runPipelineJob(jobId, {
          userLogin,
          ...(provenance ? { provenance } : {}),
        });
        return { outcome: "success", descriptor: `pipeline job ${jobId} dispatched` };
      },
      {
        env: this.host.workerEnv(),
        audit: (type, agent, body) => this.audit(type, agent, body),
      },
    );
  },

  /**
   * Issue #6298 (#6029 (a)) — the OODA research run as a stored schedule.
   *
   * It fires through `runResearchAndPublish`, the SAME path a manual run uses,
   * because that path is the one place the six stage dependencies are wired.
   * Routing it through `runPipelineJobSchedule` instead would land on the
   * ScheduledAgent door, whose research deps are the fail-closed defaults and
   * would stop at `FAILURE_RESEARCH_DEPS_MISSING` — a hollow run, which is the
   * outcome #6029 forbids.
   *
   * The payload carries the owner (`userLogin`, falling back to the configured
   * service identity, exactly like the other scheduled callbacks) and the
   * ledger job id — `nightly-research` — so a scheduled run keeps the run
   * ledger join an operator already reads. An unowned firing is skipped, never
   * run as "default": `dispatchResearchEngineRun` refuses that login anyway.
   *
   * Issue #7215: the login is resolved here (from this host's stored
   * screener context) and the research execution runs directly on
   * this host now (core/research.ts) — the same module function the
   * orchestrator's switch case runs.
   */
  async runResearchSchedule(this: ScheduledAgentRuntime, 
    payload?: { userLogin?: string; jobId?: string; trigger?: string },
    schedule?: { id?: unknown },
  ): Promise<void> {
    let outcome: ScheduledCallbackOutcome = { outcome: "skipped", detail: "callback did not run" };
    const run = async (): Promise<ScheduledCallbackOutcome> => {
      const savedContext = await this.getScreenerExecutionContext();
      const userLogin = resolveScheduledLogin(payload?.userLogin, savedContext?.userLogin) || "";
      if (!userLogin) {
        structuredLog.warn("scheduledAgent.unowned_scheduled_research_skipped", {
          message: "[ScheduledAgent] Skipping unowned scheduled research run.",
        });
        return (outcome = { outcome: "skipped", detail: "unowned scheduled research run" });
      }
      const executed = await executeResearchScheduleRun(undefined, undefined, this.directResearchRunDeps(), {
        ...payload,
        userLogin,
      });
      return (outcome = executed ?? { outcome: "skipped", detail: "callback did not run" });
    };
    await recordScheduleCallbackRun("runResearchSchedule", payload, schedule, run, {
      env: this.host.workerEnv(),
      audit: (type, agent, body) => this.audit(type, agent, body),
    });
  },

  // Issue #6503 — the retention firing callback: a stored
  // `retention` schedule fires through the SDK alarm plane like
  // every other stored schedule. Issue #7215 — the retention pass
  // runs directly on this host now (core/retention.ts): the same
  // single entry point, `runRetentionEntryPoint`, called
  // in-process with an in-process fetch of this host's
  // trigger-retention route (so this host's tables are pruned,
  // not the orchestrator's). The run is recorded once, by the
  // recordScheduleCallbackRun wrapper keyed by schedule id — the
  // entry point's own dispatch row is the same firing's dispatch
  // record, not a second one. The Worker 04:00 cron still fires
  // the orchestrator pass through the entry point; the delegated
  // trigger-retention route stays until the store-table moves
  // (#7216/#7217) give every table a D1 home.
  async retention(this: ScheduledAgentRuntime, payload?: { userLogin?: string }, schedule?: { id?: unknown }): Promise<void> {
    return recordScheduleCallbackRun("retention",
      payload,
      schedule,
      async () => {
        const serviceUserLogin = getServiceUserLogin(this.host.workerEnv());
        if (!serviceUserLogin) {
          return {
            outcome: "skipped",
            detail:
              "SERVICE_USER_LOGIN is not configured — retention skipped rather than running unattended work without a verified identity (#2331 slice 2)",
          };
        }
        // The #2331 provisioning gate, evaluated eagerly here so
        // the firing records a skip (not a hollow success) when the
        // service user is not provisioned — the entry point itself
        // only logs and returns in that case.
        const serviceProvisioned = await isPlatformServiceProvisioned(wiredMembershipStore(this.host.workerEnv()), serviceUserLogin, Date.now());
        if (!serviceProvisioned) {
          return {
            outcome: "skipped",
            detail:
              "service user is not provisioned for the platform tier — retention skipped rather than running unattended work without a verified identity (#2331 slice 2)",
          };
        }
        // The entry point returns void (it throws on a failed
        // dispatch, which the wrapper records as a failure): a
        // return here means the pass ran.
        await runRetentionDirect({
          env: this.host.workerEnv(),
          serviceUserLogin,
          serviceProvisioned,
          retentionFetch: async (request) => {
            const url = new URL(request.url);
            const response = await handleSchedulesRoutes(undefined, undefined, this.schedulesRouteContext(), request, url, url.pathname, this.sessionKey());
            return response ?? new Response("Not found", { status: 404 });
          },
          recordDispatch: async (input) => {
            try {
              await recordCronDispatchRun(
                createJobRunRecordAdapter(this.host.workerEnv()),
                input,
                resolveLedgerAttribution(this.host.workerEnv()),
              );
            } catch {
              // Best-effort dispatch row: the retention pass itself
              // still ran; a failed ledger write must not fail it.
            }
          },
          logError: (...args) => structuredLog.error("scheduledAgent.retention_entry_point", { message: String(args[0]) }),
          logInfo: (...args) => structuredLog.info("scheduledAgent.retention_entry_point", { message: String(args[0]) }),
        });
        return {
          outcome: "success",
          descriptor: "retention pass complete",
        };
      },
      { env: this.host.workerEnv(), audit: (type, agent, payload) => this.audit(type, agent, payload) },
    );
  },

  // Issue #3121 #3310: extracted to ./orchestrator/scheduledCallbacks.ts (runWorkflowStage);
  // the method records its own run (recordScheduleCallbackRun,
  // mirroring the four creatable callbacks) — the per-stage
  // workflow firing callback, internal-only. The delegate reports
  // the run id as its descriptor; a throw records failure and
  // rethrows (the delegate itself never throws for a failed or
  // skipped run — see the #2964 contract in scheduledCallbacks).
  // Issue #7215: the SDK schedule id rides in payload.scheduleId
  // (the delegate prefers it over the schedule argument) — the
  // delegate runs in-process now, no RPC.
  async runWorkflowStage(this: ScheduledAgentRuntime, payload?: {
    jobId?: string;
    nodePath?: string;
    stageId?: string;
    scheduleId?: string;
    trigger?: "manual" | "scheduled";
    userLogin?: string;
  }, schedule?: { id?: unknown }): Promise<void> {
    return recordScheduleCallbackRun("runWorkflowStage",
      payload,
      schedule,
      async () => {
        const outcome = await runWorkflowStageModule(undefined, undefined, this.directScheduledCallbacksDeps(), {
          ...payload,
          scheduleId:
            (typeof payload?.scheduleId === "string" && payload.scheduleId) ||
            (typeof schedule?.id === "string" ? schedule.id : undefined),
        } as Parameters<typeof runWorkflowStageModule>[3]);
        return outcome ?? { outcome: "skipped", detail: "callback did not run" };
      },
      { env: this.host.workerEnv(), audit: (type, agent, payload) => this.audit(type, agent, payload) },
    );
  },

  // Issue #992: extracted to ./orchestrator/scheduledCallbacks.ts (autoRenewETradeTokens);
  // Issue #3788: the method records its own run (recordScheduleCallbackRun,
  // mirroring the four creatable callbacks) — before this slice, SDK
  // firings of this internal-only callback left no per-run record
  // (the #2964 carried gap), so the schedule watchdog could not
  // observe it. The delegate reports no outcome, so a completed
  // invocation records success; a throw records failure and rethrows.
  async autoRenewETradeTokens(this: ScheduledAgentRuntime, payload?: { userLogin?: string; env?: string }, schedule?: { id?: unknown }): Promise<void> {
    return recordScheduleCallbackRun("autoRenewETradeTokens",
      payload,
      schedule,
      async () => {
        // Issue #7215 — direct module call, no RPC.
        await autoRenewETradeTokensModule(undefined, undefined, this.directScheduledCallbacksDeps(), payload);
        return { outcome: "success", descriptor: "token renewal complete" };
      },
      { env: this.host.workerEnv(), audit: (type, agent, payload) => this.audit(type, agent, payload) },
    );
  },

  // Issue #992: extracted to ./orchestrator/scheduledCallbacks.ts (autonomousMarketScreen);
  // Issue #5100 (F3 of #5094): fire-time binding enforcement — the one
  // enforcement point for the four account-scoped schedule callbacks
  // (see ./scheduleBindingGuard.ts, the one implementation
  // both schedule hosts use). Issue #6301: the guard's resolved binding
  // is stamped onto the outcome so the runs ledger records the run's
  // broker/mode.
  async autonomousMarketScreen(this: ScheduledAgentRuntime, payload?: {
    sector?: string;
    universe?: string;
    maxItems?: number;
    broadcast?: boolean;
    trigger?: JobRunTrigger;
    userLogin?: string;
    environment?: TradingMode;
    emailTo?: string;
    slackChannel?: string;
    webhookUrl?: string;
    pushToSlack?: boolean;
    filters?: import("../../../types").StockScreenerFilter;
    provider?: import("../../../trading").StockScreenProvider;
    stageChain?: import("../../../types").StageChainConfig;
    /** Issue #2373 (slice C): schedule kind + submission
     *  authorization, forwarded to the scheduled callback. */
    scheduleKind?: "one_off" | "recurring";
    authorizedAtSubmission?: boolean;
    /** Issue #5100 (F3 of #5094): the binding tuple stamped at
     *  creation; the fire-time guard re-validates it. */
    brokerId?: string;
    mode?: "live" | "paper";
    accountType?: string;
    accountId?: string;
  }, schedule?: { id?: unknown }): Promise<void> {
    return recordScheduleCallbackRun("autonomousMarketScreen",
      payload,
      schedule,
      async () => {
        const guard = await enforceScheduleBinding(this.scheduleBindingGuardDeps(), payload, "autonomousMarketScreen");
        if (!guard.ok) {
          if (guard.resolved) return outcomeWithBinding({ outcome: "skipped", detail: guard.code }, guard.resolved);
          return { outcome: "skipped", detail: guard.code };
        }
        // Issue #7215 — direct module call, no RPC.
        const outcome = await autonomousMarketScreenModule(undefined, undefined, this.directScheduledCallbacksDeps(), payload);
        return outcomeWithBinding(outcome ?? { outcome: "skipped", detail: "callback did not run" }, {
          brokerId: guard.tuple.broker,
          mode: guard.tuple.mode,
          ...(guard.modeSource ? { modeSource: guard.modeSource } : {}),
        });
      },
      { env: this.host.workerEnv(), audit: (type, agent, payload) => this.audit(type, agent, payload) },
    );
  },

  // Consolidation C1 (issue #1201): extracted to ./orchestrator/scheduledCallbacks.ts (autonomousGoalScreen);
  // Issue #2964: recording wrapper, same pattern as autonomousMarketScreen.
  async autonomousGoalScreen(this: ScheduledAgentRuntime, payload?: {
    goalKind?: string;
    direction?: string;
    scenarioId?: string;
    symbols?: string[];
    assetClasses?: ("stocks" | "options")[];
    trigger?: "manual" | "scheduled";
    userLogin?: string;
    environment?: TradingMode;
    emailTo?: string;
    slackChannel?: string;
    pushToSlack?: boolean;
    /** Issue #2373 (slice C): schedule kind + submission
     *  authorization, forwarded to the scheduled callback. */
    scheduleKind?: "one_off" | "recurring";
    authorizedAtSubmission?: boolean;
    /** Issue #5100 (F3 of #5094): the binding tuple stamped at
     *  creation; the fire-time guard re-validates it. */
    brokerId?: string;
    mode?: "live" | "paper";
    accountType?: string;
    accountId?: string;
  }, schedule?: { id?: unknown }): Promise<void> {
    return recordScheduleCallbackRun("autonomousGoalScreen",
      payload,
      schedule,
      async () => {
        const guard = await enforceScheduleBinding(this.scheduleBindingGuardDeps(), payload, "autonomousGoalScreen");
        if (!guard.ok) {
          if (guard.resolved) return outcomeWithBinding({ outcome: "skipped", detail: guard.code }, guard.resolved);
          return { outcome: "skipped", detail: guard.code };
        }
        // Issue #7215 — direct module call, no RPC.
        const outcome = await autonomousGoalScreenModule(undefined, undefined, this.directScheduledCallbacksDeps(), payload);
        return outcomeWithBinding(outcome ?? { outcome: "skipped", detail: "callback did not run" }, {
          brokerId: guard.tuple.broker,
          mode: guard.tuple.mode,
          ...(guard.modeSource ? { modeSource: guard.modeSource } : {}),
        });
      },
      { env: this.host.workerEnv(), audit: (type, agent, payload) => this.audit(type, agent, payload) },
    );
  },

  /**
   * Cloudflare Agents Scheduled Callback: Autonomous Options Intelligence
   * Runs cross-symbol options discovery and dispatches omnichannel push alerts
   *
   * Item 2: the dispatch moved here — waitForPendingTurn, the unowned
   * check, the binding guard, and the duplicate-minute-slot suppression
   * all run on this host. The service execution, the orchestrator-run
   * record, and the client broadcast stay on the orchestrator (the
   * execute RPC, with the resolved userLogin/environment riding the
   * payload).
   */
  async autonomousOptionsAnalysis(this: ScheduledAgentRuntime, payload?: AutonomousOptionsAnalysisOptions, schedule?: { id?: unknown }): Promise<void> {
    // No waitForPendingTurn here: the pending chat turn is the
    // orchestrator's stash (its private waitForPendingTurn polls
    // this.pendingTurn), and this host runs no chat turns. The wait
    // moved with the execution into executeOptionsAnalysisRun, where
    // the turn and the service both live.
    // Issue #2964: outcome stash, same pattern as the extracted callbacks.
    let outcome: ScheduledCallbackOutcome = { outcome: "skipped", detail: "callback did not run" };
    // Issue #6301: the guard's resolved binding, attached to the final
    // outcome so the ledger records the run's broker/mode.
    let runBroker: ScheduledCallbackBroker | undefined;
    const runAnalysis = async (): Promise<ScheduledCallbackOutcome> => {
      const savedContext = await this.getScreenerExecutionContext();
      const userLogin = resolveScheduledLogin(payload?.userLogin, savedContext?.userLogin) || "";
      const environment = payload?.environment || savedContext?.environment;
      if (payload?.trigger !== "manual" && !userLogin) {
        await removeUnownedBaselineSchedules(undefined, undefined, this.scheduleMaintenanceContext());
        structuredLog.warn("scheduledAgent.unowned_scheduled_options_screen_skipped", {
          message: "[ScheduledAgent] Skipping unowned scheduled options screen.",
        });
        return (outcome = { outcome: "skipped", detail: "unowned scheduled options screen" });
      }
      // Issue #5100 (F3 of #5094): fire-time binding enforcement —
      // the stamped tuple is re-validated before the service runs; a
      // refusal records a skipped run with the code as the detail.
      // Issue #6301: a pre-F3 unstamped payload resolves from the
      // one defaults home instead of being refused; the resolved
      // binding rides the outcome to the ledger. (After the unowned
      // check above, so its baseline-schedule cleanup still runs for
      // ownerless schedules.)
      {
        const guard = await enforceScheduleBinding(this.scheduleBindingGuardDeps(), payload, "autonomousOptionsAnalysis");
        if (!guard.ok) {
          if (guard.resolved) runBroker = guard.resolved;
          return (outcome = { outcome: "skipped", detail: guard.code });
        }
        runBroker = {
          brokerId: guard.tuple.broker,
          mode: guard.tuple.mode,
          ...(guard.modeSource ? { modeSource: guard.modeSource } : {}),
        };
      }
      if (payload?.trigger !== "manual") {
        const slot = new Date().toISOString().slice(0, 16);
        const thesis = payload?.thesis || "bullish";
        const slotKey = `${thesis}:${slot}`;
        this.state.scheduledOptionsSlots ??= new Set<string>();
        if (this.state.scheduledOptionsSlots.has(slotKey)) {
          return (outcome = { outcome: "skipped", detail: "duplicate minute slot (in-memory)" });
        }
        if (this.state.scheduledOptionsSlots.size > 32) this.state.scheduledOptionsSlots.clear();
        this.state.scheduledOptionsSlots.add(slotKey);
        const key = `options:scheduled:last-slot:${thesis}`;
        const last = await this.host.storage.get<{ slot: string }>(key);
        if (last?.slot === slot) {
          structuredLog.warn("scheduledAgent.duplicate_scheduled_options_scan_suppressed", {
            message: `[ScheduledAgent] Suppressing duplicate scheduled options scan (${thesis}) in ${slot}Z`,
            thesis,
            slot,
          });
          return (outcome = { outcome: "skipped", detail: "duplicate minute slot (persistent)" });
        }
        await this.host.storage.put(key, { slot });
      }
      // #8628 — direct module call on this host (D1 ORM/ports), no RPC.
      const executed = await autonomousOptionsAnalysisModule(
        undefined,
        undefined,
        this.directScheduledCallbacksDeps(),
        { ...payload, userLogin, environment },
      );
      return (outcome = executed ?? { outcome: "skipped", detail: "callback did not run" });
    };

    // Issue #2964: record the run, then return void as before. A
    // throwing run records a failure and the throw still propagates
    // (SDK retry policy preserved).
    await recordScheduleCallbackRun("autonomousOptionsAnalysis",
      payload,
      schedule,
      async () => {
        if (typeof this.host.keepAliveWhile === "function") {
          await this.host.keepAliveWhile(runAnalysis);
        } else {
          await runAnalysis();
        }
        return runBroker ? outcomeWithBinding(outcome, runBroker) : outcome;
      },
      { env: this.host.workerEnv(), audit: (type, agent, payload) => this.audit(type, agent, payload) },
    );
  },

  // Issue #992: extracted to ./orchestrator/scheduledCallbacks.ts (autonomousStrategyDiscovery);
  // Issue #2964: recording wrapper, same pattern as autonomousMarketScreen.
  async autonomousStrategyDiscovery(this: ScheduledAgentRuntime, payload?: AutonomousStrategyDiscoveryOptions, schedule?: { id?: unknown }): Promise<void> {
    return recordScheduleCallbackRun("autonomousStrategyDiscovery",
      payload,
      schedule,
      async () => {
        const guard = await enforceScheduleBinding(this.scheduleBindingGuardDeps(), payload, "autonomousStrategyDiscovery");
        if (!guard.ok) {
          if (guard.resolved) return outcomeWithBinding({ outcome: "skipped", detail: guard.code }, guard.resolved);
          return { outcome: "skipped", detail: guard.code };
        }
        // Issue #7215 — direct module call, no RPC.
        const outcome = await autonomousStrategyDiscoveryModule(undefined, undefined, this.directScheduledCallbacksDeps(), payload);
        return outcomeWithBinding(outcome ?? { outcome: "skipped", detail: "callback did not run" }, {
          brokerId: guard.tuple.broker,
          mode: guard.tuple.mode,
          ...(guard.modeSource ? { modeSource: guard.modeSource } : {}),
        });
      },
      { env: this.host.workerEnv(), audit: (type, agent, payload) => this.audit(type, agent, payload) },
    );
  },

  // Issue #992: extracted to ./orchestrator/scheduledCallbacks.ts (collectIvHistory);
  // Issue #3788: records its own run — see the token-renewal wrapper above
  // (the #2964 carried gap for internal-only callbacks).
  async collectIvHistory(this: ScheduledAgentRuntime, payload?: { symbols?: string[]; environment?: TradingMode; userLogin?: string }, schedule?: { id?: unknown }): Promise<void> {
    return recordScheduleCallbackRun("collectIvHistory",
      payload,
      schedule,
      async () => {
        // Issue #7215 — direct module call, no RPC.
        await collectIvHistoryModule(undefined, undefined, this.directScheduledCallbacksDeps(), payload);
        return { outcome: "success", descriptor: "IV collection complete" };
      },
      { env: this.host.workerEnv(), audit: (type, agent, payload) => this.audit(type, agent, payload) },
    );
  },

  // Issue #992: extracted to ./orchestrator/scheduledCallbacks.ts (expireStaleOrderDraft);
  // Issue #3788: records its own run — see the token-renewal wrapper above
  // (the #2964 carried gap for internal-only callbacks).
  async expireStaleOrderDraft(this: ScheduledAgentRuntime, payload: { orderId: string; userLogin?: string }, schedule?: { id?: unknown }): Promise<void> {
    return recordScheduleCallbackRun("expireStaleOrderDraft",
      payload,
      schedule,
      async () => {
        // #8628 — direct module call (mas_trades is D1), no RPC.
        await expireStaleOrderDraftModule(undefined, undefined, this.directScheduledCallbacksDeps(), payload);
        return { outcome: "success", descriptor: "stale order draft expired" };
      },
      { env: this.host.workerEnv(), audit: (type, agent, payload) => this.audit(type, agent, payload) },
    );
  },

  // Issue #992: extracted to ./orchestrator/scheduledCallbacks.ts (sendScheduledReminder);
  // Issue #4186: records its own run — see the token-renewal wrapper above
  // (the #3394 carried gap — the NLQ-armed reminder callback).
  // The SDK fires this as method.call(this, payload, schedule), so the
  // schedule object arrives as the second argument and the wrapper records
  // the run against schedule.id (manual triggers resolve via the payload's
  // stamped scheduleId instead). The delegate reports no outcome, so a
  // completed invocation records success; a throw records failure and rethrows.
  async sendScheduledReminder(this: ScheduledAgentRuntime, payload: { reminderId: string; message: string; userLogin?: string }, schedule?: { id?: unknown }): Promise<void> {
    return recordScheduleCallbackRun("sendScheduledReminder",
      payload,
      schedule,
      async () => {
        // #8628 — direct module call (mas_messages is D1), no RPC.
        await sendScheduledReminderModule(undefined, undefined, this.directScheduledCallbacksDeps(), payload);
        return { outcome: "success", descriptor: "reminder dispatched" };
      },
      { env: this.host.workerEnv(), audit: (type, agent, payload) => this.audit(type, agent, payload) },
    );
  },

  // Issue #992: extracted to ../supra/supraflo/core/asyncJobs.ts (executeAsyncJob);
  // Issue #3788: records its own run — see the token-renewal wrapper above
  // (the #2964 carried gap for internal-only callbacks). Every
  // invocation of this method is a firing (SDK schedule or manual
  // trigger route), so recording here cannot double-record: the
  // trigger route treats recorded callbacks as self-recording.
  async executeAsyncJob(this: ScheduledAgentRuntime, payload: AsyncJobPayload, schedule?: { id?: unknown }): Promise<void> {
    return recordScheduleCallbackRun("executeAsyncJob",
      payload,
      schedule,
      async () => {
        // Issue #3121 (SupraTik phase 1, item 5) — the row decides
        // the execution host: a job minted here lives in this host's
        // store and executes locally (same session + store); a job
        // minted on the orchestrator arrives here through the shim
        // and still RPCs there, where its row lives. The claim guard
        // inside the module fn makes the branch safe under duplicate
        // firings. (The presence read may fail a stale running row
        // on read — the #3784 read-path reap, by design.)
        // Issue #7215 — the local leg runs through the core seam
        // (core/jobs.ts); the remote leg stays on the deprecated
        // RPC: no discrete job is registered for executeAsyncJob
        // and the R2 workflow executor cannot read the orchestrator
        // DO async-job store — dispatch is blocked on the
        // async-job store move to D1 (#7216/#7217 family).
        if (await isAsyncJobLocal(this.asyncJobsContext(), payload.jobId)) {
          await executeAsyncJobOnHost(this.asyncJobsContext(), payload);
        } else {
          // #8628 — mas_async_jobs is one D1 store (#7505); a row
          // absent under this host's session is not executable here
          // and no DO RPC remains to reach another session's row.
          // Refuse by name (recorded as a failure), never fabricate.
          throw new BusinessError("FAILURE_ASYNC_JOB_NOT_ON_HOST", {
            jobId: payload.jobId,
            detail:
              "async job row is not in this host's D1 session scope; the Orchestrator DO execution leg is retired (#8628)",
          });
        }
        return { outcome: "success", descriptor: "async job executed" };
      },
      { env: this.host.workerEnv(), audit: (type, agent, payload) => this.audit(type, agent, payload) },
    );
  },

  // Issue #3784: extracted to ../supra/supraflo/core/asyncJobs.ts
  // (sweepStaleAsyncJobs) — the scheduled callback that applies the
  // read path's reap + stuck alert to stale `running` rows without
  // a read. Armed from service-trigger beside the #618 ledger sweep.
  // Issue #3121 #4242: the method records its own run
  // (recordScheduleCallbackRun, the #3394 wrapper, mirroring the
  // ledger sweep) — before this slice, SDK firings of the sweep left
  // no per-run ledger record, so the home could not show its last
  // run. The sweep-result object maps to an outcome through
  // staleAsyncJobSweepOutcome (counts in detail); the wrapper's
  // schedule is the normalized record id, never the SDK alarm id.
  // Item 5: the sweep fans out to both sessions the scheduler knows
  // — this host's rows (feed jobs minted here) locally, and the
  // shared orchestrator's rows (followup jobs minted there) via the
  // execute RPC. Per-user sessions keep start-time recovery only
  // (their service-trigger legs stay — see the item-5 design note).
  async sweepStaleAsyncJobs(this: ScheduledAgentRuntime, payload?: unknown): Promise<{ examined: number; alerted: number; reaped: number }> {
    let result: { examined: number; alerted: number; reaped: number } = { examined: 0, alerted: 0, reaped: 0 };
    await recordScheduleCallbackRun("sweepStaleAsyncJobs",
      payload,
      { id: STALE_ASYNC_JOB_SWEEP_RECORD_ID },
      async () => {
        // #8628 — one D1 mas_async_jobs store (#7505): the host
        // sweep is the whole sweep; the remote DO leg is retired.
        result = await sweepStaleAsyncJobsOnHost(this.asyncJobsContext());
        return staleAsyncJobSweepOutcome(result);
      },
      { env: this.host.workerEnv(), audit: (type, agent, payload) => this.audit(type, agent, payload) },
    );
    return result;
  },

  // Issue #618 (R4 follow-up): Cloudflare Agents Scheduled Callback
  // that closes stale research and screener task records (#615) for
  // this instance's user. Each ledger is swept in isolation so one
  // failure cannot block the other; swept tasks end escalated, never
  // auto-rerun.
  // Item 2: the execution (`sweepStaleLedgerTasksUnrecorded`) stays on
  // the orchestrator; the arming moves in item 3.
  async sweepStaleLedgerTasks(this: ScheduledAgentRuntime, payload?: { userLogin?: string }): Promise<{ userLogin: string | null; researchSwept: number; screenerSwept: number; researchPruned: number; screenerPruned: number }> {
    let result: { userLogin: string | null; researchSwept: number; screenerSwept: number; researchPruned: number; screenerPruned: number } = { userLogin: null, researchSwept: 0, screenerSwept: 0, researchPruned: 0, screenerPruned: 0 };
    await recordScheduleCallbackRun("sweepStaleLedgerTasks",
      payload,
      { id: STALE_LEDGER_SWEEP_RECORD_ID },
      async () => {
        // #8628 — direct sweep on this host (core/ledgerSweep.ts).
        const context = await this.getScreenerExecutionContext();
        result = await sweepStaleLedgerTasksDirect(
          {
            env: this.host.workerEnv(),
            contextUserLogin: context?.userLogin,
            sessionKey: () => this.sessionKey(),
          },
          payload,
        );
        return staleLedgerSweepOutcome(result);
      },
      { env: this.host.workerEnv(), audit: (type, agent, payload) => this.audit(type, agent, payload) },
    );
    return result;
  },

  /**
   * Issue #8628 (Orchestrator DO exit) — the one non-recording
   * direct execution entry for schedule callbacks, replacing
   * OrchestratorAgent.executeScheduleCallback. The firer
   * (dispatchScheduleCallbackFromWorker) and the Worker schedules
   * context dispatch here; recording stays with the recorded
   * wrappers / firer claim, exactly as the DO entry behaved.
   * Every leg is a direct module call on this host over D1.
   */
  async executeScheduleCallbackDirect(this: ScheduledAgentRuntime,
    callback: string,
    payload?: unknown,
  ): Promise<ScheduleCallbackExecutionResult> {
    const p = (payload ?? {}) as Record<string, unknown>;
    const deps = () => this.directScheduledCallbacksDeps();
    switch (callback) {
      case "runResearchSchedule": {
        const savedContext = await this.getScreenerExecutionContext();
        const userLogin =
          resolveScheduledLogin(
            typeof p.userLogin === "string" ? p.userLogin : undefined,
            savedContext?.userLogin,
          ) || "";
        if (!userLogin) {
          return {
            outcome: {
              outcome: "skipped",
              detail: "unowned scheduled research run",
            },
          };
        }
        return {
          outcome: await executeResearchScheduleRun(
            undefined,
            undefined,
            this.directResearchRunDeps(),
            { ...p, userLogin } as {
              userLogin?: string;
              jobId?: string;
              trigger?: string;
            },
          ),
        };
      }
      case "autonomousOptionsAnalysis": {
        const savedContext = await this.getScreenerExecutionContext();
        const userLogin =
          resolveScheduledLogin(
            typeof p.userLogin === "string" ? p.userLogin : undefined,
            savedContext?.userLogin,
          ) || "";
        return {
          outcome: await autonomousOptionsAnalysisModule(
            undefined,
            undefined,
            deps(),
            {
              ...(p as AutonomousOptionsAnalysisOptions),
              userLogin,
              environment:
                (p.environment as AutonomousOptionsAnalysisOptions["environment"]) ??
                savedContext?.environment,
            } as Parameters<typeof autonomousOptionsAnalysisModule>[3],
          ),
        };
      }
      case "autonomousMarketScreen":
        return {
          outcome: await autonomousMarketScreenModule(
            undefined,
            undefined,
            deps(),
            payload as Parameters<typeof autonomousMarketScreenModule>[3],
          ),
        };
      case "autonomousGoalScreen":
        return {
          outcome: await autonomousGoalScreenModule(
            undefined,
            undefined,
            deps(),
            payload as Parameters<typeof autonomousGoalScreenModule>[3],
          ),
        };
      case "autonomousStrategyDiscovery":
        return {
          outcome: await autonomousStrategyDiscoveryModule(
            undefined,
            undefined,
            deps(),
            payload as Parameters<typeof autonomousStrategyDiscoveryModule>[3],
          ),
        };
      case "autoRenewETradeTokens":
        await autoRenewETradeTokensModule(
          undefined,
          undefined,
          deps(),
          payload as Parameters<typeof autoRenewETradeTokensModule>[3],
        );
        return { outcome: undefined };
      case "collectIvHistory":
        await collectIvHistoryModule(
          undefined,
          undefined,
          deps(),
          payload as Parameters<typeof collectIvHistoryModule>[3],
        );
        return { outcome: undefined };
      case "expireStaleOrderDraft":
        await expireStaleOrderDraftModule(
          undefined,
          undefined,
          deps(),
          payload as Parameters<typeof expireStaleOrderDraftModule>[3],
        );
        return { outcome: undefined };
      case "sendScheduledReminder":
        await sendScheduledReminderModule(
          undefined,
          undefined,
          deps(),
          payload as Parameters<typeof sendScheduledReminderModule>[3],
        );
        return { outcome: undefined };
      case "runWorkflowStage":
        return {
          outcome: await runWorkflowStageModule(
            undefined,
            undefined,
            deps(),
            payload as Parameters<typeof runWorkflowStageModule>[3],
            undefined,
          ),
        };
      case "executeAsyncJob": {
        const jobId = (p as { jobId: string }).jobId;
        if (!(await isAsyncJobLocal(this.asyncJobsContext(), jobId))) {
          throw new BusinessError("FAILURE_ASYNC_JOB_NOT_ON_HOST", {
            jobId,
            detail:
              "async job row is not in this host's D1 session scope; the Orchestrator DO execution leg is retired (#8628)",
          });
        }
        await executeAsyncJobOnHost(this.asyncJobsContext(), { jobId });
        return { outcome: undefined };
      }
      case "sweepStaleLedgerTasks": {
        const context = await this.getScreenerExecutionContext();
        const result = await sweepStaleLedgerTasksDirect(
          {
            env: this.host.workerEnv(),
            contextUserLogin: context?.userLogin,
            sessionKey: () => this.sessionKey(),
          },
          p as { userLogin?: string },
        );
        return { outcome: staleLedgerSweepOutcome(result), result };
      }
      case "sweepStaleAsyncJobs": {
        const result = await sweepStaleAsyncJobsOnHost(this.asyncJobsContext());
        return { outcome: staleAsyncJobSweepOutcome(result), result };
      }
      default:
        throw new Error(
          `Schedule callback '${callback}' is not executable on the SupraTik Worker runtime.`,
        );
    }
  },
};

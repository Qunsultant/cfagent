/**
 * SupraTik core — Goal tick host adapter, alarm riders, heartbeat, goal CRUD/trigger (#7605/#7614). Tick firing and the two clocks stay until the firer cutover (#7604, owner-gated).
 *
 * Extracted verbatim from src/agents/scheduled-agent.ts in the
 * #7606 one-PR thin-agent extraction: the agent file is a thin
 * wrapper delegating to this service through the host port
 * (../ports/host.ts). Behaviour, records, and provenance are
 * unchanged; only the code home moved.
 * Exit #7734: superseded by in-process rider doors in src/supra/supratik/doors/.
 */
import { BusinessError } from "../../../outcomes/outcomeAspects";
import type { ScheduledAgentRuntime } from "../ports/host";
import {
  auditBlockedChainFiring,
  auditSuccessfulChainFiring,
  CHAIN_EXECUTE_OPERATION,
  decideChainFiring,
} from "../../../agentic/chainFiring";
import { isGovernedHalted } from "../../../agentic/chainGovernance";
import { markSynthesizedFired } from "../../../agentic/jobSynthesis";
import {
  persistScreenerReportCanonical as persistScreenerReportCanonicalModule,
} from "../../../agents/orchestrator/reportDispatch";
import {
  postSlackText,
  runResourceCapAlert,
  runResourceComparison,
  runResourceRollup,
} from "../../../agents/resourceGoals";
import { buildSocialEnv } from "../../../agents/social/config";
import {
  deliverPendingApprovals,
  fetchSlackPost,
} from "../../../agents/social/delivery";
import {
  createSocialBriefStoreFromEnv,
  createSocialPipelineStoresFromEnv,
  createSocialStoresFromEnv,
} from "../../../data/d1SocialAdapter";
import {
  executeSocialGoal,
  priorDates,
} from "../../../agents/social/goalExecutor";
import { createFetchSocialTransport } from "../../../agents/social/liveTransport";
import {
  runSocialDailyPipeline,
  SOCIAL_DAILY_PIPELINE_ID,
} from "../../../agents/social/pipeline";
import { createMemoryDryRunSink } from "../../../agents/social/publisher";
import { HEARTBEAT_ALARM_CALLBACK } from "../../../config/heartbeatWatchdog";
import { readAgentDbHalt } from "../../../data/createGovernancePorts";
import { createD1ResourceDb } from "../../../data/d1ResourceUsageAdapter";
import { createObservabilitySink } from "../../../observability/createObservabilityPorts";
import { createOtelMetrics } from "../../../observability/otelMetricsProvider";
import { AGENTIC_SPEND_AGENT_ID } from "../../../payments/ledger";
import type {
  ScheduledGoal,
  ScheduleTick,
} from "../../../schedule";
import { resolveIaaaTenant } from "@supra/sec/doors/iaaaGithubEndToEnd";
import { isPlatformServiceProvisioned } from "@supra/sec/authz/serviceDispatch";
import { getServiceUserLogin } from "@supra/sec/identity/serviceIdentity";
import { wiredMembershipStore } from "@supra/sec/sessions/session";
import type { AgentScheduleLoopSettingsResolution } from "../../../services/agentScheduleLoopSettings";
import {
  buildGoalScheduleAuditEvent,
  HEARTBEAT_ALARM_ORIGIN,
  provenanceFromPayload,
  stampScheduleProvenance,
  systemProvenance,
  zonedDateParts,
  type GoalScheduleAuditEvent,
} from "../../../services/consolidatedScheduling";
import type { ChainRunResult } from "../../../services/goalChainRunner";
import {
  claimGoalFiring,
  releaseGoalFiring,
} from "../../../services/goalFiringClaims";
import { isHeartbeatAlarmTick } from "../../../services/heartbeatClock";
import { OPPORTUNITY_HUNT_OPERATION } from "../../../services/opportunityHunt";
import { dispatchTickRiders } from "../../../services/tickRiders";
import type { Env } from "../../../types";
import {
  chainFromRecord,
  resolveReaderHalt,
  shardProvenanceOf,
  structuredLog,
  type ScheduledAgentCronOpts,
} from "../config/host";
import { postScheduleAuditEventDirect } from "../core/audit";
import {
  runAutopilotMonthlyEvaluationDirect,
  type AutopilotMonthlyEvaluationResult,
} from "../core/autopilot";
import {
  createGoalFiringMarkerStoreD1,
  createWatchdogMarkerDb,
} from "../core/goals";
import { createDirectTickFetch } from "../core/tick";
import { runGoalTick } from "../core/tickEngine";
import { createDeprecatedOrchestratorLegacyFetch } from "../adapters/orchestratorDelegation.deprecated";

export const scheduledAgentGoalExecutionService = {
  /**
   * Cron entrypoint, invoked by the Workers runtime on each
   * triggers.crons tick. Evaluates due goals and dispatches work.
   *
   * Issue #1391: production calls onCron() with 0 arguments across the
   * Durable Object RPC boundary; the agent reads this.host.workerEnv() directly.
   * Passing the Worker Env across the DO RPC boundary throws DataCloneError
   * because binding objects cannot be serialized.
   *
   * For backwards compatibility with unit tests, onCron accepts either
   * onCron(), onCron(opts), or onCron(env, opts).
   */
  async onCron(this: ScheduledAgentRuntime, 
    envOrOpts?: Env | ScheduledAgentCronOpts,
    maybeOpts?: ScheduledAgentCronOpts,
  ): Promise<ScheduleTick> {
    let env: Env = this.host.workerEnv();
    let opts: ScheduledAgentCronOpts | undefined = maybeOpts;

    if (envOrOpts) {
      if (
        typeof envOrOpts === "object" &&
        ("PAYMENTS_AGENT" in envOrOpts || "AGENT_DB" in envOrOpts)
      ) {
        env = envOrOpts as Env;
      } else if (!opts) {
        opts = envOrOpts as ScheduledAgentCronOpts;
      }
    }
    const now = new Date();
    // Issue #7424 — the goal-firing marker store for this tick
    // lives in D1 now (createGoalFiringMarkerStoreD1, behind the
    // #7215 port); the DO key goalFiring:<goalId> is orphaned dead
    // data. Built once per tick; claim and release share it.
    const goalFiringMarkers = createGoalFiringMarkerStoreD1(
      createWatchdogMarkerDb(this.host.bindings.agentDb),
    );

    // Issue #4234 (ADR 0030) — the heartbeat alarm tick: the SDK
    // invokes a scheduled callback as `handler(payload, schedule)`,
    // so a second argument that is an `onCron` Schedule row marks
    // this invocation as the alarm firing. Every other shape (RPC
    // `onCron()`, manual trigger, test call) is not the alarm and
    // behaves exactly as today.
    const isAlarmTick = isHeartbeatAlarmTick(envOrOpts, maybeOpts);

    // Issue #7603 (first slice of the #7602 dispatcher move) — the
    // goal evaluation loop is the portable SupraTik tick engine
    // (core/tickEngine.ts) now; this method is its DO host adapter.
    // It wires the engine's ports to today's stores and supplies
    // today's operation branches verbatim as the one operation
    // port. Both clocks keep firing exactly as today (Worker RPC
    // and the heartbeat alarm), the alarm riders still dispatch
    // below after the engine returns, and no firer, behaviour,
    // record, or provenance changes in this slice.
    const result = await runGoalTick(
      { now, forceGoalId: opts?.forceGoalId },
      {
        // Issue #4234 — the #2331 slice 2 provisioning guard, alarm
        // ticks only: the tick skips with a logged reason if the
        // platform-tier service user is not provisioned. The skip
        // is recorded as a tick by the engine (so the watchdog
        // still sees the alarm fired), with the reason in its
        // errors; the log line fires here, before that record,
        // exactly as the inline gate ordered it.
        checkAlarmGate: async () => {
          if (!isAlarmTick) return { kind: "not-alarm" as const };
          const alarmUserLogin = getServiceUserLogin(env);
          const serviceProvisioned =
            alarmUserLogin !== null &&
            (await isPlatformServiceProvisioned(
              wiredMembershipStore(env),
              alarmUserLogin,
              now.getTime(),
            ));
          if (!serviceProvisioned || alarmUserLogin === null) {
            const reason = !alarmUserLogin
              ? "SERVICE_USER_LOGIN is not configured"
              : "service user is not provisioned for the platform tier";
            const detail = `${reason} — heartbeat tick skipped rather than running unattended work without a verified identity (#2331 slice 2)`;
            structuredLog.error(
              "scheduledAgent.heartbeat_tick_skipped_unprovisioned",
              {
                message: `[ScheduledAgent][onCron] ${detail}`,
              },
            );
            return { kind: "skip" as const, detail };
          }
          return { kind: "proceed" as const, userLogin: alarmUserLogin };
        },
        loadGoals: async () =>
          opts?.preloadedGoals ?? (await this.loadGoalRecords()),
        // #1517: global-halt state for governed chain goals only;
        // other goals are unaffected. A supplied sql wins over a
        // supplied flag only when the flag is absent — an explicit
        // halted:true is never overridden by a sql read.
        // #1548 (slice 0): the bare tick finally sees the global
        // halt: an injected reader wins over the binding read, and
        // the binding read (this.host.bindings.agentDb, the DO's own env) is
        // the production path. Unbound + no reader = legacy
        // behavior (false). The governed predicate stays the
        // decision-maker.
        // Issue #3179: the tick's tenant context is threaded in by
        // the caller when one exists (opts.tenantId); otherwise the
        // tick uses the deployment default — resolved explicitly,
        // and logged, never a silent hardcoded literal. The cron
        // trigger scans all goals and has no single owner, so the
        // explicit env default is the honest tick-wide tenant here;
        // per-goal owner derivation would need an owner on the goal
        // record. The engine resolves this after the goal load, so
        // a load failure never reaches this log or the halt read.
        resolveTickContext: async () => {
          const tickTenantId = opts?.tenantId ?? resolveIaaaTenant(this.host.workerEnv());
          if (!opts?.tenantId) {
            structuredLog.info("scheduledAgent.tick_tenant_env_fallback", {
              site: "onCron",
              tenantId: tickTenantId,
              reason: "no tenant context threaded into onCron",
            });
          }
          const governedHalted =
            opts?.halted ??
            (opts?.sql
              ? isGovernedHalted(opts.sql)
              : opts?.haltReader
                ? await resolveReaderHalt(opts.haltReader, tickTenantId)
                : this.host.bindings.agentDb
                  ? await readAgentDbHalt(this.host.workerEnv(), tickTenantId)
                  : false);
          return { tenantId: tickTenantId, governedHalted };
        },
        hasPendingApproval: (goalId) =>
          this.hasPendingAgenticLoopApproval(goalId),
        // Issue #7424 — claim and release read/write the tick-level
        // D1 marker store built above. The claim semantics are
        // unchanged in this slice (read-then-upsert included); an
        // atomic claim belongs to the dispatcher cutover slice.
        claimFiring: (goal, triggeredBy) =>
          claimGoalFiring(this.state.goalFiringClaims, {
            goalId: goal.id,
            triggeredBy,
            nowMs: Date.now(),
            readMarker: () => goalFiringMarkers.readMarker(goal.id),
            writeMarker: (marker) =>
              goalFiringMarkers.writeMarker(goal.id, marker),
          }),
        releaseFiring: (goal, runId) =>
          releaseGoalFiring(this.state.goalFiringClaims, {
            goalId: goal.id,
            runId,
            writeMarker: (marker) =>
              goalFiringMarkers.writeMarker(goal.id, marker),
          }),
        // #1779: the budget check via the SupraTik budget port
        // (#7215) — wired to the deprecated DO adapter for now
        // (the D1-native derivation is blocked on #7231). Built
        // per check, exactly as the inline loop built it per goal.
        checkBudget: (input) => this.budgetCheckPort().check(input),
        // Issue #2327: the budget bucket every goal check names
        // explicitly (the orchestrator identity the spend is
        // executed and recorded under).
        budgetAgentId: AGENTIC_SPEND_AGENT_ID,
        recordJobRun: (record) => this.recordJobRun(record),
        runWatchdog: (watchdogNow, goals) =>
          this.runScheduleWatchdog(watchdogNow, goals, opts),
        saveGoals: (goals, records) => this.saveGoals(goals, records),
        recordTick: (tick) => this.recordTick(tick),
        logTickError: (event, fields) => structuredLog.error(event, fields),
        // Today's operation branches, verbatim: the branch applies
        // its counters, lastRun stamp (or deliberate non-stamp),
        // tick errors, and run record through the context (see
        // GoalExecutionContext in the SupraTik ports for why a
        // returned outcome object would drift). Each branch
        // terminal `continue` in the inline loop is a `return`
        // here; the engine's finally releases the claim either way.
        executeGoal: async (goal, ctx) => {
          const {
            tick,
            now,
            isForced,
            triggeredBy,
            tenantId: tickTenantId,
            governedHalted,
            recordGoalRun,
          } = ctx;
          if (goal.executionMode === "agentic-loop") {
            const outcome = await this.runBoundedAgenticLoop(goal);
            const finishedAt = new Date().toISOString();
            const usageDetail = `used ${outcome.usedModelTokens} provider-reported model tokens across ${outcome.turns} step(s)`;
            if (outcome.status === "completed") {
              goal.lastRun = finishedAt;
              tick.jobsCreated++;
              await recordGoalRun("success", {
                descriptor: "bounded agentic loop completed",
                detail: usageDetail,
              });
            } else if (outcome.status === "approval-required") {
              goal.lastRun = finishedAt;
              tick.jobsSkipped++;
              await recordGoalRun("skipped", {
                detail: `model-token cap reached; continuation awaits owner approval (${outcome.pendingApprovalId}); ${usageDetail}`,
              });
            } else if (outcome.status === "skipped") {
              goal.lastRun = finishedAt;
              tick.jobsSkipped++;
              await recordGoalRun("skipped", {
                detail: `${outcome.detail}; ${usageDetail}`,
              });
            } else {
              tick.errors.push(`${goal.id}: ${outcome.detail}`);
              tick.jobsSkipped++;
              await recordGoalRun("failure", {
                error: `${outcome.detail}; ${usageDetail}`,
              });
            }
            return;
          }

          const rawEnv = env as unknown as Record<string, string | undefined>;
          if (goal.operation.startsWith("pipeline:")) {
            // #1224: a goal whose operation names a pipeline runs
            // ordered stages back-to-back in ONE firing through the
            // pipeline executor, not the single-operation path. The
            // budget check above already ran exactly once for this
            // goal; the pipeline adds no second check, and the one
            // tick entry for this onCron call records the outcome
            // below. Manual triggerGoal runs the same branch (it
            // calls onCron), so cron and manual firings behave
            // identically. Unknown pipeline ids fail closed: the
            // goal stays due, no orchestrator job is created.
            const stores = createSocialPipelineStoresFromEnv(env);
            if (!stores) {
              tick.errors.push(`${goal.id}: AGENT_DB binding unavailable, goal left due`);
              tick.jobsSkipped++;
              await recordGoalRun("skipped", { detail: "AGENT_DB binding unavailable, goal left due" });
              return;
            }
            if (goal.operation !== SOCIAL_DAILY_PIPELINE_ID) {
              tick.errors.push(`${goal.id}: unknown pipeline: ${goal.operation}`);
              tick.jobsSkipped++;
              await recordGoalRun("skipped", { detail: `unknown pipeline: ${goal.operation}` });
              return;
            }
            const pipelineResult = await runSocialDailyPipeline({
              // Phase 3 (#6550): the forwarded social env is rendered from
              // environment.config.json via buildSocialEnv; a still-set
              // env var wins. SOCIAL_APPROVAL_CHANNELS stays env-only.
              env: buildSocialEnv(rawEnv),
              tokens: {
                X_ACCESS_TOKEN: rawEnv.X_ACCESS_TOKEN,
                THREADS_ACCESS_TOKEN: rawEnv.THREADS_ACCESS_TOKEN,
                FACEBOOK_PAGE_ACCESS_TOKEN: rawEnv.FACEBOOK_PAGE_ACCESS_TOKEN,
                INSTAGRAM_ACCESS_TOKEN: rawEnv.INSTAGRAM_ACCESS_TOKEN,
                LINKEDIN_ACCESS_TOKEN: rawEnv.LINKEDIN_ACCESS_TOKEN,
                LINKEDIN_AUTHOR_URN: rawEnv.LINKEDIN_AUTHOR_URN,
              },
              store: stores.store,
              approvals: stores.approvals,
              briefStore: stores.briefStore,
              ledger: stores.ledger,
              nowMs: now.getTime(),
              timeZone: goal.timeZone,
              transport: opts?.socialTransport ?? createFetchSocialTransport(),
              dryRunSink: opts?.socialDryRunSink ?? createMemoryDryRunSink(),
              slackPost: opts?.socialSlackPost,
              slackEnv: rawEnv,
            });
            for (const e of pipelineResult.errors) {
              tick.errors.push(`${goal.id}: ${e}`);
            }
            if (pipelineResult.status === "completed") {
              goal.lastRun = now.toISOString();
              tick.jobsCreated++;
              await recordGoalRun("success", { descriptor: "pipeline completed" });
            } else if (pipelineResult.status === "failed") {
              // Failed: lastRun untouched, the goal stays due and
              // retries on the next tick; a failed run resumes at the
              // first incomplete stage via the pipeline ledger.
              tick.jobsSkipped++;
              await recordGoalRun("failure", { error: pipelineResult.errors.join("; ") || "pipeline failed" });
            } else {
              // Skipped (e.g. noBrief): lastRun untouched, the goal
              // stays due and retries on the next tick; a skipped run
              // starts fresh.
              tick.jobsSkipped++;
              await recordGoalRun("skipped", { detail: `pipeline ${pipelineResult.status}` });
            }
            return;
          }

          if (goal.operation === "social.publish") {
            // #1077 Phase 5b slice 1: executed directly, never through
            // createJob (there is no orchestrator job for posting).
            const stores = createSocialStoresFromEnv(env);
            if (!stores) {
              tick.errors.push(`${goal.id}: AGENT_DB binding unavailable, goal left due`);
              tick.jobsSkipped++;
              await recordGoalRun("skipped", { detail: "AGENT_DB binding unavailable, goal left due" });
              return;
            }
            // #1077 Phase 5b slice 2: production reads the firing
            // date's brief from the durable brief store (same
            // D1 social tables as the draft/approval stores).
            // A test override still wins when one is passed. A read
            // failure throws into the loop's catch below: the error is
            // recorded and the goal stays due for retry — never a
            // silent publish of nothing, and never stale content.
            // The firing date uses the goal's timeZone (default
            // America/New_York), exactly as buildDailyDrafts derives
            // the draft date, so the brief and the drafts cannot
            // disagree about which day they belong to.
            const briefStore = createSocialBriefStoreFromEnv(env);
            const firingDate = zonedDateParts(now.getTime(), goal.timeZone ?? "America/New_York").date;
            const storedBrief = briefStore ? await briefStore.getBrief(firingDate) : null;
            const result = await executeSocialGoal({
              // Phase 3 (#6550): the forwarded social env is rendered from
              // environment.config.json via buildSocialEnv; a still-set
              // env var wins. SOCIAL_APPROVAL_CHANNELS stays env-only.
              env: buildSocialEnv(rawEnv),
              tokens: {
                X_ACCESS_TOKEN: rawEnv.X_ACCESS_TOKEN,
                THREADS_ACCESS_TOKEN: rawEnv.THREADS_ACCESS_TOKEN,
                FACEBOOK_PAGE_ACCESS_TOKEN: rawEnv.FACEBOOK_PAGE_ACCESS_TOKEN,
                INSTAGRAM_ACCESS_TOKEN: rawEnv.INSTAGRAM_ACCESS_TOKEN,
                LINKEDIN_ACCESS_TOKEN: rawEnv.LINKEDIN_ACCESS_TOKEN,
                LINKEDIN_AUTHOR_URN: rawEnv.LINKEDIN_AUTHOR_URN,
              },
              store: stores.ledger,
              approvals: stores.approvals,
              briefProvider: opts?.socialBriefProvider ?? (() => storedBrief),
              nowMs: now.getTime(),
              timeZone: goal.timeZone,
              transport: opts?.socialTransport ?? createFetchSocialTransport(),
              dryRunSink: opts?.socialDryRunSink ?? createMemoryDryRunSink(),
            });
            if (!result.fired) {
              // lastRun untouched: the goal stays due and retries on the
              // next tick (noBrief, posting off, or no drafts produced).
              // #1077 Phase 5b slice 3: delivery still runs below for a
              // not-fired tick (except posting disabled) — delivery is
              // independent of the day's brief, and a noBrief tick can
              // still carry undelivered backlog.
              if (isForced || (result.reason && result.reason !== "noBrief")) {
                tick.errors.push(`${goal.id}: skipped (${result.reason ?? "not fired"})`);
              }
              tick.jobsSkipped++;
            } else {
              for (const r of result.publish.results) {
                if (r.outcome === "error") {
                  tick.errors.push(`${goal.id}: ${r.channel}: ${r.reason}`);
                }
              }
              for (const entry of result.catchUp) {
                for (const r of entry.results) {
                  if (r.outcome === "error") {
                    tick.errors.push(`${goal.id}: catch-up ${entry.date} ${r.channel}: ${r.reason}`);
                  }
                }
              }
              goal.lastRun = now.toISOString();
              tick.jobsCreated++;
            }
            // #1077 Phase 5b slice 3: approval-card delivery pass.
            // Runs after the goal execution on every social tick except
            // posting-disabled (the kill switch gates delivery too),
            // over the firing date plus the catch-up lookback, so a
            // card recorded late in the day is still delivered that
            // night. Idempotent per (date, channel, draftId): a second
            // pass skips already-delivered records. Delivery failures
            // are tick errors — non-fatal, never unfiring the goal —
            // and the undelivered record retries on the next pass.
            // When NO Slack destination is configured at all (neither
            // webhook nor bot token), the pass is skipped silently:
            // Slack delivery is opt-in by configuration, and the
            // session-gated route remains the approval path. A
            // configured destination that fails DOES record errors.
            const slackConfigured = rawEnv.SLACK_WEBHOOK_URL || rawEnv.SLACK_BOT_TOKEN;
            if (slackConfigured && (result.fired || result.reason !== "postingDisabled")) {
              const deliveries = await deliverPendingApprovals({
                store: stores.ledger,
                approvals: stores.approvals,
                dates: [firingDate, ...priorDates(firingDate)],
                post: opts?.socialSlackPost ?? fetchSlackPost,
                env: rawEnv,
              });
              for (const d of deliveries) {
                if (d.error) {
                  tick.errors.push(`${goal.id}: slack delivery ${d.channel} ${d.date}: ${d.error}`);
                }
              }
            }
            if (!result.fired) {
              await recordGoalRun("skipped", { detail: `skipped (${result.reason ?? "not fired"})` });
            } else {
              const publishErrors = [
                ...result.publish.results.filter((r) => r.outcome === "error"),
                ...result.catchUp.flatMap((entry) => entry.results.filter((r) => r.outcome === "error")),
              ];
              await recordGoalRun("success", {
                descriptor:
                  publishErrors.length > 0
                    ? `social post fired; ${publishErrors.length} channel errors (see tick errors)`
                    : "social post fired",
              });
            }
            return;
          }

          if (
            goal.operation === "resource.rollup_daily" ||
            goal.operation === "resource.cap_alert" ||
            goal.operation === "resource.dashboard_comparison"
          ) {
            // #1819 rollup slice: resource goals execute directly through
            // the resource goal handlers (the social.publish precedent),
            // never through createJob — createJob mints a pending
            // descriptor and executes nothing. The catalog entry exists
            // so addGoal accepts these operations.
            //
            // AGENT_DB unbound means there is no projection to query:
            // fail visible, goal stays due, never stamp a success.
            const rawDb = (env as unknown as { AGENT_DB?: D1Database }).AGENT_DB;
            const db = rawDb ? createD1ResourceDb(rawDb) : undefined;
            if (!db) {
              tick.errors.push(`${goal.id}: AGENT_DB binding unavailable, goal left due`);
              tick.jobsSkipped++;
              await recordGoalRun("skipped", { detail: "AGENT_DB binding unavailable, goal left due" });
              return;
            }
            if (goal.operation === "resource.rollup_daily") {
              // Issue #5082 (S2): the rollup is absorbed as the
              // first metric — the rollup goal hands its rows to
              // the metrics recorder (the same rows it wrote to
              // D1), and the batch is flushed so the metrics
              // export promptly. The metrics handle is built per
              // tick (the rollup runs once a day) and shut down
              // after the flush; a metrics failure never fails
              // the rollup goal (the recorder is best-effort).
              const otelMetrics = createOtelMetrics(env);
              try {
                await runResourceRollup({
                  db,
                  nowMs: now.getTime(),
                  metrics: otelMetrics.recorder,
                });
                await otelMetrics.flush();
              } finally {
                await otelMetrics.shutdown().catch(() => {
                  // Best-effort teardown.
                });
              }
              goal.lastRun = now.toISOString();
              tick.jobsCreated++;
              await recordGoalRun("success", { descriptor: "rollup complete" });
              return;
            }
            if (goal.operation === "resource.cap_alert") {
              // The alert branch NEVER stamps lastRun, deliberately:
              // isDue's 23h guard would otherwise suppress hourly
              // evaluation for 23h after any stamp. Sub-daily goals
              // work through the #4235 opt-in's per-tick guard, not
              // through lastRun stamping. Delivery dedup lives in
              // alert state per (budget, day), not in goal state — so
              // both the :00 and :30 ticks match the hourly cron
              // (minute-tolerance rule) and the second evaluation is
              // a deduped no-op.
              const result = await runResourceCapAlert({
                db,
                nowMs: now.getTime(),
                post: opts?.resourceSlackPost ?? fetchSlackPost,
                env: rawEnv,
              });
              for (const u of result.undelivered) {
                tick.errors.push(`${goal.id}: alert delivery failed (${u.budget}): ${u.error}`);
              }
              for (const n of result.noDestination) {
                tick.errors.push(
                  `${goal.id}: alert undeliverable — no Slack destination configured (${n.budget}); recorded in alert state`
                );
              }
              if (result.undelivered.length > 0) {
                // Delivery attempted and failed: state unmarked, so the
                // next matching tick retries. lastRun untouched by
                // design (see above).
                tick.jobsSkipped++;
                await recordGoalRun("skipped", {
                  detail: `alert delivery failed (${result.undelivered.map((u) => u.budget).join(", ")})`,
                });
              } else {
                tick.jobsCreated++;
                // The record, not lastRun, is this branch's success
                // signal — lastRun stays unstamped by design (see
                // above), which used to leave hourly alert runs
                // unobservable run by run.
                await recordGoalRun("success", { descriptor: "alert evaluated" });
              }
              return;
            }
            // resource.dashboard_comparison: latest completed rollup day,
            // so a forced evaluation reproduces the scheduled run
            // exactly (same rows, same report JSON).
            const result = await runResourceComparison({ db });
            if ("skipped" in result) {
              // Expected transient state before the first rollup lands;
              // no tick error (the rollup goal's own errors surface a
              // real breakage), goal stays due and retries tomorrow.
              tick.jobsSkipped++;
              await recordGoalRun("skipped", { detail: "no completed rollup yet" });
              return;
            }
            goal.lastRun = now.toISOString();
            tick.jobsCreated++;
            await recordGoalRun("success", { descriptor: "comparison complete" });
            return;
          }

          if (goal.operation === "autopilot.evaluate") {
            // #4411 monthly Autopilot evaluation: executes directly
            // (the social.publish / resource.* precedent), never
            // through createJob — createJob mints a pending descriptor
            // and executes nothing. The catalog entry exists so
            // addGoal accepts the operation.
            //
            // An injected executor wins (tests; a caller that already
            // owns an evaluate path). Issue #7215 — the production
            // path runs the evaluation directly on this host now
            // (core/autopilot.ts: the same broker resolution + verdict
            // + record the route ran, in process, no stub fetch).
            // A missing service identity fails visibly and leaves the
            // goal due (the feed job's rule); an executor throw
            // propagates to the loop's catch below: tick error, goal
            // stays due.
            let evaluation: AutopilotMonthlyEvaluationResult;
            if (opts?.autopilotEvaluateExecutor) {
              evaluation = await opts.autopilotEvaluateExecutor(goal);
            } else {
              const serviceLogin = getServiceUserLogin(env);
              evaluation = await runAutopilotMonthlyEvaluationDirect(
                this.autopilotContext(),
                serviceLogin,
              );
            }
            if (!evaluation.ok) {
              tick.errors.push(`${goal.id}: ${evaluation.error}`);
              tick.jobsSkipped++;
              await recordGoalRun("skipped", {
                detail: evaluation.error ?? "monthly Autopilot evaluation failed",
              });
              return;
            }
            goal.lastRun = now.toISOString();
            tick.jobsCreated++;
            await recordGoalRun("success", {
              descriptor: evaluation.descriptor ?? "monthly policy check complete",
            });
            return;
          }

          if (goal.operation === CHAIN_EXECUTE_OPERATION) {
            // #1517 (Lane 1) + #1523 (Lane 2): a materialized chain
            // goal fires ONLY through the governed decision. The
            // budget check above already ran for this goal; this
            // branch adds the record lookup + governed gate, then —
            // when the caller supplied a leg executor — runs the
            // chain's legs for real BEFORE any job descriptor is
            // created. A failed run stamps nothing and leaves the
            // goal due; a successful run creates the descriptor
            // exactly like every other goal, stamps goal + record
            // so the due window fires once, and (with sql) writes
            // the #755 success audit lane 1 left open. No executor
            // supplied = lane 1 behavior exactly: descriptor only,
            // no legs claimed. Ordering note: legs run before the
            // descriptor, so a descriptor-creation failure after a
            // successful run leaves the legs run but unstamped —
            // the tick error names it, and the next tick retries.
            const records = await this.getSynthesized();
            const record = records.find((r) => r.id === goal.id);
            if (!record) {
              tick.errors.push(
                `${goal.id}: no synthesized record for chain goal — refusing to fire, goal left due`,
              );
              tick.jobsSkipped++;
              await recordGoalRun("skipped", {
                detail: "no synthesized record for chain goal — refusing to fire, goal left due",
              });
              return;
            }
            const decision = decideChainFiring(record, now, {
              halted: governedHalted,
            });
            if (!decision.fire) {
              tick.errors.push(
                `${goal.id}: chain firing blocked (${decision.reason})`,
              );
              if (opts?.sql) {
                try {
                  auditBlockedChainFiring(opts.sql, record, decision.reason, now);
                } catch (err) {
                  tick.errors.push(
                    `${goal.id}: blocked-firing audit failed: ${err instanceof Error ? err.message : String(err)}`,
                  );
                }
              }
              tick.jobsSkipped++;
              await recordGoalRun("skipped", { detail: `chain firing blocked (${decision.reason})` });
              return;
            }
            let runResult: ChainRunResult | null = null;
            if (opts?.chainExecutor) {
              runResult = await this.executeChainForRecord(
                chainFromRecord(record),
                opts.chainExecutor,
                {
                  chainId: record.id,
                  tenantId: tickTenantId,
                  writer: "scheduled-agent:onCron",
                },
              );
              if (!runResult.ok) {
                const failed = runResult.legs.filter(
                  (l) => l.status === "failed" || l.status === "blocked",
                );
                tick.errors.push(
                  `${goal.id}: chain execution failed (${failed
                    .map((l) => `${l.capabilityId}: ${l.detail}`)
                    .join("; ")})`,
                );
                tick.jobsSkipped++;
                await recordGoalRun("failure", {
                  error: `chain execution failed (${failed
                    .map((l) => `${l.capabilityId}: ${l.detail}`)
                    .join("; ")})`,
                });
                return;
              }
            }
            const { createJob } = await import("../../../orchestrate");
            const job = await createJob(env, {
              goalId: goal.id,
              goalName: goal.name,
              operation: goal.operation,
              budgetCents: goal.budgetCents,
            });
            await this.saveSynthesized(
              records.map((r) =>
                r.id === record.id
                  ? markSynthesizedFired(r, now.toISOString())
                  : r,
              ),
            );
            goal.lastRun = now.toISOString();
            tick.jobsCreated++;
            await recordGoalRun("success", { descriptor: `job:${job.jobId}`, asyncJobId: job.jobId });
            // Success audit only when every leg completed or was
            // submitted to the rails: a run with unimplemented legs
            // (e.g. deliver awaiting the serve hook) has no complete
            // outcome to attest yet, so no row is written for it.
            if (runResult && opts?.sql && runResult.legs.every(
              (l) => l.status === "completed" || l.status === "submitted",
            )) {
              try {
                auditSuccessfulChainFiring(
                  opts.sql,
                  record,
                  shardProvenanceOf(runResult),
                  now,
                );
              } catch (err) {
                tick.errors.push(
                  `${goal.id}: success audit failed: ${err instanceof Error ? err.message : String(err)}`,
                );
              }
            }
            return;
          }

          // Issue #3652: the opportunity hunt is not a descriptor-only job —
          // it runs and records what it found. Registering the operation
          // without this branch would have turned the old failure into a
          // green row that did nothing.
          if (goal.operation === OPPORTUNITY_HUNT_OPERATION) {
            // Issue #6798 (D9) — the hunt executes on the discrete-job
            // workflow (R2), not in this DO: the executor reads the
            // persisted technicals bars and runs the same hunt. The
            // dispatch is awaited, so a dispatch failure is a tick
            // error and the goal stays due (the feed job's rule).
            const { dispatchDiscreteJob } = await import(
              "../../../services/discreteJobDispatch",
            );
            const result = await dispatchDiscreteJob(env, "opportunity-hunt", {
              scheduleId: goal.id,
              trigger: triggeredBy,
            });
            // A failed outcome is a tick error, not a success row:
            // the loop's catch below records the failure and the
            // goal stays due (the feed job's rule).
            if (result.outcome.outcome !== "success") {
              throw new BusinessError("FAILURE_DISCRETE_JOB_DISPATCH_FAILED", {
                detail: result.outcome.error ?? result.outcome.descriptor,
              });
            }
            goal.lastRun = now.toISOString();
            tick.jobsCreated++;
            await recordGoalRun("success", {
              descriptor: result.outcome.descriptor,
              workflowId: result.workflowInstanceId ?? null,
            });
            return;
          }

          const { createJob } = await import("../../../orchestrate");
          const job = await createJob(env, {
            goalId: goal.id,
            goalName: goal.name,
            operation: goal.operation,
            budgetCents: goal.budgetCents,
          });

          goal.lastRun = now.toISOString();
          tick.jobsCreated++;
          await recordGoalRun("success", { descriptor: `job:${job.jobId}`, asyncJobId: job.jobId });

        },
      },
    );
    const { tick } = result;
    // Issue #4234 (ADR 0030) — alarm ticks only: the tick's riders
    // and daily due-checks ride the alarm firing. Best-effort: the
    // riders' observer and the due-check runner already swallow
    // their own failures, and anything else here is logged, never
    // thrown — the goal tick above already recorded.
    if (result.alarmUserLogin !== null) {
      try {
        await this.runAlarmTickWork(result.alarmUserLogin);
      } catch (error) {
        structuredLog.error("scheduledAgent.heartbeat_tick_work_failed", {
          message:
            "[ScheduledAgent][onCron] Heartbeat tick work failed (the goal tick stands):",
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
    return tick;
  },

  /**
   * Issue #4234 (ADR 0030) — the alarm tick's extra work: the six
   * piggyback rider dispatches. Runs after the goal tick records, so a
   * failure here never un-records the tick. Issue #6503 — the daily
   * due-checks (token renewal + retention) are RETIRED: those duties
   * are real stored schedules now, fired through their entry points
   * when the stored schedule fires, never from this tick.
   */
  async runAlarmTickWork(this: ScheduledAgentRuntime, userLogin: string): Promise<void> {
    const env = this.host.workerEnv();
    // Issue #7215 — the riders reach their doors directly now
    // (core/tick.ts): reflection, the reports-index backfill, the
    // lifecycle digest and the outcome recorder run in-process on
    // this host; only adaptation and corpus-sync still ride the
    // deprecated orchestrator stub fetch (their stores — the
    // ResearchAgent track record, the knowledge backfill — have
    // no Worker door yet; open decisions, #7216/#7217 family).
    await dispatchTickRiders({
      userLogin,
      orchestratorFetch: createDirectTickFetch({
        env,
        userLogin,
        getOrm: () => this.getOrm(),
        readSettingRaw: (key) => this.readSettingRaw(key),
        audit: (type, agent, payload) => this.audit(type, agent, payload),
        getScreenerDoors: (login) => this.getScreenerDoors(login),
        persistScreenerReportCanonical: (result) =>
          persistScreenerReportCanonicalModule(undefined, undefined, this.reportDispatchContext(), result),
        getAutopilotState: () => this.getAutopilotState(),
        incrementAutopilotOrdersToday: () => this.incrementAutopilotOrdersToday(),
        schedule: (when, callback, payload) =>
          this.host.schedule(when, callback as never, payload),
        cancelSchedule: (id) => this.host.cancelSchedule(id),
        legacyFetch: createDeprecatedOrchestratorLegacyFetch(this.host.bindings.orchestratorAgent),
      }),
      createSink: () => createObservabilitySink(env),
      dispatchAndAwait: async (promise) => {
        await promise;
      },
      slackPoster: async (text: string) => {
        await postSlackText({ post: fetchSlackPost, env: this.host.slackEnv(), text });
      },
    });
  },

  /**
   * Owner-removed built-in goal ids, in removal order. Issue #6935
   * slice 5 — the record lives once in the goal service (the D1
   * `deleted` rows). Issue #7320 slice 2 removed the legacy
   * `removedBuiltinGoals` KV list: no schedules data lives in the
   * DO anymore (alarms excepted), so there is no KV list to union.
   */
  async listRemovedBuiltinGoalIds(this: ScheduledAgentRuntime): Promise<string[]> {
    return (await this.goalService()).listRemovedBuiltinGoalIds();
  },

  /** List all scheduled goals. */
  async listGoals(this: ScheduledAgentRuntime): Promise<ScheduledGoal[]> {
    return this.getGoals();
  },

  /** Recent cron tick history, newest first. */
  async getTickHistory(this: ScheduledAgentRuntime, limit: number = 20): Promise<ScheduleTick[]> {
    return this.tickHistoryStore().listRecent(limit);
  },

  /**
   * Issue #4234 (ADR 0030) — the heartbeat re-arm primitive: the
   * #618/#3788 ensure-pattern for the recurring `onCron` alarm.
   * Skip when an `onCron` schedule already exists; `scheduleEvery`
   * when absent; on force, cancel the existing `onCron` schedules
   * only (other callbacks are left alone) and re-create. The SDK's
   * `scheduleEvery` is itself idempotent, so calling this from
   * `onStart` is safe. Refuses a non-positive interval instead of
   * arming a broken alarm.
   * Issue #6861 slice 1 — the arm carries its source: the payload
   * is stamped with the system provenance for the heartbeat alarm
   * (kind `system`, job `onCron`, origin "heartbeat alarm"), so a
   * newly armed row never reads Unknown on the Schedules home. The
   * live row armed before this stamp keeps its empty payload; it
   * reads the same source through the `onCron` rule in
   * `resolveScheduleSource`, which names the callback's job.
   */
  async ensureHeartbeatAlarm(this: ScheduledAgentRuntime, 
    intervalSeconds: number,
    opts?: { force?: boolean },
  ): Promise<{ armed: boolean; alreadyArmed: boolean }> {
    if (!Number.isFinite(intervalSeconds) || intervalSeconds <= 0) {
      throw new BusinessError("FAILURE_HEARTBEAT_INTERVAL_INVALID", {
        intervalSeconds,
      });
    }
    const existing = await this.host.listSchedules();
    const heartbeat = existing.filter(
      (schedule) => schedule.callback === HEARTBEAT_ALARM_CALLBACK,
    );
    if (heartbeat.length > 0 && !opts?.force) {
      return { armed: false, alreadyArmed: true };
    }
    if (opts?.force) {
      for (const schedule of heartbeat) {
        await this.host.cancelSchedule(schedule.id);
      }
    }
    const heartbeatPayload = stampScheduleProvenance(
      {},
      systemProvenance(HEARTBEAT_ALARM_ORIGIN),
    );
    await this.host.scheduleEvery(
      intervalSeconds,
      HEARTBEAT_ALARM_CALLBACK,
      heartbeatPayload,
    );
    return { armed: true, alreadyArmed: false };
  },

  /**
   * Issue #3121 S3 (S3-P07) — the ONE audit poster call site: every
   * schedule audit event posts through this helper to the one
   * `mas_events` funnel — Issue #7215: the write is a direct D1
   * write now (core/audit.ts), no ORCHESTRATOR_AGENT stub hop.
   * The goal-lifecycle sink (auditGoalLifecycle below) and the
   * capability executor's audit dep (agentScheduleExecutorDeps)
   * alike, so no second audit system can creep in as a second
   * poster. Best-effort (the auditGoalLifecycle swallow rule): a
   * missing binding or a failed post never fails the action it
   * records. Callers choose await (lifecycle sink, so the event
   * lands before the mutation returns) vs void (executor dep,
   * fire-and-forget).
   */
  async postScheduleAuditEvent(this: ScheduledAgentRuntime, event: {
    type: string;
    agent: string;
    payload: Record<string, unknown>;
  }): Promise<void> {
    await postScheduleAuditEventDirect(
      { env: this.host.workerEnv(), sessionKey: () => this.sessionKey() },
      event,
    );
  },

  /**
   * Issue #3121 S3 (#3312) — the DO-side goal-lifecycle audit sink.
   *
   * S1 wired the four `schedule.goal.*` events at the
   * `/api/schedule/goals` route funnel in `src/server/routes/
   * trading.ts`; the A2A dispatch path (`handleA2A` → these methods
   * directly) bypassed it, so agent-driven goal mutations left no
   * lifecycle audit event. The sink moves INTO the mutation methods
   * (`addGoal` / `removeGoal` / `setGoalEnabled` / `triggerGoal`
   * below) — the one funnel every entry path flows through, so a
   * future entry path is audited by construction and no call site
   * can forget it. The route funnel is retired (S3): the route
   * threads the session actor into the methods instead of posting
   * its own event, so each mutation still emits exactly one event
   * with the same shape S1 pins.
   *
   * The sink is the same `mas_events` funnel S1 used — the
   * orchestrator's `POST /api/audit/event` via the ORCHESTRATOR_AGENT
   * stub (the DO-side precedent is the wallet scanner's
   * `persistAudit`, same channel, same instance). The stub is
   * built lazily inside the call, so a caller whose env binds no
   * ORCHESTRATOR_AGENT never touches the binding; the poster never
   * throws and the whole call is swallowed — the `this.audit`
   * swallow rule — so an audit failure can never fail the mutation
   * it records.
   */
  async auditGoalLifecycle(this: ScheduledAgentRuntime, 
    event: GoalScheduleAuditEvent,
    goalId: string,
    extra?: {
      operation?: string;
      enabled?: boolean;
      /** Issue #3788: the missed-fire finding's expected tick (ISO). */
      expectedTick?: string;
      /** Issue #3788: the goal's last run (ISO), or null when never. */
      lastRun?: string | null;
      /** Issue #3788: the finding code (missed_fire / invalid_cron). */
      code?: string;
    },
    actor?: string | null,
  ): Promise<void> {
    if (!goalId) return;
    await this.postScheduleAuditEvent(
      buildGoalScheduleAuditEvent({
        event,
        goalId,
        actor: actor ?? undefined,
        ...extra,
      }),
    );
  },

  /**
   * Add a new scheduled goal. The operation must exist in the
   * orchestrate.ts catalog; the cron expression uses five fields with
   * lists, ranges, and steps in every field ("0 9 * * 1-5"). An
   * optional IANA timeZone reads the cron wall-clock in that zone;
   * without one the historical UTC behavior applies.
   *
   * Issue #6935 slice 5 — the validation, save, and lifecycle audit
   * live once in the goal service; this method only resolves the
   * agentic-loop gate (the owner-managed settings read through the
   * Orchestrator stub, which the Worker cannot do) and clears the
   * legacy KV removal entry on an explicit re-add of a removed
   * built-in goal. The lifecycle event is emitted by the service
   * through the D1 audit port, not by this method anymore.
   */
  async addGoal(this: ScheduledAgentRuntime, goal: {
    id: string;
    name: string;
    cron: string;
    operation: string;
    budgetCents: number;
    enabled?: boolean;
    executionMode?: "deterministic" | "agentic-loop";
    timeZone?: string;
    provenance?: unknown;
    /**
     * Issue #4235 — explicit owner opt-in to a sub-daily cadence
     * for this goal. Without it a sub-daily cron is refused (the
     * default is at most once per day); with it the opt-in is
     * recorded on the goal and the tick's per-tick guard applies.
     */
    subDailyOptIn?: boolean;
    /**
     * Issue #3121 S3 (#3312) — the acting principal for the
     * lifecycle audit event, threaded by the entry path (the
     * session login on the route path, the edge-authenticated
     * caller on the A2A path). Validated, never trusted raw: a
     * non-string actor is dropped, never recorded.
     */
    actor?: unknown;
  }): Promise<ScheduledGoal> {
    // Issue #6935 slice 5 — the agentic-loop gate is the one part
    // of this method the Worker service cannot do: the owner-managed
    // loop settings + kill switch are read through the Orchestrator
    // stub. Resolve it here and hand the resolution to the service;
    // the service evaluates it (and fails closed when no gate was
    // resolved, which is the route's case).
    let gate: AgentScheduleLoopSettingsResolution | null | undefined;
    if (goal.executionMode === "agentic-loop") {
      const provenance = provenanceFromPayload(goal);
      const ownerLogin = provenance?.createdBy;
      if (typeof ownerLogin !== "string" || !ownerLogin.trim()) {
        throw new BusinessError("FAILURE_AGENTIC_LOOP_OWNER_REQUIRED", { goalId: goal.id });
      }
      gate = await this.getAgentScheduleLoopSettingsForLogin(ownerLogin);
    }
    const created = await (await this.goalService(gate)).addGoal(goal);
    // Issue #4253 — an explicit re-add of a removed built-in goal
    // wins over the removal record: the goal comes back and stays
    // back (the save overwrites the D1 `deleted` tombstone row, so
    // the record is cleared by the save itself).
    return created;
  },

  /**
   * Remove a scheduled goal by ID. Issue #6935 slice 5 — delegates
   * to the goal service (D1 tombstone + D1 lifecycle audit); only an
   * actual removal is a lifecycle event, a miss is a state answer.
   */
  async removeGoal(this: ScheduledAgentRuntime, id: string, actor?: string | null): Promise<boolean> {
    return (await this.goalService()).removeGoal(id, actor);
  },

  /** Enable or disable a goal by ID. Issue #6935 slice 5 — delegates to the goal service. */
  async setGoalEnabled(this: ScheduledAgentRuntime, 
    id: string,
    enabled: boolean,
    actor?: string | null,
  ): Promise<boolean> {
    return (await this.goalService()).setGoalEnabled(id, enabled, actor);
  },

  /**
   * Manually trigger evaluation of a single goal.
   *
   * Issue #1391:
   * 1. env is optional over the DO RPC boundary; if omitted, reads this.host.workerEnv().
   * 2. Evaluates the goal even if it is currently disabled (e.g. daily-social-post
   *    shipped disabled by default). It temporarily enables the goal in storage
   *    for this firing, and restores its original enabled state afterwards so
   *    that the daily recurring schedule remains disabled.
   */
  async triggerGoal(this: ScheduledAgentRuntime, 
    id: string,
    env?: Env,
    actor?: string | null,
  ): Promise<ScheduleTick> {
    // Issue #3121 Phase 2 (#3124) — single evaluation scan: this
    // load's snapshot threads through onCron and the restore path
    // below, so a manual trigger costs one store scan instead of
    // five. No await sits between this load and the onCron call, so
    // the snapshot cannot go stale in between.
    const { goals, records } = await this.loadGoalRecords();
    const goal = goals.find((g: ScheduledGoal) => g.id === id);
    if (!goal) {
      return {
        timestamp: new Date().toISOString(),
        goalsEvaluated: 0,
        jobsCreated: 0,
        jobsSkipped: 1,
        errors: [`Goal not found: ${id}`],
      };
    }
    const origLastRun = goal.lastRun;
    const targetEnv =
      env && typeof env === "object" && ("PAYMENTS_AGENT" in env || "AGENT_DB" in env)
        ? env
        : this.host.workerEnv();

    const tick = await this.onCron(targetEnv, {
      forceGoalId: id,
      preloadedGoals: { goals, records },
    });
    // Issue #3121 S3 (#3312) — a trigger of a missing goal is no
    // lifecycle event (no goal changed state); a found goal's manual
    // firing is. The condition is the route's S1 condition, moved
    // into the method with the sink.
    if (tick.goalsEvaluated > 0) {
      await this.auditGoalLifecycle(
        "schedule.goal.triggered",
        id,
        undefined,
        actor,
      );
    }
    const currentGoal = goals.find((g: ScheduledGoal) => g.id === id);
    const waitingOnLoopApproval =
      currentGoal?.executionMode === "agentic-loop" &&
      (await this.hasPendingAgenticLoopApproval(id));
    if (
      tick.jobsCreated === 0 &&
      tick.errors.length === 0 &&
      !waitingOnLoopApproval
    ) {
      // The restore reuses the same in-memory goals onCron evaluated
      // and saved — no re-read: the snapshot's createdAt values are
      // the stored ones, so the reset save preserves them exactly
      // as the re-read did.
      if (currentGoal) {
        currentGoal.lastRun = origLastRun;
        await this.saveGoals(goals, records);
      }
    }
    return tick;
  },
};

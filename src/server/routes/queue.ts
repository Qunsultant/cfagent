/**
 * Queue / scheduled consumers for the Worker entry (src/server.ts).
 *
 * Slice 8 of Qunsultant/cfagent#2902 — moves only. The default export's
 * `scheduled` and `queue` handlers move here verbatim, with the
 * module-level queue state (the per-subscriber / per-envelope dedup
 * sets) and the shared options_analysis dispatch helper. Bodies keep
 * their original indentation on purpose: re-indenting would shift
 * lines inside template literals and change log bytes.
 *
 * Ownership (contract section 8, Q4, answered in this slice):
 * screener-events + screener-events-delivery route through the
 * Messaging QueuePort consumer and broadcast core; the
 * options_analysis dispatch targets Trading's schedule surface
 * (/schedules/trigger-options-analysis) and the legacy taskType
 * wrapper stays deprecated with no new producers; the analysis-done
 * (#2869 S1) and stage-boundary (#2869 S2) executors route to the
 * owning ScreenerAgent DO. The scheduled tick is cross-domain by
 * design (one trace/identity gate; each dispatch targets its own
 * domain route). Behaviour is unchanged: ack, DLQ, dedup, and
 * denied-message logging are exactly as in server.ts.
 *
 * ensureBreakerDurability lives in ./core (contract section 2.5
 * Core prelude) and is called at the top of both handlers, as in
 * the entry; the default export in server.ts stays a one-line
 * delegation per entry point.
 */

import type { Env } from "../../types";
import { agentDbBinding, discreteJobWorkflowBinding } from "../../config/envBindings";
import { getServiceUserLogin, isLoginShaped, isSharedOrchestratorAddress } from "@supra/sec/identity/serviceIdentity";
import { createDeadLetterRecord, logDeadLetter, type DeadLetterRecord } from "../../messaging/deadLetter";
import { isAnalysisDoneStageMessage, isStageBoundaryMessage } from "../../supra/supraflo/adapters/stageQueueTransport";
import { consumeAnalysisDoneMessage } from "../../supra/supraflo/adapters/stageReportProduction";
import { refreshCanonicalReportPdfFields } from "../../services/scheduledReports";
import { ScheduledTasksService } from "../../services/scheduledTasks";
import { buildSchedulePayload } from "../../trading";
import { wiredMembershipStore } from "@supra/sec";
import { isPlatformServiceProvisioned } from "@supra/sec/authz/serviceDispatch";
import { consumeCfBatch, dispatchSubscriberBatch } from "../../messaging/cfQueueMessagingAdapter";
import { createMessagingPorts } from "../../messaging/createMessagingPorts";
import { createJobPipelineEventsHandler } from "../../messaging/jobPipelineEventsConsumer";
import { auditEventPort } from "@supra/aud";
import {
  WebhookNoHandlerError,
  type SlackDeliveryEnv,
} from "@supra/pub";
import { getPipelineDispatcher } from "../../supra/supraflo/doors/pipelineDispatcher";
import { fireDuePipelineSchedules } from "../../supra/supraflo/doors/pipelineTick";
import { createD1UnifiedSchedulePorts } from "@supra/tik";
import { fireDueUnifiedSchedules } from "../../supra/supratik/core/fireDueUnifiedSchedules";
import { canDispatchScheduleCallbackFromWorker, dispatchScheduleCallbackFromWorker } from "../../supra/supratik/core/dispatchScheduleCallback";
import { createWorkerTickFetch } from "../../supra/supratik/core/workerTick";
import type { JobStageEventRecord } from "../../data/jobStageEventPorts";
import { createScreenerEventsWorkHandler } from "../../messaging/screenerEventsConsumer";
import { createDeadLetterStoreAdapter, ensureDeadLetterStoreSchema } from "../../data/createDeadLetterStorePorts";
import { resolveDlqDepthAlertThreshold } from "../../config/dlqDepthAlert";
import { resolveHeartbeatWatchdogConfig } from "@supra/tik/config";
import { persistDeadLetterLanding } from "../../messaging/deadLetterPersist";
import { resourceSlackPost } from "../../agents/resourceGoals";
import { postSlackText } from "@supra/pub";
import { isMessageEnvelope, type MessageEnvelope, type SubscriberHandlers } from "../../messaging/messagingPorts";
import { handleSchedulesRoutes } from "@supra/tik";
import { createWorkerSchedulesRouteContext } from "./workerSchedulesContext";
import { createWorkerAuditFn } from "./workerApiDispatch";
import { postScheduleAuditEventDirect } from "../../supra/supratik/core/audit";
import { recordCronDispatchRun } from "../../supra/supratik/core/scheduleCallbackRunRecords";
import { resolveLedgerAttribution } from "../../data/createJobRunRecordPorts";
import { createObservabilitySink } from "../../observability/createObservabilityPorts";
import { createJobRunRecordAdapter } from "../../data/createJobRunRecordPorts";
import { createStructuredLogger } from "../../observability/structuredLogger";
import { BusinessError } from "../../outcomes/outcomeAspects";
import { writeEnvelopeToSink } from "../../observability/observabilityPorts";
import {
  resolveCronEntryPoint,
  runCronEntryPoint,
  type CronDispatchRecordInput,
  type CronEntryPointDeps,
} from "../../services/consolidatedCronEntries";
import { createScreenerQueueHandler } from "../../messaging/screenerQueueConsumer";
import { renewAllStoredETradeTokens } from "../../services/etradeOAuth";
import { ensureBreakerDurability } from "./core";
import { ensureStartupGate } from "../../supra/supraflo/core/startupGate";

// Issue #1739 — per-subscriber dedup for screener-event delivery
// batches. Module-level so it survives across batches in one
// isolate; cross-isolate redelivery is possible under at-least-once
// delivery (see the messaging port docstring), and downstream
// scheduled deliveries already dedup on their own stable delivery id.
const screenerDeliverySeen = new Set<string>();

// Issue #2544 (Cloudflare migration step 1) — per-envelope dedup
// for screener-events work batches, same isolate-scoped shape as
// the delivery seen set above: the QueuePort consumer core marks
// processed/drop envelope ids seen, so an at-least-once redelivery
// never re-invokes the work handler.
const screenerEventsSeen = new Set<string>();
/** Issue #4425 — the job-pipeline-events consumer's dedup set (per isolate). */
const jobPipelineEventsSeen = new Set<string>();
const stageBoundarySeen = new Set<string>();

async function runOptionsAnalysisFromQueue(
  env: Env,
  userLogin: string,
  rawPayload: Record<string, unknown>,
): Promise<void> {
  const { userLogin: _bodyLogin, environment: _bodyEnv, ...triggerCriteria } = rawPayload;
  const built = buildSchedulePayload(
    "autonomousOptionsAnalysis",
    triggerCriteria,
    { userLogin: userLogin || undefined, trigger: "triggered" },
    { applyCreationDefaults: false },
  );
  if (!built.ok) {
    createStructuredLogger(createObservabilitySink(env), {
      component: "server/routes/queue",
      actorId: userLogin,
    }).warn("queue.options_analysis_invalid_payload", {
      message: `[Queue Handler] Invalid queued options_analysis payload: ${built.error}`,
    });
    return;
  }
  const service = new ScheduledTasksService(
    env,
    undefined,
    userLogin,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    env.SCREENER_EVENTS ?? null,
  );
  await service.autonomousOptionsAnalysis(built.value as any);
}

async function consumeQueuedAnalysisDoneInWorker(
  env: Env,
  message: unknown,
  attempt = 1,
): Promise<{ status: "generated" | "duplicate-suppressed" | "dead-lettered"; reason?: string; pdfKey?: string; pdfStatus?: string; pdfError?: string }> {
  if (!isAnalysisDoneStageMessage(message)) {
    return { status: "dead-lettered", reason: "poison message: not a well-shaped analysis-done stage message." };
  }
  const bucket = (env as { REPORTS_BUCKET?: R2Bucket }).REPORTS_BUCKET;
  const storage = {
    get: async <T = unknown>(key: string): Promise<T | undefined> => {
      if (!bucket) return undefined;
      const obj = await bucket.get(key);
      if (!obj) return undefined;
      return (await obj.json()) as T;
    },
    put: async (key: string, value: unknown): Promise<void> => {
      if (!bucket) return;
      await bucket.put(key, JSON.stringify(value));
    },
  };
  let generatedPersisted: Record<string, unknown> | undefined;
  const outcome = await consumeAnalysisDoneMessage({
    env,
    storage: storage as never,
    message: message as never,
    userLogin: message.userLogin,
    attempt,
    generate: async (input) => {
      generatedPersisted = input.result as unknown as Record<string, unknown>;
      const { generateStockReportArtifacts } = await import("@supra/doc");
      return generateStockReportArtifacts({
        env: env as never,
        result: input.result as never,
        userLogin: input.userLogin,
        formats: ["pdf"],
      });
    },
  });
  if (outcome.status === "generated" && generatedPersisted) {
    await storage.put(message.artifactKeys[0], generatedPersisted);
    return {
      status: outcome.status,
      ...(typeof generatedPersisted.pdfKey === "string" ? { pdfKey: generatedPersisted.pdfKey } : {}),
      ...(typeof generatedPersisted.pdfStatus === "string" ? { pdfStatus: generatedPersisted.pdfStatus } : {}),
      ...(typeof generatedPersisted.pdfError === "string" ? { pdfError: generatedPersisted.pdfError } : {}),
    };
  }
  return {
    status: outcome.status,
    ...(outcome.reason ? { reason: outcome.reason } : {}),
  };
}

async function recordQueuedStageBoundary(
  env: Env,
  message: unknown,
  _attempt = 1,
): Promise<{ status: "recorded" | "duplicate-suppressed" | "dead-lettered"; reason?: string }> {
  if (!isStageBoundaryMessage(message)) {
    return { status: "dead-lettered", reason: "poison message: not a well-shaped non-analysis-done stage message." };
  }
  if (stageBoundarySeen.has(message.idempotencyKey)) {
    return { status: "duplicate-suppressed" };
  }
  const bucket = (env as { REPORTS_BUCKET?: R2Bucket }).REPORTS_BUCKET;
  if (bucket && !message.artifactKeys[0].startsWith("workflow:")) {
    const obj = await bucket.get(message.artifactKeys[0]);
    if (!obj) {
      throw new Error(
        `stage boundary artifact missing for ${message.stageId} (${message.artifactKeys[0]}); refusing to record a boundary that was never persisted.`,
      );
    }
  }
  stageBoundarySeen.add(message.idempotencyKey);
  return { status: "recorded" };
}

/**
 * Issue #4425 — the stage actions that END a stage. A `started` (or any
 * non-terminal) publication is the live stream, never a completion.
 */
const TERMINAL_STAGE_ACTIONS = new Set(["completed", "failed", "timed_out", "cancelled"]);

/**
 * Issue #4425 — the completion state a terminal stage action names to a
 * binding. A timeout IS a failure for a chained schedule; naming it
 * "timed_out" would match no binding and silently strand the chain.
 */
function stageActionState(action: string): string {
  return action === "timed_out" ? "failed" : action;
}

/**
 * Issue #4425 — the ScheduledAgent RPCs the job-pipeline-events consumer
 * needed are now Worker-side module functions behind the pipeline
 * dispatcher (#6796): the completion intake (the hand-offs downstream
 * stages read), the stage-event store (#4360), and the
 * completion-trigger firing (#4425). Declared once here, beside the
 * queue that calls it, like the cron entry point's own door above.
 * (The JobPipelineEventsDoor interface this comment used to head was
 * removed with the DO stub it typed — the dispatcher is the type now.)
 */

/**
 * Issue #2544 — the single options_analysis queue dispatch, shared
 * by the revived screener-events consumer and the legacy fallthrough
 * below. Identity rules (#1185/#1066, #2331 slice 2): queue work
 * runs under the message payload's stored owner when it carries
 * one, else the explicit service identity. With neither, this
 * THROWS (the caller retries) rather than dispatching under a
 * fabricated identity. A service dispatch additionally requires a
 * live platform-tier member binding, and the shared-orchestrator
 * address is never an identity. Denied messages return "denied"
 * (the caller acks/drops them, never retries: a re-dispatch
 * would deny again, and options analysis is time-sensitive).
 *
 * @param awaitDispatch — true routes the trigger fetch through
 * await (a fetch failure throws → the QueuePort core retries
 * into the DLQ); false preserves the legacy fallthrough shape
 * (waitUntil when available, else await).
 */
async function dispatchOptionsAnalysisQueueWork(opts: {
  env: Env;
  ctx?: any;
  payload: Record<string, unknown> | null | undefined;
  serviceUserLogin: string | null;
  getServiceProvisioned: () => Promise<boolean>;
  awaitDispatch: boolean;
  runId?: string;
  unitId?: string;
}): Promise<"dispatched" | "denied"> {
  // Issue #3515 S3 batch 6, #5587 — env-wired logger: the sink is built
  // from opts.env so the event reaches the Analytics Engine
  // `observability` dataset; a module-level logger built with an empty
  // env is console-only (the binding is construction-time).
  const structuredLog = createStructuredLogger(createObservabilitySink(opts.env), {
    component: "server/routes/queue",
  });
  // Matches the pre-#2544 fallthrough exactly: a falsy payload
  // dispatches as an empty object, never as a falsy body.
  const payload = opts.payload || {};
  const payloadOwner = isLoginShaped(
    (payload as { userLogin?: unknown }).userLogin
  )
    ? (payload as { userLogin: string }).userLogin
    : null;
  const userLogin = payloadOwner ?? opts.serviceUserLogin;
  if (!userLogin) {
    throw new Error(
      "options_analysis queue message has no payload owner and SERVICE_USER_LOGIN is not configured — refusing to dispatch under a fabricated identity (#1185)."
    );
  }
  let denied: string | null = null;
  if (isSharedOrchestratorAddress(userLogin)) {
    denied = "the payload names the shared-orchestrator address as its owner";
  } else if (userLogin === opts.serviceUserLogin) {
    if (!(await opts.getServiceProvisioned())) {
      denied = "the service user is not provisioned for the platform tier";
    }
  }
  if (denied) {
    const scope =
      opts.runId !== undefined
        ? ` (run ${opts.runId}, unit ${opts.unitId ?? opts.runId})`
        : "";
    structuredLog.warn("queue.options_analysis_dispatch_denied", {
      message: `[Queue Handler] Dropping options_analysis queue message${scope}: ${denied} — dispatching it would run unattended work without a verified identity (#2331 slice 2).`,
    });
    return "denied";
  }
  const queuePromise = runOptionsAnalysisFromQueue(opts.env, userLogin, payload);
  if (!opts.awaitDispatch && opts.ctx?.waitUntil) opts.ctx.waitUntil(queuePromise);
  else await queuePromise;
  return "dispatched";
}

/**
 * Issue #3121 S5 — adapt the entry points' variadic log args to the
 * structured logger (#3515 S2 seam): the first arg is the message,
 * the rest serialize as detail. The production log adapters below go
 * through this logger so the slice adds zero NEW unstructured
 * `console.*` uses to this file (ratchet #3515 S3: batch 6 migrated this file to zero).
 */
function formatCronLogArgs(args: readonly unknown[]): Record<string, unknown> {
  const [first, ...rest] = args;
  const fields: Record<string, unknown> = {
    message: typeof first === "string" ? first : String(first),
  };
  if (rest.length > 0) {
    fields.detail = rest
      .map((arg) => {
        if (typeof arg === "string") return arg;
        try {
          return JSON.stringify(arg) ?? String(arg);
        } catch {
          return String(arg);
        }
      })
      .join(" ");
  }
  return fields;
}

/**
 * Slice 8 of Qunsultant/cfagent#2902 (Queue / scheduled) — moves only.
 * The default export's `scheduled` handler, now a thin dispatch
 * (issue Qunsultant/cfagent#3121 Slice S5): the gate evaluation and
 * the shared Orchestrator stub stay here, exactly as before, and
 * the three cron branches moved — verbatim — into the named entry
 * points in `src/services/consolidatedCronEntries.ts` (`tick`,
 * `renewTokens`, `retention`). `event.cron` resolves through
 * `resolveCronEntryPoint`; an unmatched cron logs and returns, with
 * no ledger row and no dispatch. The entry points record one ledger
 * row per dispatch through the background-gated record route.
 * Service identity (SERVICE_USER_LOGIN) + platform-tier provisioning
 * gate (#1185, #2331) — fail closed, never a fabricated identity.
 */
/**
 * Issue #8559 — the cron entry points' `orchestrator.fetch` dep,
 * in the Worker: retention runs the SupraTik schedules handler
 * over the Worker context (D1 legs), the watchdog audit post
 * writes D1 direct, and anything else answers a named 404
 * instead of reaching a stub.
 */
function createWorkerCronFetch(env: Env, userLogin: string | null) {
  return {
    fetch: async (request: Request): Promise<Response> => {
      const url = new URL(request.url);
      if (url.pathname.endsWith("/audit/event") && request.method === "POST") {
        const event = (await request.json().catch(() => null)) as {
          type?: unknown;
          agent?: unknown;
          payload?: unknown;
        } | null;
        if (!event || typeof event.type !== "string" || typeof event.agent !== "string") {
          return Response.json({ error: "invalid audit event" }, { status: 400 });
        }
        const landed = await postScheduleAuditEventDirect(
          { env, sessionKey: () => userLogin ?? "" },
          {
            type: event.type,
            agent: event.agent,
            payload:
              event.payload && typeof event.payload === "object"
                ? (event.payload as Record<string, unknown>)
                : {},
          },
        );
        return landed
          ? Response.json({ success: true })
          : Response.json(
              { error: "audit event not recorded (AGENT_DB unbound or write failed)" },
              { status: 503 },
            );
      }
      if (url.pathname.endsWith("/schedules/trigger-retention")) {
        const audit = createWorkerAuditFn(env, userLogin ?? "");
        const res = await handleSchedulesRoutes(
          undefined,
          undefined,
          createWorkerSchedulesRouteContext({
            env,
            userLogin: userLogin ?? "",
            audit: (type, agentName, payload) => audit(type, agentName, payload),
          }),
          request,
          url,
          url.pathname,
          userLogin ?? "",
        );
        return res ?? Response.json({ error: "retention route unavailable" }, { status: 404 });
      }
      return Response.json(
        { error: `no Worker cron dispatch for ${url.pathname} (#8559)` },
        { status: 404 },
      );
    },
  };
}

/**
 * Issue #8559 — corpus-sync legacy fallthrough: throw, not a
 * 503 response, because the tick observer records thrown rider
 * failures only (#2037) — the blocker lands in the outcome
 * ledger by name. Every other path rides the Worker cron
 * dispatch.
 */
async function corpusSyncBlockerFetch(
  agent: { fetch(request: Request): Promise<Response> },
  request: Request,
): Promise<Response> {
  const path = new URL(request.url).pathname;
  if (path.endsWith("/knowledge/corpus-sync")) {
    throw new BusinessError("FAILURE_CORPUS_SYNC_NO_WORKER_HOME", { path });
  }
  return agent.fetch(request);
}

export async function handleScheduledEvent(event: any, env: Env, ctx?: any): Promise<void> {
    // Phase 5 Slice 2 (#2000) — durable breaker production path (see ensureBreakerDurability).
    ensureBreakerDurability(env);
    // #7146 — startup gate at the scheduled entry: migration ->
    // seeding before any scheduled screen dispatch, once per
    // isolate (the shared WeakMap gate). A gate failure throws
    // named; the tick never dispatches against an unseeded DB.
    try {
      await ensureStartupGate(env as unknown as Record<string, unknown>);
    } catch (err) {
      throw new BusinessError("FAILURE_STARTUP_GATE_FAILED", { entry: "scheduled" }, err);
    }
    // #1185 / #1066 — unattended work runs under the explicit service
    // identity (SERVICE_USER_LOGIN), never a hardcoded synthetic login.
    // The shared Orchestrator instance is addressed by its established
    // address (an address, not an identity). When no service identity is
    // configured, the identity-bearing dispatches below are skipped and
    // logged — failing closed instead of fabricating an identity. The
    // 03:00 UTC token-renewal pass asserts no identity (it enumerates
    // every stored token) and runs either way.
    // #2331 slice 2: configuration alone is not enough — the tick and
    // the identity-bearing dispatches below run only while the service
    // user holds a live platform-tier member binding. Worker-level
    // denials are logged here (no funnel is available in the Worker
    // entry); in-agent denials are funnel-audited. LOUD CONSEQUENCE:
    // after this deploys, scheduled goals pause until a platform admin
    // provisions the platform tier via POST
    // /api/v2/sec/admin/service-user/provision (nothing is provisioned today).
    // That is the fail-closed intent, not a surprise outage.
    // The gate is evaluated EAGERLY for every scheduled() invocation,
    // including renewal — the renewal entry point ignores it by
    // design, but the evaluation itself stays here, before any
    // dispatch, exactly as before.
    const userLogin = getServiceUserLogin(env);
    const serviceProvisioned = userLogin
      ? await isPlatformServiceProvisioned(
          wiredMembershipStore(env),
          userLogin,
          Date.now(),
        )
      : false;
    const agent = createWorkerCronFetch(env, userLogin);
    // Issue #3121 S5 — the structured logger for this dispatcher's
    // own logs (unknown cron, record failures) and for the entry
    // points' logError/logInfo adapters below (#3515 S2 seam; the
    // sink is the same observability sink the tick observer uses).
    // Construction is pure (no I/O); a failing sink degrades to
    // local logging and never throws to the caller.
    const structuredLog = createStructuredLogger(
      createObservabilitySink(env),
      { component: "server/routes/queue", actorId: userLogin ?? null },
    );

    const entryPoint = resolveCronEntryPoint(event?.cron);
    if (!entryPoint) {
      structuredLog.info("scheduled.unknown-cron", {
        cron: String(event?.cron),
        message: "no entry point; ignoring (no dispatch, no ledger row)",
      });
      return;
    }
    // Issue #8559 — the ledger-row recorder, direct: the row
    // writes to the D1 run ledger in process
    // (recordCronDispatchRun, the same writer the record route
    // calls). NEVER throws — a record failure is logged and
    // resolved, so it can never fail the dispatch it records.
    // When no service user is configured nothing is background
    // and the row is refused (logged), exactly as the record
    // route's 401 behaved for the renewal row in that state.
    const recordDispatch = async (
      input: CronDispatchRecordInput,
    ): Promise<void> => {
      if (!userLogin) {
        structuredLog.error("scheduled.cron-dispatch-record-failed", {
          entryPoint: input.entryPoint,
          status: 401,
          message:
            "no service user configured; the dispatch stands, the row is missing",
        });
        return;
      }
      try {
        await recordCronDispatchRun(
          createJobRunRecordAdapter(env),
          input,
          resolveLedgerAttribution(env),
        );
      } catch (err) {
        structuredLog.error("scheduled.cron-dispatch-record-failed", {
          entryPoint: input.entryPoint,
          error: err instanceof Error ? err.message : String(err),
          message:
            "record write failed; the dispatch stands, the row is missing",
        });
      }
    };
    const deps: CronEntryPointDeps = {
      cron: event.cron,
      entryPoint,
      serviceUserLogin: userLogin,
      serviceProvisioned,
      heartbeatWatchdog: resolveHeartbeatWatchdogConfig(
        env as unknown as Record<string, unknown>,
      ),
      orchestrator: agent,
      // Issue #7734/#8559 — Worker-cron tick riders direct:
      // reflection, adaptation, reports-index-backfill, digest,
      // and the outcome recorder run in process. Corpus-sync
      // alone falls through to the legacy fetch, which throws
      // its named blocker (knowledge record store is DO blob KV
      // with no D1 record-store adapter — core/tick.ts) instead
      // of reaching a stub. No service identity or no
      // discrete-job workflow binding → no direct door; the
      // riders then ride the in-Worker cron dispatch above
      // (named 404s), never a stub — the digest leg is
      // unobserved and must not throw the tick.
      tickRiderFetch: userLogin && discreteJobWorkflowBinding(env)
        ? createWorkerTickFetch(env, userLogin, (request) =>
            corpusSyncBlockerFetch(agent, request),
          )
        : undefined,
      // Issue #7838 — no ScheduledAgent RPC legs: the watchdog
      // observation reads the D1 run ledger directly, and due
      // schedules fire through unifiedTick below.
      scheduledAgent: {
        listJobRuns: async (
          jobId?: string,
          limit?: number,
        ): Promise<
          Array<{ jobId: string; operation: string; started: string }>
        > => {
          const store = createJobRunRecordAdapter(env);
          if (!store) return [];
          return jobId
            ? store.listByJob(jobId, limit ?? 50)
            : store.listRecent(limit ?? 50);
        },
      },
      unifiedTick: (now: Date) =>
        fireDueUnifiedSchedules(
          {
            store: createD1UnifiedSchedulePorts({ d1: agentDbBinding(env) })
              .unifiedSchedules,
            dispatch: (callback, payload) =>
              dispatchScheduleCallbackFromWorker(env, callback, payload),
            canDispatch: canDispatchScheduleCallbackFromWorker,
          },
          now,
        ),
      // The renewal call lives in the entry point; this only binds
      // the environment (the S5-P08 thinness pin keeps the call
      // itself out of this dispatcher).
      renewTokens: renewAllStoredETradeTokens.bind(null, env),
      // Issue #6796 — the Worker-side pipeline tick: due pipeline
      // schedules fire from the Worker cron, not the DO alarm.
      pipelineTick: (now: Date) => fireDuePipelineSchedules(env, now),
      createSink: () => createObservabilitySink(env),
      slackPoster: async (text: string) => {
        await postSlackText({
          post: resourceSlackPost,
          env: env as unknown as SlackDeliveryEnv,
          text,
        });
      },
      dispatchAndAwait: async (promise: Promise<unknown>) => {
        if (ctx?.waitUntil) ctx.waitUntil(promise);
        else await promise;
      },
      recordDispatch,
      now: () => new Date(),
      logError: (...args: unknown[]) => {
        structuredLog.error(
          "scheduled.cron-entry-point-error",
          formatCronLogArgs(args),
        );
      },
      logInfo: (...args: unknown[]) => {
        structuredLog.info(
          "scheduled.cron-entry-point-info",
          formatCronLogArgs(args),
        );
      },
    };
    await runCronEntryPoint(entryPoint, deps);
}

/**
 * Slice 8 of Qunsultant/cfagent#2902 (Queue / scheduled) — moves only.
 * The default export's `queue` handler, verbatim: the shared
 * dead-letter persistence closure, the screener-events-delivery
 * branch (per-subscriber dedup + observability tap), the
 * screener-events branch (analysis-done / stage-boundary executors,
 * CloudEvents envelopes via the QueuePort consumer, legacy
 * options_analysis wrapper, undecodable drop), and the
 * options_analysis fallthrough.
 */
export async function handleQueueBatch(batch: any, env: Env, ctx?: any): Promise<void> {
    // Issue #3515 S3 batch 6, #5587 — env-wired logger: the sink is built
    // from the request's env so events reach the Analytics Engine
    // `observability` dataset; a module-level logger built with an empty
    // env is console-only (the binding is construction-time).
    const structuredLog = createStructuredLogger(createObservabilitySink(env), {
      component: "server/routes/queue",
    });
    // Phase 5 Slice 2 (#2000) — durable breaker production path (see ensureBreakerDurability).
    ensureBreakerDurability(env);
    // #7146 — startup gate at the queue entry, once per isolate:
    // a gate failure throws before any message is acked, so the
    // batch retries against a migrated/seeded database instead
    // of consuming work into an unseeded one.
    try {
      await ensureStartupGate(env as unknown as Record<string, unknown>);
    } catch (err) {
      throw new BusinessError("FAILURE_STARTUP_GATE_FAILED", { entry: "queue" }, err);
    }
    // Issue #1739 — durable screener-event delivery. The delivery
    // subscriber queue is dispatched through the broadcast core with
    // per-subscriber dedup; screener-events batches take the step-1
    // branch below, and every other batch falls through to the
    // existing path untouched (options_analysis + ack-all behavior
    // preserved).
    // Phase 5 Slice 1 (issue #2000) — dead-letter persistence
    // closure, shared by all three queue branches below. The
    // console dead-letter record is always emitted first by the
    // caller; this closure only adds the store row + depth
    // check. It never throws by construction (schema-ensure
    // failures return early, the persist helper catches the
    // rest), so awaiting it can never change an ack/retry
    // disposition. Unbound AGENT_DB yields undefined: drops
    // stay console-only, exactly today's behavior.
    const dlqStore = createDeadLetterStoreAdapter(env);
    const persistDeadLetter = dlqStore
      ? async (record: DeadLetterRecord, envelope: MessageEnvelope | null): Promise<void> => {
          try {
            await ensureDeadLetterStoreSchema(dlqStore.db);
          } catch (err) {
            structuredLog.warn("queue.dead_letter_schema_ensure_failed", { message: "[dead-letter] schema ensure failed (console record stands):", error: err instanceof Error ? err.message : String(err) });
            return;
          }
          await persistDeadLetterLanding(
            {
              store: dlqStore,
              threshold: resolveDlqDepthAlertThreshold(env as unknown as Record<string, unknown>),
              sendAlert: async (text) => {
                // Env carries the Slack delivery vars postSlackText
                // reads; the cast bridges the index-signature gap
                // between the Env interface and SlackDeliveryEnv.
                await postSlackText({ post: resourceSlackPost, env: env as unknown as SlackDeliveryEnv, text });
              },
            },
            record,
            envelope,
          );
        }
      : undefined;
    // Issue #4425 — the job-pipeline-events consumer. It was defined at
    // #3543 and never instantiated (the RCA's Gap 1), so a terminal job
    // event reached no host and no chained schedule could exist. This is
    // its first wiring: the completion is recorded on the Worker-side
    // intake (the hand-offs downstream stages read) and then matched
    // against every target job's `completionTrigger`; a stage terminal
    // event is persisted (#4360) and matched the same way, so a
    // stage-scoped binding fires from the stage it names.
    if (batch?.queue === "job-pipeline-events") {
      const ports = createMessagingPorts(env, { seenIds: jobPipelineEventsSeen });
      if (!ports) {
        // No messaging ports (no binding): the worker cannot claim QueuePort
        // routing, so the batch is retried into the DLQ path visibly rather
        // than acked into silence — the same rule as screener-events.
        structuredLog.warn("queue.job_pipeline_events_no_messaging_ports", { message: "[job-pipeline-events] no messaging ports — retrying envelopes into the DLQ path." });
        for (const msg of batch.messages ?? []) {
          if (typeof msg.retry === "function") msg.retry();
        }
        return;
      }
      // Issue #6796 — the intake runs Worker-side now: the
      // dispatcher calls the module functions directly (the
      // completion hand-offs + the D1 stage-event store), never
      // the ScheduledAgent DO stub. The DO-storage completion
      // log is not replicated: the Worker intake fires the
      // hand-offs without it (see handlePipelineCompletion).
      const dispatcher = getPipelineDispatcher(env);
      const pipelineLog = createStructuredLogger(createObservabilitySink(env), {
        component: "server/routes/queue",
      });
      const logFiring = (source: string, result: {
        fired: string[];
        skipped: Array<{ jobId: string; reason: string }>;
        invalid: Array<{ jobId: string; reason: string }>;
      }): void => {
        if (result.fired.length === 0 && result.skipped.length === 0 && result.invalid.length === 0) {
          return;
        }
        pipelineLog.info("job_pipeline.completion_triggers", {
          message: `[job-pipeline] completion from ${source} fired ${result.fired.length} schedule(s); ${result.skipped.length} skipped, ${result.invalid.length} invalid binding(s).`,
          fired: result.fired,
          skipped: result.skipped,
          invalid: result.invalid,
        });
      };
      const handler = createJobPipelineEventsHandler({
        routeCompletion: async (completion) => {
          await dispatcher.recordPipelineCompletion({
            jobId: completion.jobId,
            runId: completion.runId,
            state: completion.state,
            artifactKeys: completion.artifactKeys,
            at: completion.at,
          });
          logFiring(
            `job ${completion.jobId}`,
            await dispatcher.fireCompletionSchedules({
              jobId: completion.jobId,
              runId: completion.runId,
              state: completion.state,
            }),
          );
        },
        recordStageEvent: async (event) => {
          const recorded = await dispatcher.recordStageEvent(event);
          // Only a terminal stage action can fire a stage-scoped binding; a
          // "started" publication is the live stream, not a completion.
          if (TERMINAL_STAGE_ACTIONS.has(event.action)) {
            logFiring(
              `stage ${event.jobId}/${event.stageId}`,
              await dispatcher.fireCompletionSchedules({
                jobId: event.jobId,
                runId: event.runId,
                state: stageActionState(event.action),
                stage: event.stageId,
              }),
            );
          }
          return recorded;
        },
        routeWebhookEvent: async (delivery) => {
          // Issue #7156 — the record target is delivered by
          // recording its outcome; every other target names its
          // consumer issue (#3970 stage-event bridge) and
          // dead-letters for replay until that consumer lands.
          if (delivery.targetKind !== "record") {
            throw new WebhookNoHandlerError(delivery);
          }
          const port = await auditEventPort(env);
          if (!port) throw new Error("Webhook receipt recording is not available.");
          await port.create({
            id: `${delivery.receiptId}:outcome:delivered`,
            sessionId: delivery.endpointId,
            type: "webhook.outcome",
            agent: "webhook",
            payload: {
              receiptId: delivery.receiptId,
              endpointId: delivery.endpointId,
              eventType: delivery.eventType,
              outcome: "delivered",
              at: new Date().toISOString(),
            },
            createdAt: new Date().toISOString(),
            correlationId: delivery.receiptId,
          });
        },
        persistDeadLetter,
      });
      await consumeCfBatch(batch, ports.consumer, handler, persistDeadLetter);
      return;
    }
    if (batch?.queue === "screener-events-delivery") {
      const deliveryHandler = createScreenerQueueHandler({ env });
      const handlers: SubscriberHandlers = new Map([
        [
          "delivery",
          new Map([
            ["screener.completed", deliveryHandler],
            ["screener.failed", deliveryHandler],
          ]),
        ],
      ]);
      await dispatchSubscriberBatch(
        batch,
        "delivery",
        handlers,
        screenerDeliverySeen,
        persistDeadLetter
      );
      // Issue #1743 — passive observability tap: fold the same
      // delivery envelopes into the Analytics Engine stream.
      // This tap NEVER owns ack/retry (delivery above does) and
      // NEVER fails the batch — a tap failure is warned, and
      // the delivery outcome stands.
      try {
        const sink = createObservabilitySink(env);
        for (const msg of batch.messages ?? []) {
          if (isMessageEnvelope(msg.body)) {
            await writeEnvelopeToSink(sink, msg.body);
          }
        }
      } catch (tapErr) {
        structuredLog.warn("queue.observability_delivery_tap_failed", { message: "[observability] delivery tap failed (ignored):", error: tapErr instanceof Error ? tapErr.message : String(tapErr) });
      }
      return;
    }
    // Issue #2544 (Cloudflare migration step 1) — the screener-events
    // work queue finally has a consumer. Envelopes route through
    // the QueuePort consumer contract (consumeCfBatch over the
    // messaging ports, deduped on the envelope id): at-least-once
    // delivery, a handler throw becomes a retry (the platform
    // re-delivers up to max_retries, then the DLQ —
    // screener-events-dlq — with run/unit ids intact in the
    // message body), and the options_analysis work item is REVIVED
    // here (decided in #2544) via the QueuePort work handler.
    // Legacy non-envelope taskType messages take the deprecated
    // wrapper below; anything else can never decode and is acked
    // + logged, never retried (a poison-loop guard).
    if (batch?.queue === "screener-events") {
      const serviceUserLogin = getServiceUserLogin(env);
      let serviceProvisioned: boolean | null = null;
      const getServiceProvisioned = async (): Promise<boolean> => {
        if (serviceProvisioned === null) {
          serviceProvisioned = await isPlatformServiceProvisioned(
            wiredMembershipStore(env),
            serviceUserLogin,
            Date.now(),
          );
        }
        return serviceProvisioned;
      };
      const dispatchWork = (
        payload: Record<string, unknown> | null | undefined,
        awaitDispatch: boolean,
        runId?: string,
        unitId?: string
      ) =>
        dispatchOptionsAnalysisQueueWork({
          env,
          ctx,
          payload,
          serviceUserLogin,
          getServiceProvisioned,
          awaitDispatch,
          runId,
          unitId,
        });
      // Issue #1764 — the work handler's terminal drops (no
      // handler, denied dispatch) go through its default console
      // dead-letter sink: one parseable `[dead-letter]` record
      // per drop, ack/retry semantics unchanged.
      const workHandler = createScreenerEventsWorkHandler({
        dispatchOptionsAnalysis: (payload, runId, unitId) =>
          dispatchWork(payload, true, runId, unitId),
        persistDeadLetter,
        // #7890 slice C (#7859): failed-delivery retry
        // envelopes re-invoke the send door from the SupraRec
        // claim-check record; SupraSet pub.retry policy
        // resolved per caller at both publish and consume.
        dispatchDeliveryRetry: async (envelope) => {
          const [{ consumeDeliveryRetry, resolveDeliveryRetryPolicy }, { createDeliveryOutcomeStore }] =
            await Promise.all([
              import("../../supra/suprapub/adapters/deliveryRetry"),
              import("@supra/rec"),
            ]);
          return consumeDeliveryRetry(env, envelope, {
            reader: await createDeliveryOutcomeStore(env),
            resolvePolicy: (callerLogin) =>
              resolveDeliveryRetryPolicy(env, callerLogin),
            onDeadLetter: (detail, env2) => {
              const record = createDeadLetterRecord({
                queue: "screener-events",
                reason: "no_handler",
                messageId: env2.id,
                runId: env2.subject ?? env2.id,
                unitId: env2.stage ?? env2.id,
                detail,
              });
              logDeadLetter(record);
              void persistDeadLetter?.(record, env2);
            },
          });
        },
      });
      const envelopeMessages: any[] = [];
      if (batch?.messages && Array.isArray(batch.messages)) {
        for (const msg of batch.messages) {
          if (isAnalysisDoneStageMessage(msg.body)) {
            // Issue #2869 slice 1 — the analysis-done queue
            // executor. The message routes to the OWNING
            // ScreenerAgent DO (per-owner instance, so the
            // durable stage claims are the in-process leg's
            // claims: a normal-path redelivery is
            // duplicate-suppressed, never regenerated).
            // Ack on generated / duplicate-suppressed /
            // dead-lettered; retry (to max_retries, then
            // the screener-events-dlq) only when the
            // consumer throws — a missing persisted
            // analysis, which the consumer refuses to
            // fabricate. A poison body can never reach
            // here: the guard above only passes
            // well-shaped analysis-done messages.
            try {
              const stageMsg = msg.body;
              const outcome = await consumeQueuedAnalysisDoneInWorker(
                env,
                stageMsg,
                typeof (msg as { attempts?: unknown }).attempts === "number"
                  ? ((msg as { attempts: number }).attempts as number)
                  : 1,
              );
              if (outcome.status === "generated" && outcome.pdfKey) {
                try {
                  const refreshInput = {
                    generationId: stageMsg.runId,
                    userLogin: stageMsg.userLogin,
                    pdfKey: outcome.pdfKey,
                    ...(outcome.pdfStatus ? { pdfStatus: outcome.pdfStatus } : {}),
                    ...(outcome.pdfError ? { pdfError: outcome.pdfError } : {}),
                  };
                  const refreshed = await refreshCanonicalReportPdfFields(env, refreshInput);
                  if (refreshed.status !== "refreshed" && refreshed.status !== "noop") {
                    structuredLog.warn("queue.canonical_pdf_refresh_status", { message: `[Queue Handler] canonical PDF refresh ${refreshed.status} (run ${stageMsg.runId}).`, runId: stageMsg.runId, status: refreshed.status });
                  }
                } catch (refreshErr) {
                  structuredLog.warn("queue.canonical_pdf_refresh_failed", { message: `[Queue Handler] canonical PDF refresh failed (run ${stageMsg.runId}); generated PDF remains on the persisted analysis key:`, runId: stageMsg.runId, error: refreshErr instanceof Error ? refreshErr.message : String(refreshErr) });
                }
              }
              if (typeof msg.ack === "function") msg.ack();
              if (outcome.status === "dead-lettered") {
                structuredLog.warn("queue.analysis_done_stage_message_dead_lettered", { message: "[Queue Handler] analysis-done stage message dead-lettered:", reason: outcome.reason ?? "unknown" });
              }
            } catch (queueErr) {
              structuredLog.warn("queue.analysis_done_stage_message_consume_failed", { message: "[Queue Handler] Failed to consume analysis-done stage message; retrying:", error: queueErr instanceof Error ? queueErr.message : String(queueErr) });
              if (typeof msg.retry === "function") msg.retry();
            }
          } else if (isStageBoundaryMessage(msg.body)) {
            try {
              const stageMsg = msg.body;
              const outcome = await recordQueuedStageBoundary(
                env,
                stageMsg,
                typeof (msg as { attempts?: unknown }).attempts === "number"
                  ? ((msg as { attempts: number }).attempts as number)
                  : 1,
              );
              if (typeof msg.ack === "function") msg.ack();
              if (outcome.status === "dead-lettered") {
                structuredLog.warn("queue.stage_boundary_message_dead_lettered", { message: "[Queue Handler] stage-boundary message dead-lettered:", reason: outcome.reason ?? "unknown" });
              }
            } catch (queueErr) {
              structuredLog.warn("queue.stage_boundary_message_record_failed", { message: "[Queue Handler] Failed to record stage-boundary message; retrying:", error: queueErr instanceof Error ? queueErr.message : String(queueErr) });
              if (typeof msg.retry === "function") msg.retry();
            }
          } else if (isMessageEnvelope(msg.body)) {
            envelopeMessages.push(msg);
          } else if (msg.body?.taskType === "options_analysis") {
            // @deprecated Legacy taskType queue shape — superseded by CloudEvents envelope work items routed through the QueuePort screener-events consumer (src/messaging/screenerEventsConsumer.ts). Kept as a thin wrapper; do not add new producers.
            try {
              const legacyOutcome = await dispatchWork(msg.body?.payload, false);
              if (legacyOutcome === "denied") {
                // Issue #1764 — a denied legacy message is dropped
                // (acked below), now with a structured dead-letter
                // record instead of only the dispatch warning.
                const legacyDeniedRecord = createDeadLetterRecord({
                  queue: batch.queue,
                  reason: "denied",
                  detail:
                    "Legacy options_analysis dispatch denied by the identity rules — dropping; a re-dispatch would deny again (#1764).",
                });
                logDeadLetter(legacyDeniedRecord);
                // Slice 1 (#2000): persist the drop (no envelope;
                // a denied dispatch is never replayable).
                await persistDeadLetter?.(legacyDeniedRecord, null);
              }
              if (typeof msg.ack === "function") msg.ack();
            } catch (queueErr) {
              structuredLog.warn("queue.queue_message_process_failed", { message: "[Queue Handler] Failed to process queue message:", error: queueErr instanceof Error ? queueErr.message : String(queueErr) });
              if (typeof msg.retry === "function") msg.retry();
            }
          } else {
            // Issue #1764 — acked as before (undecodable bytes can
            // never decode), now with a structured dead-letter record.
            const undecodableRecord = createDeadLetterRecord({
              queue: batch.queue,
              reason: "undecodable",
              detail:
                "Dropping undecodable screener-events queue message (no valid envelope, no legacy taskType) (#1764).",
            });
            logDeadLetter(undecodableRecord);
            // Slice 1 (#2000): persist the drop (no envelope).
            await persistDeadLetter?.(undecodableRecord, null);
            if (typeof msg.ack === "function") msg.ack();
          }
        }
      }
      if (envelopeMessages.length > 0) {
        const ports = createMessagingPorts(env, {
          seenIds: screenerEventsSeen,
        });
        if (ports) {
          await consumeCfBatch(
            { queue: batch.queue, messages: envelopeMessages },
            ports.consumer,
            workHandler,
            persistDeadLetter
          );
        } else {
          // No messaging ports (no SCREENER_EVENTS binding): the
          // worker cannot honestly claim QueuePort routing, so the
          // envelopes are retried into the DLQ path visibly rather
          // than acked into silence.
          structuredLog.warn("queue.screener_events_no_messaging_ports", { message: "[messaging] screener-events batch has no messaging ports — retrying envelopes into the DLQ path." });
          for (const msg of envelopeMessages) {
            if (typeof msg.retry === "function") msg.retry();
          }
        }
      }
      return;
    }
    // #1185 / #1066 — queue work runs under the message payload's stored
    // owner when it carries one, else the explicit service identity. With
    // neither, the message is retried (the existing catch path) rather
    // than dispatched under a fabricated identity.
    // #2331 slice 2: a service dispatch additionally requires a live
    // platform-tier member binding, and the shared-orchestrator address
    // is never an identity. Denied messages are logged and acked
    // (dropped, not retried: a re-dispatch would deny again, and
    // options analysis is time-sensitive).
    const serviceUserLogin = getServiceUserLogin(env);
    let serviceProvisioned: boolean | null = null;

    if (batch?.messages && Array.isArray(batch.messages)) {
      for (const msg of batch.messages) {
        try {
          const body = msg.body;
          if (body?.taskType === "options_analysis") {
            // @deprecated Legacy taskType queue shape — superseded by CloudEvents envelope work items routed through the QueuePort screener-events consumer (src/messaging/screenerEventsConsumer.ts). Kept as a thin wrapper; do not add new producers.
            const fallthroughOutcome = await dispatchOptionsAnalysisQueueWork({
              env,
              ctx,
              payload: body?.payload,
              serviceUserLogin,
              getServiceProvisioned: async () => {
                if (serviceProvisioned === null) {
                  serviceProvisioned = await isPlatformServiceProvisioned(
                    wiredMembershipStore(env),
                    serviceUserLogin,
                    Date.now(),
                  );
                }
                return serviceProvisioned;
              },
              awaitDispatch: false,
            });
            if (fallthroughOutcome === "denied") {
              // Issue #1764 — dropped (acked below) with a
              // structured dead-letter record, as in the
              // screener-events legacy branch above.
              const fallthroughDeniedRecord = createDeadLetterRecord({
                queue: batch.queue,
                reason: "denied",
                detail:
                  "Legacy options_analysis dispatch denied by the identity rules — dropping; a re-dispatch would deny again (#1764).",
              });
              logDeadLetter(fallthroughDeniedRecord);
              // Slice 1 (#2000): persist the drop (no envelope).
              await persistDeadLetter?.(fallthroughDeniedRecord, null);
            }
          }
          if (typeof msg.ack === "function") msg.ack();
        } catch (queueErr) {
          structuredLog.warn("queue.queue_message_process_failed", { message: "[Queue Handler] Failed to process queue message:", error: queueErr instanceof Error ? queueErr.message : String(queueErr) });
          if (typeof msg.retry === "function") msg.retry();
        }
      }
    }
}

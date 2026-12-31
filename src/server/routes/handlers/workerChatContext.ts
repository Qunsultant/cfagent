/**
 * Issue #8480 — Worker chat terminus context.
 *
 * Builds, per verified login, everything the chat/NLQ/clear/WS
 * surfaces need in the Worker with NO Durable Object dispatch:
 * D1 transcript (createD1ActorSessionFromEnv, sessionKey = login —
 * owner ruling: DO-id-keyed history is orphaned, no migration),
 * the shared ChatTurnContext hooks extracted from
 * OrchestratorAgent, AgentChatTurnRunner direct turn (durable
 * Think submission is lost — disclosed in the PR; a turn that
 * dies with the isolate does not resume), handleMcpChatNlqRoutes
 * deps, memoryReset deps, and the permanent Worker WebSocket
 * (marketStream/wsUpgrade precedent).
 *
 * Scheduling arms through the SupraTik Worker runtime (#8473);
 * async jobs submit/read through SupraFlo over D1. The async-job
 * EXECUTOR still runs where SupraTik fires it — this context only
 * submits/reads, so its agentCtx/routeRequest slots fail closed
 * by name instead of reaching for a DO.
 */
import type { Env, AgentName, RouteDecision } from "../../../types";
import { DatabaseORM } from "../../../orm";
import { resolveAgentDbBinding } from "../../../data/d1RetentionAdapters";
import {
  createD1ActorSessionFromEnv,
  recordMessageD1,
  requireMessageDb,
} from "../../../data/d1MessageAdapter";
import type { ActorSessionPort, UiChatMessage } from "../../../actors/actorPorts";
import {
  AgentChatTurnRunner,
  generateTextModelTurn,
  type ModelTurnFn,
} from "../../../actors/actorTurnRunner";
import {
  ChatTurnContext,
  type ChatTurnContextDeps,
} from "../../../supra/supravia/core/chatTurnContext";
import {
  assembleGrounding,
  createTurnTools,
  deriveTurn,
  extractMessageText,
  type ChatTurnHelpersDeps,
} from "../../../supra/supravia/core/chatTurnHelpers";
import {
  copilotSocialBriefPort,
  copilotStockScreenPort,
  type CopilotPortsDeps,
} from "../../../supra/supravia/core/copilotPorts";
import { nlqSchedulingPort, type ScheduledAgentScheduleStub } from "@supra/tik";
import { resolveShadowMaxSteps } from "../../../agents/chatPrompt";
import {
  buildChatErrorFallback,
  type ChatErrorFallbackDeps,
} from "../../../agents/chatErrorFallback";
import type { McpChatNlqRouteDeps } from "./mcpChatNlq";
import type { MemoryResetRouteDeps } from "./memoryReset";
import { recordSupraLinAudit } from "@supra/lin";
import {
  PLATFORM_MCP_TOOLS,
  executePlatformMcpTool,
  registerPlatformMcpTools,
} from "../../../mcps/openaimp/commands";
import { registerMeshDoorCommands } from "../../../mcps/openaimp/meshDoorCommands";

registerMeshDoorCommands(registerPlatformMcpTools);
import { McpSystemFacade } from "../../../patterns/facade";
import {
  createEmailSender,
  createLazySupraPubSuppressor,
  createSocialBriefStoreFromEnv,
  fetchSlackPost,
  postSlackText,
} from "@supra/pub";
import { createFollowupDeliveryPort } from "@supra/pub/delivery";
import { readActingLoginSetting } from "@supra/set";
import { wiredMembershipStore } from "@supra/sec";
import { resolveIaaaTenant } from "@supra/sec/doors/iaaaGithubEndToEnd";
import {
  AGENT_SCHEDULE_LOOP_SETTINGS_ENTRY,
  createD1AgentScheduleLoopSettingsAdapter,
  createD1UnifiedSchedulePorts,
  createWorkerScheduledRuntime,
  makeRunScheduleCallback,
  makeScheduleAlarmsPort,
  type AgentScheduleLoopSettingsResolution,
} from "@supra/tik";
import type { ScheduledAgentScheduleCallbackStub } from "../../../supra/supratik/core/scheduleCallbackTypes";
import { createOrchestratorAgentScheduleExecutorDeps } from "../../../supra/supratik/core/agentScheduleExecutor";
import {
  createAgentScheduleExecutorDepsForDo,
  executeAgentScheduleAction,
  nlqPortToAgentSdkAdapter,
  nlqPortToScheduleAlarms,
  type AgentScheduleExecutorDeps,
} from "../../../services/agentScheduleCapability";
import { resolveAgentConfigAsync } from "../../../services/agentConfigResolver";
import {
  resolveEffectiveScheduleFloor,
  resolveEffectiveSchedulePausedTriggerEnabled,
  resolveEffectiveScheduleStartPaused,
} from "../../../services/scheduleControls";
import { buildOptionsDiscoveryPorts } from "../../../data/createOptionsDiscoveryPorts";
import { createScreenerDoors } from "../../../supra/suprares/doors/screenerDoors";
import {
  submitAsyncJob,
  getAsyncJob,
  listAsyncJobs,
  ASYNC_CAPABILITY_HANDLERS,
  type AsyncJobsDeps,
} from "../../../supra/supraflo/index";
import { createJobPipelineStoresFromD1 } from "../../../data/createJobPipelinePorts";
import { createJobPipelineControl } from "../../../supra/supraflo/core/jobPipelineControlFactory";
import { createAsyncCapabilityStepRegistry } from "../../../services/asyncCapabilitySteps";
import { jobRunRecorderFromEnv } from "../../../data/createJobRunRecordPorts";
import {
  readSettingRaw,
  sendReportEmail,
  sendReportWebhook,
  type ReportDispatchDeps,
} from "@supra/pub/research";
import { createReportConfirmationAdapter } from "../../../data/createReportConfirmationPorts";
import { createCommercialAdapter } from "../../../data/createCommercialPorts";
import {
  readTurnStepTimeoutMs,
  TurnStepTimeoutUnconfiguredError,
} from "../../../config/turnStepTimeout";
import { createAlertingPort } from "../../../supra/supraobs/core/otelAlerting";
import { OBS_ALERTING_STUCK_RUN } from "../../../supra/supraobs/core/otelMessages";
import { BusinessError, renderChannelText } from "../../../outcomes/outcomeAspects";
import { agentDb } from "../../../config/agentDb";
import { createCloudflareWsUpgradePort } from "../../../supra/supravia/wsUpgradeCloudflareAdapter";
import type { WsUpgradePort } from "../../../supra/supravia/wsUpgradePort";
import { createStructuredLogger } from "../../../supra/supraobs/core/structuredLogger";
import { createObservabilitySink } from "../../../supra/supraobs/ports/createObservabilityPorts";

export interface WorkerChatContextOptions {
  /** Test seam: stub the model turn (production: generateTextModelTurn). */
  modelTurn?: ModelTurnFn;
  /** Test seam paired with modelTurn: skip Workers AI construction. */
  model?: unknown;
  waitUntil?: (promise: Promise<unknown>) => void;
  wsUpgradePort?: WsUpgradePort;
}

export interface WorkerChatContext {
  login: string;
  session: ActorSessionPort;
  chat: ChatTurnContext;
  audit: McpChatNlqRouteDeps["audit"];
  recordMessage: McpChatNlqRouteDeps["recordMessage"];
  runAgenticChatTurn: McpChatNlqRouteDeps["runAgenticChatTurn"] & {
    (opts: {
      userText: string;
      recentTurns: Array<{ role?: string; content: string }>;
      userLogin: string;
      isAutoOptionsResearchRequest: boolean;
      sourceTab?: string;
      userMessageId?: string;
    }): Promise<{
      result: { text: string; message?: UiChatMessage };
      route: RouteDecision;
    }>;
  };
  mcpChatNlqDeps: McpChatNlqRouteDeps;
  memoryResetDeps: MemoryResetRouteDeps;
  history(): Promise<UiChatMessage[]>;
  acceptWebSocket(request: Request): Promise<Response>;
}

export function createWorkerChatContext(
  env: Env,
  login: string,
  options: WorkerChatContextOptions = {},
): WorkerChatContext {
  const sessionKey = login;
  const session = createD1ActorSessionFromEnv(env, sessionKey);
  const getOrm = () => new DatabaseORM(resolveAgentDbBinding(env));

  // Lazy SupraTik Worker runtime: built on first schedule use only.
  let runtime: ReturnType<typeof createWorkerScheduledRuntime> | undefined;
  const scheduleStub = () =>
    (runtime ??= createWorkerScheduledRuntime(env)) as unknown as ScheduledAgentScheduleStub;
  const callbacksStub = () =>
    (runtime ??=
      createWorkerScheduledRuntime(env)) as unknown as ScheduledAgentScheduleCallbackStub;

  let chat: ChatTurnContext | undefined;
  const audit: McpChatNlqRouteDeps["audit"] = (type, agent, payload) => {
    const settled = recordSupraLinAudit(
      env,
      {
        sessionId: sessionKey,
        traceparent: chat?.turnTraceparent(),
        principalId: chat?.pendingTurn?.userLogin ?? login,
      },
      type,
      agent,
      payload,
    ).catch(() => undefined);
    options.waitUntil?.(settled);
  };

  const recordMessage: McpChatNlqRouteDeps["recordMessage"] = (role, content, agent) => {
    try {
      void recordMessageD1(requireMessageDb(env), {
        id: crypto.randomUUID(),
        sessionId: sessionKey,
        role,
        content: content.slice(0, 30000),
        agent,
        createdAt: new Date().toISOString(),
      }).catch(() => undefined);
    } catch {
      // Don't fail execution if record insertion fails.
    }
  };

  const reportDispatchContext = (): ReportDispatchDeps => ({
    env,
    getOrm,
    reportConfirmationStore: createReportConfirmationAdapter(env),
    sendReportEmail: (recipient, title, fileName, attachmentBase64, userLogin) =>
      sendReportEmail(
        undefined,
        undefined,
        reportDispatchContext(),
        recipient,
        title,
        fileName,
        attachmentBase64,
        userLogin,
      ),
    sendReportWebhook: (title, query, sheets, userLogin) =>
      sendReportWebhook(
        undefined,
        undefined,
        reportDispatchContext(),
        title,
        query,
        sheets,
        userLogin,
      ),
  });
  const readSettingRawWorker = (key: string) =>
    readSettingRaw(undefined, undefined, reportDispatchContext(), key);
  const readSettingRawD1 = (key: string, forLogin?: string) =>
    readActingLoginSetting(env, async () => login, key, forLogin);

  const nlqPortsContext = (): CopilotPortsDeps => {
    const schedule = scheduleStub();
    return {
      schedule: (when, callback, payload, opts) => schedule.schedule(when, callback, payload, opts),
      scheduleEvery: (intervalSeconds, callback, payload) =>
        schedule.scheduleEvery(intervalSeconds, callback, payload),
      cancelSchedule: (id) => schedule.cancelSchedule(id),
      listSchedules: () => schedule.listSchedules(),
      getSocialBriefStore: () => createSocialBriefStoreFromEnv(env),
      getScreenerDoors: (userLogin?: string) => createScreenerDoors(env as never, { userLogin }),
      env,
      traceparent: () => chat?.turnTraceparent(),
    };
  };
  const schedulingPort = () => nlqSchedulingPort(undefined, undefined, nlqPortsContext());
  const stockScreenPort = () => copilotStockScreenPort(undefined, undefined, nlqPortsContext());
  const socialBriefPort = () => copilotSocialBriefPort(undefined, undefined, nlqPortsContext());

  const getAgentScheduleLoopSettings = async (
    forLogin: string,
  ): Promise<AgentScheduleLoopSettingsResolution> => {
    try {
      const adapter = createD1AgentScheduleLoopSettingsAdapter({
        d1: agentDb(env),
      });
      const resolution = await resolveAgentConfigAsync(
        AGENT_SCHEDULE_LOOP_SETTINGS_ENTRY,
        { className: "ScheduledAgent" },
        { readSettingRawAsync: () => adapter.getRaw(forLogin), env },
      );
      return {
        settings: resolution.value as AgentScheduleLoopSettingsResolution["settings"],
        issues: resolution.issues,
      };
    } catch (error) {
      return {
        settings: null,
        issues: [
          `Unable to read owner-managed agentic-loop settings: ${
            error instanceof Error ? error.message : String(error)
          }`,
        ],
      };
    }
  };

  let agentScheduleDepsPromise: Promise<AgentScheduleExecutorDeps> | undefined;
  const agentScheduleExecutorDeps = () =>
    (agentScheduleDepsPromise ??= createOrchestratorAgentScheduleExecutorDeps({
      env,
      audit: (type, payload) => audit(type, "orchestrator", payload),
      schedulingPort: schedulingPort(),
      alarms: makeScheduleAlarmsPort(scheduleStub(), {
        resolveFloor: async () => (await resolveEffectiveScheduleFloor(env)).seconds,
      }),
      runCallback: makeRunScheduleCallback(callbacksStub()),
      resolveAgentScheduleLoopSettings: async (forLogin) =>
        (await getAgentScheduleLoopSettings(forLogin)).settings,
    }));

  const asyncJobsContext = (): AsyncJobsDeps => {
    const d1 = agentDb(env);
    if (!d1) {
      throw new BusinessError("FAILURE_AGENTIC_LOOP_UNAVAILABLE", {
        detail: "Worker chat async jobs require the AGENT_DB D1 binding (#8480)",
      });
    }
    return {
      env,
      // Executor-only slot: submit/get/list never touch it; an
      // executor reaching it in the Worker fails closed by name.
      agentCtx: new Proxy(
        {},
        {
          get: () => {
            throw new BusinessError("FAILURE_AGENTIC_LOOP_UNAVAILABLE", {
              detail:
                "async job execution is not Worker-resident in the chat context (#8480); SupraTik fires executeAsyncJob",
            });
          },
        },
      ) as never,
      engine: createJobPipelineControl(
        {
          stores: createJobPipelineStoresFromD1(d1),
          runRecorder: jobRunRecorderFromEnv(env),
          publisher: null,
          steps: createAsyncCapabilityStepRegistry(ASYNC_CAPABILITY_HANDLERS),
        },
        { env },
      ),
      readSettingRaw: async (key) => readSettingRawWorker(key),
      executeMcpTool: (toolName, args, context) =>
        executePlatformMcpTool(toolName, args, {
          ...context,
          facade: new McpSystemFacade(env, getOrm(), sessionKey),
        } as never),
      // DDL is pre-deploy; no DO table ensure in the Worker.
      ensureTables: () => undefined as never,
      sessionKey: () => sessionKey,
      schedule: (when, callback, payload, opts) =>
        scheduleStub().schedule(when, callback, payload, opts),
      audit: (type, agent, payload, envelope) =>
        void recordSupraLinAudit(
          env,
          { sessionId: sessionKey, principalId: login },
          type,
          agent,
          payload,
          envelope,
        ).catch(() => undefined),
      getOrm,
      routeRequest: async () => {
        throw new BusinessError("FAILURE_AGENTIC_LOOP_UNAVAILABLE", {
          detail:
            "async job http.request execution is not Worker-resident in the chat context (#8480)",
        });
      },
      nlqSchedulingPort: schedulingPort,
      copilotStockScreenPort: stockScreenPort,
      followupReportPort: () => ({
        getStockPdf: async (userLogin: string, key: string) => {
          const pdf = await createScreenerDoors(env as never, {
            userLogin,
          }).getPdfByKey(key);
          return pdf ? { fileName: pdf.fileName } : null;
        },
        getOptionsPdf: async (userLogin: string, key: string) => {
          const pdf = await createScreenerDoors(env as never, {
            userLogin,
          }).getOptionsPdfByKey(key);
          return pdf ? { fileName: pdf.fileName } : null;
        },
      }),
      followupDeliveryPort: () =>
        createFollowupDeliveryPort({
          env,
          getOrm,
          getScreenerDoors: (userLogin) => createScreenerDoors(env as never, { userLogin }),
        }),
      deliverySuppressor: createLazySupraPubSuppressor(env),
      serviceMembershipStore: wiredMembershipStore(env),
      notifyStuckRun: async (info) => {
        const text = renderChannelText(
          "stuck_run_alert",
          "slack",
          {
            jobId: info.jobId,
            label: info.label,
            ageMin: Math.round(info.ageMs / 60000),
            thresholdMin: Math.round(info.thresholdMs / 60000),
            capability: info.capability,
            ownerLogin: info.ownerLogin,
            startedAt: info.startedAt,
            lastActivityAt: info.lastActivityAt ?? info.startedAt,
            lastActivityMin: Math.round((info.heartbeatAgeMs ?? info.ageMs) / 60000),
          },
          "legacy_stuck_run_alert",
        );
        const result = await createAlertingPort({
          env,
          slackPost: fetchSlackPost,
          slackTextPoster: postSlackText,
          emailSenderFactory: (e) => createEmailSender(e),
        }).reportAlert({
          source: "sweep",
          code: OBS_ALERTING_STUCK_RUN,
          ruleId: "rule:stuck-run",
          title: `Stuck run: ${info.jobId}`,
          text,
          runId: info.jobId,
        });
        audit(
          result.delivered ? "async_job.stuck_alert" : "async_job.stuck_alert_failed",
          "orchestrator",
          {
            jobId: info.jobId,
            capability: info.capability,
            ownerLogin: info.ownerLogin,
            ageMs: info.ageMs,
            ...(result.delivered
              ? {
                  slack: result.slack.ok ? "ok" : "failed",
                  email: result.email.ok ? "ok" : "failed",
                }
              : {
                  error: result.slack.error ?? result.email.error ?? result.code,
                }),
          },
        );
      },
    };
  };

  const submitJob = (job: never) => submitAsyncJob(undefined, undefined, asyncJobsContext(), job);
  const getJob = (jobId: string) => getAsyncJob(undefined, undefined, asyncJobsContext(), jobId);
  const listJobs = (limit = 50) => listAsyncJobs(undefined, undefined, asyncJobsContext(), limit);

  const chatHelpersDeps: ChatTurnHelpersDeps = {
    env,
    getOrm,
    // No DO blob handle in the Worker: tool screens keep the
    // outcome-only capture contract (storage unset).
    sessionKey: () => sessionKey,
    audit,
    submitAsyncJob: submitJob as never,
    getAsyncJob: getJob,
    listAsyncJobs: listJobs,
    getMessages: () => session.getMessages(),
    turnUserLogin: () => chat?.pendingTurn?.userLogin,
    agentScheduleExecute: async (request) =>
      executeAgentScheduleAction(await agentScheduleExecutorDeps(), request),
    turnTraceparent: () => chat?.turnTraceparent(),
    platformMcpTools: PLATFORM_MCP_TOOLS,
  };

  chat = new ChatTurnContext({
    env,
    maxSteps: resolveShadowMaxSteps(env),
    audit,
    recordMessage,
    submitAsyncJob: submitJob as never,
    getMessages: () => session.getMessages(),
    deleteMessages: (ids) => session.deleteMessages(ids),
    deriveTurn: (ctx) => deriveTurn(undefined, undefined, chatHelpersDeps, undefined, ctx),
    assembleGrounding: (userText) =>
      assembleGrounding(undefined, undefined, chatHelpersDeps, userText),
    readSettingRawD1,
    getTools: () => createTurnTools(undefined, undefined, chatHelpersDeps, crypto.randomUUID()),
    ...(options.model !== undefined
      ? {
          getModel: () => options.model as ReturnType<NonNullable<ChatTurnContextDeps["getModel"]>>,
        }
      : {}),
  });
  const chatContext = chat;

  const tenantId = resolveIaaaTenant(env);
  const runAgenticChatTurn: WorkerChatContext["runAgenticChatTurn"] = async (opts: {
    userText: string;
    recentTurns: Array<{ role?: string; content: string }>;
    userLogin: string;
    isAutoOptionsResearchRequest: boolean;
    sourceTab?: string;
    userMessageId?: string;
  }) => {
    const existing = await session.getMessages();
    const tailUser = [...existing].reverse().find((m) => m?.role === "user");
    const isResend =
      !!tailUser && extractMessageText(tailUser) === opts.userText && !opts.userMessageId;
    const userMessage: UiChatMessage = {
      id: opts.userMessageId ?? (isResend ? tailUser!.id : crypto.randomUUID()),
      role: "user",
      parts: [{ type: "text", text: opts.userText }],
      metadata: {
        userLogin: opts.userLogin,
        ...(opts.sourceTab ? { sourceTab: opts.sourceTab } : {}),
      },
    };
    chatContext.pendingTurn = {
      userText: opts.userText,
      userLogin: opts.userLogin,
      sourceTab: opts.sourceTab,
      isAutoOptionsResearchRequest: opts.isAutoOptionsResearchRequest,
      recentTurns: opts.recentTurns,
      suppressUserRecord: isResend || undefined,
      requestId: crypto.randomUUID(),
    };
    const runner = new AgentChatTurnRunner({
      hooks: chatContext.hooks(),
      session,
      modelTurn: options.modelTurn ?? generateTextModelTurn,
      resolveStepTimeoutMs: async () => {
        const store = createCommercialAdapter(env);
        if (!store) throw new TurnStepTimeoutUnconfiguredError(tenantId, "absent");
        return readTurnStepTimeoutMs(store, tenantId);
      },
      tenantId,
      structuredLog: createStructuredLogger(createObservabilitySink(env), {
        component: "server/routes/handlers/workerChatContext",
      }),
    });
    const result = await runner.runTurn([userMessage]);
    const route: RouteDecision = chatContext.lastRoute ?? {
      agent: "search",
      confidence: 0,
      reason: "Turn completed without a recorded route decision.",
      needsConfirmation: false,
    };
    return {
      result: {
        text: result.message ? extractMessageText(result.message) : "",
        message: result.message,
      },
      route,
    };
  };

  const chatErrorFallbackContext = async (): Promise<ChatErrorFallbackDeps> => ({
    env,
    orm: getOrm(),
    audit: (type, payload) => audit(type, "orchestrator", payload),
    scanRunStore: (await buildOptionsDiscoveryPorts(env)).scanRuns,
    profileStore: (await buildOptionsDiscoveryPorts(env)).strategyProfiles,
    schedulingPort: schedulingPort(),
    agentScheduleCapability: await createAgentScheduleExecutorDepsForDo(
      env,
      (type, payload) => audit(type, "orchestrator", payload),
      {
        sdk: nlqPortToAgentSdkAdapter(
          schedulingPort(),
          createD1UnifiedSchedulePorts({ d1: agentDb(env) }).unifiedSchedules,
          {
            startPaused: (await resolveEffectiveScheduleStartPaused(env)).paused,
            allowPausedTrigger: (await resolveEffectiveSchedulePausedTriggerEnabled(env)).enabled,
            alarms: nlqPortToScheduleAlarms(
              schedulingPort(),
              async () => (await resolveEffectiveScheduleFloor(env)).seconds,
            ),
          },
        ),
      },
    ),
    stockScreenPort: stockScreenPort(),
  });

  const mcpChatNlqDeps: McpChatNlqRouteDeps = {
    getOrm,
    // No DO blob handle: NLQ capture keeps the outcome-only contract.
    getStorage: () => undefined,
    env,
    audit,
    submitAsyncJob: submitJob as never,
    getAsyncJob: getJob,
    listAsyncJobs: async () =>
      (await listJobs()).map(({ result: _result, ...job }) => job) as never,
    extractMessageText,
    getMessages: () => session.getMessages(),
    recordMessage,
    runAgenticChatTurn: runAgenticChatTurn as never,
    buildChatErrorFallback: async (err, userText, userLogin) =>
      buildChatErrorFallback(
        undefined,
        undefined,
        await chatErrorFallbackContext(),
        sessionKey,
        err,
        userText,
        userLogin,
      ),
    nlqSchedulingPort: schedulingPort,
    copilotSocialBriefPort: socialBriefPort,
  };

  const memoryResetDeps: MemoryResetRouteDeps = {
    env,
    getOrm,
    audit,
    // No in-flight turn is reachable from another isolate; the
    // direct Worker turn has no durable submission to cancel
    // (disclosed loss, #8480). Reset still clears D1 state below.
    abortAllRequests: () => undefined,
    resetTurnState: () => {
      chatContext.pendingTurn = undefined;
    },
    clearConversationMessages: () => session.clear(),
  };

  const acceptWebSocket = async (_request: Request): Promise<Response> => {
    const wsPort = options.wsUpgradePort ?? createCloudflareWsUpgradePort();
    const { client, server } = wsPort.acceptPair();
    const send = (payload: Record<string, unknown>) => {
      try {
        server.send(JSON.stringify(payload));
      } catch {
        // Socket gone; the turn outcome is already in D1 history.
      }
    };
    // History first: the client renders the D1 transcript, then
    // appends live turn messages by id.
    void session
      .getMessages()
      .then((messages) => send({ type: "history", messages }))
      .catch((err) =>
        send({
          type: "error",
          error: err instanceof Error ? err.message : "Failed to load chat history",
        }),
      );
    let busy = false;
    server.addEventListener("message", (event: MessageEvent) => {
      void (async () => {
        let body: {
          type?: unknown;
          text?: unknown;
          sourceTab?: unknown;
          id?: unknown;
        };
        try {
          body = JSON.parse(String(event.data));
        } catch {
          send({ type: "error", error: "Message must be valid JSON." });
          return;
        }
        if (body.type === "ping") {
          send({ type: "pong" });
          return;
        }
        if (body.type !== "chat" || typeof body.text !== "string" || !body.text.trim()) {
          send({
            type: "error",
            error: 'Expected {type:"chat", text} with non-empty text.',
          });
          return;
        }
        if (busy) {
          send({
            type: "error",
            error: "A chat turn is already in flight on this connection.",
          });
          return;
        }
        busy = true;
        send({ type: "status", status: "submitted" });
        try {
          const existing = await session.getMessages();
          const recentTurns = existing.slice(-6).map((m) => ({
            role: m.role,
            content: extractMessageText(m),
          }));
          const sourceTab = typeof body.sourceTab === "string" ? body.sourceTab : undefined;
          const { result, route } = await runAgenticChatTurn({
            userText: body.text.trim(),
            recentTurns,
            userLogin: login,
            isAutoOptionsResearchRequest: sourceTab === "Broker · Auto Options Research",
            sourceTab,
            userMessageId: typeof body.id === "string" && body.id ? body.id : undefined,
          });
          if (result.message) {
            send({ type: "message", message: result.message, route });
          }
          send({ type: "status", status: "ready" });
        } catch (err) {
          // Same degraded content the HTTP chat returns as JSON.
          try {
            const fallbackText = await mcpChatNlqDeps.buildChatErrorFallback(
              err,
              body.text.trim(),
              login,
            );
            recordMessage("assistant", fallbackText, "orchestrator");
            const message: UiChatMessage = {
              id: crypto.randomUUID(),
              role: "assistant",
              parts: [{ type: "text", text: fallbackText }],
              metadata: { fallback: true },
            };
            await session.appendMessages([message]);
            send({ type: "message", message, fallback: true });
            send({ type: "status", status: "ready" });
          } catch {
            send({
              type: "error",
              error: err instanceof Error ? err.message : "Chat turn failed",
            });
          }
        } finally {
          busy = false;
        }
      })();
    });
    return wsPort.upgradeResponse(client);
  };

  return {
    login,
    session,
    chat: chatContext,
    audit,
    recordMessage,
    runAgenticChatTurn,
    mcpChatNlqDeps,
    memoryResetDeps,
    history: () => session.getMessages(),
    acceptWebSocket,
  };
}

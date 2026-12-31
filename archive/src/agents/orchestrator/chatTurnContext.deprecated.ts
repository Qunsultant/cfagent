// superseded-by: src/supra/supravia/core/chatTurnContext.ts (one-home extraction #7614); zero callers, archived proof-based.
/**
 * Issue #8480 — the orchestrator chat-turn hooks, extracted from
 * OrchestratorAgent so the Worker chat terminus and the remaining
 * DO host drive ONE turn implementation (no parallel copy).
 *
 * The class owns the in-flight turn stash (pendingTurn) and the
 * beforeTurn / onChatResponse / onChatError lifecycle. Host-bound
 * inputs arrive explicitly via ChatTurnContextDeps: the DO host
 * binds its instance members (sessionKey = DO id, ensureTables,
 * submitted-turn route map for the durable submission driver);
 * the Worker host binds env/D1 equivalents with sessionKey = the
 * verified login (owner ruling #8480: history keyed by the old DO
 * id is orphaned, no migration). Everything else — judge routing,
 * grounding, prompt assembly, audit, evaluation, vector memory —
 * is identical on both hosts because it is this one code path.
 */
import type { ToolSet } from "ai";
import type {
  ActorTurnHooks,
  ChatResponseResult,
  TurnConfig,
  TurnContext,
} from "../../actors/actorPorts";
import type { AgentName, Env, RouteDecision } from "../../types";
import { LLMJudge } from "../judge";
import { getWorkersAIModel } from "../model";
import {
  buildOrchestratorSystemPrompt,
  withFinalReplyContract,
  type StockCopilotPromptCapability,
} from "../chatPrompt";
import { copilotRegistrationForSourceTab } from "../../services/copilotChannels";
import {
  chatNlqTurnGate,
  computeStockCopilotMcpActivation,
  STOCK_COPILOT_SOURCE_TAB,
  type ChatNlqTurnGateResult,
} from "../../services/platformTurnTools";
import { AUTOPILOT_STATE_KEY, getAutopilotState } from "../../services/autopilotPolicy";
import { resolveCopilotTradingSelection } from "../copilotTradingMode";
import {
  BROKER_CATALOG,
  brokerCopilotCapability,
  isCopilotBroker,
  type AccountBindingTuple,
} from "../../trading";
import {
  accountBindingAuditFields,
  resolveValidatedExecutionAccountContext,
} from "../../services/accountBindings";
import { maskAccountId } from "../../config/accountBindings";
import { auditReplyCompleteness } from "./replyCompleteness";
import { extractMessageText } from "./messageText";
import { recordTurnEvaluation } from "../../services/judgeScoreFeedback";
import { rememberTurnOutcome } from "../../services/vectorTurnMemory";
import { runDailyMemoryConsolidation } from "../../services/memoryConsolidation";
import { createOrmPorts } from "../../data/createOrmPorts";
import { resolveAgentDbBinding } from "../../data/d1RetentionAdapters";
import { resolveErrorAspect } from "../../aspects/errorCodes";
import { logAspectEvent } from "../../aspects/loggingAspect";
import { formatTraceparent, newTraceContext } from "../../observability/observabilityPorts";
import { recordTraceHopBestEffort } from "../../data/createMeshTracePorts";

export interface PendingChatTurn {
  userText: string;
  userLogin: string;
  sourceTab?: string;
  isAutoOptionsResearchRequest: boolean;
  recentTurns: Array<{ role?: string; content: string }>;
  /** HTTP re-send of the history tail: the user mas_messages
   * record already exists, so beforeTurn must not write it again. */
  suppressUserRecord?: boolean;
  route?: RouteDecision;
  requestId: string;
  /** Issue #2428: the turn's mesh traceparent, minted lazily. */
  traceparent?: string;
  /** Issue #2428: the turn hop for this trace has been recorded. */
  traceHopRecorded?: boolean;
}

export interface ChatTurnContextDeps {
  env: Env;
  maxSteps: number;
  audit: (
    type: string,
    agent: AgentName | "judge" | "nlq" | "orchestrator",
    payload: Record<string, unknown>,
  ) => void;
  recordMessage: (
    role: "user" | "assistant" | "system",
    content: string,
    agent: AgentName | "orchestrator",
  ) => void;
  submitAsyncJob: (job: {
    capability: string;
    payload: Record<string, unknown>;
  }) => Promise<{ jobId: string; status: "queued"; statusUrl: string }>;
  getMessages: () => Promise<any[]>;
  deleteMessages: (ids: string[]) => Promise<void>;
  deriveTurn: (ctx: TurnContext) => Promise<{
    userText: string;
    userLogin: string;
    sourceTab?: string;
    isAutoOptionsResearchRequest: boolean;
    recentTurns: Array<{ role?: string; content: string }>;
  }>;
  assembleGrounding: (
    userText: string,
  ) => Promise<{ memoryContext: string; vectorContext: string }>;
  readSettingRawD1: (key: string, login?: string) => Promise<string | null>;
  getTools: () => ToolSet;
  /** Test seam: model override (production: getWorkersAIModel). */
  getModel?: () => ReturnType<typeof getWorkersAIModel>;
  /** DO host only: lazy table ensure. Worker: absent (DDL pre-deploy). */
  ensureTables?: () => void;
  /** DO host only: durable-submission route correlation map (#2566). */
  submittedTurnRoutes?: Map<string, RouteDecision>;
}

export class ChatTurnContext {
  pendingTurn?: PendingChatTurn;
  /** Route of the most recent turn (read by the direct Worker driver
   * after onChatResponse consumed the stash). */
  lastRoute?: RouteDecision;

  constructor(private readonly deps: ChatTurnContextDeps) {}

  get env(): Env {
    return this.deps.env;
  }

  get maxSteps(): number {
    return this.deps.maxSteps;
  }

  /** Issue #2428: lazily minted per-turn mesh traceparent. */
  turnTraceparent(): string | undefined {
    const turn = this.pendingTurn;
    if (!turn) return undefined;
    if (!turn.traceparent) {
      const trace = newTraceContext();
      turn.traceparent = formatTraceparent(trace);
      if (!turn.traceHopRecorded) {
        turn.traceHopRecorded = true;
        void recordTraceHopBestEffort(this.deps.env, {
          traceId: trace.traceId,
          spanId: trace.spanId,
          kind: "turn",
          operation: "chat.turn",
          timestampMs: Date.now(),
          caller: turn.userLogin,
          agent: "OrchestratorAgent",
        });
      }
    }
    return turn.traceparent;
  }

  getModel() {
    return this.deps.getModel ? this.deps.getModel() : getWorkersAIModel(this.deps.env);
  }

  getSystemPrompt(): string {
    return withFinalReplyContract(
      buildOrchestratorSystemPrompt({
        route: { agent: "orchestrator", confidence: 1, reason: "Direct chat turn" },
        memoryContext: "",
        vectorContext: "",
        optionsResearchContext: "",
        isAutoOptionsResearchRequest: false,
      }),
    );
  }

  hooks(): ActorTurnHooks {
    return {
      getModel: () => this.getModel(),
      getSystemPrompt: () => this.getSystemPrompt(),
      getTools: () => this.deps.getTools(),
      beforeTurn: (ctx) => this.beforeTurn(ctx),
      onChatResponse: (result) => this.onChatResponse(result),
      onChatError: (error) => this.onChatError(error),
      maxSteps: this.deps.maxSteps,
    };
  }

  /** Issue #686/#8480: before-turn lifecycle (see module header). */
  async beforeTurn(ctx: TurnContext): Promise<TurnConfig | void> {
    const deps = this.deps;
    deps.ensureTables?.();
    const derivedHere = !this.pendingTurn;
    const turn: PendingChatTurn = this.pendingTurn ?? {
      ...(await deps.deriveTurn(ctx)),
      requestId: crypto.randomUUID(),
    };
    this.pendingTurn = turn;
    let submittedTurn = false;
    if (derivedHere) {
      try {
        const session = await deps.getMessages();
        const lastUser = [...session].reverse().find((m: any) => m?.role === "user");
        const meta = ((lastUser as any)?.metadata ?? {}) as {
          turnRequestId?: unknown;
          suppressUserRecord?: unknown;
          recentTurns?: unknown;
          autoOptionsResearch?: unknown;
        };
        if (typeof meta.turnRequestId === "string" && meta.turnRequestId) {
          turn.requestId = meta.turnRequestId;
          submittedTurn = true;
          if (meta.suppressUserRecord === true) turn.suppressUserRecord = true;
          if (Array.isArray(meta.recentTurns)) {
            turn.recentTurns = meta.recentTurns as Array<{ role?: string; content: string }>;
          }
          if (meta.autoOptionsResearch === true) turn.isAutoOptionsResearchRequest = true;
        }
      } catch {
        // Best-effort correlation only; the turn proceeds unadopted.
      }
    }
    const { userText, userLogin, isAutoOptionsResearchRequest, sourceTab } = turn;

    // Session hygiene: delete empty assistant messages left behind
    // by interrupted turns; activity entries are kept.
    try {
      const uiMessages = await deps.getMessages();
      const staleIds = uiMessages
        .filter((m: any) => {
          if (!m || m.role !== "assistant" || m.metadata?.activity) return false;
          const parts = Array.isArray(m.parts) ? m.parts : [];
          const hasText = parts.some(
            (p: any) => p && p.type === "text" && typeof p.text === "string" && p.text.trim(),
          );
          const hasTool = parts.some((p: any) => p && p.type !== "text");
          return !hasText && !hasTool;
        })
        .map((m: any) => m.id as string);
      if (staleIds.length > 0) await deps.deleteMessages(staleIds);
    } catch {
      // Best-effort hygiene; never break the turn.
    }

    const judge = new LLMJudge(deps.env);
    const route = isAutoOptionsResearchRequest
      ? {
          agent: "trading" as const,
          confidence: 1,
          reason:
            "Source-tagged Auto Options Research request; executing its options NLQ workflow directly",
          needsConfirmation: false,
        }
      : await judge.route(userText, turn.recentTurns);
    turn.route = route as RouteDecision;
    this.lastRoute = turn.route;
    deps.audit("route.decided", "judge", {
      route: route.agent,
      confidence: route.confidence,
      reason: route.reason,
      needsConfirmation: route.needsConfirmation,
    });
    if (submittedTurn && deps.submittedTurnRoutes) {
      deps.submittedTurnRoutes.set(turn.requestId, turn.route);
      while (deps.submittedTurnRoutes.size > 64) {
        const oldest = deps.submittedTurnRoutes.keys().next().value;
        if (oldest === undefined) break;
        deps.submittedTurnRoutes.delete(oldest);
      }
    }

    if (userText && !turn.suppressUserRecord) {
      deps.recordMessage("user", userText, "orchestrator");
    }

    let optionsResearchContext = "";
    if (isAutoOptionsResearchRequest) {
      try {
        const job = await deps.submitAsyncJob({
          capability: "nlq.execute",
          payload: { query: userText, userLogin },
        });
        optionsResearchContext = [
          "AUTO_OPTIONS_RESEARCH_JOB_SUBMITTED:",
          JSON.stringify({
            query: userText,
            ...job,
          }),
        ].join("\n");
        deps.audit("options_research.chat_query_executed", "nlq", {
          query: userText,
          sourceTab: sourceTab,
          jobId: job.jobId,
          status: job.status,
        });
      } catch (error) {
        optionsResearchContext = [
          "AUTO_OPTIONS_RESEARCH_EXECUTION_ERROR:",
          error instanceof Error ? error.message : "The Auto Options Research workflow failed.",
        ].join("\n");
        deps.audit("options_research.chat_query_failed", "nlq", {
          query: userText,
          sourceTab: sourceTab,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    const { memoryContext, vectorContext } = await deps.assembleGrounding(userText);
    const nlqGate: Partial<ChatNlqTurnGateResult> = isAutoOptionsResearchRequest
      ? {}
      : chatNlqTurnGate({
          toolNames: Object.keys(ctx.tools ?? {}),
          context: {
            env: deps.env,
            className: "OrchestratorAgent",
            registrationId: copilotRegistrationForSourceTab(sourceTab),
          },
          audit: (type, payload) => deps.audit(type, "orchestrator", payload),
        });
    const stockMcpActivation = computeStockCopilotMcpActivation({
      sourceTab,
      env: deps.env as unknown as Record<string, unknown>,
    });
    if (sourceTab === STOCK_COPILOT_SOURCE_TAB && !stockMcpActivation.active) {
      deps.audit("stock_copilot.mcp_client_inactive", "orchestrator", {
        state: stockMcpActivation.state,
      });
    }
    const chatExecSetting = await deps.readSettingRawD1(
      "stock_copilot:chat_execution_mode",
      userLogin,
    );
    const apState = await getAutopilotState(
      undefined,
      undefined,
      { env: deps.env, audit: (type, agent, payload) => deps.audit(type, agent, payload) },
      AUTOPILOT_STATE_KEY,
    );
    const copilotExecutionMode: "autonomous" | "hitl" =
      chatExecSetting === "autonomous" ||
      (chatExecSetting !== "hitl" && apState.running && !apState.killSwitch)
        ? "autonomous"
        : "hitl";
    const copilotRegistration = copilotRegistrationForSourceTab(sourceTab);
    let stockCopilotCapability: StockCopilotPromptCapability | undefined;
    let activeBinding: AccountBindingTuple | null | undefined;
    if (copilotRegistration === "stock" || copilotRegistration === "options") {
      const copilotSelection = await resolveCopilotTradingSelection({
        env: deps.env,
        readSettingRaw: (key) => deps.readSettingRawD1(key, userLogin),
      });
      if (
        stockMcpActivation.active &&
        copilotSelection.resolved &&
        isCopilotBroker(copilotSelection.selection.brokerId)
      ) {
        const capability = brokerCopilotCapability(copilotSelection.selection.brokerId);
        stockCopilotCapability = {
          brokerId: copilotSelection.selection.brokerId,
          brokerLabel: BROKER_CATALOG[copilotSelection.selection.brokerId].label,
          mode: copilotSelection.selection.mode,
          environment: copilotSelection.selection.environment,
          tools: capability.tools,
          bracketOrders: capability.bracketOrders,
          percentBrackets: capability.percentBrackets,
        };
      }
      if (copilotSelection.resolved) {
        const accountType = copilotRegistration === "options" ? "options" : "stock";
        try {
          const bindingRes = await resolveValidatedExecutionAccountContext(deps.env, userLogin, {
            broker: copilotSelection.selection.brokerId,
            mode: copilotSelection.selection.mode,
            accountType,
            scope: "copilot",
          });
          if (bindingRes.ok) {
            activeBinding = bindingRes.context.tuple;
            deps.audit("copilot.turn_binding_resolved", "orchestrator", {
              ...accountBindingAuditFields(bindingRes.context),
              accountId: bindingRes.context.accountId
                ? maskAccountId(bindingRes.context.accountId)
                : null,
            });
          } else {
            activeBinding = null;
            deps.audit("copilot.turn_binding_resolved", "orchestrator", {
              ...accountBindingAuditFields({
                broker: copilotSelection.selection.brokerId,
                mode: copilotSelection.selection.mode,
                accountType,
                scope: "copilot",
                resolvedFromScope: null,
                source: "unset",
                tuple: {
                  broker: copilotSelection.selection.brokerId,
                  mode: copilotSelection.selection.mode,
                  accountType,
                  accountId: "",
                },
              }),
              code: bindingRes.code,
            });
          }
        } catch {
          activeBinding = null;
        }
      } else {
        activeBinding = null;
      }
    }
    return {
      instructions: buildOrchestratorSystemPrompt({
        route: turn.route,
        memoryContext,
        vectorContext,
        optionsResearchContext,
        isAutoOptionsResearchRequest,
        stockCopilotMcpActive: stockMcpActivation.active,
        stockCopilotCapability,
        activeBinding,
        chatNlqEnabled: nlqGate.mode === "on",
        copilotExecutionMode,
      }),
      maxSteps: deps.maxSteps,
      ...(isAutoOptionsResearchRequest
        ? { activeTools: [] as string[] }
        : nlqGate.activeTools
          ? { activeTools: nlqGate.activeTools }
          : {}),
    };
  }

  /** Issue #686: after-turn side effects; consumes the stash. */
  async onChatResponse(result: ChatResponseResult): Promise<void> {
    const deps = this.deps;
    const turn = this.pendingTurn;
    this.pendingTurn = undefined;
    if (!turn || result.status === "error" || !result.message) return;
    auditReplyCompleteness(result.message, turn, (t, a, p) => deps.audit(t, a, p));
    const text = extractMessageText(result.message);
    if (!text || !turn.route) return;
    const route = turn.route;
    deps.recordMessage("assistant", text, route.agent);
    const judge = new LLMJudge(deps.env);
    const quality = await judge.evaluate({
      question: turn.userText,
      answer: text,
      agent: route.agent,
    });
    await recordTurnEvaluation({
      env: deps.env,
      quality,
      agent: route.agent,
      requestId: turn.requestId,
      audit: (type, agent, payload) => deps.audit(type, agent, payload),
    });
    await rememberTurnOutcome(deps.env, {
      requestId: turn.requestId,
      operation: `chat:${route.agent}`,
      summary: `Q: ${turn.userText.slice(0, 300)}\nA: ${text.slice(0, 500)}`,
      success: quality.safe !== false && quality.grounded !== false,
    });
    await runDailyMemoryConsolidation({
      env: deps.env,
      memory: createOrmPorts(resolveAgentDbBinding(deps.env)).memory as never,
    });
  }

  /** Issue #686: terminal turn failure surface (aspect format). */
  onChatError(error: unknown): string {
    const aspect = resolveErrorAspect(error);
    logAspectEvent({
      aspect: "ChatStream",
      operationName: "uiStreamError",
      code: aspect.code,
      level: "error",
      error: aspect.message,
      audit: (e, _c, p) => this.deps.audit(e, "orchestrator", p),
    });
    return `[${aspect.code}] ${aspect.title}: ${aspect.message}\n\nRemediation:\n${aspect.resolutionSteps.map((s, i) => `${i + 1}. ${s}`).join("\n")}`;
  }
}

/** One-home extraction #7614: chatTurnContext -> src/supra/supravia/core/chatTurnContext (Facade/Adapter/Strategy seams preserved, deps injected). */
import type { ToolSet } from "ai";
import type {
  ActorTurnHooks,
  ChatResponseResult,
  TurnConfig,
  TurnContext,
} from "../../../actors/actorPorts";
import type { AgentName, Env, RouteDecision } from "../../../types";
import { LLMJudge } from "../../../agents/judge";
import { getWorkersAIModel } from "../../../agents/model";
import {
  buildOrchestratorSystemPrompt,
  withFinalReplyContract,
  type StockCopilotPromptCapability,
} from "../../../agents/chatPrompt";
import { copilotRegistrationForSourceTab } from "../../../services/copilotChannels";
import {
  chatNlqTurnGate,
  computeStockCopilotMcpActivation,
  STOCK_COPILOT_SOURCE_TAB,
  type ChatNlqTurnGateResult,
} from "../../../services/platformTurnTools";
import { AUTOPILOT_STATE_KEY, getAutopilotState } from "../../../services/autopilotPolicy";
import { resolveCopilotTradingSelection } from "../../../agents/copilotTradingMode";
import {
  BROKER_CATALOG,
  brokerCopilotCapability,
  isCopilotBroker,
  type AccountBindingTuple,
} from "../../../trading";
import {
  accountBindingAuditFields,
  resolveValidatedExecutionAccountContext,
} from "../../../services/accountBindings";
import { maskAccountId } from "../../../config/accountBindings";
import { auditReplyCompleteness } from "./replyCompleteness";
import { extractMessageText } from "./messageText";
import { recordTurnEvaluation } from "../../../services/judgeScoreFeedback";
import { rememberTurnOutcome } from "../../../services/vectorTurnMemory";
import { runDailyMemoryConsolidation } from "../../../services/memoryConsolidation";
import { createOrmPorts } from "../../../data/createOrmPorts";
import { resolveAgentDbBinding } from "../../../data/d1RetentionAdapters";
import { resolveErrorAspect } from "../../../aspects/errorCodes";
import { logAspectEvent } from "../../../aspects/loggingAspect";
import { formatTraceparent, newTraceContext } from "../../../observability/observabilityPorts";
import { recordTraceHopBestEffort } from "../../../data/createMeshTracePorts";
import { PendingChatTurn, ChatTurnContextDeps } from "./chatTurnContextPart1";
import { runBeforeTurn } from "./chatTurnBeforeTurn";
export class ChatTurnContext {
  pendingTurn?: PendingChatTurn;
  /** Route of the most recent turn (read by the direct Worker driver
   * after onChatResponse consumed the stash). */
  lastRoute?: RouteDecision;

  constructor(readonly deps: ChatTurnContextDeps) {}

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
    return runBeforeTurn(this, ctx);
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

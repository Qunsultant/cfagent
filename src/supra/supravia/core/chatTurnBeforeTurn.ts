/** One-home extraction #7614: before-turn pipeline extracted from ChatTurnContext (Strategy: host state injected, class stays Facade). */
import type { ToolSet } from "ai";
import type {
  ActorTurnHooks,
  ChatResponseResult,
  TurnConfig,
  TurnContext,
} from "../../../actors/actorPorts";
import type { AgentName, Env } from "../../../types";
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
import type { PendingChatTurn, ChatTurnContextDeps } from "./chatTurnContextPart1";
import type { RouteDecision } from "../../../types";
export interface ChatTurnHost {
  deps: ChatTurnContextDeps;
  pendingTurn?: PendingChatTurn;
  lastRoute?: RouteDecision;
}

export async function runBeforeTurn(host: ChatTurnHost, ctx: TurnContext): Promise<TurnConfig | void> {
  const deps = host.deps;
  deps.ensureTables?.();
  const derivedHere = !host.pendingTurn;
  const turn: PendingChatTurn = host.pendingTurn ?? {
    ...(await deps.deriveTurn(ctx)),
    requestId: crypto.randomUUID(),
  };
  host.pendingTurn = turn;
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
  host.lastRoute = turn.route;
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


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

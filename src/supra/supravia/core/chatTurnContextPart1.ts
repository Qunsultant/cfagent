/** One-home extraction #7614: chatTurnContext -> src/supra/supravia/core/chatTurnContext (Facade/Adapter/Strategy seams preserved, deps injected). */
import type { ToolSet } from "ai";
import type { TurnContext } from "../../../actors/actorPorts";
import type { AgentName, Env, RouteDecision } from "../../../types";
import { getWorkersAIModel } from "../../../agents/model";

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

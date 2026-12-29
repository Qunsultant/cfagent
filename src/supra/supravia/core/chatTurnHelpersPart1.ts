/** One-home extraction #7614: chatTurnHelpers -> src/supra/supravia/core/chatTurnHelpers (Facade/Adapter/Strategy seams preserved, deps injected). */
import { resolveAgentDbBinding } from "../../../data/d1RetentionAdapters";
import type { ToolSet } from "ai";
import type { DatabaseORM } from "../../../orm";
import type { AgentName, AsyncJobRecord, AsyncJobSubmission, Env } from "../../../types";
import type {
  AgentScheduleActionRequest,
  AgentScheduleActionResult,
} from "../../../services/agentScheduleCapability";
import { createOrmPorts } from "../../../data/createOrmPorts";
import { VectorMemory, vectorMemoryForEnv } from "../../../memory/vector-memory";
import { createObservabilitySink } from "../../../observability/createObservabilityPorts";
import { createStructuredLogger } from "../../../observability/structuredLogger";
import { McpSystemFacade } from "../../../patterns/facade";
import { createAgentMcpTools } from "../../../agents/mcpAdapter";
import { createPlatformCatalogTurnTools } from "../../../services/platformTurnTools";
import type { IMcpToolCommand } from "../../../patterns/interfaces";
import { extractMessageText } from "./messageText";
import type { UniversalEnvContext } from "../../../config/environment";
import type { ExecutionContext } from "@supra/sec/doors/executionContext";

/** Issue #3515 S3 — module logger on the S2 structured-logging seam. */
export const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "agents/orchestrator/chatTurnHelpers",
});

/**
 * Ports the chat-turn helper functions receive from the class. The
 * Think lifecycle itself (beforeTurn/onChatResponse/onChatError and
 * the pending-turn state) stays in OrchestratorAgent; these helpers
 * are the pure-ish computations those hooks compose.
 */
export interface ChatTurnHelpersDeps {
  env: Env;
  getOrm: () => DatabaseORM;
  /**
   * #1686: optional DO blob handle for full capture, supplied by the
   * orchestrator. Unset → today's outcome-only contract for tool screens.
   */
  storage?: import("../../../trading").NasdaqUniverseRouteBundleInput["storage"];
  sessionKey: () => string;
  /**
   * #2341 (Agent Mesh S5): resolver for the current turn's acting
   * login (the orchestrator's turn stash). Optional: contexts built
   * outside a turn supply none, and identity-gated turn tools (the
   * mesh doors) then fail closed. Read lazily at tool-execution
   * time — the stash is filled by the turn drivers/beforeTurn,
   * which may run after the tool set is built.
   */
  turnUserLogin?: () => string | undefined;
  /** Direct Think schedule tools use the same governed capability as A2A/NLQ. */
  agentScheduleExecute?: (
    request: AgentScheduleActionRequest,
  ) => Promise<AgentScheduleActionResult>;
  /**
   * #3922: optional per-login settings reader (the hosting
   * instance's mas_settings read), forwarded into the turn's
   * tool context — the generated screener door's ND gate resolves its
   * stored layer through it. Unset → the gate stays env-only.
   */
  readSettingRaw?: (key: string) => string | null;
  /**
   * #2428 (Agent Mesh S17): resolver for the current turn's mesh
   * traceparent (the orchestrator's turn stash, minted lazily on
   * first read so every tool built for the turn shares ONE trace).
   * Optional under the same discipline as turnUserLogin: contexts
   * built outside a turn supply none, and trace recording for the
   * call is then skipped — never fabricated.
   */
  turnTraceparent?: () => string | undefined;
  audit: (
    type: string,
    agent: AgentName | "judge" | "nlq" | "orchestrator",
    payload: Record<string, unknown>,
  ) => void;
  submitAsyncJob: (
    job: AsyncJobSubmission,
  ) => Promise<{ jobId: string; status: "queued"; statusUrl: string }>;
  getAsyncJob: (jobId: string) => Promise<AsyncJobRecord | undefined>;
  listAsyncJobs: (limit?: number) => Promise<AsyncJobRecord[]>;
  getMessages: () => Promise<any[]>;
  /** Platform MCP tool estate, supplied by the composition root
   * (the commands module reaches back into orchestrator doors). */
  platformMcpTools: readonly IMcpToolCommand[];
}

/**
 * The per-turn McpToolContext construction the AIChatAgent-era
 * runAgenticChatTurn performed inline (Facade + async-job ports +
 * audit), now shared by getTools for every Think-driven turn.
 */
export function createTurnTools(
  // #6983: the composed pair leads every handler signature. This
  // function reads no mode values and no identity, so the pair is
  // unused here.
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ChatTurnHelpersDeps,
  requestId: string,
): ToolSet {
  void execution;
  void universal;
  const orm = deps.getOrm();
  const sessionId = deps.sessionKey();
  const facade = new McpSystemFacade(deps.env, orm, sessionId);
  const sharedToolOptions = {
    env: deps.env,
    orm,
    sessionId,
    storage: deps.storage,
    requestId,
    // #3922: the settings reader carrier (see the context field).
    ...(deps.readSettingRaw ? { readSettingRaw: deps.readSettingRaw } : {}),
    // #2341 (Agent Mesh S5): the acting-identity carrier the mesh
    // door commands resolve through (see McpToolContext.actingLogin).
    actingLogin: deps.turnUserLogin,
    ...(deps.agentScheduleExecute ? { agentScheduleExecute: deps.agentScheduleExecute } : {}),
    // #2428 (Agent Mesh S17): the trace carrier the door/job
    // paths resolve through (see McpToolContext.traceparent).
    traceparent: deps.turnTraceparent,
    permissionDecisionSink: createObservabilitySink(deps.env),
    submitJob: (job: AsyncJobSubmission) => deps.submitAsyncJob(job),
    getJob: (jobId: string) => deps.getAsyncJob(jobId),
    listJobs: async () => (await deps.listAsyncJobs()).map(({ result: _result, ...job }) => job),
    audit: (type: string, agent: any, payload: Record<string, unknown>) =>
      deps.audit(type, agent, payload),
  };
  const nativeTools = createAgentMcpTools({
    ...sharedToolOptions,
    facade,
    principal: { kind: "agent-turn", login: null },
  });
  const catalogTools = createPlatformCatalogTurnTools(sharedToolOptions, deps.platformMcpTools);
  return {
    ...catalogTools,
    ...nativeTools,
  };
}

export const STOCK_COPILOT_INTENT_RE =
  /\b(draft a limit (?:buy|sell)|limit (?:buy|sell) order|market (?:buy|sell) order|preview (?:buy|sell)|buy \d+\s+[a-z]{1,5}\b|sell \d+\s+[a-z]{1,5}\b|buy [a-z]{1,5} at (?:market|limit)|sell [a-z]{1,5} at (?:market|limit)|take-profit.*stop-loss|bracket exits?|alp_ord_|approve (?:[a-z]+\s+)?trade draft|stock copilot|enable autopilot|disable autopilot|autopilot status|autopilot limits|kill[- ]switch)\b/i;

export const OPTIONS_INTENT_EXCLUSION_RE =
  /\b(options?|calls?|puts?|iron condor|straddle|strangle|credit spread|debit spread|dte|greeks)\b/i;

export function isStockCopilotIntent(text: string): boolean {
  if (!text || OPTIONS_INTENT_EXCLUSION_RE.test(text)) return false;
  return STOCK_COPILOT_INTENT_RE.test(text);
}

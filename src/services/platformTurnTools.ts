/**
 * Issue #6771 (Epic #6765, Slice 4 — FS-7 Agentic capabilities):
 * Pure service-layer chat-turn catalog tools and turn gates, superseding
 * `src/agents/orchestrator/meshMcpClient.ts` (`this.mcp` DO SQLite
 * `cf_agents_mcp_servers` + in-instance `/mcp` loopback).
 *
 * Preserves 100% of the chat turn's `tool_openaimp_<name>` catalog tool
 * surface, per-call `actingLogin` fail-closed guard (`MESH_MCP_IDENTITY_REQUIRED`),
 * `traceparent` forwarding, `CHAT_NLQ_MODE` turn gate (`chatNlqTurnGate`),
 * and Stock Copilot activation (`computeStockCopilotMcpActivation`) — with
 * zero Durable Object MCP state or endpoints.
 */
import { tool, type ToolSet } from "ai";
import {
  chatNlqConfigErrorEvent,
  resolveChatNlqTurnMode,
  type ChatNlqMode,
  type ChatNlqScopedModes,
} from "../config/chatNlqModes";
import type { CopilotRegistrationId } from "../services/copilotChannels";
import {
  resolveAgentCapabilityManifest,
  type CapabilityState,
} from "../actors/capabilityManifest";
import {
  PlatformCommandRegistry,
  executePlatformCommand,
} from "./platformCommandRegistry";
import type { McpToolContext } from "../patterns/interfaces";
import { BusinessError } from "../outcomes/outcomeAspects";
import {
  SUPRAFLO_DOOR_OPERATIONS,
  executeSupraFloOperation,
} from "@supra/flo/doors";

export const OPENAIMP_MCP_TOOL_PREFIX = "tool_openaimp_";
export const OPENAIMP_NLQ_TOOL_KEY = `${OPENAIMP_MCP_TOOL_PREFIX}execute_nlq`;
export const MESH_MCP_IDENTITY_REQUIRED = "MESH_MCP_IDENTITY_REQUIRED";
export const STOCK_COPILOT_SOURCE_TAB = "Stock Copilot";

export interface ChatNlqTurnGateResult {
  activeTools?: string[];
  mode: ChatNlqMode;
}

export function chatNlqTurnGate(deps: {
  toolNames: readonly string[];
  context: {
    env?: unknown;
    scopedChatNlqModes?: ChatNlqScopedModes;
    className?: string;
    registrationId?: CopilotRegistrationId;
    readSettingRaw?: (key: string) => string | null;
  };
  audit: (type: string, payload: Record<string, unknown>) => void;
}): ChatNlqTurnGateResult {
  const resolved = resolveChatNlqTurnMode(deps.context);
  if (resolved.invalid) {
    deps.audit(chatNlqConfigErrorEvent(), {
      switch: "CHAT_NLQ_MODE",
      level: resolved.source,
      raw: resolved.raw ?? null,
      resolvedMode: resolved.mode,
    });
  }
  if (resolved.mode === "on") return { mode: resolved.mode };
  if (!deps.toolNames.includes(OPENAIMP_NLQ_TOOL_KEY)) return { mode: resolved.mode };
  return {
    activeTools: deps.toolNames.filter((name) => name !== OPENAIMP_NLQ_TOOL_KEY),
    mode: resolved.mode,
  };
}

export interface StockCopilotMcpActivation {
  active: boolean;
  state: CapabilityState;
}

export function computeStockCopilotMcpActivation(deps: {
  sourceTab?: string;
  env?: Record<string, unknown> | null;
}): StockCopilotMcpActivation {
  const manifest = resolveAgentCapabilityManifest("OrchestratorAgent", {
    env: deps.env ?? undefined,
  });
  const state = manifest.capabilities.mcpClient.state;
  return {
    active: deps.sourceTab === STOCK_COPILOT_SOURCE_TAB && state === "enabled",
    state,
  };
}

/**
 * Builds the `tool_openaimp_<name>` ToolSet for in-process
 * chat-turn execution, without `this.mcp`
 * (`cf_agents_mcp_servers` SQLite table) or `/mcp` HTTP
 * loopback: remaining platform commands from
 * `PlatformCommandRegistry`, plus the generated SupraFlo JOB
 * tools (`tool_openaimp_mcp_flo_<operation>`, #7793) executed
 * directly from the SupraFlo door registry — never through
 * the command registry or the SupraFlo MCP job wrapper.
 */
export function createPlatformCatalogTurnTools(
  baseContext: Omit<McpToolContext, "facade" | "executionId" | "principal">,
): ToolSet {
  const tools: ToolSet = {};
  for (const command of PlatformCommandRegistry.getAllTools()) {
    const key = `${OPENAIMP_MCP_TOOL_PREFIX}${command.name}`;
    tools[key] = tool({
      description: command.description,
      inputSchema: command.zodSchema,
      execute: async (input: Record<string, unknown>) => {
        const login = baseContext.actingLogin?.()?.trim() || undefined;
        if (!login) {
          throw new Error(
            `${MESH_MCP_IDENTITY_REQUIRED}: turn tool '${command.name}' requires an active turn identity.`,
          );
        }
        return executePlatformCommand(command.name, input, {
          env: baseContext.env,
          orm: baseContext.orm,
          sessionId: baseContext.sessionId,
          principal: { kind: "session", login },
          actingLogin: () => login,
          traceparent: baseContext.traceparent,
          storage: baseContext.storage,
          permissionDecisionSink: baseContext.permissionDecisionSink,
          submitJob: baseContext.submitJob,
          getJob: baseContext.getJob,
          listJobs: baseContext.listJobs,
          audit: baseContext.audit,
        });
      },
    });
  }
  for (const op of SUPRAFLO_DOOR_OPERATIONS) {
    const key = `${OPENAIMP_MCP_TOOL_PREFIX}${op.mcpName}`;
    tools[key] = tool({
      description: op.description,
      inputSchema: op.inputSchema as never,
      execute: async (input: Record<string, unknown>) => {
        const login = baseContext.actingLogin?.()?.trim() || undefined;
        if (!login) {
          throw new BusinessError(
            `${MESH_MCP_IDENTITY_REQUIRED}: turn tool '${op.mcpName}' requires an active turn identity.`,
          );
        }
        return executeSupraFloOperation(op, input ?? {}, {
          env: baseContext.env,
          actingLogin: login,
          sessionId: baseContext.sessionId,
          audit: baseContext.audit,
          getJob: baseContext.getJob,
          listJobs: baseContext.listJobs,
          storage: baseContext.storage as { sql?: unknown } | undefined,
          traceparent: baseContext.traceparent?.(),
          scopedJobListModes: baseContext.scopedJobListModes,
        });
      },
    });
  }
  return tools;
}

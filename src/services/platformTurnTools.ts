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
import { resolveAgentCapabilityManifest, type CapabilityState } from "../actors/capabilityManifest";
import { executeMcpToolCommand } from "./mcpToolDispatch";
import { McpSystemFacade } from "../patterns/facade";
import type { IMcpToolCommand, McpToolContext } from "../patterns/interfaces";
import {
  STOCK_COPILOT_OPERATIONS,
  executeStockCopilotTool,
} from "../supra/suprares/doors/stockCopilotMcpTools";
import { SUPRAFLO_OPERATIONS, executeSupraFloTool } from "@supra/flo/operations";
import {
  SCREENER_OPERATIONS,
  executeScreenerInput,
  mcpInputToScreenerInput,
} from "../supra/suprares/core/screenerOperations";
import {
  authorizeMcpToolCall,
  createProductionMcpPermissionPort,
  declareToolScope,
  resolveToolScope,
} from "@supra/sec/authz/mcpPermissionPorts";
import { createObservabilitySink } from "../supra/supraobs/ports/createObservabilityPorts";
import { BusinessError } from "../outcomes/outcomeAspects";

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
 * Builds the `tool_openaimp_<name>` ToolSet for in-process chat-turn
 * execution, without `this.mcp` (`cf_agents_mcp_servers` SQLite
 * table) or `/mcp` HTTP loopback: platform commands from
 * the explicit PLATFORM_MCP_TOOLS estate (passed in by the
 * composition root), plus the direct SupraRes Stock Copilot
 * doors (#8129 6d-1) declared from their operations registry — the
 * Stock turn keeps tool_openaimp_stock_copilot_* (#3721) with the
 * same identity guard, SupraSec scope gate and synchronous
 * execution the retired command classes had.
 */
export function createPlatformCatalogTurnTools(
  baseContext: Omit<McpToolContext, "facade" | "executionId" | "principal">,
  platformTools: readonly IMcpToolCommand[],
): ToolSet {
  const tools: ToolSet = {};
  for (const command of platformTools) {
    const key = `${OPENAIMP_MCP_TOOL_PREFIX}${command.name}`;
    tools[key] = tool({
      description: command.description,
      inputSchema: command.zodSchema,
      execute: async (input: Record<string, unknown>) => {
        const login = baseContext.actingLogin?.()?.trim() || undefined;
        if (!login) {
          throw new BusinessError("FAILURE_MCP_PERMISSION_DENIED", {
            detail: `${MESH_MCP_IDENTITY_REQUIRED}: turn tool '${command.name}' requires an active turn identity.`,
            toolName: command.name,
          });
        }
        return executeMcpToolCommand(command, input, {
          ...baseContext,
          facade: new McpSystemFacade(baseContext.env, baseContext.orm, baseContext.sessionId),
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
  for (const op of STOCK_COPILOT_OPERATIONS) {
    const key = `${OPENAIMP_MCP_TOOL_PREFIX}${op.name}`;
    tools[key] = tool({
      description: op.description,
      inputSchema: op.inputSchema,
      execute: async (input: Record<string, unknown>) => {
        const login = baseContext.actingLogin?.()?.trim() || undefined;
        if (!login) {
          throw new BusinessError("FAILURE_MCP_PERMISSION_DENIED", {
            detail: `${MESH_MCP_IDENTITY_REQUIRED}: turn tool '${op.name}' requires an active turn identity.`,
            toolName: op.name,
          });
        }
        await authorizeMcpToolCall(
          baseContext.permissionPort ?? createProductionMcpPermissionPort(),
          { kind: "session", login },
          op.name,
          {
            sessionId: baseContext.sessionId,
            audit: baseContext.audit,
            decisionSink:
              baseContext.permissionDecisionSink ?? createObservabilitySink(baseContext.env),
          },
        );
        return executeStockCopilotTool(op.name, input, {
          ...baseContext,
          principal: { kind: "session", login },
          actingLogin: () => login,
        } as unknown as McpToolContext);
      },
    });
  }
  // Generated SupraFlo JOB operations (#7793): the chat prompt
  // steers at tool_openaimp_mcp_flo_* — the turn carries them,
  // dispatched directly to the JOB handler (identity guard +
  // declared scope gate), never the command registry or the
  // SupraFlo MCP job wrapper.
  for (const op of SUPRAFLO_OPERATIONS) {
    const key = `${OPENAIMP_MCP_TOOL_PREFIX}${op.mcpName}`;
    tools[key] = tool({
      description: op.description,
      inputSchema: op.inputSchema as never,
      execute: async (input: Record<string, unknown>) => {
        const login = baseContext.actingLogin?.()?.trim() || undefined;
        if (!login) {
          throw new BusinessError("FAILURE_MCP_PERMISSION_DENIED", {
            detail: `${MESH_MCP_IDENTITY_REQUIRED}: turn tool '${op.mcpName}' requires an active turn identity.`,
            toolName: op.mcpName,
          });
        }
        await authorizeMcpToolCall(
          baseContext.permissionPort ?? createProductionMcpPermissionPort(),
          { kind: "session", login },
          op.mcpName,
          {
            sessionId: baseContext.sessionId,
            audit: baseContext.audit,
            decisionSink:
              baseContext.permissionDecisionSink ?? createObservabilitySink(baseContext.env),
          },
        );
        return executeSupraFloTool(op.mcpName, input ?? {}, {
          ...baseContext,
          principal: { kind: "session", login },
          actingLogin: () => login,
        } as unknown as McpToolContext);
      },
    });
  }
  // Generated SupraRes screener doors (#7949): the chat prompt
  // steers at tool_openaimp_mcp_screener_* — the turn must carry
  // them, dispatched to the generated door exactly like the MCP
  // server does (identity guard + declared scope + PDP in door).
  for (const op of SCREENER_OPERATIONS) {
    if (!resolveToolScope(op.mcpTool)) declareToolScope(op.mcpTool, op.access.scope);
    const key = `${OPENAIMP_MCP_TOOL_PREFIX}${op.mcpTool}`;
    tools[key] = tool({
      description: op.summary,
      inputSchema: (op.mcpInputSchema ??
        op.requestBody ??
        op.requestQuery ??
        op.requestParams) as never,
      execute: async (input: Record<string, unknown>) => {
        const login = baseContext.actingLogin?.()?.trim() || undefined;
        if (!login) {
          throw new BusinessError("FAILURE_MCP_PERMISSION_DENIED", {
            detail: `${MESH_MCP_IDENTITY_REQUIRED}: turn tool '${op.mcpTool}' requires an active turn identity.`,
            toolName: op.mcpTool,
          });
        }
        await authorizeMcpToolCall(
          baseContext.permissionPort ?? createProductionMcpPermissionPort(),
          { kind: "session", login },
          op.mcpTool,
          {
            sessionId: baseContext.sessionId,
            audit: baseContext.audit,
            decisionSink:
              baseContext.permissionDecisionSink ?? createObservabilitySink(baseContext.env),
          },
        );
        const res = await executeScreenerInput(
          op.id,
          mcpInputToScreenerInput(op.id, input ?? {}),
          baseContext.env as never,
          undefined,
          { userLogin: login, principalKind: "session" },
        );
        const text = await res.text();
        let body: unknown = text;
        try {
          body = JSON.parse(text);
        } catch {
          // Binary downloads surface status only.
        }
        if (res.status >= 400) {
          const message =
            body && typeof body === "object" && "error" in body
              ? String((body as { error: unknown }).error)
              : `${op.mcpTool} failed with HTTP ${res.status}`;
          const code =
            body && typeof body === "object" && "code" in body
              ? String((body as { code: unknown }).code)
              : undefined;
          throw new BusinessError("FAILURE_ASYNC_JOB_FAILED", {
            detail: code ? `${code}: ${message}` : message,
            toolName: op.mcpTool,
          });
        }
        return op.binary
          ? {
              httpStatus: res.status,
              contentType: res.headers.get("content-type"),
            }
          : body;
      },
    });
  }
  return tools;
}

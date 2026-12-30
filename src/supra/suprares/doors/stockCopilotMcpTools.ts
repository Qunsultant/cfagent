/**
 * Issue #8129 (6d-1 of #7466, Thin Orchestrator) — SupraRes
 * capability MCP doors for the Stock Copilot tools. Mars
 * 2026-12-21: no platform commands, no registry besides SupraReg.
 * These tools are NOT platform commands: no command-registry
 * registration (#7793 shrink-only pin). One operations registry
 * below generates every surface, the SupraRes Options Copilot
 * pattern (#8127):
 *  - /mcp/v2: registerStockCopilotMcpTools (direct
 *    server.registerTool per operation on the one MCP server),
 *    metadata spread into V2_MCP_TOOL_METADATA;
 *  - openaimp catalog/chat discovery: MCP_TOOLS in
 *    mcps/openaimp/index derives definitions from this registry
 *    and executeMCPTool dispatches here directly;
 *  - chat turn tools: createPlatformCatalogTurnTools
 *    (services/platformTurnTools) declares tool_openaimp_<name>
 *    from this registry, so the Stock turn keeps its five tools
 *    (#3721 declaration/steering legs);
 *  - scopes mcp:read (status/introspect/learnings/evaluate) and
 *    mcp:write (control), static declarations in SupraSec
 *    mcpPermissionPorts, unchanged; synchronous execution
 *    (SYNCHRONOUS_MCP_TOOLS, #3624) — never queued.
 *
 * Identity: the acting login comes ONLY from the call context
 * (actingLogin carrier on the chat/catalog path, verified caller
 * on /mcp/v2), never from tool arguments. Door auth
 * (requireActingLogin via @supra/via/door-identity), HITL
 * proposal-filing gate, audit payloads, tool names, descriptions
 * and schemas are unchanged from the retired command classes;
 * the door places no orders (evaluate is read-only, control is
 * loop config/pause/kill-switch; execution stays behind the
 * SupraExe boundary).
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { z } from "zod";
import type { Env } from "../../../types";
import type { McpToolContext } from "../../../patterns/interfaces";
import { resolveAgentDbBinding } from "../../../data/d1RetentionAdapters";
import { MeshDoorError } from "@supra/via/door-identity";
import { readActingLoginSetting, writeActingLoginSetting } from "@supra/set";
import { recordTraceHopBestEffort } from "../../../data/createMeshTracePorts";
import { childContextOfTraceparent } from "../../../observability/meshTrace";
import { createStructuredLogger } from "../../../observability/structuredLogger";
import { createObservabilitySink } from "../../../observability/createObservabilityPorts";
import {
  authorizeMcpToolCall,
  createProductionMcpPermissionPort,
} from "@supra/sec/authz/mcpPermissionPorts";
import {
  StockCopilotControlInputSchema,
  StockCopilotEvaluateInputSchema,
  StockCopilotIntrospectInputSchema,
  StockCopilotLearningsInputSchema,
  StockCopilotStatusInputSchema,
} from "../core/stockCopilotSchemas";
import {
  controlStockCopilotViaGateway,
  evaluateStockCopilotViaGateway,
  fileStockCopilotProposalViaGateway,
  getLearningsViaGateway,
  getStockCopilotStatusViaGateway,
  introspectStockCopilotViaGateway,
  type StockCopilotControlInput,
  type StockCopilotDoorDeps,
} from "./stockCopilotDoor";

const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "supra/suprares/doors/stockCopilotMcpTools",
});

/**
 * Issue #2428 (Agent Mesh S17): record this door call's hop on the
 * turn's mesh trace, exactly as the retired command classes did —
 * the hop records the ATTEMPT; no traceparent carrier, no hop.
 */
async function recordDoorHop(context: McpToolContext, toolName: string): Promise<void> {
  const child = childContextOfTraceparent(context.traceparent?.());
  if (!child) return;
  await recordTraceHopBestEffort(context.env, {
    traceId: child.traceId,
    spanId: child.spanId,
    parentSpanId: child.parentSpanId,
    kind: "door",
    operation: toolName,
    timestampMs: Date.now(),
    caller: context.actingLogin?.() ?? undefined,
    agent: "SupraResStockDoor",
  });
}

/**
 * Door dependencies from the MCP call context (moved verbatim from
 * meshDoorCommands.meshStockCopilotDoorContextFromMcp, #8129 6d-1):
 * D1 AGENT_DB binding required, fail closed; settings are the
 * SupraSet D1 per-login settings only (#7893).
 */
export function stockCopilotDoorContextFromMcp(context: McpToolContext): StockCopilotDoorDeps {
  if (!resolveAgentDbBinding(context.env)) {
    throw new MeshDoorError(
      "door_unavailable",
      "Stock Copilot door requires the D1 AGENT_DB binding (#7530).",
    );
  }
  return {
    env: context.env,
    readSettingRaw: (key: string) =>
      readActingLoginSetting(context.env as never, async () => context.actingLogin?.(), key),
    writeSetting: async (key: string, value: string) => {
      try {
        await writeActingLoginSetting(
          context.env as never,
          async () => context.actingLogin?.(),
          key,
          value,
        );
      } catch (e) {
        structuredLog.error("stock_copilot.setting_write_failed", {
          message: "Failed to write setting via MCP door",
          key,
          error: e instanceof Error ? e.message : String(e),
        });
        throw e;
      }
    },
    audit: (type, agent, payload) => {
      try {
        context.audit(type, agent, payload);
      } catch {}
    },
  };
}

/** One registry entry per SupraRes Stock Copilot MCP operation. */
export interface StockCopilotOperation {
  name:
    | "stock_copilot_status"
    | "stock_copilot_control"
    | "stock_copilot_learnings"
    | "stock_copilot_evaluate"
    | "stock_copilot_introspect";
  description: string;
  scope: "mcp:read" | "mcp:write";
  executionMode: "sync";
  inputSchema: z.ZodType<Record<string, unknown>>;
  execute: (input: unknown, context: McpToolContext) => Promise<unknown>;
}

export const STOCK_COPILOT_OPERATIONS: readonly StockCopilotOperation[] = [
  {
    name: "stock_copilot_status",
    // Issue #4164: this payload also answers "how many strategies do
    // you know" (`strategies`) and "which broker in which mode"
    // (`activeBroker`, `activeMode`).
    description:
      'Inspect the real-time status of the autonomous Stock Copilot trading loop. This is the authoritative source for: the strategies the loop runs (`strategies` — the answer to "how many / which strategies do you know"), the active broker and mode (`activeBroker`, `activeMode` — the answer to "which broker in which mode"), the current and enabled sessions, open positions with bracket exit targets (take-profit, stop-loss), recently closed trades, and recent cycle activity/refusal telemetry.',
    scope: "mcp:read",
    executionMode: "sync",
    inputSchema: StockCopilotStatusInputSchema as unknown as z.ZodType<Record<string, unknown>>,
    execute: async (_input, context) => {
      const actingLogin = context.actingLogin?.();
      await recordDoorHop(context, "stock_copilot_status");
      const result = await getStockCopilotStatusViaGateway(
        undefined,
        undefined,
        stockCopilotDoorContextFromMcp(context),
        actingLogin,
      );
      context.audit("stock_copilot_status", "mcp", {
        actingLogin: actingLogin ?? null,
        status: result.status,
        activeBroker: result.activeBroker,
        activeMode: result.activeMode,
        openCount: result.openPositions.length,
      });
      return result;
    },
  },
  {
    name: "stock_copilot_control",
    description:
      "Pause or resume the autonomous Stock Copilot trading loop, enable/disable 24/7 Autopilot and emergency kill-switch, configure Autopilot risk limits, switch interactive Chat Copilot execution mode ('hitl' vs 'autonomous'), set cycle cadence/interval, update enabled trading sessions, configure watch universe, switch loop execution mode (deterministic vs agentic), or toggle RSI mode (governed vs self).",
    scope: "mcp:write",
    executionMode: "sync",
    inputSchema: StockCopilotControlInputSchema as unknown as z.ZodType<Record<string, unknown>>,
    execute: async (input, context) => {
      const parsed = StockCopilotControlInputSchema.parse(input ?? {}) as StockCopilotControlInput;
      const actingLogin = context.actingLogin?.();
      await recordDoorHop(context, "stock_copilot_control");
      const result = await controlStockCopilotViaGateway(
        undefined,
        undefined,
        stockCopilotDoorContextFromMcp(context),
        actingLogin,
        parsed,
      );
      context.audit("stock_copilot_control", "mcp", {
        actingLogin: actingLogin ?? null,
        paused: result.paused,
        enabledSessions: result.enabledSessions,
        executionMode: result.executionMode,
      });
      return result;
    },
  },
  {
    name: "stock_copilot_learnings",
    description:
      "Retrieve distilled learnings, critic verdicts, and self-corrections from recent autonomous Stock Copilot cycles. Explains past adaptation recommendations and trade rejections.",
    scope: "mcp:read",
    executionMode: "sync",
    inputSchema: StockCopilotLearningsInputSchema as unknown as z.ZodType<Record<string, unknown>>,
    execute: async (input, context) => {
      const parsed = StockCopilotLearningsInputSchema.parse(input ?? {});
      const actingLogin = context.actingLogin?.();
      await recordDoorHop(context, "stock_copilot_learnings");
      const result = await getLearningsViaGateway(
        undefined,
        undefined,
        stockCopilotDoorContextFromMcp(context),
        actingLogin,
        parsed.limit,
      );
      context.audit("stock_copilot_learnings", "mcp", {
        actingLogin: actingLogin ?? null,
        count: result.learnings.length,
      });
      return result;
    },
  },
  {
    name: "stock_copilot_evaluate",
    description:
      "Evaluate a single stock symbol against the Copilot's active pattern and quantitative strategies on demand without placing orders or modifying portfolio positions.",
    scope: "mcp:read",
    executionMode: "sync",
    inputSchema: StockCopilotEvaluateInputSchema as unknown as z.ZodType<Record<string, unknown>>,
    execute: async (input, context) => {
      const parsed = StockCopilotEvaluateInputSchema.parse(input ?? {});
      const actingLogin = context.actingLogin?.();
      await recordDoorHop(context, "stock_copilot_evaluate");
      const result = await evaluateStockCopilotViaGateway(
        undefined,
        undefined,
        stockCopilotDoorContextFromMcp(context),
        actingLogin,
        parsed.symbol,
        parsed.strategies,
      );
      context.audit("stock_copilot_evaluate", "mcp", {
        actingLogin: actingLogin ?? null,
        symbol: result.symbol,
        barsCount: result.barsCount,
      });
      return result;
    },
  },
  {
    name: "stock_copilot_introspect",
    description:
      "Perform runtime tool-driven reflection and self-explanation of the Stock Copilot: inspects active tools mapped across the 5-stage execution pipeline (Feed, Enrich, Analyze, Generate, Deliver), live configuration state from DO SQLite (cadence, sessions, broker/mode, universe, pause), and distilled learnings from recent cycle executions.",
    scope: "mcp:read",
    executionMode: "sync",
    inputSchema: StockCopilotIntrospectInputSchema as unknown as z.ZodType<Record<string, unknown>>,
    execute: async (input, context) => {
      const parsed = StockCopilotIntrospectInputSchema.parse(input ?? {});
      const actingLogin = context.actingLogin?.();
      await recordDoorHop(context, "stock_copilot_introspect");
      const doorContext = stockCopilotDoorContextFromMcp(context);
      const result = await introspectStockCopilotViaGateway(
        undefined,
        undefined,
        doorContext,
        actingLogin,
      );
      context.audit("stock_copilot_introspect", "mcp", {
        actingLogin: actingLogin ?? null,
        broker: result.configuration.broker,
        mode: result.configuration.mode,
        stagesCount: result.pipeline.length,
      });
      if (!parsed.fileProposalGapId) return result;
      const filed = await fileStockCopilotProposalViaGateway(
        undefined,
        undefined,
        doorContext,
        actingLogin,
        {
          gapId: parsed.fileProposalGapId,
          approve: parsed.approveProposalFiling === true,
        },
        result.reflection.capabilityProposals,
      );
      return { ...result, filedProposal: filed };
    },
  },
];

/** Catalogue metadata derived from the operations registry. */
export const STOCK_COPILOT_MCP_TOOL_METADATA = STOCK_COPILOT_OPERATIONS.map((op) => ({
  name: op.name,
  scope: op.scope,
  executionMode: op.executionMode,
  description: op.description,
}));

export function isStockCopilotTool(name: string): boolean {
  return STOCK_COPILOT_OPERATIONS.some((op) => op.name === name);
}

/**
 * Direct dispatch for the openaimp catalog/chat path
 * (executeMCPTool) and the chat turn tools: caller -> SupraRes
 * door -> executor. Scope authorization is the caller's gate
 * (authorizeMcpToolCall with the static SupraSec declaration),
 * exactly as for catalog tools. Unknown names fail closed.
 */
export async function executeStockCopilotTool(
  name: string,
  input: unknown,
  context: McpToolContext,
): Promise<unknown> {
  const op = STOCK_COPILOT_OPERATIONS.find((o) => o.name === name);
  if (!op) return { error: `unknown Stock Copilot tool: ${name}` };
  return op.execute(input, context);
}

/**
 * Register the Stock Copilot tools directly on the one MCP server
 * (server.registerTool per operation). Identity is the verified
 * caller only; the same SupraSec scope gate as the catalog/chat
 * path — the direct door never bypasses authorization.
 * Synchronous execution is preserved (#3624): the call runs inline,
 * never queued as an async job.
 */
export function registerStockCopilotMcpTools(
  server: McpServer,
  env: Env,
  caller: { userLogin: string; principalKind?: string },
): void {
  for (const op of STOCK_COPILOT_OPERATIONS) {
    server.registerTool(
      op.name,
      { description: op.description, inputSchema: op.inputSchema },
      async (args: unknown) => {
        await authorizeMcpToolCall(
          createProductionMcpPermissionPort(),
          {
            kind: caller.principalKind === "session" ? ("session" as const) : ("api-key" as const),
            login: caller.userLogin,
          },
          op.name,
          {
            sessionId: caller.userLogin,
            audit: () => {},
            decisionSink: createObservabilitySink(env),
          },
        );
        const context = {
          env,
          sessionId: caller.userLogin,
          actingLogin: () => caller.userLogin,
          audit: () => {},
        } as unknown as McpToolContext;
        const result = await op.execute(args ?? {}, context);
        return {
          content: [{ type: "text" as const, text: JSON.stringify(result) }],
        };
      },
    );
  }
}

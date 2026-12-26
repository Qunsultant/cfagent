/**
 * Issue #8127 (6b of #7466, Thin Orchestrator) — SupraRes capability
 * MCP doors for the Options Copilot tools. Mars 2026-12-21: no
 * platform commands, no registry besides SupraReg. These tools are
 * NOT platform commands: no command-registry registration (#7793
 * shrink-only pin). One operations registry below generates every
 * surface, the SupraSoc BizCopilot / SupraRes screener pattern:
 *  - /mcp/v2: registerOptionsCopilotMcpTools registers the
 *    declarations below through the SupraVia framework door
 *    wrapper (#8167, registerMcpOperations — direct server.registerTool
 *    on the one MCP server, gate/audit/trace owned once there),
 *    metadata derived from the same declarations into
 *    V2_MCP_TOOL_METADATA;
 *  - openaimp catalog/chat discovery: MCP_TOOLS in
 *    mcps/openaimp/index derives definitions from this registry and
 *    executeMCPTool dispatches here directly;
 *  - scope mcp:write (static declaration in SupraSec
 *    mcpPermissionPorts, unchanged) and queued execution (not in
 *    SYNCHRONOUS_MCP_TOOLS, unchanged): chat queues through the
 *    adapter by tool name, /mcp/v2 queues through SupraFlo exactly
 *    as the legacy bridge did.
 *
 * Identity: the acting login comes ONLY from the call context
 * (actingLogin carrier on the chat/catalog path, verified caller on
 * /mcp/v2), never from tool arguments. Door auth (requireActingLogin),
 * HITL, audit payloads, tool names and schemas are unchanged from the
 * retired command classes; research only, no live-order path.
 */
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { Env } from "../../../types";
import type { McpToolContext } from "../../../patterns/interfaces";
import { UNIVERSES, type UniverseId } from "../../../trading";
import { OPTIONS_STRATEGY_BROKER_IDS } from "../../suprareg/catalogue/brokers";
import {
  OPTIONS_PIPELINE_STAGES,
  type OptionsPipelineStage,
} from "../../supraflo/core/stageRuntimeIds";
import {
  meshOptionsStrategyDoorContextFromMcp,
  runOptionsStrategyScreenViaDoor,
  type MeshOptionsStrategyDoorInput,
} from "./optionsStrategyDoor";
import {
  controlOptionsStageViaDoor,
  meshOptionsStageControlDoorContextFromMcp,
  type OptionsStageControlDoorInput,
} from "./optionsStageControlDoor";
import { recordTraceHopBestEffort } from "../../../data/createMeshTracePorts";
import { childContextOfTraceparent } from "../../../observability/meshTrace";
import { resolveIaaaTenant } from "@supra/sec";
import {
  defineOperation,
  operationMcpToolMetadata,
  registerMcpOperations,
  type AnyOperationDeclaration,
} from "@supra/via/gateway";
import { newAsyncJobId } from "../../../services/executionTreeIds";
import { submitSupraFloMcpJob } from "../../supraflo/doors/supraFloJobs";

/**
 * Issue #2428 (Agent Mesh S17): record this door call's hop on the
 * turn's mesh trace, exactly as the retired command classes did —
 * the hop records the ATTEMPT; no traceparent carrier, no hop.
 */
async function recordDoorHop(
  context: McpToolContext,
  toolName: string,
  targetClass: string,
): Promise<void> {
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
    agent: targetClass,
  });
}

// Issue #8016: derived from the one catalogue universe definition
// (via the trading registry table); TECH is a sector, not a universe.
const SCREEN_UNIVERSE_IDS = Object.keys(UNIVERSES) as UniverseId[];

export const RunOptionsStrategyScreenInputSchema = z.object({
  universe: z
    .enum(SCREEN_UNIVERSE_IDS.filter((u) => u !== "ALL") as [UniverseId, ...UniverseId[]])
    .optional()
    .describe("The universe to screen (default NASDAQ100)"),
  strategyType: z.string().min(1).optional().describe("Strategy catalog id, label, or alias"),
  maxLoss: z.number().positive().optional().describe("Max loss cap per spread in dollars"),
  minProfit: z
    .number()
    .nonnegative()
    .optional()
    .describe("Minimum max-profit floor per spread in dollars"),
  minRewardRisk: z.number().nonnegative().optional().describe("Reward/risk scoring floor"),
  thesis: z
    .enum(["bullish", "bearish", "range_bound", "large_move"])
    .optional()
    .describe("Scan thesis (default: the strategy's catalog thesis)"),
  riskProfile: z
    .enum(["conservative", "balanced", "aggressive"])
    .optional()
    .describe("Ranking posture (default balanced)"),
  broker: z
    .enum([...OPTIONS_STRATEGY_BROKER_IDS] as [
      (typeof OPTIONS_STRATEGY_BROKER_IDS)[number],
      ...(typeof OPTIONS_STRATEGY_BROKER_IDS)[number][],
    ])
    .optional()
    .describe("Run against this broker's option chains"),
  mode: z.enum(["paper", "live"]).optional().describe("Execution mode for this run"),
  accountId: z.string().min(1).optional().describe("Broker account to scope the run to"),
  minDte: z.number().int().positive().optional().describe("Minimum days to expiration"),
  maxDte: z.number().int().positive().optional().describe("Maximum days to expiration"),
  minProbabilityOfProfit: z
    .number()
    .min(0)
    .max(1)
    .optional()
    .describe("Probability-of-profit floor, 0–1"),
  requireFresh: z.boolean().optional().describe("Require fresh quotes only"),
});

export const OptionsCopilotStageControlInputSchema = z.object({
  runId: z.string().min(1).describe("The options or strategy run id to control"),
  stage: z
    .enum([...OPTIONS_PIPELINE_STAGES] as [OptionsPipelineStage, ...OptionsPipelineStage[]])
    .describe("One of the 8 addressable options/strategy stages"),
  operation: z.enum(["run", "rerun", "stop", "resume", "cancel"]).describe("The stage operation"),
});

/**
 * The two Options Copilot door declarations (#8167): declared once
 * here, consumed by the SupraVia framework wrapper (gate/audit/
 * trace/queue), by the catalogue/chat dispatch below, and by the
 * SupraReg catalogue projection. Auth mcp:write, HITL none, and
 * queued (supraflo) execution are copied verbatim from the
 * pre-migration registry — generation never widens them. The
 * recorded API path/method match the existing catalogue entry
 * (grandfathered, recorded as-is); no HTTP route is mounted by
 * this slice, so API+MCP schema sharing applies when a route
 * lands, from these same input schemas.
 */
/** Heterogeneous door list; each declaration is fully typed at its defineOperation call. */
export const OPTIONS_COPILOT_DOORS: readonly AnyOperationDeclaration[] = [
  defineOperation({
    capability: "suprares",
    slug: "res",
    operation: "run_options_strategy_screen",
    apiName: "run_options_strategy_screen",
    mcpName: "run_options_strategy_screen",
    method: "post",
    path: "/api/v2/res/options-copilot/run_options_strategy_screen",
    description:
      'Screen options strategies over a named universe (NASDAQ100, SP100, SP500, RUSSELL2000, ETF, LEV_ETF) by structured constraints through the mesh options-strategy door: the strategy type is validated against the engine\'s strategy catalog (an id, label, or alias — e.g. "put_credit_spread" or "Bull Put Credit Spread"), the universe resolves to its symbol batch, and the existing options evaluation engine ranks candidate spreads under the stated caps (maxLoss, minProfit, minRewardRisk, DTE window). Returns the engine\'s ranked candidates with the constraint echo; an empty result is an honest no-qualifying-spreads payload, not an error. Research only — places no orders. Requires the chat turn\'s acting identity.',
    schema: { input: { tool: RunOptionsStrategyScreenInputSchema } },
    source: "suprares/doors/optionsCopilotMcpTools.ts:OPTIONS_COPILOT_DOORS",
    permission: { scope: "mcp:write", mode: "session", hitl: "none" },
    execution: "supraflo",
    audit: { event: "run_options_strategy_screen" },
    service: {
      name: "suprares.run_options_strategy_screen",
      execute: async (parsed, context) => {
        const input = parsed as MeshOptionsStrategyDoorInput;
        const actingLogin = context.actingLogin?.();
        await recordDoorHop(context, "run_options_strategy_screen", "SupraResOptionsDoor");
        const result = await runOptionsStrategyScreenViaDoor(
          undefined,
          undefined,
          meshOptionsStrategyDoorContextFromMcp(context),
          actingLogin,
          input,
        );
        context.audit("run_options_strategy_screen", "mcp", {
          actingLogin: actingLogin ?? null,
          universe: result.universe,
          status: result.status,
          count: result.count,
          strategyTypes: result.constraints.strategyTypes,
          broker: typeof input.broker === "string" ? input.broker : "tenant",
          mode: input.mode ?? "resolved",
          accountId: input.accountId ?? null,
        });
        return result;
      },
    },
  }),
  defineOperation({
    capability: "suprares",
    slug: "res",
    operation: "options_copilot_stage_control",
    apiName: "options_copilot_stage_control",
    mcpName: "options_copilot_stage_control",
    method: "post",
    path: "/api/v2/res/options-copilot/options_copilot_stage_control",
    description:
      "Drive one stage of one options or strategy screen run from the Options Copilot turn: run, re-run, stop, resume, or cancel a stage by (runId, stageId) on the 8-stage options/strategy vocabulary (plan, chainFetch, enrich, screen, risk, persistCanonicalResults, shapeReport, deliver). The strategy vocabulary (#4272) is the same 8 stages by design — the strategy pipeline is the eight-stage options pipeline over strategy ports — so a strategy run (engine job strategy-screen:<runId>) supports the same per-stage operations as an options run (engine job options-screen:<runId>), with the same gates. The run must have been dispatched from the copilot turn through the engine-routed workflow, so its engine record is durable in this host; runs on other hosts, in-memory paid-screen runs, and runs dispatched before #4066 persisted requests refuse by name with the stage + reason, never as an absence. A goal-shape run dispatched through the workflow host (#4859) is controllable per stage over the D1 residency stores; a goal run whose job record is not D1-addressable still refuses by name (#4274). The manual route's shapeReport/deliver cannot be rebuilt in a chat turn and refuse by name. Research only — places no orders. Requires the chat turn's acting identity.",
    schema: { input: { tool: OptionsCopilotStageControlInputSchema } },
    source: "suprares/doors/optionsCopilotMcpTools.ts:OPTIONS_COPILOT_DOORS",
    permission: { scope: "mcp:write", mode: "session", hitl: "none" },
    execution: "supraflo",
    audit: { event: "options_copilot_stage_control" },
    service: {
      name: "suprares.options_copilot_stage_control",
      execute: async (parsed, context) => {
        const input = parsed as OptionsStageControlDoorInput;
        const actingLogin = context.actingLogin?.();
        await recordDoorHop(context, "options_copilot_stage_control", "SupraResStageControlDoor");
        const result = await controlOptionsStageViaDoor(
          undefined,
          undefined,
          meshOptionsStageControlDoorContextFromMcp(context),
          actingLogin,
          input,
        );
        context.audit("options_copilot_stage_control", "mcp", {
          actingLogin: actingLogin ?? null,
          runId: result.runId,
          stage: result.stage,
          operation: result.operation,
          state: result.state,
        });
        return result;
      },
    },
  }),
];

/**
 * Compatibility operations view derived from the declarations —
 * the shape the SupraReg catalogue aggregator and the openaimp
 * catalog/chat dispatch already consume. Derived, never
 * hand-maintained: adding a door above adds it here, to the
 * metadata, and to registration in the same motion.
 */
export interface OptionsCopilotOperation {
  name: "run_options_strategy_screen" | "options_copilot_stage_control";
  description: string;
  scope: "mcp:write";
  executionMode: "supraflo";
  inputSchema: z.ZodType;
  execute: (input: unknown, context: McpToolContext) => Promise<unknown>;
}

export const OPTIONS_COPILOT_OPERATIONS: readonly OptionsCopilotOperation[] =
  OPTIONS_COPILOT_DOORS.map((door) => ({
    name: door.mcpName as OptionsCopilotOperation["name"],
    description: door.description,
    scope: "mcp:write" as const,
    executionMode: "supraflo" as const,
    inputSchema: door.inputSchema as unknown as z.ZodType,
    execute: (input: unknown, context: McpToolContext) =>
      door.handler(door.inputSchema.parse(input ?? {}) as never, context),
  }));

/** Catalogue metadata derived from the declarations (#8167). */
export const OPTIONS_COPILOT_MCP_TOOL_METADATA = operationMcpToolMetadata(OPTIONS_COPILOT_DOORS);

export function isOptionsCopilotTool(name: string): boolean {
  return OPTIONS_COPILOT_DOORS.some((door) => door.mcpName === name);
}

/**
 * Direct dispatch for the openaimp catalog/chat path
 * (executeMCPTool): caller -> SupraRes door -> executor. Scope
 * authorization is the caller's gate (authorizeMcpToolCall with the
 * static mcp:write declaration), exactly as for catalog tools.
 * Unknown names fail closed with a named outcome.
 */
export async function executeOptionsCopilotTool(
  name: string,
  input: unknown,
  context: McpToolContext,
): Promise<unknown> {
  const op = OPTIONS_COPILOT_OPERATIONS.find((o) => o.name === name);
  if (!op) return { error: `unknown Options Copilot tool: ${name}` };
  return op.execute(input, context);
}

/**
 * Register the Options Copilot tools on the one MCP server through
 * the SupraVia framework door wrapper (#8167): SupraSec mcp:write
 * gate, zod parse, OTEL span, audit-once forwarding, and queued
 * SupraFlo execution are owned by registerMcpOperations; this home only
 * injects the SupraFlo queue port. Identity is the verified
 * caller only — the direct door never bypasses SupraSec
 * authorization. Queued execution is preserved: with the D1
 * binding present the call submits a SupraFlo job whose executor
 * dispatches back through executeMCPTool to this door, exactly as
 * the legacy registry bridge queued it.
 */
export function registerOptionsCopilotMcpTools(
  server: McpServer,
  env: Env,
  caller: { userLogin: string; principalKind?: string },
): void {
  registerMcpOperations(server, env, caller, OPTIONS_COPILOT_DOORS, {
    submitQueued: ({ env: jobEnv, ownerLogin, toolName, payload, runner }) =>
      submitSupraFloMcpJob({
        env: jobEnv,
        jobId: newAsyncJobId(),
        ownerLogin,
        tenantId: resolveIaaaTenant(jobEnv) || "global",
        capability: toolName,
        toolName,
        payload,
        traceparent: null,
        runner,
      }),
  });
}

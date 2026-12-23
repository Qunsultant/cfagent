/**
 * Issue #8129 (6d-1 of #7466) — field-level zod schemas for the
 * Stock Copilot door operations, in the SupraRes capability core:
 * one schema generating the MCP surface now
 * (doors/stockCopilotMcpTools.ts, direct registerTool) and the API
 * surface next slice (6d-3 API generation; the REST handler already
 * validates its evaluate symbol through this schema). Extracted
 * verbatim from the retired command classes in
 * src/mcps/openaimp/meshDoorCommands.ts — names, descriptions and
 * field shapes unchanged, no widening.
 *
 * Scopes (SupraSec mcpPermissionPorts, unchanged):
 *   stock_copilot_status     mcp:read
 *   stock_copilot_control    mcp:write
 *   stock_copilot_learnings  mcp:read
 *   stock_copilot_evaluate   mcp:read
 *   stock_copilot_introspect mcp:read (proposal filing inside it is
 *                            HITL-gated: approveProposalFiling=true
 *                            required, refusal code
 *                            proposal_approval_required)
 * Out of 6d-1: stock_copilot_remediate_gaps (platform remediation,
 * not Stock — Qunsultant/cfagent#8300 under SupraVia #7677),
 * stock_copilot_stage_control / stock_copilot_job_control
 * (separate command homes, later slice).
 */
import { z } from "zod";
import { COPILOT_SESSIONS } from "../../../services/stockCopilotSessions";

export const StockCopilotStatusInputSchema = z.object({});

export const StockCopilotControlInputSchema = z.object({
  paused: z.boolean().optional().describe("Pause or resume the loop"),
  pauseUntil: z.string().optional().describe("Pause trading until specific time (e.g. '9:30 AM')"),
  autopilotRunning: z.boolean().optional().describe("Enable or disable the autonomous Autopilot envelope"),
  copilotExecutionMode: z.enum(["hitl", "autonomous"]).optional().describe("Interactive chat execution mode ('hitl' or 'autonomous')"),
  killSwitch: z.boolean().optional().describe("Engage or clear the emergency Autopilot kill-switch"),
  killSwitchReason: z.string().optional().describe("Reason for engaging the emergency kill-switch"),
  autopilotLimits: z
    .object({
      maxPositionPct: z.number().positive().max(100).optional(),
      minCashReservePct: z.number().min(0).max(100).optional(),
      maxOrdersPerDay: z.number().int().positive().optional(),
      drawdownAlertPct: z.number().positive().max(100).optional(),
      universeAllowlist: z.array(z.string()).optional(),
    })
    .optional()
    .describe("Optional Autopilot risk policy limit overrides"),
  cadence: z.string().optional().describe("Cycle interval cadence (e.g. 'every 1 hour', 'every 30 minutes')"),
  sessions: z.array(z.enum(COPILOT_SESSIONS as unknown as [string, ...string[]])).optional().describe("Enabled session IDs"),
  universe: z.union([z.string(), z.array(z.string())]).optional().describe("Universe preset or ticker array"),
  strategies: z.union([z.string(), z.array(z.string())]).optional().describe("Strategy array or 'all'"),
  executionMode: z.enum(["deterministic", "agentic"]).optional().describe("Execution mode"),
  rsiMode: z.enum(["governed", "self"]).optional().describe("RSI mode ('governed' or 'self')"),
});

export const StockCopilotLearningsInputSchema = z.object({
  limit: z.number().int().positive().max(100).optional().describe("Maximum learning records to return"),
});

export const StockCopilotEvaluateInputSchema = z.object({
  symbol: z.string().min(1).describe("Stock ticker symbol"),
  strategies: z.array(z.string()).optional().describe("Optional strategy IDs"),
});

export const StockCopilotIntrospectInputSchema = z.object({
  fileProposalGapId: z.string().optional().describe("Optional: the gapId of a governed proposal to FILE as a GitHub issue after the introspection. Requires approveProposalFiling=true (#5057)."),
  approveProposalFiling: z.boolean().optional().describe("Optional: explicit human approval for filing fileProposalGapId. Filing refuses without it — the agent proposes, the human disposes."),
});

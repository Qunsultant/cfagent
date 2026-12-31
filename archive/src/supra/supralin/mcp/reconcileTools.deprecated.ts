// superseded-by: src/supra/supralin/mcp/reconcileTools.ts (#8070 archive absorption, Joint-Successors #8763)
/**
 * #7790 (Thin Orchestrator slice 4, #7456) — SupraLin MCP tools.
 * Same zod schemas and same in-process services as the v2 Hono
 * API — one schema, two surfaces. All writes platform-admin only.
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { DetailedBusinessError } from "../../../outcomes/outcomeAspects";
import type { V2CallerState } from "@supra/sec/gateway/callerMiddleware";
import type { Env } from "../../../types";
import {
  SupraLinAuditEventWriteSchema,
  SupraLinEmptyInputSchema,
  SupraLinShardReconcileWriteSchema,
  SupraLinUsageReconcileWriteSchema,
} from "../config/reconcileSchemas";
import {
  SUPRALIN_GATEWAY_OPERATIONS,
  supraLinGatewayCatalogue,
} from "../gateway/operations";
import { recordSupraLinAudit } from "../gateway/auditGateway";
import { runShardJobReconcile } from "../core/shardJobReconcile";
import { reconcileUsageEventsFromD1Source } from "../core/usageEventsFromD1";

// Dynamic import: authMiddleware's graph reaches the job pipeline
// config — a static import would cycle at load time (SupraSec precedent).
async function isV2PlatformAdmin(
  env: Env,
  internalUserId: string | undefined,
): Promise<boolean> {
  const mod = await import("@supra/sec/gateway/callerMiddleware");
  return mod.isV2PlatformAdmin(env, internalUserId);
}

function jsonToolResult(payload: unknown) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(payload) }],
  };
}

const FORBIDDEN = {
  ok: false as const,
  code: "forbidden",
  error: "This operation requires platform-admin membership.",
};

export function registerSupraLinMcpTools(
  server: McpServer,
  env: Env,
  caller: V2CallerState,
): void {
  const handlers: Record<string, (args: any) => Promise<any>> = {
    lin_gateway_catalogue: async () =>
      jsonToolResult({ ok: true, ...supraLinGatewayCatalogue() }),
    lin_record_audit_event: async (args) => {
      if (!(await isV2PlatformAdmin(env, caller.session?.internalUserId))) {
        return jsonToolResult(FORBIDDEN);
      }
      const record = await recordSupraLinAudit(
        env,
        {
          sessionId: caller.session?.internalUserId ?? "mcp:v2",
          principalId: caller.session?.internalUserId ?? null,
        },
        args.type,
        args.agent,
        args.payload,
        args.envelope,
      );
      return jsonToolResult(record);
    },

    lin_reconcile_usage_events: async (args) => {
      if (!(await isV2PlatformAdmin(env, caller.session?.internalUserId))) {
        return jsonToolResult(FORBIDDEN);
      }
      return jsonToolResult(
        await reconcileUsageEventsFromD1Source(env, { limit: args.limit }),
      );
    },

    lin_reconcile_shard_jobs: async (args) => {
      if (!(await isV2PlatformAdmin(env, caller.session?.internalUserId))) {
        return jsonToolResult(FORBIDDEN);
      }
      const report = await runShardJobReconcile(
        undefined,
        undefined,
        { env, listRailsJobs: async () => args.railsJobs },
        args.tenantId,
        Date.now(),
      );
      return jsonToolResult(report);
    },
  };
  // #7829: registration generated from the operations table —
  // name, description and inputSchema derive from the one gateway
  // definition; handlers above are the direct capability functions.
  for (const op of SUPRALIN_GATEWAY_OPERATIONS) {
    const handler = handlers[op.name];
    if (!handler) throw new DetailedBusinessError("FAILURE_UNEXPECTED_ERROR", `GATEWAY_HANDLER_MISSING: ${op.name}`);
    server.registerTool(
      op.name,
      { description: op.description, inputSchema: op.inputSchema },
      handler,
    );
  }
}

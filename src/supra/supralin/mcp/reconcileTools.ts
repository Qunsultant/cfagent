/**
 * #7790 (Thin Orchestrator slice 4, #7456) — SupraLin MCP tools.
 * Same zod schemas and same in-process services as the v2 Hono
 * API — one schema, two surfaces. All writes platform-admin only.
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { V2CallerState } from "@supra/sec/doors/callerMiddleware";
import type { Env } from "../../../types";
import {
  SupraLinAuditEventWriteSchema,
  SupraLinEmptyInputSchema,
  SupraLinShardReconcileWriteSchema,
  SupraLinUsageReconcileWriteSchema,
} from "../config/reconcileSchemas";
import { supraLinDoorCatalogue } from "../doors/operations";
import { recordSupraLinAudit } from "../doors/auditDoor";
import { runShardJobReconcile } from "../core/shardJobReconcile";
import { reconcileUsageEventsFromD1Source } from "../core/usageEventsFromD1";

// Dynamic import: authMiddleware's graph reaches the job pipeline
// config — a static import would cycle at load time (SupraSec precedent).
async function isV2PlatformAdmin(
  env: Env,
  internalUserId: string | undefined,
): Promise<boolean> {
  const mod = await import("@supra/sec/doors/callerMiddleware");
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
  server.registerTool(
    "lin_door_catalogue",
    {
      description: "SupraLin door catalogue (reconciles + audit estate, API + MCP surfaces).",
      inputSchema: SupraLinEmptyInputSchema,
    },
    async () => jsonToolResult({ ok: true, ...supraLinDoorCatalogue() }),
  );

  server.registerTool(
    "lin_record_audit_event",
    {
      description: "Record one audit event in D1 mas_events through the SupraLin audit door (platform-admin only; fail-closed when AGENT_DB is unbound).",
      inputSchema: SupraLinAuditEventWriteSchema,
    },
    async (args) => {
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
  );

  server.registerTool(
    "lin_reconcile_usage_events",
    {
      description: "Reconcile usage events Worker-side over the D1 primary store (platform-admin only; unbound AGENT_DB is a named refusal).",
      inputSchema: SupraLinUsageReconcileWriteSchema,
    },
    async (args) => {
      if (!(await isV2PlatformAdmin(env, caller.session?.internalUserId))) {
        return jsonToolResult(FORBIDDEN);
      }
      return jsonToolResult(
        await reconcileUsageEventsFromD1Source(env, { limit: args.limit }),
      );
    },
  );

  server.registerTool(
    "lin_reconcile_shard_jobs",
    {
      description: "Reconcile terminal rails jobs into the shard-job projection (platform-admin only; fail-closed when AGENT_DB is unbound).",
      inputSchema: SupraLinShardReconcileWriteSchema,
    },
    async (args) => {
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
  );
}

/**
 * #7577/#7780 — SupraSec MCP tools, generated from the one
 * operations registry (doors/operations.ts): CFO-standard tool
 * name (`mcp_sec_<operation>`, identical remainder to the API
 * door name) +
 * one zod input schema per operation, calling the same direct
 * service handler as the REST route — never REST over HTTP, no
 * command/intermediary, no hand-registered mcp_sec_* tool.
 * Writes are platform-admin only.
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { V2CallerState } from "@supra/sec/doors/callerMiddleware";
import type { Env } from "../../../types";
import {
  SUPRASEC_DOOR_OPERATIONS,
  deriveSupraSecMcpToolName,
} from "../doors/operations";

// Dynamic import: callerMiddleware's graph reaches the job pipeline
// config, which imports SupraSet through its barrel — a static
// import would cycle at load time.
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

export function registerSupraSecMcpTools(
  server: McpServer,
  env: Env,
  caller: V2CallerState,
): void {
  for (const op of SUPRASEC_DOOR_OPERATIONS) {
    server.registerTool(
      deriveSupraSecMcpToolName(op.name),
      {
        description: `${op.description}.`,
        inputSchema: op.inputSchema,
      },
      async (args: unknown) => {
        if (
          op.access === "platform-admin" &&
          !(await isV2PlatformAdmin(env, caller.session?.internalUserId))
        ) {
          return jsonToolResult(FORBIDDEN);
        }
        const result = await op.handler(env, args ?? {});
        if (!result.ok) {
          return jsonToolResult({
            ok: false,
            code: result.code,
            error: result.error,
          });
        }
        // Door catalogue historically carries ok:true on MCP.
        const value =
          op.operationId === "suprasec:op:door-catalogue"
            ? { ok: true, ...(result.value as Record<string, unknown>) }
            : result.value;
        return jsonToolResult(value);
      },
    );
  }
}

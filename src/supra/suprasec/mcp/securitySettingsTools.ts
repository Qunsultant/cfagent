/**
 * #7577 (Thin Orchestrator slice 3, #7456) — SupraSec MCP tools.
 * One responsibility: the SupraSec MCP surface (the same zod
 * schemas as the v2 Hono API — one schema, two surfaces).
 *
 * Registered by createV2McpServer (src/mcps/v2/server.ts) onto the
 * request-bound server; the tools call the exact same in-process
 * SupraSec services as the REST routes — never REST over HTTP.
 * All writes are platform-admin only.
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { V2CallerState } from "../../../api/v2/authMiddleware";

// Dynamic import: authMiddleware's graph reaches the job pipeline
// config, which imports SupraSet through its barrel — a static
// import would cycle at load time.
async function isV2PlatformAdmin(
  env: Env,
  internalUserId: string | undefined,
): Promise<boolean> {
  const mod = await import("../../../api/v2/authMiddleware");
  return mod.isV2PlatformAdmin(env, internalUserId);
}
import type { Env } from "../../../types";
import { IdpProfileConfigWriteSchema } from "../config/idpSchemas";
import {
  GovernedHaltWriteSchema,
  SupraSecEmptyInputSchema,
} from "../config/governanceSchemas";
import { supraSecDoorCatalogue } from "../doorCatalogue";
import { resolveSupraSec } from "../service/securitySettingsService";

function jsonToolResult(payload: unknown) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(payload) }],
  };
}

const STORE_UNAVAILABLE = {
  ok: false as const,
  code: "store_unavailable",
  error: "SupraSec D1 store is not bound (AGENT_DB).",
};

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
  server.registerTool(
    "sec_door_catalogue",
    {
      description: "SupraSec door catalogue (security settings estate, API + MCP surfaces).",
      inputSchema: SupraSecEmptyInputSchema,
    },
    async () => jsonToolResult({ ok: true, ...supraSecDoorCatalogue() }),
  );

  server.registerTool(
    "sec_get_idp_profile_config",
    {
      description: "Read the effective IdP profile config (defaults, then D1 overrides).",
      inputSchema: SupraSecEmptyInputSchema,
    },
    async () => {
      const services = resolveSupraSec(env);
      if (!services) return jsonToolResult(STORE_UNAVAILABLE);
      return jsonToolResult(await services.readIdpProfileConfig());
    },
  );

  server.registerTool(
    "sec_write_idp_profile_config",
    {
      description:
        "Write the IdP profile config (platform-admin only; invalid values are refused and nothing is written).",
      inputSchema: IdpProfileConfigWriteSchema,
    },
    async (args) => {
      if (!(await isV2PlatformAdmin(env, caller.session?.internalUserId))) {
        return jsonToolResult(FORBIDDEN);
      }
      const services = resolveSupraSec(env);
      if (!services) return jsonToolResult(STORE_UNAVAILABLE);
      const { config, errors } = await services.writeIdpProfileConfig(args);
      if (errors.length > 0) {
        return jsonToolResult({
          ok: false,
          code: "invalid_idp_profile_config",
          error: errors.join(" "),
        });
      }
      return jsonToolResult(config);
    },
  );

  server.registerTool(
    "sec_get_governed_halt",
    {
      description:
        "Read the governed-halt mirror state for the tenant (fail-closed: an unreadable mirror reads halted).",
      inputSchema: SupraSecEmptyInputSchema,
    },
    async () => {
      const services = resolveSupraSec(env);
      if (!services) return jsonToolResult(STORE_UNAVAILABLE);
      const row = await services.getGovernedHalt();
      const state = row?.state ?? "clear";
      return jsonToolResult({
        ok: true,
        state,
        halted: state === "halted",
        row: row ?? null,
      });
    },
  );

  server.registerTool(
    "sec_write_governed_halt",
    {
      description:
        "Set the governed halt — D1 mirror only, single leg (platform-admin only). This is the ONLY writer of the kill switch.",
      inputSchema: GovernedHaltWriteSchema,
    },
    async (args) => {
      if (!(await isV2PlatformAdmin(env, caller.session?.internalUserId))) {
        return jsonToolResult(FORBIDDEN);
      }
      const services = resolveSupraSec(env);
      if (!services) return jsonToolResult(STORE_UNAVAILABLE);
      const row = await services.setGovernedHalt({
        state: args.state,
        setBy: args.setBy,
        reason: args.reason,
        scope: args.scope,
        scopeId: args.scopeId ?? null,
      });
      return jsonToolResult(row);
    },
  );
}

// superseded-by: src/supra/supraset/mcp/settingsTools.ts (#8070 archive absorption, Joint-Successors #8763)
/**
 * #7577 (Thin Orchestrator slice 3, #7456) — SupraSet MCP tools.
 * One responsibility: the SupraSet MCP surface (the same zod
 * schemas as the v2 Hono API — one schema, two surfaces).
 *
 * Registered by createV2McpServer (src/mcps/v2/server.ts) onto the
 * request-bound server; the tools call the exact same in-process
 * SupraSet services as the REST routes — never REST over HTTP.
 * Ownership mirrors the API: a caller acts only for their own
 * login's per-login settings unless platform admin; global writes
 * are platform-admin only.
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { DetailedBusinessError } from "../../../outcomes/outcomeAspects";
import type { V2CallerState } from "@supra/sec/gateway/callerMiddleware";
import type { Env } from "../../../types";
import {
  ManagedSettingKeyParamsSchema,
  ManagedSettingWriteSchema,
  SupraSetEmptyInputSchema,
} from "../config/settingsSchemas";
import {
  REPORT_CONFIRMATION_TTL_MS_DEFAULT,
  ReportConfirmationTtlSchema,
  ReportConfirmationTtlWriteSchema,
  ReportDispatchHitlSchema,
} from "../config/reportSchemas";
import {
  CopilotSettingParamsSchema,
  StockCopilotSettingWriteSchema,
} from "../config/stockCopilotSchemas";
import { ResearchConfigPatchSchema } from "../config/researchSchemas";
import { SettingsChangeNotificationSchema } from "../config/notificationSchemas";
import {
  SUPRASET_GATEWAY_OPERATIONS,
  supraSetGatewayCatalogue,
} from "../gateway/operations";
import { resolveSupraSet } from "../service/settingsService";

function jsonToolResult(payload: unknown) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(payload) }],
  };
}


// Dynamic import: callerMiddleware's graph reaches the job pipeline
// config, which imports this capability through the @supra/set
// barrel — a static import would cycle at load time.
async function isV2PlatformAdmin(
  env: Env,
  internalUserId: string | undefined,
): Promise<boolean> {
  const mod = await import("@supra/sec/gateway/callerMiddleware");
  return mod.isV2PlatformAdmin(env, internalUserId);
}

const STORE_UNAVAILABLE = {
  ok: false as const,
  code: "store_unavailable",
  error: "SupraSet D1 store is not bound (AGENT_DB).",
};

const FORBIDDEN = {
  ok: false as const,
  code: "forbidden",
  error: "This operation requires platform-admin membership.",
};

async function mayActForLogin(
  env: Env,
  caller: V2CallerState,
  login: string,
): Promise<boolean> {
  if (caller.userLogin === login) return true;
  return isV2PlatformAdmin(env, caller.session?.internalUserId);
}

export function registerSupraSetMcpTools(
  server: McpServer,
  env: Env,
  caller: V2CallerState,
): void {
  const handlers: Record<string, (args: any) => Promise<any>> = {
    set_gateway_catalogue: async () =>
      jsonToolResult({ ok: true, ...supraSetGatewayCatalogue() }),
    set_get_setting: async (args) => {
      const services = resolveSupraSet(env);
      if (!services) return jsonToolResult(STORE_UNAVAILABLE);
      const value = await services.settings.get(args.key);
      return jsonToolResult({ ok: true, key: args.key, value });
    },

    set_write_setting: async (args) => {
      if (!(await isV2PlatformAdmin(env, caller.session?.internalUserId))) {
        return jsonToolResult(FORBIDDEN);
      }
      const services = resolveSupraSet(env);
      if (!services) return jsonToolResult(STORE_UNAVAILABLE);
      if (args.scope === "tenant") {
        return jsonToolResult({
          ok: false,
          code: "settings_scope_unsupported",
          error: "Tenant-scoped settings have no D1 home in this slice.",
        });
      }
      try {
        if (args.scope === "login") {
          if (!args.scopeId) {
            return jsonToolResult({
              ok: false,
              code: "settings_scope_id_required",
              error: "Login-scoped settings require scopeId.",
            });
          }
          await services.writeLoginSetting(args.scopeId, args.key, args.value);
        } else {
          await services.writeManagedSetting(args.key, args.value);
        }
      } catch (err) {
        if (err instanceof Error && err.message.startsWith("settings_key_forbidden")) {
          return jsonToolResult({
            ok: false,
            code: "settings_key_forbidden",
            error:
              "adaptation.killSwitch is writable only through setGovernedHaltD1 (suprasec) — never through the generic settings port.",
          });
        }
        throw err;
      }
      return jsonToolResult({ ok: true, key: args.key, value: args.value });
    },

    set_get_copilot_setting: async (args) => {
      if (!(await mayActForLogin(env, caller, args.login))) {
        return jsonToolResult(FORBIDDEN);
      }
      const services = resolveSupraSet(env);
      if (!services) return jsonToolResult(STORE_UNAVAILABLE);
      const value = await services.readLoginSetting(args.login, args.key);
      return jsonToolResult({
        ok: true,
        key: args.key,
        value,
        login: args.login,
        defaulted: value === null,
      });
    },

    set_write_copilot_setting: async (args) => {
      if (!(await mayActForLogin(env, caller, args.login))) {
        return jsonToolResult(FORBIDDEN);
      }
      const services = resolveSupraSet(env);
      if (!services) return jsonToolResult(STORE_UNAVAILABLE);
      await services.writeLoginSetting(args.login, args.key, args.value);
      return jsonToolResult({
        ok: true,
        key: args.key,
        value: args.value,
        login: args.login,
        defaulted: false,
      });
    },

    set_get_report_dispatch_hitl: async () => {
      const services = resolveSupraSet(env);
      if (!services) return jsonToolResult(STORE_UNAVAILABLE);
      return jsonToolResult({ enabled: await services.getReportDispatchHitl() });
    },

    set_write_report_dispatch_hitl: async (args) => {
      if (!(await isV2PlatformAdmin(env, caller.session?.internalUserId))) {
        return jsonToolResult(FORBIDDEN);
      }
      const services = resolveSupraSet(env);
      if (!services) return jsonToolResult(STORE_UNAVAILABLE);
      await services.setReportDispatchHitl(args.enabled);
      return jsonToolResult({ enabled: args.enabled });
    },

    set_get_report_confirmation_ttl: async () => {
      const services = resolveSupraSet(env);
      if (!services) return jsonToolResult(STORE_UNAVAILABLE);
      const ttlMs = await services.getReportConfirmationTtlMs();
      return jsonToolResult({
        ttlMs,
        defaulted: ttlMs === REPORT_CONFIRMATION_TTL_MS_DEFAULT,
      });
    },

    set_write_report_confirmation_ttl: async (args) => {
      if (!(await isV2PlatformAdmin(env, caller.session?.internalUserId))) {
        return jsonToolResult(FORBIDDEN);
      }
      const services = resolveSupraSet(env);
      if (!services) return jsonToolResult(STORE_UNAVAILABLE);
      await services.setReportConfirmationTtlMs(args.ttlMs);
      return jsonToolResult({ ttlMs: args.ttlMs, defaulted: false });
    },

    set_get_research_config: async () => {
      const services = resolveSupraSet(env);
      if (!services) return jsonToolResult(STORE_UNAVAILABLE);
      return jsonToolResult(await services.readResearchConfig());
    },

    set_write_research_config: async (args) => {
      if (!(await isV2PlatformAdmin(env, caller.session?.internalUserId))) {
        return jsonToolResult(FORBIDDEN);
      }
      const services = resolveSupraSet(env);
      if (!services) return jsonToolResult(STORE_UNAVAILABLE);
      const { config, errors } = await services.writeResearchConfig(args);
      if (errors.length > 0) {
        return jsonToolResult({
          ok: false,
          code: "invalid_research_config",
          error: errors.join(" "),
        });
      }
      return jsonToolResult(config);
    },

    set_notify_settings_changed: async (args) => {
      if (!(await mayActForLogin(env, caller, args.login))) {
        return jsonToolResult(FORBIDDEN);
      }
      const services = resolveSupraSet(env);
      if (!services) return jsonToolResult(STORE_UNAVAILABLE);
      await services.handleSettingsChange(args);
      return jsonToolResult({ ok: true, accepted: true });
    },
  };
  // #7829: registration generated from the operations table —
  // name, description and inputSchema derive from the one gateway
  // definition; handlers above are the direct capability functions.
  for (const op of SUPRASET_GATEWAY_OPERATIONS) {
    const handler = handlers[op.name];
    if (!handler) throw new DetailedBusinessError("FAILURE_UNEXPECTED_ERROR", `GATEWAY_HANDLER_MISSING: ${op.name}`);
    server.registerTool(
      op.name,
      { description: op.description, inputSchema: op.inputSchema },
      handler,
    );
  }
}

/**
 * #7577 (Thin Orchestrator slice 3, #7456) — SupraSet v2 Hono API.
 * One responsibility: the SupraSet HTTP surface (the same zod
 * schemas as the MCP tools — one schema, two surfaces).
 *
 * Ownership: a caller reads/writes only their OWN login's
 * per-login settings; a platform admin may read/write any login's.
 * Global settings, HITL, TTL, research config and governance-adjacent
 * writes are platform-admin only. AGENT_DB unbound ⇒ 503 with a
 * named reason, never a TypeError, never a silent DO fallback.
 */
import { createRoute, OpenAPIHono } from "@hono/zod-openapi";
import type { V2HonoEnv } from "@supra/sec/gateway/callerMiddleware";
import { isV2PlatformAdmin } from "@supra/sec/gateway/callerMiddleware";
import { V2ErrorSchema } from "../schemas";
import type { Env } from "../../../types";
import {
  LoginParamsSchema,
  ManagedSettingKeyParamsSchema,
  ManagedSettingWriteSchema,
  SettingReadSchema,
  SettingWriteResponseSchema,
} from "@supra/set";
import {
  REPORT_CONFIRMATION_TTL_MS_DEFAULT,
  ReportConfirmationTtlSchema,
  ReportConfirmationTtlWriteSchema,
  ReportDispatchHitlSchema,
} from "@supra/set";
import {
  CopilotSettingParamsSchema,
  CopilotSettingWriteBodySchema,
  StockCopilotSettingReadSchema,
} from "@supra/set";
import { ResearchConfigPatchSchema, ResearchConfigSchema } from "@supra/set";
import { SettingsChangeNotificationSchema, SettingsChangedAcceptedSchema } from "@supra/set";
import { supraSetGatewayCatalogue, supraSetOperation, SupraSetGatewayCatalogueSchema } from "@supra/set";
import { resolveSupraSet } from "@supra/set";
import type { Context } from "hono";

const STORE_UNAVAILABLE_BODY = {
  ok: false as const,
  code: "store_unavailable",
  error: "SupraSet D1 store is not bound (AGENT_DB).",
};

const FORBIDDEN_BODY = {
  ok: false as const,
  code: "forbidden",
  error: "This operation requires platform-admin membership.",
};

const UNAUTHENTICATED_BODY = {
  ok: false as const,
  code: "unauthenticated",
  error: "Authentication required.",
};

/** The caller may act for a login only when it IS that login or is a platform admin. */
async function mayActForLogin(c: Context<V2HonoEnv>, login: string): Promise<boolean> {
  const caller = c.get("caller");
  if (!caller) return false;
  if (caller.userLogin === login) return true;
  return isV2PlatformAdmin(c.env as Env, caller.session?.internalUserId);
}

export function registerV2SupraSetRoutes(app: OpenAPIHono<V2HonoEnv>): void {
  app.openapi(
    createRoute({
      method: supraSetOperation("set_gateway_catalogue").method,
      path: supraSetOperation("set_gateway_catalogue").path,
      tags: ["SupraSet"],
      summary: "SupraSet gateway catalogue (settings estate, API + MCP surfaces)",
      responses: {
        200: {
          description: "SupraSet gateway catalogue",
          content: { "application/json": { schema: SupraSetGatewayCatalogueSchema } },
        },
        401: {
          description: "Authentication required",
          content: { "application/json": { schema: V2ErrorSchema } },
        },
      },
    }),
    (c) => {
      if (!c.get("caller")) return c.json(UNAUTHENTICATED_BODY, 401);
      return c.json(supraSetGatewayCatalogue(), 200);
    },
  );

  app.openapi(
    createRoute({
      method: supraSetOperation("set_get_setting").method,
      path: supraSetOperation("set_get_setting").path,
      tags: ["SupraSet"],
      summary: "Read one global managed setting (D1 mas_settings)",
      request: { params: ManagedSettingKeyParamsSchema },
      responses: {
        200: {
          description: "Stored value, or null when absent",
          content: { "application/json": { schema: SettingReadSchema } },
        },
        401: {
          description: "Authentication required",
          content: { "application/json": { schema: V2ErrorSchema } },
        },
        503: {
          description: "D1 settings store is not bound",
          content: { "application/json": { schema: V2ErrorSchema } },
        },
      },
    }),
    async (c) => {
      if (!c.get("caller")) return c.json(UNAUTHENTICATED_BODY, 401);
      const services = resolveSupraSet(c.env as Env);
      if (!services) return c.json(STORE_UNAVAILABLE_BODY, 503);
      const value = await services.settings.get(c.req.valid("param").key);
      return c.json({ ok: true as const, key: c.req.valid("param").key, value }, 200);
    },
  );

  app.openapi(
    createRoute({
      method: supraSetOperation("set_write_setting").method,
      path: supraSetOperation("set_write_setting").path,
      tags: ["SupraSet"],
      summary: "Write one global managed setting (platform-admin only)",
      request: {
        body: {
          content: { "application/json": { schema: ManagedSettingWriteSchema } },
        },
      },
      responses: {
        200: {
          description: "Stored value",
          content: { "application/json": { schema: SettingWriteResponseSchema } },
        },
        401: {
          description: "Authentication required",
          content: { "application/json": { schema: V2ErrorSchema } },
        },
        400: {
          description: "Unsupported scope or missing scopeId",
          content: { "application/json": { schema: V2ErrorSchema } },
        },
        403: {
          description:
            "Platform-admin membership required, or the key is not writable through the generic port",
          content: { "application/json": { schema: V2ErrorSchema } },
        },
        503: {
          description: "D1 settings store is not bound",
          content: { "application/json": { schema: V2ErrorSchema } },
        },
      },
    }),
    async (c) => {
      if (!c.get("caller")) return c.json(UNAUTHENTICATED_BODY, 401);
      if (!(await isV2PlatformAdmin(c.env as Env, c.get("caller")?.session?.internalUserId)))
        return c.json(FORBIDDEN_BODY, 403);
      const services = resolveSupraSet(c.env as Env);
      if (!services) return c.json(STORE_UNAVAILABLE_BODY, 503);
      const body = c.req.valid("json");
      // The shared write schema carries the scope: global writes go
      // to the plain key; login scope writes login-prefixed (the
      // service enforces the prefix + the kill-switch refusal).
      // Tenant scope has no home in this slice (mas_settings has no
      // tenant column) — refused, never silently stored as global.
      if (body.scope === "tenant") {
        return c.json(
          {
            ok: false as const,
            code: "settings_scope_unsupported",
            error: "Tenant-scoped settings have no D1 home in this slice.",
          },
          400,
        );
      }
      if (body.scope === "login") {
        if (!body.scopeId) {
          return c.json(
            {
              ok: false as const,
              code: "settings_scope_id_required",
              error: "Login-scoped settings require scopeId.",
            },
            400,
          );
        }
        try {
          await services.writeLoginSetting(body.scopeId, body.key, body.value);
        } catch (err) {
          if (
            (err instanceof Error && err.message.startsWith("settings_key_forbidden")) ||
            (err as { code?: string }).code === "FAILURE_SETTINGS_KEY_FORBIDDEN"
          ) {
            return c.json(
              {
                ok: false as const,
                code: "settings_key_forbidden",
                error:
                  "adaptation.killSwitch is writable only through setGovernedHaltD1 (suprasec) — never through the generic settings port.",
              },
              403,
            );
          }
          throw err;
        }
        return c.json({ ok: true as const, key: body.key, value: body.value }, 200);
      }
      try {
        await services.writeManagedSetting(body.key, body.value);
      } catch (err) {
        if (
          (err instanceof Error && err.message.startsWith("settings_key_forbidden")) ||
          (err as { code?: string }).code === "FAILURE_SETTINGS_KEY_FORBIDDEN"
        ) {
          return c.json(
            {
              ok: false as const,
              code: "settings_key_forbidden",
              error:
                "adaptation.killSwitch is writable only through setGovernedHaltD1 (suprasec) — never through the generic settings port.",
            },
            403,
          );
        }
        throw err;
      }
      return c.json({ ok: true as const, key: body.key, value: body.value }, 200);
    },
  );

  app.openapi(
    createRoute({
      method: supraSetOperation("set_get_copilot_setting").method,
      path: supraSetOperation("set_get_copilot_setting").path,
      tags: ["SupraSet"],
      summary: "Read one per-login stock-copilot setting (own login, or platform admin)",
      request: {
        params: CopilotSettingParamsSchema,
      },
      responses: {
        200: {
          description: "Stored value, or null when absent (defaulted names the fallback)",
          content: { "application/json": { schema: StockCopilotSettingReadSchema } },
        },
        401: {
          description: "Authentication required",
          content: { "application/json": { schema: V2ErrorSchema } },
        },
        403: {
          description: "A caller reads only their own login's settings (unless platform admin)",
          content: { "application/json": { schema: V2ErrorSchema } },
        },
        503: {
          description: "D1 settings store is not bound",
          content: { "application/json": { schema: V2ErrorSchema } },
        },
      },
    }),
    async (c) => {
      if (!c.get("caller")) return c.json(UNAUTHENTICATED_BODY, 401);
      const { login, key } = c.req.valid("param");
      if (!(await mayActForLogin(c, login))) return c.json(FORBIDDEN_BODY, 403);
      const services = resolveSupraSet(c.env as Env);
      if (!services) return c.json(STORE_UNAVAILABLE_BODY, 503);
      const value = await services.readLoginSetting(login, key);
      return c.json({ ok: true as const, key, value, login, defaulted: value === null }, 200);
    },
  );

  app.openapi(
    createRoute({
      method: supraSetOperation("set_write_copilot_setting").method,
      path: supraSetOperation("set_write_copilot_setting").path,
      tags: ["SupraSet"],
      summary: "Write one per-login stock-copilot setting (own login, or platform admin)",
      request: {
        params: LoginParamsSchema,
        body: {
          content: { "application/json": { schema: CopilotSettingWriteBodySchema } },
        },
      },
      responses: {
        200: {
          description: "Stored value",
          content: { "application/json": { schema: StockCopilotSettingReadSchema } },
        },
        401: {
          description: "Authentication required",
          content: { "application/json": { schema: V2ErrorSchema } },
        },
        403: {
          description: "A caller writes only their own login's settings (unless platform admin)",
          content: { "application/json": { schema: V2ErrorSchema } },
        },
        503: {
          description: "D1 settings store is not bound",
          content: { "application/json": { schema: V2ErrorSchema } },
        },
      },
    }),
    async (c) => {
      if (!c.get("caller")) return c.json(UNAUTHENTICATED_BODY, 401);
      const { login } = c.req.valid("param");
      if (!(await mayActForLogin(c, login))) return c.json(FORBIDDEN_BODY, 403);
      const services = resolveSupraSet(c.env as Env);
      if (!services) return c.json(STORE_UNAVAILABLE_BODY, 503);
      const body = c.req.valid("json");
      await services.writeLoginSetting(login, body.key, body.value);
      return c.json(
        { ok: true as const, key: body.key, value: body.value, login, defaulted: false },
        200,
      );
    },
  );

  app.openapi(
    createRoute({
      method: supraSetOperation("set_get_report_dispatch_hitl").method,
      path: supraSetOperation("set_get_report_dispatch_hitl").path,
      tags: ["SupraSet"],
      summary: "Read the report-dispatch HITL flag (default ON)",
      responses: {
        200: {
          description: "HITL enabled state",
          content: { "application/json": { schema: ReportDispatchHitlSchema } },
        },
        401: {
          description: "Authentication required",
          content: { "application/json": { schema: V2ErrorSchema } },
        },
        503: {
          description: "D1 settings store is not bound",
          content: { "application/json": { schema: V2ErrorSchema } },
        },
      },
    }),
    async (c) => {
      if (!c.get("caller")) return c.json(UNAUTHENTICATED_BODY, 401);
      const services = resolveSupraSet(c.env as Env);
      if (!services) return c.json(STORE_UNAVAILABLE_BODY, 503);
      return c.json({ enabled: await services.getReportDispatchHitl() }, 200);
    },
  );

  app.openapi(
    createRoute({
      method: supraSetOperation("set_write_report_dispatch_hitl").method,
      path: supraSetOperation("set_write_report_dispatch_hitl").path,
      tags: ["SupraSet"],
      summary: "Set the report-dispatch HITL flag (platform-admin only)",
      request: {
        body: {
          content: { "application/json": { schema: ReportDispatchHitlSchema } },
        },
      },
      responses: {
        200: {
          description: "HITL enabled state",
          content: { "application/json": { schema: ReportDispatchHitlSchema } },
        },
        401: {
          description: "Authentication required",
          content: { "application/json": { schema: V2ErrorSchema } },
        },
        403: {
          description: "Platform-admin membership required",
          content: { "application/json": { schema: V2ErrorSchema } },
        },
        503: {
          description: "D1 settings store is not bound",
          content: { "application/json": { schema: V2ErrorSchema } },
        },
      },
    }),
    async (c) => {
      if (!c.get("caller")) return c.json(UNAUTHENTICATED_BODY, 401);
      if (!(await isV2PlatformAdmin(c.env as Env, c.get("caller")?.session?.internalUserId)))
        return c.json(FORBIDDEN_BODY, 403);
      const services = resolveSupraSet(c.env as Env);
      if (!services) return c.json(STORE_UNAVAILABLE_BODY, 503);
      const body = c.req.valid("json");
      await services.setReportDispatchHitl(body.enabled);
      return c.json({ enabled: body.enabled }, 200);
    },
  );

  app.openapi(
    createRoute({
      method: supraSetOperation("set_get_report_confirmation_ttl").method,
      path: supraSetOperation("set_get_report_confirmation_ttl").path,
      tags: ["SupraSet"],
      summary: "Read the report-confirmation TTL (default 24h)",
      responses: {
        200: {
          description: "TTL in ms; defaulted names the 24h default",
          content: { "application/json": { schema: ReportConfirmationTtlSchema } },
        },
        401: {
          description: "Authentication required",
          content: { "application/json": { schema: V2ErrorSchema } },
        },
        503: {
          description: "D1 settings store is not bound",
          content: { "application/json": { schema: V2ErrorSchema } },
        },
      },
    }),
    async (c) => {
      if (!c.get("caller")) return c.json(UNAUTHENTICATED_BODY, 401);
      const services = resolveSupraSet(c.env as Env);
      if (!services) return c.json(STORE_UNAVAILABLE_BODY, 503);
      const ttlMs = await services.getReportConfirmationTtlMs();
      return c.json({ ttlMs, defaulted: ttlMs === REPORT_CONFIRMATION_TTL_MS_DEFAULT }, 200);
    },
  );

  app.openapi(
    createRoute({
      method: supraSetOperation("set_write_report_confirmation_ttl").method,
      path: supraSetOperation("set_write_report_confirmation_ttl").path,
      tags: ["SupraSet"],
      summary: "Set the report-confirmation TTL (platform-admin only)",
      request: {
        body: {
          content: {
            "application/json": {
              schema: ReportConfirmationTtlWriteSchema,
            },
          },
        },
      },
      responses: {
        200: {
          description: "TTL in ms",
          content: { "application/json": { schema: ReportConfirmationTtlSchema } },
        },
        401: {
          description: "Authentication required",
          content: { "application/json": { schema: V2ErrorSchema } },
        },
        403: {
          description: "Platform-admin membership required",
          content: { "application/json": { schema: V2ErrorSchema } },
        },
        503: {
          description: "D1 settings store is not bound",
          content: { "application/json": { schema: V2ErrorSchema } },
        },
      },
    }),
    async (c) => {
      if (!c.get("caller")) return c.json(UNAUTHENTICATED_BODY, 401);
      if (!(await isV2PlatformAdmin(c.env as Env, c.get("caller")?.session?.internalUserId)))
        return c.json(FORBIDDEN_BODY, 403);
      const services = resolveSupraSet(c.env as Env);
      if (!services) return c.json(STORE_UNAVAILABLE_BODY, 503);
      const body = c.req.valid("json");
      await services.setReportConfirmationTtlMs(body.ttlMs);
      return c.json({ ttlMs: body.ttlMs, defaulted: false }, 200);
    },
  );

  app.openapi(
    createRoute({
      method: supraSetOperation("set_get_research_config").method,
      path: supraSetOperation("set_get_research_config").path,
      tags: ["SupraSet"],
      summary: "Read the effective research config (stored overrides over defaults)",
      responses: {
        200: {
          description: "Effective research config",
          content: { "application/json": { schema: ResearchConfigSchema } },
        },
        401: {
          description: "Authentication required",
          content: { "application/json": { schema: V2ErrorSchema } },
        },
        503: {
          description: "D1 settings store is not bound",
          content: { "application/json": { schema: V2ErrorSchema } },
        },
      },
    }),
    async (c) => {
      if (!c.get("caller")) return c.json(UNAUTHENTICATED_BODY, 401);
      const services = resolveSupraSet(c.env as Env);
      if (!services) return c.json(STORE_UNAVAILABLE_BODY, 503);
      return c.json(await services.readResearchConfig(), 200);
    },
  );

  app.openapi(
    createRoute({
      method: supraSetOperation("set_write_research_config").method,
      path: supraSetOperation("set_write_research_config").path,
      tags: ["SupraSet"],
      summary: "Write a research-config patch (platform-admin only; unknown keys are refused)",
      request: {
        body: {
          content: { "application/json": { schema: ResearchConfigPatchSchema } },
        },
      },
      responses: {
        200: {
          description: "Effective research config after the patch",
          content: { "application/json": { schema: ResearchConfigSchema } },
        },
        400: {
          description:
            "The patch was refused (unknown key, rules change without a version bump, invalid value) — nothing was written",
          content: { "application/json": { schema: V2ErrorSchema } },
        },
        401: {
          description: "Authentication required",
          content: { "application/json": { schema: V2ErrorSchema } },
        },
        403: {
          description: "Platform-admin membership required",
          content: { "application/json": { schema: V2ErrorSchema } },
        },
        503: {
          description: "D1 settings store is not bound",
          content: { "application/json": { schema: V2ErrorSchema } },
        },
      },
    }),
    async (c) => {
      if (!c.get("caller")) return c.json(UNAUTHENTICATED_BODY, 401);
      if (!(await isV2PlatformAdmin(c.env as Env, c.get("caller")?.session?.internalUserId)))
        return c.json(FORBIDDEN_BODY, 403);
      const services = resolveSupraSet(c.env as Env);
      if (!services) return c.json(STORE_UNAVAILABLE_BODY, 503);
      const body = c.req.valid("json");
      const { config, errors } = await services.writeResearchConfig(body);
      if (errors.length > 0) {
        return c.json(
          { ok: false as const, code: "invalid_research_config", error: errors.join(" ") },
          400,
        );
      }
      return c.json(config, 200);
    },
  );

  app.openapi(
    createRoute({
      method: supraSetOperation("set_notify_settings_changed").method,
      path: supraSetOperation("set_notify_settings_changed").path,
      tags: ["SupraSet"],
      summary:
        "Deliver a settings-change notification (fact only — the subscriber re-resolves the selection)",
      request: {
        body: {
          content: { "application/json": { schema: SettingsChangeNotificationSchema } },
        },
      },
      responses: {
        200: {
          description:
            "Notification accepted (the subscriber never throws for a bad payload — it logs and ignores it)",
          content: {
            "application/json": {
              schema: SettingsChangedAcceptedSchema,
            },
          },
        },
        401: {
          description: "Authentication required",
          content: { "application/json": { schema: V2ErrorSchema } },
        },
        403: {
          description: "A caller notifies only for their own login (unless platform admin)",
          content: { "application/json": { schema: V2ErrorSchema } },
        },
        503: {
          description: "D1 settings store is not bound",
          content: { "application/json": { schema: V2ErrorSchema } },
        },
      },
    }),
    async (c) => {
      if (!c.get("caller")) return c.json(UNAUTHENTICATED_BODY, 401);
      const body = c.req.valid("json");
      if (!(await mayActForLogin(c, body.login))) return c.json(FORBIDDEN_BODY, 403);
      const services = resolveSupraSet(c.env as Env);
      if (!services) return c.json(STORE_UNAVAILABLE_BODY, 503);
      await services.handleSettingsChange(body);
      return c.json({ ok: true as const, accepted: true }, 200);
    },
  );
}

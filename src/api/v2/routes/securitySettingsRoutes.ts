/**
 * #7577 (Thin Orchestrator slice 3, #7456) — SupraSec v2 Hono API.
 * One responsibility: the SupraSec HTTP surface (the same zod
 * schemas as the MCP tools — one schema, two surfaces).
 *
 * All writes are platform-admin only. The tenant is
 * server-resolved from env — never taken from a request header or
 * body. AGENT_DB unbound ⇒ 503 with a named reason, never a
 * TypeError, never a silent DO fallback.
 *
 * There is no v2 seed endpoint: the deprecated seed's only
 * remaining purpose was bridging pre-existing DO state, and the
 * mirror read below (GET /api/v2/sec/governance/halt) is its
 * replacement.
 */
import { createRoute, OpenAPIHono } from "@hono/zod-openapi";
import { z } from "zod";
import type { V2HonoEnv } from "../authMiddleware";
import { isV2PlatformAdmin } from "../authMiddleware";
import { V2ErrorSchema } from "../schemas";
import type { Env } from "../../../types";
import {
  IdpProfileConfigSchema,
  IdpProfileConfigWriteSchema,
} from "../../../supra/suprasec/config/idpSchemas";
import {
  GovernedHaltRowSchema,
  GovernedHaltWriteSchema,
} from "../../../supra/suprasec/config/governanceSchemas";
import { supraSecDoorCatalogue, SupraSecDoorCatalogueSchema } from "../../../supra/suprasec/doorCatalogue";
import { resolveSupraSec } from "../../../supra/suprasec/service/securitySettingsService";

const STORE_UNAVAILABLE_BODY = {
  ok: false as const,
  code: "store_unavailable",
  error: "SupraSec D1 store is not bound (AGENT_DB).",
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

const GovernedHaltStateResponseSchema = z.object({
  ok: z.literal(true),
  state: z.enum(["halted", "clear"]),
  halted: z.boolean(),
  row: GovernedHaltRowSchema.nullable(),
});

export function registerV2SupraSecRoutes(app: OpenAPIHono<V2HonoEnv>): void {
  app.openapi(
    createRoute({
      method: "get",
      path: "/api/v2/sec/door",
      tags: ["SupraSec"],
      summary: "SupraSec door catalogue (security settings estate, API + MCP surfaces)",
      responses: {
        200: {
          description: "SupraSec door catalogue",
          content: { "application/json": { schema: SupraSecDoorCatalogueSchema } },
        },
        401: {
          description: "Authentication required",
          content: { "application/json": { schema: V2ErrorSchema } },
        },
      },
    }),
    (c) => {
      if (!c.get("caller")) return c.json(UNAUTHENTICATED_BODY, 401);
      return c.json(supraSecDoorCatalogue(), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/api/v2/sec/idp-profile/config",
      tags: ["SupraSec"],
      summary: "Read the effective IdP profile config (defaults, then D1 overrides)",
      responses: {
        200: {
          description: "Effective IdP profile config",
          content: { "application/json": { schema: IdpProfileConfigSchema } },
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
      const services = resolveSupraSec(c.env as Env);
      if (!services) return c.json(STORE_UNAVAILABLE_BODY, 503);
      return c.json(await services.readIdpProfileConfig(), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/api/v2/sec/idp-profile/config",
      tags: ["SupraSec"],
      summary: "Write the IdP profile config (platform-admin only; invalid values are refused)",
      request: {
        body: {
          content: { "application/json": { schema: IdpProfileConfigWriteSchema } },
        },
      },
      responses: {
        200: {
          description: "Effective IdP profile config after the write",
          content: { "application/json": { schema: IdpProfileConfigSchema } },
        },
        400: {
          description: "The config was refused (invalid value) — nothing was written",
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
      if (!(await isV2PlatformAdmin(c.env as Env, c.get("caller")?.session?.internalUserId))) {
        return c.json(FORBIDDEN_BODY, 403);
      }
      const services = resolveSupraSec(c.env as Env);
      if (!services) return c.json(STORE_UNAVAILABLE_BODY, 503);
      const body = c.req.valid("json");
      const { config, errors } = await services.writeIdpProfileConfig(body);
      if (errors.length > 0) {
        return c.json(
          { ok: false as const, code: "invalid_idp_profile_config", error: errors.join(" ") },
          400,
        );
      }
      return c.json(config, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/api/v2/sec/governance/halt",
      tags: ["SupraSec"],
      summary: "Read the governed-halt mirror state for the tenant (fail-closed: an unreadable mirror reads halted)",
      responses: {
        200: {
          description: "Mirror halt state",
          content: { "application/json": { schema: GovernedHaltStateResponseSchema } },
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
      const services = resolveSupraSec(c.env as Env);
      if (!services) return c.json(STORE_UNAVAILABLE_BODY, 503);
      const row = await services.getGovernedHalt();
      const state = row?.state ?? "clear";
      return c.json(
        { ok: true as const, state, halted: state === "halted", row: row ?? null },
        200,
      );
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/api/v2/sec/governance/halt",
      tags: ["SupraSec"],
      summary: "Set the governed halt — D1 mirror only, single leg (platform-admin only)",
      request: {
        body: {
          content: { "application/json": { schema: GovernedHaltWriteSchema } },
        },
      },
      responses: {
        200: {
          description: "The recorded halt row",
          content: { "application/json": { schema: GovernedHaltRowSchema } },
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
      if (!(await isV2PlatformAdmin(c.env as Env, c.get("caller")?.session?.internalUserId))) {
        return c.json(FORBIDDEN_BODY, 403);
      }
      const services = resolveSupraSec(c.env as Env);
      if (!services) return c.json(STORE_UNAVAILABLE_BODY, 503);
      const body = c.req.valid("json");
      const row = await services.setGovernedHalt({
        state: body.state,
        setBy: body.setBy,
        reason: body.reason,
        scope: body.scope,
        scopeId: body.scopeId ?? null,
      });
      return c.json(row, 200);
    },
  );
}

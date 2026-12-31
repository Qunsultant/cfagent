/**
 * #7627 — SupraSet settings gateway on the v2 Hono API
 * (supravia-SW-2: one strict per-field Zod schema per operation,
 * shared with the MCP set_settings_* tools — one implementation
 * in src/supra/supraset/gateway/settingsGateway.ts).
 *
 * GET  /api/v2/set/settings/{family} — stored values + recorded
 *      defaults + the family's one key list.
 * POST /api/v2/set/settings/{family} — batch write, validated
 *      by name; a refused batch writes nothing.
 * Scope is the authenticated caller's settings scope, the same
 * scope the Pipeline/Quota panels govern.
 */
import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import {
  SupraSetGatewayRefusal,
  SupraSetSettingsFamilySchema,
  SupraSetSettingsReadSchema,
  SupraSetSettingsWriteSchema,
  createSupraSetSettingsStore,
  readSupraSetSettings,
  writeSupraSetSettings,
  supraSetOperation,
} from "@supra/set";
import type { V2HonoEnv } from "@supra/sec/gateway/callerMiddleware";
import { V2ErrorSchema } from "../schemas";

const FamilyParamsSchema = z.object({
  family: SupraSetSettingsFamilySchema,
});

export function registerV2SupraSetRoutes(app: OpenAPIHono<V2HonoEnv>): void {
  app.openapi(
    createRoute({
      method: supraSetOperation("set_settings_read").method,
      path: supraSetOperation("set_settings_read").path,
      tags: ["SupraSet"],
      summary: "Read a SupraSet settings family (stored values, recorded defaults, key list)",
      request: { params: FamilyParamsSchema },
      responses: {
        200: {
          description: "Settings family read",
          content: { "application/json": { schema: SupraSetSettingsReadSchema } },
        },
        401: {
          description: "Authentication required",
          content: { "application/json": { schema: V2ErrorSchema } },
        },
        503: {
          description: "Settings store unavailable",
          content: { "application/json": { schema: V2ErrorSchema } },
        },
      },
    }),
    async (c) => {
      const caller = c.get("caller");
      if (!caller) {
        return c.json(
          { ok: false as const, code: "unauthenticated", error: "Authentication required." },
          401,
        );
      }
      if (!c.env.AGENT_DB) {
        return c.json(
          {
            ok: false as const,
            code: "settings_unavailable",
            error: "SupraSet settings unavailable: AGENT_DB is not bound.",
          },
          503,
        );
      }
      const store = createSupraSetSettingsStore(c.env.AGENT_DB);
      return c.json(
        await readSupraSetSettings(store, caller.userLogin, c.req.valid("param").family),
        200,
      );
    },
  );

  app.openapi(
    createRoute({
      method: supraSetOperation("set_settings_write").method,
      path: supraSetOperation("set_settings_write").path,
      tags: ["SupraSet"],
      summary:
        "Write a SupraSet settings family batch (validated by name; refused batch writes nothing)",
      request: {
        params: FamilyParamsSchema,
        body: {
          content: { "application/json": { schema: SupraSetSettingsWriteSchema } },
        },
      },
      responses: {
        200: {
          description: "Settings family after write",
          content: { "application/json": { schema: SupraSetSettingsReadSchema } },
        },
        400: {
          description: "Setting refused by name",
          content: { "application/json": { schema: V2ErrorSchema } },
        },
        401: {
          description: "Authentication required",
          content: { "application/json": { schema: V2ErrorSchema } },
        },
        503: {
          description: "Settings store unavailable",
          content: { "application/json": { schema: V2ErrorSchema } },
        },
      },
    }),
    async (c) => {
      const caller = c.get("caller");
      if (!caller) {
        return c.json(
          { ok: false as const, code: "unauthenticated", error: "Authentication required." },
          401,
        );
      }
      if (!c.env.AGENT_DB) {
        return c.json(
          {
            ok: false as const,
            code: "settings_unavailable",
            error: "SupraSet settings unavailable: AGENT_DB is not bound.",
          },
          503,
        );
      }
      const store = createSupraSetSettingsStore(c.env.AGENT_DB);
      try {
        return c.json(
          await writeSupraSetSettings(
            store,
            caller.userLogin,
            c.req.valid("param").family,
            c.req.valid("json").settings,
          ),
          200,
        );
      } catch (err) {
        if (err instanceof SupraSetGatewayRefusal) {
          return c.json({ ok: false as const, code: err.code, error: err.message }, 400);
        }
        throw err;
      }
    },
  );
}

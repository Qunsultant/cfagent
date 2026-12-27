import { readGatewayInput } from "@supra/via/gateway";
/** SupraDoc V2 door: transport only. One core, one schema home
 * (src/supra/supradoc/doors/schema.ts) shared with the MCP door;
 * coded outcomes map to HTTP via supraDocHttpStatus — never 200 on failure. */
import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import { supraDocV2Door } from "./index";
import {
  supraDocHttpStatus,
  SupraDocGenerateInput,
  SupraDocFailure,
  SupraDocGenerateResponse,
  SupraDocListResponse,
  SupraDocGetResponse,
} from "./schema";
import type { V2HonoEnv } from "@supra/sec/doors/callerMiddleware";

const failure = (description: string) => ({
  description,
  content: { "application/json": { schema: SupraDocFailure } },
});
const codedResponses = {
  400: failure(
    "Invalid input (SUPRADOC_INPUT_INVALID / SUPRADOC_INVALID_JSON / SUPRADOC_FORMAT_NOT_IN_CATALOGUE)",
  ),
  401: failure(
    "Authentication/identity required (SUPRADOC_UNAUTHENTICATED / SUPRADOC_IDENTITY_REQUIRED)",
  ),
  402: failure("Payment required (SUPRADOC_PAYMENT_REQUIRED)"),
  404: failure("Asset not found (SUPRADOC_ASSET_NOT_FOUND)"),
  500: failure("Generation failed (SUPRADOC_GENERATION_FAILED)"),
  501: failure("Capability not landed, coded refusal (SUPRADOC_*_NOT_LANDED)"),
};

export function registerV2SupraDocRoutes(app: OpenAPIHono<V2HonoEnv>): void {
  const guard = (c: never) =>
    (c as { get: (k: string) => unknown }).get("caller") as
      { login?: string; userLogin?: string } | undefined;
  const unauthenticated = {
    ok: false as const,
    code: "SUPRADOC_UNAUTHENTICATED",
    error: "Authentication required.",
  };

  async function run(
    c: never,
    op: "mcp_doc_generate_report_asset" | "mcp_doc_list_report_assets" | "mcp_doc_get_report_asset",
    body: unknown,
  ) {
    const ctx = c as {
      env: unknown;
      json: (v: unknown, s: number) => Response;
    };
    const caller = guard(c);
    if (!caller) return ctx.json(unauthenticated, supraDocHttpStatus(unauthenticated));
    try {
      const result = (await supraDocV2Door.dispatch(
        ctx.env as never,
        caller.login ?? caller.userLogin ?? "",
        op,
        body,
      )) as { ok: boolean; code?: string };
      return ctx.json(result, supraDocHttpStatus(result));
    } catch (e) {
      const result = {
        ok: false as const,
        code: "SUPRADOC_INPUT_INVALID",
        error: e instanceof Error ? e.message : String(e),
      };
      return ctx.json(result, supraDocHttpStatus(result));
    }
  }

  app.openapi(
    createRoute({
      method: "post",
      path: "/api/v2/supradoc/generate",
      tags: ["SupraDoc"],
      summary:
        "Generate report asset from canonical payload (formats selectable; optional schedule/publish/payment)",
      request: {
        body: {
          content: {
            "application/json": {
              schema: SupraDocGenerateInput,
              example: {
                type: "screener",
                formats: ["pdf", "markdown"],
                data: { title: "Daily screener", opportunities: [] },
              },
            },
          },
        },
      },
      responses: {
        200: {
          description: "Generated asset outcomes",
          content: { "application/json": { schema: SupraDocGenerateResponse } },
        },
        ...codedResponses,
      },
    }),
    async (c) => {
      if (!guard(c as never))
        return c.json(unauthenticated, supraDocHttpStatus(unauthenticated)) as never;
      const parsedInput = await readGatewayInput(c.req.raw);
      if (parsedInput.ok === false) {
        const result = {
          ok: false as const,
          code: "SUPRADOC_INVALID_JSON",
          error: parsedInput.error,
        };
        return c.json(result, supraDocHttpStatus(result)) as never;
      }
      return run(c as never, "mcp_doc_generate_report_asset", parsedInput.input) as never;
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/api/v2/supradoc/assets",
      tags: ["SupraDoc"],
      summary: "List acting user report assets",
      responses: {
        200: {
          description: "Assets",
          content: { "application/json": { schema: SupraDocListResponse } },
        },
        ...codedResponses,
      },
    }),
    async (c) => run(c as never, "mcp_doc_list_report_assets", {}) as never,
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/api/v2/supradoc/assets/{key}",
      tags: ["SupraDoc"],
      summary: "Get one report asset by key",
      request: { params: z.object({ key: z.string() }) },
      responses: {
        200: {
          description: "Asset",
          content: { "application/json": { schema: SupraDocGetResponse } },
        },
        ...codedResponses,
      },
    }),
    async (c) => run(c as never, "mcp_doc_get_report_asset", { key: c.req.param("key") }) as never,
  );
}

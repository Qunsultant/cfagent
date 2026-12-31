/**
 * System & portability routes mounted on the unified v2 OpenAPIHono app (#7349).
 */
import { createRoute, OpenAPIHono } from "@hono/zod-openapi";
import { getV2FoundationConfig } from "../../../config/v2Config";
import { getV2SigningSecret, type V2HonoEnv } from "@supra/sec/gateway/callerMiddleware";
import { V2HealthResponseSchema } from "../schemas";

export function registerV2SystemRoutes(app: OpenAPIHono<V2HonoEnv>): void {
  const cfg = getV2FoundationConfig();

  app.openapi(
    createRoute({
      method: "get",
      path: "/api/v2/health",
      tags: ["System"],
      summary: "v2 platform liveness & portability check",
      description:
        "Synchronous ungated liveness (#7857): returns health and active runtime/binding status immediately, never waits on the startup gate. Readiness (migration -> seeding) is /api/v2/health/ready. Works with zero Cloudflare bindings on both Cloudflare Workers and Node/Docker.",
      responses: {
        200: {
          description: "Service healthy",
          content: {
            "application/json": { schema: V2HealthResponseSchema },
          },
        },
      },
    }),
    (c) => {
      const hasWorkersGlobal = typeof (globalThis as Record<string, unknown>).WebSocketPair !== "undefined";
      const rawEnv = c.env as unknown as Record<string, unknown> | undefined;
      return c.json(
        {
          ok: true as const,
          service: cfg.openApiTitle,
          version: cfg.openApiVersion,
          runtime: (hasWorkersGlobal ? "cloudflare-workers" : "node") as "cloudflare-workers" | "node",
          bindings: {
            d1: Boolean(rawEnv?.AGENT_DB),
            supraFloWorkflow: Boolean(rawEnv?.DISCRETE_JOB_WORKFLOW),
            tokenSecret: Boolean(getV2SigningSecret(c.env)),
          },
          timestampIso: new Date().toISOString(),
        },
        200,
      );
    },
  );
}

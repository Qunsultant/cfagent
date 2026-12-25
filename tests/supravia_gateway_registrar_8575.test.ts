// @vitest-environment node
/**
 * #8575 (SupraVia #7677) — generated Hono gateway registrar.
 *
 * Behaviour, not list pins: the registrar refuses unauthenticated
 * callers and invalid JSON with the exact bodies the hand-rolled
 * SupraTik routes returned, zod-parses input (defaults applied)
 * and output, reads query input for non-body methods, and
 * refuses duplicate method+path declarations at registration.
 * The SupraTik consumer parity case mounts the real
 * registerV2SupraTikRoutes and proves the health operation keeps
 * its path, auth refusal, and envelope; the derived invariant
 * proves the route module no longer hand-rolls auth/parse/error
 * logic (it only supplies the registry plus its ports).
 * #8599 adds the SupraTap consumer parity case (second family on
 * the same registrar): exact 401 and invalid_json bodies, the
 * unbound-executor envelope through parsed dispatch, and the
 * same derived no-hand-block invariant for supratapRoutes.ts.
 */
import { readFileSync } from "node:fs";
import { OpenAPIHono } from "@hono/zod-openapi";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import {
  registerGatewayOperations,
  type GatewayOperation,
} from "@supra/via/doors";
import { readDoorInput } from "../src/api/v2/routes/doorInput";
import { registerV2SupraTapRoutes } from "../src/api/v2/routes/supratapRoutes";
import { registerV2SupraTikRoutes } from "../src/api/v2/routes/supratikRoutes";
import type { V2HonoEnv } from "../src/supra/suprasec/doors/callerMiddleware";

const errorSchema = z.object({
  ok: z.literal(false),
  code: z.string(),
  error: z.string(),
});

type ProbeEnv = {
  Bindings: Record<string, never>;
  Variables: { caller: unknown };
};

function probeApp(handler: GatewayOperation<Record<string, never>>["handler"]) {
  const app = new OpenAPIHono<ProbeEnv>();
  app.use("*", async (c, next) => {
    c.set("caller", c.req.header("x-caller") ? { login: "operator" } : null);
    await next();
  });
  registerGatewayOperations(
    app,
    [
      {
        method: "post",
        path: "/api/v2/probe/echo",
        description: "Probe echo",
        inputSchema: z.object({
          value: z.string().min(1),
          count: z.number().int().default(1),
        }),
        outputSchema: z.object({ echoed: z.string(), count: z.number() }),
        handler,
      },
      {
        method: "get",
        path: "/api/v2/probe/list",
        description: "Probe list",
        inputSchema: z.object({ limit: z.number().int().default(50) }),
        outputSchema: z.object({ limit: z.number() }),
        handler: async (_env, input) => ({ limit: input.limit }),
      },
    ],
    { tags: ["Probe"], errorSchema, readInput: readDoorInput },
  );
  return app;
}

describe("registerGatewayOperations (#8575)", () => {
  it("refuses an unauthenticated caller with the exact 401 body, handler never runs", async () => {
    const handler = vi.fn(async () => ({ echoed: "x", count: 1 }));
    const app = probeApp(handler);
    const res = await app.request(
      "/api/v2/probe/echo",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ value: "x" }),
      },
      {},
    );
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({
      ok: false,
      code: "unauthenticated",
      error: "Authentication required.",
    });
    expect(handler).not.toHaveBeenCalled();
  });

  it("shapes invalid JSON as the exact 400 invalid_json body", async () => {
    const handler = vi.fn(async () => ({ echoed: "x", count: 1 }));
    const app = probeApp(handler);
    const res = await app.request(
      "/api/v2/probe/echo",
      {
        method: "POST",
        headers: { "content-type": "application/json", "x-caller": "1" },
        body: "{not json",
      },
      {},
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      ok: false,
      code: "invalid_json",
      error: "Request body is not valid JSON.",
    });
    expect(handler).not.toHaveBeenCalled();
  });

  it("zod-parses input with defaults, dispatches once, and zod-parses output", async () => {
    const handler = vi.fn(
      async (_env: Record<string, never>, input: Record<string, unknown>) => ({
        echoed: input.value,
        count: input.count,
        undeclared: "stripped by output schema",
      }),
    );
    const app = probeApp(handler);
    const res = await app.request(
      "/api/v2/probe/echo",
      {
        method: "POST",
        headers: { "content-type": "application/json", "x-caller": "1" },
        body: JSON.stringify({ value: "hello" }),
      },
      {},
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ echoed: "hello", count: 1 });
    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler.mock.calls[0][1]).toEqual({ value: "hello", count: 1 });
  });

  it("reads query input for non-body methods through the same transport port", async () => {
    const app = probeApp(async () => ({ echoed: "x", count: 1 }));
    const res = await app.request(
      "/api/v2/probe/list?limit=7",
      { headers: { "x-caller": "1" } },
      {},
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ limit: 7 });
  });

  it("refuses duplicate method+path declarations at registration", () => {
    const app = new OpenAPIHono<ProbeEnv>();
    const op: GatewayOperation<Record<string, never>> = {
      method: "get",
      path: "/api/v2/probe/dup",
      description: "Probe dup",
      inputSchema: z.object({}),
      outputSchema: z.object({}),
      handler: async () => ({}),
    };
    expect(() =>
      registerGatewayOperations(app, [op, op], {
        tags: ["Probe"],
        errorSchema,
        readInput: readDoorInput,
      }),
    ).toThrow(/duplicate declaration/);
  });
});

describe("SupraTik consumer parity (#8575)", () => {
  function tikApp() {
    const app = new OpenAPIHono<V2HonoEnv>();
    app.use("*", async (c, next) => {
      c.set(
        "caller",
        c.req.header("x-caller") ? ({ login: "operator" } as never) : null,
      );
      await next();
    });
    registerV2SupraTikRoutes(app);
    return app;
  }

  it("health operation keeps its path, auth refusal, and envelope", async () => {
    const app = tikApp();
    const refused = await app.request(
      "/api/v2/tik/api_tik_health",
      {},
      {} as never,
    );
    expect(refused.status).toBe(401);
    expect(await refused.json()).toEqual({
      ok: false,
      code: "unauthenticated",
      error: "Authentication required.",
    });

    const ok = await app.request(
      "/api/v2/tik/api_tik_health",
      { headers: { "x-caller": "1" } },
      {} as never,
    );
    expect(ok.status).toBe(200);
    const body = (await ok.json()) as {
      operation: string;
      apiName: string;
      mcpName: string;
      data: { status: string; operations: number };
    };
    expect(body.operation).toBe("health");
    expect(body.apiName).toBe("api_tik_health");
    expect(body.mcpName).toBe("mcp_tik_health");
    expect(body.data.status).toBe("ok");
    expect(body.data.operations).toBeGreaterThan(0);
  });

  it("route module supplies only the registry plus ports — no hand auth/parse/error", () => {
    const source = readFileSync("src/api/v2/routes/supratikRoutes.ts", "utf8");
    expect(source).toContain("registerGatewayOperations");
    expect(source).toContain("SUPRATIK_DOOR_OPERATIONS");
    expect(source).not.toContain("unauthenticated");
    expect(source).not.toContain("invalid_json");
    expect(source).not.toContain("inputSchema.parse");
    expect(source).not.toContain("outputSchema.parse");
    expect(source).not.toContain("createRoute");
  });
});
describe("SupraTap consumer parity (#8599)", () => {
  function tapApp() {
    const app = new OpenAPIHono<V2HonoEnv>();
    app.use("*", async (c, next) => {
      c.set(
        "caller",
        c.req.header("x-caller") ? ({ login: "operator" } as never) : null,
      );
      await next();
    });
    registerV2SupraTapRoutes(app);
    return app;
  }

  it("refuses an unauthenticated caller with the exact 401 body", async () => {
    const app = tapApp();
    const res = await app.request(
      "/api/v2/tap/api_tap_index_list_refresh",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ operation: "index.refresh_wikipedia" }),
      },
      {} as never,
    );
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({
      ok: false,
      code: "unauthenticated",
      error: "Authentication required.",
    });
  });

  it("shapes invalid JSON as the exact 400 invalid_json body", async () => {
    const app = tapApp();
    const res = await app.request(
      "/api/v2/tap/api_tap_index_list_refresh",
      {
        method: "POST",
        headers: { "content-type": "application/json", "x-caller": "1" },
        body: "{not json",
      },
      {} as never,
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      ok: false,
      code: "invalid_json",
      error: "Request body is not valid JSON.",
    });
  });

  it("dispatches parsed input and returns the parsed envelope (executor unbound in tests)", async () => {
    const app = tapApp();
    const res = await app.request(
      "/api/v2/tap/api_tap_index_list_refresh",
      {
        method: "POST",
        headers: { "content-type": "application/json", "x-caller": "1" },
        body: JSON.stringify({ operation: "index.refresh_wikipedia" }),
      },
      {} as never,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      operation: string;
      apiName: string;
      mcpName: string;
      data: { error: string };
    };
    expect(body.operation).toBe("index_list_refresh");
    expect(body.apiName).toBe("api_tap_index_list_refresh");
    expect(body.mcpName).toBe("mcp_tap_index_list_refresh");
    expect(body.data.error).toBe("FAILURE_INDEX_LIST_EXECUTOR_UNBOUND");
  });

  it("route module supplies only the registry plus ports — no hand auth/parse/error", () => {
    const source = readFileSync("src/api/v2/routes/supratapRoutes.ts", "utf8");
    expect(source).toContain("registerGatewayOperations");
    expect(source).toContain("SUPRATAP_DOOR_OPERATIONS");
    expect(source).not.toContain("unauthenticated");
    expect(source).not.toContain("invalid_json");
    expect(source).not.toContain("inputSchema.parse");
    expect(source).not.toContain("outputSchema.parse");
    expect(source).not.toContain("createRoute");
  });
});

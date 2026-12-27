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
  defineOperation,
  registerApiOperations,
  type AnyOperationDeclaration,
  type GatewayAuditEvent,
} from "@supra/via/gateway";
import { readDoorInput } from "../../../../src/api/v2/routes/doorInput";
import { registerGatewayOperations, type GatewayOperation } from "@supra/via/gateway";
import { readDoorInput } from "../../supra/supravia/core/doorInput";
import { registerV2SupraTapRoutes } from "../../../../src/api/v2/routes/supratapRoutes";
import { registerV2SupraTikRoutes } from "../../../../src/api/v2/routes/supratikRoutes";
import type { V2HonoEnv } from "../../../../src/supra/suprasec/doors/callerMiddleware";

const errorSchema = z.object({
  ok: z.literal(false),
  code: z.string(),
  error: z.string(),
});

type ProbeEnv = {
  Bindings: Record<string, never>;
  Variables: { caller: { userLogin: string; tenantId?: string } | null };
};

type ProbeHandler = (
  input: Record<string, unknown>,
  context: { env: Record<string, never> },
) => Promise<unknown>;

function probeOperation(
  operation: string,
  method: "get" | "post",
  input: z.ZodTypeAny,
  output: z.ZodTypeAny,
  execute: ProbeHandler,
  extra: Record<string, unknown> = {},
): AnyOperationDeclaration {
  return defineOperation({
    capability: "probe",
    slug: "probe",
    operation,
    method,
    path: `/api/v2/probe/${operation}`,
    description: `Probe ${operation}`,
    schema: { input: { body: input }, output },
    permission: { scope: "mcp:read", mode: "session", hitl: "none" },
    service: { name: `probeService.${operation}`, execute },
    execution: "sync",
    audit: { event: `probe.${operation}` },
    source: "tests/supravia_gateway_registrar_8575.test.ts:probeOperation",
    ...extra,
  }) as AnyOperationDeclaration;
}

function probeApp(
  handler: ProbeHandler,
  auditEvents: GatewayAuditEvent[] = [],
) {
  const app = new OpenAPIHono<ProbeEnv>();
  app.use("*", async (c, next) => {
    c.set(
      "caller",
      c.req.header("x-caller")
        ? { userLogin: "operator", tenantId: c.req.header("x-tenant") ?? undefined }
        : null,
    );
    await next();
  });
  registerApiOperations(
    app,
    [
      probeOperation(
        "echo",
        "post",
        z.object({ value: z.string().min(1), count: z.number().int().default(1) }),
        z.object({ echoed: z.string(), count: z.number() }),
        handler,
      ),
      probeOperation(
        "list",
        "get",
        z.object({ limit: z.number().int().default(50) }),
        z.object({ limit: z.number() }),
        async (input) => ({ limit: input.limit }),
      ),
      probeOperation(
        "limited",
        "post",
        z.object({}),
        z.object({ ok: z.boolean() }),
        async () => ({ ok: true }),
        { limits: { rateLimit: { max: 1, windowMs: 60_000 }, maxInputBytes: 16 } },
      ),
      probeOperation(
        "tenant_scoped",
        "post",
        z.object({}),
        z.object({ ok: z.boolean() }),
        async () => ({ ok: true }),
        { context: { tenant: "required" } },
      ),
      probeOperation(
        "boom",
        "post",
        z.object({}),
        z.object({ ok: z.boolean() }),
        async () => {
          throw new Error("probe failure");
        },
      ),
    ],
    {
      tags: ["Probe"],
      errorSchema,
      readInput: readDoorInput,
      audit: (event) => auditEvents.push(event),
    },
  );
  return app;
}

describe("registerApiOperations (#8575)", () => {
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
    const handler = vi.fn(async (input: Record<string, unknown>) => ({
      echoed: input.value,
      count: input.count,
      undeclared: "stripped by output schema",
    }));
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
    expect(handler.mock.calls[0][0]).toEqual({ value: "hello", count: 1 });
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
    const op = probeOperation("dup", "get", z.object({}), z.object({}), async () => ({}));
    expect(() =>
      registerApiOperations(app, [op, op], {
        tags: ["Probe"],
        errorSchema,
        readInput: readDoorInput,
      }),
    ).toThrow(/duplicate declaration/);
  });
});

describe("Hono middleware gateway chain (#8769)", () => {
  const post = (app: ReturnType<typeof probeApp>, path: string, headers: Record<string, string> = {}, body = "{}") =>
    app.request(path, { method: "POST", headers: { "content-type": "application/json", "x-caller": "1", ...headers }, body }, {});

  it("rate limit from the definition refuses the second call with 429", async () => {
    const app = probeApp(async () => ({ echoed: "x", count: 1 }));
    expect((await post(app, "/api/v2/probe/limited")).status).toBe(200);
    const refused = await post(app, "/api/v2/probe/limited");
    expect(refused.status).toBe(429);
    expect(await refused.json()).toEqual({ ok: false, code: "rate_limited", error: "Rate limit exceeded." });
    expect(refused.headers.get("retry-after")).toBeTruthy();
  });

  it("input-size limit from the definition refuses oversized bodies with 413", async () => {
    const app = probeApp(async () => ({ echoed: "x", count: 1 }));
    const refused = await post(app, "/api/v2/probe/limited", {}, JSON.stringify({ padding: "x".repeat(64) }));
    expect(refused.status).toBe(413);
    expect((await refused.json()).code).toBe("payload_too_large");
  });

  it("tenant-required definition refuses a caller with no resolved tenant", async () => {
    const app = probeApp(async () => ({ echoed: "x", count: 1 }));
    const refused = await post(app, "/api/v2/probe/tenant_scoped");
    expect(refused.status).toBe(403);
    expect((await refused.json()).code).toBe("tenant_required");
    expect((await post(app, "/api/v2/probe/tenant_scoped", { "x-tenant": "t1" })).status).toBe(200);
  });

  it("audits exactly once per request and formats handler errors in the one envelope", async () => {
    const auditEvents: GatewayAuditEvent[] = [];
    const app = probeApp(async () => ({ echoed: "x", count: 1 }), auditEvents);
    const res = await post(app, "/api/v2/probe/boom");
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ ok: false, code: "internal_error", error: "probe failure" });
    expect(auditEvents).toEqual([
      { type: "probe.boom", operation: "api_probe_boom", caller: "operator", outcome: "error", status: 500 },
    ]);
  });
});

describe("SupraTik consumer parity (#8575)", () => {
  function tikApp() {
    const app = new OpenAPIHono<V2HonoEnv>();
    app.use("*", async (c, next) => {
      c.set("caller", c.req.header("x-caller") ? ({ login: "operator" } as never) : null);
      await next();
    });
    registerV2SupraTikRoutes(app);
    return app;
  }

  it("health operation keeps its path, auth refusal, and envelope", async () => {
    const app = tikApp();
    const refused = await app.request("/api/v2/tik/api_tik_health", {}, {} as never);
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
    expect(source).toContain("registerApiOperations");
    expect(source).toContain("SUPRATIK_OPERATIONS");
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
      c.set("caller", c.req.header("x-caller") ? ({ login: "operator" } as never) : null);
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
    expect(source).toContain("registerApiOperations");
    expect(source).toContain("SUPRATAP_OPERATIONS");
    expect(source).not.toContain("unauthenticated");
    expect(source).not.toContain("invalid_json");
    expect(source).not.toContain("inputSchema.parse");
    expect(source).not.toContain("outputSchema.parse");
    expect(source).not.toContain("createRoute");
  });
});

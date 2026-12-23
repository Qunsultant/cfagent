// @vitest-environment node
/**
 * Issue #1024 P2 — the one Hono adapter + handler contract.
 *
 * The contract: a handler is a framework-free function (ApiRequest in,
 * ApiResponse out). The adapter is the only framework touchpoint — it
 * mounts contract routes on one Hono (chanfana) app, resolves the auth
 * context once per request, validates JSON bodies from zod, maps errors
 * to the one coded shape, and merges the mounted routes into the served
 * spec. The proof route is GET /api/v2/me, ported verbatim from the old
 * router branch (deleted in this slice — clean cutover, no fallback).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
vi.mock("@cloudflare/ai-chat", () => ({ AIChatAgent: class {} }));
vi.mock("agents", () => ({ routeAgentRequest: async () => null, Agent: class {} }));
vi.mock("agents/mcp", () => ({ McpAgent: class {} }));
vi.mock("agents/x402", () => ({ withX402: (c: any) => c }));
import { z } from "zod";
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

vi.mock("@supra/sec/doors/resolveApiCaller", () => ({
  resolveApiCaller: vi.fn(),
}));

import { resolveApiCaller } from "@supra/sec/doors/resolveApiCaller";
import {
  createContractApp,
  handleContractApiRoutes,
  contractOpenApiDocument,
  type ContractRouteDef,
} from "../src/api/honoAdapter";
import { CONTRACT_ROUTES } from "../src/api/contractRoutes";
import { ROUTE_SCHEMAS } from "../src/api/routeSchemas";
import { getPlatformOpenApiDocument } from "../src/api/v2/platformApp";
import { ApiError } from "../src/api/handlerContract";

const SESSION_CALLER = {
  userLogin: "octocat",
  principalKind: "session" as const,
  session: {
    githubLogin: "octocat",
    githubName: "Octocat",
    githubAvatar: "https://avatars.test/octocat",
    createdAt: 1700000000000,
  },
};
const TOKEN_CALLER = {
  userLogin: "svc",
  principalKind: "service-token" as const,
  session: null,
};

const req = (
  method: string,
  path: string,
  body?: unknown,
  headers?: Record<string, string>,
) =>
  new Request(`https://agent.openaimp.com${path}`, {
    method,
    ...(body !== undefined
      ? {
          headers: { "content-type": "application/json", ...headers },
          body: JSON.stringify(body),
        }
      : { headers }),
  });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(resolveApiCaller).mockResolvedValue(SESSION_CALLER as never);
});

/** A probe handler: echoes what the adapter handed it, so the contract is observable. */
const echoDef: ContractRouteDef = {
  method: "GET",
  path: "/probe/:id",
  tags: ["Probe"],
  summary: "Probe",
  description: "Probe route (test only — never mounted in production).",
  responseSchema: z.looseObject({}),
  responseSchemaName: "Probe",
  responseDescription: "Probe echo.",
  auth: "required",
  handler: async (r) => ({
    status: 200,
    body: {
      login: r.auth.caller?.userLogin ?? null,
      kind: r.auth.caller?.principalKind ?? null,
      envMarker: (r.env as Record<string, unknown>).ADAPTER_PROBE ?? null,
      method: r.method,
      path: r.path,
      id: r.params.id ?? null,
      q: r.query.get("x"),
    },
  }),
};

const echoPostDef: ContractRouteDef = {
  method: "POST",
  path: "/probe",
  tags: ["Probe"],
  summary: "Probe post",
  description: "Probe POST route (test only).",
  requestSchema: z.object({ name: z.string() }),
  responseSchema: z.looseObject({}),
  responseSchemaName: "Probe",
  responseDescription: "Probe echo.",
  auth: "required",
  handler: async (r) => ({
    status: 200,
    body: { name: (r.body as { name: string }).name },
  }),
};

const probeApp = createContractApp([echoDef, echoPostDef]);

describe("the adapter resolves auth once and hands it to the handler (#1024 P2)", () => {
  it("passes the resolved caller, params, query, method, path, and env to the handler", async () => {
    const res = await probeApp.fetch(
      req("GET", "/probe/abc?x=1"),
      { ADAPTER_PROBE: "probe-env" } as never,
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      login: "octocat",
      kind: "session",
      envMarker: "probe-env",
      method: "GET",
      path: "/probe/abc",
      id: "abc",
      q: "1",
    });
    // Auth is resolved once per request, by the adapter — the handler never re-resolves it.
    expect(vi.mocked(resolveApiCaller).mock.calls.length).toBe(1);
  });

  it("answers 401 with the coded shape when a required route has no caller", async () => {
    vi.mocked(resolveApiCaller).mockResolvedValue(null);
    const res = await probeApp.fetch(req("GET", "/probe/abc"), {} as never);
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({
      ok: false,
      code: "unauthenticated",
      error: expect.stringContaining("user login"),
    });
  });

  it("lets an optional route run with a null caller", async () => {
    vi.mocked(resolveApiCaller).mockResolvedValue(null);
    const optionalApp = createContractApp([{ ...echoDef, auth: "optional" }]);
    const res = await optionalApp.fetch(req("GET", "/probe/abc"), {} as never);
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.login).toBeNull();
    expect(body.kind).toBeNull();
  });
});

describe("the adapter validates bodies from zod (#1024 P2)", () => {
  it("hands the validated body to the handler", async () => {
    const res = await probeApp.fetch(
      req("POST", "/probe", { name: "ada" }),
      {} as never,
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ name: "ada" });
  });

  it("refuses an invalid body with 400 invalid_request", async () => {
    const res = await probeApp.fetch(
      req("POST", "/probe", { name: 42 }),
      {} as never,
    );
    expect(res.status).toBe(400);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.ok).toBe(false);
    expect(body.code).toBe("invalid_request");
    expect(typeof body.error).toBe("string");
  });

  it("refuses malformed JSON with 400", async () => {
    const res = await probeApp.fetch(
      new Request("https://agent.openaimp.com/probe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{not json",
      }),
      {} as never,
    );
    expect(res.status).toBe(400);
    expect(((await res.json()) as Record<string, unknown>).code).toBe(
      "invalid_request",
    );
  });

  it("uses the route's own validation code when one is named", async () => {
    const codedApp = createContractApp([
      { ...echoPostDef, validationCode: "invalid_probe" },
    ]);
    const res = await codedApp.fetch(
      req("POST", "/probe", { name: 42 }),
      {} as never,
    );
    expect(res.status).toBe(400);
    expect(((await res.json()) as Record<string, unknown>).code).toBe(
      "invalid_probe",
    );
  });
});

describe("the adapter maps errors to the one coded shape (#1024 P2)", () => {
  it("maps ApiError to its code and status", async () => {
    const errApp = createContractApp([
      {
        ...echoDef,
        handler: async () => {
          throw new ApiError("not_found", 404, "No such probe.");
        },
      },
    ]);
    const res = await errApp.fetch(req("GET", "/probe/abc"), {} as never);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({
      ok: false,
      code: "not_found",
      error: "No such probe.",
    });
  });

  it("maps an unexpected throw to 500 internal_error", async () => {
    const errApp = createContractApp([
      {
        ...echoDef,
        handler: async () => {
          throw new Error("boom");
        },
      },
    ]);
    const res = await errApp.fetch(req("GET", "/probe/abc"), {} as never);
    expect(res.status).toBe(500);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.ok).toBe(false);
    expect(body.code).toBe("internal_error");
  });
});

describe("duplicate caller-status route removed (#7780)", () => {
  it("the contract table is empty and the adapter claims nothing", async () => {
    expect(CONTRACT_ROUTES).toEqual([]);
    const res = await handleContractApiRoutes(
      req("GET", "/api/v2/me"),
      {} as never,
      "/api/v2/me",
    );
    expect(res).toBeNull();
  });

  it("core late routes no longer dispatch the contract adapter", () => {
    const src = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), "..", "src", "server", "routes", "core.ts"),
      "utf8",
    );
    expect(src).not.toContain("handleContractApiRoutes");
  });
});

describe("one registry (#1024 P2)", () => {
  it("every contract route's response schema is the registry's schema, by name", () => {
    for (const def of CONTRACT_ROUTES) {
      expect(
        def.responseSchemaName in ROUTE_SCHEMAS,
        `${def.path}: ${def.responseSchemaName} is not a ROUTE_SCHEMAS key`,
      ).toBe(true);
      expect(ROUTE_SCHEMAS[def.responseSchemaName]).toBe(def.responseSchema);
    }
  });
});

describe("no framework in handlers (#1024 P2)", () => {
  it("no file under src/api/handlers/ imports hono, chanfana, or @scalar", () => {
    const root = join(
      dirname(fileURLToPath(import.meta.url)),
      "..",
      "src",
      "api",
      "handlers",
    );
    // #7780: the sole handler (me) is archived with its route; the
    // directory may be absent or empty.
    let files: string[] = [];
    try {
      files = readdirSync(root).filter((f) => f.endsWith(".ts"));
    } catch {
      files = [];
    }
    for (const file of files) {
      const src = readFileSync(join(root, file), "utf8");
      for (const banned of ['"hono"', "'hono'", '"chanfana"', "'chanfana'", "@scalar"]) {
        expect(src, `${file} imports ${banned}`).not.toContain(banned);
      }
    }
  });
});

describe("no fallback to the old router (#1024 P2)", () => {
  it("the old duplicate branch is gone from the SupraSec auth handlers", () => {
    const src = readFileSync(
      join(
        dirname(fileURLToPath(import.meta.url)),
        "..",
        "src",
        "supra",
        "suprasec",
        "doors",
        "authHandlers.ts",
      ),
      "utf8",
    );
    expect(src).not.toContain('"/api/' + 'me"');
  });
});

describe("the platform document (#7706/#7780)", () => {
  it("adapter document is empty; platform carries /api/v2/me with a schema-bearing 200", () => {
    // #7780: contract table empty (duplicate caller-status route
    // removed); #7706: the one platform document is the spec.
    const doc = contractOpenApiDocument();
    expect(Object.keys(doc.paths)).toEqual([]);
    const spec = getPlatformOpenApiDocument();
    const paths = spec.paths as Record<string, Record<string, any>>;
    expect(paths["/api/" + "me"]).toBeUndefined();
    const me = paths["/api/v2/me"].get;
    expect(me).toBeDefined();
    expect(me.responses["200"]).toBeDefined();
    expect(me.responses["200"].content["application/json"].schema.$ref).toBe(
      "#/components/schemas/V2MeResponse",
    );
    expect(JSON.stringify(me)).not.toContain("not yet specified");
  });
});

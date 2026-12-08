/**
 * Issue #1024 P2 — the one Hono adapter + handler contract.
 *
 * The contract: a handler is a framework-free function (ApiRequest in,
 * ApiResponse out). The adapter is the only framework touchpoint — it
 * mounts contract routes on one Hono (chanfana) app, resolves the auth
 * context once per request, validates JSON bodies from zod, maps errors
 * to the one coded shape, and merges the mounted routes into the served
 * spec. The proof route is GET /api/me, ported verbatim from the old
 * router branch (deleted in this slice — clean cutover, no fallback).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { z } from "zod";
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

vi.mock("../src/server/resolveApiCaller", () => ({
  resolveApiCaller: vi.fn(),
}));

import { resolveApiCaller } from "../src/server/resolveApiCaller";
import {
  createContractApp,
  handleContractApiRoutes,
  contractOpenApiDocument,
  type ContractRouteDef,
} from "../src/api/honoAdapter";
import { CONTRACT_ROUTES } from "../src/api/contractRoutes";
import { ROUTE_SCHEMAS } from "../src/api/routeSchemas";
import {
  buildOpenApiSpec,
  contractPaths,
  CONTRACT_SPEC_PATHS,
} from "../src/security/openapiSpec";
import { handleCoreLateRoutes } from "../src/server/routes/core";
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

describe("GET /api/me through the adapter (#1024 P2, proof route)", () => {
  it("returns the session's fields for an authenticated caller", async () => {
    const res = await handleContractApiRoutes(
      req("GET", "/api/me"),
      {} as never,
      "/api/me",
    );
    expect(res).not.toBeNull();
    expect(res!.status).toBe(200);
    const body = (await res!.json()) as Record<string, unknown>;
    expect(body.authenticated).toBe(true);
    expect(body.login).toBe("octocat");
    expect(body.name).toBe("Octocat");
    expect(body.avatar).toBe("https://avatars.test/octocat");
    expect("internalUserId" in body).toBe(false);
  });

  it("returns { authenticated: false } with 200 when no caller resolves", async () => {
    vi.mocked(resolveApiCaller).mockResolvedValue(null);
    const res = await handleContractApiRoutes(
      req("GET", "/api/me"),
      {} as never,
      "/api/me",
    );
    expect(res!.status).toBe(200);
    expect(await res!.json()).toEqual({ authenticated: false });
  });

  it("returns { authenticated: false } for a service-token caller (no session)", async () => {
    vi.mocked(resolveApiCaller).mockResolvedValue(TOKEN_CALLER as never);
    const res = await handleContractApiRoutes(
      req("GET", "/api/me"),
      {} as never,
      "/api/me",
    );
    expect(res!.status).toBe(200);
    expect(await res!.json()).toEqual({ authenticated: false });
  });
});

describe("the mount (#1024 P2)", () => {
  it("returns null for a path no contract route defines, so dispatch falls through", async () => {
    const res = await handleContractApiRoutes(
      req("GET", "/api/other"),
      {} as never,
      "/api/other",
    );
    expect(res).toBeNull();
  });

  it("claims /api/me in handleCoreLateRoutes, before the DO fallthrough", async () => {
    const res = await handleCoreLateRoutes(
      req("GET", "/api/me"),
      { ENVIRONMENT: "TEST" } as never,
      new URL("https://agent.openaimp.com/api/me"),
      "/api/me",
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.authenticated).toBe(true);
    expect(body.login).toBe("octocat");
  });
});

describe("one registry (#1024 P2)", () => {
  it("every contract route's response schema is the registry's schema, by name", () => {
    expect(CONTRACT_ROUTES.length).toBeGreaterThan(0);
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
    const files = readdirSync(root).filter((f) => f.endsWith(".ts"));
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const src = readFileSync(join(root, file), "utf8");
      for (const banned of ['"hono"', "'hono'", '"chanfana"', "'chanfana'", "@scalar"]) {
        expect(src, `${file} imports ${banned}`).not.toContain(banned);
      }
    }
  });
});

describe("no fallback to the old router (#1024 P2)", () => {
  it("the old /api/me branch is gone from src/server/routes/auth.ts", () => {
    const src = readFileSync(
      join(
        dirname(fileURLToPath(import.meta.url)),
        "..",
        "src",
        "server",
        "routes",
        "auth.ts",
      ),
      "utf8",
    );
    expect(src).not.toContain('"/api/me"');
  });
});

describe("the spec merge (#1024 P2)", () => {
  it("the adapter document carries /api/me, and the merge keeps the MeResponse $ref", () => {
    const doc = contractOpenApiDocument();
    expect(Object.keys(doc.paths)).toContain("/api/me");
    const merged = contractPaths();
    expect(Object.keys(merged)).toContain("/api/me");
    const spec = buildOpenApiSpec();
    const paths = spec.paths as Record<string, Record<string, any>>;
    const me = paths["/api/me"].get;
    expect(me).toBeDefined();
    expect(me.responses["200"].content["application/json"].schema.$ref).toBe(
      "#/components/schemas/MeResponse",
    );
    expect(paths["/api/me"].description).not.toContain(
      "schema: not yet specified",
    );
    expect(paths["/api/me"].description).toContain("@hono/zod-openapi");
    expect(me.description).toContain("Returns the caller's session status");
    expect([...CONTRACT_SPEC_PATHS].sort()).toEqual(["/api/me"]);
  });
});

// @vitest-environment node
/**
 * Issue #6801 — Scalar docs at /api/docs (Swagger retired).
 *
 * GET /api/docs serves the Scalar API Reference listing ALL platform APIs
 * (the platform-wide spec from buildOpenApiSpec(), operations grouped by
 * API family tag), rendered by the installed @scalar/hono-api-reference
 * library — no custom docs UI, no Swagger. The /openapi.json surface is
 * unchanged (same paths, same schemas); only prose descriptions that
 * said "Swagger" now say "Scalar". Gating stays in the Worker branch
 * (src/server/routes/core.ts): 401 unauthenticated, 405 non-GET.
 */
import { describe, it, expect, vi } from "vitest";
vi.mock("@cloudflare/ai-chat", () => ({ AIChatAgent: class {} }));
vi.mock("agents", () => ({ routeAgentRequest: async () => null, Agent: class {} }));
vi.mock("agents/mcp", () => ({ McpAgent: class {} }));
vi.mock("agents/x402", () => ({ withX402: (c: any) => c }));
import {
  PLATFORM_DOCS_PATH,
  PLATFORM_SCALAR_TITLE,
  handlePlatformDocsRoutes,
  platformScalarDocument,
  tagForApiPath,
} from "../src/api/platformDocsApp";
import { getPlatformOpenApiDocument } from "../src/api/v2/platformApp";

const HTTP_METHODS = ["get", "post", "put", "patch", "delete"] as const;

function operationsOf(doc: Record<string, unknown>): Array<{ path: string; method: string; op: Record<string, unknown> }> {
  const out: Array<{ path: string; method: string; op: Record<string, unknown> }> = [];
  const paths = doc.paths as Record<string, Record<string, unknown>>;
  for (const [path, item] of Object.entries(paths)) {
    for (const m of HTTP_METHODS) {
      const op = item[m];
      if (op && typeof op === "object") out.push({ path, method: m, op: op as Record<string, unknown> });
    }
  }
  return out;
}

describe("tagForApiPath (issue #6801)", () => {
  it("maps representative paths to their API family (docs/architecture/application/api-domains.md)", () => {
    expect(tagForApiPath("/api/market-data/screen")).toBe("Market data & screens");
    expect(tagForApiPath("/api/reports")).toBe("Market data & screens");
    expect(tagForApiPath("/api/schedules")).toBe("Schedules, jobs & runs");
    expect(tagForApiPath("/api/jobs/123")).toBe("Schedules, jobs & runs");
    expect(tagForApiPath("/api/iaaa/overview")).toBe("Access & identity");
    expect(tagForApiPath("/api/governance/memberships")).toBe("Access & identity");
    expect(tagForApiPath("/auth/login")).toBe("Auth & public");
    expect(tagForApiPath("/api/public/status")).toBe("Auth & public");
    expect(tagForApiPath("/api/payments/agentic/commercial/products")).toBe("Commercial, billing & payments");
    expect(tagForApiPath("/api/platform-tenants")).toBe("Commercial, billing & payments");
    expect(tagForApiPath("/api/admin/platform-users")).toBe("Commercial, billing & payments");
    expect(tagForApiPath("/api/trading/orders")).toBe("Trading & brokerage");
    expect(tagForApiPath("/api/etrade/accounts")).toBe("Trading & brokerage");
    expect(tagForApiPath("/api/mcp/catalog")).toBe("MCP, agents & chat");
    expect(tagForApiPath("/api/nlq")).toBe("MCP, agents & chat");
    expect(tagForApiPath("/api/saga/start")).toBe("Saga");
    expect(tagForApiPath("/api/social/accounts")).toBe("Messaging & social");
    expect(tagForApiPath("/api/privacy/export")).toBe("Privacy, user & personal");
    expect(tagForApiPath("/api/me")).toBe("Privacy, user & personal");
    expect(tagForApiPath("/api/telemetry/events")).toBe("Observability & ops");
    expect(tagForApiPath("/api/api-keys")).toBe("Observability & ops");
    expect(tagForApiPath("/openapi.json")).toBe("Meta & docs");
    expect(tagForApiPath("/api/docs")).toBe("Meta & docs");
    expect(tagForApiPath("/health")).toBe("Meta & docs");
  });

  it("falls back to Meta & docs for an unmapped path", () => {
    expect(tagForApiPath("/api/something-new")).toBe("Meta & docs");
  });
});

describe("platformScalarDocument (issue #6801)", () => {
  it("is the platform document with the Scalar info block (#7706)", async () => {
    const doc = (await platformScalarDocument()) as {
      openapi: string;
      info: { title: string; version: string };
      paths: Record<string, unknown>;
    };
    expect(doc.openapi).toMatch(/^3\./);
    expect(doc.info.title).toBeTruthy();
    expect(doc.info.version).toBeTruthy();
    // Same surface as /openapi.json: tags are the only addition.
    expect(Object.keys(doc.paths).sort()).toEqual(
      Object.keys(getPlatformOpenApiDocument().paths as Record<string, unknown>).sort(),
    );
  });

  it("tags every operation once, by family, and keeps the hunt's own tag", async () => {
    const doc = await platformScalarDocument();
    const ops = operationsOf(doc);
    expect(ops.length).toBeGreaterThan(200);
    for (const { path, method, op } of ops) {
      expect(Array.isArray(op.tags), `${path} ${method} has no tags`).toBe(true);
      expect((op.tags as unknown[]).length, `${path} ${method} tag count`).toBe(1);
    }
    const hunt = ops.filter((o) => o.path.startsWith("/api/opportunity-hunt/"));
    expect(hunt.length).toBe(3);
    for (const o of hunt) expect(o.op.tags).toEqual(["Opportunity Hunt"]);
    const me = ops.find((o) => o.path === "/api/me" && o.method === "get");
    expect(me!.op.tags).toEqual(["Privacy, user & personal"]);
    const screen = ops.find((o) => o.path === "/api/market-data/screen" && o.method === "post");
    expect(screen!.op.tags).toEqual(["Market data & screens"]);
  });

  it("contains no Swagger marker anywhere", async () => {
    const doc = await platformScalarDocument();
    expect(JSON.stringify(doc).toLowerCase()).not.toContain("swagger");
  });
});

describe("handlePlatformDocsRoutes (issue #6801)", () => {
  it("serves the Scalar page with the platform surface inline", async () => {
    const res = await handlePlatformDocsRoutes(
      new Request(`https://agent.openaimp.com${PLATFORM_DOCS_PATH}`),
      {} as never,
      PLATFORM_DOCS_PATH,
    );
    expect(res).not.toBeNull();
    expect(res!.status).toBe(200);
    expect(res!.headers.get("content-type")).toContain("text/html");
    const html = await res!.text();
    expect(html).toContain(`<title>${PLATFORM_SCALAR_TITLE}</title>`);
    expect(html).toContain("createApiReference");
    // Platform surface, not just the hunt: the pilot, a stock route,
    // and the hunt's routes are all in the embedded document.
    for (const p of ["/api/me", "/api/market-data/screen", "/api/opportunity-hunt/run"]) {
      expect(html).toContain(p);
    }
    expect(html.toLowerCase()).not.toContain("swagger");
  });

  it("returns null for any other path", async () => {
    expect(
      await handlePlatformDocsRoutes(
        new Request("https://agent.openaimp.com/api/me"),
        {} as never,
        "/api/me",
      ),
    ).toBeNull();
    expect(
      await handlePlatformDocsRoutes(
        new Request("https://agent.openaimp.com/openapi.json"),
        {} as never,
        "/openapi.json",
      ),
    ).toBeNull();
  });
});

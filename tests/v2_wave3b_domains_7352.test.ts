import { describe, expect, it, vi } from "vitest";
vi.mock("@cloudflare/ai-chat", () => ({ AIChatAgent: class MockAIChatAgent {} }));
vi.mock("agents", () => ({ routeAgentRequest: async () => null, Agent: class MockAgent {} }));
vi.mock("agents/mcp", () => ({ McpAgent: class MockMcpAgent {} }));
vi.mock("agents/x402", () => ({ withX402: (cls: any) => cls }));
import { renderToStaticMarkup } from "react-dom/server";
import React from "react";
import { createPlatformApiClient } from "../src/client/v2/apiClient";
import { Table } from "../src/client/components/ui/Table";
import worker from "../src/server";
import { getPlatformOpenApiDocument } from "../src/api/v2/platformApp";

function createTestEnv(): never {
  return {
    SESSION_SECRET: "test-secret",
    AI: { run: async () => ({ response: "ok" }) },
  } as unknown as never;
}

describe("Unified OpenAPIHono Wave 3B Domains #1-#11 & MCP mounts (#7347 / #7352)", () => {
  it("generates an OpenAPI 3.1 document spanning /api/v2/*, MCP, and all 11 API domains with zero not-yet-specified gaps", () => {
    const doc = getPlatformOpenApiDocument() as {
      openapi: string;
      paths: Record<string, Record<string, unknown>>;
    };
    expect(doc.openapi).toBe("3.1.0");
    // Spot-check all 11 domains + v2 + MCP
    expect(doc.paths["/api/v2/health"]?.get).toBeDefined();
    expect(doc.paths["/api/v2/mcp/catalog"]?.get).toBeDefined();
    // #7838: legacy /api/screener/screens retired; the v2 screener door is the screens operation.
    expect(doc.paths["/api/v2/screener/screens"]?.post).toBeDefined();
    expect(doc.paths["/api/reports"]?.get).toBeDefined();
    expect(doc.paths["/api/schedules"]?.get).toBeUndefined(); // legacy schedules routes archived (#7865)
    expect(doc.paths["/api/jobs"]?.get).toBeUndefined(); // legacy schedules/jobs routes archived (#7865)
    expect(doc.paths["/api/v2/sec/iaaa/overview"]?.get).toBeDefined();
    expect(doc.paths["/api/v2/sec/public/status"]?.get).toBeDefined();
    expect(doc.paths["/api/categories"]?.get).toBeDefined();
    expect(doc.paths["/api/broker/gate"]?.get).toBeDefined();
    expect(doc.paths["/api/enrichment/status"]?.get).toBeDefined();
    expect(doc.paths["/api/saga/journey-gates"]?.get).toBeDefined();
    expect(doc.paths["/api/v2/pub/social-briefs"]?.get).toBeDefined();
    expect(doc.paths["/api/privacy/status"]?.get).toBeDefined();
    expect(doc.paths["/api/v2/me"]?.get).toBeDefined();
    expect(doc.paths["/api/telemetry/summary"]?.get).toBeDefined();
    expect(doc.paths["/health"]?.get).toBeDefined();
    expect(Object.keys(doc.paths).length).toBeGreaterThanOrEqual(200);
    expect(JSON.stringify(doc)).not.toContain("not yet specified");
  });

  it("routes /mcp/v2, /api/v2/mcp/catalog, and /mcp/scanner through OpenAPIHono with identical auth and CORS parity", async () => {
    const env = createTestEnv();

    const catalogRes = await worker.fetch(new Request("https://example.test/api/v2/mcp/catalog"), env);
    expect(catalogRes.status).toBe(401);

    const mcpOpt = await worker.fetch(
      new Request("https://example.test/mcp/v2", { method: "OPTIONS", headers: { Origin: "http://localhost:8787", "Access-Control-Request-Method": "POST" } }),
      env,
    );
    expect(mcpOpt.status).toBe(204);
    expect(mcpOpt.headers.get("access-control-allow-origin")).toBe("http://localhost:8787");

    const mcpGet = await worker.fetch(new Request("https://example.test/mcp/v2"), env);
    expect(mcpGet.status).toBe(401);

    const scannerGet = await worker.fetch(new Request("https://example.test/mcp/scanner"), env);
    expect(scannerGet.status).toBe(200);
  });

  it("dispatches all 11 domains through OpenAPIHono preserving exact unauthenticated/public HTTP semantics", async () => {
    const env = createTestEnv();

    const checks: Array<[string, string, number]> = [
      ["POST", "/api/v2/screener/screens", 401], // #7838 v2 door (legacy retired)
      ["GET", "/api/reports", 401],
      ["POST", "/api/retrieval/populate-market-graph", 503],
      ["GET", "/api/schedule/goals", 401],
      ["GET", "/api/schedules", 401],
      ["GET", "/api/jobs", 401],
      ["GET", "/api/v2/sec/iaaa/overview", 401],
      ["POST", "/api/v2/sec/iaaa/access-request", 401],
      ["GET", "/api/v2/sec/iaaa/delegations", 401],
      ["GET", "/.well-known/oauth-client-id-metadata-document", 200],
      ["GET", "/api/v2/sec/public/status", 200],
      ["POST", "/api/v2/sec/public/connect", 401],
      ["GET", "/api/categories", 401],
      ["GET", "/api/broker/gate", 401],
      ["GET", "/api/enrichment/status", 401],
      ["GET", "/api/saga/journey-gates", 401],
      ["GET", "/api/v2/pub/social-briefs", 401],
      ["GET", "/api/privacy/status", 401],
      ["GET", "/api/v2/me", 200],
      ["GET", "/api/telemetry/summary", 401],
      ["GET", "/health", 200],
    ];

    for (const [method, path, expectedStatus] of checks) {
      const res = await worker.fetch(
        new Request(`https://example.test${path}`, {
          method,
          ...(method === "POST"
            ? { headers: { "Content-Type": "application/json" }, body: "{}" }
            : {}),
        }),
        env,
      );
      expect(res.status, `${method} ${path}`).toBe(expectedStatus);
    }
  });

  it("serves full 299-path platform OpenAPI 3.1 doc on /api/v2/openapi.json, powers openapi-fetch client, and renders Table via @tanstack/react-table", async () => {
    const env = createTestEnv();
    const specRes = await worker.fetch(new Request("https://example.test/api/v2/openapi.json"), env);
    expect(specRes.status).toBe(200);
    const specJson = (await specRes.json()) as { openapi: string; paths: Record<string, unknown> };
    expect(specJson.openapi).toBe("3.1.0");
    expect(Object.keys(specJson.paths).length).toBeGreaterThanOrEqual(290);
    expect(JSON.stringify(specJson)).not.toContain("not yet specified");

    const client = createPlatformApiClient({
      baseUrl: "https://example.test",
      fetch: (req) => worker.fetch(req as never, env),
    });
    const healthRes = await client.GET("/api/v2/health");
    expect(healthRes.response.status).toBe(200);
    expect(healthRes.data?.ok).toBe(true);

    const html = renderToStaticMarkup(
      React.createElement(Table<{ id: string; label: string }>, {
        columns: [
          { key: "id", header: "ID", render: (r) => r.id },
          { key: "label", header: "Label", render: (r) => r.label },
        ],
        rows: [{ id: "1", label: "SupraFlo" }],
        rowKey: (r) => r.id,
      }),
    );
    expect(html).toContain("ui-table");
    expect(html).toContain("SupraFlo");
  });
});

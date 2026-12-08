import { describe, expect, it, vi } from "vitest";
vi.mock("@cloudflare/ai-chat", () => ({ AIChatAgent: class MockAIChatAgent {} }));
vi.mock("agents", () => ({ routeAgentRequest: async () => null, Agent: class MockAgent {} }));
vi.mock("agents/mcp", () => ({ McpAgent: class MockMcpAgent {} }));
vi.mock("agents/x402", () => ({ withX402: (cls: any) => cls }));
import worker from "../src/server";
import { getPlatformOpenApiDocument } from "../src/api/v2/platformApp";

function createTestEnv(): never {
  return {
    SESSION_SECRET: "test-secret",
    SESSION_STORE: { get: async () => null, put: async () => {}, delete: async () => {} },
    AI: { run: async () => ({ response: "ok" }) },
  } as unknown as never;
}

describe("Unified OpenAPIHono Wave 3B domains & MCP mounts (#7347 / #7352)", () => {
  it("generates an OpenAPI 3.1 document spanning /api/v2/*, MCP, Market Data, Schedules, and IAAA with zero not-yet-specified gaps", () => {
    const doc = getPlatformOpenApiDocument() as {
      openapi: string;
      paths: Record<string, Record<string, unknown>>;
    };
    expect(doc.openapi).toBe("3.1.0");
    expect(doc.paths["/api/v2/health"]?.get).toBeDefined();
    expect(doc.paths["/api/mcp/catalog"]?.get).toBeDefined();
    expect(doc.paths["/api/market-data/screen"]?.post).toBeDefined();
    expect(doc.paths["/api/reports"]?.get).toBeDefined();
    expect(doc.paths["/api/schedules"]?.get).toBeDefined();
    expect(doc.paths["/api/jobs"]?.get).toBeDefined();
    expect(doc.paths["/api/iaaa/overview"]?.get).toBeDefined();
    expect(doc.paths["/api/governance/seed-halt"]?.post).toBeDefined();
    expect(JSON.stringify(doc)).not.toContain("not yet specified");
  });

  it("routes /mcp, /api/mcp, /api/mcp/catalog, and /mcp/scanner through OpenAPIHono with identical auth and CORS parity", async () => {
    const env = createTestEnv();

    const catalogRes = await worker.fetch(new Request("https://example.test/api/mcp/catalog"), env);
    expect(catalogRes.status).toBe(401);

    const mcpOpt = await worker.fetch(
      new Request("https://example.test/mcp", { method: "OPTIONS" }),
      env,
    );
    expect(mcpOpt.status).toBe(200);
    expect(mcpOpt.headers.get("access-control-allow-origin")).toBe("*");

    const mcpGet = await worker.fetch(new Request("https://example.test/mcp"), env);
    expect(mcpGet.status).toBe(401);

    const scannerGet = await worker.fetch(new Request("https://example.test/mcp/scanner"), env);
    expect(scannerGet.status).toBe(200);
  });

  it("dispatches Market Data, Schedules/Jobs, and IAAA routes through OpenAPIHono preserving exact unauthenticated semantics", async () => {
    const env = createTestEnv();

    const checks: Array<[string, string, number]> = [
      ["POST", "/api/market-data/screen", 401],
      ["GET", "/api/reports", 401],
      ["POST", "/api/retrieval/populate-market-graph", 503],
      ["GET", "/api/schedule/goals", 401],
      ["GET", "/api/schedules", 401],
      ["GET", "/api/jobs", 401],
      ["GET", "/api/iaaa/overview", 401],
      ["POST", "/api/iaaa/access-request", 401],
      ["GET", "/api/iaaa/delegations", 401],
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
});

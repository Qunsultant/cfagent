// @vitest-environment node
/**
 * Issue #7835 — stock screener SupraVia reference implementation pin.
 * One definition per operation in src/supra/suprares/doors/ generates
 * route + MCP tool schema + OpenAPI + catalogue; response projection
 * strips undeclared fields; no hand schema / second catalogue entry
 * for screener operations elsewhere.
 */
import { describe, it, expect, vi } from "vitest";

vi.mock("@cloudflare/ai-chat", () => ({ AIChatAgent: class MockAIChatAgent {} }));
vi.mock("agents", () => ({ routeAgentRequest: async () => null, Agent: class MockAgent {} }));
vi.mock("agents/mcp", () => ({ McpAgent: class MockMcpAgent {} }));
vi.mock("agents/x402", () => ({ withX402: (cls: any) => cls }));
import { readFileSync } from "node:fs";
import {
  SCREENER_OPERATIONS,
  registerScreenerRoutes,
  SCREENER_MCP_TOOL_METADATA,
  screenerCatalogue,
  projectScreenerResponse,
} from "../src/supra/suprares/doors/screenerRoutes";
import {
  ScreenerPresetSchema,
  StockScreenResponseSchema,
  RunStockScreenInputSchema,
} from "../src/supra/suprares/doors/screenerSchemas";
import { getPlatformOpenApiDocument } from "../src/api/v2/platformApp";
import { createDomainOpenApiApp } from "../src/api/v2/routes/domainBridge";
import { zodSchemaToJsonSchema } from "../src/api/commercialSchemas";

const EXPECTED = [
  "POST /api/v2/screener/screens",
  "GET /api/v2/screener/screens",
  "GET /api/v2/screener/presets",
  "POST /api/v2/screener/presets",
  "DELETE /api/v2/screener/presets/{id}",
  "POST /api/v2/screener/report:regenerate",
  "GET /api/v2/screener/report.pdf",
  "GET /api/v2/screener/report.xlsx",
  "GET /api/v2/screener/report.csv",
  "GET /api/v2/screener/runs/latest",
  "GET /api/v2/screener/runs/{runId}",
  "GET /api/v2/screener/runs",
  "GET /api/v2/screener/tasks",
];

describe("screener reference implementation (#7835)", () => {
  it("defines exactly the 13 operations once, in SupraRes doors", () => {
    expect(SCREENER_OPERATIONS.map((o) => `${o.method.toUpperCase()} ${o.path}`)).toEqual(EXPECTED);
    expect(new Set(SCREENER_OPERATIONS.map((o) => o.id)).size).toBe(13);
  });

  it("generated catalogue is the definitions, nothing hand-added", () => {
    expect(screenerCatalogue().map((e) => `${e.method} ${e.path}`)).toEqual(EXPECTED);
    for (const file of ["src/client/iaaaEndpointCatalog.ts", "src/client/restEndpointOverlay.ts"]) {
      const src = readFileSync(file, "utf8");
      for (const p of ["/api/v2/screener/screens", "/api/v2/screener/presets", "/api/v2/screener/runs/latest"]) {
        expect(src, `${file} hand-lists ${p}`).not.toContain(`"${p}"`);
      }
    }
  });

  it("OpenAPI carries every defined operation", () => {
    const doc = getPlatformOpenApiDocument() as { paths: Record<string, Record<string, unknown>> };
    for (const op of SCREENER_OPERATIONS) {
      expect(doc.paths[op.path]?.[op.method], `${op.method} ${op.path}`).toBeDefined();
    }
  });

  it("MCP mcp_screener_* tools are generated from the one registry", () => {
    for (const op of SCREENER_OPERATIONS) {
      expect(op.apiName).toBe(`api_${op.name}`);
      expect(op.mcpName).toBe(`mcp_${op.name}`);
      expect(op.path.startsWith("/api/v2/screener/")).toBe(true);
    }
    expect(SCREENER_MCP_TOOL_METADATA.map((t) => t.name)).toEqual(SCREENER_OPERATIONS.map((o) => o.mcpName));
    expect(zodSchemaToJsonSchema(RunStockScreenInputSchema)).toBeDefined();
  });

  it("runtime dispatch: every documented door answers, none 404s (#7924 lesson)", async () => {
    const app = createDomainOpenApiApp();
    registerScreenerRoutes(app as never);
    for (const op of SCREENER_OPERATIONS) {
      const path = op.path.replace("{id}", "preset-1");
      const res = await app.request(path, { method: op.method.toUpperCase() }, {} as never);
      expect(res.status, `${op.method.toUpperCase()} ${path}`).not.toBe(404);
    }
  });

  it("preset schema is a drizzle-zod projection: raw row fields never surface", () => {
    const parsed = ScreenerPresetSchema.parse({
      id: "p1", name: "n", assetClass: "stocks", criteria: { sector: "Tech" },
      createdAt: "2026-12-16T00:00:00.000Z", updatedAt: "2026-12-16T00:00:00.000Z",
      userLogin: "alice", tenantId: "t1", criteriaJson: "{}",
    });
    expect(parsed).not.toHaveProperty("userLogin");
    expect(parsed).not.toHaveProperty("tenantId");
    expect(parsed).not.toHaveProperty("criteriaJson");
  });

  it("response projection strips undeclared fields", () => {
    const out = projectScreenerResponse("presets_list", {
      presets: [{ id: "p1", name: "n", assetClass: "stocks", criteria: {}, createdAt: "2026-12-16T00:00:00.000Z", updatedAt: "2026-12-16T00:00:00.000Z", userLogin: "alice" }],
      secret: "x",
    }) as { presets: Array<Record<string, unknown>> };
    expect(out).not.toHaveProperty("secret");
    expect(out.presets[0]).not.toHaveProperty("userLogin");
    const screen = StockScreenResponseSchema.parse({ universe: "NASDAQ100", provider: "yahoo", totalScanned: 1, matchedCount: 1, opportunities: [], stocks: [], internal: 1 });
    expect(screen).not.toHaveProperty("internal");
  });

  it("no hand screener schema remains in routeSchemas/domainSchemas/marketDataRoutes", () => {
    for (const file of ["src/api/routeSchemas.ts", "src/api/v2/domainSchemas.ts", "src/api/v2/routes/marketDataRoutes.ts"]) {
      const src = readFileSync(file, "utf8");
      for (const name of ["StockScreenRequestSchema", "ScreenerDoorResponseSchema", "MarketScreenQuerySchema", "wrapBrokerScreener"]) {
        expect(src, `${file} still defines/uses ${name}`).not.toContain(name);
      }
    }
  });

  it("latest/history/tasks identity is not read from a caller header", () => {
    const src = readFileSync("src/supra/suprares/doors/screenerRoutes.ts", "utf8");
    expect(src).not.toContain('headers.get("x-user-login")');
    expect(src).toContain("resolveApiCaller");
  });
});

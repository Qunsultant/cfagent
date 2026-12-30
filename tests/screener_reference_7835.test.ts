// @vitest-environment node
/**
 * Issue #7835 — stock screener SupraVia reference implementation pin.
 * One definition per operation in src/supra/suprares/doors/ generates
 * route + MCP tool schema + OpenAPI + catalogue; response projection
 * strips undeclared fields; no hand schema / second catalogue entry
 * for screener operations elsewhere.
 */
import { describe, it, expect, vi } from "vitest";

vi.mock("@cloudflare/ai-chat", () => ({
  AIChatAgent: class MockAIChatAgent {},
}));
vi.mock("agents", () => ({
  routeAgentRequest: async () => null,
  Agent: class MockAgent {},
}));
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
  ScreenerScreenRunInputSchema,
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
  "POST /api/v2/screener/reports:regenerate",
  "GET /api/v2/screener/reports.pdf",
  "GET /api/v2/screener/reports.xlsx",
  "GET /api/v2/screener/reports.csv",
  "GET /api/v2/screener/runs",
  "GET /api/v2/screener/runs/{runId}",
  "GET /api/v2/screener/runs",
  "GET /api/v2/screener/tasks",
];

describe("screener reference implementation (#7835)", () => {
  it("defines exactly the 13 operations once, in SupraRes doors", () => {
    expect(SCREENER_OPERATIONS.map((o) => `${o.method.toUpperCase()} ${o.path}`)).toEqual(EXPECTED);
    expect(new Set(SCREENER_OPERATIONS.map((o) => o.id)).size).toBe(13);
    expect(SCREENER_OPERATIONS.every((o) => o.mcpTool === `mcp_${o.name}`)).toBe(true);
    expect(
      SCREENER_OPERATIONS.every(
        (o) => o.access.persona && o.access.audience.length > 0 && o.access.scope,
      ),
    ).toBe(true);
  });

  it("generated catalogue is the definitions, nothing hand-added", () => {
    expect(screenerCatalogue().map((e) => `${e.method} ${e.path}`)).toEqual(EXPECTED);
    for (const file of ["src/supra/supraexp/hubs/exphub/security/iaaaEndpointCatalog.ts", "src/client/restEndpointOverlay.ts"]) {
      const src = readFileSync(file, "utf8");
      for (const p of [
        "/api/v2/screener/screens",
        "/api/v2/screener/presets",
        "/api/v2/screener/runs",
      ]) {
        expect(src, `${file} hand-lists ${p}`).not.toContain(`"${p}"`);
      }
    }
  });

  it("OpenAPI carries every defined operation", () => {
    const doc = getPlatformOpenApiDocument() as {
      paths: Record<string, Record<string, unknown>>;
    };
    for (const op of SCREENER_OPERATIONS) {
      expect(doc.paths[op.path]?.[op.method], `${op.method} ${op.path}`).toBeDefined();
    }
    expect(doc.paths["/api/screener/screens"]).toBeUndefined();
  });

  it("MCP mcp_screener_* tools are generated from the one registry", () => {
    for (const op of SCREENER_OPERATIONS) {
      expect(op.id).toBe(`api_${op.name}`);
      expect(op.mcpTool).toBe(`mcp_${op.name}`);
      expect(op.path.startsWith("/api/v2/screener/")).toBe(true);
    }
    expect(SCREENER_MCP_TOOL_METADATA.map((t) => t.name)).toEqual(
      SCREENER_OPERATIONS.map((o) => o.mcpTool),
    );
    expect(zodSchemaToJsonSchema(ScreenerScreenRunInputSchema)).toBeDefined();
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
      id: "p1",
      name: "n",
      assetClass: "stocks",
      criteria: { sector: "Tech" },
      createdAt: "2026-12-16T00:00:00.000Z",
      updatedAt: "2026-12-16T00:00:00.000Z",
      userLogin: "alice",
      tenantId: "t1",
      criteriaJson: "{}",
    });
    expect(parsed).not.toHaveProperty("userLogin");
    expect(parsed).not.toHaveProperty("tenantId");
    expect(parsed).not.toHaveProperty("criteriaJson");
  });

  it("response projection strips undeclared fields", () => {
    const out = projectScreenerResponse("api_screener_presets_list", {
      presets: [
        {
          id: "p1",
          name: "n",
          assetClass: "stocks",
          criteria: {},
          createdAt: "2026-12-16T00:00:00.000Z",
          updatedAt: "2026-12-16T00:00:00.000Z",
          userLogin: "alice",
        },
      ],
      secret: "x",
    }) as { presets: Array<Record<string, unknown>> };
    expect(out).not.toHaveProperty("secret");
    expect(out.presets[0]).not.toHaveProperty("userLogin");
    const screen = StockScreenResponseSchema.parse({
      universe: "NASDAQ100",
      provider: "yahoo",
      totalScanned: 1,
      matchedCount: 1,
      opportunities: [],
      stocks: [],
      internal: 1,
    });
    expect(screen).not.toHaveProperty("internal");
  });

  it("no hand screener schema remains in routeSchemas/domainSchemas/marketDataRoutes", () => {
    for (const file of [
      "src/api/routeSchemas.ts",
      "src/api/v2/domainSchemas.ts",
      "src/api/v2/routes/marketDataRoutes.ts",
    ]) {
      const src = readFileSync(file, "utf8");
      for (const name of [
        "StockScreenRequestSchema",
        "ScreenerDoorResponseSchema",
        "MarketScreenQuerySchema",
        "wrapBrokerScreener",
      ]) {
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

describe("screener operation naming convention (#7843)", () => {
  // Owner-approved convention (2026-12-16): api_<slug>_<operation> /
  // mcp_<slug>_<operation>, identical remainder, underscores. The
  // remainder is defined once in the one registry SSOT
  // src/supra/suprares/doors/screenerNames.ts; both doors, the
  // catalogue, client types and this parity pin derive from it.
  // Route path is generated from the typed resource declaration
  // (#7925 grammar, supravia-SW-10) — pinned in
  // tests/supravia_path_grammar_7925.test.ts.
  const REMAINDERS = [
    "screener_screen_run",
    "screener_screen_read",
    "screener_presets_list",
    "screener_presets_create",
    "screener_presets_delete",
    "screener_report_regenerate_run",
    "screener_report_pdf_download",
    "screener_report_xlsx_download",
    "screener_report_csv_download",
    "screener_latest_read",
    "screener_run_read",
    "screener_history_list",
    "screener_tasks_list",
  ];

  it("api_/mcp_ doors carry the identical remainder (parity pin)", () => {
    expect(SCREENER_OPERATIONS.map((o) => o.name)).toEqual(REMAINDERS);
    for (const op of SCREENER_OPERATIONS) {
      expect(op.id, op.name).toBe(`api_${op.name}`);
      expect(op.resource, op.name).toBeDefined();
      if (op.mcpTool) {
        expect(op.mcpTool, op.name).toBe(`mcp_${op.name}`);
        expect(op.mcpTool.slice(4), op.name).toBe(op.id.slice(4));
      }
    }
    const catalogue = screenerCatalogue();
    expect(catalogue.map((e) => e.id)).toEqual(REMAINDERS.map((r) => `api_${r}`));
    expect(catalogue.find((e) => e.id === "api_screener_screen_run")?.mcpTool).toBe(
      "mcp_screener_screen_run",
    );
    const doc = getPlatformOpenApiDocument() as {
      paths: Record<string, Record<string, { operationId?: string }>>;
    };
    for (const op of SCREENER_OPERATIONS) {
      if (op.resource.view) continue; // view op shares the collection route
      expect(doc.paths[op.path]?.[op.method]?.operationId, op.name).toBe(op.id);
    }
  });

  it("no hand-carried door name or retired spelling survives in src/", async () => {
    const { readdirSync, statSync } = await import("node:fs");
    const { join } = await import("node:path");
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir)) {
        const full = join(dir, entry);
        if (statSync(full).isDirectory()) walk(full);
        else if (/\.(ts|tsx|md)$/.test(entry)) files.push(full);
      }
    };
    walk("src");
    const offenders: string[] = [];
    for (const file of files) {
      const src = readFileSync(file, "utf8");
      if (src.includes(["run", "stock", "screen"].join("_")))
        offenders.push(`${file}: retired MCP spelling`);
      if (src.includes("/api/market-data/screen"))
        offenders.push(`${file}: retired route spelling`);
      if (/"screener-(screen|presets|report|latest|history|tasks)-/.test(src)) {
        offenders.push(`${file}: retired kebab operation spelling`);
      }
      if (
        file !== "src/supra/suprares/core/screenerNames.ts" &&
        // Code position only (assignment, argument, array/object
        // value, object key): consumers import the derived
        // constant; prose mentions in prompts/skills are not doors.
        /(?:[:=,(\[]\s*["']mcp_screener_screen_run["']|\bmcp_screener_screen_run\s*:)/.test(src)
      ) {
        offenders.push(`${file}: hand-carried MCP door name`);
      }
    }
    expect(offenders).toEqual([]);
  });
});

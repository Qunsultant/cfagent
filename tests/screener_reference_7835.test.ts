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
  screenerCatalogue,
  projectScreenerResponse,
} from "../src/supra/suprares/doors/screenerRoutes";
import {
  ScreenerPresetSchema,
  StockScreenResponseSchema,
  ScreenerScreenRunInputSchema,
} from "../src/supra/suprares/doors/screenerSchemas";
import { getPlatformOpenApiDocument } from "../src/api/v2/platformApp";
import { buildMcpCatalog } from "../src/mcps/openaimp/catalog";
import { zodSchemaToJsonSchema } from "../src/api/commercialSchemas";

const EXPECTED = [
  "POST /api/screener/screen",
  "GET /api/screener/screen",
  "GET /api/screener/presets",
  "POST /api/screener/presets",
  "DELETE /api/screener/presets/{id}",
  "POST /api/screener/report/regenerate",
  "GET /api/screener/report.pdf",
  "GET /api/screener/report.xlsx",
  "GET /api/screener/report.csv",
  "GET /api/screener/latest",
  "GET /api/screener/history",
  "GET /api/screener/tasks",
];

describe("screener reference implementation (#7835)", () => {
  it("defines exactly the 12 operations once, in SupraRes doors", () => {
    expect(SCREENER_OPERATIONS.map((o) => `${o.method.toUpperCase()} ${o.path}`)).toEqual(EXPECTED);
    expect(new Set(SCREENER_OPERATIONS.map((o) => o.id)).size).toBe(12);
  });

  it("generated catalogue is the definitions, nothing hand-added", () => {
    expect(screenerCatalogue().map((e) => `${e.method} ${e.path}`)).toEqual(EXPECTED);
    for (const file of ["src/client/iaaaEndpointCatalog.ts", "src/client/restEndpointOverlay.ts"]) {
      const src = readFileSync(file, "utf8");
      for (const p of ["/api/screener/screen", "/api/screener/presets", "/api/screener/latest"]) {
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

  it("MCP screener_screen_run inputSchema is generated from the one schema", () => {
    const tool = buildMcpCatalog().tools.find((t) => t.name === "screener_screen_run");
    expect(tool).toBeDefined();
    expect(tool!.inputSchema).toEqual(zodSchemaToJsonSchema(ScreenerScreenRunInputSchema));
    const cmd = readFileSync("src/mcps/openaimp/meshDoorCommands.ts", "utf8");
    expect(cmd).not.toContain("Optional structured screener filters");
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
    const out = projectScreenerResponse("screener-presets-list", {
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

describe("screener operation naming convention (#7835 alignment)", () => {
  // One canonical name per operation, defined once in
  // src/supra/suprares/doors/screenerNames.ts:
  //   <surface>-<resource...>-<verb>   (kebab segments)
  // Derived mechanically, never hand-carried:
  //   operation id / catalogue id = the name itself
  //   MCP tool name = name with "-" replaced by "_"
  //   route path = /api/ + surface/resource segments joined by "/"
  //     (a trailing pdf/xlsx/csv resource segment becomes .pdf etc;
  //      a declared path param appends /{param})
  const NAMES = [
    "screener-screen-run",
    "screener-screen-read",
    "screener-presets-list",
    "screener-presets-create",
    "screener-presets-delete",
    "screener-report-regenerate-run",
    "screener-report-pdf-download",
    "screener-report-xlsx-download",
    "screener-report-csv-download",
    "screener-latest-read",
    "screener-history-list",
    "screener-tasks-list",
  ];
  const derivePath = (name: string, param?: string) => {
    let path = "/api";
    for (const seg of name.split("-").slice(0, -1)) {
      path += ["pdf", "xlsx", "csv"].includes(seg) ? `.${seg}` : `/${seg}`;
    }
    return `${path}${param ? `/{${param}}` : ""}`;
  };

  it("every door name derives mechanically from the one canonical name", () => {
    expect(SCREENER_OPERATIONS.map((o) => o.name)).toEqual(NAMES);
    for (const op of SCREENER_OPERATIONS) {
      expect(op.id, op.name).toBe(op.name);
      expect(op.path, op.name).toBe(
        derivePath(op.name, op.name === "screener-presets-delete" ? "id" : undefined),
      );
      if (op.mcpTool) {
        expect(op.mcpTool, op.name).toBe(op.name.replaceAll("-", "_"));
      }
    }
    const catalogue = screenerCatalogue();
    expect(catalogue.map((e) => e.id)).toEqual(NAMES);
    expect(catalogue.find((e) => e.id === "screener-screen-run")?.mcpTool).toBe(
      "screener_screen_run",
    );
    const doc = getPlatformOpenApiDocument() as {
      paths: Record<string, Record<string, { operationId?: string }>>;
    };
    for (const op of SCREENER_OPERATIONS) {
      expect(doc.paths[op.path]?.[op.method]?.operationId, op.name).toBe(op.name);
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
      if (src.includes("run_stock_screen")) offenders.push(`${file}: retired MCP spelling`);
      if (src.includes("/api/market-data/screen")) offenders.push(`${file}: retired route spelling`);
      if (
        file !== "src/supra/suprares/doors/screenerNames.ts" &&
        // Code position only (assignment, argument, array/object
        // value, object key): consumers import the derived
        // constant; prose mentions in prompts/skills are not doors.
        /(?:[:=,(\[]\s*["']screener_screen_run["']|\bscreener_screen_run\s*:)/.test(src)
      ) {
        offenders.push(`${file}: hand-carried MCP door name`);
      }
    }
    expect(offenders).toEqual([]);
  });
});

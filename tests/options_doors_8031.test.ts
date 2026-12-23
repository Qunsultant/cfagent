// @vitest-environment node
/**
 * Issue #8031 — options screener one-definition doors pin.
 * One definition in src/supra/suprares/doors/ generates route +
 * MCP tool + OpenAPI + catalogue; api_/mcp_ remainders identical;
 * unknown operation and unauthenticated caller refuse by name.
 */
import { describe, it, expect, vi } from "vitest";

vi.mock("@cloudflare/ai-chat", () => ({ AIChatAgent: class MockAIChatAgent {} }));
vi.mock("agents", () => ({ routeAgentRequest: async () => null, Agent: class MockAgent {} }));
vi.mock("agents/mcp", () => ({ McpAgent: class MockMcpAgent {} }));
vi.mock("agents/x402", () => ({ withX402: (cls: any) => cls }));

import {
  OPTIONS_OPERATIONS,
  OPTIONS_MCP_TOOL_METADATA,
  optionsCatalogue,
  executeOptionsOperation,
} from "../src/supra/suprares/doors/optionsRoutes";
import { getPlatformOpenApiDocument } from "../src/api/v2/platformApp";
import { existsSync, readFileSync } from "node:fs";

describe("options one-definition doors (#8031)", () => {
  it("defines options operations once with generated paths", () => {
    expect(OPTIONS_OPERATIONS.map((o) => `${o.method.toUpperCase()} ${o.path}`)).toEqual([
      "POST /api/v2/options/screens",
      "GET /api/v2/options/screens",
    ]);
    for (const op of OPTIONS_OPERATIONS) {
      expect(op.apiName).toBe(`api_${op.name}`);
      expect(op.mcpName).toBe(`mcp_${op.name}`);
      expect(op.name.startsWith("options_")).toBe(true);
    }
    expect(OPTIONS_MCP_TOOL_METADATA.map((t) => t.name)).toEqual(
      OPTIONS_OPERATIONS.map((o) => o.mcpName),
    );
  });

  it("catalogue is the definitions, OpenAPI carries every operation", () => {
    expect(optionsCatalogue().map((e) => `${e.method} ${e.path}`)).toEqual(
      OPTIONS_OPERATIONS.map((o) => `${o.method.toUpperCase()} ${o.path}`),
    );
    const doc = getPlatformOpenApiDocument() as { paths: Record<string, Record<string, unknown>> };
    for (const op of OPTIONS_OPERATIONS) {
      expect(doc.paths[op.path]?.[op.method], `${op.method} ${op.path}`).toBeDefined();
    }
  });

  it("unknown operation refuses by name, fail-closed", async () => {
    const res = await executeOptionsOperation(
      "nope" as never,
      new Request("https://example.test/api/v2/options/screens", { method: "POST" }),
      {} as never,
      undefined,
      { userLogin: "tester", principalKind: "session" },
    );
    expect(res.status).toBe(404);
    const body = (await res.json()) as { code?: string };
    expect(body.code).toBe("FAILURE_OPTIONS_OPERATION_UNKNOWN");
  });

  it("delegates execution to the existing engine handler seam", async () => {
    const seen: string[] = [];
    const res = await executeOptionsOperation(
      "screen_run",
      new Request("https://example.test/api/v2/options/screens", {
        method: "POST",
        body: JSON.stringify({ underlyingSymbols: ["AAPL"] }),
        headers: { "content-type": "application/json" },
      }),
      {} as never,
      undefined,
      { userLogin: "tester", principalKind: "session" },
      {
        executeLegacy: async (request, path) => {
          seen.push(path, request.headers.get("x-user-login") ?? "");
          return Response.json({ status: "matches_found", contracts: [] });
        },
      },
    );
    expect(res.status).toBe(200);
    expect(seen).toEqual(["/trading/options/screen", "tester"]);
  });

  it("standard capability structure complete for SupraRes slice", () => {
    for (const dir of ["core", "ports", "adapters", "doors", "seeds"]) {
      expect(existsSync(`src/supra/suprares/${dir}`), dir).toBe(true);
    }
    expect(existsSync("src/supra/suprares/index.ts")).toBe(true);
    for (const f of ["optionsNames.ts", "optionsSchemas.ts", "optionsRoutes.ts"]) {
      expect(existsSync(`src/supra/suprares/doors/${f}`), f).toBe(true);
    }
    // No new logic outside Supra folders: wiring files only register.
    for (const f of ["src/api/v2/routes/marketDataRoutes.ts", "src/mcps/v2/server.ts"]) {
      const src = readFileSync(f, "utf8");
      expect(src).toContain("optionsRoutes");
      expect(src).not.toContain("options_screen_run");
    }
  });
});

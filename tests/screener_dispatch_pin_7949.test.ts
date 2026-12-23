// @vitest-environment node
/**
 * Issue #7949 — screener runtime dispatch pin.
 * Every documented door answers at runtime: all 13 REST
 * operations and all 13 generated MCP tools. Unauthenticated
 * REST calls answer 401 at the door (never 404 — the route is
 * served); MCP tools refuse by name without acting identity;
 * the generated catalogue is registered in SupraReg and served
 * in the MCP catalogue payload with persona/audience/scope.
 */
import { describe, it, expect, vi } from "vitest";

vi.mock("@cloudflare/ai-chat", () => ({ AIChatAgent: class MockAIChatAgent {} }));
vi.mock("agents", () => ({ routeAgentRequest: async () => null, Agent: class MockAgent {} }));
vi.mock("agents/mcp", () => ({ McpAgent: class MockMcpAgent {} }));
vi.mock("agents/x402", () => ({ withX402: (cls: any) => cls }));

import { readFileSync } from "node:fs";
import {
  SCREENER_OPERATIONS,
  dispatchScreenerOperation,
  screenerCatalogue,
} from "../src/supra/suprares/doors/screenerRoutes";
import { SCREENER_OPERATION_NAMES } from "../src/supra/suprares/doors/screenerNames";
import { GENERATED_SCREENER_TOOLS, executeMCPTool } from "../src/mcps/openaimp/index";
import { buildMcpCatalog } from "../src/mcps/openaimp/catalog";
import { operationEntries } from "../src/supra/suprareg/catalogue/operationCatalogue";
import { carryResolvedCaller } from "../src/supra/suprasec/doors/callerCarrier";
import { MockD1Database } from "./mock-d1";

describe("screener dispatch pin (#7949)", () => {
  it("all 13 REST operations answer at the door (401 unauthenticated, never 404)", async () => {
    expect(SCREENER_OPERATIONS).toHaveLength(SCREENER_OPERATION_NAMES.length);
    for (const op of SCREENER_OPERATIONS) {
      const path = op.path.replace("{id}", "test-id");
      const url = new URL(path, "https://worker.internal");
      if (op.resource.view) url.searchParams.set("view", op.resource.view);
      const res = await dispatchScreenerOperation(
        op.id,
        new Request(url, { method: op.method.toUpperCase() }),
        {} as never,
      );
      expect(res.status, `${op.method} ${path}`).toBe(401);
    }
  });

  it("authenticated success proof for every door (test-harness identity + fake stores)", async () => {
    // Harness: fake D1 with the presets table + fake R2 bucket
    // seeded with report blobs. Every operation is dispatched
    // authenticated; the expected status is the handler's own
    // success/named outcome — never 401, never a routing 404.
    const db = new MockD1Database();
    db.sqlite.exec(
      "CREATE TABLE IF NOT EXISTS mas_screener_presets (id TEXT PRIMARY KEY, user_login TEXT NOT NULL, name TEXT NOT NULL, asset_class TEXT NOT NULL, criteria_json TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)",
    );
    const blobs = new Map<string, { bytes: Uint8Array; customMetadata?: Record<string, string> }>();
    for (const ext of ["pdf", "xlsx", "csv"]) {
      blobs.set(`stocks/report.${ext}`, {
        bytes: new TextEncoder().encode(`fake-${ext}`),
        customMetadata: { fileName: `report.${ext}` },
      });
    }
    const bucket = {
      get: async (key: string) => {
        const hit = blobs.get(key);
        if (!hit) return null;
        return {
          ...hit,
          arrayBuffer: async () => hit.bytes.buffer,
          text: async () => new TextDecoder().decode(hit.bytes),
        };
      },
    };
    const env = { AGENT_DB: db, REPORTS_BUCKET: bucket } as never;

    const call = async (
      id: (typeof SCREENER_OPERATIONS)[number]["id"],
      init: { path?: string; query?: Record<string, string>; body?: unknown } = {},
    ) => {
      const op = SCREENER_OPERATIONS.find((o) => o.id === id)!;
      const url = new URL(init.path ?? op.path, "https://worker.internal");
      if (op.resource.view) url.searchParams.set("view", op.resource.view);
      for (const [k, v] of Object.entries(init.query ?? {})) {
        url.searchParams.set(k, v);
      }
      const req = new Request(url, {
        method: op.method.toUpperCase(),
        headers: init.body ? { "Content-Type": "application/json" } : undefined,
        body: init.body ? JSON.stringify(init.body) : undefined,
      });
      carryResolvedCaller(req, {
        userLogin: "alice",
        // Service-token principal: classifies as tenant persona
        // (a session without internalUserId is unclassifiable
        // and refused 403 by name, #7838).
        principalKind: "service-token",
        session: null,
      });
      return dispatchScreenerOperation(id, req, env);
    };

    // Presets CRUD round-trip through the D1 door.
    expect((await call("api_screener_presets_list")).status).toBe(200);
    const created = await call("api_screener_presets_create", {
      body: { name: "RSI", assetClass: "stocks", criteria: { minRsi: 30 } },
    });
    expect(created.status).toBe(201);
    const presetId = ((await created.json()) as { preset: { id: string } })
      .preset.id;
    const deleted = await call("api_screener_presets_delete", {
      path: `/api/v2/screener/presets/${presetId}`,
    });
    expect(deleted.status).toBe(200);

    // Report downloads serve the seeded blobs; regenerate is
    // wired to regenerateLatestReport, never 501 (#7838).
    for (const [id, ext] of [
      ["api_screener_report_pdf_download", "pdf"],
      ["api_screener_report_xlsx_download", "xlsx"],
      ["api_screener_report_csv_download", "csv"],
    ] as const) {
      const res = await call(id, { query: { key: `screener:report.${ext}` } });
      expect(res.status, id).toBe(200);
      expect(await res.text(), id).toBe(`fake-${ext}`);
    }
    const regen = await call("api_screener_report_regenerate_run", { body: {} });
    expect([200, 404, 502, 503]).toContain(regen.status);

    // Door reads answer from their handlers (200 with the harness
    // stores, or the named 503 without their record home).
    for (const id of [
      "api_screener_latest_read",
      "api_screener_history_list",
      "api_screener_tasks_list",
    ] as const) {
      const res = await call(id);
      expect([200, 503], id).toContain(res.status);
    }

    const runRead = await call("api_screener_run_read", {
      path: "/api/v2/screener/runs/stask-1",
    });
    expect([200, 404, 503], `run_read -> ${runRead.status}`).toContain(runRead.status);

    // Screen run/read reach the screen handler: with no provider
    // bound in the harness the handler answers its own named
    // outcome (400 spec refusal / 402 paid-seam checkout / 429 /
    // 502 provider unavailable / 202 accepted / 200 result) —
    // never 401, never routing 404.
    for (const id of [
      "api_screener_screen_run",
      "api_screener_screen_read",
    ] as const) {
      const res = await call(id, id.endsWith("_run") ? { body: {} } : {});
      expect([200, 202, 400, 402, 429, 502], `${id} -> ${res.status}`).toContain(
        res.status,
      );
    }
  });

  it("all 13 MCP doors are generated, catalogued, and refuse without identity", async () => {
    const doors = GENERATED_SCREENER_TOOLS;
    expect(doors).toHaveLength(SCREENER_OPERATION_NAMES.length);
    expect(doors.map((d) => d.name)).toEqual(
      SCREENER_OPERATIONS.map((o) => o.mcpTool),
    );
    const catalog = buildMcpCatalog();
    for (const op of SCREENER_OPERATIONS) {
      const tool = catalog.tools.find((t) => t.name === op.mcpTool);
      expect(tool, op.mcpTool).toBeDefined();
      expect(tool!.scope, op.mcpTool).toBe(op.access.scope);
    }
    for (const door of doors) {
      await expect(
        executeMCPTool(door.name, {}, {
          env: {},
          sessionId: "s1",
          actingLogin: () => undefined,
          audit: () => undefined,
        } as never),
        door.name,
      ).rejects.toMatchObject({ code: "identity_required" });
    }
  });

  it("catalogue derives from SupraReg OPERATION_CATALOGUE and is served", () => {
    const registered = operationEntries("screener");
    expect(registered).toHaveLength(SCREENER_OPERATION_NAMES.length);
    expect(registered.map((e) => e.apiName)).toEqual(
      screenerCatalogue().map((e) => e.id),
    );
    // SupraRes also serves the options-copilot doors (#8127);
    // this pin covers the 13 screener entries specifically.
    const served = buildMcpCatalog().operations.filter(
      (e) => e.capability === "suprares" && e.mcpTool.startsWith("mcp_screener_"),
    );
    expect(served).toHaveLength(SCREENER_OPERATION_NAMES.length);
    for (const entry of served) {
      expect(entry.mcpTool).toMatch(/^mcp_screener_/);
      expect(entry.scope).toMatch(/^(read|write)$/);
      expect(entry.path.startsWith("/api/v2/screener/")).toBe(true);
    }
  });

  it("no hand command class, no loose/unknown schema, no legacy spelling in screener doors", () => {
    const mesh = readFileSync("src/mcps/openaimp/meshDoorCommands.ts", "utf8");
    expect(mesh).not.toContain("ScreenerScreenRunCommand");
    const schemas = readFileSync(
      "src/supra/suprares/doors/screenerSchemas.ts",
      "utf8",
    );
    expect(schemas).not.toContain("looseObject");
    expect(schemas).not.toContain("z.unknown");
    expect(schemas).not.toContain("z.any");
    for (const file of [
      "src/supra/suprares/doors/screenerNames.ts",
      "src/supra/suprares/doors/screenerRoutes.ts",
      "src/mcps/openaimp/index.ts",
    ]) {
      const src = readFileSync(file, "utf8");
      expect(src, file).not.toContain('"/api/screener');
      expect(src, file).not.toContain("runs/latest");
      expect(src, file).not.toContain("/report.pdf");
      expect(src, file).not.toContain("report:regenerate");
    }
  });
});

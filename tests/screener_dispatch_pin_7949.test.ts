// @vitest-environment node
/**
 * Issue #7949 — screener runtime dispatch pin.
 * Every documented door answers at runtime: all 12 REST
 * operations and all 12 generated MCP tools. Unauthenticated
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
import { screenerMcpDoors } from "../src/mcps/openaimp/screenerMcpDoors";
import { buildMcpCatalog } from "../src/mcps/openaimp/catalog";
import { registeredOperations } from "../src/supra/suprareg/catalogue/operations";
import { carryResolvedCaller } from "../src/supra/suprasec/doors/callerCarrier";

describe("screener dispatch pin (#7949)", () => {
  it("all 12 REST operations answer at the door (401 unauthenticated, never 404)", async () => {
    expect(SCREENER_OPERATIONS).toHaveLength(12);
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

  it("authenticated door reads answer from their handlers", async () => {
    for (const id of [
      "api_screener_presets_list",
      "api_screener_latest_read",
      "api_screener_history_list",
      "api_screener_tasks_list",
    ] as const) {
      const op = SCREENER_OPERATIONS.find((o) => o.id === id)!;
      const url = new URL(op.path, "https://worker.internal");
      if (op.resource.view) url.searchParams.set("view", op.resource.view);
      const req = new Request(url, { method: "GET" });
      carryResolvedCaller(req, {
        userLogin: "alice",
        principalKind: "session",
        session: null,
      });
      const res = await dispatchScreenerOperation(id, req, {} as never);
      // Presets answer empty without D1; door reads refuse by
      // name (503) without their record home — both prove the
      // handler answered, never a routing 404.
      expect([200, 503], id).toContain(res.status);
    }
  });

  it("all 12 MCP doors are generated, catalogued, and refuse without identity", async () => {
    const doors = screenerMcpDoors();
    expect(doors).toHaveLength(12);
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
      const out = (await door.execute({}, {
        env: {},
        sessionId: "s1",
        actingLogin: () => undefined,
        audit: () => undefined,
      } as never)) as { ok: boolean; code: string };
      expect(out.ok, door.name).toBe(false);
      expect(out.code, door.name).toBe("FORBIDDEN_IDENTITY");
    }
  });

  it("catalogue is registered in SupraReg and served with persona/audience/scope", () => {
    const registered = registeredOperations().filter(
      (e) => e.capability === "suprares",
    );
    expect(registered).toHaveLength(12);
    expect(registered.map((e) => e.id)).toEqual(
      screenerCatalogue().map((e) => e.id),
    );
    const served = buildMcpCatalog().operations.filter(
      (e) => e.capability === "suprares",
    );
    expect(served).toHaveLength(12);
    for (const entry of served) {
      expect(entry.persona).toBeTruthy();
      expect(entry.audience.length).toBeGreaterThan(0);
      expect(entry.scope).toMatch(/^mcp:(read|write)$/);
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
      "src/mcps/openaimp/screenerMcpDoors.ts",
    ]) {
      const src = readFileSync(file, "utf8");
      expect(src, file).not.toContain('"/api/screener');
      expect(src, file).not.toContain("runs/latest");
      expect(src, file).not.toContain("/report.pdf");
      expect(src, file).not.toContain("report:regenerate");
    }
  });
});

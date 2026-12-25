// @vitest-environment node
/**
 * Regression: domain doors registered under /api/v2/* in the
 * unified domain apps (tradingRoutes GET /api/v2/broker/positions)
 * 404'd because handleV2HttpRequest claimed every /api/v2/* path
 * for the v2 foundation app, with only sec/screener prefix
 * carve-outs. The foundation route_not_found now falls through to
 * the domain dispatch (one mechanism). The report-dispatch HITL
 * toggle reads/writes the canonical SupraSet door
 * /api/v2/set/report-dispatch/hitl; the old
 * /api/trading/settings/report-dispatch-hitl client path was
 * unmounted in the Worker (zero-API-in-DO) and 404'd.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
vi.mock("@cloudflare/ai-chat", () => ({ AIChatAgent: class {} }));
vi.mock("agents", () => ({ routeAgentRequest: async () => null, Agent: class {} }));
vi.mock("agents/mcp", () => ({ McpAgent: class {} }));
vi.mock("agents/x402", () => ({ withX402: (c: any) => c }));
import { handleV2HttpRequest } from "../src/api/v2/app";
import type { Env } from "../src/types";

const env = {} as Env;

async function call(method: string, pathname: string): Promise<Response> {
  const res = await handleV2HttpRequest(
    new Request(`https://agent.internal${pathname}`, { method }),
    env,
    pathname,
  );
  expect(res).not.toBeNull();
  return res as Response;
}

describe("v2 domain-route fallthrough (positions/HITL 404)", () => {
  it("GET /api/v2/broker/positions reaches the trading handler (401, not 404)", async () => {
    const res = await call("GET", "/api/v2/broker/positions");
    expect(res.status).toBe(401);
  });

  it("GET /api/v2/set/report-dispatch/hitl reaches the SupraSet door (401, not 404)", async () => {
    const res = await call("GET", "/api/v2/set/report-dispatch/hitl");
    expect(res.status).toBe(401);
  });

  it("unknown /api/v2/* still 404s route_not_found by name", async () => {
    const res = await call("GET", "/api/v2/no-such-door");
    expect(res.status).toBe(404);
    const body = (await res.json()) as { code?: string };
    expect(body.code).toBe("route_not_found");
  });

  it("Chat toggle uses the canonical HITL door, never the unmounted path", () => {
    const chat = readFileSync(path.join(process.cwd(), "src/client/Chat.tsx"), "utf8");
    expect(chat).toContain("/api/v2/set/report-dispatch/hitl");
    expect(chat).not.toContain("/api/trading/settings/report-dispatch-hitl");
  });
});

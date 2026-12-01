import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
vi.mock("@cloudflare/ai-chat", () => ({ AIChatAgent: class MockAIChatAgent {} }));
vi.mock("agents", () => ({ routeAgentRequest: async () => null, Agent: class MockAgent {} }));
vi.mock("agents/mcp", () => ({ McpAgent: class MockMcpAgent {} }));
vi.mock("agents/x402", () => ({ withX402: (cls: any) => cls }));
import worker from "../src/server";
import type { Env } from "../src/types";
import { makeFakeSessionStore } from "./fake-session-store";
import { MockD1Database } from "./mock-d1";
import { seedD1Session } from "./d1-session-seed";
const SESSION_ID = "0d9a6853-1c2b-4e3f-8a5b-000000000001";

const ROOT = join(__dirname, "..");

describe("#6858 Permanent zero-API-in-DO CI boundary gate", () => {
  it("src/server/routes/core.ts has zero /api/* catch-all forwarding to ORCHESTRATOR_AGENT", () => {
    const core = readFileSync(join(ROOT, "src", "server", "routes", "core.ts"), "utf8");
    expect(core).not.toContain("actorGateway.dispatch(env.ORCHESTRATOR_AGENT, userLogin, forwardReq)");
    expect(core).not.toContain("x-async-eligible");
    const internalUrls = core.match(/https:\/\/agent\.internal[^\s"']*/g) ?? [];
    expect(
      internalUrls.every((u) => {
        const parsed = new URL(u);
        return parsed.origin === "https://agent.internal" && (parsed.pathname === "/" || parsed.pathname === "/chat");
      }),
    ).toBe(true);
    expect(core).toContain('new URL("/chat" + url.search, "https://agent.internal")');
    expect(core).not.toContain('new URL(subPath + url.search, "https://agent.internal")');
  });

  it("unmatched /api/* requests return 404 JSON in Worker with zero DO forwarding", async () => {
    const forwarded: string[] = [];
    const { namespace: sessionStoreNs } = makeFakeSessionStore();
    // #6989: sessions live on D1 now — seed the fixed session id there
    // (the DO fake's session rows are never read) and bind AGENT_DB.
    const d1 = new MockD1Database();
    await seedD1Session(d1 as unknown as D1Database, SESSION_ID, { githubLogin: "alice", userLogin: "alice" });
    const env = {
      AGENT_DB: d1 as unknown as D1Database,
      SESSION_STORE: sessionStoreNs,
      ORCHESTRATOR_AGENT: {
        idFromName: (name: string) => ({ name }),
        get: () => ({
          fetch: async (req: Request) => {
            forwarded.push(new URL(req.url).pathname);
            return Response.json({ ok: true });
          },
        }),
      },
      SERVICE_API_TOKEN: "test-token-6858",
      SERVICE_API_TOKEN_USER: "alice",
    } as unknown as Env;

    const unauth = await worker.fetch(new Request("https://app.example.com/api/nonexistent-endpoint"), env);
    expect(unauth.status).toBe(401);

    const authed = await worker.fetch(
      new Request("https://app.example.com/api/nonexistent-endpoint", {
        headers: { Cookie: `session_id=${SESSION_ID}; csrf_token=csrf-test-token`,
      "X-CSRF-Token": "csrf-test-token" },
      }),
      env,
    );
    expect(authed.status).toBe(404);
    expect(forwarded).toHaveLength(0);
  });

  it("pre-core.ts routes enforce conversational/telemetry-only DO dispatch (#6908, Epic #6904)", () => {
    const scheduleWebhook = readFileSync(join(ROOT, "src", "server", "routes", "scheduleWebhook.ts"), "utf8");
    expect(scheduleWebhook).not.toContain("actorGateway.dispatch");

    const trading = readFileSync(join(ROOT, "src", "server", "routes", "trading.ts"), "utf8");
    expect(trading).not.toContain("actorGateway.dispatch(env.SCHEDULED_AGENT");
    const tradingDispatches = trading.match(/actorGateway\.dispatch\(/g) ?? [];
    expect(tradingDispatches.length).toBeLessThanOrEqual(5);

    const platform = readFileSync(join(ROOT, "src", "server", "routes", "platform.ts"), "utf8");
    const platformDispatches = platform.match(/actorGateway\.dispatch\(/g) ?? [];
    expect(platformDispatches.length).toBeLessThanOrEqual(1);
    expect(platform).toContain("/enrichment/status");
    expect(platform).not.toContain('actorGateway.dispatch(env.ORCHESTRATOR_AGENT, userLogin, forwardReq)');
  });
});

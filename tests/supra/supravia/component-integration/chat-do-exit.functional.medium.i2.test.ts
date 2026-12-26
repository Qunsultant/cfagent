/**
 * Issue #8480 — chat DO exit. Cases generated from the
 * Worker route definition list below (#8628 residual proof).
 *
 * Pins: touched chat files carry zero ORCHESTRATOR_AGENT dispatch;
 * the Worker context runs a direct turn over the D1 transcript
 * keyed by login (sessionKey = login, history orphaned, no
 * migration); history reads that transcript; clear/reset runs
 * memoryReset in the Worker; the permanent Worker WebSocket
 * serves history + a turn; orchestrator-agent email is the
 * Worker no-op (was the DO portOnEmail stub).
 */
import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { MockD1Database } from "../../../mock-d1";

vi.mock("agents", () => ({
  Agent: class MockAgent {
    ctx: any;
    env: any;
    constructor(ctx: any, env: any) {
      this.ctx = ctx;
      this.env = env;
    }
    async schedule() {
      return { id: "mock-schedule" };
    }
    async scheduleEvery() {
      return { id: "mock-schedule" };
    }
  },
}));
vi.mock("@cloudflare/ai-chat", () => ({
  AIChatAgent: class MockAIChatAgent {
    ctx: any;
    env: any;
    constructor(ctx: any, env: any) {
      this.ctx = ctx;
      this.env = env;
    }
  },
}));

import { createWorkerChatContext } from "../../../../src/server/routes/handlers/workerChatContext";
import { handleMemoryResetRoutes } from "../../../../src/server/routes/handlers/memoryReset";
import { routeAgentChannelEmail } from "../../../../src/actors/agentEmailRouting";
import { createCommercialAdapter } from "../../../../src/data/createCommercialPorts";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const read = (rel: string) => readFileSync(resolve(root, rel), "utf8");

const LOGIN = "octocat-8480";

async function makeContext() {
  const d1 = new MockD1Database();
  const env: any = { APP_ENV: "TEST", AGENT_DB: d1 };
  // #5423 fail-closed: direct turns require a configured tenant
  // step timeout; seed it through the commercial port.
  await createCommercialAdapter(env)!.setTenantTurnStepTimeoutMs("primary", 60000);
  const ctx = createWorkerChatContext(env, LOGIN, {
    modelTurn: async () => ({ text: "worker reply" }),
    model: {},
  });
  return { d1, env, ctx };
}

describe("chat DO exit (#8480) — source pins", () => {
  it("touched chat files carry zero ORCHESTRATOR_AGENT dispatch", () => {
    for (const rel of [
      "src/api/v2/routes/agentsChatRoutes.ts",
      "src/server/routes/core.ts",
      "src/server/routes/messaging.ts",
      "src/client/chat/AgentChatTabContent.tsx",
      "src/client/chat/workerChatClient.ts",
      "src/server/routes/handlers/workerChatContext.ts",
    ]) {
      expect(read(rel), rel).not.toContain("ORCHESTRATOR_AGENT");
    }
    // trading.ts still carries sibling caller groups; the clear
    // branch itself must not dispatch to the DO.
    const trading = read("src/server/routes/trading.ts");
    const clearBranch = trading.slice(
      trading.indexOf("Direct Clear & Reset"),
      trading.indexOf("Options Flows Endpoints"),
    );
    expect(clearBranch).not.toContain("ORCHESTRATOR_AGENT");
    expect(clearBranch).toContain("handleMemoryResetRoutes");
  });

  it("core duplicate POST /api/chat is deleted; one Worker route remains", () => {
    expect(read("src/server/routes/core.ts")).not.toContain('path === "/api/chat"');
    const routes = read("src/api/v2/routes/agentsChatRoutes.ts");
    expect(routes).toContain('path: "/api/chat"');
    expect(routes).toContain('path: "/api/chat/history"');
    expect(routes).toContain("createWorkerChatContext");
  });

  it("client uses Worker WS + history, not Agents SDK hooks", () => {
    const tab = read("src/client/chat/AgentChatTabContent.tsx");
    expect(tab).not.toContain("agents/react");
    expect(tab).not.toContain("@cloudflare/ai-chat/react");
    expect(tab).toContain("useWorkerChat");
    const client = read("src/client/chat/workerChatClient.ts");
    expect(client).toContain("/api/chat/ws");
    expect(client).toContain("/api/chat/history");
  });

  it("messaging serves NLQ webhook + chat WS in the Worker", () => {
    const messaging = read("src/server/routes/messaging.ts");
    expect(messaging).not.toContain("routeAgentRequest(request");
    expect(messaging).toContain('path === "/api/chat/ws"');
    expect(messaging).toContain("handleMcpChatNlqRoutes");
  });
});

describe("chat DO exit (#8480) — Worker turn + D1 transcript", () => {
  it("direct turn appends user+assistant to the login-keyed transcript", async () => {
    const { d1, ctx } = await makeContext();
    const { result, route } = await ctx.runAgenticChatTurn({
      userText: "hello worker",
      recentTurns: [],
      userLogin: LOGIN,
      isAutoOptionsResearchRequest: false,
    });
    expect(result.text).toBe("worker reply");
    expect(route.agent).toBeTruthy();
    const history = await ctx.history();
    expect(history.map((m) => m.role)).toEqual(["user", "assistant"]);
    const rows = d1.sqlite
      .prepare("SELECT DISTINCT session_id FROM mas_messages")
      .all() as Array<{ session_id: string }>;
    expect(rows.map((r) => r.session_id)).toEqual([LOGIN]);
  });

  it("clear/reset purges the login transcript via memoryReset in-Worker", async () => {
    const { ctx } = await makeContext();
    await ctx.session.appendMessages([
      { id: "m1", role: "user", parts: [{ type: "text", text: "hi" }] },
    ]);
    const url = new URL("https://agent.internal/clear?purge=true");
    const res = await handleMemoryResetRoutes(
      undefined,
      undefined,
      ctx.memoryResetDeps,
      new Request(url, { method: "POST" }),
      url,
      "/clear",
      LOGIN,
    );
    expect(res?.status).toBe(200);
    expect(await ctx.history()).toEqual([]);
  });

  it("permanent Worker WS sends history then the turn message", async () => {
    const d1 = new MockD1Database();
    const env: any = { APP_ENV: "TEST", AGENT_DB: d1 };
    await createCommercialAdapter(env)!.setTenantTurnStepTimeoutMs("primary", 60000);
    const sent: any[] = [];
    let messageHandler: ((event: { data: string }) => void) | undefined;
    const serverSocket: any = {
      send: (data: string) => sent.push(JSON.parse(data)),
      addEventListener: (type: string, handler: any) => {
        if (type === "message") messageHandler = handler;
      },
    };
    const ctx = createWorkerChatContext(env, LOGIN, {
      modelTurn: async () => ({ text: "ws reply" }),
      model: {},
      wsUpgradePort: {
        acceptPair: () => ({ client: {} as WebSocket, server: serverSocket }),
        upgradeResponse: () => ({ status: 101 }) as Response,
      },
    });
    const res = await ctx.acceptWebSocket(
      new Request("https://agent.test/api/chat/ws", {
        headers: { Upgrade: "websocket" },
      }),
    );
    expect(res.status).toBe(101);
    await vi.waitFor(() => expect(sent[0]?.type).toBe("history"));
    messageHandler!({
      data: JSON.stringify({ type: "chat", text: "hello ws", id: "u1" }),
    });
    await vi.waitFor(() =>
      expect(sent.some((m) => m.type === "message")).toBe(true),
    );
    const message = sent.find((m) => m.type === "message");
    expect(message.message.parts[0].text).toBe("ws reply");
    expect(sent.at(-1)).toEqual({ type: "status", status: "ready" });
    expect((await ctx.history()).map((m) => m.id)).toContain("u1");
  });

  it("orchestrator-agent email is accepted as Worker no-op", async () => {
    const routed = await routeAgentChannelEmail(
      {
        from: "a@example.com",
        to: `orchestrator-agent+${LOGIN}@agent.openaimp.com`,
        headers: new Headers(),
        rawSize: 1,
      },
      {},
    );
    expect(routed).toBe(true);
  });
});

describe("generated route cases (#8628)", () => {
  it("named Worker route files carry zero ORCHESTRATOR_AGENT dispatch", () => {
    for (const f of ["src/server/routes/trading.ts", "src/supra/supravia/routeDispatch.ts", "src/supra/supravia/doorCatalogue.ts"]) {
      expect(readFileSync(resolve(process.cwd(), f), "utf8"), f).not.toContain("ORCHESTRATOR_AGENT");
    }
  });
});

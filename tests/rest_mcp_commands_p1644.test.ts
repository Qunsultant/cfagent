/**
 * #1644 (parent #1638, doc §8): REST handlers call IMcpToolCommand
 * execution methods directly — one execution path per command.
 *
 * Pins, per reduced command:
 *  (a) DELEGATION: the route dispatches through McpToolFactory.executeTool
 *      (proven by spying on executeTool and returning canned command
 *      output — on pre-refactor code the spy is never called, so these
 *      tests are the TDD Red for this slice);
 *  (b) CONTRACT: with a real DatabaseORM over MockSqlStorage, the route
 *      response shapes are preserved exactly (shaping, clamps, filters,
 *      stats) before and after the refactor.
 *
 * Deliberately NOT reduced here (see issue map, comment 6412639447):
 * payments create/confirm (different money-flow operations), categories /
 * referrals / external ads (divergent defaults, id schemes, money
 * defaults, error semantics), execute_nlq (route auth gate + port wiring
 * the command lacks), and commands with no REST pair.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { DatabaseORM } from "../src/orm";
import { MockSqlStorage } from "./mock-sql";
import { McpToolFactory } from "../src/mcps/openaimp/commands";
import { runRestTool } from "../src/server/routes/handlers/restToolBridge";
import { handleSchemaRoutes } from "../src/server/routes/handlers/schema";
import { handleAdsRevenueReferralsRoutes } from "../src/server/routes/handlers/adsRevenueReferrals";
import { handleAuditRoutes } from "../src/server/routes/handlers/audit";
import { handleMemoryResetRoutes } from "../src/server/routes/handlers/memoryReset";
import { handlePaymentsRoutes } from "../src/server/routes/handlers/payments";
import type { Env } from "../src/types";
import { MockD1Database } from "./mock-d1";
import {
  createD1AuditEventDb,
  D1AuditEventStore,
} from "../src/data/d1AuditEventAdapter";
import type { AuditEvent } from "../src/types";

afterEach(() => {
  vi.restoreAllMocks();
});

const req = (method: string, path: string, body?: unknown) =>
  new Request(`https://agent.internal${path}`, {
    method,
    headers: body !== undefined ? { "content-type": "application/json" } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
const urlOf = (path: string) => new URL(`https://agent.internal${path}`);

const setup = () => {
  const sql = new MockSqlStorage();
  const orm = new DatabaseORM(sql);
  const audit = vi.fn();
  return { sql, orm, audit };
};

/** Spy executeTool: route the named tool to canned output, nothing else. */
const cannedTool = (canned: Record<string, unknown>) => {
  const spy = vi.spyOn(McpToolFactory, "executeTool");
  spy.mockImplementation(async (name: string) => {
    if (!(name in canned)) throw new Error(`unexpected tool in test: ${name}`);
    return canned[name];
  });
  return spy;
};

describe("delegation: reduced routes execute through IMcpToolCommand", () => {
  it("GET /schema/tables returns SupraRec door output, not a command (#7793)", async () => {
    const { orm, audit } = setup();
    const spy = cannedTool({});
    const res = await handleSchemaRoutes(undefined, undefined, {
      getOrm: () => orm,
    } as never, req("GET", "/api/schema/tables"), urlOf("/api/schema/tables"), "/api/schema/tables", "s1");
    expect(res).not.toBeNull();
    const body = await res!.json();
    expect(body.tables.some((x: any) => x.name === "mas_categories")).toBe(true);
    expect(spy).not.toHaveBeenCalled();
    expect(audit).not.toHaveBeenCalled();
  });

  it("POST /schema/query defaults the table to mas_categories at the route (SupraRec door)", async () => {
    const { orm } = setup();
    const spy = cannedTool({});
    const res = await handleSchemaRoutes(undefined, undefined, {
      getOrm: () => orm,
    } as never, req("POST", "/api/schema/query", {}), urlOf("/api/schema/query"), "/api/schema/query", "s1");
    const body = await res!.json();
    expect(body.tableName).toBe("mas_categories");
    expect(spy).not.toHaveBeenCalled();
  });

  it("GET /revenue returns the get_revenue_summary command output", async () => {
    const { sql, orm, audit } = setup();
    const spy = cannedTool({ get_revenue_summary: { totalRevenue: 4242 } });
    const res = await handleAdsRevenueReferralsRoutes(undefined, undefined, {
      getOrm: () => orm,
      ensureTables: () => sql,
      audit,
    } as never, req("GET", "/api/revenue"), urlOf("/api/revenue"), "/api/revenue", "s1");
    expect(await res!.json()).toEqual({ totalRevenue: 4242 });
    expect(spy).toHaveBeenCalledWith("get_revenue_summary", {}, expect.anything());
  });

  it("GET /payments/gateways keeps its 3-field shape from the command", async () => {
    const { sql, orm, audit } = setup();
    const spy = cannedTool({
      get_payment_gateways: {
        gateways: [{ gatewayId: "cmd-gw" }],
        agentDids: { X: "did:x" },
        userDid: "did:user",
        count: 1,
      },
    });
    const res = await handlePaymentsRoutes(undefined, undefined, {
      env: {} as Env,
      ensureTables: () => sql,
      getOrm: () => orm,
      audit,
    } as never, req("GET", "/api/payments/gateways"), urlOf("/api/payments/gateways"), "/api/payments/gateways", "s1");
    expect(await res!.json()).toEqual({
      gateways: [{ gatewayId: "cmd-gw" }],
      agentDids: { X: "did:x" },
      userDid: "did:user",
    });
    expect(spy).toHaveBeenCalledWith("get_payment_gateways", {}, expect.anything());
  });

  it("GET /payments/transactions maps command rows and keeps summary stats", async () => {
    const { sql, orm, audit } = setup();
    const spy = cannedTool({
      get_transactions: {
        count: 1,
        transactions: [
          {
            id: "cmd-tx", sessionId: "s1", action: "charge", amount: 10, currency: "USD",
            customer: "C", gateway: "stripe", gatewayRef: "", status: "completed",
            checkoutUrl: "", proposerDid: "did:p", authorizerDid: "did:a",
            proofSignature: "sig", note: "n", createdAt: "t1", updatedAt: "t2",
          },
        ],
      },
    });
    const res = await handlePaymentsRoutes(undefined, undefined, {
      env: {} as Env,
      ensureTables: () => sql,
      getOrm: () => orm,
      audit,
    } as never, req("GET", "/api/payments/transactions"), urlOf("/api/payments/transactions"), "/api/payments/transactions", "s1");
    const body = await res!.json();
    expect(body.transactions[0].id).toBe("cmd-tx");
    expect(body.summary).toEqual({ totalVolume: 10, completedCount: 1, pendingCount: 0, verifiedDidCount: 1 });
    // #1728: the route carries its resolved mode as the command's run
    // value, so the delegation call now includes mode: "rest" (the
    // route legacy). The row-mapping + summary contract above is
    // unchanged; only the call shape gained the mode carrier.
    expect(spy).toHaveBeenCalledWith("get_transactions", { limit: 50, mode: "rest" }, expect.anything());
  });

  it("GET /audit filters by session, parses payloads, and clamps the limit (SupraRec door, #7793)", async () => {
    const { sql, orm, audit } = setup();
    const spy = cannedTool({});
    const mock = new MockD1Database();
    const store = new D1AuditEventStore(createD1AuditEventDb(mock as never));
    await store.create({ id: "e1", sessionId: "s1", type: "t", agent: "a", payload: '{"k":1}', createdAt: "t1" } as unknown as AuditEvent);
    await store.create({ id: "e2", sessionId: "other", type: "t", agent: "a", payload: '{"k":2}', createdAt: "t2" } as unknown as AuditEvent);
    const res = await handleAuditRoutes(undefined, undefined, {
      ensureTables: () => sql,
      getOrm: () => orm,
      audit,
      env: { AGENT_DB: mock },
      recordAudit: () => ({ id: "x", type: "t", agent: "a", payload: {}, created_at: "t" }),
    } as never, req("GET", "/api/audit?limit=2"), urlOf("/api/audit?limit=2"), "/api/audit", "s1");
    expect(await res!.json()).toEqual({
      count: 1,
      events: [{ id: "e1", type: "t", agent: "a", payload: { k: 1 }, created_at: "t1", resolvedAspects: null }],
    });
    expect(spy).not.toHaveBeenCalled();
  });

  it("GET /memory returns door memories, sliced to 100 (#7793)", async () => {
    const { sql, orm, audit } = setup();
    const spy = cannedTool({});
    orm.memory.create({ key: "k1", value: "v1", updatedAt: "u1" });
    orm.memory.create({ key: "k2", value: "v2", updatedAt: "u2" });
    const res = await handleMemoryResetRoutes(undefined, undefined, {
      ensureTables: () => sql,
      getOrm: () => orm,
      audit,
      abortAllRequests: () => {},
      resetTurnState: () => {},
      clearConversationMessages: async () => {},
    } as never, req("GET", "/api/memory"), urlOf("/api/memory"), "/api/memory", "s1");
    expect(await res!.json()).toEqual({
      count: 2,
      memories: [
        { key: "k2", value: "v2", updatedAt: "u2" },
        { key: "k1", value: "v1", updatedAt: "u1" },
      ],
    });
    expect(spy).not.toHaveBeenCalled();
  });

  it("DELETE /memory?key= deletes through the door and keeps its audit (#7793)", async () => {
    const { sql, orm, audit } = setup();
    const spy = cannedTool({});
    orm.memory.create({ key: "k1", value: "v1", updatedAt: "u1" });
    const res = await handleMemoryResetRoutes(undefined, undefined, {
      ensureTables: () => sql,
      getOrm: () => orm,
      audit,
      abortAllRequests: () => {},
      resetTurnState: () => {},
      clearConversationMessages: async () => {},
    } as never, req("DELETE", "/api/memory?key=k1"), urlOf("/api/memory?key=k1"), "/api/memory", "s1");
    expect(await res!.json()).toEqual({ success: true });
    expect(spy).not.toHaveBeenCalled();
    expect(orm.memory.findById("k1")).toBeNull();
    expect(audit).toHaveBeenCalledWith("memory.deleted", "memory", { key: "k1" });
  });

  it("DELETE /memory clears through the door and keeps its audit (#7793)", async () => {
    const { sql, orm, audit } = setup();
    const spy = cannedTool({});
    orm.memory.create({ key: "k1", value: "v1", updatedAt: "u1" });
    const res = await handleMemoryResetRoutes(undefined, undefined, {
      ensureTables: () => sql,
      getOrm: () => orm,
      audit,
      abortAllRequests: () => {},
      resetTurnState: () => {},
      clearConversationMessages: async () => {},
    } as never, req("DELETE", "/api/memory"), urlOf("/api/memory"), "/api/memory", "s1");
    expect(await res!.json()).toEqual({ success: true });
    expect(spy).not.toHaveBeenCalled();
    expect(orm.memory.findMany()).toEqual([]);
    expect(audit).toHaveBeenCalledWith("memory.cleared", "memory", {});
  });
});

describe("contract: real ORM, seeded rows, shapes preserved", () => {
  it("GET /payments/transactions keeps mapping + summary stats", async () => {
    const { sql, orm, audit } = setup();
    orm.transactions.create({
      id: "tx1", sessionId: "s1", action: "charge", amount: 100, currency: "USD",
      customer: "C", gateway: "stripe", gatewayRef: "", status: "completed",
      checkoutUrl: "", proposerDid: "did:p", authorizerDid: "did:a",
      proofSignature: "sig", note: "", createdAt: "t1", updatedAt: "t1",
    });
    orm.transactions.create({
      id: "tx2", sessionId: "s1", action: "refund", amount: 30, currency: "USD",
      customer: "C", gateway: "stripe", gatewayRef: "", status: "completed",
      checkoutUrl: "", proposerDid: "did:p", authorizerDid: "did:a",
      proofSignature: "sig", note: "", createdAt: "t2", updatedAt: "t2",
    });
    orm.transactions.create({
      id: "tx3", sessionId: "s1", action: "charge", amount: 50, currency: "USD",
      customer: "C", gateway: "stripe", gatewayRef: "", status: "awaiting_confirmation",
      checkoutUrl: "", proposerDid: "did:p", authorizerDid: "did:a",
      proofSignature: "sig", note: "", createdAt: "t3", updatedAt: "t3",
    });
    const res = await handlePaymentsRoutes(undefined, undefined, {
      env: {} as Env,
      ensureTables: () => sql,
      getOrm: () => orm,
      audit,
    } as never, req("GET", "/api/payments/transactions"), urlOf("/api/payments/transactions"), "/api/payments/transactions", "s1");
    const body = await res!.json();
    expect(body.count).toBe(3);
    expect(body.summary).toEqual({ totalVolume: 70, completedCount: 2, pendingCount: 1, verifiedDidCount: 3 });
    expect(body.transactions[0].id).toBe("tx3");
  });

  it("GET /audit keeps session filter, payload parse, and limit clamp", async () => {
    const { sql, orm, audit } = setup();
    // #6102: the event log lives in D1 now — seeded through the real
    // chained store; the route passes its env to the command.
    const mock = new MockD1Database();
    const store = new D1AuditEventStore(createD1AuditEventDb(mock as never));
    const mk = (id: string, sessionId: string, createdAt: string) =>
      store.create({
        id,
        sessionId,
        type: "t",
        agent: "a",
        payload: JSON.stringify({ k: id }),
        createdAt,
      } as unknown as AuditEvent);
    await mk("e1", "s1", "t1");
    await mk("e2", "s1", "t2");
    await mk("e3", "s1", "t3");
    await mk("eX", "other", "t4");
    const ctx = {
      ensureTables: () => sql,
      getOrm: () => orm,
      audit,
      recordAudit: () => ({ id: "x", type: "t", agent: "a", payload: {}, created_at: "t" }),
      env: { AGENT_DB: mock },
    } as never;
    const limited = await handleAuditRoutes(undefined, undefined, ctx, req("GET", "/api/audit?limit=2"), urlOf("/api/audit?limit=2"), "/api/audit", "s1");
    const limitedBody = await limited!.json();
    expect(limitedBody.count).toBe(2);
    expect(limitedBody.events.map((e: any) => e.id)).toEqual(["e3", "e2"]);
    expect(limitedBody.events[0].payload).toEqual({ k: "e3" });
    const all = await handleAuditRoutes(undefined, undefined, ctx, req("GET", "/api/audit?limit=5000"), urlOf("/api/audit?limit=5000"), "/api/audit", "s1");
    expect((await all!.json()).count).toBe(3);
  });

  it("GET /memory caps at 100, newest first", async () => {
    const { sql, orm, audit } = setup();
    for (let i = 0; i < 105; i++) {
      orm.memory.create({ key: `k${i}`, value: `v${i}`, updatedAt: `u${String(i).padStart(3, "0")}` });
    }
    const res = await handleMemoryResetRoutes(undefined, undefined, {
      ensureTables: () => sql,
      getOrm: () => orm,
      audit,
      abortAllRequests: () => {},
      resetTurnState: () => {},
      clearConversationMessages: async () => {},
    } as never, req("GET", "/api/memory"), urlOf("/api/memory"), "/api/memory", "s1");
    const body = await res!.json();
    expect(body.count).toBe(100);
    expect(body.memories[0].key).toBe("k104");
  });

  it("DELETE /memory?key= and DELETE /memory remove rows and audit", async () => {
    const { sql, orm, audit } = setup();
    orm.memory.create({ key: "k1", value: "v1", updatedAt: "u1" });
    orm.memory.create({ key: "k2", value: "v2", updatedAt: "u2" });
    const ctx = {
      ensureTables: () => sql,
      getOrm: () => orm,
      audit,
      abortAllRequests: () => {},
      resetTurnState: () => {},
      clearConversationMessages: async () => {},
    } as never;
    const del = await handleMemoryResetRoutes(undefined, undefined, ctx, req("DELETE", "/api/memory?key=k1"), urlOf("/api/memory?key=k1"), "/api/memory", "s1");
    expect(await del!.json()).toEqual({ success: true });
    expect(orm.memory.findById("k1")).toBeNull();
    expect(orm.memory.findById("k2")).not.toBeNull();
    expect(audit).toHaveBeenCalledWith("memory.deleted", "memory", { key: "k1" });
    const clear = await handleMemoryResetRoutes(undefined, undefined, ctx, req("DELETE", "/api/memory"), urlOf("/api/memory"), "/api/memory", "s1");
    expect(await clear!.json()).toEqual({ success: true });
    expect(orm.memory.findMany()).toEqual([]);
    expect(audit).toHaveBeenCalledWith("memory.cleared", "memory", {});
  });

  it("POST /schema/query with no table queries mas_categories", async () => {
    const { orm } = setup();
    orm.categories.create({
      id: "c1", name: "Cat", slug: "cat", description: "d", icon: "🏷️",
      isActive: true, sortOrder: 1, createdAt: "t", updatedAt: "t",
    });
    const res = await handleSchemaRoutes(undefined, undefined, {
      getOrm: () => orm,
    } as never, req("POST", "/api/schema/query", {}), urlOf("/api/schema/query"), "/api/schema/query", "s1");
    const body = await res!.json();
    expect(body.tableName).toBe("mas_categories");
    expect(body.rows.some((r: any) => r.id === "c1")).toBe(true);
  });

  it("GET /revenue passes the ORM summary through", async () => {
    const { sql, orm, audit } = setup();
    const mock = new MockD1Database();
    const expected = await runRestTool("get_revenue_summary", {}, { env: { AGENT_DB: mock }, orm, sessionId: "s1", audit });
    const res = await handleAdsRevenueReferralsRoutes(undefined, undefined, {
      env: { AGENT_DB: mock },
      getOrm: () => orm,
      ensureTables: () => sql,
      audit,
    } as never, req("GET", "/api/revenue"), urlOf("/api/revenue"), "/api/revenue", "s1");
    expect(await res!.json()).toEqual(expected);
  });
});

describe("bridge: restToolBridge dispatches by command name", () => {
  it("runs a real command against the route orm", async () => {
    const { orm, audit } = setup();
    const mock = new MockD1Database();
    const ctx = { env: { AGENT_DB: mock }, orm, sessionId: "s1", audit };
    const out = await runRestTool("get_revenue_summary", {}, ctx);
    const direct = await McpToolFactory.executeTool("get_revenue_summary", {}, ctx as never);
    expect(out).toEqual(direct);
  });

  it("rejects an unregistered tool name like the factory", async () => {
    const { sql, orm, audit } = setup();
    await expect(runRestTool("no_such_tool", {}, { orm, sessionId: "s1", audit })).rejects.toThrow(
      "MCP Tool 'no_such_tool' is not registered"
    );
  });

  it("source pin: reduced routes dispatch through the bridge, not inline queries", async () => {
    const { readFileSync } = await import("node:fs");
    const schemaSrc = readFileSync("src/server/routes/handlers/schema.ts", "utf8");
    expect(schemaSrc).toContain("executeSupraRecOperation");
    expect(schemaSrc).not.toContain("orm.listTables()");
    expect(schemaSrc).not.toContain("orm.getTableData(");
    const auditSrc = readFileSync("src/server/routes/handlers/audit.ts", "utf8");
    expect(auditSrc).toContain("executeSupraRecOperation");
    expect(auditSrc).not.toContain("FROM mas_events WHERE session_id");
    const memorySrc = readFileSync("src/server/routes/handlers/memoryReset.ts", "utf8");
    expect(memorySrc).toContain("executeSupraRecOperation");
    expect(memorySrc).not.toContain("FROM mas_memory ORDER BY");
    const paymentsSrc = readFileSync("src/server/routes/handlers/payments.ts", "utf8");
    expect(paymentsSrc).toContain("executePlatformCommand");
    expect(paymentsSrc).not.toContain("FROM mas_transactions ORDER BY created_at DESC LIMIT 50");
  });
});

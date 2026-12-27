/**
 * Issue #524: both payment create paths silently defaulted an omitted
 * or unparseable amount to $10 — `Number(body.amount) || 10` in
 * POST /payments/create (src/server/routes/handlers/payments.ts) and
 * `Number(input.amount) || 10` in the MCP draft_payment command
 * (src/mcps/openaimp/commands.ts). A create that never named an amount produced
 * a real $10 checkout session and a $10 ledger row; an amount-less
 * draft sat at $10 awaiting a human confirm into the same.
 *
 * The fix shipped directly on main in 4a7e688 ("fix(payments): reject
 * missing/invalid amount instead of defaulting to $10 (#524)"): both
 * paths validate up front — the route returns 400 and the command
 * throws, both with "amount is required and must be a positive
 * number", and neither writes a transaction row or an audit event for
 * a rejected create. That commit landed with NO tests; this file pins
 * the contract so a future refactor cannot quietly restore a default
 * (the same treatment as the alias-auth pins for #181 in PR #486).
 *
 * Route harness mirrors tests/payment_description_honesty.test.ts
 * (#514) / tests/payment_create_gateway_validation.test.ts (#156):
 * agent-SDK module mocks, FakeD1Database, and fetch stubbed at the
 * real gateway endpoints. MCP cases invoke DraftPaymentCommand
 * directly with the context shape of tests/mcp.test.ts /
 * tests/patterns_solid.test.ts (DatabaseORM over FakeD1Database).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

// #8030 successor: payment tools are SupraPay one-definitions, not
// command classes; drive the core handler through the definition.
import { payOperationByServedName, SUPRAPAY_HANDLERS } from "@supra/pay";
const payOp = (name: string) => {
  const op = payOperationByServedName(name)!;
  return {
    name: op.mcpName,
    description: op.description,
    zodSchema: op.inputSchema,
    execute: (input: any, context: any) => SUPRAPAY_HANDLERS[name](input, context),
  };
};

// src/supra/supravia/adapters/orchestratorWorkerHost.ts pulls in `cloudflare:`-adjacent SDK entry
// points the node test loader cannot resolve. Mock them with plain
// stand-ins (same pattern as tests/payment_webhook_default_deny.test.ts).
vi.mock("@cloudflare/ai-chat", () => {
  return {
    AIChatAgent: class MockAIChatAgent {
      ctx: any;
      env: any;
      constructor(ctx: any, env: any) {
        this.ctx = ctx;
        this.env = env;
      }
    },
  };
});
vi.mock("agents", () => {
  // Issue #1738: OrchestratorAgent/ResearchExecutor/TradingAgent are
  // Agents SDK actors now, so the mock must export the Agent base
  // the classes extend (previously Think, aliased to a stub).
  return {
    routeAgentRequest: async () => null,
    Agent: class MockAgent {
      ctx: any;
      env: any;
      constructor(ctx: any, env: any) {
        this.ctx = ctx;
        this.env = env;
      }
      // Schedule methods are inert under Node (the old Think stub's
      // contract): production schedule calls resolve without firing.
      async schedule(_when: unknown, _callback: string, _payload?: unknown, _options?: unknown) {
        return { id: "mock-schedule" };
      }
      async scheduleEvery(_intervalSeconds: number, _callback: string, _payload?: unknown) {
        return { id: "mock-schedule" };
      }
    },
  };
});
vi.mock("agents/mcp", () => {
  return { McpAgent: class MockMcpAgent {} };
});
vi.mock("agents/x402", () => {
  return { withX402: (cls: any) => cls };
});

import { OrchestratorWorkerHost as OrchestratorAgent } from "../src/supra/supravia/adapters/orchestratorWorkerHost";
import { FakeD1Database } from "./helpers/fakeD1";
import { MockD1Database } from "./mock-d1";
import { createD1AuditEventDb, D1AuditEventStore } from "@supra/aud";
import { DatabaseORM } from "../src/orm";
import type { McpToolContext } from "../src/patterns/interfaces";
import type { Env } from "../src/types";

const AMOUNT_ERROR = "amount is required and must be a positive number";

const makeEnv = (overrides: Record<string, unknown> = {}): Env =>
  ({
    AI: {} as any,
    AI_SEARCH_ENDPOINT: "https://mock.search",
    ORCHESTRATOR_AGENT: {} as any,
    AGENT_SESSIONS: {} as any,
    // #6102: audit rows land in D1 now — a fresh mock per makeEnv
    // call, so each test's agent gets its own audit table.
    AGENT_DB: new MockD1Database() as any,
    STRIPE_SECRET_KEY: "sk_test_mock",
    PAYPAL_CLIENT_ID: "paypal-client-id-524",
    PAYPAL_CLIENT_SECRET: "paypal-secret-524",
    LEMONSQUEEZY_API_KEY: "ls-api-key-524",
    LEMONSQUEEZY_STORE_ID: "store-524",
    ...overrides,
  }) as Env;

function stubGatewayFetch() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: any, init?: any) => {
      const url = String(input);
      if (url.includes("api.stripe.com/v1/checkout/sessions")) {
        return {
          ok: true,
          status: 200,
          statusText: "OK",
          json: async () => ({
            id: "cs_test_524",
            url: "https://checkout.stripe.com/c/pay/cs_test_524",
          }),
        } as any;
      }
      if (url.includes("/v1/oauth2/token")) {
        return { ok: true, status: 200, json: async () => ({ access_token: "tok-524" }) } as any;
      }
      if (url.includes("/v2/checkout/orders")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            id: "PP-ORDER-524",
            links: [
              {
                rel: "approve",
                href: "https://www.sandbox.paypal.com/checkoutnow?token=PP-ORDER-524",
              },
            ],
          }),
        } as any;
      }
      if (url.includes("api.lemonsqueezy.com/v1/checkouts")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            data: { id: "ls_524", attributes: { url: "https://checkout.lemonsqueezy.com/ls_524" } },
          }),
        } as any;
      }
      throw new Error(`Unexpected fetch in test: ${url}`);
    }),
  );
}

describe("POST /payments/create — amount is required, never defaulted (#524)", () => {
  beforeEach(stubGatewayFetch);
  afterEach(() => vi.unstubAllGlobals());

  const makeAgent = (env: Env) => {
    const sql = new FakeD1Database();
    // #7530: one D1 store — the agent ledger and AGENT_DB are the same fake.
    (env as any).AGENT_DB = sql;
    const ctx = {
      id: { toString: () => "payments-creator-524" },
      storage: { sql },
      waitUntil: vi.fn(),
    };
    const agent = new OrchestratorAgent(ctx as any, env);
    // #6102: read audit rows from the same mock bound as AGENT_DB.
    const d1Store = new D1AuditEventStore(createD1AuditEventDb((env as any).AGENT_DB as never));
    return { agent, sql, d1Store };
  };

  const postCreate = (agent: OrchestratorAgent, body: Record<string, unknown>) =>
    agent.onRequest(
      new Request("https://agent.internal/payments/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
    );

  const allTx = (sql: FakeD1Database) =>
    sql.sqlite.prepare("SELECT * FROM mas_transactions").all() as any[];
  // #1690: the create audit is now the draft command's
  // payment.awaiting_confirmation (payment.created no longer exists).
  // #6102: audit rows land in D1 now (the DO mas_events table is
  // frozen history). The orchestrator's audit() is sync
  // fire-and-forget, so poll briefly until the row lands.
  const createdAudits = (d1Store: D1AuditEventStore) =>
    d1Store.findMany({ where: { type: "payment.awaiting_confirmation" } });
  async function pollAuditEvents(d1Store: D1AuditEventStore, type: string) {
    let rows = await d1Store.findMany({ where: { type } });
    for (let i = 0; i < 50 && rows.length === 0; i++) {
      await new Promise((r) => setTimeout(r, 20));
      rows = await d1Store.findMany({ where: { type } });
    }
    return rows;
  }

  // The agent lazily seeds two ledger rows on its first request
  // (pay_init_stripe / pay_init_paypal — #175's territory), so assertions
  // diff against the baseline captured after construction and exclude the
  // seed ids: "no row written" means no NEW row (pattern from #156).
  const SEED_IDS = new Set(["pay_init_stripe", "pay_init_paypal"]);
  const baseline = async (d1Store: D1AuditEventStore, sql: FakeD1Database) => ({
    txIds: new Set(allTx(sql).map((r) => r.id as string)),
    audits: (await createdAudits(d1Store)).length,
  });
  const newTx = (sql: FakeD1Database, base: { txIds: Set<string> }) =>
    allTx(sql).filter((r) => !base.txIds.has(r.id) && !SEED_IDS.has(r.id));

  const expectRejected = async (body: Record<string, unknown>) => {
    const { agent, sql, d1Store } = makeAgent(makeEnv());
    const base = await baseline(d1Store, sql);
    const res = await postCreate(agent, body);
    expect(res.status).toBe(400);
    const json = (await res.json()) as any;
    expect(json.error).toBe(AMOUNT_ERROR);
    expect(newTx(sql, base)).toHaveLength(0);
    // A rejected create writes no audit (direct read: nothing is
    // in flight for this type on a fresh D1).
    expect(await createdAudits(d1Store)).toHaveLength(base.audits);
  };

  it("amount omitted: 400 with the contract error, no transaction row, no payment.awaiting_confirmation audit", async () => {
    await expectRejected({ customer: "Acme Corp", gateway: "stripe" });
  });

  it("amount unparseable ('abc'): 400, no transaction row, no payment.awaiting_confirmation audit", async () => {
    await expectRejected({ amount: "abc", customer: "Acme Corp", gateway: "stripe" });
  });

  it("amount zero: 400, no transaction row, no payment.awaiting_confirmation audit", async () => {
    await expectRejected({ amount: 0, customer: "Acme Corp", gateway: "stripe" });
  });

  it("amount negative (-5): 400, no transaction row, no payment.awaiting_confirmation audit", async () => {
    await expectRejected({ amount: -5, customer: "Acme Corp", gateway: "stripe" });
  });

  it("control — a valid amount creates exactly as before (200, one row, one audit)", async () => {
    const { agent, sql, d1Store } = makeAgent(makeEnv());
    const base = await baseline(d1Store, sql);
    const res = await postCreate(agent, { amount: 25, customer: "Acme Corp", gateway: "stripe" });
    expect(res.status).toBe(200);
    const json = (await res.json()) as any;
    expect(json.success).toBe(true);
    expect(json.transaction.amount).toBe(25);
    const rows = newTx(sql, base);
    expect(rows).toHaveLength(1);
    expect(rows[0].amount).toBe(25);
    expect(await pollAuditEvents(d1Store, "payment.awaiting_confirmation")).toHaveLength(
      base.audits + 1,
    );
  });
});

describe("MCP draft_payment — amount is required, never defaulted (#524)", () => {
  let sql: FakeD1Database;
  let orm: DatabaseORM;
  let auditMock: ReturnType<typeof vi.fn>;
  let context: McpToolContext;

  const allTx = () => sql.sqlite.prepare("SELECT * FROM mas_transactions").all() as any[];

  beforeEach(() => {
    sql = new FakeD1Database();
    orm = new DatabaseORM(sql as never);
    auditMock = vi.fn();
    context = { env: makeEnv(), orm, sessionId: "session_amount_pin", audit: auditMock as any };
  });

  it("amount missing (customer present): throws the contract error and creates no transaction", async () => {
    const before = allTx().length;
    const cmd = payOp("mcp_pay_draft_payment");
    await expect(cmd.execute({ customer: "Acme Corp" } as any, context)).rejects.toThrow(
      AMOUNT_ERROR,
    );
    expect(allTx()).toHaveLength(before);
    expect(auditMock.mock.calls.some((c) => c[0] === "payment.awaiting_confirmation")).toBe(false);
  });

  it("amount unparseable ('x'): throws the contract error and creates no transaction", async () => {
    const before = allTx().length;
    const cmd = payOp("mcp_pay_draft_payment");
    await expect(
      cmd.execute({ customer: "Acme Corp", amount: "x" } as any, context),
    ).rejects.toThrow(AMOUNT_ERROR);
    expect(allTx()).toHaveLength(before);
    expect(auditMock.mock.calls.some((c) => c[0] === "payment.awaiting_confirmation")).toBe(false);
  });

  it("control — a valid amount drafts exactly as before (awaiting_confirmation, one row)", async () => {
    const before = allTx().length;
    const cmd = payOp("mcp_pay_draft_payment");
    const result = await cmd.execute(
      { amount: 25, customer: "Acme Corp", gateway: "stripe" },
      context,
    );
    expect(result.status).toBe("awaiting_confirmation");
    expect(result.requiresConfirmation).toBe(true);
    expect(result.amount).toBe(25);
    expect(result.draftId.startsWith("pay_")).toBe(true);
    const rows = allTx();
    expect(rows).toHaveLength(before + 1);
    expect(rows[rows.length - 1].amount).toBe(25);
  });
});

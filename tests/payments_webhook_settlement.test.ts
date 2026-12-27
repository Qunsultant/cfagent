/**
 * Issue #932: gateway webhook settlement was a silent no-op.
 *
 * External payment webhooks are intercepted in src/server.ts and forwarded
 * to the OrchestratorAgent instance `system_webhook_receiver` — but payment
 * drafts are created in PER-USER instances (POST /payments/create, the MAS
 * draftPayment tool, the MCP draft_payment command), each with its own
 * SQLite store. The settlement UPDATE in the webhook handler therefore ran
 * against the receiver instance's (empty) mas_transactions, matched 0 rows
 * for every real draft, and the handler still returned { received: true }
 * and audited payment.settled_webhook into the wrong instance.
 *
 * The fix, pinned here end to end:
 * - every draft create path records draftId → owning instance in the
 *   D1 `iaaa_claims` "payments" bucket (key `draftowner:<draftId>`, value = the
 *   session identity the draft row was written under — the same identity
 *   stored in the row's session_id), written with the store's atomic
 *   consume op so the first owner stands;
 * - the webhook handler, after the unchanged provider + HMAC gates, settles
 *   LOCALLY when the row is in its own store (ownership by possession);
 *   otherwise it resolves the owner from the registry and forwards the
 *   verified webhook (raw body + original headers + an
 *   `x-webhook-settlement-owner` routing header) to the owning instance,
 *   which re-verifies and settles in its own store, so the audit lands in
 *   the owning instance too;
 * - a settlement that matches no draft is LOUD: HTTP 404 with
 *   { received: false, settled: false, unmatched: true }, a structured
 *   `payments.webhook_settlement_unmatched` error event (level error, on
 *   the console-info JSON fallback — #3515 S3), and a
 *   payment.settled_webhook_unmatched audit in the instance that
 *   determined the miss — never a silent { received: true }.
 *
 * Tenant isolation: routing derives ONLY from the registry entry written
 * by the owning instance's own create flow; the webhook payload contributes
 * nothing but the draftId. A settlement hop addressed to another tenant is
 * refused (502, misrouted) and settles nothing.
 *
 * Harness mirrors tests/payment_webhook_default_deny.test.ts (#148) and
 * tests/payment_create_gateway_validation.test.ts (#156): agent-SDK module
 * mocks, one real OrchestratorAgent per instance over its own
 * FakeD1Database, genuine HMAC signatures via the repo's crypto helper,
 * fetch stubbed at the gateways' real endpoints. Draft-owner claims
 * land in the world's MockD1 `iaaa_claims` table (#7385), and the
 * ORCHESTRATOR_AGENT fake dispatches stub fetches to the addressed agent.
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
import { createMAS } from "../src/agents/mas";
import { DatabaseORM } from "../src/orm";
import { registerDraftOwner, resolveDraftOwner } from "../src/payments/draftOwners";
import { computeHmacSha256Hex } from "../src/services/cryptoUtils";
import { FakeD1Database } from "./helpers/fakeD1";
import { MockSqlStorage } from "./mock-sql";
import { createD1AuditEventDb, D1AuditEventStore } from "@supra/aud";
import type { Env } from "../src/types";

const STRIPE_WH_SECRET = "whsec_unit_test_932";
const SENTINEL_TS = "2020-01-01T00:00:00.000Z";

const RECEIVER = "sess-webhook-receiver";
const ALICE = "sess-alice";
const BOB = "sess-bob";
const DAVE = "sess-dave";

/** ORCHESTRATOR_AGENT fake: stub fetches dispatch to the addressed agent. */
class FakeAgentNamespace {
  agents = new Map<string, OrchestratorAgent>();

  idFromName(name: string) {
    return name;
  }

  idFromString(id: string) {
    return id;
  }

  get(key: unknown) {
    const agents = this.agents;
    return {
      fetch: async (req: Request) => {
        const agent = agents.get(String(key));
        if (!agent) return Response.json({ error: "unknown instance" }, { status: 404 });
        return agent.onRequest(req);
      },
    };
  }
}

interface World {
  env: Env;
  ns: FakeAgentNamespace;
  agents: Map<string, { agent: OrchestratorAgent; sql: FakeD1Database }>;
  // #6102: all four instances share ONE env (hence one memoized
  // audit port and one D1); rows are told apart by sessionId.
  d1Store: D1AuditEventStore;
}

function makeWorld(): World {
  const ns = new FakeAgentNamespace();
  const d1Mock = new FakeD1Database();
  const d1Store = new D1AuditEventStore(createD1AuditEventDb(d1Mock as never));
  const env = {
    AI: {} as any,
    AI_SEARCH_ENDPOINT: "https://mock.search",
    ORCHESTRATOR_AGENT: ns as any,
    AGENT_SESSIONS: {} as any,
    // #6102: audit rows land in D1 now — one mock for the whole
    // world (the shared env memoizes one port); fresh per world,
    // so each test gets its own audit table.
    AGENT_DB: d1Mock as any,
    STRIPE_SECRET_KEY: "sk_test_mock",
    STRIPE_WEBHOOK_SECRET: STRIPE_WH_SECRET,
  } as Env;

  const agents = new Map<string, { agent: OrchestratorAgent; sql: FakeD1Database }>();
  for (const identity of [RECEIVER, ALICE, BOB, DAVE]) {
    // #7530: one shared D1 store for every instance; rows are told
    // apart by session_id, not by per-instance DO storage.
    const sql = d1Mock;
    const ctx = {
      id: { toString: () => identity, name: identity },
      // Framework substrate storage (cf_agents_* tables, sync DO sql)
      // stays per-instance; application data lives in the shared D1
      // above. Passing the async FakeD1 here makes every sync
      // ensureTables exec a floating rejected promise.
      storage: { sql: new MockSqlStorage() },
      waitUntil: vi.fn(),
    };
    const agent = new OrchestratorAgent(ctx as any, env);
    agents.set(identity, { agent, sql });
    ns.agents.set(identity, agent);
  }
  return { env, ns, agents, d1Store };
}

/** Fetch stubbed at the gateways' real endpoints, as in the #156 tests. */
function stubGatewayFetch() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: any) => {
      const url = String(input);
      if (url.includes("api.stripe.com/v1/checkout/sessions")) {
        return {
          ok: true,
          status: 200,
          statusText: "OK",
          json: async () => ({
            id: "cs_test_932",
            url: "https://checkout.stripe.com/c/pay/cs_test_932",
          }),
        } as any;
      }
      throw new Error(`Unexpected fetch in test: ${url}`);
    }),
  );
}

async function stripeSignature(body: string, secret: string, ts = Math.floor(Date.now() / 1000)) {
  const v1 = await computeHmacSha256Hex(secret, `${ts}.${body}`);
  return `t=${ts},v1=${v1}`;
}

const txRow = (sql: FakeD1Database, draftId: string) =>
  sql.sqlite.prepare("SELECT * FROM mas_transactions WHERE id = ?").all(draftId)[0] as any;

// #6102: audit rows land in D1 now (the DO mas_events table is
// frozen history), one table shared by the world's four instances
// — filter by the writing instance's sessionId. The orchestrator's
// audit() is sync fire-and-forget, so poll briefly until the row lands.
const auditsOf = async (world: World, identity: string, type: string) =>
  (await world.d1Store.findMany({ where: { type } })).filter((r) => r.sessionId === identity);
async function pollAuditsOf(world: World, identity: string, type: string) {
  let rows = await auditsOf(world, identity, type);
  for (let i = 0; i < 50 && rows.length === 0; i++) {
    await new Promise((r) => setTimeout(r, 20));
    rows = await auditsOf(world, identity, type);
  }
  return rows;
}

/** Create a draft through the real POST /payments/create route in `identity`'s instance. */
async function createDraftViaRoute(world: World, identity: string): Promise<string> {
  const { agent } = world.agents.get(identity)!;
  const res = await agent.onRequest(
    new Request("https://agent.internal/payments/create", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        amount: 25,
        currency: "USD",
        customer: "Acme Corp",
        gateway: "stripe",
        description: "webhook settlement test draft",
      }),
    }),
  );
  expect(res.status).toBe(200);
  const json = (await res.json()) as any;
  expect(json.success).toBe(true);
  const draftId = json.transaction.id as string;
  // Model time passing between creation and the gateway webhook so the
  // settle UPDATE's updated_at is distinguishable (the #148 sentinel).
  world.agents
    .get(identity)!
    .sql.sqlite.prepare("UPDATE mas_transactions SET updated_at = ? WHERE id = ?")
    .run(SENTINEL_TS, draftId);
  return draftId;
}

/** Deliver a genuinely signed Stripe webhook naming `draftId` to an instance. */
async function postStripeWebhook(
  world: World,
  identity: string,
  draftId: string,
  extraHeaders: Record<string, string> = {},
): Promise<Response> {
  const body = JSON.stringify({
    type: "checkout.session.completed",
    data: { object: { client_reference_id: draftId } },
  });
  const { agent } = world.agents.get(identity)!;
  return agent.onRequest(
    new Request("https://agent.internal/payments/webhook?provider=stripe", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "stripe-signature": await stripeSignature(body, STRIPE_WH_SECRET),
        ...extraHeaders,
      },
      body,
    }),
  );
}

/** Read the registry exactly as production code does (D1 iaaa_claims). */
async function registeredOwner(world: World, draftId: string): Promise<string | null> {
  return resolveDraftOwner(world.env, draftId);
}

describe("gateway webhook settlement routes to the draft-owning instance (#932)", () => {
  let world: World;
  let infoSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    world = makeWorld();
    stubGatewayFetch();
    infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    infoSpy.mockRestore();
  });

  it("end to end: a draft created in a per-user instance settles from a webhook delivered to the receiver instance", async () => {
    const draftId = await createDraftViaRoute(world, ALICE);

    // The draft row is Alice's (session-scoped in the shared D1 store).
    expect(txRow(world.agents.get(ALICE)!.sql, draftId)).toBeTruthy();
    expect(txRow(world.agents.get(RECEIVER)!.sql, draftId)?.session_id).toBe(ALICE);
    expect(await registeredOwner(world, draftId)).toBe(ALICE);

    const res = await postStripeWebhook(world, RECEIVER, draftId);
    expect(res.status).toBe(200);
    const json = (await res.json()) as any;
    expect(json.received).toBe(true);
    expect(json.settled).toBe(true);

    // The OWNING instance's row settled (updated_at advanced past the
    // sentinel — FakeD1Database applies only parameterized assignments,
    // the #148 assertion style) and the settled audit landed THERE.
    const aliceSql = world.agents.get(ALICE)!.sql;
    expect(txRow(aliceSql, draftId)?.updated_at).not.toBe(SENTINEL_TS);
    const settled = await pollAuditsOf(world, ALICE, "payment.settled_webhook");
    expect(settled).toHaveLength(1);
    expect(JSON.parse(settled[0].payload as unknown as string).draftId).toBe(draftId);

    // The receiver audited no settlement of its own, and no other
    // instance was touched.
    expect(await auditsOf(world, RECEIVER, "payment.settled_webhook")).toHaveLength(0);
    expect(txRow(world.agents.get(BOB)!.sql, draftId)?.session_id).toBe(ALICE);
    expect(await auditsOf(world, BOB, "payment.settled_webhook")).toHaveLength(0);
  });

  it("an unmatched settlement is loud: 404, unmatched audit in the receiver, structured error event, nothing settled", async () => {
    const res = await postStripeWebhook(world, RECEIVER, "pay_no_such_draft");
    expect(res.status).toBe(404);
    const json = (await res.json()) as any;
    expect(json.received).toBe(false);
    expect(json.settled).toBe(false);
    expect(json.unmatched).toBe(true);
    // #3515 S3: the unmatched settlement now travels as a structured
    // payments.webhook_settlement_unmatched event (level error) on the
    // console-info JSON fallback, not a console.error line.
    const events: Array<{ operation: string; level: string; fields: Record<string, unknown> }> = [];
    for (const call of infoSpy.mock.calls) {
      try {
        const parsed = JSON.parse(String(call[0])) as {
          operation?: unknown;
          level?: unknown;
          fields?: unknown;
        };
        if (parsed && typeof parsed.operation === "string") {
          events.push({
            operation: parsed.operation,
            level: typeof parsed.level === "string" ? parsed.level : "",
            fields:
              parsed.fields && typeof parsed.fields === "object"
                ? (parsed.fields as Record<string, unknown>)
                : {},
          });
        }
      } catch {
        // Non-JSON console.info lines are not structured events.
      }
    }
    const unmatchedEvent = events.find(
      (e) => e.operation === "payments.webhook_settlement_unmatched",
    );
    expect(unmatchedEvent).toBeDefined();
    expect(unmatchedEvent?.level).toBe("error");
    expect(unmatchedEvent?.fields.draftId).toBe("pay_no_such_draft");
    expect(String(unmatchedEvent?.fields.message ?? "")).toContain("webhook settlement unmatched");

    const unmatched = await pollAuditsOf(world, RECEIVER, "payment.settled_webhook_unmatched");
    expect(unmatched).toHaveLength(1);
    expect(JSON.parse(unmatched[0].payload as unknown as string).draftId).toBe("pay_no_such_draft");
    expect(await auditsOf(world, RECEIVER, "payment.settled_webhook")).toHaveLength(0);
  });

  it("a registered owner whose row is missing is loud at the owner, and the receiver propagates it", async () => {
    // A registration exists for Dave but no draft row exists anywhere
    // (e.g. the row was removed after registration).
    await registerDraftOwner(world.env, "pay_ghost_932", DAVE);

    const res = await postStripeWebhook(world, RECEIVER, "pay_ghost_932");
    expect(res.status).toBe(404);
    const json = (await res.json()) as any;
    expect(json.received).toBe(false);
    expect(json.unmatched).toBe(true);

    const unmatched = await pollAuditsOf(world, DAVE, "payment.settled_webhook_unmatched");
    expect(unmatched).toHaveLength(1);
    expect(JSON.parse(unmatched[0].payload as unknown as string).reason).toBe("owner_row_missing");
    expect(await auditsOf(world, DAVE, "payment.settled_webhook")).toHaveLength(0);
  });

  it("tenant isolation, both directions: each webhook settles only its own tenant's draft", async () => {
    const aliceDraft = await createDraftViaRoute(world, ALICE);
    const bobDraft = await createDraftViaRoute(world, BOB);
    const aliceSql = world.agents.get(ALICE)!.sql;
    const bobSql = world.agents.get(BOB)!.sql;

    // Bob's settlement settles Bob's row and leaves Alice's untouched.
    const resBob = await postStripeWebhook(world, RECEIVER, bobDraft);
    expect(resBob.status).toBe(200);
    expect(txRow(bobSql, bobDraft)?.updated_at).not.toBe(SENTINEL_TS);
    expect(txRow(aliceSql, aliceDraft)?.updated_at).toBe(SENTINEL_TS);
    expect(await auditsOf(world, ALICE, "payment.settled_webhook")).toHaveLength(0);
    expect(await pollAuditsOf(world, BOB, "payment.settled_webhook")).toHaveLength(1);

    // Alice's settlement then settles Alice's row only.
    const resAlice = await postStripeWebhook(world, RECEIVER, aliceDraft);
    expect(resAlice.status).toBe(200);
    expect(txRow(aliceSql, aliceDraft)?.updated_at).not.toBe(SENTINEL_TS);
  });

  it("a settlement hop addressed to another tenant is refused and settles nothing", async () => {
    const aliceDraft = await createDraftViaRoute(world, ALICE);
    const aliceSql = world.agents.get(ALICE)!.sql;

    // Deliver the webhook straight to Alice's instance but addressed
    // (via the internal routing header) to Bob: Alice must refuse —
    // she never settles on another tenant's behalf.
    const res = await postStripeWebhook(world, ALICE, aliceDraft, {
      "x-webhook-settlement-owner": BOB,
    });
    expect(res.status).toBe(502);
    const json = (await res.json()) as any;
    expect(json.received).toBe(false);
    expect(json.settled).toBe(false);
    expect(txRow(aliceSql, aliceDraft)?.updated_at).toBe(SENTINEL_TS);
    expect(await auditsOf(world, ALICE, "payment.settled_webhook")).toHaveLength(0);
    const unmatched = await pollAuditsOf(world, ALICE, "payment.settled_webhook_unmatched");
    expect(unmatched).toHaveLength(1);
    expect(JSON.parse(unmatched[0].payload as unknown as string).reason).toBe("misrouted");
  });

  it("a draft in the receiving instance itself still settles locally (ownership by possession)", async () => {
    const draftId = await createDraftViaRoute(world, RECEIVER);
    const res = await postStripeWebhook(world, RECEIVER, draftId);
    expect(res.status).toBe(200);
    const json = (await res.json()) as any;
    expect(json.settled).toBe(true);
    const receiverSql = world.agents.get(RECEIVER)!.sql;
    expect(txRow(receiverSql, draftId)?.updated_at).not.toBe(SENTINEL_TS);
    expect(await pollAuditsOf(world, RECEIVER, "payment.settled_webhook")).toHaveLength(1);
  });
});

describe("every draft create path records the owning instance (#932)", () => {
  let world: World;

  beforeEach(() => {
    world = makeWorld();
    stubGatewayFetch();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("the MCP draft_payment command registers its draft's owner", async () => {
    const sql = new FakeD1Database();
    const orm = new DatabaseORM(sql as never);
    const cmd = payOp("mcp_pay_draft_payment");
    const out = (await cmd.execute(
      { amount: 10, currency: "USD", customer: "Acme Corp", gateway: "stripe" },
      {
        env: world.env,
        orm,
        sessionId: "sess-mcp",
        requestId: "req-932",
        audit: () => {},
      } as any,
    )) as any;
    expect(out.draftId).toBeTruthy();
    expect(await registeredOwner(world, out.draftId)).toBe("sess-mcp");
  });

  it("the MAS draftPayment tool registers its draft's owner", async () => {
    // #7530: createMAS writes through env.AGENT_DB (the shared D1);
    // there is no per-instance sql handle to pass or inspect.
    const sql = world.env.AGENT_DB as unknown as FakeD1Database;
    const tools = createMAS({
      env: world.env,
      sessionId: "sess-mas",
      requestId: "req-932",
      audit: () => {},
    });
    const payload = (await (tools.draftPayment as any).execute({
      action: "charge",
      amount: 12,
      currency: "USD",
      customer: "Acme Corp",
      gateway: "stripe",
    })) as any;
    expect(payload.draftId).toBeTruthy();
    expect(txRow(sql, payload.draftId)).toBeTruthy();
    expect(await registeredOwner(world, payload.draftId)).toBe("sess-mas");
  });
});

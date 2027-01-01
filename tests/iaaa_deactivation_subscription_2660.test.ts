/**
 * Issue #2660 (monetization Phase 2.5) — TDD red-first route tests.
 *
 * Worker-fetch harness mirroring tests/iaaa_lifecycle_routes_1758.test.ts,
 * extended with a MockD1 AGENT_DB (pattern from
 * tests/billing_activation_2656.test.ts) so the deactivation route's
 * subscription gate and commercial mail suppression can be exercised
 * end to end:
 * - Active unexpired subscription → 409 naming the cancel route, NOTHING
 *   revoked (a repeat call still 409s: the session is alive).
 * - Only expired/canceled rows → 200, offboard proceeds, seeded preference
 *   row flipped to digestEnabled=false + welcomeEnabled=false.
 * - Subscription store unreadable (schema absent; #6989: an absent
 *   AGENT_DB can no longer reach the gate, authentication throws
 *   first) → 200 with the unverified state recorded, never silent.
 * - No subscription rows → 200 (existing behavior preserved).
 */
import { describe, expect, it, vi } from "vitest";
import { initTestD1Sqlite } from "./mock-d1";
import { DatabaseSync } from "node:sqlite";
import { randomBytes } from "node:crypto";
import { seedD1Session } from "./d1-session-seed";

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
  return { routeAgentRequest: async () => null, Agent: class MockAgent {} };
});
vi.mock("agents/mcp", () => {
  return { McpAgent: class MockMcpAgent {} };
});
vi.mock("agents/x402", () => {
  return { withX402: (cls: any) => cls };
});

import worker from "../src/server";
import { createMembership } from "@supra/sec/authz/authorization";
import { createD1MembershipDb, D1MembershipStore } from "@supra/sec";
import { createD1ApiKeyKv, createD1BrokerKv, createD1CredentialDb } from "@supra/sec";
import { createFieldEncryptionService } from "@supra/sec/crypto/fieldEncryption";
import type { Env } from "../src/types";
import {
  createD1LifecycleDb,
  D1LifecycleAdapter,
  ensureLifecycleSchema,
} from "../src/data/d1LifecycleAdapter";
import {
  createD1SubscriptionDb,
  D1SubscriptionAdapter,
  ensureSubscriptionSchema,
} from "@supra/sub";
import { createD1CommercialDb, ensureCommercialSchema } from "../src/data/d1CommercialAdapter";
import type { D1Database } from "@cloudflare/workers-types";

/** Minimal D1Database stand-in over node:sqlite (mirrors tests/billing_activation_2656.test.ts). */
class MockD1Database {
  readonly sqlite = new DatabaseSync(":memory:");
  constructor() {
    initTestD1Sqlite(this.sqlite);
  }
  prepare(sql: string) {
    const db = this.sqlite;
    return {
      bind(...params: unknown[]) {
        return {
          async run() {
            const info = db.prepare(sql).run(...(params as any[]));
            return {
              success: true,
              meta: { changes: info.changes, last_row_id: info.lastInsertRowid },
              results: [],
            };
          },
          async all() {
            return { results: db.prepare(sql).all(...(params as any[])) };
          },
          async first() {
            return db.prepare(sql).get(...(params as any[])) ?? null;
          },
          async raw() {
            return db
              .prepare(sql)
              .all(...(params as any[]))
              .map((row: any) => Object.values(row));
          },
        };
      },
    };
  }
  // S1 (#6115): the batched writes (plan + version row, identity +
  // child row) call D1Database.batch(), which this stand-in did
  // not implement — the batched adapters never ran through it
  // before S1. Mirrors tests/mock-d1.ts (the shared stand-in).
  async batch(statements: any[]) {
    const results: any[] = [];
    this.sqlite.exec("BEGIN");
    try {
      for (const stmt of statements) {
        results.push(await stmt.run());
      }
      this.sqlite.exec("COMMIT");
    } catch (err) {
      this.sqlite.exec("ROLLBACK");
      throw err;
    }
    return results;
  }
}

const TARGET_SESSION_1 = "0d9a3120-1c2b-4e3f-8a5b-3120000000b1";
const TARGET_SESSION_2 = "0d9a3120-1c2b-4e3f-8a5b-3120000000b2";
const TARGET_ID = "v1:routetarget00000000000000000000000000000000000000001";
const NOW = Date.now();

async function makeEnv(withAgentDb: boolean, ensureSubs = true) {
  const now = Date.now();
  const session = (login: string, internalUserId: string | undefined, fresh: boolean) => ({
    githubLogin: login,
    githubName: login,
    ...(internalUserId ? { internalUserId } : {}),
    providerIssuer: "https://github.com",
    createdAt: now - 1000,
    ...(fresh ? { authTimeMs: now } : {}),
  });

  let lifecycle: D1LifecycleAdapter | null = null;
  let subs: D1SubscriptionAdapter | null = null;
  let env: Env;
  if (withAgentDb) {
    const mock = new MockD1Database();
    // Broker token writes are encrypted at rest — the env carries
    // the field-encryption key (#7126).
    env = {
      AGENT_DB: mock,
      IAAA_FIELD_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
    } as unknown as Env;
    // API keys and E*TRADE tokens live on D1 (#7126): seed one of
    // each for the target login through the D1 credential adapters
    // (the key record's hash + login derive the row projections;
    // the broker token is encrypted at rest).
    const credentialDb = createD1CredentialDb(mock as unknown as D1Database);
    await createD1ApiKeyKv(credentialDb).put(
      "key:key-1",
      JSON.stringify({
        id: "key-1",
        login: "target-user",
        hash: "deadbeef",
        label: "target key",
        prefix: "cfk_deadbee",
        createdAt: new Date(now).toISOString(),
        lastUsedAt: null,
      }),
    );
    await createD1BrokerKv(credentialDb, createFieldEncryptionService(env)).put(
      "etrade:token:TEST:target-user",
      JSON.stringify({
        userLogin: "target-user",
        storedAt: new Date(now).toISOString(),
      }),
    );
    // Memberships live on D1 (#7036).
    const membershipStore = new D1MembershipStore(
      createD1MembershipDb(mock as unknown as D1Database),
    );
    const targetMembership = await createMembership(membershipStore, {
      internalUserId: TARGET_ID,
      tenantId: "primary",
      roleBindings: [{ role: "member", scope: "tenant", grantedBy: "test-seed" }],
      createdBy: "test-seed",
      nowMs: now,
    });
    if (!targetMembership.ok) throw new Error("test seed failed");
    const lifecycleDb = createD1LifecycleDb(mock as unknown as D1Database);
    await ensureLifecycleSchema(lifecycleDb);
    lifecycle = new D1LifecycleAdapter(lifecycleDb);
    // Subscription migrations build on the commercial accounts table:
    // ensure the commercial schema first (billing_activation_2656 order).
    const commercialDb = createD1CommercialDb(mock as unknown as D1Database);
    await ensureCommercialSchema(commercialDb);
    const subsDb = createD1SubscriptionDb(mock as unknown as D1Database);
    if (ensureSubs) {
      await ensureSubscriptionSchema(subsDb);
    } else {
      // Drizzle consolidates commercial + subscription DDL into 0000_initial_schema.sql,
      // so drop agent_subscriptions explicitly when simulating an unreadable subscription store.
      mock.sqlite.exec("DROP TABLE IF EXISTS agent_subscriptions");
    }
    subs = new D1SubscriptionAdapter(subsDb);
    // #6989: sessions live on D1 now — seed both session ids into
    // the same MockD1 the env binds.
    await seedD1Session(
      mock as unknown as D1Database,
      TARGET_SESSION_1,
      session("target-user", TARGET_ID, true),
    );
    await seedD1Session(
      mock as unknown as D1Database,
      TARGET_SESSION_2,
      session("target-user", TARGET_ID, true),
    );
  } else {
    env = {} as unknown as Env;
  }
  return { env, lifecycle, subs };
}

function req(method: string, path: string, body?: unknown, cookie?: string) {
  return new Request(`https://agent.test${path}`, {
    method,
    headers: {
      // Q5 slice: cookie-authenticated test requests carry the CSRF token a real client sends.
      ...(cookie
        ? {
            Cookie: `session_id=${cookie}; csrf_token=csrf-test-token`,
            "X-CSRF-Token": "csrf-test-token",
          }
        : {}),
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

const deactivate = (env: Env, cookie: string) =>
  worker.fetch(req("POST", "/api/v2/sec/iaaa/deactivate", { confirm: "deactivate" }, cookie), env);

describe("deactivation subscription gate (#2660)", () => {
  it("refuses with 409 naming the cancel route when an unexpired subscription exists; nothing revoked", async () => {
    const { env, subs } = await makeEnv(true);
    await subs!.createSubscription({
      id: "sub-active",
      userId: "target-user",
      tenantId: "primary",
      planId: "plan-pro",
      provider: "stripe",
      providerPaymentRef: "sub-active",
      periodStartMs: NOW - 1000,
      periodEndMs: NOW + 30 * 24 * 3600 * 1000,
    });
    const res = await deactivate(env, TARGET_SESSION_1);
    expect(res.status).toBe(409);
    const body = (await res.json()) as { error?: string; code?: string; cancelRoute?: string };
    expect(body.code).toBe("DeactivationBlockedByActiveSubscription");
    expect(body.cancelRoute).toBe("/api/payments/agentic/commercial/subscription/cancel");
    // Nothing revoked: the session is still alive, so a repeat call 409s again, not 401.
    const again = await deactivate(env, TARGET_SESSION_1);
    expect(again.status).toBe(409);
    // The subscription row is untouched.
    const rows = await subs!.listSubscriptions("target-user");
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe("active");
  });

  it("proceeds when only expired/canceled rows exist and suppresses commercial mail", async () => {
    const { env, lifecycle, subs } = await makeEnv(true);
    await subs!.createSubscription({
      id: "sub-expired",
      userId: "target-user",
      tenantId: "primary",
      planId: "plan-pro",
      provider: "stripe",
      providerPaymentRef: "sub-expired",
      periodStartMs: NOW - 60 * 24 * 3600 * 1000,
      periodEndMs: NOW - 1000,
    });
    await lifecycle!.setPreferences({
      userId: "target-user",
      tenantId: "primary",
      digestEnabled: true,
      welcomeEnabled: true,
    });
    const res = await deactivate(env, TARGET_SESSION_1);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      ok?: boolean;
      subscriptionGate?: { checked?: boolean; loginsWithActive?: string[] };
      commercialSuppression?: { suppressed?: string[] };
    };
    expect(body.ok).toBe(true);
    expect(body.subscriptionGate?.checked).toBe(true);
    expect(body.subscriptionGate?.loginsWithActive).toEqual([]);
    expect(body.commercialSuppression?.suppressed).toContain("target-user");
    const prefs = await lifecycle!.getPreferences("target-user", "primary");
    expect(prefs.digestEnabled).toBe(false);
    expect(prefs.welcomeEnabled).toBe(false);
  });

  it("proceeds with the unverified state recorded when the subscription store is unreadable", async () => {
    // Deliberate non-fail-closed case (#2660): deactivation is security
    // revocation first, so a billing-store outage must not block it —
    // but the unverified state is recorded in the response, never silent.
    // #6989: the outage is an unreadable store now, not an absent
    // AGENT_DB — the session store and the subscription store share
    // the AGENT_DB binding, so an absent AGENT_DB can never reach
    // the gate (authentication itself throws first). AGENT_DB is
    // bound here so the session authenticates; only the subscription
    // schema is missing, so the gate's read throws and is recorded.
    const { env } = await makeEnv(true, false);
    const res = await deactivate(env, TARGET_SESSION_1);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      ok?: boolean;
      subscriptionGate?: {
        checked?: boolean;
        unverified?: Array<{ login?: string; reason?: string }>;
      };
    };
    expect(body.ok).toBe(true);
    expect(body.subscriptionGate?.checked).toBe(false);
    expect(body.subscriptionGate?.unverified?.[0]?.login).toBe("target-user");
    expect(body.subscriptionGate?.unverified?.[0]?.reason).toContain("agent_subscriptions");
  });

  it("proceeds with no subscription rows (existing behavior preserved)", async () => {
    const { env } = await makeEnv(true);
    const res = await deactivate(env, TARGET_SESSION_1);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok?: boolean };
    expect(body.ok).toBe(true);
  });
});

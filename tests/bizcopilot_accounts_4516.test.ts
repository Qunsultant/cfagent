/**
 * Issue #4516 (BizCopilot slice 2) — the deterministic account
 * branch: intent parsing + in-process execution through the
 * Accounts page's own routes.
 *
 * The route handlers compose their real Drizzle adapters over one
 * shared MockD1Database (node:sqlite, the slice0 pattern), so the
 * executor is exercised through the real handlers — the
 * store-operator gate, the audit events, and the 403/404/400
 * outcomes included — not through a stub of them. No grant is made
 * to any real account anywhere here: every login is a test-only
 * fixture in the in-memory world.
 */
import { DatabaseSync } from "node:sqlite";
import { initTestD1Sqlite } from "./mock-d1";
import { describe, it, expect, vi } from "vitest";
import {
  BIZCOPILOT_ACCOUNTS_PAGE_URL,
  executeBizCopilotAccountIntent,
  type BizCopilotAccountIntent,
} from "../src/services/bizCopilotAccounts";
import { buildAccountIntent } from "../src/mcps/openaimp/bizCopilotAccountCommands";
import {
  createD1CommercialDb,
  D1CommercialAdapter,
  ensureCommercialSchema,
} from "../src/data/d1CommercialAdapter";
import {
  createD1SubscriptionDb,
  D1SubscriptionAdapter,
  ensureSubscriptionSchema,
} from "../src/data/d1SubscriptionAdapter";
import {
  createD1ProductDb,
  D1ProductAdapter,
  ensureProductSchema,
} from "../src/data/d1ProductAdapter";
import {
  createD1FreeAccessGrantDb,
  D1FreeAccessGrantAdapter,
  ensureFreeAccessGrantSchema,
} from "../src/data/d1FreeAccessGrantAdapter";
import type { DatabaseORM } from "../src/orm";
import type { Env } from "../src/types";

/** Minimal D1Database stand-in over node:sqlite (test-only, mirrors slice0). */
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
  /** Issue #5605 (G-2): the D1 batch() primitive — the routes now
   * run multi-write pairs through it. Sequential execution
   * inside one transaction is the faithful node:sqlite stand-in
   * for D1's all-or-nothing batch. */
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

const OPERATOR = "op1";
const ALICE = "alice@example.com";
const BOB = "bob@example.com";
const CAROL = "carol@example.com";
const NON_OPERATOR = "mallory@example.com";
const DAY = 24 * 60 * 60 * 1000;

async function setup() {
  const mock = new MockD1Database();
  const commercialDb = createD1CommercialDb(mock as unknown as D1Database);
  const subsDb = createD1SubscriptionDb(mock as unknown as D1Database);
  const productDb = createD1ProductDb(mock as unknown as D1Database);
  const freeAccessDb = createD1FreeAccessGrantDb(mock as unknown as D1Database);
  await ensureCommercialSchema(commercialDb);
  await ensureSubscriptionSchema(subsDb);
  await ensureProductSchema(productDb);
  await ensureFreeAccessGrantSchema(freeAccessDb);
  const env = {
    AGENT_DB: mock,
    COMMERCIAL_STORE_OPERATORS: OPERATOR,
  } as unknown as Env;
  const audit = vi.fn();
  const store = new D1CommercialAdapter(commercialDb);
  const subs = new D1SubscriptionAdapter(subsDb);
  const products = new D1ProductAdapter(productDb);
  const freeAccess = new D1FreeAccessGrantAdapter(freeAccessDb);
  const deps = (userLogin: string) => ({
    env,
    userLogin,
    getOrm: () => ({}) as DatabaseORM,
    audit,
  });
  return { env, audit, store, subs, products, freeAccess, deps };
}

async function seedAccount(
  store: D1CommercialAdapter,
  userId: string,
  tenantId = "tenant-a",
) {
  await store.upsertAccount({ userId, tenantId, tier: "Free" });
}

async function seedPlan(
  subs: D1SubscriptionAdapter,
  products: D1ProductAdapter,
  name: string,
  priceUSD: number,
  effectiveFromMs: number,
) {
  const product = await products.getOrCreateProduct({
    name,
    kind: "subscription",
  });
  const plan = await subs.createPlan({
    name,
    priceUSD,
    periodDays: 30,
    includedRuns: 20,
    effectiveFromMs,
    productId: product.id,
  });
  await subs.approvePlan(plan.id, "test-operator");
  return { product, plan };
}

async function seedSubscription(
  subs: D1SubscriptionAdapter,
  id: string,
  userId: string,
  planId: string,
  periodEndMs: number,
  periodStartMs: number = Date.now(),
) {
  return subs.createSubscription({
    id,
    userId,
    tenantId: "tenant-a",
    planId,
    provider: "manual",
    providerPaymentRef: `ref-${id}`,
    periodStartMs,
    periodEndMs,
  });
}

/** Strip the RESULT/ERROR prefix and parse the context JSON. */
function parseContext(context: string): Record<string, any> {
  const marker = context.indexOf(": ");
  expect(marker).toBeGreaterThan(0);
  return JSON.parse(context.slice(marker + 2));
}

function auditTypes(audit: ReturnType<typeof vi.fn>): string[] {
  return audit.mock.calls.map((call) => String(call[0]));
}


describe("executeBizCopilotAccountIntent (#4516)", () => {
  it("lookup returns the account fields and links the Accounts page", async () => {
    const { store, subs, products, deps } = await setup();
    const now = Date.now();
    await seedAccount(store, ALICE);
    const { plan } = await seedPlan(subs, products, "Basic", 49.99, now - 1000);
    await seedSubscription(subs, "sub-1", ALICE, plan.id, now + DAY);
    const intent = buildAccountIntent({ action: "lookup", userId: ALICE });
    const context = await executeBizCopilotAccountIntent(intent, deps(OPERATOR));
    expect(context.startsWith("BIZCOPILOT_ACCOUNT_RESULT: ")).toBe(true);
    const payload = parseContext(context);
    expect(payload.pageUrl).toBe(BIZCOPILOT_ACCOUNTS_PAGE_URL);
    expect(payload.result.identity.userLogin).toBe(ALICE);
    expect(payload.result.identity.hasAccount).toBe(true);
    // The identity tier is the EFFECTIVE tier: the live
    // subscription makes it Subscribed even though the stored
    // tier is Free.
    expect(payload.result.identity.tier).toBe("Subscribed");
    expect(payload.result.identity.tenantId).toBe("tenant-a");
    expect(payload.result.subscriptions).toHaveLength(1);
    expect(payload.result.subscriptions[0].planId).toBe(plan.id);
  });

  it("lookup of an unknown login reports no account, still a result", async () => {
    const { deps } = await setup();
    const intent = buildAccountIntent({ action: "lookup", userId: ALICE });
    const context = await executeBizCopilotAccountIntent(intent, deps(OPERATOR));
    expect(context.startsWith("BIZCOPILOT_ACCOUNT_RESULT: ")).toBe(true);
    const payload = parseContext(context);
    expect(payload.result.identity.hasAccount).toBe(false);
    expect(payload.pageUrl).toBe(BIZCOPILOT_ACCOUNTS_PAGE_URL);
  });

  it("a non-operator lookup is refused by the same gate as the page", async () => {
    const { store, deps } = await setup();
    await seedAccount(store, ALICE);
    const intent = buildAccountIntent({ action: "lookup", userId: ALICE });
    const context = await executeBizCopilotAccountIntent(
      intent,
      deps(NON_OPERATOR),
    );
    expect(context.startsWith("BIZCOPILOT_ACCOUNT_ERROR: ")).toBe(true);
    expect(parseContext(context).status).toBe(403);
  });

  it("operator subscription grant creates the subscription and bumps included runs", async () => {
    const { store, subs, products, audit, deps } = await setup();
    const now = Date.now();
    await seedAccount(store, ALICE);
    const { plan } = await seedPlan(subs, products, "Basic", 49.99, now - 1000);
    const intent = buildAccountIntent({ action: "grant-subscription", userId: ALICE, planRef: "Basic" });
    const context = await executeBizCopilotAccountIntent(intent, deps(OPERATOR));
    expect(context.startsWith("BIZCOPILOT_ACCOUNT_RESULT: ")).toBe(true);
    const payload = parseContext(context);
    expect(payload.result.subscription.planId).toBe(plan.id);
    expect(payload.result.subscription.provider).toBe("operator");
    expect(payload.pageUrl).toBe(BIZCOPILOT_ACCOUNTS_PAGE_URL);
    expect(auditTypes(audit)).toContain("commercial.subscription.granted");
    const account = await store.getAccount(ALICE);
    expect(account?.includedRuns).toBe(20);
  });

  it("a non-operator grant is refused and writes nothing", async () => {
    const { store, subs, products, deps } = await setup();
    const now = Date.now();
    await seedAccount(store, ALICE);
    await seedPlan(subs, products, "Basic", 49.99, now - 1000);
    const intent = buildAccountIntent({ action: "grant-subscription", userId: ALICE, planRef: "Basic" });
    const context = await executeBizCopilotAccountIntent(
      intent,
      deps(NON_OPERATOR),
    );
    expect(context.startsWith("BIZCOPILOT_ACCOUNT_ERROR: ")).toBe(true);
    expect(parseContext(context).status).toBe(403);
    expect(await subs.listSubscriptions(ALICE)).toHaveLength(0);
    expect((await store.getAccount(ALICE))?.includedRuns).toBe(0);
  });

  it("an unknown plan name is a deterministic error listing the available plans", async () => {
    const { store, subs, products, deps } = await setup();
    const now = Date.now();
    await seedAccount(store, ALICE);
    await seedPlan(subs, products, "Basic", 49.99, now - 1000);
    const intent = buildAccountIntent({ action: "grant-subscription", userId: ALICE, planRef: "Deluxe" });
    const context = await executeBizCopilotAccountIntent(intent, deps(OPERATOR));
    expect(context.startsWith("BIZCOPILOT_ACCOUNT_ERROR: ")).toBe(true);
    const payload = parseContext(context);
    expect(payload.error.error).toContain("No plan named");
    expect(payload.error.error).toContain("Basic");
    expect(await subs.listSubscriptions(ALICE)).toHaveLength(0);
  });

  it("a grant to a login with no account is refused before any write", async () => {
    const { subs, products, deps } = await setup();
    const now = Date.now();
    await seedPlan(subs, products, "Basic", 49.99, now - 1000);
    const intent = buildAccountIntent({ action: "grant-subscription", userId: ALICE, planRef: "Basic" });
    const context = await executeBizCopilotAccountIntent(intent, deps(OPERATOR));
    expect(context.startsWith("BIZCOPILOT_ACCOUNT_ERROR: ")).toBe(true);
    expect(parseContext(context).error.error).toContain("No commercial account");
    expect(await subs.listSubscriptions(ALICE)).toHaveLength(0);
  });

  it("unlimited-free grant writes the grant with the operator as grantedBy", async () => {
    const { store, audit, deps } = await setup();
    await seedAccount(store, ALICE);
    const intent = buildAccountIntent({ action: "grant-unlimited-free", userId: ALICE, reason: "approved by the tenant admin" });
    const context = await executeBizCopilotAccountIntent(intent, deps(OPERATOR));
    expect(context.startsWith("BIZCOPILOT_ACCOUNT_RESULT: ")).toBe(true);
    const account = await store.getAccount(ALICE);
    expect(account?.unlimitedFreeGrant).toMatchObject({
      grantedBy: OPERATOR,
      reason: "approved by the tenant admin",
      expiresAtMs: null,
    });
    expect(auditTypes(audit)).toContain(
      "commercial.account.unlimited_free_granted",
    );
  });

  it("unlimited-free grant without a reason is refused and writes nothing", async () => {
    const { store, deps } = await setup();
    await seedAccount(store, ALICE);
    const intent = buildAccountIntent({ action: "grant-unlimited-free", userId: ALICE });
    const context = await executeBizCopilotAccountIntent(intent, deps(OPERATOR));
    expect(context.startsWith("BIZCOPILOT_ACCOUNT_ERROR: ")).toBe(true);
    expect(parseContext(context).error.error).toContain("needs a reason");
    expect((await store.getAccount(ALICE))?.unlimitedFreeGrant).toBeNull();
  });

  it("unlimited-free grant with a past expiry is refused and writes nothing", async () => {
    const { store, deps } = await setup();
    await seedAccount(store, ALICE);
    const intent = buildAccountIntent({ action: "grant-unlimited-free", userId: ALICE, reason: "approved", expiresRaw: "2020-01-01" });
    const context = await executeBizCopilotAccountIntent(intent, deps(OPERATOR));
    expect(context.startsWith("BIZCOPILOT_ACCOUNT_ERROR: ")).toBe(true);
    expect(parseContext(context).error.error).toContain("in the past");
    expect((await store.getAccount(ALICE))?.unlimitedFreeGrant).toBeNull();
  });

  it("unlimited-free revoke clears the grant; revoking none is an error", async () => {
    const { store, audit, deps } = await setup();
    await seedAccount(store, ALICE);
    const grant = buildAccountIntent({ action: "grant-unlimited-free", userId: ALICE, reason: "approved by the tenant admin" });
    await executeBizCopilotAccountIntent(grant, deps(OPERATOR));
    expect(
      (await store.getAccount(ALICE))?.unlimitedFreeGrant,
    ).not.toBeNull();
    const revoke = buildAccountIntent({ action: "revoke-unlimited-free", userId: ALICE });
    const context = await executeBizCopilotAccountIntent(revoke, deps(OPERATOR));
    expect(context.startsWith("BIZCOPILOT_ACCOUNT_RESULT: ")).toBe(true);
    expect((await store.getAccount(ALICE))?.unlimitedFreeGrant).toBeNull();
    expect(auditTypes(audit)).toContain(
      "commercial.account.unlimited_free_revoked",
    );
    const again = await executeBizCopilotAccountIntent(revoke, deps(OPERATOR));
    expect(again.startsWith("BIZCOPILOT_ACCOUNT_ERROR: ")).toBe(true);
    expect(parseContext(again).status).toBe(404);
  });

  it("free-access lifetime grant writes the grant; limited needs an expiry", async () => {
    const { store, freeAccess, audit, deps } = await setup();
    const now = Date.now();
    await seedAccount(store, ALICE);
    const lifetime = buildAccountIntent({ action: "grant-free-access", userId: ALICE, kind: "lifetime", reason: "approved by the tenant admin" });
    const context = await executeBizCopilotAccountIntent(lifetime, deps(OPERATOR));
    expect(context.startsWith("BIZCOPILOT_ACCOUNT_RESULT: ")).toBe(true);
    expect(parseContext(context).result.granted.kind).toBe("lifetime");
    expect(await freeAccess.getActiveGrant(ALICE, now)).not.toBeNull();
    expect(auditTypes(audit)).toContain("commercial.free_access.granted");

    await seedAccount(store, BOB);
    const limitedNoExpiry = buildAccountIntent({ action: "grant-free-access", userId: BOB, kind: "limited", reason: "approved for a trial" });
    const refused = await executeBizCopilotAccountIntent(
      limitedNoExpiry,
      deps(OPERATOR),
    );
    expect(refused.startsWith("BIZCOPILOT_ACCOUNT_ERROR: ")).toBe(true);
    expect(parseContext(refused).error.error).toContain("needs an expiry date");
    expect(await freeAccess.getActiveGrant(BOB, now)).toBeNull();

    const limited = buildAccountIntent({ action: "grant-free-access", userId: BOB, kind: "limited", reason: "approved for a trial", expiresRaw: "2027-01-01" });
    const granted = await executeBizCopilotAccountIntent(limited, deps(OPERATOR));
    expect(granted.startsWith("BIZCOPILOT_ACCOUNT_RESULT: ")).toBe(true);
    expect(parseContext(granted).result.granted.kind).toBe("limited");
    expect(await freeAccess.getActiveGrant(BOB, now)).not.toBeNull();
  });

  it("free-access revoke clears the grant; revoking none is an error", async () => {
    const { store, freeAccess, deps } = await setup();
    const now = Date.now();
    await seedAccount(store, ALICE);
    const revoke = buildAccountIntent({ action: "revoke-free-access", userId: ALICE });
    const none = await executeBizCopilotAccountIntent(revoke, deps(OPERATOR));
    expect(none.startsWith("BIZCOPILOT_ACCOUNT_ERROR: ")).toBe(true);
    expect(parseContext(none).status).toBe(404);
    const grant = buildAccountIntent({ action: "grant-free-access", userId: ALICE, kind: "lifetime", reason: "approved by the tenant admin" });
    await executeBizCopilotAccountIntent(grant, deps(OPERATOR));
    expect(await freeAccess.getActiveGrant(ALICE, now)).not.toBeNull();
    const context = await executeBizCopilotAccountIntent(revoke, deps(OPERATOR));
    expect(context.startsWith("BIZCOPILOT_ACCOUNT_RESULT: ")).toBe(true);
    expect(await freeAccess.getActiveGrant(ALICE, now)).toBeNull();
  });

  it("grant history shows subscriptions, free-access history, and the unlimited-free grant", async () => {
    const { store, subs, products, deps } = await setup();
    const now = Date.now();
    await seedAccount(store, ALICE);
    const { plan } = await seedPlan(subs, products, "Basic", 49.99, now - 1000);
    await seedSubscription(subs, "sub-1", ALICE, plan.id, now + DAY);
    const grantFree = buildAccountIntent({ action: "grant-free-access", userId: ALICE, kind: "lifetime", reason: "approved by the tenant admin" });
    await executeBizCopilotAccountIntent(grantFree, deps(OPERATOR));
    const grantUnlimited = buildAccountIntent({ action: "grant-unlimited-free", userId: ALICE, reason: "approved by the tenant admin" });
    await executeBizCopilotAccountIntent(grantUnlimited, deps(OPERATOR));
    const history = buildAccountIntent({ action: "grant-history", userId: ALICE });
    const context = await executeBizCopilotAccountIntent(history, deps(OPERATOR));
    expect(context.startsWith("BIZCOPILOT_ACCOUNT_RESULT: ")).toBe(true);
    const payload = parseContext(context);
    expect(payload.result.subscriptions).toHaveLength(1);
    expect(payload.result.freeAccess.active).not.toBeNull();
    expect(payload.result.freeAccess.history).toHaveLength(1);
    expect(payload.result.unlimitedFreeGrant).toMatchObject({
      reason: "approved by the tenant admin",
    });
  });

  it("version move moves a live subscription to the effective version and reports the rest", async () => {
    const { store, subs, products, audit, deps } = await setup();
    const now = Date.now();
    await seedAccount(store, ALICE);
    await seedAccount(store, BOB);
    await seedAccount(store, CAROL);
    const { plan: v1 } = await seedPlan(subs, products, "Basic", 49.99, now - 1000);
    const { plan: v2 } = await seedPlan(subs, products, "Basic", 59.99, now);
    await seedSubscription(subs, "sub-alice", ALICE, v1.id, now + DAY);
    await seedSubscription(subs, "sub-bob", BOB, v2.id, now + DAY);
    await seedSubscription(subs, "sub-carol", CAROL, v1.id, now - 1000, now - 2 * DAY);
    const intent = buildAccountIntent({ action: "move-current-pricing", userId: ALICE, reason: "prices changed" });
    const context = await executeBizCopilotAccountIntent(intent, deps(OPERATOR));
    expect(context.startsWith("BIZCOPILOT_ACCOUNT_RESULT: ")).toBe(true);
    const payload = parseContext(context);
    expect(payload.result.moves).toEqual([
      {
        subscriptionId: "sub-alice",
        planId: v1.id,
        fromVersionId: v1.id,
        toVersionId: v2.id,
        moved: true,
        outcome: "moved",
      },
    ]);
    expect(auditTypes(audit)).toContain("commercial.product.move");
    const moved = await subs.getSubscription("sub-alice");
    expect(moved?.planId).toBe(v2.id);

    const bobIntent = buildAccountIntent({ action: "move-current-pricing", userId: BOB });
    const bobContext = await executeBizCopilotAccountIntent(bobIntent, deps(OPERATOR));
    expect(parseContext(bobContext).result.moves[0].outcome).toBe("already-current");
    expect(parseContext(bobContext).result.moves[0].moved).toBe(false);

    const carolIntent = buildAccountIntent({ action: "move-current-pricing", userId: CAROL });
    const carolContext = await executeBizCopilotAccountIntent(carolIntent, deps(OPERATOR));
    expect(parseContext(carolContext).result.moves[0].outcome).toBe("skipped-not-live");
  });

  it("a version move for a login with no account is refused before any write", async () => {
    const { deps } = await setup();
    const intent = buildAccountIntent({ action: "move-current-pricing", userId: ALICE });
    const context = await executeBizCopilotAccountIntent(intent, deps(OPERATOR));
    expect(context.startsWith("BIZCOPILOT_ACCOUNT_ERROR: ")).toBe(true);
    expect(parseContext(context).error.error).toContain("No commercial account");
  });

  it("answers a needs-identifier intent with the question and the page link, calling no route (#4701)", async () => {
    // No store, no ORM: any route call would throw. The ask
    // outcome touches neither — the question is the whole result.
    const audit = vi.fn();
    const context = await executeBizCopilotAccountIntent(
      { action: "needs-identifier", command: "lookup", userId: null },
      {
        env: {} as Env,
        userLogin: OPERATOR,
        getOrm: () => {
          throw new Error("no ORM call expected");
        },
        audit,
      },
    );
    expect(context.startsWith("BIZCOPILOT_ACCOUNT_RESULT: ")).toBe(true);
    const payload = parseContext(context);
    expect(payload.action).toBe("needs-identifier");
    expect(payload.command).toBe("lookup");
    expect(payload.userId).toBeNull();
    expect(payload.needsIdentifier).toBe(true);
    expect(payload.ask).toContain("Show account alice@example.com");
    expect(payload.pageUrl).toBe(BIZCOPILOT_ACCOUNTS_PAGE_URL);
    expect(audit).not.toHaveBeenCalled();
  });

  it("names the plan and the kind a grant ask recognized (#4701)", async () => {
    const audit = vi.fn();
    const deps = {
      env: {} as Env,
      userLogin: OPERATOR,
      getOrm: () => {
        throw new Error("no ORM call expected");
      },
      audit,
    };
    const grant = await executeBizCopilotAccountIntent(
      {
        action: "needs-identifier",
        command: "grant-subscription",
        userId: null,
        planRef: "Basic",
      },
      deps,
    );
    expect(parseContext(grant).ask).toContain("Grant Basic subscription to alice@example.com");
    const freeAccess = await executeBizCopilotAccountIntent(
      {
        action: "needs-identifier",
        command: "grant-free-access",
        userId: null,
        kind: "limited",
      },
      deps,
    );
    expect(parseContext(freeAccess).ask).toContain(
      "Grant free access limited to alice@example.com",
    );
    const unkinded = await executeBizCopilotAccountIntent(
      { action: "needs-identifier", command: "grant-free-access", userId: null },
      deps,
    );
    expect(parseContext(unkinded).ask).toContain("lifetime or limited");
  });
});


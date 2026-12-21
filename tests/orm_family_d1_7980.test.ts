// @vitest-environment node
/**
 * Issue #7980 (#7456 PR3) — D1 adapters for the ORM-core
 * families CDO #7530 excludes: memory, watchlists,
 * transactions, promotions, options-chain cache, webhook
 * replay, events reader. One generic async D1 repository
 * engine (d1RepositoryAdapter.ts) generalized from
 * D1TradeAdapter (#7221); thin per-family bindings.
 *
 * Pinned contracts (invariants, not hand counts — pin
 * discipline 2026-12-20: the family census below is DERIVED
 * from the composition root's own port set, so adding a
 * family to createOrmFamilyPorts extends this census
 * automatically; no hand-maintained list/count to flip):
 *  - Composition fails closed: AGENT_DB unbound throws, no
 *    DO/in-memory fallback; memoized per binding.
 *  - Every composed port names a distinct mas_/webhook_ prefixed
 *    table and satisfies the D-E vocabulary: create
 *    insert-or-throw, update re-read/null, delete
 *    truthfulness, updateWhere/deleteWhere verified counts
 *    + empty-predicate refusal, createOrIgnore
 *    first-write-wins, createOrReplace full replace,
 *    where operators ($lt/$gte/$like/$or), orderBy/limit.
 *  - Family operations mirror the DO adapters: memory
 *    clear/search/listRecent/keysUpdatedBefore; transactions
 *    replace/findByTenant/#2360 transitions (no status
 *    guard); promotions active-check snapshot shape; events
 *    reader idsCreatedBefore/readChainWindow + payload JSON
 *    round-trip, and NO writer methods on the reader port.
 */
import { describe, expect, it } from "vitest";
import { MockD1Database } from "./mock-d1";
import { createOrmFamilyPorts } from "../src/data/createOrmFamilyPorts";
import type { TransactionRecord } from "../src/types";

function ports() {
  const mock = new MockD1Database();
  return createOrmFamilyPorts({ AGENT_DB: mock as unknown as D1Database });
}

const now = "2026-12-20T00:00:00.000Z";

function tx(id: string, over: Partial<TransactionRecord> = {}): TransactionRecord {
  return {
    id,
    sessionId: "sess-1",
    action: "charge",
    amount: 10,
    currency: "USD",
    customer: "cust-1",
    gateway: "sandbox",
    status: "draft",
    proposerDid: "did:example:proposer",
    proofSignature: "sig",
    createdAt: now,
    updatedAt: now,
    tenantId: null,
    ...over,
  };
}

describe("orm family D1 composition (#7980)", () => {
  it("fails closed when AGENT_DB is unbound", () => {
    for (const env of [{}, { AGENT_DB: undefined }]) {
      try {
        createOrmFamilyPorts(env);
        expect.unreachable("unbound AGENT_DB must throw");
      } catch (err) {
        const e = err as { code?: string; context?: { reason?: string } };
        expect(e.code).toBe("FAILURE_SETTINGS_STORE_UNAVAILABLE");
        expect(e.context?.reason).toMatch(/AGENT_DB.*fail closed/);
      }
    }
  });

  it("memoizes per binding and derives a distinct-table census", () => {
    const mock = new MockD1Database();
    const env = { AGENT_DB: mock as unknown as D1Database };
    const a = createOrmFamilyPorts(env);
    expect(createOrmFamilyPorts(env)).toBe(a);
    // Derived census: every composed port, distinct table names.
    const composed = Object.values(a) as Array<{ tableName: string }>;
    const tables = composed.map((p) => p.tableName);
    expect(new Set(tables).size).toBe(tables.length);
    for (const table of tables) {
      expect(table).toMatch(/^(mas_|webhook_)/);
    }
  });

  it("events port is a reader: no writer methods exposed", () => {
    const { events } = ports();
    const surface = events as unknown as Record<string, unknown>;
    for (const writer of ["create", "update", "delete", "upsert", "createOrReplace"]) {
      expect(surface[writer]).toBeUndefined();
    }
  });
});

describe("memory D1 adapter (#7980)", () => {
  it("D-E vocabulary + recall/retention/clear semantics", async () => {
    const { memory } = ports();
    await memory.create({ key: "k1", value: "Alpha fact", updatedAt: "2026-12-01T00:00:00.000Z" });
    await memory.create({ key: "k2", value: "beta fact", updatedAt: "2026-12-10T00:00:00.000Z" });
    await expect(
      memory.create({ key: "k1", value: "dupe", updatedAt: now }),
    ).rejects.toThrow();
    expect(await memory.findById("k1")).toMatchObject({ value: "Alpha fact" });
    expect((await memory.search("ALPHA", 10)).map((r) => r.key)).toEqual(["k1"]);
    expect((await memory.listRecent(1)).map((r) => r.key)).toEqual(["k2"]);
    expect(
      await memory.keysUpdatedBefore("2026-12-05T00:00:00.000Z", 10),
    ).toEqual(["k1"]);
    expect(await memory.update("missing", { value: "x" })).toBeNull();
    expect(await memory.update("k1", { value: "Alpha v2" })).toMatchObject({
      value: "Alpha v2",
    });
    expect(await memory.createOrIgnore({ key: "k1", value: "no", updatedAt: now })).toBe(false);
    expect(await memory.createOrIgnore({ key: "k3", value: "gamma", updatedAt: now })).toBe(true);
    expect(await memory.count()).toBe(3);
    expect(await memory.delete("missing")).toBe(false);
    expect(await memory.delete("k3")).toBe(true);
    await expect(memory.deleteWhere({})).rejects.toMatchObject({
      code: "FAILURE_UNEXPECTED_ERROR",
      context: { reason: expect.stringMatching(/empty predicate/) },
    });
    await expect(memory.updateWhere({}, { value: "x" })).rejects.toMatchObject({
      code: "FAILURE_UNEXPECTED_ERROR",
      context: { reason: expect.stringMatching(/empty predicate/) },
    });
    expect(await memory.clear()).toBe(2);
    expect(await memory.count()).toBe(0);
  });
});

describe("watchlists + options-chain cache + webhook replay D1 adapters (#7980)", () => {
  it("watchlist CRUD, where operators, order/limit", async () => {
    const { watchlists } = ports();
    const base = {
      name: "main",
      userLogin: "user-a",
      symbolsJson: '["AAA"]',
      source: "local",
      createdAt: now,
      updatedAt: now,
    };
    await watchlists.create({ id: "w1", ...base });
    await watchlists.create({ id: "w2", ...base, name: "second", userLogin: "user-b" });
    expect(
      (await watchlists.findMany({ where: { userLogin: "user-a" } })).map((r) => r.id),
    ).toEqual(["w1"]);
    expect(
      await watchlists.count({
        $or: [{ user_login: "user-a" }, { user_login: "user-b" }],
      }),
    ).toBe(2);
    expect(
      (await watchlists.findMany({ orderBy: "name DESC", limit: 1 }))[0].id,
    ).toBe("w2");
    const replaced = await watchlists.createOrReplace({
      id: "w1",
      ...base,
      symbolsJson: '["BBB"]',
    });
    expect(replaced.symbolsJson).toBe('["BBB"]');
    expect((await watchlists.findById("w1"))?.symbolsJson).toBe('["BBB"]');
    expect(await watchlists.updateWhere({ userLogin: "user-b" }, { name: "renamed" })).toBe(1);
    expect(await watchlists.deleteWhere({ userLogin: "user-b" })).toBe(1);
  });

  it("options-chain cache upsert + webhook nonce first-write-wins", async () => {
    const { optionsChainCache, webhookReplay } = ports();
    const entry = {
      id: "AAA",
      symbol: "AAA",
      expirationsJson: "[]",
      chainsJson: "{}",
      fetchedAt: 1000,
      expiresAt: 2000,
      contractCount: 3,
    };
    await optionsChainCache.upsert(entry);
    await optionsChainCache.upsert({ ...entry, contractCount: 5 });
    expect((await optionsChainCache.findById("AAA"))?.contractCount).toBe(5);
    expect(
      await optionsChainCache.count({ expiresAt: { $gte: 2000 } }),
    ).toBe(1);

    const nonce = {
      nonce: "n-1",
      source: "provider",
      createdAt: now,
      expiresAt: "2026-12-21T00:00:00.000Z",
    };
    expect(await webhookReplay.createOrIgnore(nonce)).toBe(true);
    expect(await webhookReplay.createOrIgnore(nonce)).toBe(false);
    expect(await webhookReplay.count({ expires_at: { $lt: now } })).toBe(0);
  });
});

describe("transactions D1 adapter (#7980)", () => {
  it("replace, tenant scope, and #2360 transitions with no status guard", async () => {
    const { transactions } = ports();
    await transactions.create(tx("t1"));
    await transactions.replace(tx("t1", { amount: 42 }));
    expect((await transactions.findById("t1"))?.amount).toBe(42);

    // Tenant scope: null-tenant rows excluded by construction.
    expect(await transactions.findByTenant("tenant-x")).toEqual([]);

    expect(
      await transactions.completeWithGateway("t1", {
        gatewayRef: "gw-1",
        checkoutUrl: "https://example.invalid/checkout",
        authorizerDid: "did:example:auth",
        note: "done",
        updatedAt: now,
      }),
    ).toBe(1);
    expect(await transactions.findById("t1")).toMatchObject({
      status: "completed",
      gatewayRef: "gw-1",
    });

    // No status guard: completing an already-completed row by
    // gateway ref still matches (legacy semantics, pinned).
    expect(await transactions.completeByIdOrGatewayRef("gw-1", now)).toBe(1);
    expect(await transactions.completeById("missing", now)).toBe(0);

    await transactions.create(tx("t2"));
    expect(
      await transactions.rejectWithNote("t2", {
        authorizerDid: "did:example:auth",
        note: "no",
        updatedAt: now,
      }),
    ).toBe(1);
    expect((await transactions.findById("t2"))?.status).toBe("rejected");
  });
});

describe("promotions D1 adapter (#7980)", () => {
  it("active-check snapshot shape mirrors the DO read", async () => {
    const { promotions } = ports();
    const base = {
      candidateId: "cand-1",
      stageStartedAt: now,
      baselineJson: "{}",
      appliedJson: "{}",
      createdAt: now,
    };
    await promotions.create({ id: "p1", stage: "shadow", ...base });
    await promotions.create({ id: "p2", stage: "full", ...base, createdAt: "2026-12-20T01:00:00.000Z" });
    await promotions.create({ id: "p3", stage: "rolled_back", ...base });
    const snapshot = await promotions.readActiveCheck();
    expect(snapshot.inFlight.map((r) => r.id)).toEqual(["p1", "p2"]);
    expect(snapshot.inFlight[0]).toMatchObject({
      candidate_id: "cand-1",
      stage: "shadow",
      stage_started_at: now,
    });
    expect(snapshot.byStage).toEqual(
      expect.arrayContaining([
        { stage: "full", count: 1 },
        { stage: "rolled_back", count: 1 },
        { stage: "shadow", count: 1 },
      ]),
    );
    expect(await promotions.update("p1", { stage: "partial" })).toMatchObject({
      stage: "partial",
    });
  });
});

describe("events reader D1 adapter (#7980)", () => {
  it("payload JSON round-trip, retention selector, chain window", async () => {
    const mock = new MockD1Database();
    const { events } = createOrmFamilyPorts({
      AGENT_DB: mock as unknown as D1Database,
    });
    // Seed through the storage handle directly: the reader
    // port deliberately exposes no writer (chain semantics).
    const insert = mock.sqlite.prepare(
      "INSERT INTO mas_events (id, session_id, type, agent, payload, created_at, previous_event_hash, event_hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    );
    insert.run("e1", "sess-1", "decision", "orchestrator", JSON.stringify({ a: 1 }), "2026-12-01T00:00:00.000Z", null, "h1");
    insert.run("e2", "sess-1", "decision", "orchestrator", JSON.stringify({ b: 2 }), "2026-12-10T00:00:00.000Z", "h1", "h2");

    expect((await events.findById("e1"))?.payload).toEqual({ a: 1 });
    expect(await events.count({ sessionId: "sess-1" })).toBe(2);
    expect(
      await events.idsCreatedBefore("2026-12-05T00:00:00.000Z", 10),
    ).toEqual(["e1"]);
    expect(
      (await events.readChainWindow("2026-12-01T00:00:00.000Z", 10)).map(
        (r) => r.id,
      ),
    ).toEqual(["e2"]);
    expect(
      (await events.readChainWindow(null, 10)).map((r) => r.eventHash),
    ).toEqual(["h1", "h2"]);
  });
});

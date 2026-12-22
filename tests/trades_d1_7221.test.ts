// @vitest-environment node
/**
 * Issue #7221 (#6935 S7 pre-work, D1 home for trade drafts) — the
 * D1 home for mas_trades as the trades port's store.
 *
 * Pinned contracts:
 *  - Migration 0111 owns the mas_trades DDL (26 columns, the mirror
 *    of the DO table) + the created_at and status indexes; the
 *    Drizzle schema maps it (columns agree, pinned both ways).
 *  - The D1 adapter is the async mirror of the DO repository's
 *    12-method vocabulary with the D-E rules: create is
 *    insert-or-throw; update re-reads and verifies every applied
 *    field, returning null when the row does not exist; delete
 *    returns true only when a row was removed; updateWhere /
 *    deleteWhere refuse an empty predicate and return verified
 *    counts; createOrIgnore is first-write-wins; createOrReplace
 *    replaces the full record.
 *  - Tenancy is enforced at the port boundary: sessionId is the
 *    tenancy key — rows created under one session are invisible to
 *    another session's findMany and count.
 *  - The composition root resolves D1 by default when AGENT_DB is
 *    bound, the DO wrapper only when the lever is off, and
 *    undefined when neither handle exists.
 *  - The in-memory twin satisfies the same CRUD + tenancy
 *    behaviour as the D1 leg.
 *  - No backfill: the table starts empty; only rows written from
 *    now on exist.
 */
import { describe, expect, it } from "vitest";
import { initTestD1Sqlite } from "./mock-d1";
import { DatabaseSync } from "node:sqlite";
import { getTableConfig } from "drizzle-orm/sqlite-core";
import {
  createD1TradeDb,
  D1TradeAdapter,
  ensureTradeSchema,
  type TradeDb,
} from "../src/data/d1TradeAdapter";
import { TRADES_IN_MEMORY_SETTING_KEY } from "../src/config/tradesInMemoryMode";
import {
  createInMemoryTradePorts,
} from "../src/data/createTradePorts";
import { InMemoryTradeAdapter } from "../src/data/inMemoryTradeAdapter";
import {
  createTradePorts,
  SyncTradePortAdapter,
} from "../src/data/createTradePorts";
import { InMemoryRepository } from "../src/data/inMemoryOrmAdapters";
import { masTrades } from "../src/data/drizzleSchema";
import { externalTableSql } from "../src/data/externalDdl";
import { applyMigrations } from "../src/data/migrationRunner.deprecated";
import { d1MigrationSql } from "../src/data/schemaComponent/d1Catalogue.deprecated";
import type { TradeRecord } from "../src/types";
import type { TradePort } from "../src/data/tradePorts";
import { sessionScopeWhere } from "../src/data/tradePorts";

/** Minimal D1Database stand-in over node:sqlite (test-only, same as slice 0). */
class MockD1Database {
  readonly sqlite = new DatabaseSync(":memory:");
  constructor(empty = false) {
    if (!empty) initTestD1Sqlite(this.sqlite);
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
              meta: {
                changes: info.changes,
                last_row_id: info.lastInsertRowid,
              },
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

/** The 26 columns of mas_trades, in DDL order (the DO table's mirror). */
const TRADE_COLUMNS = [
  "id",
  "session_id",
  "symbol",
  "action",
  "order_type",
  "quantity",
  "price",
  "total_value",
  "status",
  "order_ref",
  "proposer_did",
  "authorizer_did",
  "proof_signature",
  "preview_notes",
  "expiration_schedule_id",
  "broker",
  "price_source",
  "mode",
  "stop_price",
  "time_in_force",
  "account_id",
  "account_type",
  "binding_scope",
  "binding_source",
  "created_at",
  "updated_at",
];

function trade(
  overrides: Partial<TradeRecord> & { id: string },
): TradeRecord {
  return {
    sessionId: "sess-A",
    symbol: "AAPL",
    action: "BUY",
    orderType: "LIMIT",
    quantity: 10,
    price: 150,
    totalValue: 1500,
    status: "draft",
    proposerDid: "did:openaimp:alice",
    proofSignature: "sig-1",
    createdAt: "2026-12-05T00:00:00.000Z",
    updatedAt: "2026-12-05T00:00:00.000Z",
    ...overrides,
  };
}

async function makeD1TradePort(): Promise<{
  port: D1TradeAdapter;
  mock: MockD1Database;
}> {
  const mock = new MockD1Database();
  const db = createD1TradeDb(mock as any);
  await ensureTradeSchema(db);
  return { port: new D1TradeAdapter(db), mock };
}

function makeD1TradeDb(mock: MockD1Database): TradeDb {
  return createD1TradeDb(mock as any);
}

/**
 * The behaviour core every TradePort leg must satisfy: CRUD with
 * re-read verification, the where language, cross-session
 * isolation, empty-predicate refusal, and first-write-wins /
 * replace. Run against the D1 leg and the in-memory twin.
 */
async function coreBehaviour(port: TradePort): Promise<void> {
  expect(port.tableName).toBe("mas_trades");

  // CRUD round-trip: create → findById → update (verified by
  // re-read) → delete (true only when a row existed).
  const draft = trade({ id: "tr-1", symbol: "AAPL" });
  expect(await port.findById("tr-1")).toBeNull();
  await port.create(draft);
  const back = await port.findById("tr-1");
  expect(back).toMatchObject({
    id: "tr-1",
    sessionId: "sess-A",
    symbol: "AAPL",
    action: "BUY",
    orderType: "LIMIT",
    quantity: 10,
    price: 150,
    totalValue: 1500,
    status: "draft",
    proposerDid: "did:openaimp:alice",
    proofSignature: "sig-1",
  });
  const updated = await port.update("tr-1", {
    status: "previewed",
    previewNotes: "looks good",
  });
  expect(updated).not.toBeNull();
  expect(updated!.status).toBe("previewed");
  expect(updated!.previewNotes).toBe("looks good");
  // The update re-reads: the stored row carries the update.
  expect((await port.findById("tr-1"))!.status).toBe("previewed");
  expect(await port.update("tr-missing", { status: "previewed" })).toBeNull();
  expect(await port.delete("tr-1")).toBe(true);
  expect(await port.findById("tr-1")).toBeNull();
  expect(await port.delete("tr-1")).toBe(false);

  // The where language: equality on sessionId + status, $gte on
  // created_at, $or, and orderBy with limit.
  await port.create(trade({ id: "tr-a", createdAt: "2026-12-01T00:00:00.000Z" }));
  await port.create(
    trade({
      id: "tr-b",
      symbol: "MSFT",
      status: "executed",
      createdAt: "2026-12-03T00:00:00.000Z",
    }),
  );
  await port.create(
    trade({
      id: "tr-c",
      symbol: "NVDA",
      status: "previewed",
      createdAt: "2026-12-05T00:00:00.000Z",
    }),
  );
  const drafts = await port.findMany({
    where: { sessionId: "sess-A", status: "draft" },
  });
  expect(drafts.map((row) => row.id)).toEqual(["tr-a"]);
  const recent = await port.findMany({
    where: { created_at: { $gte: "2026-12-03T00:00:00.000Z" } },
  });
  expect(recent.map((row) => row.id).sort()).toEqual(["tr-b", "tr-c"]);
  const either = await port.findMany({
    where: { $or: [{ status: "draft" }, { status: "executed" }] },
  });
  expect(either.map((row) => row.id).sort()).toEqual(["tr-a", "tr-b"]);
  const newest = await port.findMany({
    orderBy: "created_at DESC",
    limit: 2,
  });
  expect(newest.map((row) => row.id)).toEqual(["tr-c", "tr-b"]);
  expect(
    await port.findOne({ sessionId: "sess-A", status: "previewed" }),
  ).toMatchObject({ id: "tr-c" });

  // Tenancy at the port boundary: rows created under sess-A are
  // invisible to sess-B reads and counts.
  await port.create(
    trade({ id: "tr-other", sessionId: "sess-B", symbol: "TSLA" }),
  );
  expect(
    await port.findMany({ where: { sessionId: "sess-B" } }),
  ).toHaveLength(1);
  expect(
    await port.findMany({ where: { sessionId: "sess-A" } }),
  ).toHaveLength(3);
  expect(await port.count({ sessionId: "sess-B" })).toBe(1);
  expect(await port.count({ sessionId: "sess-A" })).toBe(3);
  expect(await port.count({ sessionId: "sess-C" })).toBe(0);

  // updateWhere / deleteWhere refuse an empty predicate and return
  // verified counts.
  await expect(
    port.updateWhere({}, { status: "previewed" }),
  ).rejects.toThrow(/empty predicate/);
  await expect(port.deleteWhere({})).rejects.toThrow(/empty predicate/);
  expect(
    await port.updateWhere(
      { sessionId: "sess-A", status: "draft" },
      { status: "previewed" },
    ),
  ).toBe(1);
  expect(
    (await port.findMany({
      where: { sessionId: "sess-A", status: "previewed" },
    })).map((row) => row.id).sort(),
  ).toEqual(["tr-a", "tr-c"]);
  expect(
    await port.deleteWhere({ sessionId: "sess-A", status: "previewed" }),
  ).toBe(2);
  expect(await port.count({ sessionId: "sess-A" })).toBe(1);

  // createOrIgnore is first-write-wins; createOrReplace replaces.
  const first = trade({ id: "tr-keep", symbol: "AAPL" });
  expect(await port.createOrIgnore(first)).toBe(true);
  expect(
    await port.createOrIgnore(trade({ id: "tr-keep", symbol: "MSFT" })),
  ).toBe(false);
  expect((await port.findById("tr-keep"))!.symbol).toBe("AAPL");
  const replaced = await port.createOrReplace(
    trade({ id: "tr-keep", symbol: "MSFT", status: "executed" }),
  );
  expect(replaced.symbol).toBe("MSFT");
  expect((await port.findById("tr-keep"))!.status).toBe("executed");
}

describe("trade drafts D1 home (#7221)", () => {
  it("migration 0111 creates mas_trades with the 26 columns and both indexes", async () => {
    const mock = new MockD1Database(true);
    const db = makeD1TradeDb(mock);
    const applied = await applyMigrations(db as any);
    expect(applied).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]);
    const columns = mock.sqlite
      .prepare("PRAGMA table_info(mas_trades)")
      .all()
      .map((row: any) => row.name);
    expect(columns).toEqual(TRADE_COLUMNS);
    const indexes = mock.sqlite
      .prepare(
        "SELECT name FROM sqlite_master WHERE type='index' AND tbl_name='mas_trades'",
      )
      .all()
      .map((row: any) => row.name);
    expect(indexes).toContain("mas_trades_created_at_idx");
    expect(indexes).toContain("mas_trades_status_idx");
    expect(d1MigrationSql(1)).toContain(
      "mas_trades",
    );
  });

  it("the Drizzle schema maps migration 0111's DDL column for column", async () => {
    // Same shape as the slice-1 DDL↔Drizzle agreement pin.
    const rawColumns = getTableConfig(masTrades as any).columns as any;
    const schemaColumns = Array.isArray(rawColumns)
      ? rawColumns.map((c: any) => c.name as string)
      : Object.keys(rawColumns).map((s) =>
          s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`),
        );
    const ddl = externalTableSql("mas_trades");
    const ddlColumns = [...ddl.matchAll(/^\s*`([a-z0-9_]+)`\s/gm)].map((m) => m[1]);
    expect(ddlColumns.sort()).toEqual(schemaColumns.sort());
    expect(ddlColumns).toEqual([...TRADE_COLUMNS].sort());
    expect(d1MigrationSql(1)).toContain(
      "mas_trades",
    );
  });

  it("the D1 adapter satisfies the port behaviour core", async () => {
    const { port } = await makeD1TradePort();
    await coreBehaviour(port);
  });

  it("the table starts empty: no backfill of DO history", async () => {
    const { port } = await makeD1TradePort();
    expect(await port.count()).toBe(0);
    expect(await port.findMany()).toEqual([]);
  });

  it("the composition root resolves D1 by default, the DO wrapper on the lever, undefined with neither handle", async () => {
    const mock = new MockD1Database();
    const d1 = await createTradePorts({ AGENT_DB: mock as any }, undefined);
    expect(d1).toBeInstanceOf(D1TradeAdapter);
    expect(d1!.tableName).toBe("mas_trades");

    const ormTrades = new InMemoryRepository<TradeRecord>(
      "mas_trades",
      "id",
    );
    const wrapped = await createTradePorts(
      { AGENT_DB: mock as any, TRADES_D1_ENABLED: "false" },
      { trades: ormTrades },
    );
    expect(wrapped).toBeInstanceOf(SyncTradePortAdapter);
    expect(wrapped!.tableName).toBe("mas_trades");
    // The wrapper is the DO leg, usable through the port.
    await wrapped!.create(trade({ id: "tr-do", symbol: "AMZN" }));
    expect((await wrapped!.findById("tr-do"))!.symbol).toBe("AMZN");

    expect(await createTradePorts({}, undefined)).toBeUndefined();
    expect(
      await createTradePorts({ TRADES_D1_ENABLED: "false" }, undefined),
    ).toBeUndefined();
  });

  it("the in-memory mode is OFF by default and only an explicit enable selects the twin (#7224)", async () => {
    const mock = new MockD1Database();
    // Default: no silent fallback — unbound D1 + no DO handle → undefined.
    expect(await createTradePorts({}, undefined)).toBeUndefined();
    expect(
      await createTradePorts({ AGENT_DB: mock as any }, undefined),
    ).toBeInstanceOf(D1TradeAdapter);
    // Non-"true" values do not enable the mode.
    for (const v of ["1", "yes", "on", "false", ""]) {
      expect(
        await createTradePorts({ TRADES_IN_MEMORY_ENABLED: v }, undefined),
      ).toBeUndefined();
    }
    // Explicit env enable selects the twin, even with D1 bound (the mode wins).
    const viaEnv = await createTradePorts(
      { AGENT_DB: mock as any, TRADES_IN_MEMORY_ENABLED: "true" },
      undefined,
    );
    expect(viaEnv).toBeInstanceOf(InMemoryTradeAdapter);
    // Managed setting beats env: managed "false" + env "true" → D1, not in-memory.
    const managedOff = await createTradePorts(
      { AGENT_DB: mock as any, TRADES_IN_MEMORY_ENABLED: "true" },
      undefined,
      { readSetting: () => "false" },
    );
    expect(managedOff).toBeInstanceOf(D1TradeAdapter);
    // Managed "true" selects the twin with no env carrier at all.
    const viaManaged = await createTradePorts({}, undefined, {
      readSetting: (key) =>
        key === TRADES_IN_MEMORY_SETTING_KEY ? "true" : null,
    });
    expect(viaManaged).toBeInstanceOf(InMemoryTradeAdapter);
  });

  it("the in-memory twin satisfies the same behaviour core", async () => {
    await coreBehaviour(new InMemoryTradeAdapter());
    expect(createInMemoryTradePorts()).toBeInstanceOf(InMemoryTradeAdapter);
  });

  it("sessionScopeWhere builds the tenancy scope: one identity, two identities, dedup, no identity", async () => {
    // (a) One identity → plain equality; the login alone works as
    // the identity, and extra where keys are preserved.
    expect(sessionScopeWhere("sess-A")).toEqual({ sessionId: "sess-A" });
    expect(sessionScopeWhere(undefined, "login-1")).toEqual({
      sessionId: "login-1",
    });
    expect(
      sessionScopeWhere("sess-A", undefined, { status: "draft" }),
    ).toEqual({ sessionId: "sess-A", status: "draft" });

    // (b) Two distinct identities → $or with both branches, plus
    // the extra where keys.
    expect(
      sessionScopeWhere("sess-A", "sess-B", { status: "draft" }),
    ).toEqual({
      $or: [{ sessionId: "sess-A" }, { sessionId: "sess-B" }],
      status: "draft",
    });

    // (c) The same value twice → deduped to plain equality.
    expect(sessionScopeWhere("sess-A", "sess-A")).toEqual({
      sessionId: "sess-A",
    });
    expect(
      sessionScopeWhere("sess-A", "sess-A", { status: "executed" }),
    ).toEqual({ sessionId: "sess-A", status: "executed" });

    // (d) No identity at all → throws fail-closed (an unscoped
    // trades read must never run).
    expect(() => sessionScopeWhere()).toThrow(
      /needs a session id or a login/,
    );
    expect(() => sessionScopeWhere(undefined, undefined)).toThrow(
      /needs a session id or a login/,
    );
    expect(() => sessionScopeWhere(null, null)).toThrow(
      /needs a session id or a login/,
    );
    expect(() => sessionScopeWhere("", "")).toThrow(
      /needs a session id or a login/,
    );
  });

  it("the two-identity scope composes with the port's $or reads", async () => {
    const { port } = await makeD1TradePort();
    await port.create(trade({ id: "tr-a", sessionId: "sess-A" }));
    await port.create(trade({ id: "tr-b", sessionId: "sess-B" }));
    await port.create(trade({ id: "tr-c", sessionId: "sess-C" }));
    const rows = await port.findMany({
      where: sessionScopeWhere("sess-A", "sess-B"),
    });
    expect(rows.map((row) => row.id).sort()).toEqual(["tr-a", "tr-b"]);
    expect(await port.count(sessionScopeWhere("sess-A"))).toBe(1);
  });
});

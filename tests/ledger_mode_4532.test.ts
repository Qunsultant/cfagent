// @vitest-environment node
/**
 * Issue #4532 (slice 2) — the trade mode is persisted server-side.
 *
 * mas_trades carries a nullable `mode` column in the pre-deployed
 * D1 schema (#7530: no runtime ALTER); legacy rows keep NULL —
 * never invented. The preview stamp (TEST -> paper, PROD -> live)
 * is pinned in tests/broker_orders_3089.test.ts; this file pins
 * the storage side: the column exists exactly once, and the ORM
 * maps it through on create / read / list.
 */
import { describe, expect, it } from "vitest";
import { FakeD1Database } from "./helpers/fakeD1";
import { DatabaseORM } from "../src/orm";
import type { TradeRecord } from "../src/types";

function trade(over: Partial<TradeRecord> = {}): TradeRecord {
  return {
    id: "ord-1",
    sessionId: "sess-1",
    symbol: "AAPL",
    action: "BUY",
    orderType: "MARKET",
    quantity: 10,
    price: 150,
    totalValue: 1500,
    status: "previewed",
    orderRef: "ref-1",
    proposerDid: "did:agent:openaimp:proposer-1",
    proofSignature: "test-proof",
    createdAt: "2026-11-14T10:00:00.000Z",
    updatedAt: "2026-11-14T10:00:00.000Z",
    ...over,
  };
}

function tableColumns(sql: FakeD1Database, table: string): string[] {
  return (sql.sqlite.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name?: unknown }>).map(
    (c) => String(c.name),
  );
}

describe("mas_trades mode column (#4532 slice 2)", () => {
  it("the pre-deployed D1 schema carries the mode column", () => {
    const sql = new FakeD1Database();
    const orm = new DatabaseORM(sql as never);
    expect(orm).toBeTruthy();
    expect(tableColumns(sql, "mas_trades")).toContain("mode");
  });

  it("a trade created with a mode reads it back, and findMany carries it", async () => {
    const sql = new FakeD1Database();
    const orm = new DatabaseORM(sql as never);
    await orm.trades.create(trade({ id: "live-1", mode: "live" }));
    await orm.trades.create(trade({ id: "paper-1", mode: "paper" }));
    expect((await orm.trades.findById("live-1"))?.mode).toBe("live");
    expect((await orm.trades.findById("paper-1"))?.mode).toBe("paper");
    const modes = (await orm.trades.findMany({ orderBy: "created_at DESC" })).map(
      (t) => [t.id, t.mode ?? null],
    );
    expect(modes).toContainEqual(["live-1", "live"]);
    expect(modes).toContainEqual(["paper-1", "paper"]);
  });

  it("a trade created without a mode reads back unknown, never invented", async () => {
    const sql = new FakeD1Database();
    const orm = new DatabaseORM(sql as never);
    await orm.trades.create(trade({ id: "legacy-1" }));
    const stored = await orm.trades.findById("legacy-1");
    expect(stored).not.toBeNull();
    expect(stored!.mode ?? null).toBeNull();
  });

  it("the mode column exists exactly once and the store works", async () => {
    const sql = new FakeD1Database();
    const orm = new DatabaseORM(sql as never);
    const modes = tableColumns(sql, "mas_trades").filter((c) => c === "mode");
    expect(modes).toHaveLength(1);
    await orm.trades.create(trade({ id: "after-second", mode: "live" }));
    expect((await orm.trades.findById("after-second"))?.mode).toBe("live");
  });

  it("updating a draft's mode re-stamps it", async () => {
    const sql = new FakeD1Database();
    const orm = new DatabaseORM(sql as never);
    await orm.trades.create(trade({ id: "restamp-1", mode: "paper" }));
    await orm.trades.update("restamp-1", { mode: "live", updatedAt: "2026-11-14T11:00:00.000Z" });
    expect((await orm.trades.findById("restamp-1"))?.mode).toBe("live");
  });
});

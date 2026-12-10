/**
 * Issue #7402 (S3): the lazy per-user cutover of live DO strategy
 * profiles into D1.
 *
 * What these tests defend: the discovery/scan cutovers started EMPTY
 * (old DO rows abandoned) — profiles must NOT follow that. A user's
 * saved strategies are their own data; the cutover copies each live
 * DO row the D1 store does not already have, stamps it with the
 * owner's current selected broker, and records a marker so it never
 * runs twice for the same user. A name clash never overwrites a D1
 * profile (D1 wins, first-wins); an already-copied id is a no-op.
 *
 * The DO side is the in-memory store (identical port semantics to
 * the DO-SQLite adapter); the D1 side runs over the node:sqlite
 * stand-in from tests/mock-d1.ts.
 */
import { describe, it, expect } from "vitest";
import { eq } from "drizzle-orm";
import { MockD1Database } from "./mock-d1";
import { InMemoryStrategyProfileStore } from "../src/data/inMemoryStrategyProfileAdapter";
import {
  createD1StrategyProfileDb,
  D1StrategyProfileStore,
} from "../src/supra/suprares/adapters/d1StrategyProfileAdapter";
import { masStrategyProfileCutover } from "../src/data/drizzleSchema";
import { cutoverStrategyProfilesForUser } from "../src/supra/suprares/core/strategyProfileCutover";

function doStoreWith(seq: { n: number }): InMemoryStrategyProfileStore {
  return new InMemoryStrategyProfileStore({
    idFactory: () => `do-${++seq.n}`,
  });
}

describe("strategy profile cutover (#7402 S3)", () => {
  it("copies live DO profiles into D1 stamped with the broker, then never runs twice", async () => {
    const mock = new MockD1Database();
    const db = createD1StrategyProfileDb(mock as never);
    const seq = { n: 0 };
    const doStore = doStoreWith(seq);
    await doStore.create("alice", "Income", { thesis: "range_bound" });
    await doStore.create("alice", "Growth", { thesis: "bullish" });

    const first = await cutoverStrategyProfilesForUser({ db, doStore, userLogin: "alice", broker: "alpaca" });
    expect(first).toEqual({ copied: 2, skipped: 0, alreadyComplete: false });

    const d1 = new D1StrategyProfileStore(db);
    const rows = await d1.list("alice");
    expect(rows.map((r) => r.name).sort()).toEqual(["Growth", "Income"]);
    // Original ids and versions preserved; broker stamped at copy time.
    expect(rows.map((r) => r.id).sort()).toEqual(["do-1", "do-2"]);
    expect(rows.every((r) => r.broker === "alpaca" && r.version === 1)).toBe(true);

    const markers = await db
      .select()
      .from(masStrategyProfileCutover)
      .where(eq(masStrategyProfileCutover.userLogin, "alice"));
    expect(markers).toHaveLength(1);
    expect(markers[0].broker).toBe("alpaca");
    expect(markers[0].copiedCount).toBe(2);
    expect(markers[0].skippedCount).toBe(0);

    const second = await cutoverStrategyProfilesForUser({ db, doStore, userLogin: "alice", broker: "alpaca" });
    expect(second).toEqual({ copied: 0, skipped: 0, alreadyComplete: true });
    expect((await d1.list("alice")).length).toBe(2);
  });

  it("skips a name clash — the D1 profile wins — and counts it", async () => {
    const mock = new MockD1Database();
    const db = createD1StrategyProfileDb(mock as never);
    const d1 = new D1StrategyProfileStore(db);
    await d1.create("alice", "Income", { thesis: "bearish" }, { broker: "alpaca" });
    const seq = { n: 0 };
    const doStore = doStoreWith(seq);
    await doStore.create("alice", "Income", { thesis: "range_bound" });
    await doStore.create("alice", "Other", { thesis: "bullish" });

    const result = await cutoverStrategyProfilesForUser({ db, doStore, userLogin: "alice", broker: "alpaca" });
    expect(result).toEqual({ copied: 1, skipped: 1, alreadyComplete: false });

    // The D1 profile is untouched: its thesis, not the DO row's.
    const income = await d1.getByName("alice", "Income");
    expect(income?.thesis).toBe("bearish");
    expect(income?.version).toBe(1);
    expect(await d1.getByName("alice", "Other")).not.toBeNull();
  });

  it("skips a row already copied by id without counting it", async () => {
    const mock = new MockD1Database();
    const db = createD1StrategyProfileDb(mock as never);
    const d1 = new D1StrategyProfileStore(db);
    const seq = { n: 0 };
    const doStore = doStoreWith(seq);
    const profile = await doStore.create("alice", "Income", { thesis: "range_bound" });
    await d1.insertCopy(profile, "alpaca");

    const result = await cutoverStrategyProfilesForUser({ db, doStore, userLogin: "alice", broker: "alpaca" });
    expect(result).toEqual({ copied: 0, skipped: 0, alreadyComplete: false });
    expect((await d1.list("alice")).length).toBe(1);
  });

  it("marks an empty DO store complete and copies per user, not per tenant", async () => {
    const mock = new MockD1Database();
    const db = createD1StrategyProfileDb(mock as never);
    const seq = { n: 0 };
    const doStore = doStoreWith(seq);
    await doStore.create("bob", "Bob Income", { thesis: "range_bound" });

    const alice = await cutoverStrategyProfilesForUser({ db, doStore, userLogin: "alice", broker: "alpaca" });
    expect(alice).toEqual({ copied: 0, skipped: 0, alreadyComplete: false });

    // Alice's marker does not cover Bob: his cutover still runs.
    const bob = await cutoverStrategyProfilesForUser({ db, doStore, userLogin: "bob", broker: "etrade" });
    expect(bob).toEqual({ copied: 1, skipped: 0, alreadyComplete: false });
    const d1 = new D1StrategyProfileStore(db);
    expect((await d1.list("alice")).length).toBe(0);
    expect((await d1.list("bob")).map((r) => r.broker)).toEqual(["etrade"]);
  });
});

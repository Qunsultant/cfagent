// @vitest-environment node
/**
 * Issue #1548 ([AGENTIC] Slice 0, data foundation layer, sub-issue of
 * the #1546 AgentDB program) — halt mirror, TDD red-first.
 *
 * The port/dialect suite runs UNCHANGED against the Drizzle D1
 * adapter (over a MockD1Database backed by node:sqlite — no
 * Cloudflare credentials, no live D1 calls) and the in-memory
 * adapter. A behavior that passes on one adapter and fails on the
 * other is a layer defect, not an application bug.
 *
 * Pinned contracts:
 *  - HaltRead is tenant-scoped and fail-closed (read error → halted).
 *  - Halt-SET mirrors first, halt-CLEAR writes the D1 mas_settings
 *    setting first (#7530: both legs D1, no DO storage), so a
 *    partial failure leaves the tick-facing read path halted; a
 *    mirror failure is never silent (it throws to the caller).
 *  - The one-time seed writes current mas_settings state exactly
 *    once and never touches the setting.
 *  - Migration 0001 owns the agent_governance DDL; the Drizzle
 *    schema maps it (column parity pinned here).
 *  - Port modules never import a D1 client or write SQL; domain
 *    modules never import drizzle-orm (structural grep pins).
 */
import { describe, it, expect } from "vitest";
import {
  setGovernedHaltD1,
  isGovernedHaltedD1,
} from "../src/supra/suprasec/core/governance/governedHalt";
import { initTestD1Sqlite } from "./mock-d1";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { getTableConfig } from "drizzle-orm/sqlite-core";
import {
  createD1GovernanceDb,
  D1GovernanceAdapter,
  ensureGovernanceSchema,
} from "../src/data/d1GovernanceAdapter";
import { InMemoryGovernanceAdapter } from "../src/data/inMemoryGovernanceAdapter";
import {
  applyMigrations,
} from "../src/data/migrationRunner";
import { externalTableSql } from "../src/data/externalDdl";
import { agentGovernance } from "../src/data/drizzleSchema";
import {
  setGovernedHalt,
  seedGovernanceHalt,
} from "../src/data/governedHalt";
import type {
  GovernanceHaltRow,
  GovernanceStore,
} from "../src/data/governancePorts";

/** Minimal D1Database stand-in over node:sqlite (test-only). */
class MockD1Database {
  readonly sqlite = new DatabaseSync(":memory:");
  constructor(empty = false) {
    if (!empty) initTestD1Sqlite(this.sqlite);
  }
  prepare(sql: string) {
    const db = this.sqlite;
    return {
      bind(...params: unknown[]) {
        // Real D1 methods are async; the mock matches that shape so
        // Drizzle's `.then()` chains work exactly as on D1.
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

async function makeD1Store(): Promise<{
  mock: MockD1Database;
  store: GovernanceStore;
}> {
  const mock = new MockD1Database();
  const db = createD1GovernanceDb(mock as any);
  await ensureGovernanceSchema(db);
  return { mock, store: new D1GovernanceAdapter(db) };
}

function haltRow(
  overrides: Partial<GovernanceHaltRow> & { eventId: string },
): GovernanceHaltRow {
  return {
    tenantId: "primary",
    scope: "global",
    scopeId: null,
    state: "halted",
    setBy: "tester",
    setAtMs: 1000,
    reason: "test",
    version: 1,
    provenance: "test",
    ...overrides,
  };
}

describe("governance port / dialect suite (#1548)", () => {
  const factories: Array<{
    name: string;
    make: () => Promise<GovernanceStore>;
  }> = [
    {
      name: "d1",
      make: async () => (await makeD1Store()).store,
    },
    {
      name: "in-memory",
      make: async () => new InMemoryGovernanceAdapter(),
    },
  ];

  for (const factory of factories) {
    describe(`adapter: ${factory.name}`, () => {
      it("no row → not halted", async () => {
        const store = await factory.make();
        expect(await store.isHalted("primary")).toBe(false);
      });

      it("halted row → halted; clear row → not halted", async () => {
        const store = await factory.make();
        await store.recordHalt(haltRow({ eventId: "e1", state: "halted" }));
        expect(await store.isHalted("primary")).toBe(true);
        await store.recordHalt(
          haltRow({ eventId: "e2", state: "clear", setAtMs: 2000 }),
        );
        expect(await store.isHalted("primary")).toBe(false);
      });

      it("latest row wins regardless of insert order", async () => {
        const store = await factory.make();
        await store.recordHalt(
          haltRow({ eventId: "e-late", state: "clear", setAtMs: 9000 }),
        );
        await store.recordHalt(
          haltRow({ eventId: "e-early", state: "halted", setAtMs: 1000 }),
        );
        expect(await store.isHalted("primary")).toBe(false);
      });

      it("tenant isolation: one tenant halted, another reads clear", async () => {
        const store = await factory.make();
        await store.recordHalt(
          haltRow({ eventId: "e-a", tenantId: "tenant-a", state: "halted" }),
        );
        expect(await store.isHalted("tenant-a")).toBe(true);
        expect(await store.isHalted("tenant-b")).toBe(false);
        expect(await store.isHalted("primary")).toBe(false);
      });

      it("replaying the same event id is idempotent (one row)", async () => {
        const store = await factory.make();
        const row = haltRow({ eventId: "e-replay", state: "halted" });
        await store.recordHalt(row);
        await store.recordHalt(row);
        expect(await store.isHalted("primary")).toBe(true);
        expect(await store.latestHalt("primary")).toMatchObject({
          eventId: "e-replay",
        });
      });

      it("chain scope is independent of the global scope", async () => {
        const store = await factory.make();
        await store.recordHalt(
          haltRow({
            eventId: "e-chain",
            scope: "chain",
            scopeId: "chain-1",
            state: "halted",
          }),
        );
        expect(
          await store.isHalted("primary", {
            scope: "chain",
            scopeId: "chain-1",
          }),
        ).toBe(true);
        expect(await store.isHalted("primary")).toBe(false);
      });
    });
  }

  it("D1 adapter fails closed: a read error reads as halted", async () => {
    const throwing = {
      prepare() {
        throw new Error("D1 unavailable");
      },
    };
    const db = createD1GovernanceDb(throwing as any);
    const store = new D1GovernanceAdapter(db);
    expect(await store.isHalted("primary")).toBe(true);
  });
});

describe("migration 0001 (#1548)", () => {
  it("applies once, records _migrations, second apply is a no-op", async () => {
    const mock = new MockD1Database(true);
    const db = createD1GovernanceDb(mock as any);
    await applyMigrations(db);
    await applyMigrations(db);
    const rows = mock.sqlite
      .prepare("SELECT hash FROM __drizzle_migrations ORDER BY id")
      .all() as any[];
    expect(rows).toHaveLength(21); // Issue #7353 — version 3 (0002 restore) is recorded too. Issue #7320 slice 2 — version 4 (0003 tick history) is recorded too. Issue #7146 — version 5 (0004 spine parents) is recorded too. Issue #7481 — version 6 (0005 loop settings) is recorded too. Issue #6117 — version 7 (0006 atomic keys) is recorded too. Issue #7146 — version 8 (0007 job definition seeds) is recorded too. #7402 S3 — version 9 (0008 async jobs ledger); version 10 (0009 profile broker) is recorded too. Issue #7424 — version 11 (0010 watchdog markers) is recorded too. #6118 S4 — version 12 (0011 join tables) is recorded too. #7558 — version 13 (0012 catalog kind equity) is recorded too. #7385 — version 14 (20261213172223 sessionstore exit) is recorded too. #7894 — version 15 (20261217144600 schedule settings) is recorded too. #7895 — version 16 (20261218001338 research tasks) is recorded too.
    const tables = mock.sqlite
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'agent_governance'",
      )
      .all();
    expect(tables).toHaveLength(1);
  });

  it("migration DDL and Drizzle schema agree on columns", () => {
    // drizzle-orm 0.45 exposes columns as an array of column
    // objects (each carrying its DB name); older shapes keyed them
    // by JS property name. Handle both so the pin survives upgrades.
    const rawColumns = getTableConfig(agentGovernance).columns as any;
    const schemaColumns = Array.isArray(rawColumns)
      ? rawColumns.map((c: any) => c.name as string)
      : Object.keys(rawColumns).map((s) =>
          s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`),
        );
    const db = new DatabaseSync(":memory:");
    db.exec("PRAGMA foreign_keys = OFF;");
    db.exec(externalTableSql("agent_governance"));
    const rows = db.prepare("PRAGMA table_info(agent_governance)").all() as Array<{ name: string }>;
    db.close();
    expect(rows.map((r) => r.name).sort()).toEqual(schemaColumns.sort());
  });
});

describe("safety-directed halt ordering (#1548)", () => {
  // #7530 DO-exit: the settings leg is the D1 mas_settings row
  // (adaptation.killSwitch) over AGENT_DB, not DO storage. The
  // ordering contract is unchanged: SET mirrors first, CLEAR
  // writes the setting first, partial failure leaves the
  // tick-facing mirror halted or the system unchanged.
  function makeSettingsDb(initial: string | null = null): {
    db: MockD1Database;
    value: () => string | null;
  } {
    const db = new MockD1Database();
    if (initial !== null) {
      db.sqlite
        .prepare(
          "INSERT INTO mas_settings (key, value, updated_at) VALUES (?, ?, ?)",
        )
        .run("adaptation.killSwitch", initial, "1970-01-01T00:00:00.000Z");
    }
    return {
      db,
      value: () => {
        const row = db.sqlite
          .prepare("SELECT value FROM mas_settings WHERE key = ?")
          .get("adaptation.killSwitch") as { value: string } | undefined;
        return row?.value ?? null;
      },
    };
  }

  function throwingWriter(): GovernanceStore & { calls: number } {
    let calls = 0;
    const inner = new InMemoryGovernanceAdapter();
    return {
      get calls() {
        return calls;
      },
      async recordHalt() {
        calls++;
        throw new Error("mirror unavailable");
      },
      async latestHalt(...args: any[]) {
        return (inner as any).latestHalt(...args);
      },
      async isHalted(...args: any[]) {
        return (inner as any).isHalted(...args);
      },
    };
  }

  it("SET with a failing mirror: setting untouched, error surfaces", async () => {
    const settings = makeSettingsDb(null);
    const writer = throwingWriter();
    await expect(
      setGovernedHalt({
        db: settings.db as never,
        writer,
        tenantId: "primary",
        state: "halted",
        setBy: "tester",
        reason: "test set",
        nowMs: 5000,
      }),
    ).rejects.toThrow(/mirror unavailable/);
    expect(settings.value()).toBeNull();
    expect(writer.calls).toBe(1);
  });

  it("SET with a failing settings leg: mirror row present, so the tick reads halted", async () => {
    const store = new InMemoryGovernanceAdapter();
    const failingDb = {
      prepare() {
        throw new Error("settings unavailable");
      },
    };
    await expect(
      setGovernedHalt({
        db: failingDb as never,
        writer: store,
        tenantId: "primary",
        state: "halted",
        setBy: "tester",
        reason: "test set",
        nowMs: 5000,
      }),
    ).rejects.toThrow(/settings unavailable/);
    expect(await store.isHalted("primary")).toBe(true);
  });

  it("SET without the AGENT_DB binding fails closed after the mirror write", async () => {
    const store = new InMemoryGovernanceAdapter();
    await expect(
      setGovernedHalt({
        db: undefined,
        writer: store,
        tenantId: "primary",
        state: "halted",
        setBy: "tester",
        reason: "test set",
        nowMs: 5000,
      }),
    ).rejects.toThrow(/AGENT_DB binding/);
    expect(await store.isHalted("primary")).toBe(true);
  });

  it("CLEAR with a failing mirror: setting cleared first, mirror still halted (safe side)", async () => {
    const store = new InMemoryGovernanceAdapter();
    await store.recordHalt(haltRow({ eventId: "e-prior", state: "halted" }));
    const settings = makeSettingsDb("on");
    const failingWriteStore: GovernanceStore = {
      async recordHalt() {
        throw new Error("mirror unavailable");
      },
      async latestHalt(t: string, o?: any) {
        return store.latestHalt(t, o);
      },
      async isHalted(t: string, o?: any) {
        return store.isHalted(t, o);
      },
    };
    await expect(
      setGovernedHalt({
        db: settings.db as never,
        writer: failingWriteStore,
        tenantId: "primary",
        state: "clear",
        setBy: "tester",
        reason: "test clear",
        nowMs: 6000,
      }),
    ).rejects.toThrow(/mirror unavailable/);
    expect(settings.value()).toBe("off");
    expect(await store.isHalted("primary")).toBe(true);
  });

  it("SET then CLEAR round-trips setting value and mirror state", async () => {
    const settings = makeSettingsDb(null);
    const store = new InMemoryGovernanceAdapter();
    await setGovernedHalt({
      db: settings.db as never,
      writer: store,
      tenantId: "primary",
      state: "halted",
      setBy: "tester",
      reason: "set",
      nowMs: 1000,
    });
    expect(settings.value()).toBe("on");
    expect(await store.isHalted("primary")).toBe(true);
    await setGovernedHalt({
      db: settings.db as never,
      writer: store,
      tenantId: "primary",
      state: "clear",
      setBy: "tester",
      reason: "clear",
      nowMs: 2000,
    });
    expect(settings.value()).toBe("off");
    expect(await store.isHalted("primary")).toBe(false);
  });
});

describe("one-time halt seed (#1548)", () => {
  function makeSettingsDb(value: string | null): MockD1Database {
    const db = new MockD1Database();
    if (value !== null) {
      db.sqlite
        .prepare(
          "INSERT INTO mas_settings (key, value, updated_at) VALUES (?, ?, ?)",
        )
        .run("adaptation.killSwitch", value, "1970-01-01T00:00:00.000Z");
    }
    return db;
  }

  it("seeds current halted state, second run is a no-op, setting untouched", async () => {
    const store = new InMemoryGovernanceAdapter();
    const db = makeSettingsDb("on");
    const first = await seedGovernanceHalt({
      db: db as never,
      writer: store,
      tenantId: "primary",
      setBy: "seed:cutover",
      nowMs: 7000,
    });
    expect(first).toMatchObject({ seeded: true, state: "halted" });
    expect(await store.isHalted("primary")).toBe(true);
    const second = await seedGovernanceHalt({
      db: db as never,
      writer: store,
      tenantId: "primary",
      setBy: "seed:cutover",
      nowMs: 8000,
    });
    expect(second).toMatchObject({ seeded: false });
    const row = db.sqlite
      .prepare("SELECT value FROM mas_settings WHERE key = ?")
      .get("adaptation.killSwitch") as { value: string };
    expect(row.value).toBe("on");
  });

  it("seeds clear when no kill switch is set", async () => {
    const store = new InMemoryGovernanceAdapter();
    const result = await seedGovernanceHalt({
      db: makeSettingsDb(null) as never,
      writer: store,
      tenantId: "primary",
      setBy: "seed:cutover",
      nowMs: 7000,
    });
    expect(result).toMatchObject({ seeded: true, state: "clear" });
    expect(await store.isHalted("primary")).toBe(false);
  });
});

describe("port purity (#1548, R1)", () => {
  it("port and setter modules never import drizzle-orm or a D1 client", () => {
    for (const file of ["governancePorts.ts", "governedHalt.ts"]) {
      const text = readFileSync(
        resolve(__dirname, "../src/data", file),
        "utf8",
      );
      expect(text).not.toMatch(/from "drizzle-orm/);
      // #7530: no DO storage leg remains in the setter.
      expect(text).not.toMatch(/ctx\.storage/);
      expect(text).not.toMatch(/DoSql/);
    }
    // The port itself stays binding-free; only the setter takes
    // the D1Database handle (fail-closed in the settings port).
    const port = readFileSync(
      resolve(__dirname, "../src/data/governancePorts.ts"),
      "utf8",
    );
    expect(port).not.toMatch(/D1Database/);
    expect(port).not.toMatch(/env\.AGENT_DB/);
  });

  it("domain modules never import drizzle-orm", () => {
    for (const file of [
      "../src/agentic/chainGovernance.ts",
      "../src/agentic/chainFiring.ts",
    ]) {
      const text = readFileSync(resolve(__dirname, file), "utf8");
      expect(text).not.toMatch(/drizzle-orm/);
    }
  });

  it("no projection writer accepts a session or credential row", () => {
    const text = readFileSync(
      resolve(__dirname, "../src/data/governancePorts.ts"),
      "utf8",
    );
    expect(text).not.toMatch(/session|credential/i);
  });
});

describe("single-leg D1 governed halt (#7577 SupraSec)", () => {
  it("set/clear writes only the D1 mirror; read is fail-closed", async () => {
    const mock = new MockD1Database();
    const db = createD1GovernanceDb(mock as any);
    await ensureGovernanceSchema(db);
    expect(await isGovernedHaltedD1(db, "primary")).toBe(false);
    await setGovernedHaltD1({ db, tenantId: "primary", state: "halted", setBy: "tester", reason: "set", nowMs: 1000 });
    expect(await isGovernedHaltedD1(db, "primary")).toBe(true);
    await setGovernedHaltD1({ db, tenantId: "primary", state: "clear", setBy: "tester", reason: "clear", nowMs: 2000 });
    expect(await isGovernedHaltedD1(db, "primary")).toBe(false);
  });
});

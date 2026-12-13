// @vitest-environment node
/**
 * Issue #7223 (#6935 S7 pre-work) — the D1 home for the autopilot
 * envelope (`mas_autopilot`) and the signed policy-verdict ledger
 * (`mas_policy_verdicts`).
 *
 * Pinned contracts:
 *  - Migration 0112 owns the two tables' DDL + the created-at index;
 *    the Drizzle schema maps it (columns agree, pinned both ways).
 *  - The D1 adapters round-trip: state upsert keeps one row per key;
 *    verdicts append newest-first with the 0/1 flag mapping.
 *  - Tenancy is stated honestly: verdicts carry session_id (stored
 *    verbatim, pinned by direct select); the autopilot envelope is a
 *    single server-owned row (no per-tenant rows exist); the only list
 *    is the operator's newest-first projection.
 *  - The per-store lever: `<STORE>_D1_ENABLED=false` (or an unbound
 *    AGENT_DB) serves the store from the DO adapter; neither a D1
 *    binding nor a sql handle throws.
 *  - In-memory selection is explicit ONLY: the twins stay in
 *    production code (#7224) but are selected only through the
 *    externalized in-memory-mode managed setting (OFF by default);
 *    with the mode off, an unbound AGENT_DB resolves to the DO
 *    adapter (or throws) — never silently to in-memory.
 *  - No backfill: the tables start empty; only rows written from
 *    now on exist.
 */
import { describe, it, expect } from "vitest";
import { initTestD1Sqlite } from "./mock-d1";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { getTableConfig } from "drizzle-orm/sqlite-core";
import { IN_MEMORY_MODE_SETTING_KEY } from "../src/config/inMemoryProcessingMode";
import {
  createD1AutopilotStateDb,
  D1AutopilotStateAdapter,
  ensureAutopilotStateSchema,
} from "../src/data/d1AutopilotStateAdapter";
import {
  createD1PolicyVerdictDb,
  D1PolicyVerdictAdapter,
  ensurePolicyVerdictSchema,
} from "../src/data/d1PolicyVerdictAdapter";
import {
  autopilotD1Enabled,
  createAutopilotPorts,
  inMemoryModeEnabled,
  policyVerdictsD1Enabled,
} from "../src/data/createAutopilotPorts";
import {
  InMemoryAutopilotStateStore,
  InMemoryPolicyVerdictStore,
} from "../src/data/inMemoryOrchestratorTableAdapters";
import { DoSqliteAutopilotStateStore } from "../src/data/doSqliteAutopilotStateAdapter";
import { DoSqlitePolicyVerdictStore } from "../src/data/doSqlitePolicyVerdictAdapter";
import {
  agentAutopilotState,
  agentPolicyVerdicts,
} from "../src/data/drizzleSchema";
import {
  DRIZZLE_MIGRATIONS,
  applyMigrations,
} from "../src/data/migrationRunner.deprecated";
import { externalTableSql } from "../src/data/externalDdl";
import { INITIAL_SCHEMA_SQL } from "../src/data/migrations/index.deprecated";
import type { PolicyVerdictInsert } from "../src/data/orchestratorTablePorts";

/** Minimal D1Database stand-in over node:sqlite (test-only, same as #7167). */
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

/** SqlStorage-shaped executor over node:sqlite (same shape as the conformance suite's double). */
class SqliteTestStorage {
  readonly sqlite = new DatabaseSync(":memory:");
  exec(query: string, ...params: unknown[]): unknown[] & { rowsWritten?: number } {
    const stmt = this.sqlite.prepare(query);
    if (/^\s*(SELECT|PRAGMA)/i.test(query)) {
      return stmt.all(...(params as never[])) as unknown[];
    }
    const info = stmt.run(...(params as never[]));
    const out = [] as unknown[] & { rowsWritten?: number };
    out.rowsWritten = Number(info.changes);
    return out;
  }
}

function verdict(overrides: Partial<PolicyVerdictInsert> = {}): PolicyVerdictInsert {
  return {
    id: "verdict-1",
    sessionId: "sess-a",
    symbol: "AAPL",
    action: "BUY",
    quantity: 5,
    notional: 500,
    mode: "paper",
    dryRun: true,
    passed: true,
    executionAllowed: true,
    requiresApproval: false,
    bindingRule: null,
    detail: "ok",
    limitsJson: "{}",
    projectionsJson: "{}",
    findingsJson: "[]",
    signature: "sig-1",
    signingKeyId: "key-1",
    proposerDid: "did:agent:orchestrator",
    authorizerDid: "did:agent:orchestrator",
    createdAt: "2026-12-05T10:00:00.000Z",
    ...overrides,
  };
}

function ddlColumns(_sql: string, table: string): string[] {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = OFF;");
  db.exec(externalTableSql(table));
  const rows = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  db.close();
  return rows.map((r) => r.name);
}

function schemaColumns(table: unknown): string[] {
  const rawColumns = getTableConfig(table as any).columns as any;
  return Array.isArray(rawColumns)
    ? rawColumns.map((c: any) => c.name as string)
    : Object.keys(rawColumns).map((s) =>
        s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`),
      );
}

describe("autopilot D1 home (#7223)", () => {
  it("externalized schema creates both tables + the index cleanly", async () => {
    expect(DRIZZLE_MIGRATIONS.map((m) => m.version)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13] /* #7385 migration 0011 */);
    const mock = new MockD1Database(true);
    const db = createD1AutopilotStateDb(mock as any);
    const applied = await applyMigrations(db as any);
    expect(applied.length).toBeGreaterThan(0);
    for (const table of ["mas_autopilot", "mas_policy_verdicts"]) {
      const found = mock.sqlite
        .prepare(
          "SELECT name FROM sqlite_master WHERE type='table' AND name=?",
        )
        .all(table);
      expect(found).toHaveLength(1);
    }
    const indexes = mock.sqlite
      .prepare(
        "SELECT name FROM sqlite_master WHERE type='index' AND tbl_name='mas_policy_verdicts'",
      )
      .all()
      .map((row: any) => row.name);
    expect(indexes).toContain("idx_mas_policy_verdicts_created");
    expect(externalTableSql("mas_autopilot")).toContain("mas_autopilot");
    expect(externalTableSql("mas_policy_verdicts")).toContain(
      "mas_policy_verdicts",
    );
  });

  it("the Drizzle schema maps the autopilot externalized DDL column for column", () => {
    const sql = INITIAL_SCHEMA_SQL;
    expect(ddlColumns(sql, "mas_autopilot").sort()).toEqual(
      schemaColumns(agentAutopilotState).sort(),
    );
    expect(ddlColumns(sql, "mas_policy_verdicts").sort()).toEqual(
      schemaColumns(agentPolicyVerdicts).sort(),
    );
  });

  it("autopilot state round-trips; a second put keeps one row per key", async () => {
    const mock = new MockD1Database();
    const db = createD1AutopilotStateDb(mock as any);
    const store = new D1AutopilotStateAdapter(db);
    expect(await store.getValue("autopilot_state_v1")).toBeNull();
    await store.putValue(
      "autopilot_state_v1",
      JSON.stringify({ running: true }),
      "2026-12-05T10:00:00.000Z",
    );
    expect(await store.getValue("autopilot_state_v1")).toBe(
      JSON.stringify({ running: true }),
    );
    await store.putValue(
      "autopilot_state_v1",
      JSON.stringify({ running: false }),
      "2026-12-05T10:01:00.000Z",
    );
    expect(await store.getValue("autopilot_state_v1")).toBe(
      JSON.stringify({ running: false }),
    );
    // One server-owned row per key: the upsert never duplicates.
    const count = mock.sqlite
      .prepare("SELECT COUNT(*) AS n FROM mas_autopilot")
      .get() as { n: number };
    expect(count.n).toBe(1);
  });

  it("verdicts append newest-first with the 0/1 flag mapping", async () => {
    const mock = new MockD1Database();
    const db = createD1PolicyVerdictDb(mock as any);
    const store = new D1PolicyVerdictAdapter(db);
    await store.insertVerdict(verdict({ id: "v1" }));
    await store.insertVerdict(
      verdict({
        id: "v2",
        symbol: "MSFT",
        dryRun: false,
        passed: false,
        executionAllowed: false,
        requiresApproval: true,
        createdAt: "2026-12-05T11:00:00.000Z",
      }),
    );
    const rows = await store.listRecent(25);
    expect(rows.map((r) => r.id)).toEqual(["v2", "v1"]);
    expect(rows[0].symbol).toBe("MSFT");
    expect(rows[0].dry_run).toBe(0);
    expect(rows[0].passed).toBe(0);
    expect(rows[0].execution_allowed).toBe(0);
    expect(rows[0].requires_approval).toBe(1);
    expect(rows[1].dry_run).toBe(1);
    expect(await store.listRecent(1)).toHaveLength(1);
  });

  it("a duplicate verdict id rejects (insert-or-throw)", async () => {
    const mock = new MockD1Database();
    const db = createD1PolicyVerdictDb(mock as any);
    const store = new D1PolicyVerdictAdapter(db);
    await store.insertVerdict(verdict({ id: "v1" }));
    await expect(store.insertVerdict(verdict({ id: "v1" }))).rejects.toThrow();
  });

  it("tenancy: verdicts keep their session_id; the envelope is one server-owned row", async () => {
    const mock = new MockD1Database();
    const verdictDb = createD1PolicyVerdictDb(mock as any);
    const verdictStore = new D1PolicyVerdictAdapter(verdictDb);
    await verdictStore.insertVerdict(verdict({ id: "v-a", sessionId: "sess-a" }));
    await verdictStore.insertVerdict(
      verdict({
        id: "v-b",
        sessionId: "sess-b",
        createdAt: "2026-12-05T11:00:00.000Z",
      }),
    );
    // The session key is stored verbatim on every row.
    const sessions = mock.sqlite
      .prepare("SELECT session_id FROM mas_policy_verdicts ORDER BY created_at")
      .all()
      .map((row: any) => row.session_id);
    expect(sessions).toEqual(["sess-a", "sess-b"]);
    // The operator projection lists both (it is not tenant-scoped).
    expect((await verdictStore.listRecent(25)).map((r) => r.id)).toEqual([
      "v-b",
      "v-a",
    ]);
    // The envelope has no session column: one row per key, server-owned.
    const stateDb = createD1AutopilotStateDb(mock as any);
    const stateStore = new D1AutopilotStateAdapter(stateDb);
    await stateStore.putValue("autopilot_state_v1", "{}", "2026-12-05T10:00:00.000Z");
    const stateCols = mock.sqlite
      .prepare("PRAGMA table_info(mas_autopilot)")
      .all()
      .map((row: any) => row.name);
    expect(stateCols).not.toContain("session_id");
  });

  it("the per-store lever resolves D1 by default and DO on \"false\"", () => {
    const mock = new MockD1Database();
    const sql = {} as never;
    expect(autopilotD1Enabled({})).toBe(true);
    expect(autopilotD1Enabled({ AUTOPILOT_D1_ENABLED: "false" })).toBe(false);
    expect(policyVerdictsD1Enabled({})).toBe(true);
    expect(
      policyVerdictsD1Enabled({ POLICY_VERDICTS_D1_ENABLED: "false" }),
    ).toBe(false);

    // D1 when bound and the lever is on (default).
    const d1 = createAutopilotPorts({ AGENT_DB: mock as any }, sql);
    expect(d1.autopilot).toBeInstanceOf(D1AutopilotStateAdapter);
    expect(d1.verdicts).toBeInstanceOf(D1PolicyVerdictAdapter);

    // DO when the lever is off, per store, independently.
    const mixed = createAutopilotPorts(
      { AGENT_DB: mock as any, AUTOPILOT_D1_ENABLED: "false" },
      sql,
    );
    expect(mixed.autopilot).toBeInstanceOf(DoSqliteAutopilotStateStore);
    expect(mixed.verdicts).toBeInstanceOf(D1PolicyVerdictAdapter);

    // DO when AGENT_DB is unbound — never a throw, never in-memory.
    const unbound = createAutopilotPorts({}, sql);
    expect(unbound.autopilot).toBeInstanceOf(DoSqliteAutopilotStateStore);
    expect(unbound.verdicts).toBeInstanceOf(DoSqlitePolicyVerdictStore);

    // Neither a D1 binding nor a sql handle: fail closed with a clear error.
    expect(() => createAutopilotPorts({})).toThrow(
      /No autopilot store available/,
    );
  });

  it("in-memory mode is OFF by default and never selected silently", () => {
    const mock = new MockD1Database();
    const sql = {} as never;
    expect(inMemoryModeEnabled({}, sql)).toBe(false);
    expect(inMemoryModeEnabled({ PROCESSING_IN_MEMORY_ENABLED: "yes" }, sql)).toBe(false);
    expect(inMemoryModeEnabled({ PROCESSING_IN_MEMORY_ENABLED: "false" }, sql)).toBe(false);

    // Unbound + mode off resolves to the DO adapter, never in-memory.
    const unbound = createAutopilotPorts({}, sql);
    expect(unbound.autopilot).not.toBeInstanceOf(InMemoryAutopilotStateStore);
    expect(unbound.verdicts).not.toBeInstanceOf(InMemoryPolicyVerdictStore);
    // Bound + mode off resolves to D1, never in-memory.
    const d1 = createAutopilotPorts({ AGENT_DB: mock as any }, sql);
    expect(d1.autopilot).not.toBeInstanceOf(InMemoryAutopilotStateStore);
    expect(d1.verdicts).not.toBeInstanceOf(InMemoryPolicyVerdictStore);
  });

  it("in-memory mode ON via the env carrier selects the twins (and wins over D1)", () => {
    const mock = new MockD1Database();
    const sql = {} as never;
    const env = {
      AGENT_DB: mock as any,
      PROCESSING_IN_MEMORY_ENABLED: "true",
    };
    expect(inMemoryModeEnabled(env, sql)).toBe(true);
    const ports = createAutopilotPorts(env, sql);
    expect(ports.autopilot).toBeInstanceOf(InMemoryAutopilotStateStore);
    expect(ports.verdicts).toBeInstanceOf(InMemoryPolicyVerdictStore);
    // One pair per isolate: repeated resolution returns the SAME twins,
    // so state written through one ports() call is visible to the next.
    expect(createAutopilotPorts(env, sql)).toBe(ports);
  });

  it("in-memory mode ON via the managed setting selects the twins; managed wins over env", async () => {
    const mock = new MockD1Database();
    // SqlStorage-shaped handle over node:sqlite (same shape as the
    // conformance suite's double), with a mas_settings row for the key.
    const storage = new SqliteTestStorage();
    storage.sqlite.exec(
      "CREATE TABLE IF NOT EXISTS mas_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL)",
    );
    storage.sqlite
      .prepare("INSERT INTO mas_settings (key, value, updated_at) VALUES (?, ?, ?)")
      .run(IN_MEMORY_MODE_SETTING_KEY, "true", "2026-12-05T10:00:00.000Z");
    const sql = storage as never;

    // Managed "true" wins even when the env carrier says "false".
    const env = {
      AGENT_DB: mock as any,
      PROCESSING_IN_MEMORY_ENABLED: "false",
    };
    expect(inMemoryModeEnabled(env, sql)).toBe(true);
    const ports = createAutopilotPorts(env, sql);
    expect(ports.autopilot).toBeInstanceOf(InMemoryAutopilotStateStore);
    expect(ports.verdicts).toBeInstanceOf(InMemoryPolicyVerdictStore);
    // State persists across ports() calls through the shared pair.
    await ports.autopilot.putValue("k", "v1", "2026-12-05T10:00:00.000Z");
    expect(
      await createAutopilotPorts(env, sql).autopilot.getValue("k"),
    ).toBe("v1");
  });

  it("no file outside the composition roots selects the in-memory twins (#7224 pin, scoped)", () => {
    // The twins may be referenced ONLY by: the file that defines them,
    // the autopilot composition root (which selects them behind the
    // in-memory-mode setting check), and the family root (which composes
    // them for tests). Any other reference is a silent-selection path.
    const allowed = new Set([
      "src/data/inMemoryOrchestratorTableAdapters.ts",
      "src/data/createAutopilotPorts.ts",
      "src/data/createOrchestratorTablePorts.ts",
    ]);
    const srcDir = path.resolve(__dirname, "../src");
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name.endsWith(".ts")) {
          const rel = path.relative(path.resolve(__dirname, ".."), full).replaceAll("\\", "/");
          if (allowed.has(rel)) continue;
          const text = fs.readFileSync(full, "utf8");
          if (
            text.includes("InMemoryAutopilotStateStore") ||
            text.includes("InMemoryPolicyVerdictStore")
          ) {
            offenders.push(rel);
          }
        }
      }
    };
    walk(srcDir);
    expect(offenders).toEqual([]);
    // And the root selects them only behind the setting check.
    const root = fs.readFileSync(
      path.resolve(__dirname, "../src/data/createAutopilotPorts.ts"),
      "utf8",
    );
    expect(root).toContain("inMemoryModeEnabled(env, sql)");
    expect(root).toContain("IN_MEMORY_MODE_SETTING_KEY");
  });

  it("the D1 runtime ensure helpers are no-ops once pre-deployed (#7331)", async () => {
    const mock = new MockD1Database();
    const stateDb = createD1AutopilotStateDb(mock as any);
    expect(await ensureAutopilotStateSchema(stateDb)).toEqual([]);
    const verdictDb = createD1PolicyVerdictDb(mock as any);
    expect(await ensurePolicyVerdictSchema(verdictDb)).toEqual([]);
    // Second ensure is a no-op.
    const store = new D1AutopilotStateAdapter(stateDb);
    await store.ensureSchema();
    await store.ensureSchema();
    const markers = mock.sqlite
      .prepare("SELECT hash FROM __drizzle_migrations ORDER BY id")
      .all();
    expect(markers).toHaveLength(13); // #6118 version 12 (0011 join tables) + #7385 version 13 (timestamp sessionstore exit); was #7385 version 12 (0011 sessionstore exit) recorded too. Issue #7353 — version 3 (0002 restore) is recorded too. Issue #7320 slice 2 — version 4 (0003 tick history) is recorded too. Issue #7146 — version 5 (0004 spine parents) is recorded too. Issue #7481 — version 6 (0005 loop settings) is recorded too. Issue #6117 — version 7 (0006 atomic keys) is recorded too. Issue #7146 — version 8 (0007 job definition seeds) is recorded too. #7402 S3 — version 9 (0008 async jobs ledger); version 10 (0009 profile broker) is recorded too. Issue #7424 — version 11 (0010 watchdog markers) is recorded too.
  });

  it("the tables start empty: no backfill of DO history", async () => {
    const mock = new MockD1Database();
    const stateStore = new D1AutopilotStateAdapter(
      createD1AutopilotStateDb(mock as any),
    );
    const verdictStore = new D1PolicyVerdictAdapter(
      createD1PolicyVerdictDb(mock as any),
    );
    expect(await stateStore.getValue("autopilot_state_v1")).toBeNull();
    expect(await verdictStore.listRecent(25)).toEqual([]);
  });
});

// @vitest-environment node
/**
 * #2359 (#1976 step 4d) — CHARACTERIZATION for the orchestrator
 * tables + bypass closure slice, written against the UNMODIFIED
 * implementation (the four ensureTables-owned tables, the
 * recordMessage / configureContext bypasses, the reportDispatch
 * confirmations, the preset routes + resolution, the autopilot
 * state/verdict surfaces, and the canonical-report write seam
 * with its usage-metering companion). Every pin here must pass
 * before the cutover and keep passing after it: the slice moves
 * statements behind ports; it changes no behaviour.
 *
 * The class-level pins drive the real OrchestratorAgent under
 * the actor-cutover mock idiom (agents / Think / ai-chat stubbed
 * at the framework boundary) over a node:sqlite-backed storage
 * double with real SQL semantics. The module-level pins wire
 * each extracted module's context to that same class instance's
 * ensureTables — exactly how the class composes them in
 * production.
 */
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it, vi } from "vitest";

vi.mock("agents", () => {
  return {
    Agent: class MockAgent {
      ctx: any;
      env: any;
      constructor(ctx: any, env: any) {
        this.ctx = ctx;
        this.env = env;
      }
      async schedule(_when: unknown, _callback: string, _payload?: unknown, _options?: unknown) {
        return { id: "mock-schedule" };
      }
      async scheduleEvery(_intervalSeconds: number, _callback: string, _payload?: unknown) {
        return { id: "mock-schedule" };
      }
    },
  };
});
vi.mock("@cloudflare/think", () => {
  return {
    Think: class StubThink {
      ctx: any;
      env: any;
      lifecycle: any;
      constructor(ctx: any, env: any) {
        this.ctx = ctx;
        this.env = env;
        this.lifecycle = { start: async () => {} };
      }
      async schedule(_when: unknown, _callback: string, _payload?: unknown, _options?: unknown) {
        return { id: "mock-schedule" };
      }
      async scheduleEvery(_intervalSeconds: number, _callback: string, _payload?: unknown) {
        return { id: "mock-schedule" };
      }
      async listSchedules() {
        return [];
      }
      async cancelSchedule(_id: string) {
        return true;
      }
      async clearMessages() {}
    },
  };
});
vi.mock("@cloudflare/ai-chat", () => {
  return {
    AIChatAgent: class MockAIChatAgent {
      ctx: any;
      env: any;
      messages: any[];
      constructor(ctx: any, env: any) {
        this.ctx = ctx;
        this.env = env;
        this.messages = [];
      }
    },
  };
});

import { OrchestratorAgent } from "../src/agents/orchestrator";
import {
  evaluateAndRecordAutopilotVerdict,
  getAutopilotState,
  readAutopilotStateRaw,
  writeAutopilotState,
  type AutopilotDeps,
} from "../src/agents/orchestrator/autopilot";
import { createReportConfirmation, decideReportConfirmation, getReportConfirmation, type ReportDispatchDeps } from "@supra/pub/research";
import {
  getReportDispatchHitlD1,
  setReportDispatchHitlD1,
} from "../src/supra/supraset/core/settings/hitl";
import type { AsyncSettingsPort } from "../src/supra/supraset/core/settings/settingsPort";
import { assembleGrounding, type ChatTurnHelpersDeps } from "../src/agents/orchestrator/chatTurnHelpers";
import { handleAutopilotRoutes, type AutopilotRouteDeps } from "../src/server/routes/handlers/autopilot";
import { handleReportsRoutes } from "../src/server/routes/handlers/reports";
import { createScreenerService, ScreenerServiceError } from "../src/supra/suprares/core/screenerService";
import type { ScreenerPresetRow } from "../src/data/orchestratorTablePorts";
import { resolvePresetFilter } from "../src/services/screenerPresetResolution";
import {
  deleteCanonicalReport,
  ensureScheduledReportsTable,
  getCanonicalReport,
  getScheduledReportById,
  listScheduledReports,
  listUsageEvents,
  listUsageEventsByTenant,
  recordUsageEvent,
  searchScheduledReports,
  storeReportAtGeneration,
  storeReportAtGenerationWithR2,
} from "../src/services/scheduledReports";
import { runCanonicalIndexBackfillPage } from "../src/services/reportSemanticIndex";
import { DoSqliteCanonicalReportStore } from "../src/data/doSqliteCanonicalReportStoreAdapter";
import { DoSqliteUsageEventStore } from "../src/data/doSqliteUsageEventAdapter";
import { MockD1Database } from "./mock-d1";
import { createD1MessageDb, listMessagesBySessionD1 } from "../src/data/d1MessageAdapter";

/** SqlStorage-shaped executor over node:sqlite (real semantics).
 *  Write results carry rowsWritten, mirroring the DO cursor. */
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

const SESSION = "step4d-session";

function makeAgent(env: Record<string, unknown> = { AI: {}, SESSION_SECRET: "step4d-test-secret" }) {
  // #7977: transcript/message log compose fail-closed from
  // env.AGENT_DB (D1 mas_messages) — bind a fresh mock per agent
  // unless the caller supplied one.
  const d1Mock = (env.AGENT_DB as MockD1Database | undefined) ?? new MockD1Database();
  env.AGENT_DB = d1Mock;
  const sql = new SqliteTestStorage();
  const kv = new Map<string, unknown>();
  const ctx = {
    id: { toString: () => SESSION },
    storage: {
      sql,
      get: async (key: string) => kv.get(key),
      put: async (key: string, value: unknown) => {
        kv.set(key, value);
      },
      delete: async (key: string) => {
        kv.delete(key);
      },
    },
  };
  const agent = new OrchestratorAgent(ctx as never, env as never) as any;
  return { agent, sql, d1Mock };
}

function tableNames(sql: SqliteTestStorage): string[] {
  return Array.from(
    sql.exec("SELECT name FROM sqlite_master WHERE type = 'table'")
  ).map((r: any) => String(r.name));
}

// ---------------------------------------------------------------------
// Class level: ensureTables DDL, recordMessage, configureContext,
// seed/purge — the orchestrator's own writes, pinned as found.
// ---------------------------------------------------------------------

describe("characterization 4d [class]: ensureTables + own writes", () => {
  it("ensureTables creates the four orchestrator-owned tables (and mas_settings), idempotently", () => {
    const { agent, sql } = makeAgent();
    agent.ensureTables();
    agent.ensureTables();
    const names = tableNames(sql);
    for (const t of ["mas_autopilot", "mas_settings", "mas_report_confirmations", "mas_screener_presets", "mas_policy_verdicts"]) {
      expect(names, t).toContain(t);
    }
    const verdictCols = Array.from(sql.exec("PRAGMA table_info(mas_policy_verdicts)")).map((c: any) => String(c.name));
    expect(verdictCols).toContain("signature");
    const idx = Array.from(sql.exec("SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'idx_mas_policy_verdicts_created'"));
    expect(idx).toHaveLength(1);
  });

  it("the confirmations probed migration adds report_id to a pre-#308 table", () => {
    const { agent, sql } = makeAgent();
    sql.exec(`CREATE TABLE mas_report_confirmations (
      id TEXT PRIMARY KEY, kind TEXT NOT NULL, payload_json TEXT NOT NULL,
      status TEXT NOT NULL, created_at TEXT NOT NULL, decided_at TEXT, decided_by TEXT
    )`);
    agent.ensureTables();
    const cols = Array.from(sql.exec("PRAGMA table_info(mas_report_confirmations)")).map((c: any) => String(c.name));
    expect(cols).toContain("report_id");
  });

  it("recordMessage writes one D1 mas_messages row, content truncated at 30000 chars (#7977)", async () => {
    const { agent, d1Mock } = makeAgent();
    agent.recordMessage("user", "x".repeat(30_010), "orchestrator");
    // Fire-and-forget D1 write: poll briefly for the row.
    const db = createD1MessageDb(d1Mock as never);
    let rows = await listMessagesBySessionD1(db, SESSION, 10);
    for (let i = 0; i < 50 && rows.length < 1; i++) {
      await new Promise((r) => setTimeout(r, 20));
      rows = await listMessagesBySessionD1(db, SESSION, 10);
    }
    expect(rows).toHaveLength(1);
    expect(rows[0].sessionId).toBe(SESSION);
    expect(rows[0].role).toBe("user");
    expect(rows[0].agent).toBe("orchestrator");
    expect(String(rows[0].content).length).toBe(30_000);
  });

  it("recordMessage never throws when the write fails (#7977 unbound D1)", () => {
    // Fail-closed composition (unbound AGENT_DB) is swallowed by
    // recordMessage's fire-and-forget contract, exactly as a
    // failed DO write was.
    const { agent } = makeAgent({ AI: {}, SESSION_SECRET: "step4d-test-secret", AGENT_DB: undefined });
    agent.env = { AI: {} };
    expect(() => agent.recordMessage("user", "hi", "orchestrator")).not.toThrow();
  });

  it("configureContext resolves the newest 8 memory facts, newest first; null when empty", async () => {
    const { agent, sql } = makeAgent();
    agent.ensureTables();
    const blocks = agent.configureContext();
    expect(blocks.map((b: any) => b.label)).toContain("session-memory");
    const resolve = blocks[0].resolve as () => Promise<string | null>;
    expect(await resolve()).toBeNull();
    for (let i = 0; i < 10; i++) {
      sql.exec(
        "INSERT INTO mas_memory (key, value, updated_at) VALUES (?, ?, ?)",
        `k${i}`,
        `v${i}`,
        `2026-10-29T10:00:${String(i).padStart(2, "0")}.000Z`
      );
    }
    const text = await resolve();
    const lines = String(text).split("\n");
    expect(lines).toHaveLength(8);
    expect(lines[0]).toBe(`- k9: "v9"`);
    expect(lines[7]).toBe(`- k2: "v2"`);
  });

  it("ensureTables seeds the four sponsor ads exactly once", () => {
    const { agent, sql } = makeAgent();
    agent.ensureTables();
    agent.ensureTables();
    const rows = Array.from(sql.exec("SELECT id FROM mas_ads ORDER BY id")) as any[];
    expect(rows.map((r) => r.id)).toEqual(["ad_ai_search", "ad_durable_objects", "ad_openaimp", "ad_workers_ai"]);
  });

  it("ensureTables purges the two fabricated seed transactions and keeps real rows", () => {
    const { agent, sql } = makeAgent();
    agent.ensureTables();
    const cols = Array.from(sql.exec("PRAGMA table_info(mas_transactions)")).map((c: any) => String(c.name));
    const insert = (id: string) => {
      const values = cols.map((c) => (c === "id" ? id : c.endsWith("_at") ? "2026-10-29T10:00:00.000Z" : ""));
      sql.exec(`INSERT INTO mas_transactions (${cols.join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`, ...values);
    };
    insert("pay_init_stripe");
    insert("pay_init_paypal");
    insert("pay_real_1");
    agent.ensureTables();
    const ids = Array.from(sql.exec("SELECT id FROM mas_transactions")).map((r: any) => String(r.id));
    expect(ids).toEqual(["pay_real_1"]);
  });
});

// ---------------------------------------------------------------------
// Module level: autopilot state + verdict ledger.
// ---------------------------------------------------------------------

function autopilotCtx(agent: any, sql: SqliteTestStorage, audit?: AutopilotDeps["audit"]): AutopilotDeps {
  return {
    env: { SESSION_SECRET: "step4d-test-secret" } as never,
    ensureTables: () => agent.ensureTables(),
    getOrm: () => {
      throw new Error("getOrm not used by these pins");
    },
    audit: audit ?? (() => {}),
  } as AutopilotDeps;
}

describe("characterization 4d [module]: autopilot state + verdicts", () => {
  it("state round-trips through write/get; raw is {} before any write", async () => {
    const { agent, sql } = makeAgent();
    const ctx = autopilotCtx(agent, sql);
    expect(await readAutopilotStateRaw(undefined, undefined, ctx, "autopilot_state_v1")).toEqual({});
    const next = await writeAutopilotState(undefined, undefined, ctx, "autopilot_state_v1", { running: true });
    expect(next.running).toBe(true);
    expect(next.killSwitch).toBe(false);
    const again = await writeAutopilotState(undefined, undefined, ctx, "autopilot_state_v1", { killSwitch: true, killSwitchReason: "test halt" });
    expect(again.running).toBe(true);
    expect(again.killSwitchReason).toBe("test halt");
    expect((await getAutopilotState(undefined, undefined, ctx, "autopilot_state_v1")).running).toBe(true);
  });

  it("ordersToday rolls to 0 when the stored date is not today", async () => {
    const { agent, sql } = makeAgent();
    const ctx = autopilotCtx(agent, sql);
    agent.ensureTables();
    sql.exec(
      "INSERT OR REPLACE INTO mas_autopilot (key, value, updated_at) VALUES (?, ?, ?)",
      "autopilot_state_v1",
      JSON.stringify({ running: true, ordersToday: 7, ordersDate: "2000-01-01" }),
      "2000-01-01T00:00:00.000Z"
    );
    const state = await getAutopilotState(undefined, undefined, ctx, "autopilot_state_v1");
    expect(state.ordersToday).toBe(0);
    expect(state.ordersDate).toBe(new Date().toISOString().slice(0, 10));
    expect(state.running).toBe(true);
  });

  it("evaluateAndRecord persists a signed verdict row and emits the ledger audit", async () => {
    const { agent, sql } = makeAgent();
    const audits: Array<{ type: string; payload: Record<string, unknown> }> = [];
    const ctx = autopilotCtx(agent, sql, (type, _agent, payload) => audits.push({ type, payload }));
    const { verdict, attestation } = await evaluateAndRecordAutopilotVerdict(undefined, undefined, ctx, "autopilot_state_v1", {
      userLogin: "alice",
      requestedEnv: undefined,
      sessionId: SESSION,
      intent: { symbol: "AAPL", action: "BUY", quantity: 5, orderType: "MARKET", estimatedPrice: 100, estimatedTotal: 500 },
      dryRun: true,
    });
    expect(attestation.signature).toBeTruthy();
    const rows = Array.from(sql.exec("SELECT * FROM mas_policy_verdicts")) as any[];
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe(verdict.verdictId);
    expect(rows[0].symbol).toBe("AAPL");
    expect(rows[0].dry_run).toBe(1);
    expect(rows[0].passed).toBe(verdict.passed ? 1 : 0);
    expect(rows[0].signature).toBe(attestation.signature);
    expect(audits.map((a) => a.type)).toContain("autopilot.policy_verdict");
  });

  it("GET /autopilot serves state + the newest verdicts in the route projection", async () => {
    const { agent, sql } = makeAgent();
    const ctx = autopilotCtx(agent, sql);
    await evaluateAndRecordAutopilotVerdict(undefined, undefined, ctx, "autopilot_state_v1", {
      userLogin: "alice",
      requestedEnv: undefined,
      sessionId: SESSION,
      intent: { symbol: "MSFT", action: "BUY", quantity: 1, orderType: "MARKET", estimatedPrice: 10, estimatedTotal: 10 },
      dryRun: true,
    });
    const routeCtx: AutopilotRouteDeps = {
      ensureTables: () => agent.ensureTables(),
      audit: () => {},
      getAutopilotState: () => getAutopilotState(undefined, undefined, ctx, "autopilot_state_v1") as never,
      writeAutopilotState: (patch) => writeAutopilotState(undefined, undefined, ctx, "autopilot_state_v1", patch) as never,
      evaluateAndRecordAutopilotVerdict: (params) => evaluateAndRecordAutopilotVerdict(undefined, undefined, ctx, "autopilot_state_v1", params),
    };
    const res = await handleAutopilotRoutes(undefined, undefined, routeCtx, new Request("http://x/autopilot", { method: "GET" }), new URL("http://x/autopilot"), "/autopilot", SESSION);
    expect(res?.status).toBe(200);
    const body = (await res!.json()) as any;
    expect(body.engine).toBe("riskPolicyEngine");
    expect(body.recentVerdicts).toHaveLength(1);
    expect(body.recentVerdicts[0].symbol).toBe("MSFT");
    expect(body.recentVerdicts[0]).not.toHaveProperty("limits_json");
  });
});

// ---------------------------------------------------------------------
// Module level: reportDispatch confirmations (+ the G-7 settings
// pair, pinned as found — it does NOT move in this slice).
// ---------------------------------------------------------------------

function dispatchCtx(agent: any): ReportDispatchDeps {
  return {
    env: {} as never,
    ensureTables: () => agent.ensureTables(),
    getOrm: () => {
      throw new Error("getOrm not used by these pins");
    },
    sendReportEmail: async () => true,
    sendReportWebhook: async () => ({ success: true }),
  } as ReportDispatchDeps;
}

describe("characterization 4d [module]: report confirmations + settings pair", () => {
  it("create/get/decide round-trips a confirmation with its report link", async () => {
    const { agent } = makeAgent();
    const ctx = dispatchCtx(agent);
    // #7146: createReportConfirmation is async (D1-first creation).
    const id = await createReportConfirmation(undefined, undefined, ctx, 24 * 60 * 60 * 1000, "email", JSON.stringify({ recipient: "a@b.c" }), "rep_1");
    expect(id).toMatch(/^rc_/);
    const row = getReportConfirmation(undefined, undefined, ctx, id);
    expect(row.status).toBe("pending");
    expect(row.kind).toBe("email");
    expect(row.report_id).toBe("rep_1");
    decideReportConfirmation(undefined, undefined, ctx, id, "approved", "alice");
    const decided = getReportConfirmation(undefined, undefined, ctx, id);
    expect(decided.status).toBe("approved");
    expect(decided.decided_by).toBe("alice");
    expect(decided.decided_at).toBeTruthy();
    expect(getReportConfirmation(undefined, undefined, ctx, "rc_missing")).toBeNull();
  });

  it("create sweeps pending confirmations older than the TTL, keeps fresh ones", async () => {
    const { agent, sql } = makeAgent();
    const ctx = dispatchCtx(agent);
    agent.ensureTables();
    sql.exec(
      "INSERT INTO mas_report_confirmations (id, kind, payload_json, status, created_at, report_id) VALUES (?, ?, ?, ?, ?, ?)",
      "rc_old",
      "email",
      "{}",
      "pending",
      new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString(),
      null
    );
    const fresh = await createReportConfirmation(undefined, undefined, ctx, 24 * 60 * 60 * 1000, "webhook", "{}", null);
    expect(getReportConfirmation(undefined, undefined, ctx, "rc_old")).toBeNull();
    expect(getReportConfirmation(undefined, undefined, ctx, fresh)).not.toBeNull();
  });

  it("HITL defaults ON over SupraSet D1 (only explicit 0 opts out, #7577)", async () => {
    const rows = new Map<string, string>();
    const port: AsyncSettingsPort = {
      get: async (key) => rows.get(key) ?? null,
      set: async (key, value) => { rows.set(key, value); },
      has: async (key) => rows.has(key),
      delete: async (key) => rows.delete(key),
    };
    expect(await getReportDispatchHitlD1(port)).toBe(true);
    await setReportDispatchHitlD1(port, false);
    expect(await getReportDispatchHitlD1(port)).toBe(false);
    await setReportDispatchHitlD1(port, true);
    expect(await getReportDispatchHitlD1(port)).toBe(true);
  });

  it("GET /trading/reports/pending lists live confirmations and expires stale ones with an audit", async () => {
    const { agent, sql } = makeAgent();
    const ctx = dispatchCtx(agent);
    // The live row is created FIRST (creation itself sweeps expired
    // pendings); the stale row is inserted afterwards so the ROUTE's
    // expiry path — not the create sweep — is what this pin drives.
    const live = await createReportConfirmation(undefined, undefined, ctx, 24 * 60 * 60 * 1000, "email", JSON.stringify({ recipient: "a@b.c", fileName: "r.xlsx" }), null);
    sql.exec(
      "INSERT INTO mas_report_confirmations (id, kind, payload_json, status, created_at, report_id) VALUES (?, ?, ?, ?, ?, ?)",
      "rc_stale",
      "email",
      JSON.stringify({ recipient: "a@b.c", fileName: "r.xlsx" }),
      "pending",
      new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString(),
      null
    );
    const audits: string[] = [];
    const res = await handleReportsRoutes(undefined, undefined, {
        ensureTables: () => agent.ensureTables(),
        reportConfirmationTtlMs: () => 24 * 60 * 60 * 1000,
        decideReportConfirmation: (id: string, status: "approved" | "rejected" | "expired", by: string | null) =>
          decideReportConfirmation(undefined, undefined, ctx, id, status, by),
        audit: (type: string) => audits.push(type),
      } as never, new Request("http://x/trading/reports/pending", { method: "GET" }), new URL("http://x/trading/reports/pending"), "/trading/reports/pending", SESSION);
    expect(res?.status).toBe(200);
    const body = (await res!.json()) as any;
    expect(body.pending.map((p: any) => p.confirmationId)).toEqual([live]);
    expect(getReportConfirmation(undefined, undefined, ctx, "rc_stale")?.status).toBe("expired");
    expect(audits).toContain("research_report.confirmation_expired");
  });

  it("GET /trading/reports/confirmations joins a run through its canonical report row", async () => {
    const { agent, sql } = makeAgent();
    const ctx = dispatchCtx(agent);
    // #6101 step 8: seeded through the D1 seam now. NOTE — the
    // route's join still serves through the DO read port in src
    // (findIdByRunId over mas_reports), so it sees no row until
    // that join is migrated to D1; flagged to the parent, left failing.
    const mock = new MockD1Database();
    const env = { AGENT_DB: mock as unknown as never };
    const stored = await storeReportAtGeneration(
      {
        runId: "screener:2026-10-29T10:00:00.000Z",
        generationId: "screener:2026-10-29T10:00:00.000Z",
        userLogin: "alice",
        title: "Screen",
        source: "screener",
        summary: "s",
        body: {},
      },
      env,
    );
    expect(stored).not.toBeNull();
    const cid = await createReportConfirmation(undefined, undefined, ctx, 24 * 60 * 60 * 1000, "screener", JSON.stringify({ delivery: { channel: "email" } }), stored!.reportId);
    const res = await handleReportsRoutes(undefined, undefined, {
        ensureTables: () => agent.ensureTables(),
        env,
        reportConfirmationTtlMs: () => 24 * 60 * 60 * 1000,
        decideReportConfirmation: (id: string, status: "approved" | "rejected" | "expired", by: string | null) =>
          decideReportConfirmation(undefined, undefined, ctx, id, status, by),
        audit: () => {},
      } as never, new Request("http://x/trading/reports/confirmations?runId=screener:2026-10-29T10:00:00.000Z", { method: "GET" }), new URL("http://x/trading/reports/confirmations?runId=screener:2026-10-29T10:00:00.000Z"), "/trading/reports/confirmations", SESSION);
    const body = (await res!.json()) as any;
    expect(body.confirmations.map((c: any) => c.confirmationId)).toEqual([cid]);
    const empty = await handleReportsRoutes(undefined, undefined, {
        ensureTables: () => agent.ensureTables(),
        env,
        reportConfirmationTtlMs: () => 24 * 60 * 60 * 1000,
        decideReportConfirmation: (id: string, status: "approved" | "rejected" | "expired", by: string | null) =>
          decideReportConfirmation(undefined, undefined, ctx, id, status, by),
        audit: () => {},
      } as never, new Request("http://x/trading/reports/confirmations?runId=nope", { method: "GET" }), new URL("http://x/trading/reports/confirmations?runId=nope"), "/trading/reports/confirmations", SESSION);
    expect(((await empty!.json()) as any).confirmations).toEqual([]);
  });
});

// ---------------------------------------------------------------------
// Module level: screener presets — routes + run-time resolution.
// ---------------------------------------------------------------------

describe("characterization 4d [module]: screener presets", () => {
  // #7838: presets serve through the SupraRes service, D1 only;
  // the store seam stands in for the D1 adapter here.
  function presetService() {
    const rows: ScreenerPresetRow[] = [];
    return createScreenerService({} as never, {
      audit: () => {},
      presetStore: {
        list: async (userLogin) => rows.filter((r) => r.user_login === userLogin),
        insert: async (row) => { rows.push(row); },
        delete: async (id, userLogin) => {
          const at = rows.findIndex((r) => r.id === id && r.user_login === userLogin);
          if (at < 0) return false;
          rows.splice(at, 1);
          return true;
        },
      },
    });
  }

  it("create/list/delete round-trips, scoped per user with no existence oracle", async () => {
    const service = presetService();
    const created = await service.presetsCreate(
      { name: "RSI bounce", assetClass: "stocks", criteria: { minRsi: 30, maxRsi: 70, minVolume: 100000 } },
      "alice",
    );
    const id = created.preset.id;
    const aliceList = await service.presetsList({}, "alice");
    expect(aliceList.presets).toHaveLength(1);
    expect(aliceList.presets[0].criteria).toEqual({ minRsi: 30, maxRsi: 70, minVolume: 100000 });
    expect((await service.presetsList({}, "bob")).presets).toEqual([]);
    const bobDelete = await service.presetsDelete({ id }, "bob").catch((e: unknown) => e);
    expect(bobDelete).toBeInstanceOf(ScreenerServiceError);
    expect((bobDelete as ScreenerServiceError).status).toBe(404);
    expect(await service.presetsDelete({ id }, "alice")).toEqual({ deleted: true });
    expect((await service.presetsList({}, "alice")).presets).toEqual([]);
  });

  it("invalid criteria are rejected with 400 and nothing is stored", async () => {
    const service = presetService();
    const err = await service
      .presetsCreate({ name: "bad", assetClass: "stocks", criteria: { nope: 1 } }, "alice")
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ScreenerServiceError);
    expect((err as ScreenerServiceError).status).toBe(400);
    expect((await service.presetsList({}, "alice")).presets).toEqual([]);
  });

  it("resolvePresetFilter resolves own presets and hides other users' rows", async () => {
    const { agent, sql } = makeAgent();
    agent.ensureTables();
    const { createOrchestratorTablePorts } = await import(
      "../src/data/createOrchestratorTablePorts"
    );
    const now = new Date().toISOString();
    createOrchestratorTablePorts(sql as never).presets.insertPreset({
      id: "preset-calls",
      user_login: "alice",
      name: "Calls",
      asset_class: "options",
      criteria_json: JSON.stringify({ contractType: "CALL", minDte: 7, maxDte: 45 }),
      created_at: now,
      updated_at: now,
    });
    const own = resolvePresetFilter(sql as never, "alice", "preset-calls");
    expect(own.ok).toBe(true);
    if (own.ok) {
      expect(own.assetClass).toBe("options");
      expect(own.criteria).toEqual({ contractType: "CALL", minDte: 7, maxDte: 45 });
    }
    const other = resolvePresetFilter(sql as never, "bob", "preset-calls");
    expect(other).toEqual({ ok: false, error: "Preset not found." });
    const missing = resolvePresetFilter(sql as never, "alice", "nope");
    expect(missing).toEqual({ ok: false, error: "Preset not found." });
  });
});

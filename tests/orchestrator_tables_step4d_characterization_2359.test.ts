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

import { OrchestratorWorkerHost as OrchestratorAgent } from "../src/supra/supravia/adapters/orchestratorWorkerHost";
import {
  evaluateAndRecordAutopilotVerdict,
  getAutopilotState,
  readAutopilotStateRaw,
  writeAutopilotState,
  type AutopilotDeps,
} from "../src/services/autopilotPolicy";
import {
  createReportConfirmation,
  decideReportConfirmation,
  getReportConfirmation,
  type ReportDispatchDeps,
} from "@supra/pub/research";
import {
  getReportDispatchHitlD1,
  setReportDispatchHitlD1,
} from "../src/supra/supraset/core/settings/hitl";
import type { AsyncSettingsPort } from "../src/supra/supraset/core/settings/settingsPort";
import {
  assembleGrounding,
  type ChatTurnHelpersDeps,
} from "../src/supra/supravia/core/chatTurnHelpers";
import {
  handleAutopilotRoutes,
  type AutopilotRouteDeps,
} from "../src/server/routes/handlers/autopilot";
import { handleReportsRoutes } from "../src/server/routes/handlers/reports";
import {
  createScreenerService,
  ScreenerServiceError,
} from "../src/supra/suprares/core/screenerService";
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
import { runCanonicalIndexBackfillPage } from "@supra/doc/storage";
import { MockD1Database } from "./mock-d1";
import { createD1MessageDb, listMessagesBySessionD1   } from "@supra/que/data/adapters/d1MessageAdapter";
import { createReportConfirmationAdapter } from "../src/data/createReportConfirmationPorts";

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

function makeAgent(
  env: Record<string, unknown> = { AI: {}, SESSION_SECRET: "step4d-test-secret" },
) {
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
  return Array.from(sql.exec("SELECT name FROM sqlite_master WHERE type = 'table'")).map((r: any) =>
    String(r.name),
  );
}

// ---------------------------------------------------------------------
// Class level: ensureTables DDL, recordMessage, configureContext,
// seed/purge — the orchestrator's own writes, pinned as found.
// ---------------------------------------------------------------------

describe("characterization 4d [class]: ensureTables + own writes", () => {
  it("ensureTables creates no migrated-family DO tables (#7893 D1 only)", () => {
    const { agent, sql } = makeAgent();
    agent.ensureTables();
    agent.ensureTables();
    const names = tableNames(sql);
    // #7530: mas_settings is D1 pre-deploy; ensureTables creates
    // no DO settings table either.
    for (const t of [
      "mas_settings",
      "mas_autopilot",
      "mas_report_confirmations",
      "mas_screener_presets",
      "mas_policy_verdicts",
      "mas_ads",
      "mas_referrals",
    ]) {
      expect(names, t).not.toContain(t);
    }
  });

  it("ensureTables does not resurrect the DO confirmations table (#7893)", () => {
    const { agent, sql } = makeAgent();
    agent.ensureTables();
    expect(tableNames(sql)).not.toContain("mas_report_confirmations");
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
    const { agent } = makeAgent({
      AI: {},
      SESSION_SECRET: "step4d-test-secret",
      AGENT_DB: undefined,
    });
    agent.env = { AI: {} };
    expect(() => agent.recordMessage("user", "hi", "orchestrator")).not.toThrow();
  });

  it("configureContext resolves the newest 8 memory facts, newest first; null when empty", async () => {
    const { agent, d1Mock } = makeAgent();
    agent.ensureTables();
    const blocks = agent.configureContext();
    expect(blocks.map((b: any) => b.label)).toContain("session-memory");
    const resolve = blocks[0].resolve as () => Promise<string | null>;
    expect(await resolve()).toBeNull();
    for (let i = 0; i < 10; i++) {
      d1Mock.sqlite
        .prepare("INSERT INTO mas_memory (key, value, updated_at) VALUES (?, ?, ?)")
        .run(`k${i}`, `v${i}`, `2026-10-29T10:00:${String(i).padStart(2, "0")}.000Z`);
    }
    const text = await resolve();
    const lines = String(text).split("\n");
    expect(lines).toHaveLength(8);
    expect(lines[0]).toBe(`- k9: "v9"`);
    expect(lines[7]).toBe(`- k2: "v2"`);
  });

  it("ensureTables seeds no DO sponsor ads (#7893; D1 marketplace seeds)", () => {
    const { agent, sql } = makeAgent();
    agent.ensureTables();
    agent.ensureTables();
    expect(tableNames(sql)).not.toContain("mas_ads");
  });

  it("ensureTables purges the two fabricated seed transactions from D1 and keeps real rows", async () => {
    const { agent, d1Mock } = makeAgent();
    const cols = (
      d1Mock.sqlite.prepare("PRAGMA table_info(mas_transactions)").all() as Array<{ name: string }>
    ).map((c) => String(c.name));
    const insert = (id: string) => {
      const values = cols.map((c) =>
        c === "id" ? id : c === "amount" ? 0 : c.endsWith("_at") ? "2026-10-29T10:00:00.000Z" : "",
      );
      d1Mock.sqlite
        .prepare(
          `INSERT INTO mas_transactions (${cols.join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`,
        )
        .run(...(values as never[]));
    };
    insert("pay_init_stripe");
    insert("pay_init_paypal");
    insert("pay_real_1");
    agent.ensureTables();
    // The D1 purge is fire-and-forget; poll briefly.
    const readIds = () =>
      (d1Mock.sqlite.prepare("SELECT id FROM mas_transactions").all() as Array<{ id: string }>).map(
        (r) => String(r.id),
      );
    let ids = readIds();
    for (let i = 0; i < 50 && ids.length > 1; i++) {
      await new Promise((r) => setTimeout(r, 20));
      ids = readIds();
    }
    expect(ids).toEqual(["pay_real_1"]);
  });
});

// ---------------------------------------------------------------------
// Module level: autopilot state + verdict ledger.
// ---------------------------------------------------------------------

function autopilotCtx(
  agent: any,
  sql: SqliteTestStorage,
  audit?: AutopilotDeps["audit"],
): AutopilotDeps {
  const mock = (agent as any).__d1 ?? ((agent as any).__d1 = new MockD1Database());
  return {
    // #7979: env+audit only — no DO handle crosses to the service.
    env: { SESSION_SECRET: "step4d-test-secret", AGENT_DB: mock } as never,
    audit: audit ?? (() => {}),
  } as AutopilotDeps;
}

describe("characterization 4d [module]: autopilot state + verdicts", () => {
  it("state round-trips through write/get; raw is {} before any write", async () => {
    const { agent, sql } = makeAgent();
    const ctx = autopilotCtx(agent, sql);
    expect(await readAutopilotStateRaw(undefined, undefined, ctx, "autopilot_state_v1")).toEqual(
      {},
    );
    const next = await writeAutopilotState(undefined, undefined, ctx, "autopilot_state_v1", {
      running: true,
    });
    expect(next.running).toBe(true);
    expect(next.killSwitch).toBe(false);
    const again = await writeAutopilotState(undefined, undefined, ctx, "autopilot_state_v1", {
      killSwitch: true,
      killSwitchReason: "test halt",
    });
    expect(again.running).toBe(true);
    expect(again.killSwitchReason).toBe("test halt");
    expect((await getAutopilotState(undefined, undefined, ctx, "autopilot_state_v1")).running).toBe(
      true,
    );
  });

  it("ordersToday rolls to 0 when the stored date is not today", async () => {
    const { agent, sql } = makeAgent();
    const ctx = autopilotCtx(agent, sql);
    await writeAutopilotState(undefined, undefined, ctx, "autopilot_state_v1", {
      running: true,
      ordersToday: 7,
      ordersDate: "2000-01-01",
    });
    const state = await getAutopilotState(undefined, undefined, ctx, "autopilot_state_v1");
    expect(state.ordersToday).toBe(0);
    expect(state.ordersDate).toBe(new Date().toISOString().slice(0, 10));
    expect(state.running).toBe(true);
  });

  it("evaluateAndRecord persists a signed verdict row and emits the ledger audit", async () => {
    const { agent, sql } = makeAgent();
    const audits: Array<{ type: string; payload: Record<string, unknown> }> = [];
    const ctx = autopilotCtx(agent, sql, (type, _agent, payload) => audits.push({ type, payload }));
    const { verdict, attestation } = await evaluateAndRecordAutopilotVerdict(
      undefined,
      undefined,
      ctx,
      "autopilot_state_v1",
      {
        userLogin: "alice",
        requestedEnv: undefined,
        sessionId: SESSION,
        intent: {
          symbol: "AAPL",
          action: "BUY",
          quantity: 5,
          orderType: "MARKET",
          estimatedPrice: 100,
          estimatedTotal: 500,
        },
        dryRun: true,
      },
    );
    expect(attestation.signature).toBeTruthy();
    const rows = (agent as any).__d1.sqlite
      .prepare("SELECT * FROM mas_policy_verdicts")
      .all() as any[];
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
      intent: {
        symbol: "MSFT",
        action: "BUY",
        quantity: 1,
        orderType: "MARKET",
        estimatedPrice: 10,
        estimatedTotal: 10,
      },
      dryRun: true,
    });
    const routeCtx: AutopilotRouteDeps = {
      env: (ctx as any).env,
      audit: () => {},
      getAutopilotState: () =>
        getAutopilotState(undefined, undefined, ctx, "autopilot_state_v1") as never,
      writeAutopilotState: (patch) =>
        writeAutopilotState(undefined, undefined, ctx, "autopilot_state_v1", patch) as never,
      evaluateAndRecordAutopilotVerdict: (params) =>
        evaluateAndRecordAutopilotVerdict(undefined, undefined, ctx, "autopilot_state_v1", params),
    };
    const res = await handleAutopilotRoutes(
      undefined,
      undefined,
      routeCtx,
      new Request("http://x/autopilot", { method: "GET" }),
      new URL("http://x/autopilot"),
      "/autopilot",
      SESSION,
    );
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
  const mock = (agent as any).__d1 ?? ((agent as any).__d1 = new MockD1Database());
  const env = { AGENT_DB: mock } as never;
  return {
    env,
    reportConfirmationStore: createReportConfirmationAdapter(env),
    __mock: mock,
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
    const id = await createReportConfirmation(
      undefined,
      undefined,
      ctx,
      24 * 60 * 60 * 1000,
      "email",
      JSON.stringify({ recipient: "a@b.c" }),
      "rep_1",
    );
    expect(id).toMatch(/^rc_/);
    const row = await getReportConfirmation(undefined, undefined, ctx, id);
    expect(row.status).toBe("pending");
    expect(row.kind).toBe("email");
    expect(row.report_id).toBe("rep_1");
    await decideReportConfirmation(undefined, undefined, ctx, id, "approved", "alice");
    const decided = await getReportConfirmation(undefined, undefined, ctx, id);
    expect(decided.status).toBe("approved");
    expect(decided.decided_by).toBe("alice");
    expect(decided.decided_at).toBeTruthy();
    expect(await getReportConfirmation(undefined, undefined, ctx, "rc_missing")).toBeNull();
  });

  it("create sweeps pending confirmations older than the TTL, keeps fresh ones", async () => {
    const { agent } = makeAgent();
    const ctx = dispatchCtx(agent);
    await ctx.reportConfirmationStore!.insertConfirmation({
      id: "rc_old",
      kind: "email",
      payloadJson: "{}",
      status: "pending",
      createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString(),
      reportId: null,
    });
    const fresh = await createReportConfirmation(
      undefined,
      undefined,
      ctx,
      24 * 60 * 60 * 1000,
      "webhook",
      "{}",
      null,
    );
    expect(await getReportConfirmation(undefined, undefined, ctx, "rc_old")).toBeNull();
    expect(await getReportConfirmation(undefined, undefined, ctx, fresh)).not.toBeNull();
  });

  it("HITL defaults ON over SupraSet D1 (only explicit 0 opts out, #7577)", async () => {
    const rows = new Map<string, string>();
    const port: AsyncSettingsPort = {
      get: async (key) => rows.get(key) ?? null,
      set: async (key, value) => {
        rows.set(key, value);
      },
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
    const { agent } = makeAgent();
    const ctx = dispatchCtx(agent);
    // The live row is created FIRST (creation itself sweeps expired
    // pendings); the stale row is inserted afterwards so the ROUTE's
    // expiry path — not the create sweep — is what this pin drives.
    const live = await createReportConfirmation(
      undefined,
      undefined,
      ctx,
      24 * 60 * 60 * 1000,
      "email",
      JSON.stringify({ recipient: "a@b.c", fileName: "r.xlsx" }),
      null,
    );
    await ctx.reportConfirmationStore!.insertConfirmation({
      id: "rc_stale",
      kind: "email",
      payloadJson: JSON.stringify({ recipient: "a@b.c", fileName: "r.xlsx" }),
      status: "pending",
      createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString(),
      reportId: null,
    });
    const audits: string[] = [];
    const res = await handleReportsRoutes(
      undefined,
      undefined,
      {
        reportConfirmationStore: ctx.reportConfirmationStore,
        reportConfirmationTtlMs: () => 24 * 60 * 60 * 1000,
        audit: (type: string) => audits.push(type),
      } as never,
      new Request("http://x/trading/reports/pending", { method: "GET" }),
      new URL("http://x/trading/reports/pending"),
      "/trading/reports/pending",
      SESSION,
    );
    expect(res?.status).toBe(200);
    const body = (await res!.json()) as any;
    expect(body.pending.map((p: any) => p.confirmationId)).toEqual([live]);
    expect((await getReportConfirmation(undefined, undefined, ctx, "rc_stale"))?.status).toBe(
      "expired",
    );
    expect(audits).toContain("research_report.confirmation_expired");
  });

  it("GET /trading/reports/confirmations joins a run through its canonical report row", async () => {
    const { agent, sql } = makeAgent();
    const ctx = dispatchCtx(agent);
    // #6101 step 8: seeded through the D1 seam now. NOTE — the
    // route's join still serves through the DO read port in src
    // (findIdByRunId over mas_reports), so it sees no row until
    // that join is migrated to D1; flagged to the parent, left failing.
    const env = (ctx as any).env;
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
    const cid = await createReportConfirmation(
      undefined,
      undefined,
      ctx,
      24 * 60 * 60 * 1000,
      "screener",
      JSON.stringify({ delivery: { channel: "email" } }),
      stored!.reportId,
    );
    const res = await handleReportsRoutes(
      undefined,
      undefined,
      {
        env,
        reportConfirmationStore: ctx.reportConfirmationStore,
        reportConfirmationTtlMs: () => 24 * 60 * 60 * 1000,
        audit: () => {},
      } as never,
      new Request(
        "http://x/trading/reports/confirmations?runId=screener:2026-10-29T10:00:00.000Z",
        { method: "GET" },
      ),
      new URL("http://x/trading/reports/confirmations?runId=screener:2026-10-29T10:00:00.000Z"),
      "/trading/reports/confirmations",
      SESSION,
    );
    const body = (await res!.json()) as any;
    expect(body.confirmations.map((c: any) => c.confirmationId)).toEqual([cid]);
    const empty = await handleReportsRoutes(
      undefined,
      undefined,
      {
        env,
        reportConfirmationStore: ctx.reportConfirmationStore,
        reportConfirmationTtlMs: () => 24 * 60 * 60 * 1000,
        audit: () => {},
      } as never,
      new Request("http://x/trading/reports/confirmations?runId=nope", { method: "GET" }),
      new URL("http://x/trading/reports/confirmations?runId=nope"),
      "/trading/reports/confirmations",
      SESSION,
    );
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
        insert: async (row) => {
          rows.push(row);
        },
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
      {
        name: "RSI bounce",
        assetClass: "stocks",
        criteria: { minRsi: 30, maxRsi: 70, minVolume: 100000 },
      },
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
    // #7893: presets resolve from D1 only.
    const d1 = new MockD1Database();
    const now = new Date().toISOString();
    d1.sqlite
      .prepare(
        "INSERT INTO mas_screener_presets (id, user_login, name, asset_class, criteria_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      )
      .run(
        "preset-calls",
        "alice",
        "Calls",
        "options",
        JSON.stringify({ contractType: "CALL", minDte: 7, maxDte: 45 }),
        now,
        now,
      );
    const own = await resolvePresetFilter({ AGENT_DB: d1 }, "alice", "preset-calls");
    expect(own.ok).toBe(true);
    if (own.ok) {
      expect(own.assetClass).toBe("options");
      expect(own.criteria).toEqual({ contractType: "CALL", minDte: 7, maxDte: 45 });
    }
    const other = await resolvePresetFilter({ AGENT_DB: d1 }, "bob", "preset-calls");
    expect(other).toEqual({ ok: false, error: "Preset not found." });
    const missing = await resolvePresetFilter({ AGENT_DB: d1 }, "alice", "nope");
    expect(missing).toEqual({ ok: false, error: "Preset not found." });
  });
});

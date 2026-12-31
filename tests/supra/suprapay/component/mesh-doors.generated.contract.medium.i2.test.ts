/**
 * Issue #2341 (Agent Mesh S5, programme #2225 G1 batch A): typed
 * outbound doors from the orchestrator chat turn to ScheduledAgent
 * and PaymentsAgent.
 *
 * Pins, at the binding seam (fake DO namespaces — the door itself is
 * never mocked away):
 * - dispatch reaches the right instance ("default" for both agents,
 *   the instance production callers use) with the acting identity
 *   intact — for the trigger door, which still fires through
 *   ScheduledAgent; the list/inspect door reads D1 now (slice 5 of
 *   #6935: `listScheduledGoalsViaGateway` serves the catalogue from the
 *   D1 goal service, seeded in a MockD1Database — no stub is
 *   resolved or called for a list);
 * - no acting identity (absent, blank, or the retired "default"
 *   literal) fails closed BEFORE any stub is resolved or called;
 * - the budget check is evaluated against the ledger's orchestrator
 *   spend bucket (AGENTIC_SPEND_AGENT_ID) and a guard denial
 *   propagates with its reason;
 * - a trigger returns ScheduledAgent's real tick outcome (a
 *   budget-denied tick surfaces as errors, never as success);
 * - the four turn commands are listed in PLATFORM_MCP_TOOLS and each
 *   declares exactly one scope (#1744);
 * - the turn adapter stamps the acting identity into the queued job
 *   payload server-side, and the async-job executor threads it back
 *   into the tool context — the full queue -> executor -> door path.
 */
import { describe, expect, it, vi } from "vitest";

// #8030 successor: payment tools are SupraPay one-definitions, not
// command classes; drive the core handler through the definition.
import { payOperationByServedName, SUPRAPAY_HANDLERS } from "@supra/pay";
const payOp = (name: string) => {
  const op = payOperationByServedName(name)!;
  return {
    name: op.mcpName,
    description: op.description,
    zodSchema: op.inputSchema,
    execute: (input: any, context: any) => SUPRAPAY_HANDLERS[name](input, context),
  };
};
import {
  checkPaymentBudgetViaGateway,
  getPaymentsOverviewViaGateway,
} from "../../../../src/supra/supraflo/core/pipelineGatewayOperations";
import {
  listScheduledGoalsViaGateway,
  triggerScheduledGoalViaGateway,
} from "../../../../src/supra/supratik/doors/scheduledGoalsDoor";
import { MeshDoorError } from "@supra/via/door-identity";
import {
  ListScheduledGoalsCommand,
  TriggerScheduledGoalCommand,
  registerMeshDoorCommands,
} from "../../../../src/mcps/openaimp/meshDoorCommands";
import {
  executePlatformMcpTool,
  getPlatformMcpTool,
  registerPlatformMcpTools,
} from "../../../../src/mcps/openaimp/commands";

import { MCP_TOOL_SCOPES } from "@supra/sec/authz/mcpPermissionPorts";
import { McpAgentToolAdapter } from "../../../../src/agents/mcpAdapter";
import {
  submitAsyncJob,
  executeAsyncJob,
  type AsyncJobsDeps,
} from "../../../../src/supra/supraflo/index";
import { AGENTIC_SPEND_AGENT_ID, type PaymentRecord } from "../../../../src/payments/ledger";
import { DatabaseORM } from "../../../../src/orm";
import { MockSqlStorage } from "../../../mock-sql";
import { asyncJobTestDb } from "../../../async-job-test-db";
import { MockD1Database } from "../../../mock-d1";
import { createD1UnifiedSchedulePorts } from "../../../../src/supra/supratik/adapters/createUnifiedSchedulePorts";
import { goalToRecord } from "../../../../src/services/unifiedScheduleManagement";
import type { ScheduledGoal, ScheduleTick } from "../../../../src/schedule";
import type { McpToolContext } from "../../../../src/patterns/interfaces";

// Composition root for this suite: mesh-door commands register
// into the platform estate here, as the production roots do.
registerMeshDoorCommands(registerPlatformMcpTools);

// ---------------------------------------------------------------------------
// Binding-seam fakes
// ---------------------------------------------------------------------------

const GOALS: ScheduledGoal[] = [
  {
    id: "opportunity-hunt",
    name: "Opportunity hunt",
    cron: "0 */6 * * *",
    operation: "search.opportunity_hunt",
    budgetCents: 1000,
    enabled: true,
  },
  {
    id: "daily-qa-sweep",
    name: "Daily QA sweep",
    cron: "0 6 * * *",
    operation: "qa.run_sweep",
    budgetCents: 500,
    enabled: true,
    lastRun: "2026-10-29T06:00:00.000Z",
  },
];

const OK_TICK: ScheduleTick = {
  timestamp: "2026-10-29T16:00:00.000Z",
  goalsEvaluated: 1,
  jobsCreated: 1,
  jobsSkipped: 0,
  errors: [],
};

const DENIED_TICK: ScheduleTick = {
  timestamp: "2026-10-29T16:00:00.000Z",
  goalsEvaluated: 1,
  jobsCreated: 0,
  jobsSkipped: 1,
  errors: ["opportunity-hunt: budget check rejected: daily cap exceeded"],
};

function makeScheduledStub(tick: ScheduleTick = OK_TICK) {
  return {
    calls: [] as Array<{ method: string; args: unknown[] }>,
    async listGoals(): Promise<ScheduledGoal[]> {
      this.calls.push({ method: "listGoals", args: [] });
      return GOALS.map((g) => ({ ...g }));
    },
    async triggerGoal(id: string): Promise<ScheduleTick> {
      this.calls.push({ method: "triggerGoal", args: [id] });
      return tick;
    },
  };
}

function makePaymentsStub(verdict: { allowed: boolean; reason?: string } = { allowed: true }) {
  const record: PaymentRecord = {
    id: "pay-1",
    agentId: AGENTIC_SPEND_AGENT_ID,
    operation: "search.query",
    amountCents: 250,
    timestamp: "2026-10-29T15:00:00.000Z",
    idempotencyKey: "key-1",
    status: "verified",
  };
  return {
    calls: [] as Array<{ method: string; args: unknown[] }>,
    async budgetCheck(req: { operation: string; amountCents: number; agentId: string }) {
      this.calls.push({ method: "budgetCheck", args: [req] });
      return verdict;
    },
    async todaySpent(): Promise<number> {
      this.calls.push({ method: "todaySpent", args: [] });
      return 4321;
    },
    async listPayments(limit = 50): Promise<PaymentRecord[]> {
      this.calls.push({ method: "listPayments", args: [limit] });
      return [record];
    },
  };
}

function fakeNamespace<T>(stub: T, seen: string[]) {
  return {
    idFromName: (name: string) => {
      seen.push(name);
      return name;
    },
    get: (_id: unknown) => stub,
  };
}

function makeDoorEnv() {
  const scheduledSeen: string[] = [];
  const paymentsSeen: string[] = [];
  const scheduled = makeScheduledStub();
  const payments = makePaymentsStub();
  const env = {
    SCHEDULED_AGENT: fakeNamespace(scheduled, scheduledSeen),
    PAYMENTS_AGENT: fakeNamespace(payments, paymentsSeen),
  } as any;
  return { env, scheduled, payments, scheduledSeen, paymentsSeen };
}

// Issue #6935 slice 5 — the goal list/inspect door reads D1 now, not
// the ScheduledAgent stub: seed the catalogue rows in a MockD1Database
// (distinct createdAt values, one second apart, preserve the fixture
// order under the store's created_at ordering) and bind AGENT_DB.
async function makeD1Env() {
  const d1 = new MockD1Database();
  const store = createD1UnifiedSchedulePorts({
    d1: d1 as unknown as D1Database,
  }).unifiedSchedules;
  const baseMs = Date.parse("2026-10-29T06:00:00.000Z");
  for (let i = 0; i < GOALS.length; i++) {
    const record = goalToRecord(GOALS[i]);
    record.createdAt = new Date(baseMs + i * 1000).toISOString();
    record.updatedAt = record.createdAt;
    await store.save(record);
  }
  return { AGENT_DB: d1 as unknown as D1Database } as any;
}

// #8143/#8473: payments + scheduled trigger are Worker executors
// over D1 (DO classes retired) — seed the ledger of record
// (mas_transactions) instead of stubbing agent namespaces.
function makePaymentsEnv(spendCentsToday = 0) {
  const d1 = new MockD1Database();
  if (spendCentsToday > 0) {
    const now = new Date().toISOString();
    d1.sqlite
      .prepare(
        `INSERT INTO mas_transactions
           (id, session_id, action, amount, currency, customer, gateway,
            gateway_ref, status, checkout_url, proposer_did, note,
            created_at, updated_at)
         VALUES (?, ?, 'micropayment', ?, 'USD', ?, 'x402', ?, 'completed',
                 '', 'did:key:test', 'search.query', ?, ?)`,
      )
      .run(
        "pay-1",
        `payments-agent:${AGENTIC_SPEND_AGENT_ID}`,
        spendCentsToday / 100,
        AGENTIC_SPEND_AGENT_ID,
        "key-1",
        now,
        now,
      );
  }
  return { AGENT_DB: d1 as unknown as D1Database } as any;
}

// ---------------------------------------------------------------------------
// Door dispatch
// ---------------------------------------------------------------------------

describe("mesh doors: ScheduledAgent door (#2341)", () => {
  it("lists the goal catalogue from the D1 goal service", async () => {
    const env = await makeD1Env();
    const result = await listScheduledGoalsViaGateway(env, "alice");
    // The D1 store carries migration 0092's built-in-goal seed, so
    // the catalogue is all 7 built-ins: the two fixture rows
    // (earlier createdAt, so first) overwrite their migration rows,
    // then the other five by id.
    expect(result.goals.map((g) => g.id)).toEqual([
      "opportunity-hunt",
      "daily-qa-sweep",
      "autopilot-monthly-evaluation",
      "daily-social-post",
      "resource-cap-alert",
      "resource-daily-rollup",
      "resource-dashboard-comparison",
    ]);
  });

  it("inspects a single goal by id; an unknown id is an honest typed error", async () => {
    const env = await makeD1Env();
    const one = await listScheduledGoalsViaGateway(env, "alice", "daily-qa-sweep");
    expect(one.goals).toHaveLength(1);
    expect(one.goals[0].id).toBe("daily-qa-sweep");

    const err = await listScheduledGoalsViaGateway(env, "alice", "no-such-goal").catch((e) => e);
    expect(err).toBeInstanceOf(MeshDoorError);
    expect(err.code).toBe("goal_not_found");
  });

  it("trigger returns the Worker runtime's real tick outcome verbatim", async () => {
    // #8473: trigger executes on the SupraTik Worker runtime over
    // D1, no ScheduledAgent DO RPC. An unknown goal's tick is the
    // runtime's own skipped outcome — never converted to success.
    const env = await makeD1Env();
    const result = await triggerScheduledGoalViaGateway(env, "alice", "no-such-goal");
    expect(result.goalId).toBe("no-such-goal");
    expect(result.tick.jobsCreated).toBe(0);
    expect(result.tick.jobsSkipped).toBe(1);
    expect(result.tick.errors[0]).toMatch(/Goal not found: no-such-goal/);

    const err = await triggerScheduledGoalViaGateway({} as any, "alice", "opportunity-hunt").catch(
      (e) => e,
    );
    expect(err).toBeInstanceOf(MeshDoorError);
    expect(err.code).toBe("door_unavailable");
  });

  it("an unbound namespace fails honestly (door_unavailable), never a fabricated result", async () => {
    const err = await listScheduledGoalsViaGateway({} as any, "alice").catch((e) => e);
    expect(err).toBeInstanceOf(MeshDoorError);
    expect(err.code).toBe("door_unavailable");
  });
});

describe("mesh doors: PaymentsAgent door (#2341)", () => {
  it("budget check names the orchestrator spend bucket and propagates the verdict", async () => {
    const env = makePaymentsEnv();
    const result = await checkPaymentBudgetViaGateway(env, "alice", {
      operation: "search.query",
      amountCents: 250,
    });
    expect(result.allowed).toBe(true);
    expect(result.agentId).toBe(AGENTIC_SPEND_AGENT_ID);
    expect(result.operation).toBe("search.query");
    expect(result.amountCents).toBe(250);
  });

  it("a guard denial propagates with its reason (never converted to success)", async () => {
    // Ledger spend today 4850 + proposed 250 exceeds the 5000
    // daily cap — the guard restores from mas_transactions.
    const env = makePaymentsEnv(4850);
    const result = await checkPaymentBudgetViaGateway(env, "alice", {
      operation: "search.query",
      amountCents: 250,
    });
    expect(result.allowed).toBe(false);
    expect(result.reason).toBe("daily cap exceeded: 5100 > 5000");
  });

  it("overview reads todaySpent + recent payments from the ledger", async () => {
    const env = makePaymentsEnv(4321);
    const result = await getPaymentsOverviewViaGateway(env, "alice", 5);
    expect(result.todaySpentCents).toBe(4321);
    expect(result.recentPayments).toHaveLength(1);
    expect(result.recentPayments[0].id).toBe("pay-1");
  });
});

// ---------------------------------------------------------------------------
// Identity discipline: fail closed before dispatch
// ---------------------------------------------------------------------------

describe("mesh doors: identity fails closed before dispatch (#2341)", () => {
  const BAD_IDENTITIES: Array<string | undefined> = [undefined, "", "   ", "default"];

  it("every door operation refuses a missing/blank/retired identity before resolving any stub", async () => {
    for (const bad of BAD_IDENTITIES) {
      const { env, scheduled, payments, scheduledSeen, paymentsSeen } = makeDoorEnv();
      const attempts: Array<() => Promise<unknown>> = [
        () => listScheduledGoalsViaGateway(env, bad),
        () => triggerScheduledGoalViaGateway(env, bad, "opportunity-hunt"),
        () =>
          checkPaymentBudgetViaGateway(env, bad, {
            operation: "search.query",
            amountCents: 100,
          }),
        () => getPaymentsOverviewViaGateway(env, bad),
      ];
      for (const attempt of attempts) {
        const err = await attempt().catch((e) => e);
        expect(err).toBeInstanceOf(MeshDoorError);
        expect(err.code).toBe("identity_required");
      }
      expect(scheduledSeen).toEqual([]);
      expect(paymentsSeen).toEqual([]);
      expect(scheduled.calls).toEqual([]);
      expect(payments.calls).toEqual([]);
    }
  });
});

// ---------------------------------------------------------------------------
// Turn commands: thin resolve-identity -> dispatch, one scope each
// ---------------------------------------------------------------------------

function makeCommandContext(env: any, actingLogin?: () => string | undefined): McpToolContext {
  return {
    env,
    orm: {} as any,
    sessionId: "session-1",
    audit: vi.fn(),
    ...(actingLogin ? { actingLogin } : {}),
  } as McpToolContext;
}

describe("mesh door commands (#2341)", () => {
  it("list_scheduled_goals dispatches through the door with the turn's acting identity", async () => {
    // Issue #6935 slice 5 — the command reads the D1 goal service
    // now, so the context needs AGENT_DB (seeded with the fixture
    // goals over migration 0092's built-in seed); no agent stub is
    // resolved or called for a list.
    const env = await makeD1Env();
    const ctx = makeCommandContext(env, () => "alice");
    const result = await new ListScheduledGoalsCommand().execute({}, ctx);
    expect(result.goals).toHaveLength(7);
    expect(result.goals.map((g: ScheduledGoal) => g.id)).toEqual([
      "opportunity-hunt",
      "daily-qa-sweep",
      "autopilot-monthly-evaluation",
      "daily-social-post",
      "resource-cap-alert",
      "resource-daily-rollup",
      "resource-dashboard-comparison",
    ]);
    expect(ctx.audit).toHaveBeenCalledWith(
      "list_scheduled_goals",
      "mcp",
      expect.objectContaining({ actingLogin: "alice" }),
    );
  });

  it("a command with no acting-identity carrier refuses before dispatch", async () => {
    const { env, scheduled } = makeDoorEnv();
    const ctx = makeCommandContext(env);
    const err = await new ListScheduledGoalsCommand().execute({}, ctx).catch((e) => e);
    expect(err).toBeInstanceOf(MeshDoorError);
    expect(err.code).toBe("identity_required");
    expect(scheduled.calls).toEqual([]);
  });

  it("a command whose turn identity is the retired 'default' literal refuses", async () => {
    const { env, payments } = makeDoorEnv();
    const ctx = makeCommandContext(env, () => "default");
    const err = await payOp("check_payment_budget")
      .execute({ operation: "search.query", amountCents: 100 }, ctx)
      .catch((e) => e);
    expect(err).toBeInstanceOf(MeshDoorError);
    expect(err.code).toBe("identity_required");
    expect(payments.calls).toEqual([]);
  });

  it("trigger + budget + overview commands reach their door operations", async () => {
    const env = makePaymentsEnv(4321);
    const ctx = makeCommandContext(env, () => "alice");
    const tick = await new TriggerScheduledGoalCommand().execute({ goalId: "no-such-goal" }, ctx);
    expect(tick.tick.jobsSkipped).toBe(1);
    expect(tick.tick.errors[0]).toMatch(/Goal not found/);
    const verdict = await payOp("check_payment_budget").execute(
      { operation: "search.query", amountCents: 250 },
      ctx,
    );
    expect(verdict.allowed).toBe(true);
    const overview = await payOp("get_payments_overview").execute({}, ctx);
    expect(overview.todaySpentCents).toBe(4321);
    expect(overview.recentPayments).toHaveLength(1);
  });

  it("all four commands are factory-registered, each with exactly one declared scope", () => {
    const expected: Record<string, string> = {
      list_scheduled_goals: "mcp:read",
      trigger_scheduled_goal: "mcp:write",
      check_payment_budget: "mcp:payments",
      get_payments_overview: "mcp:payments",
    };
    for (const [name, scope] of Object.entries(expected)) {
      expect(getPlatformMcpTool(name), name).toBeDefined();
      expect(MCP_TOOL_SCOPES[name], name).toBe(scope);
    }
  });
});

// ---------------------------------------------------------------------------
// Identity carriage: adapter stamp -> job payload -> executor -> door
// ---------------------------------------------------------------------------

describe("mesh door identity carriage through the async-job path (#2341)", () => {
  it("the turn adapter stamps the acting identity into the queued job payload", async () => {
    const submitJob = vi.fn().mockResolvedValue({
      jobId: "job-1",
      status: "queued",
      statusUrl: "/api/jobs/job-1",
    });
    const { env } = makeDoorEnv();
    const ctx = {
      ...makeCommandContext(env, () => "alice"),
      principal: { kind: "agent-turn" as const, login: null },
      submitJob,
    } as McpToolContext;
    const tool = McpAgentToolAdapter.adapt(new ListScheduledGoalsCommand(), ctx);
    await (tool as any).execute({}, { toolCallId: "t-1", messages: [] });
    expect(submitJob).toHaveBeenCalledTimes(1);
    const job = submitJob.mock.calls[0][0];
    expect(job.capability).toBe("mcp.tool");
    expect(job.payload.toolName).toBe("list_scheduled_goals");
    expect(job.payload.actingLogin).toBe("alice");
  });

  it("no identity stamp is written when the turn has no acting identity", async () => {
    const submitJob = vi.fn().mockResolvedValue({
      jobId: "job-2",
      status: "queued",
      statusUrl: "/api/jobs/job-2",
    });
    const { env } = makeDoorEnv();
    const ctx = {
      ...makeCommandContext(env),
      principal: { kind: "agent-turn" as const, login: null },
      submitJob,
    } as McpToolContext;
    const tool = McpAgentToolAdapter.adapt(new ListScheduledGoalsCommand(), ctx);
    await (tool as any).execute({}, { toolCallId: "t-2", messages: [] });
    expect(submitJob).toHaveBeenCalledTimes(1);
    expect(submitJob.mock.calls[0][0].payload).not.toHaveProperty("actingLogin");
  });
});

// A mutating in-memory mas_async_jobs fake (the async_job_graph /
// feed-chain harness pattern): enough SQL fidelity for the real
// submit + execute path — INSERT/SELECT projection, status-guarded
// claim UPDATE, completion/failure UPDATEs applied to the rows.
class FakeJobSql {
  columns: string[] = [];
  rows: Array<Record<string, unknown>> = [];

  exec(
    query: string,
    ...args: unknown[]
  ): { rowsWritten: number } & Iterable<Record<string, unknown>> {
    const q = query.trim().replace(/\s+/g, " ");
    const done = (rows: Array<Record<string, unknown>> = [], rowsWritten = 0) =>
      Object.assign([...rows], { rowsWritten });
    if (/^CREATE TABLE/i.test(q)) {
      this.columns = [
        "job_id",
        "session_id",
        "capability",
        "display_name",
        "status",
        "payload_json",
        "result_json",
        "response_status",
        "error",
        "created_at",
        "updated_at",
        "started_at",
        "completed_at",
      ];
      return done();
    }
    if (/^PRAGMA table_info/i.test(q)) {
      return Object.assign(
        this.columns.map((name) => ({ name })),
        { rowsWritten: 0 },
      );
    }
    const alter = q.match(/^ALTER TABLE mas_async_jobs ADD COLUMN (\w+)/i);
    if (alter) {
      if (!this.columns.includes(alter[1])) this.columns.push(alter[1]);
      return done();
    }
    if (/^CREATE INDEX/i.test(q)) return done();
    if (/^DELETE FROM mas_async_jobs/i.test(q)) return done([], 0);
    if (/^INSERT INTO mas_async_jobs/i.test(q)) {
      const cols = q
        .match(/\(([^)]+)\)/)![1]
        .split(",")
        .map((c) => c.trim());
      const valuesPart = q
        .match(/VALUES \(([^)]+)\)/i)![1]
        .split(",")
        .map((c) => c.trim());
      const row: Record<string, unknown> = {};
      let argIndex = 0;
      cols.forEach((col, i) => {
        const token = valuesPart[i];
        row[col] = token === "?" ? (args[argIndex++] ?? null) : token.replace(/^'|'$/g, "");
      });
      this.rows.push(row);
      return done([], 1);
    }
    if (/^UPDATE mas_async_jobs/i.test(q)) {
      const setPart = q.match(/SET (.+?) WHERE/i)![1];
      const assignments = setPart.split(",").map((s) => s.trim());
      let argIndex = 0;
      const updates: Record<string, unknown> = {};
      for (const assignment of assignments) {
        const m = assignment.match(/^(\w+) = (.+)$/)!;
        const [, col, rhs] = m;
        updates[col] = rhs === "?" ? args[argIndex++] : rhs.replace(/^'|'$/g, "");
      }
      // Remaining args are the WHERE parameters: job_id first.
      const jobId = args[argIndex];
      const row = this.rows.find((r) => r.job_id === jobId);
      if (!row) return done([], 0);
      if (/WHERE .*status = 'queued'/i.test(q) && row.status !== "queued") return done([], 0);
      Object.assign(row, updates);
      return done([], 1);
    }
    if (/^SELECT/i.test(q)) {
      const listMatch = q.match(/SELECT (.+?) FROM mas_async_jobs/i);
      if (!listMatch) return done();
      const cols = listMatch[1].split(",").map((c) => c.trim());
      let rows = [...this.rows];
      if (/WHERE job_id = \?/i.test(q)) rows = rows.filter((r) => r.job_id === args[0]);
      if (/ORDER BY created_at DESC/i.test(q)) {
        rows.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
      }
      const projected = rows.map((row) => {
        const out: Record<string, unknown> = {};
        for (const col of cols) out[col] = row[col] ?? null;
        return out;
      });
      return done(projected);
    }
    throw new Error(`FakeJobSql: unsupported query: ${q.slice(0, 100)}`);
  }
}

function makeExecutorCtx(sql: FakeJobSql, env: any): AsyncJobsDeps {
  const storage = sql as unknown as AsyncJobsDeps["agentCtx"]["storage"]["sql"];
  const orm = new DatabaseORM(new MockSqlStorage() as any);
  return {
    env: { ...env, AGENT_DB: asyncJobTestDb(sql, env?.AGENT_DB) },
    agentCtx: { storage: { sql: storage } },
    ensureTables: () => {
      sql.exec("CREATE TABLE IF NOT EXISTS mas_async_jobs (job_id TEXT PRIMARY KEY)");
      return storage;
    },
    sessionKey: () => "session-1",
    schedule: vi.fn(async () => ({})),
    audit: vi.fn(),
    getOrm: () => orm,
    // #7829: composition-root executor binding (no registry).
    executeMcpTool: (toolName: string, args: any, input: any) =>
      executePlatformMcpTool(toolName, args, input),
    routeRequest: vi.fn(async () => new Response("{}")),
    nlqSchedulingPort: () => ({}),
    copilotStockScreenPort: () => ({}),
    followupReportPort: () => ({
      getStockPdf: async () => null,
      getOptionsPdf: async () => null,
    }),
    followupDeliveryPort: () => ({
      deliver: async () => ({ ok: true }),
      notify: async () => ({ ok: true }),
    }),
  } as unknown as AsyncJobsDeps;
}

describe("mesh doors: queued turn call executes through the door (#2341)", () => {
  it("a job stamped with the acting identity completes with the door's real result", async () => {
    const sql = new FakeJobSql();
    // Issue #6935 slice 5 — the job's tool call reads the D1 goal
    // service, so the executor env needs AGENT_DB (seeded with the
    // fixture goals over migration 0092's built-in seed).
    const d1Env = await makeD1Env();
    const { env: doorEnv } = makeDoorEnv();
    const env = { ...doorEnv, ...d1Env };
    const ctx = makeExecutorCtx(sql, env);
    const submitted = await submitAsyncJob(undefined, undefined, ctx, {
      capability: "mcp.tool",
      payload: {
        toolName: "list_scheduled_goals",
        arguments: {},
        actingLogin: "alice",
      },
    } as any);
    await executeAsyncJob(undefined, undefined, ctx, {
      jobId: submitted.jobId,
    });
    const row = sql.rows.find((r) => r.job_id === submitted.jobId);
    expect(row?.status).toBe("completed");
    const result = JSON.parse(String(row?.result_json));
    expect(result.goals.map((g: ScheduledGoal) => g.id)).toEqual([
      "opportunity-hunt",
      "daily-qa-sweep",
      "autopilot-monthly-evaluation",
      "daily-social-post",
      "resource-cap-alert",
      "resource-daily-rollup",
      "resource-dashboard-comparison",
    ]);
  });

  it("a job without an acting identity fails closed and never reaches the agent", async () => {
    const sql = new FakeJobSql();
    const { env, scheduled, scheduledSeen } = makeDoorEnv();
    const ctx = makeExecutorCtx(sql, env);
    const submitted = await submitAsyncJob(undefined, undefined, ctx, {
      capability: "mcp.tool",
      payload: { toolName: "list_scheduled_goals", arguments: {} },
    } as any);
    await executeAsyncJob(undefined, undefined, ctx, {
      jobId: submitted.jobId,
    });
    const row = sql.rows.find((r) => r.job_id === submitted.jobId);
    expect(row?.status).toBe("failed");
    expect(String(row?.error)).toMatch(/identity/i);
    expect(scheduledSeen).toEqual([]);
    expect(scheduled.calls).toEqual([]);
  });
});

// Capability residency (#7665): suprapay consumers resolve privacy,
// observability and breaker code from the new SupraPri/SupraObs/
// SupraBrk homes, never the archived pre-home locations.
import { readFileSync as readResidencyFile7665 } from "node:fs";
import {
  describe as describeResidency7665,
  expect as expectResidency7665,
  it as itResidency7665,
} from "vitest";

describeResidency7665("suprapay capability residency (#7665)", () => {
  itResidency7665("consumers import from the new capability homes", () => {
    const consumers = ["src/supra/suprapay/core/paymentOperations.ts"];
    expectResidency7665(consumers.length).toBeGreaterThan(0);
    for (const file of consumers) {
      const text = readResidencyFile7665(file, "utf8");
      expectResidency7665(
        /supra(obs|pri|brk)\//.test(text) || /@supra\/(obs|pri|brk)/.test(text),
        file,
      ).toBe(true);
      expectResidency7665(text.includes("src/observability/"), file).toBe(false);
      expectResidency7665(text.includes("src/telemetry/"), file).toBe(false);
      expectResidency7665(text.includes("src/privacy/"), file).toBe(false);
      expectResidency7665(text.includes("src/breakers/"), file).toBe(false);
    }
  });
});

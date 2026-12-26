/**
 * Issue #1495 (#940-A): user-scoped screener preset storage + CRUD API.
 * Foundation for #940: presets persist per user in DO/SQLite
 * (mas_screener_presets — NOT KV, per #415), validated by the SAME
 * strict parsers the run path uses (parseStockScreenerFilter /
 * parseOptionScreenerFilter), so a stored preset can never hold criteria
 * a run would reject, and unknown fields are rejected, never silently
 * dropped.
 *
 * Scoping: presets are keyed by the caller's login (x-user-login header,
 * else the session id — the same identity runs use). A user lists only
 * their own rows; reading/deleting another user's id returns 404, the
 * same as missing — no existence oracle.
 *
 * Pins:
 *  - empty list, create + list round-trip, delete round-trip
 *  - validation: empty name, bad asset class, unknown criteria field,
 *    non-object criteria — all 400 with business messages
 *  - scoping: user B lists nothing of user A's, and deleting user A's
 *    id as user B 404s without touching the row
 *  - stored criteria are the parser-normalized value (round-trip)
 *
 * Harness follows tests/report_dispatch_hitl.test.ts: full
 * OrchestratorAgent.onRequest against MockSqlStorage, paths given
 * stripped (server.ts strips /api before the DO in production).
 */
import { describe, it, expect, beforeEach, vi } from "vitest";

vi.mock("@cloudflare/ai-chat", () => {
  return {
    AIChatAgent: class MockAIChatAgent {
      ctx: any;
      env: any;
      constructor(ctx: any, env: any) {
        this.ctx = ctx;
        this.env = env;
      }
    },
  };
});
vi.mock("agents", () => {
  // Issue #1738: OrchestratorAgent/ResearchExecutor/TradingAgent are
  // Agents SDK actors now, so the mock must export the Agent base
  // the classes extend (previously Think, aliased to a stub).
  return {
    routeAgentRequest: async () => null,
    Agent: class MockAgent {
      ctx: any;
      env: any;
      constructor(ctx: any, env: any) {
        this.ctx = ctx;
        this.env = env;
      }
      // Schedule methods are inert under Node (the old Think stub's
      // contract): production schedule calls resolve without firing.
      async schedule(_when: unknown, _callback: string, _payload?: unknown, _options?: unknown) {
        return { id: "mock-schedule" };
      }
      async scheduleEvery(_intervalSeconds: number, _callback: string, _payload?: unknown) {
        return { id: "mock-schedule" };
      }
    },
  };
});
vi.mock("agents/mcp", () => {
  return { McpAgent: class MockMcpAgent {} };
});
vi.mock("agents/x402", () => {
  return { withX402: (cls: any) => cls };
});

import { MockD1Database } from "./mock-d1";
import { dispatchScreenerOperation } from "../src/supra/suprares/doors/screenerRoutes";
import { carryResolvedCaller } from "../src/supra/suprasec/doors/callerCarrier";
import type { Env } from "../src/types";

const makeEnv = (overrides: Record<string, unknown> = {}): Env =>
  ({
    AI: {} as any,
    AI_SEARCH_ENDPOINT: "https://mock.search",
    ORCHESTRATOR_AGENT: {} as any,
    AGENT_SESSIONS: {} as any,
    APP_ENV: "TEST",
    // #7838: presets are D1-only (DO/SQLite branch deleted); bind the
    // shared MockD1 harness as AGENT_DB so the door has its store.
    AGENT_DB: (() => {
      const db = new MockD1Database();
      db.sqlite.exec(
        "CREATE TABLE IF NOT EXISTS mas_screener_presets (id TEXT PRIMARY KEY, user_login TEXT NOT NULL, name TEXT NOT NULL, asset_class TEXT NOT NULL, criteria_json TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)",
      );
      return db;
    })(),
    ...overrides,
  }) as Env;

// #7949: presets answer at the generated SupraRes door
// (/api/v2/screener/presets), no longer inside the DO. The
// harness dispatches through the one definition with a
// service-token caller carrying the user login.
const seedAgent = (env: Env) => ({ agent: { env } as any, sql: null });

const req = (
  agent: { env: Env },
  method: string,
  path: string,
  userLogin: string,
  body?: unknown,
) => {
  const id =
    method === "GET"
      ? "api_screener_presets_list"
      : method === "POST"
        ? "api_screener_presets_create"
        : "api_screener_presets_delete";
  const request = new Request(`https://agent.internal/api/v2${path}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  carryResolvedCaller(request, {
    userLogin,
    principalKind: "service-token",
    session: null,
  });
  return dispatchScreenerOperation(id as never, request, agent.env);
};

const listPresets = async (agent: { env: Env }, userLogin: string) => {
  const res = await req(agent, "GET", "/screener/presets", userLogin);
  expect(res.status).toBe(200);
  return (await res.json()) as any;
};

// Issue #8015: lists also carry the seeded system defaults; these
// #1495 assertions are about the caller's own (user-scope) rows.
const ownPresets = (listed: any) => listed.presets.filter((p: any) => p.scope === "user");

describe("Issue #1495 — screener presets", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("an empty list returns only the system defaults (#8015)", async () => {
    const { agent } = seedAgent(makeEnv());
    const listed = await listPresets(agent, "alice");
    expect(ownPresets(listed)).toEqual([]);
    expect(listed.presets.length).toBeGreaterThan(0);
    expect(listed.presets.every((p: any) => p.scope === "system")).toBe(true);
  });

  it("create + list round-trips a stocks preset with normalized criteria", async () => {
    const { agent } = seedAgent(makeEnv());
    const res = await req(agent, "POST", "/screener/presets", "alice", {
      name: "RSI bounce",
      assetClass: "stocks",
      criteria: { minRsi: 30, maxRsi: 70, minVolume: 100000 },
    });
    expect(res.status).toBe(201);
    const created = (await res.json()) as any;
    expect(created.preset.name).toBe("RSI bounce");
    expect(created.preset.assetClass).toBe("stocks");
    expect(created.preset.criteria).toEqual({ minRsi: 30, maxRsi: 70, minVolume: 100000 });
    expect(typeof created.preset.id).toBe("string");
    const listed = await listPresets(agent, "alice");
    expect(ownPresets(listed)).toHaveLength(1);
    expect(ownPresets(listed)[0].id).toBe(created.preset.id);
  });

  it("create + list round-trips an options preset", async () => {
    const { agent } = seedAgent(makeEnv());
    const res = await req(agent, "POST", "/screener/presets", "alice", {
      name: "Near-dated calls",
      assetClass: "options",
      criteria: { contractType: "CALL", minDte: 7, maxDte: 45 },
    });
    expect(res.status).toBe(201);
    const listed = await listPresets(agent, "alice");
    expect(ownPresets(listed)[0].criteria).toEqual({ contractType: "CALL", minDte: 7, maxDte: 45 });
  });

  it("rejects an empty name with 400", async () => {
    const { agent } = seedAgent(makeEnv());
    const res = await req(agent, "POST", "/screener/presets", "alice", {
      name: "   ",
      assetClass: "stocks",
      criteria: {},
    });
    expect(res.status).toBe(400);
    expect(((await res.json()) as any).error).toMatch(/name/i);
  });

  it("rejects an unknown asset class with 400", async () => {
    const { agent } = seedAgent(makeEnv());
    const res = await req(agent, "POST", "/screener/presets", "alice", {
      name: "X",
      assetClass: "crypto",
      criteria: {},
    });
    expect(res.status).toBe(400);
    expect(((await res.json()) as any).error).toMatch(/stocks|options/i);
  });

  it("rejects an unknown criteria field with 400 (never silently dropped)", async () => {
    const { agent } = seedAgent(makeEnv());
    const res = await req(agent, "POST", "/screener/presets", "alice", {
      name: "X",
      assetClass: "stocks",
      criteria: { minRsi: 30, bogusField: 1 },
    });
    expect(res.status).toBe(400);
    expect(((await res.json()) as any).error).toMatch(/bogusField/);
    expect(ownPresets(await listPresets(agent, "alice"))).toEqual([]);
  });

  it("rejects non-object criteria with 400", async () => {
    const { agent } = seedAgent(makeEnv());
    const res = await req(agent, "POST", "/screener/presets", "alice", {
      name: "X",
      assetClass: "stocks",
      criteria: "minRsi: 30",
    });
    expect(res.status).toBe(400);
  });

  it("presets are user-scoped: B lists none of A's, and deleting A's id as B 404s", async () => {
    const { agent } = seedAgent(makeEnv());
    const created = (await (
      await req(agent, "POST", "/screener/presets", "alice", {
        name: "A only",
        assetClass: "stocks",
        criteria: { minRsi: 30 },
      })
    ).json()) as any;
    expect(ownPresets(await listPresets(agent, "bob"))).toEqual([]);
    const del = await req(agent, "DELETE", `/screener/presets/${created.preset.id}`, "bob");
    expect(del.status).toBe(404);
    expect(ownPresets(await listPresets(agent, "alice"))).toHaveLength(1);
  });

  it("delete removes an own preset; deleting a missing id 404s", async () => {
    const { agent } = seedAgent(makeEnv());
    const created = (await (
      await req(agent, "POST", "/screener/presets", "alice", {
        name: "Doomed",
        assetClass: "stocks",
        criteria: { minRsi: 30 },
      })
    ).json()) as any;
    const del = await req(agent, "DELETE", `/screener/presets/${created.preset.id}`, "alice");
    expect(del.status).toBe(200);
    expect(ownPresets(await listPresets(agent, "alice"))).toEqual([]);
    const missing = await req(agent, "DELETE", "/screener/presets/nope", "alice");
    expect(missing.status).toBe(404);
  });
});

describe("Issue #2886 (S2) — empty preset saves refused server-side", () => {
  it("rejects empty criteria {} with 400 and stores nothing", async () => {
    const { agent } = seedAgent(makeEnv());
    const res = await req(agent, "POST", "/screener/presets", "alice", {
      name: "Empty",
      assetClass: "stocks",
      criteria: {},
    });
    expect(res.status).toBe(400);
    expect(((await res.json()) as any).error).toMatch(/at least one criterion/i);
    expect(ownPresets(await listPresets(agent, "alice"))).toEqual([]);
  });

  it("rejects empty options criteria with 400", async () => {
    const { agent } = seedAgent(makeEnv());
    const res = await req(agent, "POST", "/screener/presets", "alice", {
      name: "Empty",
      assetClass: "options",
      criteria: {},
    });
    expect(res.status).toBe(400);
    expect(((await res.json()) as any).error).toMatch(/at least one criterion/i);
  });
});

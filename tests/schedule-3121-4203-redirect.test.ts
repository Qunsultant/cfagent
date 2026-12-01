/**
 * Issue Qunsultant/cfagent#4203 — direct `GET /api/schedule/runs`
 * parallel ledger read: redirect, not retire.
 *
 * Issue #6926 — the merged read is D1-only now: the two "halves"
 * the old test pinned (a DO-SQLite half + a ScheduledAgent KV half)
 * are gone. `readMergedLedgerRuns` reads the one D1 run ledger
 * twice (once under the orchestrator-mapped jobId, once under the
 * raw jobId) and merges + dedups the two reads — no DO join, no KV
 * half, no backfill. The pins below bind that contract:
 *
 * - 4203-P01 redirect: an authenticated `GET /api/schedule/runs`
 *   returns the D1 ledger rows — newest-first, deduped on
 *   jobId+started+operation, `partial:false` — identical to
 *   `GET /api/ledger/runs` for the same query.
 * - 4203-P02 merged read unchanged: `GET /api/ledger/runs` returns
 *   the same payload (the extraction of the shared helper is
 *   behavior-preserving; the #3124 parity tests stay the guard).
 * - 4203-P03 partial: with no D1 bound the read degrades to
 *   `partial:true` with no rows, instead of an unmapped throw (this
 *   route's instance of the G6 gap, Qunsultant/cfagent#3645).
 * - 4203-P04 one read path: NO `listJobRuns` call site remains in
 *   `src/server/routes/trading.ts` (the D1 move removed the DO/KV
 *   reads the helper used to merge), and the catalog entry for the
 *   route names the redirect target instead of a direct DO forward.
 *
 * Harness: the real worker fetch dispatch with a Map-backed SESSIONS
 * KV and the D1 run-record adapter mocked (same pattern as
 * tests/fallback_identity_session_gate.test.ts). No DO namespace is
 * stubbed: the read touches no DO.
 */
import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";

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
  return { routeAgentRequest: async () => null, Agent: class MockAgent {} };
});
vi.mock("agents/mcp", () => {
  return { McpAgent: class MockMcpAgent {} };
});
vi.mock("agents/x402", () => {
  return { withX402: (cls: any) => cls };
});

const ledgerState = vi.hoisted(() => ({ ok: true, runs: [] as unknown[] }));
vi.mock("../src/data/createJobRunRecordPorts", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../src/data/createJobRunRecordPorts")>();
  return {
    ...actual,
    createJobRunRecordAdapter: () =>
      ledgerState.ok
        ? {
            listRecent: async (limit = 50) => ledgerState.runs.slice(0, limit),
            listByJob: async (jobId: string, limit = 50) =>
              ledgerState.runs
                .filter((r: any) => r.jobId === jobId)
                .slice(0, limit),
          }
        : null,
  };
});

import worker from "../src/server";
import type { Env } from "../src/types";
import { MockD1Database } from "./mock-d1";
import { seedD1Session } from "./d1-session-seed";
import { API_ENDPOINT_CATALOG } from "../src/client/iaaaEndpointCatalog";

const LOGIN = "octocat-4203";
const SESSION_ID = "0d9a4203-1c2b-4e3f-8a5b-420300000001";

// D1 ledger rows (the pre-#6926 DO/KV half names are gone: both
// rows live in the one D1 run ledger now).
const RUN_NEW = {
  jobId: "goal-a",
  started: "2026-11-12T10:00:00.000Z",
  operation: "goal.screen",
  system: "orchestrator",
  outcome: "ok",
};
const RUN_OLD = {
  jobId: "goal-b",
  started: "2026-11-12T09:00:00.000Z",
  operation: "goal.screen",
  system: "scheduled-agent",
  outcome: "ok",
};
// Same (jobId, started, operation) as RUN_NEW: dedup must keep the
// first row, not this one.
const RUN_DUP_OF_NEW = { ...RUN_NEW, system: "scheduled-agent", outcome: "dup" };

async function makeEnv(opts: { runs?: unknown[] | null; ok?: boolean } = {}) {
  ledgerState.ok = opts.ok !== false;
  ledgerState.runs = opts.runs ?? [RUN_NEW, RUN_DUP_OF_NEW, RUN_OLD];
  const kv = new Map<string, string>();
  // #6989: sessions live on D1 now — seed the fixed session id there
  // (the DO fake's session rows are never read) and bind AGENT_DB.
  // The kv map stays: it backs the hand-rolled SESSION_STORE
  // namespace for the non-session keys the server reads/writes.
  const d1 = new MockD1Database();
  await seedD1Session(d1 as unknown as D1Database, SESSION_ID, { githubLogin: LOGIN, userId: "4203", login: LOGIN });
  const env: any = {
    AGENT_DB: d1 as unknown as D1Database,
    SESSION_STORE: {
      idFromName: (name: string) => name,
      get: (_id: unknown) => ({
        fetch: async (req: Request) => {
          const body = (await req.json()) as {
            op: string;
            ns: string;
            key: string;
            value?: string;
          };
          const k = `${body.ns}:${body.key}`;
          if (body.op === "get") {
            return Response.json({ value: kv.get(k) ?? null });
          }
          if (body.op === "put") {
            kv.set(k, body.value ?? "");
            return Response.json({ ok: true });
          }
          if (body.op === "delete") {
            kv.delete(k);
            return Response.json({ ok: true });
          }
          return Response.json({ error: "unknown op" }, { status: 400 });
        },
      }),
    },
    // Gateway plumbing only: the worker fetch dispatch requires the
    // DO namespace bindings to be present, but the ledger read never
    // calls them — no run row comes from a DO (issue #6926).
    ORCHESTRATOR_AGENT: {
      idFromName: (name: string) => name,
      get: (_id: unknown) => ({ fetch: async () => Response.json({ ok: true }) }),
    },
    SCHEDULED_AGENT: {
      idFromName: (name: string) => name,
      get: (_id: unknown) => ({ fetch: async () => Response.json({ ok: true }) }),
    },
  };
  return env as Env;
}

const authedGet = (env: Env, path: string) =>
  worker.fetch(
    new Request(`https://agent.test${path}`, {
      method: "GET",
      headers: { Cookie: `session_id=${SESSION_ID}` },
    }),
    env,
  );

describe("4203-P01 redirect: /api/schedule/runs answers the merged read", () => {
  it("returns the D1 ledger rows, newest-first, deduped — not a partial read", async () => {
    const env = await makeEnv();
    const res = await authedGet(env, "/api/schedule/runs");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; runs: unknown[]; partial: boolean };
    expect(body.ok).toBe(true);
    expect(body.partial).toBe(false);
    // The duplicate identity (RUN_DUP_OF_NEW) collapses onto the
    // first row; the two distinct runs read newest-first.
    expect(body.runs).toEqual([RUN_NEW, RUN_OLD]);
  });

  it("applies the jobId filter to the merged list", async () => {
    const env = await makeEnv();
    const res = await authedGet(env, "/api/schedule/runs?jobId=goal-b");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; runs: unknown[]; partial: boolean };
    expect(body.runs).toEqual([RUN_OLD]);
  });
});

describe("4203-P02 merged read unchanged", () => {
  it("GET /api/ledger/runs returns the identical merged payload", async () => {
    const env = await makeEnv();
    const [ledgerRes, directRes] = await Promise.all([
      authedGet(env, "/api/ledger/runs"),
      authedGet(env, "/api/schedule/runs"),
    ]);
    expect(ledgerRes.status).toBe(200);
    expect(directRes.status).toBe(200);
    expect(await ledgerRes.json()).toEqual(await directRes.json());
  });
});

describe("4203-P03 partial: no D1 bound degrades, never throws unmapped", () => {
  it("no ledger store → partial:true with no rows, status 200", async () => {
    const env = await makeEnv({ ok: false });
    const res = await authedGet(env, "/api/schedule/runs");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; runs: unknown[]; partial: boolean };
    expect(body.ok).toBe(true);
    expect(body.partial).toBe(true);
    // There is no second half to fall back to: D1 is the only
    // source of the run ledger, so an unbound D1 reads as no rows
    // with partial:true — never a silent empty success, never a
    // throw, and never a DO/KV row smuggled in as a fallback.
    expect(body.runs).toEqual([]);
  });
});

describe("4203-P04 one read path (source pins)", () => {
  it("no listJobRuns call site remains in trading.ts", () => {
    const trading = readFileSync("src/server/routes/trading.ts", "utf8");
    const calls = trading.match(/\.listJobRuns\(/g) ?? [];
    expect(calls).toHaveLength(0);
    expect(trading).toContain("readMergedLedgerRuns(request, env, session.githubLogin)");
    const delegations = trading.match(/readMergedLedgerRuns\(request, env, session\.githubLogin\)/g) ?? [];
    expect(delegations).toHaveLength(2);
  });

  it("the catalog entry names the redirect target, not a direct DO forward", () => {
    const entry = API_ENDPOINT_CATALOG.find((e) => e.id === "schedule-runs-get");
    expect(entry).toBeDefined();
    expect(entry!.path).toBe("/api/schedule/runs");
    expect(entry!.authNote).toContain("/api/ledger/runs");
    expect(entry!.authNote).not.toContain("Forwards to the SCHEDULED_AGENT DO");
  });
});

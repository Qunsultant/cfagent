/**
 * Issue #2041 S2 — saga journey routes: GET /api/saga/journey-gates
 * and POST /api/saga/journey-decision.
 *
 * Handler-level tests (no server, no session middleware): the
 * caller passes sessionLogin, mirroring the extracted-route
 * pattern. The audit rows are planted in a MockD1Database bound
 * as AGENT_DB (issue #6926 — the gates read from D1); the
 * saga binding is a fake SAGA_WORKFLOW binding.
 *
 * Invariants pinned here:
 * - absent login → 401, never a synthetic identity (#1185);
 * - GET lists only the session user's pending gates (decided
 *   gates drop out — that IS the panel/chat dismissal);
 * - POST validates sagaId/decision/surface (400), answers
 *   foreign or never-prompted gates 404 (no cross-user leak),
 *   decided gates 409 superseded with the winner, and accepted
 *   gates 200 with the exact event payload;
 * - unbound bindings and delivery failures → 503, never a
 *   silent drop; non-matching paths → null (caller keeps routing).
 */
import { describe, expect, it } from "vitest";
import { handleSagaJourneyRoutes } from "../src/server/routes/handlers/sagaJourney";
import type { Env } from "../src/types";
import { MockD1Database } from "./mock-d1";
import {
  createD1AuditEventDb,
  D1AuditEventStore,
} from "../src/data/d1AuditEventAdapter";

function promptedEvent(sagaId: string, userLogin: string) {
  return {
    type: "saga.journey_prompted",
    agent: "saga",
    payload: { sagaId, runRequestId: `run-${sagaId}`, userLogin, family: "goal", rail: "stripe" },
    created_at: "2026-10-31T00:00:00Z",
  };
}

function decidedEvent(sagaId: string, surface: string) {
  return {
    type: "saga.journey_decided",
    agent: "saga",
    payload: { sagaId, decidingSurface: surface },
    created_at: "2026-10-31T01:00:00Z",
  };
}

// Issue #6926 — the journey gates read saga audit rows from D1
// (readSagaAuditRowsFromD1), not the ORCHESTRATOR_AGENT stub. Plant
// the rows in a MockD1Database via the D1 audit store and bind it as
// AGENT_DB; the route/agent reads them back through the real D1 read.
async function plantAuditRows(
  prompted: Array<Record<string, unknown>>,
  decided: Array<Record<string, unknown>>,
): Promise<MockD1Database> {
  const mockD1 = new MockD1Database();
  const store = new D1AuditEventStore(createD1AuditEventDb(mockD1 as never));
  let n = 0;
  for (const row of [...prompted, ...decided]) {
    n += 1;
    await store.create({
      id: `evt_${n}`,
      sessionId: "sess-1",
      type: row.type as string,
      agent: "saga",
      payload: row.payload as Record<string, unknown>,
      createdAt: (row.created_at as string) ?? new Date().toISOString(),
    } as never);
  }
  return mockD1;
}


function envFor(opts: {
  mockD1?: MockD1Database | null;
  sagaGet?: (id: string) => Promise<unknown>;
}): { env: Env; sentEvents: Array<{ type: string; payload: unknown }>; gotIds: string[] } {
  const sentEvents: Array<{ type: string; payload: unknown }> = [];
  const gotIds: string[] = [];
  const env = {
    // Issue #6926 — the gates read from D1: AGENT_DB bound (or
    // absent/null when the test pins the unbound 503).
    ...(opts.mockD1 ? { AGENT_DB: opts.mockD1 } : {}),
    SAGA_WORKFLOW: opts.sagaGet
      ? {
          get: async (id: string) => {
            gotIds.push(id);
            return opts.sagaGet!(id);
          },
        }
      : undefined,
  } as unknown as Env;
  return { env, sentEvents, gotIds };
}

function runningSagaInstance(sentEvents: Array<{ type: string; payload: unknown }>) {
  return {
    status: async () => ({ status: "running" }),
    sendEvent: async (ev: { type: string; payload: unknown }) => {
      sentEvents.push(ev);
    },
  };
}

async function postDecision(env: Env, login: string | null, body: Record<string, unknown>) {
  const req = new Request("https://agent.internal/api/saga/journey-decision", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return handleSagaJourneyRoutes(req, new URL(req.url), "/api/saga/journey-decision", env, login);
}

describe("GET /api/saga/journey-gates (S2, #2041)", () => {
  it("returns 401 without a session login", async () => {
    const { env } = envFor({ mockD1: await plantAuditRows([], []) });
    const req = new Request("https://agent.internal/api/saga/journey-gates");
    const res = await handleSagaJourneyRoutes(req, new URL(req.url), "/api/saga/journey-gates", env, null);
    expect(res?.status).toBe(401);
  });

  it("lists only the session user's pending gates, decided gates dropped out", async () => {
    const { env } = envFor({
      mockD1: await plantAuditRows(
        [promptedEvent("saga-1", "u1login"), promptedEvent("saga-2", "u1login"), promptedEvent("saga-3", "other")],
        [decidedEvent("saga-2", "panel")],
      ),
    });
    const req = new Request("https://agent.internal/api/saga/journey-gates");
    const res = await handleSagaJourneyRoutes(req, new URL(req.url), "/api/saga/journey-gates", env, "u1login");
    expect(res?.status).toBe(200);
    const body = (await res!.json()) as { gates: Array<{ sagaId: string; copy: { title: string } }> };
    expect(body.gates.map((g) => g.sagaId)).toEqual(["saga-1"]);
    expect(body.gates[0].copy.title).toBe("Enter the trading leg?");
  });

  it("returns 503 when AGENT_DB is unbound (the D1 audit read has no store)", async () => {
    const { env } = envFor({ mockD1: null });
    const req = new Request("https://agent.internal/api/saga/journey-gates");
    const res = await handleSagaJourneyRoutes(req, new URL(req.url), "/api/saga/journey-gates", env, "u1login");
    expect(res?.status).toBe(503);
  });

  // Issue #6926 — the stub-500 failure mode is gone with the stub:
  // the D1 read fails loud only when AGENT_DB is unbound (pinned
  // above); the read itself is pinned in tests/saga_audit_d1_6926.test.ts.
});

describe("POST /api/saga/journey-decision (S2, #2041)", () => {
  it("returns 401 without a session login", async () => {
    const { env } = envFor({ mockD1: await plantAuditRows([], []) });
    const res = await postDecision(env, null, { sagaId: "saga-1", decision: "approved" });
    expect(res?.status).toBe(401);
  });

  it.each([
    [{ decision: "approved" }, "sagaId"],
    [{ sagaId: "saga-1", decision: "maybe" }, "decision"],
    [{ sagaId: "saga-1", decision: "approved", surface: "email" }, "surface"],
    [{ sagaId: "saga-1", decision: "approved", surface: "slack" }, "surface"],
  ])("returns 400 for an invalid body %s", async (body) => {
    const { env } = envFor({ mockD1: await plantAuditRows([promptedEvent("saga-1", "u1login")], []) });
    const res = await postDecision(env, "u1login", body);
    expect(res?.status).toBe(400);
  });

  it("accepts a pending own gate and sends the exact event (surface defaults to panel)", async () => {
    const sentEvents: Array<{ type: string; payload: unknown }> = [];
    const gotIds: string[] = [];
    const env = {
      AGENT_DB: await plantAuditRows([promptedEvent("saga-1", "u1login")], []),
      SAGA_WORKFLOW: {
        get: async (id: string) => {
          gotIds.push(id);
          return runningSagaInstance(sentEvents);
        },
      },
    } as unknown as Env;
    const res = await postDecision(env, "u1login", { sagaId: "saga-1", decision: "approved" });
    expect(res?.status).toBe(200);
    expect((await res!.json()) as unknown).toEqual({ accepted: true });
    expect(gotIds).toEqual(["saga-saga-1"]);
    expect(sentEvents).toHaveLength(1);
    expect(sentEvents[0]).toEqual({
      type: "saga-journey-decision",
      payload: { sagaId: "saga-1", decision: "approved", deciderLogin: "u1login", surface: "panel" },
    });
  });

  it("honors an explicit chat surface", async () => {
    const sentEvents: Array<{ type: string; payload: unknown }> = [];
    const env = {
      AGENT_DB: await plantAuditRows([promptedEvent("saga-1", "u1login")], []),
      SAGA_WORKFLOW: {
        get: async () => runningSagaInstance(sentEvents),
      },
    } as unknown as Env;
    const res = await postDecision(env, "u1login", { sagaId: "saga-1", decision: "denied", surface: "chat" });
    expect(res?.status).toBe(200);
    expect(sentEvents[0].payload).toEqual({
      sagaId: "saga-1",
      decision: "denied",
      deciderLogin: "u1login",
      surface: "chat",
    });
  });

  it("returns 409 superseded with the winner for an already-decided gate", async () => {
    const { env } = envFor({
      mockD1: await plantAuditRows([], [decidedEvent("saga-9", "slack")]),
      sagaGet: async () => runningSagaInstance([]),
    });
    const res = await postDecision(env, "u1login", { sagaId: "saga-9", decision: "approved" });
    expect(res?.status).toBe(409);
    expect((await res!.json()) as unknown).toEqual({ accepted: false, superseded: true, decidedBy: "slack" });
  });

  it("returns 404 for a foreign gate (no cross-user leak) and for a never-prompted gate", async () => {
    const { env } = envFor({
      mockD1: await plantAuditRows([promptedEvent("saga-3", "other")], []),
      sagaGet: async () => runningSagaInstance([]),
    });
    const foreign = await postDecision(env, "u1login", { sagaId: "saga-3", decision: "approved" });
    expect(foreign?.status).toBe(404);
    const never = await postDecision(env, "u1login", { sagaId: "saga-never", decision: "approved" });
    expect(never?.status).toBe(404);
  });

  it("returns 409 when the instance completed between the pending check and delivery", async () => {
    const { env } = envFor({
      mockD1: await plantAuditRows([promptedEvent("saga-1", "u1login")], []),
      sagaGet: async () => ({
        status: async () => ({ status: "complete", output: { decidingSurface: "chat" } }),
        sendEvent: async () => {
          throw new Error("must not send to a complete instance");
        },
      }),
    });
    const res = await postDecision(env, "u1login", { sagaId: "saga-1", decision: "approved" });
    expect(res?.status).toBe(409);
    expect((await res!.json()) as unknown).toEqual({ accepted: false, superseded: true, decidedBy: "chat" });
  });

  it("returns 503 when SAGA_WORKFLOW is unbound (delivery must never silently drop)", async () => {
    const { env } = envFor({
      mockD1: await plantAuditRows([promptedEvent("saga-1", "u1login")], []),
    });
    const res = await postDecision(env, "u1login", { sagaId: "saga-1", decision: "approved" });
    expect(res?.status).toBe(503);
  });

  it("returns null for a non-matching path", async () => {
    const { env } = envFor({ mockD1: await plantAuditRows([], []) });
    const req = new Request("https://agent.internal/api/saga/other");
    const res = await handleSagaJourneyRoutes(req, new URL(req.url), "/api/saga/other", env, "u1login");
    expect(res).toBeNull();
  });
});

/**
 * Issue #7491 — the Worker schedules host-unavailable error renders
 * as an AOP coded message, never as a raw sentence.
 *
 * The banner the user saw live ("Schedule action failed — Durable
 * Object agent storage is not available in the Worker schedules
 * handler ... (#7007)") came from two breaks: the throw sites in
 * workerSchedulesContext.ts threw a plain Error with the sentence
 * hardcoded (no outcome code), and the Schedules panels rendered
 * the caught message verbatim. This pin covers the fixed chain end
 * to end:
 * - the throw sites throw a typed BusinessError carrying
 *   FAILURE_SCHEDULE_WORKER_HOST_UNAVAILABLE;
 * - the trigger routes answer the catalog-coded response
 *   ({code, message, retryable}, 503) with no raw sentence in it;
 * - the client helper renders codedMessage(code) for a failure
 *   carrying a resolvable code, and null otherwise.
 *
 * The existing #7007 pins (tests/api_schedules_list_worker_7007.test.ts)
 * still assert the error text matches /live agent host/ and
 * /not available in the Worker schedules handler/ — the catalog
 * businessMessage carries both phrases, so those pins stay green.
 */
import { describe, expect, it, vi, beforeEach } from "vitest";
vi.mock("@cloudflare/ai-chat", () => ({ AIChatAgent: class MockAIChatAgent {} }));
vi.mock("agents", () => ({ routeAgentRequest: async () => null, Agent: class MockAgent {} }));
vi.mock("agents/mcp", () => ({ McpAgent: class MockMcpAgent {} }));
vi.mock("agents/x402", () => ({ withX402: (cls: any) => cls }));
// @scalar/hono-api-reference mock retained cleanly below.
vi.mock("@scalar/hono-api-reference", () => ({
  Scalar: () => async () => new Response("ok"),
}));

import worker from "../src/server";
import type { Env } from "../src/types";
import { makeFakeSessionStore } from "./fake-session-store";
import { MockD1Database } from "./mock-d1";
import { seedD1Session } from "./d1-session-seed";
import { BusinessError, codedMessage, resolveOutcome } from "../src/outcomes/outcomeAspects";
import { serviceCodedMessage } from "../src/client/jobsApi";

const CODE = "FAILURE_SCHEDULE_WORKER_HOST_UNAVAILABLE";
const SESSION_ID = "0d9a7491-1c2b-4e3f-8a5b-000000000001";

describe("#7491 Worker schedules host-unavailable error is catalog-coded", () => {
  let env: Env;

  beforeEach(async () => {
    const d1 = new MockD1Database();
    const { namespace: sessionStoreNs } = makeFakeSessionStore();
    // #6989: sessions live on D1 now — seed the fixed session id there
    // (the DO fake's session rows are never read) and bind AGENT_DB.
    await seedD1Session(d1 as unknown as D1Database, SESSION_ID, {
      githubLogin: "alice",
      userLogin: "alice",
    });
    const dispatched: string[] = [];
    const doStub = (label: string) => ({
      idFromName: (name: string) => `${label}:${name}`,
      get: (id: string) => ({
        fetch: async (req: Request) => {
          dispatched.push(`${id}:${new URL(req.url).pathname}`);
          return Response.json({ ok: true, runs: [] });
        },
      }),
    });
    env = {
      SESSION_STORE: sessionStoreNs,
      AGENT_DB: d1,
      ORCHESTRATOR_AGENT: doStub("ORCH"),
      SCHEDULED_AGENT: doStub("SCHED"),
    } as unknown as Env;
  });

  const authedPost = (path: string, body: Record<string, unknown>) =>
    new Request(`https://app.example.com${path}`, {
      method: "POST",
      headers: {
        Cookie: `session_id=${SESSION_ID}`,
        "X-CSRF-Token": "csrf-test-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });

  it("POST /api/schedules/trigger-screen answers the coded 503, never the raw sentence", async () => {
    const res = await worker.fetch(authedPost("/api/schedules/trigger-screen", {}), env);
    expect(res.status).toBe(503);
    const body = (await res.json()) as { code?: string; message?: string; retryable?: boolean; error?: string };
    expect(body.code).toBe(CODE);
    expect(body.message).toBe(resolveOutcome(CODE).businessMessage);
    expect(body.retryable).toBe(false);
    expect(body.error).toBeUndefined();
    expect(JSON.stringify(body)).not.toContain("Durable Object agent storage is not available");
    expect(JSON.stringify(body)).not.toContain("#7007");
  });

  it("POST /api/schedules/trigger-options-analysis answers the same coded 503", async () => {
    const res = await worker.fetch(authedPost("/api/schedules/trigger-options-analysis", {}), env);
    expect(res.status).toBe(503);
    const body = (await res.json()) as { code?: string; message?: string; retryable?: boolean; error?: string };
    expect(body.code).toBe(CODE);
    expect(body.message).toBe(resolveOutcome(CODE).businessMessage);
    expect(body.retryable).toBe(false);
    expect(body.error).toBeUndefined();
    expect(JSON.stringify(body)).not.toContain("Durable Object agent storage is not available");
  });
});

describe("#7491 throw sites carry the catalog code", () => {
  it("the stubs and the agentCtx proxy throw BusinessError with the code", async () => {
    const { createWorkerSchedulesRouteContext } = await import(
      "../src/server/routes/workerSchedulesContext"
    );
    const d1 = new MockD1Database();
    const ctx = createWorkerSchedulesRouteContext({
      env: { AGENT_DB: d1 } as unknown as Env,
      userLogin: "alice",
      audit: () => {},
    });
    await expect(ctx.autonomousMarketScreen()).rejects.toMatchObject({
      name: "BusinessError",
      code: CODE,
    });
    await expect(ctx.autoRenewETradeTokens()).rejects.toMatchObject({
      name: "BusinessError",
      code: CODE,
    });
    await expect(ctx.cancelSchedule("x")).rejects.toMatchObject({
      name: "BusinessError",
      code: CODE,
    });
    let caught: unknown;
    try {
      (ctx.agentCtx as unknown as { storage: unknown }).storage;
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(BusinessError);
    expect((caught as BusinessError).code).toBe(CODE);
  });

  it("codedMessage renders [CODE] business message for the code", () => {
    const resolved = resolveOutcome(CODE);
    expect(resolved.entry).not.toBeNull();
    expect(codedMessage(CODE)).toBe(`[${CODE}] ${resolved.businessMessage}`);
  });
});

describe("#7491 serviceCodedMessage (#7491)", () => {
  it("returns the coded message when the failure carries a resolvable code", () => {
    const err = new Error("unused") as Error & { data?: unknown };
    err.data = { code: CODE, message: "bare business message", retryable: false };
    expect(serviceCodedMessage(err)).toBe(codedMessage(CODE));
  });

  it("returns null when the code does not resolve, or there is no code", () => {
    const unknownCode = new Error("unused") as Error & { data?: unknown };
    unknownCode.data = { code: "NOPE_999", message: "some message" };
    expect(serviceCodedMessage(unknownCode)).toBeNull();
    const noCode = new Error("unused") as Error & { data?: unknown };
    noCode.data = { error: "raw sentence" };
    expect(serviceCodedMessage(noCode)).toBeNull();
    expect(serviceCodedMessage(new Error("Failed to fetch"))).toBeNull();
    expect(serviceCodedMessage(null)).toBeNull();
    expect(serviceCodedMessage(undefined)).toBeNull();
  });
});

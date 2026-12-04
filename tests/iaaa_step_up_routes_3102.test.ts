/**
 * Issue #3102 (#945 Q4) — step-up windows enforced at the route, not
 * just configured. TDD Red-first.
 *
 * Worker-fetch deny tests via the fake session store: a wired session
 * whose authentication is 60 minutes old (stale for every Q4 window)
 * must get 403 + the step-up message on each gated route, before any
 * grant/export/mint work happens. Allow boundaries are proven per
 * action in tests/iaaa_step_up_actions.test.ts; the grant positive
 * control below proves a fresh session passes the gate (it then
 * fails the PDP deny, a different message, because the caller holds
 * no role:assign — the gate is not what stopped it).
 *
 * Each case uses a distinct session id: the worker caches sessions
 * in-isolate, and a reused id would serve the first case's session
 * to later cases.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { makeFakeSessionStore } from "./fake-session-store";
import { MockD1Database } from "./mock-d1";
import { seedD1Session } from "./d1-session-seed";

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

import worker from "../src/server";
import type { Env } from "../src/types";
import { wiredMembershipStore } from "../src/security/session";
import { createKvBootstrapProposalStore } from "../src/security/bootstrapProposals";
import { createBootstrapProposal } from "../src/security/bootstrapProposals";
import {
  createD1BootstrapProposalKv,
  createD1ProposalsDb,
} from "../src/data/d1ProposalsAdapter";

const NOW = () => Date.now();
const HOUR = 60 * 60 * 1000;

async function makeEnv() {
  const { namespace } = makeFakeSessionStore();
  // #6989: sessions live on D1 now — the env binds a working
  // AGENT_DB and seedWired seeds sessions there (the DO fake's
  // session rows are never read). Memberships live on D1 since
  // #7036, and bootstrap proposals since #7143 — both seed via
  // their D1 adapters, never the DO fake.
  const d1 = new MockD1Database();
  const env: any = {
    AGENT_DB: d1 as unknown as D1Database,
    SESSION_STORE: namespace,
    IAAA_WIRING_ENABLED: "1",
  };
  return { env: env as Env, d1 };
}

async function seedWired(
  d1: MockD1Database,
  id: string,
  login: string,
  internalUserId: string,
  authAgeMs: number,
) {
  const now = NOW();
  await seedD1Session(d1 as unknown as D1Database, id, {
    githubLogin: login,
    githubAvatar: "",
    githubName: login,
    createdAt: now - HOUR,
    firstCreatedAt: now - HOUR,
    internalUserId,
    providerIssuer: "https://github.com",
    providerSubject: "42",
    authTimeMs: now - authAgeMs,
    lastActivityMs: now - 60_000,
    sessionVersion: 1,
  });
}

const req = (
  path: string,
  opts: { method?: string; cookie?: string; body?: unknown } = {},
) =>
  new Request(`https://agent.test${path}`, {
    method: opts.method || "GET",
    headers: {
      // Q5 slice: cookie-authenticated test requests carry the CSRF token a real client sends.
      ...(opts.cookie ? { Cookie: `session_id=${opts.cookie}; csrf_token=csrf-test-token`, "X-CSRF-Token": "csrf-test-token" } : {}),
      ...(opts.body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });

const STEP_UP = /Step-up authentication required/;

describe("step-up gates at routes (#3102, #945 Q4)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("POST /api/api-keys with 60-minute-old auth → 403 step-up, nothing minted", async () => {
    const { env, d1 } = await makeEnv();
    await seedWired(d1, "0d9a3102-1c2b-4e3f-8a5b-310200000001", "octocat-mint", "user-mint", HOUR);
    const res = await worker.fetch(
      req("/api/api-keys", { method: "POST", cookie: "0d9a3102-1c2b-4e3f-8a5b-310200000001", body: { label: "x" } }),
      env,
    );
    expect(res.status).toBe(403);
    expect(await res.text()).toMatch(STEP_UP);
  });

  it("POST /api/iaaa/role-grants/grant with 60-minute-old auth → 403 step-up, before obligations", async () => {
    const { env, d1 } = await makeEnv();
    await seedWired(d1, "0d9a3102-1c2b-4e3f-8a5b-310200000002", "octocat-grant", "user-grant", HOUR);
    const res = await worker.fetch(
      req("/api/iaaa/role-grants/grant", {
        method: "POST",
        cookie: "0d9a3102-1c2b-4e3f-8a5b-310200000002",
        body: { internalUserId: "target-1", role: "platform-admin" },
      }),
      env,
    );
    expect(res.status).toBe(403);
    expect(await res.text()).toMatch(STEP_UP);
  });

  it("POST /api/iaaa/membership/grant with 60-minute-old auth → 403 step-up, before obligations", async () => {
    const { env, d1 } = await makeEnv();
    await seedWired(d1, "0d9a3102-1c2b-4e3f-8a5b-310200000003", "octocat-mem", "user-mem", HOUR);
    const res = await worker.fetch(
      req("/api/iaaa/membership/grant", {
        method: "POST",
        cookie: "0d9a3102-1c2b-4e3f-8a5b-310200000003",
        body: {
          internalUserId: "target-1",
          roleBindings: [{ role: "member", scope: "tenant" }],
        },
      }),
      env,
    );
    expect(res.status).toBe(403);
    expect(await res.text()).toMatch(STEP_UP);
  });

  it("POST /api/iaaa/role-grants/grant with a LOGIN target and 60-minute-old auth → 403 step-up, never a 400 that names the login", async () => {
    // #6164 (A2) resolves a login target to its internal id. An
    // unresolvable login must answer AFTER this gate: the gate answers
    // to the session, so a stale caller never learns whether a login
    // exists (#3102's ordering rule, applied to the new resolution).
    const { env, d1 } = await makeEnv();
    await seedWired(d1, "0d9a3102-1c2b-4e3f-8a5b-31020000000a", "octocat-login", "user-login", HOUR);
    const res = await worker.fetch(
      req("/api/iaaa/role-grants/grant", {
        method: "POST",
        cookie: "0d9a3102-1c2b-4e3f-8a5b-31020000000a",
        body: { login: "no-such-login", role: "platform-admin" },
      }),
      env,
    );
    expect(res.status).toBe(403);
    const text = await res.text();
    expect(text).toMatch(STEP_UP);
    expect(text).not.toMatch(/No internal user id found/);
  });

  it("POST /api/iaaa/membership/grant with a LOGIN target and 60-minute-old auth → 403 step-up, never a 400 that names the login", async () => {
    const { env, d1 } = await makeEnv();
    await seedWired(d1, "0d9a3102-1c2b-4e3f-8a5b-31020000000b", "octocat-login2", "user-login2", HOUR);
    const res = await worker.fetch(
      req("/api/iaaa/membership/grant", {
        method: "POST",
        cookie: "0d9a3102-1c2b-4e3f-8a5b-31020000000b",
        body: { login: "no-such-login", roleBindings: [{ role: "member", scope: "tenant" }] },
      }),
      env,
    );
    expect(res.status).toBe(403);
    const text = await res.text();
    expect(text).toMatch(STEP_UP);
    expect(text).not.toMatch(/No internal user id found/);
  });

  it("GET /api/privacy/export with 60-minute-old auth → 403 step-up, no payload built", async () => {
    const { env, d1 } = await makeEnv();
    await seedWired(d1, "0d9a3102-1c2b-4e3f-8a5b-310200000004", "octocat-export", "user-export", HOUR);
    const res = await worker.fetch(
      req("/api/privacy/export", { method: "GET", cookie: "0d9a3102-1c2b-4e3f-8a5b-310200000004" }),
      env,
    );
    expect(res.status).toBe(403);
    expect(await res.text()).toMatch(STEP_UP);
  });

  it("POST /api/iaaa/bootstrap-proposals/approve with 60-minute-old auth → 403 step-up, approval not stored", async () => {
    const { env, d1 } = await makeEnv();
    await seedWired(d1, "0d9a3102-1c2b-4e3f-8a5b-310200000005", "octocat-boot", "user-boot", HOUR);
    const now = NOW();
    await wiredMembershipStore(env).put({
      membershipId: "mem-boot-1",
      internalUserId: "user-boot",
      tenantId: "platform",
      roleBindings: [
        { role: "platform-admin", scope: "platform", grantedBy: "system:bootstrap-genesis" },
      ],
      createdBy: "system:bootstrap-genesis",
      createdAtMs: now - HOUR,
    });
    const created = createBootstrapProposal({
      proposer: "proposer-1",
      action: "add",
      identifier: "platform:123e4567-e89b-12d3-a456-426614174001",
      reason: "Q4 route test proposal",
      nowMs: now,
    });
    if (!created.ok) throw new Error(`proposal setup failed: ${created.error}`);
    // #7143: bootstrap proposals live on D1 — seed via the D1
    // adapter (the route loads the proposal from D1 before the
    // step-up gate, so a DO-fake seed reads as "not found" / 404).
    await createKvBootstrapProposalStore(
      createD1BootstrapProposalKv(createD1ProposalsDb(d1 as unknown as D1Database)),
    ).putProposal(created.proposal);
    const res = await worker.fetch(
      req("/api/iaaa/bootstrap-proposals/approve", {
        method: "POST",
        cookie: "0d9a3102-1c2b-4e3f-8a5b-310200000005",
        body: { proposalId: created.proposal.proposalId },
      }),
      env,
    );
    expect(res.status).toBe(403);
    expect(await res.text()).toMatch(STEP_UP);
  });

  it("positive control: fresh auth passes the gate on role-grants/grant (then fails the PDP deny, a different message)", async () => {
    const { env, d1 } = await makeEnv();
    await seedWired(d1, "0d9a3102-1c2b-4e3f-8a5b-310200000006", "octocat-fresh", "user-fresh", 60_000);
    const res = await worker.fetch(
      req("/api/iaaa/role-grants/grant", {
        method: "POST",
        cookie: "0d9a3102-1c2b-4e3f-8a5b-310200000006",
        body: { internalUserId: "target-1", role: "platform-admin" },
      }),
      env,
    );
    const text = await res.text();
    expect(res.status).toBe(403);
    expect(text).toMatch(/grant denied/);
    expect(text).not.toMatch(STEP_UP);
  });
});

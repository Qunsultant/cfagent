import { describe, it, expect, vi, afterEach } from "vitest";
import { makeFakeSessionStore } from "./fake-session-store";
import { MockD1Database } from "./mock-d1";
import { seedD1Session } from "./d1-session-seed";
import { createD1MembershipDb, D1GenesisMarkerStore, D1MembershipStore } from "../src/data/d1MembershipAdapter";

// Same worker-fetch harness pattern as tests/iaaa_login_routes.test.ts.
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
import { createD1AuditDb, ensureIaaaAuditSchema } from "../src/data/d1AuditAdapter";

/**
 * #945 IAAA-UI v1 (read-only) — GET /api/iaaa/overview route gating.
 *
 * Fail-closed, server-side: unauthenticated → 401; legacy session or
 * wired non-admin → 403 with NO data; platform-admin wired session →
 * 200 with the overview shape. The route is GET-only and performs no
 * store write of any kind.
 */
const NOW = Date.now();
const ADMIN_SESSION = "0d9a3120-1c2b-4e3f-8a5b-312000000001";
const USER_SESSION = "0d9a3120-1c2b-4e3f-8a5b-312000000002";
const LEGACY_SESSION = "0d9a3120-1c2b-4e3f-8a5b-312000000003";
const ADMIN_ID = "11111111-1111-4111-8111-111111111111";
const USER_ID = "22222222-2222-4222-8222-222222222222";

async function makeEnv() {
  const { namespace, seed } = makeFakeSessionStore();
  const wired = (internalUserId: string) => ({
    githubLogin: `user-${internalUserId.slice(0, 8)}`,
    githubName: "Test User",
    githubAvatar: "",
    createdAt: NOW,
    internalUserId,
    providerIssuer: "https://github.com",
    providerSubject: "12345",
    authTimeMs: NOW,
    lastActivityMs: NOW,
    sessionVersion: 1,
  });
  // #6989: sessions live on D1 now — seed the three session rows
  // there and bind AGENT_DB (the DO fake's session rows are never
  // read). #7036: memberships and the genesis marker live on D1
  // now too — seed them there (the DO fake's membership and marker
  // rows are never read). #7080: audit lives on D1 now too — seed
  // the events into the D1 audit table below.
  const d1 = new MockD1Database();
  const membershipDb = createD1MembershipDb(d1 as unknown as D1Database);
  const memberships = new D1MembershipStore(membershipDb);
  await seedD1Session(d1 as unknown as D1Database, ADMIN_SESSION, wired(ADMIN_ID));
  await seedD1Session(d1 as unknown as D1Database, USER_SESSION, wired(USER_ID));
  await seedD1Session(d1 as unknown as D1Database, LEGACY_SESSION, {
    githubLogin: "legacy-user",
    githubName: "Legacy",
    githubAvatar: "",
    createdAt: NOW,
  });
  // Membership records + per-user index (Kv membership store layout).
  seed("sessions", "iaaa-membership:m-admin-1", {
    membershipId: "m-admin-1",
    internalUserId: ADMIN_ID,
    tenantId: "primary",
    roleBindings: [
      { role: "platform-admin", scope: "platform", grantedBy: "system:bootstrap-genesis" },
    ],
    createdBy: "system:bootstrap-genesis",
    createdAtMs: NOW - 1000,
  });
  seed("sessions", `iaaa-membership:user:${ADMIN_ID}`, ["m-admin-1"]);
  seed("sessions", "iaaa-membership:m-user-1", {
    membershipId: "m-user-1",
    internalUserId: USER_ID,
    tenantId: "primary",
    roleBindings: [{ role: "tenant-admin", scope: "tenant", grantedBy: "system:bootstrap" }],
    createdBy: "system:bootstrap",
    createdAtMs: NOW - 1000,
  });
  seed("sessions", `iaaa-membership:user:${USER_ID}`, ["m-user-1"]);
  await memberships.put({
    membershipId: "m-admin-1", internalUserId: ADMIN_ID, tenantId: "primary",
    roleBindings: [{ role: "platform-admin", scope: "platform", grantedBy: "system:bootstrap-genesis" }],
    createdBy: "system:bootstrap-genesis", createdAtMs: NOW - 1000,
  });
  await memberships.put({
    membershipId: "m-user-1", internalUserId: USER_ID, tenantId: "primary",
    roleBindings: [{ role: "tenant-admin", scope: "tenant", grantedBy: "system:bootstrap" }],
    createdBy: "system:bootstrap", createdAtMs: NOW - 1000,
  });
  await new D1GenesisMarkerStore(membershipDb).put({
    tenantId: "primary", internalUserId: ADMIN_ID, grantedTo: ADMIN_ID,
    roles: ["platform-admin"], claimedAtMs: NOW - 1000,
  });
  // #7080: audit lives on D1 now — seed the two events into the
  // D1 audit table (the same event JSON as the old DO-fake seed,
  // so the id/correlationId pins below still hold).
  const auditDb = createD1AuditDb(d1 as unknown as D1Database);
  await ensureIaaaAuditSchema(auditDb);
  const auditEvents = [
    {
      id: "evt-1",
      timestamp: NOW - 1000,
      type: "auth.login.success",
      actorPrincipalId: ADMIN_ID,
      actorType: "user",
      initiatingPrincipalId: ADMIN_ID,
      tenantId: "primary",
      correlationId: "corr-1",
      action: "auth.login",
      decision: "allow",
      policyVersion: "iaaa-1",
      outcome: "success",
      previousEventHash: null,
      eventHash: "hash-1",
    },
    {
      id: "evt-2",
      timestamp: NOW - 500,
      type: "auth.login.success",
      actorPrincipalId: USER_ID,
      actorType: "user",
      initiatingPrincipalId: USER_ID,
      tenantId: "other-tenant",
      correlationId: "corr-2",
      action: "auth.login",
      decision: "allow",
      policyVersion: "iaaa-1",
      outcome: "success",
      previousEventHash: "hash-1",
      eventHash: "hash-2",
    },
  ];
  for (let i = 0; i < auditEvents.length; i++) {
    const e = auditEvents[i];
    await d1
      .prepare(
        "INSERT INTO iaaa_audit_events (seq, event_json, prev_hash, event_hash, created_at_ms, tenant_id, actor_id, action) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .bind(i + 1, JSON.stringify(e), e.previousEventHash, e.eventHash, e.timestamp, e.tenantId, e.actorPrincipalId, e.action)
      .run();
  }
  seed("sessions", "iaaa-bootstrap:platform-genesis:primary", JSON.stringify({ grantedTo: ADMIN_ID }));
  const env: any = {
    AGENT_DB: d1 as unknown as D1Database,
    SESSION_STORE: namespace,
    ORCHESTRATOR_AGENT: {
      idFromName: (name: string) => name,
      get: () => ({ fetch: async () => Response.json({ ok: true }) }),
    },
    APP_NAME: "Test Agent",
    APP_BASE_URL: "https://agent.test",
    IAAA_WIRING_ENABLED: "1",
    IAAA_ENABLED_PROVIDERS: "github",
  };
  return env as Env;
}

const req = (path: string, opts: { method?: string; cookie?: string } = {}) =>
  new Request(`https://agent.openaimp.com${path}`, {
    method: opts.method || "GET",
    // Issue #7387: model a real same-origin browser — Origin +
    // Sec-Fetch-Site on mutations, no token header (retired).
    headers: opts.cookie
      ? {
          Cookie: `session_id=${opts.cookie}`,
          Origin: "https://agent.openaimp.com",
          "Sec-Fetch-Site": "same-origin",
        }
      : {},
  });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("GET /api/iaaa/overview gating", () => {
  it("unauthenticated → 401", async () => {
    const res = await worker.fetch(req("/api/iaaa/overview"), await makeEnv());
    expect(res.status).toBe(401);
  });

  it("legacy session (no internalUserId) → 403, no data", async () => {
    const res = await worker.fetch(req("/api/iaaa/overview", { cookie: LEGACY_SESSION }), await makeEnv());
    expect(res.status).toBe(403);
    const body = (await res.json()) as Record<string, unknown>;
    expect("memberships" in body).toBe(false);
    expect("recentAuditEvents" in body).toBe(false);
  });

  it("wired non-admin session → 403, no data", async () => {
    const res = await worker.fetch(req("/api/iaaa/overview", { cookie: USER_SESSION }), await makeEnv());
    expect(res.status).toBe(403);
    const body = (await res.json()) as Record<string, unknown>;
    expect("memberships" in body).toBe(false);
    expect("recentAuditEvents" in body).toBe(false);
  });

  it("wired platform-admin session → 200 with the overview shape", async () => {
    const res = await worker.fetch(req("/api/iaaa/overview", { cookie: ADMIN_SESSION }), await makeEnv());
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, any>;
    expect(body.tenantId).toBe("primary");
    expect(body.callerInternalUserId).toBe(ADMIN_ID);
    expect(body.memberships).toHaveLength(1);
    expect(body.memberships[0].roleBindings[0].role).toBe("platform-admin");
    expect(body.genesis.platformGenesisOccurred).toBe(true);
    // Only the resolved tenant's events, newest first.
    expect(body.recentAuditEvents).toHaveLength(1);
    expect(body.recentAuditEvents[0].id).toBe("evt-1");
    expect(body.recentAuditEvents[0].correlationId).toBe("corr-1");
  });

  it("non-GET → 405", async () => {
    const res = await worker.fetch(
      req("/api/iaaa/overview", { method: "POST", cookie: ADMIN_SESSION }),
      await makeEnv(),
    );
    expect(res.status).toBe(405);
  });
});

describe("GET /api/iaaa/overview adminCounts (#2173)", () => {
  it("platform-admin 200 carries system-wide counts with a per-tenant breakdown summing to the total", async () => {
    const res = await worker.fetch(req("/api/iaaa/overview", { cookie: ADMIN_SESSION }), await makeEnv());
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, any>;
    // Seeds: ADMIN holds platform-admin in primary; USER holds
    // tenant-admin in primary. No other memberships exist.
    expect(body.adminCounts.platformAdmins).toBe(1);
    expect(body.adminCounts.tenantAdminsTotal).toBe(1);
    expect(body.adminCounts.tenantAdminsByTenant).toEqual([{ tenantId: "primary", count: 1 }]);
    const sum = body.adminCounts.tenantAdminsByTenant.reduce(
      (acc: number, row: { count: number }) => acc + row.count,
      0,
    );
    expect(sum).toBe(body.adminCounts.tenantAdminsTotal);
    // Counts only: no member identities in the counts field.
    expect(JSON.stringify(body.adminCounts)).not.toContain(ADMIN_ID);
    expect(JSON.stringify(body.adminCounts)).not.toContain(USER_ID);
  });

  it("wired non-admin 403 carries no counts", async () => {
    const res = await worker.fetch(req("/api/iaaa/overview", { cookie: USER_SESSION }), await makeEnv());
    expect(res.status).toBe(403);
    const body = (await res.json()) as Record<string, unknown>;
    expect("adminCounts" in body).toBe(false);
  });
});

// @vitest-environment node
/**
 * Issue #6935 slice 4 (D18) — the admin tenant-queues handler reads
 * memberships + sessions from D1 through its PRODUCTION defaults
 * (no test seams injected): memberships via D1MembershipStore.listAll(),
 * sessions via the D1 session listing, aliases via the D1 alias KvLike,
 * and the caller check via wiredMembershipStore.
 *
 * The env carries a poisoned SESSION_STORE binding: any touch of the
 * SessionStore DO throws, so a green run proves the defaults never
 * read the DO. The MockD1Database harness is the one from
 * tests/iaaa_memberships_d1_7036.test.ts.
 */
import { describe, expect, it, vi } from "vitest";
import { initTestD1Sqlite } from "./mock-d1";
import { DatabaseSync } from "node:sqlite";
import { handleAdminTenantQueueRoutes } from "../src/server/routes/handlers/adminTenantQueues";
import {
  createD1MembershipDb,
  D1MembershipStore,
  ensureIaaaMembershipsSchema,
} from "../src/data/d1MembershipAdapter";
import {
  createD1SessionDb,
  D1LoginAliasStore,
  D1SessionStore,
  ensureIaaaSessionsSchema,
} from "../src/data/d1SessionAdapter";
import type { Membership } from "../src/security/authorization";
import type { Env, SessionData } from "../src/types";

/** Minimal D1Database stand-in over node:sqlite (the foundation tests' double). */
class MockD1Database {
  readonly sqlite = new DatabaseSync(":memory:");
  constructor() {
    initTestD1Sqlite(this.sqlite);
  }
  prepare(sql: string) {
    const db = this.sqlite;
    return {
      bind(...params: unknown[]) {
        return {
          async run() {
            const info = db.prepare(sql).run(...(params as never[]));
            return {
              success: true,
              meta: { changes: info.changes, last_row_id: info.lastInsertRowid },
              results: [],
            };
          },
          async all() {
            return { results: db.prepare(sql).all(...(params as never[])) };
          },
          async first() {
            return db.prepare(sql).get(...(params as never[])) ?? null;
          },
          async raw() {
            return db
              .prepare(sql)
              .all(...(params as never[]))
              .map((row: Record<string, unknown>) => Object.values(row));
          },
        };
      },
    };
  }
  async batch(statements: Array<{ run: () => Promise<unknown> }>) {
    const results: unknown[] = [];
    this.sqlite.exec("BEGIN");
    try {
      for (const stmt of statements) results.push(await stmt.run());
      this.sqlite.exec("COMMIT");
    } catch (err) {
      this.sqlite.exec("ROLLBACK");
      throw err;
    }
    return results;
  }
}

const T0 = Date.parse("2026-11-29T12:00:00.000Z");

function membership(
  membershipId: string,
  internalUserId: string,
  tenantId: string,
  role: Membership["roleBindings"][number]["role"],
  scope: Membership["roleBindings"][number]["scope"],
): Membership {
  return {
    membershipId,
    internalUserId,
    tenantId,
    roleBindings: [{ role, scope, grantedBy: "test" }],
    createdBy: "test",
    createdAtMs: T0,
  };
}

function sessionData(
  githubLogin: string,
  internalUserId: string,
): SessionData {
  return {
    githubLogin,
    githubAvatar: "https://example.invalid/avatar.png",
    githubName: githubLogin,
    createdAt: T0,
    firstCreatedAt: T0,
    internalUserId,
    providerIssuer: "https://github.com",
    providerSubject: "82253453",
    authTimeMs: T0,
    lastActivityMs: T0,
    sessionVersion: 1,
  };
}

async function seedD1() {
  const d1 = new MockD1Database();
  const membershipDb = createD1MembershipDb(d1 as unknown as D1Database);
  const sessionDb = createD1SessionDb(d1 as unknown as D1Database);
  await ensureIaaaMembershipsSchema(membershipDb);
  await ensureIaaaSessionsSchema(sessionDb);
  const memberships = new D1MembershipStore(membershipDb);
  const sessions = new D1SessionStore(sessionDb);
  const aliases = new D1LoginAliasStore(sessionDb);

  // Caller: platform admin (primary). Members: alice + ghost in
  // tenant-a, bob in tenant-b, nobody in tenant-c.
  await memberships.put(
    membership(
      "11111111-1111-4111-8111-111111111111",
      "user-admin",
      "primary",
      "platform-admin",
      "platform",
    ),
  );
  await memberships.put(
    membership(
      "22222222-2222-4222-8222-222222222222",
      "user-alice",
      "tenant-a",
      "member",
      "tenant",
    ),
  );
  await memberships.put(
    membership(
      "33333333-3333-4333-8333-333333333333",
      "user-ghost",
      "tenant-a",
      "member",
      "tenant",
    ),
  );
  await memberships.put(
    membership(
      "44444444-4444-4444-8444-444444444444",
      "user-bob",
      "tenant-b",
      "member",
      "tenant",
    ),
  );
  await memberships.put(
    membership(
      "55555555-5555-4555-8555-555555555555",
      "user-nobody",
      "tenant-c",
      "member",
      "tenant",
    ),
  );

  // Aliases for admin, alice, bob (login: + user: rows). Ghost and
  // nobody have no alias record.
  for (const [login, userId] of [
    ["admin", "user-admin"],
    ["alice", "user-alice"],
    ["bob", "user-bob"],
  ] as const) {
    await aliases.record({
      aliasKey: `iaaa-alias:login:${login}`,
      internalUserId: userId,
      kind: "login",
      createdAtMs: T0,
    });
    await aliases.record({
      aliasKey: `iaaa-alias:user:${userId}`,
      internalUserId: userId,
      kind: "user",
      createdAtMs: T0,
    });
  }

  // Live sessions for alice and bob (ghost and nobody have none).
  await sessions.create(sessionData("alice", "user-alice"));
  await sessions.create(sessionData("bob", "user-bob"));

  // Poisoned SESSION_STORE: any DO touch throws instead of answering.
  const poison = new Proxy(
    {},
    {
      get(_target, prop) {
        throw new Error(
          `SESSION_STORE must not be touched by the D1 defaults (accessed ${String(prop)})`,
        );
      },
    },
  );
  const env = {
    AGENT_DB: d1 as unknown as D1Database,
    SESSION_STORE: poison,
  } as unknown as Env;
  const audit = vi.fn();
  const ctx: Parameters<typeof handleAdminTenantQueueRoutes>[2] = {
    env,
    audit,
  };
  return { ctx, audit };
}

function call(
  ctx: Parameters<typeof handleAdminTenantQueueRoutes>[2],
  path: string,
  init: RequestInit & { login?: string } = {},
) {
  const { login, ...rest } = init;
  const headers = new Headers(rest.headers as HeadersInit | undefined);
  if (login !== undefined) headers.set("x-user-login", login);
  const req = new Request(`https://agent.internal${path}`, {
    ...rest,
    headers,
  });
  return handleAdminTenantQueueRoutes(
    undefined,
    undefined,
    ctx,
    req,
    new URL(req.url),
    new URL(req.url).pathname,
    "session",
  );
}

describe("admin tenant queues read D1 by default (#6935 slice 4, D18)", () => {
  it("list returns tenants from D1 memberships", async () => {
    const { ctx } = await seedD1();
    const res = await call(ctx, "/api/admin/tenants", {
      login: "admin",
      method: "GET",
    });
    expect(res?.status).toBe(200);
    const body = (await res?.json()) as {
      tenants: Array<{ tenantId: string; memberCount: number }>;
    };
    expect(body.tenants).toEqual([
      { tenantId: "primary", memberCount: 1 },
      { tenantId: "tenant-a", memberCount: 2 },
      { tenantId: "tenant-b", memberCount: 1 },
      { tenantId: "tenant-c", memberCount: 1 },
    ]);
  });

  it("resolve maps a tenant to logins from D1 alias + D1 session records", async () => {
    const { ctx } = await seedD1();
    const res = await call(ctx, "/api/admin/tenants/tenant-a/queues/resolve", {
      login: "admin",
      method: "POST",
    });
    expect(res?.status).toBe(200);
    const body = (await res?.json()) as {
      resolvedLogins: string[];
      unmappedMembers: string[];
      members: Array<{
        internalUserId: string;
        logins: string[];
        unmapped: boolean;
      }>;
    };
    expect(body.resolvedLogins).toEqual(["alice"]);
    expect(body.unmappedMembers).toEqual(["user-ghost"]);
    expect(
      body.members.find((m) => m.internalUserId === "user-alice"),
    ).toEqual({ internalUserId: "user-alice", logins: ["alice"], unmapped: false });
    expect(
      body.members.find((m) => m.internalUserId === "user-ghost"),
    ).toEqual({ internalUserId: "user-ghost", logins: [], unmapped: true });
  });

  it("resolve maps a member with a session but no alias from the session record", async () => {
    const { ctx } = await seedD1();
    // Carol has a live D1 session but no alias record: the session
    // leg alone must resolve her.
    const d1 = ctx.env.AGENT_DB as unknown as D1Database;
    const membershipDb = createD1MembershipDb(d1);
    const sessionDb = createD1SessionDb(d1);
    await new D1MembershipStore(membershipDb).put(
      membership(
        "77777777-7777-4777-8777-777777777777",
        "user-carol",
        "tenant-b",
        "member",
        "tenant",
      ),
    );
    await new D1SessionStore(sessionDb).create(
      sessionData("carol", "user-carol"),
    );
    const res = await call(ctx, "/api/admin/tenants/tenant-b/queues/resolve", {
      login: "admin",
      method: "POST",
    });
    expect(res?.status).toBe(200);
    const body = (await res?.json()) as {
      resolvedLogins: string[];
      unmappedMembers: string[];
    };
    expect(body.resolvedLogins).toEqual(["bob", "carol"]);
    expect(body.unmappedMembers).toEqual([]);
  });

  it("zero resolved logins fails closed with 409", async () => {
    const { ctx } = await seedD1();
    const res = await call(ctx, "/api/admin/tenants/tenant-c/queues/resolve", {
      login: "admin",
      method: "POST",
    });
    expect(res?.status).toBe(409);
    const body = (await res?.json()) as { unmappedMembers: string[] };
    expect(body.unmappedMembers).toEqual(["user-nobody"]);
  });

  it("the caller check reads the D1 membership store (tenant admin gets 403)", async () => {
    const { ctx } = await seedD1();
    // Seed a tenant-admin caller through the D1 stores directly.
    const d1 = ctx.env.AGENT_DB as unknown as D1Database;
    const membershipDb = createD1MembershipDb(d1);
    const sessionDb = createD1SessionDb(d1);
    const memberships = new D1MembershipStore(membershipDb);
    const aliases = new D1LoginAliasStore(sessionDb);
    await memberships.put(
      membership(
        "66666666-6666-4666-8666-666666666666",
        "user-ta",
        "tenant-a",
        "tenant-admin",
        "tenant",
      ),
    );
    await aliases.record({
      aliasKey: "iaaa-alias:login:ta",
      internalUserId: "user-ta",
      kind: "login",
      createdAtMs: T0,
    });
    const res = await call(ctx, "/api/admin/tenants", {
      login: "ta",
      method: "GET",
    });
    expect(res?.status).toBe(403);
  });
});

// @vitest-environment node
/**
 * Issue #7380 (#7379, #6803) — alias + membership resolution off
 * the SessionQuota DO and onto D1: the platform-admin routes,
 * payments gates, schedule flag gates, async-job / scheduled-
 * callback owner resolution, the admin overview, and the post-
 * login kv no longer read `sessionQuota(env)`.
 *
 * Contract under test (the re-point, not the D1 stores
 * themselves — those are pinned by #6989 / #7036 / #7195):
 *  - `wiredAliasKv(env)` resolves a D1-recorded login alias to
 *    its internal user id; an unknown login is null; an unbound
 *    AGENT_DB throws (fail closed, never a DO fallback).
 *  - `wiredMembershipStore(env)` returns D1 memberships for the
 *    user; an unbound AGENT_DB throws (already pinned by #7036,
 *    re-asserted here because the handlers now consume it).
 *  - `createD1FamilyKvForEnv(env)` (no fallback) routes alias +
 *    genesis keys to D1 and fails closed on every other key
 *    space (reads null, writes reject).
 *  - The post-login kv composition — `createD1FamilyKv` over an
 *    injected alias kv + the D1 genesis-marker kv — routes alias
 *    keys to the injected kv (the test seam) and genesis keys
 *    to D1, with no DO in the path.
 *  - End to end: the platform-users lookup resolves a
 *    post-cutover identity (alias + memberships seeded in D1
 *    only) with NO dep seams injected — the wired factories
 *    are the path production takes.
 *  - Mail suppression (migration 0116): the offboard flag
 *    `iaaa-mail-suppression:<internalUserId>` round-trips
 *    over D1 through the family kv — set → suppressed,
 *    unknown user → not suppressed, delete → not suppressed —
 *    and the Drizzle schema agrees with the migration DDL
 *    (drift pin: if they drift, the migration wins and this
 *    test is the alarm).
 */
import { describe, expect, it, vi } from "vitest";
import { getTableColumns } from "drizzle-orm";
import { MockD1Database } from "./mock-d1";
import {
  createD1MailSuppressionDb,
  ensureIaaaMailSuppressionsSchema,
} from "../src/data/d1MailSuppressionAdapter";
import {
  createD1MembershipDb,
  D1GenesisMarkerStore,
  D1MembershipStore,
  ensureIaaaMembershipsSchema,
} from "../src/data/d1MembershipAdapter";
import {
  createD1SessionDb,
  ensureIaaaSessionsSchema,
} from "../src/data/d1SessionAdapter";
import {
  applyMigrations,
  type MigrationDb,
} from "../src/data/migrationRunner.deprecated";
import {
  iaaaIdentityAliases,
  iaaaMailSuppressions,
} from "../src/data/drizzleSchema";
import { createD1AliasKv } from "@supra/sec/adapters/d1AliasKv";
import { createD1FamilyKv, createD1FamilyKvForEnv, createD1GenesisMarkerKv } from "@supra/sec/adapters/d1GenesisMarkerKv";
import { platformGenesisMarkerKey } from "@supra/sec/doors/iaaaGithubEndToEnd";
import { isMailSuppressed, mailSuppressionKey, setMailSuppression } from "@supra/sec/membership/iaaaLifecycleWiring";
import { lookupInternalUserIdByLogin } from "@supra/sec/identity/iaaaMigration";
import { wiredAliasKv, wiredMembershipStore } from "@supra/sec/sessions/session";
import type { Membership } from "@supra/sec/authz/authorization";
import type { Env } from "../src/types";
import {
  handlePlatformUsersRoutes,
  type PlatformUsersRouteDeps,
} from "../src/server/routes/handlers/platformUsers";
import type { KvLike } from "@supra/sec/ports/kvResilience";

const CALLER_LOGIN = "operator-user-7380";
const CALLER_ID = "v1:0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const TARGET_LOGIN = "member-user-7380";
const TARGET_ID = "v1:fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210";
const TENANT = "primary";
const T0 = Date.parse("2026-12-08T12:00:00.000Z");

function platformAdminMembership(userId: string): Membership {
  return {
    membershipId: `m-platform-${userId}`,
    internalUserId: userId,
    tenantId: TENANT,
    roleBindings: [
      { role: "platform-admin", scope: "platform", grantedBy: "bootstrap" },
    ],
    createdBy: "bootstrap",
    createdAtMs: T0,
  };
}

function tenantMemberMembership(userId: string): Membership {
  return {
    membershipId: `m-tenant-${userId}`,
    internalUserId: userId,
    tenantId: TENANT,
    roleBindings: [{ role: "member", scope: "tenant", grantedBy: "bootstrap" }],
    createdBy: "bootstrap",
    createdAtMs: T0,
  };
}

async function freshDb() {
  const d1 = new MockD1Database();
  const env = { AGENT_DB: d1 as unknown as D1Database } as unknown as Env;
  const membershipDb = createD1MembershipDb(d1 as unknown as D1Database);
  const sessionDb = createD1SessionDb(d1 as unknown as D1Database);
  await ensureIaaaMembershipsSchema(membershipDb);
  await ensureIaaaSessionsSchema(sessionDb);
  return { d1, env, membershipDb, sessionDb };
}

async function seedAlias(
  sessionDb: ReturnType<typeof createD1SessionDb>,
  login: string,
  internalUserId: string,
): Promise<void> {
  await sessionDb.insert(iaaaIdentityAliases).values({
    aliasKey: `iaaa-alias:login:${login}`,
    internalUserId,
    kind: "login",
    createdAtMs: T0,
  });
}

function mapKv(seed: Record<string, string> = {}): KvLike {
  const map = new Map(Object.entries(seed));
  return {
    get: async (key: string) => map.get(key) ?? null,
    put: async (key: string, value: string) => {
      map.set(key, value);
    },
    delete: async (key: string) => {
      map.delete(key);
    },
  } as unknown as KvLike;
}

describe("alias + membership resolution on D1 (#7380)", () => {
  it("wiredAliasKv resolves a D1-recorded login alias; unknown login is null", async () => {
    const { env, sessionDb } = await freshDb();
    await seedAlias(sessionDb, CALLER_LOGIN, CALLER_ID);
    const kv = wiredAliasKv(env);
    await expect(lookupInternalUserIdByLogin(kv, CALLER_LOGIN)).resolves.toBe(
      CALLER_ID,
    );
    await expect(
      lookupInternalUserIdByLogin(kv, "nobody-7380"),
    ).resolves.toBeNull();
  });

  it("wiredMembershipStore returns D1 memberships for the user", async () => {
    const { env, membershipDb } = await freshDb();
    const store = new D1MembershipStore(membershipDb);
    await store.put(platformAdminMembership(CALLER_ID));
    await store.put(tenantMemberMembership(CALLER_ID));
    const wired = wiredMembershipStore(env);
    const memberships = await wired.getMembershipsByUser(CALLER_ID);
    expect(memberships.map((m) => m.membershipId).sort()).toEqual([
      `m-platform-${CALLER_ID}`,
      `m-tenant-${CALLER_ID}`,
    ]);
  });

  it("fail-closed unbound AGENT_DB: wiredAliasKv and wiredMembershipStore throw", () => {
    const env = {} as Env;
    expect(() => wiredAliasKv(env)).toThrow(/AGENT_DB is not bound/);
    expect(() => wiredMembershipStore(env)).toThrow(/AGENT_DB is not bound/);
  });

  it("createD1FamilyKvForEnv routes alias + genesis keys to D1 and fails closed on other keys", async () => {
    const { env, membershipDb, sessionDb } = await freshDb();
    await seedAlias(sessionDb, CALLER_LOGIN, CALLER_ID);
    const markers = new D1GenesisMarkerStore(membershipDb);
    expect(
      await markers.claim({
        tenantId: TENANT,
        internalUserId: "__global__",
        grantedTo: CALLER_ID,
        roles: ["platform-admin"],
        claimedAtMs: T0,
      }),
    ).toBe(true);
    const kv = createD1FamilyKvForEnv(env);
    const aliasRecord = await kv.get(`iaaa-alias:login:${CALLER_LOGIN}`);
    expect(aliasRecord).not.toBeNull();
    expect(JSON.parse(aliasRecord as string).internalUserId).toBe(CALLER_ID);
    const marker = await kv.get(platformGenesisMarkerKey(TENANT));
    expect(marker).not.toBeNull();
    expect(JSON.parse(marker as string).grantedTo).toBe(CALLER_ID);
    // A key space with no D1 home reads as absent and writes fail closed.
    // (privacy:prefs: has a D1 home since #7381 — pinned there — so the
    // example here is a key space that still has none.)
    await expect(kv.get("legacy:unknown:key")).resolves.toBeNull();
    await expect(kv.put("legacy:unknown:key", "{}")).rejects.toThrow(
      /cannot write non-D1 key/,
    );
  });

  it("post-login kv composition: injected alias kv + D1 genesis kv, no DO", async () => {
    const { env, membershipDb } = await freshDb();
    const injected = mapKv({
      [`iaaa-alias:login:${CALLER_LOGIN}`]: JSON.stringify({
        githubLogin: CALLER_LOGIN,
        internalUserId: CALLER_ID,
        recordedAtMs: T0,
        source: "wired-login",
      }),
    });
    const markers = new D1GenesisMarkerStore(membershipDb);
    await markers.claim({
      tenantId: TENANT,
      internalUserId: "__global__",
      grantedTo: CALLER_ID,
      roles: ["platform-admin"],
      claimedAtMs: T0,
    });
    // The iaaaLogin:927 composition, minus the deleted DO fallback.
    const kv = createD1FamilyKv(
      injected,
      createD1GenesisMarkerKv(new D1GenesisMarkerStore(membershipDb)),
    );
    await expect(
      lookupInternalUserIdByLogin(kv, CALLER_LOGIN),
    ).resolves.toBe(CALLER_ID);
    const marker = await kv.get(platformGenesisMarkerKey(TENANT));
    expect(marker).not.toBeNull();
    expect(JSON.parse(marker as string).grantedTo).toBe(CALLER_ID);
    await expect(kv.get("privacy:prefs:someone")).resolves.toBeNull();
  });

  it("migration 0116 creates iaaa_mail_suppressions and the Drizzle schema agrees with its DDL", async () => {
    const d1 = new MockD1Database();
    const db = createD1MailSuppressionDb(d1 as unknown as D1Database);
    await ensureIaaaMailSuppressionsSchema(db);
    expect(Object.keys(getTableColumns(iaaaMailSuppressions)).sort()).toEqual([
      "internalUserId",
      "reason",
      "suppressedAtMs",
    ]);
    // The migration constant is registered and applies cleanly twice.
    const applied = await applyMigrations(db as unknown as MigrationDb);
    expect(applied).toEqual([]);
  });

  it("mail suppression round-trips over D1 through the family kv", async () => {
    const { env } = await freshDb();
    const kv = createD1FamilyKvForEnv(env);
    await expect(isMailSuppressed(kv, TARGET_ID)).resolves.toBe(false);
    await setMailSuppression(kv, TARGET_ID, T0);
    await expect(isMailSuppressed(kv, TARGET_ID)).resolves.toBe(true);
    const raw = await kv.get(mailSuppressionKey(TARGET_ID));
    expect(raw).not.toBeNull();
    expect(JSON.parse(raw as string)).toEqual({
      internalUserId: TARGET_ID,
      suppressedAtMs: T0,
      reason: "offboard",
    });
    await expect(isMailSuppressed(kv, "nobody-7380")).resolves.toBe(false);
    await kv.delete(mailSuppressionKey(TARGET_ID));
    await expect(isMailSuppressed(kv, TARGET_ID)).resolves.toBe(false);
  });

  it("platform-users lookup resolves a post-cutover identity with no dep seams", async () => {
    const { env, membershipDb, sessionDb } = await freshDb();
    await seedAlias(sessionDb, CALLER_LOGIN, CALLER_ID);
    await seedAlias(sessionDb, TARGET_LOGIN, TARGET_ID);
    const store = new D1MembershipStore(membershipDb);
    await store.put(platformAdminMembership(CALLER_ID));
    await store.put(tenantMemberMembership(TARGET_ID));
    const audit = vi.fn();
    const deps = {
      env,
      audit,
      commercial: {
        getAccount: async () => null,
      },
      subscriptions: {
        listSubscriptions: async () => [],
      },
    } as unknown as PlatformUsersRouteDeps;
    const path = `/api/admin/platform-users/lookup?login=${TARGET_LOGIN}`;
    const req = new Request(`https://agent.test${path}`, {
      headers: { "x-user-login": CALLER_LOGIN },
    });
    const res = await handlePlatformUsersRoutes(
      undefined,
      undefined,
      deps,
      req,
      new URL(`https://agent.test${path}`),
      new URL(`https://agent.test${path}`).pathname,
      "session-1",
    );
    expect(res).not.toBeNull();
    expect(res!.status).toBe(200);
    const body = (await res!.json()) as Record<string, unknown>;
    expect(body.userLogin).toBe(TARGET_LOGIN);
    expect(body.internalUserId).toBe(TARGET_ID);
    expect(body.membershipSource).toBe("wired");
    const memberships = body.memberships as Array<Record<string, unknown>>;
    expect(memberships.map((m) => m.membershipId)).toEqual([
      `m-tenant-${TARGET_ID}`,
    ]);
    expect(audit).toHaveBeenCalledWith(
      "platform.user_admin.lookup",
      "orchestrator",
      expect.objectContaining({
        actorLogin: CALLER_LOGIN,
        targetLogin: TARGET_LOGIN,
        tenantId: "primary",
        hasAccount: false,
      }),
    );
  });
});

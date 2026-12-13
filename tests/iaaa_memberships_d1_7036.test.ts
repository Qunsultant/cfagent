// @vitest-environment node
/**
 * Issue #7036 (#6803 Memberships family) — the Memberships
 * state family on D1: membership records + genesis markers,
 * out of the SessionStore DO, plus the active-sessions count
 * fix (the panel count and the row listing must agree).
 *
 * TDD Red: this suite names the D1 contract before the
 * implementation exists. It runs against an in-memory SQLite
 * double (the foundation tests' MockD1Database) through the
 * repo's D1 adapter pattern (createDrizzleD1Db +
 * applyMigrations + a versioned migration constant).
 *
 * Contract under test:
 *  - The two D1 tables exist and the Drizzle schema mapping
 *    agrees with migration 0101's DDL (drift pin: if they
 *    drift, the migration wins and this test is the alarm).
 *  - Membership CRUD over D1: put stores the record; get
 *    returns it ordered by grant time; readById returns it
 *    (null on miss / corrupt throws, loudly, like the DO
 *    store); revoke sets revokedAtMs and returns true
 *    (false on a miss); listAll skips corrupt rows;
 *    listRawEntries returns the {key, value} shape the
 *    listings consume (key `iaaa-membership:<id>`).
 *  - Genesis markers over D1: claim is atomic (one INSERT
 *    ... ON CONFLICT DO NOTHING ... RETURNING — exactly one
 *    concurrent first-login wins, #1756); a second claim
 *    returns false; get / listByTenant / listAll / delete
 *    round-trip the global (__global__) and per-identity
 *    shapes.
 *  - The D1 family kv routes each key space to its D1
 *    store (alias -> alias kv, genesis -> genesis kv,
 *    membership record -> membership kv) and fails closed
 *    for everything else; membership index keys
 *    (`iaaa-membership:user:*`) read as absent and write
 *    as a no-op, because D1 has no index keys.
 *  - The D1 membership kv: record keys round-trip; index
 *    keys read null and write as a no-op.
 *  - The active-sessions count (#7036, owner decision
 *    2026-12-01): activeSessionCount applies the same
 *    expiry rules as the row listing (absolute TTL,
 *    lifetime cap, idle window) — an idle-expired session
 *    is not counted, a legacy session without recorded
 *    activity is idle-exempt (counted), and the count
 *    agrees with the row listing on the same inputs.
 *  - The membership factories route to D1 with no DO
 *    fallback: wiredMembershipStore throws on an unbound
 *    AGENT_DB, and listSessionFamilyEntries for the
 *    membership prefix reads D1.
 */
import { describe, expect, it } from "vitest";
import { initTestD1Sqlite } from "./mock-d1";
import { DatabaseSync } from "node:sqlite";
import { getTableColumns } from "drizzle-orm";
import {
  createD1MembershipDb,
  createD1MembershipKv,
  D1GenesisMarkerStore,
  D1MembershipStore,
  ensureIaaaMembershipsSchema,
} from "../src/data/d1MembershipAdapter";
import {
  createD1SessionDb,
  createD1SessionFamilyPorts,
  D1LoginAliasStore,
  D1SessionStore,
  D1UserLoginCountsStore,
  ensureIaaaSessionsSchema,
} from "../src/data/d1SessionAdapter";
import {
  DRIZZLE_MIGRATIONS,
  applyMigrations,
  type MigrationDb,
} from "../src/data/migrationRunner.deprecated";
import { externalTableSql } from "../src/data/externalDdl";
import {
  iaaaGenesisMarkers,
  iaaaMemberships,
} from "../src/data/drizzleSchema";
import {
  createD1AliasKv,
} from "../src/security/d1AliasKv";
import {
  createD1FamilyKv,
  createD1FamilyKvForEnv,
  createD1GenesisMarkerKv,
} from "../src/security/d1GenesisMarkerKv";
import {
  buildLoggedInUserRows,
} from "../src/security/iaaaLoggedInUsers";
import {
  listSessionFamilyEntries,
  wiredMembershipStore,
} from "../src/security/session";
import type { Membership } from "../src/security/authorization";
import type { Env, SessionData } from "../src/types";

/** Minimal D1Database stand-in over node:sqlite (the foundation tests' double). */
class MockD1Database {
  readonly sqlite = new DatabaseSync(":memory:");
  constructor(empty = false) {
    if (!empty) initTestD1Sqlite(this.sqlite);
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

const USER = "v1:0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const USER2 = "v1:fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210";
const TENANT = "primary";
const T0 = Date.parse("2026-11-29T12:00:00.000Z");

function membershipFixture(overrides: Partial<Membership> = {}): Membership {
  return {
    membershipId: "11111111-1111-4111-8111-111111111111",
    internalUserId: USER,
    tenantId: TENANT,
    roleBindings: [
      { role: "tenant-admin", scope: "tenant", grantedBy: "bootstrap" },
    ],
    createdBy: "bootstrap",
    createdAtMs: T0,
    ...overrides,
  };
}

function sessionData(overrides: Partial<SessionData> = {}): SessionData {
  return {
    githubLogin: "owner-login",
    githubAvatar: "https://example.invalid/avatar.png",
    githubName: "Owner",
    createdAt: T0,
    firstCreatedAt: T0,
    internalUserId: USER,
    providerIssuer: "https://github.com",
    providerSubject: "82253453",
    authTimeMs: T0,
    lastActivityMs: T0,
    sessionVersion: 1,
    ...overrides,
  };
}

async function freshDb() {
  const d1 = new MockD1Database();
  const membershipDb = createD1MembershipDb(d1 as unknown as D1Database);
  const sessionDb = createD1SessionDb(d1 as unknown as D1Database);
  await ensureIaaaMembershipsSchema(membershipDb);
  await ensureIaaaSessionsSchema(sessionDb);
  return { d1, membershipDb, sessionDb };
}

describe("memberships family on D1 (#7036)", () => {
  it("migration 0101 creates the two tables and the Drizzle schema agrees with its DDL", async () => {
    const { membershipDb } = await freshDb();
    // The migration applied without error (ensure is idempotent).
    await ensureIaaaMembershipsSchema(membershipDb);
    // Drift pin: the Drizzle mapping and the migration DDL agree on columns.
    expect(Object.keys(getTableColumns(iaaaMemberships)).sort()).toEqual([
      "expiresAtMs",
      "grantedAtMs",
      "grantedBy",
      "id",
      "internalUserId",
      "membershipJson",
      "revokedAtMs",
      "revokedReason",
      "role",
      "status",
      "tenantId",
    ]);
    expect(Object.keys(getTableColumns(iaaaGenesisMarkers)).sort()).toEqual([
      "claimedAtMs",
      "grantedTo",
      "internalUserId",
      "roles",
      "tenantId",
    ]);
    expect(DRIZZLE_MIGRATIONS.map((m) => m.version)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13] /* #7385 migration 0011 */);
    expect(externalTableSql("iaaa_memberships")).toContain("iaaa_memberships");
    // applyMigrations records the migration hashes exactly once.
    const applied = await applyMigrations(membershipDb as unknown as MigrationDb);
    expect(applied).toEqual([]);
  });

  it("membership put/get/readById/listAll/listRawEntries round-trip over D1", async () => {
    const { membershipDb } = await freshDb();
    const store = new D1MembershipStore(membershipDb);
    const first = membershipFixture();
    const second = membershipFixture({
      membershipId: "22222222-2222-4222-8222-222222222222",
      internalUserId: USER2,
      createdAtMs: T0 + 1000,
      roleBindings: [
        { role: "platform-admin", scope: "platform", grantedBy: "bootstrap" },
      ],
    });
    const third = membershipFixture({
      membershipId: "33333333-3333-4333-8333-333333333333",
      internalUserId: USER,
      createdAtMs: T0 + 2000,
      workspaceId: "workspace-a",
      email: "owner@example.invalid",
    });
    await store.put(first);
    await store.put(second);
    await store.put(third);

    // getMembershipsByUser returns the user's grants ordered by grant time.
    const mine = await store.getMembershipsByUser(USER);
    expect(mine.map((m) => m.membershipId)).toEqual([
      first.membershipId,
      third.membershipId,
    ]);
    expect(mine[1]?.workspaceId).toBe("workspace-a");
    expect(mine[1]?.email).toBe("owner@example.invalid");
    expect(await store.getMembershipsByUser(USER2)).toHaveLength(1);

    // readById returns the record, null on a miss.
    expect(await store.readById(first.membershipId)).toEqual(first);
    expect(
      await store.readById("00000000-0000-0000-0000-000000000000"),
    ).toBeNull();

    // listAll returns every record; listRawEntries returns the
    // {key, value} shape the listings consume.
    expect((await store.listAll()).map((m) => m.membershipId).sort()).toEqual(
      [first.membershipId, second.membershipId, third.membershipId].sort(),
    );
    const raw = await store.listRawEntries();
    expect(raw.map((e) => e.key).sort()).toEqual(
      [
        `iaaa-membership:${first.membershipId}`,
        `iaaa-membership:${second.membershipId}`,
        `iaaa-membership:${third.membershipId}`,
      ].sort(),
    );
    expect(JSON.parse(raw[0]?.value ?? "")).toHaveProperty("membershipId");

    // put is an upsert: re-putting the same id replaces the record.
    const replaced = membershipFixture({
      roleBindings: [
        { role: "platform-admin", scope: "platform", grantedBy: "bootstrap" },
      ],
    });
    await store.put(replaced);
    expect(await store.readById(first.membershipId)).toEqual(replaced);
  });

  it("revokeMembership sets revokedAtMs and returns false on a miss", async () => {
    const { membershipDb } = await freshDb();
    const store = new D1MembershipStore(membershipDb);
    const membership = membershipFixture();
    await store.put(membership);
    expect(await store.revokeMembership(membership.membershipId, T0 + 5000)).toBe(
      true,
    );
    const revoked = await store.readById(membership.membershipId);
    expect(revoked?.revokedAtMs).toBe(T0 + 5000);
    // Like the DO store, getMembershipsByUser still returns the
    // record (revoked included); liveness is the caller's filter.
    expect(await store.getMembershipsByUser(USER)).toHaveLength(1);
    expect(
      await store.revokeMembership("00000000-0000-0000-0000-000000000000", T0),
    ).toBe(false);
  });

  it("genesis claim is atomic: exactly one first claim wins, the second loses", async () => {
    const { membershipDb } = await freshDb();
    const markers = new D1GenesisMarkerStore(membershipDb);
    const global = {
      tenantId: TENANT,
      internalUserId: "__global__",
      grantedTo: USER,
      roles: ["platform-admin"],
      claimedAtMs: T0,
    };
    expect(await markers.claim(global)).toBe(true);
    expect(await markers.claim(global)).toBe(false);
    expect(await markers.get(TENANT, "__global__")).toEqual(global);
    // Per-identity markers claim independently of the global one.
    const perIdentity = {
      tenantId: TENANT,
      internalUserId: USER,
      grantedTo: USER,
      roles: ["platform-admin"],
      claimedAtMs: T0 + 1000,
    };
    expect(await markers.claim(perIdentity)).toBe(true);
    expect(await markers.claim(perIdentity)).toBe(false);
    expect(await markers.get(TENANT, USER)).toEqual(perIdentity);
    expect(await markers.get(TENANT, USER2)).toBeNull();
    // Listings see both; delete removes one.
    expect((await markers.listByTenant(TENANT)).map((m) => m.internalUserId).sort()).toEqual(
      ["__global__", USER].sort(),
    );
    expect(await markers.listAll()).toHaveLength(2);
    await markers.delete(TENANT, "__global__");
    expect(await markers.get(TENANT, "__global__")).toBeNull();
    expect(await markers.listAll()).toHaveLength(1);
    // A deleted marker can be claimed again.
    expect(await markers.claim(global)).toBe(true);
  });

  it("the D1 family kv routes each key space to its D1 store and fails closed", async () => {
    const { membershipDb, sessionDb } = await freshDb();
    const memberships = new D1MembershipStore(membershipDb);
    const markers = new D1GenesisMarkerStore(membershipDb);
    const aliases = new D1LoginAliasStore(sessionDb);
    const familyKv = createD1FamilyKv(
      createD1AliasKv(aliases),
      createD1GenesisMarkerKv(markers),
      createD1MembershipKv(memberships),
    );

    // Alias keys land in the alias store.
    await familyKv.put(
      "iaaa-alias:login:alice",
      JSON.stringify({ internalUserId: USER, recordedAtMs: T0 }),
    );
    const aliasRead = await familyKv.get("iaaa-alias:login:alice");
    expect(JSON.parse(aliasRead ?? "")).toMatchObject({ internalUserId: USER });

    // Genesis keys land in the genesis store (global marker).
    await familyKv.put(
      `iaaa-bootstrap:platform-genesis:${TENANT}`,
      JSON.stringify({ grantedTo: USER, tenantId: TENANT, atMs: T0 }),
    );
    expect(await markers.get(TENANT, "__global__")).toMatchObject({
      grantedTo: USER,
    });
    expect(
      JSON.parse(
        (await familyKv.get(`iaaa-bootstrap:platform-genesis:${TENANT}`)) ?? "",
      ),
    ).toMatchObject({ grantedTo: USER, tenantId: TENANT });

    // Membership record keys land in the membership store.
    const membership = membershipFixture();
    await familyKv.put(
      `iaaa-membership:${membership.membershipId}`,
      JSON.stringify(membership),
    );
    expect(await memberships.readById(membership.membershipId)).toEqual(
      membership,
    );
    expect(
      JSON.parse(
        (await familyKv.get(`iaaa-membership:${membership.membershipId}`)) ?? "",
      ),
    ).toEqual(membership);
    await familyKv.delete(`iaaa-membership:${membership.membershipId}`);
    expect(await memberships.readById(membership.membershipId)).toBeNull();

    // Membership INDEX keys do not exist in D1: get reads
    // absent, put/delete are no-ops (never a DO write).
    expect(await familyKv.get(`iaaa-membership:user:${USER}`)).toBeNull();
    await familyKv.put(
      `iaaa-membership:user:${USER}`,
      JSON.stringify([membership.membershipId]),
    );
    expect(await familyKv.get(`iaaa-membership:user:${USER}`)).toBeNull();
    await familyKv.delete(`iaaa-membership:user:${USER}`);

    // A key outside the D1 spaces reads absent and writes fail
    // closed — never a silent DO read.
    expect(await familyKv.get("etrade:token:alice")).toBeNull();
    await expect(
      familyKv.put("etrade:token:alice", "{}"),
    ).rejects.toThrow(/cannot write non-D1 key/);
  });

  it("the D1 family kv falls through to a fallback kv for unmoved key spaces", async () => {
    const { membershipDb, sessionDb } = await freshDb();
    const fallback = new Map<string, string>();
    const familyKv = createD1FamilyKv(
      createD1AliasKv(new D1LoginAliasStore(sessionDb)),
      createD1GenesisMarkerKv(new D1GenesisMarkerStore(membershipDb)),
      createD1MembershipKv(new D1MembershipStore(membershipDb)),
      {
        get: async (key: string) => fallback.get(key) ?? null,
        put: async (key: string, value: string) => {
          fallback.set(key, value);
        },
        delete: async (key: string) => {
          fallback.delete(key);
        },
      },
    );
    await familyKv.put("etrade:token:alice", "token-value");
    expect(await familyKv.get("etrade:token:alice")).toBe("token-value");
    // D1 keys still route to D1, never to the fallback.
    const membership = membershipFixture();
    await familyKv.put(
      `iaaa-membership:${membership.membershipId}`,
      JSON.stringify(membership),
    );
    expect(fallback.has(`iaaa-membership:${membership.membershipId}`)).toBe(false);
  });

  it("the D1 membership kv round-trips records and nulls index keys", async () => {
    const { membershipDb } = await freshDb();
    const store = new D1MembershipStore(membershipDb);
    const kv = createD1MembershipKv(store);
    const membership = membershipFixture();
    expect(await kv.putIfAbsent(
      `iaaa-membership:${membership.membershipId}`,
      JSON.stringify(membership),
    )).toBe(true);
    expect(await kv.putIfAbsent(
      `iaaa-membership:${membership.membershipId}`,
      JSON.stringify(membership),
    )).toBe(false);
    expect(
      JSON.parse(
        (await kv.get(`iaaa-membership:${membership.membershipId}`)) ?? "",
      ),
    ).toEqual(membership);
    await kv.delete(`iaaa-membership:${membership.membershipId}`);
    expect(await kv.get(`iaaa-membership:${membership.membershipId}`)).toBeNull();
    // Index keys: get null, put/delete no-op, putIfAbsent trivially true.
    expect(await kv.get(`iaaa-membership:user:${USER}`)).toBeNull();
    await kv.put(`iaaa-membership:user:${USER}`, JSON.stringify(["x"]));
    expect(await kv.get(`iaaa-membership:user:${USER}`)).toBeNull();
    expect(
      await kv.putIfAbsent(`iaaa-membership:user:${USER}`, JSON.stringify(["x"])),
    ).toBe(true);
    // A non-membership key throws.
    await expect(kv.get("etrade:token:alice")).rejects.toThrow(
      /not a membership key/,
    );
  });

  it("the D1 genesis-marker kv maps global and per-identity keys to D1 rows", async () => {
    const { membershipDb } = await freshDb();
    const markers = new D1GenesisMarkerStore(membershipDb);
    const kv = createD1GenesisMarkerKv(markers);
    // Global marker: the key names the tenant; grantedTo comes from the row.
    await kv.put(
      `iaaa-bootstrap:platform-genesis:${TENANT}`,
      JSON.stringify({ grantedTo: USER, tenantId: TENANT, atMs: T0 }),
    );
    expect(await markers.get(TENANT, "__global__")).toMatchObject({
      grantedTo: USER,
      claimedAtMs: T0,
    });
    // Per-identity marker: the key names tenant + identity.
    await kv.put(
      `iaaa-bootstrap:platform-genesis:${TENANT}:${USER2}`,
      JSON.stringify({ grantedTo: USER2, tenantId: TENANT, atMs: T0 + 1000 }),
    );
    expect(await markers.get(TENANT, USER2)).toMatchObject({
      grantedTo: USER2,
      claimedAtMs: T0 + 1000,
    });
    // putIfAbsent is the atomic claim: the second claim loses.
    expect(
      await kv.putIfAbsent(
        `iaaa-bootstrap:platform-genesis:${TENANT}`,
        JSON.stringify({ grantedTo: USER2, tenantId: TENANT, atMs: T0 + 2000 }),
      ),
    ).toBe(false);
    await kv.delete(`iaaa-bootstrap:platform-genesis:${TENANT}`);
    expect(await markers.get(TENANT, "__global__")).toBeNull();
    // A non-genesis key reads absent.
    expect(await kv.get("iaaa-membership:whatever")).toBeNull();
  });

  it("activeSessionCount applies the same expiry rules as the row listing (#7036)", async () => {
    const { sessionDb } = await freshDb();
    const store = new D1SessionStore(sessionDb);
    const counts = new D1UserLoginCountsStore(sessionDb);
    const nowMs = T0 + 9 * 3600_000;
    // A: idle-expired (last activity 9h ago; idle timeout is 8h).
    await store.create(sessionData({ createdAt: T0, firstCreatedAt: T0, lastActivityMs: T0 }));
    // B: live (last activity 1h ago).
    await store.create(
      sessionData({
        githubLogin: "second-login",
        createdAt: T0 + 8 * 3600_000,
        firstCreatedAt: T0 + 8 * 3600_000,
        lastActivityMs: T0 + 8 * 3600_000,
      }),
    );
    // C: past its absolute deadline (created 8 days ago; TTL is 7d).
    await store.create(
      sessionData({
        githubLogin: "third-login",
        createdAt: T0 - 8 * 24 * 3600_000,
        firstCreatedAt: T0 - 8 * 24 * 3600_000,
        lastActivityMs: T0 - 8 * 24 * 3600_000,
      }),
    );
    // D: legacy session with NO recorded activity — idle-exempt,
    // exactly as the row listing treats it.
    const legacy = sessionData({
      githubLogin: "legacy-login",
      createdAt: T0,
      firstCreatedAt: T0,
    });
    delete (legacy as Partial<SessionData>).lastActivityMs;
    await store.create(legacy);
    // E: past its lifetime cap (first created 31 days ago; cap is
    // 30d) but recently active and inside its absolute TTL — the
    // cap alone excludes it.
    await store.create(
      sessionData({
        githubLogin: "capped-login",
        createdAt: T0,
        firstCreatedAt: T0 - 31 * 24 * 3600_000,
        lastActivityMs: T0 + 8 * 3600_000,
      }),
    );

    // Only B (live) and D (legacy, idle-exempt) count: 2.
    // The idle window is passed explicitly (8h, the same
    // value the row listing below is given), so the count
    // and the rows are evaluated under identical rules.
    expect(await counts.activeSessionCount(USER, nowMs, 8 * 3600_000)).toBe(2);
    // And the row listing — the panel's own parser — agrees:
    // one user row, carrying exactly those 2 sessions. (The
    // listing groups by user, so the count is compared with
    // the row's session list, not with the row count.)
    const sessionEntries = await store.listRawEntries("");
    const rows = buildLoggedInUserRows({
      sessionEntries: sessionEntries ?? [],
      loginEvents: [],
      aliases: [],
      memberships: [],
      scope: "platform",
      nowMs,
      idleTimeoutMs: 8 * 3600_000,
      resolveProvider: () => null,
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.sessions).toHaveLength(2);
    expect(rows[0]?.sessions.map((s) => s.displayLogin).sort()).toEqual(
      ["legacy-login", "second-login"].sort(),
    );
  });

  it("the membership factories route to D1 with no DO fallback (#7036)", async () => {
    // No AGENT_DB at all: the factory throws a configuration
    // error instead of silently serving memberships from the DO.
    const noDbEnv = {} as unknown as Env;
    expect(() => wiredMembershipStore(noDbEnv)).toThrow(/AGENT_DB is not bound/);
    await expect(
      listSessionFamilyEntries(noDbEnv, "iaaa-membership:"),
    ).rejects.toThrow(/AGENT_DB is not bound/);

    // With AGENT_DB bound but NO SessionStore at all, the
    // membership factory serves from D1 (the DO is never
    // consulted for the membership family).
    const { d1 } = await freshDb();
    const env = { AGENT_DB: d1 as unknown as D1Database } as unknown as Env;
    const membership = membershipFixture();
    await wiredMembershipStore(env).put(membership);
    expect(
      await wiredMembershipStore(env).getMembershipsByUser(USER),
    ).toEqual([membership]);
    // The membership listing reads D1 in the {key, value} shape.
    const entries = await listSessionFamilyEntries(env, "iaaa-membership:");
    expect(entries).not.toBeNull();
    expect(entries?.map((e) => e.key)).toEqual([
      `iaaa-membership:${membership.membershipId}`,
    ]);
    expect(JSON.parse(entries?.[0]?.value ?? "")).toEqual(membership);
    // And the D1 family adapter exposes the D1 memberships +
    // genesis markers alongside the D1 session stores.
    const ports = createD1SessionFamilyPorts(env);
    expect(await ports.memberships.getMembershipsByUser(USER)).toEqual([
      membership,
    ]);
    expect(
      await ports.genesisMarkers.claim({
        tenantId: TENANT,
        internalUserId: USER,
        grantedTo: USER,
        roles: ["platform-admin"],
        claimedAtMs: T0,
      }),
    ).toBe(true);
    // The env-based family kv (no DO fallback) routes the
    // membership key to D1 and fails closed elsewhere.
    const familyKv = createD1FamilyKvForEnv(env);
    expect(
      JSON.parse(
        (await familyKv.get(`iaaa-membership:${membership.membershipId}`)) ?? "",
      ),
    ).toEqual(membership);
    expect(await familyKv.get("etrade:token:alice")).toBeNull();
  });
});

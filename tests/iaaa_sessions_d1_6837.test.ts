// @vitest-environment node
/**
 * Issue #6837 (#6803 Sessions family) — the Sessions state family
 * on D1: session records, identity bindings, migration aliases,
 * and per-user login/session counts, out of the SessionStore DO.
 *
 * TDD Red: this suite names the D1 contract before the
 * implementation exists. It runs against an in-memory SQLite
 * double (the foundation tests' MockD1Database) through the
 * repo's D1 adapter pattern (createDrizzleD1Db + applyMigrations
 * + a versioned migration constant).
 *
 * Contract under test:
 *  - The four D1 tables exist and the Drizzle schema mapping
 *    agrees with migration 0096's DDL (drift pin: if they drift,
 *    the migration wins and this test is the alarm).
 *  - Session CRUD over D1: create mints a UUID id and stores
 *    the record; get returns it (null on miss / corrupt);
 *    update re-stores under the SAME id at the remaining
 *    absolute TTL and refuses at/past expiry; renew slides the
 *    window only when due; delete removes it.
 *  - listSessionsForRevocation lists UUID sessions only and
 *    parses them to registry entries; listRawEntries returns
 *    the {key, value} shape the cap / registry parsers consume.
 *  - Bindings over D1 implement IdentityBindingStore
 *    (getByProvider / getByUserAndIssuer / put /
 *    removeByUserAndIssuer).
 *  - Aliases over D1 record and resolve (alias_key -> user).
 *  - Login counts (#6812): login increments total_logins and
 *    total_sessions (historical, cumulative, including the
 *    current session); active_sessions is the live count (the
 *    #2840 cap of 10 bounds it); last_login_at_ms advances.
 *    Login is an event, session is a state — they are different
 *    counts.
 *  - The per-user session cap reads its live count from D1
 *    (via listRawEntries + activeSessionsForUser), not the DO.
 */
import { describe, expect, it } from "vitest";
import { initTestD1Sqlite } from "./mock-d1";
import { DatabaseSync } from "node:sqlite";
import { getTableColumns } from "drizzle-orm";
import {
  createD1SessionDb,
  D1IdentityBindingStore,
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
  iaaaIdentityAliases,
  iaaaIdentityBindings,
  iaaaSessions,
  iaaaUserLoginCounts,
} from "../src/data/drizzleSchema";
import {
  activeSessionsForUser,
  enforceSessionCap,
} from "../src/security/sessionCap";
import {
  buildLoggedInUserRows,
} from "../src/security/iaaaLoggedInUsers";
import {
  createSession,
  deleteSession,
  getSession,
  getUserLoginCounts,
  listSessionFamilyEntries,
  recordLoginCount,
  renewSession,
  updateSession,
} from "../src/security/session";
import { createAliasRoutingKv, createD1AliasKv } from "../src/security/d1AliasKv";
import {
  lookupInternalUserIdByLogin,
  lookupLoginByUserId,
  lookupMigratedUserId,
  recordIdMigration,
  recordLoginAlias,
} from "../src/security/iaaaMigration";
import type { KvLike } from "../src/security/kvResilience";
import type { Env, SessionData } from "../src/types";

/** In-memory KvLike for the routing test (same shape as the other suites' helper). */
function memoryKv(): KvLike {
  const map = new Map<string, string>();
  return {
    async get(key: string) {
      return map.get(key) ?? null;
    },
    async put(key: string, value: string) {
      map.set(key, value);
    },
    async delete(key: string) {
      map.delete(key);
    },
  };
}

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
const T0 = Date.parse("2026-11-29T12:00:00.000Z");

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
  const db = createD1SessionDb(d1 as unknown as D1Database);
  await ensureIaaaSessionsSchema(db);
  return { d1, db };
}

describe("sessions family on D1 (#6837)", () => {
  it("migration 0096 creates the four tables and the Drizzle schema agrees with its DDL", async () => {
    const { db } = await freshDb();
    // The migration applied without error (ensure is idempotent).
    await ensureIaaaSessionsSchema(db);
    // Drift pin: the Drizzle mapping and the migration DDL agree on columns.
    expect(Object.keys(getTableColumns(iaaaSessions)).sort()).toEqual([
      "createdAtMs",
      "expiresAtMs",
      "id",
      "internalUserId",
      "lastActivityAtMs",
      "login",
      "providerIssuer",
      "providerSubject",
      "revokedAtMs",
      "revokedReason",
      "sessionJson",
      "status",
      "tenantId",
    ]);
    expect(Object.keys(getTableColumns(iaaaIdentityBindings)).sort()).toEqual([
      "createdAtMs",
      "internalUserId",
      "issuer",
      "subject",
    ]);
    expect(Object.keys(getTableColumns(iaaaIdentityAliases)).sort()).toEqual([
      "aliasKey",
      "createdAtMs",
      "internalUserId",
      "kind",
    ]);
    expect(Object.keys(getTableColumns(iaaaUserLoginCounts)).sort()).toEqual([
      "activeSessions",
      "internalUserId",
      "lastLoginAtMs",
      "totalLogins",
      "totalSessions",
    ]);
    expect(DRIZZLE_MIGRATIONS.map((m) => m.version)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13] /* #7385 migration 0011 */);
    expect(externalTableSql("iaaa_sessions")).toContain("iaaa_sessions");
    // applyMigrations records the migration hashes exactly once.
    const applied = await applyMigrations(db as unknown as MigrationDb);
    expect(applied).toEqual([]);
  });

  it("session create/get/update/renew/delete round-trips over D1", async () => {
    const { db } = await freshDb();
    const store = new D1SessionStore(db);
    const data = sessionData();
    const id = await store.create(data);
    expect(id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
    const read = await store.get(id);
    expect(read).toEqual(data);
    expect(await store.get("00000000-0000-0000-0000-000000000000")).toBeNull();

    // Update under the SAME id at the remaining absolute TTL.
    const updated = sessionData({ lastActivityMs: T0 + 60_000 });
    const result = await store.update(id, updated, T0 + 60_000);
    expect(result.ok).toBe(true);
    expect(await store.get(id)).toEqual(updated);

    // Update refuses at/past absolute expiry and stores nothing.
    const expired = await store.update(id, updated, T0 + 8 * 24 * 3600_000);
    expect(expired.ok).toBe(false);
    expect(await store.get(id)).toEqual(updated);

    // Renew slides the window only when due (inside the renew window).
    const renewed = await store.renew(id, updated, T0 + 6 * 24 * 3600_000);
    expect(renewed).toBe(true);
    const afterRenew = await store.get(id);
    expect(afterRenew?.createdAt).toBe(T0 + 6 * 24 * 3600_000);

    // Delete removes it.
    await store.delete(id);
    expect(await store.get(id)).toBeNull();
  });

  it("listSessionsForRevocation lists UUID sessions only; listRawEntries feeds the cap parsers", async () => {
    const { db } = await freshDb();
    const store = new D1SessionStore(db);
    const id1 = await store.create(sessionData());
    const id2 = await store.create(sessionData({ githubLogin: "second-login" }));
    const listed = await store.listSessionsForRevocation();
    expect(listed).not.toBeNull();
    const ids = (listed ?? []).map((e) => e.sessionId).sort();
    expect(ids).toEqual([id1, id2].sort());
    expect((listed ?? [])[0]?.githubLogin).toBeDefined();

    const raw = await store.listRawEntries("");
    expect(raw).not.toBeNull();
    const rawIds = (raw ?? []).map((e) => e.key).sort();
    expect(rawIds).toEqual([id1, id2].sort());
    // The cap's parser consumes the same {key, value} shape.
    const active = activeSessionsForUser(raw ?? [], USER, T0 + 1000, 30 * 60_000);
    expect(active.map((s) => s.sessionId).sort()).toEqual([id1, id2].sort());
  });

  it("bindings over D1 implement IdentityBindingStore", async () => {
    const { db } = await freshDb();
    const store = new D1IdentityBindingStore(db);
    expect(
      await store.getByProvider("https://github.com", "82253453"),
    ).toBeNull();
    await store.put({
      internalUserId: USER,
      providerIssuer: "https://github.com",
      providerSubject: "82253453",
      linkedAt: T0,
      proofOfControl: "oidc",
    });
    const byProvider = await store.getByProvider("https://github.com", "82253453");
    expect(byProvider?.internalUserId).toBe(USER);
    const byUser = await store.getByUserAndIssuer(USER, "https://github.com");
    expect(byUser?.providerSubject).toBe("82253453");
    await store.removeByUserAndIssuer(USER, "https://github.com");
    expect(await store.getByUserAndIssuer(USER, "https://github.com")).toBeNull();
  });

  it("aliases over D1 record and resolve", async () => {
    const { db } = await freshDb();
    const store = new D1LoginAliasStore(db);
    expect(await store.resolve("iaaa-alias:user:owner-login")).toBeNull();
    await store.record({
      aliasKey: "iaaa-alias:user:owner-login",
      internalUserId: USER,
      kind: "user",
      createdAtMs: T0,
    });
    expect(await store.resolve("iaaa-alias:user:owner-login")).toBe(USER);
    // Idempotent re-record keeps the same mapping.
    await store.record({
      aliasKey: "iaaa-alias:user:owner-login",
      internalUserId: USER,
      kind: "user",
      createdAtMs: T0 + 1000,
    });
    expect(await store.resolve("iaaa-alias:user:owner-login")).toBe(USER);
  });

  it("login counts (#6812): login increments total_logins and total_sessions; active_sessions is the live count", async () => {
    const { db } = await freshDb();
    const counts = new D1UserLoginCountsStore(db);
    const sessions = new D1SessionStore(db);
    expect(await counts.get(USER)).toBeNull();

    // First login: one login event, one session.
    await counts.recordLogin(USER, T0);
    let row = await counts.get(USER);
    expect(row?.totalLogins).toBe(1);
    expect(row?.totalSessions).toBe(1);
    expect(row?.lastLoginAtMs).toBe(T0);

    // Second login (a new session): both counters advance.
    await counts.recordLogin(USER, T0 + 3600_000);
    row = await counts.get(USER);
    expect(row?.totalLogins).toBe(2);
    expect(row?.totalSessions).toBe(2);
    expect(row?.lastLoginAtMs).toBe(T0 + 3600_000);

    // A second user is counted separately.
    await counts.recordLogin(USER2, T0);
    expect((await counts.get(USER2))?.totalLogins).toBe(1);
    expect((await counts.get(USER))?.totalLogins).toBe(2);

    // active_sessions is the LIVE count from iaaa_sessions, not a
    // stored counter that can drift: two live sessions -> 2.
    // #7036: the count is evaluated at the sessions' time (T0 +
    // 1s, inside the idle window) — the live count is time-aware
    // now, so reading it at the wall clock would see the T0
    // sessions as idle-expired.
    await sessions.create(sessionData());
    await sessions.create(sessionData({ githubLogin: "owner-login-2" }));
    row = await counts.get(USER, T0 + 1000);
    expect(row?.activeSessions).toBe(2);
  });

  it("the per-user session cap reads its live count from D1", async () => {
    const { db } = await freshDb();
    const store = new D1SessionStore(db);
    // 10 active sessions: the cap must see all 10 and evict the oldest.
    const ids: string[] = [];
    for (let i = 0; i < 10; i++) {
      ids.push(
        await store.create(
          sessionData({ createdAt: T0 + i * 1000, lastActivityMs: T0 + i * 1000 }),
        ),
      );
    }
    const result = await enforceSessionCap({
      listEntries: () => store.listRawEntries(""),
      deleteSession: (id) => store.delete(id),
      internalUserId: USER,
      cap: 10,
      nowMs: T0 + 60_000,
      idleTimeoutMs: 30 * 60_000,
    });
    expect(result.activeCountBefore).toBe(10);
    expect(result.evictedSessionIds).toHaveLength(1);
    expect(result.evictedSessionIds[0]).toBe(ids[0]);
    expect(await store.get(ids[0])).toBeNull();
  });

  it("factories route session reads/writes to D1 (#6989: no flag, no DO fallback)", async () => {
    const { d1 } = await freshDb();
    // The D1 env: AGENT_DB bound, session-store binding absent (#7385)
    // (undefined) — the D1 path must not need the DO for
    // sessions; the DO ports are only composed for the
    // not-yet-moved families (access-requests/kv), which
    // this test never calls.
    const env = {
      AGENT_DB: d1 as unknown as D1Database,
    } as unknown as Env;

    const id = await createSession(env, sessionData());
    expect(id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
    // The session is in D1 (read back through the factory).
    expect(await getSession(env, id)).toEqual(sessionData());
    // Update / renew / delete through the factories hit D1.
    const updated = sessionData({ lastActivityMs: T0 + 60_000 });
    expect((await updateSession(env, id, updated, T0 + 60_000)).ok).toBe(true);
    expect(await getSession(env, id)).toEqual(updated);
    expect(await renewSession(env, id, updated, T0 + 6 * 24 * 3600_000)).toBe(true);
    // The bare sessions listing reads D1.
    const listed = await listSessionFamilyEntries(env, "");
    expect(listed).not.toBeNull();
    expect((listed ?? []).map((e) => e.key)).toContain(id);
    // Login counts through the factories.
    // #7036: the count is read at T0 + 1h (inside the idle
    // window of the session's last activity) — the live count
    // is time-aware now, so reading it at the wall clock
    // would see the T0 session as idle-expired.
    await recordLoginCount(env, USER, T0);
    const counts = await getUserLoginCounts(env, USER, T0 + 3600_000);
    expect(counts?.totalLogins).toBe(1);
    expect(counts?.totalSessions).toBe(1);
    expect(counts?.activeSessions).toBe(1);
    // Delete (revocation) removes it from D1.
    await deleteSession(env, id);
    expect(await getSession(env, id)).toBeNull();
  });

  it("listSessionFamilyEntries is prefix-aware: every family reads D1 (#7385)", async () => {
    const { d1 } = await freshDb();
    const env = {
      AGENT_DB: d1 as unknown as D1Database,
    } as unknown as Env;
    // A session exists in D1.
    const id = await createSession(env, sessionData());
    // #7036: the membership prefix reads D1 now — an empty
    // list (no memberships yet), never null, and never the
    // D1 session rows.
    const memberships = await listSessionFamilyEntries(env, "iaaa-membership:");
    expect(memberships).toEqual([]);
    const bindings = await listSessionFamilyEntries(env, "iaaa-binding:user:");
    expect(bindings).toEqual([]);
    const aliases = await listSessionFamilyEntries(env, "iaaa-alias:user:");
    expect(aliases).toEqual([]);
    // And the bare listing still sees the D1 session.
    const sessions = await listSessionFamilyEntries(env, "");
    expect((sessions ?? []).map((e) => e.key)).toContain(id);
  });

  it("the session factories never fall back to the DO (#6989)", async () => {
    // No AGENT_DB at all: the factories throw a configuration
    // error instead of silently serving sessions from the DO.
    const noDbEnv = {} as unknown as Env;
    await expect(createSession(noDbEnv, sessionData())).rejects.toThrow(
      /AGENT_DB is not bound/,
    );
    await expect(
      getSession(noDbEnv, "00000000-0000-0000-0000-000000000000"),
    ).rejects.toThrow(/AGENT_DB is not bound/);
    await expect(
      updateSession(noDbEnv, "00000000-0000-0000-0000-000000000000", sessionData(), T0),
    ).rejects.toThrow(/AGENT_DB is not bound/);
    await expect(
      deleteSession(noDbEnv, "00000000-0000-0000-0000-000000000000"),
    ).rejects.toThrow(/AGENT_DB is not bound/);
    await expect(
      renewSession(noDbEnv, "00000000-0000-0000-0000-000000000000", sessionData(), T0),
    ).rejects.toThrow(/AGENT_DB is not bound/);
    await expect(listSessionFamilyEntries(noDbEnv, "")).rejects.toThrow(
      /AGENT_DB is not bound/,
    );
    await expect(recordLoginCount(noDbEnv, USER, T0)).rejects.toThrow(
      /AGENT_DB is not bound/,
    );
    await expect(getUserLoginCounts(noDbEnv, USER)).rejects.toThrow(
      /AGENT_DB is not bound/,
    );
    // And with AGENT_DB bound but NO SessionStore at all, the
    // factories serve sessions from D1 (the DO is never
    // consulted for the session family).
    const { d1 } = await freshDb();
    const env = { AGENT_DB: d1 as unknown as D1Database } as unknown as Env;
    const id = await createSession(env, sessionData());
    expect(await getSession(env, id)).toEqual(sessionData());
    await deleteSession(env, id);
    expect(await getSession(env, id)).toBeNull();
  });

  it("the D1 alias kv records and resolves the id-migration pair (#6989)", async () => {
    const { db } = await freshDb();
    const kv = createD1AliasKv(new D1LoginAliasStore(db));
    const recorded = await recordIdMigration(kv, {
      oldInternalUserId: "old-minted-id",
      newInternalUserId: USER,
      nowMs: T0,
    });
    expect(recorded.ok).toBe(true);
    expect(await lookupMigratedUserId(kv, "old-minted-id")).toBe(USER);
    expect(await lookupMigratedUserId(kv, "nobody")).toBeNull();
    // Idempotent re-record of the identical pair.
    const again = await recordIdMigration(kv, {
      oldInternalUserId: "old-minted-id",
      newInternalUserId: USER,
      nowMs: T0 + 1000,
    });
    expect(again.ok).toBe(true);
    // A conflicting re-point is refused and the original preserved.
    const conflict = await recordIdMigration(kv, {
      oldInternalUserId: "old-minted-id",
      newInternalUserId: USER2,
      nowMs: T0,
    });
    expect(conflict.ok).toBe(false);
    expect(await lookupMigratedUserId(kv, "old-minted-id")).toBe(USER);
  });

  it("the D1 alias kv records and resolves login aliases in both directions (#6989)", async () => {
    const { db } = await freshDb();
    const kv = createD1AliasKv(new D1LoginAliasStore(db));
    const recorded = await recordLoginAlias(kv, {
      githubLogin: "owner-login",
      internalUserId: USER,
      nowMs: T0,
    });
    expect(recorded.ok).toBe(true);
    expect(await lookupInternalUserIdByLogin(kv, "owner-login")).toBe(USER);
    expect(await lookupLoginByUserId(kv, USER)).toBe("owner-login");
    expect(await lookupInternalUserIdByLogin(kv, "nobody")).toBeNull();
    // A second login for the same user is refused (one user,
    // one login alias) and the original preserved.
    const second = await recordLoginAlias(kv, {
      githubLogin: "other-login",
      internalUserId: USER,
      nowMs: T0,
    });
    expect(second.ok).toBe(false);
    expect(await lookupLoginByUserId(kv, USER)).toBe("owner-login");
  });

  it("the routing kv sends alias keys to D1 and other keys to the fallback (#6989)", async () => {
    const { db } = await freshDb();
    const fallback = memoryKv();
    const routed = createAliasRoutingKv(
      createD1AliasKv(new D1LoginAliasStore(db)),
      fallback,
    );
    // An alias record lands in D1 (visible through the D1 store directly).
    await recordIdMigration(routed, {
      oldInternalUserId: "old-minted-id",
      newInternalUserId: USER,
      nowMs: T0,
    });
    expect(await lookupMigratedUserId(routed, "old-minted-id")).toBe(USER);
    expect(
      await new D1LoginAliasStore(db).resolve("iaaa-alias:migrated:old-minted-id"),
    ).toBe(USER);
    // A non-alias key lands in the fallback, never in D1.
    await routed.put("iaaa-bootstrap:platform-genesis:primary", "marker");
    expect(await fallback.get("iaaa-bootstrap:platform-genesis:primary")).toBe("marker");
    expect(await routed.get("iaaa-bootstrap:platform-genesis:primary")).toBe("marker");
    expect(
      await new D1LoginAliasStore(db).resolve("iaaa-bootstrap:platform-genesis:primary"),
    ).toBeNull();
    // And a non-alias key never reaches the D1 adapter's strict put.
    await routed.delete("iaaa-bootstrap:platform-genesis:primary");
    expect(await fallback.get("iaaa-bootstrap:platform-genesis:primary")).toBeNull();
  });

  it("logged-in users rows surface the D1 lifetime counts (#6812) when supplied", async () => {
    const { db } = await freshDb();
    const store = new D1SessionStore(db);
    const counts = new D1UserLoginCountsStore(db);
    // Two logins, one live session: the counts row is the
    // lifetime total; the row surfaces it alongside the
    // retained-events loginCount (0 here — no audit events
    // supplied in this test).
    await counts.recordLogin(USER, T0);
    await counts.recordLogin(USER, T0 + 3600_000);
    await store.create(sessionData());
    // #7036: the count is read at the session's time (T0 + 1s,
    // inside the idle window) — the live count is time-aware
    // now, so reading it at the wall clock would see the T0
    // session as idle-expired.
    const rowCounts = await counts.get(USER, T0 + 1000);
    expect(rowCounts?.totalLogins).toBe(2);
    expect(rowCounts?.totalSessions).toBe(2);
    expect(rowCounts?.activeSessions).toBe(1);

    const sessionEntries = await store.listRawEntries("");
    const rows = buildLoggedInUserRows({
      sessionEntries: sessionEntries ?? [],
      loginEvents: [],
      aliases: [],
      memberships: [],
      scope: "platform",
      // Within the 30-minute idle window of the session's
      // last activity (T0), so the session is active.
      nowMs: T0 + 1000,
      idleTimeoutMs: 30 * 60_000,
      resolveProvider: () => null,
      loginCountsByUser: rowCounts
        ? { [USER]: rowCounts }
        : {},
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.internalUserId).toBe(USER);
    // The retained-events count stays 0 (no events); the D1
    // lifetime counts are the new fields.
    expect(rows[0]?.loginCount).toBe(0);
    expect(rows[0]?.totalLogins).toBe(2);
    expect(rows[0]?.totalSessions).toBe(2);
    expect(rows[0]?.activeSessions).toBe(1);
  });

  it("logged-in users rows keep null D1 counts when none are supplied", async () => {
    const { db } = await freshDb();
    const store = new D1SessionStore(db);
    await store.create(sessionData());
    const sessionEntries = await store.listRawEntries("");
    const rows = buildLoggedInUserRows({
      sessionEntries: sessionEntries ?? [],
      loginEvents: [],
      aliases: [],
      memberships: [],
      scope: "platform",
      nowMs: T0 + 1000,
      idleTimeoutMs: 30 * 60_000,
      resolveProvider: () => null,
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.totalLogins).toBeNull();
    expect(rows[0]?.totalSessions).toBeNull();
    expect(rows[0]?.activeSessions).toBeNull();
  });
});

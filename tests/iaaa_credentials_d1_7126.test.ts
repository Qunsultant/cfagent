// @vitest-environment node
/**
 * Issue #7126 (#6803 Credentials family) — service tokens,
 * MCP API keys, broker OAuth tokens, and agent authorization
 * grants/delegations on D1: the only credential store.
 *
 * TDD Red: this suite names the D1 contract before the
 * implementation exists. It runs against an in-memory SQLite
 * double (the shared tests/mock-d1.ts MockD1Database) through
 * the repo's D1 adapter pattern (createDrizzleD1Db +
 * applyMigrations + a versioned migration constant).
 *
 * Contract under test:
 *  - Migration 0105 creates iaaa_service_tokens,
 *    iaaa_api_keys, iaaa_broker_tokens, iaaa_agent_access and
 *    the Drizzle schema mapping agrees with its DDL (drift
 *    pin: if they drift, the migration wins and this test is
 *    the alarm).
 *  - Field encryption (#6819 seam): a broker token set
 *    encrypts on write (stored bytes are the v1 envelope,
 *    never plaintext) and decrypts on read; a missing key
 *    fails the WRITE closed with the named
 *    CREDENTIAL_ENCRYPTION_KEY_MISSING; a previous key
 *    decrypts rows encrypted under it (rotation without a
 *    data migration); a wrong key fails decryption.
 *  - Service tokens over D1: mint → verify → rotate →
 *    revoke, hash-only storage, typed projection rows, and
 *    an unbound AGENT_DB is a configuration error (never a
 *    DO fallback); the removed BUCKET_PORTS_ENABLED flag is
 *    ignored — a flag-on env still returns the D1 store.
 *  - API keys over D1: mint → verify → list → revoke, and
 *    revocation deletes the row (the next verify denies).
 *  - Broker tokens over D1: store → read → revoke through
 *    the E*TRADE façade (both flag compositions read the same
 *    D1 table); a TTL-expired row reads as absent; a row
 *    written with no TTL stays readable after its token's
 *    `expiresAt` (the refresh path must read it — the DO
 *    contract); the etrade lister reads D1; the broker
 *    store/revoke audit lands in the canonical D1 audit store
 *    (broker_token.stored / broker_token.revoked).
 *  - Agent access over D1: grant put/get/listByAgent and
 *    delegation put/get/listByDelegator round-trip through
 *    the D1 adapter; agent-identity and approval keys refuse
 *    fail-closed (not stored in iaaa_agent_access).
 *  - One store: a credential written through the wired
 *    factory reads identically through a fresh direct adapter
 *    on the same D1, and vice versa.
 *  - Alias reads (#7079): the etrade alias resolution reads
 *    the D1 alias store (a recorded D1 alias resolves; no
 *    alias resolves to an empty identity).
 */
import { describe, expect, it } from "vitest";
import { getTableColumns } from "drizzle-orm";
import {
  createD1CredentialDb,
  createD1AgentAccessKv,
  createD1ApiKeyKv,
  createD1BrokerKv,
  createD1ServiceTokenKv,
  ensureIaaaCredentialsSchema,
} from "@supra/sec";
import { DRIZZLE_MIGRATIONS, applyMigrations, type MigrationDb } from "../src/data/migrationRunner";
import { externalTableSql } from "../src/data/externalDdl";
import {
  iaaaAgentAccess,
  iaaaApiKeys,
  iaaaBrokerTokens,
  iaaaServiceTokens,
} from "../src/data/drizzleSchema";
import { createD1SessionDb, D1LoginAliasStore } from "@supra/sec";
import { createD1AuditDb, ensureIaaaAuditSchema } from "@supra/aud";
import {
  CREDENTIAL_DECRYPT_FAILED,
  CREDENTIAL_ENCRYPTION_KEY_MISSING,
  createFieldEncryptionService,
} from "@supra/sec/crypto/fieldEncryption";
import {
  mintServiceToken,
  rotateServiceToken,
  revokeServiceToken,
  serviceTokenStore,
  verifyServiceToken,
} from "@supra/sec/identity/serviceTokens";
import {
  apiKeyStore,
  listApiKeys,
  mintApiKey,
  revokeApiKey,
  verifyApiKey,
} from "@supra/sec/identity/apiKeys";
import {
  etradeIdentityFromLogin,
  getStoredTokens,
  revokeStoredTokens,
  storeAccessTokens,
} from "@supra/sec/identity/etradeOAuth";
import { getStoredPublicTokens, storePublicTokens } from "@supra/sec/identity/publicOAuth";
import {
  createKvAgentGrantStore,
  createKvDelegationStore,
  type AgentGrant,
} from "@supra/sec/authz/agentAccess";
import type { Delegation } from "@supra/sec/authz/delegation";
import {
  createMemoryMembershipStore,
  type Membership,
  type MembershipStore,
} from "@supra/sec/authz/authorization";
import type { Env } from "../src/types";
import { MockD1Database } from "./mock-d1";

const TENANT = "primary";
const T0 = Date.parse("2026-12-03T12:00:00.000Z");
const SVC_LOGIN = "svc-background";
const SVC_ID = "service:svc-background";
const SVC_ADMIN = "admin-id-1";
const SVC_NOW = 1_800_000_000_000;
const SVC_DAY = 86_400_000;
const ALICE = "alice-7126";
const ALICE_ID = "user-alice-7126";

function testEncryptionKey(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

async function freshDb() {
  const d1 = new MockD1Database();
  const db = createD1CredentialDb(d1 as unknown as D1Database);
  await ensureIaaaCredentialsSchema(db);
  return { d1, db };
}

function credentialEnv(d1: MockD1Database, overrides: Partial<Env> = {}): Env {
  return {
    AGENT_DB: d1 as unknown as D1Database,
    IAAA_FIELD_ENCRYPTION_KEY: testEncryptionKey(),
    ...overrides,
  } as unknown as Env;
}

function platformMemberBinding(userId: string): Membership {
  return {
    membershipId: `m-platform-${userId}`,
    internalUserId: userId,
    tenantId: TENANT,
    roleBindings: [{ role: "member", scope: "platform", grantedBy: "bootstrap" }],
    createdBy: "bootstrap",
    createdAtMs: 1,
  };
}

function platformAdminMembership(userId: string): Membership {
  return {
    membershipId: `m-platform-admin-${userId}`,
    internalUserId: userId,
    tenantId: TENANT,
    roleBindings: [{ role: "platform-admin", scope: "platform", grantedBy: "bootstrap" }],
    createdBy: "bootstrap",
    createdAtMs: 1,
  };
}

async function provisionedMemberships(): Promise<MembershipStore> {
  const store = createMemoryMembershipStore();
  await store.put(platformMemberBinding(SVC_ID));
  await store.put(platformAdminMembership(SVC_ADMIN));
  return store;
}

function testGrant(overrides: Partial<AgentGrant> = {}): AgentGrant {
  return {
    id: "grant-1",
    agentId: "agent:research:alpha",
    targetKind: "tool",
    target: "research.search",
    tenantId: TENANT,
    resourceScope: [],
    usedActions: 0,
    revoked: false,
    createdAtMs: T0,
    ...overrides,
  };
}

function testDelegation(overrides: Partial<Delegation> = {}): Delegation {
  return {
    id: "del-1",
    delegatorInternalUserId: ALICE_ID,
    delegateAgentId: "agent:research:alpha",
    tenantId: TENANT,
    allowedActions: ["job:read"],
    resourceScope: [],
    expiresAtMs: T0 + SVC_DAY,
    usedActions: 0,
    reDelegationAllowed: false,
    revoked: false,
    createdAtMs: T0,
    ...overrides,
  };
}

describe("credentials family on D1 (#7126)", () => {
  it("migration 0105 creates the four tables and the Drizzle schema agrees with its DDL", async () => {
    const { db } = await freshDb();
    // The migration applied without error (ensure is idempotent).
    await ensureIaaaCredentialsSchema(db);
    // Drift pin: the Drizzle mapping and the migration DDL agree on columns.
    expect(Object.keys(getTableColumns(iaaaServiceTokens)).sort()).toEqual([
      "createdAtMs",
      "expiresAtMs",
      "id",
      "recordJson",
      "revokedAtMs",
      "serviceInternalUserId",
      "serviceLogin",
      "status",
      "tenantId",
      "tokenHash",
    ]);
    expect(Object.keys(getTableColumns(iaaaApiKeys)).sort()).toEqual([
      "createdAtMs",
      "expiresAtMs",
      "id",
      "internalUserId",
      "keyHash",
      "recordJson",
      "status",
      "tenantId",
    ]);
    expect(Object.keys(getTableColumns(iaaaBrokerTokens)).sort()).toEqual([
      "broker",
      "createdAtMs",
      "expiresAtMs",
      "id",
      "internalUserId",
      "status",
      "tokenSetJson",
      "updatedAtMs",
    ]);
    expect(Object.keys(getTableColumns(iaaaAgentAccess)).sort()).toEqual([
      "agentId",
      "createdAtMs",
      "delegationJson",
      "grantsJson",
      "status",
      "updatedAtMs",
    ]);
    expect(DRIZZLE_MIGRATIONS.map((m) => m.version)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24,
    ]);
    expect(externalTableSql("iaaa_service_tokens")).toContain("iaaa_service_tokens");
    // applyMigrations records the migration hashes exactly once.
    const applied = await applyMigrations(db as unknown as MigrationDb);
    expect(applied).toEqual([]);
  });

  it("field encryption round-trips, refuses a missing key fail-closed, and rotates via the previous key", async () => {
    const key = testEncryptionKey();
    const service = createFieldEncryptionService({
      IAAA_FIELD_ENCRYPTION_KEY: key,
    });
    const envelope = await service.encrypt("secret-token-set");
    expect(envelope).not.toContain("secret-token-set");
    const parsed = JSON.parse(envelope) as Record<string, unknown>;
    expect(parsed.v).toBe(1);
    // kid is the encrypting key's fingerprint (absolute, not a
    // relative slot name — a relative "current" would go stale
    // the moment the key rotates).
    expect(typeof parsed.kid).toBe("string");
    expect((parsed.kid as string).length).toBeGreaterThan(0);
    expect(await service.decrypt(envelope)).toBe("secret-token-set");

    // A missing key fails the WRITE closed with the named error.
    const noKey = createFieldEncryptionService({});
    await expect(noKey.encrypt("x")).rejects.toThrow(CREDENTIAL_ENCRYPTION_KEY_MISSING);
    // A malformed key is the same named failure, not a fallback.
    const badKey = createFieldEncryptionService({
      IAAA_FIELD_ENCRYPTION_KEY: "too-short",
    });
    await expect(badKey.encrypt("x")).rejects.toThrow(CREDENTIAL_ENCRYPTION_KEY_MISSING);
    // A key that was never configured cannot decrypt the row:
    // the kid matches no configured key — named unavailable,
    // not a silent null, not a fallback key.
    const otherKey = createFieldEncryptionService({
      IAAA_FIELD_ENCRYPTION_KEY: testEncryptionKey(),
    });
    await expect(otherKey.decrypt(envelope)).rejects.toThrow(
      /CREDENTIAL_ENCRYPTION_KEY_UNAVAILABLE/,
    );
    // A tampered envelope (kid matches, authentication fails)
    // is a decrypt failure.
    const tampered = JSON.stringify({
      ...(JSON.parse(envelope) as Record<string, unknown>),
      ct: "AAAA",
    });
    await expect(service.decrypt(tampered)).rejects.toThrow(CREDENTIAL_DECRYPT_FAILED);
    // Rotation: the old key as PREVIOUS decrypts old rows —
    // the row's kid fingerprint matches the previous key, so
    // rotation orphans nothing and needs no data migration.
    const rotated = createFieldEncryptionService({
      IAAA_FIELD_ENCRYPTION_KEY: testEncryptionKey(),
      IAAA_FIELD_ENCRYPTION_KEY_PREVIOUS: key,
    });
    const reEncrypted = await rotated.encrypt("secret-token-set");
    expect(await rotated.decrypt(envelope)).toBe("secret-token-set");
    expect(await rotated.decrypt(reEncrypted)).toBe("secret-token-set");
    // An old row with no matching configured key fails loud
    // with the named unavailable error (not a silent null,
    // not a fallback key).
    const noPrevious = createFieldEncryptionService({
      IAAA_FIELD_ENCRYPTION_KEY: testEncryptionKey(),
    });
    await expect(noPrevious.decrypt(envelope)).rejects.toThrow(
      /CREDENTIAL_ENCRYPTION_KEY_UNAVAILABLE/,
    );
  });

  it("service tokens over D1: mint → verify → rotate → revoke, hash-only, typed projections", async () => {
    const { d1, db } = await freshDb();
    const env = credentialEnv(d1);
    const memberships = await provisionedMemberships();
    const store = serviceTokenStore(env);
    const minted = await mintServiceToken(
      store,
      memberships,
      {
        label: "automation",
        tier: "platform",
        roles: ["member"],
        expiresAtMs: SVC_NOW + 90 * SVC_DAY,
        serviceLogin: SVC_LOGIN,
        serviceInternalUserId: SVC_ID,
        createdBy: SVC_ADMIN,
      },
      SVC_NOW,
    );
    expect(minted.secret).toMatch(/^svc_[A-Za-z0-9_-]{43}$/);
    // The stored bytes never contain the secret — only its hash.
    const rows = d1.sqlite
      .prepare(
        "SELECT id, token_hash, tenant_id, service_login, service_internal_user_id, expires_at_ms, status, revoked_at_ms, created_at_ms, record_json FROM iaaa_service_tokens",
      )
      .all() as Array<Record<string, unknown>>;
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe(minted.token.id);
    expect(rows[0].token_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(rows[0].tenant_id).toBeNull();
    expect(rows[0].service_login).toBe(SVC_LOGIN);
    expect(rows[0].service_internal_user_id).toBe(SVC_ID);
    expect(rows[0].expires_at_ms).toBe(SVC_NOW + 90 * SVC_DAY);
    expect(rows[0].status).toBe("active");
    expect(rows[0].revoked_at_ms).toBeNull();
    expect(rows[0].created_at_ms).toBe(SVC_NOW);
    expect(rows[0].record_json as string).not.toContain(minted.secret);
    expect(rows[0].record_json as string).toContain(rows[0].token_hash as string);

    const verified = await verifyServiceToken(store, memberships, minted.secret, TENANT, SVC_NOW);
    expect(verified).toMatchObject({ serviceLogin: SVC_LOGIN, tier: "platform" });

    const rotated = await rotateServiceToken(
      store,
      minted.token.id,
      SVC_NOW + 180 * SVC_DAY,
      SVC_NOW,
    );
    expect(rotated).not.toBeNull();
    expect(rotated?.secret).not.toBe(minted.secret);
    // The old secret denies on its very next use; the new one verifies.
    expect(await verifyServiceToken(store, memberships, minted.secret, TENANT, SVC_NOW)).toBeNull();
    expect(
      await verifyServiceToken(store, memberships, rotated?.secret, TENANT, SVC_NOW),
    ).toMatchObject({ tokenId: minted.token.id });

    expect(await revokeServiceToken(store, minted.token.id, SVC_NOW)).toBe(true);
    expect(
      await verifyServiceToken(store, memberships, rotated?.secret, TENANT, SVC_NOW),
    ).toBeNull();
    // The revoked record stays, marked revoked, so the admin list shows it.
    const after = d1.sqlite
      .prepare("SELECT status, revoked_at_ms FROM iaaa_service_tokens WHERE id = ?")
      .get(minted.token.id) as { status: string; revoked_at_ms: number };
    expect(after.status).toBe("revoked");
    expect(after.revoked_at_ms).toBe(SVC_NOW);
    // One store: the wired factory and a fresh direct adapter see the same rows.
    const directSvc = createD1ServiceTokenKv(db);
    expect(await directSvc.get(`token:${minted.token.id}`)).toBe(
      await store.get(`token:${minted.token.id}`),
    );
  });

  it("serviceTokenStore throws on an unbound AGENT_DB and ignores the removed BUCKET_PORTS_ENABLED flag", async () => {
    expect(() => serviceTokenStore({} as unknown as Env)).toThrow(/AGENT_DB is not bound/);
    const { d1 } = await freshDb();
    const env = credentialEnv(d1, { BUCKET_PORTS_ENABLED: "1" } as Partial<Env>);
    const memberships = await provisionedMemberships();
    const minted = await mintServiceToken(
      serviceTokenStore(env),
      memberships,
      {
        label: "flag-on",
        tier: "platform",
        roles: ["member"],
        expiresAtMs: SVC_NOW + 90 * SVC_DAY,
        serviceLogin: SVC_LOGIN,
        serviceInternalUserId: SVC_ID,
        createdBy: SVC_ADMIN,
      },
      SVC_NOW,
    );
    expect(
      await verifyServiceToken(serviceTokenStore(env), memberships, minted.secret, TENANT, SVC_NOW),
    ).toMatchObject({ serviceLogin: SVC_LOGIN });
  });

  it("API keys over D1: mint → verify → list → revoke, hash-only, revocation deletes the row", async () => {
    const { d1 } = await freshDb();
    const env = credentialEnv(d1);
    const { key, secret } = await mintApiKey(env, ALICE, "laptop");
    expect(secret).toMatch(/^cfk_[A-Za-z0-9_-]{43}$/);
    expect(await verifyApiKey(env, secret)).toEqual({ login: ALICE, keyId: key.id });
    expect((await listApiKeys(env, ALICE)).map((k) => k.id)).toEqual([key.id]);
    const rows = d1.sqlite
      .prepare(
        "SELECT id, key_hash, internal_user_id, tenant_id, expires_at_ms, status, record_json FROM iaaa_api_keys",
      )
      .all() as Array<Record<string, unknown>>;
    expect(rows).toHaveLength(1);
    expect(rows[0].key_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(rows[0].internal_user_id).toBe(ALICE);
    expect(rows[0].tenant_id).toBeNull();
    expect(rows[0].expires_at_ms).toBeNull();
    expect(rows[0].status).toBe("active");
    expect(rows[0].record_json as string).not.toContain(secret);
    // The D1 store, not the DO: the same key verifies through a fresh adapter.
    expect(
      await createD1ApiKeyKv(createD1CredentialDb(d1 as unknown as D1Database)).get(
        `key:${key.id}`,
      ),
    ).toContain(key.id);
    expect(await revokeApiKey(env, ALICE, key.id)).toBe(true);
    expect(await verifyApiKey(env, secret)).toBeNull();
    expect(await listApiKeys(env, ALICE)).toEqual([]);
    const after = d1.sqlite.prepare("SELECT COUNT(*) AS n FROM iaaa_api_keys").get() as {
      n: number;
    };
    expect(after.n).toBe(0);
    expect(() => apiKeyStore({} as unknown as Env)).toThrow(/AGENT_DB is not bound/);
  });

  it("broker tokens over D1: store → read → revoke through the E*TRADE façade, encrypted at rest", async () => {
    const { d1 } = await freshDb();
    const env = credentialEnv(d1);
    await storeAccessTokens(env, ALICE, "access-token-1", "access-secret-1");
    const stored = await getStoredTokens(env, ALICE);
    expect(stored).toMatchObject({
      accessToken: "access-token-1",
      accessTokenSecret: "access-secret-1",
      userLogin: ALICE,
    });
    // The stored bytes are the v1 envelope — never the plaintext token.
    const rows = d1.sqlite
      .prepare(
        "SELECT id, internal_user_id, broker, token_set_json, expires_at_ms, status FROM iaaa_broker_tokens",
      )
      .all() as Array<Record<string, unknown>>;
    expect(rows).toHaveLength(1);
    // The façade writes the environment-scoped key (the
    // contract's key shape — env segment, then login).
    expect(rows[0].id).toBe(`etrade:token:PROD:${ALICE}`);
    expect(rows[0].internal_user_id).toBe(ALICE);
    expect(rows[0].broker).toBe("etrade");
    expect(rows[0].status).toBe("active");
    expect(rows[0].expires_at_ms).not.toBeNull();
    const envelope = JSON.parse(rows[0].token_set_json as string) as Record<string, unknown>;
    expect(envelope.v).toBe(1);
    expect(typeof envelope.kid).toBe("string");
    expect(rows[0].token_set_json as string).not.toContain("access-token-1");
    // The etrade lister reads D1 (bulk renewal + hasTokens check).
    const listed = await createD1BrokerKv(
      createD1CredentialDb(d1 as unknown as D1Database),
      createFieldEncryptionService(env),
    ).listEntries("etrade:token:");
    expect(listed.map((entry) => entry.key)).toEqual([`etrade:token:PROD:${ALICE}`]);
    expect(JSON.parse(listed[0].value)).toMatchObject({ accessToken: "access-token-1" });

    await revokeStoredTokens(env, ALICE);
    expect(await getStoredTokens(env, ALICE)).toBeNull();
    const after = d1.sqlite.prepare("SELECT COUNT(*) AS n FROM iaaa_broker_tokens").get() as {
      n: number;
    };
    expect(after.n).toBe(0);
  });

  it("broker token writes fail closed with the named error when the encryption key is absent", async () => {
    const { d1 } = await freshDb();
    const env = credentialEnv(d1, { IAAA_FIELD_ENCRYPTION_KEY: undefined });
    await expect(
      storeAccessTokens(env, ALICE, "access-token-1", "access-secret-1"),
    ).rejects.toThrow(CREDENTIAL_ENCRYPTION_KEY_MISSING);
    // Nothing was stored — no plaintext row, no envelope row.
    const rows = d1.sqlite.prepare("SELECT COUNT(*) AS n FROM iaaa_broker_tokens").get() as {
      n: number;
    };
    expect(rows.n).toBe(0);
  });

  it("a TTL-expired broker row reads as absent (the DO TTL, enforced on read)", async () => {
    const { d1, db } = await freshDb();
    const env = credentialEnv(d1);
    const broker = createD1BrokerKv(db, createFieldEncryptionService(env));
    await broker.put(
      "etrade:req_token:TEST:alice",
      JSON.stringify({
        requestToken: "req-1",
        requestTokenSecret: "req-secret-1",
        userLogin: ALICE,
      }),
      { expirationTtl: 900 },
    );
    expect(await broker.get("etrade:req_token:TEST:alice")).toContain("req-1");
    // Expire the row in place (the DO would have deleted it by now).
    d1.sqlite
      .prepare("UPDATE iaaa_broker_tokens SET expires_at_ms = ? WHERE id = ?")
      .run(Date.now() - 1000, "etrade:req_token:TEST:alice");
    expect(await broker.get("etrade:req_token:TEST:alice")).toBeNull();
    expect(await broker.listEntries("etrade:req_token:")).toEqual([]);
  });

  it("a broker row written with no TTL stays readable after its token's expiresAt (the refresh path must read it)", async () => {
    // #7126 regression (p1247): the D1 broker adapter used to
    // fall back to the token set's own `expiresAt` as store
    // expiry, so a Public set whose token had expired read as
    // absent and its refresh — which must READ the expired set
    // to get the refresh token — could never run. The DO put
    // with no TTL never expired the row; only an explicit TTL
    // does. The application (not the store) decides token
    // expiry from the decrypted record.
    const { d1 } = await freshDb();
    const env = credentialEnv(d1);
    await storePublicTokens(env, {
      kind: "oauth",
      accessToken: "stale-access-7126",
      refreshToken: "refresh-7126",
      expiresAt: Date.now() - 1000,
      clientId: "public-client-7126",
      issuer: "https://api.public.example",
      tokenEndpoint: "https://api.public.example/oauth/token",
      storedAt: new Date().toISOString(),
      userLogin: ALICE,
    });
    const read = await getStoredPublicTokens(env, ALICE);
    expect(read?.accessToken).toBe("stale-access-7126");
    expect(read?.refreshToken).toBe("refresh-7126");
  });

  it("broker store/revoke audit lands in the canonical D1 audit store", async () => {
    const { d1 } = await freshDb();
    const auditDb = createD1AuditDb(d1 as unknown as D1Database);
    await ensureIaaaAuditSchema(auditDb);
    const env = credentialEnv(d1);
    await storeAccessTokens(env, ALICE, "access-token-1", "access-secret-1");
    await revokeStoredTokens(env, ALICE);
    const events = d1.sqlite
      .prepare("SELECT action, actor_id FROM iaaa_audit_events ORDER BY seq")
      .all() as Array<Record<string, unknown>>;
    expect(events.map((e) => e.action)).toEqual(["broker_token.stored", "broker_token.revoked"]);
    expect(events[0].actor_id).toBe(ALICE);
  });

  it("a revoke with nothing stored audits nothing (a no-op delete is not a revocation)", async () => {
    // #7126 regression (login_github logout): handleLogout
    // revokes the session login's broker tokens on EVERY logout
    // — usually with no token stored — and the unconditional
    // audit doubled the logout audit with a phantom
    // broker_token.revoked. Only an actual revocation audits.
    const { d1 } = await freshDb();
    const auditDb = createD1AuditDb(d1 as unknown as D1Database);
    await ensureIaaaAuditSchema(auditDb);
    const env = credentialEnv(d1);
    await revokeStoredTokens(env, ALICE);
    const events = d1.sqlite
      .prepare("SELECT action FROM iaaa_audit_events ORDER BY seq")
      .all() as Array<Record<string, unknown>>;
    expect(events).toEqual([]);
  });

  it("agent access over D1: grant + delegation round-trip, identity/approval keys refuse fail-closed", async () => {
    const { db } = await freshDb();
    const kv = createD1AgentAccessKv(db);
    const grants = createKvAgentGrantStore(kv);
    const delegations = createKvDelegationStore(kv);
    const grant = testGrant();
    await grants.put(grant);
    expect(await grants.get(grant.id)).toEqual(grant);
    expect(await grants.listByAgent("agent:research:alpha")).toEqual([grant]);
    const second = testGrant({ id: "grant-2", target: "research.fetch" });
    await grants.put(second);
    expect((await grants.listByAgent("agent:research:alpha")).map((g) => g.id)).toEqual([
      "grant-1",
      "grant-2",
    ]);
    const delegation = testDelegation();
    await delegations.put(delegation);
    expect(await delegations.get(delegation.id)).toEqual(delegation);
    expect(await delegations.listByDelegator(ALICE_ID)).toEqual([delegation]);
    // Agent identities and approvals are not stored in iaaa_agent_access.
    await expect(kv.get("agent-identity:agent:research:alpha")).rejects.toThrow(
      /not stored in iaaa_agent_access/,
    );
    await expect(
      kv.put("agent-identity:agent:research:alpha", JSON.stringify({ id: "agent:research:alpha" })),
    ).rejects.toThrow(/not stored in iaaa_agent_access/);
    await expect(kv.get("approval:appr-1")).rejects.toThrow(/not stored in iaaa_agent_access/);
    await expect(kv.get("nope:unknown")).rejects.toThrow(/outside this family's key space/);
  });

  it("alias reads (#7079): the etrade alias resolution reads the D1 alias store", async () => {
    const { d1 } = await freshDb();
    const env = credentialEnv(d1);
    // No alias recorded: the identity is empty (login-only reads).
    expect(await etradeIdentityFromLogin(env, ALICE)).toEqual({});
    // Record the D1 alias; the resolution now returns the internal id.
    const sessionDb = createD1SessionDb(d1 as unknown as D1Database);
    const aliases = new D1LoginAliasStore(sessionDb);
    await aliases.record({
      aliasKey: `iaaa-alias:login:${ALICE}`,
      internalUserId: ALICE_ID,
      kind: "login",
      createdAtMs: T0,
    });
    await aliases.record({
      aliasKey: `iaaa-alias:user:${ALICE_ID}`,
      internalUserId: ALICE_ID,
      kind: "user",
      createdAtMs: T0,
    });
    expect(await etradeIdentityFromLogin(env, ALICE)).toEqual({
      internalUserId: ALICE_ID,
    });
  });
});

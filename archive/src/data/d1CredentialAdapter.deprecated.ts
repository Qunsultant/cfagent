// @deprecated Archived 2026-12-23 (#7666 slice 3): superseded by src/supra/suprasec/adapters/d1CredentialAdapter.ts; consumers import @supra/sec. #CISO-bhdm
/**
 * Issue #7126 (#6803 Credentials family) — the Credentials
 * state family on D1, out of the SessionQuota DO.
 *
 * Built on the foundation's drizzle D1 pattern (the
 * d1SessionAdapter / d1MembershipAdapter / d1AuditAdapter
 * family): the tables are the foundation's
 * (src/data/drizzleSchema.ts; DDL authority migration 0105
 * in src/data/migrationRunner.ts), the schema is ensured
 * through the foundation's versioned migration runner, and
 * all query-builder sites live here, inside src/data/ —
 * never above the layer.
 *
 * What this adapter owns (the Credentials family only):
 *  - service tokens: a KvLike over iaaa_service_tokens.
 *  - API keys: a KvLike over iaaa_api_keys.
 *  - broker tokens: a KvLike over iaaa_broker_tokens, with
 *    the token set ENCRYPTED at rest (the #6819 AES-GCM v1
 *    envelope, src/supra/suprasec/core/crypto/fieldEncryption.ts).
 *  - agent access: a KvLike over iaaa_agent_access.
 *
 * Why KvLike adapters (not a rewrite of the callers): the
 * credential modules (serviceTokens, apiKeys, etradeOAuth,
 * ibkrOAuth, publicOAuth, agentAccess) are storage-agnostic
 * over KvLike — mint/verify/rotate/revoke, the OAuth
 * candidate-key chains, and the grant/delegation stores all
 * take a KvLike. The substrate changes from the DO to D1
 * here, in the adapters, and every caller keeps its exact
 * semantics (hash-only storage, shown-once issuance, expiry,
 * revocation, candidate fallback order). The DO key shapes
 * are the contract and are preserved verbatim.
 *
 * Derived indexes, not stored ones: the DO buckets kept
 * explicit index keys (`hash:<sha>`, `subject:<uid>`,
 * `index:all`, `user:<login>`, `agent-grants:<agentId>`,
 * `delegations:<delegatorId>`). On D1 those indexes are
 * DERIVED from the typed rows (the #6238 lesson — a stored
 * index can drift from its records; a derived one cannot):
 * a put of an index key is a no-op, a get reads the rows.
 * The record keys (`token:<id>`, `key:<id>`,
 * `agent-grant:<id>`, `delegation:<id>`) and the broker keys
 * (every key — the broker table is keyed by the full
 * credential key) are stored rows.
 *
 * TTL: D1 has no TTL. A put carrying `expirationTtl` stamps
 * expires_at_ms, and a get past that deadline reads as
 * absent — the DO's TTL-by-deletion, enforced on read (the
 * sessions precedent: the row persists past expiry, callers
 * re-check). Broker request tokens (900s), access tokens
 * (86400s), and public pending records all rely on this.
 *
 * Encryption: ONLY the broker table encrypts (the token set
 * is a secret at rest). Service tokens and API keys store
 * SHA-256 hashes only — the secret itself is never stored —
 * and need no encryption. Agent grants/delegations are
 * authorization data, not secrets. A broker put with no
 * usable key throws the named
 * CREDENTIAL_ENCRYPTION_KEY_MISSING (fail-closed, never
 * silently plaintext). A broker get that cannot decrypt a
 * row returns null for that row (a corrupt candidate never
 * blocks a healthy fallback — the etrade candidate-key
 * chain's rule); the bytes stay untouched.
 *
 * Unknown keys fail closed: a get/put/delete of a key
 * outside the family's key space throws, so a caller wiring
 * the wrong key space surfaces immediately (the d1AliasKv
 * precedent) instead of scattering rows. Agent identities
 * (`agent-identity:<id>`) and approvals (`approval:<id>`)
 * are refused: identities have no column in the Phase 0
 * §3.5 design and approvals belong to the Proposals slice.
 *
 * Zero data migration: the tables start empty. The DO
 * credential history is retained in place, unread by these
 * stores. Pre-slice tokens/keys are re-issued through the
 * panels; broker accounts are re-authorized through OAuth;
 * grants/delegations are re-created through the delegation
 * UX.
 */
import { type DrizzleD1Database } from "drizzle-orm/d1";
import { createDrizzleD1Db } from "./d1QueryLogger";
import { and, asc, eq, like } from "drizzle-orm";
import {
  iaaaAgentAccess,
  iaaaApiKeys,
  iaaaBrokerTokens,
  iaaaServiceTokens,
} from "./drizzleSchema";
import type { FieldEncryptionService } from "@supra/sec/crypto/fieldEncryption";
import type { KvLike } from "@supra/sec/ports/kvResilience";

/** Drizzle D1 database object carrying the Credentials family schema. */
export type IaaaCredentialsDb = DrizzleD1Database<{
  iaaaServiceTokens: typeof iaaaServiceTokens;
  iaaaApiKeys: typeof iaaaApiKeys;
  iaaaBrokerTokens: typeof iaaaBrokerTokens;
  iaaaAgentAccess: typeof iaaaAgentAccess;
}>;

/** Build the Drizzle D1 database object from a bound D1 client. */
export function createD1CredentialDb(d1: D1Database): IaaaCredentialsDb {
  return createDrizzleD1Db(d1, {
    schema: {
      iaaaServiceTokens,
      iaaaApiKeys,
      iaaaBrokerTokens,
      iaaaAgentAccess,
    },
  });
}

/** Idempotent schema-ensure: applies migration 0105 if unapplied.
 * @deprecated S4 (#6118) — runtime schema migration is deprecated, superseded by scripts/ci/predeploy-d1-migrate.mjs (D1 DDL runs pre-deploy only). Do not call from new code.
 */
export async function ensureIaaaCredentialsSchema(
  db: IaaaCredentialsDb,
): Promise<number[]> {
  void db;
  return []; // D1 DDL runs pre-deployment (#7331)
}

/** Row shapes (Drizzle select). */
type IaaaServiceTokenRow = typeof iaaaServiceTokens.$inferSelect;
type IaaaApiKeyRow = typeof iaaaApiKeys.$inferSelect;
type IaaaBrokerTokenRow = typeof iaaaBrokerTokens.$inferSelect;
type IaaaAgentAccessRow = typeof iaaaAgentAccess.$inferSelect;

function parseJsonObject(value: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(value);
    if (typeof parsed !== "object" || parsed === null) return null;
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function unknownKeyError(family: string, key: string): Error {
  return new Error(
    `D1 ${family} kv cannot use key ${key}: the key is outside this family's key space`,
  );
}

/** Escape a LIKE prefix so `%`, `_`, `\` match literally. */
function escapeLikePrefix(prefix: string): string {
  return prefix.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_");
}

/**
 * Shared lazy-ensure: every store operation ensures the
 * migration first (memoized per store instance, like
 * D1AuditStore / D1MembershipStore).
 */
abstract class D1CredentialStoreBase {
  private ensured: Promise<void> | null = null;

  constructor(protected readonly db: IaaaCredentialsDb) {}

  protected ensure(): Promise<void> {
    if (!this.ensured) {
      this.ensured = ensureIaaaCredentialsSchema(this.db).then(() => undefined);
    }
    return this.ensured;
  }
}

// ---------------------------------------------------------------------------
// Service tokens over iaaa_service_tokens
// ---------------------------------------------------------------------------

const SVC_TOKEN_PREFIX = "token:";
const SVC_HASH_PREFIX = "hash:";
const SVC_SUBJECT_PREFIX = "subject:";
const SVC_ALL_INDEX_KEY = "index:all";

interface ServiceTokenRecordShape {
  hash: string;
  serviceInternalUserId: string;
  tenantId?: string | null;
  serviceLogin?: string;
  expiresAtMs?: number;
  revokedAtMs?: number | null;
  createdAtMs?: number;
}

function parseServiceTokenRecord(value: string): ServiceTokenRecordShape | null {
  const parsed = parseJsonObject(value);
  if (!parsed) return null;
  if (!isNonEmptyString(parsed.hash)) return null;
  if (!isNonEmptyString(parsed.serviceInternalUserId)) return null;
  return parsed as unknown as ServiceTokenRecordShape;
}

function serviceTokenToRow(
  id: string,
  record: ServiceTokenRecordShape,
  value: string,
): typeof iaaaServiceTokens.$inferInsert {
  const revokedAtMs =
    typeof record.revokedAtMs === "number" ? record.revokedAtMs : null;
  return {
    id,
    tokenHash: record.hash,
    tenantId:
      typeof record.tenantId === "string" ? record.tenantId : null,
    serviceLogin:
      typeof record.serviceLogin === "string" ? record.serviceLogin : "",
    serviceInternalUserId: record.serviceInternalUserId,
    expiresAtMs:
      typeof record.expiresAtMs === "number" ? record.expiresAtMs : 0,
    status: revokedAtMs !== null ? "revoked" : "active",
    revokedAtMs,
    createdAtMs:
      typeof record.createdAtMs === "number" ? record.createdAtMs : Date.now(),
    recordJson: value,
  };
}

/**
 * The service_tokens bucket as a KvLike over
 * iaaa_service_tokens. `token:<id>` rows carry the record;
 * `hash:<sha>` reads derive from the token_hash column
 * (active rows only — a revoked token's hash reads absent,
 * the 0-ms revocation rule); `subject:<uid>` and `index:all`
 * reads derive from the rows; puts of the derived index keys
 * are no-ops (the rows are the index).
 */
export class D1ServiceTokenKvStore
  extends D1CredentialStoreBase
  implements KvLike
{
  async get(key: string): Promise<string | null> {
    await this.ensure();
    if (key.startsWith(SVC_TOKEN_PREFIX)) {
      const rows = await this.db
        .select()
        .from(iaaaServiceTokens)
        .where(eq(iaaaServiceTokens.id, key.slice(SVC_TOKEN_PREFIX.length)))
        .limit(1);
      return rows[0] ? rows[0].recordJson : null;
    }
    if (key.startsWith(SVC_HASH_PREFIX)) {
      const rows = await this.db
        .select({ id: iaaaServiceTokens.id })
        .from(iaaaServiceTokens)
        .where(
          and(
            eq(iaaaServiceTokens.tokenHash, key.slice(SVC_HASH_PREFIX.length)),
            eq(iaaaServiceTokens.status, "active"),
          ),
        )
        .limit(1);
      return rows[0] ? rows[0].id : null;
    }
    if (key.startsWith(SVC_SUBJECT_PREFIX)) {
      const rows = await this.db
        .select({ id: iaaaServiceTokens.id })
        .from(iaaaServiceTokens)
        .where(
          eq(
            iaaaServiceTokens.serviceInternalUserId,
            key.slice(SVC_SUBJECT_PREFIX.length),
          ),
        )
        .orderBy(asc(iaaaServiceTokens.createdAtMs), asc(iaaaServiceTokens.id));
      return JSON.stringify(rows.map((row) => row.id));
    }
    if (key === SVC_ALL_INDEX_KEY) {
      const rows = await this.db
        .select({ id: iaaaServiceTokens.id })
        .from(iaaaServiceTokens)
        .orderBy(asc(iaaaServiceTokens.createdAtMs), asc(iaaaServiceTokens.id));
      return JSON.stringify(rows.map((row) => row.id));
    }
    throw unknownKeyError("service-token", key);
  }

  async put(key: string, value: string): Promise<void> {
    await this.ensure();
    if (key.startsWith(SVC_TOKEN_PREFIX)) {
      const record = parseServiceTokenRecord(value);
      if (!record) {
        throw new Error(
          `D1 service-token kv cannot write ${key}: value is not a service token record`,
        );
      }
      const id = key.slice(SVC_TOKEN_PREFIX.length);
      const row = serviceTokenToRow(id, record, value);
      await this.db
        .insert(iaaaServiceTokens)
        .values(row)
        .onConflictDoUpdate({
          target: iaaaServiceTokens.id,
          set: {
            tokenHash: row.tokenHash,
            tenantId: row.tenantId,
            serviceLogin: row.serviceLogin,
            serviceInternalUserId: row.serviceInternalUserId,
            expiresAtMs: row.expiresAtMs,
            status: row.status,
            revokedAtMs: row.revokedAtMs,
            createdAtMs: row.createdAtMs,
            recordJson: row.recordJson,
          },
        });
      return;
    }
    if (
      key.startsWith(SVC_HASH_PREFIX) ||
      key.startsWith(SVC_SUBJECT_PREFIX) ||
      key === SVC_ALL_INDEX_KEY
    ) {
      // Derived index: the rows are the index; nothing to store.
      return;
    }
    throw unknownKeyError("service-token", key);
  }

  async delete(key: string): Promise<void> {
    await this.ensure();
    if (key.startsWith(SVC_TOKEN_PREFIX)) {
      await this.db
        .delete(iaaaServiceTokens)
        .where(eq(iaaaServiceTokens.id, key.slice(SVC_TOKEN_PREFIX.length)));
      return;
    }
    if (
      key.startsWith(SVC_HASH_PREFIX) ||
      key.startsWith(SVC_SUBJECT_PREFIX) ||
      key === SVC_ALL_INDEX_KEY
    ) {
      // Derived index: nothing stored, nothing to delete.
      return;
    }
    throw unknownKeyError("service-token", key);
  }

  async putIfAbsent(key: string, value: string): Promise<boolean> {
    // Best-effort only: D1 has no compare-and-swap here, so
    // two concurrent callers can both observe "absent". No
    // service-token operation uses putIfAbsent; this exists
    // so the KvLike shape is complete (the d1AliasKv
    // precedent).
    if ((await this.get(key)) !== null) return false;
    await this.put(key, value);
    return true;
  }
}

/** The service_tokens bucket as a KvLike over D1. */
export function createD1ServiceTokenKv(db: IaaaCredentialsDb): KvLike {
  return new D1ServiceTokenKvStore(db);
}

// ---------------------------------------------------------------------------
// API keys over iaaa_api_keys
// ---------------------------------------------------------------------------

const KEY_RECORD_PREFIX = "key:";
const KEY_HASH_PREFIX = "hash:";
const KEY_USER_PREFIX = "user:";

interface ApiKeyRecordShape {
  hash: string;
  login: string;
  createdAt?: string;
}

function parseApiKeyRecord(value: string): ApiKeyRecordShape | null {
  const parsed = parseJsonObject(value);
  if (!parsed) return null;
  if (!isNonEmptyString(parsed.hash)) return null;
  if (!isNonEmptyString(parsed.login)) return null;
  return parsed as unknown as ApiKeyRecordShape;
}

function apiKeyToRow(
  id: string,
  record: ApiKeyRecordShape,
  value: string,
): typeof iaaaApiKeys.$inferInsert {
  let createdAtMs = Date.now();
  if (typeof record.createdAt === "string") {
    const parsed = Date.parse(record.createdAt);
    if (!Number.isNaN(parsed)) createdAtMs = parsed;
  }
  return {
    id,
    keyHash: record.hash,
    // API keys are login-bound: the column carries the
    // minting login (see the table comment in drizzleSchema).
    internalUserId: record.login,
    tenantId: null,
    expiresAtMs: null,
    status: "active",
    createdAtMs,
    recordJson: value,
  };
}

/**
 * The api_keys bucket as a KvLike over iaaa_api_keys.
 * `key:<id>` rows carry the record; `hash:<sha>` reads derive
 * from the key_hash column; `user:<login>` reads derive from
 * the internal_user_id column; puts of the derived index keys
 * are no-ops. Revocation deletes the row (as before).
 */
export class D1ApiKeyKvStore extends D1CredentialStoreBase implements KvLike {
  async get(key: string): Promise<string | null> {
    await this.ensure();
    if (key.startsWith(KEY_RECORD_PREFIX)) {
      const rows = await this.db
        .select()
        .from(iaaaApiKeys)
        .where(eq(iaaaApiKeys.id, key.slice(KEY_RECORD_PREFIX.length)))
        .limit(1);
      return rows[0] ? rows[0].recordJson : null;
    }
    if (key.startsWith(KEY_HASH_PREFIX)) {
      const rows = await this.db
        .select({ id: iaaaApiKeys.id })
        .from(iaaaApiKeys)
        .where(eq(iaaaApiKeys.keyHash, key.slice(KEY_HASH_PREFIX.length)))
        .limit(1);
      return rows[0] ? rows[0].id : null;
    }
    if (key.startsWith(KEY_USER_PREFIX)) {
      const rows = await this.db
        .select({ id: iaaaApiKeys.id })
        .from(iaaaApiKeys)
        .where(eq(iaaaApiKeys.internalUserId, key.slice(KEY_USER_PREFIX.length)))
        .orderBy(asc(iaaaApiKeys.createdAtMs), asc(iaaaApiKeys.id));
      return JSON.stringify(rows.map((row) => row.id));
    }
    throw unknownKeyError("api-key", key);
  }

  async put(key: string, value: string): Promise<void> {
    await this.ensure();
    if (key.startsWith(KEY_RECORD_PREFIX)) {
      const record = parseApiKeyRecord(value);
      if (!record) {
        throw new Error(
          `D1 api-key kv cannot write ${key}: value is not an API key record`,
        );
      }
      const id = key.slice(KEY_RECORD_PREFIX.length);
      const row = apiKeyToRow(id, record, value);
      await this.db
        .insert(iaaaApiKeys)
        .values(row)
        .onConflictDoUpdate({
          target: iaaaApiKeys.id,
          set: {
            keyHash: row.keyHash,
            internalUserId: row.internalUserId,
            tenantId: row.tenantId,
            expiresAtMs: row.expiresAtMs,
            status: row.status,
            createdAtMs: row.createdAtMs,
            recordJson: row.recordJson,
          },
        });
      return;
    }
    if (key.startsWith(KEY_HASH_PREFIX) || key.startsWith(KEY_USER_PREFIX)) {
      // Derived index: the rows are the index; nothing to store.
      return;
    }
    throw unknownKeyError("api-key", key);
  }

  async delete(key: string): Promise<void> {
    await this.ensure();
    if (key.startsWith(KEY_RECORD_PREFIX)) {
      await this.db
        .delete(iaaaApiKeys)
        .where(eq(iaaaApiKeys.id, key.slice(KEY_RECORD_PREFIX.length)));
      return;
    }
    if (key.startsWith(KEY_HASH_PREFIX) || key.startsWith(KEY_USER_PREFIX)) {
      // Derived index: nothing stored, nothing to delete.
      return;
    }
    throw unknownKeyError("api-key", key);
  }

  async putIfAbsent(key: string, value: string): Promise<boolean> {
    // Best-effort only (see D1ServiceTokenKvStore).
    if ((await this.get(key)) !== null) return false;
    await this.put(key, value);
    return true;
  }
}

/** The api_keys bucket as a KvLike over D1. */
export function createD1ApiKeyKv(db: IaaaCredentialsDb): KvLike {
  return new D1ApiKeyKvStore(db);
}

// ---------------------------------------------------------------------------
// Broker tokens over iaaa_broker_tokens (encrypted at rest)
// ---------------------------------------------------------------------------

function brokerOfKey(key: string): string {
  const segment = key.split(":")[0];
  return segment ? segment : "unknown";
}

function ownerOfValue(value: string): string | null {
  const parsed = parseJsonObject(value);
  if (!parsed) return null;
  if (isNonEmptyString(parsed.userLogin)) return parsed.userLogin;
  if (isNonEmptyString(parsed.login)) return parsed.login;
  return null;
}

/**
 * Store-level expiry for a broker row. ONLY an explicit
 * `expirationTtl` (the DO `put` option) sets one — etrade
 * access tokens (86400s), request tokens (900s), public
 * pendings (PENDING_MAX_AGE_MS). A put with NO ttl stores
 * with NO store-level expiry (expires_at_ms NULL), exactly
 * the DO contract: the token set's own `expiresAt` is
 * APPLICATION data, not store expiry — the refresh paths
 * (public `usableAccessToken`, ibkr `getIbkrAccessToken`)
 * must READ an expired set to refresh it, and the app
 * layers decide expiry from the decrypted record. Falling
 * back to the JSON's `expiresAt` here hid expired sets from
 * their own refresh and broke the Public refresh (p1247).
 */
function expiryOfValue(
  _value: string,
  expirationTtlSeconds: number | undefined,
  nowMs: number,
): number | null {
  if (typeof expirationTtlSeconds === "number") {
    return nowMs + expirationTtlSeconds * 1000;
  }
  return null;
}

/**
 * The broker buckets (etrade / ibkr / public) as a KvLike
 * over iaaa_broker_tokens. EVERY key is a stored row (id is
 * the full credential key); EVERY value is encrypted at rest
 * (the #6819 envelope — a put with no usable key throws the
 * named CREDENTIAL_ENCRYPTION_KEY_MISSING before any write).
 * A get past expires_at_ms reads as absent (the DO TTL,
 * enforced on read); a get that cannot decrypt reads as
 * absent for that row (a corrupt candidate never blocks a
 * healthy fallback). listEntries(prefix) is the D1 etrade
 * lister (bulk renewal + the offboarding hasTokens check):
 * rows under the prefix, unexpired, decrypted.
 */
export class D1BrokerTokenKvStore
  extends D1CredentialStoreBase
  implements KvLike
{
  constructor(
    db: IaaaCredentialsDb,
    private readonly encryption: FieldEncryptionService,
  ) {
    super(db);
  }

  private async readRow(key: string): Promise<IaaaBrokerTokenRow | null> {
    const rows = await this.db
      .select()
      .from(iaaaBrokerTokens)
      .where(eq(iaaaBrokerTokens.id, key))
      .limit(1);
    return rows[0] ?? null;
  }

  private isExpired(row: IaaaBrokerTokenRow, nowMs: number): boolean {
    return row.expiresAtMs !== null && row.expiresAtMs <= nowMs;
  }

  /** Decrypt one row's token_set_json, or null when unreadable. */
  private async decryptRow(row: IaaaBrokerTokenRow): Promise<string | null> {
    try {
      return await this.encryption.decrypt(row.tokenSetJson);
    } catch {
      return null;
    }
  }

  async get(key: string): Promise<string | null> {
    await this.ensure();
    const row = await this.readRow(key);
    if (!row) return null;
    if (this.isExpired(row, Date.now())) return null;
    return this.decryptRow(row);
  }

  async put(
    key: string,
    value: string,
    options?: { expirationTtl?: number },
  ): Promise<void> {
    await this.ensure();
    // Encrypt BEFORE any write: a missing key fails closed
    // here, never after a plaintext row exists.
    const encrypted = await this.encryption.encrypt(value);
    const nowMs = Date.now();
    const existing = await this.readRow(key);
    const row: typeof iaaaBrokerTokens.$inferInsert = {
      id: key,
      internalUserId: ownerOfValue(value),
      broker: brokerOfKey(key),
      tokenSetJson: encrypted,
      expiresAtMs: expiryOfValue(value, options?.expirationTtl, nowMs),
      status: "active",
      createdAtMs: existing ? existing.createdAtMs : nowMs,
      updatedAtMs: nowMs,
    };
    await this.db
      .insert(iaaaBrokerTokens)
      .values(row)
      .onConflictDoUpdate({
        target: iaaaBrokerTokens.id,
        set: {
          internalUserId: row.internalUserId,
          broker: row.broker,
          tokenSetJson: row.tokenSetJson,
          expiresAtMs: row.expiresAtMs,
          status: row.status,
          updatedAtMs: row.updatedAtMs,
        },
      });
  }

  async delete(key: string): Promise<void> {
    await this.ensure();
    await this.db
      .delete(iaaaBrokerTokens)
      .where(eq(iaaaBrokerTokens.id, key));
  }

  async putIfAbsent(key: string, value: string): Promise<boolean> {
    // Best-effort only (see D1ServiceTokenKvStore). No
    // broker operation uses putIfAbsent — the renewal
    // single-flight claim stays on the DO ClaimPort, which
    // is the atomic consume the D1 adapter cannot offer.
    if ((await this.get(key)) !== null) return false;
    await this.put(key, value);
    return true;
  }

  /**
   * List the stored entries under a key prefix, decrypted.
   * Unexpired rows only; a row that cannot decrypt is
   * skipped (never served, never blocks the listing).
   */
  async listEntries(
    prefix: string,
  ): Promise<Array<{ key: string; value: string }>> {
    await this.ensure();
    const nowMs = Date.now();
    const rows = await this.db
      .select()
      .from(iaaaBrokerTokens)
      .where(like(iaaaBrokerTokens.id, `${escapeLikePrefix(prefix)}%`))
      .orderBy(asc(iaaaBrokerTokens.id));
    const out: Array<{ key: string; value: string }> = [];
    for (const row of rows) {
      if (this.isExpired(row, nowMs)) continue;
      const value = await this.decryptRow(row);
      if (value === null) continue;
      out.push({ key: row.id, value });
    }
    return out;
  }
}

/** A broker bucket as a KvLike over D1 (values encrypted at rest). */
export function createD1BrokerKv(
  db: IaaaCredentialsDb,
  encryption: FieldEncryptionService,
): D1BrokerTokenKvStore {
  return new D1BrokerTokenKvStore(db, encryption);
}

// ---------------------------------------------------------------------------
// Agent access over iaaa_agent_access
// ---------------------------------------------------------------------------

const AGENT_IDENTITY_PREFIX = "agent-identity:";
const AGENT_GRANT_PREFIX = "agent-grant:";
const AGENT_GRANTS_INDEX_PREFIX = "agent-grants:";
const DELEGATION_PREFIX = "delegation:";
const DELEGATIONS_INDEX_PREFIX = "delegations:";
const APPROVAL_PREFIX = "approval:";

function parseJsonArray(value: string | null): Array<Record<string, unknown>> {
  if (value === null) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (entry): entry is Record<string, unknown> =>
        typeof entry === "object" && entry !== null,
    );
  } catch {
    // A corrupt array reads as empty at the adapter layer;
    // the agentAccess guards (isAgentGrantValue /
    // isDelegationValue) still refuse corrupt entries, and a
    // later put overwrites the corrupt bytes with the live set.
    return [];
  }
}

function agentRowToGrants(row: IaaaAgentAccessRow): Array<Record<string, unknown>> {
  return parseJsonArray(row.grantsJson);
}

function agentRowToDelegations(
  row: IaaaAgentAccessRow,
): Array<Record<string, unknown>> {
  return parseJsonArray(row.delegationJson);
}

/**
 * The agent-access key space as a KvLike over
 * iaaa_agent_access. One row per agent: grants_json is the
 * agent's AgentGrant array, delegation_json the Delegation
 * array where the agent is the delegate. `agent-grant:<id>`
 * / `delegation:<id>` reads scan the rows for the id (the
 * grant/delegation tables are small — grants are
 * per-agent, few); the `agent-grants:<agentId>` /
 * `delegations:<delegatorId>` indexes derive from the
 * arrays (puts of the index keys are no-ops).
 * `agent-identity:` and `approval:` keys throw fail-closed:
 * identities have no column in the Phase 0 §3.5 design and
 * approvals belong to the Proposals slice.
 */
export class D1AgentAccessKvStore
  extends D1CredentialStoreBase
  implements KvLike
{
  private async readAllRows(): Promise<IaaaAgentAccessRow[]> {
    return this.db
      .select()
      .from(iaaaAgentAccess)
      .orderBy(asc(iaaaAgentAccess.agentId));
  }

  private async readRow(agentId: string): Promise<IaaaAgentAccessRow | null> {
    const rows = await this.db
      .select()
      .from(iaaaAgentAccess)
      .where(eq(iaaaAgentAccess.agentId, agentId))
      .limit(1);
    return rows[0] ?? null;
  }

  private async upsertRow(
    agentId: string,
    grants: Array<Record<string, unknown>>,
    delegations: Array<Record<string, unknown>>,
    nowMs: number,
  ): Promise<void> {
    const existing = await this.readRow(agentId);
    const row: typeof iaaaAgentAccess.$inferInsert = {
      agentId,
      grantsJson: JSON.stringify(grants),
      delegationJson: JSON.stringify(delegations),
      status: "active",
      createdAtMs: existing ? existing.createdAtMs : nowMs,
      updatedAtMs: nowMs,
    };
    await this.db
      .insert(iaaaAgentAccess)
      .values(row)
      .onConflictDoUpdate({
        target: iaaaAgentAccess.agentId,
        set: {
          grantsJson: row.grantsJson,
          delegationJson: row.delegationJson,
          status: row.status,
          updatedAtMs: row.updatedAtMs,
        },
      });
  }

  private async getGrant(id: string): Promise<string | null> {
    const rows = await this.readAllRows();
    for (const row of rows) {
      const found = agentRowToGrants(row).find((grant) => grant.id === id);
      if (found) return JSON.stringify(found);
    }
    return null;
  }

  private async putGrant(id: string, value: string): Promise<void> {
    const parsed = parseJsonObject(value);
    if (
      !parsed ||
      parsed.id !== id ||
      !isNonEmptyString(parsed.agentId)
    ) {
      throw new Error(
        `D1 agent-access kv cannot write agent-grant:${id}: value is not an agent grant for that id`,
      );
    }
    const agentId = parsed.agentId;
    const nowMs = Date.now();
    const existing = await this.readRow(agentId);
    const grants = existing ? agentRowToGrants(existing) : [];
    const delegations = existing ? agentRowToDelegations(existing) : [];
    const index = grants.findIndex((grant) => grant.id === id);
    if (index === -1) grants.push(parsed);
    else grants[index] = parsed;
    await this.upsertRow(agentId, grants, delegations, nowMs);
  }

  private async deleteGrant(id: string): Promise<void> {
    const rows = await this.readAllRows();
    for (const row of rows) {
      const grants = agentRowToGrants(row);
      if (!grants.some((grant) => grant.id === id)) continue;
      await this.upsertRow(
        row.agentId,
        grants.filter((grant) => grant.id !== id),
        agentRowToDelegations(row),
        Date.now(),
      );
      return;
    }
  }

  private async getGrantsIndex(agentId: string): Promise<string | null> {
    const row = await this.readRow(agentId);
    if (!row) return null;
    const ids = agentRowToGrants(row)
      .map((grant) => grant.id)
      .filter((id): id is string => typeof id === "string");
    return JSON.stringify(ids);
  }

  private async getDelegation(id: string): Promise<string | null> {
    const rows = await this.readAllRows();
    for (const row of rows) {
      const found = agentRowToDelegations(row).find(
        (delegation) => delegation.id === id,
      );
      if (found) return JSON.stringify(found);
    }
    return null;
  }

  private async putDelegation(id: string, value: string): Promise<void> {
    const parsed = parseJsonObject(value);
    if (
      !parsed ||
      parsed.id !== id ||
      !isNonEmptyString(parsed.delegateAgentId)
    ) {
      throw new Error(
        `D1 agent-access kv cannot write delegation:${id}: value is not a delegation for that id`,
      );
    }
    const agentId = parsed.delegateAgentId;
    const nowMs = Date.now();
    const existing = await this.readRow(agentId);
    const grants = existing ? agentRowToGrants(existing) : [];
    const delegations = existing ? agentRowToDelegations(existing) : [];
    const index = delegations.findIndex((delegation) => delegation.id === id);
    if (index === -1) delegations.push(parsed);
    else delegations[index] = parsed;
    await this.upsertRow(agentId, grants, delegations, nowMs);
  }

  private async getDelegationsIndex(
    delegatorInternalUserId: string,
  ): Promise<string | null> {
    const rows = await this.readAllRows();
    const ids: string[] = [];
    let found = false;
    for (const row of rows) {
      for (const delegation of agentRowToDelegations(row)) {
        if (
          delegation.delegatorInternalUserId === delegatorInternalUserId &&
          typeof delegation.id === "string"
        ) {
          found = true;
          ids.push(delegation.id);
        }
      }
    }
    return found ? JSON.stringify(ids) : null;
  }

  async get(key: string): Promise<string | null> {
    await this.ensure();
    if (key.startsWith(AGENT_GRANT_PREFIX)) {
      return this.getGrant(key.slice(AGENT_GRANT_PREFIX.length));
    }
    if (key.startsWith(AGENT_GRANTS_INDEX_PREFIX)) {
      return this.getGrantsIndex(key.slice(AGENT_GRANTS_INDEX_PREFIX.length));
    }
    if (key.startsWith(DELEGATION_PREFIX)) {
      return this.getDelegation(key.slice(DELEGATION_PREFIX.length));
    }
    if (key.startsWith(DELEGATIONS_INDEX_PREFIX)) {
      return this.getDelegationsIndex(
        key.slice(DELEGATIONS_INDEX_PREFIX.length),
      );
    }
    if (
      key.startsWith(AGENT_IDENTITY_PREFIX) ||
      key.startsWith(APPROVAL_PREFIX)
    ) {
      throw new Error(
        `D1 agent-access kv cannot read ${key}: agent identities and approvals are not stored in iaaa_agent_access ` +
          `(identities have no column in the Phase 0 §3.5 design; approvals belong to the Proposals slice)`,
      );
    }
    throw unknownKeyError("agent-access", key);
  }

  async put(key: string, value: string): Promise<void> {
    await this.ensure();
    if (key.startsWith(AGENT_GRANT_PREFIX)) {
      await this.putGrant(key.slice(AGENT_GRANT_PREFIX.length), value);
      return;
    }
    if (key.startsWith(AGENT_GRANTS_INDEX_PREFIX)) {
      // Derived index: the grants array is the index.
      return;
    }
    if (key.startsWith(DELEGATION_PREFIX)) {
      await this.putDelegation(key.slice(DELEGATION_PREFIX.length), value);
      return;
    }
    if (key.startsWith(DELEGATIONS_INDEX_PREFIX)) {
      // Derived index: the delegation arrays are the index.
      return;
    }
    if (
      key.startsWith(AGENT_IDENTITY_PREFIX) ||
      key.startsWith(APPROVAL_PREFIX)
    ) {
      throw new Error(
        `D1 agent-access kv cannot write ${key}: agent identities and approvals are not stored in iaaa_agent_access ` +
          `(identities have no column in the Phase 0 §3.5 design; approvals belong to the Proposals slice)`,
      );
    }
    throw unknownKeyError("agent-access", key);
  }

  async delete(key: string): Promise<void> {
    await this.ensure();
    if (key.startsWith(AGENT_GRANT_PREFIX)) {
      await this.deleteGrant(key.slice(AGENT_GRANT_PREFIX.length));
      return;
    }
    if (
      key.startsWith(AGENT_GRANTS_INDEX_PREFIX) ||
      key.startsWith(DELEGATIONS_INDEX_PREFIX)
    ) {
      // Derived index: nothing stored, nothing to delete.
      return;
    }
    if (key.startsWith(DELEGATION_PREFIX)) {
      const rows = await this.readAllRows();
      for (const row of rows) {
        const delegations = agentRowToDelegations(row);
        if (!delegations.some((d) => d.id === key.slice(DELEGATION_PREFIX.length))) {
          continue;
        }
        await this.upsertRow(
          row.agentId,
          agentRowToGrants(row),
          delegations.filter((d) => d.id !== key.slice(DELEGATION_PREFIX.length)),
          Date.now(),
        );
        return;
      }
      return;
    }
    if (
      key.startsWith(AGENT_IDENTITY_PREFIX) ||
      key.startsWith(APPROVAL_PREFIX)
    ) {
      throw new Error(
        `D1 agent-access kv cannot delete ${key}: agent identities and approvals are not stored in iaaa_agent_access`,
      );
    }
    throw unknownKeyError("agent-access", key);
  }

  async putIfAbsent(key: string, value: string): Promise<boolean> {
    // Best-effort only (see D1ServiceTokenKvStore).
    if ((await this.get(key)) !== null) return false;
    await this.put(key, value);
    return true;
  }
}

/** The agent-access key space as a KvLike over D1. */
export function createD1AgentAccessKv(db: IaaaCredentialsDb): KvLike {
  return new D1AgentAccessKvStore(db);
}

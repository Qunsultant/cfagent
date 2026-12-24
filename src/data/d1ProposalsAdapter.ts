/**
 * Issue #7143 (#6803 Proposals family) — the Proposals
 * state family on D1, out of the SessionQuota DO.
 *
 * Built on the foundation's drizzle D1 pattern (the
 * d1SessionAdapter / d1MembershipAdapter / d1AuditAdapter /
 * d1CredentialAdapter family): the tables are the
 * foundation's (src/data/drizzleSchema.ts; DDL authority
 * migration 0106 in src/data/migrationRunner.ts), the schema
 * is ensured through the foundation's versioned migration
 * runner, and all query-builder sites live here, inside
 * src/data/ — never above the layer.
 *
 * What this adapter owns (the Proposals family only):
 *  - grant proposals: a KvLike over iaaa_grant_proposals.
 *  - access requests: a KvLike over iaaa_access_requests.
 *  - bootstrap proposals: a KvLike over
 *    iaaa_bootstrap_proposals.
 *  - policy proposals: a KvLike over iaaa_policy_proposals
 *    (plus the "__active__" sentinel row holding the
 *    PAP-active snapshot).
 *  - permission denials: a KvLike over
 *    iaaa_permission_denials.
 *
 * Why KvLike adapters (not a rewrite of the callers): the
 * proposal modules (grantProposals, iaaaAccessRequests,
 * bootstrapProposals, policyProposals,
 * iaaaPermissionDenialStore) are storage-agnostic over
 * KvLike — propose/confirm/decide/approve/reject/promote,
 * the second-approver rule, and the denial idempotency all
 * take a KvLike. The substrate changes from the DO to D1
 * here, in the adapters, and every caller keeps its exact
 * semantics (the DO key shapes are the contract and are
 * preserved verbatim). The modules themselves are untouched.
 *
 * Derived indexes, not stored ones: the DO buckets kept
 * explicit index keys (`iaaa-grant-proposal:index`,
 * `iaaa-access-request:index`,
 * `iaaa-permission-deny:user:<uid>`). On D1 those indexes
 * are DERIVED from the typed rows (the #6238 lesson — a
 * stored index can drift from its records; a derived one
 * cannot): a put of an index key is a no-op, a get reads
 * the rows. The record keys (`iaaa-grant-proposal:<id>`,
 * `iaaa-access-request:<id>`,
 * `iaaa-bootstrap-proposal:<id>`,
 * `iaaa-policy-proposal:<id>`,
 * `iaaa-permission-deny:<id>`) are stored rows, and the
 * policy active key (`iaaa-policy-proposal:active`) is the
 * "__active__" sentinel row.
 *
 * The route listings (policy-proposals GET,
 * bootstrap-proposals GET) read through
 * listSessionFamilyEntries, which needs raw {key, value}
 * entries under the DO key shapes: listD1PolicyProposalEntries
 * / listD1BootstrapProposalEntries return exactly those —
 * the sentinel row under `iaaa-policy-proposal:active`, so
 * the route's skip of the active key works unchanged.
 *
 * Unknown keys fail closed: a get/put/delete of a key
 * outside the family's key space throws, so a caller wiring
 * the wrong key space surfaces immediately (the d1AliasKv
 * precedent) instead of scattering rows.
 *
 * Zero data migration: the tables start empty. The DO
 * proposals history is retained in place, unread by these
 * stores. Pre-slice proposals/requests/denials are
 * re-created through the UX. Genesis is unaffected: the
 * bootstrap LIST stays in the env var; only the proposals
 * move.
 */
import { type DrizzleD1Database } from "drizzle-orm/d1";
import { createDrizzleD1Db } from "./d1QueryLogger";
import { asc, eq } from "drizzle-orm";
import {
  iaaaAccessRequests,
  iaaaBootstrapProposals,
  iaaaGrantProposals,
  iaaaPermissionDenials,
  iaaaPolicyProposals,
} from "./drizzleSchema";
import type { KvLike } from "@supra/sec/ports/kvResilience";

/** Drizzle D1 database object carrying the Proposals family schema. */
export type IaaaProposalsDb = DrizzleD1Database<{
  iaaaGrantProposals: typeof iaaaGrantProposals;
  iaaaAccessRequests: typeof iaaaAccessRequests;
  iaaaBootstrapProposals: typeof iaaaBootstrapProposals;
  iaaaPolicyProposals: typeof iaaaPolicyProposals;
  iaaaPermissionDenials: typeof iaaaPermissionDenials;
}>;

/** Build the Drizzle D1 database object from a bound D1 client. */
export function createD1ProposalsDb(d1: D1Database): IaaaProposalsDb {
  return createDrizzleD1Db(d1, {
    schema: {
      iaaaGrantProposals,
      iaaaAccessRequests,
      iaaaBootstrapProposals,
      iaaaPolicyProposals,
      iaaaPermissionDenials,
    },
  });
}

/** Idempotent schema-ensure: applies migration 0106 if unapplied.
 * @deprecated S4 (#6118) — runtime schema migration is deprecated, superseded by drizzle-kit migrate (drizzle.config.ts) (D1 DDL runs pre-deploy only). Do not call from new code.
 */
export async function ensureIaaaProposalsSchema(
  db: IaaaProposalsDb,
): Promise<number[]> {
  void db;
  return []; // D1 DDL runs pre-deployment (#7331)
}

/** Row shapes (Drizzle select). */
type IaaaGrantProposalRow = typeof iaaaGrantProposals.$inferSelect;
type IaaaAccessRequestRow = typeof iaaaAccessRequests.$inferSelect;
type IaaaBootstrapProposalRow = typeof iaaaBootstrapProposals.$inferSelect;
type IaaaPolicyProposalRow = typeof iaaaPolicyProposals.$inferSelect;
type IaaaPermissionDenialRow = typeof iaaaPermissionDenials.$inferSelect;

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

/**
 * Shared lazy-ensure: every store operation ensures the
 * migration first (memoized per store instance, like
 * D1AuditStore / D1MembershipStore / the credential stores).
 */
abstract class D1ProposalsStoreBase {
  private ensured: Promise<void> | null = null;

  constructor(protected readonly db: IaaaProposalsDb) {}

  protected ensure(): Promise<void> {
    if (!this.ensured) {
      this.ensured = ensureIaaaProposalsSchema(this.db).then(() => undefined);
    }
    return this.ensured;
  }
}

// ---------------------------------------------------------------------------
// Grant proposals over iaaa_grant_proposals
// ---------------------------------------------------------------------------

const GRANT_RECORD_PREFIX = "iaaa-grant-proposal:";
const GRANT_INDEX_KEY = "iaaa-grant-proposal:index";

interface GrantProposalRecordShape {
  proposalId: string;
  status: "pending" | "confirmed";
  granteeInternalUserId: string;
  tenantId: string;
  proposerInternalUserId: string;
  createdAtMs: number;
}

function parseGrantProposalRecord(
  value: string,
): GrantProposalRecordShape | null {
  const parsed = parseJsonObject(value);
  if (!parsed) return null;
  if (!isNonEmptyString(parsed.proposalId)) return null;
  if (parsed.status !== "pending" && parsed.status !== "confirmed") return null;
  if (!isNonEmptyString(parsed.granteeInternalUserId)) return null;
  if (!isNonEmptyString(parsed.tenantId)) return null;
  if (!isNonEmptyString(parsed.proposerInternalUserId)) return null;
  if (typeof parsed.createdAtMs !== "number") return null;
  return parsed as unknown as GrantProposalRecordShape;
}

function grantProposalToRow(
  id: string,
  record: GrantProposalRecordShape,
  value: string,
): typeof iaaaGrantProposals.$inferInsert {
  return {
    id,
    tenantId: record.tenantId,
    status: record.status,
    granteeInternalUserId: record.granteeInternalUserId,
    proposerInternalUserId: record.proposerInternalUserId,
    createdAtMs: record.createdAtMs,
    recordJson: value,
  };
}

/**
 * The grant-proposals key space as a KvLike over
 * iaaa_grant_proposals. `iaaa-grant-proposal:<id>` rows
 * carry the record; `iaaa-grant-proposal:index` reads derive
 * from the rows (all ids, creation order); puts of the
 * index key are no-ops (the rows are the index).
 */
export class D1GrantProposalKvStore
  extends D1ProposalsStoreBase
  implements KvLike
{
  async get(key: string): Promise<string | null> {
    await this.ensure();
    // The index key starts with the record prefix — check it
    // FIRST, or it reads as a (missing) record row.
    if (key === GRANT_INDEX_KEY) {
      const rows = await this.db
        .select({ id: iaaaGrantProposals.id })
        .from(iaaaGrantProposals)
        .orderBy(asc(iaaaGrantProposals.createdAtMs), asc(iaaaGrantProposals.id));
      return JSON.stringify(rows.map((row) => row.id));
    }
    if (key.startsWith(GRANT_RECORD_PREFIX)) {
      const rows = await this.db
        .select()
        .from(iaaaGrantProposals)
        .where(eq(iaaaGrantProposals.id, key.slice(GRANT_RECORD_PREFIX.length)))
        .limit(1);
      return rows[0] ? rows[0].recordJson : null;
    }
    throw unknownKeyError("grant-proposal", key);
  }

  async put(key: string, value: string): Promise<void> {
    await this.ensure();
    if (key === GRANT_INDEX_KEY) {
      // Derived index: the rows are the index; nothing to store.
      return;
    }
    if (key.startsWith(GRANT_RECORD_PREFIX)) {
      const record = parseGrantProposalRecord(value);
      if (!record) {
        throw new Error(
          `D1 grant-proposal kv cannot write ${key}: value is not a grant proposal record`,
        );
      }
      const id = key.slice(GRANT_RECORD_PREFIX.length);
      if (record.proposalId !== id) {
        throw new Error(
          `D1 grant-proposal kv cannot write ${key}: record proposalId does not match the key`,
        );
      }
      const row = grantProposalToRow(id, record, value);
      await this.db
        .insert(iaaaGrantProposals)
        .values(row)
        .onConflictDoUpdate({
          target: iaaaGrantProposals.id,
          set: {
            tenantId: row.tenantId,
            status: row.status,
            granteeInternalUserId: row.granteeInternalUserId,
            proposerInternalUserId: row.proposerInternalUserId,
            createdAtMs: row.createdAtMs,
            recordJson: row.recordJson,
          },
        });
      return;
    }
    throw unknownKeyError("grant-proposal", key);
  }

  async delete(key: string): Promise<void> {
    await this.ensure();
    if (key === GRANT_INDEX_KEY) {
      // Derived index: nothing stored, nothing to delete.
      return;
    }
    if (key.startsWith(GRANT_RECORD_PREFIX)) {
      await this.db
        .delete(iaaaGrantProposals)
        .where(eq(iaaaGrantProposals.id, key.slice(GRANT_RECORD_PREFIX.length)));
      return;
    }
    throw unknownKeyError("grant-proposal", key);
  }

  async putIfAbsent(key: string, value: string): Promise<boolean> {
    // Best-effort only: D1 has no compare-and-swap here, so
    // two concurrent callers can both observe "absent". No
    // grant-proposal operation uses putIfAbsent; this exists
    // so the KvLike shape is complete (the d1AliasKv
    // precedent).
    if ((await this.get(key)) !== null) return false;
    await this.put(key, value);
    return true;
  }
}

/** The grant-proposals key space as a KvLike over D1. */
export function createD1GrantProposalKv(db: IaaaProposalsDb): KvLike {
  return new D1GrantProposalKvStore(db);
}

// ---------------------------------------------------------------------------
// Access requests over iaaa_access_requests
// ---------------------------------------------------------------------------

const ACCESS_RECORD_PREFIX = "iaaa-access-request:";
const ACCESS_INDEX_KEY = "iaaa-access-request:index";

interface AccessRequestRecordShape {
  requestId: string;
  requesterInternalUserId: string;
  tenantId: string;
  status: "pending" | "approved" | "denied";
  createdAtMs: number;
}

function parseAccessRequestRecord(
  value: string,
): AccessRequestRecordShape | null {
  const parsed = parseJsonObject(value);
  if (!parsed) return null;
  if (!isNonEmptyString(parsed.requestId)) return null;
  if (!isNonEmptyString(parsed.requesterInternalUserId)) return null;
  if (!isNonEmptyString(parsed.tenantId)) return null;
  if (
    parsed.status !== "pending" &&
    parsed.status !== "approved" &&
    parsed.status !== "denied"
  ) {
    return null;
  }
  if (typeof parsed.createdAtMs !== "number") return null;
  return parsed as unknown as AccessRequestRecordShape;
}

function accessRequestToRow(
  id: string,
  record: AccessRequestRecordShape,
  value: string,
): typeof iaaaAccessRequests.$inferInsert {
  return {
    id,
    requesterInternalUserId: record.requesterInternalUserId,
    tenantId: record.tenantId,
    status: record.status,
    createdAtMs: record.createdAtMs,
    recordJson: value,
  };
}

/**
 * The access-requests key space as a KvLike over
 * iaaa_access_requests. `iaaa-access-request:<id>` rows
 * carry the record; `iaaa-access-request:index` reads derive
 * from the rows (all ids, creation order); puts of the
 * index key are no-ops (the rows are the index).
 */
export class D1AccessRequestKvStore
  extends D1ProposalsStoreBase
  implements KvLike
{
  async get(key: string): Promise<string | null> {
    await this.ensure();
    // The index key starts with the record prefix — check it
    // FIRST, or it reads as a (missing) record row.
    if (key === ACCESS_INDEX_KEY) {
      const rows = await this.db
        .select({ id: iaaaAccessRequests.id })
        .from(iaaaAccessRequests)
        .orderBy(asc(iaaaAccessRequests.createdAtMs), asc(iaaaAccessRequests.id));
      return JSON.stringify(rows.map((row) => row.id));
    }
    if (key.startsWith(ACCESS_RECORD_PREFIX)) {
      const rows = await this.db
        .select()
        .from(iaaaAccessRequests)
        .where(eq(iaaaAccessRequests.id, key.slice(ACCESS_RECORD_PREFIX.length)))
        .limit(1);
      return rows[0] ? rows[0].recordJson : null;
    }
    throw unknownKeyError("access-request", key);
  }

  async put(key: string, value: string): Promise<void> {
    await this.ensure();
    if (key === ACCESS_INDEX_KEY) {
      // Derived index: the rows are the index; nothing to store.
      return;
    }
    if (key.startsWith(ACCESS_RECORD_PREFIX)) {
      const record = parseAccessRequestRecord(value);
      if (!record) {
        throw new Error(
          `D1 access-request kv cannot write ${key}: value is not an access request record`,
        );
      }
      const id = key.slice(ACCESS_RECORD_PREFIX.length);
      if (record.requestId !== id) {
        throw new Error(
          `D1 access-request kv cannot write ${key}: record requestId does not match the key`,
        );
      }
      const row = accessRequestToRow(id, record, value);
      await this.db
        .insert(iaaaAccessRequests)
        .values(row)
        .onConflictDoUpdate({
          target: iaaaAccessRequests.id,
          set: {
            requesterInternalUserId: row.requesterInternalUserId,
            tenantId: row.tenantId,
            status: row.status,
            createdAtMs: row.createdAtMs,
            recordJson: row.recordJson,
          },
        });
      return;
    }
    throw unknownKeyError("access-request", key);
  }

  async delete(key: string): Promise<void> {
    await this.ensure();
    if (key === ACCESS_INDEX_KEY) {
      // Derived index: nothing stored, nothing to delete.
      return;
    }
    if (key.startsWith(ACCESS_RECORD_PREFIX)) {
      await this.db
        .delete(iaaaAccessRequests)
        .where(eq(iaaaAccessRequests.id, key.slice(ACCESS_RECORD_PREFIX.length)));
      return;
    }
    throw unknownKeyError("access-request", key);
  }

  async putIfAbsent(key: string, value: string): Promise<boolean> {
    // Best-effort only (see D1GrantProposalKvStore).
    if ((await this.get(key)) !== null) return false;
    await this.put(key, value);
    return true;
  }
}

/** The access-requests key space as a KvLike over D1. */
export function createD1AccessRequestKv(db: IaaaProposalsDb): KvLike {
  return new D1AccessRequestKvStore(db);
}

// ---------------------------------------------------------------------------
// Bootstrap proposals over iaaa_bootstrap_proposals
// ---------------------------------------------------------------------------

const BOOTSTRAP_RECORD_PREFIX = "iaaa-bootstrap-proposal:";

interface BootstrapProposalRecordShape {
  proposalId: string;
  status: "proposed" | "approved" | "rejected" | "applied";
  action: "add" | "remove";
  identifier: string;
  proposer: string;
  createdAtMs: number;
}

function parseBootstrapProposalRecord(
  value: string,
): BootstrapProposalRecordShape | null {
  const parsed = parseJsonObject(value);
  if (!parsed) return null;
  if (!isNonEmptyString(parsed.proposalId)) return null;
  if (
    parsed.status !== "proposed" &&
    parsed.status !== "approved" &&
    parsed.status !== "rejected" &&
    parsed.status !== "applied"
  ) {
    return null;
  }
  if (parsed.action !== "add" && parsed.action !== "remove") return null;
  if (!isNonEmptyString(parsed.identifier)) return null;
  if (!isNonEmptyString(parsed.proposer)) return null;
  if (typeof parsed.createdAtMs !== "number") return null;
  return parsed as unknown as BootstrapProposalRecordShape;
}

function bootstrapProposalToRow(
  id: string,
  record: BootstrapProposalRecordShape,
  value: string,
): typeof iaaaBootstrapProposals.$inferInsert {
  return {
    id,
    status: record.status,
    action: record.action,
    identifier: record.identifier,
    proposer: record.proposer,
    createdAtMs: record.createdAtMs,
    recordJson: value,
  };
}

/**
 * The bootstrap-proposals key space as a KvLike over
 * iaaa_bootstrap_proposals. `iaaa-bootstrap-proposal:<id>`
 * rows carry the record. There is no index key: the route
 * listing reads the raw entries (listD1BootstrapProposalEntries).
 */
export class D1BootstrapProposalKvStore
  extends D1ProposalsStoreBase
  implements KvLike
{
  async get(key: string): Promise<string | null> {
    await this.ensure();
    if (key.startsWith(BOOTSTRAP_RECORD_PREFIX)) {
      const rows = await this.db
        .select()
        .from(iaaaBootstrapProposals)
        .where(
          eq(iaaaBootstrapProposals.id, key.slice(BOOTSTRAP_RECORD_PREFIX.length)),
        )
        .limit(1);
      return rows[0] ? rows[0].recordJson : null;
    }
    throw unknownKeyError("bootstrap-proposal", key);
  }

  async put(key: string, value: string): Promise<void> {
    await this.ensure();
    if (key.startsWith(BOOTSTRAP_RECORD_PREFIX)) {
      const record = parseBootstrapProposalRecord(value);
      if (!record) {
        throw new Error(
          `D1 bootstrap-proposal kv cannot write ${key}: value is not a bootstrap proposal record`,
        );
      }
      const id = key.slice(BOOTSTRAP_RECORD_PREFIX.length);
      if (record.proposalId !== id) {
        throw new Error(
          `D1 bootstrap-proposal kv cannot write ${key}: record proposalId does not match the key`,
        );
      }
      const row = bootstrapProposalToRow(id, record, value);
      await this.db
        .insert(iaaaBootstrapProposals)
        .values(row)
        .onConflictDoUpdate({
          target: iaaaBootstrapProposals.id,
          set: {
            status: row.status,
            action: row.action,
            identifier: row.identifier,
            proposer: row.proposer,
            createdAtMs: row.createdAtMs,
            recordJson: row.recordJson,
          },
        });
      return;
    }
    throw unknownKeyError("bootstrap-proposal", key);
  }

  async delete(key: string): Promise<void> {
    await this.ensure();
    if (key.startsWith(BOOTSTRAP_RECORD_PREFIX)) {
      await this.db
        .delete(iaaaBootstrapProposals)
        .where(
          eq(iaaaBootstrapProposals.id, key.slice(BOOTSTRAP_RECORD_PREFIX.length)),
        );
      return;
    }
    throw unknownKeyError("bootstrap-proposal", key);
  }

  async putIfAbsent(key: string, value: string): Promise<boolean> {
    // Best-effort only (see D1GrantProposalKvStore).
    if ((await this.get(key)) !== null) return false;
    await this.put(key, value);
    return true;
  }
}

/** The bootstrap-proposals key space as a KvLike over D1. */
export function createD1BootstrapProposalKv(db: IaaaProposalsDb): KvLike {
  return new D1BootstrapProposalKvStore(db);
}

/**
 * Raw {key, value} entries for the bootstrap-proposals
 * route listing (listSessionFamilyEntries), under the DO
 * key shapes. The route parses each value with
 * parseStoredBootstrapProposal and sorts by createdAtMs.
 */
export async function listD1BootstrapProposalEntries(
  db: IaaaProposalsDb,
): Promise<Array<{ key: string; value: string }>> {
  await ensureIaaaProposalsSchema(db);
  const rows = await db
    .select()
    .from(iaaaBootstrapProposals)
    .orderBy(asc(iaaaBootstrapProposals.createdAtMs), asc(iaaaBootstrapProposals.id));
  return rows.map((row) => ({
    key: `${BOOTSTRAP_RECORD_PREFIX}${row.id}`,
    value: row.recordJson,
  }));
}

// ---------------------------------------------------------------------------
// Policy proposals over iaaa_policy_proposals
// ---------------------------------------------------------------------------

const POLICY_RECORD_PREFIX = "iaaa-policy-proposal:";
const POLICY_ACTIVE_KEY = "iaaa-policy-proposal:active";
/** The sentinel row id holding the PAP-active snapshot. */
export const POLICY_ACTIVE_ROW_ID = "__active__";

interface PolicyProposalRecordShape {
  proposalId: string;
  status: "proposed" | "approved" | "rejected" | "promoted";
  proposer: string;
  createdAtMs: number;
}

function parsePolicyProposalRecord(
  value: string,
): PolicyProposalRecordShape | null {
  const parsed = parseJsonObject(value);
  if (!parsed) return null;
  if (!isNonEmptyString(parsed.proposalId)) return null;
  if (
    parsed.status !== "proposed" &&
    parsed.status !== "approved" &&
    parsed.status !== "rejected" &&
    parsed.status !== "promoted"
  ) {
    return null;
  }
  if (!isNonEmptyString(parsed.proposer)) return null;
  if (typeof parsed.createdAtMs !== "number") return null;
  return parsed as unknown as PolicyProposalRecordShape;
}

function policyProposalToRow(
  id: string,
  record: PolicyProposalRecordShape,
  value: string,
): typeof iaaaPolicyProposals.$inferInsert {
  return {
    id,
    status: record.status,
    proposer: record.proposer,
    createdAtMs: record.createdAtMs,
    recordJson: value,
  };
}

/**
 * The policy-proposals key space as a KvLike over
 * iaaa_policy_proposals. `iaaa-policy-proposal:<id>` rows
 * carry the record; `iaaa-policy-proposal:active` is the
 * "__active__" sentinel row holding the PAP-active
 * snapshot (its record_json is the canonical snapshot JSON,
 * its status is "active", its proposer is null). There is
 * no index key: the route listing reads the raw entries
 * (listD1PolicyProposalEntries), which surfaces the
 * sentinel under the active key so the route's skip works
 * unchanged.
 */
export class D1PolicyProposalKvStore
  extends D1ProposalsStoreBase
  implements KvLike
{
  async get(key: string): Promise<string | null> {
    await this.ensure();
    if (key === POLICY_ACTIVE_KEY) {
      const rows = await this.db
        .select()
        .from(iaaaPolicyProposals)
        .where(eq(iaaaPolicyProposals.id, POLICY_ACTIVE_ROW_ID))
        .limit(1);
      return rows[0] ? rows[0].recordJson : null;
    }
    if (key.startsWith(POLICY_RECORD_PREFIX)) {
      const rows = await this.db
        .select()
        .from(iaaaPolicyProposals)
        .where(
          eq(iaaaPolicyProposals.id, key.slice(POLICY_RECORD_PREFIX.length)),
        )
        .limit(1);
      return rows[0] ? rows[0].recordJson : null;
    }
    throw unknownKeyError("policy-proposal", key);
  }

  async put(key: string, value: string): Promise<void> {
    await this.ensure();
    if (key === POLICY_ACTIVE_KEY) {
      // The active snapshot: canonical snapshot JSON, stored
      // verbatim on the sentinel row. No proposal parsing —
      // the value is a snapshot, not a proposal.
      const row: typeof iaaaPolicyProposals.$inferInsert = {
        id: POLICY_ACTIVE_ROW_ID,
        status: "active",
        proposer: null,
        createdAtMs: Date.now(),
        recordJson: value,
      };
      await this.db
        .insert(iaaaPolicyProposals)
        .values(row)
        .onConflictDoUpdate({
          target: iaaaPolicyProposals.id,
          set: {
            status: row.status,
            proposer: row.proposer,
            createdAtMs: row.createdAtMs,
            recordJson: row.recordJson,
          },
        });
      return;
    }
    if (key.startsWith(POLICY_RECORD_PREFIX)) {
      const record = parsePolicyProposalRecord(value);
      if (!record) {
        throw new Error(
          `D1 policy-proposal kv cannot write ${key}: value is not a policy proposal record`,
        );
      }
      const id = key.slice(POLICY_RECORD_PREFIX.length);
      if (record.proposalId !== id) {
        throw new Error(
          `D1 policy-proposal kv cannot write ${key}: record proposalId does not match the key`,
        );
      }
      const row = policyProposalToRow(id, record, value);
      await this.db
        .insert(iaaaPolicyProposals)
        .values(row)
        .onConflictDoUpdate({
          target: iaaaPolicyProposals.id,
          set: {
            status: row.status,
            proposer: row.proposer,
            createdAtMs: row.createdAtMs,
            recordJson: row.recordJson,
          },
        });
      return;
    }
    throw unknownKeyError("policy-proposal", key);
  }

  async delete(key: string): Promise<void> {
    await this.ensure();
    if (key === POLICY_ACTIVE_KEY) {
      await this.db
        .delete(iaaaPolicyProposals)
        .where(eq(iaaaPolicyProposals.id, POLICY_ACTIVE_ROW_ID));
      return;
    }
    if (key.startsWith(POLICY_RECORD_PREFIX)) {
      await this.db
        .delete(iaaaPolicyProposals)
        .where(
          eq(iaaaPolicyProposals.id, key.slice(POLICY_RECORD_PREFIX.length)),
        );
      return;
    }
    throw unknownKeyError("policy-proposal", key);
  }

  async putIfAbsent(key: string, value: string): Promise<boolean> {
    // Best-effort only (see D1GrantProposalKvStore).
    if ((await this.get(key)) !== null) return false;
    await this.put(key, value);
    return true;
  }
}

/** The policy-proposals key space as a KvLike over D1. */
export function createD1PolicyProposalKv(db: IaaaProposalsDb): KvLike {
  return new D1PolicyProposalKvStore(db);
}

/**
 * Raw {key, value} entries for the policy-proposals route
 * listing (listSessionFamilyEntries), under the DO key
 * shapes. The sentinel row surfaces under
 * `iaaa-policy-proposal:active`, so the route's skip of
 * the active key works unchanged; proposal rows surface
 * under `iaaa-policy-proposal:<id>`.
 */
export async function listD1PolicyProposalEntries(
  db: IaaaProposalsDb,
): Promise<Array<{ key: string; value: string }>> {
  await ensureIaaaProposalsSchema(db);
  const rows = await db
    .select()
    .from(iaaaPolicyProposals)
    .orderBy(asc(iaaaPolicyProposals.createdAtMs), asc(iaaaPolicyProposals.id));
  return rows.map((row) => ({
    key:
      row.id === POLICY_ACTIVE_ROW_ID
        ? POLICY_ACTIVE_KEY
        : `${POLICY_RECORD_PREFIX}${row.id}`,
    value: row.recordJson,
  }));
}

// ---------------------------------------------------------------------------
// Permission denials over iaaa_permission_denials
// ---------------------------------------------------------------------------

const DENIAL_RECORD_PREFIX = "iaaa-permission-deny:";
const DENIAL_USER_INDEX_PREFIX = "iaaa-permission-deny:user:";

interface PermissionDenialRecordShape {
  denialId: string;
  internalUserId: string;
  tenantId: string;
  permission: string;
  deniedBy: string;
  deniedAtMs: number;
}

function parsePermissionDenialRecord(
  value: string,
): PermissionDenialRecordShape | null {
  const parsed = parseJsonObject(value);
  if (!parsed) return null;
  if (!isNonEmptyString(parsed.denialId)) return null;
  if (!isNonEmptyString(parsed.internalUserId)) return null;
  if (!isNonEmptyString(parsed.tenantId)) return null;
  if (!isNonEmptyString(parsed.permission)) return null;
  if (!isNonEmptyString(parsed.deniedBy)) return null;
  if (typeof parsed.deniedAtMs !== "number") return null;
  return parsed as unknown as PermissionDenialRecordShape;
}

function permissionDenialToRow(
  id: string,
  record: PermissionDenialRecordShape,
  value: string,
): typeof iaaaPermissionDenials.$inferInsert {
  return {
    id,
    internalUserId: record.internalUserId,
    tenantId: record.tenantId,
    permission: record.permission,
    deniedBy: record.deniedBy,
    deniedAtMs: record.deniedAtMs,
    recordJson: value,
  };
}

/**
 * The permission-denials key space as a KvLike over
 * iaaa_permission_denials. `iaaa-permission-deny:<id>` rows
 * carry the record; `iaaa-permission-deny:user:<uid>` reads
 * derive from the rows (that user's denial ids, denial
 * order); puts of the user-index key are no-ops (the rows
 * are the index).
 */
export class D1PermissionDenialKvStore
  extends D1ProposalsStoreBase
  implements KvLike
{
  async get(key: string): Promise<string | null> {
    await this.ensure();
    if (key.startsWith(DENIAL_USER_INDEX_PREFIX)) {
      const rows = await this.db
        .select({ id: iaaaPermissionDenials.id })
        .from(iaaaPermissionDenials)
        .where(
          eq(
            iaaaPermissionDenials.internalUserId,
            key.slice(DENIAL_USER_INDEX_PREFIX.length),
          ),
        )
        .orderBy(
          asc(iaaaPermissionDenials.deniedAtMs),
          asc(iaaaPermissionDenials.id),
        );
      return JSON.stringify(rows.map((row) => row.id));
    }
    if (key.startsWith(DENIAL_RECORD_PREFIX)) {
      const rows = await this.db
        .select()
        .from(iaaaPermissionDenials)
        .where(
          eq(iaaaPermissionDenials.id, key.slice(DENIAL_RECORD_PREFIX.length)),
        )
        .limit(1);
      return rows[0] ? rows[0].recordJson : null;
    }
    throw unknownKeyError("permission-denial", key);
  }

  async put(key: string, value: string): Promise<void> {
    await this.ensure();
    if (key.startsWith(DENIAL_USER_INDEX_PREFIX)) {
      // Derived index: the rows are the index; nothing to store.
      return;
    }
    if (key.startsWith(DENIAL_RECORD_PREFIX)) {
      const record = parsePermissionDenialRecord(value);
      if (!record) {
        throw new Error(
          `D1 permission-denial kv cannot write ${key}: value is not a permission denial record`,
        );
      }
      const id = key.slice(DENIAL_RECORD_PREFIX.length);
      if (record.denialId !== id) {
        throw new Error(
          `D1 permission-denial kv cannot write ${key}: record denialId does not match the key`,
        );
      }
      const row = permissionDenialToRow(id, record, value);
      await this.db
        .insert(iaaaPermissionDenials)
        .values(row)
        .onConflictDoUpdate({
          target: iaaaPermissionDenials.id,
          set: {
            internalUserId: row.internalUserId,
            tenantId: row.tenantId,
            permission: row.permission,
            deniedBy: row.deniedBy,
            deniedAtMs: row.deniedAtMs,
            recordJson: row.recordJson,
          },
        });
      return;
    }
    throw unknownKeyError("permission-denial", key);
  }

  async delete(key: string): Promise<void> {
    await this.ensure();
    if (key.startsWith(DENIAL_USER_INDEX_PREFIX)) {
      // Derived index: nothing stored, nothing to delete.
      return;
    }
    if (key.startsWith(DENIAL_RECORD_PREFIX)) {
      await this.db
        .delete(iaaaPermissionDenials)
        .where(
          eq(iaaaPermissionDenials.id, key.slice(DENIAL_RECORD_PREFIX.length)),
        );
      return;
    }
    throw unknownKeyError("permission-denial", key);
  }

  async putIfAbsent(key: string, value: string): Promise<boolean> {
    // Best-effort only (see D1GrantProposalKvStore).
    if ((await this.get(key)) !== null) return false;
    await this.put(key, value);
    return true;
  }
}

/** The permission-denials key space as a KvLike over D1. */
export function createD1PermissionDenialKv(db: IaaaProposalsDb): KvLike {
  return new D1PermissionDenialKvStore(db);
}

// ---------------------------------------------------------------------------
// Composite: the whole Proposals family as one KvLike
// ---------------------------------------------------------------------------

/**
 * The whole Proposals family as one KvLike, routing by key
 * prefix to the sub-family kv. The family kv (d1GenesisMarkerKv)
 * composes this under the five proposals prefixes, so one
 * routing kv serves the grant / access-request / bootstrap /
 * policy / denial stores in the routes.
 */
export function createD1ProposalsKv(db: IaaaProposalsDb): KvLike {
  const grant = createD1GrantProposalKv(db);
  const access = createD1AccessRequestKv(db);
  const bootstrap = createD1BootstrapProposalKv(db);
  const policy = createD1PolicyProposalKv(db);
  const denial = createD1PermissionDenialKv(db);
  const route = (key: string): KvLike | null => {
    if (key.startsWith(GRANT_RECORD_PREFIX) || key === GRANT_INDEX_KEY) {
      return grant;
    }
    if (key.startsWith(ACCESS_RECORD_PREFIX) || key === ACCESS_INDEX_KEY) {
      return access;
    }
    if (key.startsWith(BOOTSTRAP_RECORD_PREFIX)) return bootstrap;
    if (key.startsWith(POLICY_RECORD_PREFIX) || key === POLICY_ACTIVE_KEY) {
      return policy;
    }
    if (
      key.startsWith(DENIAL_RECORD_PREFIX) ||
      key.startsWith(DENIAL_USER_INDEX_PREFIX)
    ) {
      return denial;
    }
    return null;
  };
  return {
    get: (key) => {
      const target = route(key);
      if (!target) return Promise.resolve(null);
      return target.get(key);
    },
    put: (key, value, options) => {
      const target = route(key);
      if (!target) {
        return Promise.reject(
          unknownKeyError("proposals", key),
        );
      }
      return target.put(key, value, options);
    },
    delete: (key) => {
      const target = route(key);
      if (!target) {
        return Promise.reject(
          unknownKeyError("proposals", key),
        );
      }
      // eslint-disable-next-line drizzle/enforce-delete-with-where -- not a Drizzle delete: this is the key-value store's delete-by-key.
      return target.delete(key);
    },
    putIfAbsent: async (key, value) => {
      const target = route(key);
      if (!target) {
        return Promise.reject(
          unknownKeyError("proposals", key),
        );
      }
      if (typeof target.putIfAbsent === "function") {
        return target.putIfAbsent(key, value);
      }
      if ((await target.get(key)) !== null) return false;
      await target.put(key, value);
      return true;
    },
  };
}

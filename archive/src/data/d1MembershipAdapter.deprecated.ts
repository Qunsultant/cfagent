// @deprecated Archived 2026-12-23 (#7666 slice 3): superseded by src/supra/suprasec/adapters/d1MembershipAdapter.ts; consumers import @supra/sec. #CISO-bhdm
/**
 * Issue #7036 (#6803 Memberships family) — the Memberships state
 * family on D1, out of the SessionQuota DO.
 *
 * Built on the foundation's drizzle D1 pattern (the
 * d1SessionAdapter family): the tables are the foundation's
 * (src/data/drizzleSchema.ts; DDL authority migration 0101 in
 * src/data/migrationRunner.ts — the same shape in every
 * residency), the schema is ensured through the foundation's
 * versioned migration runner, and all query-builder sites live
 * here, inside src/data/ — never above the layer (global D-D
 * census surface 3).
 *
 * What this adapter owns (the Memberships family only):
 *  - memberships: SessionMembershipPort over iaaa_memberships.
 *  - genesis markers: GenesisMarkerStore over
 *    iaaa_genesis_markers.
 *
 * Membership record shape: the typed columns are the queryable
 * projection (internal_user_id + tenant_id indexes, role, the
 * active/revoked status, grant/revoke times); membership_json
 * holds the full Membership record so no field is lost
 * (multi-binding records, workspaceId, the grantee email).
 * The Phase 0 §3.2 column list is the queryable set;
 * membership_json is the lossless record alongside it (same
 * shape as session_json on iaaa_sessions, #6837).
 *
 * Genesis markers: one row per (tenant, identity) claim
 * (composite PK). The legacy global-once marker (config
 * genesis.oneTime) has no identity of its own and is stored
 * under the "__global__" sentinel internal_user_id, with the
 * claiming identity in granted_to.
 *
 * The claim is atomic: claim() is a single INSERT ... ON
 * CONFLICT DO NOTHING ... RETURNING statement, so exactly one
 * concurrent first-login wins (#1756 — the marker is claimed
 * BEFORE granting, and the loser takes the genesis-closed
 * path). The alias store's putIfAbsent is best-effort by
 * contrast (D1 has no compare-and-swap there); the genesis
 * claim is not best-effort — the PK constraint is the arbiter.
 *
 * Zero data migration: the tables start empty. Memberships are
 * re-created through bootstrap (genesis re-provisions the
 * listed identities on first login) and the IAAA Admin grant
 * form; the SessionQuota DO's membership rows are never read
 * again.
 */
import { type DrizzleD1Database } from "drizzle-orm/d1";
import { createDrizzleD1Db } from "./d1QueryLogger";
import { and, eq } from "drizzle-orm";
import {
  iaaaGenesisMarkers,
  iaaaMemberships,
} from "./drizzleSchema";
import { IAAA_MEMBERSHIP_KEY_PREFIX, listMembershipsFromEntries } from "@supra/sec/membership/iaaaMembershipStore";
import type { Membership } from "@supra/sec/authz/authorization";
import type { KvLike } from "@supra/sec/ports/kvResilience";
import type { SessionMembershipPort } from "./sessionPorts";

/** Drizzle D1 database object carrying the Memberships family schema. */
export type IaaaMembershipsDb = DrizzleD1Database<{
  iaaaMemberships: typeof iaaaMemberships;
  iaaaGenesisMarkers: typeof iaaaGenesisMarkers;
}>;

/** Build the Drizzle D1 database object from a bound D1 client. */
export function createD1MembershipDb(d1: D1Database): IaaaMembershipsDb {
  return createDrizzleD1Db(d1, {
    schema: {
      iaaaMemberships,
      iaaaGenesisMarkers,
    },
  });
}

/** Idempotent schema-ensure: applies migration 0101 if unapplied.
 * @deprecated S4 (#6118) — runtime schema migration is deprecated, superseded by scripts/ci/predeploy-d1-migrate.mjs (D1 DDL runs pre-deploy only). Do not call from new code.
 */
export async function ensureIaaaMembershipsSchema(
  db: IaaaMembershipsDb,
): Promise<number[]> {
  void db;
  return []; // D1 DDL runs pre-deployment (#7331)
}

/**
 * Sentinel internal_user_id for the legacy global-once genesis
 * marker (config genesis.oneTime): the global marker claims
 * once per tenant with no identity of its own, so it is stored
 * under this key with the claiming identity in granted_to. It
 * can never collide with a real id (UUID or v1: hex).
 */
export const GENESIS_MARKER_GLOBAL_USER = "__global__";

/** Row shape for iaaa_memberships (Drizzle select). */
type IaaaMembershipRow = typeof iaaaMemberships.$inferSelect;

/** Row shape for iaaa_genesis_markers (Drizzle select). */
type IaaaGenesisMarkerRow = typeof iaaaGenesisMarkers.$inferSelect;

function corruptError(what: string): Error {
  return new Error(
    `iaaa membership ${what} is corrupt; refusing to overwrite membership evidence`,
  );
}

/**
 * Map a Membership to its iaaa_memberships row. role is the
 * first binding's role (the common case is a single binding);
 * status is the revocation state only; expires_at_ms is the
 * earliest binding expiry, null when no binding expires.
 * membership_json is the lossless record.
 */
export function membershipToRow(
  membership: Membership,
): typeof iaaaMemberships.$inferInsert {
  const firstBinding = membership.roleBindings[0];
  const expiries = membership.roleBindings
    .map((b) => b.expiresAtMs)
    .filter((v): v is number => typeof v === "number" && Number.isFinite(v));
  return {
    id: membership.membershipId,
    internalUserId: membership.internalUserId,
    tenantId: membership.tenantId,
    role: firstBinding?.role ?? "",
    status: membership.revokedAtMs === undefined ? "active" : "revoked",
    grantedBy: firstBinding?.grantedBy ?? membership.createdBy,
    grantedAtMs: membership.createdAtMs,
    expiresAtMs: expiries.length > 0 ? Math.min(...expiries) : null,
    revokedAtMs: membership.revokedAtMs ?? null,
    revokedReason: null,
    membershipJson: JSON.stringify(membership),
  };
}

/**
 * Parse a row's membership_json back to a Membership, or null
 * when the bytes are corrupt or do not name this row (same
 * shape check as the DO store's readMembership: the record id
 * must match its key and roleBindings must be an array).
 * Corrupt bytes read as null here; point reads throw loudly
 * on them instead (see the callers).
 */
export function rowToMembership(row: IaaaMembershipRow): Membership | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(row.membershipJson);
  } catch {
    return null;
  }
  if (
    typeof parsed !== "object" ||
    parsed === null ||
    (parsed as Membership).membershipId !== row.id ||
    !Array.isArray((parsed as Membership).roleBindings)
  ) {
    return null;
  }
  return parsed as Membership;
}

/** One genesis marker claim. */
export interface D1GenesisMarker {
  tenantId: string;
  /** The claimed identity, or GENESIS_MARKER_GLOBAL_USER for the legacy global-once marker. */
  internalUserId: string;
  /** The identity the marker names (== internalUserId for a per-identity marker). */
  grantedTo: string;
  /** The roles genesis minted for this claim (["platform-admin"] today). */
  roles: string[];
  claimedAtMs: number;
}

function rowToGenesisMarker(row: IaaaGenesisMarkerRow): D1GenesisMarker | null {
  let roles: unknown;
  try {
    roles = JSON.parse(row.roles);
  } catch {
    return null;
  }
  if (!Array.isArray(roles) || !roles.every((r) => typeof r === "string")) {
    return null;
  }
  return {
    tenantId: row.tenantId,
    internalUserId: row.internalUserId,
    grantedTo: row.grantedTo,
    roles: roles as string[],
    claimedAtMs: row.claimedAtMs,
  };
}

/**
 * The D1 membership store: SessionMembershipPort over
 * iaaa_memberships. Corruption is loud, never silent, like the
 * DO store it replaces: a point read of corrupt bytes throws,
 * and the corrupt bytes are left untouched. A listing skips
 * corrupt rows — a listing must not fail the whole panel
 * because one record is corrupt; the point read still throws
 * loudly when that record is addressed directly.
 */
export class D1MembershipStore implements SessionMembershipPort {
  private ensured: Promise<void> | null = null;

  constructor(private readonly db: IaaaMembershipsDb) {}

  private ensure(): Promise<void> {
    if (!this.ensured) {
      this.ensured = ensureIaaaMembershipsSchema(this.db).then(() => undefined);
    }
    return this.ensured;
  }

  async getMembershipsByUser(internalUserId: string): Promise<Membership[]> {
    await this.ensure();
    const rows = await this.db
      .select()
      .from(iaaaMemberships)
      .where(eq(iaaaMemberships.internalUserId, internalUserId))
      .orderBy(iaaaMemberships.grantedAtMs);
    const found: Membership[] = [];
    for (const row of rows) {
      const membership = rowToMembership(row);
      if (!membership) throw corruptError("record");
      found.push({
        ...membership,
        roleBindings: membership.roleBindings.map((b) => ({ ...b })),
      });
    }
    return found;
  }

  async put(membership: Membership): Promise<void> {
    await this.ensure();
    const row = membershipToRow(membership);
    // The per-user index is a secondary index SQLite maintains —
    // there is no index key to write, verify, or retry (#6238
    // disappears by construction). The upsert is one statement.
    await this.db
      .insert(iaaaMemberships)
      .values(row)
      .onConflictDoUpdate({
        target: iaaaMemberships.id,
        set: {
          internalUserId: row.internalUserId,
          tenantId: row.tenantId,
          role: row.role,
          status: row.status,
          grantedBy: row.grantedBy,
          grantedAtMs: row.grantedAtMs,
          expiresAtMs: row.expiresAtMs,
          revokedAtMs: row.revokedAtMs,
          revokedReason: row.revokedReason,
          membershipJson: row.membershipJson,
        },
      });
  }

  async revokeMembership(membershipId: string, nowMs: number): Promise<boolean> {
    await this.ensure();
    const rows = await this.db
      .select()
      .from(iaaaMemberships)
      .where(eq(iaaaMemberships.id, membershipId))
      .limit(1);
    const row = rows[0];
    if (!row) return false;
    const membership = rowToMembership(row);
    if (!membership) throw corruptError("record");
    membership.revokedAtMs = nowMs;
    await this.db
      .update(iaaaMemberships)
      .set(membershipToRow(membership))
      .where(eq(iaaaMemberships.id, membershipId));
    return true;
  }

  async readById(membershipId: string): Promise<Membership | null> {
    await this.ensure();
    const rows = await this.db
      .select()
      .from(iaaaMemberships)
      .where(eq(iaaaMemberships.id, membershipId))
      .limit(1);
    const row = rows[0];
    if (!row) return null;
    const membership = rowToMembership(row);
    if (!membership) throw corruptError("record");
    return membership;
  }

  listFromEntries(
    entries: Array<{ key: string; value: string }>,
  ): Membership[] {
    return listMembershipsFromEntries(entries);
  }

  async listAll(): Promise<Membership[]> {
    await this.ensure();
    const rows = await this.db.select().from(iaaaMemberships);
    const found: Membership[] = [];
    for (const row of rows) {
      const membership = rowToMembership(row);
      if (membership) found.push(membership);
    }
    return found;
  }

  async listRawEntries(): Promise<Array<{ key: string; value: string }>> {
    await this.ensure();
    const rows = await this.db.select().from(iaaaMemberships);
    return rows.map((row) => ({
      key: `iaaa-membership:${row.id}`,
      value: row.membershipJson,
    }));
  }

  /**
   * Delete one membership record by id (no-op when absent).
   * D1-only surface for the wipe / clean-state passes — the
   * MembershipStore interface has no delete (revocation is the
   * operator path); a wipe removes the record entirely.
   */
  async deleteById(membershipId: string): Promise<void> {
    await this.ensure();
    await this.db
      .delete(iaaaMemberships)
      .where(eq(iaaaMemberships.id, membershipId));
  }
}

/**
 * The D1 genesis-marker store over iaaa_genesis_markers.
 * claim() is the atomic genesis claim (#1756): a single
 * INSERT ... ON CONFLICT DO NOTHING ... RETURNING statement,
 * so exactly one concurrent first-login wins and the loser
 * observes false. put() is the plain upsert for the legacy
 * (non-atomic) path and for operator repair; it overwrites.
 */
export class D1GenesisMarkerStore {
  private ensured: Promise<void> | null = null;

  constructor(private readonly db: IaaaMembershipsDb) {}

  private ensure(): Promise<void> {
    if (!this.ensured) {
      this.ensured = ensureIaaaMembershipsSchema(this.db).then(() => undefined);
    }
    return this.ensured;
  }

  async get(
    tenantId: string,
    internalUserId: string,
  ): Promise<D1GenesisMarker | null> {
    await this.ensure();
    const rows = await this.db
      .select()
      .from(iaaaGenesisMarkers)
      .where(
        and(
          eq(iaaaGenesisMarkers.tenantId, tenantId),
          eq(iaaaGenesisMarkers.internalUserId, internalUserId),
        ),
      )
      .limit(1);
    const row = rows[0];
    if (!row) return null;
    return rowToGenesisMarker(row);
  }

  /**
   * Atomic claim: insert the marker row, or nothing when the
   * (tenant, identity) claim already exists. Returns true only
   * when this call won the claim.
   */
  async claim(marker: D1GenesisMarker): Promise<boolean> {
    await this.ensure();
    const inserted = await this.db
      .insert(iaaaGenesisMarkers)
      .values({
        tenantId: marker.tenantId,
        internalUserId: marker.internalUserId,
        grantedTo: marker.grantedTo,
        roles: JSON.stringify(marker.roles),
        claimedAtMs: marker.claimedAtMs,
      })
      .onConflictDoNothing()
      .returning({ tenantId: iaaaGenesisMarkers.tenantId });
    return inserted.length > 0;
  }

  /** Plain upsert (legacy path / operator repair): overwrites any existing claim. */
  async put(marker: D1GenesisMarker): Promise<void> {
    await this.ensure();
    await this.db
      .insert(iaaaGenesisMarkers)
      .values({
        tenantId: marker.tenantId,
        internalUserId: marker.internalUserId,
        grantedTo: marker.grantedTo,
        roles: JSON.stringify(marker.roles),
        claimedAtMs: marker.claimedAtMs,
      })
      .onConflictDoUpdate({
        target: [iaaaGenesisMarkers.tenantId, iaaaGenesisMarkers.internalUserId],
        set: {
          grantedTo: marker.grantedTo,
          roles: JSON.stringify(marker.roles),
          claimedAtMs: marker.claimedAtMs,
        },
      });
  }

  async delete(tenantId: string, internalUserId: string): Promise<void> {
    await this.ensure();
    await this.db
      .delete(iaaaGenesisMarkers)
      .where(
        and(
          eq(iaaaGenesisMarkers.tenantId, tenantId),
          eq(iaaaGenesisMarkers.internalUserId, internalUserId),
        ),
      );
  }

  /** Every marker (wipe / clean-state listing). Corrupt rows are skipped. */
  async listAll(): Promise<D1GenesisMarker[]> {
    await this.ensure();
    const rows = await this.db.select().from(iaaaGenesisMarkers);
    const found: D1GenesisMarker[] = [];
    for (const row of rows) {
      const marker = rowToGenesisMarker(row);
      if (marker) found.push(marker);
    }
    return found;
  }

  /** Every marker for one tenant (wipe / clean-state listing). */
  async listByTenant(tenantId: string): Promise<D1GenesisMarker[]> {
    await this.ensure();
    const rows = await this.db
      .select()
      .from(iaaaGenesisMarkers)
      .where(eq(iaaaGenesisMarkers.tenantId, tenantId));
    const found: D1GenesisMarker[] = [];
    for (const row of rows) {
      const marker = rowToGenesisMarker(row);
      if (marker) found.push(marker);
    }
    return found;
  }
}

/**
 * D1-backed KvLike over the membership store: the key-space
 * adapter the wipe / data-lifecycle / post-login surfaces
 * use to read and write membership records by key.
 *
 * - Record keys `iaaa-membership:<id>` map to D1 rows by id
 *   (get = readById serialized, put = parse + put, delete =
 *   deleteById, putIfAbsent = read-then-put — NOT atomic; the
 *   atomic claim lives on the genesis marker, never on a
 *   membership record).
 * - Index keys `iaaa-membership:user:<id>` do NOT exist in
 *   D1 — the per-user index is a D1 secondary index by
 *   construction, so get returns null and put/delete are
 *   no-ops (a caller repairing an index finds nothing to
 *   repair, exactly as the D1-aware repair route reports).
 * - Any other key throws: this kv owns only the membership
 *   key space (the family kv routes other keys elsewhere).
 */
export function createD1MembershipKv(
  membershipStore: D1MembershipStore,
): KvLike {
  const isIndexKey = (key: string): boolean =>
    key.startsWith(`${IAAA_MEMBERSHIP_KEY_PREFIX}user:`);
  const recordId = (key: string): string =>
    key.slice(IAAA_MEMBERSHIP_KEY_PREFIX.length);
  const requireRecordKey = (key: string): void => {
    if (!key.startsWith(IAAA_MEMBERSHIP_KEY_PREFIX)) {
      throw new Error(
        `createD1MembershipKv: key "${key}" is not a membership key`,
      );
    }
  };
  return {
    async get(key: string): Promise<string | null> {
      requireRecordKey(key);
      if (isIndexKey(key)) return null;
      const membership = await membershipStore.readById(recordId(key));
      return membership === null ? null : JSON.stringify(membership);
    },
    async put(key: string, value: string): Promise<void> {
      requireRecordKey(key);
      // Index keys are derived in D1: nothing to write.
      if (isIndexKey(key)) return;
      const parsed = JSON.parse(value) as Membership;
      await membershipStore.put(parsed);
    },
    async delete(key: string): Promise<void> {
      requireRecordKey(key);
      if (isIndexKey(key)) return;
      await membershipStore.deleteById(recordId(key));
    },
    async putIfAbsent(key: string, value: string): Promise<boolean> {
      requireRecordKey(key);
      if (isIndexKey(key)) return true;
      const existing = await membershipStore.readById(recordId(key));
      if (existing !== null) return false;
      const parsed = JSON.parse(value) as Membership;
      await membershipStore.put(parsed);
      return true;
    },
  };
}

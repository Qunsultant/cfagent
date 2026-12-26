/**
 * Issue #7173 (#6803 Quotas family) — the Quotas
 * state family on D1, out of the SessionQuota DO.
 *
 * Built on the foundation's drizzle D1 pattern (the
 * d1SessionAdapter / d1MembershipAdapter / d1AuditAdapter /
 * d1CredentialAdapter / d1ProposalsAdapter family): the table
 * is the foundation's (src/data/drizzleSchema.ts; DDL
 * authority migration 0108 in src/data/migrationRunner.ts),
 * the schema is ensured through the foundation's versioned
 * migration runner, and all query-builder sites live here,
 * inside src/data/ — never above the layer.
 *
 * What this adapter owns (the Quotas family only):
 *  - `iaaa_user_quotas`: one row per (internal_user_id,
 *    window) — the consolidated per-user quota counter
 *    (Phase 0 §3.6). The window is the full window
 *    identity `<tenantId>:<windowKind>:<windowKey>`, so the
 *    composite PK preserves the #2842 (tenant, user,
 *    window) partition while the key itself is the Phase 0
 *    shape.
 *
 * Derived counter, not a second counter (the #6238
 * lesson): `used` is a projection of the charges ledger
 * (`user_request_quota_charges`, migration 0097) — the
 * consolidated port refreshes it from the ledger count
 * after each charge, so it cannot drift from the ledger.
 * The ledger stays authoritative for the gate; this table
 * is the consolidated per-user usage-against-limits read
 * model (the IAAA Admin quota view). A refresh failure
 * never fails a charge: the port wraps it best-effort and
 * the next successful charge refreshes the row.
 *
 * Identity bridge: the #2842 ledger keys by userLogin; the
 * consolidated counter keys by internal_user_id. The port
 * resolves the login through the sessions family's
 * `D1LoginAliasStore.resolve` (`iaaa-alias:login:<login>` →
 * internal_user_id, the #6989 alias key space) — one
 * resolver per question (#6528), reused, not re-implemented.
 * A login without an alias can proceed only when its canonical
 * tenant-user master already exists (under any tenant, #8711:
 * first-run rows live under login:<login> while charges stamp
 * tenantId=userLogin) or the caller supplies a verified
 * external identity; otherwise the gate fails closed.
 * The quota ledger's FK failure was caused by treating an alias
 * as if it were the tenant-user master row. Reconciliation copies
 * only a stable identity; it never invents one.
 * The alias
 * prefix literal is the D1 alias key-space contract (see
 * IAAA_ALIAS_KEY_PREFIX in src/supra/suprasec/core/identity/iaaaMigration.ts);
 * it is inlined here so the data layer takes no runtime
 * dependency on security.
 *
 * The consolidated port (`D1QuotaPort`, via
 * `createD1QuotaPort`) is the one async quota port the
 * app charges through: it composes the existing D1 ledger
 * port (`D1UserRequestQuota` — the atomic conditional
 * insert, unchanged) and maintains the consolidated
 * counter. The DO-backed sync port
 * (`DoSqliteUserRequestQuota`, `createUserRequestQuotaPort`)
 * is retained in place, unread by production callers
 * (its sqlite leg in tests/user_request_quota_2842.test.ts
 * still exercises it); the screener's dead sync accessor
 * and the premium gate's DO fallback are retired by this
 * slice, and an unbound AGENT_DB fails closed through the
 * gate's unavailable mapping.
 *
 * Operations stay caller-agnostic service-layer functions
 * (probe/charge/override) per the SecurityAgent-ready rule
 * — no SecurityAgent and no MCP tools are built in this
 * slice.
 *
 * Zero data migration: the table starts empty. The DO
 * quota counters are retained in place, unread. Windows
 * restart from the D1 ledger at cutover. Genesis is
 * unaffected.
 */
import { type DrizzleD1Database } from "drizzle-orm/d1";
import { createDrizzleD1Db } from "../../../data/d1QueryLogger";
import { and, asc, eq } from "drizzle-orm";
import {
  iaaaIdentityAliases,
  iaaaUserQuotas,
  users,
  userRequestQuotaCharges,
  userRequestQuotaOverrides,
} from "../../../data/drizzleSchema";
import { D1LoginAliasStore, createD1SessionDb } from "./d1SessionAdapter";
import {
  D1UserRequestQuota,
  createD1UserRequestQuotaDb,
} from "./d1UserRequestQuotaAdapter";
import { quotaWindowBounds } from "@supra/sec/throttle/userRequestQuota";
import type {
  UserRequestQuotaAsyncPort,
  UserRequestQuotaChargeInput,
  UserRequestQuotaOverride,
  UserRequestQuotaOverrideInput,
  UserRequestQuotaProbe,
  UserRequestQuotaProbeInput,
} from "../ports/userRequestQuotaPorts";

/** Drizzle D1 database object carrying the Quotas family schema. */
export type IaaaQuotasDb = DrizzleD1Database<{
  iaaaUserQuotas: typeof iaaaUserQuotas;
  userRequestQuotaCharges: typeof userRequestQuotaCharges;
  userRequestQuotaOverrides: typeof userRequestQuotaOverrides;
  iaaaIdentityAliases: typeof iaaaIdentityAliases;
  users: typeof users;
}>;

/** Build the Drizzle D1 database object from a bound D1 client. */
export function createD1QuotaDb(d1: D1Database): IaaaQuotasDb {
  return createDrizzleD1Db(d1, {
    schema: {
      iaaaUserQuotas,
      userRequestQuotaCharges,
      userRequestQuotaOverrides,
      iaaaIdentityAliases,
      users,
    },
  });
}

/** Idempotent schema-ensure: applies migration 0108 if unapplied.
 * @deprecated S4 (#6118) — runtime schema migration is deprecated, superseded by drizzle-kit migrate (drizzle.config.ts) (D1 DDL runs pre-deploy only). Do not call from new code.
 */
export async function ensureIaaaQuotasSchema(
  db: IaaaQuotasDb,
): Promise<number[]> {
  void db;
  return []; // D1 DDL runs pre-deployment (#7331)
}

/** Row shape (Drizzle select). */
export type IaaaUserQuotaRow = typeof iaaaUserQuotas.$inferSelect;

/** The consolidated counter row the admin usage view reads. */
export interface QuotaCounter {
  internalUserId: string;
  window: string;
  used: number;
  limit: number;
  windowStartMs: number;
  windowEndMs: number;
}

/**
 * The full window identity for a (tenant, kind, key)
 * triple — the `window` column of `iaaa_user_quotas`.
 * The tenant segment preserves the #2842 partition inside
 * the Phase 0 (internal_user_id, window) key.
 */
export function quotaWindowId(
  tenantId: string,
  windowKind: string,
  windowKey: string,
): string {
  return `${tenantId}:${windowKind}:${windowKey}`;
}

function toCounter(row: IaaaUserQuotaRow): QuotaCounter {
  return {
    internalUserId: row.internalUserId,
    window: row.window,
    used: row.used,
    limit: row.limit,
    windowStartMs: row.windowStartMs,
    windowEndMs: row.windowEndMs,
  };
}

/**
 * Shared lazy-ensure: every store operation ensures the
 * migration first (memoized per store instance, like
 * D1AuditStore / D1MembershipStore / the credential
 * stores / the proposals stores).
 */
abstract class D1QuotaStoreBase {
  private ensured: Promise<void> | null = null;

  constructor(protected readonly db: IaaaQuotasDb) {}

  protected ensure(): Promise<void> {
    if (!this.ensured) {
      this.ensured = ensureIaaaQuotasSchema(this.db).then(() => undefined);
    }
    return this.ensured;
  }
}

/**
 * The consolidated quota counter store over
 * `iaaa_user_quotas`. Caller-agnostic: the caller supplies
 * the internal user id (it knows the identity; this store
 * does no login resolution) and the `used` it derived from
 * the charges ledger — the store records, never invents.
 */
export class D1QuotaStore extends D1QuotaStoreBase {
  /** Idempotent schema-ensure: applies migration 0108 if unapplied. */
  ensureSchema(): Promise<void> {
    return this.ensure();
  }

  /** Read one consolidated counter row, or null. */
  async readUsage(input: {
    internalUserId: string;
    window: string;
  }): Promise<QuotaCounter | null> {
    await this.ensure();
    const rows = await this.db
      .select()
      .from(iaaaUserQuotas)
      .where(
        and(
          eq(iaaaUserQuotas.internalUserId, input.internalUserId),
          eq(iaaaUserQuotas.window, input.window),
        ),
      )
      .limit(1);
    return rows[0] ? toCounter(rows[0]) : null;
  }

  /**
   * Upsert one consolidated counter row. `used` is the
   * caller-derived ledger count for the window — the store
   * records it verbatim.
   */
  async recordUsage(input: QuotaCounter): Promise<QuotaCounter> {
    await this.ensure();
    await this.db
      .insert(iaaaUserQuotas)
      .values({
        internalUserId: input.internalUserId,
        window: input.window,
        used: input.used,
        limit: input.limit,
        windowStartMs: input.windowStartMs,
        windowEndMs: input.windowEndMs,
      })
      .onConflictDoUpdate({
        target: [iaaaUserQuotas.internalUserId, iaaaUserQuotas.window],
        set: {
          used: input.used,
          limit: input.limit,
          windowStartMs: input.windowStartMs,
          windowEndMs: input.windowEndMs,
        },
      });
    return { ...input };
  }

  /**
   * Set the limit for a user+window, preserving the
   * recorded `used` (a fresh row starts at used 0).
   */
  async setLimit(input: {
    internalUserId: string;
    window: string;
    limit: number;
    windowStartMs: number;
    windowEndMs: number;
  }): Promise<QuotaCounter> {
    await this.ensure();
    await this.db
      .insert(iaaaUserQuotas)
      .values({
        internalUserId: input.internalUserId,
        window: input.window,
        used: 0,
        limit: input.limit,
        windowStartMs: input.windowStartMs,
        windowEndMs: input.windowEndMs,
      })
      .onConflictDoUpdate({
        target: [iaaaUserQuotas.internalUserId, iaaaUserQuotas.window],
        set: {
          limit: input.limit,
          windowStartMs: input.windowStartMs,
          windowEndMs: input.windowEndMs,
        },
      });
    const row = await this.readUsage({
      internalUserId: input.internalUserId,
      window: input.window,
    });
    // The upsert just wrote the row; a null here would mean
    // the store lost its own write.
    if (!row) {
      throw new Error(
        `D1 quota store lost its own limit write for ${input.internalUserId} / ${input.window}`,
      );
    }
    return row;
  }

  /** All consolidated counter rows for a user, window order. */
  async listUsage(input: { internalUserId: string }): Promise<QuotaCounter[]> {
    await this.ensure();
    const rows = await this.db
      .select()
      .from(iaaaUserQuotas)
      .where(eq(iaaaUserQuotas.internalUserId, input.internalUserId))
      .orderBy(asc(iaaaUserQuotas.window));
    return rows.map(toCounter);
  }
}

/**
 * The consolidated async quota port: the one port every
 * residency charges through. It composes the D1 ledger
 * port (`D1UserRequestQuota` — the atomic conditional
 * insert, the gate's authority, unchanged) and maintains
 * the consolidated `iaaa_user_quotas` counter as a derived
 * projection of the ledger. The counter refresh is
 * best-effort: a refresh failure never fails a charge
 * (the ledger is authoritative; the next successful
 * charge refreshes the row).
 */
export class D1QuotaPort implements UserRequestQuotaAsyncPort {
  private ensured: Promise<void> | null = null;

  constructor(
    private readonly ledger: UserRequestQuotaAsyncPort,
    private readonly store: D1QuotaStore,
    private readonly db: IaaaQuotasDb,
    private readonly resolveInternalUserId: (
      userLogin: string,
    ) => Promise<string | null>,
  ) {}

  ensureSchema(): Promise<void> {
    if (!this.ensured) {
      this.ensured = Promise.all([
        this.ledger.ensureSchema(),
        this.store.ensureSchema(),
      ]).then(() => undefined);
    }
    return this.ensured;
  }

  async probe(
    input: UserRequestQuotaProbeInput,
  ): Promise<UserRequestQuotaProbe> {
    return this.ledger.probe(input);
  }

  async chargeWindowIfBelowLimit(
    input: UserRequestQuotaChargeInput & { limit: number },
  ): Promise<{ usage: number; charged: boolean }> {
    await this.ensureSchema();
    const internalUserId = await this.ensureQuotaUser(input);
    const result = await this.ledger.chargeWindowIfBelowLimit(input);
    // Best-effort consolidated projection: the ledger
    // result is returned whatever happens here.
    try {
      const bounds = quotaWindowBounds(input.windowKind, input.nowMs);
      await this.store.recordUsage({
        internalUserId,
        window: quotaWindowId(
          input.tenantId,
          input.windowKind,
          input.windowKey,
        ),
        used: result.usage,
        limit: input.limit,
        windowStartMs: bounds.startMs,
        windowEndMs: bounds.endMs,
      });
    } catch {
      // The counter is a derived read model; a stale row is
      // repaired by the next successful charge. The charge
      // itself already landed in the ledger.
    }
    return result;
  }

  private async ensureQuotaUser(input: {
    tenantId: string;
    userLogin: string;
  }): Promise<string> {
    // The D1 charge ledger is FK-scoped to this tenant-user master.
    // Reconcile it from the canonical alias before attempting the
    // atomic ledger write, rather than weakening referential integrity.
    const aliasUserId = await this.resolveInternalUserId(input.userLogin);
    const findUser = async () =>
      this.db
        .select({ internalUserId: users.internalUserId })
        .from(users)
        .where(
          and(
            eq(users.tenantId, input.tenantId),
            eq(users.userLogin, input.userLogin),
          ),
        )
        .limit(1);

    const existing = (await findUser())[0];
    if (existing) {
      if (aliasUserId !== null && aliasUserId !== existing.internalUserId) {
        throw new Error(
          "Quota identity does not match the tenant user master.",
        );
      }
      return existing.internalUserId;
    }
    // Issue #8711 — quota charges stamp tenantId=userLogin (the
    // #2842 partition), while the first-run canonical users row
    // lives under tenant login:<login> (#8564) and may have no
    // iaaa-alias row. Reconcile the stable identity from that
    // canonical row when it names exactly one internal user;
    // ambiguous or absent identity still fails closed and no
    // identity is ever invented.
    let identityUserId = aliasUserId;
    if (identityUserId === null) {
      const canonical = await this.db
        .select({ internalUserId: users.internalUserId })
        .from(users)
        .where(eq(users.userLogin, input.userLogin))
        .limit(2);
      const distinct = [...new Set(canonical.map((row) => row.internalUserId))];
      if (distinct.length === 1) identityUserId = distinct[0];
    }
    if (identityUserId === null) {
      throw new Error("Quota identity is unavailable for this tenant user.");
    }

    await this.db
      .insert(users)
      .values({
        tenantId: input.tenantId,
        userLogin: input.userLogin,
        internalUserId: identityUserId,
        createdAt: new Date().toISOString(),
      })
      .onConflictDoNothing({
        target: [users.tenantId, users.userLogin],
      });

    const provisioned = (await findUser())[0];
    if (!provisioned || provisioned.internalUserId !== identityUserId) {
      throw new Error(
        "Quota identity could not be reconciled with the tenant user master.",
      );
    }
    return provisioned.internalUserId;
  }

  async grantOverride(
    input: UserRequestQuotaOverrideInput,
  ): Promise<UserRequestQuotaOverride> {
    return this.ledger.grantOverride(input);
  }

  async listOverrides(input: {
    tenantId: string;
    userLogin: string;
  }): Promise<UserRequestQuotaOverride[]> {
    return this.ledger.listOverrides(input);
  }

  /** The consolidated counter for one user+window, or null. */
  async readConsolidatedUsage(input: {
    internalUserId: string;
    window: string;
  }): Promise<QuotaCounter | null> {
    return this.store.readUsage(input);
  }
}

/**
 * Compose the consolidated async quota port over a bound D1
 * client. The ledger is the #6699 D1 charges ledger; the
 * counter store is migration 0108; the identity resolver
 * is the sessions family's D1LoginAliasStore (one resolver
 * per question, #6528). An unbound AGENT_DB is a
 * configuration error at the call site (the callers throw
 * fail-closed before composing), never a silent fallback.
 */
export function createD1QuotaPort(
  d1: D1Database,
  opts?: {
    resolveInternalUserId?: (userLogin: string) => Promise<string | null>;
    /** Fallback identity source; only return IDs backed by verified proof for this login. */
    resolveVerifiedIdentity?: (userLogin: string) => Promise<string | null>;
  },
): D1QuotaPort {
  const db = createD1QuotaDb(d1);
  const ledger = new D1UserRequestQuota(createD1UserRequestQuotaDb(d1));
  const store = new D1QuotaStore(db);
  const aliases = new D1LoginAliasStore(createD1SessionDb(d1));
  const resolve =
    opts?.resolveInternalUserId ??
    (async (userLogin: string) =>
      (await aliases.resolve(`iaaa-alias:login:${userLogin}`)) ??
      (await opts?.resolveVerifiedIdentity?.(userLogin)) ??
      null);
  return new D1QuotaPort(ledger, store, db, resolve);
}

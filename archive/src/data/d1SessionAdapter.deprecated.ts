// @deprecated Archived 2026-12-23 (#7666 slice 3): superseded by src/supra/suprasec/adapters/d1SessionAdapter.ts; consumers import @supra/sec. #CISO-bhdm
/**
 * Issue #6837 (#6803 Sessions family) — the Sessions state family
 * on D1, out of the SessionQuota DO.
 *
 * Built on the foundation's drizzle D1 pattern (the
 * d1AnalyzedDatasetAdapter family): the tables are the
 * foundation's (src/data/drizzleSchema.ts; DDL authority
 * migration 0096 in src/data/migrationRunner.ts — the same
 * shape in every residency), the schema is ensured through
 * the foundation's versioned migration runner, and all
 * query-builder sites live here, inside src/data/ — never
 * above the layer (global D-D census surface 3).
 *
 * What this adapter owns (the Sessions family only):
 *  - sessions: SessionRecordPort over iaaa_sessions.
 *  - bindings: IdentityBindingStore over iaaa_identity_bindings.
 *  - aliases: LoginAliasStore over iaaa_identity_aliases.
 *  - login counts: UserLoginCountsStore over
 *    iaaa_user_login_counts (#6812).
 *
 * The D1SessionFamilyAdapter composes these over a D1 db and
 * delegates memberships / access-requests / kv to a DO-backed
 * ports object — those families have NOT moved yet (they move
 * in their own slices), so this adapter is a hybrid by design,
 * not a second store. #6989 (#6803): the session family itself
 * (sessions, bindings, aliases, login counts) has no DO path
 * anymore — D1 is its only store, and an unbound AGENT_DB is
 * a configuration error, not a fallback.
 *
 * Session record shape: the typed columns are the queryable
 * projection (cap, registry, counts); session_json holds the
 * full SessionData record so no field is lost (firstCreatedAt
 * for the 30-day lifetime cap, authTimeMs for step-up
 * freshness, githubAvatar/githubName for display). The
 * Phase 0 §3.1 column list is the queryable set; session_json
 * is the lossless record alongside it.
 *
 * Absolute expiry is port contract (sessionPorts.ts §3.6):
 * update writes at the REMAINING absolute TTL and refuses
 * at/past expiry or on an invalid createdAt; get consumers
 * re-check absolute expiry on read (a store TTL clamp can
 * never resurrect a session); the isolate session cache
 * stays in front and its invalidation obligation is the
 * CALLER's, unchanged. D1 has no TTL — the row persists past
 * expiry, so expires_at_ms is the deadline and callers must
 * re-check it (getValidatedSession does).
 */
import { type DrizzleD1Database } from "drizzle-orm/d1";
import { createDrizzleD1Db } from "./d1QueryLogger";
import { and, eq } from "drizzle-orm";
import {
  iaaaIdentityAliases,
  iaaaIdentityBindings,
  iaaaSessions,
  iaaaUserLoginCounts,
} from "./drizzleSchema";
import { SESSION_LIMITS } from "@supra/sec/config/sessionLimits";
import {
  createD1MembershipDb,
  D1GenesisMarkerStore,
  D1MembershipStore,
} from "./d1MembershipAdapter";
import {
  createD1AccessRequestKv,
  createD1ProposalsDb,
  type IaaaProposalsDb,
} from "./d1ProposalsAdapter";
import { createAccessRequestStore } from "@supra/sec/membership/iaaaAccessRequests";
import type { Env, SessionData } from "../types";
import type {
  ResourceAttribution,
  ResourceUsagePort,
} from "../telemetry/resourceUsagePorts";
import type { IdentityBinding, IdentityBindingStore } from "@supra/sec/identity/identityBinding";
import type { SessionRegistryEntry } from "@supra/sec/sessions/iaaaSessionRegistry";
import type {
  SessionFamilyPorts,
  SessionRecordPort,
  SessionUpdateResult,
} from "./sessionPorts";

/** Drizzle D1 database object carrying the Sessions family schema. */
export type IaaaSessionsDb = DrizzleD1Database<{
  iaaaSessions: typeof iaaaSessions;
  iaaaIdentityBindings: typeof iaaaIdentityBindings;
  iaaaIdentityAliases: typeof iaaaIdentityAliases;
  iaaaUserLoginCounts: typeof iaaaUserLoginCounts;
}>;

/** Build the Drizzle D1 database object from a bound D1 client. */
export function createD1SessionDb(d1: D1Database): IaaaSessionsDb {
  return createDrizzleD1Db(d1, {
    schema: {
      iaaaSessions,
      iaaaIdentityBindings,
      iaaaIdentityAliases,
      iaaaUserLoginCounts,
    },
  });
}

/** Idempotent schema-ensure: applies migration 0096 if unapplied.
 * @deprecated S4 (#6118) — runtime schema migration is deprecated, superseded by scripts/ci/predeploy-d1-migrate.mjs (D1 DDL runs pre-deploy only). Do not call from new code.
 */
export async function ensureIaaaSessionsSchema(
  db: IaaaSessionsDb,
): Promise<number[]> {
  void db;
  return []; // D1 DDL runs pre-deployment (#7331)
}

const SESSION_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Absolute TTL seconds for a session (from config/session-limits.json). */
const SESSION_TTL_SECONDS = SESSION_LIMITS.absoluteTtlSeconds;
const SESSION_MAX_TTL_SECONDS = SESSION_LIMITS.maxLifetimeSeconds;
const SESSION_RENEW_WINDOW_SECONDS = SESSION_LIMITS.renewWindowSeconds;

/** Row shape for iaaa_sessions (Drizzle select). */
type IaaaSessionRow = typeof iaaaSessions.$inferSelect;

function rowToSessionData(row: IaaaSessionRow): SessionData | null {
  try {
    const parsed = JSON.parse(row.sessionJson) as SessionData;
    if (typeof parsed !== "object" || parsed === null) return null;
    if (typeof parsed.githubLogin !== "string") return null;
    if (typeof parsed.createdAt !== "number") return null;
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Map a session record to its iaaa_sessions row. Exported for the
 * test-only seed helper (tests/d1-session-seed.ts, #6989) so the
 * seeded row shape cannot drift from the store's.
 */
export function sessionToRow(
  id: string,
  data: SessionData,
): typeof iaaaSessions.$inferInsert {
  return {
    id,
    internalUserId: data.internalUserId ?? null,
    tenantId: null,
    providerIssuer: data.providerIssuer ?? null,
    providerSubject: data.providerSubject ?? null,
    login: data.githubLogin,
    createdAtMs: data.createdAt,
    expiresAtMs: data.createdAt + SESSION_TTL_SECONDS * 1000,
    // Preserve legacy sessions with no activity timestamp. They are
    // idle-exempt in the existing session row listing and must remain so
    // when counted from D1.
    lastActivityAtMs: data.lastActivityMs ?? null,
    status: "active",
    revokedAtMs: null,
    revokedReason: null,
    sessionJson: JSON.stringify(data),
  };
}

/** The D1 session store: SessionRecordPort over iaaa_sessions. */
export class D1SessionQuota implements SessionRecordPort {
  private ensured: Promise<void> | null = null;

  constructor(private readonly db: IaaaSessionsDb) {}

  private ensure(): Promise<void> {
    if (!this.ensured) {
      this.ensured = ensureIaaaSessionsSchema(this.db).then(() => undefined);
    }
    return this.ensured;
  }

  async create(data: SessionData): Promise<string> {
    await this.ensure();
    const sessionId = crypto.randomUUID();
    await this.db.insert(iaaaSessions).values(sessionToRow(sessionId, data));
    return sessionId;
  }

  async get(sessionId: string): Promise<SessionData | null> {
    await this.ensure();
    const rows = await this.db
      .select()
      .from(iaaaSessions)
      .where(eq(iaaaSessions.id, sessionId))
      .limit(1);
    const row = rows[0];
    if (!row) return null;
    if (row.status === "revoked") return null;
    return rowToSessionData(row);
  }

  async getRaw(sessionId: string): Promise<string | null> {
    await this.ensure();
    const rows = await this.db
      .select()
      .from(iaaaSessions)
      .where(eq(iaaaSessions.id, sessionId))
      .limit(1);
    const row = rows[0];
    if (!row) return null;
    if (row.status === "revoked") return null;
    return row.sessionJson;
  }

  async update(
    sessionId: string,
    data: SessionData,
    nowMs: number,
  ): Promise<SessionUpdateResult> {
    await this.ensure();
    if (typeof data.createdAt !== "number" || !Number.isFinite(data.createdAt)) {
      return {
        ok: false,
        code: "SESSION_INVALID_CREATED_AT",
        error: "session has no valid createdAt, so its absolute deadline cannot be preserved",
      };
    }
    const remainingMs = data.createdAt + SESSION_TTL_SECONDS * 1000 - nowMs;
    const remainingTtlSeconds = Math.floor(remainingMs / 1000);
    if (remainingTtlSeconds < 1) {
      return {
        ok: false,
        code: "SESSION_ABSOLUTE_EXPIRED",
        error: "session is past (or within one second of) its absolute expiry; nothing was stored",
      };
    }
    await this.db
      .update(iaaaSessions)
      .set(sessionToRow(sessionId, data))
      .where(eq(iaaaSessions.id, sessionId));
    return { ok: true, remainingTtlSeconds };
  }

  async renew(
    sessionId: string,
    session: SessionData,
    nowMs: number,
  ): Promise<boolean> {
    await this.ensure();
    // Same renewal-due rule as session.ts sessionRenewalDue
    // (inlined here so this data-layer module does not import
    // the security layer): inside the last renew window and
    // under the lifetime cap. Expired sessions are not renewed.
    if (typeof session.createdAt !== "number" || !Number.isFinite(session.createdAt)) {
      return false;
    }
    const firstCreatedAt =
      typeof session.firstCreatedAt === "number" &&
      Number.isFinite(session.firstCreatedAt)
        ? session.firstCreatedAt
        : session.createdAt;
    if (nowMs >= firstCreatedAt + SESSION_MAX_TTL_SECONDS * 1000) return false;
    const remainingMs = session.createdAt + SESSION_TTL_SECONDS * 1000 - nowMs;
    if (!(remainingMs > 0 && remainingMs <= SESSION_RENEW_WINDOW_SECONDS * 1000)) {
      return false;
    }
    const renewed: SessionData = {
      ...session,
      createdAt: nowMs,
      firstCreatedAt,
      lastActivityMs: nowMs,
    };
    await this.db
      .update(iaaaSessions)
      .set(sessionToRow(sessionId, renewed))
      .where(eq(iaaaSessions.id, sessionId));
    return true;
  }

  async delete(sessionId: string): Promise<void> {
    await this.ensure();
    await this.db.delete(iaaaSessions).where(eq(iaaaSessions.id, sessionId));
  }

  async listSessionsForRevocation(): Promise<SessionRegistryEntry[] | null> {
    await this.ensure();
    try {
      const rows = await this.db.select().from(iaaaSessions);
      const entries: SessionRegistryEntry[] = [];
      for (const row of rows) {
        if (!SESSION_ID_PATTERN.test(row.id)) continue;
        if (row.status === "revoked") continue;
        const data = rowToSessionData(row);
        if (!data) continue;
        const entry: SessionRegistryEntry = {
          sessionId: row.id,
          githubLogin: data.githubLogin,
        };
        if (typeof data.internalUserId === "string" && data.internalUserId !== "") {
          entry.internalUserId = data.internalUserId;
        }
        entries.push(entry);
      }
      return entries;
    } catch {
      return null;
    }
  }

  async listRawEntries(
    prefix: string,
  ): Promise<Array<{ key: string; value: string }> | null> {
    await this.ensure();
    try {
      const rows = await this.db.select().from(iaaaSessions);
      const entries: Array<{ key: string; value: string }> = [];
      for (const row of rows) {
        if (prefix !== "" && !row.id.startsWith(prefix)) continue;
        if (row.status === "revoked") continue;
        entries.push({ key: row.id, value: row.sessionJson });
      }
      return entries;
    } catch {
      return null;
    }
  }
}

/** The D1 identity-binding store: IdentityBindingStore over iaaa_identity_bindings. */
export class D1IdentityBindingStore implements IdentityBindingStore {
  private ensured: Promise<void> | null = null;

  constructor(private readonly db: IaaaSessionsDb) {}

  private ensure(): Promise<void> {
    if (!this.ensured) {
      this.ensured = ensureIaaaSessionsSchema(this.db).then(() => undefined);
    }
    return this.ensured;
  }

  async getByProvider(
    providerIssuer: string,
    providerSubject: string,
  ): Promise<IdentityBinding | null> {
    await this.ensure();
    const rows = await this.db
      .select()
      .from(iaaaIdentityBindings)
      .where(
        and(
          eq(iaaaIdentityBindings.issuer, providerIssuer.trim()),
          eq(iaaaIdentityBindings.subject, providerSubject.trim()),
        ),
      )
      .limit(1);
    const row = rows[0];
    if (!row) return null;
    return {
      internalUserId: row.internalUserId,
      providerIssuer: row.issuer,
      providerSubject: row.subject,
      linkedAt: row.createdAtMs,
      proofOfControl: "oidc",
    };
  }

  async getByUserAndIssuer(
    internalUserId: string,
    providerIssuer: string,
  ): Promise<IdentityBinding | null> {
    await this.ensure();
    const rows = await this.db
      .select()
      .from(iaaaIdentityBindings)
      .where(
        and(
          eq(iaaaIdentityBindings.internalUserId, internalUserId.trim()),
          eq(iaaaIdentityBindings.issuer, providerIssuer.trim()),
        ),
      )
      .limit(1);
    const row = rows[0];
    if (!row) return null;
    return {
      internalUserId: row.internalUserId,
      providerIssuer: row.issuer,
      providerSubject: row.subject,
      linkedAt: row.createdAtMs,
      proofOfControl: "oidc",
    };
  }

  async put(binding: IdentityBinding): Promise<void> {
    await this.ensure();
    await this.db
      .insert(iaaaIdentityBindings)
      .values({
        issuer: binding.providerIssuer.trim(),
        subject: binding.providerSubject.trim(),
        internalUserId: binding.internalUserId.trim(),
        createdAtMs: binding.linkedAt,
      })
      .onConflictDoUpdate({
        target: [iaaaIdentityBindings.issuer, iaaaIdentityBindings.subject],
        set: {
          internalUserId: binding.internalUserId.trim(),
          createdAtMs: binding.linkedAt,
        },
      });
  }

  /**
   * Issue #7385 — raw reverse-index listing for the
   * lifecycle sites that consumed the DO listing
   * (`iaaa-binding:user:` prefix): one entry per binding,
   * key `iaaa-binding:user:<internalUserId>\0<issuer>`,
   * value the binding JSON those consumers parse.
   */
  async listRawEntries(): Promise<Array<{ key: string; value: string }>> {
    await this.ensure();
    const rows = await this.db.select().from(iaaaIdentityBindings);
    return rows.map((row) => ({
      key: `iaaa-binding:user:${row.internalUserId}\0${row.issuer}`,
      value: JSON.stringify({
        internalUserId: row.internalUserId,
        providerIssuer: row.issuer,
        providerSubject: row.subject,
        linkedAt: row.createdAtMs,
        proofOfControl: "oidc",
      }),
    }));
  }

  async removeByUserAndIssuer(
    internalUserId: string,
    providerIssuer: string,
  ): Promise<void> {
    await this.ensure();
    await this.db
      .delete(iaaaIdentityBindings)
      .where(
        and(
          eq(iaaaIdentityBindings.internalUserId, internalUserId.trim()),
          eq(iaaaIdentityBindings.issuer, providerIssuer.trim()),
        ),
      );
  }
}

/** One migration-alias record. */
export interface D1LoginAlias {
  aliasKey: string;
  internalUserId: string;
  kind: string;
  createdAtMs: number;
}

/** The D1 login-alias store over iaaa_identity_aliases. */
export class D1LoginAliasStore {
  private ensured: Promise<void> | null = null;

  constructor(private readonly db: IaaaSessionsDb) {}

  private ensure(): Promise<void> {
    if (!this.ensured) {
      this.ensured = ensureIaaaSessionsSchema(this.db).then(() => undefined);
    }
    return this.ensured;
  }

  /** Record (or re-record) an alias. Idempotent for the same key. */
  async record(alias: D1LoginAlias): Promise<void> {
    await this.ensure();
    await this.db
      .insert(iaaaIdentityAliases)
      .values({
        aliasKey: alias.aliasKey,
        internalUserId: alias.internalUserId,
        kind: alias.kind,
        createdAtMs: alias.createdAtMs,
      })
      .onConflictDoUpdate({
        target: iaaaIdentityAliases.aliasKey,
        set: {
          internalUserId: alias.internalUserId,
          kind: alias.kind,
          createdAtMs: alias.createdAtMs,
        },
      });
  }

  /** Resolve an alias key to its internal user id, or null. */
  async resolve(aliasKey: string): Promise<string | null> {
    await this.ensure();
    const rows = await this.db
      .select()
      .from(iaaaIdentityAliases)
      .where(eq(iaaaIdentityAliases.aliasKey, aliasKey))
      .limit(1);
    return rows[0]?.internalUserId ?? null;
  }

  /**
   * Read the full alias row for a key, or null. The KvLike
   * adapter (src/supra/suprasec/adapters/d1AliasKv.ts) needs the recorded
   * timestamp to reconstruct the alias JSON it serves.
   */
  async get(aliasKey: string): Promise<D1LoginAlias | null> {
    await this.ensure();
    const rows = await this.db
      .select()
      .from(iaaaIdentityAliases)
      .where(eq(iaaaIdentityAliases.aliasKey, aliasKey))
      .limit(1);
    const row = rows[0];
    if (!row) return null;
    return {
      aliasKey: row.aliasKey,
      internalUserId: row.internalUserId,
      kind: row.kind,
      createdAtMs: row.createdAtMs,
    };
  }

  /** Delete the alias row for a key (no-op when absent). */
  async delete(aliasKey: string): Promise<void> {
    await this.ensure();
    await this.db
      .delete(iaaaIdentityAliases)
      .where(eq(iaaaIdentityAliases.aliasKey, aliasKey));
  }

  /**
   * Resolve the login recorded for a user, or null. Finds the
   * `login:`-shaped alias row for the user (the row the login
   * alias records under) and returns the login it names. The
   * KvLike adapter needs it to reconstruct the `user:`-shaped
   * alias record, which carries no login of its own. Uses the
   * internal_user_id index; the key-prefix filter runs in code
   * so the lookup does not depend on the recorded kind.
   */
  /**
   * Issue #7385 — alias keys under a prefix, for the
   * lifecycle listing sites that consumed the DO listing
   * (`iaaa-alias:` prefix). Values are reconstructed by
   * the alias KvLike (src/supra/suprasec/adapters/d1AliasKv.ts).
   */
  async listKeys(prefix: string): Promise<string[]> {
    await this.ensure();
    const rows = await this.db.select().from(iaaaIdentityAliases);
    return rows
      .map((row) => row.aliasKey)
      .filter((key) => key.startsWith(prefix))
      .sort();
  }

  async resolveLoginByUserId(internalUserId: string): Promise<string | null> {
    await this.ensure();
    const rows = await this.db
      .select()
      .from(iaaaIdentityAliases)
      .where(eq(iaaaIdentityAliases.internalUserId, internalUserId));
    for (const row of rows) {
      if (row.aliasKey.startsWith("iaaa-alias:login:")) {
        return row.aliasKey.slice("iaaa-alias:login:".length);
      }
    }
    return null;
  }
}

/** One per-user login/session counts row (#6812). */
export interface UserLoginCounts {
  internalUserId: string;
  totalLogins: number;
  totalSessions: number;
  activeSessions: number;
  lastLoginAtMs: number;
}

/**
 * The D1 per-user login/session counts store over
 * iaaa_user_login_counts (#6812).
 *
 * Login is an event, session is a state — they are different
 * counts. total_logins and total_sessions are historical,
 * cumulative counters (including the current session), advanced
 * by recordLogin. active_sessions is the LIVE count, computed
 * from iaaa_sessions on read (never a stored counter that can
 * drift when a session is deleted or evicted without touching
 * this row).
 */
export class D1UserLoginCountsStore {
  private ensured: Promise<void> | null = null;

  constructor(private readonly db: IaaaSessionsDb) {}

  private ensure(): Promise<void> {
    if (!this.ensured) {
      this.ensured = ensureIaaaSessionsSchema(this.db).then(() => undefined);
    }
    return this.ensured;
  }

  /** Live active-session count for a user (status active, not revoked). */
  async activeSessionCount(
    internalUserId: string,
    nowMs: number = Date.now(),
    idleTimeoutMs: number = SESSION_LIMITS.idleTimeoutMs,
  ): Promise<number> {
    await this.ensure();
    const rows = await this.db
      .select()
      .from(iaaaSessions)
      .where(
        and(
          eq(iaaaSessions.internalUserId, internalUserId),
          eq(iaaaSessions.status, "active"),
        ),
      );
    return rows.filter((row) => {
      if (row.expiresAtMs <= nowMs) return false;
      const session = rowToSessionData(row);
      const firstCreatedAtMs =
        typeof session?.firstCreatedAt === "number" &&
        Number.isFinite(session.firstCreatedAt)
          ? session.firstCreatedAt
          : row.createdAtMs;
      if (firstCreatedAtMs + SESSION_LIMITS.maxLifetimeSeconds * 1000 <= nowMs) return false;
      if (row.lastActivityAtMs !== null && row.lastActivityAtMs + idleTimeoutMs < nowMs) return false;
      return true;
    }).length;
  }

  /**
   * Record one login: total_logins +1, total_sessions +1,
   * last_login_at_ms = nowMs. Idempotent per call (each call
   * is one login event). active_sessions is recomputed live
   * on read, so it is set here to the live count as well.
   */
  async recordLogin(internalUserId: string, nowMs: number): Promise<void> {
    await this.ensure();
    const active = await this.activeSessionCount(internalUserId, nowMs);
    const existing = await this.db
      .select()
      .from(iaaaUserLoginCounts)
      .where(eq(iaaaUserLoginCounts.internalUserId, internalUserId))
      .limit(1);
    if (existing[0]) {
      await this.db
        .update(iaaaUserLoginCounts)
        .set({
          totalLogins: existing[0].totalLogins + 1,
          totalSessions: existing[0].totalSessions + 1,
          activeSessions: active,
          lastLoginAtMs: nowMs,
        })
        .where(eq(iaaaUserLoginCounts.internalUserId, internalUserId));
    } else {
      await this.db.insert(iaaaUserLoginCounts).values({
        internalUserId,
        totalLogins: 1,
        totalSessions: 1,
        activeSessions: active,
        lastLoginAtMs: nowMs,
      });
    }
  }

  /** Read a user's counts, or null when the user has never logged in. */
  async get(internalUserId: string, nowMs: number = Date.now()): Promise<UserLoginCounts | null> {
    await this.ensure();
    const rows = await this.db
      .select()
      .from(iaaaUserLoginCounts)
      .where(eq(iaaaUserLoginCounts.internalUserId, internalUserId))
      .limit(1);
    const row = rows[0];
    if (!row) return null;
    return {
      internalUserId: row.internalUserId,
      totalLogins: row.totalLogins,
      totalSessions: row.totalSessions,
      activeSessions: await this.activeSessionCount(internalUserId, nowMs),
      lastLoginAtMs: row.lastLoginAtMs,
    };
  }
}

/**
 * The D1 Sessions-family composition: sessions + bindings +
 * aliases + login counts + memberships + genesis markers +
 * access-requests, all over D1. Issue #7385: the DO-backed
 * kv delegation is gone with the SessionQuota DO.
 */
export class D1SessionFamilyAdapter implements SessionFamilyPorts {
  readonly legacyFallback = false as const;
  readonly sessions: SessionRecordPort;
  readonly bindings: D1IdentityBindingStore;
  readonly aliases: D1LoginAliasStore;
  readonly loginCounts: D1UserLoginCountsStore;
  readonly memberships: SessionFamilyPorts["memberships"];
  readonly genesisMarkers: D1GenesisMarkerStore;
  readonly accessRequests: SessionFamilyPorts["accessRequests"];

  constructor(
    db: IaaaSessionsDb,
    memberships: D1MembershipStore,
    genesisMarkers: D1GenesisMarkerStore,
    proposalsDb: IaaaProposalsDb,
  ) {
    this.sessions = new D1SessionQuota(db);
    this.bindings = new D1IdentityBindingStore(db);
    this.aliases = new D1LoginAliasStore(db);
    this.loginCounts = new D1UserLoginCountsStore(db);
    this.memberships = memberships;
    this.genesisMarkers = genesisMarkers;
    this.accessRequests = createAccessRequestStore(
      createD1AccessRequestKv(proposalsDb),
    );
  }
}

/**
 * Compose the Sessions family over an env's D1 binding
 * (AGENT_DB) for sessions/bindings/aliases/login-counts.
 * #7036 moves
 * memberships and genesis markers to D1; #7143 moves
 * access-requests to D1. #6989 (#6803): D1 is the only
 * session store — an unbound AGENT_DB is a configuration
 * error and throws; there is no DO fallback for the session
 * family anymore. This is the composition root for the
 * Sessions path; consumers use the session.ts factories,
 * never this root directly.
 */
export function createD1SessionFamilyPorts(
  env: Env,
  resource?: {
    attribution?: ResourceAttribution;
    resourceSink?: ResourceUsagePort;
  },
): D1SessionFamilyAdapter {
  // #7385: the resource sink fed the DO funnel's rows
  // measurement (#1819); D1 composition has no funnel to
  // measure. The parameter stays for caller compatibility.
  void resource;
  if (!env.AGENT_DB) {
    throw new Error(
      "AGENT_DB is not bound: the Sessions family lives on D1 (#6989); " +
        "no DO fallback remains for sessions, bindings, aliases, or login counts",
    );
  }
  const db = createD1SessionDb(env.AGENT_DB);
  const membershipDb = createD1MembershipDb(env.AGENT_DB);
  return new D1SessionFamilyAdapter(
    db,
    new D1MembershipStore(membershipDb),
    new D1GenesisMarkerStore(membershipDb),
    createD1ProposalsDb(env.AGENT_DB),
  );
}

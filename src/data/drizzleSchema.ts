/**
 * Single source of truth for the D1 SQLite schema (#7279, #6116 3NF).
 *
 * `drizzle-kit generate` derives the externalized SQL migrations under
 * `src/data/migrations/*.sql` directly from this file. No hand-written
 * DDL lives in application code or hand-maintained catalogues.
 */
import { asc, desc, sql } from "drizzle-orm";
import {
  type AnySQLiteColumn,
  foreignKey,
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  unique,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

/** Mirror of governance transitions (slice 0: halt rows only). */
export const agentGovernance = sqliteTable(
  "agent_governance",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    scope: text("scope").notNull(),
    scopeId: text("scope_id"),
    state: text("state").notNull(),
    setBy: text("set_by").notNull(),
    setAtMs: integer("set_at_ms").notNull(),
    reason: text("reason").notNull(),
    version: integer("version").notNull(),
    provenance: text("provenance").notNull(),
  },
  (table) => [
    index("agent_governance_tenant_scope_idx").on(
      table.tenantId,
      table.scope,
      table.scopeId,
      desc(table.setAtMs),
    ),
  ],
);

/** Projection of a compiled chain (slice 1, issue #1651). */
export const agentChains = sqliteTable(
  "agent_chains",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull(),
    workspaceId: text("workspace_id").notNull(),
    chainId: text("chain_id").notNull(),
    version: integer("version").notNull(),
    status: text("status").notNull(),
    goal: text("goal").notNull(),
    stepsJson: text("steps_json").notNull(),
    createdAtMs: integer("created_at_ms").notNull(),
    updatedAtMs: integer("updated_at_ms").notNull(),
    provenanceWriter: text("provenance_writer").notNull(),
    provenanceSourceDo: text("provenance_source_do").notNull(),
    provenanceSourceVersion: text("provenance_source_version").notNull(),
  },
  (table) => [
    foreignKey({
      name: "fk_agent_chains_chain",
      columns: [table.tenantId, table.chainId],
      foreignColumns: [agentChainIdentities.tenantId, agentChainIdentities.chainId],
    })
      .onDelete("no action")
      .onUpdate("no action"),

    index("agent_chains_tenant_chain_idx").on(table.tenantId, table.chainId, desc(table.version)),
  ],
);

/** Projection of a synthesized schedule (slice 1, issue #1651). */
/**
 * Issue #1676: agent_shard_jobs projection table. Grain: one
 * row per (tenant, chain, job, version). Column names match
 * migration 0003 exactly; the test pins the two together.
 */
export const agentShardJobs = sqliteTable(
  "agent_shard_jobs",
  {
    tenantId: text("tenant_id").notNull(),
    workspaceId: text("workspace_id").notNull(),
    chainId: text("chain_id").notNull(),
    jobKey: text("job_key").notNull(),
    version: integer("version").notNull(),
    status: text("status").notNull(),
    stage: text("stage").notNull(),
    capabilityId: text("capability_id").notNull(),
    detail: text("detail").notNull(),
    resultJson: text("result_json").notNull(),
    createdAtMs: integer("created_at_ms").notNull(),
    updatedAtMs: integer("updated_at_ms").notNull(),
    provenanceWriter: text("provenance_writer").notNull(),
    provenanceSourceDo: text("provenance_source_do").notNull(),
    provenanceSourceVersion: text("provenance_source_version").notNull(),
    workflowRunId: text("workflow_run_id"),
  },
  (table) => [
    primaryKey({
      columns: [table.tenantId, table.chainId, table.jobKey, table.version],
    }),
  ],
);

export const agentSynthesizedSchedules = sqliteTable(
  "agent_synthesized_schedules",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull(),
    workspaceId: text("workspace_id").notNull(),
    scheduleId: text("schedule_id").notNull(),
    chainId: text("chain_id").notNull(),
    version: integer("version").notNull(),
    status: text("status").notNull(),
    kind: text("kind").notNull(),
    cron: text("cron"),
    createdAtMs: integer("created_at_ms").notNull(),
    updatedAtMs: integer("updated_at_ms").notNull(),
    provenanceWriter: text("provenance_writer").notNull(),
    provenanceSourceDo: text("provenance_source_do").notNull(),
    provenanceSourceVersion: text("provenance_source_version").notNull(),
  },
  (table) => [
    index("agent_synthesized_schedules_tenant_schedule_idx").on(
      table.tenantId,
      table.scheduleId,
      desc(table.version),
    ),
  ],
);

/**
 * Issue #7167 (#6935 S6 pre-work, D7 source home) — the D1 home for
 * synthesized records as SOURCE. Grain: one row per record (the record
 * id is the id). Column names match migration 0107 exactly; the test
 * pins the two together. Independent of agent_synthesized_schedules,
 * which is the projection TARGET — the source home holds the full
 * record JSON, not a versioned projection row.
 */
export const agentSynthesizedSource = sqliteTable(
  "agent_synthesized_source",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull(),
    workspaceId: text("workspace_id").notNull(),
    status: text("status").notNull(),
    kind: text("kind").notNull(),
    cron: text("cron"),
    createdAtMs: integer("created_at_ms").notNull(),
    updatedAtMs: integer("updated_at_ms").notNull(),
    provenanceWriter: text("provenance_writer").notNull(),
    provenanceSourceDo: text("provenance_source_do").notNull(),
    provenanceSourceVersion: text("provenance_source_version").notNull(),
    recordJson: text("record_json").notNull(),
  },
  (table) => [
    index("agent_synthesized_source_tenant_id_idx").on(table.tenantId),
    index("agent_synthesized_source_tenant_status_idx").on(table.tenantId, table.status),
  ],
);

/**
 * Issue #7221 (#6935 S7 pre-work) — the trade drafts on D1.
 * Column names match migration 0111 exactly; the test pins the two
 * together. The table mirrors the DO `mas_trades` table
 * column-for-column (no rows are copied — D1 starts empty).
 * `price_source` holds the JSON-encoded price provenance
 * (the *Json idiom — the repository binds values directly, so an
 * object field would fail on real SQLite); decode with
 * decodeOrderPriceSource. Tenancy key is `session_id`.
 */
export const masTrades = sqliteTable(
  "mas_trades",
  {
    id: text("id").primaryKey(),
    sessionId: text("session_id").notNull(),
    symbol: text("symbol").notNull(),
    action: text("action").notNull(),
    orderType: text("order_type").notNull(),
    quantity: real("quantity").notNull(),
    price: real("price").notNull(),
    totalValue: real("total_value").notNull(),
    status: text("status").notNull(),
    orderRef: text("order_ref"),
    proposerDid: text("proposer_did").notNull(),
    authorizerDid: text("authorizer_did"),
    proofSignature: text("proof_signature").notNull(),
    previewNotes: text("preview_notes"),
    expirationScheduleId: text("expiration_schedule_id"),
    broker: text("broker"),
    priceSource: text("price_source"),
    mode: text("mode"),
    stopPrice: real("stop_price"),
    timeInForce: text("time_in_force"),
    accountId: text("account_id"),
    accountType: text("account_type"),
    bindingScope: text("binding_scope"),
    bindingSource: text("binding_source"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("mas_trades_created_at_idx").on(desc(table.createdAt)),
    index("mas_trades_status_idx").on(table.status, desc(table.createdAt)),
  ],
);

/**
 * Issue #6503 — the one unified schedule store, now D1-resident.
 * Column names match migration 0092 exactly; the test pins the two
 * together. The table mirrors the DO `unified_schedules` table
 * column-for-column (no rows are copied — D1 starts empty,
 * NO-COPY owner direction 2026-11-25). `definition_json` / `provenance_json` are JSON text;
 * `alarm_id` is the live SDK alarm on the DO alarm plane (alarms
 * are the firing mechanism, not data); `paused_at` is set when a
 * record is paused. `state` carries the port's lifecycle
 * (active / paused / deleted) — the D1 `deleted` state is the
 * tombstone for the consolidation's delete path.
 */
export const unifiedSchedules = sqliteTable(
  "unified_schedules",
  {
    id: text("id").primaryKey(),
    kind: text("kind").notNull(),
    state: text("state").notNull(),
    callback: text("callback"),
    operation: text("operation"),
    definitionJson: text("definition_json").notNull(),
    ownerLogin: text("owner_login"),
    provenanceJson: text("provenance_json"),
    alarmId: text("alarm_id"),
    pausedAt: text("paused_at"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    tenantId: text("tenant_id").references(() => tenants.id),
  },
  (table) => [
    foreignKey({
      name: "fk_unified_schedules_owner_login",
      columns: [table.tenantId, table.ownerLogin],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
    index("unified_schedules_kind_idx").on(table.kind, asc(table.createdAt), asc(table.id)),
    index("unified_schedules_state_idx").on(table.state, asc(table.createdAt), asc(table.id)),
    index("unified_schedules_created_idx").on(asc(table.createdAt), asc(table.id)),
    index("idx_unified_schedules_tenant_id").on(table.tenantId),
    index("idx_unified_schedules_tenant_owner_login").on(table.tenantId, table.ownerLogin),
  ],
);

/**
 * Issue #6604 (P0, #6593) — the stock strategy catalog in D1.
 * One row per canonical catalog entry (kind is the asset class:
 * `equity` / `options`, aligned in #7558; migration 0011). `definition_json` carries the entry's parameters,
 * data-requirements block, output contract, and labels; `gates_json`
 * carries its entry guardrails. `status` is draft / active /
 * disabled / deprecated / retired. A parameter change never mutates
 * this row's history — it creates a new `strategy_versions` row
 * (see below) and updates this row to the new version's content.
 * Column names match migration 0094 exactly; the test pins the two
 * together (slice-1 pattern).
 */
export const strategies = sqliteTable(
  "strategies",
  {
    id: text("id").primaryKey(),
    kind: text("kind").notNull(),
    name: text("name").notNull(),
    status: text("status").notNull(),
    definitionJson: text("definition_json").notNull(),
    gatesJson: text("gates_json").notNull(),
    owner: text("owner").notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("strategies_kind_status_idx").on(
      table.kind,
      table.status,
      asc(table.createdAt),
      asc(table.id),
    ),
  ],
);

/**
 * Issue #6604 (P0, #6593) — append-only version history for the
 * catalog. A parameter change creates a NEW row (version = previous
 * + 1); history is never mutated. Every result traces to
 * strategy_id + version + the parameter values actually used.
 * Grain: one row per (strategy_id, version).
 */
export const strategyVersions = sqliteTable(
  "strategy_versions",
  {
    strategyId: text("strategy_id").notNull(),
    version: integer("version").notNull(),
    definitionJson: text("definition_json").notNull(),
    gatesJson: text("gates_json").notNull(),
    status: text("status").notNull(),
    changeReason: text("change_reason"),
    createdBy: text("created_by"),
    createdAt: text("created_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.strategyId, t.version] })],
);

/**
 * Issue #6604 (P0, #6593) — append-only usage per run (plan §3 D6,
 * option (a)). One row per (strategy_id, strategy_version, run_ref):
 * every screen, evaluation, backtest, and paper run records the
 * catalog ids it used, so usage-by-id queries and P4's lifecycle
 * blocking ("remove is blocked while usage-by-id shows it in use")
 * read from one place. The runs ledger is NOT reshaped to carry
 * catalog usage. Grain is idempotent by primary key: re-recording
 * the same run is a no-op (INSERT OR IGNORE). Usage starts empty
 * at cutover (plan §3 D1) — no backfill of historical runs.
 * `tenant_id` is the M-4 tenant scope; catalog definitions are
 * platform-wide, per-run usage is tenant-scoped.
 */
export const strategyUsage = sqliteTable(
  "strategy_usage",
  {
    strategyId: text("strategy_id").notNull(),
    strategyVersion: integer("strategy_version").notNull(),
    runRef: text("run_ref").notNull(),
    tenantId: text("tenant_id"),
    usedAt: text("used_at").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.strategyId, t.strategyVersion, t.runRef] }),

    index("strategy_usage_run_ref_idx").on(t.runRef, t.strategyId),
    index("strategy_usage_strategy_used_idx").on(t.strategyId, asc(t.usedAt)),
  ],
);

/**
 * Issue #1688: agent_chain_audit projection table. Grain: one
 * row per lifecycle event (append-only; version is the
 * row-shape version, always 1, not a per-subject counter).
 * chain_id is nullable: tenant-wide events (reconcile, seed)
 * have no single chain subject. Column names match migration
 * 0004 exactly; the test pins the two together.
 */
export const agentChainAudit = sqliteTable(
  "agent_chain_audit",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull(),
    workspaceId: text("workspace_id").notNull(),
    chainId: text("chain_id"),
    eventKind: text("event_kind").notNull(),
    subjectType: text("subject_type").notNull(),
    subjectId: text("subject_id").notNull(),
    actor: text("actor").notNull(),
    detailJson: text("detail_json").notNull(),
    occurredAtMs: integer("occurred_at_ms").notNull(),
    createdAtMs: integer("created_at_ms").notNull(),
    updatedAtMs: integer("updated_at_ms").notNull(),
    version: integer("version").notNull(),
    provenanceWriter: text("provenance_writer").notNull(),
    provenanceSourceDo: text("provenance_source_do").notNull(),
    provenanceSourceVersion: text("provenance_source_version").notNull(),
  },
  (table) => [
    foreignKey({
      name: "fk_agent_chain_audit_chain",
      columns: [table.tenantId, table.chainId],
      foreignColumns: [agentChainIdentities.tenantId, agentChainIdentities.chainId],
    })
      .onDelete("no action")
      .onUpdate("no action"),

    index("agent_chain_audit_tenant_chain_idx").on(
      table.tenantId,
      table.chainId,
      desc(table.occurredAtMs),
    ),
    index("agent_chain_audit_tenant_kind_idx").on(
      table.tenantId,
      table.eventKind,
      desc(table.occurredAtMs),
    ),
  ],
);

/**
 * Issue #6837 (#6803 Sessions family) — the Sessions state family
 * on D1, out of the SessionQuota DO. Column names match migration
 * 0096 exactly; the test pins the two together (drift pin: if
 * they drift, the migration wins and this mapping is fixed).
 *
 * iaaa_sessions: one row per session. Grain: the session id.
 * internal_user_id is indexed (the per-user cap + registry read
 * by user); status is active/revoked/expired. The session's
 * absolute expiry is expires_at_ms; last_activity_at_ms is the
 * idle-expiry input. session_json holds the full SessionData
 * record (the typed columns are the queryable projection);
 * without it, fields the session needs (firstCreatedAt for the
 * 30-day lifetime cap, authTimeMs for step-up freshness,
 * githubAvatar/githubName for display) would be lost — the
 * Phase 0 §3.1 column list is the queryable set, and
 * session_json is the lossless record alongside it.
 */
export const iaaaSessions = sqliteTable(
  "iaaa_sessions",
  {
    id: text("id").primaryKey(),
    internalUserId: text("internal_user_id"),
    tenantId: text("tenant_id").references(() => tenants.id),
    providerIssuer: text("provider_issuer"),
    providerSubject: text("provider_subject"),
    login: text("login"),
    createdAtMs: integer("created_at_ms").notNull(),
    expiresAtMs: integer("expires_at_ms").notNull(),
    lastActivityAtMs: integer("last_activity_at_ms"),
    status: text("status").notNull(),
    revokedAtMs: integer("revoked_at_ms"),
    revokedReason: text("revoked_reason"),
    sessionJson: text("session_json").notNull(),
  },
  (table) => [index("iaaa_sessions_internal_user_id_idx").on(table.internalUserId)],
);

/**
 * Issue #6837 — identity bindings on D1. Grain: one row per
 * (issuer, subject) pair (composite PK). internal_user_id is
 * indexed (the reverse lookup: one user, one binding per issuer).
 * The identity KEY is (issuer, subject); email/login never keys
 * an identity (#5160: the IDP email is an attribute, not a key).
 */
export const iaaaIdentityBindings = sqliteTable(
  "iaaa_identity_bindings",
  {
    issuer: text("issuer").notNull(),
    subject: text("subject").notNull(),
    internalUserId: text("internal_user_id").notNull(),
    createdAtMs: integer("created_at_ms").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.issuer, t.subject] }),
    index("iaaa_identity_bindings_internal_user_id_idx").on(t.internalUserId),
  ],
);

/**
 * Issue #6837 — migration aliases on D1. Grain: one row per
 * alias key (alias_key is the old login/alias key, e.g.
 * `iaaa-alias:user:<login>`). internal_user_id is indexed.
 * kind is login/user/migrated. An alias is a migration aid,
 * not identity — it lets old login-keyed data resolve to the
 * derived v1: id.
 */
export const iaaaIdentityAliases = sqliteTable(
  "iaaa_identity_aliases",
  {
    aliasKey: text("alias_key").primaryKey(),
    internalUserId: text("internal_user_id").notNull(),
    kind: text("kind").notNull(),
    createdAtMs: integer("created_at_ms").notNull(),
  },
  (table) => [index("iaaa_identity_aliases_internal_user_id_idx").on(table.internalUserId)],
);

/**
 * Issue #6837 (#6812) — per-user historical login/session counts
 * on D1. Grain: one row per internal user. total_logins is the
 * historical, cumulative login count across sessions, including
 * the current session; total_sessions is the historical,
 * cumulative session count. Login is an event, session is a
 * state — they are different counts. active_sessions is the
 * live count (the #2840 cap of 10 bounds it). last_login_at_ms
 * is the most recent login time.
 */
export const iaaaUserLoginCounts = sqliteTable("iaaa_user_login_counts", {
  internalUserId: text("internal_user_id").primaryKey(),
  totalLogins: integer("total_logins").notNull(),
  totalSessions: integer("total_sessions").notNull(),
  activeSessions: integer("active_sessions").notNull(),
  lastLoginAtMs: integer("last_login_at_ms").notNull(),
});

/**
 * Issue #7036 (#6803 Memberships family) — memberships on D1.
 * Grain: one row per membership (id is the membershipId minted
 * by createMembership). internal_user_id is indexed (the
 * per-user read: getMembershipsByUser); tenant_id is indexed
 * (the tenant listing). role is the queryable projection — the
 * first binding's role (the common case is a single binding);
 * status is the revocation state only (active/revoked — a
 * membership whose bindings all expired is still "active"
 * here; liveness is decided by the binding expiry, as before).
 * granted_by is the first binding's granter (createdBy when the
 * record has no binding granter); granted_at_ms is createdAtMs;
 * expires_at_ms is the earliest binding expiry, null when no
 * binding expires. membership_json holds the full Membership
 * record (the typed columns are the queryable projection);
 * without it, multi-binding records, workspaceId, and the
 * grantee email would be lost — the Phase 0 §3.2 column list
 * is the queryable set, and membership_json is the lossless
 * record alongside it (same shape as session_json on
 * iaaa_sessions, #6837). The per-user index is a secondary
 * index on internal_user_id, not a separate KV key — the
 * #6238 repair problem (index drift) disappears by
 * construction, so there is no index-repair pass on D1.
 */
export const iaaaMemberships = sqliteTable(
  "iaaa_memberships",
  {
    id: text("id").primaryKey(),
    internalUserId: text("internal_user_id").notNull(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    role: text("role").notNull(),
    status: text("status").notNull(),
    grantedBy: text("granted_by"),
    grantedAtMs: integer("granted_at_ms").notNull(),
    expiresAtMs: integer("expires_at_ms"),
    revokedAtMs: integer("revoked_at_ms"),
    revokedReason: text("revoked_reason"),
    membershipJson: text("membership_json").notNull(),
  },
  (table) => [
    index("iaaa_memberships_internal_user_id_idx").on(table.internalUserId),
    index("iaaa_memberships_tenant_id_idx").on(table.tenantId),
  ],
);

/**
 * Issue #7036 (#6803 Memberships family) — genesis markers on
 * D1. Grain: one row per (tenant, identity) claim (composite
 * PK). roles is the JSON array of roles genesis minted for
 * that identity (always ["platform-admin"] today — the marker
 * value itself carries no roles, only grantedTo/tenantId/atMs,
 * so the row records what the claim minted). claimed_at_ms is
 * the claim time. The legacy global-once marker (config
 * genesis.oneTime) has no identity of its own: it is stored
 * under the "__global__" sentinel internal_user_id, with the
 * claiming identity in granted_to — the sentinel can never
 * collide with a real id (UUID or v1: hex). granted_to is the
 * claiming identity for both shapes (for a per-identity row
 * it duplicates internal_user_id, so the marker value can be
 * reconstructed from either shape without a second read).
 */
export const iaaaGenesisMarkers = sqliteTable(
  "iaaa_genesis_markers",
  {
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    internalUserId: text("internal_user_id").notNull(),
    grantedTo: text("granted_to").notNull(),
    roles: text("roles").notNull(),
    claimedAtMs: integer("claimed_at_ms").notNull(),
  },
  (t) => [primaryKey({ columns: [t.tenantId, t.internalUserId] })],
);

/**
 * Issue #7080 (#6803 Audit family) — the canonical IAAA audit
 * events on D1. Grain: one row per event, `seq` the 1-based
 * append-only chain position (INTEGER PRIMARY KEY, the chain
 * arbiter under concurrency). The typed columns are the
 * queryable projection (Phase 0 §3.3: tenant_id, actor_id.references(() => tenants.id),
 * action indexes, created_at_ms); event_json holds the full
 * IaaaAuditEvent (lossless, like session_json/membership_json)
 * so no field is lost. prev_hash / event_hash are the async
 * SHA-256 hash chain (src/supra/suprasec/core/audit/iaaaAudit.ts). The D1 table
 * carries NO capacity cap (unlike the DO store's 22,000-event
 * bound): appends never refuse for capacity; retention is the
 * Q7 owner decision, not a storage bound. Zero data migration:
 * the table starts empty; the DO audit history is retained in
 * place, unread by the canonical store.
 */
export const iaaaAuditEvents = sqliteTable(
  "iaaa_audit_events",
  {
    seq: integer("seq").primaryKey(),
    eventJson: text("event_json").notNull(),
    prevHash: text("prev_hash"),
    eventHash: text("event_hash").notNull(),
    createdAtMs: integer("created_at_ms").notNull(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    actorId: text("actor_id").notNull(),
    action: text("action").notNull(),
  },
  (table) => [
    index("iaaa_audit_events_tenant_id_idx").on(table.tenantId),
    index("iaaa_audit_events_actor_id_idx").on(table.actorId),
    index("iaaa_audit_events_action_idx").on(table.action),
  ],
);

/**
 * Issue #7126 (#6803 Credentials family) — service tokens on D1.
 * Grain: one row per token (id is the `svctok_` id minted by
 * mintServiceToken). The typed columns are the queryable
 * projection (Phase 0 §3.5: token_hash SHA-256 indexed — the
 * verify lookup — tenant_id indexed, service_login,
 * expires_at_ms, status active/revoked, revoked_at_ms,
 * created_at_ms); service_internal_user_id is the subject
 * projection (the per-service listing). record_json holds the
 * full ServiceTokenRecord (label, display prefix, roles,
 * createdBy, lastUsedAtMs) — the Phase 0 §3.5 column list is
 * the queryable set, and record_json is the lossless record
 * alongside it (same shape as session_json on iaaa_sessions,
 * #6837, membership_json on iaaa_memberships, #7036, and
 * event_json on iaaa_audit_events, #7080). Only the SHA-256
 * hash of a secret is stored; the secret itself is never
 * stored. The DO hash/subject/all indexes are derived from
 * these rows (no index-repair pass — derivation cannot drift).
 * Zero data migration: the table starts empty; pre-slice
 * tokens are re-issued through the Service Tokens panel.
 */
export const iaaaServiceTokens = sqliteTable(
  "iaaa_service_tokens",
  {
    id: text("id").primaryKey(),
    tokenHash: text("token_hash").notNull(),
    tenantId: text("tenant_id").references(() => tenants.id),
    serviceLogin: text("service_login").notNull(),
    serviceInternalUserId: text("service_internal_user_id").notNull(),
    expiresAtMs: integer("expires_at_ms").notNull(),
    status: text("status").notNull(),
    revokedAtMs: integer("revoked_at_ms"),
    createdAtMs: integer("created_at_ms").notNull(),
    recordJson: text("record_json").notNull(),
  },
  (table) => [
    index("iaaa_service_tokens_token_hash_idx").on(table.tokenHash),
    index("iaaa_service_tokens_tenant_id_idx").on(table.tenantId),
  ],
);

/**
 * Issue #7126 (#6803 Credentials family) — per-user MCP API
 * keys on D1. Grain: one row per key (id is the `key_` id
 * minted by mintApiKey). The typed columns are the queryable
 * projection (Phase 0 §3.5: key_hash SHA-256 indexed — the
 * verify lookup — internal_user_id indexed, tenant_id.references(() => tenants.id),
 * expires_at_ms, status, created_at_ms); internal_user_id
 * carries the minting login (API keys are login-bound — the
 * ApiKeyRecord keys by login, not by internal id); tenant_id.references(() => tenants.id),
 * is null (keys are not tenant-scoped) and expires_at_ms is
 * null (API keys carry no expiry — #2681's expiry-required
 * rule applies to service tokens only). record_json holds the
 * full ApiKeyRecord (login, label, display prefix, createdAt,
 * lastUsedAt) — the lossless record alongside the queryable
 * set. Only the SHA-256 hash of a secret is stored; the
 * secret itself is never stored. Revocation deletes the row
 * (as before — revokeApiKey removes record + hash index);
 * status is therefore always "active" on a live row. Zero
 * data migration: the table starts empty; pre-slice keys are
 * re-issued through the API Keys panel.
 */
export const iaaaApiKeys = sqliteTable(
  "iaaa_api_keys",
  {
    id: text("id").primaryKey(),
    keyHash: text("key_hash").notNull(),
    internalUserId: text("internal_user_id").notNull(),
    tenantId: text("tenant_id").references(() => tenants.id),
    expiresAtMs: integer("expires_at_ms"),
    status: text("status").notNull(),
    createdAtMs: integer("created_at_ms").notNull(),
    recordJson: text("record_json").notNull(),
  },
  (table) => [
    index("iaaa_api_keys_key_hash_idx").on(table.keyHash),
    index("iaaa_api_keys_internal_user_id_idx").on(table.internalUserId),
  ],
);

/**
 * Issue #7126 (#6803 Credentials family) — broker OAuth token
 * sets on D1. Grain: one row per KV key (id is the full
 * credential key — `etrade:token:<env>:<login>`,
 * `etrade:req_token:<env>:<login>`, `ibkr:token:<login>`,
 * `ibkr:pending:<state>`, `public:token:<login>`,
 * `public:oauth_pending:<state>` — the key shapes are the
 * contract, identical to the DO key formulas). broker is the
 * first key segment (etrade/ibkr/public); internal_user_id is
 * the best-effort owner (the token set's userLogin, else the
 * key's login suffix, else null) and is indexed (the
 * per-user read). token_set_json holds the ENCRYPTED token
 * set — the AES-GCM v1 envelope from src/security/
 * fieldEncryption.ts (#6819 seam); the plaintext token set
 * is never stored, never logged. expires_at_ms is the
 * TTL-derived deadline when the put carried one (the DO TTL
 * semantics: request tokens 900s, access tokens 86400s,
 * public pending PENDING_MAX_AGE_MS), else the value's own
 * expiry when parseable, else null; an expired row reads as
 * absent (the D1 adapter enforces the deadline on read, as
 * the DO's TTL did by deletion). Zero data migration: the
 * table starts empty; broker accounts are re-authorized
 * through the OAuth flow.
 */
export const iaaaBrokerTokens = sqliteTable(
  "iaaa_broker_tokens",
  {
    id: text("id").primaryKey(),
    internalUserId: text("internal_user_id"),
    broker: text("broker").notNull(),
    tokenSetJson: text("token_set_json").notNull(),
    expiresAtMs: integer("expires_at_ms"),
    status: text("status").notNull(),
    createdAtMs: integer("created_at_ms").notNull(),
    updatedAtMs: integer("updated_at_ms").notNull(),
  },
  (table) => [index("iaaa_broker_tokens_internal_user_id_idx").on(table.internalUserId)],
);

/**
 * Issue #7126 (#6803 Credentials family) — agent
 * authorization grants/delegations on D1. Grain: one row per
 * agent (agent_id is `agent:<kind>:<slug>`, the PK). grants_json
 * is the JSON array of AgentGrant rows for this agent;
 * delegation_json is the JSON array of Delegation rows where
 * this agent is the delegate. status is "active" (revocation
 * lives inside the grant/delegation JSON — the `revoked`
 * flag — as before; there is no row-level revoked state).
 * The DO record/index keys (`agent-grant:<id>`,
 * `agent-grants:<agentId>`, `delegation:<id>`,
 * `delegations:<delegatorId>`) are derived from these arrays
 * (no index-repair pass — derivation cannot drift). Agent
 * identities (`agent-identity:<id>`) and approvals
 * (`approval:<id>`) are NOT stored here: identities have no
 * column in the Phase 0 §3.5 design and approvals belong to
 * the Proposals slice — the D1 adapter refuses those keys
 * fail-closed. Zero data migration: the table starts empty;
 * grants/delegations are re-created through the delegation UX.
 */
export const iaaaAgentAccess = sqliteTable("iaaa_agent_access", {
  agentId: text("agent_id").primaryKey(),
  grantsJson: text("grants_json").notNull(),
  delegationJson: text("delegation_json").notNull(),
  status: text("status").notNull(),
  createdAtMs: integer("created_at_ms").notNull(),
  updatedAtMs: integer("updated_at_ms").notNull(),
});

/**
 * Issue #7143 (#6803 Proposals family) — grant proposals on
 * D1. Grain: one row per proposal (id is the proposalId
 * minted by propose). The typed columns are the queryable
 * projection (Phase 0 §3.6: tenant_id indexed — the
 * tenant-scoped list — status indexed — the pending list —
 * grantee/proposer ids, created_at_ms); record_json holds
 * the full GrantProposal (kind, targetMembershipId,
 * roleBindings, approvers, confirmedAtMs/confirmedBy) — the
 * lossless record alongside the queryable set. The DO
 * record/index keys (`iaaa-grant-proposal:<id>`,
 * `iaaa-grant-proposal:index`) are derived from these rows
 * (no index-repair pass — derivation cannot drift). Zero
 * data migration: the table starts empty; pre-slice
 * proposals are re-created through the grant UX.
 */
export const iaaaGrantProposals = sqliteTable(
  "iaaa_grant_proposals",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    status: text("status").notNull(),
    granteeInternalUserId: text("grantee_internal_user_id").notNull(),
    proposerInternalUserId: text("proposer_internal_user_id").notNull(),
    createdAtMs: integer("created_at_ms").notNull(),
    recordJson: text("record_json").notNull(),
  },
  (table) => [
    index("iaaa_grant_proposals_tenant_id_idx").on(table.tenantId),
    index("iaaa_grant_proposals_status_idx").on(table.status),
  ],
);

/**
 * Issue #7143 (#6803 Proposals family) — access requests
 * on D1. Grain: one row per request (id is the requestId
 * minted by create). The typed columns are the queryable
 * projection (Phase 0 §3.6: requester id, tenant_id indexed.references(() => tenants.id),
 * status indexed — pending/approved/denied — created_at_ms);
 * record_json holds the full AccessRequest (requestedRole,
 * scope, decidedAtMs/decidedBy, approvers) — the lossless
 * record alongside the queryable set. The DO record/index
 * keys (`iaaa-access-request:<id>`,
 * `iaaa-access-request:index`) are derived from these rows.
 * Zero data migration: the table starts empty; pre-slice
 * requests are re-created through the access-request UX.
 */
export const iaaaAccessRequests = sqliteTable(
  "iaaa_access_requests",
  {
    id: text("id").primaryKey(),
    requesterInternalUserId: text("requester_internal_user_id").notNull(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    status: text("status").notNull(),
    createdAtMs: integer("created_at_ms").notNull(),
    recordJson: text("record_json").notNull(),
  },
  (table) => [
    index("iaaa_access_requests_tenant_id_idx").on(table.tenantId),
    index("iaaa_access_requests_status_idx").on(table.status),
  ],
);

/**
 * Issue #7143 (#6803 Proposals family) — bootstrap-list
 * change proposals on D1. Grain: one row per proposal (id
 * is the proposalId minted by createBootstrapProposal). The
 * typed columns are the queryable projection (Phase 0 §3.6:
 * status indexed — proposed/approved/rejected/applied —
 * action add/remove, identifier, proposer, created_at_ms);
 * record_json holds the full BootstrapProposal
 * (reason, approver, exceptionReason, retained membership,
 * correlationId, reviewed/applied times) — the lossless
 * record alongside the queryable set. The DO record key
 * (`iaaa-bootstrap-proposal:<id>`) is the row id. Zero data
 * migration: the table starts empty; pre-slice proposals are
 * re-created through the bootstrap-proposals UX. Genesis is
 * unaffected: the bootstrap LIST stays in the env var; only
 * the proposals move.
 */
export const iaaaBootstrapProposals = sqliteTable(
  "iaaa_bootstrap_proposals",
  {
    id: text("id").primaryKey(),
    status: text("status").notNull(),
    action: text("action").notNull(),
    identifier: text("identifier").notNull(),
    proposer: text("proposer").notNull(),
    createdAtMs: integer("created_at_ms").notNull(),
    recordJson: text("record_json").notNull(),
  },
  (table) => [index("iaaa_bootstrap_proposals_status_idx").on(table.status)],
);

/**
 * Issue #7143 (#6803 Proposals family) — policy-change
 * proposals on D1. Grain: one row per proposal (id is the
 * proposalId minted by createProposal) PLUS one sentinel
 * row (id "__active__") holding the PAP-active snapshot.
 * The typed columns are the queryable projection (Phase 0
 * §3.6: status indexed — proposed/approved/rejected/
 * promoted, "active" for the sentinel — proposer,
 * created_at_ms); record_json holds the full PolicyProposal
 * (proposedSnapshot, beforeRef/afterRef, exceptionReason,
 * correlationId, reviewed/promoted times) — the lossless
 * record alongside the queryable set. The sentinel row's
 * record_json is the canonical snapshot JSON (the
 * PAP-active snapshot), its proposer is null, and its
 * status is "active" — it is never a proposal and the route
 * listing skips its key (`iaaa-policy-proposal:active`),
 * exactly as the DO listing did. The DO record/active keys
 * (`iaaa-policy-proposal:<id>`,
 * `iaaa-policy-proposal:active`) are the row ids. Zero data
 * migration: the table starts empty; pre-slice proposals are
 * re-created through the policy-proposals UX. A promotion
 * never silently flips live enforcement: the PAP-active
 * snapshot is what the PAP routes evaluate, and live
 * adoption still goes through the IAAA_PDP_POLICY_SNAPSHOT_JSON
 * operator switch.
 */
export const iaaaPolicyProposals = sqliteTable(
  "iaaa_policy_proposals",
  {
    id: text("id").primaryKey(),
    status: text("status").notNull(),
    proposer: text("proposer"),
    createdAtMs: integer("created_at_ms").notNull(),
    recordJson: text("record_json").notNull(),
  },
  (table) => [index("iaaa_policy_proposals_status_idx").on(table.status)],
);

/**
 * Issue #7143 (#6803 Proposals family) — per-user
 * permission denials on D1. Grain: one row per denial (id
 * is the denialId). The typed columns are the queryable
 * projection (Phase 0 §3.6: internal_user_id indexed — the
 * per-user read — tenant_id indexed, permission, denied_by,
 * denied_at_ms); record_json holds the full PermissionDenial
 * — the lossless record alongside the queryable set. The DO
 * record/user-index keys (`iaaa-permission-deny:<id>`,
 * `iaaa-permission-deny:user:<uid>`) are derived from these
 * rows (no index-repair pass — derivation cannot drift). No
 * expiry: a denial must not silently vanish; clearing is
 * explicit. Zero data migration: the table starts empty;
 * pre-slice denials are re-created through the denial UX.
 */
export const iaaaPermissionDenials = sqliteTable(
  "iaaa_permission_denials",
  {
    id: text("id").primaryKey(),
    internalUserId: text("internal_user_id").notNull(),
    tenantId: text("tenant_id").notNull(),
    permission: text("permission").notNull(),
    deniedBy: text("denied_by").notNull(),
    deniedAtMs: integer("denied_at_ms").notNull(),
    recordJson: text("record_json").notNull(),
  },
  (table) => [
    index("iaaa_permission_denials_internal_user_id_idx").on(table.internalUserId),
    index("iaaa_permission_denials_tenant_id_idx").on(table.tenantId),
  ],
);

/**
 * Issue #7173 (#6803 Quotas family) — the consolidated
 * per-user quota counter on D1. Grain: one row per
 * (internal_user_id, window). The window is the full
 * window identity `<tenantId>:<windowKind>:<windowKey>`
 * (e.g. `primary:daily:D:2026-12-04`), so the composite
 * PK preserves the #2842 (tenant, user, window) partition
 * while the key itself is the Phase 0 shape
 * (`internal_user_id` + `window`). `used` is the charged
 * runs in the window, `limit` the tier limit in force for
 * it; `window_start_ms` / `window_end_ms` are the window
 * bounds (UTC, end exclusive). The row is a DERIVED
 * projection of the charges ledger
 * (`user_request_quota_charges`, migration 0097): the
 * consolidated adapter refreshes it from the ledger count
 * after each charge, so it cannot drift from the ledger
 * (the #6238 lesson — a derived counter, not a second
 * counter). The ledger stays authoritative for the gate;
 * this table is the consolidated per-user usage-against-
 * limits read model (the IAAA Admin quota view). Zero
 * data migration: the table starts empty; windows restart
 * from the D1 ledger at cutover.
 */
export const iaaaUserQuotas = sqliteTable(
  "iaaa_user_quotas",
  {
    internalUserId: text("internal_user_id").notNull(),
    window: text("window").notNull(),
    used: integer("used").notNull(),
    limit: integer("limit").notNull(),
    windowStartMs: integer("window_start_ms").notNull(),
    windowEndMs: integer("window_end_ms").notNull(),
  },
  (t) => [primaryKey({ columns: [t.internalUserId, t.window] })],
);

/**
 * Issue #7195 (#6803 DO-exit slice) — the atomic claim store
 * on D1 (migration 0113). Grain: one row per (bucket, key).
 * The claim is a single-flight lock, not token storage: `value`
 * is the holder's marker, `expiresAtMs` the claim deadline
 * (UTC ms). An expired claim is treated as no claim. The
 * PRIMARY KEY makes a single INSERT ... ON CONFLICT DO NOTHING
 * atomic, and the D1 ClaimPort's single batch() serializes
 * the read-modify-write. Column names match
 * migration 0113 exactly; the test pins the two together.
 */
export const iaaaClaims = sqliteTable(
  "iaaa_claims",
  {
    bucket: text("bucket").notNull(),
    key: text("key").notNull(),
    value: text("value").notNull(),
    expiresAtMs: integer("expires_at_ms").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.bucket, t.key] }),
    index("iaaa_claims_expires_at_ms_idx").on(t.expiresAtMs),
  ],
);

/**
 * Issue #7195 (#6803 DO-exit slice) — the user email
 * destination store on D1 (migration 0113). Grain: one row per
 * user login. The columns carry the record the KvLike store
 * produces (email, updated_at_ms, updated_by) so the table is
 * queryable without parsing JSON. Column names match
 * migration 0113 exactly; the test pins the two together.
 */
export const iaaaUserEmailDestinations = sqliteTable("iaaa_user_email_destinations", {
  userLogin: text("user_login").notNull().primaryKey(),
  email: text("email").notNull(),
  updatedAtMs: integer("updated_at_ms").notNull(),
  updatedBy: text("updated_by").notNull(),
});

/**
 * Issue #7380 (#7379, #6803) — the mail-suppression flag on D1
 * (migration 0116). Grain: one row per internal user id. The
 * columns carry the record the KvLike store produces
 * (suppressed_at_ms, reason) so the table is queryable without
 * parsing JSON. Column names match migration 0116 exactly; the
 * test pins the two together.
 */
export const iaaaMailSuppressions = sqliteTable("iaaa_mail_suppressions", {
  internalUserId: text("internal_user_id").notNull().primaryKey(),
  suppressedAtMs: integer("suppressed_at_ms").notNull(),
  reason: text("reason").notNull(),
});

/**
 * Issue #7381 (#7379, #6803) — the privacy preferences on D1
 * (migration 0117). Grain: one row per internal user id. The
 * columns carry the record the prefs store produces
 * (sale_sharing_opt_out, admt_opt_out) so the table is
 * queryable without parsing JSON. Column names match migration
 * 0117 exactly; the test pins the two together.
 */
export const iaaaPrivacyPreferences = sqliteTable("iaaa_privacy_preferences", {
  internalUserId: text("internal_user_id").notNull().primaryKey(),
  saleSharingOptOut: integer("sale_sharing_opt_out").notNull(),
  admtOptOut: integer("admt_opt_out").notNull(),
});

/**
 * Issue #7385 (#7383 absorbed, #6803) — the social brief store
 * on D1. Grain: one row per brief date (YYYY-MM-DD). Replaces
 * the SessionQuota DO `social` namespace key
 * `social-brief:<date>`; zero data migration, briefs are
 * re-provisioned through the brief route / NLQ port.
 */
export const socialBriefs = sqliteTable("social_briefs", {
  date: text("date").notNull().primaryKey(),
  text: text("text").notNull(),
  updatedAtMs: integer("updated_at_ms").notNull(),
});

/**
 * Issue #7385 (#7383 absorbed, #6803) — the social draft ledger
 * on D1. Grain: one row per (date, channel). `draft_json`
 * carries the full SocialDraft record (the iaaa_sessions
 * session_json precedent); `status` is lifted out so the
 * posted-guard state is queryable without parsing JSON.
 * Replaces DO key `social-draft:<date>:<channel>`.
 */
export const socialDrafts = sqliteTable(
  "social_drafts",
  {
    date: text("date").notNull(),
    channel: text("channel").notNull(),
    status: text("status").notNull(),
    draftJson: text("draft_json").notNull(),
    updatedAtMs: integer("updated_at_ms").notNull(),
  },
  (t) => [primaryKey({ columns: [t.date, t.channel] })],
);

/**
 * Issue #7385 (#7383 absorbed, #6803) — pending social
 * approvals on D1. Grain: one row per (date, channel).
 * Replaces DO key `social-pending:<date>:<channel>`.
 */
export const socialPendingApprovals = sqliteTable(
  "social_pending_approvals",
  {
    date: text("date").notNull(),
    channel: text("channel").notNull(),
    draftId: text("draft_id").notNull(),
    requestedAtMs: integer("requested_at_ms").notNull(),
    deliveredDraftId: text("delivered_draft_id"),
  },
  (t) => [primaryKey({ columns: [t.date, t.channel] })],
);

/**
 * Issue #7385 (#7383 absorbed, #6803) — the social pipeline-run
 * ledger on D1. Grain: one row per run key
 * (`<pipelineId>:<date>`). `record_json` carries the full
 * PipelineRunRecord; pipeline_id/date/status are lifted out
 * for queryability. Replaces DO key
 * `social-pipeline-run:<runKey>`.
 */
export const socialPipelineRuns = sqliteTable("social_pipeline_runs", {
  runKey: text("run_key").notNull().primaryKey(),
  pipelineId: text("pipeline_id").notNull(),
  date: text("date").notNull(),
  status: text("status").notNull(),
  recordJson: text("record_json").notNull(),
  updatedAtMs: integer("updated_at_ms").notNull(),
});

/**
 * Issue #7385 (#7383 absorbed, #6803) — Slack principal links
 * on D1. Grain: one row per (team_id, user_id). Replaces the
 * SessionQuota DO `slack_principal_links` bucket key
 * `link:<teamId>:<userId>`; zero data migration, users re-link
 * through the DM link-code flow. Link codes and the single-use
 * code claim ride `iaaa_claims` (bucket slack_principal_links).
 */
export const iaaaSlackPrincipalLinks = sqliteTable(
  "iaaa_slack_principal_links",
  {
    teamId: text("team_id").notNull(),
    userId: text("user_id").notNull(),
    login: text("login").notNull(),
    tier: text("tier").notNull(),
    linkedAt: text("linked_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.teamId, t.userId] })],
);

/**
 * Issue #7385 (#7384 absorbed, #6803) — the last data-lifecycle
 * recreate report per scope. Grain: one row per
 * (scope, tenant_id); platform scope uses tenant_id
 * "platform". Replaces the SessionQuota DO key
 * `data-lifecycle:recreate:last:<scope>:<tenantId>`; zero data
 * migration, the report is rewritten by the next recreate.
 * This is an operator report, not replay-guard state, so it
 * deliberately does not ride iaaa_claims (clean-state excludes
 * claim buckets to preserve replay protection).
 */
export const dataLifecycleRecreateReports = sqliteTable(
  "data_lifecycle_recreate_reports",
  {
    scope: text("scope").notNull(),
    tenantId: text("tenant_id").notNull(),
    reportJson: text("report_json").notNull(),
    updatedAtMs: integer("updated_at_ms").notNull(),
  },
  (t) => [primaryKey({ columns: [t.scope, t.tenantId] })],
);

/**
 * Issue #1688: agent_reports projection table. Grain: one row
 * per (tenant, report, version). Canonical rows are written
 * only by the projection path; deletion happens only via
 * deleteCanonicalReport. Column names match migration 0004
 * exactly; the test pins the two together.
 */
/**
 * S1 referential spine (#6115, migration 0109) — the identity masters.
 * These are the parents the §1b FKs point at. `platforms` holds the one
 * row per deployment platform (seeded from the PLATFORM_ID env);
 * `tenants` the real + personal tenants (`kind` CHECK lives in the DDL —
 * Drizzle does not model CHECKs); `users` is login-keyed, PRIMARY KEY
 * (tenant_id, user_login), with internal_user_id the IdP-stable id (the
 * table-level UNIQUE (tenant_id, internal_user_id) lives in the DDL
 * only, like the rules table's UNIQUE). The chain/report identity
 * masters hold one row per chain/report ever; version rows FK to them.
 * `product_versions` is the Q-b union master (price catalogue +
 * runs-pack versions + subscription plans as rows; plans stay the live
 * plan master in agent_subscription_plans). Every table carries an ISO
 * 8601 UTC TEXT (`created_at`), per Q3 — not epoch-ms.
 */
export const platforms = sqliteTable("platforms", {
  id: text("id").primaryKey(),
  displayName: text("display_name"),
  createdAt: text("created_at").notNull(),
});

export const tenants = sqliteTable("tenants", {
  id: text("id").primaryKey(),
  kind: text("kind").notNull(),
  displayName: text("display_name"),
  createdAt: text("created_at").notNull(),
});

export const users = sqliteTable(
  "users",
  {
    tenantId: text("tenant_id").notNull(),
    userLogin: text("user_login").notNull(),
    internalUserId: text("internal_user_id").notNull(),
    displayName: text("display_name"),
    email: text("email"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    primaryKey({
      columns: [table.tenantId, table.userLogin],
    }),
  ],
);

export const agentChainIdentities = sqliteTable(
  "agent_chain_identities",
  {
    tenantId: text("tenant_id").notNull(),
    chainId: text("chain_id").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    primaryKey({
      columns: [table.tenantId, table.chainId],
    }),
  ],
);

export const agentReportIdentities = sqliteTable(
  "agent_report_identities",
  {
    tenantId: text("tenant_id").notNull(),
    reportId: text("report_id").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    primaryKey({
      columns: [table.tenantId, table.reportId],
    }),
  ],
);

export const productVersions = sqliteTable("product_versions", {
  id: text("id").primaryKey(),
  productId: text("product_id").notNull(),
  family: text("family").notNull(),
  segment: text("segment").notNull(),
  version: text("version"),
  runs: integer("runs"),
  priceUSD: real("price_usd"),
  effectiveFrom: text("effective_from"),
  effectiveTo: text("effective_to"),
  approvalStatus: text("approval_status"),
  active: integer("active"),
  createdAt: text("created_at").notNull(),
});

export const agentReports = sqliteTable(
  "agent_reports",
  {
    tenantId: text("tenant_id").notNull(),
    workspaceId: text("workspace_id").notNull(),
    reportId: text("report_id").notNull(),
    runId: text("run_id").notNull(),
    generationId: text("generation_id"),
    title: text("title").notNull(),
    source: text("source").notNull(),
    summary: text("summary").notNull(),
    body: text("body").notNull(),
    createdAtMs: integer("created_at_ms").notNull(),
    updatedAtMs: integer("updated_at_ms").notNull(),
    version: integer("version").notNull(),
    provenanceWriter: text("provenance_writer").notNull(),
    provenanceSourceDo: text("provenance_source_do").notNull(),
    provenanceSourceVersion: text("provenance_source_version").notNull(),
    /**
     * Issue #4116 — the D1 job run record this projected report is
     * the twin of (the #3946 twin-rows link, resolved at projection
     * time by generation_id + run window, only when unambiguous).
     * Null when no job record links to this report — the twin
     * survives as its own row, never merged by guesswork.
     */
    linkedJobRunId: text("linked_job_run_id"),
    /**
     * Issue #4116 — the projected report's owning login (the
     * DO row's user_login). The D1-only reads filter by it
     * exactly like the DO read filters by userLogin, so the
     * cutover preserves owner scoping. Null for rows projected
     * before this column landed (the seed backfills it).
     */
    userLogin: text("user_login"),
    /**
     * Issue #4116 (migration 0060) — the R2 pointer for
     * pointer rows (the DO row's body_r2_key). Null when the
     * body is inline. The D1-only read resolves it from R2,
     * read-only, so a projected pointer row stays readable
     * from D1 alone.
     */
    bodyR2Key: text("body_r2_key"),
  },
  (table) => [
    primaryKey({
      columns: [table.tenantId, table.reportId, table.version],
    }),
    foreignKey({
      name: "fk_agent_reports_user",
      columns: [table.tenantId, table.userLogin],
      foreignColumns: [users.tenantId, users.userLogin],
    })
      .onDelete("no action")
      .onUpdate("no action"),
    foreignKey({
      name: "fk_agent_reports_report",
      columns: [table.tenantId, table.reportId],
      foreignColumns: [agentReportIdentities.tenantId, agentReportIdentities.reportId],
    })
      .onDelete("no action")
      .onUpdate("no action"),

    index("agent_reports_tenant_report_idx").on(
      table.tenantId,
      table.reportId,
      desc(table.version),
    ),
    index("agent_reports_tenant_user_idx").on(
      table.tenantId,
      table.userLogin,
      desc(table.createdAtMs),
    ),
  ],
);

/**
 * Issue #1740: agent_market_nodes projection table. Grain: one
 * row per (tenant, node type, node key). Column names match
 * migration 0005 exactly; the test pins the two together.
 */
export const agentMarketNodes = sqliteTable(
  "agent_market_nodes",
  {
    tenantId: text("tenant_id").notNull(),
    nodeType: text("node_type").notNull(),
    nodeKey: text("node_key").notNull(),
    label: text("label").notNull(),
    createdAtMs: integer("created_at_ms").notNull(),
    updatedAtMs: integer("updated_at_ms").notNull(),
  },
  (table) => [
    primaryKey({
      columns: [table.tenantId, table.nodeType, table.nodeKey],
    }),

    index("agent_market_nodes_tenant_type_idx").on(table.tenantId, table.nodeType, table.nodeKey),
  ],
);

/**
 * Issue #1740: agent_market_edges projection table. Grain: one
 * row per (tenant, from, relation, to). Column names match
 * migration 0005 exactly; the test pins the two together.
 */
export const agentMarketEdges = sqliteTable(
  "agent_market_edges",
  {
    tenantId: text("tenant_id").notNull(),
    fromType: text("from_type").notNull(),
    fromKey: text("from_key").notNull(),
    relation: text("relation").notNull(),
    toType: text("to_type").notNull(),
    toKey: text("to_key").notNull(),
    weight: real("weight").notNull(),
    provenance: text("provenance").notNull(),
    createdAtMs: integer("created_at_ms").notNull(),
    updatedAtMs: integer("updated_at_ms").notNull(),
  },
  (table) => [
    primaryKey({
      columns: [
        table.tenantId,
        table.fromType,
        table.fromKey,
        table.relation,
        table.toType,
        table.toKey,
      ],
    }),

    index("agent_market_edges_tenant_from_idx").on(
      table.tenantId,
      table.fromType,
      table.fromKey,
      table.relation,
    ),
  ],
);

/**
 * Issue #1742: agent_thesis_realizations projection table.
 * Grain: one row per (tenant, outcome). Booleans are INTEGER
 * 0/1 (portable subset); the adapter converts at the boundary.
 * Column names match migration 0006 exactly; the test pins the
 * two together.
 */
export const agentThesisRealizations = sqliteTable(
  "agent_thesis_realizations",
  {
    tenantId: text("tenant_id").notNull(),
    outcomeId: text("outcome_id").notNull(),
    thesis: text("thesis").notNull(),
    agentKey: text("agent_key").notNull(),
    structure: text("structure").notNull(),
    regime: text("regime").notNull(),
    symbol: text("symbol").notNull(),
    runId: text("run_id").notNull(),
    reportId: text("report_id"),
    chainId: text("chain_id"),
    predictedDirection: text("predicted_direction").notNull(),
    realizedDirection: text("realized_direction").notNull(),
    directionCorrect: integer("direction_correct").notNull(),
    falsified: integer("falsified").notNull(),
    invalidated: integer("invalidated").notNull(),
    pnlEstimatePerUnit: real("pnl_estimate_per_unit"),
    rMultiple: real("r_multiple"),
    evaluatedAtMs: integer("evaluated_at_ms").notNull(),
    createdAtMs: integer("created_at_ms").notNull(),
  },
  (table) => [
    primaryKey({
      columns: [table.tenantId, table.outcomeId],
    }),
    foreignKey({
      name: "fk_agent_thesis_realizations_chain",
      columns: [table.tenantId, table.chainId],
      foreignColumns: [agentChainIdentities.tenantId, agentChainIdentities.chainId],
    })
      .onDelete("no action")
      .onUpdate("no action"),
    foreignKey({
      name: "fk_agent_thesis_realizations_report",
      columns: [table.tenantId, table.reportId],
      foreignColumns: [agentReportIdentities.tenantId, agentReportIdentities.reportId],
    })
      .onDelete("no action")
      .onUpdate("no action"),

    index("agent_thesis_realizations_tenant_evaluated_idx").on(
      table.tenantId,
      desc(table.evaluatedAtMs),
    ),
    index("agent_thesis_realizations_tenant_thesis_idx").on(table.tenantId, table.thesis),
    index("agent_thesis_realizations_tenant_id_chain_id_fk_idx").on(table.tenantId, table.chainId),
    index("agent_thesis_realizations_tenant_id_report_id_fk_idx").on(
      table.tenantId,
      table.reportId,
    ),
  ],
);

/**
 * Issue #1742: agent_calibration_decisions table. Grain: one
 * row per decision id, updated in place through the governed
 * lifecycle (proposed → approved/rejected → applied →
 * superseded/expired). The row IS the audit trail: frozen
 * snapshot JSON + proposer/decider/applier actors + prior
 * note. Column names match migration 0006 exactly; the test
 * pins the two together.
 */
export const agentCalibrationDecisions = sqliteTable(
  "agent_calibration_decisions",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    actorKey: text("actor_key").notNull(),
    promptKey: text("prompt_key").notNull(),
    dimension: text("dimension").notNull(),
    sliceKey: text("slice_key").notNull(),
    snapshotJson: text("snapshot_json").notNull(),
    calibrationNote: text("calibration_note").notNull(),
    proposedBy: text("proposed_by").notNull(),
    proposedAtMs: integer("proposed_at_ms").notNull(),
    status: text("status").notNull(),
    decidedBy: text("decided_by"),
    decidedAtMs: integer("decided_at_ms"),
    appliedBy: text("applied_by"),
    appliedAtMs: integer("applied_at_ms"),
    priorNote: text("prior_note"),
    supersededBy: text("superseded_by"),
    expiredBy: text("expired_by"),
    expiredAtMs: integer("expired_at_ms"),
    createdAtMs: integer("created_at_ms").notNull(),
    updatedAtMs: integer("updated_at_ms").notNull(),
  },
  (table) => [
    index("agent_calibration_decisions_tenant_actor_prompt_idx").on(
      table.tenantId,
      table.actorKey,
      table.promptKey,
      table.status,
    ),
  ],
);

/**
 * S4 (#6118) — the calibration falsifying-outcome join table:
 * one row per falsifying outcome of a calibration decision.
 * Replaces `agent_calibration_decisions.falsifying_outcome_ids_json`
 * (JSON array, dropped — owner-ruled DROP, no backfill; the join
 * table starts empty). The `tenant_id` column is carried solely.references(() => tenants.id),
 * to complete the composite FK to `agent_thesis_realizations`
 * (whose PK is `(tenant_id, outcome_id)`); `outcome_id` is the.references(() => tenants.id),
 * projection's encoded `${runId}:${symbol}:${structure}` key,
 * referenced as-is (atomizing it is a future slice, not S4).
 */
export const agentCalibrationFalsifyingOutcomes = sqliteTable(
  "agent_calibration_falsifying_outcomes",
  {
    decisionId: text("decision_id")
      .notNull()
      .references(() => agentCalibrationDecisions.id),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    outcomeId: text("outcome_id").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.decisionId, table.outcomeId] }),
    foreignKey({
      name: "fk_agent_calibration_falsifying_outcomes_realization",
      columns: [table.tenantId, table.outcomeId],
      foreignColumns: [agentThesisRealizations.tenantId, agentThesisRealizations.outcomeId],
    }),
    index("idx_agent_calibration_falsifying_outcomes_outcome").on(table.tenantId, table.outcomeId),
  ],
);

/**
 * Minimal commercial account store (#2015/#2020) on D1. One row per
 * user (id = userId), operator-managed in v1. This schema MAPS
 * tables; it does not create them — DDL authority lives in
 * migration 0007 (src/data/migrationRunner.ts), and a test pins
 * that this mapping and that DDL agree on columns.
 */
export const agentCommercialAccounts = sqliteTable("agent_commercial_accounts", {
  id: text("id").primaryKey(),
  tenantId: text("tenant_id")
    .notNull()
    .references(() => tenants.id),
  tier: text("tier").notNull(),
  tierSource: text("tier_source"),
  creditsUSD: real("credits_usd").notNull(),
  includedRuns: integer("included_runs").notNull(),
  /** Issue #3245: unlimited-free grant (migration 0040). NULL = no grant. */
  unlimitedFreeGrantedBy: text("unlimited_free_granted_by"),
  unlimitedFreeReason: text("unlimited_free_reason"),
  unlimitedFreeExpiresAtMs: integer("unlimited_free_expires_at_ms"),
  /** Issue #3289: the customer's market/customer segment (migration 0058). Default "default"; a missing/null segment reads as "default". */
  segment: text("segment").notNull().default("default"),
  updatedAtMs: integer("updated_at_ms").notNull(),
});

/** Per-tenant system settings (#2022): the ads flag. Absent = ads enabled. */
export const agentTenantSettings = sqliteTable("agent_tenant_settings", {
  tenantId: text("tenant_id")
    .primaryKey()
    .references(() => tenants.id),
  adsEnabled: integer("ads_enabled").notNull(),
  updatedAtMs: integer("updated_at_ms").notNull(),
  /** Issue #2481: per-tenant auto-refresh switch. Absent row = OFF. */
  autoRefreshEnabled: integer("auto_refresh_enabled").notNull().default(0),
  /** Issue #2481: auto-refresh cadence in seconds. Absent row = 15. */
  autoRefreshIntervalS: integer("auto_refresh_interval_s").notNull().default(15),
  /** Per-tenant data-provider selection. Absent row = alpaca (adapter default, DEFAULT_TENANT_PROVIDERS, #3990). The column DEFAULT below is a pre-#3990 leftover — reads never see it (the adapter applies the alpaca default); changing it needs a migration slice, not this comment fix. */
  dataProviderId: text("data_provider_id").notNull().default("etrade"),
  /** Per-tenant broker selection. Absent row = alpaca (adapter default, DEFAULT_TENANT_PROVIDERS, #3812/#3937). The column DEFAULT below is a pre-#3937 leftover — see the data-provider note above. */
  brokerId: text("broker_id").notNull().default("etrade"),
  /**
   * Issue #5423 (#3515 S4): per-step timeout for the MAS turn
   * loop, in milliseconds. Nullable: absent row / null =
   * UNCONFIGURED — turns for the tenant refuse (named refusal)
   * instead of running unbounded. No code default lives here
   * (the adapter applies none); migration 0078.
   */
  turnStepTimeoutMs: integer("turn_step_timeout_ms"),
  /**
   * Issue #5425 (#3515 S5): the #3515 SLO thresholds for this
   * tenant. Nullable: absent row / null = UNCONFIGURED — the
   * SLO reports "unconfigured" and claims no compliance instead
   * of evaluating against an invented number. No code default
   * lives here (the adapter applies none); migration 0079.
   */
  sloUptimeTargetRatio: real("slo_uptime_target_ratio"),
  /** Issue #5425 (#3515 S5): P95 API latency max, in milliseconds. Nullable, migration 0079. */
  sloP95LatencyMaxMs: integer("slo_p95_latency_max_ms"),
});

/**
 * Issue #3169 — per-tenant delivery-channel enablement flags.
 * One row per tenant, one flag per channel. Absent row = every
 * channel enabled (the port's DEFAULT_TENANT_CHANNELS). Flags
 * ONLY: this table never holds a webhook URL, token, or
 * secret — those stay in worker bindings.
 */
export const agentTenantChannels = sqliteTable("agent_tenant_channels", {
  tenantId: text("tenant_id")
    .primaryKey()
    .references(() => tenants.id),
  emailEnabled: integer("email_enabled").notNull().default(1),
  slackEnabled: integer("slack_enabled").notNull().default(1),
  webhookEnabled: integer("webhook_enabled").notNull().default(1),
  copilotEnabled: integer("copilot_enabled").notNull().default(1),
  docsEnabled: integer("docs_enabled").notNull().default(1),
  updatedAtMs: integer("updated_at_ms").notNull(),
});

/**
 * Issue #3256 — server-side onboarding state: one row per verified
 * login. currentStep is 1..5 (1 account, 2 trial, 3 brokerage, 4
 * preferences, 5 summary); completedAtMs is set server-side when
 * the user finishes; trialPlanId/trialStartedAtMs record the trial
 * started from the flow, if any. tenantId is stamped server-side
 * from the resolved platform identity — informational only, never
 * a scoping input. This schema MAPS the table; DDL authority lives
 * in migration 0042 (src/data/migrationRunner.ts).
 */
export const agentOnboardingState = sqliteTable("agent_onboarding_state", {
  userLogin: text("user_login").primaryKey(),
  tenantId: text("tenant_id").references(() => tenants.id),
  currentStep: integer("current_step").notNull().default(1),
  completedAtMs: integer("completed_at_ms"),
  trialPlanId: text("trial_plan_id"),
  trialStartedAtMs: integer("trial_started_at_ms"),
  updatedAtMs: integer("updated_at_ms").notNull(),
});

/**
 * Issue #3261 — user profile: display name + phone + contact
 * email, one row per verified login. A dedicated table, not
 * columns on the commercial accounts row, so billing upserts can
 * never clobber profile fields. Phone and email are UNVERIFIED
 * contact fields, never used for auth or recovery. Email is a
 * contact email only: it never changes the login (the login IS
 * the verified identity — src/services/platformIdentity.ts
 * carries no email). Email was added by migration 0068
 * (owner-directed 2026-11-16, CISO-review deferral lifted by
 * explicit owner direction; no CISO review happened). Migration
 * 0088 (#5160) rebuilt the table to the (internal_user_id,
 * tenant_id) key and added the IDP attribute columns: the old.references(() => tenants.id),
 * login key could not hold one row per tenant for the same user.
 * This schema MAPS the table; DDL authority lives in migrations
 * 0050 + 0068 + 0088 (src/data/migrationRunner.ts).
 */
export const agentUserProfiles = sqliteTable(
  "agent_user_profiles",
  {
    userLogin: text("user_login").notNull(),
    displayName: text("display_name"),
    phone: text("phone"),
    email: text("email"),
    updatedAtMs: integer("updated_at_ms").notNull(),
    internalUserId: text("internal_user_id"),
    tenantId: text("tenant_id").references(() => tenants.id),
    idpIssuer: text("idp_issuer"),
    idpAttributes: text("idp_attributes_json"),
    provenance: text("provenance_json"),
    idpUpdatedAtMs: integer("idp_updated_at_ms"),
  },
  (t) => [
    primaryKey({ columns: [t.internalUserId, t.tenantId] }),
    uniqueIndex("agent_user_profiles_login_tenant_idx").on(t.userLogin, t.tenantId),
  ],
);

/**
 * Identity attribute lookup index (#5160, migration 0088). One
 * row per (tenant, attribute, normalized value, identity): the
 * exact-match lookup reads this table, never a scan. The
 * identity is part of the key so two identities in one tenant
 * can claim the same value — the lookup then returns BOTH and
 * the caller fails closed ambiguous. This schema MAPS the table;
 * DDL authority lives in migration 0088
 * (src/data/migrationRunner.ts).
 */
export const agentIdentityAttributeIndex = sqliteTable(
  "agent_identity_attribute_index",
  {
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    attributeName: text("attribute_name").notNull(),
    attributeValueNormalized: text("attribute_value_normalized").notNull(),
    internalUserId: text("internal_user_id").notNull(),
    source: text("source").notNull(),
    updatedAtMs: integer("updated_at_ms").notNull(),
  },
  (t) => [
    primaryKey({
      columns: [t.tenantId, t.attributeName, t.attributeValueNormalized, t.internalUserId],
    }),
  ],
);

/**
 * Profile idempotency keys (#3261, standards §7.2 Idempotent
 * Receiver). One row per save attempt, keyed globally by the
 * client-supplied key: a replayed key is a duplicate, for any
 * login. This schema MAPS the table; DDL authority lives in
 * migration 0050 (src/data/migrationRunner.ts). Keys carry
 * createdAtMs but have no expiry/cleanup in this slice — a
 * cleanup window is a follow-up on #3261.
 */
export const agentProfileIdempotencyKeys = sqliteTable("agent_profile_idempotency_keys", {
  idempotencyKey: text("idempotency_key").primaryKey(),
  userLogin: text("user_login").notNull(),
  createdAtMs: integer("created_at_ms").notNull(),
});

/**
 * Free-run allowance per family (#3305, sub-issue of #3241). One
 * row per screener family with the current allowance (runs per
 * UTC calendar month), operator data seeded at 10. This schema
 * MAPS the table; DDL authority lives in migration 0043
 * (src/data/migrationRunner.ts).
 */
export const agentFreeRunAllowances = sqliteTable("agent_free_run_allowances", {
  family: text("family").primaryKey(),
  runs: integer("runs").notNull(),
  updatedAtMs: integer("updated_at_ms").notNull(),
});

/**
 * Free runs consumed per account, product, and month (#3305).
 * One row per (login, family, UTC calendar month "YYYY-MM");
 * a missing row reads as 0 consumed. This schema MAPS the
 * table; DDL authority lives in migration 0043
 * (src/data/migrationRunner.ts).
 */
export const agentFreeRunCounts = sqliteTable(
  "agent_free_run_counts",
  {
    userLogin: text("user_login").notNull(),
    family: text("family").notNull(),
    month: text("month").notNull(),
    used: integer("used").notNull().default(0),
    updatedAtMs: integer("updated_at_ms").notNull(),
  },
  (t) => [primaryKey({ columns: [t.userLogin, t.family, t.month] })],
);

/**
 * Approved-free per-service quota caps (#3263). One row per family
 * with the current cap (runs per period); operator data seeded at 10
 * by migration 0055. This schema MAPS the table; DDL authority lives
 * in migration 0054 (src/data/migrationRunner.ts).
 */
export const agentApprovedFreeQuotas = sqliteTable("agent_approved_free_quotas", {
  family: text("family").primaryKey(),
  capRuns: integer("cap_runs").notNull(),
  updatedAtMs: integer("updated_at_ms").notNull(),
  updatedBy: text("updated_by"),
});

/**
 * Approved-free quota runs consumed (#3263). One row per (tenant,
 * login, family, period); a missing row reads as 0 consumed. The
 * tenant_id is part of the key (#1069 §10): usage in Tenant A never
 * leaks to Tenant B. This schema MAPS the table; DDL authority lives
 * in migration 0054 (src/data/migrationRunner.ts).
 */
export const agentApprovedFreeQuotaCounts = sqliteTable(
  "agent_approved_free_quota_counts",
  {
    tenantId: text("tenant_id").notNull(),
    userLogin: text("user_login").notNull(),
    family: text("family").notNull(),
    period: text("period").notNull(),
    used: integer("used").notNull().default(0),
    updatedAtMs: integer("updated_at_ms").notNull(),
  },
  (t) => [primaryKey({ columns: [t.tenantId, t.userLogin, t.family, t.period] })],
);

/**
 * Approved-free quota settings (#3263). One row (id 'default') with
 * the window kind ('month' | 'week') and the at-limit action
 * ('upgrade_or_buy_credits' | 'stop'); operator data seeded by
 * migration 0055 (month + upgrade_or_buy_credits, i.e. #3241
 * decision 4). This schema MAPS the table; DDL authority lives in
 * migration 0054 (src/data/migrationRunner.ts).
 */
export const agentApprovedFreeQuotaSettings = sqliteTable("agent_approved_free_quota_settings", {
  id: text("id").primaryKey(),
  windowKind: text("window_kind").notNull(),
  atLimitAction: text("at_limit_action").notNull(),
  updatedAtMs: integer("updated_at_ms").notNull(),
  updatedBy: text("updated_by"),
});

/**
 * Redeemable failure-credit claims (#2019). One row per failed paid
 * run, written by the payment adapter alongside the DO ledger
 * credit row (the ledger row is the financial audit record; this
 * row is the redeemable claim and carries family natively, so
 * redemption never needs an audit-payload family join).
 */
export const agentCreditClaims = sqliteTable(
  "agent_credit_claims",
  {
    creditRunId: text("credit_run_id").primaryKey(),
    userId: text("user_id").notNull(),
    family: text("family").notNull(),
    amountUSD: real("amount_usd").notNull(),
    /** Issue #3289: the product/version/price of the charge this claim reverses (migration 0058). NULL on legacy claims. */
    productId: text("product_id").references(() => agentProducts.id),
    versionId: text("version_id").references(() => productVersions.id),
    priceUSD: real("price_usd"),
    createdAtMs: integer("created_at_ms").notNull(),
  },
  (table) => [
    index("agent_credit_claims_user_family_created_idx").on(
      table.userId,
      table.family,
      table.createdAtMs,
    ),
    index("agent_credit_claims_product_id_fk_idx").on(table.productId),
    index("agent_credit_claims_version_id_fk_idx").on(table.versionId),
  ],
);

/**
 * Paid-submission ownership (#2137 follow-ups). One row per
 * submitted paid run, keyed by the workflowId the submit route
 * returns, so submission-status can enforce owner-only reads.
 * This schema MAPS tables; it does not create them — DDL
 * authority lives in migration 0010
 * (src/data/migrationRunner.ts).
 */
export const agentPaidSubmissions = sqliteTable("agent_paid_submissions", {
  workflowId: text("workflow_id").primaryKey(),
  userId: text("user_id").notNull(),
  runRequestId: text("run_request_id").notNull(),
  createdAtMs: integer("created_at_ms").notNull(),
});

/** One-time redemption of a credit claim: the PK makes a second redemption impossible. */
export const agentCreditRedemptions = sqliteTable("agent_credit_redemptions", {
  creditRunId: text("credit_run_id")
    .primaryKey()
    .references(() => agentCreditClaims.creditRunId),
  redeemedByRunId: text("redeemed_by_run_id").notNull(),
  redeemedAtMs: integer("redeemed_at_ms").notNull(),
});

/**
 * Subscription object (#2020/#2127) on D1. One row per purchase:
 * a paid-through period, not a provider-managed recurring
 * billing object (cfpay is one-time-only; renewal is repurchase).
 * The UNIQUE index on provider_payment_ref is the replay guard:
 * one verified checkout activates at most one subscription.
 * This schema MAPS tables; it does not create them — DDL
 * authority lives in migration 0008
 * (src/data/migrationRunner.ts).
 */
/**
 * Refund records + externalized refund policy (#2204, sub-issue
 * of #2012, implementation of #2147). This schema MAPS tables;
 * it does not create them — DDL authority lives in migration
 * 0017 (src/data/migrationRunner.ts), and a test pins that this
 * mapping and that DDL agree on columns. The policy table holds
 * exactly one row (id "default"); the refunds table holds one row
 * per refund request through its lifecycle.
 */
export const agentRefundPolicy = sqliteTable("agent_refund_policy", {
  id: text("id").primaryKey(),
  windowDays: integer("window_days").notNull(),
  approver: text("approver").notNull(),
  allowPartial: integer("allow_partial").notNull(),
  subscriptionFullEffect: text("subscription_full_effect").notNull(),
  subscriptionPartialEffect: text("subscription_partial_effect").notNull(),
  payPerRunEffect: text("pay_per_run_effect").notNull(),
  creditEffect: text("credit_effect").notNull(),
  approvedKinds: text("approved_kinds").notNull().default("[]"),
  approvedBy: text("approved_by"),
  approvedAtMs: integer("approved_at_ms"),
  updatedAtMs: integer("updated_at_ms").notNull(),
});

export const agentRefunds = sqliteTable(
  "agent_refunds",
  {
    id: text("id").primaryKey(),
    kind: text("kind").notNull(),
    rail: text("rail").notNull(),
    tenantId: text("tenant_id").notNull(),
    userId: text("user_id").notNull(),
    originalPaymentRef: text("original_payment_ref").notNull(),
    subscriptionId: text("subscription_id").references(() => agentSubscriptions.id),
    paymentIntentId: text("payment_intent_id"),
    family: text("family"),
    originalAmountUSD: real("original_amount_usd").notNull(),
    amountUSD: real("amount_usd").notNull(),
    originalPaidAtMs: integer("original_paid_at_ms").notNull(),
    reason: text("reason").notNull(),
    status: text("status").notNull(),
    approverLogin: text("approver_login"),
    decisionNote: text("decision_note"),
    gatewayRefundId: text("gateway_refund_id"),
    executedAtMs: integer("executed_at_ms"),
    entitlementConsequence: text("entitlement_consequence"),
    createdAtMs: integer("created_at_ms").notNull(),
    updatedAtMs: integer("updated_at_ms").notNull(),
  },
  (table) => [
    foreignKey({
      name: "fk_agent_refunds_user",
      columns: [table.tenantId, table.userId],
      foreignColumns: [users.tenantId, users.userLogin],
    })
      .onDelete("no action")
      .onUpdate("no action"),

    index("agent_refunds_subscription_id_fk_idx").on(table.subscriptionId),
    index("agent_refunds_tenant_id_user_id_fk_idx").on(table.tenantId, table.userId),
  ],
);

export const agentSubscriptions = sqliteTable(
  "agent_subscriptions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    tenantId: text("tenant_id").notNull(),
    planId: text("plan_id")
      .notNull()
      .references(() => agentSubscriptionPlans.id),
    provider: text("provider").notNull(),
    providerPaymentRef: text("provider_payment_ref").notNull(),
    stripeSessionId: text("stripe_session_id"),
    stripePaymentIntentId: text("stripe_payment_intent_id"),
    providerSubscriptionId: text("provider_subscription_id"),
    providerStatus: text("provider_status"),
    status: text("status").notNull(),
    periodStartMs: integer("period_start_ms").notNull(),
    periodEndMs: integer("period_end_ms").notNull(),
    canceledAtMs: integer("canceled_at_ms"),
    createdAtMs: integer("created_at_ms").notNull(),
    updatedAtMs: integer("updated_at_ms").notNull(),
  },
  (table) => [
    foreignKey({
      name: "fk_agent_subscriptions_user",
      columns: [table.tenantId, table.userId],
      foreignColumns: [users.tenantId, users.userLogin],
    })
      .onDelete("no action")
      .onUpdate("no action"),

    uniqueIndex("agent_subscriptions_payment_ref_idx").on(table.providerPaymentRef),
    index("agent_subscriptions_user_created_idx").on(table.userId, table.createdAtMs),
    uniqueIndex("agent_subscriptions_provider_subscription_idx").on(table.providerSubscriptionId),
    index("agent_subscriptions_plan_id_fk_idx").on(table.planId),
    index("agent_subscriptions_tenant_id_user_id_fk_idx").on(table.tenantId, table.userId),
  ],
);

/**
 * Commercial product bundles (#2781, Monetization Phase 2.15)
 * on D1. Bundles are OPERATOR DATA, not code: operators create
 * them; no bundle, price, or combination is hardcoded anywhere.
 * Bundle members live in the `agent_bundle_members` join table
 * (one row per member product, ≥2, unique) — S4 (#6118) replaced
 * the `member_product_ids` JSON array. DDL authority is the
 * schema-first path: this file + generated migration SQL,
 * applied by `drizzle-kit migrate (drizzle.config.ts)`.
 */
export const agentProductBundles = sqliteTable("agent_product_bundles", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  priceUSD: real("price_usd").notNull(),
  periodDays: integer("period_days").notNull(),
  includedRunsPerMember: integer("included_runs_per_member").notNull(),
  approvalStatus: text("approval_status").notNull().default("proposed"),
  approvedBy: text("approved_by"),
  approvedAtMs: integer("approved_at_ms"),
  active: integer("active").notNull(),
  createdAtMs: integer("created_at_ms").notNull(),
  updatedAtMs: integer("updated_at_ms").notNull(),
});

/**
 * S4 (#6118) — the bundle-member join table: one row per member
 * product of a bundle. Replaces
 * `agent_product_bundles.member_product_ids` (JSON array,
 * dropped — owner-ruled DROP, no backfill; the join table starts
 * empty). The PK `(bundle_id, product_id)` enforces uniqueness
 * (a product appears once per bundle); the reverse index serves
 * "which bundles contain this product" (the entitlement read).
 */
export const agentBundleMembers = sqliteTable(
  "agent_bundle_members",
  {
    bundleId: text("bundle_id")
      .notNull()
      .references(() => agentProductBundles.id),
    productId: text("product_id")
      .notNull()
      .references(() => agentProducts.id),
  },
  (table) => [
    primaryKey({ columns: [table.bundleId, table.productId] }),
    index("idx_agent_bundle_members_product_id").on(table.productId),
  ],
);

/**
 * Verified bundle purchases (#2781) on D1. One row per verified
 * Billing checkout: the provider subscription id is the replay
 * guard (UNIQUE), mirroring agent_subscriptions. This schema
 * MAPS the table; it does not create it — DDL authority lives
 * in migration 0053 (src/data/migrationRunner.ts).
 */
export const agentBundlePurchases = sqliteTable(
  "agent_bundle_purchases",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    tenantId: text("tenant_id").notNull(),
    bundleId: text("bundle_id")
      .notNull()
      .references(() => agentProductBundles.id),
    provider: text("provider").notNull(),
    providerPaymentRef: text("provider_payment_ref").notNull(),
    stripeSessionId: text("stripe_session_id"),
    stripePaymentIntentId: text("stripe_payment_intent_id"),
    providerSubscriptionId: text("provider_subscription_id"),
    providerStatus: text("provider_status"),
    status: text("status").notNull(),
    periodStartMs: integer("period_start_ms").notNull(),
    periodEndMs: integer("period_end_ms").notNull(),
    canceledAtMs: integer("canceled_at_ms"),
    createdAtMs: integer("created_at_ms").notNull(),
    updatedAtMs: integer("updated_at_ms").notNull(),
  },
  (table) => [
    foreignKey({
      name: "fk_agent_bundle_purchases_user",
      columns: [table.tenantId, table.userId],
      foreignColumns: [users.tenantId, users.userLogin],
    })
      .onDelete("no action")
      .onUpdate("no action"),

    index("idx_bundle_purchases_user").on(table.userId),
    index("agent_bundle_purchases_bundle_id_fk_idx").on(table.bundleId),
    index("agent_bundle_purchases_tenant_id_user_id_fk_idx").on(table.tenantId, table.userId),
  ],
);

/**
 * Per-member-product entitlements under a bundle purchase
 * (#2781) on D1. One row per member product per purchase,
 * written in the SAME atomic batch as the purchase row — a
 * purchase never lands without its full entitlement set.
 * This schema MAPS the table; it does not create it — DDL
 * authority lives in migration 0053
 * (src/data/migrationRunner.ts).
 */
export const agentBundleEntitlements = sqliteTable(
  "agent_bundle_entitlements",
  {
    id: text("id").primaryKey(),
    bundlePurchaseId: text("bundle_purchase_id")
      .notNull()
      .references(() => agentBundlePurchases.id),
    userId: text("user_id").notNull(),
    tenantId: text("tenant_id").notNull(),
    productId: text("product_id")
      .notNull()
      .references(() => agentProducts.id),
    includedRuns: integer("included_runs").notNull(),
    periodStartMs: integer("period_start_ms").notNull(),
    periodEndMs: integer("period_end_ms").notNull(),
    status: text("status").notNull(),
    createdAtMs: integer("created_at_ms").notNull(),
    updatedAtMs: integer("updated_at_ms").notNull(),
  },
  (table) => [
    foreignKey({
      name: "fk_agent_bundle_entitlements_user",
      columns: [table.tenantId, table.userId],
      foreignColumns: [users.tenantId, users.userLogin],
    })
      .onDelete("no action")
      .onUpdate("no action"),

    index("idx_bundle_entitlements_user").on(table.userId),
    index("idx_bundle_entitlements_purchase").on(table.bundlePurchaseId),
    index("agent_bundle_entitlements_product_id_fk_idx").on(table.productId),
    index("agent_bundle_entitlements_tenant_id_user_id_fk_idx").on(table.tenantId, table.userId),
  ],
);

/**
 * Billing policy (#2202, sub-issue of #2020, implementation
 * of design #2145) on D1. One row per policy key; the value
 * is JSON. This schema MAPS the table; it does not create
 * it — DDL authority lives in migration 0014
 * (src/data/migrationRunner.ts).
 */
export const agentBillingPolicy = sqliteTable("agent_billing_policy", {
  // ENEO S8 (#6128): typed singleton row replaces the EAV
  // key/value_json shape. Arrays and maps live in child tables.
  id: integer("id").primaryKey(),
  billingPeriodDefault: text("billing_period_default").notNull(),
  gracePeriodDays: integer("grace_period_days").notNull(),
  downgradeTiming: text("downgrade_timing").notNull(),
  prorationBehavior: text("proration_behavior").notNull(),
  repurchaseMigration: text("repurchase_migration").notNull(),
  cfpayChannelFixedPriceUSD: real("cfpay_channel_fixed_price_usd"),
  topUpMinUSD: real("top_up_min_usd").notNull(),
  topUpMaxUSD: real("top_up_max_usd").notNull(),
  annualDiscountPct: real("annual_discount_pct").notNull(),
  offerEnabled: integer("offer_enabled").notNull(),
  offerTriggerManual402: integer("offer_trigger_manual_402").notNull(),
  offerTriggerSkipNotice: integer("offer_trigger_skip_notice").notNull(),
  offerTriggerTrialEnd: integer("offer_trigger_trial_end").notNull(),
  offerTriggerQuotaExhausted: integer("offer_trigger_quota_exhausted").notNull(),
  offerTriggerAmbient: integer("offer_trigger_ambient").notNull(),
  offerDismissCooldownDays: integer("offer_dismiss_cooldown_days").notNull(),
  offerShowProposed: integer("offer_show_proposed").notNull(),
  offerDowngradesEnabled: integer("offer_downgrades_enabled").notNull(),
  offerRunsPacksEnabled: integer("offer_runs_packs_enabled").notNull(),
  offerMentionReferral: integer("offer_mention_referral").notNull(),
  offerMentionFreeAccess: integer("offer_mention_free_access").notNull(),
  updatedAtMs: integer("updated_at_ms").notNull(),
});

export const agentBillingPolicyPeriods = sqliteTable("agent_billing_policy_periods", {
  period: text("period").primaryKey(),
});

export const agentBillingPolicyDunning = sqliteTable("agent_billing_policy_dunning", {
  position: integer("position").primaryKey(),
  delayDays: integer("delay_days").notNull(),
});

export const agentBillingPolicyStripePrices = sqliteTable(
  "agent_billing_policy_stripe_prices",
  {
    kind: text("kind").notNull(),
    itemId: text("item_id").notNull(),
    stripePriceId: text("stripe_price_id").notNull(),
  },
  (table) => [primaryKey({ columns: [table.kind, table.itemId] })],
);

/**
 * Feed-job config (#6799) on D1. One row per feed-job config key; the value
 * is JSON. This schema MAPS the table; it does not create it — DDL authority
 * lives in migration 0099 (src/data/migrationRunner.ts).
 */
export const agentFeedJobConfig = sqliteTable("agent_feed_job_config", {
  key: text("key").primaryKey(),
  valueJson: text("value_json").notNull(),
  updatedAtMs: integer("updated_at_ms").notNull(),
});

/**
 * cfpay channel purchase drafts (#2945, Phase 2.17 of #2405) on D1.
 * One row per channel purchase: the draft id IS the cfpay checkout
 * request id (also the replay guard). This schema MAPS the table; it
 * does not create it — DDL authority lives in migration 0037
 * (src/data/migrationRunner.ts).
 */
export const agentCfpayChannelPurchases = sqliteTable(
  "agent_cfpay_channel_purchases",
  {
    id: text("id").primaryKey(),
    userLogin: text("user_login").notNull(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    email: text("email").notNull(),
    family: text("family").notNull(),
    expectedPriceUSD: real("expected_price_usd").notNull(),
    status: text("status").notNull(),
    createdAtMs: integer("created_at_ms").notNull(),
    fulfilledAtMs: integer("fulfilled_at_ms"),
    paymentIntentId: text("payment_intent_id"),
    fulfilSkippedReason: text("fulfil_skipped_reason"),
  },
  (table) => [index("idx_cfpay_channel_user").on(table.userLogin)],
);

/**
 * Self-service top-up drafts (#3262). This schema MAPS the table;
 * it does not create it — DDL authority lives in migration 0048
 * (src/data/migrationRunner.ts).
 */
export const agentTopUpDrafts = sqliteTable(
  "agent_top_up_drafts",
  {
    id: text("id").primaryKey(),
    userLogin: text("user_login").notNull(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    email: text("email").notNull(),
    amountUSD: real("amount_usd").notNull(),
    rail: text("rail").notNull(),
    status: text("status").notNull(),
    createdAtMs: integer("created_at_ms").notNull(),
    creditedAtMs: integer("credited_at_ms"),
    paymentIntentId: text("payment_intent_id"),
    checkoutSessionId: text("checkout_session_id"),
    challengeNonce: text("challenge_nonce"),
  },
  (table) => [index("idx_top_up_user").on(table.userLogin)],
);

/**
 * Billing customer mapping (#2656, Phase 2.1 of #2405) on D1.
 * One row per user: the provider customer id for that user's
 * Billing checkouts (first-wins — see billingCustomerPorts.ts).
 * This schema MAPS the table; it does not create it — DDL
 * authority lives in migration 0030
 * (src/data/migrationRunner.ts).
 */
export const agentBillingCustomers = sqliteTable("agent_billing_customers", {
  userId: text("user_id").primaryKey(),
  tenantId: text("tenant_id")
    .notNull()
    .references(() => tenants.id),
  stripeCustomerId: text("stripe_customer_id").notNull(),
  createdAtMs: integer("created_at_ms").notNull(),
  updatedAtMs: integer("updated_at_ms").notNull(),
});

/**
 * Minimal double-entry journal (#2155, sub-issue of #2012). This
 * schema MAPS tables; it does not create them — DDL authority
 * lives in migration 0009 (src/data/migrationRunner.ts), and a
 * test pins that this mapping and that DDL agree on columns.
 * The chart is global (same codes for all tenants); entries are
 * tenant-scoped. This is a projection of the DO ledger, not a
 * second financial record.
 */
export const agentJournalAccounts = sqliteTable("agent_journal_accounts", {
  code: text("code").primaryKey(),
  name: text("name").notNull(),
  type: text("type").notNull(),
  createdAtMs: integer("created_at_ms").notNull(),
});

export const agentJournalEntries = sqliteTable(
  "agent_journal_entries",
  {
    id: text("id").primaryKey(),
    transactionRef: text("transaction_ref").notNull(),
    accountCode: text("account_code")
      .notNull()
      .references(() => agentJournalAccounts.code),
    debitUSD: real("debit_usd").notNull(),
    creditUSD: real("credit_usd").notNull(),
    currency: text("currency").notNull(),
    tenantId: text("tenant_id").notNull(),
    runRequestId: text("run_request_id").notNull(),
    family: text("family").notNull(),
    /** Issue #3289: per-charge product/version/price recording (migration 0058). NULL on legacy rows; the mapping layer requires them for new per-run events. */
    productId: text("product_id").references(() => agentProducts.id),
    versionId: text("version_id").references(() => productVersions.id),
    priceUSD: real("price_usd"),
    createdAtMs: integer("created_at_ms").notNull(),
  },
  (table) => [
    index("agent_journal_entries_tenant_account_idx").on(table.tenantId, table.accountCode),
    index("agent_journal_entries_ref_idx").on(table.transactionRef),
    index("agent_journal_entries_account_code_fk_idx").on(table.accountCode),
    index("agent_journal_entries_product_id_fk_idx").on(table.productId),
    index("agent_journal_entries_version_id_fk_idx").on(table.versionId),
  ],
);

/**
 * Native ledger rows (#2192, sub-issue of #2012, umbrella
 * #2146). This schema MAPS the table; it does not create it
 * — DDL authority lives in migration 0012
 * (src/data/migrationRunner.ts), and a test pins that this
 * mapping and that DDL agree on columns. Row shape mirrors
 * the cfpay twin (src/services/cfpayLedger.ts) with the
 * native session prefix, a truthful per-rail gateway, and
 * tenantId + family carried natively. Unlike the cfpay rows
 * (DO mas_transactions), native rows live in D1, never in
 * mas_transactions, so BudgetGuard cannot see them.
 */
/**
 * Durable payment-proof redemptions (#2548, from the #2013
 * review). One row per redemption key (claim id, x402
 * nonce+payer, or proof-payload hash); the PRIMARY KEY is the
 * replay backstop — the first run to record a key owns the
 * proof. This schema MAPS the table; DDL authority lives in
 * migration 0029 (src/data/migrationRunner.ts).
 */
export const agentPaymentProofRedemptions = sqliteTable("agent_payment_proof_redemptions", {
  redemptionKey: text("redemption_key").primaryKey(),
  runRequestId: text("run_request_id").notNull(),
  rail: text("rail").notNull(),
  payer: text("payer"),
  redeemedAtMs: integer("redeemed_at_ms").notNull(),
});

export const agentNativeLedgerRows = sqliteTable(
  "agent_native_ledger_rows",
  {
    id: text("id").primaryKey(),
    sessionId: text("session_id").notNull(),
    action: text("action").notNull(),
    amount: real("amount_usd").notNull(),
    currency: text("currency").notNull(),
    customer: text("customer").notNull(),
    gateway: text("gateway").notNull(),
    gatewayRef: text("gateway_ref").notNull(),
    status: text("status").notNull(),
    checkoutUrl: text("checkout_url").notNull(),
    proposerDid: text("proposer_did").notNull(),
    proofSignature: text("proof_signature").notNull(),
    note: text("note").notNull(),
    tenantId: text("tenant_id").notNull(),
    family: text("family").notNull(),
    runRequestId: text("run_request_id").notNull(),
    /** Issue #3289: per-charge product/version/price recording (migration 0058). NULL on legacy rows; the price is the charge price. */
    productId: text("product_id").references(() => agentProducts.id),
    versionId: text("version_id").references(() => productVersions.id),
    priceUSD: real("price_usd"),
    createdAtMs: integer("created_at_ms").notNull(),
    updatedAtMs: integer("updated_at_ms").notNull(),
  },
  (table) => [
    uniqueIndex("agent_native_ledger_rows_session_action_idx").on(table.sessionId, table.action),
    index("agent_native_ledger_rows_tenant_idx").on(table.tenantId),
    index("agent_native_ledger_rows_run_idx").on(table.runRequestId),
    index("agent_native_ledger_rows_product_id_fk_idx").on(table.productId),
    index("agent_native_ledger_rows_version_id_fk_idx").on(table.versionId),
  ],
);

/**
 * Referral-credit + lifecycle tables (#2208, migration 0015).
 * Column names match migration 0015 exactly; the test pins the
 * two together. agent_referral_earnings is a SEPARATE balance
 * from agent_credit_claims (failure credits) — never joined.
 */
export const agentReferralRules = sqliteTable("agent_referral_rules", {
  id: text("id").primaryKey(),
  earnAmountUSD: real("earn_amount_usd").notNull(),
  vestingDelayMs: integer("vesting_delay_ms").notNull(),
  redemptionScope: text("redemption_scope").notNull(),
  /** Issue #5229 (slice 2.31): ms from earn to expiry; 0 = never expires. Seeded 90 days by migration 0069. */
  expiryPeriodMs: integer("expiry_period_ms").notNull().default(7776000000),
  /** Issue #6141: trial days earned per referred first verified paid run. Seeded 7 by migration 0082. */
  extensionDays: integer("extension_days").notNull().default(7),
  /** Issue #6141: trial days granted to a referred user on signup via the link. Seeded 14 by migration 0082. */
  referredTrialDays: integer("referred_trial_days").notNull().default(14),
  /** Issue #6141: max trial-extension grants per referrer per UTC day. Seeded 3 by migration 0082. */
  maxExtensionsPerDay: integer("max_extensions_per_day").notNull().default(3),
  /** Issue #6141: max trial-extension grants per referrer per UTC calendar month. Seeded 10 by migration 0082. */
  maxExtensionsPerMonth: integer("max_extensions_per_month").notNull().default(10),
  /** Issue #6141: plan whose trial the referred grant activates; null = disabled. Seeded null by migration 0082. */
  referralTrialPlanId: text("referral_trial_plan_id"),
  /** Issue #6141: share-message template; must contain {link}. Seeded by migration 0082. */
  shareMessageTemplate: text("share_message_template")
    .notNull()
    .default(
      "Join me on OpenAIMP — sign up with my link and get a {trialDays}-day free trial of the paid tier, plus free runs every month: {link}",
    ),
  updatedAtMs: integer("updated_at_ms").notNull(),
});

/**
 * Issue #6141 — one trial-extension grant per referred user, ever.
 * The ledger is the audit for every grant (caps count its rows,
 * the profile panel reads its sums) and the banked-apply path
 * consumes its rows oldest-expiring-first. TIME only (D-2.25):
 * it extends a trial's periodEndMs or banks as free days — it
 * never touches a commercial balance, never mints a subscription,
 * never pays for a plan, never converts to credits. Column names
 * match migration 0082 exactly; the test pins the two together.
 */
export const agentReferralTrialExtensions = sqliteTable(
  "agent_referral_trial_extensions",
  {
    id: text("id").primaryKey(),
    referrerUserId: text("referrer_user_id").notNull(),
    referredUserId: text("referred_user_id").notNull(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    daysGranted: integer("days_granted").notNull(),
    status: text("status").notNull(),
    subscriptionId: text("subscription_id"),
    grantedAtMs: integer("granted_at_ms").notNull(),
    expiresAtMs: integer("expires_at_ms"),
    appliedAtMs: integer("applied_at_ms"),
    consumedAtMs: integer("consumed_at_ms"),
  },
  (table) => [
    index("agent_referral_trial_extensions_referrer_idx").on(
      table.referrerUserId,
      table.grantedAtMs,
    ),
    index("agent_referral_trial_extensions_referred_idx").on(table.referredUserId),
  ],
);

export const agentReferralEarnings = sqliteTable(
  "agent_referral_earnings",
  {
    id: text("id").primaryKey(),
    referrerUserId: text("referrer_user_id").notNull(),
    referredUserId: text("referred_user_id").notNull(),
    tenantId: text("tenant_id").notNull(),
    amountUSD: real("amount_usd").notNull(),
    redeemedAmountUSD: real("redeemed_amount_usd").notNull(),
    earnedAtMs: integer("earned_at_ms").notNull(),
    vestedAtMs: integer("vested_at_ms").notNull(),
    redeemedByRunId: text("redeemed_by_run_id"),
    redeemedAtMs: integer("redeemed_at_ms"),
  },
  (table) => [
    foreignKey({
      name: "fk_agent_referral_earnings_referrer",
      columns: [table.tenantId, table.referrerUserId],
      foreignColumns: [users.tenantId, users.userLogin],
    })
      .onDelete("no action")
      .onUpdate("no action"),
    foreignKey({
      name: "fk_agent_referral_earnings_referred",
      columns: [table.tenantId, table.referredUserId],
      foreignColumns: [users.tenantId, users.userLogin],
    })
      .onDelete("no action")
      .onUpdate("no action"),

    uniqueIndex("agent_referral_earnings_referred_idx").on(table.referredUserId),
    index("agent_referral_earnings_referrer_idx").on(table.referrerUserId, table.earnedAtMs),
    index("agent_referral_earnings_tenant_id_referrer_user_id_fk_idx").on(
      table.tenantId,
      table.referrerUserId,
    ),
    index("agent_referral_earnings_tenant_id_referred_user_id_fk_idx").on(
      table.tenantId,
      table.referredUserId,
    ),
  ],
);

/**
 * Referrer→referred attribution rows (#2657, migration 0031). One row per
 * referred user, ever — the PRIMARY KEY is the referred user, which is the
 * set-once backstop (a racing second attribution for the same user hits a
 * PK conflict and is reconciled from the row, never a duplicate).
 * SEPARATE from agent_referral_earnings (the link, not the money) and from
 * agent_credit_claims (failure credits) — never joined.
 */
export const agentReferralAttributions = sqliteTable(
  "agent_referral_attributions",
  {
    referredUserId: text("referred_user_id").primaryKey(),
    referrerUserId: text("referrer_user_id").notNull(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    source: text("source").notNull(),
    createdAtMs: integer("created_at_ms").notNull(),
  },
  (table) => [
    index("agent_referral_attributions_referrer_idx").on(table.referrerUserId, table.createdAtMs),
  ],
);

/**
 * Store-managed commercial operator list (#2680). One row per
 * store operator login; operator data, never code. This schema
 * MAPS the table; it does not create it — DDL authority lives
 * in migration 0032 (src/data/migrationRunner.ts). The env list
 * (COMMERCIAL_STORE_OPERATORS) is NOT in this table: env
 * operators are bootstrap fallback, merged at read time by the
 * route handler, and never written here.
 */
export const agentStoreOperators = sqliteTable("agent_store_operators", {
  login: text("login").primaryKey(),
  addedBy: text("added_by").notNull(),
  addedAtMs: integer("added_at_ms").notNull(),
});

export const agentNotificationPreferences = sqliteTable("agent_notification_preferences", {
  userId: text("user_id").primaryKey(),
  tenantId: text("tenant_id")
    .notNull()
    .references(() => tenants.id),
  digestEnabled: integer("digest_enabled").notNull(),
  welcomeEnabled: integer("welcome_enabled").notNull(),
  updatedAtMs: integer("updated_at_ms").notNull(),
});

export const agentDigestSends = sqliteTable(
  "agent_digest_sends",
  {
    userId: text("user_id").notNull(),
    day: text("day").notNull(),
    sentAtMs: integer("sent_at_ms").notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.day] })],
);

/** Issue #2659: addresses recorded from successful sends (see migration 0035). */
export const agentDigestSubscriberEmails = sqliteTable("agent_digest_subscriber_emails", {
  userId: text("user_id").primaryKey(),
  tenantId: text("tenant_id")
    .notNull()
    .references(() => tenants.id),
  email: text("email").notNull(),
  updatedAtMs: integer("updated_at_ms").notNull(),
});

/** Issue #2659: once-per-UTC-day marker for the scheduled digest pass. */
export const agentDigestPassDays = sqliteTable("agent_digest_pass_days", {
  day: text("day").primaryKey(),
  ranAtMs: integer("ran_at_ms").notNull(),
});

/**
 * Per-run price catalogue (#2185, sub-issue of #2012) on D1.
 * One row per family; operator data, never code. This schema MAPS
 * the table; it does not create it — DDL authority lives in
 * migration 0011 (src/data/migrationRunner.ts), and a test pins
 * that this mapping and that DDL agree on columns.
 */
export const agentPriceCatalogue = sqliteTable(
  "agent_price_catalogue",
  {
    /**
     * Issue #3289: the catalogue is versioned (migration 0058
     * rebuilds the table). The PRIMARY KEY is the composite
     * (product_id, segment, version) (#6117 key atomization —
     * the `cat-<family>-<segment>-v<version>` encoded id is
     * gone; `family` is no longer the key — one family has many
     * versions across segments).
     * This schema MAPS the table; it does not create it — DDL
     * authority lives in migration 0058
     * (src/data/migrationRunner.ts), and a test pins that this
     * mapping and that DDL agree on columns.
     */
    family: text("family").notNull(),
    priceUSD: real("price_usd").notNull(),
    updatedAtMs: integer("updated_at_ms").notNull(),
    // Approval state (#2547): migration 0027 adds these columns to
    // the 0011 table; existing rows default to 'proposed'. Migration
    // 0058 rebuilds the table and carries them into the new DDL.
    approvalStatus: text("approval_status").notNull().default("proposed"),
    approvedBy: text("approved_by"),
    approvedAtMs: integer("approved_at_ms"),
    // Version columns (#3289, migration 0058): the product this
    // version belongs to, the segment it is sellable to, the
    // per-product per-segment version number, and the effective
    // window (effectiveToMs null = open-ended).
    productId: text("product_id").notNull(),
    segment: text("segment").notNull().default("default"),
    version: integer("version").notNull(),
    effectiveFromMs: integer("effective_from_ms").notNull(),
    effectiveToMs: integer("effective_to_ms"),
  },
  (table) => [
    primaryKey({
      columns: [table.productId, table.segment, table.version],
    }),
  ],
);

/**
 * Subscription plans (#2020/#2127) as OPERATOR DATA, not code:
 * operators create plans; no price is hardcoded anywhere, because
 * no subscription price is owner-approved. Active plans are what
 * users can buy; deactivation stops new purchases without
 * touching existing subscriptions.
 */
export const agentSubscriptionPlans = sqliteTable(
  "agent_subscription_plans",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    priceUSD: real("price_usd").notNull(),
    periodDays: integer("period_days").notNull(),
    includedRuns: integer("included_runs").notNull(),
    // Trial length in days (#3243, migration 0041): null = the
    // plan offers no trial. This schema MAPS the table; it does
    // not create it — DDL authority lives in migration 0041
    // (src/data/migrationRunner.ts).
    trialDays: integer("trial_days"),
    // Price approval (#3357, migration 0049): mirrors the #2547
    // catalogue columns. Pre-0049 rows are grandfathered as
    // approved with a NULL approver (see the migration comment).
    // This schema MAPS the table; it does not create it — DDL
    // authority lives in migration 0049 (src/data/migrationRunner.ts).
    approvalStatus: text("approval_status").notNull().default("proposed"),
    approvedBy: text("approved_by"),
    approvedAtMs: integer("approved_at_ms"),
    active: integer("active").notNull(),
    createdAtMs: integer("created_at_ms").notNull(),
    updatedAtMs: integer("updated_at_ms").notNull(),
    // Product versions (#3289, migration 0058): the plan row IS
    // the version. productId is the product it belongs to;
    // segment is the market it is sellable to (S1 drops the
    // "default" default — writers supply it; the vocabulary + CHECK land in S7);
    // version is the per-product per-segment number from 1;
    // effectiveFromMs/effectiveToMs are the launch window
    // (effectiveToMs null = open-ended); billingPeriod is
    // monthly|annual; featuresJson is a display-only JSON array;
    // stripePriceId is the Stripe Price object for this version.
    productId: text("product_id")
      .notNull()
      .references(() => agentProducts.id),
    segment: text("segment").notNull(),
    version: integer("version").notNull().default(1),
    effectiveFromMs: integer("effective_from_ms").notNull().default(0),
    effectiveToMs: integer("effective_to_ms"),
    billingPeriod: text("billing_period").notNull().default("monthly"),
    stripePriceId: text("stripe_price_id"),
  },
  (table) => [
    uniqueIndex("agent_subscription_plans_product_segment_version_idx").on(
      table.productId,
      table.segment,
      table.version,
    ),
  ],
);

/**
 * ENEO S8 (#6128): plan display features as structured rows,
 * replacing agent_subscription_plans.features_json.
 */
export const agentSubscriptionPlanFeatures = sqliteTable(
  "agent_subscription_plan_features",
  {
    planId: text("plan_id")
      .notNull()
      .references(() => agentSubscriptionPlans.id),
    position: integer("position").notNull(),
    feature: text("feature").notNull(),
  },
  (table) => [primaryKey({ columns: [table.planId, table.position] })],
);

/**
 * Saved nav presets (#6151 S3, migration 0085): one row per saved
 * preset. The map is a JSON object over the availability ids
 * (top-level + `<parentId>:<subId>` sub-item keys, normalized by
 * normalizePresetMap in navPresetPorts). Names are unique per user
 * (UNIQUE index in the DDL) — a duplicate name is a 409, never a
 * second row. This schema MAPS the tables; it does not create
 * them — DDL authority lives in migration 0085
 * (src/data/migrationRunner.ts).
 */
export const agentNavPresets = sqliteTable(
  "agent_nav_presets",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    name: text("name").notNull(),
    mapJson: text("map_json").notNull(),
    createdAtMs: integer("created_at_ms").notNull(),
    updatedAtMs: integer("updated_at_ms").notNull(),
  },
  (table) => [
    uniqueIndex("agent_nav_presets_user_name_idx").on(table.userId, table.name),
    index("agent_nav_presets_user_idx").on(table.userId, desc(table.updatedAtMs)),
  ],
);

/**
 * Current nav selection (#6151 S3, migration 0085): one row per
 * user. activePresetId names the active saved preset (null for a
 * custom selection); mapJson is the current map (the active
 * preset's map, or the custom map from manual toggles). The
 * nav-availability endpoint reads this row as its base — a saved
 * preset overrides the persona default — and gates it by
 * subscription on every call, so filtering is always at read time.
 */
export const agentNavPresetState = sqliteTable("agent_nav_preset_state", {
  userId: text("user_id").primaryKey(),
  activePresetId: text("active_preset_id"),
  mapJson: text("map_json"),
  updatedAtMs: integer("updated_at_ms").notNull(),
});

/**
 * Tenant nav allowance (#6151 S4, migration 0087): one row per
 * tenant — the nav ids the tenant gets at all (top-level ids +
 * `<parentId>:<subId>` sub-item keys, stored as a JSON array).
 * Absent means the tenant gets everything the platform enables
 * (the S1 endpoint rule). This schema MAPS the table; it does
 * not create it — DDL authority lives in migration 0087
 * (src/data/migrationRunner.ts).
 */
export const agentNavTenantAllowances = sqliteTable("agent_nav_tenant_allowances", {
  tenantId: text("tenant_id")
    .primaryKey()
    .references(() => tenants.id),
  allowedIdsJson: text("allowed_ids_json").notNull(),
  updatedAtMs: integer("updated_at_ms").notNull(),
  updatedBy: text("updated_by").notNull(),
});

/**
 * Per-user nav allow-list (#6151 S4, migration 0087): one row per
 * user — the nav ids that user may see (JSON array over the
 * availability ids) plus whether saved presets are available to
 * them at all. The row never widens beyond the tenant allowance:
 * the store refuses an exceeding write. tenantId is the tenant
 * the row belongs to (null when the user holds no tenant
 * membership). This schema MAPS the table; DDL authority lives
 * in migration 0087.
 */
export const agentNavUserAllowlists = sqliteTable(
  "agent_nav_user_allowlists",
  {
    userId: text("user_id").primaryKey(),
    tenantId: text("tenant_id").references(() => tenants.id),
    allowedIdsJson: text("allowed_ids_json").notNull(),
    savedPresetsAllowed: integer("saved_presets_allowed").notNull(),
    updatedAtMs: integer("updated_at_ms").notNull(),
    updatedBy: text("updated_by").notNull(),
  },
  (table) => [index("agent_nav_user_allowlists_tenant_idx").on(table.tenantId)],
);

/**
 * Persona-default override (#6151 S4, migration 0087): one row
 * per persona — the built-in preset key that persona's fresh
 * users start from. Absent means the shipped config
 * (nav-config.json `personaDefaults`); the endpoint reads the
 * override first, so an edit takes effect on the user's next
 * load with no redeploy. This schema MAPS the table; DDL
 * authority lives in migration 0087.
 */
export const agentNavPersonaDefaults = sqliteTable("agent_nav_persona_defaults", {
  persona: text("persona").primaryKey(),
  presetKey: text("preset_key").notNull(),
  updatedAtMs: integer("updated_at_ms").notNull(),
  updatedBy: text("updated_by").notNull(),
});

/**
 * Products (#3289, migration 0058): product identity. A product
 * is the thing customers buy; its versions (plan rows for
 * subscriptions, catalogue rows for per-run) are the immutable
 * terms snapshots. This schema MAPS the table; DDL authority
 * lives in migration 0058 (src/data/migrationRunner.ts).
 */
export const agentProducts = sqliteTable("agent_products", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  kind: text("kind").notNull(),
  description: text("description"),
  /**
   * Issue #3246 (migration 0062) — the explicit ladder position:
   * 1 = the lowest rung, larger = higher; NULL = unranked (the
   * derived order applies). prod-free is seeded to rank 1.
   */
  rank: integer("rank"),
  createdAtMs: integer("created_at_ms").notNull(),
  updatedAtMs: integer("updated_at_ms").notNull(),
});

/**
 * Offer-dismissal suppressions (#3246 §4.4, migration 0062):
 * one row per (login, trigger) — a dismissed trigger stays
 * suppressed until suppressed_until_ms. Expired rows are inert
 * (read as absent). This schema MAPS the table; DDL authority
 * lives in migration 0062.
 */
export const agentOfferSuppressions = sqliteTable(
  "agent_offer_suppressions",
  {
    login: text("login").notNull(),
    trigger: text("trigger").notNull(),
    suppressedUntilMs: integer("suppressed_until_ms").notNull(),
    dismissedAtMs: integer("dismissed_at_ms").notNull(),
  },
  (t) => [primaryKey({ columns: [t.login, t.trigger] })],
);

/**
 * Runs-pack versions (#3246 slice 3, migration 0063): one row per
 * pack version — the approval-gated (runs, price) terms for a
 * runs_pack product. This schema MAPS the table; DDL authority
 * lives in migration 0063.
 */
export const agentRunsPackVersions = sqliteTable("agent_runs_pack_versions", {
  id: text("id").primaryKey(),
  productId: text("product_id").notNull(),
  version: integer("version").notNull(),
  segment: text("segment").notNull(),
  runs: integer("runs").notNull(),
  priceUSD: real("price_usd").notNull(),
  approvalStatus: text("approval_status").notNull(),
  approvedBy: text("approved_by"),
  approvedAtMs: integer("approved_at_ms"),
  active: integer("active").notNull().default(1),
  effectiveFromMs: integer("effective_from_ms").notNull(),
  effectiveToMs: integer("effective_to_ms"),
  createdAtMs: integer("created_at_ms").notNull(),
  updatedAtMs: integer("updated_at_ms").notNull(),
});

/**
 * Runs-pack balances (#3246 slice 3, migration 0063): one row per
 * login — the dedicated pack balance. This schema MAPS the table;
 * DDL authority lives in migration 0063.
 */
export const agentRunsPackBalances = sqliteTable("agent_runs_pack_balances", {
  login: text("login").primaryKey(),
  runsRemaining: integer("runs_remaining").notNull().default(0),
  updatedAtMs: integer("updated_at_ms").notNull(),
});

/**
 * Runs-pack drafts (#3246 slice 3, migration 0063): one row per
 * pack checkout — the mint/confirm binding. This schema MAPS the
 * table; DDL authority lives in migration 0063.
 */
export const agentRunsPackDrafts = sqliteTable(
  "agent_runs_pack_drafts",
  {
    id: text("id").primaryKey(),
    userLogin: text("user_login").notNull(),
    tenantId: text("tenant_id").notNull(),
    email: text("email").notNull(),
    versionId: text("version_id")
      .notNull()
      .references(() => productVersions.id),
    productId: text("product_id")
      .notNull()
      .references(() => agentProducts.id),
    runs: integer("runs").notNull(),
    priceUSD: real("price_usd").notNull(),
    rail: text("rail").notNull(),
    status: text("status").notNull(),
    createdAtMs: integer("created_at_ms").notNull(),
    creditedAtMs: integer("credited_at_ms"),
    paymentIntentId: text("payment_intent_id"),
    checkoutSessionId: text("checkout_session_id"),
    challengeNonce: text("challenge_nonce"),
  },
  (table) => [
    index("agent_runs_pack_drafts_version_id_fk_idx").on(table.versionId),
    index("agent_runs_pack_drafts_product_id_fk_idx").on(table.productId),
  ],
);

/**
 * Free-access grants (#3247 slice 1, migration 0064): one row
 * per grant — the durable, auditable, revocable record of free
 * access for one login. Expired and revoked rows stay as
 * history; no tenant column (keyed by login; the audit event
 * carries the tenant from the account row). This schema MAPS
 * the table; DDL authority lives in migration 0064.
 */
export const agentFreeAccessGrants = sqliteTable(
  "agent_free_access_grants",
  {
    id: text("id").primaryKey(),
    login: text("login").notNull(),
    kind: text("kind").notNull(),
    grantedBy: text("granted_by").notNull(),
    grantedAtMs: integer("granted_at_ms").notNull(),
    expiresAtMs: integer("expires_at_ms"),
    revokedAtMs: integer("revoked_at_ms"),
    reason: text("reason").notNull(),
  },
  (table) => [index("agent_free_access_grants_login_idx").on(table.login)],
);

/**
 * Referral / invite code rules (#3307 slice 1, migration 0066):
 * one row per (productId, issuer) — the ONLY source of
 * issuance/redemption terms. This schema MAPS the table; DDL
 * authority lives in migration 0066.
 */
export const agentReferralCodeRules = sqliteTable(
  "agent_referral_code_rules",
  {
    id: text("id").primaryKey(),
    productId: text("product_id")
      .notNull()
      .references(() => agentProducts.id),
    issuer: text("issuer").notNull(),
    runsPerCode: integer("runs_per_code").notNull(),
    reusable: integer("reusable").notNull(),
    expiryDays: integer("expiry_days"),
    attributionMode: text("attribution_mode").notNull(),
    maxRedemptionsPerCode: integer("max_redemptions_per_code"),
    maxRedemptionsPerLogin: integer("max_redemptions_per_login"),
    globalCap: integer("global_cap"),
    redemptionCount: integer("redemption_count").notNull().default(0),
    active: integer("active").notNull().default(0),
    createdAtMs: integer("created_at_ms").notNull(),
    updatedAtMs: integer("updated_at_ms").notNull(),
  },
  (table) => [index("agent_referral_code_rules_product_id_fk_idx").on(table.productId)],
);

/**
 * Issued referral codes (#3307 slice 1, migration 0066): one row
 * per code. The code VALUE is never stored — only its SHA-256
 * hash + display prefix. Terms are snapshotted at issuance.
 * This schema MAPS the table; DDL authority lives in migration 0066.
 */
export const agentReferralCodes = sqliteTable(
  "agent_referral_codes",
  {
    id: text("id").primaryKey(),
    codeHash: text("code_hash").notNull().unique(),
    displayPrefix: text("display_prefix").notNull(),
    ruleId: text("rule_id")
      .notNull()
      .references(() => agentReferralCodeRules.id),
    productId: text("product_id")
      .notNull()
      .references(() => agentProducts.id),
    kind: text("kind").notNull(),
    issuerLogin: text("issuer_login").notNull(),
    tenantId: text("tenant_id").notNull(),
    issuerKind: text("issuer_kind").notNull(),
    referrerUserId: text("referrer_user_id"),
    tenantScope: text("tenant_scope"),
    runs: integer("runs").notNull(),
    reusable: integer("reusable").notNull(),
    expiresAtMs: integer("expires_at_ms"),
    revokedAtMs: integer("revoked_at_ms"),
    redemptionCount: integer("redemption_count").notNull().default(0),
    createdAtMs: integer("created_at_ms").notNull(),
  },
  (table) => [
    foreignKey({
      name: "fk_agent_referral_codes_issuer",
      columns: [table.tenantId, table.issuerLogin],
      foreignColumns: [users.tenantId, users.userLogin],
    })
      .onDelete("no action")
      .onUpdate("no action"),
    foreignKey({
      name: "fk_agent_referral_codes_referrer",
      columns: [table.tenantId, table.referrerUserId],
      foreignColumns: [users.tenantId, users.userLogin],
    })
      .onDelete("no action")
      .onUpdate("no action"),

    index("agent_referral_codes_rule_idx").on(table.ruleId),
    index("agent_referral_codes_issuer_idx").on(table.issuerLogin),
    index("agent_referral_codes_product_id_fk_idx").on(table.productId),
    index("agent_referral_codes_tenant_id_issuer_login_fk_idx").on(
      table.tenantId,
      table.issuerLogin,
    ),
    index("agent_referral_codes_tenant_id_referrer_user_id_fk_idx").on(
      table.tenantId,
      table.referrerUserId,
    ),
  ],
);

/**
 * Code redemptions (#3307 slice 1, migration 0066): one row per
 * redemption — the audit + idempotency record for one-time
 * replay. This schema MAPS the table; DDL authority lives in
 * migration 0066.
 */
export const agentCodeRedemptions = sqliteTable(
  "agent_code_redemptions",
  {
    id: text("id").primaryKey(),
    codeId: text("code_id")
      .notNull()
      .references(() => agentReferralCodes.id),
    redeemerLogin: text("redeemer_login").notNull(),
    redeemerTenantId: text("redeemer_tenant_id").notNull(),
    productId: text("product_id")
      .notNull()
      .references(() => agentProducts.id),
    runsGranted: integer("runs_granted").notNull(),
    attributionWritten: integer("attribution_written").notNull(),
    createdAtMs: integer("created_at_ms").notNull(),
  },
  (table) => [
    index("agent_code_redemptions_code_login_idx").on(table.codeId, table.redeemerLogin),
    index("agent_code_redemptions_login_idx").on(table.redeemerLogin, table.createdAtMs),
    index("agent_code_redemptions_product_id_fk_idx").on(table.productId),
  ],
);

/**
 * Per-(code, login) redemption counters (#3307 slice 1,
 * migration 0066): the per-login cap's conditional-increment
 * counter. This schema MAPS the table; DDL authority lives in
 * migration 0066.
 */
export const agentCodeRedemptionCounts = sqliteTable(
  "agent_code_redemption_counts",
  {
    codeId: text("code_id").notNull(),
    redeemerLogin: text("redeemer_login").notNull(),
    redemptionCount: integer("redemption_count").notNull().default(0),
    updatedAtMs: integer("updated_at_ms").notNull(),
  },
  (t) => [primaryKey({ columns: [t.codeId, t.redeemerLogin] })],
);

/**
 * Code-runs balances (#3307 slice 1, migration 0066): one row
 * per login — the family-agnostic code-runs balance (mirrors
 * agent_runs_pack_balances). This schema MAPS the table; DDL
 * authority lives in migration 0066.
 */
export const agentCodeRunBalances = sqliteTable("agent_code_run_balances", {
  login: text("login").primaryKey(),
  runsRemaining: integer("runs_remaining").notNull().default(0),
  updatedAtMs: integer("updated_at_ms").notNull(),
});

/**
 * Per-customer version moves (#3289 §3.8, migration 0058): one
 * row per customer moved — the audit that answers "what
 * happened to customer X". bulkMoveId is null for a
 * per-customer move; productId is null for a segment-only move
 * by a customer holding no version. This schema MAPS the
 * table; DDL authority lives in migration 0058.
 */
export const agentVersionMoves = sqliteTable(
  "agent_version_moves",
  {
    id: text("id").primaryKey(),
    bulkMoveId: text("bulk_move_id").references(() => agentBulkMoves.id),
    userId: text("user_id").notNull(),
    tenantId: text("tenant_id").notNull(),
    productId: text("product_id").references(() => agentProducts.id),
    fromVersionId: text("from_version_id").references(() => productVersions.id),
    toVersionId: text("to_version_id").references(() => productVersions.id),
    segment: text("segment").notNull(),
    movedBy: text("moved_by").notNull(),
    reason: text("reason"),
    movedAtMs: integer("moved_at_ms").notNull(),
  },
  (table) => [
    foreignKey({
      name: "fk_agent_version_moves_user",
      columns: [table.tenantId, table.userId],
      foreignColumns: [users.tenantId, users.userLogin],
    })
      .onDelete("no action")
      .onUpdate("no action"),

    uniqueIndex("agent_version_moves_bulk_user_idx").on(table.bulkMoveId, table.userId),
    index("agent_version_moves_from_version_id_fk_idx").on(table.fromVersionId),
    index("agent_version_moves_to_version_id_fk_idx").on(table.toVersionId),
    index("agent_version_moves_product_id_fk_idx").on(table.productId),
    index("agent_version_moves_tenant_id_user_id_fk_idx").on(table.tenantId, table.userId),
  ],
);

/**
 * Bulk-move summaries (#3289 §3.8, migration 0058): one row per
 * bulk move (the "move all customers to current pricing"
 * action, slice 2). This schema MAPS the table; DDL authority
 * lives in migration 0058.
 */
export const agentBulkMoves = sqliteTable(
  "agent_bulk_moves",
  {
    id: text("id").primaryKey(),
    productId: text("product_id")
      .notNull()
      .references(() => agentProducts.id),
    segmentScope: text("segment_scope"),
    movedBy: text("moved_by").notNull(),
    reason: text("reason"),
    status: text("status").notNull(),
    movedCount: integer("moved_count").notNull(),
    skippedCount: integer("skipped_count").notNull(),
    failedCount: integer("failed_count").notNull(),
    startedAtMs: integer("started_at_ms").notNull(),
    finishedAtMs: integer("finished_at_ms"),
  },
  (table) => [index("agent_bulk_moves_product_id_fk_idx").on(table.productId)],
);

/**
 * S4 (#6118) — the bulk-move target table: one row per segment of
 * a bulk move. Replaces `agent_bulk_moves.target_version_ids_json`
 * (JSON object mapping segment → target version id, dropped —
 * owner-ruled DROP, no backfill; the table starts empty). The
 * value is a segment → version MAP, not an array, so the segment
 * IS the key (PK `(bulk_move_id, segment)`); the reverse index
 * serves "which moves target this version".
 */
export const agentBulkMoveTargets = sqliteTable(
  "agent_bulk_move_targets",
  {
    bulkMoveId: text("bulk_move_id")
      .notNull()
      .references(() => agentBulkMoves.id),
    segment: text("segment").notNull(),
    targetVersionId: text("target_version_id")
      .notNull()
      .references(() => productVersions.id),
  },
  (table) => [
    primaryKey({ columns: [table.bulkMoveId, table.segment] }),
    index("idx_agent_bulk_move_targets_version_id").on(table.targetVersionId),
  ],
);

/**
 * Q7 audit-policy mechanism (#2183, sub-issue of #2012).
 * This schema MAPS tables; it does not create them — DDL
 * authority lives in migration 0016 (src/data/migrationRunner.ts),
 * and a test pins that this mapping and that DDL agree on
 * columns. Policy rows are global OPERATOR DATA (the proposed
 * blocking set, enforcement mode, retention period — all pending
 * CISO+CDO sign-off); chain rows are tenant-scoped tamper
 * evidence for audit payloads (the payload itself stays in DO
 * mas_events; only its hash is chained here).
 */
export const agentAuditPolicyActions = sqliteTable("agent_audit_policy_actions", {
  action: text("action").primaryKey(),
  blockOnAuditFailure: integer("block_on_audit_failure").notNull(),
  updatedAtMs: integer("updated_at_ms").notNull(),
});

export const agentAuditPolicySettings = sqliteTable("agent_audit_policy_settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAtMs: integer("updated_at_ms").notNull(),
});

export const agentAuditChain = sqliteTable(
  "agent_audit_chain",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    sequence: integer("sequence").notNull(),
    action: text("action").notNull(),
    payloadHash: text("payload_hash").notNull(),
    prevHash: text("prev_hash").notNull(),
    entryHash: text("entry_hash").notNull(),
    createdAtMs: integer("created_at_ms").notNull(),
  },
  (table) => [
    index("agent_audit_chain_tenant_seq_idx").on(table.tenantId, table.sequence),
    index("agent_audit_chain_tenant_created_idx").on(table.tenantId, table.createdAtMs),
  ],
);

/**
 * Intelligence substrate (#1976 step 0, issue #2288; ADR 0022
 * D-F). This schema MAPS the tables; it does not create them —
 * DDL authority lives in migration 0017
 * (src/data/migrationRunner.ts), and a test pins that this
 * mapping and that DDL agree on columns. All four families are
 * D1-native under the ratified R9 restatement: the trace family
 * and the work-item projection are append/upsert substrate the
 * loop reads; the proposal ledger is a state machine whose
 * transitions carry their gate as data; the registry/matrix is
 * a read model whose production writer is gate G-6 (unbuilt).
 */
export const agentTraceRecords = sqliteTable(
  "agent_trace_records",
  {
    id: text("id").primaryKey(),
    correlationId: text("correlation_id").notNull(),
    causationId: text("causation_id"),
    actingAgent: text("acting_agent").notNull(),
    principal: text("principal").notNull(),
    operation: text("operation").notNull(),
    outcomeCode: text("outcome_code").notNull(),
    latencyMs: integer("latency_ms"),
    costUnits: real("cost_units"),
    costDetailJson: text("cost_detail_json"),
    occurredAtMs: integer("occurred_at_ms").notNull(),
    createdAtMs: integer("created_at_ms").notNull(),
  },
  (table) => [
    index("agent_trace_records_correlation_idx").on(table.correlationId, table.occurredAtMs),
    index("agent_trace_records_agent_idx").on(table.actingAgent, desc(table.occurredAtMs)),
  ],
);

export const agentProposals = sqliteTable(
  "agent_proposals",
  {
    id: text("id").primaryKey(),
    title: text("title").notNull(),
    summary: text("summary").notNull(),
    proposerAgent: text("proposer_agent").notNull(),
    principal: text("principal").notNull(),
    state: text("state").notNull(),
    createdAtMs: integer("created_at_ms").notNull(),
    updatedAtMs: integer("updated_at_ms").notNull(),
  },
  (table) => [index("agent_proposals_state_idx").on(table.state, desc(table.updatedAtMs))],
);

export const agentProposalTransitions = sqliteTable(
  "agent_proposal_transitions",
  {
    id: text("id").primaryKey(),
    proposalId: text("proposal_id")
      .notNull()
      .references(() => agentProposals.id),
    fromState: text("from_state"),
    toState: text("to_state").notNull(),
    actor: text("actor").notNull(),
    gateRef: text("gate_ref"),
    createdAtMs: integer("created_at_ms").notNull(),
  },
  (table) => [
    index("agent_proposal_transitions_proposal_idx").on(table.proposalId, table.createdAtMs),
  ],
);

export const agentFleetRegistry = sqliteTable("agent_fleet_registry", {
  agentKey: text("agent_key").primaryKey(),
  className: text("class_name").notNull(),
  binding: text("binding").notNull(),
  instanceScheme: text("instance_scheme").notNull(),
  migrationTag: text("migration_tag"),
  operationsJson: text("operations_json").notNull(),
  identityJson: text("identity_json"),
  doSchemaVersion: integer("do_schema_version"),
  updatedAtMs: integer("updated_at_ms").notNull(),
});

export const agentConformanceCells = sqliteTable(
  "agent_conformance_cells",
  {
    agentKey: text("agent_key").notNull(),
    dimension: text("dimension").notNull(),
    status: text("status").notNull(),
    reference: text("reference"),
    updatedAtMs: integer("updated_at_ms").notNull(),
  },
  (t) => [primaryKey({ columns: [t.agentKey, t.dimension] })],
);

export const agentWorkItemEvents = sqliteTable(
  "agent_work_item_events",
  {
    source: text("source").notNull(),
    externalId: text("external_id").notNull(),
    kind: text("kind").notNull(),
    state: text("state").notNull(),
    actor: text("actor"),
    occurredAtMs: integer("occurred_at_ms").notNull(),
    payloadDigest: text("payload_digest").notNull(),
    createdAtMs: integer("created_at_ms").notNull(),
    updatedAtMs: integer("updated_at_ms").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.source, t.externalId] }),
    index("agent_work_item_events_kind_idx").on(t.kind, desc(t.occurredAtMs)),
  ],
);

/**
 * Data-provider platform (#1976 step 1, issue #2303; ADR 0022
 * D-0/D-I step 1). This schema MAPS the tables; it does not
 * create them — DDL authority lives in migration 0019
 * (src/data/migrationRunner.ts), and a test pins that this
 * mapping and that DDL agree on columns. The timestamp columns
 * are ISO-8601 TEXT by stated deviation (see the migration's
 * header): the platform record contract carries ISO strings.
 */
export const agentDataProviders = sqliteTable(
  "agent_data_providers",
  {
    id: text("id").primaryKey(),
    adapterKind: text("adapter_kind").notNull(),
    lifecycleState: text("lifecycle_state").notNull(),
    enabled: integer("enabled").notNull().default(0),
    precedence: integer("precedence").notNull(),
    credentialRef: text("credential_ref"),
    configJson: text("config_json").notNull().default("{}"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [index("agent_data_providers_precedence_idx").on(table.precedence)],
);

export const agentDataProviderRoutes = sqliteTable(
  "agent_data_provider_routes",
  {
    capability: text("capability").primaryKey(),
    primaryProviderId: text("primary_provider_id")
      .notNull()
      .references(() => agentDataProviders.id),
    gapFillProviderId: text("gap_fill_provider_id").references(() => agentDataProviders.id),
    minTier: text("min_tier").notNull().default("freemium"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("agent_data_provider_routes_primary_provider_id_fk_idx").on(table.primaryProviderId),
    index("agent_data_provider_routes_gap_fill_provider_id_fk_idx").on(table.gapFillProviderId),
  ],
);

export const agentDataCaptures = sqliteTable(
  "agent_data_captures",
  {
    id: text("id").primaryKey(),
    providerId: text("provider_id")
      .notNull()
      .references(() => agentDataProviders.id),
    capability: text("capability").notNull(),
    requestParamsJson: text("request_params_json").notNull().default("{}"),
    runId: text("run_id").notNull(),
    tenantId: text("tenant_id").notNull(),
    userLogin: text("user_login"),
    fetchedAt: text("fetched_at").notNull(),
    status: text("status").notNull(),
    rawKind: text("raw_kind"),
    rawBlobRef: text("raw_blob_ref"),
    rawByteSize: integer("raw_byte_size"),
    rawSha256: text("raw_sha256"),
    normalizedDigest: text("normalized_digest"),
    retentionClass: text("retention_class").notNull(),
    failureError: text("failure_error"),
    failureKind: text("failure_kind"),
    failureMessage: text("failure_message"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    foreignKey({
      name: "fk_agent_data_captures_user",
      columns: [table.tenantId, table.userLogin],
      foreignColumns: [users.tenantId, users.userLogin],
    })
      .onDelete("no action")
      .onUpdate("no action"),

    index("agent_data_captures_run_idx").on(table.tenantId, table.runId),
    index("agent_data_captures_provider_idx").on(table.tenantId, table.providerId),
    index("agent_data_captures_provider_id_fk_idx").on(table.providerId),
    index("agent_data_captures_tenant_id_user_login_fk_idx").on(table.tenantId, table.userLogin),
  ],
);

/**
 * IV history (#1976 step 2, issue #2337; ADR 0022 D-I step 2).
 * This schema MAPS the table; it does not create it — DDL
 * authority lives in migration 0020 (src/data/migrationRunner
 * .ts), and a test pins that this mapping and that DDL agree
 * on columns. The family's only tenant-free table: keyed
 * (symbol, date), first-write-wins. Dates are ISO TEXT (the
 * record contract's own shape — IvHistoryRecord.date is an ISO
 * day string), mirroring the DO table's columns exactly.
 */
export const agentIvHistory = sqliteTable(
  "agent_iv_history",
  {
    symbol: text("symbol").notNull(),
    date: text("date").notNull(),
    atmIv: real("atm_iv").notNull(),
    spot: real("spot").notNull(),
    expiryDate: text("expiry_date").notNull(),
    dte: integer("dte").notNull(),
    collectedAt: text("collected_at").notNull(),
    /** Issue #3326: broker whose chain produced the observation (migration 0045). */
    broker: text("broker").notNull().default("etrade"),
  },
  (table) => [
    primaryKey({ columns: [table.symbol, table.date] }),

    index("agent_iv_history_symbol_date_idx").on(table.symbol, desc(table.date)),
  ],
);

/**
 * Issue #6926 (migration 0099) — the options-discovery scan runs
 * on D1. Column-for-column mirror of the DO table
 * (mas_opportunity_scans) so the D1 adapter carries the same row
 * shape as the DO adapter; the DDL authority is migration 0099.
 * The table starts EMPTY: no backfill from the DO store — new
 * runs write here natively, old DO rows stay where they are.
 */
export const opportunityScans = sqliteTable(
  "mas_opportunity_scans",
  {
    id: text("id").primaryKey(),
    generatedAt: text("generated_at").notNull(),
    mode: text("mode").notNull(),
    modelVersion: text("model_version").notNull(),
    userLogin: text("user_login"),
    scheduleId: text("schedule_id").references(() => unifiedSchedules.id),
    asyncJobId: text("async_job_id").references(() => agentAsyncJobs.jobId),
    workflowId: text("workflow_id"),
    summaryJson: text("summary_json").notNull(),
    resultJson: text("result_json").notNull(),
    tenantId: text("tenant_id").references(() => tenants.id),
  },
  (table) => [
    foreignKey({
      name: "fk_mas_opportunity_scans_user_login",
      columns: [table.tenantId, table.userLogin],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
    index("idx_mas_opportunity_scans_generated_at").on(desc(table.generatedAt)),
    index("idx_mas_opportunity_scans_schedule_id").on(table.scheduleId),
    index("idx_mas_opportunity_scans_async_job_id").on(table.asyncJobId),
    index("idx_mas_opportunity_scans_tenant_id").on(table.tenantId),
    index("idx_mas_opportunity_scans_tenant_user_login").on(table.tenantId, table.userLogin),
  ],
);

/**
 * Issue #6926 (migration 0100) — the options-discovery scheduled
 * runs on D1. Column-for-column mirror of the DO table
 * (mas_discovery_runs) so the D1 adapter carries the same row
 * shape as the DO adapter; the DDL authority is migration 0100.
 * The table starts EMPTY: no backfill from the DO store — new
 * runs write here natively, old DO rows stay where they are.
 * This is the table the Discovery panel's Refresh reads
 * (GET /api/etrade/options/discovery-runs): the live
 * "Cannot read properties of undefined (reading 'exec')" crash
 * was the DO adapter running with an undefined sql handle.
 */
export const discoveryRuns = sqliteTable(
  "mas_discovery_runs",
  {
    id: text("id").primaryKey(),
    createdAt: text("created_at").notNull(),
    status: text("status").notNull(),
    userLogin: text("user_login"),
    summaryJson: text("summary_json").notNull(),
    runJson: text("run_json").notNull(),
    tenantId: text("tenant_id").references(() => tenants.id),
  },
  (table) => [
    foreignKey({
      name: "fk_mas_discovery_runs_user_login",
      columns: [table.tenantId, table.userLogin],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
    index("idx_mas_discovery_runs_created_at").on(desc(table.createdAt)),
    index("idx_mas_discovery_runs_tenant_id").on(table.tenantId),
    index("idx_mas_discovery_runs_tenant_user_login").on(table.tenantId, table.userLogin),
  ],
);

/**
 * Issue #2345 (#1976 step 3a) — the marketplace tables, moved
 * from per-DO mas_* storage to the shared D1 database
 * (migration 0021). Column-for-column mirrors of the DO tables
 * (mas_categories / mas_referrals / mas_ads / mas_external_ads)
 * so the same records flow over both residencies; the DDL
 * authority is migration 0021 and a parity pin holds the two
 * together.
 */
export const agentCategories = sqliteTable("agent_categories", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull(),
  description: text("description").notNull(),
  icon: text("icon").notNull(),
  isActive: integer("is_active").default(1),
  sortOrder: integer("sort_order").default(0),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const agentReferrals = sqliteTable("agent_referrals", {
  id: text("id").primaryKey(),
  userLogin: text("session_id").notNull(),
  title: text("title").notNull(),
  url: text("url").notNull(),
  category: text("category").notNull(),
  rewardText: text("reward_text").notNull(),
  clicks: integer("clicks").default(0),
  signups: integer("signups").default(0),
  createdAt: text("created_at").notNull(),
});

export const agentAds = sqliteTable("agent_ads", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  tagline: text("tagline").notNull(),
  sponsor: text("sponsor").notNull(),
  badge: text("badge").notNull(),
  url: text("url").notNull(),
  ctaText: text("cta_text").notNull(),
  accentColor: text("accent_color").notNull(),
  impressions: integer("impressions").default(0),
  clicks: integer("clicks").default(0),
  createdAt: text("created_at").notNull(),
});

export const agentExternalAds = sqliteTable("agent_external_ads", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  network: text("network").notNull(),
  placement: text("placement").notNull(),
  title: text("title").notNull(),
  tagline: text("tagline").notNull(),
  ctaText: text("cta_text").notNull(),
  targetUrl: text("target_url").notNull(),
  bannerImageUrl: text("banner_image_url"),
  cpmRate: real("cpm_rate").default(15.0),
  cpcRate: real("cpc_rate").default(1.25),
  impressions: integer("impressions").default(0),
  clicks: integer("clicks").default(0),
  earnings: real("earnings").default(0.0),
  isActive: integer("is_active").default(1),
  createdAt: text("created_at").notNull(),
});

/**
 * D1 regularization (#1976 step 4f, issue #2362; ADR 0022
 * D-A consequences). These five tables were self-created at
 * runtime by their modules (step-4 audit R-8); migration 0022
 * is now their DDL authority and this schema MAPS them — it
 * does not create them. A parity pin holds each mapping and
 * the 0022 DDL together on columns, and a shape pin holds
 * both against the shapes the legacy self-create produced.
 * Table names keep their runtime names (no agent_ prefix):
 * the regularization versions the existing tables in place —
 * renaming would orphan live data for zero behaviour gain.
 */
export const quoteSourceSetting = sqliteTable("quote_source_setting", {
  id: integer("id").primaryKey(),
  source: text("source").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const unifiedScheduleSettings = sqliteTable("unified_schedule_settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const resourceSqlOps = sqliteTable("resource_sql_ops", {
  tsMs: integer("ts_ms").notNull(),
  ns: text("ns").notNull(),
  op: text("op").notNull(),
  rowsRead: integer("rows_read").notNull(),
  rowsWritten: integer("rows_written").notNull(),
  caller: text("caller"),
  trigger: text("trigger"),
  statement: text("statement"),
  tenantId: text("tenant_id").references(() => tenants.id),
  runId: text("run_id"),
  sessionRef: text("session_ref"),
});

export const resourceDailyRollups = sqliteTable(
  "resource_daily_rollups",
  {
    day: text("day").notNull(),
    ns: text("ns").notNull(),
    op: text("op").notNull(),
    caller: text("caller").notNull(),
    trigger: text("trigger").notNull(),
    ops: integer("ops").notNull(),
    rowsRead: integer("rows_read").notNull(),
    rowsWritten: integer("rows_written").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.day, table.ns, table.op, table.caller, table.trigger] }),
  ],
);

export const resourceAlertState = sqliteTable(
  "resource_alert_state",
  {
    budget: text("budget").notNull(),
    day: text("day").notNull(),
    alertedAt: integer("alerted_at").notNull(),
    delivered: integer("delivered").notNull(),
    note: text("note"),
  },
  (table) => [primaryKey({ columns: [table.budget, table.day] })],
);

export const resourceComparisonReports = sqliteTable("resource_comparison_reports", {
  day: text("day").primaryKey(),
  generatedAt: integer("generated_at").notNull(),
  reportJson: text("report_json").notNull(),
});

/**
 * Issue #2428 (Agent Mesh S17, G13a) — one row per recorded
 * mesh trace hop. The (trace_id, span_id) primary key is the
 * recording idempotency rule (durable replay converges).
 * tenant_id is nullable by design: a hop emitted at a boundary
 * with no tenant scope records null, never a fabricated tenant
 * (the #1743 scope rule). DDL lives in MIGRATION_0023.
 */
export const agentMeshTraceHops = sqliteTable(
  "agent_mesh_trace_hops",
  {
    traceId: text("trace_id").notNull(),
    spanId: text("span_id").notNull(),
    parentSpanId: text("parent_span_id"),
    kind: text("kind").notNull(),
    operation: text("operation").notNull(),
    timestampMs: integer("timestamp_ms").notNull(),
    tenantId: text("tenant_id"),
    caller: text("caller"),
    agentName: text("agent_name"),
    jobId: text("job_id"),
    note: text("note"),
  },
  (table) => [
    primaryKey({ columns: [table.traceId, table.spanId] }),

    index("agent_mesh_trace_hops_trace_idx").on(table.traceId, table.timestampMs),
  ],
);

/**
 * Issue #2439 (Agent Mesh S18, G13b) — one row per scored
 * golden-task result. The (run_id, task_id) primary key is the
 * recording idempotency rule (the first record of a run wins).
 * Facts and failures are JSON text: scalar evidence only (codes,
 * ids, counts, booleans) — never payloads or free text from a
 * door response. DDL lives in MIGRATION_0024.
 */
export const agentMeshEvalResults = sqliteTable(
  "agent_mesh_eval_results",
  {
    runId: text("run_id").notNull(),
    taskId: text("task_id").notNull(),
    door: text("door").notNull(),
    className: text("class_name").notNull(),
    seq: integer("seq").notNull(),
    passed: integer("passed").notNull(),
    outcome: text("outcome").notNull(),
    refusalCode: text("refusal_code"),
    failuresJson: text("failures_json").notNull(),
    traceId: text("trace_id"),
    traceHopKindsJson: text("trace_hop_kinds_json"),
    traceComplete: integer("trace_complete"),
    factsJson: text("facts_json").notNull(),
    startedAtMs: integer("started_at_ms").notNull(),
    durationMs: integer("duration_ms").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.runId, table.taskId] }),

    index("agent_mesh_eval_results_task_idx").on(table.taskId, table.startedAtMs),
  ],
);

/**
 * Issue #2460 (Agent Mesh S19, G13c) — one row per RSI proposal
 * record drafted by the proposal pipeline. Evidence refs and the
 * evidence-bar verdict are JSON text: scalar evidence only (run
 * ids, trace ids, counts, codes) — never payloads. The proposal
 * text fields are the pipeline's own drafted prose (problem,
 * change, expected effect, falsification criterion), not door
 * output. DDL lives in MIGRATION_0025.
 */
export const agentMeshProposals = sqliteTable(
  "agent_mesh_proposals",
  {
    id: text("id").primaryKey(),
    signalKey: text("signal_key").notNull(),
    title: text("title").notNull(),
    problem: text("problem").notNull(),
    proposedChange: text("proposed_change").notNull(),
    expectedEffect: text("expected_effect").notNull(),
    falsificationCriterion: text("falsification_criterion").notNull(),
    evidenceRefsJson: text("evidence_refs_json").notNull(),
    state: text("state").notNull(),
    barVerdictJson: text("bar_verdict_json"),
    filedIssueNumber: integer("filed_issue_number"),
    filedIssueUrl: text("filed_issue_url"),
    createdAtMs: integer("created_at_ms").notNull(),
    updatedAtMs: integer("updated_at_ms").notNull(),
  },
  (table) => [
    index("agent_mesh_proposals_signal_idx").on(table.signalKey, table.createdAtMs),
    index("agent_mesh_proposals_state_idx").on(table.state, table.createdAtMs),
  ],
);

/**
 * Phase 5 Slice 1 (issue #2000) — one row per persisted
 * terminal drop, plus the single depth-incident row. The
 * envelope is JSON text (parse before reading fields); the
 * replay mark is the guarded claim (replayed_at_ms NULL
 * guard + replay_token check). DDL lives in MIGRATION_0033.
 */
export const agentDeadLetterRecords = sqliteTable("agent_dead_letter_records", {
  id: text("id").primaryKey(),
  queue: text("queue").notNull(),
  reason: text("reason").notNull(),
  messageId: text("message_id"),
  runId: text("run_id"),
  unitId: text("unit_id"),
  actorLogin: text("actor_login"),
  actorKind: text("actor_kind"),
  subscriber: text("subscriber"),
  detail: text("detail"),
  envelopeJson: text("envelope_json"),
  createdAtMs: integer("created_at_ms").notNull(),
  replayedAtMs: integer("replayed_at_ms"),
  replayOutcome: text("replay_outcome"),
  replayToken: text("replay_token"),
});

export const dlqDepthState = sqliteTable("dlq_depth_state", {
  id: text("id").primaryKey(),
  alertedAtMs: integer("alerted_at_ms"),
  depthAtAlert: integer("depth_at_alert"),
  claimToken: text("claim_token"),
});

/** Phase 5 Slice 2 (#2000) — durable breaker state, one row per provider. */
export const agentBreakerState = sqliteTable("agent_breaker_state", {
  providerId: text("provider_id").primaryKey(),
  state: text("state").notNull(),
  consecutiveFailures: integer("consecutive_failures").notNull(),
  openedAtMs: integer("opened_at_ms"),
  lastFailureAtMs: integer("last_failure_at_ms"),
  totalCalls: integer("total_calls").notNull(),
  totalSuccesses: integer("total_successes").notNull(),
  totalFailures: integer("total_failures").notNull(),
  totalTrips: integer("total_trips").notNull(),
  totalFallbacks: integer("total_fallbacks").notNull(),
  totalRejected: integer("total_rejected").notNull(),
  transitionSeq: integer("transition_seq").notNull(),
  updatedAtMs: integer("updated_at_ms").notNull(),
});

/** Phase 5 Slice 2 (#2000) — trip-alert claims, one row per transition id. */
export const breakerTripAlerts = sqliteTable("breaker_trip_alerts", {
  transitionId: text("transition_id").primaryKey(),
  alertedAtMs: integer("alerted_at_ms"),
  claimToken: text("claim_token"),
});

/**
 * Pipeline J1 (#3534, ORM conformance #3548) — the job pipeline's
 * contribution to the foundation: job definitions, one row per
 * job id. The definition persists as whole JSON (it is a
 * configuration value, resolved by the config layer); name and
 * version ride as columns for listing. DDL authority:
 * migration 0046. Timestamps are ISO text — residency parity
 * with the authoritative DO table (the pipeline's records are
 * ISO-timestamped end to end), not the epoch-ms projection
 * convention.
 */
export const jobPipelineDefinitions = sqliteTable("job_pipeline_definitions", {
  jobId: text("job_id").primaryKey(),
  name: text("name").notNull(),
  definitionJson: text("definition_json").notNull(),
  version: integer("version").notNull(),
  updatedAt: text("updated_at").notNull(),
});

/**
 * Pipeline J1 (#3534, #3548) — live job instance state, one row
 * per job id: management state, the resume-cursor view, and the
 * stage-runner checkpoint ledger (#3549). DDL: migration 0046;
 * `run_schedule_id` (#3310) arrives via D1 migration 0059 and
 * the DO probed additive column in ensureSchema; `run_kind` +
 * `run_origin_id` (#4767) arrive via D1 migration 0071 and the
 * DO probed additive columns in ensureSchema.
 */
/**
 * Issue #5865 — the append-only definition history that historical replay
 * (#4467) needs. `job_pipeline_definitions` keeps ONE row per job (its
 * current definition); this table keeps every version ever saved, so a past
 * run's configuration can be resolved after a reconfigure. `id` is the
 * surrogate `${jobId}:${version}` key the ORM Repository core addresses.
 */
export const jobPipelineDefinitionVersions = sqliteTable(
  "job_pipeline_definition_versions",
  {
    jobId: text("job_id")
      .notNull()
      .references(() => jobPipelineDefinitions.jobId),
    version: integer("version").notNull(),
    definitionJson: text("definition_json").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    primaryKey({
      columns: [table.jobId, table.version],
    }),
  ],
);

export const jobPipelineInstances = sqliteTable(
  "job_pipeline_instances",
  {
    jobId: text("job_id").notNull(),
    /** Issue #6117 (S3 key atomization) — the run key for run-per-row mode; "" (empty string) is the defined domain value for management rows (a management row has no run key). Part of the composite PK (job_id, run_key). */
    runKey: text("run_key").notNull().default(""),
    state: text("state").notNull(),
    desiredState: text("desired_state").notNull(),
    currentRunId: text("current_run_id"),
    runStartedAt: text("run_started_at"),
    runTrigger: text("run_trigger"),
    runKind: text("run_kind"),
    runOriginId: text("run_origin_id"),
    runScheduleId: text("run_schedule_id").references(() => unifiedSchedules.id),
    runAsyncJobId: text("run_async_job_id").references(() => agentAsyncJobs.jobId),
    runWorkflowInstanceId: text("run_workflow_instance_id"),
    /** Issue #5887 — the definition version this run was dispatched with. */
    runDefinitionVersion: integer("run_definition_version"),
    /** Issue #6557 — the broker/provider/mode provenance the firing schedule
     *  payload carried (JSON; null = no payload provenance, never inferred). */
    runProvenanceJson: text("run_provenance_json"),
    checkpointJson: text("checkpoint_json"),
    stageCheckpointJson: text("stage_checkpoint_json"),
    stageDesiredJson: text("stage_desired_json"),
    lastError: text("last_error"),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    primaryKey({
      columns: [table.jobId, table.runKey],
    }),
    foreignKey({
      name: "fk_job_pipeline_instances_def_version",
      columns: [table.jobId, table.runDefinitionVersion],
      foreignColumns: [jobPipelineDefinitionVersions.jobId, jobPipelineDefinitionVersions.version],
    }),
    index("idx_job_pipeline_instances_run_async_job_id").on(table.runAsyncJobId),
    index("idx_job_pipeline_instances_run_schedule_id").on(table.runScheduleId),
  ],
);

/**
 * Pipeline J1 (#3534, #3548) — persisted step hand-off artifacts,
 * one row per (run, artifact key); the PRIMARY KEY is the composite
 * (run_id, artifact_key) (#6117 key atomization — the encoded
 * `runId<separator>artifactKey` id is gone). DDL: migration 0046.
 */
export const jobPipelineArtifacts = sqliteTable(
  "job_pipeline_artifacts",
  {
    runId: text("run_id").notNull(),
    artifactKey: text("artifact_key").notNull(),
    valueJson: text("value_json").notNull(),
  },
  (table) => [
    primaryKey({
      columns: [table.runId, table.artifactKey],
    }),
  ],
);

/**
 * Pipeline J1 (#3534, #3548) — terminal job run records, the
 * #2964/#3121 run-record family's table (system column carries
 * "job-pipeline" for pipeline runs). Until this mapping the
 * family lived only in its DO adapter's DDL; the D1 residency
 * the workflow substrate needs is declared here, with the
 * (job_id, started DESC, id DESC) history index in the DDL.
 * Timestamps are ISO text — the record family's own shape.
 * DDL: migration 0047; `kind` + `origin_run_id` (#4767) arrive
 * via D1 migration 0072 and the DO probed additive columns in
 * ensureTable.
 */
/**
 * Issue #6028/#6202 — the D1 mirror of the DO stage rows. One terminal row
 * per executed stage; unique on (run_id, stage_id) so the mirror's upsert has
 * a conflict target. `tenant_id` is the projection stamp (null on an
 * engine-written row, exactly as job_run_records carries it).
 */
export const jobStageEvents = sqliteTable(
  "job_stage_events",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    eventKey: text("event_key").notNull().unique(),
    claimKey: text("claim_key").notNull(),
    runId: text("run_id").notNull(),
    jobId: text("job_id")
      .notNull()
      .references(() => jobPipelineDefinitions.jobId),
    stageId: text("stage_id").notNull(),
    unitId: text("unit_id"),
    action: text("action").notNull(),
    at: text("at").notNull(),
    startedAt: text("started_at"),
    endedAt: text("ended_at"),
    detail: text("detail"),
    stageStatus: text("stage_status"),
    durationMs: integer("duration_ms"),
    unitCount: integer("unit_count"),
    failedUnitCount: integer("failed_unit_count"),
    resultRef: text("result_ref"),
    definitionVersion: integer("definition_version"),
    tenantId: text("tenant_id").references(() => tenants.id),
  },
  (table) => [
    foreignKey({
      name: "fk_job_stage_events_def_version",
      columns: [table.jobId, table.definitionVersion],
      foreignColumns: [jobPipelineDefinitionVersions.jobId, jobPipelineDefinitionVersions.version],
    }),
    uniqueIndex("job_stage_events_run_stage_idx").on(table.runId, table.stageId),
    index("job_stage_events_job_id_fk_idx").on(table.jobId),
    index("idx_job_stage_events_run").on(table.runId),
    index("idx_job_stage_events_tenant_id").on(table.tenantId),
  ],
);

export const jobRunRecords = sqliteTable(
  "job_run_records",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    system: text("system").notNull(),
    jobId: text("job_id")
      .notNull()
      .references(() => jobPipelineDefinitions.jobId),
    operation: text("operation").notNull(),
    started: text("started").notNull(),
    finished: text("finished").notNull(),
    outcome: text("outcome").notNull(),
    triggeredBy: text("triggered_by").notNull(),
    triggerText: text("trigger_text"),
    scheduleId: text("schedule_id"),
    asyncJobId: text("async_job_id"),
    workflowId: text("workflow_id"),
    kind: text("kind"),
    originRunId: text("origin_run_id"),
    /** Issue #5887 — the definition version the run executed (null = pre-retention row). */
    definitionVersion: integer("definition_version"),
    /** Issue #6557 — the #3655 provenance fields, now on D1 too (null = no
     *  firing-payload provenance; the DO table has carried them since #3655). */
    brokerId: text("broker_id"),
    dataProviderId: text("data_provider_id"),
    mode: text("mode"),
    modeSource: text("mode_source"),
    /** Issue #6099 — the owning tenant of a projected row (null = engine-written, never projected).
     *  S1 FK-spine column (#6115): REFERENCES tenants(id); NOT NULL from migration 0109. */
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    /** Issue #6101 — the platform the run executed on (Q7; null =
     *  pre-cutover row, never backfilled). S1 FK-spine column (#6115):
     *  REFERENCES platforms(id); NOT NULL from migration 0109. */
    platformId: text("platform_id")
      .notNull()
      .references(() => platforms.id),
    /** Issue #6101 — the user the run executed for (Q7; null =
     *  pre-cutover row, never backfilled). S1 FK-spine column (#6115):
     *  (tenant_id, user_id) REFERENCES users(tenant_id, user_login). */
    userId: text("user_id"),
    /** Issue #6101 — the session the run executed in (Q7; null =
     *  pre-cutover row, never backfilled). S1 FK-spine column (#6115):
     *  REFERENCES iaaa_sessions(id) (the session master, migration 0096). */
    sessionId: text("session_id").references(() => iaaaSessions.id),
    /** Issue #6101 — the correlation id carried with the run (Q8;
     *  plain column, stamped nowhere else; null = no correlation). */
    correlationId: text("correlation_id"),
    /** Issue #6101 — the trace id carried with the run (Q8; plain
     *  column, stamped nowhere else; null = no trace). */
    traceId: text("trace_id"),
    /** Issue #6099 — when the row landed via the projector (null = engine-written). */
    projectedAtMs: integer("projected_at_ms"),
    /** Issue #5102 (F5 of #5094) — the binding tuple the run executed against (null = pre-F5 row, never backfilled). */
    accountType: text("account_type"),
    accountId: text("account_id"),
    bindingScope: text("binding_scope"),
    bindingSource: text("binding_source"),
    /** Issue #6006 — the outcome facts a folded mas_job_outcomes row
     *  carries (null = the row predates the fold or is not an outcome
     *  fold). coded_error is the coded error, distinct from the
     *  free-text error_text; origin is the outcome's origin label,
     *  distinct from origin_run_id (the #4767 retry lineage). */
    codedError: text("coded_error"),
    origin: text("origin"),
    scanned: integer("scanned"),
    matched: integer("matched"),
    deliveryStatesJson: text("delivery_states_json"),
    pdfKey: text("pdf_key"),
    xlsxKey: text("xlsx_key"),
    csvKey: text("csv_key"),
    reportUrl: text("report_url"),
    /** Issue #6734 — the rule references the run executed (JSON array
     * of { ruleId, ruleVersion, parameters }; null = the run recorded
     * before the catalog named its rules) and the bars it read: the
     * artifact's asOf + whether it was stale at read time. */
    rulesJson: text("rules_json"),
    barsAsOf: text("bars_as_of"),
    barsStale: integer("bars_stale"),
    errorText: text("error_text"),
    detail: text("detail"),
    descriptor: text("descriptor"),
    artifactRefsJson: text("artifact_refs_json"),
  },
  (table) => [
    foreignKey({
      name: "fk_job_run_records_user",
      columns: [table.tenantId, table.userId],
      foreignColumns: [users.tenantId, users.userLogin],
    })
      .onDelete("no action")
      .onUpdate("no action"),

    index("job_run_records_job_idx").on(table.jobId, desc(table.started), desc(table.id)),
    index("job_run_records_recent_idx").on(desc(table.started), desc(table.id)),
    uniqueIndex("job_run_records_identity_idx").on(table.jobId, table.started, table.finished),
    index("job_run_records_binding_idx").on(table.accountId, desc(table.started), desc(table.id)),
    index("job_run_records_platform_id_fk_idx").on(table.platformId),
    index("job_run_records_tenant_id_user_id_fk_idx").on(table.tenantId, table.userId),
    index("job_run_records_session_id_fk_idx").on(table.sessionId),
  ],
);

/**
 * Issue #7146 (Gap 4b, migration 0110) — the D1 home of the
 * report-confirmation holds (`mas_report_confirmations`, same
 * columns as the DO table). The DO table is frozen and unread;
 * new holds write here natively via the D1 adapter.
 */
export const agentReportConfirmations = sqliteTable(
  "mas_report_confirmations",
  {
    id: text("id").primaryKey(),
    kind: text("kind").notNull(),
    payloadJson: text("payload_json").notNull(),
    status: text("status").notNull(),
    createdAt: text("created_at").notNull(),
    decidedAt: text("decided_at"),
    decidedBy: text("decided_by"),
    reportId: text("report_id"),
    createdBy: text("created_by"),
    tenantId: text("tenant_id").references(() => tenants.id),
  },
  (table) => [
    foreignKey({
      name: "fk_mas_report_confirmations_created_by",
      columns: [table.tenantId, table.createdBy],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
    foreignKey({
      name: "fk_mas_report_confirmations_decided_by",
      columns: [table.tenantId, table.decidedBy],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
    foreignKey({
      name: "fk_mas_report_confirmations_report",
      columns: [table.tenantId, table.reportId],
      foreignColumns: [agentReportIdentities.tenantId, agentReportIdentities.reportId],
    }),
    index("mas_report_confirmations_created_at_idx").on(desc(table.createdAt)),
    index("mas_report_confirmations_report_id_idx").on(table.reportId, desc(table.createdAt)),
    index("idx_mas_report_confirmations_tenant_id").on(table.tenantId),
    index("idx_mas_report_confirmations_tenant_created_by").on(table.tenantId, table.createdBy),
    index("idx_mas_report_confirmations_tenant_decided_by").on(table.tenantId, table.decidedBy),
    index("idx_mas_report_confirmations_tenant_report").on(table.tenantId, table.reportId),
  ],
);

/**
 * Issue #7223 (#6935 S7 pre-work, migration 0112) — the D1 home of
 * the autopilot envelope (`mas_autopilot`, same columns as the DO
 * table). One server-owned KV row: the envelope (running, kill
 * switch, limits, daily order budget, peak equity) as a JSON blob.
 * The table starts EMPTY: no backfill — on first D1 cutover the live
 * envelope resets to defaults until the operator re-applies it.
 */
export const agentAutopilotState = sqliteTable("mas_autopilot", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: text("updated_at").notNull(),
});

/**
 * Issue #7223 (#6935 S7 pre-work, migration 0112) — the D1 home of
 * the signed policy-verdict ledger (`mas_policy_verdicts`, same 26
 * columns as the DO table, binding columns included). Append-only.
 * The table starts EMPTY: no backfill — the control center shows no
 * recent verdicts until new evaluations record.
 */
export const agentPolicyVerdicts = sqliteTable(
  "mas_policy_verdicts",
  {
    id: text("id").primaryKey(),
    sessionId: text("session_id").notNull(),
    symbol: text("symbol").notNull(),
    action: text("action").notNull(),
    quantity: real("quantity").notNull(),
    notional: real("notional"),
    mode: text("mode").notNull(),
    dryRun: integer("dry_run").notNull().default(0),
    passed: integer("passed").notNull(),
    executionAllowed: integer("execution_allowed").notNull(),
    requiresApproval: integer("requires_approval").notNull(),
    bindingRule: text("binding_rule"),
    detail: text("detail").notNull(),
    limitsJson: text("limits_json").notNull(),
    projectionsJson: text("projections_json").notNull(),
    findingsJson: text("findings_json").notNull(),
    signature: text("signature").notNull(),
    signingKeyId: text("signing_key_id").notNull(),
    proposerDid: text("proposer_did").notNull(),
    authorizerDid: text("authorizer_did").notNull(),
    createdAt: text("created_at").notNull(),
    broker: text("broker"),
    accountType: text("account_type"),
    accountId: text("account_id"),
    bindingScope: text("binding_scope"),
    bindingSource: text("binding_source"),
  },
  (table) => [index("idx_mas_policy_verdicts_created").on(desc(table.createdAt))],
);

/**
 * Issue #4116 — the D1 projection of the DO mas_async_jobs ledger.
 * One row per async job (natural key job_id), mirroring the DO
 * columns the Workflow Runs read consumes, plus the tenant that
 * owns the projection and the twin link. The DO row stays
 * authoritative; this table is the projection — a failed
 * projection never fails the DO write, and a stale projection
 * write never overwrites a newer row (the adapter's conditional
 * upsert compares updated_at). Timestamps stay ISO text, the
 * async-job family's own shape; projectedAtMs is when this D1
 * row was last written by the projector.
 */
export const agentAsyncJobs = sqliteTable(
  "agent_async_jobs",
  {
    jobId: text("job_id").primaryKey(),
    tenantId: text("tenant_id").notNull(),
    sessionId: text("session_id").notNull(),
    capability: text("capability").notNull(),
    displayName: text("display_name").notNull(),
    status: text("status").notNull(),
    payloadJson: text("payload_json").notNull(),
    resultJson: text("result_json"),
    responseStatus: text("response_status"),
    error: text("error"),
    errorCode: text("error_code"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    startedAt: text("started_at"),
    completedAt: text("completed_at"),
    parentJobId: text("parent_job_id"),
    jobKind: text("job_kind"),
    channel: text("channel"),
    notBefore: text("not_before"),
    stage: text("stage"),
    /** S1 (#6115, item 5) — a per-submission correlation UUID minted by
     *  the queue, NOT a chain identity: no FK is declared on this column. */
    chainId: text("chain_id"),
    stuckAlertedAt: text("stuck_alerted_at"),
    trigger: text("trigger"),
    triggeredBy: text("triggered_by"),
    scheduleId: text("schedule_id"),
    lastActivityAt: text("last_activity_at"),
    projectedAtMs: integer("projected_at_ms").notNull(),
  },
  (table) => [
    // S1 (#6115, row 28) — the self-FK is table-level, not a column
    // `.references()`: the column form references the table variable
    // inside its own initializer and tsc rejects it (TS7022); the
    // callback's `table` parameter names the same columns without
    // the self-reference. The emitted DDL is the same named
    // CONSTRAINT the 0109 migration declares.
    foreignKey({
      name: "fk_agent_async_jobs_parent_job_id",
      columns: [table.parentJobId],
      foreignColumns: [table.jobId],
    })
      .onDelete("no action")
      .onUpdate("no action"),

    index("agent_async_jobs_tenant_idx").on(table.tenantId, desc(table.createdAt)),
    index("agent_async_jobs_parent_job_id_fk_idx").on(table.parentJobId),
  ],
);

/**
 * Issue #3185 (bridge slice) — the D1 mirror of usage_events: the
 * ONE queryable tenant surface across the split DOs. Same columns
 * as the DO table plus source_instance (which DO instance
 * projected the row) and projected_at (ISO text, when it landed
 * here). Rows are immutable once projected, except the backfill's
 * NULL-tenant stamp (a write-time NULL filled from the paid
 * transaction's login). The DO table stays authoritative.
 */
export const agentUsageEvents = sqliteTable(
  "agent_usage_events",
  {
    id: text("id").primaryKey(),
    userLogin: text("user_login").notNull(),
    runId: text("run_id").notNull(),
    category: text("category").notNull(),
    createdAt: text("created_at").notNull(),
    detailJson: text("detail_json"),
    tenantId: text("tenant_id").references(() => tenants.id),
    sourceInstance: text("source_instance"),
    projectedAt: text("projected_at").notNull(),
  },
  (table) => [
    index("agent_usage_events_tenant_idx").on(table.tenantId, desc(table.createdAt)),
    index("agent_usage_events_user_idx").on(table.userLogin, desc(table.createdAt)),
  ],
);

/**
 * Pipeline J3 (#3536) — the enriched-dataset store's table: one
 * row per enrich run, keyed by enrich job id (the derived
 * product's precise identity — no (source, dataset) bucket
 * sharing). The full artifact rides in artifact_json (the
 * feed-dataset family's pattern); status and row count are
 * denormalized columns so latestUsable can filter without
 * parsing every row. The migration's DDL also carries the
 * (job_id, created_at DESC, id DESC) history index.
 * Timestamps are ISO text — residency parity with the feed
 * family's records. DDL authority: migration 0051.
 */
export const jobEnrichedDatasets = sqliteTable(
  "job_enriched_datasets",
  {
    id: text("id").primaryKey(),
    createdAt: text("created_at").notNull(),
    jobId: text("job_id")
      .notNull()
      .references(() => jobPipelineDefinitions.jobId),
    feedJobId: text("feed_job_id")
      .notNull()
      .references(() => jobPipelineDefinitions.jobId),
    sourceId: text("source_id")
      .notNull()
      .references(() => agentDataProviders.id),
    dataset: text("dataset").notNull(),
    runId: text("run_id").notNull(),
    status: text("status").notNull(),
    asOf: text("as_of").notNull(),
    rowsPersisted: integer("rows_persisted").notNull(),
    artifactJson: text("artifact_json").notNull(),
  },
  (table) => [
    index("idx_job_enriched_datasets_job").on(table.jobId, desc(table.createdAt), desc(table.id)),
    index("idx_job_enriched_datasets_job_id").on(table.jobId),
    index("idx_job_enriched_datasets_feed_job_id").on(table.feedJobId),
    index("idx_job_enriched_datasets_source_id").on(table.sourceId),
  ],
);

/**
 * Pipeline J4 (#3537) — the analyzed-dataset store's table: one
 * row per analyze run, keyed by analyze job id (the analysis
 * product's precise identity — no (source, dataset) bucket
 * sharing). The full artifact rides in artifact_json (the
 * feed/enriched families' pattern); status and row count are
 * denormalized columns so latestUsable can filter without
 * parsing every row. The migration's DDL also carries the
 * (job_id, created_at DESC, id DESC) history index.
 * Timestamps are ISO text — residency parity with the feed
 * family's records. DDL authority: migration 0052.
 */
export const jobAnalyzedDatasets = sqliteTable(
  "job_analyzed_datasets",
  {
    id: text("id").primaryKey(),
    createdAt: text("created_at").notNull(),
    jobId: text("job_id")
      .notNull()
      .references(() => jobPipelineDefinitions.jobId),
    enrichJobId: text("enrich_job_id")
      .notNull()
      .references(() => jobPipelineDefinitions.jobId),
    sourceId: text("source_id")
      .notNull()
      .references(() => agentDataProviders.id),
    dataset: text("dataset").notNull(),
    runId: text("run_id").notNull(),
    status: text("status").notNull(),
    asOf: text("as_of").notNull(),
    rowsPersisted: integer("rows_persisted").notNull(),
    artifactJson: text("artifact_json").notNull(),
  },
  (table) => [
    index("idx_job_analyzed_datasets_job").on(table.jobId, desc(table.createdAt), desc(table.id)),
    index("idx_job_analyzed_datasets_job_id").on(table.jobId),
    index("idx_job_analyzed_datasets_enrich_job_id").on(table.enrichJobId),
    index("idx_job_analyzed_datasets_source_id").on(table.sourceId),
  ],
);

/**
 * Pipeline J5 (#3538) — the generated-dataset store's table:
 * one row per generate run, keyed by generate job id (the
 * generation product's precise identity). The full artifact
 * rides in artifact_json (the feed/enriched/analyzed families'
 * pattern); status and the generated-format count are
 * denormalized columns so latestUsable can filter without
 * parsing every row (rows_persisted carries the count of
 * format bodies the run generated). The migration's DDL also
 * carries the (job_id, created_at DESC, id DESC) history
 * index. Timestamps are ISO text — residency parity with the
 * sibling families. DDL authority: migration 0056.
 */
export const jobGeneratedDatasets = sqliteTable(
  "job_generated_datasets",
  {
    id: text("id").primaryKey(),
    createdAt: text("created_at").notNull(),
    jobId: text("job_id")
      .notNull()
      .references(() => jobPipelineDefinitions.jobId),
    analyzeJobId: text("analyze_job_id")
      .notNull()
      .references(() => jobPipelineDefinitions.jobId),
    sourceId: text("source_id")
      .notNull()
      .references(() => agentDataProviders.id),
    dataset: text("dataset").notNull(),
    runId: text("run_id").notNull(),
    status: text("status").notNull(),
    asOf: text("as_of").notNull(),
    rowsPersisted: integer("rows_persisted").notNull(),
    artifactJson: text("artifact_json").notNull(),
  },
  (table) => [
    index("idx_job_generated_datasets_job").on(table.jobId, desc(table.createdAt), desc(table.id)),
    index("idx_job_generated_datasets_job_id").on(table.jobId),
    index("idx_job_generated_datasets_analyze_job_id").on(table.analyzeJobId),
    index("idx_job_generated_datasets_source_id").on(table.sourceId),
  ],
);

/**
 * Pipeline J6 (#3539) — the delivery-dataset store's table:
 * one row per deliver run, keyed by deliver job id (the
 * delivery product's precise identity). The full artifact
 * rides in artifact_json (the sibling families' pattern);
 * status and the delivered-channel count are denormalized
 * columns so latestUsable can filter without parsing every
 * row (rows_persisted carries the count of channel pairs the
 * run itself delivered), and the consumed generated
 * artifact's id is denormalized (input_artifact_id) so the
 * resume lookup — what was already delivered for this exact
 * input — is an exact query, never a scan. The FK names
 * job_generated_datasets (#6117 corrects the target: the value
 * is a generated-dataset id, never a job_pipeline_artifacts id —
 * the earlier reference named the wrong table). The migration's
 * DDL also carries the (job_id, created_at DESC, id DESC)
 * history index. Timestamps are ISO text — residency parity
 * with the sibling families. DDL authority: migration 0057.
 */
export const jobDeliveryDatasets = sqliteTable(
  "job_delivery_datasets",
  {
    id: text("id").primaryKey(),
    createdAt: text("created_at").notNull(),
    jobId: text("job_id")
      .notNull()
      .references(() => jobPipelineDefinitions.jobId),
    generateJobId: text("generate_job_id")
      .notNull()
      .references(() => jobPipelineDefinitions.jobId),
    sourceId: text("source_id")
      .notNull()
      .references(() => agentDataProviders.id),
    dataset: text("dataset").notNull(),
    runId: text("run_id").notNull(),
    status: text("status").notNull(),
    asOf: text("as_of").notNull(),
    rowsPersisted: integer("rows_persisted").notNull(),
    inputArtifactId: text("input_artifact_id")
      .notNull()
      .references(() => jobGeneratedDatasets.id),
    artifactJson: text("artifact_json").notNull(),
  },
  (table) => [
    index("idx_job_delivery_datasets_job").on(table.jobId, desc(table.createdAt), desc(table.id)),
    index("idx_job_delivery_datasets_job_id").on(table.jobId),
    index("idx_job_delivery_datasets_generate_job_id").on(table.generateJobId),
    index("idx_job_delivery_datasets_source_id").on(table.sourceId),
    index("idx_job_delivery_datasets_input_artifact_id").on(table.inputArtifactId),
  ],
);

/**
 * #4282 P6a (#4384) — mappings for the two tables the D1 builder-DML
 * migration needs and no adapter had mapped yet. Columns are verbatim
 * from the catalogued CREATE DDL (remainder catalogue
 * schema.d1.mas_feed_datasets.create_table; DO catalogue
 * schema.do.mas_index_lists.create_table). This schema MAPS tables;
 * it does not create them.
 */
export const masFeedDatasets = sqliteTable("mas_feed_datasets", {
  id: text("id").primaryKey(),
  createdAt: text("created_at").notNull(),
  sourceId: text("source_id").notNull(),
  dataset: text("dataset").notNull(),
  jobId: text("job_id").notNull(),
  runId: text("run_id").notNull(),
  status: text("status").notNull(),
  asOf: text("as_of").notNull(),
  rowsPersisted: integer("rows_persisted").notNull(),
  artifactJson: text("artifact_json").notNull(),
});

export const masIndexLists = sqliteTable(
  "mas_index_lists",
  {
    id: text("id").primaryKey(),
    createdAt: text("created_at").notNull(),
    indexId: text("index_id").notNull(),
    snapshotDate: text("snapshot_date").notNull(),
    source: text("source").notNull(),
    sourceLabel: text("source_label").notNull(),
    derivedFromHoldings: integer("derived_from_holdings").notNull(),
  },
  (table) => [index("idx_mas_index_lists_lookup").on(table.indexId, desc(table.createdAt))],
);

export const masIndexMembers = sqliteTable(
  "mas_index_members",
  {
    listId: text("list_id")
      .notNull()
      .references(() => masIndexLists.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    symbol: text("symbol").notNull(),
    name: text("name"),
    sector: text("sector"),
    exchange: text("exchange"),
  },
  (table) => [
    primaryKey({ columns: [table.listId, table.position] }),
    index("idx_mas_index_members_symbol").on(table.symbol),
  ],
);

/**
 * OTel runtime config overrides (#5086, migration 0070).
 * Append-only and versioned — one row per change, keyed by
 * (config_key, version); value_json NULL is the tombstone
 * that clears an override. Columns are verbatim from the
 * catalogued CREATE DDL (schema.d1.otel_config_overrides.
 * create_table). This schema MAPS the table; it does not
 * create it.
 */
export const otelConfigOverrides = sqliteTable(
  "otel_config_overrides",
  {
    configKey: text("config_key").notNull(),
    valueJson: text("value_json"),
    version: integer("version").notNull(),
    updatedBy: text("updated_by").notNull(),
    updatedAtMs: integer("updated_at_ms").notNull(),
    reason: text("reason").notNull(),
  },
  (table) => [
    primaryKey({
      columns: [table.configKey, table.version],
    }),
  ],
);

/**
 * Issue #6072 (#4437 slice 6d-a) — the D1-resident screener task ledger's
 * entries: the key/value store behind `ScreenerTaskStore` (the ledger's
 * port), the D1 half of the DO-storage implementation (screener-agent
 * `taskStore()`, keys `screener:task:<id>` / `screener:idem:<key>`,
 * values = JSON task records / task ids). One row per entry; `set`
 * upserts (the ledger overwrites a record on every transition).
 * DDL authority: migration 0080. This schema MAPS the table; it does
 * not create it.
 */
export const agentScreenerTaskEntries = sqliteTable("agent_screener_task_entries", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

/**
 * Issue #6102 (migration 0089) — the D1 mas_events table: the
 * audit event log after the DO data layer is replaced by D1.
 * The D1 row IS the record (no projection); `payload` is the
 * JSON text of the event payload, `previous_event_hash` /
 * `event_hash` carry the G-5 hash chain. Columns are verbatim
 * from the catalogued CREATE DDL (schema.d1.mas_events.
 * create_table). This schema MAPS the table; it does not
 * create it.
 */
export const masEvents = sqliteTable(
  "mas_events",
  {
    id: text("id").primaryKey(),
    sessionId: text("session_id").notNull(),
    type: text("type").notNull(),
    agent: text("agent").notNull(),
    payload: text("payload").notNull(),
    createdAt: text("created_at").notNull(),
    previousEventHash: text("previous_event_hash"),
    eventHash: text("event_hash"),
    platformId: text("platform_id").references(() => platforms.id),
    tenantId: text("tenant_id").references(() => tenants.id),
    principalId: text("principal_id"),
    correlationId: text("correlation_id"),
    traceId: text("trace_id"),
  },
  (table) => [
    index("idx_mas_events_created").on(table.createdAt, table.id),
    index("idx_mas_events_session_type").on(table.sessionId, table.type, desc(table.createdAt)),
    index("idx_mas_events_tenant_created").on(table.tenantId, desc(table.createdAt)),
    index("idx_mas_events_principal_created").on(table.principalId, desc(table.createdAt)),
    index("idx_mas_events_type_created").on(table.type, desc(table.createdAt)),
    index("idx_mas_events_correlation").on(table.correlationId),
    index("idx_mas_events_platform_id").on(table.platformId),
    index("idx_mas_events_tenant_id").on(table.tenantId),
  ],
);

/**
 * Issue #6768 (Epic #6765, migration 0095) — Worker-hosted MCP runtime
 * settings on D1 (`AGENT_DB`). Replaces MCP mode keys previously stored
 * in OrchestratorAgent DO `mas_settings` (`mcp_enabled`, `paper_mode`,
 * `live_trading_enabled`, `kill_switch_enabled`) with clean-slate cutover
 * (zero historical data migration; defaults resolve from `environment.config.json`).
 * DDL authority lives in migration 0095 (`src/data/migrationRunner.ts`).
 */
export const agentMcpSettings = sqliteTable(
  "agent_mcp_settings",
  {
    scopeId: text("scope_id").notNull(),
    settingKey: text("setting_key").notNull(),
    settingValue: text("setting_value").notNull(),
    updatedAtMs: integer("updated_at_ms").notNull(),
    updatedBy: text("updated_by"),
  },
  (table) => [
    primaryKey({
      columns: [table.scopeId, table.settingKey],
    }),
  ],
);

/**
 * Issue #6768 (Epic #6765, migration 0095) — Worker-hosted MCP async tool
 * and paid `/mcp/scanner` job records on D1 (`AGENT_DB`). Replaces queued
 * `mcp.tool` rows in OrchestratorAgent DO `mas_jobs` and scanner job state
 * in `OptionsScannerMCP` DO with owner-scoped and receipt-hash-scoped D1
 * records (zero historical data migration).
 * DDL authority lives in migration 0095 (`src/data/migrationRunner.ts`).
 */
export const agentMcpJobs = sqliteTable(
  "agent_mcp_jobs",
  {
    id: text("id").primaryKey(),
    ownerLogin: text("owner_login").notNull(),
    tenantId: text("tenant_id").references(() => tenants.id),
    receiptHash: text("receipt_hash"),
    capability: text("capability").notNull(),
    toolName: text("tool_name").notNull(),
    status: text("status").notNull(),
    payloadJson: text("payload_json").notNull(),
    resultJson: text("result_json"),
    errorText: text("error_text"),
    traceparent: text("traceparent"),
    createdAtMs: integer("created_at_ms").notNull(),
    updatedAtMs: integer("updated_at_ms").notNull(),
  },
  (table) => [
    index("agent_mcp_jobs_owner_created_idx").on(table.ownerLogin, desc(table.createdAtMs)),
    index("agent_mcp_jobs_receipt_created_idx").on(table.receiptHash, desc(table.createdAtMs)),
  ],
);

/**
 * Issue #6699 (migration 0097) — delivery claims on D1: the
 * first-wins suppression ledger workflow-resident delivery uses
 * instead of the Orchestrator DO claims door. Grain: one row per
 * (run_id, destination) claim (#6117 key atomization — the
 * encoded `<runId>::<destination>` key is gone); claimed_at is
 * the claim instant.
 */
export const masDeliveryClaims = sqliteTable(
  "mas_delivery_claims",
  {
    runId: text("run_id").notNull(),
    destination: text("destination").notNull(),
    claimedAt: text("claimed_at").notNull(),
  },
  (table) => [
    primaryKey({
      columns: [table.runId, table.destination],
    }),
  ],
);

/**
 * Issue #6699 (migration 0097) — the per-user request quota
 * charge ledger on D1 (#2842 one-pool semantics: screen and
 * goalScreen charges share this one pool). Grain: one row per
 * (tenant, user, window, run) charge. The login is the legacy
 * ledger key and remains tenant-scoped through the users master.
 */
export const userRequestQuotaCharges = sqliteTable(
  "user_request_quota_charges",
  {
    tenantId: text("tenant_id").notNull(),
    userLogin: text("user_login").notNull(),
    windowKind: text("window_kind").notNull(),
    windowKey: text("window_key").notNull(),
    kind: text("kind").notNull(),
    runId: text("run_id").notNull(),
    chargedAt: integer("charged_at").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.userLogin, t.windowKind, t.windowKey, t.runId] }),
    foreignKey({
      name: "fk_user_request_quota_charges_user",
      columns: [t.tenantId, t.userLogin],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
  ],
);

/**
 * Issue #6699 (migration 0097) — per-user request quota
 * overrides on D1: extra runs granted for one (tenant, user,
 * window) scope, optionally expiring.
 */
export const userRequestQuotaOverrides = sqliteTable(
  "user_request_quota_overrides",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull(),
    userLogin: text("user_login").notNull(),
    windowKind: text("window_kind").notNull(),
    windowKey: text("window_key").notNull(),
    extraRuns: integer("extra_runs").notNull(),
    grantedBy: text("granted_by").notNull(),
    reason: text("reason").notNull(),
    createdMs: integer("created_ms").notNull(),
    expiresMs: integer("expires_ms"),
  },
  (table) => [
    foreignKey({
      name: "fk_user_request_quota_overrides_user",
      columns: [table.tenantId, table.userLogin],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
    foreignKey({
      name: "fk_user_request_quota_overrides_granted_by",
      columns: [table.tenantId, table.grantedBy],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
    index("user_request_quota_overrides_scope_idx").on(
      table.tenantId,
      table.userLogin,
      table.windowKind,
      table.windowKey,
    ),
    index("idx_user_request_quota_overrides_granted_by").on(table.tenantId, table.grantedBy),
  ],
);

/** Issue #6874 — account bindings + broker registry on D1 (`AGENT_DB`).
 * Clean-slate cutover with zero historical data migration (Ceos,
 * 2026-11-29): the D1 tables start from defaults — the default
 * registry (`buildDefaultBrokerAssetAccountRegistry`) and empty
 * bindings — and the SessionQuota DO `account_bindings` namespace
 * is never read again. One row per binding slot
 * (user_login, broker, mode, account_type, scope); one row per user
 * for the registry document (registry_json).
 * DDL authority lives in migration 0099 (`src/data/migrationRunner.ts`).
 */
export const accountBindings = sqliteTable(
  "account_bindings",
  {
    userLogin: text("user_login").notNull(),
    broker: text("broker").notNull(),
    mode: text("mode").notNull(),
    accountType: text("account_type").notNull(),
    scope: text("scope").notNull(),
    accountId: text("account_id").notNull(),
    accountName: text("account_name"),
    updatedAt: text("updated_at").notNull(),
    updatedBy: text("updated_by").notNull(),
  },
  (table) => [
    primaryKey({
      columns: [table.userLogin, table.broker, table.mode, table.accountType, table.scope],
    }),
  ],
);

/** Issue #6874 — one row per user: the broker registry document as JSON. */
export const accountBindingRegistries = sqliteTable("account_binding_registries", {
  userLogin: text("user_login").primaryKey(),
  registryJson: text("registry_json").notNull(),
  updatedAtMs: integer("updated_at_ms").notNull(),
  updatedBy: text("updated_by"),
});

/** D1 schema mappings for the tables introduced by migration 0116 (#6116). */

export const kvStore = sqliteTable(
  "kv_store",
  {
    ns: text("ns").notNull(),
    key: text("key").notNull(),
    value: text("value").notNull(),
    expiresAt: integer("expires_at"),
  },
  (table) => [primaryKey({ columns: [table.ns, table.key] })],
);

export const masAdaptationAudit = sqliteTable(
  "mas_adaptation_audit",
  {
    id: text("id").primaryKey(),
    actor: text("actor").notNull(),
    subject: text("subject").notNull(),
    parameter: text("parameter").notNull(),
    beforeValue: text("before_value").notNull(),
    afterValue: text("after_value").notNull(),
    delta: real("delta"),
    rationale: text("rationale").notNull(),
    dataWindow: text("data_window").notNull(),
    status: text("status").notNull().default("applied"),
    blockReason: text("block_reason"),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [index("idx_adaptation_audit_subject").on(table.subject, table.createdAt)],
);

export const masAgentWorkspaceFiles = sqliteTable(
  "mas_agent_workspace_files",
  {
    userLogin: text("user_login").notNull(),
    path: text("path").notNull(),
    content: text("content").notNull(),
    size: integer("size").notNull(),
    updatedAt: text("updated_at").notNull(),
    tenantId: text("tenant_id").references(() => tenants.id),
  },
  (table) => [
    primaryKey({ columns: [table.userLogin, table.path] }),

    foreignKey({
      name: "fk_mas_agent_workspace_files_user_login",
      columns: [table.tenantId, table.userLogin],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
    index("idx_mas_agent_workspace_files_tenant_id").on(table.tenantId),
    index("idx_mas_agent_workspace_files_tenant_user_login").on(table.tenantId, table.userLogin),
  ],
);

export const masAsyncJobs = sqliteTable(
  "mas_async_jobs",
  {
    jobId: text("job_id").primaryKey(),
    sessionId: text("session_id").notNull(),
    capability: text("capability").notNull(),
    displayName: text("display_name").notNull(),
    status: text("status").notNull(),
    payloadJson: text("payload_json").notNull(),
    resultJson: text("result_json"),
    responseStatus: integer("response_status"),
    error: text("error"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    startedAt: text("started_at"),
    completedAt: text("completed_at"),
    tenantId: text("tenant_id").references(() => tenants.id),
    parentJobId: text("parent_job_id"),
    jobKind: text("job_kind"),
    channel: text("channel"),
    notBefore: text("not_before"),
    stage: text("stage"),
    chainId: text("chain_id"),
    stuckAlertedAt: text("stuck_alerted_at"),
    trigger: text("trigger"),
    attemptsJson: text("attempts_json"),
    triggeredBy: text("triggered_by"),
    scheduleId: text("schedule_id"),
    lastActivityAt: text("last_activity_at"),
    errorCode: text("error_code"),
    hostVersion: text("host_version"),
  },
  (table) => [
    index("idx_mas_async_jobs_session_created").on(table.sessionId, desc(table.createdAt)),
    index("idx_mas_async_jobs_status_created").on(table.status, table.createdAt),
  ],
);

export const masChallengerApprovals = sqliteTable(
  "mas_challenger_approvals",
  {
    id: text("id").primaryKey(),
    challengerId: text("challenger_id")
      .notNull()
      .references(() => masChallengers.id),
    userLogin: text("user_login").notNull(),
    approver: text("approver").notNull(),
    decision: text("decision").notNull(),
    createdAt: text("created_at").notNull(),
    tenantId: text("tenant_id").references(() => tenants.id),
  },
  (table) => [
    foreignKey({
      name: "fk_mas_challenger_approvals_user_login",
      columns: [table.tenantId, table.userLogin],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
    index("idx_mas_challenger_approvals_challenger_id").on(table.challengerId),
    index("idx_mas_challenger_approvals_tenant_id").on(table.tenantId),
    index("idx_mas_challenger_approvals_tenant_user_login").on(table.tenantId, table.userLogin),
  ],
);

export const masChallengerPromotions = sqliteTable(
  "mas_challenger_promotions",
  {
    id: text("id").primaryKey(),
    challengerId: text("challenger_id")
      .notNull()
      .references(() => masChallengers.id),
    userLogin: text("user_login").notNull(),
    action: text("action").notNull(),
    priorJson: text("prior_json").notNull(),
    appliedJson: text("applied_json").notNull(),
    weightsVersion: integer("weights_version"),
    actor: text("actor").notNull(),
    reason: text("reason"),
    createdAt: text("created_at").notNull(),
    tenantId: text("tenant_id").references(() => tenants.id),
  },
  (table) => [
    foreignKey({
      name: "fk_mas_challenger_promotions_user_login",
      columns: [table.tenantId, table.userLogin],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
    index("idx_mas_challenger_promotions_challenger_id").on(table.challengerId),
    index("idx_mas_challenger_promotions_tenant_id").on(table.tenantId),
    index("idx_mas_challenger_promotions_tenant_user_login").on(table.tenantId, table.userLogin),
  ],
);

export const masChallengers = sqliteTable(
  "mas_challengers",
  {
    id: text("id").primaryKey(),
    userLogin: text("user_login").notNull(),
    kind: text("kind").notNull(),
    title: text("title").notNull(),
    regime: text("regime"),
    specJson: text("spec_json").notNull(),
    criteriaJson: text("criteria_json").notNull(),
    evalSetVersion: text("eval_set_version").notNull(),
    sourceProposalId: text("source_proposal_id").references(() => masStrategyBankProposals.id),
    status: text("status").notNull(),
    evaluationJson: text("evaluation_json"),
    createdBy: text("created_by").notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    tenantId: text("tenant_id").references(() => tenants.id),
  },
  (table) => [
    foreignKey({
      name: "fk_mas_challengers_user_login",
      columns: [table.tenantId, table.userLogin],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
    index("idx_mas_challengers_source_proposal_id").on(table.sourceProposalId),
    index("idx_mas_challengers_tenant_id").on(table.tenantId),
    index("idx_mas_challengers_tenant_user_login").on(table.tenantId, table.userLogin),
  ],
);

export const masComparisonArmOutcomes = sqliteTable("mas_comparison_arm_outcomes", {
  id: text("id").primaryKey(),
  runId: text("run_id").notNull(),
  arm: text("arm").notNull(),
  candidateId: text("candidate_id").notNull(),
  structure: text("structure").notNull(),
  symbol: text("symbol").notNull(),
  status: text("status").notNull(),
  provenance: text("provenance").notNull(),
  createdAt: text("created_at").notNull(),
});

export const masDataCaptures = sqliteTable(
  "mas_data_captures",
  {
    id: text("id").primaryKey(),
    providerId: text("provider_id").notNull(),
    capability: text("capability").notNull(),
    requestParamsJson: text("request_params_json").notNull().default("{}"),
    runId: text("run_id").notNull(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    userLogin: text("user_login"),
    fetchedAt: text("fetched_at").notNull(),
    status: text("status").notNull(),
    rawKind: text("raw_kind"),
    rawBlobRef: text("raw_blob_ref"),
    rawByteSize: integer("raw_byte_size"),
    rawSha256: text("raw_sha256"),
    normalizedDigest: text("normalized_digest"),
    retentionClass: text("retention_class").notNull(),
    failureError: text("failure_error"),
    failureKind: text("failure_kind"),
    failureMessage: text("failure_message"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    index("idx_mas_data_captures_provider").on(table.tenantId, table.providerId),
    index("idx_mas_data_captures_run").on(table.tenantId, table.runId),
  ],
);

export const masDataProviderRoutes = sqliteTable("mas_data_provider_routes", {
  capability: text("capability").primaryKey(),
  primaryProviderId: text("primary_provider_id").notNull(),
  gapFillProviderId: text("gap_fill_provider_id"),
  minTier: text("min_tier").notNull().default("freemium"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const masDataProviders = sqliteTable(
  "mas_data_providers",
  {
    id: text("id").primaryKey(),
    adapterKind: text("adapter_kind").notNull(),
    lifecycleState: text("lifecycle_state").notNull(),
    enabled: integer("enabled").notNull().default(0),
    precedence: integer("precedence").notNull(),
    credentialRef: text("credential_ref"),
    configJson: text("config_json").notNull().default("{}"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [index("idx_mas_data_providers_precedence").on(table.precedence)],
);

export const masDiscoveryAlerts = sqliteTable(
  "mas_discovery_alerts",
  {
    id: text("id").primaryKey(),
    runId: text("run_id").notNull(),
    scopeKey: text("scope_key").notNull(),
    symbol: text("symbol").notNull(),
    thesis: text("thesis").notNull(),
    score: real("score").notNull(),
    day: text("day").notNull(),
    evidence: text("evidence").notNull(),
    firedSignals: text("fired_signals").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    unique("mas_discovery_alerts_scope_symbol_thesis_day_uq").on(
      table.scopeKey,
      table.symbol,
      table.thesis,
      table.day,
    ),
  ],
);

export const masDiscoverySetupRuns = sqliteTable(
  "mas_discovery_setup_runs",
  {
    id: text("id").primaryKey(),
    createdAt: text("created_at").notNull(),
    scopeKey: text("scope_key").notNull(),
    userLogin: text("user_login"),
    runJson: text("run_json").notNull(),
    tenantId: text("tenant_id").references(() => tenants.id),
  },
  (table) => [
    foreignKey({
      name: "fk_mas_discovery_setup_runs_user_login",
      columns: [table.tenantId, table.userLogin],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
    index("idx_mas_discovery_setup_runs_created_at").on(desc(table.createdAt)),
    index("idx_mas_discovery_setup_runs_tenant_id").on(table.tenantId),
    index("idx_mas_discovery_setup_runs_tenant_user_login").on(table.tenantId, table.userLogin),
  ],
);

export const masDoSchemaMarker = sqliteTable("mas_do_schema_marker", {
  id: integer("id").primaryKey(),
  version: integer("version").notNull(),
  updatedAtMs: integer("updated_at_ms").notNull(),
});

export const masEnrichmentRuns = sqliteTable(
  "mas_enrichment_runs",
  {
    id: text("id").primaryKey(),
    createdAt: text("created_at").notNull(),
    jobId: text("job_id").notNull(),
    stage: text("stage").notNull(),
    recordJson: text("record_json").notNull(),
  },
  (table) => [
    index("idx_mas_enrichment_runs_job").on(table.jobId, table.stage, desc(table.createdAt)),
  ],
);

export const masFeedSnapshots = sqliteTable(
  "mas_feed_snapshots",
  {
    id: text("id").primaryKey(),
    createdAt: text("created_at").notNull(),
    userLogin: text("user_login").notNull(),
    symbol: text("symbol").notNull(),
    asOf: text("as_of").notNull(),
    dataSource: text("data_source").notNull(),
    snapshotJson: text("snapshot_json").notNull(),
    loadParamsJson: text("load_params_json").notNull(),
    tenantId: text("tenant_id").references(() => tenants.id),
  },
  (table) => [
    foreignKey({
      name: "fk_mas_feed_snapshots_user_login",
      columns: [table.tenantId, table.userLogin],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
    index("idx_mas_feed_snapshots_lookup").on(table.userLogin, table.symbol, desc(table.createdAt)),
    index("idx_mas_feed_snapshots_tenant_id").on(table.tenantId),
    index("idx_mas_feed_snapshots_tenant_user_login").on(table.tenantId, table.userLogin),
  ],
);

export const masGoals = sqliteTable(
  "mas_goals",
  {
    id: text("id").primaryKey(),
    userLogin: text("user_login").notNull(),
    kind: text("kind").notNull(),
    title: text("title").notNull(),
    status: text("status").notNull(),
    source: text("source").notNull(),
    payloadJson: text("payload_json").notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    tenantId: text("tenant_id").references(() => tenants.id),
  },
  (table) => [
    foreignKey({
      name: "fk_mas_goals_user_login",
      columns: [table.tenantId, table.userLogin],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
    index("idx_mas_goals_user_status").on(table.userLogin, table.status),
    index("idx_mas_goals_tenant_id").on(table.tenantId),
    index("idx_mas_goals_tenant_user_login").on(table.tenantId, table.userLogin),
  ],
);

export const masIvHistory = sqliteTable(
  "mas_iv_history",
  {
    symbol: text("symbol").notNull(),
    date: text("date").notNull(),
    atmIv: real("atm_iv").notNull(),
    spot: real("spot").notNull(),
    expiryDate: text("expiry_date").notNull(),
    dte: integer("dte").notNull(),
    collectedAt: text("collected_at").notNull(),
    broker: text("broker").notNull().default("etrade"),
  },
  (table) => [
    primaryKey({ columns: [table.symbol, table.date] }),

    index("idx_mas_iv_history_symbol_date").on(table.symbol, desc(table.date)),
  ],
);

export const masJobOutcomes = sqliteTable(
  "mas_job_outcomes",
  {
    id: text("id").primaryKey(),
    kind: text("kind"),
    trigger: text("trigger"),
    status: text("status"),
    scanned: integer("scanned"),
    matched: integer("matched"),
    codedError: text("coded_error"),
    reportUrl: text("report_url"),
    pdfKey: text("pdf_key"),
    xlsxKey: text("xlsx_key"),
    csvKey: text("csv_key"),
    deliveryJson: text("delivery_json"),
    origin: text("origin"),
    createdAt: text("created_at"),
  },
  (table) => [index("idx_mas_job_outcomes_created").on(desc(table.createdAt))],
);

export const masJobOutcomesMeta = sqliteTable("mas_job_outcomes_meta", {
  k: text("k").primaryKey(),
  v: text("v"),
});

export const masOutcomeTracking = sqliteTable(
  "mas_outcome_tracking",
  {
    id: text("id").primaryKey(),
    userLogin: text("user_login").notNull(),
    recommendationRef: text("recommendation_ref").notNull(),
    seq: integer("seq").notNull(),
    eventKind: text("event_kind").notNull(),
    eventJson: text("event_json").notNull(),
    createdAt: text("created_at").notNull(),
    tenantId: text("tenant_id").references(() => tenants.id),
  },
  (table) => [
    foreignKey({
      name: "fk_mas_outcome_tracking_user_login",
      columns: [table.tenantId, table.userLogin],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
    index("idx_mas_outcome_tracking_tenant_id").on(table.tenantId),
    index("idx_mas_outcome_tracking_tenant_user_login").on(table.tenantId, table.userLogin),
  ],
);

export const masOutcomes = sqliteTable(
  "mas_outcomes",
  {
    id: text("id").primaryKey(),
    userLogin: text("user_login").notNull(),
    goalId: text("goal_id").references(() => masGoals.id),
    scenarioId: text("scenario_id").references(() => masScenarios.id),
    recommendationRef: text("recommendation_ref"),
    screenRunRef: text("screen_run_ref"),
    kind: text("kind").notNull(),
    metricsJson: text("metrics_json").notNull(),
    createdAt: text("created_at").notNull(),
    tenantId: text("tenant_id").references(() => tenants.id),
  },
  (table) => [
    foreignKey({
      name: "fk_mas_outcomes_user_login",
      columns: [table.tenantId, table.userLogin],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
    index("idx_mas_outcomes_user_scenario").on(table.userLogin, table.scenarioId),
    index("idx_mas_outcomes_goal_id").on(table.goalId),
    index("idx_mas_outcomes_scenario_id").on(table.scenarioId),
    index("idx_mas_outcomes_tenant_id").on(table.tenantId),
    index("idx_mas_outcomes_tenant_user_login").on(table.tenantId, table.userLogin),
  ],
);

export const masRunAliases = sqliteTable(
  "mas_run_aliases",
  {
    alias: text("alias").primaryKey(),
    runId: text("run_id").notNull(),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [index("idx_mas_run_aliases_run_id").on(table.runId)],
);

export const masRuns = sqliteTable("mas_runs", {
  runId: text("run_id").primaryKey(),
  family: text("family"),
  jobKind: text("job_kind"),
  trigger: text("trigger"),
  createdAt: text("created_at")
    .notNull()
    .default(sql`(datetime('now'))`),
});

export const masScenarios = sqliteTable(
  "mas_scenarios",
  {
    id: text("id").primaryKey(),
    userLogin: text("user_login").notNull(),
    goalId: text("goal_id")
      .notNull()
      .references(() => masGoals.id),
    portfolioRefKind: text("portfolio_ref_kind").notNull(),
    portfolioRef: text("portfolio_ref"),
    shocksJson: text("shocks_json").notNull(),
    constraintsJson: text("constraints_json").notNull(),
    status: text("status").notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    tenantId: text("tenant_id").references(() => tenants.id),
  },
  (table) => [
    foreignKey({
      name: "fk_mas_scenarios_user_login",
      columns: [table.tenantId, table.userLogin],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
    index("idx_mas_scenarios_user_goal").on(table.userLogin, table.goalId),
    index("idx_mas_scenarios_goal_id").on(table.goalId),
    index("idx_mas_scenarios_tenant_id").on(table.tenantId),
    index("idx_mas_scenarios_tenant_user_login").on(table.tenantId, table.userLogin),
  ],
);

export const masSchemaMigrations = sqliteTable(
  "mas_schema_migrations",
  {
    store: text("store").notNull(),
    version: integer("version").notNull(),
    name: text("name").notNull(),
    appliedAtMs: integer("applied_at_ms").notNull(),
  },
  (table) => [primaryKey({ columns: [table.store, table.version] })],
);

export const masScreenerPresets = sqliteTable(
  "mas_screener_presets",
  {
    id: text("id").primaryKey(),
    userLogin: text("user_login").notNull(),
    name: text("name").notNull(),
    assetClass: text("asset_class").notNull(),
    criteriaJson: text("criteria_json").notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    tenantId: text("tenant_id").references(() => tenants.id),
    // Issue #8015: 'system' = catalogue-seeded default, 'user' = own/clone.
    // Declared after tenant_id: the preset-scope migration appends them
    // by ALTER TABLE, so this is their physical column order.
    scope: text("scope").notNull().default("user"),
    clonedFrom: text("cloned_from"),
  },
  (table) => [
    foreignKey({
      name: "fk_mas_screener_presets_user_login",
      columns: [table.tenantId, table.userLogin],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
    index("idx_mas_screener_presets_tenant_id").on(table.tenantId),
    index("idx_mas_screener_presets_tenant_user_login").on(table.tenantId, table.userLogin),
  ],
);

export const masScreeningActivity = sqliteTable(
  "mas_screening_activity",
  {
    id: text("id").primaryKey(),
    userLogin: text("user_login").notNull(),
    kind: text("kind").notNull(),
    summary: text("summary").notNull(),
    detailJson: text("detail_json"),
    refId: text("ref_id"),
    actor: text("actor"),
    createdAt: text("created_at").notNull(),
    tenantId: text("tenant_id").references(() => tenants.id),
  },
  (table) => [
    foreignKey({
      name: "fk_mas_screening_activity_user_login",
      columns: [table.tenantId, table.userLogin],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
    index("idx_screening_activity_user").on(table.userLogin, desc(table.createdAt)),
    index("idx_mas_screening_activity_tenant_id").on(table.tenantId),
    index("idx_mas_screening_activity_tenant_user_login").on(table.tenantId, table.userLogin),
  ],
);

export const masSettings = sqliteTable("mas_settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: text("updated_at").notNull(),
});

/**
 * Issue #7481 (#6861) — the D1 home for the agentic-loop settings
 * (`agentScheduleLoopSettings`). One row per owner login holding the
 * stored four-field JSON (`enabled`, `maxTurns`, `maxDurationMs`,
 * `maxModelTokens`) exactly as the DO `mas_settings` key
 * `agent_schedule_loop_settings` held it. A dedicated per-login
 * table — not `mas_settings`, which has no login column: the DO
 * store was per-login-instance, so a shared key would collide
 * across logins. D1 starts empty (NO-COPY): pre-cutover DO rows
 * are not copied; owners re-enter their settings through the
 * `/api/copilot-channels/config` door after cutover. There are no
 * code defaults: absent, malformed, or unreadable settings fail
 * closed, exactly as the DO home behaved.
 */
export const agentScheduleLoopSettings = sqliteTable("agent_schedule_loop_settings", {
  login: text("login").primaryKey(),
  value: text("value").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const masStrategyBankActive = sqliteTable(
  "mas_strategy_bank_active",
  {
    id: text("id").primaryKey(),
    userLogin: text("user_login").notNull(),
    version: integer("version").notNull(),
    strategiesJson: text("strategies_json").notNull(),
    challengerId: text("challenger_id").references(() => masChallengers.id),
    createdAt: text("created_at").notNull(),
    tenantId: text("tenant_id").references(() => tenants.id),
  },
  (table) => [
    foreignKey({
      name: "fk_mas_strategy_bank_active_user_login",
      columns: [table.tenantId, table.userLogin],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
    index("idx_mas_strategy_bank_active_challenger_id").on(table.challengerId),
    index("idx_mas_strategy_bank_active_tenant_id").on(table.tenantId),
    index("idx_mas_strategy_bank_active_tenant_user_login").on(table.tenantId, table.userLogin),
  ],
);

export const masStrategyBankProposals = sqliteTable(
  "mas_strategy_bank_proposals",
  {
    id: text("id").primaryKey(),
    userLogin: text("user_login").notNull(),
    regime: text("regime").notNull(),
    proposalJson: text("proposal_json").notNull(),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(datetime('now'))`),
    tenantId: text("tenant_id").references(() => tenants.id),
  },
  (table) => [
    foreignKey({
      name: "fk_mas_strategy_bank_proposals_user_login",
      columns: [table.tenantId, table.userLogin],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
    index("idx_mas_strategy_bank_proposals_tenant_id").on(table.tenantId),
    index("idx_mas_strategy_bank_proposals_tenant_user_login").on(table.tenantId, table.userLogin),
  ],
);

export const masStrategyGates = sqliteTable("mas_strategy_gates", {
  strategy: text("strategy").primaryKey(),
  gatedOff: integer("gated_off").notNull().default(0),
  updatedAt: text("updated_at")
    .notNull()
    .default(sql`(datetime('now'))`),
});

export const masStrategyProfiles = sqliteTable(
  "mas_strategy_profiles",
  {
    id: text("id").primaryKey(),
    userLogin: text("user_login").notNull(),
    name: text("name").notNull(),
    version: integer("version").notNull(),
    specJson: text("spec_json").notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    tenantId: text("tenant_id").references(() => tenants.id),
    /** Issue #7402 (S3): broker provenance — the tenant's selected broker at write time. Added by migration 0008 (ADD COLUMN appends it last — the physical column order the D-12 pin checks). */
    broker: text("broker").notNull().default("etrade"),
  },
  (table) => [
    foreignKey({
      name: "fk_mas_strategy_profiles_user_login",
      columns: [table.tenantId, table.userLogin],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
    index("idx_mas_strategy_profiles_user_name").on(table.userLogin, table.name),
    index("idx_mas_strategy_profiles_tenant_id").on(table.tenantId),
    index("idx_mas_strategy_profiles_tenant_user_login").on(table.tenantId, table.userLogin),
  ],
);

export const masStrategyReviews = sqliteTable(
  "mas_strategy_reviews",
  {
    id: text("id").primaryKey(),
    symbol: text("symbol").notNull(),
    candidateId: text("candidate_id").notNull(),
    label: text("label").notNull(),
    rank: integer("rank").notNull(),
    rationale: text("rationale").notNull(),
    quantStatus: text("quant_status").notNull().default("unverified"),
    decision: text("decision").notNull().default("pending"),
    decidedAt: text("decided_at"),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [
    index("idx_strategy_reviews_decision").on(table.decision),
    index("idx_strategy_reviews_symbol").on(table.symbol),
  ],
);

export const masStrategyWeightCaps = sqliteTable("mas_strategy_weight_caps", {
  strategy: text("strategy").primaryKey(),
  cap: real("cap").notNull(),
  updatedAt: text("updated_at")
    .notNull()
    .default(sql`(datetime('now'))`),
});

export const masStrategyWeightVersions = sqliteTable("mas_strategy_weight_versions", {
  id: text("id").primaryKey(),
  version: integer("version").notNull(),
  strategy: text("strategy").notNull(),
  regime: text("regime").notNull(),
  beforeWeight: real("before_weight"),
  afterWeight: real("after_weight").notNull(),
  signal: real("signal"),
  evaluated: integer("evaluated").notNull().default(0),
  winRateAfterCost: real("win_rate_after_cost"),
  avgRAfterCost: real("avg_r_after_cost"),
  actor: text("actor").notNull(),
  rationale: text("rationale").notNull(),
  createdAt: text("created_at").notNull(),
});

export const masStrategyWeightsV2 = sqliteTable(
  "mas_strategy_weights_v2",
  {
    strategy: text("strategy").notNull(),
    regime: text("regime").notNull(),
    weight: real("weight").notNull(),
    version: integer("version").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.strategy, table.regime] })],
);

export const pausedSchedules = sqliteTable("paused_schedules", {
  id: text("id").primaryKey(),
  callback: text("callback").notNull(),
  payloadJson: text("payload_json"),
  schedType: text("sched_type").notNull(),
  cron: text("cron"),
  intervalSeconds: integer("interval_seconds"),
  time: integer("time"),
  delaySeconds: integer("delay_seconds"),
  pausedAt: text("paused_at").notNull(),
});

export const pendingScheduleApprovals = sqliteTable(
  "pending_schedule_approvals",
  {
    id: text("id").primaryKey(),
    kind: text("kind").notNull(),
    requestedBy: text("requested_by").notNull(),
    agentId: text("agent_id").notNull(),
    requestedAt: text("requested_at").notNull(),
    definitionJson: text("definition_json").notNull(),
    approvalReasonsJson: text("approval_reasons_json").notNull(),
    status: text("status").notNull(),
    decidedBy: text("decided_by"),
    decidedAt: text("decided_at"),
    tenantId: text("tenant_id").references(() => tenants.id),
  },
  (table) => [
    foreignKey({
      name: "fk_pending_schedule_approvals_requested_by",
      columns: [table.tenantId, table.requestedBy],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
    foreignKey({
      name: "fk_pending_schedule_approvals_decided_by",
      columns: [table.tenantId, table.decidedBy],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
    index("idx_pending_schedule_approvals_tenant_id").on(table.tenantId),
    index("idx_pending_schedule_approvals_tenant_requested_by").on(
      table.tenantId,
      table.requestedBy,
    ),
    index("idx_pending_schedule_approvals_tenant_decided_by").on(table.tenantId, table.decidedBy),
  ],
);

/**
 * Issue #7320 slice 2 — the D1 home of the ScheduledAgent tick
 * history: one row per alarm-tick aggregate (timestamp, goals
 * evaluated, jobs created/skipped, errors). Replaces the DO
 * `tickHistory` KV list (capped 50-entry ScheduleTick[] in
 * ScheduledAgent storage): the cap moves to the read (LIMIT 50),
 * the table is append-only — no DELETE, no sweep in this slice;
 * at the 30-minute default heartbeat cadence that is ~48 rows/day.
 * D1 starts empty (NO-COPY, owner direction): no rows are copied
 * from the DO list.
 */
export const scheduleTickHistory = sqliteTable(
  "schedule_tick_history",
  {
    id: text("id").primaryKey(),
    recordedAt: text("recorded_at").notNull(),
    goalsEvaluated: integer("goals_evaluated").notNull(),
    jobsCreated: integer("jobs_created").notNull(),
    jobsSkipped: integer("jobs_skipped").notNull(),
    errorsJson: text("errors_json").notNull(),
  },
  (table) => [index("idx_schedule_tick_history_recorded_at").on(desc(table.recordedAt))],
);

export const researchEvaluations = sqliteTable(
  "research_evaluations",
  {
    id: text("id").primaryKey(),
    runId: text("run_id")
      .notNull()
      .references(() => researchRuns.runId),
    evaluatedAt: text("evaluated_at").notNull(),
    evaluationJson: text("evaluation_json").notNull(),
  },
  (table) => [index("idx_research_evaluations_run_id").on(table.runId)],
);

export const researchRuns = sqliteTable(
  "research_runs",
  {
    runId: text("run_id").primaryKey(),
    trigger: text("trigger").notNull(),
    userLogin: text("user_login").notNull(),
    createdAt: text("created_at").notNull(),
    rulesVersion: text("rules_version").notNull(),
    status: text("status").notNull(),
    reportJson: text("report_json").notNull(),
    tenantId: text("tenant_id").references(() => tenants.id),
  },
  (table) => [
    foreignKey({
      name: "fk_research_runs_user_login",
      columns: [table.tenantId, table.userLogin],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
    index("idx_research_runs_tenant_id").on(table.tenantId),
    index("idx_research_runs_tenant_user_login").on(table.tenantId, table.userLogin),
  ],
);

export const researchSettings = sqliteTable("research_settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const researchTaskStore = sqliteTable("research_task_store", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const screenRunLocks = sqliteTable(
  "screen_run_locks",
  {
    userLogin: text("user_login").notNull(),
    universe: text("universe").notNull(),
    token: text("token").notNull(),
    startedAt: integer("started_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.userLogin, table.universe] })],
);

export const stockCopilotActivity = sqliteTable(
  "stock_copilot_activity",
  {
    id: text("id").primaryKey(),
    userLogin: text("user_login").notNull(),
    cycleAt: text("cycle_at").notNull(),
    outcome: text("outcome").notNull(),
    entriesJson: text("entries_json").notNull(),
    exitsJson: text("exits_json").notNull(),
    detail: text("detail"),
    session: text("session"),
    tenantId: text("tenant_id").references(() => tenants.id),
    // #7530: dual-mode execution mode + critic verdict, appended by
    // ALTER TABLE migration 20261223040147_stock_copilot_activity_mode_7530,
    // so declared after tenant_id (physical column order, #8015 pin fix).
    mode: text("mode"),
    criticVerdictJson: text("critic_verdict_json"),
  },
  (table) => [
    foreignKey({
      name: "fk_stock_copilot_activity_user_login",
      columns: [table.tenantId, table.userLogin],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
    index("idx_stock_copilot_activity_tenant_id").on(table.tenantId),
    index("idx_stock_copilot_activity_tenant_user_login").on(table.tenantId, table.userLogin),
  ],
);

export const stockCopilotControl = sqliteTable(
  "stock_copilot_control",
  {
    userLogin: text("user_login").primaryKey(),
    paused: integer("paused").notNull(),
    updatedAt: text("updated_at").notNull(),
    updatedBy: text("updated_by").notNull(),
    tenantId: text("tenant_id").references(() => tenants.id),
  },
  (table) => [
    foreignKey({
      name: "fk_stock_copilot_control_user_login",
      columns: [table.tenantId, table.userLogin],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
    foreignKey({
      name: "fk_stock_copilot_control_updated_by",
      columns: [table.tenantId, table.updatedBy],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
    index("idx_stock_copilot_control_tenant_id").on(table.tenantId),
    index("idx_stock_copilot_control_tenant_user_login").on(table.tenantId, table.userLogin),
    index("idx_stock_copilot_control_tenant_updated_by").on(table.tenantId, table.updatedBy),
  ],
);

export const stockCopilotLearnings = sqliteTable(
  "stock_copilot_learnings",
  {
    id: text("id").primaryKey(),
    userLogin: text("user_login").notNull(),
    cycleId: text("cycle_id"),
    timestamp: text("timestamp").notNull(),
    category: text("category").notNull(),
    insight: text("insight").notNull(),
    sourceVerdict: text("source_verdict"),
    suggestedAction: text("suggested_action"),
    tenantId: text("tenant_id").references(() => tenants.id),
  },
  (table) => [
    foreignKey({
      name: "fk_stock_copilot_learnings_user_login",
      columns: [table.tenantId, table.userLogin],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
    index("idx_stock_copilot_learnings_tenant_id").on(table.tenantId),
    index("idx_stock_copilot_learnings_tenant_user_login").on(table.tenantId, table.userLogin),
  ],
);

export const stockCopilotPositions = sqliteTable(
  "stock_copilot_positions",
  {
    id: text("id").primaryKey(),
    userLogin: text("user_login").notNull(),
    symbol: text("symbol").notNull(),
    strategy: text("strategy").notNull(),
    quantity: real("quantity").notNull(),
    entryPrice: real("entry_price").notNull(),
    stopPrice: real("stop_price").notNull(),
    targetPrice: real("target_price").notNull(),
    brokerOrderRef: text("broker_order_ref").notNull(),
    status: text("status").notNull(),
    openedAt: text("opened_at").notNull(),
    closedAt: text("closed_at"),
    exitBrokerOrderRef: text("exit_broker_order_ref"),
    exitPrice: real("exit_price"),
    exitReason: text("exit_reason"),
    entrySession: text("entry_session"),
    entryOrderType: text("entry_order_type"),
    tenantId: text("tenant_id").references(() => tenants.id),
  },
  (table) => [
    foreignKey({
      name: "fk_stock_copilot_positions_user_login",
      columns: [table.tenantId, table.userLogin],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
    index("idx_stock_copilot_positions_tenant_id").on(table.tenantId),
    index("idx_stock_copilot_positions_tenant_user_login").on(table.tenantId, table.userLogin),
  ],
);

export const usageEvents = sqliteTable(
  "usage_events",
  {
    id: text("id").primaryKey(),
    userLogin: text("user_login").notNull(),
    runId: text("run_id").notNull(),
    category: text("category").notNull(),
    createdAt: text("created_at").notNull(),
    detailJson: text("detail_json"),
    tenantId: text("tenant_id").references(() => tenants.id),
  },
  (table) => [
    index("idx_usage_events_user").on(table.userLogin, desc(table.createdAt)),
    index("idx_usage_events_tenant").on(table.tenantId, desc(table.createdAt)),
  ],
);

export const masMessages = sqliteTable(
  "mas_messages",
  {
    id: text("id").primaryKey(),
    sessionId: text("session_id").notNull(),
    role: text("role").notNull(),
    content: text("content").notNull(),
    agent: text("agent").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [index("idx_mas_messages_created").on(table.createdAt, table.id)],
);

export const masMemory = sqliteTable("mas_memory", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const masReferrals = sqliteTable("mas_referrals", {
  id: text("id").primaryKey(),
  sessionId: text("session_id").notNull(),
  title: text("title").notNull(),
  url: text("url").notNull(),
  category: text("category").notNull(),
  rewardText: text("reward_text").notNull(),
  clicks: integer("clicks").default(0),
  signups: integer("signups").default(0),
  createdAt: text("created_at").notNull(),
});

export const masAds = sqliteTable("mas_ads", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  tagline: text("tagline").notNull(),
  sponsor: text("sponsor").notNull(),
  badge: text("badge").notNull(),
  url: text("url").notNull(),
  ctaText: text("cta_text").notNull(),
  accentColor: text("accent_color").notNull(),
  impressions: integer("impressions").default(0),
  clicks: integer("clicks").default(0),
  createdAt: text("created_at").notNull(),
});

export const masWatchlists = sqliteTable(
  "mas_watchlists",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    userLogin: text("user_login").notNull(),
    symbolsJson: text("symbols_json").notNull(),
    itemsJson: text("items_json"),
    source: text("source").notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    tenantId: text("tenant_id").references(() => tenants.id),
  },
  (table) => [
    foreignKey({
      name: "fk_mas_watchlists_user_login",
      columns: [table.tenantId, table.userLogin],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
    index("idx_mas_watchlists_tenant_id").on(table.tenantId),
    index("idx_mas_watchlists_tenant_user_login").on(table.tenantId, table.userLogin),
  ],
);

export const masTransactions = sqliteTable(
  "mas_transactions",
  {
    id: text("id").primaryKey(),
    sessionId: text("session_id").notNull(),
    action: text("action").notNull(),
    amount: real("amount").notNull(),
    currency: text("currency").notNull(),
    customer: text("customer").notNull(),
    gateway: text("gateway").notNull(),
    gatewayRef: text("gateway_ref"),
    status: text("status").notNull(),
    checkoutUrl: text("checkout_url"),
    proposerDid: text("proposer_did").notNull(),
    authorizerDid: text("authorizer_did"),
    proofSignature: text("proof_signature"),
    note: text("note"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    tenantId: text("tenant_id").references(() => tenants.id),
  },
  (table) => [index("idx_mas_transactions_tenant_id").on(table.tenantId)],
);

export const masPromotions = sqliteTable(
  "mas_promotions",
  {
    id: text("id").primaryKey(),
    candidateId: text("candidate_id").notNull(),
    stage: text("stage").notNull().default("shadow"),
    stageStartedAt: text("stage_started_at").notNull(),
    baselineJson: text("baseline_json").notNull().default("{}"),
    appliedJson: text("applied_json").notNull().default("{}"),
    lastCheckJson: text("last_check_json"),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [index("idx_promotions_candidate").on(table.candidateId, table.createdAt)],
);

export const masCategories = sqliteTable("mas_categories", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull(),
  description: text("description").notNull(),
  icon: text("icon").notNull(),
  isActive: integer("is_active").default(1),
  sortOrder: integer("sort_order").default(0),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const masExternalAds = sqliteTable("mas_external_ads", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  network: text("network").notNull(),
  placement: text("placement").notNull(),
  title: text("title").notNull(),
  tagline: text("tagline").notNull(),
  ctaText: text("cta_text").notNull(),
  targetUrl: text("target_url").notNull(),
  bannerImageUrl: text("banner_image_url"),
  cpmRate: real("cpm_rate").default(15.0),
  cpcRate: real("cpc_rate").default(1.25),
  impressions: integer("impressions").default(0),
  clicks: integer("clicks").default(0),
  earnings: real("earnings").default(0.0),
  isActive: integer("is_active").default(1),
  createdAt: text("created_at").notNull(),
});

export const webhookReplayNonces = sqliteTable("webhook_replay_nonces", {
  nonce: text("nonce").primaryKey(),
  source: text("source").notNull(),
  createdAt: text("created_at").notNull(),
  expiresAt: text("expires_at").notNull(),
});

export const masOptionsChainCache = sqliteTable("mas_options_chain_cache", {
  id: text("id").primaryKey(),
  symbol: text("symbol").notNull(),
  expirationsJson: text("expirations_json").notNull(),
  chainsJson: text("chains_json").notNull(),
  fetchedAt: integer("fetched_at").notNull(),
  expiresAt: integer("expires_at").notNull(),
});

export const masCancelPreviews = sqliteTable("mas_cancel_previews", {
  token: text("token").primaryKey(),
  idsJson: text("ids_json"),
  createdAt: text("created_at"),
  expiresAt: text("expires_at"),
  usedAt: text("used_at"),
});

export const masLadderStates = sqliteTable("mas_ladder_states", {
  ladderId: text("ladder_id").primaryKey(),
  symbol: text("symbol"),
  entryMode: text("entry_mode"),
  specJson: text("spec_json"),
  planJson: text("plan_json"),
  placedJson: text("placed_json"),
  committedNotional: real("committed_notional"),
  stoppedBy: text("stopped_by"),
  createdAt: text("created_at"),
  updatedAt: text("updated_at"),
});

export const masLearnings = sqliteTable(
  "mas_learnings",
  {
    id: text("id").primaryKey(),
    domain: text("domain").notNull(),
    observation: text("observation").notNull(),
    evidenceRefs: text("evidence_refs").notNull().default("[]"),
    confidence: real("confidence").notNull().default(0.5),
    source: text("source").notNull().default("reflection"),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(datetime('now'))`),
    supersededBy: text("superseded_by").references((): AnySQLiteColumn => masLearnings.id),
  },
  (table) => [
    index("idx_learnings_active").on(table.supersededBy),
    index("idx_learnings_domain").on(table.domain),
  ],
);

export const masStageClaims = sqliteTable("mas_stage_claims", {
  key: text("key").primaryKey(),
  claimedAt: text("claimed_at").notNull(),
});

export const masReports = sqliteTable(
  "mas_reports",
  {
    id: text("id").primaryKey(),
    runId: text("run_id").notNull(),
    title: text("title").notNull(),
    source: text("source").notNull(),
    summary: text("summary").notNull(),
    body: text("body").notNull(),
    createdAt: text("created_at").notNull(),
    generationId: text("generation_id"),
    userLogin: text("user_login"),
    bodyR2Key: text("body_r2_key"),
    fanoutOutcome: text("fanout_outcome"),
  },
  (table) => [
    index("idx_mas_reports_created").on(desc(table.createdAt)),
    index("idx_mas_reports_user").on(table.userLogin),
    uniqueIndex("idx_mas_reports_generation").on(table.userLogin, table.generationId),
  ],
);

/**
 * Issue #7424 — the watchdog first-seen map in D1. Was one map in the
 * ScheduledAgent DO storage under SCHEDULE_WATCHDOG_FIRST_SEEN_KEY
 * (goal/schedule id → ISO first-seen stamp); now one row per id.
 * Starts empty (no rows copied from DO storage): a fresh home reads
 * every schedule as first seen now, which fails closed to "unseen"
 * for one sweep — no finding can be attributed until the next sweep
 * stamps it, exactly like a first-seen read failure.
 */
export const scheduleWatchdogFirstSeen = sqliteTable("schedule_watchdog_first_seen", {
  id: text("id").primaryKey(),
  firstSeenAt: text("first_seen_at").notNull(),
});

/**
 * Issue #7424 — the goal-firing markers in D1. Was one key per goal
 * in the ScheduledAgent DO storage (`goalFiring:<goalId>`); now one
 * row per goal. Status "running" blocks a later claim, "completed"
 * never does; a stale "running" marker (older than
 * GOAL_FIRING_STALE_MS) is takeover-eligible. Starts empty (no rows
 * copied from DO storage): a firing in flight across the cutover
 * holds its marker only in the orphaned DO storage, so a second
 * submitter after the cutover would not see it — the in-memory
 * layer on the same isolate still decides same-isolate concurrency,
 * and the window is one firing's remaining run. Reported exactly;
 * see the #7424 PR body cutover note.
 */
export const goalFiringMarkers = sqliteTable("goal_firing_markers", {
  goalId: text("goal_id").primaryKey(),
  runId: text("run_id").notNull(),
  startedMs: integer("started_ms").notNull(),
  triggeredBy: text("triggered_by").notNull(),
  status: text("status").notNull(),
});

/**
 * SupraTik goals (#7853): goal is a job, not a schedule. Separate 3NF
 * store; schedule remains when-only and is referenced for timing.
 * No row copy from unified_schedules kind=goal (#6861): this table
 * starts empty and is seeded from the builtin catalogue at cutover.
 * DDL is externalized: drizzle-kit generate derives migrations.
 */
export const tikGoals = sqliteTable(
  "tik_goals",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id"),
    ownerLogin: text("owner_login"),
    scheduleId: text("schedule_id").references(() => unifiedSchedules.id),
    title: text("title").notNull(),
    objective: text("objective").notNull(),
    operation: text("operation").notNull(),
    budgetCents: integer("budget_cents"),
    executionMode: text("execution_mode").notNull().default("approval_required"),
    subDailyOptIn: integer("sub_daily_opt_in", { mode: "boolean" }).notNull().default(false),
    builtinSeed: integer("builtin_seed", { mode: "boolean" }).notNull().default(false),
    state: text("state").notNull().default("active"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [
    index("tik_goals_owner_idx").on(t.ownerLogin, t.state),
    index("tik_goals_schedule_idx").on(t.scheduleId),
  ],
);

export const tikGoalProvenance = sqliteTable(
  "tik_goal_provenance",
  {
    goalId: text("goal_id")
      .notNull()
      .references(() => tikGoals.id),
    key: text("key").notNull(),
    valueJson: text("value_json").notNull(),
  },
  (t) => [primaryKey({ columns: [t.goalId, t.key] })],
);

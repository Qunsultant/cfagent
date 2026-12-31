/** suprasec schema — sechub capability tables (split from drizzleSchema.ts, #7895). One owner per table; non-owners consume via gateway. */
import { desc } from "drizzle-orm";
import { index, integer, primaryKey, real, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { tenants, users } from "./suprawho";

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
    tenantId: text("tenant_id").notNull(),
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
 * queryable projection (Phase 0 §3.3: tenant_id, actor_id,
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
 * verify lookup — internal_user_id indexed, tenant_id,
 * expires_at_ms, status, created_at_ms); internal_user_id
 * carries the minting login (API keys are login-bound — the
 * ApiKeyRecord keys by login, not by internal id); tenant_id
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
 * projection (Phase 0 §3.6: requester id, tenant_id indexed,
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

export const webhookReplayNonces = sqliteTable("webhook_replay_nonces", {
  nonce: text("nonce").primaryKey(),
  source: text("source").notNull(),
  createdAt: text("created_at").notNull(),
  expiresAt: text("expires_at").notNull(),
});

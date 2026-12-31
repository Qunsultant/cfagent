/** suprawho schema — sechub capability tables (split from drizzleSchema.ts, #7895). One owner per table; non-owners consume via gateway. */
import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

export const tenants = sqliteTable("tenants", {
  // #7827 item 5: SupraSet smart-seeding provenance columns lead
  // (migration 20261225235900_supraset_seed_provenance_7827), one table.
  seedHash: text("seed_hash"),
  seedVersion: integer("seed_version"),
  operatorModified: integer("operator_modified").default(0).notNull(),
  id: text("id").primaryKey(),
  kind: text("kind").notNull(),
  displayName: text("display_name"),
  createdAt: text("created_at").notNull(),
});

export const users = sqliteTable(
  "users",
  {
    // #7827 item 5: SupraSet smart-seeding provenance columns lead
    // (migration 20261225235900_supraset_seed_provenance_7827), one table.
    seedHash: text("seed_hash"),
    seedVersion: integer("seed_version"),
    operatorModified: integer("operator_modified").default(0).notNull(),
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
 * tenant_id) key and added the IDP attribute columns: the old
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
    tenantId: text("tenant_id"),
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
    tenantId: text("tenant_id").notNull(),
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

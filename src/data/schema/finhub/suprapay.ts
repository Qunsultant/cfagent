/** suprapay schema — finhub capability tables (split from drizzleSchema.ts, #7895). One owner per table; non-owners consume via doors. */
import {
  foreignKey,
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { agentReferralCodes } from "../bizhub/supramkt";
import { agentProductBundles, agentProducts, productVersions } from "../bizhub/suprasku";
import { agentSubscriptions } from "./suprasub";
import { tenants, users } from "../sechub/suprawho";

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

/**
 * Free-run allowance per family (#3305, sub-issue of #3241). One
 * row per screener family with the current allowance (runs per
 * UTC calendar month), operator data seeded at 10. This schema
 * MAPS the table; DDL authority lives in migration 0043
 * (src/data/migrationRunner.ts).
 */
export const agentFreeRunAllowances = sqliteTable("agent_free_run_allowances", {
  // #7827 item 5: SupraSet smart-seeding provenance columns lead
  // (migration 20261225235900_supraset_seed_provenance_7827), one table.
  seedHash: text("seed_hash"),
  seedVersion: integer("seed_version"),
  operatorModified: integer("operator_modified").default(0).notNull(),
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
  // #7827 item 5: SupraSet smart-seeding provenance columns lead
  // (migration 20261225235900_supraset_seed_provenance_7827), one table.
  seedHash: text("seed_hash"),
  seedVersion: integer("seed_version"),
  operatorModified: integer("operator_modified").default(0).notNull(),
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
  // #7827 item 5: SupraSet smart-seeding provenance columns lead
  // (migration 20261225235900_supraset_seed_provenance_7827), one table.
  seedHash: text("seed_hash"),
  seedVersion: integer("seed_version"),
  operatorModified: integer("operator_modified").default(0).notNull(),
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
 * Native ledger rows (#2192, sub-issue of #2012, umbrella
 * #2146). This schema MAPS the table; it does not create it
 * — DDL authority lives in migration 0012
 * (src/data/migrationRunner.ts), and a test pins that this
 * mapping and that DDL agree on columns. Row shape mirrors
 * the cfpay twin (src/supra/suprapay/core/cfpayLedger.ts) with the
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

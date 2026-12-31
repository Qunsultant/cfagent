/** supramkt schema — bizhub capability tables (split from drizzleSchema.ts, #7895). One owner per table; non-owners consume via gateway. */
import { sql } from "drizzle-orm";
import {
  foreignKey,
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  unique,
} from "drizzle-orm/sqlite-core";
import { agentProducts } from "./suprasku";
import { tenants, users } from "../sechub/suprawho";

/**
 * Referral-credit + lifecycle tables (#2208, migration 0015).
 * Column names match migration 0015 exactly; the test pins the
 * two together. agent_referral_earnings is a SEPARATE balance
 * from agent_credit_claims (failure credits) — never joined.
 */
export const agentReferralRules = sqliteTable("agent_referral_rules", {
  // #7827 item 5: SupraSet smart-seeding provenance columns lead
  // (migration 20261225235900_supraset_seed_provenance_7827), one table.
  seedHash: text("seed_hash"),
  seedVersion: integer("seed_version"),
  operatorModified: integer("operator_modified").default(0).notNull(),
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
 * Referral / invite code rules (#3307 slice 1, migration 0066):
 * one row per (productId, issuer) — the ONLY source of
 * issuance/redemption terms. This schema MAPS the table; DDL
 * authority lives in migration 0066.
 */
export const agentReferralCodeRules = sqliteTable(
  "agent_referral_code_rules",
  {
    // #7827 item 5: SupraSet smart-seeding provenance columns lead
    // (migration 20261225235900_supraset_seed_provenance_7827), one table.
    seedHash: text("seed_hash"),
    seedVersion: integer("seed_version"),
    operatorModified: integer("operator_modified").default(0).notNull(),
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

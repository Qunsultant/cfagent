/** suprasub schema — finhub capability tables (split from drizzleSchema.ts, #7895). One owner per table; non-owners consume via gateway. */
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
import { agentProducts } from "../bizhub/suprasku";
import { agentBundlePurchases } from "./suprapay";
import { users } from "../sechub/suprawho";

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

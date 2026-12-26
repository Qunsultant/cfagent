-- @deprecated superseded-by: src/data/migrations/20261226214246_baseline_8399.sql
-- ENEO S8 (#6128): transactional JSON columns to structured tables.
-- agent_billing_policy EAV key/value_json -> typed singleton + child tables.
-- agent_subscription_plans.features_json -> agent_subscription_plan_features.
-- #7827 item 2 structure-only: the INSERT..SELECT statements are
-- the data-preserving rebuild (existing rows move to the new
-- shape); no seed VALUES live here. Default periods/dunning rows
-- for a policy with no EAV source rows are seeded by
-- ensureBillingPolicySchema from PROPOSED_SEED_BILLING_POLICY.
PRAGMA foreign_keys=OFF;
--> statement-breakpoint
CREATE TABLE "agent_billing_policy__s8" (
	`id` integer PRIMARY KEY NOT NULL,
	`billing_period_default` text NOT NULL,
	`grace_period_days` integer NOT NULL,
	`downgrade_timing` text NOT NULL,
	`proration_behavior` text NOT NULL,
	`repurchase_migration` text NOT NULL,
	`cfpay_channel_fixed_price_usd` real,
	`top_up_min_usd` real NOT NULL,
	`top_up_max_usd` real NOT NULL,
	`annual_discount_pct` real NOT NULL,
	`offer_enabled` integer NOT NULL,
	`offer_trigger_manual_402` integer NOT NULL,
	`offer_trigger_skip_notice` integer NOT NULL,
	`offer_trigger_trial_end` integer NOT NULL,
	`offer_trigger_quota_exhausted` integer NOT NULL,
	`offer_trigger_ambient` integer NOT NULL,
	`offer_dismiss_cooldown_days` integer NOT NULL,
	`offer_show_proposed` integer NOT NULL,
	`offer_downgrades_enabled` integer NOT NULL,
	`offer_runs_packs_enabled` integer NOT NULL,
	`offer_mention_referral` integer NOT NULL,
	`offer_mention_free_access` integer NOT NULL,
	`updated_at_ms` integer NOT NULL
);
--> statement-breakpoint
INSERT INTO "agent_billing_policy__s8" SELECT 1,
	COALESCE(json_extract((SELECT value_json FROM agent_billing_policy WHERE key='billing_period_default'),'$'),'monthly'),
	COALESCE(json_extract((SELECT value_json FROM agent_billing_policy WHERE key='grace_period_days'),'$'),7),
	COALESCE(json_extract((SELECT value_json FROM agent_billing_policy WHERE key='downgrade_timing'),'$'),'period_end'),
	COALESCE(json_extract((SELECT value_json FROM agent_billing_policy WHERE key='proration_behavior'),'$'),'create_prorations'),
	COALESCE(json_extract((SELECT value_json FROM agent_billing_policy WHERE key='repurchase_migration'),'$'),'grandfather'),
	json_extract((SELECT value_json FROM agent_billing_policy WHERE key='cfpay_channel_fixed_price_usd'),'$'),
	COALESCE(json_extract((SELECT value_json FROM agent_billing_policy WHERE key='top_up_min_usd'),'$'),1),
	COALESCE(json_extract((SELECT value_json FROM agent_billing_policy WHERE key='top_up_max_usd'),'$'),500),
	COALESCE(json_extract((SELECT value_json FROM agent_billing_policy WHERE key='annual_discount_pct'),'$'),15),
	COALESCE(json_extract((SELECT value_json FROM agent_billing_policy WHERE key='offer_rules'),'$.enabled'),1),
	COALESCE(json_extract((SELECT value_json FROM agent_billing_policy WHERE key='offer_rules'),'$.triggersEnabled.manual402'),1),
	COALESCE(json_extract((SELECT value_json FROM agent_billing_policy WHERE key='offer_rules'),'$.triggersEnabled.skipNotice'),1),
	COALESCE(json_extract((SELECT value_json FROM agent_billing_policy WHERE key='offer_rules'),'$.triggersEnabled.trialEnd'),1),
	COALESCE(json_extract((SELECT value_json FROM agent_billing_policy WHERE key='offer_rules'),'$.triggersEnabled.quotaExhausted'),1),
	COALESCE(json_extract((SELECT value_json FROM agent_billing_policy WHERE key='offer_rules'),'$.triggersEnabled.ambient'),1),
	COALESCE(json_extract((SELECT value_json FROM agent_billing_policy WHERE key='offer_rules'),'$.dismissCooldownDays'),7),
	COALESCE(json_extract((SELECT value_json FROM agent_billing_policy WHERE key='offer_rules'),'$.showProposed'),1),
	COALESCE(json_extract((SELECT value_json FROM agent_billing_policy WHERE key='offer_rules'),'$.downgradesEnabled'),1),
	COALESCE(json_extract((SELECT value_json FROM agent_billing_policy WHERE key='offer_rules'),'$.runsPacksEnabled'),1),
	COALESCE(json_extract((SELECT value_json FROM agent_billing_policy WHERE key='offer_rules'),'$.mentionsEnabled.referral'),1),
	COALESCE(json_extract((SELECT value_json FROM agent_billing_policy WHERE key='offer_rules'),'$.mentionsEnabled.freeAccess'),1),
	COALESCE((SELECT MAX(updated_at_ms) FROM agent_billing_policy),0);
--> statement-breakpoint
CREATE TABLE "agent_billing_policy_periods" (`period` text PRIMARY KEY NOT NULL);
--> statement-breakpoint
INSERT OR IGNORE INTO "agent_billing_policy_periods" SELECT je.value FROM agent_billing_policy, json_each(agent_billing_policy.value_json) je WHERE agent_billing_policy.key='billing_periods_allowed';
--> statement-breakpoint
CREATE TABLE "agent_billing_policy_dunning" (`position` integer PRIMARY KEY NOT NULL, `delay_days` integer NOT NULL);
--> statement-breakpoint
INSERT INTO "agent_billing_policy_dunning" SELECT je.key, je.value FROM agent_billing_policy, json_each(agent_billing_policy.value_json) je WHERE agent_billing_policy.key='dunning_retry_schedule';
--> statement-breakpoint
CREATE TABLE "agent_billing_policy_stripe_prices" (`kind` text NOT NULL, `item_id` text NOT NULL, `stripe_price_id` text NOT NULL, PRIMARY KEY(`kind`,`item_id`));
--> statement-breakpoint
INSERT INTO "agent_billing_policy_stripe_prices" SELECT 'plan', je.key, je.value FROM agent_billing_policy, json_each(agent_billing_policy.value_json) je WHERE agent_billing_policy.key='stripe_price_by_plan';
--> statement-breakpoint
INSERT INTO "agent_billing_policy_stripe_prices" SELECT 'bundle', je.key, je.value FROM agent_billing_policy, json_each(agent_billing_policy.value_json) je WHERE agent_billing_policy.key='stripe_price_by_bundle';
--> statement-breakpoint
DROP TABLE "agent_billing_policy";
--> statement-breakpoint
ALTER TABLE "agent_billing_policy__s8" RENAME TO "agent_billing_policy";
--> statement-breakpoint
CREATE TABLE "agent_subscription_plan_features" (`plan_id` text NOT NULL, `position` integer NOT NULL, `feature` text NOT NULL, PRIMARY KEY(`plan_id`,`position`), FOREIGN KEY ("plan_id") REFERENCES "agent_subscription_plans"("id"));
--> statement-breakpoint
INSERT INTO "agent_subscription_plan_features" SELECT p.id, je.key, je.value FROM agent_subscription_plans p, json_each(p.features_json) je WHERE p.features_json IS NOT NULL AND json_valid(p.features_json);
--> statement-breakpoint
ALTER TABLE "agent_subscription_plans" DROP COLUMN "features_json";

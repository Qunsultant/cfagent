-- @deprecated superseded-by: src/data/migrations/20261226214246_baseline_8399.sql
-- ENEO S6 (#6122): tenant_id foreign key to tenants(id), homogeneous family.
PRAGMA foreign_keys=OFF;
--> statement-breakpoint
CREATE TABLE "agent_approved_free_quota_counts__s6" (
	`tenant_id` text NOT NULL,
	`user_login` text NOT NULL,
	`family` text NOT NULL,
	`period` text NOT NULL,
	`used` integer DEFAULT 0 NOT NULL,
	`updated_at_ms` integer NOT NULL,
	PRIMARY KEY(`tenant_id`, `user_login`, `family`, `period`)
, FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"));
--> statement-breakpoint
INSERT INTO "agent_approved_free_quota_counts__s6" ("tenant_id","user_login","family","period","used","updated_at_ms") SELECT "tenant_id","user_login","family","period","used","updated_at_ms" FROM "agent_approved_free_quota_counts";
--> statement-breakpoint
DROP TABLE "agent_approved_free_quota_counts";
--> statement-breakpoint
ALTER TABLE "agent_approved_free_quota_counts__s6" RENAME TO "agent_approved_free_quota_counts";
--> statement-breakpoint
CREATE TABLE "agent_audit_chain__s6" (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`sequence` integer NOT NULL,
	`action` text NOT NULL,
	`payload_hash` text NOT NULL,
	`prev_hash` text NOT NULL,
	`entry_hash` text NOT NULL,
	`created_at_ms` integer NOT NULL
, FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"));
--> statement-breakpoint
INSERT INTO "agent_audit_chain__s6" ("id","tenant_id","sequence","action","payload_hash","prev_hash","entry_hash","created_at_ms") SELECT "id","tenant_id","sequence","action","payload_hash","prev_hash","entry_hash","created_at_ms" FROM "agent_audit_chain";
--> statement-breakpoint
DROP TABLE "agent_audit_chain";
--> statement-breakpoint
ALTER TABLE "agent_audit_chain__s6" RENAME TO "agent_audit_chain";
--> statement-breakpoint
CREATE INDEX `agent_audit_chain_tenant_seq_idx` ON `agent_audit_chain` (`tenant_id`,`sequence`);
--> statement-breakpoint
CREATE INDEX `agent_audit_chain_tenant_created_idx` ON `agent_audit_chain` (`tenant_id`,`created_at_ms`);
--> statement-breakpoint
CREATE TABLE "agent_billing_customers__s6" (
	`user_id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`stripe_customer_id` text NOT NULL,
	`created_at_ms` integer NOT NULL,
	`updated_at_ms` integer NOT NULL
, FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"));
--> statement-breakpoint
INSERT INTO "agent_billing_customers__s6" ("user_id","tenant_id","stripe_customer_id","created_at_ms","updated_at_ms") SELECT "user_id","tenant_id","stripe_customer_id","created_at_ms","updated_at_ms" FROM "agent_billing_customers";
--> statement-breakpoint
DROP TABLE "agent_billing_customers";
--> statement-breakpoint
ALTER TABLE "agent_billing_customers__s6" RENAME TO "agent_billing_customers";
--> statement-breakpoint
CREATE TABLE "agent_cfpay_channel_purchases__s6" (
	`id` text PRIMARY KEY NOT NULL,
	`user_login` text NOT NULL,
	`tenant_id` text NOT NULL,
	`email` text NOT NULL,
	`family` text NOT NULL,
	`expected_price_usd` real NOT NULL,
	`status` text NOT NULL,
	`created_at_ms` integer NOT NULL,
	`fulfilled_at_ms` integer,
	`payment_intent_id` text,
	`fulfil_skipped_reason` text
, FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"));
--> statement-breakpoint
INSERT INTO "agent_cfpay_channel_purchases__s6" ("id","user_login","tenant_id","email","family","expected_price_usd","status","created_at_ms","fulfilled_at_ms","payment_intent_id","fulfil_skipped_reason") SELECT "id","user_login","tenant_id","email","family","expected_price_usd","status","created_at_ms","fulfilled_at_ms","payment_intent_id","fulfil_skipped_reason" FROM "agent_cfpay_channel_purchases";
--> statement-breakpoint
DROP TABLE "agent_cfpay_channel_purchases";
--> statement-breakpoint
ALTER TABLE "agent_cfpay_channel_purchases__s6" RENAME TO "agent_cfpay_channel_purchases";
--> statement-breakpoint
CREATE INDEX `idx_cfpay_channel_user` ON `agent_cfpay_channel_purchases` (`user_login`);
--> statement-breakpoint
CREATE TABLE "agent_chain_identities__s6" (
	`tenant_id` text NOT NULL,
	`chain_id` text NOT NULL,
	`created_at` text NOT NULL,
	PRIMARY KEY(`tenant_id`, `chain_id`)
, FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"));
--> statement-breakpoint
INSERT INTO "agent_chain_identities__s6" ("tenant_id","chain_id","created_at") SELECT "tenant_id","chain_id","created_at" FROM "agent_chain_identities";
--> statement-breakpoint
DROP TABLE "agent_chain_identities";
--> statement-breakpoint
ALTER TABLE "agent_chain_identities__s6" RENAME TO "agent_chain_identities";
--> statement-breakpoint
CREATE TABLE "agent_commercial_accounts__s6" (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`tier` text NOT NULL,
	`tier_source` text,
	`credits_usd` real NOT NULL,
	`included_runs` integer NOT NULL,
	`unlimited_free_granted_by` text,
	`unlimited_free_reason` text,
	`unlimited_free_expires_at_ms` integer,
	`segment` text DEFAULT 'default' NOT NULL,
	`updated_at_ms` integer NOT NULL
, FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"));
--> statement-breakpoint
INSERT INTO "agent_commercial_accounts__s6" ("id","tenant_id","tier","tier_source","credits_usd","included_runs","unlimited_free_granted_by","unlimited_free_reason","unlimited_free_expires_at_ms","segment","updated_at_ms") SELECT "id","tenant_id","tier","tier_source","credits_usd","included_runs","unlimited_free_granted_by","unlimited_free_reason","unlimited_free_expires_at_ms","segment","updated_at_ms" FROM "agent_commercial_accounts";
--> statement-breakpoint
DROP TABLE "agent_commercial_accounts";
--> statement-breakpoint
ALTER TABLE "agent_commercial_accounts__s6" RENAME TO "agent_commercial_accounts";
--> statement-breakpoint
CREATE TABLE "agent_digest_subscriber_emails__s6" (
	`user_id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`email` text NOT NULL,
	`updated_at_ms` integer NOT NULL
, FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"));
--> statement-breakpoint
INSERT INTO "agent_digest_subscriber_emails__s6" ("user_id","tenant_id","email","updated_at_ms") SELECT "user_id","tenant_id","email","updated_at_ms" FROM "agent_digest_subscriber_emails";
--> statement-breakpoint
DROP TABLE "agent_digest_subscriber_emails";
--> statement-breakpoint
ALTER TABLE "agent_digest_subscriber_emails__s6" RENAME TO "agent_digest_subscriber_emails";
--> statement-breakpoint
CREATE TABLE "agent_governance__s6" (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`scope` text NOT NULL,
	`scope_id` text,
	`state` text NOT NULL,
	`set_by` text NOT NULL,
	`set_at_ms` integer NOT NULL,
	`reason` text NOT NULL,
	`version` integer NOT NULL,
	`provenance` text NOT NULL
, FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"));
--> statement-breakpoint
INSERT INTO "agent_governance__s6" ("id","tenant_id","scope","scope_id","state","set_by","set_at_ms","reason","version","provenance") SELECT "id","tenant_id","scope","scope_id","state","set_by","set_at_ms","reason","version","provenance" FROM "agent_governance";
--> statement-breakpoint
DROP TABLE "agent_governance";
--> statement-breakpoint
ALTER TABLE "agent_governance__s6" RENAME TO "agent_governance";
--> statement-breakpoint
CREATE INDEX `agent_governance_tenant_scope_idx` ON `agent_governance` (`tenant_id`,`scope`,`scope_id`,"set_at_ms" desc);
--> statement-breakpoint
CREATE TABLE "agent_identity_attribute_index__s6" (
	`tenant_id` text NOT NULL,
	`attribute_name` text NOT NULL,
	`attribute_value_normalized` text NOT NULL,
	`internal_user_id` text NOT NULL,
	`source` text NOT NULL,
	`updated_at_ms` integer NOT NULL,
	PRIMARY KEY(`tenant_id`, `attribute_name`, `attribute_value_normalized`, `internal_user_id`)
, FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"));
--> statement-breakpoint
INSERT INTO "agent_identity_attribute_index__s6" ("tenant_id","attribute_name","attribute_value_normalized","internal_user_id","source","updated_at_ms") SELECT "tenant_id","attribute_name","attribute_value_normalized","internal_user_id","source","updated_at_ms" FROM "agent_identity_attribute_index";
--> statement-breakpoint
DROP TABLE "agent_identity_attribute_index";
--> statement-breakpoint
ALTER TABLE "agent_identity_attribute_index__s6" RENAME TO "agent_identity_attribute_index";
--> statement-breakpoint
CREATE TABLE "agent_market_edges__s6" (
	`tenant_id` text NOT NULL,
	`from_type` text NOT NULL,
	`from_key` text NOT NULL,
	`relation` text NOT NULL,
	`to_type` text NOT NULL,
	`to_key` text NOT NULL,
	`weight` real NOT NULL,
	`provenance` text NOT NULL,
	`created_at_ms` integer NOT NULL,
	`updated_at_ms` integer NOT NULL,
	PRIMARY KEY(`tenant_id`, `from_type`, `from_key`, `relation`, `to_type`, `to_key`)
, FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"));
--> statement-breakpoint
INSERT INTO "agent_market_edges__s6" ("tenant_id","from_type","from_key","relation","to_type","to_key","weight","provenance","created_at_ms","updated_at_ms") SELECT "tenant_id","from_type","from_key","relation","to_type","to_key","weight","provenance","created_at_ms","updated_at_ms" FROM "agent_market_edges";
--> statement-breakpoint
DROP TABLE "agent_market_edges";
--> statement-breakpoint
ALTER TABLE "agent_market_edges__s6" RENAME TO "agent_market_edges";
--> statement-breakpoint
CREATE INDEX `agent_market_edges_tenant_from_idx` ON `agent_market_edges` (`tenant_id`,`from_type`,`from_key`,`relation`);
--> statement-breakpoint
CREATE TABLE "agent_market_nodes__s6" (
	`tenant_id` text NOT NULL,
	`node_type` text NOT NULL,
	`node_key` text NOT NULL,
	`label` text NOT NULL,
	`created_at_ms` integer NOT NULL,
	`updated_at_ms` integer NOT NULL,
	PRIMARY KEY(`tenant_id`, `node_type`, `node_key`)
, FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"));
--> statement-breakpoint
INSERT INTO "agent_market_nodes__s6" ("tenant_id","node_type","node_key","label","created_at_ms","updated_at_ms") SELECT "tenant_id","node_type","node_key","label","created_at_ms","updated_at_ms" FROM "agent_market_nodes";
--> statement-breakpoint
DROP TABLE "agent_market_nodes";
--> statement-breakpoint
ALTER TABLE "agent_market_nodes__s6" RENAME TO "agent_market_nodes";
--> statement-breakpoint
CREATE INDEX `agent_market_nodes_tenant_type_idx` ON `agent_market_nodes` (`tenant_id`,`node_type`,`node_key`);
--> statement-breakpoint
CREATE TABLE "agent_mcp_jobs__s6" (
	`id` text PRIMARY KEY NOT NULL,
	`owner_login` text NOT NULL,
	`tenant_id` text,
	`receipt_hash` text,
	`capability` text NOT NULL,
	`tool_name` text NOT NULL,
	`status` text NOT NULL,
	`payload_json` text NOT NULL,
	`result_json` text,
	`error_text` text,
	`traceparent` text,
	`created_at_ms` integer NOT NULL,
	`updated_at_ms` integer NOT NULL
, FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"));
--> statement-breakpoint
INSERT INTO "agent_mcp_jobs__s6" ("id","owner_login","tenant_id","receipt_hash","capability","tool_name","status","payload_json","result_json","error_text","traceparent","created_at_ms","updated_at_ms") SELECT "id","owner_login","tenant_id","receipt_hash","capability","tool_name","status","payload_json","result_json","error_text","traceparent","created_at_ms","updated_at_ms" FROM "agent_mcp_jobs";
--> statement-breakpoint
DROP TABLE "agent_mcp_jobs";
--> statement-breakpoint
ALTER TABLE "agent_mcp_jobs__s6" RENAME TO "agent_mcp_jobs";
--> statement-breakpoint
CREATE INDEX `agent_mcp_jobs_owner_created_idx` ON `agent_mcp_jobs` (`owner_login`,"created_at_ms" desc);
--> statement-breakpoint
CREATE INDEX `agent_mcp_jobs_receipt_created_idx` ON `agent_mcp_jobs` (`receipt_hash`,"created_at_ms" desc);
--> statement-breakpoint
CREATE TABLE "agent_mesh_trace_hops__s6" (
	`trace_id` text NOT NULL,
	`span_id` text NOT NULL,
	`parent_span_id` text,
	`kind` text NOT NULL,
	`operation` text NOT NULL,
	`timestamp_ms` integer NOT NULL,
	`tenant_id` text,
	`caller` text,
	`agent_name` text,
	`job_id` text,
	`note` text,
	PRIMARY KEY(`trace_id`, `span_id`)
, FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"));
--> statement-breakpoint
INSERT INTO "agent_mesh_trace_hops__s6" ("trace_id","span_id","parent_span_id","kind","operation","timestamp_ms","tenant_id","caller","agent_name","job_id","note") SELECT "trace_id","span_id","parent_span_id","kind","operation","timestamp_ms","tenant_id","caller","agent_name","job_id","note" FROM "agent_mesh_trace_hops";
--> statement-breakpoint
DROP TABLE "agent_mesh_trace_hops";
--> statement-breakpoint
ALTER TABLE "agent_mesh_trace_hops__s6" RENAME TO "agent_mesh_trace_hops";
--> statement-breakpoint
CREATE INDEX `agent_mesh_trace_hops_trace_idx` ON `agent_mesh_trace_hops` (`trace_id`,`timestamp_ms`);
--> statement-breakpoint
CREATE TABLE "agent_nav_tenant_allowances__s6" (
	`tenant_id` text PRIMARY KEY NOT NULL,
	`allowed_ids_json` text NOT NULL,
	`updated_at_ms` integer NOT NULL,
	`updated_by` text NOT NULL
, FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"));
--> statement-breakpoint
INSERT INTO "agent_nav_tenant_allowances__s6" ("tenant_id","allowed_ids_json","updated_at_ms","updated_by") SELECT "tenant_id","allowed_ids_json","updated_at_ms","updated_by" FROM "agent_nav_tenant_allowances";
--> statement-breakpoint
DROP TABLE "agent_nav_tenant_allowances";
--> statement-breakpoint
ALTER TABLE "agent_nav_tenant_allowances__s6" RENAME TO "agent_nav_tenant_allowances";
--> statement-breakpoint
CREATE TABLE "agent_nav_user_allowlists__s6" (
	`user_id` text PRIMARY KEY NOT NULL,
	`tenant_id` text,
	`allowed_ids_json` text NOT NULL,
	`saved_presets_allowed` integer NOT NULL,
	`updated_at_ms` integer NOT NULL,
	`updated_by` text NOT NULL
, FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"));
--> statement-breakpoint
INSERT INTO "agent_nav_user_allowlists__s6" ("user_id","tenant_id","allowed_ids_json","saved_presets_allowed","updated_at_ms","updated_by") SELECT "user_id","tenant_id","allowed_ids_json","saved_presets_allowed","updated_at_ms","updated_by" FROM "agent_nav_user_allowlists";
--> statement-breakpoint
DROP TABLE "agent_nav_user_allowlists";
--> statement-breakpoint
ALTER TABLE "agent_nav_user_allowlists__s6" RENAME TO "agent_nav_user_allowlists";
--> statement-breakpoint
CREATE INDEX `agent_nav_user_allowlists_tenant_idx` ON `agent_nav_user_allowlists` (`tenant_id`);
--> statement-breakpoint
CREATE TABLE "agent_notification_preferences__s6" (
	`user_id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`digest_enabled` integer NOT NULL,
	`welcome_enabled` integer NOT NULL,
	`updated_at_ms` integer NOT NULL
, FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"));
--> statement-breakpoint
INSERT INTO "agent_notification_preferences__s6" ("user_id","tenant_id","digest_enabled","welcome_enabled","updated_at_ms") SELECT "user_id","tenant_id","digest_enabled","welcome_enabled","updated_at_ms" FROM "agent_notification_preferences";
--> statement-breakpoint
DROP TABLE "agent_notification_preferences";
--> statement-breakpoint
ALTER TABLE "agent_notification_preferences__s6" RENAME TO "agent_notification_preferences";
--> statement-breakpoint
CREATE TABLE "agent_onboarding_state__s6" (
	`user_login` text PRIMARY KEY NOT NULL,
	`tenant_id` text,
	`current_step` integer DEFAULT 1 NOT NULL,
	`completed_at_ms` integer,
	`trial_plan_id` text,
	`trial_started_at_ms` integer,
	`updated_at_ms` integer NOT NULL
, FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"));
--> statement-breakpoint
INSERT INTO "agent_onboarding_state__s6" ("user_login","tenant_id","current_step","completed_at_ms","trial_plan_id","trial_started_at_ms","updated_at_ms") SELECT "user_login","tenant_id","current_step","completed_at_ms","trial_plan_id","trial_started_at_ms","updated_at_ms" FROM "agent_onboarding_state";
--> statement-breakpoint
DROP TABLE "agent_onboarding_state";
--> statement-breakpoint
ALTER TABLE "agent_onboarding_state__s6" RENAME TO "agent_onboarding_state";
--> statement-breakpoint
CREATE TABLE "agent_referral_attributions__s6" (
	`referred_user_id` text PRIMARY KEY NOT NULL,
	`referrer_user_id` text NOT NULL,
	`tenant_id` text NOT NULL,
	`source` text NOT NULL,
	`created_at_ms` integer NOT NULL
, FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"));
--> statement-breakpoint
INSERT INTO "agent_referral_attributions__s6" ("referred_user_id","referrer_user_id","tenant_id","source","created_at_ms") SELECT "referred_user_id","referrer_user_id","tenant_id","source","created_at_ms" FROM "agent_referral_attributions";
--> statement-breakpoint
DROP TABLE "agent_referral_attributions";
--> statement-breakpoint
ALTER TABLE "agent_referral_attributions__s6" RENAME TO "agent_referral_attributions";
--> statement-breakpoint
CREATE INDEX `agent_referral_attributions_referrer_idx` ON `agent_referral_attributions` (`referrer_user_id`,`created_at_ms`);
--> statement-breakpoint
CREATE TABLE "agent_referral_trial_extensions__s6" (
	`id` text PRIMARY KEY NOT NULL,
	`referrer_user_id` text NOT NULL,
	`referred_user_id` text NOT NULL,
	`tenant_id` text NOT NULL,
	`days_granted` integer NOT NULL,
	`status` text NOT NULL,
	`subscription_id` text,
	`granted_at_ms` integer NOT NULL,
	`expires_at_ms` integer,
	`applied_at_ms` integer,
	`consumed_at_ms` integer
, FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"));
--> statement-breakpoint
INSERT INTO "agent_referral_trial_extensions__s6" ("id","referrer_user_id","referred_user_id","tenant_id","days_granted","status","subscription_id","granted_at_ms","expires_at_ms","applied_at_ms","consumed_at_ms") SELECT "id","referrer_user_id","referred_user_id","tenant_id","days_granted","status","subscription_id","granted_at_ms","expires_at_ms","applied_at_ms","consumed_at_ms" FROM "agent_referral_trial_extensions";
--> statement-breakpoint
DROP TABLE "agent_referral_trial_extensions";
--> statement-breakpoint
ALTER TABLE "agent_referral_trial_extensions__s6" RENAME TO "agent_referral_trial_extensions";
--> statement-breakpoint
CREATE INDEX `agent_referral_trial_extensions_referrer_idx` ON `agent_referral_trial_extensions` (`referrer_user_id`,`granted_at_ms`);
--> statement-breakpoint
CREATE INDEX `agent_referral_trial_extensions_referred_idx` ON `agent_referral_trial_extensions` (`referred_user_id`);
--> statement-breakpoint
CREATE TABLE "agent_report_identities__s6" (
	`tenant_id` text NOT NULL,
	`report_id` text NOT NULL,
	`created_at` text NOT NULL,
	PRIMARY KEY(`tenant_id`, `report_id`)
, FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"));
--> statement-breakpoint
INSERT INTO "agent_report_identities__s6" ("tenant_id","report_id","created_at") SELECT "tenant_id","report_id","created_at" FROM "agent_report_identities";
--> statement-breakpoint
DROP TABLE "agent_report_identities";
--> statement-breakpoint
ALTER TABLE "agent_report_identities__s6" RENAME TO "agent_report_identities";
--> statement-breakpoint
CREATE TABLE "agent_shard_jobs__s6" (
	`tenant_id` text NOT NULL,
	`workspace_id` text NOT NULL,
	`chain_id` text NOT NULL,
	`job_key` text NOT NULL,
	`version` integer NOT NULL,
	`status` text NOT NULL,
	`stage` text NOT NULL,
	`capability_id` text NOT NULL,
	`detail` text NOT NULL,
	`result_json` text NOT NULL,
	`created_at_ms` integer NOT NULL,
	`updated_at_ms` integer NOT NULL,
	`provenance_writer` text NOT NULL,
	`provenance_source_do` text NOT NULL,
	`provenance_source_version` text NOT NULL,
	`workflow_run_id` text,
	PRIMARY KEY(`tenant_id`, `chain_id`, `job_key`, `version`)
, FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"));
--> statement-breakpoint
INSERT INTO "agent_shard_jobs__s6" ("tenant_id","workspace_id","chain_id","job_key","version","status","stage","capability_id","detail","result_json","created_at_ms","updated_at_ms","provenance_writer","provenance_source_do","provenance_source_version","workflow_run_id") SELECT "tenant_id","workspace_id","chain_id","job_key","version","status","stage","capability_id","detail","result_json","created_at_ms","updated_at_ms","provenance_writer","provenance_source_do","provenance_source_version","workflow_run_id" FROM "agent_shard_jobs";
--> statement-breakpoint
DROP TABLE "agent_shard_jobs";
--> statement-breakpoint
ALTER TABLE "agent_shard_jobs__s6" RENAME TO "agent_shard_jobs";
--> statement-breakpoint
CREATE TABLE "agent_synthesized_schedules__s6" (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`workspace_id` text NOT NULL,
	`schedule_id` text NOT NULL,
	`chain_id` text NOT NULL,
	`version` integer NOT NULL,
	`status` text NOT NULL,
	`kind` text NOT NULL,
	`cron` text,
	`created_at_ms` integer NOT NULL,
	`updated_at_ms` integer NOT NULL,
	`provenance_writer` text NOT NULL,
	`provenance_source_do` text NOT NULL,
	`provenance_source_version` text NOT NULL
, FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"));
--> statement-breakpoint
INSERT INTO "agent_synthesized_schedules__s6" ("id","tenant_id","workspace_id","schedule_id","chain_id","version","status","kind","cron","created_at_ms","updated_at_ms","provenance_writer","provenance_source_do","provenance_source_version") SELECT "id","tenant_id","workspace_id","schedule_id","chain_id","version","status","kind","cron","created_at_ms","updated_at_ms","provenance_writer","provenance_source_do","provenance_source_version" FROM "agent_synthesized_schedules";
--> statement-breakpoint
DROP TABLE "agent_synthesized_schedules";
--> statement-breakpoint
ALTER TABLE "agent_synthesized_schedules__s6" RENAME TO "agent_synthesized_schedules";
--> statement-breakpoint
CREATE INDEX `agent_synthesized_schedules_tenant_schedule_idx` ON `agent_synthesized_schedules` (`tenant_id`,`schedule_id`,"version" desc);
--> statement-breakpoint
CREATE TABLE "agent_synthesized_source__s6" (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`workspace_id` text NOT NULL,
	`status` text NOT NULL,
	`kind` text NOT NULL,
	`cron` text,
	`created_at_ms` integer NOT NULL,
	`updated_at_ms` integer NOT NULL,
	`provenance_writer` text NOT NULL,
	`provenance_source_do` text NOT NULL,
	`provenance_source_version` text NOT NULL,
	`record_json` text NOT NULL
, FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"));
--> statement-breakpoint
INSERT INTO "agent_synthesized_source__s6" ("id","tenant_id","workspace_id","status","kind","cron","created_at_ms","updated_at_ms","provenance_writer","provenance_source_do","provenance_source_version","record_json") SELECT "id","tenant_id","workspace_id","status","kind","cron","created_at_ms","updated_at_ms","provenance_writer","provenance_source_do","provenance_source_version","record_json" FROM "agent_synthesized_source";
--> statement-breakpoint
DROP TABLE "agent_synthesized_source";
--> statement-breakpoint
ALTER TABLE "agent_synthesized_source__s6" RENAME TO "agent_synthesized_source";
--> statement-breakpoint
CREATE INDEX `agent_synthesized_source_tenant_id_idx` ON `agent_synthesized_source` (`tenant_id`);
--> statement-breakpoint
CREATE INDEX `agent_synthesized_source_tenant_status_idx` ON `agent_synthesized_source` (`tenant_id`,`status`);
--> statement-breakpoint
CREATE TABLE "agent_tenant_channels__s6" (
	`tenant_id` text PRIMARY KEY NOT NULL,
	`email_enabled` integer DEFAULT 1 NOT NULL,
	`slack_enabled` integer DEFAULT 1 NOT NULL,
	`webhook_enabled` integer DEFAULT 1 NOT NULL,
	`copilot_enabled` integer DEFAULT 1 NOT NULL,
	`docs_enabled` integer DEFAULT 1 NOT NULL,
	`updated_at_ms` integer NOT NULL
, FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"));
--> statement-breakpoint
INSERT INTO "agent_tenant_channels__s6" ("tenant_id","email_enabled","slack_enabled","webhook_enabled","copilot_enabled","docs_enabled","updated_at_ms") SELECT "tenant_id","email_enabled","slack_enabled","webhook_enabled","copilot_enabled","docs_enabled","updated_at_ms" FROM "agent_tenant_channels";
--> statement-breakpoint
DROP TABLE "agent_tenant_channels";
--> statement-breakpoint
ALTER TABLE "agent_tenant_channels__s6" RENAME TO "agent_tenant_channels";
--> statement-breakpoint
CREATE TABLE "agent_tenant_settings__s6" (
	`tenant_id` text PRIMARY KEY NOT NULL,
	`ads_enabled` integer NOT NULL,
	`updated_at_ms` integer NOT NULL,
	`auto_refresh_enabled` integer DEFAULT 0 NOT NULL,
	`auto_refresh_interval_s` integer DEFAULT 15 NOT NULL,
	`data_provider_id` text DEFAULT 'etrade' NOT NULL,
	`broker_id` text DEFAULT 'etrade' NOT NULL,
	`turn_step_timeout_ms` integer,
	`slo_uptime_target_ratio` real,
	`slo_p95_latency_max_ms` integer
, FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"));
--> statement-breakpoint
INSERT INTO "agent_tenant_settings__s6" ("tenant_id","ads_enabled","updated_at_ms","auto_refresh_enabled","auto_refresh_interval_s","data_provider_id","broker_id","turn_step_timeout_ms","slo_uptime_target_ratio","slo_p95_latency_max_ms") SELECT "tenant_id","ads_enabled","updated_at_ms","auto_refresh_enabled","auto_refresh_interval_s","data_provider_id","broker_id","turn_step_timeout_ms","slo_uptime_target_ratio","slo_p95_latency_max_ms" FROM "agent_tenant_settings";
--> statement-breakpoint
DROP TABLE "agent_tenant_settings";
--> statement-breakpoint
ALTER TABLE "agent_tenant_settings__s6" RENAME TO "agent_tenant_settings";
--> statement-breakpoint
CREATE TABLE "agent_top_up_drafts__s6" (
	`id` text PRIMARY KEY NOT NULL,
	`user_login` text NOT NULL,
	`tenant_id` text NOT NULL,
	`email` text NOT NULL,
	`amount_usd` real NOT NULL,
	`rail` text NOT NULL,
	`status` text NOT NULL,
	`created_at_ms` integer NOT NULL,
	`credited_at_ms` integer,
	`payment_intent_id` text,
	`checkout_session_id` text,
	`challenge_nonce` text
, FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"));
--> statement-breakpoint
INSERT INTO "agent_top_up_drafts__s6" ("id","user_login","tenant_id","email","amount_usd","rail","status","created_at_ms","credited_at_ms","payment_intent_id","checkout_session_id","challenge_nonce") SELECT "id","user_login","tenant_id","email","amount_usd","rail","status","created_at_ms","credited_at_ms","payment_intent_id","checkout_session_id","challenge_nonce" FROM "agent_top_up_drafts";
--> statement-breakpoint
DROP TABLE "agent_top_up_drafts";
--> statement-breakpoint
ALTER TABLE "agent_top_up_drafts__s6" RENAME TO "agent_top_up_drafts";
--> statement-breakpoint
CREATE INDEX `idx_top_up_user` ON `agent_top_up_drafts` (`user_login`);
--> statement-breakpoint
CREATE TABLE "agent_usage_events__s6" (
	`id` text PRIMARY KEY NOT NULL,
	`user_login` text NOT NULL,
	`run_id` text NOT NULL,
	`category` text NOT NULL,
	`created_at` text NOT NULL,
	`detail_json` text,
	`tenant_id` text,
	`source_instance` text,
	`projected_at` text NOT NULL
, FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"));
--> statement-breakpoint
INSERT INTO "agent_usage_events__s6" ("id","user_login","run_id","category","created_at","detail_json","tenant_id","source_instance","projected_at") SELECT "id","user_login","run_id","category","created_at","detail_json","tenant_id","source_instance","projected_at" FROM "agent_usage_events";
--> statement-breakpoint
DROP TABLE "agent_usage_events";
--> statement-breakpoint
ALTER TABLE "agent_usage_events__s6" RENAME TO "agent_usage_events";
--> statement-breakpoint
CREATE INDEX `agent_usage_events_tenant_idx` ON `agent_usage_events` (`tenant_id`,"created_at" desc);
--> statement-breakpoint
CREATE INDEX `agent_usage_events_user_idx` ON `agent_usage_events` (`user_login`,"created_at" desc);
--> statement-breakpoint
CREATE TABLE "agent_user_profiles__s6" (
	`user_login` text NOT NULL,
	`display_name` text,
	`phone` text,
	`email` text,
	`updated_at_ms` integer NOT NULL,
	`internal_user_id` text,
	`tenant_id` text,
	`idp_issuer` text,
	`idp_attributes_json` text,
	`provenance_json` text,
	`idp_updated_at_ms` integer,
	PRIMARY KEY(`internal_user_id`, `tenant_id`)
, FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"));
--> statement-breakpoint
INSERT INTO "agent_user_profiles__s6" ("user_login","display_name","phone","email","updated_at_ms","internal_user_id","tenant_id","idp_issuer","idp_attributes_json","provenance_json","idp_updated_at_ms") SELECT "user_login","display_name","phone","email","updated_at_ms","internal_user_id","tenant_id","idp_issuer","idp_attributes_json","provenance_json","idp_updated_at_ms" FROM "agent_user_profiles";
--> statement-breakpoint
DROP TABLE "agent_user_profiles";
--> statement-breakpoint
ALTER TABLE "agent_user_profiles__s6" RENAME TO "agent_user_profiles";
--> statement-breakpoint
CREATE UNIQUE INDEX `agent_user_profiles_login_tenant_idx` ON `agent_user_profiles` (`user_login`,`tenant_id`);
--> statement-breakpoint
CREATE TABLE "iaaa_access_requests__s6" (
	`id` text PRIMARY KEY NOT NULL,
	`requester_internal_user_id` text NOT NULL,
	`tenant_id` text NOT NULL,
	`status` text NOT NULL,
	`created_at_ms` integer NOT NULL,
	`record_json` text NOT NULL
, FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"));
--> statement-breakpoint
INSERT INTO "iaaa_access_requests__s6" ("id","requester_internal_user_id","tenant_id","status","created_at_ms","record_json") SELECT "id","requester_internal_user_id","tenant_id","status","created_at_ms","record_json" FROM "iaaa_access_requests";
--> statement-breakpoint
DROP TABLE "iaaa_access_requests";
--> statement-breakpoint
ALTER TABLE "iaaa_access_requests__s6" RENAME TO "iaaa_access_requests";
--> statement-breakpoint
CREATE INDEX `iaaa_access_requests_tenant_id_idx` ON `iaaa_access_requests` (`tenant_id`);
--> statement-breakpoint
CREATE INDEX `iaaa_access_requests_status_idx` ON `iaaa_access_requests` (`status`);
--> statement-breakpoint
CREATE TABLE "iaaa_api_keys__s6" (
	`id` text PRIMARY KEY NOT NULL,
	`key_hash` text NOT NULL,
	`internal_user_id` text NOT NULL,
	`tenant_id` text,
	`expires_at_ms` integer,
	`status` text NOT NULL,
	`created_at_ms` integer NOT NULL,
	`record_json` text NOT NULL
, FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"));
--> statement-breakpoint
INSERT INTO "iaaa_api_keys__s6" ("id","key_hash","internal_user_id","tenant_id","expires_at_ms","status","created_at_ms","record_json") SELECT "id","key_hash","internal_user_id","tenant_id","expires_at_ms","status","created_at_ms","record_json" FROM "iaaa_api_keys";
--> statement-breakpoint
DROP TABLE "iaaa_api_keys";
--> statement-breakpoint
ALTER TABLE "iaaa_api_keys__s6" RENAME TO "iaaa_api_keys";
--> statement-breakpoint
CREATE INDEX `iaaa_api_keys_key_hash_idx` ON `iaaa_api_keys` (`key_hash`);
--> statement-breakpoint
CREATE INDEX `iaaa_api_keys_internal_user_id_idx` ON `iaaa_api_keys` (`internal_user_id`);
--> statement-breakpoint
CREATE TABLE "iaaa_genesis_markers__s6" (
	`tenant_id` text NOT NULL,
	`internal_user_id` text NOT NULL,
	`granted_to` text NOT NULL,
	`roles` text NOT NULL,
	`claimed_at_ms` integer NOT NULL,
	PRIMARY KEY(`tenant_id`, `internal_user_id`)
, FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"));
--> statement-breakpoint
INSERT INTO "iaaa_genesis_markers__s6" ("tenant_id","internal_user_id","granted_to","roles","claimed_at_ms") SELECT "tenant_id","internal_user_id","granted_to","roles","claimed_at_ms" FROM "iaaa_genesis_markers";
--> statement-breakpoint
DROP TABLE "iaaa_genesis_markers";
--> statement-breakpoint
ALTER TABLE "iaaa_genesis_markers__s6" RENAME TO "iaaa_genesis_markers";
--> statement-breakpoint
CREATE TABLE "iaaa_grant_proposals__s6" (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`status` text NOT NULL,
	`grantee_internal_user_id` text NOT NULL,
	`proposer_internal_user_id` text NOT NULL,
	`created_at_ms` integer NOT NULL,
	`record_json` text NOT NULL
, FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"));
--> statement-breakpoint
INSERT INTO "iaaa_grant_proposals__s6" ("id","tenant_id","status","grantee_internal_user_id","proposer_internal_user_id","created_at_ms","record_json") SELECT "id","tenant_id","status","grantee_internal_user_id","proposer_internal_user_id","created_at_ms","record_json" FROM "iaaa_grant_proposals";
--> statement-breakpoint
DROP TABLE "iaaa_grant_proposals";
--> statement-breakpoint
ALTER TABLE "iaaa_grant_proposals__s6" RENAME TO "iaaa_grant_proposals";
--> statement-breakpoint
CREATE INDEX `iaaa_grant_proposals_tenant_id_idx` ON `iaaa_grant_proposals` (`tenant_id`);
--> statement-breakpoint
CREATE INDEX `iaaa_grant_proposals_status_idx` ON `iaaa_grant_proposals` (`status`);
--> statement-breakpoint
CREATE TABLE "iaaa_memberships__s6" (
	`id` text PRIMARY KEY NOT NULL,
	`internal_user_id` text NOT NULL,
	`tenant_id` text NOT NULL,
	`role` text NOT NULL,
	`status` text NOT NULL,
	`granted_by` text,
	`granted_at_ms` integer NOT NULL,
	`expires_at_ms` integer,
	`revoked_at_ms` integer,
	`revoked_reason` text,
	`membership_json` text NOT NULL
, FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"));
--> statement-breakpoint
INSERT INTO "iaaa_memberships__s6" ("id","internal_user_id","tenant_id","role","status","granted_by","granted_at_ms","expires_at_ms","revoked_at_ms","revoked_reason","membership_json") SELECT "id","internal_user_id","tenant_id","role","status","granted_by","granted_at_ms","expires_at_ms","revoked_at_ms","revoked_reason","membership_json" FROM "iaaa_memberships";
--> statement-breakpoint
DROP TABLE "iaaa_memberships";
--> statement-breakpoint
ALTER TABLE "iaaa_memberships__s6" RENAME TO "iaaa_memberships";
--> statement-breakpoint
CREATE INDEX `iaaa_memberships_internal_user_id_idx` ON `iaaa_memberships` (`internal_user_id`);
--> statement-breakpoint
CREATE INDEX `iaaa_memberships_tenant_id_idx` ON `iaaa_memberships` (`tenant_id`);
--> statement-breakpoint
CREATE TABLE "iaaa_permission_denials__s6" (
	`id` text PRIMARY KEY NOT NULL,
	`internal_user_id` text NOT NULL,
	`tenant_id` text NOT NULL,
	`permission` text NOT NULL,
	`denied_by` text NOT NULL,
	`denied_at_ms` integer NOT NULL,
	`record_json` text NOT NULL
, FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"));
--> statement-breakpoint
INSERT INTO "iaaa_permission_denials__s6" ("id","internal_user_id","tenant_id","permission","denied_by","denied_at_ms","record_json") SELECT "id","internal_user_id","tenant_id","permission","denied_by","denied_at_ms","record_json" FROM "iaaa_permission_denials";
--> statement-breakpoint
DROP TABLE "iaaa_permission_denials";
--> statement-breakpoint
ALTER TABLE "iaaa_permission_denials__s6" RENAME TO "iaaa_permission_denials";
--> statement-breakpoint
CREATE INDEX `iaaa_permission_denials_internal_user_id_idx` ON `iaaa_permission_denials` (`internal_user_id`);
--> statement-breakpoint
CREATE INDEX `iaaa_permission_denials_tenant_id_idx` ON `iaaa_permission_denials` (`tenant_id`);
--> statement-breakpoint
CREATE TABLE "iaaa_service_tokens__s6" (
	`id` text PRIMARY KEY NOT NULL,
	`token_hash` text NOT NULL,
	`tenant_id` text,
	`service_login` text NOT NULL,
	`service_internal_user_id` text NOT NULL,
	`expires_at_ms` integer NOT NULL,
	`status` text NOT NULL,
	`revoked_at_ms` integer,
	`created_at_ms` integer NOT NULL,
	`record_json` text NOT NULL
, FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"));
--> statement-breakpoint
INSERT INTO "iaaa_service_tokens__s6" ("id","token_hash","tenant_id","service_login","service_internal_user_id","expires_at_ms","status","revoked_at_ms","created_at_ms","record_json") SELECT "id","token_hash","tenant_id","service_login","service_internal_user_id","expires_at_ms","status","revoked_at_ms","created_at_ms","record_json" FROM "iaaa_service_tokens";
--> statement-breakpoint
DROP TABLE "iaaa_service_tokens";
--> statement-breakpoint
ALTER TABLE "iaaa_service_tokens__s6" RENAME TO "iaaa_service_tokens";
--> statement-breakpoint
CREATE INDEX `iaaa_service_tokens_token_hash_idx` ON `iaaa_service_tokens` (`token_hash`);
--> statement-breakpoint
CREATE INDEX `iaaa_service_tokens_tenant_id_idx` ON `iaaa_service_tokens` (`tenant_id`);
--> statement-breakpoint
CREATE TABLE "iaaa_sessions__s6" (
	`id` text PRIMARY KEY NOT NULL,
	`internal_user_id` text,
	`tenant_id` text,
	`provider_issuer` text,
	`provider_subject` text,
	`login` text,
	`created_at_ms` integer NOT NULL,
	`expires_at_ms` integer NOT NULL,
	`last_activity_at_ms` integer,
	`status` text NOT NULL,
	`revoked_at_ms` integer,
	`revoked_reason` text,
	`session_json` text NOT NULL
, FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"));
--> statement-breakpoint
INSERT INTO "iaaa_sessions__s6" ("id","internal_user_id","tenant_id","provider_issuer","provider_subject","login","created_at_ms","expires_at_ms","last_activity_at_ms","status","revoked_at_ms","revoked_reason","session_json") SELECT "id","internal_user_id","tenant_id","provider_issuer","provider_subject","login","created_at_ms","expires_at_ms","last_activity_at_ms","status","revoked_at_ms","revoked_reason","session_json" FROM "iaaa_sessions";
--> statement-breakpoint
DROP TABLE "iaaa_sessions";
--> statement-breakpoint
ALTER TABLE "iaaa_sessions__s6" RENAME TO "iaaa_sessions";
--> statement-breakpoint
CREATE INDEX `iaaa_sessions_internal_user_id_idx` ON `iaaa_sessions` (`internal_user_id`);
--> statement-breakpoint
CREATE TABLE "mas_async_jobs__s6" (
	`job_id` text PRIMARY KEY NOT NULL,
	`session_id` text NOT NULL,
	`capability` text NOT NULL,
	`display_name` text NOT NULL,
	`status` text NOT NULL,
	`payload_json` text NOT NULL,
	`result_json` text,
	`response_status` integer,
	`error` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`started_at` text,
	`completed_at` text,
	`tenant_id` text
, `parent_job_id` text, `job_kind` text, `channel` text, `not_before` text, `stage` text, `chain_id` text, `stuck_alerted_at` text, `trigger` text, `attempts_json` text, `triggered_by` text, `schedule_id` text, `last_activity_at` text, `error_code` text, `host_version` text, FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"));
--> statement-breakpoint
INSERT INTO "mas_async_jobs__s6" ("job_id","session_id","capability","display_name","status","payload_json","result_json","response_status","error","created_at","updated_at","started_at","completed_at","tenant_id","parent_job_id","job_kind","channel","not_before","stage","chain_id","stuck_alerted_at","trigger","attempts_json","triggered_by","schedule_id","last_activity_at","error_code","host_version") SELECT "job_id","session_id","capability","display_name","status","payload_json","result_json","response_status","error","created_at","updated_at","started_at","completed_at","tenant_id","parent_job_id","job_kind","channel","not_before","stage","chain_id","stuck_alerted_at","trigger","attempts_json","triggered_by","schedule_id","last_activity_at","error_code","host_version" FROM "mas_async_jobs";
--> statement-breakpoint
DROP TABLE "mas_async_jobs";
--> statement-breakpoint
ALTER TABLE "mas_async_jobs__s6" RENAME TO "mas_async_jobs";
--> statement-breakpoint
CREATE INDEX `idx_mas_async_jobs_session_created` ON `mas_async_jobs` (`session_id`,"created_at" desc);
--> statement-breakpoint
CREATE INDEX `idx_mas_async_jobs_status_created` ON `mas_async_jobs` (`status`,`created_at`);
--> statement-breakpoint
CREATE TABLE "mas_data_captures__s6" (
	`id` text PRIMARY KEY NOT NULL,
	`provider_id` text NOT NULL,
	`capability` text NOT NULL,
	`request_params_json` text DEFAULT '{}' NOT NULL,
	`run_id` text NOT NULL,
	`tenant_id` text NOT NULL,
	`user_login` text,
	`fetched_at` text NOT NULL,
	`status` text NOT NULL,
	`raw_kind` text,
	`raw_blob_ref` text,
	`raw_byte_size` integer,
	`raw_sha256` text,
	`normalized_digest` text,
	`retention_class` text NOT NULL,
	`failure_error` text,
	`failure_kind` text,
	`failure_message` text,
	`created_at` text NOT NULL
, FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"));
--> statement-breakpoint
INSERT INTO "mas_data_captures__s6" ("id","provider_id","capability","request_params_json","run_id","tenant_id","user_login","fetched_at","status","raw_kind","raw_blob_ref","raw_byte_size","raw_sha256","normalized_digest","retention_class","failure_error","failure_kind","failure_message","created_at") SELECT "id","provider_id","capability","request_params_json","run_id","tenant_id","user_login","fetched_at","status","raw_kind","raw_blob_ref","raw_byte_size","raw_sha256","normalized_digest","retention_class","failure_error","failure_kind","failure_message","created_at" FROM "mas_data_captures";
--> statement-breakpoint
DROP TABLE "mas_data_captures";
--> statement-breakpoint
ALTER TABLE "mas_data_captures__s6" RENAME TO "mas_data_captures";
--> statement-breakpoint
CREATE INDEX `idx_mas_data_captures_provider` ON `mas_data_captures` (`tenant_id`,`provider_id`);
--> statement-breakpoint
CREATE INDEX `idx_mas_data_captures_run` ON `mas_data_captures` (`tenant_id`,`run_id`);
--> statement-breakpoint
CREATE TABLE "resource_sql_ops__s6" (
	`ts_ms` integer NOT NULL,
	`ns` text NOT NULL,
	`op` text NOT NULL,
	`rows_read` integer NOT NULL,
	`rows_written` integer NOT NULL,
	`caller` text,
	`trigger` text,
	`statement` text,
	`tenant_id` text,
	`run_id` text,
	`session_ref` text
, FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"));
--> statement-breakpoint
INSERT INTO "resource_sql_ops__s6" ("ts_ms","ns","op","rows_read","rows_written","caller","trigger","statement","tenant_id","run_id","session_ref") SELECT "ts_ms","ns","op","rows_read","rows_written","caller","trigger","statement","tenant_id","run_id","session_ref" FROM "resource_sql_ops";
--> statement-breakpoint
DROP TABLE "resource_sql_ops";
--> statement-breakpoint
ALTER TABLE "resource_sql_ops__s6" RENAME TO "resource_sql_ops";
--> statement-breakpoint
CREATE TABLE "strategy_usage__s6" (
	`strategy_id` text NOT NULL,
	`strategy_version` integer NOT NULL,
	`run_ref` text NOT NULL,
	`tenant_id` text,
	`used_at` text NOT NULL,
	PRIMARY KEY(`strategy_id`, `strategy_version`, `run_ref`)
, FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"));
--> statement-breakpoint
INSERT INTO "strategy_usage__s6" ("strategy_id","strategy_version","run_ref","tenant_id","used_at") SELECT "strategy_id","strategy_version","run_ref","tenant_id","used_at" FROM "strategy_usage";
--> statement-breakpoint
DROP TABLE "strategy_usage";
--> statement-breakpoint
ALTER TABLE "strategy_usage__s6" RENAME TO "strategy_usage";
--> statement-breakpoint
CREATE INDEX `strategy_usage_run_ref_idx` ON `strategy_usage` (`run_ref`,`strategy_id`);
--> statement-breakpoint
CREATE INDEX `strategy_usage_strategy_used_idx` ON `strategy_usage` (`strategy_id`,"used_at" asc);
--> statement-breakpoint
CREATE TABLE "usage_events__s6" (
	`id` text PRIMARY KEY NOT NULL,
	`user_login` text NOT NULL,
	`run_id` text NOT NULL,
	`category` text NOT NULL,
	`created_at` text NOT NULL,
	`detail_json` text,
	`tenant_id` text
, FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"));
--> statement-breakpoint
INSERT INTO "usage_events__s6" ("id","user_login","run_id","category","created_at","detail_json","tenant_id") SELECT "id","user_login","run_id","category","created_at","detail_json","tenant_id" FROM "usage_events";
--> statement-breakpoint
DROP TABLE "usage_events";
--> statement-breakpoint
ALTER TABLE "usage_events__s6" RENAME TO "usage_events";
--> statement-breakpoint
CREATE INDEX `idx_usage_events_user` ON `usage_events` (`user_login`,"created_at" desc);
--> statement-breakpoint
CREATE INDEX `idx_usage_events_tenant` ON `usage_events` (`tenant_id`,"created_at" desc);
--> statement-breakpoint
CREATE TABLE "users__s6" (
	`tenant_id` text NOT NULL,
	`user_login` text NOT NULL,
	`internal_user_id` text NOT NULL,
	`display_name` text,
	`email` text,
	`created_at` text NOT NULL,
	PRIMARY KEY(`tenant_id`, `user_login`)
, FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"));
--> statement-breakpoint
INSERT INTO "users__s6" ("tenant_id","user_login","internal_user_id","display_name","email","created_at") SELECT "tenant_id","user_login","internal_user_id","display_name","email","created_at" FROM "users";
--> statement-breakpoint
DROP TABLE "users";
--> statement-breakpoint
ALTER TABLE "users__s6" RENAME TO "users";
--> statement-breakpoint
CREATE TABLE "agent_calibration_decisions__s6" (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`actor_key` text NOT NULL,
	`prompt_key` text NOT NULL,
	`dimension` text NOT NULL,
	`slice_key` text NOT NULL,
	`snapshot_json` text NOT NULL,
	`calibration_note` text NOT NULL,
	`proposed_by` text NOT NULL,
	`proposed_at_ms` integer NOT NULL,
	`status` text NOT NULL,
	`decided_by` text,
	`decided_at_ms` integer,
	`applied_by` text,
	`applied_at_ms` integer,
	`prior_note` text,
	`superseded_by` text,
	`expired_by` text,
	`expired_at_ms` integer,
	`created_at_ms` integer NOT NULL,
	`updated_at_ms` integer NOT NULL
, FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"));
--> statement-breakpoint
INSERT INTO "agent_calibration_decisions__s6" ("id","tenant_id","actor_key","prompt_key","dimension","slice_key","snapshot_json","calibration_note","proposed_by","proposed_at_ms","status","decided_by","decided_at_ms","applied_by","applied_at_ms","prior_note","superseded_by","expired_by","expired_at_ms","created_at_ms","updated_at_ms") SELECT "id","tenant_id","actor_key","prompt_key","dimension","slice_key","snapshot_json","calibration_note","proposed_by","proposed_at_ms","status","decided_by","decided_at_ms","applied_by","applied_at_ms","prior_note","superseded_by","expired_by","expired_at_ms","created_at_ms","updated_at_ms" FROM "agent_calibration_decisions";
--> statement-breakpoint
DROP TABLE "agent_calibration_decisions";
--> statement-breakpoint
ALTER TABLE "agent_calibration_decisions__s6" RENAME TO "agent_calibration_decisions";
--> statement-breakpoint
CREATE INDEX `agent_calibration_decisions_tenant_actor_prompt_idx` ON `agent_calibration_decisions` (`tenant_id`,`actor_key`,`prompt_key`,`status`);
--> statement-breakpoint
CREATE TABLE "data_lifecycle_recreate_reports__s6" (
	`scope` text NOT NULL,
	`tenant_id` text NOT NULL,
	`report_json` text NOT NULL,
	`updated_at_ms` integer NOT NULL,
	PRIMARY KEY(`scope`, `tenant_id`)
, FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"));
--> statement-breakpoint
INSERT INTO "data_lifecycle_recreate_reports__s6" ("scope","tenant_id","report_json","updated_at_ms") SELECT "scope","tenant_id","report_json","updated_at_ms" FROM "data_lifecycle_recreate_reports";
--> statement-breakpoint
DROP TABLE "data_lifecycle_recreate_reports";
--> statement-breakpoint
ALTER TABLE "data_lifecycle_recreate_reports__s6" RENAME TO "data_lifecycle_recreate_reports";
--> statement-breakpoint
PRAGMA foreign_keys=ON;

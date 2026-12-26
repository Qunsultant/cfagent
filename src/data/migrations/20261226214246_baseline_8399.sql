-- Baseline squash (#8399): 24 pre-baseline migrations folded mechanically in journal order; zero old migration files. Schema-generated baseline alone dropped 10 tables (259 vs 249) so baseline preserves exact applied statements; snapshot/journal are drizzle-kit generated.
-- squashed: 0000_initial_schema
CREATE TABLE `account_binding_registries` (
	`user_login` text PRIMARY KEY NOT NULL,
	`registry_json` text NOT NULL,
	`updated_at_ms` integer NOT NULL,
	`updated_by` text
);
--> statement-breakpoint
CREATE TABLE `account_bindings` (
	`user_login` text NOT NULL,
	`broker` text NOT NULL,
	`mode` text NOT NULL,
	`account_type` text NOT NULL,
	`scope` text NOT NULL,
	`account_id` text NOT NULL,
	`account_name` text,
	`updated_at` text NOT NULL,
	`updated_by` text NOT NULL,
	PRIMARY KEY(`user_login`, `broker`, `mode`, `account_type`, `scope`)
);
--> statement-breakpoint
CREATE TABLE `agent_ads` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`tagline` text NOT NULL,
	`sponsor` text NOT NULL,
	`badge` text NOT NULL,
	`url` text NOT NULL,
	`cta_text` text NOT NULL,
	`accent_color` text NOT NULL,
	`impressions` integer DEFAULT 0,
	`clicks` integer DEFAULT 0,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `agent_approved_free_quota_counts` (
	`tenant_id` text NOT NULL,
	`user_login` text NOT NULL,
	`family` text NOT NULL,
	`period` text NOT NULL,
	`used` integer DEFAULT 0 NOT NULL,
	`updated_at_ms` integer NOT NULL,
	PRIMARY KEY(`tenant_id`, `user_login`, `family`, `period`)
);
--> statement-breakpoint
CREATE TABLE `agent_approved_free_quota_settings` (
	`id` text PRIMARY KEY NOT NULL,
	`window_kind` text NOT NULL,
	`at_limit_action` text NOT NULL,
	`updated_at_ms` integer NOT NULL,
	`updated_by` text
);
--> statement-breakpoint
CREATE TABLE `agent_approved_free_quotas` (
	`family` text PRIMARY KEY NOT NULL,
	`cap_runs` integer NOT NULL,
	`updated_at_ms` integer NOT NULL,
	`updated_by` text
);
--> statement-breakpoint
CREATE TABLE `agent_async_jobs` (
	`job_id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`session_id` text NOT NULL,
	`capability` text NOT NULL,
	`display_name` text NOT NULL,
	`status` text NOT NULL,
	`payload_json` text NOT NULL,
	`result_json` text,
	`response_status` text,
	`error` text,
	`error_code` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`started_at` text,
	`completed_at` text,
	`parent_job_id` text,
	`job_kind` text,
	`channel` text,
	`not_before` text,
	`stage` text,
	`chain_id` text,
	`stuck_alerted_at` text,
	`trigger` text,
	`triggered_by` text,
	`schedule_id` text,
	`last_activity_at` text,
	`projected_at_ms` integer NOT NULL,
	FOREIGN KEY (`parent_job_id`) REFERENCES `agent_async_jobs`(`job_id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `agent_async_jobs_tenant_idx` ON `agent_async_jobs` (`tenant_id`,"created_at" desc);--> statement-breakpoint
CREATE INDEX `agent_async_jobs_parent_job_id_fk_idx` ON `agent_async_jobs` (`parent_job_id`);--> statement-breakpoint
CREATE TABLE `agent_audit_chain` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`sequence` integer NOT NULL,
	`action` text NOT NULL,
	`payload_hash` text NOT NULL,
	`prev_hash` text NOT NULL,
	`entry_hash` text NOT NULL,
	`created_at_ms` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `agent_audit_chain_tenant_seq_idx` ON `agent_audit_chain` (`tenant_id`,`sequence`);--> statement-breakpoint
CREATE INDEX `agent_audit_chain_tenant_created_idx` ON `agent_audit_chain` (`tenant_id`,`created_at_ms`);--> statement-breakpoint
CREATE TABLE `agent_audit_policy_actions` (
	`action` text PRIMARY KEY NOT NULL,
	`block_on_audit_failure` integer NOT NULL,
	`updated_at_ms` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `agent_audit_policy_settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL,
	`updated_at_ms` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `mas_autopilot` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `agent_billing_customers` (
	`user_id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`stripe_customer_id` text NOT NULL,
	`created_at_ms` integer NOT NULL,
	`updated_at_ms` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `agent_billing_policy` (
	`key` text PRIMARY KEY NOT NULL,
	`value_json` text NOT NULL,
	`updated_at_ms` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `agent_breaker_state` (
	`provider_id` text PRIMARY KEY NOT NULL,
	`state` text NOT NULL,
	`consecutive_failures` integer NOT NULL,
	`opened_at_ms` integer,
	`last_failure_at_ms` integer,
	`total_calls` integer NOT NULL,
	`total_successes` integer NOT NULL,
	`total_failures` integer NOT NULL,
	`total_trips` integer NOT NULL,
	`total_fallbacks` integer NOT NULL,
	`total_rejected` integer NOT NULL,
	`transition_seq` integer NOT NULL,
	`updated_at_ms` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `agent_bulk_moves` (
	`id` text PRIMARY KEY NOT NULL,
	`product_id` text NOT NULL,
	`segment_scope` text,
	`moved_by` text NOT NULL,
	`reason` text,
	`status` text NOT NULL,
	`moved_count` integer NOT NULL,
	`skipped_count` integer NOT NULL,
	`failed_count` integer NOT NULL,
	`started_at_ms` integer NOT NULL,
	`finished_at_ms` integer,
	FOREIGN KEY (`product_id`) REFERENCES `agent_products`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `agent_bulk_moves_product_id_fk_idx` ON `agent_bulk_moves` (`product_id`);--> statement-breakpoint
CREATE TABLE `agent_bulk_move_targets` (
	`bulk_move_id` text NOT NULL,
	`segment` text NOT NULL,
	`target_version_id` text NOT NULL,
	PRIMARY KEY(`bulk_move_id`, `segment`),
	FOREIGN KEY (`bulk_move_id`) REFERENCES `agent_bulk_moves`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`target_version_id`) REFERENCES `product_versions`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_agent_bulk_move_targets_version_id` ON `agent_bulk_move_targets` (`target_version_id`);--> statement-breakpoint
CREATE TABLE `agent_bundle_entitlements` (
	`id` text PRIMARY KEY NOT NULL,
	`bundle_purchase_id` text NOT NULL,
	`user_id` text NOT NULL,
	`tenant_id` text NOT NULL,
	`product_id` text NOT NULL,
	`included_runs` integer NOT NULL,
	`period_start_ms` integer NOT NULL,
	`period_end_ms` integer NOT NULL,
	`status` text NOT NULL,
	`created_at_ms` integer NOT NULL,
	`updated_at_ms` integer NOT NULL,
	FOREIGN KEY (`bundle_purchase_id`) REFERENCES `agent_bundle_purchases`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`product_id`) REFERENCES `agent_products`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tenant_id`,`user_id`) REFERENCES `users`(`tenant_id`,`user_login`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_bundle_entitlements_user` ON `agent_bundle_entitlements` (`user_id`);--> statement-breakpoint
CREATE INDEX `idx_bundle_entitlements_purchase` ON `agent_bundle_entitlements` (`bundle_purchase_id`);--> statement-breakpoint
CREATE INDEX `agent_bundle_entitlements_product_id_fk_idx` ON `agent_bundle_entitlements` (`product_id`);--> statement-breakpoint
CREATE INDEX `agent_bundle_entitlements_tenant_id_user_id_fk_idx` ON `agent_bundle_entitlements` (`tenant_id`,`user_id`);--> statement-breakpoint
CREATE TABLE `agent_bundle_purchases` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`tenant_id` text NOT NULL,
	`bundle_id` text NOT NULL,
	`provider` text NOT NULL,
	`provider_payment_ref` text NOT NULL,
	`stripe_session_id` text,
	`stripe_payment_intent_id` text,
	`provider_subscription_id` text,
	`provider_status` text,
	`status` text NOT NULL,
	`period_start_ms` integer NOT NULL,
	`period_end_ms` integer NOT NULL,
	`canceled_at_ms` integer,
	`created_at_ms` integer NOT NULL,
	`updated_at_ms` integer NOT NULL,
	FOREIGN KEY (`bundle_id`) REFERENCES `agent_product_bundles`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tenant_id`,`user_id`) REFERENCES `users`(`tenant_id`,`user_login`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_bundle_purchases_user` ON `agent_bundle_purchases` (`user_id`);--> statement-breakpoint
CREATE INDEX `agent_bundle_purchases_bundle_id_fk_idx` ON `agent_bundle_purchases` (`bundle_id`);--> statement-breakpoint
CREATE INDEX `agent_bundle_purchases_tenant_id_user_id_fk_idx` ON `agent_bundle_purchases` (`tenant_id`,`user_id`);--> statement-breakpoint
CREATE TABLE `agent_calibration_decisions` (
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
);
--> statement-breakpoint
CREATE INDEX `agent_calibration_decisions_tenant_actor_prompt_idx` ON `agent_calibration_decisions` (`tenant_id`,`actor_key`,`prompt_key`,`status`);--> statement-breakpoint
CREATE TABLE `agent_calibration_falsifying_outcomes` (
	`decision_id` text NOT NULL,
	`tenant_id` text NOT NULL,
	`outcome_id` text NOT NULL,
	PRIMARY KEY(`decision_id`, `outcome_id`),
	FOREIGN KEY (`decision_id`) REFERENCES `agent_calibration_decisions`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tenant_id`,`outcome_id`) REFERENCES `agent_thesis_realizations`(`tenant_id`,`outcome_id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_agent_calibration_falsifying_outcomes_outcome` ON `agent_calibration_falsifying_outcomes` (`tenant_id`,`outcome_id`);--> statement-breakpoint
CREATE TABLE `agent_categories` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`slug` text NOT NULL,
	`description` text NOT NULL,
	`icon` text NOT NULL,
	`is_active` integer DEFAULT 1,
	`sort_order` integer DEFAULT 0,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `agent_cfpay_channel_purchases` (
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
);
--> statement-breakpoint
CREATE INDEX `idx_cfpay_channel_user` ON `agent_cfpay_channel_purchases` (`user_login`);--> statement-breakpoint
CREATE TABLE `agent_chain_audit` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`workspace_id` text NOT NULL,
	`chain_id` text,
	`event_kind` text NOT NULL,
	`subject_type` text NOT NULL,
	`subject_id` text NOT NULL,
	`actor` text NOT NULL,
	`detail_json` text NOT NULL,
	`occurred_at_ms` integer NOT NULL,
	`created_at_ms` integer NOT NULL,
	`updated_at_ms` integer NOT NULL,
	`version` integer NOT NULL,
	`provenance_writer` text NOT NULL,
	`provenance_source_do` text NOT NULL,
	`provenance_source_version` text NOT NULL,
	FOREIGN KEY (`tenant_id`,`chain_id`) REFERENCES `agent_chain_identities`(`tenant_id`,`chain_id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `agent_chain_audit_tenant_chain_idx` ON `agent_chain_audit` (`tenant_id`,`chain_id`,"occurred_at_ms" desc);--> statement-breakpoint
CREATE INDEX `agent_chain_audit_tenant_kind_idx` ON `agent_chain_audit` (`tenant_id`,`event_kind`,"occurred_at_ms" desc);--> statement-breakpoint
CREATE TABLE `agent_chain_identities` (
	`tenant_id` text NOT NULL,
	`chain_id` text NOT NULL,
	`created_at` text NOT NULL,
	PRIMARY KEY(`tenant_id`, `chain_id`)
);
--> statement-breakpoint
CREATE TABLE `agent_chains` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`workspace_id` text NOT NULL,
	`chain_id` text NOT NULL,
	`version` integer NOT NULL,
	`status` text NOT NULL,
	`goal` text NOT NULL,
	`steps_json` text NOT NULL,
	`created_at_ms` integer NOT NULL,
	`updated_at_ms` integer NOT NULL,
	`provenance_writer` text NOT NULL,
	`provenance_source_do` text NOT NULL,
	`provenance_source_version` text NOT NULL,
	FOREIGN KEY (`tenant_id`,`chain_id`) REFERENCES `agent_chain_identities`(`tenant_id`,`chain_id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `agent_chains_tenant_chain_idx` ON `agent_chains` (`tenant_id`,`chain_id`,"version" desc);--> statement-breakpoint
CREATE TABLE `agent_code_redemption_counts` (
	`code_id` text NOT NULL,
	`redeemer_login` text NOT NULL,
	`redemption_count` integer DEFAULT 0 NOT NULL,
	`updated_at_ms` integer NOT NULL,
	PRIMARY KEY(`code_id`, `redeemer_login`)
);
--> statement-breakpoint
CREATE TABLE `agent_code_redemptions` (
	`id` text PRIMARY KEY NOT NULL,
	`code_id` text NOT NULL,
	`redeemer_login` text NOT NULL,
	`redeemer_tenant_id` text NOT NULL,
	`product_id` text NOT NULL,
	`runs_granted` integer NOT NULL,
	`attribution_written` integer NOT NULL,
	`created_at_ms` integer NOT NULL,
	FOREIGN KEY (`code_id`) REFERENCES `agent_referral_codes`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`product_id`) REFERENCES `agent_products`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `agent_code_redemptions_code_login_idx` ON `agent_code_redemptions` (`code_id`,`redeemer_login`);--> statement-breakpoint
CREATE INDEX `agent_code_redemptions_login_idx` ON `agent_code_redemptions` (`redeemer_login`,`created_at_ms`);--> statement-breakpoint
CREATE INDEX `agent_code_redemptions_product_id_fk_idx` ON `agent_code_redemptions` (`product_id`);--> statement-breakpoint
CREATE TABLE `agent_code_run_balances` (
	`login` text PRIMARY KEY NOT NULL,
	`runs_remaining` integer DEFAULT 0 NOT NULL,
	`updated_at_ms` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `agent_commercial_accounts` (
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
);
--> statement-breakpoint
CREATE TABLE `agent_conformance_cells` (
	`agent_key` text NOT NULL,
	`dimension` text NOT NULL,
	`status` text NOT NULL,
	`reference` text,
	`updated_at_ms` integer NOT NULL,
	PRIMARY KEY(`agent_key`, `dimension`)
);
--> statement-breakpoint
CREATE TABLE `agent_credit_claims` (
	`credit_run_id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`family` text NOT NULL,
	`amount_usd` real NOT NULL,
	`product_id` text,
	`version_id` text,
	`price_usd` real,
	`created_at_ms` integer NOT NULL,
	FOREIGN KEY (`product_id`) REFERENCES `agent_products`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`version_id`) REFERENCES `product_versions`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `agent_credit_claims_user_family_created_idx` ON `agent_credit_claims` (`user_id`,`family`,`created_at_ms`);--> statement-breakpoint
CREATE INDEX `agent_credit_claims_product_id_fk_idx` ON `agent_credit_claims` (`product_id`);--> statement-breakpoint
CREATE INDEX `agent_credit_claims_version_id_fk_idx` ON `agent_credit_claims` (`version_id`);--> statement-breakpoint
CREATE TABLE `agent_credit_redemptions` (
	`credit_run_id` text PRIMARY KEY NOT NULL,
	`redeemed_by_run_id` text NOT NULL,
	`redeemed_at_ms` integer NOT NULL,
	FOREIGN KEY (`credit_run_id`) REFERENCES `agent_credit_claims`(`credit_run_id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `agent_data_captures` (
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
	`created_at` text NOT NULL,
	FOREIGN KEY (`provider_id`) REFERENCES `agent_data_providers`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tenant_id`,`user_login`) REFERENCES `users`(`tenant_id`,`user_login`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `agent_data_captures_run_idx` ON `agent_data_captures` (`tenant_id`,`run_id`);--> statement-breakpoint
CREATE INDEX `agent_data_captures_provider_idx` ON `agent_data_captures` (`tenant_id`,`provider_id`);--> statement-breakpoint
CREATE INDEX `agent_data_captures_provider_id_fk_idx` ON `agent_data_captures` (`provider_id`);--> statement-breakpoint
CREATE INDEX `agent_data_captures_tenant_id_user_login_fk_idx` ON `agent_data_captures` (`tenant_id`,`user_login`);--> statement-breakpoint
CREATE TABLE `agent_data_provider_routes` (
	`capability` text PRIMARY KEY NOT NULL,
	`primary_provider_id` text NOT NULL,
	`gap_fill_provider_id` text,
	`min_tier` text DEFAULT 'freemium' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`primary_provider_id`) REFERENCES `agent_data_providers`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`gap_fill_provider_id`) REFERENCES `agent_data_providers`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `agent_data_provider_routes_primary_provider_id_fk_idx` ON `agent_data_provider_routes` (`primary_provider_id`);--> statement-breakpoint
CREATE INDEX `agent_data_provider_routes_gap_fill_provider_id_fk_idx` ON `agent_data_provider_routes` (`gap_fill_provider_id`);--> statement-breakpoint
CREATE TABLE `agent_data_providers` (
	`id` text PRIMARY KEY NOT NULL,
	`adapter_kind` text NOT NULL,
	`lifecycle_state` text NOT NULL,
	`enabled` integer DEFAULT 0 NOT NULL,
	`precedence` integer NOT NULL,
	`credential_ref` text,
	`config_json` text DEFAULT '{}' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `agent_data_providers_precedence_idx` ON `agent_data_providers` (`precedence`);--> statement-breakpoint
CREATE TABLE `agent_dead_letter_records` (
	`id` text PRIMARY KEY NOT NULL,
	`queue` text NOT NULL,
	`reason` text NOT NULL,
	`message_id` text,
	`run_id` text,
	`unit_id` text,
	`actor_login` text,
	`actor_kind` text,
	`subscriber` text,
	`detail` text,
	`envelope_json` text,
	`created_at_ms` integer NOT NULL,
	`replayed_at_ms` integer,
	`replay_outcome` text,
	`replay_token` text
);
--> statement-breakpoint
CREATE TABLE `agent_digest_pass_days` (
	`day` text PRIMARY KEY NOT NULL,
	`ran_at_ms` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `agent_digest_sends` (
	`user_id` text NOT NULL,
	`day` text NOT NULL,
	`sent_at_ms` integer NOT NULL,
	PRIMARY KEY(`user_id`, `day`)
);
--> statement-breakpoint
CREATE TABLE `agent_digest_subscriber_emails` (
	`user_id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`email` text NOT NULL,
	`updated_at_ms` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `agent_external_ads` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`network` text NOT NULL,
	`placement` text NOT NULL,
	`title` text NOT NULL,
	`tagline` text NOT NULL,
	`cta_text` text NOT NULL,
	`target_url` text NOT NULL,
	`banner_image_url` text,
	`cpm_rate` real DEFAULT 15,
	`cpc_rate` real DEFAULT 1.25,
	`impressions` integer DEFAULT 0,
	`clicks` integer DEFAULT 0,
	`earnings` real DEFAULT 0,
	`is_active` integer DEFAULT 1,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `agent_feed_job_config` (
	`key` text PRIMARY KEY NOT NULL,
	`value_json` text NOT NULL,
	`updated_at_ms` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `agent_fleet_registry` (
	`agent_key` text PRIMARY KEY NOT NULL,
	`class_name` text NOT NULL,
	`binding` text NOT NULL,
	`instance_scheme` text NOT NULL,
	`migration_tag` text,
	`operations_json` text NOT NULL,
	`identity_json` text,
	`do_schema_version` integer,
	`updated_at_ms` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `agent_free_access_grants` (
	`id` text PRIMARY KEY NOT NULL,
	`login` text NOT NULL,
	`kind` text NOT NULL,
	`granted_by` text NOT NULL,
	`granted_at_ms` integer NOT NULL,
	`expires_at_ms` integer,
	`revoked_at_ms` integer,
	`reason` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `agent_free_access_grants_login_idx` ON `agent_free_access_grants` (`login`);--> statement-breakpoint
CREATE TABLE `agent_free_run_allowances` (
	`family` text PRIMARY KEY NOT NULL,
	`runs` integer NOT NULL,
	`updated_at_ms` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `agent_free_run_counts` (
	`user_login` text NOT NULL,
	`family` text NOT NULL,
	`month` text NOT NULL,
	`used` integer DEFAULT 0 NOT NULL,
	`updated_at_ms` integer NOT NULL,
	PRIMARY KEY(`user_login`, `family`, `month`)
);
--> statement-breakpoint
CREATE TABLE `agent_governance` (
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
);
--> statement-breakpoint
CREATE INDEX `agent_governance_tenant_scope_idx` ON `agent_governance` (`tenant_id`,`scope`,`scope_id`,"set_at_ms" desc);--> statement-breakpoint
CREATE TABLE `agent_identity_attribute_index` (
	`tenant_id` text NOT NULL,
	`attribute_name` text NOT NULL,
	`attribute_value_normalized` text NOT NULL,
	`internal_user_id` text NOT NULL,
	`source` text NOT NULL,
	`updated_at_ms` integer NOT NULL,
	PRIMARY KEY(`tenant_id`, `attribute_name`, `attribute_value_normalized`, `internal_user_id`)
);
--> statement-breakpoint
CREATE TABLE `agent_iv_history` (
	`symbol` text NOT NULL,
	`date` text NOT NULL,
	`atm_iv` real NOT NULL,
	`spot` real NOT NULL,
	`expiry_date` text NOT NULL,
	`dte` integer NOT NULL,
	`collected_at` text NOT NULL,
	`broker` text DEFAULT 'etrade' NOT NULL,
	PRIMARY KEY(`symbol`, `date`)
);
--> statement-breakpoint
CREATE INDEX `agent_iv_history_symbol_date_idx` ON `agent_iv_history` (`symbol`,"date" desc);--> statement-breakpoint
CREATE TABLE `agent_journal_accounts` (
	`code` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`type` text NOT NULL,
	`created_at_ms` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `agent_journal_entries` (
	`id` text PRIMARY KEY NOT NULL,
	`transaction_ref` text NOT NULL,
	`account_code` text NOT NULL,
	`debit_usd` real NOT NULL,
	`credit_usd` real NOT NULL,
	`currency` text NOT NULL,
	`tenant_id` text NOT NULL,
	`run_request_id` text NOT NULL,
	`family` text NOT NULL,
	`product_id` text,
	`version_id` text,
	`price_usd` real,
	`created_at_ms` integer NOT NULL,
	FOREIGN KEY (`account_code`) REFERENCES `agent_journal_accounts`(`code`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`product_id`) REFERENCES `agent_products`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`version_id`) REFERENCES `product_versions`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `agent_journal_entries_tenant_account_idx` ON `agent_journal_entries` (`tenant_id`,`account_code`);--> statement-breakpoint
CREATE INDEX `agent_journal_entries_ref_idx` ON `agent_journal_entries` (`transaction_ref`);--> statement-breakpoint
CREATE INDEX `agent_journal_entries_account_code_fk_idx` ON `agent_journal_entries` (`account_code`);--> statement-breakpoint
CREATE INDEX `agent_journal_entries_product_id_fk_idx` ON `agent_journal_entries` (`product_id`);--> statement-breakpoint
CREATE INDEX `agent_journal_entries_version_id_fk_idx` ON `agent_journal_entries` (`version_id`);--> statement-breakpoint
CREATE TABLE `agent_market_edges` (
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
);
--> statement-breakpoint
CREATE INDEX `agent_market_edges_tenant_from_idx` ON `agent_market_edges` (`tenant_id`,`from_type`,`from_key`,`relation`);--> statement-breakpoint
CREATE TABLE `agent_market_nodes` (
	`tenant_id` text NOT NULL,
	`node_type` text NOT NULL,
	`node_key` text NOT NULL,
	`label` text NOT NULL,
	`created_at_ms` integer NOT NULL,
	`updated_at_ms` integer NOT NULL,
	PRIMARY KEY(`tenant_id`, `node_type`, `node_key`)
);
--> statement-breakpoint
CREATE INDEX `agent_market_nodes_tenant_type_idx` ON `agent_market_nodes` (`tenant_id`,`node_type`,`node_key`);--> statement-breakpoint
CREATE TABLE `agent_mcp_jobs` (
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
);
--> statement-breakpoint
CREATE INDEX `agent_mcp_jobs_owner_created_idx` ON `agent_mcp_jobs` (`owner_login`,"created_at_ms" desc);--> statement-breakpoint
CREATE INDEX `agent_mcp_jobs_receipt_created_idx` ON `agent_mcp_jobs` (`receipt_hash`,"created_at_ms" desc);--> statement-breakpoint
CREATE TABLE `agent_mcp_settings` (
	`scope_id` text NOT NULL,
	`setting_key` text NOT NULL,
	`setting_value` text NOT NULL,
	`updated_at_ms` integer NOT NULL,
	`updated_by` text,
	PRIMARY KEY(`scope_id`, `setting_key`)
);
--> statement-breakpoint
CREATE TABLE `agent_mesh_eval_results` (
	`run_id` text NOT NULL,
	`task_id` text NOT NULL,
	`door` text NOT NULL,
	`class_name` text NOT NULL,
	`seq` integer NOT NULL,
	`passed` integer NOT NULL,
	`outcome` text NOT NULL,
	`refusal_code` text,
	`failures_json` text NOT NULL,
	`trace_id` text,
	`trace_hop_kinds_json` text,
	`trace_complete` integer,
	`facts_json` text NOT NULL,
	`started_at_ms` integer NOT NULL,
	`duration_ms` integer NOT NULL,
	PRIMARY KEY(`run_id`, `task_id`)
);
--> statement-breakpoint
CREATE INDEX `agent_mesh_eval_results_task_idx` ON `agent_mesh_eval_results` (`task_id`,`started_at_ms`);--> statement-breakpoint
CREATE TABLE `agent_mesh_proposals` (
	`id` text PRIMARY KEY NOT NULL,
	`signal_key` text NOT NULL,
	`title` text NOT NULL,
	`problem` text NOT NULL,
	`proposed_change` text NOT NULL,
	`expected_effect` text NOT NULL,
	`falsification_criterion` text NOT NULL,
	`evidence_refs_json` text NOT NULL,
	`state` text NOT NULL,
	`bar_verdict_json` text,
	`filed_issue_number` integer,
	`filed_issue_url` text,
	`created_at_ms` integer NOT NULL,
	`updated_at_ms` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `agent_mesh_proposals_signal_idx` ON `agent_mesh_proposals` (`signal_key`,`created_at_ms`);--> statement-breakpoint
CREATE INDEX `agent_mesh_proposals_state_idx` ON `agent_mesh_proposals` (`state`,`created_at_ms`);--> statement-breakpoint
CREATE TABLE `agent_mesh_trace_hops` (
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
);
--> statement-breakpoint
CREATE INDEX `agent_mesh_trace_hops_trace_idx` ON `agent_mesh_trace_hops` (`trace_id`,`timestamp_ms`);--> statement-breakpoint
CREATE TABLE `agent_native_ledger_rows` (
	`id` text PRIMARY KEY NOT NULL,
	`session_id` text NOT NULL,
	`action` text NOT NULL,
	`amount_usd` real NOT NULL,
	`currency` text NOT NULL,
	`customer` text NOT NULL,
	`gateway` text NOT NULL,
	`gateway_ref` text NOT NULL,
	`status` text NOT NULL,
	`checkout_url` text NOT NULL,
	`proposer_did` text NOT NULL,
	`proof_signature` text NOT NULL,
	`note` text NOT NULL,
	`tenant_id` text NOT NULL,
	`family` text NOT NULL,
	`run_request_id` text NOT NULL,
	`product_id` text,
	`version_id` text,
	`price_usd` real,
	`created_at_ms` integer NOT NULL,
	`updated_at_ms` integer NOT NULL,
	FOREIGN KEY (`product_id`) REFERENCES `agent_products`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`version_id`) REFERENCES `product_versions`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `agent_native_ledger_rows_session_action_idx` ON `agent_native_ledger_rows` (`session_id`,`action`);--> statement-breakpoint
CREATE INDEX `agent_native_ledger_rows_tenant_idx` ON `agent_native_ledger_rows` (`tenant_id`);--> statement-breakpoint
CREATE INDEX `agent_native_ledger_rows_run_idx` ON `agent_native_ledger_rows` (`run_request_id`);--> statement-breakpoint
CREATE INDEX `agent_native_ledger_rows_product_id_fk_idx` ON `agent_native_ledger_rows` (`product_id`);--> statement-breakpoint
CREATE INDEX `agent_native_ledger_rows_version_id_fk_idx` ON `agent_native_ledger_rows` (`version_id`);--> statement-breakpoint
CREATE TABLE `agent_nav_persona_defaults` (
	`persona` text PRIMARY KEY NOT NULL,
	`preset_key` text NOT NULL,
	`updated_at_ms` integer NOT NULL,
	`updated_by` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `agent_nav_preset_state` (
	`user_id` text PRIMARY KEY NOT NULL,
	`active_preset_id` text,
	`map_json` text,
	`updated_at_ms` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `agent_nav_presets` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`name` text NOT NULL,
	`map_json` text NOT NULL,
	`created_at_ms` integer NOT NULL,
	`updated_at_ms` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `agent_nav_presets_user_name_idx` ON `agent_nav_presets` (`user_id`,`name`);--> statement-breakpoint
CREATE INDEX `agent_nav_presets_user_idx` ON `agent_nav_presets` (`user_id`,"updated_at_ms" desc);--> statement-breakpoint
CREATE TABLE `agent_nav_tenant_allowances` (
	`tenant_id` text PRIMARY KEY NOT NULL,
	`allowed_ids_json` text NOT NULL,
	`updated_at_ms` integer NOT NULL,
	`updated_by` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `agent_nav_user_allowlists` (
	`user_id` text PRIMARY KEY NOT NULL,
	`tenant_id` text,
	`allowed_ids_json` text NOT NULL,
	`saved_presets_allowed` integer NOT NULL,
	`updated_at_ms` integer NOT NULL,
	`updated_by` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `agent_nav_user_allowlists_tenant_idx` ON `agent_nav_user_allowlists` (`tenant_id`);--> statement-breakpoint
CREATE TABLE `agent_notification_preferences` (
	`user_id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`digest_enabled` integer NOT NULL,
	`welcome_enabled` integer NOT NULL,
	`updated_at_ms` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `agent_offer_suppressions` (
	`login` text NOT NULL,
	`trigger` text NOT NULL,
	`suppressed_until_ms` integer NOT NULL,
	`dismissed_at_ms` integer NOT NULL,
	PRIMARY KEY(`login`, `trigger`)
);
--> statement-breakpoint
CREATE TABLE `agent_onboarding_state` (
	`user_login` text PRIMARY KEY NOT NULL,
	`tenant_id` text,
	`current_step` integer DEFAULT 1 NOT NULL,
	`completed_at_ms` integer,
	`trial_plan_id` text,
	`trial_started_at_ms` integer,
	`updated_at_ms` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `agent_paid_submissions` (
	`workflow_id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`run_request_id` text NOT NULL,
	`created_at_ms` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `agent_payment_proof_redemptions` (
	`redemption_key` text PRIMARY KEY NOT NULL,
	`run_request_id` text NOT NULL,
	`rail` text NOT NULL,
	`payer` text,
	`redeemed_at_ms` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `mas_policy_verdicts` (
	`id` text PRIMARY KEY NOT NULL,
	`session_id` text NOT NULL,
	`symbol` text NOT NULL,
	`action` text NOT NULL,
	`quantity` real NOT NULL,
	`notional` real,
	`mode` text NOT NULL,
	`dry_run` integer DEFAULT 0 NOT NULL,
	`passed` integer NOT NULL,
	`execution_allowed` integer NOT NULL,
	`requires_approval` integer NOT NULL,
	`binding_rule` text,
	`detail` text NOT NULL,
	`limits_json` text NOT NULL,
	`projections_json` text NOT NULL,
	`findings_json` text NOT NULL,
	`signature` text NOT NULL,
	`signing_key_id` text NOT NULL,
	`proposer_did` text NOT NULL,
	`authorizer_did` text NOT NULL,
	`created_at` text NOT NULL,
	`broker` text,
	`account_type` text,
	`account_id` text,
	`binding_scope` text,
	`binding_source` text
);
--> statement-breakpoint
CREATE INDEX `idx_mas_policy_verdicts_created` ON `mas_policy_verdicts` ("created_at" desc);--> statement-breakpoint
CREATE TABLE `agent_price_catalogue` (
	`family` text NOT NULL,
	`price_usd` real NOT NULL,
	`updated_at_ms` integer NOT NULL,
	`approval_status` text DEFAULT 'proposed' NOT NULL,
	`approved_by` text,
	`approved_at_ms` integer,
	`product_id` text NOT NULL,
	`segment` text DEFAULT 'default' NOT NULL,
	`version` integer NOT NULL,
	`effective_from_ms` integer NOT NULL,
	`effective_to_ms` integer,
	PRIMARY KEY(`product_id`, `segment`, `version`)
);
--> statement-breakpoint
CREATE TABLE `agent_product_bundles` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`price_usd` real NOT NULL,
	`period_days` integer NOT NULL,
	`included_runs_per_member` integer NOT NULL,
	`approval_status` text DEFAULT 'proposed' NOT NULL,
	`approved_by` text,
	`approved_at_ms` integer,
	`active` integer NOT NULL,
	`created_at_ms` integer NOT NULL,
	`updated_at_ms` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `agent_bundle_members` (
	`bundle_id` text NOT NULL,
	`product_id` text NOT NULL,
	PRIMARY KEY(`bundle_id`, `product_id`),
	FOREIGN KEY (`bundle_id`) REFERENCES `agent_product_bundles`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`product_id`) REFERENCES `agent_products`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_agent_bundle_members_product_id` ON `agent_bundle_members` (`product_id`);--> statement-breakpoint
CREATE TABLE `agent_products` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`kind` text NOT NULL,
	`description` text,
	`rank` integer,
	`created_at_ms` integer NOT NULL,
	`updated_at_ms` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `agent_profile_idempotency_keys` (
	`idempotency_key` text PRIMARY KEY NOT NULL,
	`user_login` text NOT NULL,
	`created_at_ms` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `agent_proposal_transitions` (
	`id` text PRIMARY KEY NOT NULL,
	`proposal_id` text NOT NULL,
	`from_state` text,
	`to_state` text NOT NULL,
	`actor` text NOT NULL,
	`gate_ref` text,
	`created_at_ms` integer NOT NULL,
	FOREIGN KEY (`proposal_id`) REFERENCES `agent_proposals`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `agent_proposal_transitions_proposal_idx` ON `agent_proposal_transitions` (`proposal_id`,`created_at_ms`);--> statement-breakpoint
CREATE TABLE `agent_proposals` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`summary` text NOT NULL,
	`proposer_agent` text NOT NULL,
	`principal` text NOT NULL,
	`state` text NOT NULL,
	`created_at_ms` integer NOT NULL,
	`updated_at_ms` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `agent_proposals_state_idx` ON `agent_proposals` (`state`,"updated_at_ms" desc);--> statement-breakpoint
CREATE TABLE `agent_referral_attributions` (
	`referred_user_id` text PRIMARY KEY NOT NULL,
	`referrer_user_id` text NOT NULL,
	`tenant_id` text NOT NULL,
	`source` text NOT NULL,
	`created_at_ms` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `agent_referral_attributions_referrer_idx` ON `agent_referral_attributions` (`referrer_user_id`,`created_at_ms`);--> statement-breakpoint
CREATE TABLE `agent_referral_code_rules` (
	`id` text PRIMARY KEY NOT NULL,
	`product_id` text NOT NULL,
	`issuer` text NOT NULL,
	`runs_per_code` integer NOT NULL,
	`reusable` integer NOT NULL,
	`expiry_days` integer,
	`attribution_mode` text NOT NULL,
	`max_redemptions_per_code` integer,
	`max_redemptions_per_login` integer,
	`global_cap` integer,
	`redemption_count` integer DEFAULT 0 NOT NULL,
	`active` integer DEFAULT 0 NOT NULL,
	`created_at_ms` integer NOT NULL,
	`updated_at_ms` integer NOT NULL,
	FOREIGN KEY (`product_id`) REFERENCES `agent_products`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `agent_referral_code_rules_product_id_fk_idx` ON `agent_referral_code_rules` (`product_id`);--> statement-breakpoint
CREATE TABLE `agent_referral_codes` (
	`id` text PRIMARY KEY NOT NULL,
	`code_hash` text NOT NULL,
	`display_prefix` text NOT NULL,
	`rule_id` text NOT NULL,
	`product_id` text NOT NULL,
	`kind` text NOT NULL,
	`issuer_login` text NOT NULL,
	`tenant_id` text NOT NULL,
	`issuer_kind` text NOT NULL,
	`referrer_user_id` text,
	`tenant_scope` text,
	`runs` integer NOT NULL,
	`reusable` integer NOT NULL,
	`expires_at_ms` integer,
	`revoked_at_ms` integer,
	`redemption_count` integer DEFAULT 0 NOT NULL,
	`created_at_ms` integer NOT NULL,
	FOREIGN KEY (`rule_id`) REFERENCES `agent_referral_code_rules`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`product_id`) REFERENCES `agent_products`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tenant_id`,`issuer_login`) REFERENCES `users`(`tenant_id`,`user_login`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tenant_id`,`referrer_user_id`) REFERENCES `users`(`tenant_id`,`user_login`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `agent_referral_codes_code_hash_unique` ON `agent_referral_codes` (`code_hash`);--> statement-breakpoint
CREATE INDEX `agent_referral_codes_rule_idx` ON `agent_referral_codes` (`rule_id`);--> statement-breakpoint
CREATE INDEX `agent_referral_codes_issuer_idx` ON `agent_referral_codes` (`issuer_login`);--> statement-breakpoint
CREATE INDEX `agent_referral_codes_product_id_fk_idx` ON `agent_referral_codes` (`product_id`);--> statement-breakpoint
CREATE INDEX `agent_referral_codes_tenant_id_issuer_login_fk_idx` ON `agent_referral_codes` (`tenant_id`,`issuer_login`);--> statement-breakpoint
CREATE INDEX `agent_referral_codes_tenant_id_referrer_user_id_fk_idx` ON `agent_referral_codes` (`tenant_id`,`referrer_user_id`);--> statement-breakpoint
CREATE TABLE `agent_referral_earnings` (
	`id` text PRIMARY KEY NOT NULL,
	`referrer_user_id` text NOT NULL,
	`referred_user_id` text NOT NULL,
	`tenant_id` text NOT NULL,
	`amount_usd` real NOT NULL,
	`redeemed_amount_usd` real NOT NULL,
	`earned_at_ms` integer NOT NULL,
	`vested_at_ms` integer NOT NULL,
	`redeemed_by_run_id` text,
	`redeemed_at_ms` integer,
	FOREIGN KEY (`tenant_id`,`referrer_user_id`) REFERENCES `users`(`tenant_id`,`user_login`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tenant_id`,`referred_user_id`) REFERENCES `users`(`tenant_id`,`user_login`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `agent_referral_earnings_referred_idx` ON `agent_referral_earnings` (`referred_user_id`);--> statement-breakpoint
CREATE INDEX `agent_referral_earnings_referrer_idx` ON `agent_referral_earnings` (`referrer_user_id`,`earned_at_ms`);--> statement-breakpoint
CREATE INDEX `agent_referral_earnings_tenant_id_referrer_user_id_fk_idx` ON `agent_referral_earnings` (`tenant_id`,`referrer_user_id`);--> statement-breakpoint
CREATE INDEX `agent_referral_earnings_tenant_id_referred_user_id_fk_idx` ON `agent_referral_earnings` (`tenant_id`,`referred_user_id`);--> statement-breakpoint
CREATE TABLE `agent_referral_rules` (
	`id` text PRIMARY KEY NOT NULL,
	`earn_amount_usd` real NOT NULL,
	`vesting_delay_ms` integer NOT NULL,
	`redemption_scope` text NOT NULL,
	`expiry_period_ms` integer DEFAULT 7776000000 NOT NULL,
	`extension_days` integer DEFAULT 7 NOT NULL,
	`referred_trial_days` integer DEFAULT 14 NOT NULL,
	`max_extensions_per_day` integer DEFAULT 3 NOT NULL,
	`max_extensions_per_month` integer DEFAULT 10 NOT NULL,
	`referral_trial_plan_id` text,
	`share_message_template` text DEFAULT 'Join me on OpenAIMP — sign up with my link and get a {trialDays}-day free trial of the paid tier, plus free runs every month: {link}' NOT NULL,
	`updated_at_ms` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `agent_referral_trial_extensions` (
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
);
--> statement-breakpoint
CREATE INDEX `agent_referral_trial_extensions_referrer_idx` ON `agent_referral_trial_extensions` (`referrer_user_id`,`granted_at_ms`);--> statement-breakpoint
CREATE INDEX `agent_referral_trial_extensions_referred_idx` ON `agent_referral_trial_extensions` (`referred_user_id`);--> statement-breakpoint
CREATE TABLE `agent_referrals` (
	`id` text PRIMARY KEY NOT NULL,
	`session_id` text NOT NULL,
	`title` text NOT NULL,
	`url` text NOT NULL,
	`category` text NOT NULL,
	`reward_text` text NOT NULL,
	`clicks` integer DEFAULT 0,
	`signups` integer DEFAULT 0,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `agent_refund_policy` (
	`id` text PRIMARY KEY NOT NULL,
	`window_days` integer NOT NULL,
	`approver` text NOT NULL,
	`allow_partial` integer NOT NULL,
	`subscription_full_effect` text NOT NULL,
	`subscription_partial_effect` text NOT NULL,
	`pay_per_run_effect` text NOT NULL,
	`credit_effect` text NOT NULL,
	`approved_kinds` text DEFAULT '[]' NOT NULL,
	`approved_by` text,
	`approved_at_ms` integer,
	`updated_at_ms` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `agent_refunds` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`rail` text NOT NULL,
	`tenant_id` text NOT NULL,
	`user_id` text NOT NULL,
	`original_payment_ref` text NOT NULL,
	`subscription_id` text,
	`payment_intent_id` text,
	`family` text,
	`original_amount_usd` real NOT NULL,
	`amount_usd` real NOT NULL,
	`original_paid_at_ms` integer NOT NULL,
	`reason` text NOT NULL,
	`status` text NOT NULL,
	`approver_login` text,
	`decision_note` text,
	`gateway_refund_id` text,
	`executed_at_ms` integer,
	`entitlement_consequence` text,
	`created_at_ms` integer NOT NULL,
	`updated_at_ms` integer NOT NULL,
	FOREIGN KEY (`subscription_id`) REFERENCES `agent_subscriptions`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tenant_id`,`user_id`) REFERENCES `users`(`tenant_id`,`user_login`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `agent_refunds_subscription_id_fk_idx` ON `agent_refunds` (`subscription_id`);--> statement-breakpoint
CREATE INDEX `agent_refunds_tenant_id_user_id_fk_idx` ON `agent_refunds` (`tenant_id`,`user_id`);--> statement-breakpoint
CREATE TABLE `mas_report_confirmations` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`payload_json` text NOT NULL,
	`status` text NOT NULL,
	`created_at` text NOT NULL,
	`decided_at` text,
	`decided_by` text,
	`report_id` text,
	`created_by` text,
	`tenant_id` text,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tenant_id`,`created_by`) REFERENCES `users`(`tenant_id`,`user_login`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tenant_id`,`decided_by`) REFERENCES `users`(`tenant_id`,`user_login`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tenant_id`,`report_id`) REFERENCES `agent_report_identities`(`tenant_id`,`report_id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `mas_report_confirmations_created_at_idx` ON `mas_report_confirmations` ("created_at" desc);--> statement-breakpoint
CREATE INDEX `mas_report_confirmations_report_id_idx` ON `mas_report_confirmations` (`report_id`,"created_at" desc);--> statement-breakpoint
CREATE INDEX `idx_mas_report_confirmations_tenant_id` ON `mas_report_confirmations` (`tenant_id`);--> statement-breakpoint
CREATE INDEX `idx_mas_report_confirmations_tenant_created_by` ON `mas_report_confirmations` (`tenant_id`,`created_by`);--> statement-breakpoint
CREATE INDEX `idx_mas_report_confirmations_tenant_decided_by` ON `mas_report_confirmations` (`tenant_id`,`decided_by`);--> statement-breakpoint
CREATE INDEX `idx_mas_report_confirmations_tenant_report` ON `mas_report_confirmations` (`tenant_id`,`report_id`);--> statement-breakpoint
CREATE TABLE `agent_report_identities` (
	`tenant_id` text NOT NULL,
	`report_id` text NOT NULL,
	`created_at` text NOT NULL,
	PRIMARY KEY(`tenant_id`, `report_id`)
);
--> statement-breakpoint
CREATE TABLE `agent_reports` (
	`tenant_id` text NOT NULL,
	`workspace_id` text NOT NULL,
	`report_id` text NOT NULL,
	`run_id` text NOT NULL,
	`generation_id` text,
	`title` text NOT NULL,
	`source` text NOT NULL,
	`summary` text NOT NULL,
	`body` text NOT NULL,
	`created_at_ms` integer NOT NULL,
	`updated_at_ms` integer NOT NULL,
	`version` integer NOT NULL,
	`provenance_writer` text NOT NULL,
	`provenance_source_do` text NOT NULL,
	`provenance_source_version` text NOT NULL,
	`linked_job_run_id` text,
	`user_login` text,
	`body_r2_key` text,
	PRIMARY KEY(`tenant_id`, `report_id`, `version`),
	FOREIGN KEY (`tenant_id`,`user_login`) REFERENCES `users`(`tenant_id`,`user_login`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tenant_id`,`report_id`) REFERENCES `agent_report_identities`(`tenant_id`,`report_id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `agent_reports_tenant_report_idx` ON `agent_reports` (`tenant_id`,`report_id`,"version" desc);--> statement-breakpoint
CREATE INDEX `agent_reports_tenant_user_idx` ON `agent_reports` (`tenant_id`,`user_login`,"created_at_ms" desc);--> statement-breakpoint
CREATE TABLE `agent_runs_pack_balances` (
	`login` text PRIMARY KEY NOT NULL,
	`runs_remaining` integer DEFAULT 0 NOT NULL,
	`updated_at_ms` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `agent_runs_pack_drafts` (
	`id` text PRIMARY KEY NOT NULL,
	`user_login` text NOT NULL,
	`tenant_id` text NOT NULL,
	`email` text NOT NULL,
	`version_id` text NOT NULL,
	`product_id` text NOT NULL,
	`runs` integer NOT NULL,
	`price_usd` real NOT NULL,
	`rail` text NOT NULL,
	`status` text NOT NULL,
	`created_at_ms` integer NOT NULL,
	`credited_at_ms` integer,
	`payment_intent_id` text,
	`checkout_session_id` text,
	`challenge_nonce` text,
	FOREIGN KEY (`version_id`) REFERENCES `product_versions`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`product_id`) REFERENCES `agent_products`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `agent_runs_pack_drafts_version_id_fk_idx` ON `agent_runs_pack_drafts` (`version_id`);--> statement-breakpoint
CREATE INDEX `agent_runs_pack_drafts_product_id_fk_idx` ON `agent_runs_pack_drafts` (`product_id`);--> statement-breakpoint
CREATE TABLE `agent_runs_pack_versions` (
	`id` text PRIMARY KEY NOT NULL,
	`product_id` text NOT NULL,
	`version` integer NOT NULL,
	`segment` text NOT NULL,
	`runs` integer NOT NULL,
	`price_usd` real NOT NULL,
	`approval_status` text NOT NULL,
	`approved_by` text,
	`approved_at_ms` integer,
	`active` integer DEFAULT 1 NOT NULL,
	`effective_from_ms` integer NOT NULL,
	`effective_to_ms` integer,
	`created_at_ms` integer NOT NULL,
	`updated_at_ms` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `agent_screener_task_entries` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `agent_shard_jobs` (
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
);
--> statement-breakpoint
CREATE TABLE `agent_store_operators` (
	`login` text PRIMARY KEY NOT NULL,
	`added_by` text NOT NULL,
	`added_at_ms` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `agent_subscription_plans` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`price_usd` real NOT NULL,
	`period_days` integer NOT NULL,
	`included_runs` integer NOT NULL,
	`trial_days` integer,
	`approval_status` text DEFAULT 'proposed' NOT NULL,
	`approved_by` text,
	`approved_at_ms` integer,
	`active` integer NOT NULL,
	`created_at_ms` integer NOT NULL,
	`updated_at_ms` integer NOT NULL,
	`product_id` text NOT NULL,
	`segment` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`effective_from_ms` integer DEFAULT 0 NOT NULL,
	`effective_to_ms` integer,
	`billing_period` text DEFAULT 'monthly' NOT NULL,
	`features_json` text,
	`stripe_price_id` text,
	FOREIGN KEY (`product_id`) REFERENCES `agent_products`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `agent_subscription_plans_product_segment_version_idx` ON `agent_subscription_plans` (`product_id`,`segment`,`version`);--> statement-breakpoint
CREATE TABLE `agent_subscriptions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`tenant_id` text NOT NULL,
	`plan_id` text NOT NULL,
	`provider` text NOT NULL,
	`provider_payment_ref` text NOT NULL,
	`stripe_session_id` text,
	`stripe_payment_intent_id` text,
	`provider_subscription_id` text,
	`provider_status` text,
	`status` text NOT NULL,
	`period_start_ms` integer NOT NULL,
	`period_end_ms` integer NOT NULL,
	`canceled_at_ms` integer,
	`created_at_ms` integer NOT NULL,
	`updated_at_ms` integer NOT NULL,
	FOREIGN KEY (`plan_id`) REFERENCES `agent_subscription_plans`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tenant_id`,`user_id`) REFERENCES `users`(`tenant_id`,`user_login`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `agent_subscriptions_payment_ref_idx` ON `agent_subscriptions` (`provider_payment_ref`);--> statement-breakpoint
CREATE INDEX `agent_subscriptions_user_created_idx` ON `agent_subscriptions` (`user_id`,`created_at_ms`);--> statement-breakpoint
CREATE UNIQUE INDEX `agent_subscriptions_provider_subscription_idx` ON `agent_subscriptions` (`provider_subscription_id`);--> statement-breakpoint
CREATE INDEX `agent_subscriptions_plan_id_fk_idx` ON `agent_subscriptions` (`plan_id`);--> statement-breakpoint
CREATE INDEX `agent_subscriptions_tenant_id_user_id_fk_idx` ON `agent_subscriptions` (`tenant_id`,`user_id`);--> statement-breakpoint
CREATE TABLE `agent_synthesized_schedules` (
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
);
--> statement-breakpoint
CREATE INDEX `agent_synthesized_schedules_tenant_schedule_idx` ON `agent_synthesized_schedules` (`tenant_id`,`schedule_id`,"version" desc);--> statement-breakpoint
CREATE TABLE `agent_synthesized_source` (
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
);
--> statement-breakpoint
CREATE INDEX `agent_synthesized_source_tenant_id_idx` ON `agent_synthesized_source` (`tenant_id`);--> statement-breakpoint
CREATE INDEX `agent_synthesized_source_tenant_status_idx` ON `agent_synthesized_source` (`tenant_id`,`status`);--> statement-breakpoint
CREATE TABLE `agent_tenant_channels` (
	`tenant_id` text PRIMARY KEY NOT NULL,
	`email_enabled` integer DEFAULT 1 NOT NULL,
	`slack_enabled` integer DEFAULT 1 NOT NULL,
	`webhook_enabled` integer DEFAULT 1 NOT NULL,
	`copilot_enabled` integer DEFAULT 1 NOT NULL,
	`docs_enabled` integer DEFAULT 1 NOT NULL,
	`updated_at_ms` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `agent_tenant_settings` (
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
);
--> statement-breakpoint
CREATE TABLE `agent_thesis_realizations` (
	`tenant_id` text NOT NULL,
	`outcome_id` text NOT NULL,
	`thesis` text NOT NULL,
	`agent_key` text NOT NULL,
	`structure` text NOT NULL,
	`regime` text NOT NULL,
	`symbol` text NOT NULL,
	`run_id` text NOT NULL,
	`report_id` text,
	`chain_id` text,
	`predicted_direction` text NOT NULL,
	`realized_direction` text NOT NULL,
	`direction_correct` integer NOT NULL,
	`falsified` integer NOT NULL,
	`invalidated` integer NOT NULL,
	`pnl_estimate_per_unit` real,
	`r_multiple` real,
	`evaluated_at_ms` integer NOT NULL,
	`created_at_ms` integer NOT NULL,
	PRIMARY KEY(`tenant_id`, `outcome_id`),
	FOREIGN KEY (`tenant_id`,`chain_id`) REFERENCES `agent_chain_identities`(`tenant_id`,`chain_id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tenant_id`,`report_id`) REFERENCES `agent_report_identities`(`tenant_id`,`report_id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `agent_thesis_realizations_tenant_evaluated_idx` ON `agent_thesis_realizations` (`tenant_id`,"evaluated_at_ms" desc);--> statement-breakpoint
CREATE INDEX `agent_thesis_realizations_tenant_thesis_idx` ON `agent_thesis_realizations` (`tenant_id`,`thesis`);--> statement-breakpoint
CREATE INDEX `agent_thesis_realizations_tenant_id_chain_id_fk_idx` ON `agent_thesis_realizations` (`tenant_id`,`chain_id`);--> statement-breakpoint
CREATE INDEX `agent_thesis_realizations_tenant_id_report_id_fk_idx` ON `agent_thesis_realizations` (`tenant_id`,`report_id`);--> statement-breakpoint
CREATE TABLE `agent_top_up_drafts` (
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
);
--> statement-breakpoint
CREATE INDEX `idx_top_up_user` ON `agent_top_up_drafts` (`user_login`);--> statement-breakpoint
CREATE TABLE `agent_trace_records` (
	`id` text PRIMARY KEY NOT NULL,
	`correlation_id` text NOT NULL,
	`causation_id` text,
	`acting_agent` text NOT NULL,
	`principal` text NOT NULL,
	`operation` text NOT NULL,
	`outcome_code` text NOT NULL,
	`latency_ms` integer,
	`cost_units` real,
	`cost_detail_json` text,
	`occurred_at_ms` integer NOT NULL,
	`created_at_ms` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `agent_trace_records_correlation_idx` ON `agent_trace_records` (`correlation_id`,`occurred_at_ms`);--> statement-breakpoint
CREATE INDEX `agent_trace_records_agent_idx` ON `agent_trace_records` (`acting_agent`,"occurred_at_ms" desc);--> statement-breakpoint
CREATE TABLE `agent_usage_events` (
	`id` text PRIMARY KEY NOT NULL,
	`user_login` text NOT NULL,
	`run_id` text NOT NULL,
	`category` text NOT NULL,
	`created_at` text NOT NULL,
	`detail_json` text,
	`tenant_id` text,
	`source_instance` text,
	`projected_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `agent_usage_events_tenant_idx` ON `agent_usage_events` (`tenant_id`,"created_at" desc);--> statement-breakpoint
CREATE INDEX `agent_usage_events_user_idx` ON `agent_usage_events` (`user_login`,"created_at" desc);--> statement-breakpoint
CREATE TABLE `agent_user_profiles` (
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
);
--> statement-breakpoint
CREATE UNIQUE INDEX `agent_user_profiles_login_tenant_idx` ON `agent_user_profiles` (`user_login`,`tenant_id`);--> statement-breakpoint
CREATE TABLE `agent_version_moves` (
	`id` text PRIMARY KEY NOT NULL,
	`bulk_move_id` text,
	`user_id` text NOT NULL,
	`tenant_id` text NOT NULL,
	`product_id` text,
	`from_version_id` text,
	`to_version_id` text,
	`segment` text NOT NULL,
	`moved_by` text NOT NULL,
	`reason` text,
	`moved_at_ms` integer NOT NULL,
	FOREIGN KEY (`bulk_move_id`) REFERENCES `agent_bulk_moves`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`product_id`) REFERENCES `agent_products`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`from_version_id`) REFERENCES `product_versions`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`to_version_id`) REFERENCES `product_versions`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tenant_id`,`user_id`) REFERENCES `users`(`tenant_id`,`user_login`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `agent_version_moves_bulk_user_idx` ON `agent_version_moves` (`bulk_move_id`,`user_id`);--> statement-breakpoint
CREATE INDEX `agent_version_moves_from_version_id_fk_idx` ON `agent_version_moves` (`from_version_id`);--> statement-breakpoint
CREATE INDEX `agent_version_moves_to_version_id_fk_idx` ON `agent_version_moves` (`to_version_id`);--> statement-breakpoint
CREATE INDEX `agent_version_moves_product_id_fk_idx` ON `agent_version_moves` (`product_id`);--> statement-breakpoint
CREATE INDEX `agent_version_moves_tenant_id_user_id_fk_idx` ON `agent_version_moves` (`tenant_id`,`user_id`);--> statement-breakpoint
CREATE TABLE `agent_work_item_events` (
	`source` text NOT NULL,
	`external_id` text NOT NULL,
	`kind` text NOT NULL,
	`state` text NOT NULL,
	`actor` text,
	`occurred_at_ms` integer NOT NULL,
	`payload_digest` text NOT NULL,
	`created_at_ms` integer NOT NULL,
	`updated_at_ms` integer NOT NULL,
	PRIMARY KEY(`source`, `external_id`)
);
--> statement-breakpoint
CREATE INDEX `agent_work_item_events_kind_idx` ON `agent_work_item_events` (`kind`,"occurred_at_ms" desc);--> statement-breakpoint
CREATE TABLE `breaker_trip_alerts` (
	`transition_id` text PRIMARY KEY NOT NULL,
	`alerted_at_ms` integer,
	`claim_token` text
);
--> statement-breakpoint
CREATE TABLE `mas_discovery_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`status` text NOT NULL,
	`user_login` text,
	`summary_json` text NOT NULL,
	`run_json` text NOT NULL,
	`tenant_id` text,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tenant_id`,`user_login`) REFERENCES `users`(`tenant_id`,`user_login`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_mas_discovery_runs_created_at` ON `mas_discovery_runs` ("created_at" desc);--> statement-breakpoint
CREATE INDEX `idx_mas_discovery_runs_tenant_id` ON `mas_discovery_runs` (`tenant_id`);--> statement-breakpoint
CREATE INDEX `idx_mas_discovery_runs_tenant_user_login` ON `mas_discovery_runs` (`tenant_id`,`user_login`);--> statement-breakpoint
CREATE TABLE `dlq_depth_state` (
	`id` text PRIMARY KEY NOT NULL,
	`alerted_at_ms` integer,
	`depth_at_alert` integer,
	`claim_token` text
);
--> statement-breakpoint
CREATE TABLE `iaaa_access_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`requester_internal_user_id` text NOT NULL,
	`tenant_id` text NOT NULL,
	`status` text NOT NULL,
	`created_at_ms` integer NOT NULL,
	`record_json` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `iaaa_access_requests_tenant_id_idx` ON `iaaa_access_requests` (`tenant_id`);--> statement-breakpoint
CREATE INDEX `iaaa_access_requests_status_idx` ON `iaaa_access_requests` (`status`);--> statement-breakpoint
CREATE TABLE `iaaa_agent_access` (
	`agent_id` text PRIMARY KEY NOT NULL,
	`grants_json` text NOT NULL,
	`delegation_json` text NOT NULL,
	`status` text NOT NULL,
	`created_at_ms` integer NOT NULL,
	`updated_at_ms` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `iaaa_api_keys` (
	`id` text PRIMARY KEY NOT NULL,
	`key_hash` text NOT NULL,
	`internal_user_id` text NOT NULL,
	`tenant_id` text,
	`expires_at_ms` integer,
	`status` text NOT NULL,
	`created_at_ms` integer NOT NULL,
	`record_json` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `iaaa_api_keys_key_hash_idx` ON `iaaa_api_keys` (`key_hash`);--> statement-breakpoint
CREATE INDEX `iaaa_api_keys_internal_user_id_idx` ON `iaaa_api_keys` (`internal_user_id`);--> statement-breakpoint
CREATE TABLE `iaaa_audit_events` (
	`seq` integer PRIMARY KEY NOT NULL,
	`event_json` text NOT NULL,
	`prev_hash` text,
	`event_hash` text NOT NULL,
	`created_at_ms` integer NOT NULL,
	`tenant_id` text NOT NULL,
	`actor_id` text NOT NULL,
	`action` text NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `iaaa_audit_events_tenant_id_idx` ON `iaaa_audit_events` (`tenant_id`);--> statement-breakpoint
CREATE INDEX `iaaa_audit_events_actor_id_idx` ON `iaaa_audit_events` (`actor_id`);--> statement-breakpoint
CREATE INDEX `iaaa_audit_events_action_idx` ON `iaaa_audit_events` (`action`);--> statement-breakpoint
CREATE TABLE `iaaa_bootstrap_proposals` (
	`id` text PRIMARY KEY NOT NULL,
	`status` text NOT NULL,
	`action` text NOT NULL,
	`identifier` text NOT NULL,
	`proposer` text NOT NULL,
	`created_at_ms` integer NOT NULL,
	`record_json` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `iaaa_bootstrap_proposals_status_idx` ON `iaaa_bootstrap_proposals` (`status`);--> statement-breakpoint
CREATE TABLE `iaaa_broker_tokens` (
	`id` text PRIMARY KEY NOT NULL,
	`internal_user_id` text,
	`broker` text NOT NULL,
	`token_set_json` text NOT NULL,
	`expires_at_ms` integer,
	`status` text NOT NULL,
	`created_at_ms` integer NOT NULL,
	`updated_at_ms` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `iaaa_broker_tokens_internal_user_id_idx` ON `iaaa_broker_tokens` (`internal_user_id`);--> statement-breakpoint
CREATE TABLE `iaaa_claims` (
	`bucket` text NOT NULL,
	`key` text NOT NULL,
	`value` text NOT NULL,
	`expires_at_ms` integer NOT NULL,
	PRIMARY KEY(`bucket`, `key`)
);
--> statement-breakpoint
CREATE INDEX `iaaa_claims_expires_at_ms_idx` ON `iaaa_claims` (`expires_at_ms`);--> statement-breakpoint
CREATE TABLE `iaaa_genesis_markers` (
	`tenant_id` text NOT NULL,
	`internal_user_id` text NOT NULL,
	`granted_to` text NOT NULL,
	`roles` text NOT NULL,
	`claimed_at_ms` integer NOT NULL,
	PRIMARY KEY(`tenant_id`, `internal_user_id`)
);
--> statement-breakpoint
CREATE TABLE `iaaa_grant_proposals` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`status` text NOT NULL,
	`grantee_internal_user_id` text NOT NULL,
	`proposer_internal_user_id` text NOT NULL,
	`created_at_ms` integer NOT NULL,
	`record_json` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `iaaa_grant_proposals_tenant_id_idx` ON `iaaa_grant_proposals` (`tenant_id`);--> statement-breakpoint
CREATE INDEX `iaaa_grant_proposals_status_idx` ON `iaaa_grant_proposals` (`status`);--> statement-breakpoint
CREATE TABLE `iaaa_identity_aliases` (
	`alias_key` text PRIMARY KEY NOT NULL,
	`internal_user_id` text NOT NULL,
	`kind` text NOT NULL,
	`created_at_ms` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `iaaa_identity_aliases_internal_user_id_idx` ON `iaaa_identity_aliases` (`internal_user_id`);--> statement-breakpoint
CREATE TABLE `iaaa_identity_bindings` (
	`issuer` text NOT NULL,
	`subject` text NOT NULL,
	`internal_user_id` text NOT NULL,
	`created_at_ms` integer NOT NULL,
	PRIMARY KEY(`issuer`, `subject`)
);
--> statement-breakpoint
CREATE INDEX `iaaa_identity_bindings_internal_user_id_idx` ON `iaaa_identity_bindings` (`internal_user_id`);--> statement-breakpoint
CREATE TABLE `iaaa_mail_suppressions` (
	`internal_user_id` text PRIMARY KEY NOT NULL,
	`suppressed_at_ms` integer NOT NULL,
	`reason` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `iaaa_memberships` (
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
);
--> statement-breakpoint
CREATE INDEX `iaaa_memberships_internal_user_id_idx` ON `iaaa_memberships` (`internal_user_id`);--> statement-breakpoint
CREATE INDEX `iaaa_memberships_tenant_id_idx` ON `iaaa_memberships` (`tenant_id`);--> statement-breakpoint
CREATE TABLE `iaaa_permission_denials` (
	`id` text PRIMARY KEY NOT NULL,
	`internal_user_id` text NOT NULL,
	`tenant_id` text NOT NULL,
	`permission` text NOT NULL,
	`denied_by` text NOT NULL,
	`denied_at_ms` integer NOT NULL,
	`record_json` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `iaaa_permission_denials_internal_user_id_idx` ON `iaaa_permission_denials` (`internal_user_id`);--> statement-breakpoint
CREATE INDEX `iaaa_permission_denials_tenant_id_idx` ON `iaaa_permission_denials` (`tenant_id`);--> statement-breakpoint
CREATE TABLE `iaaa_policy_proposals` (
	`id` text PRIMARY KEY NOT NULL,
	`status` text NOT NULL,
	`proposer` text,
	`created_at_ms` integer NOT NULL,
	`record_json` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `iaaa_policy_proposals_status_idx` ON `iaaa_policy_proposals` (`status`);--> statement-breakpoint
CREATE TABLE `iaaa_privacy_preferences` (
	`internal_user_id` text PRIMARY KEY NOT NULL,
	`sale_sharing_opt_out` integer NOT NULL,
	`admt_opt_out` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `iaaa_service_tokens` (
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
);
--> statement-breakpoint
CREATE INDEX `iaaa_service_tokens_token_hash_idx` ON `iaaa_service_tokens` (`token_hash`);--> statement-breakpoint
CREATE INDEX `iaaa_service_tokens_tenant_id_idx` ON `iaaa_service_tokens` (`tenant_id`);--> statement-breakpoint
CREATE TABLE `iaaa_sessions` (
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
);
--> statement-breakpoint
CREATE INDEX `iaaa_sessions_internal_user_id_idx` ON `iaaa_sessions` (`internal_user_id`);--> statement-breakpoint
CREATE TABLE `iaaa_user_email_destinations` (
	`user_login` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`updated_at_ms` integer NOT NULL,
	`updated_by` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `iaaa_user_login_counts` (
	`internal_user_id` text PRIMARY KEY NOT NULL,
	`total_logins` integer NOT NULL,
	`total_sessions` integer NOT NULL,
	`active_sessions` integer NOT NULL,
	`last_login_at_ms` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `iaaa_user_quotas` (
	`internal_user_id` text NOT NULL,
	`window` text NOT NULL,
	`used` integer NOT NULL,
	`limit` integer NOT NULL,
	`window_start_ms` integer NOT NULL,
	`window_end_ms` integer NOT NULL,
	PRIMARY KEY(`internal_user_id`, `window`)
);
--> statement-breakpoint
CREATE TABLE `job_analyzed_datasets` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`job_id` text NOT NULL,
	`enrich_job_id` text NOT NULL,
	`source_id` text NOT NULL,
	`dataset` text NOT NULL,
	`run_id` text NOT NULL,
	`status` text NOT NULL,
	`as_of` text NOT NULL,
	`rows_persisted` integer NOT NULL,
	`artifact_json` text NOT NULL,
	FOREIGN KEY (`job_id`) REFERENCES `job_pipeline_definitions`(`job_id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`enrich_job_id`) REFERENCES `job_pipeline_definitions`(`job_id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`source_id`) REFERENCES `agent_data_providers`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_job_analyzed_datasets_job` ON `job_analyzed_datasets` (`job_id`,"created_at" desc,"id" desc);--> statement-breakpoint
CREATE INDEX `idx_job_analyzed_datasets_job_id` ON `job_analyzed_datasets` (`job_id`);--> statement-breakpoint
CREATE INDEX `idx_job_analyzed_datasets_enrich_job_id` ON `job_analyzed_datasets` (`enrich_job_id`);--> statement-breakpoint
CREATE INDEX `idx_job_analyzed_datasets_source_id` ON `job_analyzed_datasets` (`source_id`);--> statement-breakpoint
CREATE TABLE `job_delivery_datasets` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`job_id` text NOT NULL,
	`generate_job_id` text NOT NULL,
	`source_id` text NOT NULL,
	`dataset` text NOT NULL,
	`run_id` text NOT NULL,
	`status` text NOT NULL,
	`as_of` text NOT NULL,
	`rows_persisted` integer NOT NULL,
	`input_artifact_id` text NOT NULL,
	`artifact_json` text NOT NULL,
	FOREIGN KEY (`job_id`) REFERENCES `job_pipeline_definitions`(`job_id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`generate_job_id`) REFERENCES `job_pipeline_definitions`(`job_id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`source_id`) REFERENCES `agent_data_providers`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`input_artifact_id`) REFERENCES `job_generated_datasets`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_job_delivery_datasets_job` ON `job_delivery_datasets` (`job_id`,"created_at" desc,"id" desc);--> statement-breakpoint
CREATE INDEX `idx_job_delivery_datasets_job_id` ON `job_delivery_datasets` (`job_id`);--> statement-breakpoint
CREATE INDEX `idx_job_delivery_datasets_generate_job_id` ON `job_delivery_datasets` (`generate_job_id`);--> statement-breakpoint
CREATE INDEX `idx_job_delivery_datasets_source_id` ON `job_delivery_datasets` (`source_id`);--> statement-breakpoint
CREATE INDEX `idx_job_delivery_datasets_input_artifact_id` ON `job_delivery_datasets` (`input_artifact_id`);--> statement-breakpoint
CREATE TABLE `job_enriched_datasets` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`job_id` text NOT NULL,
	`feed_job_id` text NOT NULL,
	`source_id` text NOT NULL,
	`dataset` text NOT NULL,
	`run_id` text NOT NULL,
	`status` text NOT NULL,
	`as_of` text NOT NULL,
	`rows_persisted` integer NOT NULL,
	`artifact_json` text NOT NULL,
	FOREIGN KEY (`job_id`) REFERENCES `job_pipeline_definitions`(`job_id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`feed_job_id`) REFERENCES `job_pipeline_definitions`(`job_id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`source_id`) REFERENCES `agent_data_providers`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_job_enriched_datasets_job` ON `job_enriched_datasets` (`job_id`,"created_at" desc,"id" desc);--> statement-breakpoint
CREATE INDEX `idx_job_enriched_datasets_job_id` ON `job_enriched_datasets` (`job_id`);--> statement-breakpoint
CREATE INDEX `idx_job_enriched_datasets_feed_job_id` ON `job_enriched_datasets` (`feed_job_id`);--> statement-breakpoint
CREATE INDEX `idx_job_enriched_datasets_source_id` ON `job_enriched_datasets` (`source_id`);--> statement-breakpoint
CREATE TABLE `job_generated_datasets` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`job_id` text NOT NULL,
	`analyze_job_id` text NOT NULL,
	`source_id` text NOT NULL,
	`dataset` text NOT NULL,
	`run_id` text NOT NULL,
	`status` text NOT NULL,
	`as_of` text NOT NULL,
	`rows_persisted` integer NOT NULL,
	`artifact_json` text NOT NULL,
	FOREIGN KEY (`job_id`) REFERENCES `job_pipeline_definitions`(`job_id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`analyze_job_id`) REFERENCES `job_pipeline_definitions`(`job_id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`source_id`) REFERENCES `agent_data_providers`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_job_generated_datasets_job` ON `job_generated_datasets` (`job_id`,"created_at" desc,"id" desc);--> statement-breakpoint
CREATE INDEX `idx_job_generated_datasets_job_id` ON `job_generated_datasets` (`job_id`);--> statement-breakpoint
CREATE INDEX `idx_job_generated_datasets_analyze_job_id` ON `job_generated_datasets` (`analyze_job_id`);--> statement-breakpoint
CREATE INDEX `idx_job_generated_datasets_source_id` ON `job_generated_datasets` (`source_id`);--> statement-breakpoint
CREATE TABLE `job_pipeline_artifacts` (
	`run_id` text NOT NULL,
	`artifact_key` text NOT NULL,
	`value_json` text NOT NULL,
	PRIMARY KEY(`run_id`, `artifact_key`)
);
--> statement-breakpoint
CREATE TABLE `job_pipeline_definition_versions` (
	`job_id` text NOT NULL,
	`version` integer NOT NULL,
	`definition_json` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`job_id`, `version`),
	FOREIGN KEY (`job_id`) REFERENCES `job_pipeline_definitions`(`job_id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `job_pipeline_definitions` (
	`job_id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`definition_json` text NOT NULL,
	`version` integer NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `job_pipeline_instances` (
	`job_id` text NOT NULL,
	`run_key` text DEFAULT '' NOT NULL,
	`state` text NOT NULL,
	`desired_state` text NOT NULL,
	`current_run_id` text,
	`run_started_at` text,
	`run_trigger` text,
	`run_kind` text,
	`run_origin_id` text,
	`run_schedule_id` text,
	`run_async_job_id` text,
	`run_workflow_instance_id` text,
	`run_definition_version` integer,
	`run_provenance_json` text,
	`checkpoint_json` text,
	`stage_checkpoint_json` text,
	`stage_desired_json` text,
	`last_error` text,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`job_id`, `run_key`),
	FOREIGN KEY (`run_schedule_id`) REFERENCES `unified_schedules`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`run_async_job_id`) REFERENCES `agent_async_jobs`(`job_id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`job_id`,`run_definition_version`) REFERENCES `job_pipeline_definition_versions`(`job_id`,`version`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_job_pipeline_instances_run_async_job_id` ON `job_pipeline_instances` (`run_async_job_id`);--> statement-breakpoint
CREATE INDEX `idx_job_pipeline_instances_run_schedule_id` ON `job_pipeline_instances` (`run_schedule_id`);--> statement-breakpoint
CREATE TABLE `job_run_records` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`system` text NOT NULL,
	`job_id` text NOT NULL,
	`operation` text NOT NULL,
	`started` text NOT NULL,
	`finished` text NOT NULL,
	`outcome` text NOT NULL,
	`triggered_by` text NOT NULL,
	`trigger_text` text,
	`schedule_id` text,
	`async_job_id` text,
	`workflow_id` text,
	`kind` text,
	`origin_run_id` text,
	`definition_version` integer,
	`broker_id` text,
	`data_provider_id` text,
	`mode` text,
	`mode_source` text,
	`tenant_id` text NOT NULL,
	`platform_id` text NOT NULL,
	`user_id` text,
	`session_id` text,
	`correlation_id` text,
	`trace_id` text,
	`projected_at_ms` integer,
	`account_type` text,
	`account_id` text,
	`binding_scope` text,
	`binding_source` text,
	`coded_error` text,
	`origin` text,
	`scanned` integer,
	`matched` integer,
	`delivery_states_json` text,
	`pdf_key` text,
	`xlsx_key` text,
	`csv_key` text,
	`report_url` text,
	`rules_json` text,
	`bars_as_of` text,
	`bars_stale` integer,
	`error_text` text,
	`detail` text,
	`descriptor` text,
	`artifact_refs_json` text,
	FOREIGN KEY (`job_id`) REFERENCES `job_pipeline_definitions`(`job_id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`platform_id`) REFERENCES `platforms`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`session_id`) REFERENCES `iaaa_sessions`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tenant_id`,`user_id`) REFERENCES `users`(`tenant_id`,`user_login`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `job_run_records_job_idx` ON `job_run_records` (`job_id`,"started" desc,"id" desc);--> statement-breakpoint
CREATE INDEX `job_run_records_recent_idx` ON `job_run_records` ("started" desc,"id" desc);--> statement-breakpoint
CREATE UNIQUE INDEX `job_run_records_identity_idx` ON `job_run_records` (`job_id`,`started`,`finished`);--> statement-breakpoint
CREATE INDEX `job_run_records_binding_idx` ON `job_run_records` (`account_id`,"started" desc,"id" desc);--> statement-breakpoint
CREATE INDEX `job_run_records_platform_id_fk_idx` ON `job_run_records` (`platform_id`);--> statement-breakpoint
CREATE INDEX `job_run_records_tenant_id_user_id_fk_idx` ON `job_run_records` (`tenant_id`,`user_id`);--> statement-breakpoint
CREATE INDEX `job_run_records_session_id_fk_idx` ON `job_run_records` (`session_id`);--> statement-breakpoint
CREATE TABLE `job_stage_events` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`event_key` text NOT NULL,
	`claim_key` text NOT NULL,
	`run_id` text NOT NULL,
	`job_id` text NOT NULL,
	`stage_id` text NOT NULL,
	`unit_id` text,
	`action` text NOT NULL,
	`at` text NOT NULL,
	`started_at` text,
	`ended_at` text,
	`detail` text,
	`stage_status` text,
	`duration_ms` integer,
	`unit_count` integer,
	`failed_unit_count` integer,
	`result_ref` text,
	`definition_version` integer,
	`tenant_id` text,
	FOREIGN KEY (`job_id`) REFERENCES `job_pipeline_definitions`(`job_id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`job_id`,`definition_version`) REFERENCES `job_pipeline_definition_versions`(`job_id`,`version`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `job_stage_events_event_key_unique` ON `job_stage_events` (`event_key`);--> statement-breakpoint
CREATE UNIQUE INDEX `job_stage_events_run_stage_idx` ON `job_stage_events` (`run_id`,`stage_id`);--> statement-breakpoint
CREATE INDEX `job_stage_events_job_id_fk_idx` ON `job_stage_events` (`job_id`);--> statement-breakpoint
CREATE INDEX `idx_job_stage_events_run` ON `job_stage_events` (`run_id`);--> statement-breakpoint
CREATE INDEX `idx_job_stage_events_tenant_id` ON `job_stage_events` (`tenant_id`);--> statement-breakpoint
CREATE TABLE `kv_store` (
	`ns` text NOT NULL,
	`key` text NOT NULL,
	`value` text NOT NULL,
	`expires_at` integer,
	PRIMARY KEY(`ns`, `key`)
);
--> statement-breakpoint
CREATE TABLE `mas_adaptation_audit` (
	`id` text PRIMARY KEY NOT NULL,
	`actor` text NOT NULL,
	`subject` text NOT NULL,
	`parameter` text NOT NULL,
	`before_value` text NOT NULL,
	`after_value` text NOT NULL,
	`delta` real,
	`rationale` text NOT NULL,
	`data_window` text NOT NULL,
	`status` text DEFAULT 'applied' NOT NULL,
	`block_reason` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_adaptation_audit_subject` ON `mas_adaptation_audit` (`subject`,`created_at`);--> statement-breakpoint
CREATE TABLE `mas_ads` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`tagline` text NOT NULL,
	`sponsor` text NOT NULL,
	`badge` text NOT NULL,
	`url` text NOT NULL,
	`cta_text` text NOT NULL,
	`accent_color` text NOT NULL,
	`impressions` integer DEFAULT 0,
	`clicks` integer DEFAULT 0,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `mas_agent_workspace_files` (
	`user_login` text NOT NULL,
	`path` text NOT NULL,
	`content` text NOT NULL,
	`size` integer NOT NULL,
	`updated_at` text NOT NULL,
	`tenant_id` text,
	PRIMARY KEY(`user_login`, `path`),
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tenant_id`,`user_login`) REFERENCES `users`(`tenant_id`,`user_login`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_mas_agent_workspace_files_tenant_id` ON `mas_agent_workspace_files` (`tenant_id`);--> statement-breakpoint
CREATE INDEX `idx_mas_agent_workspace_files_tenant_user_login` ON `mas_agent_workspace_files` (`tenant_id`,`user_login`);--> statement-breakpoint
CREATE TABLE `mas_async_jobs` (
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
);
--> statement-breakpoint
CREATE INDEX `idx_mas_async_jobs_session_created` ON `mas_async_jobs` (`session_id`,"created_at" desc);--> statement-breakpoint
CREATE INDEX `idx_mas_async_jobs_status_created` ON `mas_async_jobs` (`status`,`created_at`);--> statement-breakpoint
CREATE TABLE `mas_cancel_previews` (
	`token` text PRIMARY KEY NOT NULL,
	`ids_json` text,
	`created_at` text,
	`expires_at` text,
	`used_at` text
);
--> statement-breakpoint
CREATE TABLE `mas_categories` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`slug` text NOT NULL,
	`description` text NOT NULL,
	`icon` text NOT NULL,
	`is_active` integer DEFAULT 1,
	`sort_order` integer DEFAULT 0,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `mas_challenger_approvals` (
	`id` text PRIMARY KEY NOT NULL,
	`challenger_id` text NOT NULL,
	`user_login` text NOT NULL,
	`approver` text NOT NULL,
	`decision` text NOT NULL,
	`created_at` text NOT NULL,
	`tenant_id` text,
	FOREIGN KEY (`challenger_id`) REFERENCES `mas_challengers`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tenant_id`,`user_login`) REFERENCES `users`(`tenant_id`,`user_login`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_mas_challenger_approvals_challenger_id` ON `mas_challenger_approvals` (`challenger_id`);--> statement-breakpoint
CREATE INDEX `idx_mas_challenger_approvals_tenant_id` ON `mas_challenger_approvals` (`tenant_id`);--> statement-breakpoint
CREATE INDEX `idx_mas_challenger_approvals_tenant_user_login` ON `mas_challenger_approvals` (`tenant_id`,`user_login`);--> statement-breakpoint
CREATE TABLE `mas_challenger_promotions` (
	`id` text PRIMARY KEY NOT NULL,
	`challenger_id` text NOT NULL,
	`user_login` text NOT NULL,
	`action` text NOT NULL,
	`prior_json` text NOT NULL,
	`applied_json` text NOT NULL,
	`weights_version` integer,
	`actor` text NOT NULL,
	`reason` text,
	`created_at` text NOT NULL,
	`tenant_id` text,
	FOREIGN KEY (`challenger_id`) REFERENCES `mas_challengers`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tenant_id`,`user_login`) REFERENCES `users`(`tenant_id`,`user_login`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_mas_challenger_promotions_challenger_id` ON `mas_challenger_promotions` (`challenger_id`);--> statement-breakpoint
CREATE INDEX `idx_mas_challenger_promotions_tenant_id` ON `mas_challenger_promotions` (`tenant_id`);--> statement-breakpoint
CREATE INDEX `idx_mas_challenger_promotions_tenant_user_login` ON `mas_challenger_promotions` (`tenant_id`,`user_login`);--> statement-breakpoint
CREATE TABLE `mas_challengers` (
	`id` text PRIMARY KEY NOT NULL,
	`user_login` text NOT NULL,
	`kind` text NOT NULL,
	`title` text NOT NULL,
	`regime` text,
	`spec_json` text NOT NULL,
	`criteria_json` text NOT NULL,
	`eval_set_version` text NOT NULL,
	`source_proposal_id` text,
	`status` text NOT NULL,
	`evaluation_json` text,
	`created_by` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`tenant_id` text,
	FOREIGN KEY (`source_proposal_id`) REFERENCES `mas_strategy_bank_proposals`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tenant_id`,`user_login`) REFERENCES `users`(`tenant_id`,`user_login`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_mas_challengers_source_proposal_id` ON `mas_challengers` (`source_proposal_id`);--> statement-breakpoint
CREATE INDEX `idx_mas_challengers_tenant_id` ON `mas_challengers` (`tenant_id`);--> statement-breakpoint
CREATE INDEX `idx_mas_challengers_tenant_user_login` ON `mas_challengers` (`tenant_id`,`user_login`);--> statement-breakpoint
CREATE TABLE `mas_comparison_arm_outcomes` (
	`id` text PRIMARY KEY NOT NULL,
	`run_id` text NOT NULL,
	`arm` text NOT NULL,
	`candidate_id` text NOT NULL,
	`structure` text NOT NULL,
	`symbol` text NOT NULL,
	`status` text NOT NULL,
	`provenance` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `mas_data_captures` (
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
);
--> statement-breakpoint
CREATE INDEX `idx_mas_data_captures_provider` ON `mas_data_captures` (`tenant_id`,`provider_id`);--> statement-breakpoint
CREATE INDEX `idx_mas_data_captures_run` ON `mas_data_captures` (`tenant_id`,`run_id`);--> statement-breakpoint
CREATE TABLE `mas_data_provider_routes` (
	`capability` text PRIMARY KEY NOT NULL,
	`primary_provider_id` text NOT NULL,
	`gap_fill_provider_id` text,
	`min_tier` text DEFAULT 'freemium' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `mas_data_providers` (
	`id` text PRIMARY KEY NOT NULL,
	`adapter_kind` text NOT NULL,
	`lifecycle_state` text NOT NULL,
	`enabled` integer DEFAULT 0 NOT NULL,
	`precedence` integer NOT NULL,
	`credential_ref` text,
	`config_json` text DEFAULT '{}' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_mas_data_providers_precedence` ON `mas_data_providers` (`precedence`);--> statement-breakpoint
CREATE TABLE `mas_delivery_claims` (
	`run_id` text NOT NULL,
	`destination` text NOT NULL,
	`claimed_at` text NOT NULL,
	PRIMARY KEY(`run_id`, `destination`)
);
--> statement-breakpoint
CREATE TABLE `mas_discovery_alerts` (
	`id` text PRIMARY KEY NOT NULL,
	`run_id` text NOT NULL,
	`scope_key` text NOT NULL,
	`symbol` text NOT NULL,
	`thesis` text NOT NULL,
	`score` real NOT NULL,
	`day` text NOT NULL,
	`evidence` text NOT NULL,
	`fired_signals` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `mas_discovery_alerts_scope_symbol_thesis_day_uq` ON `mas_discovery_alerts` (`scope_key`,`symbol`,`thesis`,`day`);--> statement-breakpoint
CREATE TABLE `mas_discovery_setup_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`scope_key` text NOT NULL,
	`user_login` text,
	`run_json` text NOT NULL,
	`tenant_id` text,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tenant_id`,`user_login`) REFERENCES `users`(`tenant_id`,`user_login`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_mas_discovery_setup_runs_created_at` ON `mas_discovery_setup_runs` ("created_at" desc);--> statement-breakpoint
CREATE INDEX `idx_mas_discovery_setup_runs_tenant_id` ON `mas_discovery_setup_runs` (`tenant_id`);--> statement-breakpoint
CREATE INDEX `idx_mas_discovery_setup_runs_tenant_user_login` ON `mas_discovery_setup_runs` (`tenant_id`,`user_login`);--> statement-breakpoint
CREATE TABLE `mas_do_schema_marker` (
	`id` integer PRIMARY KEY NOT NULL,
	`version` integer NOT NULL,
	`updated_at_ms` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `mas_enrichment_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`job_id` text NOT NULL,
	`stage` text NOT NULL,
	`record_json` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_mas_enrichment_runs_job` ON `mas_enrichment_runs` (`job_id`,`stage`,"created_at" desc);--> statement-breakpoint
CREATE TABLE `mas_events` (
	`id` text PRIMARY KEY NOT NULL,
	`session_id` text NOT NULL,
	`type` text NOT NULL,
	`agent` text NOT NULL,
	`payload` text NOT NULL,
	`created_at` text NOT NULL,
	`previous_event_hash` text,
	`event_hash` text,
	`platform_id` text,
	`tenant_id` text,
	`principal_id` text,
	`correlation_id` text,
	`trace_id` text,
	FOREIGN KEY (`platform_id`) REFERENCES `platforms`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_mas_events_created` ON `mas_events` (`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `idx_mas_events_session_type` ON `mas_events` (`session_id`,`type`,"created_at" desc);--> statement-breakpoint
CREATE INDEX `idx_mas_events_tenant_created` ON `mas_events` (`tenant_id`,"created_at" desc);--> statement-breakpoint
CREATE INDEX `idx_mas_events_principal_created` ON `mas_events` (`principal_id`,"created_at" desc);--> statement-breakpoint
CREATE INDEX `idx_mas_events_type_created` ON `mas_events` (`type`,"created_at" desc);--> statement-breakpoint
CREATE INDEX `idx_mas_events_correlation` ON `mas_events` (`correlation_id`);--> statement-breakpoint
CREATE INDEX `idx_mas_events_platform_id` ON `mas_events` (`platform_id`);--> statement-breakpoint
CREATE INDEX `idx_mas_events_tenant_id` ON `mas_events` (`tenant_id`);--> statement-breakpoint
CREATE TABLE `mas_external_ads` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`network` text NOT NULL,
	`placement` text NOT NULL,
	`title` text NOT NULL,
	`tagline` text NOT NULL,
	`cta_text` text NOT NULL,
	`target_url` text NOT NULL,
	`banner_image_url` text,
	`cpm_rate` real DEFAULT 15,
	`cpc_rate` real DEFAULT 1.25,
	`impressions` integer DEFAULT 0,
	`clicks` integer DEFAULT 0,
	`earnings` real DEFAULT 0,
	`is_active` integer DEFAULT 1,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `mas_feed_datasets` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`source_id` text NOT NULL,
	`dataset` text NOT NULL,
	`job_id` text NOT NULL,
	`run_id` text NOT NULL,
	`status` text NOT NULL,
	`as_of` text NOT NULL,
	`rows_persisted` integer NOT NULL,
	`artifact_json` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `mas_feed_snapshots` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`user_login` text NOT NULL,
	`symbol` text NOT NULL,
	`as_of` text NOT NULL,
	`data_source` text NOT NULL,
	`snapshot_json` text NOT NULL,
	`load_params_json` text NOT NULL,
	`tenant_id` text,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tenant_id`,`user_login`) REFERENCES `users`(`tenant_id`,`user_login`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_mas_feed_snapshots_lookup` ON `mas_feed_snapshots` (`user_login`,`symbol`,"created_at" desc);--> statement-breakpoint
CREATE INDEX `idx_mas_feed_snapshots_tenant_id` ON `mas_feed_snapshots` (`tenant_id`);--> statement-breakpoint
CREATE INDEX `idx_mas_feed_snapshots_tenant_user_login` ON `mas_feed_snapshots` (`tenant_id`,`user_login`);--> statement-breakpoint
CREATE TABLE `mas_goals` (
	`id` text PRIMARY KEY NOT NULL,
	`user_login` text NOT NULL,
	`kind` text NOT NULL,
	`title` text NOT NULL,
	`status` text NOT NULL,
	`source` text NOT NULL,
	`payload_json` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`tenant_id` text,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tenant_id`,`user_login`) REFERENCES `users`(`tenant_id`,`user_login`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_mas_goals_user_status` ON `mas_goals` (`user_login`,`status`);--> statement-breakpoint
CREATE INDEX `idx_mas_goals_tenant_id` ON `mas_goals` (`tenant_id`);--> statement-breakpoint
CREATE INDEX `idx_mas_goals_tenant_user_login` ON `mas_goals` (`tenant_id`,`user_login`);--> statement-breakpoint
CREATE TABLE `mas_index_lists` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`index_id` text NOT NULL,
	`snapshot_date` text NOT NULL,
	`source` text NOT NULL,
	`source_label` text NOT NULL,
	`derived_from_holdings` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_mas_index_lists_lookup` ON `mas_index_lists` (`index_id`,"created_at" desc);--> statement-breakpoint
CREATE TABLE `mas_index_members` (
	`list_id` text NOT NULL,
	`position` integer NOT NULL,
	`symbol` text NOT NULL,
	`name` text,
	`sector` text,
	`exchange` text,
	PRIMARY KEY(`list_id`, `position`),
	FOREIGN KEY (`list_id`) REFERENCES `mas_index_lists`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_mas_index_members_symbol` ON `mas_index_members` (`symbol`);--> statement-breakpoint
CREATE TABLE `mas_iv_history` (
	`symbol` text NOT NULL,
	`date` text NOT NULL,
	`atm_iv` real NOT NULL,
	`spot` real NOT NULL,
	`expiry_date` text NOT NULL,
	`dte` integer NOT NULL,
	`collected_at` text NOT NULL,
	`broker` text DEFAULT 'etrade' NOT NULL,
	PRIMARY KEY(`symbol`, `date`)
);
--> statement-breakpoint
CREATE INDEX `idx_mas_iv_history_symbol_date` ON `mas_iv_history` (`symbol`,"date" desc);--> statement-breakpoint
CREATE TABLE `mas_job_outcomes` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text,
	`trigger` text,
	`status` text,
	`scanned` integer,
	`matched` integer,
	`coded_error` text,
	`report_url` text,
	`pdf_key` text,
	`xlsx_key` text,
	`csv_key` text,
	`delivery_json` text,
	`origin` text,
	`created_at` text
);
--> statement-breakpoint
CREATE INDEX `idx_mas_job_outcomes_created` ON `mas_job_outcomes` ("created_at" desc);--> statement-breakpoint
CREATE TABLE `mas_job_outcomes_meta` (
	`k` text PRIMARY KEY NOT NULL,
	`v` text
);
--> statement-breakpoint
CREATE TABLE `mas_ladder_states` (
	`ladder_id` text PRIMARY KEY NOT NULL,
	`symbol` text,
	`entry_mode` text,
	`spec_json` text,
	`plan_json` text,
	`placed_json` text,
	`committed_notional` real,
	`stopped_by` text,
	`created_at` text,
	`updated_at` text
);
--> statement-breakpoint
CREATE TABLE `mas_learnings` (
	`id` text PRIMARY KEY NOT NULL,
	`domain` text NOT NULL,
	`observation` text NOT NULL,
	`evidence_refs` text DEFAULT '[]' NOT NULL,
	`confidence` real DEFAULT 0.5 NOT NULL,
	`source` text DEFAULT 'reflection' NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`superseded_by` text,
	FOREIGN KEY (`superseded_by`) REFERENCES `mas_learnings`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_learnings_active` ON `mas_learnings` (`superseded_by`);--> statement-breakpoint
CREATE INDEX `idx_learnings_domain` ON `mas_learnings` (`domain`);--> statement-breakpoint
CREATE TABLE `mas_memory` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `mas_messages` (
	`id` text PRIMARY KEY NOT NULL,
	`session_id` text NOT NULL,
	`role` text NOT NULL,
	`content` text NOT NULL,
	`agent` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_mas_messages_created` ON `mas_messages` (`created_at`,`id`);--> statement-breakpoint
CREATE TABLE `mas_options_chain_cache` (
	`id` text PRIMARY KEY NOT NULL,
	`symbol` text NOT NULL,
	`expirations_json` text NOT NULL,
	`chains_json` text NOT NULL,
	`fetched_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	`contract_count` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `mas_outcome_tracking` (
	`id` text PRIMARY KEY NOT NULL,
	`user_login` text NOT NULL,
	`recommendation_ref` text NOT NULL,
	`seq` integer NOT NULL,
	`event_kind` text NOT NULL,
	`event_json` text NOT NULL,
	`created_at` text NOT NULL,
	`tenant_id` text,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tenant_id`,`user_login`) REFERENCES `users`(`tenant_id`,`user_login`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_mas_outcome_tracking_tenant_id` ON `mas_outcome_tracking` (`tenant_id`);--> statement-breakpoint
CREATE INDEX `idx_mas_outcome_tracking_tenant_user_login` ON `mas_outcome_tracking` (`tenant_id`,`user_login`);--> statement-breakpoint
CREATE TABLE `mas_outcomes` (
	`id` text PRIMARY KEY NOT NULL,
	`user_login` text NOT NULL,
	`goal_id` text,
	`scenario_id` text,
	`recommendation_ref` text,
	`screen_run_ref` text,
	`kind` text NOT NULL,
	`metrics_json` text NOT NULL,
	`created_at` text NOT NULL,
	`tenant_id` text,
	FOREIGN KEY (`goal_id`) REFERENCES `mas_goals`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`scenario_id`) REFERENCES `mas_scenarios`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tenant_id`,`user_login`) REFERENCES `users`(`tenant_id`,`user_login`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_mas_outcomes_user_scenario` ON `mas_outcomes` (`user_login`,`scenario_id`);--> statement-breakpoint
CREATE INDEX `idx_mas_outcomes_goal_id` ON `mas_outcomes` (`goal_id`);--> statement-breakpoint
CREATE INDEX `idx_mas_outcomes_scenario_id` ON `mas_outcomes` (`scenario_id`);--> statement-breakpoint
CREATE INDEX `idx_mas_outcomes_tenant_id` ON `mas_outcomes` (`tenant_id`);--> statement-breakpoint
CREATE INDEX `idx_mas_outcomes_tenant_user_login` ON `mas_outcomes` (`tenant_id`,`user_login`);--> statement-breakpoint
CREATE TABLE `mas_promotions` (
	`id` text PRIMARY KEY NOT NULL,
	`candidate_id` text NOT NULL,
	`stage` text DEFAULT 'shadow' NOT NULL,
	`stage_started_at` text NOT NULL,
	`baseline_json` text DEFAULT '{}' NOT NULL,
	`applied_json` text DEFAULT '{}' NOT NULL,
	`last_check_json` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_promotions_candidate` ON `mas_promotions` (`candidate_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `mas_referrals` (
	`id` text PRIMARY KEY NOT NULL,
	`session_id` text NOT NULL,
	`title` text NOT NULL,
	`url` text NOT NULL,
	`category` text NOT NULL,
	`reward_text` text NOT NULL,
	`clicks` integer DEFAULT 0,
	`signups` integer DEFAULT 0,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `mas_reports` (
	`id` text PRIMARY KEY NOT NULL,
	`run_id` text NOT NULL,
	`title` text NOT NULL,
	`source` text NOT NULL,
	`summary` text NOT NULL,
	`body` text NOT NULL,
	`created_at` text NOT NULL,
	`generation_id` text,
	`user_login` text,
	`body_r2_key` text,
	`fanout_outcome` text
);
--> statement-breakpoint
CREATE INDEX `idx_mas_reports_created` ON `mas_reports` ("created_at" desc);--> statement-breakpoint
CREATE INDEX `idx_mas_reports_user` ON `mas_reports` (`user_login`);--> statement-breakpoint
CREATE UNIQUE INDEX `idx_mas_reports_generation` ON `mas_reports` (`user_login`,`generation_id`);--> statement-breakpoint
CREATE TABLE `mas_run_aliases` (
	`alias` text PRIMARY KEY NOT NULL,
	`run_id` text NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_mas_run_aliases_run_id` ON `mas_run_aliases` (`run_id`);--> statement-breakpoint
CREATE TABLE `mas_runs` (
	`run_id` text PRIMARY KEY NOT NULL,
	`family` text,
	`job_kind` text,
	`trigger` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `mas_scenarios` (
	`id` text PRIMARY KEY NOT NULL,
	`user_login` text NOT NULL,
	`goal_id` text NOT NULL,
	`portfolio_ref_kind` text NOT NULL,
	`portfolio_ref` text,
	`shocks_json` text NOT NULL,
	`constraints_json` text NOT NULL,
	`status` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`tenant_id` text,
	FOREIGN KEY (`goal_id`) REFERENCES `mas_goals`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tenant_id`,`user_login`) REFERENCES `users`(`tenant_id`,`user_login`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_mas_scenarios_user_goal` ON `mas_scenarios` (`user_login`,`goal_id`);--> statement-breakpoint
CREATE INDEX `idx_mas_scenarios_goal_id` ON `mas_scenarios` (`goal_id`);--> statement-breakpoint
CREATE INDEX `idx_mas_scenarios_tenant_id` ON `mas_scenarios` (`tenant_id`);--> statement-breakpoint
CREATE INDEX `idx_mas_scenarios_tenant_user_login` ON `mas_scenarios` (`tenant_id`,`user_login`);--> statement-breakpoint
CREATE TABLE `mas_schema_migrations` (
	`store` text NOT NULL,
	`version` integer NOT NULL,
	`name` text NOT NULL,
	`applied_at_ms` integer NOT NULL,
	PRIMARY KEY(`store`, `version`)
);
--> statement-breakpoint
CREATE TABLE `mas_screener_presets` (
	`id` text PRIMARY KEY NOT NULL,
	`user_login` text NOT NULL,
	`name` text NOT NULL,
	`asset_class` text NOT NULL,
	`criteria_json` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`tenant_id` text,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tenant_id`,`user_login`) REFERENCES `users`(`tenant_id`,`user_login`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_mas_screener_presets_tenant_id` ON `mas_screener_presets` (`tenant_id`);--> statement-breakpoint
CREATE INDEX `idx_mas_screener_presets_tenant_user_login` ON `mas_screener_presets` (`tenant_id`,`user_login`);--> statement-breakpoint
CREATE TABLE `mas_screening_activity` (
	`id` text PRIMARY KEY NOT NULL,
	`user_login` text NOT NULL,
	`kind` text NOT NULL,
	`summary` text NOT NULL,
	`detail_json` text,
	`ref_id` text,
	`actor` text,
	`created_at` text NOT NULL,
	`tenant_id` text,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tenant_id`,`user_login`) REFERENCES `users`(`tenant_id`,`user_login`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_screening_activity_user` ON `mas_screening_activity` (`user_login`,"created_at" desc);--> statement-breakpoint
CREATE INDEX `idx_mas_screening_activity_tenant_id` ON `mas_screening_activity` (`tenant_id`);--> statement-breakpoint
CREATE INDEX `idx_mas_screening_activity_tenant_user_login` ON `mas_screening_activity` (`tenant_id`,`user_login`);--> statement-breakpoint
CREATE TABLE `mas_settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `mas_stage_claims` (
	`key` text PRIMARY KEY NOT NULL,
	`claimed_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `mas_strategy_bank_active` (
	`id` text PRIMARY KEY NOT NULL,
	`user_login` text NOT NULL,
	`version` integer NOT NULL,
	`strategies_json` text NOT NULL,
	`challenger_id` text,
	`created_at` text NOT NULL,
	`tenant_id` text,
	FOREIGN KEY (`challenger_id`) REFERENCES `mas_challengers`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tenant_id`,`user_login`) REFERENCES `users`(`tenant_id`,`user_login`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_mas_strategy_bank_active_challenger_id` ON `mas_strategy_bank_active` (`challenger_id`);--> statement-breakpoint
CREATE INDEX `idx_mas_strategy_bank_active_tenant_id` ON `mas_strategy_bank_active` (`tenant_id`);--> statement-breakpoint
CREATE INDEX `idx_mas_strategy_bank_active_tenant_user_login` ON `mas_strategy_bank_active` (`tenant_id`,`user_login`);--> statement-breakpoint
CREATE TABLE `mas_strategy_bank_proposals` (
	`id` text PRIMARY KEY NOT NULL,
	`user_login` text NOT NULL,
	`regime` text NOT NULL,
	`proposal_json` text NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`tenant_id` text,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tenant_id`,`user_login`) REFERENCES `users`(`tenant_id`,`user_login`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_mas_strategy_bank_proposals_tenant_id` ON `mas_strategy_bank_proposals` (`tenant_id`);--> statement-breakpoint
CREATE INDEX `idx_mas_strategy_bank_proposals_tenant_user_login` ON `mas_strategy_bank_proposals` (`tenant_id`,`user_login`);--> statement-breakpoint
CREATE TABLE `mas_strategy_gates` (
	`strategy` text PRIMARY KEY NOT NULL,
	`gated_off` integer DEFAULT 0 NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `mas_strategy_profiles` (
	`id` text PRIMARY KEY NOT NULL,
	`user_login` text NOT NULL,
	`name` text NOT NULL,
	`version` integer NOT NULL,
	`spec_json` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`tenant_id` text,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tenant_id`,`user_login`) REFERENCES `users`(`tenant_id`,`user_login`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_mas_strategy_profiles_user_name` ON `mas_strategy_profiles` (`user_login`,`name`);--> statement-breakpoint
CREATE INDEX `idx_mas_strategy_profiles_tenant_id` ON `mas_strategy_profiles` (`tenant_id`);--> statement-breakpoint
CREATE INDEX `idx_mas_strategy_profiles_tenant_user_login` ON `mas_strategy_profiles` (`tenant_id`,`user_login`);--> statement-breakpoint
CREATE TABLE `mas_strategy_reviews` (
	`id` text PRIMARY KEY NOT NULL,
	`symbol` text NOT NULL,
	`candidate_id` text NOT NULL,
	`label` text NOT NULL,
	`rank` integer NOT NULL,
	`rationale` text NOT NULL,
	`quant_status` text DEFAULT 'unverified' NOT NULL,
	`decision` text DEFAULT 'pending' NOT NULL,
	`decided_at` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_strategy_reviews_decision` ON `mas_strategy_reviews` (`decision`);--> statement-breakpoint
CREATE INDEX `idx_strategy_reviews_symbol` ON `mas_strategy_reviews` (`symbol`);--> statement-breakpoint
CREATE TABLE `mas_strategy_weight_caps` (
	`strategy` text PRIMARY KEY NOT NULL,
	`cap` real NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `mas_strategy_weight_versions` (
	`id` text PRIMARY KEY NOT NULL,
	`version` integer NOT NULL,
	`strategy` text NOT NULL,
	`regime` text NOT NULL,
	`before_weight` real,
	`after_weight` real NOT NULL,
	`signal` real,
	`evaluated` integer DEFAULT 0 NOT NULL,
	`win_rate_after_cost` real,
	`avg_r_after_cost` real,
	`actor` text NOT NULL,
	`rationale` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `mas_strategy_weights_v2` (
	`strategy` text NOT NULL,
	`regime` text NOT NULL,
	`weight` real NOT NULL,
	`version` integer NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`strategy`, `regime`)
);
--> statement-breakpoint
CREATE TABLE `mas_trades` (
	`id` text PRIMARY KEY NOT NULL,
	`session_id` text NOT NULL,
	`symbol` text NOT NULL,
	`action` text NOT NULL,
	`order_type` text NOT NULL,
	`quantity` real NOT NULL,
	`price` real NOT NULL,
	`total_value` real NOT NULL,
	`status` text NOT NULL,
	`order_ref` text,
	`proposer_did` text NOT NULL,
	`authorizer_did` text,
	`proof_signature` text NOT NULL,
	`preview_notes` text,
	`expiration_schedule_id` text,
	`broker` text,
	`price_source` text,
	`mode` text,
	`stop_price` real,
	`time_in_force` text,
	`account_id` text,
	`account_type` text,
	`binding_scope` text,
	`binding_source` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `mas_trades_created_at_idx` ON `mas_trades` ("created_at" desc);--> statement-breakpoint
CREATE INDEX `mas_trades_status_idx` ON `mas_trades` (`status`,"created_at" desc);--> statement-breakpoint
CREATE TABLE `mas_transactions` (
	`id` text PRIMARY KEY NOT NULL,
	`session_id` text NOT NULL,
	`action` text NOT NULL,
	`amount` real NOT NULL,
	`currency` text NOT NULL,
	`customer` text NOT NULL,
	`gateway` text NOT NULL,
	`gateway_ref` text,
	`status` text NOT NULL,
	`checkout_url` text,
	`proposer_did` text NOT NULL,
	`authorizer_did` text,
	`proof_signature` text,
	`note` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`tenant_id` text,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_mas_transactions_tenant_id` ON `mas_transactions` (`tenant_id`);--> statement-breakpoint
CREATE TABLE `mas_watchlists` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`user_login` text NOT NULL,
	`symbols_json` text NOT NULL,
	`items_json` text,
	`source` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`tenant_id` text,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tenant_id`,`user_login`) REFERENCES `users`(`tenant_id`,`user_login`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_mas_watchlists_tenant_id` ON `mas_watchlists` (`tenant_id`);--> statement-breakpoint
CREATE INDEX `idx_mas_watchlists_tenant_user_login` ON `mas_watchlists` (`tenant_id`,`user_login`);--> statement-breakpoint
CREATE TABLE `mas_opportunity_scans` (
	`id` text PRIMARY KEY NOT NULL,
	`generated_at` text NOT NULL,
	`mode` text NOT NULL,
	`model_version` text NOT NULL,
	`user_login` text,
	`schedule_id` text,
	`async_job_id` text,
	`workflow_id` text,
	`summary_json` text NOT NULL,
	`result_json` text NOT NULL,
	`tenant_id` text,
	FOREIGN KEY (`schedule_id`) REFERENCES `unified_schedules`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`async_job_id`) REFERENCES `agent_async_jobs`(`job_id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tenant_id`,`user_login`) REFERENCES `users`(`tenant_id`,`user_login`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_mas_opportunity_scans_generated_at` ON `mas_opportunity_scans` ("generated_at" desc);--> statement-breakpoint
CREATE INDEX `idx_mas_opportunity_scans_schedule_id` ON `mas_opportunity_scans` (`schedule_id`);--> statement-breakpoint
CREATE INDEX `idx_mas_opportunity_scans_async_job_id` ON `mas_opportunity_scans` (`async_job_id`);--> statement-breakpoint
CREATE INDEX `idx_mas_opportunity_scans_tenant_id` ON `mas_opportunity_scans` (`tenant_id`);--> statement-breakpoint
CREATE INDEX `idx_mas_opportunity_scans_tenant_user_login` ON `mas_opportunity_scans` (`tenant_id`,`user_login`);--> statement-breakpoint
CREATE TABLE `otel_config_overrides` (
	`config_key` text NOT NULL,
	`value_json` text,
	`version` integer NOT NULL,
	`updated_by` text NOT NULL,
	`updated_at_ms` integer NOT NULL,
	`reason` text NOT NULL,
	PRIMARY KEY(`config_key`, `version`)
);
--> statement-breakpoint
CREATE TABLE `paused_schedules` (
	`id` text PRIMARY KEY NOT NULL,
	`callback` text NOT NULL,
	`payload_json` text,
	`sched_type` text NOT NULL,
	`cron` text,
	`interval_seconds` integer,
	`time` integer,
	`delay_seconds` integer,
	`paused_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `pending_schedule_approvals` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`requested_by` text NOT NULL,
	`agent_id` text NOT NULL,
	`requested_at` text NOT NULL,
	`definition_json` text NOT NULL,
	`approval_reasons_json` text NOT NULL,
	`status` text NOT NULL,
	`decided_by` text,
	`decided_at` text,
	`tenant_id` text,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tenant_id`,`requested_by`) REFERENCES `users`(`tenant_id`,`user_login`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tenant_id`,`decided_by`) REFERENCES `users`(`tenant_id`,`user_login`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_pending_schedule_approvals_tenant_id` ON `pending_schedule_approvals` (`tenant_id`);--> statement-breakpoint
CREATE INDEX `idx_pending_schedule_approvals_tenant_requested_by` ON `pending_schedule_approvals` (`tenant_id`,`requested_by`);--> statement-breakpoint
CREATE INDEX `idx_pending_schedule_approvals_tenant_decided_by` ON `pending_schedule_approvals` (`tenant_id`,`decided_by`);--> statement-breakpoint
CREATE TABLE `platforms` (
	`id` text PRIMARY KEY NOT NULL,
	`display_name` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `product_versions` (
	`id` text PRIMARY KEY NOT NULL,
	`product_id` text NOT NULL,
	`family` text NOT NULL,
	`segment` text NOT NULL,
	`version` text,
	`runs` integer,
	`price_usd` real,
	`effective_from` text,
	`effective_to` text,
	`approval_status` text,
	`active` integer,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `quote_source_setting` (
	`id` integer PRIMARY KEY NOT NULL,
	`source` text NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `research_evaluations` (
	`id` text PRIMARY KEY NOT NULL,
	`run_id` text NOT NULL,
	`evaluated_at` text NOT NULL,
	`evaluation_json` text NOT NULL,
	FOREIGN KEY (`run_id`) REFERENCES `research_runs`(`run_id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_research_evaluations_run_id` ON `research_evaluations` (`run_id`);--> statement-breakpoint
CREATE TABLE `research_runs` (
	`run_id` text PRIMARY KEY NOT NULL,
	`trigger` text NOT NULL,
	`user_login` text NOT NULL,
	`created_at` text NOT NULL,
	`rules_version` text NOT NULL,
	`status` text NOT NULL,
	`ideas_count` integer NOT NULL,
	`report_json` text NOT NULL,
	`tenant_id` text,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tenant_id`,`user_login`) REFERENCES `users`(`tenant_id`,`user_login`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_research_runs_tenant_id` ON `research_runs` (`tenant_id`);--> statement-breakpoint
CREATE INDEX `idx_research_runs_tenant_user_login` ON `research_runs` (`tenant_id`,`user_login`);--> statement-breakpoint
CREATE TABLE `research_settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `research_task_store` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `resource_alert_state` (
	`budget` text NOT NULL,
	`day` text NOT NULL,
	`alerted_at` integer NOT NULL,
	`delivered` integer NOT NULL,
	`note` text,
	PRIMARY KEY(`budget`, `day`)
);
--> statement-breakpoint
CREATE TABLE `resource_comparison_reports` (
	`day` text PRIMARY KEY NOT NULL,
	`generated_at` integer NOT NULL,
	`report_json` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `resource_daily_rollups` (
	`day` text NOT NULL,
	`ns` text NOT NULL,
	`op` text NOT NULL,
	`caller` text NOT NULL,
	`trigger` text NOT NULL,
	`ops` integer NOT NULL,
	`rows_read` integer NOT NULL,
	`rows_written` integer NOT NULL,
	PRIMARY KEY(`day`, `ns`, `op`, `caller`, `trigger`)
);
--> statement-breakpoint
CREATE TABLE `resource_sql_ops` (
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
);
--> statement-breakpoint
CREATE TABLE `screen_run_locks` (
	`user_login` text NOT NULL,
	`universe` text NOT NULL,
	`token` text NOT NULL,
	`started_at` integer NOT NULL,
	PRIMARY KEY(`user_login`, `universe`)
);
--> statement-breakpoint
CREATE TABLE `stock_copilot_activity` (
	`id` text PRIMARY KEY NOT NULL,
	`user_login` text NOT NULL,
	`cycle_at` text NOT NULL,
	`outcome` text NOT NULL,
	`entries_json` text NOT NULL,
	`exits_json` text NOT NULL,
	`detail` text,
	`session` text,
	`tenant_id` text,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tenant_id`,`user_login`) REFERENCES `users`(`tenant_id`,`user_login`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_stock_copilot_activity_tenant_id` ON `stock_copilot_activity` (`tenant_id`);--> statement-breakpoint
CREATE INDEX `idx_stock_copilot_activity_tenant_user_login` ON `stock_copilot_activity` (`tenant_id`,`user_login`);--> statement-breakpoint
CREATE TABLE `stock_copilot_control` (
	`user_login` text PRIMARY KEY NOT NULL,
	`paused` integer NOT NULL,
	`updated_at` text NOT NULL,
	`updated_by` text NOT NULL,
	`tenant_id` text,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tenant_id`,`user_login`) REFERENCES `users`(`tenant_id`,`user_login`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tenant_id`,`updated_by`) REFERENCES `users`(`tenant_id`,`user_login`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_stock_copilot_control_tenant_id` ON `stock_copilot_control` (`tenant_id`);--> statement-breakpoint
CREATE INDEX `idx_stock_copilot_control_tenant_user_login` ON `stock_copilot_control` (`tenant_id`,`user_login`);--> statement-breakpoint
CREATE INDEX `idx_stock_copilot_control_tenant_updated_by` ON `stock_copilot_control` (`tenant_id`,`updated_by`);--> statement-breakpoint
CREATE TABLE `stock_copilot_learnings` (
	`id` text PRIMARY KEY NOT NULL,
	`user_login` text NOT NULL,
	`cycle_id` text,
	`timestamp` text NOT NULL,
	`category` text NOT NULL,
	`insight` text NOT NULL,
	`source_verdict` text,
	`suggested_action` text,
	`tenant_id` text,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tenant_id`,`user_login`) REFERENCES `users`(`tenant_id`,`user_login`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_stock_copilot_learnings_tenant_id` ON `stock_copilot_learnings` (`tenant_id`);--> statement-breakpoint
CREATE INDEX `idx_stock_copilot_learnings_tenant_user_login` ON `stock_copilot_learnings` (`tenant_id`,`user_login`);--> statement-breakpoint
CREATE TABLE `stock_copilot_positions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_login` text NOT NULL,
	`symbol` text NOT NULL,
	`strategy` text NOT NULL,
	`quantity` real NOT NULL,
	`entry_price` real NOT NULL,
	`stop_price` real NOT NULL,
	`target_price` real NOT NULL,
	`broker_order_ref` text NOT NULL,
	`status` text NOT NULL,
	`opened_at` text NOT NULL,
	`closed_at` text,
	`exit_broker_order_ref` text,
	`exit_price` real,
	`exit_reason` text,
	`entry_session` text,
	`entry_order_type` text,
	`tenant_id` text,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tenant_id`,`user_login`) REFERENCES `users`(`tenant_id`,`user_login`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_stock_copilot_positions_tenant_id` ON `stock_copilot_positions` (`tenant_id`);--> statement-breakpoint
CREATE INDEX `idx_stock_copilot_positions_tenant_user_login` ON `stock_copilot_positions` (`tenant_id`,`user_login`);--> statement-breakpoint
CREATE TABLE `strategies` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`name` text NOT NULL,
	`status` text NOT NULL,
	`definition_json` text NOT NULL,
	`gates_json` text NOT NULL,
	`owner` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `strategies_kind_status_idx` ON `strategies` (`kind`,`status`,"created_at" asc,"id" asc);--> statement-breakpoint
CREATE TABLE `strategy_usage` (
	`strategy_id` text NOT NULL,
	`strategy_version` integer NOT NULL,
	`run_ref` text NOT NULL,
	`tenant_id` text,
	`used_at` text NOT NULL,
	PRIMARY KEY(`strategy_id`, `strategy_version`, `run_ref`)
);
--> statement-breakpoint
CREATE INDEX `strategy_usage_run_ref_idx` ON `strategy_usage` (`run_ref`,`strategy_id`);--> statement-breakpoint
CREATE INDEX `strategy_usage_strategy_used_idx` ON `strategy_usage` (`strategy_id`,"used_at" asc);--> statement-breakpoint
CREATE TABLE `strategy_versions` (
	`strategy_id` text NOT NULL,
	`version` integer NOT NULL,
	`definition_json` text NOT NULL,
	`gates_json` text NOT NULL,
	`status` text NOT NULL,
	`change_reason` text,
	`created_by` text,
	`created_at` text NOT NULL,
	PRIMARY KEY(`strategy_id`, `version`)
);
--> statement-breakpoint
CREATE TABLE `tenants` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`display_name` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `unified_schedules` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`state` text NOT NULL,
	`callback` text,
	`operation` text,
	`definition_json` text NOT NULL,
	`owner_login` text,
	`provenance_json` text,
	`alarm_id` text,
	`paused_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`tenant_id` text,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tenant_id`,`owner_login`) REFERENCES `users`(`tenant_id`,`user_login`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `unified_schedules_kind_idx` ON `unified_schedules` (`kind`,"created_at" asc,"id" asc);--> statement-breakpoint
CREATE INDEX `unified_schedules_state_idx` ON `unified_schedules` (`state`,"created_at" asc,"id" asc);--> statement-breakpoint
CREATE INDEX `unified_schedules_created_idx` ON `unified_schedules` ("created_at" asc,"id" asc);--> statement-breakpoint
CREATE INDEX `idx_unified_schedules_tenant_id` ON `unified_schedules` (`tenant_id`);--> statement-breakpoint
CREATE INDEX `idx_unified_schedules_tenant_owner_login` ON `unified_schedules` (`tenant_id`,`owner_login`);--> statement-breakpoint
CREATE TABLE `usage_events` (
	`id` text PRIMARY KEY NOT NULL,
	`user_login` text NOT NULL,
	`run_id` text NOT NULL,
	`category` text NOT NULL,
	`created_at` text NOT NULL,
	`detail_json` text,
	`tenant_id` text
);
--> statement-breakpoint
CREATE INDEX `idx_usage_events_user` ON `usage_events` (`user_login`,"created_at" desc);--> statement-breakpoint
CREATE INDEX `idx_usage_events_tenant` ON `usage_events` (`tenant_id`,"created_at" desc);--> statement-breakpoint
CREATE TABLE `user_request_quota_charges` (
	`tenant_id` text NOT NULL,
	`user_login` text NOT NULL,
	`window_kind` text NOT NULL,
	`window_key` text NOT NULL,
	`kind` text NOT NULL,
	`run_id` text NOT NULL,
	`charged_at` integer NOT NULL,
	PRIMARY KEY(`tenant_id`, `user_login`, `window_kind`, `window_key`, `run_id`),
	FOREIGN KEY (`tenant_id`,`user_login`) REFERENCES `users`(`tenant_id`,`user_login`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `user_request_quota_overrides` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`user_login` text NOT NULL,
	`window_kind` text NOT NULL,
	`window_key` text NOT NULL,
	`extra_runs` integer NOT NULL,
	`granted_by` text NOT NULL,
	`reason` text NOT NULL,
	`created_ms` integer NOT NULL,
	`expires_ms` integer,
	FOREIGN KEY (`tenant_id`,`user_login`) REFERENCES `users`(`tenant_id`,`user_login`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tenant_id`,`granted_by`) REFERENCES `users`(`tenant_id`,`user_login`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `user_request_quota_overrides_scope_idx` ON `user_request_quota_overrides` (`tenant_id`,`user_login`,`window_kind`,`window_key`);--> statement-breakpoint
CREATE INDEX `idx_user_request_quota_overrides_granted_by` ON `user_request_quota_overrides` (`tenant_id`,`granted_by`);--> statement-breakpoint
CREATE TABLE `users` (
	`tenant_id` text NOT NULL,
	`user_login` text NOT NULL,
	`internal_user_id` text NOT NULL,
	`display_name` text,
	`email` text,
	`created_at` text NOT NULL,
	PRIMARY KEY(`tenant_id`, `user_login`)
);
--> statement-breakpoint
CREATE TABLE `webhook_replay_nonces` (
	`nonce` text PRIMARY KEY NOT NULL,
	`source` text NOT NULL,
	`created_at` text NOT NULL,
	`expires_at` text NOT NULL
);
--> statement-breakpoint
-- squashed: 0001_seeds
-- Issue #7654: migration is DDL-only. Seed rows moved to the one
-- seeding mechanism (SupraReg owns, SupraFlo executes, smart seeding,
-- verified counts): src/supra/suprareg/core/seedRows.ts +
-- src/supra/supraflo/core/seeding/seedingJob.ts. No INSERT/UPDATE/
-- DELETE in migrations (pin: tests/seeding_one_place_7654.test.ts).
SELECT 1;
--> statement-breakpoint
-- squashed: 0002_restore_stock_market_screen
-- Issue #7654: migration is DDL-only. Seed rows moved to the one
-- seeding mechanism (SupraReg owns, SupraFlo executes, smart seeding,
-- verified counts): src/supra/suprareg/core/seedRows.ts +
-- src/supra/supraflo/core/seeding/seedingJob.ts. No INSERT/UPDATE/
-- DELETE in migrations (pin: tests/seeding_one_place_7654.test.ts).
SELECT 1;
--> statement-breakpoint
-- squashed: 0003_schedule_tick_history
CREATE TABLE `schedule_tick_history` (
	`id` text PRIMARY KEY NOT NULL,
	`recorded_at` text NOT NULL,
	`goals_evaluated` integer NOT NULL,
	`jobs_created` integer NOT NULL,
	`jobs_skipped` integer NOT NULL,
	`errors_json` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_schedule_tick_history_recorded_at` ON `schedule_tick_history` ("recorded_at" desc);
--> statement-breakpoint
-- squashed: 0004_spine_default_parents
-- Issue #7654: migration is DDL-only. Seed rows moved to the one
-- seeding mechanism (SupraReg owns, SupraFlo executes, smart seeding,
-- verified counts): src/supra/suprareg/core/seedRows.ts +
-- src/supra/supraflo/core/seeding/seedingJob.ts. No INSERT/UPDATE/
-- DELETE in migrations (pin: tests/seeding_one_place_7654.test.ts).
SELECT 1;
--> statement-breakpoint
-- squashed: 0005_useful_princess_powerful
CREATE TABLE `agent_schedule_loop_settings` (
	`login` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
-- squashed: 0006_key_atomization_6117
-- #7827 item 2: structure-only. Legacy tables are retained;
-- the seeding job copies + count-verifies + drops them
-- (src/data/legacySeedTransforms.ts). No DML in migrations.
ALTER TABLE `job_pipeline_artifacts` RENAME TO `job_pipeline_artifacts_6117_legacy`;
--> statement-breakpoint
CREATE TABLE `job_pipeline_artifacts` (
	`run_id` text NOT NULL,
	`artifact_key` text NOT NULL,
	`value_json` text NOT NULL,
	PRIMARY KEY(`run_id`, `artifact_key`)
);
--> statement-breakpoint
ALTER TABLE `job_delivery_datasets` RENAME TO `job_delivery_datasets_6117_legacy`;
--> statement-breakpoint
CREATE TABLE `job_delivery_datasets` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`job_id` text NOT NULL,
	`generate_job_id` text NOT NULL,
	`source_id` text NOT NULL,
	`dataset` text NOT NULL,
	`run_id` text NOT NULL,
	`status` text NOT NULL,
	`as_of` text NOT NULL,
	`rows_persisted` integer NOT NULL,
	`input_artifact_id` text NOT NULL,
	`artifact_json` text NOT NULL,
	FOREIGN KEY (`job_id`) REFERENCES `job_pipeline_definitions`(`job_id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`generate_job_id`) REFERENCES `job_pipeline_definitions`(`job_id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`source_id`) REFERENCES `agent_data_providers`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`input_artifact_id`) REFERENCES `job_generated_datasets`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
DROP INDEX IF EXISTS `idx_job_delivery_datasets_job`;
--> statement-breakpoint
CREATE INDEX `idx_job_delivery_datasets_job` ON `job_delivery_datasets` (`job_id`,"created_at" desc,"id" desc);
--> statement-breakpoint
DROP INDEX IF EXISTS `idx_job_delivery_datasets_job_id`;
--> statement-breakpoint
CREATE INDEX `idx_job_delivery_datasets_job_id` ON `job_delivery_datasets` (`job_id`);
--> statement-breakpoint
DROP INDEX IF EXISTS `idx_job_delivery_datasets_generate_job_id`;
--> statement-breakpoint
CREATE INDEX `idx_job_delivery_datasets_generate_job_id` ON `job_delivery_datasets` (`generate_job_id`);
--> statement-breakpoint
DROP INDEX IF EXISTS `idx_job_delivery_datasets_source_id`;
--> statement-breakpoint
CREATE INDEX `idx_job_delivery_datasets_source_id` ON `job_delivery_datasets` (`source_id`);
--> statement-breakpoint
DROP INDEX IF EXISTS `idx_job_delivery_datasets_input_artifact_id`;
--> statement-breakpoint
CREATE INDEX `idx_job_delivery_datasets_input_artifact_id` ON `job_delivery_datasets` (`input_artifact_id`);
--> statement-breakpoint
ALTER TABLE `job_pipeline_definition_versions` RENAME TO `job_pipeline_definition_versions_6117_legacy`;
--> statement-breakpoint
CREATE TABLE `job_pipeline_definition_versions` (
	`job_id` text NOT NULL,
	`version` integer NOT NULL,
	`definition_json` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`job_id`, `version`),
	FOREIGN KEY (`job_id`) REFERENCES `job_pipeline_definitions`(`job_id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
ALTER TABLE `agent_price_catalogue` RENAME TO `agent_price_catalogue_6117_legacy`;
--> statement-breakpoint
CREATE TABLE `agent_price_catalogue` (
	`family` text NOT NULL,
	`price_usd` real NOT NULL,
	`updated_at_ms` integer NOT NULL,
	`approval_status` text DEFAULT 'proposed' NOT NULL,
	`approved_by` text,
	`approved_at_ms` integer,
	`product_id` text NOT NULL,
	`segment` text DEFAULT 'default' NOT NULL,
	`version` integer NOT NULL,
	`effective_from_ms` integer NOT NULL,
	`effective_to_ms` integer,
	PRIMARY KEY(`product_id`, `segment`, `version`)
);
--> statement-breakpoint
ALTER TABLE `mas_delivery_claims` RENAME TO `mas_delivery_claims_6117_legacy`;
--> statement-breakpoint
CREATE TABLE `mas_delivery_claims` (
	`run_id` text NOT NULL,
	`destination` text NOT NULL,
	`claimed_at` text NOT NULL,
	PRIMARY KEY(`run_id`, `destination`)
);
--> statement-breakpoint
ALTER TABLE `job_pipeline_instances` RENAME TO `job_pipeline_instances_6117_legacy`;
--> statement-breakpoint
CREATE TABLE `job_pipeline_instances` (
	`job_id` text NOT NULL,
	`run_key` text DEFAULT '' NOT NULL,
	`state` text NOT NULL,
	`desired_state` text NOT NULL,
	`current_run_id` text,
	`run_started_at` text,
	`run_trigger` text,
	`run_kind` text,
	`run_origin_id` text,
	`run_schedule_id` text,
	`run_async_job_id` text,
	`run_workflow_instance_id` text,
	`run_definition_version` integer,
	`run_provenance_json` text,
	`checkpoint_json` text,
	`stage_checkpoint_json` text,
	`stage_desired_json` text,
	`last_error` text,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`job_id`, `run_key`),
	FOREIGN KEY (`run_schedule_id`) REFERENCES `unified_schedules`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`run_async_job_id`) REFERENCES `agent_async_jobs`(`job_id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`job_id`,`run_definition_version`) REFERENCES `job_pipeline_definition_versions`(`job_id`,`version`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
DROP INDEX IF EXISTS `idx_job_pipeline_instances_run_async_job_id`;
--> statement-breakpoint
CREATE INDEX `idx_job_pipeline_instances_run_async_job_id` ON `job_pipeline_instances` (`run_async_job_id`);
--> statement-breakpoint
DROP INDEX IF EXISTS `idx_job_pipeline_instances_run_schedule_id`;
--> statement-breakpoint
CREATE INDEX `idx_job_pipeline_instances_run_schedule_id` ON `job_pipeline_instances` (`run_schedule_id`);
--> statement-breakpoint
ALTER TABLE `job_stage_events` RENAME TO `job_stage_events_6117_legacy`;
--> statement-breakpoint
CREATE TABLE `job_stage_events` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`event_key` text NOT NULL,
	`claim_key` text NOT NULL,
	`run_id` text NOT NULL,
	`job_id` text NOT NULL,
	`stage_id` text NOT NULL,
	`unit_id` text,
	`action` text NOT NULL,
	`at` text NOT NULL,
	`started_at` text,
	`ended_at` text,
	`detail` text,
	`stage_status` text,
	`duration_ms` integer,
	`unit_count` integer,
	`failed_unit_count` integer,
	`result_ref` text,
	`definition_version` integer,
	`tenant_id` text,
	FOREIGN KEY (`job_id`) REFERENCES `job_pipeline_definitions`(`job_id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`job_id`,`definition_version`) REFERENCES `job_pipeline_definition_versions`(`job_id`,`version`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
DROP INDEX IF EXISTS `job_stage_events_event_key_unique`;
--> statement-breakpoint
CREATE UNIQUE INDEX `job_stage_events_event_key_unique` ON `job_stage_events` (`event_key`);
--> statement-breakpoint
DROP INDEX IF EXISTS `job_stage_events_run_stage_idx`;
--> statement-breakpoint
CREATE UNIQUE INDEX `job_stage_events_run_stage_idx` ON `job_stage_events` (`run_id`,`stage_id`);
--> statement-breakpoint
DROP INDEX IF EXISTS `job_stage_events_job_id_fk_idx`;
--> statement-breakpoint
CREATE INDEX `job_stage_events_job_id_fk_idx` ON `job_stage_events` (`job_id`);
--> statement-breakpoint
DROP INDEX IF EXISTS `idx_job_stage_events_run`;
--> statement-breakpoint
CREATE INDEX `idx_job_stage_events_run` ON `job_stage_events` (`run_id`);
--> statement-breakpoint
DROP INDEX IF EXISTS `idx_job_stage_events_tenant_id`;
--> statement-breakpoint
CREATE INDEX `idx_job_stage_events_tenant_id` ON `job_stage_events` (`tenant_id`);
--> statement-breakpoint
-- squashed: 0007_job_definition_seeds
-- Issue #7654: migration is DDL-only. Seed rows moved to the one
-- seeding mechanism (SupraReg owns, SupraFlo executes, smart seeding,
-- verified counts): src/supra/suprareg/core/seedRows.ts +
-- src/supra/supraflo/core/seeding/seedingJob.ts. No INSERT/UPDATE/
-- DELETE in migrations (pin: tests/seeding_one_place_7654.test.ts).
SELECT 1;
--> statement-breakpoint
-- squashed: 0008_async_jobs_d1_ledger_7505
ALTER TABLE `mas_async_jobs` ADD `parent_job_id` text;--> statement-breakpoint
ALTER TABLE `mas_async_jobs` ADD `job_kind` text;--> statement-breakpoint
ALTER TABLE `mas_async_jobs` ADD `channel` text;--> statement-breakpoint
ALTER TABLE `mas_async_jobs` ADD `not_before` text;--> statement-breakpoint
ALTER TABLE `mas_async_jobs` ADD `stage` text;--> statement-breakpoint
ALTER TABLE `mas_async_jobs` ADD `chain_id` text;--> statement-breakpoint
ALTER TABLE `mas_async_jobs` ADD `stuck_alerted_at` text;--> statement-breakpoint
ALTER TABLE `mas_async_jobs` ADD `trigger` text;--> statement-breakpoint
ALTER TABLE `mas_async_jobs` ADD `attempts_json` text;--> statement-breakpoint
ALTER TABLE `mas_async_jobs` ADD `triggered_by` text;--> statement-breakpoint
ALTER TABLE `mas_async_jobs` ADD `schedule_id` text;--> statement-breakpoint
ALTER TABLE `mas_async_jobs` ADD `last_activity_at` text;--> statement-breakpoint
ALTER TABLE `mas_async_jobs` ADD `error_code` text;--> statement-breakpoint
ALTER TABLE `mas_async_jobs` ADD `host_version` text;
--> statement-breakpoint
-- squashed: 0009_strategy_profiles_broker
ALTER TABLE `mas_strategy_profiles` ADD COLUMN `broker` TEXT NOT NULL DEFAULT 'etrade';
--> statement-breakpoint
-- squashed: 0010_same_exodus
CREATE TABLE `goal_firing_markers` (
	`goal_id` text PRIMARY KEY NOT NULL,
	`run_id` text NOT NULL,
	`started_ms` integer NOT NULL,
	`triggered_by` text NOT NULL,
	`status` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `schedule_watchdog_first_seen` (
	`id` text PRIMARY KEY NOT NULL,
	`first_seen_at` text NOT NULL
);
--> statement-breakpoint
-- squashed: 0011_join_tables_6118
-- S4 (#6118) — join tables for the three JSON FK arrays, and DROP of
-- the JSON columns. Owner-ruled DROP: no backfill; the join tables
-- start empty and the JSON data is discarded (existing bundles lose
-- memberships until re-defined; existing decisions lose their
-- falsifying-outcome lists; an in-flight bulk move loses its frozen
-- targets and must be re-run). Parent tables are rebuilt (the #6117
-- 0006 pattern) because their shape changes. #7827 item 2: structure
-- only — the legacy parents are RETAINED (renamed *_6118_legacy);
-- the seeding job copies every column except the dropped JSON
-- column, count-verifies, then drops them
-- (src/supra/suprareg/seeding/legacyTransforms.ts). The join tables and their
-- reverse indexes use IF NOT EXISTS: they are also in the updated
-- 0000, so a fresh DB already has them and a plain CREATE would fail
-- ("table already exists") when the pre-deploy migrator applies 0010;
-- on a pre-S4 DB they are missing and IF NOT EXISTS creates them.
ALTER TABLE `agent_product_bundles` RENAME TO `agent_product_bundles_6118_legacy`;
--> statement-breakpoint
CREATE TABLE `agent_product_bundles` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`price_usd` real NOT NULL,
	`period_days` integer NOT NULL,
	`included_runs_per_member` integer NOT NULL,
	`approval_status` text DEFAULT 'proposed' NOT NULL,
	`approved_by` text,
	`approved_at_ms` integer,
	`active` integer NOT NULL,
	`created_at_ms` integer NOT NULL,
	`updated_at_ms` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `agent_bundle_members` (
	`bundle_id` text NOT NULL,
	`product_id` text NOT NULL,
	PRIMARY KEY(`bundle_id`, `product_id`),
	FOREIGN KEY (`bundle_id`) REFERENCES `agent_product_bundles`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`product_id`) REFERENCES `agent_products`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_agent_bundle_members_product_id` ON `agent_bundle_members` (`product_id`);--> statement-breakpoint
ALTER TABLE `agent_calibration_decisions` RENAME TO `agent_calibration_decisions_6118_legacy`;
--> statement-breakpoint
CREATE TABLE `agent_calibration_decisions` (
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
);
--> statement-breakpoint
DROP INDEX IF EXISTS `agent_calibration_decisions_tenant_actor_prompt_idx`;--> statement-breakpoint
CREATE INDEX `agent_calibration_decisions_tenant_actor_prompt_idx` ON `agent_calibration_decisions` (`tenant_id`,`actor_key`,`prompt_key`,`status`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `agent_calibration_falsifying_outcomes` (
	`decision_id` text NOT NULL,
	`tenant_id` text NOT NULL,
	`outcome_id` text NOT NULL,
	PRIMARY KEY(`decision_id`, `outcome_id`),
	FOREIGN KEY (`decision_id`) REFERENCES `agent_calibration_decisions`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tenant_id`,`outcome_id`) REFERENCES `agent_thesis_realizations`(`tenant_id`,`outcome_id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_agent_calibration_falsifying_outcomes_outcome` ON `agent_calibration_falsifying_outcomes` (`tenant_id`,`outcome_id`);--> statement-breakpoint
ALTER TABLE `agent_bulk_moves` RENAME TO `agent_bulk_moves_6118_legacy`;
--> statement-breakpoint
CREATE TABLE `agent_bulk_moves` (
	`id` text PRIMARY KEY NOT NULL,
	`product_id` text NOT NULL,
	`segment_scope` text,
	`moved_by` text NOT NULL,
	`reason` text,
	`status` text NOT NULL,
	`moved_count` integer NOT NULL,
	`skipped_count` integer NOT NULL,
	`failed_count` integer NOT NULL,
	`started_at_ms` integer NOT NULL,
	`finished_at_ms` integer,
	FOREIGN KEY (`product_id`) REFERENCES `agent_products`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
DROP INDEX IF EXISTS `agent_bulk_moves_product_id_fk_idx`;--> statement-breakpoint
CREATE INDEX `agent_bulk_moves_product_id_fk_idx` ON `agent_bulk_moves` (`product_id`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `agent_bulk_move_targets` (
	`bulk_move_id` text NOT NULL,
	`segment` text NOT NULL,
	`target_version_id` text NOT NULL,
	PRIMARY KEY(`bulk_move_id`, `segment`),
	FOREIGN KEY (`bulk_move_id`) REFERENCES `agent_bulk_moves`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`target_version_id`) REFERENCES `product_versions`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_agent_bulk_move_targets_version_id` ON `agent_bulk_move_targets` (`target_version_id`);
--> statement-breakpoint
-- squashed: 0012_catalog_kind_equity_7558
-- #7827 item 2: structure only — no DML in migrations. The
-- strategies kind 'stock' -> 'equity' backfill this migration
-- used to perform is reproduced by the seeding job
-- (src/supra/suprareg/seeding/legacyTransforms.ts), which
-- count-verifies zero 'stock' rows remain.
-- #8399: comment-only migration makes drizzle-kit migrate exit 1
-- (no statements); SELECT 1 is the tool-recorded no-op.
SELECT 1;
--> statement-breakpoint
-- squashed: 20261213172223_sessionstore_exit_7385
CREATE TABLE `data_lifecycle_recreate_reports` (
	`scope` text NOT NULL,
	`tenant_id` text NOT NULL,
	`report_json` text NOT NULL,
	`updated_at_ms` integer NOT NULL,
	PRIMARY KEY(`scope`, `tenant_id`)
);
--> statement-breakpoint
CREATE TABLE `iaaa_slack_principal_links` (
	`team_id` text NOT NULL,
	`user_id` text NOT NULL,
	`login` text NOT NULL,
	`tier` text NOT NULL,
	`linked_at` text NOT NULL,
	PRIMARY KEY(`team_id`, `user_id`)
);
--> statement-breakpoint
CREATE TABLE `social_briefs` (
	`date` text PRIMARY KEY NOT NULL,
	`text` text NOT NULL,
	`updated_at_ms` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `social_drafts` (
	`date` text NOT NULL,
	`channel` text NOT NULL,
	`status` text NOT NULL,
	`draft_json` text NOT NULL,
	`updated_at_ms` integer NOT NULL,
	PRIMARY KEY(`date`, `channel`)
);
--> statement-breakpoint
CREATE TABLE `social_pending_approvals` (
	`date` text NOT NULL,
	`channel` text NOT NULL,
	`draft_id` text NOT NULL,
	`requested_at_ms` integer NOT NULL,
	`delivered_draft_id` text,
	PRIMARY KEY(`date`, `channel`)
);
--> statement-breakpoint
CREATE TABLE `social_pipeline_runs` (
	`run_key` text PRIMARY KEY NOT NULL,
	`pipeline_id` text NOT NULL,
	`date` text NOT NULL,
	`status` text NOT NULL,
	`record_json` text NOT NULL,
	`updated_at_ms` integer NOT NULL
);
--> statement-breakpoint
-- squashed: 20261217144600_schedule_settings_d1_7894
CREATE TABLE `unified_schedule_settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
-- squashed: 20261218001338_research_tasks_7895
CREATE TABLE `research_task_history` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`task_id` text NOT NULL,
	`status` text NOT NULL,
	`at` text NOT NULL,
	`note` text,
	FOREIGN KEY (`task_id`) REFERENCES `research_tasks`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `research_task_history_task_idx` ON `research_task_history` (`task_id`,`id`);
--> statement-breakpoint
CREATE TABLE `research_tasks` (
	`id` text PRIMARY KEY NOT NULL,
	`idempotency_key` text NOT NULL,
	`trigger` text NOT NULL,
	`user_login` text NOT NULL,
	`status` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`heartbeat_at` text NOT NULL,
	`path` text,
	`report_run_id` text,
	`error` text,
	`evaluation_json` text
);
--> statement-breakpoint
CREATE INDEX `research_tasks_idempotency_idx` ON `research_tasks` (`idempotency_key`);
--> statement-breakpoint
CREATE INDEX `research_tasks_status_heartbeat_idx` ON `research_tasks` (`status`,`heartbeat_at`);
--> statement-breakpoint
CREATE INDEX `research_tasks_user_created_idx` ON `research_tasks` (`user_login`,`created_at`);
--> statement-breakpoint
-- squashed: 20261220044000_job_enriched_datasets_7838
-- Issue #7838 — enrich persistence repair (Docker D1).
-- Diagnosis: job_enriched_datasets is declared in
-- 0000_initial_schema with FKs job_id/feed_job_id ->
-- job_pipeline_definitions(job_id) and source_id ->
-- agent_data_providers(id). A Docker volume whose D1 predates
-- that baseline (or lost the table to a partial apply) has no
-- table for the enrich insert (feed arrived 25/25, persist
-- failed), and a non-empty definitions/providers store missing
-- later catalogue rows (the quotes enrich/feed jobs and their
-- provider row) fails the FK — seeding is empty->insert, so it never
-- backfilled them. This migration restores the table + indexes
-- idempotently (DDL-only, #7654: no seed DML in migrations);
-- the FK parent rows are backfilled insert-missing by the one
-- seeding mechanism (seedingJob). No runtime DDL: this runs
-- pre-deploy / Docker startup via drizzle-kit migrate.
CREATE TABLE IF NOT EXISTS `job_enriched_datasets` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`job_id` text NOT NULL,
	`feed_job_id` text NOT NULL,
	`source_id` text NOT NULL,
	`dataset` text NOT NULL,
	`run_id` text NOT NULL,
	`status` text NOT NULL,
	`as_of` text NOT NULL,
	`rows_persisted` integer NOT NULL,
	`artifact_json` text NOT NULL,
	FOREIGN KEY (`job_id`) REFERENCES `job_pipeline_definitions`(`job_id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`feed_job_id`) REFERENCES `job_pipeline_definitions`(`job_id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`source_id`) REFERENCES `agent_data_providers`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_job_enriched_datasets_job` ON `job_enriched_datasets` (`job_id`,"created_at" desc,"id" desc);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_job_enriched_datasets_job_id` ON `job_enriched_datasets` (`job_id`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_job_enriched_datasets_feed_job_id` ON `job_enriched_datasets` (`feed_job_id`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_job_enriched_datasets_source_id` ON `job_enriched_datasets` (`source_id`);
--> statement-breakpoint
-- squashed: 20261220161800_tik_goals_7853
-- Issue #7853 — SupraTik goals D1 home.
-- tik_goals/tik_goal_provenance declared in drizzleSchema.ts with no
-- migration: store inserts fail on fresh D1. DDL-only, idempotent,
-- no data migration/copy (table starts empty, seeded from catalogue).
CREATE TABLE IF NOT EXISTS `tik_goals` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text,
	`owner_login` text,
	`schedule_id` text,
	`title` text NOT NULL,
	`objective` text NOT NULL,
	`operation` text NOT NULL,
	`budget_cents` integer,
	`execution_mode` text DEFAULT 'approval_required' NOT NULL,
	`sub_daily_opt_in` integer DEFAULT false NOT NULL,
	`builtin_seed` integer DEFAULT false NOT NULL,
	`state` text DEFAULT 'active' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`schedule_id`) REFERENCES `unified_schedules`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `tik_goals_owner_idx` ON `tik_goals` (`owner_login`,`state`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `tik_goals_schedule_idx` ON `tik_goals` (`schedule_id`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `tik_goal_provenance` (
	`goal_id` text NOT NULL,
	`key` text NOT NULL,
	`value_json` text NOT NULL,
	PRIMARY KEY(`goal_id`, `key`),
	FOREIGN KEY (`goal_id`) REFERENCES `tik_goals`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
-- squashed: 20261223040147_stock_copilot_activity_mode_7530
-- Issue #7530 DO-exit — stock_copilot_activity mode/critic columns.
-- The D1 surface adapter (src/supra/suprakno/adapters/
-- d1StockCopilotSurfaceAdapter.ts) writes `mode` and
-- `critic_verdict_json` (the DO table carried both via
-- do_legacy_compat alters), but the pre-deployed D1 schema
-- (0000_initial_schema) has neither, so every D1 activity append
-- fails on a fresh/migrated DB. Additive nullable columns only;
-- no data migration/copy (existing rows keep NULL mode/verdict).
ALTER TABLE `stock_copilot_activity` ADD COLUMN `mode` text;--> statement-breakpoint
ALTER TABLE `stock_copilot_activity` ADD COLUMN `critic_verdict_json` text;
--> statement-breakpoint
-- squashed: 20261224140000_eneo_s5_derived_counters_6120
-- ENEO S5 (#6120): derived counters are computed, never stored (3NF).
ALTER TABLE mas_options_chain_cache DROP COLUMN contract_count;
--> statement-breakpoint
ALTER TABLE research_runs DROP COLUMN ideas_count;
--> statement-breakpoint
-- squashed: 20261224150000_eneo_s6_tenant_fk_6122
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
--> statement-breakpoint
-- squashed: 20261224230000_preset_scope_8015
-- Issue #8015 — preset scope: system defaults + user clones in the
-- ONE D1 ledger. Existing rows are user presets (the default);
-- system rows are seeded from the SupraReg catalogue definitions.
ALTER TABLE `mas_screener_presets` ADD COLUMN `scope` TEXT NOT NULL DEFAULT 'user';--> statement-breakpoint
ALTER TABLE `mas_screener_presets` ADD COLUMN `cloned_from` TEXT;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_mas_screener_presets_scope` ON `mas_screener_presets` (`scope`);
--> statement-breakpoint
-- squashed: 20261225160000_eneo_s8_json_6128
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
--> statement-breakpoint
-- squashed: 20261225235900_supraset_seed_provenance_7827
ALTER TABLE `agent_mcp_settings` ADD COLUMN `seed_hash` text;--> statement-breakpoint
ALTER TABLE `agent_mcp_settings` ADD COLUMN `seed_version` integer;--> statement-breakpoint
ALTER TABLE `agent_mcp_settings` ADD COLUMN `operator_modified` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
-- #7827 item 5: SupraSet smart seeding provenance, one table.
-- Seed rows and operator rows live in agent_mcp_settings together;
-- seed_hash/seed_version record the seed content last applied,
-- operator_modified marks operator writes (preserved by seeding).
-- DDL only, no seed data.
ALTER TABLE `tenants` ADD COLUMN `seed_hash` text;--> statement-breakpoint
ALTER TABLE `tenants` ADD COLUMN `seed_version` integer;--> statement-breakpoint
ALTER TABLE `tenants` ADD COLUMN `operator_modified` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `platforms` ADD COLUMN `seed_hash` text;--> statement-breakpoint
ALTER TABLE `platforms` ADD COLUMN `seed_version` integer;--> statement-breakpoint
ALTER TABLE `platforms` ADD COLUMN `operator_modified` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `users` ADD COLUMN `seed_hash` text;--> statement-breakpoint
ALTER TABLE `users` ADD COLUMN `seed_version` integer;--> statement-breakpoint
ALTER TABLE `users` ADD COLUMN `operator_modified` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `agent_referral_rules` ADD COLUMN `seed_hash` text;--> statement-breakpoint
ALTER TABLE `agent_referral_rules` ADD COLUMN `seed_version` integer;--> statement-breakpoint
ALTER TABLE `agent_referral_rules` ADD COLUMN `operator_modified` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `agent_free_run_allowances` ADD COLUMN `seed_hash` text;--> statement-breakpoint
ALTER TABLE `agent_free_run_allowances` ADD COLUMN `seed_version` integer;--> statement-breakpoint
ALTER TABLE `agent_free_run_allowances` ADD COLUMN `operator_modified` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `agent_approved_free_quotas` ADD COLUMN `seed_hash` text;--> statement-breakpoint
ALTER TABLE `agent_approved_free_quotas` ADD COLUMN `seed_version` integer;--> statement-breakpoint
ALTER TABLE `agent_approved_free_quotas` ADD COLUMN `operator_modified` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `agent_approved_free_quota_settings` ADD COLUMN `seed_hash` text;--> statement-breakpoint
ALTER TABLE `agent_approved_free_quota_settings` ADD COLUMN `seed_version` integer;--> statement-breakpoint
ALTER TABLE `agent_approved_free_quota_settings` ADD COLUMN `operator_modified` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `agent_products` ADD COLUMN `seed_hash` text;--> statement-breakpoint
ALTER TABLE `agent_products` ADD COLUMN `seed_version` integer;--> statement-breakpoint
ALTER TABLE `agent_products` ADD COLUMN `operator_modified` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `agent_referral_code_rules` ADD COLUMN `seed_hash` text;--> statement-breakpoint
ALTER TABLE `agent_referral_code_rules` ADD COLUMN `seed_version` integer;--> statement-breakpoint
ALTER TABLE `agent_referral_code_rules` ADD COLUMN `operator_modified` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `unified_schedules` ADD COLUMN `seed_hash` text;--> statement-breakpoint
ALTER TABLE `unified_schedules` ADD COLUMN `seed_version` integer;--> statement-breakpoint
ALTER TABLE `unified_schedules` ADD COLUMN `operator_modified` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `agent_data_providers` ADD COLUMN `seed_hash` text;--> statement-breakpoint
ALTER TABLE `agent_data_providers` ADD COLUMN `seed_version` integer;--> statement-breakpoint
ALTER TABLE `agent_data_providers` ADD COLUMN `operator_modified` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `agent_data_provider_routes` ADD COLUMN `seed_hash` text;--> statement-breakpoint
ALTER TABLE `agent_data_provider_routes` ADD COLUMN `seed_version` integer;--> statement-breakpoint
ALTER TABLE `agent_data_provider_routes` ADD COLUMN `operator_modified` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `job_pipeline_definitions` ADD COLUMN `seed_hash` text;--> statement-breakpoint
ALTER TABLE `job_pipeline_definitions` ADD COLUMN `seed_version` integer;--> statement-breakpoint
ALTER TABLE `job_pipeline_definitions` ADD COLUMN `operator_modified` integer DEFAULT 0 NOT NULL;
-- #7827 item 5 (remaining areas): the same one-table provenance
-- on every seed-area table (spine, providers, routes,
-- definitions) so smart seeding plans insert/update/delete/
-- preserve against live provenance everywhere. DDL only.

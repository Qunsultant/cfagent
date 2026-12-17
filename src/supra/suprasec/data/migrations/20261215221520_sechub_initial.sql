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
CREATE TABLE `agent_store_operators` (
	`login` text PRIMARY KEY NOT NULL,
	`added_by` text NOT NULL,
	`added_at_ms` integer NOT NULL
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
CREATE TABLE `iaaa_slack_principal_links` (
	`team_id` text NOT NULL,
	`user_id` text NOT NULL,
	`login` text NOT NULL,
	`tier` text NOT NULL,
	`linked_at` text NOT NULL,
	PRIMARY KEY(`team_id`, `user_id`)
);
--> statement-breakpoint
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
CREATE TABLE `kv_store` (
	`ns` text NOT NULL,
	`key` text NOT NULL,
	`value` text NOT NULL,
	`expires_at` integer,
	PRIMARY KEY(`ns`, `key`)
);
--> statement-breakpoint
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
CREATE TABLE `mas_settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `platforms` (
	`id` text PRIMARY KEY NOT NULL,
	`display_name` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `tenants` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`display_name` text,
	`created_at` text NOT NULL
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

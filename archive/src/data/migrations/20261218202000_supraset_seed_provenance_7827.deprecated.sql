-- superseded-by: src/data/migrations/meta/_journal.json (#8070 archive absorption, Joint-Successors #8763)
ALTER TABLE `agent_mcp_settings` ADD COLUMN `seed_hash` text;--> statement-breakpoint
ALTER TABLE `agent_mcp_settings` ADD COLUMN `seed_version` integer;--> statement-breakpoint
ALTER TABLE `agent_mcp_settings` ADD COLUMN `operator_modified` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
-- #7827 item 5: SupraSet smart seeding provenance, one table.
-- Seed rows and operator rows live in agent_mcp_settings together;
-- seed_hash/seed_version record the seed content last applied,
-- operator_modified marks operator writes (preserved by seeding).
-- DDL only, no seed data.
--> statement-breakpoint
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

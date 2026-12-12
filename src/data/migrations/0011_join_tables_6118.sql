-- S4 (#6118) — join tables for the three JSON FK arrays, and DROP of
-- the JSON columns. Owner-ruled DROP: no backfill; the join tables
-- start empty and the JSON data is discarded (existing bundles lose
-- memberships until re-defined; existing decisions lose their
-- falsifying-outcome lists; an in-flight bulk move loses its frozen
-- targets and must be re-run). Parent tables are rebuilt (the #6117
-- 0006 pattern) because their shape changes; the rebuild copies every
-- column except the dropped JSON column. The join tables and their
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
INSERT INTO `agent_product_bundles` (`id`, `name`, `price_usd`, `period_days`, `included_runs_per_member`, `approval_status`, `approved_by`, `approved_at_ms`, `active`, `created_at_ms`, `updated_at_ms`)
SELECT `id`, `name`, `price_usd`, `period_days`, `included_runs_per_member`, `approval_status`, `approved_by`, `approved_at_ms`, `active`, `created_at_ms`, `updated_at_ms` FROM `agent_product_bundles_6118_legacy`;
--> statement-breakpoint
DROP TABLE `agent_product_bundles_6118_legacy`;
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
INSERT INTO `agent_calibration_decisions` (`id`, `tenant_id`, `actor_key`, `prompt_key`, `dimension`, `slice_key`, `snapshot_json`, `calibration_note`, `proposed_by`, `proposed_at_ms`, `status`, `decided_by`, `decided_at_ms`, `applied_by`, `applied_at_ms`, `prior_note`, `superseded_by`, `expired_by`, `expired_at_ms`, `created_at_ms`, `updated_at_ms`)
SELECT `id`, `tenant_id`, `actor_key`, `prompt_key`, `dimension`, `slice_key`, `snapshot_json`, `calibration_note`, `proposed_by`, `proposed_at_ms`, `status`, `decided_by`, `decided_at_ms`, `applied_by`, `applied_at_ms`, `prior_note`, `superseded_by`, `expired_by`, `expired_at_ms`, `created_at_ms`, `updated_at_ms` FROM `agent_calibration_decisions_6118_legacy`;
--> statement-breakpoint
DROP TABLE `agent_calibration_decisions_6118_legacy`;
--> statement-breakpoint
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
INSERT INTO `agent_bulk_moves` (`id`, `product_id`, `segment_scope`, `moved_by`, `reason`, `status`, `moved_count`, `skipped_count`, `failed_count`, `started_at_ms`, `finished_at_ms`)
SELECT `id`, `product_id`, `segment_scope`, `moved_by`, `reason`, `status`, `moved_count`, `skipped_count`, `failed_count`, `started_at_ms`, `finished_at_ms` FROM `agent_bulk_moves_6118_legacy`;
--> statement-breakpoint
DROP TABLE `agent_bulk_moves_6118_legacy`;
--> statement-breakpoint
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
CREATE INDEX IF NOT EXISTS `idx_agent_bulk_move_targets_version_id` ON `agent_bulk_move_targets` (`target_version_id`);--> statement-breakpoint

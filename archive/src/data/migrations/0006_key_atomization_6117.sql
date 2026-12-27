-- @deprecated superseded-by: src/data/migrations/20261226214246_baseline_8399.sql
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

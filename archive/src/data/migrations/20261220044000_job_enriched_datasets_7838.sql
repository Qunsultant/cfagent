-- @deprecated superseded-by: src/data/migrations/20261226214246_baseline_8399.sql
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

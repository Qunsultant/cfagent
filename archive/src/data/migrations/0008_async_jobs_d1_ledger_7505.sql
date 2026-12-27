-- @deprecated superseded-by: src/data/migrations/20261226214246_baseline_8399.sql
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

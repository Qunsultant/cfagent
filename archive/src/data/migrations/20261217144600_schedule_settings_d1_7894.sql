-- @deprecated superseded-by: src/data/migrations/20261226214246_baseline_8399.sql
CREATE TABLE `unified_schedule_settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL,
	`updated_at` text NOT NULL
);

-- @deprecated superseded-by: src/data/migrations/20261226214246_baseline_8399.sql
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

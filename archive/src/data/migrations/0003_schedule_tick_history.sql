-- @deprecated superseded-by: src/data/migrations/20261226214246_baseline_8399.sql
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
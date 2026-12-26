-- @deprecated superseded-by: src/data/migrations/20261226214246_baseline_8399.sql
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

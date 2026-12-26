-- @deprecated superseded-by: src/data/migrations/20261226214246_baseline_8399.sql
CREATE TABLE `research_task_history` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`task_id` text NOT NULL,
	`status` text NOT NULL,
	`at` text NOT NULL,
	`note` text,
	FOREIGN KEY (`task_id`) REFERENCES `research_tasks`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `research_task_history_task_idx` ON `research_task_history` (`task_id`,`id`);
--> statement-breakpoint
CREATE TABLE `research_tasks` (
	`id` text PRIMARY KEY NOT NULL,
	`idempotency_key` text NOT NULL,
	`trigger` text NOT NULL,
	`user_login` text NOT NULL,
	`status` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`heartbeat_at` text NOT NULL,
	`path` text,
	`report_run_id` text,
	`error` text,
	`evaluation_json` text
);
--> statement-breakpoint
CREATE INDEX `research_tasks_idempotency_idx` ON `research_tasks` (`idempotency_key`);
--> statement-breakpoint
CREATE INDEX `research_tasks_status_heartbeat_idx` ON `research_tasks` (`status`,`heartbeat_at`);
--> statement-breakpoint
CREATE INDEX `research_tasks_user_created_idx` ON `research_tasks` (`user_login`,`created_at`);

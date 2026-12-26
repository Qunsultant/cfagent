-- @deprecated superseded-by: src/data/migrations/20261226214246_baseline_8399.sql
CREATE TABLE `data_lifecycle_recreate_reports` (
	`scope` text NOT NULL,
	`tenant_id` text NOT NULL,
	`report_json` text NOT NULL,
	`updated_at_ms` integer NOT NULL,
	PRIMARY KEY(`scope`, `tenant_id`)
);
--> statement-breakpoint
CREATE TABLE `iaaa_slack_principal_links` (
	`team_id` text NOT NULL,
	`user_id` text NOT NULL,
	`login` text NOT NULL,
	`tier` text NOT NULL,
	`linked_at` text NOT NULL,
	PRIMARY KEY(`team_id`, `user_id`)
);
--> statement-breakpoint
CREATE TABLE `social_briefs` (
	`date` text PRIMARY KEY NOT NULL,
	`text` text NOT NULL,
	`updated_at_ms` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `social_drafts` (
	`date` text NOT NULL,
	`channel` text NOT NULL,
	`status` text NOT NULL,
	`draft_json` text NOT NULL,
	`updated_at_ms` integer NOT NULL,
	PRIMARY KEY(`date`, `channel`)
);
--> statement-breakpoint
CREATE TABLE `social_pending_approvals` (
	`date` text NOT NULL,
	`channel` text NOT NULL,
	`draft_id` text NOT NULL,
	`requested_at_ms` integer NOT NULL,
	`delivered_draft_id` text,
	PRIMARY KEY(`date`, `channel`)
);
--> statement-breakpoint
CREATE TABLE `social_pipeline_runs` (
	`run_key` text PRIMARY KEY NOT NULL,
	`pipeline_id` text NOT NULL,
	`date` text NOT NULL,
	`status` text NOT NULL,
	`record_json` text NOT NULL,
	`updated_at_ms` integer NOT NULL
);

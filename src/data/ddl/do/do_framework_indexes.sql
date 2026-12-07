CREATE INDEX IF NOT EXISTS idx_cf_agents_jobs_time ON cf_agents_jobs(time);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_cf_agents_jobs_exclusive_time ON cf_agents_jobs(exclusive, time);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_cf_agents_jobs_singleflight_running ON cf_agents_jobs(singleflight, running, execution_started_at, hung_timeout_seconds);

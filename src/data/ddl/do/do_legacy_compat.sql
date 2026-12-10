-- @code: schema.index.mas_async_jobs.create_index_idx_mas_async_jobs_chain | @plane: do | @table: mas_async_jobs | @kind: schema | @index: idx_mas_async_jobs_chain
CREATE INDEX IF NOT EXISTS idx_mas_async_jobs_chain ON mas_async_jobs(chain_id);
--> statement-breakpoint
-- @code: schema.index.mas_async_jobs.create_index_idx_mas_async_jobs_parent | @plane: do | @table: mas_async_jobs | @kind: schema | @index: idx_mas_async_jobs_parent
CREATE INDEX IF NOT EXISTS idx_mas_async_jobs_parent ON mas_async_jobs(parent_job_id);
--> statement-breakpoint
-- @code: schema.index.mas_reports.create_index_idx_mas_reports_created | @plane: do | @table: mas_reports | @kind: schema | @index: idx_mas_reports_created | @params: TABLE
CREATE INDEX IF NOT EXISTS idx_mas_reports_created ON ${TABLE} (created_at DESC);
--> statement-breakpoint
-- @code: schema.index.mas_reports.create_index_idx_mas_reports_user | @plane: do | @table: mas_reports | @kind: schema | @index: idx_mas_reports_user | @params: TABLE
CREATE INDEX IF NOT EXISTS idx_mas_reports_user ON ${TABLE} (user_login);
--> statement-breakpoint
-- @code: schema.index.mas_reports.create_unique_index_idx_mas_reports_generation | @plane: do | @table: mas_reports | @kind: schema | @index: idx_mas_reports_generation | @params: TABLE
CREATE UNIQUE INDEX IF NOT EXISTS idx_mas_reports_generation ON ${TABLE} (user_login, generation_id);
--> statement-breakpoint
-- @code: schema.do.job_pipeline_definitions.create_table_v1 | @plane: do | @table: job_pipeline_definitions | @kind: schema
CREATE TABLE IF NOT EXISTS job_pipeline_definitions (
      job_id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      definition_json TEXT NOT NULL,
      version INTEGER NOT NULL,
      updated_at TEXT NOT NULL
    );
--> statement-breakpoint
-- @code: schema.do.job_pipeline_instances.create_table_v1 | @plane: do | @table: job_pipeline_instances | @kind: schema
CREATE TABLE IF NOT EXISTS job_pipeline_instances (
      job_id TEXT PRIMARY KEY,
      state TEXT NOT NULL,
      desired_state TEXT NOT NULL,
      current_run_id TEXT,
      run_started_at TEXT,
      run_trigger TEXT,
      checkpoint_json TEXT,
      stage_checkpoint_json TEXT,
      stage_desired_json TEXT,
      last_error TEXT,
      updated_at TEXT NOT NULL
    );
--> statement-breakpoint
-- @code: schema.do.job_pipeline_instances.alter_table_add_column_run_async_job_id | @plane: do | @table: job_pipeline_instances | @kind: schema
ALTER TABLE job_pipeline_instances ADD COLUMN run_async_job_id TEXT;
--> statement-breakpoint
-- @code: schema.do.job_pipeline_instances.alter_table_add_column_run_workflow_instance_id | @plane: do | @table: job_pipeline_instances | @kind: schema
ALTER TABLE job_pipeline_instances ADD COLUMN run_workflow_instance_id TEXT;
--> statement-breakpoint
-- @code: schema.do.job_pipeline_instances.alter_table_add_column_run_schedule_id | @plane: do | @table: job_pipeline_instances | @kind: schema
ALTER TABLE job_pipeline_instances ADD COLUMN run_schedule_id TEXT;
--> statement-breakpoint
-- @code: schema.do.job_pipeline_instances.alter_table_add_column_run_kind | @plane: do | @table: job_pipeline_instances | @kind: schema
ALTER TABLE job_pipeline_instances ADD COLUMN run_kind TEXT;
--> statement-breakpoint
-- @code: schema.do.job_pipeline_instances.alter_table_add_column_run_origin_id | @plane: do | @table: job_pipeline_instances | @kind: schema
ALTER TABLE job_pipeline_instances ADD COLUMN run_origin_id TEXT;
--> statement-breakpoint
-- @code: schema.do.job_pipeline_instances.alter_table_add_column_run_key | @plane: do | @table: job_pipeline_instances | @kind: schema
ALTER TABLE job_pipeline_instances ADD COLUMN run_key TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
-- @code: schema.do.job_run_records.alter_table_add_column_async_job_id | @plane: do | @table: job_run_records | @kind: schema
ALTER TABLE job_run_records ADD COLUMN async_job_id TEXT;
--> statement-breakpoint
-- @code: schema.do.job_run_records.alter_table_add_column_broker_id | @plane: do | @table: job_run_records | @kind: schema
ALTER TABLE job_run_records ADD COLUMN broker_id TEXT;
--> statement-breakpoint
-- @code: schema.do.job_run_records.alter_table_add_column_data_provider_id | @plane: do | @table: job_run_records | @kind: schema
ALTER TABLE job_run_records ADD COLUMN data_provider_id TEXT;
--> statement-breakpoint
-- @code: schema.do.job_run_records.alter_table_add_column_mode | @plane: do | @table: job_run_records | @kind: schema
ALTER TABLE job_run_records ADD COLUMN mode TEXT;
--> statement-breakpoint
-- @code: schema.do.job_run_records.alter_table_add_column_mode_source | @plane: do | @table: job_run_records | @kind: schema
ALTER TABLE job_run_records ADD COLUMN mode_source TEXT;
--> statement-breakpoint
-- @code: schema.do.job_run_records.alter_table_add_column_account_type | @plane: do | @table: job_run_records | @kind: schema
ALTER TABLE job_run_records ADD COLUMN account_type TEXT;
--> statement-breakpoint
-- @code: schema.do.job_run_records.alter_table_add_column_account_id | @plane: do | @table: job_run_records | @kind: schema
ALTER TABLE job_run_records ADD COLUMN account_id TEXT;
--> statement-breakpoint
-- @code: schema.do.job_run_records.alter_table_add_column_binding_scope | @plane: do | @table: job_run_records | @kind: schema
ALTER TABLE job_run_records ADD COLUMN binding_scope TEXT;
--> statement-breakpoint
-- @code: schema.do.job_run_records.alter_table_add_column_binding_source | @plane: do | @table: job_run_records | @kind: schema
ALTER TABLE job_run_records ADD COLUMN binding_source TEXT;
--> statement-breakpoint
-- @code: schema.do.job_run_records.alter_table_add_column_schedule_id | @plane: do | @table: job_run_records | @kind: schema
ALTER TABLE job_run_records ADD COLUMN schedule_id TEXT;
--> statement-breakpoint
-- @code: schema.do.job_run_records.alter_table_add_column_trigger_text | @plane: do | @table: job_run_records | @kind: schema
ALTER TABLE job_run_records ADD COLUMN trigger_text TEXT;
--> statement-breakpoint
-- @code: schema.do.job_run_records.alter_table_add_column_workflow_id | @plane: do | @table: job_run_records | @kind: schema
ALTER TABLE job_run_records ADD COLUMN workflow_id TEXT;
--> statement-breakpoint
-- @code: schema.do.job_run_records.alter_table_add_column_kind | @plane: do | @table: job_run_records | @kind: schema
ALTER TABLE job_run_records ADD COLUMN kind TEXT;
--> statement-breakpoint
-- @code: schema.do.job_run_records.alter_table_add_column_origin_run_id | @plane: do | @table: job_run_records | @kind: schema
ALTER TABLE job_run_records ADD COLUMN origin_run_id TEXT;
--> statement-breakpoint
-- @code: schema.do.job_run_records.alter_table_add_column_definition_version | @plane: do | @table: job_run_records | @kind: schema
ALTER TABLE job_run_records ADD COLUMN definition_version INTEGER;
--> statement-breakpoint
-- @code: schema.do.job_pipeline_instances.alter_table_add_column_run_definition_version | @plane: do | @table: job_pipeline_instances | @kind: schema
ALTER TABLE job_pipeline_instances ADD COLUMN run_definition_version INTEGER;
--> statement-breakpoint
-- @code: schema.do.job_pipeline_instances.alter_table_add_column_run_provenance_json | @plane: do | @table: job_pipeline_instances | @kind: schema
ALTER TABLE job_pipeline_instances ADD COLUMN run_provenance_json TEXT;
--> statement-breakpoint
-- @code: schema.do.mas_async_jobs.alter_table_add_column_tenant_id | @plane: do | @table: mas_async_jobs | @kind: schema
ALTER TABLE mas_async_jobs ADD COLUMN tenant_id TEXT;
--> statement-breakpoint
-- @code: schema.do.mas_async_jobs.alter_table_add_column_chain_id | @plane: do | @table: mas_async_jobs | @kind: schema
ALTER TABLE mas_async_jobs ADD COLUMN chain_id TEXT;
--> statement-breakpoint
-- @code: schema.do.mas_async_jobs.alter_table_add_column_channel | @plane: do | @table: mas_async_jobs | @kind: schema
ALTER TABLE mas_async_jobs ADD COLUMN channel TEXT;
--> statement-breakpoint
-- @code: schema.do.mas_async_jobs.alter_table_add_column_error_code | @plane: do | @table: mas_async_jobs | @kind: schema
ALTER TABLE mas_async_jobs ADD COLUMN error_code TEXT;
--> statement-breakpoint
-- @code: schema.do.mas_async_jobs.alter_table_add_column_host_version | @plane: do | @table: mas_async_jobs | @kind: schema
ALTER TABLE mas_async_jobs ADD COLUMN host_version TEXT;
--> statement-breakpoint
-- @code: schema.do.mas_async_jobs.alter_table_add_column_job_kind | @plane: do | @table: mas_async_jobs | @kind: schema
ALTER TABLE mas_async_jobs ADD COLUMN job_kind TEXT NOT NULL DEFAULT 'main';
--> statement-breakpoint
-- @code: schema.do.mas_async_jobs.alter_table_add_column_last_activity_at | @plane: do | @table: mas_async_jobs | @kind: schema
ALTER TABLE mas_async_jobs ADD COLUMN last_activity_at TEXT;
--> statement-breakpoint
-- @code: schema.do.mas_async_jobs.alter_table_add_column_not_before | @plane: do | @table: mas_async_jobs | @kind: schema
ALTER TABLE mas_async_jobs ADD COLUMN not_before TEXT;
--> statement-breakpoint
-- @code: schema.do.mas_async_jobs.alter_table_add_column_parent_job_id | @plane: do | @table: mas_async_jobs | @kind: schema
ALTER TABLE mas_async_jobs ADD COLUMN parent_job_id TEXT;
--> statement-breakpoint
-- @code: schema.do.mas_async_jobs.alter_table_add_column_schedule_id | @plane: do | @table: mas_async_jobs | @kind: schema
ALTER TABLE mas_async_jobs ADD COLUMN schedule_id TEXT;
--> statement-breakpoint
-- @code: schema.do.mas_async_jobs.alter_table_add_column_attempts_json | @plane: do | @table: mas_async_jobs | @kind: schema
ALTER TABLE mas_async_jobs ADD COLUMN attempts_json TEXT;
--> statement-breakpoint
-- @code: schema.do.mas_async_jobs.alter_table_add_column_stage | @plane: do | @table: mas_async_jobs | @kind: schema
ALTER TABLE mas_async_jobs ADD COLUMN stage TEXT;
--> statement-breakpoint
-- @code: schema.do.mas_async_jobs.alter_table_add_column_stuck_alerted_at | @plane: do | @table: mas_async_jobs | @kind: schema
ALTER TABLE mas_async_jobs ADD COLUMN stuck_alerted_at TEXT;
--> statement-breakpoint
-- @code: schema.do.mas_async_jobs.alter_table_add_column_trigger | @plane: do | @table: mas_async_jobs | @kind: schema
ALTER TABLE mas_async_jobs ADD COLUMN trigger TEXT;
--> statement-breakpoint
-- @code: schema.do.mas_async_jobs.alter_table_add_column_triggered_by | @plane: do | @table: mas_async_jobs | @kind: schema
ALTER TABLE mas_async_jobs ADD COLUMN triggered_by TEXT;
--> statement-breakpoint
-- @code: schema.do.mas_data_captures.alter_table_add_column_failure_kind | @plane: do | @table: mas_data_captures | @kind: schema
ALTER TABLE mas_data_captures ADD COLUMN failure_kind TEXT;
--> statement-breakpoint
-- @code: schema.do.mas_data_captures.alter_table_add_column_failure_message | @plane: do | @table: mas_data_captures | @kind: schema
ALTER TABLE mas_data_captures ADD COLUMN failure_message TEXT;
--> statement-breakpoint
-- @code: schema.do.mas_data_provider_routes.alter_table_add_column_min_tier | @plane: do | @table: mas_data_provider_routes | @kind: schema
ALTER TABLE mas_data_provider_routes ADD COLUMN min_tier TEXT NOT NULL DEFAULT 'freemium';
--> statement-breakpoint
-- @code: schema.do.mas_iv_history.alter_table_add_column_broker | @plane: do | @table: mas_iv_history | @kind: schema
ALTER TABLE mas_iv_history ADD COLUMN broker TEXT NOT NULL DEFAULT 'etrade';
--> statement-breakpoint
-- @code: schema.do.mas_opportunity_scans.alter_table_add_column_async_job_id | @plane: do | @table: mas_opportunity_scans | @kind: schema
ALTER TABLE mas_opportunity_scans ADD COLUMN async_job_id TEXT;
--> statement-breakpoint
-- @code: schema.do.mas_opportunity_scans.alter_table_add_column_schedule_id | @plane: do | @table: mas_opportunity_scans | @kind: schema
ALTER TABLE mas_opportunity_scans ADD COLUMN schedule_id TEXT;
--> statement-breakpoint
-- @code: schema.do.mas_opportunity_scans.alter_table_add_column_user_login | @plane: do | @table: mas_opportunity_scans | @kind: schema
ALTER TABLE mas_opportunity_scans ADD COLUMN user_login TEXT;
--> statement-breakpoint
-- @code: schema.do.mas_opportunity_scans.alter_table_add_column_workflow_id | @plane: do | @table: mas_opportunity_scans | @kind: schema
ALTER TABLE mas_opportunity_scans ADD COLUMN workflow_id TEXT;
--> statement-breakpoint
-- @code: schema.do.mas_report_confirmations.alter_table_add_column | @plane: do | @table: mas_report_confirmations | @kind: schema | @params: column,type
ALTER TABLE mas_report_confirmations ADD COLUMN ${column} ${type};
--> statement-breakpoint
-- @code: schema.do.mas_policy_verdicts.alter_table_add_column_broker | @plane: do | @table: mas_policy_verdicts | @kind: schema
ALTER TABLE mas_policy_verdicts ADD COLUMN broker TEXT;
--> statement-breakpoint
-- @code: schema.do.mas_policy_verdicts.alter_table_add_column_account_type | @plane: do | @table: mas_policy_verdicts | @kind: schema
ALTER TABLE mas_policy_verdicts ADD COLUMN account_type TEXT;
--> statement-breakpoint
-- @code: schema.do.mas_policy_verdicts.alter_table_add_column_account_id | @plane: do | @table: mas_policy_verdicts | @kind: schema
ALTER TABLE mas_policy_verdicts ADD COLUMN account_id TEXT;
--> statement-breakpoint
-- @code: schema.do.mas_policy_verdicts.alter_table_add_column_binding_scope | @plane: do | @table: mas_policy_verdicts | @kind: schema
ALTER TABLE mas_policy_verdicts ADD COLUMN binding_scope TEXT;
--> statement-breakpoint
-- @code: schema.do.mas_policy_verdicts.alter_table_add_column_binding_source | @plane: do | @table: mas_policy_verdicts | @kind: schema
ALTER TABLE mas_policy_verdicts ADD COLUMN binding_source TEXT;
--> statement-breakpoint
-- @code: schema.do.mas_reports.alter_table_add_column | @plane: do | @table: mas_reports | @kind: schema | @params: TABLE,column,type
ALTER TABLE ${TABLE} ADD COLUMN ${column} ${type};
--> statement-breakpoint
-- @code: schema.index.mas_reports.drop_index_idx_mas_reports_generation | @plane: do | @table: mas_reports | @kind: schema | @index: idx_mas_reports_generation | @params: TABLE
DROP INDEX idx_${TABLE}_generation;
--> statement-breakpoint
-- @code: schema.do.stock_copilot_activity.alter_table_add_column_critic_verdict_json | @plane: do | @table: stock_copilot_activity | @kind: schema
ALTER TABLE stock_copilot_activity ADD COLUMN critic_verdict_json TEXT;
--> statement-breakpoint
-- @code: schema.do.stock_copilot_activity.alter_table_add_column_mode | @plane: do | @table: stock_copilot_activity | @kind: schema
ALTER TABLE stock_copilot_activity ADD COLUMN mode TEXT;
--> statement-breakpoint
-- @code: schema.do.stock_copilot_activity.alter_table_add_column_session | @plane: do | @table: stock_copilot_activity | @kind: schema
ALTER TABLE stock_copilot_activity ADD COLUMN session TEXT;
--> statement-breakpoint
-- @code: schema.do.stock_copilot_positions.alter_table_add_column_entry_order_type | @plane: do | @table: stock_copilot_positions | @kind: schema
ALTER TABLE stock_copilot_positions ADD COLUMN entry_order_type TEXT;
--> statement-breakpoint
-- @code: schema.do.stock_copilot_positions.alter_table_add_column_entry_session | @plane: do | @table: stock_copilot_positions | @kind: schema
ALTER TABLE stock_copilot_positions ADD COLUMN entry_session TEXT;
--> statement-breakpoint
-- @code: schema.do.usage_events.alter_table_add_column_tenant_id | @plane: do | @table: usage_events | @kind: schema
ALTER TABLE usage_events ADD COLUMN tenant_id TEXT;
--> statement-breakpoint
-- @code: seed.route.orchestrator_migration.insert_or_replace | @plane: do | @table: orchestrator_migration | @kind: seed | @params: table,cols,placeholders
INSERT OR REPLACE INTO ${table} (${cols}) VALUES (${placeholders});
--> statement-breakpoint
-- @code: schema.do.job_stage_events.alter_table_add_column_stage_status | @plane: do | @table: job_stage_events | @kind: schema
ALTER TABLE job_stage_events ADD COLUMN stage_status TEXT;
--> statement-breakpoint
-- @code: schema.do.job_stage_events.alter_table_add_column_duration_ms | @plane: do | @table: job_stage_events | @kind: schema
ALTER TABLE job_stage_events ADD COLUMN duration_ms INTEGER;
--> statement-breakpoint
-- @code: schema.do.job_stage_events.alter_table_add_column_unit_count | @plane: do | @table: job_stage_events | @kind: schema
ALTER TABLE job_stage_events ADD COLUMN unit_count INTEGER;
--> statement-breakpoint
-- @code: schema.do.job_stage_events.alter_table_add_column_failed_unit_count | @plane: do | @table: job_stage_events | @kind: schema
ALTER TABLE job_stage_events ADD COLUMN failed_unit_count INTEGER;
--> statement-breakpoint
-- @code: schema.do.job_stage_events.alter_table_add_column_result_ref | @plane: do | @table: job_stage_events | @kind: schema
ALTER TABLE job_stage_events ADD COLUMN result_ref TEXT;
--> statement-breakpoint
-- @code: schema.do.job_stage_events.alter_table_add_column_definition_version | @plane: do | @table: job_stage_events | @kind: schema
ALTER TABLE job_stage_events ADD COLUMN definition_version INTEGER;
--> statement-breakpoint
-- @code: schema.do.job_stage_events.alter_table_add_column_tenant_id | @plane: do | @table: job_stage_events | @kind: schema
ALTER TABLE job_stage_events ADD COLUMN tenant_id TEXT;
--> statement-breakpoint
-- @code: schema.orm.mas_trades.alter_table_add_column_broker | @plane: orm | @table: mas_trades | @kind: schema
ALTER TABLE mas_trades ADD COLUMN broker TEXT;
--> statement-breakpoint
-- @code: schema.orm.mas_trades.alter_table_add_column_price_source | @plane: orm | @table: mas_trades | @kind: schema
ALTER TABLE mas_trades ADD COLUMN price_source TEXT;
--> statement-breakpoint
-- @code: schema.orm.mas_trades.alter_table_add_column_mode | @plane: orm | @table: mas_trades | @kind: schema
ALTER TABLE mas_trades ADD COLUMN mode TEXT;
--> statement-breakpoint
-- @code: schema.orm.mas_trades.alter_table_add_column_stop_price | @plane: orm | @table: mas_trades | @kind: schema
ALTER TABLE mas_trades ADD COLUMN stop_price REAL;
--> statement-breakpoint
-- @code: schema.orm.mas_trades.alter_table_add_column_time_in_force | @plane: orm | @table: mas_trades | @kind: schema
ALTER TABLE mas_trades ADD COLUMN time_in_force TEXT;
--> statement-breakpoint
-- @code: schema.orm.mas_trades.alter_table_add_column_account_type | @plane: orm | @table: mas_trades | @kind: schema
ALTER TABLE mas_trades ADD COLUMN account_type TEXT;
--> statement-breakpoint
-- @code: schema.orm.mas_trades.alter_table_add_column_account_id | @plane: orm | @table: mas_trades | @kind: schema
ALTER TABLE mas_trades ADD COLUMN account_id TEXT;
--> statement-breakpoint
-- @code: schema.orm.mas_trades.alter_table_add_column_binding_scope | @plane: orm | @table: mas_trades | @kind: schema
ALTER TABLE mas_trades ADD COLUMN binding_scope TEXT;
--> statement-breakpoint
-- @code: schema.orm.mas_trades.alter_table_add_column_binding_source | @plane: orm | @table: mas_trades | @kind: schema
ALTER TABLE mas_trades ADD COLUMN binding_source TEXT;
--> statement-breakpoint
-- @code: schema.do.job_analyzed_datasets.drop_table | @plane: do | @table: job_analyzed_datasets | @kind: schema
DROP TABLE IF EXISTS job_analyzed_datasets;
--> statement-breakpoint
-- @code: schema.do.job_delivery_datasets.drop_table | @plane: do | @table: job_delivery_datasets | @kind: schema
DROP TABLE IF EXISTS job_delivery_datasets;
--> statement-breakpoint
-- @code: schema.do.job_enriched_datasets.drop_table | @plane: do | @table: job_enriched_datasets | @kind: schema
DROP TABLE IF EXISTS job_enriched_datasets;
--> statement-breakpoint
-- @code: schema.do.job_generated_datasets.drop_table | @plane: do | @table: job_generated_datasets | @kind: schema
DROP TABLE IF EXISTS job_generated_datasets;
--> statement-breakpoint
-- @code: schema.do.job_pipeline_artifacts.drop_table | @plane: do | @table: job_pipeline_artifacts | @kind: schema
DROP TABLE IF EXISTS job_pipeline_artifacts;
--> statement-breakpoint
-- @code: schema.do.job_pipeline_instances.drop_table | @plane: do | @table: job_pipeline_instances | @kind: schema
DROP TABLE IF EXISTS job_pipeline_instances;
--> statement-breakpoint
-- @code: schema.do.job_pipeline_definitions.drop_table | @plane: do | @table: job_pipeline_definitions | @kind: schema
DROP TABLE IF EXISTS job_pipeline_definitions;
--> statement-breakpoint
-- @code: schema.do.job_pipeline_definition_versions.drop_table | @plane: do | @table: job_pipeline_definition_versions | @kind: schema
DROP TABLE IF EXISTS job_pipeline_definition_versions;
--> statement-breakpoint
-- @code: schema.do.screen_run_locks.drop_table | @plane: do | @table: screen_run_locks | @kind: schema
DROP TABLE IF EXISTS screen_run_locks;
--> statement-breakpoint
-- @code: schema.sdk.cf_ai_chat_agent_messages.drop_table | @plane: do | @table: cf_ai_chat_agent_messages | @kind: schema
DROP TABLE cf_ai_chat_agent_messages;
--> statement-breakpoint
-- @code: seed.do.job_pipeline_definition_versions.backfill | @plane: do | @table: job_pipeline_definition_versions | @kind: seed
INSERT OR IGNORE INTO job_pipeline_definition_versions (job_id, version, definition_json, updated_at) SELECT job_id, version, definition_json, updated_at FROM job_pipeline_definitions;
--> statement-breakpoint
-- @code: schema.orm.mas_events.alter_table_add_column_previous_event_hash | @plane: orm | @table: mas_events | @kind: schema
ALTER TABLE mas_events ADD COLUMN previous_event_hash TEXT;
--> statement-breakpoint
-- @code: schema.orm.mas_events.alter_table_add_column_event_hash | @plane: orm | @table: mas_events | @kind: schema
ALTER TABLE mas_events ADD COLUMN event_hash TEXT;
--> statement-breakpoint
-- @code: schema.orm.mas_events.alter_table_add_column_platform_id | @plane: orm | @table: mas_events | @kind: schema
ALTER TABLE mas_events ADD COLUMN platform_id TEXT;
--> statement-breakpoint
-- @code: schema.orm.mas_events.alter_table_add_column_tenant_id | @plane: orm | @table: mas_events | @kind: schema
ALTER TABLE mas_events ADD COLUMN tenant_id TEXT;
--> statement-breakpoint
-- @code: schema.orm.mas_events.alter_table_add_column_principal_id | @plane: orm | @table: mas_events | @kind: schema
ALTER TABLE mas_events ADD COLUMN principal_id TEXT;
--> statement-breakpoint
-- @code: schema.orm.mas_events.alter_table_add_column_correlation_id | @plane: orm | @table: mas_events | @kind: schema
ALTER TABLE mas_events ADD COLUMN correlation_id TEXT;
--> statement-breakpoint
-- @code: schema.orm.mas_events.alter_table_add_column_trace_id | @plane: orm | @table: mas_events | @kind: schema
ALTER TABLE mas_events ADD COLUMN trace_id TEXT;
--> statement-breakpoint
-- @code: schema.orm.mas_transactions.alter_table_add_column_tenant_id | @plane: orm | @table: mas_transactions | @kind: schema
ALTER TABLE mas_transactions ADD COLUMN tenant_id TEXT;

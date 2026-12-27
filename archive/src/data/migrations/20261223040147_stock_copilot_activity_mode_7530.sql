-- @deprecated superseded-by: src/data/migrations/20261226214246_baseline_8399.sql
-- Issue #7530 DO-exit — stock_copilot_activity mode/critic columns.
-- The D1 surface adapter (src/supra/suprakno/adapters/
-- d1StockCopilotSurfaceAdapter.ts) writes `mode` and
-- `critic_verdict_json` (the DO table carried both via
-- do_legacy_compat alters), but the pre-deployed D1 schema
-- (0000_initial_schema) has neither, so every D1 activity append
-- fails on a fresh/migrated DB. Additive nullable columns only;
-- no data migration/copy (existing rows keep NULL mode/verdict).
ALTER TABLE `stock_copilot_activity` ADD COLUMN `mode` text;--> statement-breakpoint
ALTER TABLE `stock_copilot_activity` ADD COLUMN `critic_verdict_json` text;

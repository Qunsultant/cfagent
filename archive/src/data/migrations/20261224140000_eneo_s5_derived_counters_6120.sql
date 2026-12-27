-- @deprecated superseded-by: src/data/migrations/20261226214246_baseline_8399.sql
-- ENEO S5 (#6120): derived counters are computed, never stored (3NF).
ALTER TABLE mas_options_chain_cache DROP COLUMN contract_count;
--> statement-breakpoint
ALTER TABLE research_runs DROP COLUMN ideas_count;

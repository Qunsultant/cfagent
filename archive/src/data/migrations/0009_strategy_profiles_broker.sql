-- @deprecated superseded-by: src/data/migrations/20261226214246_baseline_8399.sql
ALTER TABLE `mas_strategy_profiles` ADD COLUMN `broker` TEXT NOT NULL DEFAULT 'etrade';

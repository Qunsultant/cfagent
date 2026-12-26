-- @deprecated superseded-by: src/data/migrations/20261226214246_baseline_8399.sql
-- Issue #8015 — preset scope: system defaults + user clones in the
-- ONE D1 ledger. Existing rows are user presets (the default);
-- system rows are seeded from the SupraReg catalogue definitions.
ALTER TABLE `mas_screener_presets` ADD COLUMN `scope` TEXT NOT NULL DEFAULT 'user';--> statement-breakpoint
ALTER TABLE `mas_screener_presets` ADD COLUMN `cloned_from` TEXT;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_mas_screener_presets_scope` ON `mas_screener_presets` (`scope`);

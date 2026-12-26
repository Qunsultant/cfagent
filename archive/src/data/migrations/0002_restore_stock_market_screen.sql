-- @deprecated superseded-by: src/data/migrations/20261226214246_baseline_8399.sql
-- Issue #7654: migration is DDL-only. Seed rows moved to the one
-- seeding mechanism (SupraReg owns, SupraFlo executes, smart seeding,
-- verified counts): src/supra/suprareg/core/seedRows.ts +
-- src/supra/supraflo/core/seeding/seedingJob.ts. No INSERT/UPDATE/
-- DELETE in migrations (pin: tests/seeding_one_place_7654.test.ts).
SELECT 1;
-- archived-from: archive/src/data/migrations/0002_restore_stock_market_screen.sql

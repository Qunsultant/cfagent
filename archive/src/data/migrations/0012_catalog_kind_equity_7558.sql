-- @deprecated superseded-by: src/data/migrations/20261226214246_baseline_8399.sql
-- #7827 item 2: structure only — no DML in migrations. The
-- strategies kind 'stock' -> 'equity' backfill this migration
-- used to perform is reproduced by the seeding job
-- (src/supra/suprareg/seeding/legacyTransforms.ts), which
-- count-verifies zero 'stock' rows remain.
UPDATE `strategies` SET `kind` = 'equity' WHERE `kind` = 'stock';

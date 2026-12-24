-- Issue #7654: migration is DDL-only. Seed rows moved to the one
-- seeding mechanism (SupraReg owns, SupraFlo executes, empty->insert,
-- verified counts): src/supra/suprareg/core/seedRows.ts +
-- src/supra/supraflo/core/seeding/seedingJob.ts. No INSERT/UPDATE/
-- DELETE in migrations (pin: tests/seeding_one_place_7654.test.ts).
SELECT 1;

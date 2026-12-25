### Added

- **ENEO S7 clean semantics (#8436):** `cleanDatabase` in `src/data/cleanDatabase.ts` — drop all tables incl. `__drizzle_migrations`, recreate via Drizzle Kit migration SQL in journal order, FK check zero, counts returned. Reseed via SupraFlo smart-seeding. #CDO-mha7

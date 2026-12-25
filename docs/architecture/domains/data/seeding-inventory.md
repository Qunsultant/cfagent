# Seeding inventory — issue #7654 (supersedes #7523 actuals)

One seeding place: SupraReg owns the mechanism
(`src/supra/suprareg/core/seedMechanism.ts`), SupraFlo executes
it on R2 (`supraflo-seeding`), migration is Drizzle Kit
migrate only (`suprapod-migration` removed #8439). Empty table -> insert ->
verified persisted count; never upsert. Startup gate:
migration -> seeding -> serve, every target incl. Docker.

## What the seeding job writes, per run (fresh empty DB)

| Area | Rows (first run) | Source |
|---|---|---|
| spine (tenants/platforms/users/quotas/products/referral/schedules) | 38 | `src/supra/suprareg/core/seedRows.ts` |
| `agent_data_providers` | 5 | `src/supra/supratap/seeds/providers.ts` |
| `agent_data_provider_routes` | 5 | `src/supra/suprareg/core/capabilityRoutes.ts` |
| `job_pipeline_definitions` (+ versions) | 53 | `src/supra/supraflo/seeds/catalogueDefinitions.ts` (51 catalogue + seeding + clean-reseed #8436 jobs; migration job removed #8439) |
| `job_run_records` | 1 | ledger row for the run itself |

A second run inserts **0** seed rows (non-empty areas skip).

Migration files carry no INSERT/UPDATE/DELETE statements
(pin: `tests/seeding_one_place_7654.test.ts`); the generated
seed SQL and its generator are retired.

## Seed areas (SupraReg)

| Seed area | Rows | Table |
|---|---|---|
| providers | 5 | `agent_data_providers` |
| capabilityRoutes | 5 | `agent_data_provider_routes` |
| spine | 38 | tenants/platforms/users/quotas/products/referral/schedules |
| feedJobs (catalogue) | 53 | `job_pipeline_definitions` |

Registered in `src/supra/suprareg/core/seedAreas.ts` (`SEED_AREAS`),
one logical name per seed area.

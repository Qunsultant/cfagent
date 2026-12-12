# Seeding inventory — issue #7523

Verified actuals for the one seeding place (supratap-SW-1). The issue body
claimed 12 tables / 39 rows; the verified actuals are **5 tables /
39 rows** — the row count reconciles exactly, the table count does
not (only 5 tables are written; no other table receives seed rows).

## What the seeding job writes, per run (fresh DB)

| Table | Rows (first run) | Source |
|---|---|---|
| `agent_data_providers` | 5 | `src/supra/supratap/seeds/providers.ts` (`DEFAULT_PROVIDER_SEEDS`: etrade, public, yahoo, nasdaq, alpaca) |
| `agent_data_provider_routes` | 5 | `src/supra/supratap/seeds/capabilityRoutes.ts` (`DEFAULT_CAPABILITY_ROUTES`) |
| `job_pipeline_definitions` | 14 | 13 feed definitions from `src/supra/supratap/seeds/feedJobs.ts` (`FEED_JOB_SEEDS`) + 1 self-definition (`supraflo-seeding`) |
| `job_pipeline_definition_versions` | 14 | Append-only history: one version row per definition write (`saveDefinition` writes the pointer row + the version row) |
| `job_run_records` | 1 | The SupraRec ledger row for the run itself (`runRecorder.recordRun`) |
| **Total** | **39** | |

A second run writes **0 seed rows** (idempotent: providers/routes
insert missing only; definitions re-saved at the same version only
when changed) plus 1 new `job_run_records` row for that run.

On a DB where migration 0007 already applied with the retired jobs
(the pre-#7523 52-row form), the drift read additionally re-saves each retired-live
row with its schedule disabled: one pointer update + one new version
row per retired job (15 max). That is drift repair, not seeding.

## What it does NOT write

- `unified_schedules` — the seed job defines the seeding job's own
  definition (with its monthly schedule) but does not create schedule
  rows; SupraTik registration owns schedule rows. The "39th row" in
  the issue body is the `job_run_records` ledger row, not a schedule
  row.
- No other table. The "12 tables" claim does not verify: the seed
  job touches exactly the 5 tables above (verified by reading
  `runSeedingJob` + `saveDefinition` + `recordRun`).

## Migration 0007 (the deploy-time DDL path for the same rows)

`src/data/migrations/0007_job_definition_seeds.sql` is generated, never
hand-edited (`node scripts/ci/generate-job-definition-seeds.mjs`).
It seeds **52** `job_pipeline_definitions` rows + **52**
`job_pipeline_definition_versions` rows + **2** `users` rows (the
`system` user under `primary` and `iros`) — 106 inserts, verified
against the checked-in file 2026-12-11. Regenerated in this PR it
was 52 definitions and stays 52: minus the 15 retired
fixed-universe feed jobs, plus 15 (the 4 `pipe:*` feedsrc chains,
4 deliver jobs, `supraflo-seeding`, and 6 ops jobs —
autopilot-monthly-evaluation, daily-qa-sweep, daily-social-post,
resource-cap-alert, resource-daily-rollup,
resource-dashboard-comparison). An earlier draft of this section
said 37, counting only the removals. The seed
job's 14 definitions must match the corresponding 14 of those 52
rows — pinned by `tests/job_definition_seeds_7146.test.ts` ("the
checked-in seed SQL inserts every seeded id into both definition
tables" + "the seed SQL applies and satisfies the definition FKs").

## Seed areas (SupraReg)

| Seed area | Rows | Table |
|---|---|---|
| providers | 5 | `agent_data_providers` |
| capabilityRoutes | 5 | `agent_data_provider_routes` |
| feedJobs | 13 | `job_pipeline_definitions` |
| seedingJob | 1 | `job_pipeline_definitions` |

Registered in `src/supra/suprareg/core/seedAreas.ts` (`SEED_AREAS`),
one logical name per seed area.

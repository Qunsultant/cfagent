# Seeding inventory — issue #7654 (supersedes #7523 actuals)

One seeding place: SupraReg owns the mechanism
(`src/supra/suprareg/core/seedMechanism.ts`), SupraFlo executes
it on R2 (`supraflo-seeding`), migration is Drizzle Kit
migrate only (`suprapod-migration` removed #8439). Empty table -> insert ->
verified persisted count; never upsert. Startup gate:
migration -> seeding -> serve, every target incl. Docker.

## What the seeding job writes, per run (fresh empty DB)

| Area                                                               | Rows (first run) | Source                                                                                                                             |
| ------------------------------------------------------------------ | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| spine (tenants/platforms/users/quotas/products/referral/schedules) | 38               | `src/supra/suprareg/core/seedRows.ts`                                                                                              |
| `agent_data_providers`                                             | 9                | `src/supra/supratap/seeds/providers.ts`                                                                                            |
| `agent_data_provider_routes`                                       | 5                | `src/supra/suprareg/core/capabilityRoutes.ts`                                                                                      |
| `job_pipeline_definitions` (+ versions)                            | 53               | `src/supra/supraflo/seeds/catalogueDefinitions.ts` (51 catalogue + seeding + clean-reseed #8436 jobs; migration job removed #8439) |
| `job_run_records`                                                  | 1                | ledger row for the run itself                                                                                                      |

A second run inserts **0** seed rows (non-empty areas skip).

Migration files carry no INSERT/UPDATE/DELETE statements
(pin: `tests/seeding_one_place_7654.test.ts`); the generated
seed SQL and its generator are retired.

## Seed areas (SupraReg)

| Seed area            | Rows | Table                                                      |
| -------------------- | ---- | ---------------------------------------------------------- |
| providers            | 9    | `agent_data_providers`                                     |
| capabilityRoutes     | 5    | `agent_data_provider_routes`                               |
| spine                | 38   | tenants/platforms/users/quotas/products/referral/schedules |
| feedJobs (catalogue) | 53   | `job_pipeline_definitions`                                 |

Provisioning consumes the generated seed index
(`src/supra/suprareg/seeding/seedIndex.generated.ts`, #7827 item 4):
seed sets `suprareg-seeds` (spine + capability routes),
`supraset-seeds` (global settings defaults, smart-seeded with
provenance into `agent_mcp_settings`), `supratap-seeds`
(providers/brokers + feed jobs + universes), `suprares-seeds`
(99 catalog file definitions, validated + count-verified),
`suprapub-seeds` (deliver definitions), `suprapod-seeds`
(migration definition), and `supraflo-seeds` (53 job definitions)
run dependencies-first; an index entry with no
provisioning handler refuses by name. The hand-maintained
`seedAreas.ts` registry is deleted. Startup dispatches the
migration and seeding jobs through the pipeline door (recorded
stages + ledger), never direct calls.

Migrations are structure-only: no DML in any migration file,
gate-refused by name. No data migration (owner ruling
2026-12-28, #9035): no `*_legacy` tables, no legacy transforms,
no INSERT..SELECT/backfill; canonical seed only, history
restarts. Existing volumes carrying legacy tables recover by
dropping them in apply-baseline recover() and adopting the
journal; non-legacy divergence fails closed by name. Every seed area smart-seeds
(#7827 item 5) through the one planner against one-table
provenance (`seed_hash`/`seed_version`/`operator_modified` on
each seed-area table): operator rows preserved, seed-owned
rows updated, removed seed rows deleted (definitions
schedule-disabled, append-only history).

## Seed singularity (#7827 item 1, partial — remainder filed)

One definition each, derived projections elsewhere (pin:
`tests/seed_singularity_7827.test.ts`):

- Providers/brokers: `src/supra/supratap/seeds/providers.ts`
  (9 providers, 5 brokers incl. registered-only brokers;
  seed rows, catalogue pickers, contract ids/kinds, tenant
  identities, client labels all derived).
- Universes: `src/supra/supratap/seeds/universes.ts` (22 =
  11 index/listings + 11 sectors, kind/source metadata, one
  picker; universe is a run input).
- Feed jobs: `src/supra/supratap/seeds/feedJobs.ts` (13);
  job picker derived. Job definitions: SupraFlo seeds
  (53 seeded; SupraFlo executes, SupraTik schedules).
- Strategies/patterns: SupraRes seeds + assets (99 definitions;
  75 strategies, 3 patterns; pickers derived; screener surface
  untouched).
- Capability routes: SupraReg core bindings (5 seeded;
  catalogue derived, unseeded route claims deleted).
- Seed homes registered: 7 of 34 capabilities. Remaining
  duplicate homes and unregistered capabilities are filed as
  #7827 sub-issues, not claimed done.

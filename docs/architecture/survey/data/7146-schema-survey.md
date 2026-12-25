---
type: survey
status: snapshot
domains: [data]
capabilities: [SupraRes]
issue: "#7146"
adr: []
---

# Schema survey — #7146 live stock-screen failure (report only, no fix)

Surveyed 2026-12-10 ~00:30 EST against latest main, Qunsultant/cfagent.
Question: what do the tables need, and which FKs fail for a run-scoped chain id as
`job_id` and for the `sweep-stale-async-jobs` ledger row?

## Sources (main)

- `src/data/migrations/meta/_journal.json` — 6 entries, dialect sqlite:
  `0000_initial_schema`, `0001_seeds`, `0002_restore_stock_market_screen`,
  `0003_schedule_tick_history`, `0004_spine_default_parents`, `0005_useful_princess_powerful`.
- `src/data/migrations/0000_initial_schema.sql` (3119 lines) — consolidated DDL.
  It contains the #6115 referential spine (the FKs the Drizzle source attributes
  to #6115 / old migration 0109; the consolidated SQL carries no issue-number
  comment). This file is the DDL the migration runner applies to D1.
- `src/data/migrations/0001_seeds.sql` (70 lines), `0002_restore_stock_market_screen.sql`
  (2 lines), `0003_schedule_tick_history.sql` (10 lines),
  `0004_spine_default_parents.sql` (4 lines), `0005_useful_princess_powerful.sql` (5 lines).
- `src/data/drizzleSchema.ts` (5238 lines) — cross-check; every FK below matches
  the SQL. Drizzle comments explicitly cite #6115 as the FK-spine origin.

## 1. Schema map — tables the screener job writes to, and their FKs

All line numbers are in `src/data/migrations/0000_initial_schema.sql` unless noted
as Drizzle (`src/data/drizzleSchema.ts`).

### Parent tables

| Table | PK | FKs of its own | Rows created by seeds (0000–0005) |
|---|---|---|---|
| `tenants` (SQL 3033–3039; Drizzle 1008) | `id` | none | `iros` (0001), `primary` (0004) |
| `platforms` (SQL 2813–2819; Drizzle 1002) | `id` | none | `supralab` (0001), `cfagent` (0004) |
| `users` (SQL 3104–3112; Drizzle 1015) | (`tenant_id`, `user_login`) | none | NONE |
| `job_pipeline_definitions` (SQL 1830–1837; Drizzle 3278) | `job_id` | none | NONE |
| `job_pipeline_definition_versions` (SQL 1819–1828; Drizzle 3302) | `id` | `job_id` → `job_pipeline_definitions(job_id)` (SQL 1825) | NONE (0001 only copies FROM definitions, which is empty) |
| `agent_report_identities` (SQL 1124–1130; Drizzle 1046) | (`tenant_id`, `report_id`) | none | NONE |
| `iaaa_sessions` (SQL 1682–1695; Drizzle 381) | `id` | none | NONE (created at sign-in) |
| `unified_schedules` (SQL 3040–3056; Drizzle 214) | `id` | `tenant_id` → `tenants(id)` (3054); (`tenant_id`,`owner_login`) → `users` (3055) | 7 rows (0001) + `36T9yF2WQ` (0002) |
| `agent_async_jobs` (SQL 60–90; Drizzle 3624) | `job_id` | `parent_job_id` → self | NONE |
| `agent_data_providers` | `id` | — | NONE |
| `job_pipeline_artifacts` (SQL 1811–1817) | `id` | none | n/a (write table, no FKs) |

### Write tables (what the job inserts, and what each insert needs)

**`job_pipeline_instances`** (SQL 1838–1861; Drizzle 3315–3341) — 3 FKs:
1. `run_schedule_id` → `unified_schedules(id)` (SQL 1857)
2. `run_async_job_id` → `agent_async_jobs(job_id)` (SQL 1858)
3. (`job_id`, `run_definition_version`) → `job_pipeline_definition_versions(job_id, version)`
   (SQL 1859), named `fk_job_pipeline_instances_def_version` (Drizzle 3340)

**`job_run_records`** (SQL 1864–1916; Drizzle 3419–3498) — 5 FKs:
1. `job_id` → `job_pipeline_definitions(job_id)` (SQL 1911; Drizzle 3422)
2. `tenant_id` → `tenants(id)` (SQL 1912; Drizzle: "S1 FK-spine column (#6115)")
3. `platform_id` → `platforms(id)` (SQL 1913; Drizzle: "S1 FK-spine column (#6115)")
4. `session_id` → `iaaa_sessions(id)` (SQL 1914)
5. (`tenant_id`, `user_id`) → `users(tenant_id, user_login)` (SQL 1915),
   named `fk_job_run_records_user` (Drizzle 3498; "S1 FK-spine column (#6115)")

**`job_stage_events`** (SQL 1925–1948) — 3 FKs:
1. `job_id` → `job_pipeline_definitions(job_id)` (SQL 1945)
2. `tenant_id` → `tenants(id)` (SQL 1946)
3. (`job_id`, `definition_version`) → `job_pipeline_definition_versions(job_id, version)` (SQL 1947)

**`job_pipeline_artifacts`** (SQL 1811–1817) — 0 FKs.

**`job_analyzed_datasets`** (SQL 1724–1743) — 3 FKs: `job_id` → definitions (1736);
`enrich_job_id` → definitions (1737); `source_id` → `agent_data_providers(id)` (1738).
**`job_enriched_datasets`** (SQL 1769–1788) — 3 FKs: `job_id` → definitions (1781);
`feed_job_id` → definitions (1782); `source_id` → providers (1783).
**`job_generated_datasets`** (SQL 1790–1809) — 3 FKs: `job_id` → definitions (1802);
`analyze_job_id` → definitions (1803); `source_id` → providers (1804).
**`job_delivery_datasets`** (SQL 1745–1767) — 4 FKs: `job_id` → definitions (1758);
`generate_job_id` → definitions (1759); `source_id` → providers (1760);
`input_artifact_id` → `job_pipeline_artifacts(id)` (1761).

**`agent_reports`** (SQL 1131–1153) — 2 FKs:
1. (`tenant_id`, `user_login`) → `users(tenant_id, user_login)` (SQL 1151)
2. (`tenant_id`, `report_id`) → `agent_report_identities(tenant_id, report_id)` (SQL 1152)

**`mas_report_confirmations`** (SQL 1101–1116) — 4 FKs:
1. `tenant_id` → `tenants(id)` (SQL 1112)
2. (`tenant_id`, `created_by`) → `users` (SQL 1113)
3. (`tenant_id`, `decided_by`) → `users` (SQL 1114)
4. (`tenant_id`, `report_id`) → `agent_report_identities` (SQL 1115)

## 2. What the seeds actually insert into the parent tables

- `0001_seeds.sql`: `agent_referral_rules`, `agent_free_run_allowances`,
  `agent_approved_free_quotas`, `agent_approved_free_quota_settings`,
  `agent_products`, `agent_referral_code_rules`, `unified_schedules` (7 rows),
  `tenants('iros')`, `platforms('supralab')`, and the copy
  `INSERT INTO job_pipeline_definition_versions ... SELECT ... FROM job_pipeline_definitions`
  (inserts nothing, because `job_pipeline_definitions` is empty).
- `0002_restore_stock_market_screen.sql`: one row, `unified_schedules('36T9yF2WQ')`.
- `0003_schedule_tick_history.sql`: DDL only (`schedule_tick_history`, no FKs).
- `0004_spine_default_parents.sql` (the #7146 fix, 4 lines, the whole file):
  `INSERT OR IGNORE INTO tenants (id, ...) VALUES ('primary', 'real', 'Primary', ...);`
  `INSERT OR IGNORE INTO platforms (id, ...) VALUES ('cfagent', 'cfagent', ...);`
  Nothing else. No users row, no definitions row.
- `0005_useful_princess_powerful.sql`: DDL only (`agent_schedule_loop_settings`, no FKs).
- `0000_initial_schema.sql`: DDL only — zero INSERT statements.

## 3. Parent rows the seed set does NOT create

- `job_pipeline_definitions`: NO rows at all — not for any run-scoped chain id
  (e.g. `screener:manual:NASDAQ100:<timestamp>`), not for `sweep-stale-async-jobs`,
  and not even for the bare definition ids the Dec 5 RCA named as accepted
  (`screener`, `feed`, `research`, `oodares`, `opportunity-hunt`, `goalscr`).
- `job_pipeline_definition_versions`: NO rows at all (consequence of empty definitions).
- `users`: NO rows at all.
- `agent_async_jobs`: NO rows.
- `agent_data_providers`: NO rows.
- `agent_report_identities`: NO rows.
- `iaaa_sessions`: NO rows (runtime-created at sign-in).

## 4. Determination from the schema alone

SQLite enforces an FK only for non-NULL values; a NULL in any column of a
composite FK satisfies it (MATCH SIMPLE). The live errors prove FK enforcement
is ON in the local deployment (that is a runtime fact from the task context,
not derived from the DDL).

### (a) Run-scoped chain id used as `job_id`
(e.g. `screener:manual:NASDAQ100:2026-12-10T05:06:17.573Z`, `run_definition_version` = 1)

**`job_pipeline_instances` insert — CERTAIN FAIL:**
- Composite FK `fk_job_pipeline_instances_def_version`
  (`0000_initial_schema.sql:1859`; Drizzle 3340):
  (`job_id`, `run_definition_version`) → `job_pipeline_definition_versions(job_id, version)`.
  Requires the parent row `job_pipeline_definition_versions(job_id = <chain id>, version = 1)`.
  No such row can exist from the seed set: `job_pipeline_definition_versions`
  is populated only by the 0001 copy from `job_pipeline_definitions`, and
  `job_pipeline_definitions` has zero seed rows.
  Missing parent row: `job_pipeline_definition_versions(<chain id>, 1)` — and,
  transitively, `job_pipeline_definitions(<chain id>)`.

**`job_pipeline_instances` insert — CONDITIONAL:**
- `run_async_job_id` → `agent_async_jobs(job_id)` (SQL 1858): fails unless the
  dispatcher created an `agent_async_jobs` row with `job_id` = the chain id at
  dispatch (a runtime fact; no seed row exists).
- `run_schedule_id` → `unified_schedules(id)` (SQL 1857): passes if bound NULL;
  fails if bound as `""` (no row with `id = ""`).

**`job_run_records` insert for the screener run**
(`job_id` = chain id, `tenant_id` = `primary`, `platform_id` = `cfagent`) — CERTAIN FAIL:
- `job_id` → `job_pipeline_definitions(job_id)` (SQL 1911; Drizzle 3422).
  Requires `job_pipeline_definitions(<chain id>)`. No seed row.
  Missing parent row: `job_pipeline_definitions(<chain id>)`.
- PASSES if 0004 applied: `tenant_id` → `tenants(id)` (SQL 1912) — `primary`
  seeded by 0004; `platform_id` → `platforms(id)` (SQL 1913) — `cfagent`
  seeded by 0004. FAILS if 0004 did not apply.
- CONDITIONAL FAIL: (`tenant_id`, `user_id`) → `users` (SQL 1915,
  `fk_job_run_records_user`): fails if `user_id` is a non-NULL login (no `users`
  rows exist from seeds); passes only if `user_id` is NULL.
- CONDITIONAL: `session_id` → `iaaa_sessions(id)` (SQL 1914): passes if NULL;
  fails if a session id with no matching session row.

**`job_stage_events` (the "stage output"):** the same definitions FKs
(SQL 1945, 1947) fail for the chain id — so stage rows cannot be written
either, which is why collation finds "no stage output".

### (b) `sweep-stale-async-jobs` `job_run_records` row
(`job_id` = `sweep-stale-async-jobs`, `tenant_id` = `primary`,
`platform_id` = `cfagent`, `user_id` = NULL, `session_id` = NULL)

- CERTAIN FAIL: `job_id` → `job_pipeline_definitions(job_id)` (SQL 1911).
  Requires `job_pipeline_definitions('sweep-stale-async-jobs')`. No seed row.
  Missing parent row: `job_pipeline_definitions('sweep-stale-async-jobs')`.
  Assuming 0004 applied, this is the ONLY certain failing FK for this row.
- PASSES if 0004 applied: `tenant_id` (SQL 1912), `platform_id` (SQL 1913).
- PASSES: `session_id` NULL (SQL 1914); (`tenant_id`, `user_id`) with
  `user_id` NULL (SQL 1915, MATCH SIMPLE).

## 5. Why the fix did not cover it — schema-derived

Migration 0004 seeds exactly two parent rows: `tenants('primary')` and
`platforms('cfagent')`. Those satisfy only the `tenant_id` and `platform_id`
FKs. But every table the job writes to ALSO carries a `job_id` FK to
`job_pipeline_definitions` — and, for `job_pipeline_instances` /
`job_stage_events`, a composite FK to `job_pipeline_definition_versions` —
and the seed set creates zero rows in both parent tables. So even on a
database where 0004 applied, any write carrying a run-scoped chain id (or
`sweep-stale-async-jobs`) as `job_id` fails the definitions FK. The fix's
re-scope assumption — that the definition is saved under the chain id at
dispatch — is the only thing that could satisfy these FKs, and it is not
present in the schema or the seeds; it would have to be a runtime write.
Two further unseeded parents stand behind the same writes: `users` (any
non-NULL `user_id` fails `fk_job_run_records_user`) and `agent_data_providers`
(any dataset `source_id` fails its FK). No fix is proposed here, per the task.

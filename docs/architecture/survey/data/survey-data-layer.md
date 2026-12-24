---
type: survey
status: snapshot
domains: [data]
capabilities: []
issue: null
adr: [data/0033]
---

# Data-layer survey — Qunsultant/cfagent

Survey date: 2026-11-17. Tree: `~/workspace/data-model/cfagent-main/` (fresh `main`, read-only; no branches, no edits, nothing filed).
Scope: `src/data/` (catalogues, ports, adapters, ORM, migrations), plus the directly-attached stores (KV, R2, Vectorize, AI Search) and the pin/census tests that guard the model.

## Method and measurement commands

Every count below was recounted from the definitions, not from comments. The commands used:

```sh
cd ~/workspace/data-model/cfagent-main/src/data/schemaComponent
grep -o 'code: "[^"]*"' <file> | sort -u | wc -l        # distinct catalogue codes
grep -o 'code: "[^"]*"' <file> | awk -F. '{print $3}' | sort -u   # distinct tables
grep -o 'kind: "[^"]*"' <file> | sort | uniq -c
grep -o 'plane: "[^"]*"' <file> | sort | uniq -c
grep -o 'form: "[^"]*"' dmlEntries.ts doDmlEntries.ts | sort | uniq -c
grep -c "export const MIGRATION_" src/data/migrationRunner.ts   # 67
grep -o 'sqliteTable("[a-z_0-9]*"' src/data/drizzleSchema.ts | sort -u | wc -l  # 84
ls src/data/*Ports.ts | wc -l            # 164 (incl. create* files)
ls src/data/create*Ports.ts | wc -l      # 69
ls src/data/doSqlite*Adapter.ts | wc -l  # 46
ls src/data/d1*Adapter.ts | wc -l        # 55
ls src/data/inMemory*Adapter.ts | wc -l  # 81
```

`code:`-line counts and `code: "`-quoted counts differ by 1–7 per file (comment mentions, template-literal codes); the numbers below use the quoted distinct-code count, cross-checked against the pin tests in §7. Where a header comment disagrees with the recount, the recount wins and the disagreement is listed in §8.

---

## 1. `src/data/` layout and the schema-component catalogues

`src/data/schemaComponent/` holds 20 files. The registry substrate is:

- `catalogueTypes.ts:16-53` — `CatalogueEntry` (`code`, `plane`, `table`, `constraint?`, `index?`, `statement`, `kind`, `form`, `parameters?`). Code format `<kind>.<plane>.<table>.<action>`, e.g. `schema.do.mas_reports.create_table`. Planes: `d1 | do | orm | index | route` (`catalogueTypes.ts:17`). Kinds: `schema` (DDL) | `seed` (DML seed) | `dml` (D1 builder DML — entries live in the DML catalogue, not the schema catalogue). Forms: `literal` (verbatim) | `parameterized` (`${NAME}` placeholders, e.g. the `mas_reports` `${TABLE}` form).
- `catalogue.ts` — `createCatalogue()` registry (`catalogue.ts:185`) + `validateCatalogueEntry()` (`catalogue.ts:41`): fail-closed — unknown code, duplicate code, kind/plane/table mismatch against the code, or a wrong first verb is rejected at registration, never at execution. `kind: "dml"` is explicitly rejected here (`catalogue.ts:74-81`).
- `statementCodes.ts` — code parsing/validation (`isValidStatementCode`, `statementCodeKind/Plane/Table`).
- `executor.ts` / `dmlExecutor.ts` / `doDmlExecutor.ts` — statement resolution + execution; all three refuse unregistered codes fail-closed (`doDmlExecutor.ts:6`, `dmlExecutor.ts:6`, `executor.ts:5`).
- `equalityHarness.ts`, `recreatePlanner.ts`, `recreateRunner.ts` — P4 schema-reproduction / recreate machinery.
- `index.ts` (24 lines) — barrel. Exports `catalogueTypes`, `statementCodes`, `schemaErrors`, `catalogue`, `dmlCatalogue`, `dmlEntries`, `dmlExecutor`, `d1Catalogue`, `ormCatalogue`, `doCatalogue`, `remainderCatalogue`, `executor`, `recreatePlanner`, `equalityHarness`. It does **not** export `doDmlCatalogue`, `doDmlEntries`, or `doDmlExecutor` (see §8.9).

### 1.1 `doCatalogue.ts` — DO plane (DDL), 103 entries

- Array `DO_CATALOGUE_ENTRIES` at `doCatalogue.ts:54`; `buildDoCatalogue()` at `:1443`; singleton `DO_CATALOGUE` at `:1452`; accessors `doTableSql()` `:1455`, `doIndexSql()` `:1460`, `doStatementSql()` `:1474`.
- **Recount: 103 distinct codes, 0 duplicates** (`grep -o 'code: "[^"]*"' | sort -u` = 103). All `kind: "schema"`. Planes: `do` 66, `index` 37. **66 distinct tables.**
- Header (`doCatalogue.ts:1-52`) claims 103 statements = 66 table + 36 index + 1 unique-index — reconciles with the recount. The 4 `mas_reports` entries are parameterized on `${TABLE}`. Stated scope: the 49 DO adapters + two schema-marker modules delegate here; probed/guarded reconciliation statements (additive-column pattern) and the frozen JobPipeline v1 migration copies stay inline (P3 scope).
- Verb grep caveat: `statement: \`CREATE TABLE` matches only 60 of the 66 table entries — 6 entries carry leading whitespace/newline inside the template literal (see §8.2).

### 1.2 `d1Catalogue.ts` — D1 plane (migrations + seeds), 222 entries

- Array `D1_CATALOGUE_ENTRIES` at `d1Catalogue.ts:57`; `buildD1Catalogue()` at `:3447`; `D1_CATALOGUE` at `:3456`; accessors `d1TableSql()` `:3465`, `d1MigrationSql()` `:3474`.
- **Recount: 222 distinct codes, 0 duplicates.** Kinds: `schema` 211, `seed` 11. All plane `d1`. **101 distinct tables.**
- Verb recount of the 222 statements: 101 `CREATE TABLE`, 52 `CREATE INDEX`, 7 `CREATE UNIQUE INDEX`, 50 `ALTER TABLE`, 1 `DROP TABLE`, 11 seed (7 `INSERT OR IGNORE`, 1 `INSERT INTO`, 3 `UPDATE`). (A raw `grep -c "CREATE TABLE"` returns 105 — 4 are comment mentions.)
- Also in this file: `D1_MIGRATION_CODES: Record<number, readonly string[]>` at `d1Catalogue.ts:2964` (migration number → entry codes), `D1_MIGRATION_VERSIONS` at `:3324` (versions 1–67), `D1_MIGRATION_SQL_SHAPES` at `:3343` (byte-exact assembly deviations), `DEFAULT_D1_MIGRATION_SQL_SHAPE` at `:3336`.
- The `_migrations` bookkeeping table is explicitly NOT catalogued (`d1Catalogue.ts:9`); it is runner infrastructure (see §5).

### 1.3 `ormCatalogue.ts` — ORM + index-schema plane, 26 entries

- Array `ORM_CATALOGUE_ENTRIES` at `ormCatalogue.ts:52`; `buildOrmCatalogue()` at `:449`; `ORM_CATALOGUE` at `:458`; accessors `ormTableSql()` `:461`, `ormAuditChainAlterSql()` `:466`, `ormTransactionTenantAlterSql()` `:479`, `ormIndexSql()` `:486`.
- **Recount: 26 distinct codes, 0 duplicates.** All `kind: "schema"`. Planes: `orm` 16, `index` 10. **16 distinct tables.** Shapes: 13 `CREATE TABLE`, 3 `ALTER TABLE` (2 `mas_events` audit-chain columns, 1 `mas_transactions.tenant_id`), 10 `CREATE INDEX`.
- Covers the 8 shared `mas_*` tables, the 5 ORM-only tables, and the 4 index-schema modules' indexes (3 framework-queue + 3 retention + 1 unified-schedule + 1 job-run-record = 8, plus `idx_promotions_candidate` and `idx_mas_transactions_tenant_id` = 10). The 3 guarded `mas_trades` ALTERs (broker, price_source, mode) are NOT here — they live in the remainder catalogue.

### 1.4 `remainderCatalogue.ts` — long-tail DDL + reconciliations, 57 entries

- Array `REMAINDER_CATALOGUE_ENTRIES` at `remainderCatalogue.ts:85`; `buildRemainderCatalogue()` at `:586`; `REMAINDER_CATALOGUE` at `:595`; accessors `remainderTableSql()` `:598`, `remainderD1TableSql()` `:603`, `remainderFrozenTableSql()` `:608`, `remainderIndexSql()` `:613`, `remainderAlterSql()` `:626`, `remainderStatementSql()` `:643`.
- **Recount: 57 distinct codes, 0 duplicates.** Kinds: `schema` 56, `seed` 1 (the `orchestrator_migration` `INSERT OR REPLACE`, plane `route`). Planes: `do` 47, `orm` 5, `index` 3, `d1` 1, `route` 1. **20 distinct tables.**
- Verb recount (pinned by `tests/schema_component_remainder_catalogue.test.ts:475-477`): 8 `CREATE TABLE`, 2 `CREATE INDEX`, 45 `ALTER TABLE`, plus 1 `DROP` and 1 seed = 57. Holds the generic parameterized ALTER templates (`mas_reports` on `${TABLE}`/`${column}`/`${type}`, 11 columns; `mas_report_confirmations`, 2 columns), the `mas_reports` DROP, and the 2 frozen JobPipeline v1 CREATE copies.

### 1.5 `dmlCatalogue.ts` + `dmlEntries.ts` — D1 DML (builder/fragment/build), 64 runtime entries

- `dmlCatalogue.ts:40-59` — `DmlDb` (Drizzle D1), `DmlOperation = insert | upsert | update | delete | read`, `DmlEntryForm = builder | fragment | build`. `createDmlCatalogue()` at `:217`, `buildDmlCatalogue()` at `:278`, `DML_CATALOGUE` at `:287`.
- `dmlEntries.ts:1039` — `DML_CATALOGUE_ENTRIES` composed of 8 section arrays: `FEED_DATASET_ENTRIES` (6), `INDEX_LIST_ENTRIES` (4), `QUOTE_SOURCE_ENTRIES` (2), `RESOURCE_USAGE_ENTRIES` (2), `RESOURCE_ROLLUP_ENTRIES` (7), `BATCH_ENTRIES` (4), `MARKETPLACE_ENTRIES` (28 generated + 1 literal), `FRAGMENT_ENTRIES` (10).
- **Runtime count: 64 entries.** Source text shows only 43 `code:` lines (36 literal `code: "..."` + 7 template `code: \`dml.d1.${table}...\``); the 7 template codes are generated per marketplace table by `marketplaceTableEntries()` (`dmlEntries.ts:855-937`) for 4 tables (`agent_categories`, `agent_external_ads`, `agent_ads`, `agent_referrals`), i.e. 28 generated + 36 literal = 64. **19 distinct tables.**
- Source-text forms: `builder` 25, `fragment` 10, `build` 8 (7 template lines + 1 literal `agent_ads.increment_all_impressions`). Runtime forms: builder 25, fragment 10, build 29. Runtime operations: read 25, insert 10, update 19, delete 6, upsert 4.
- Forms, per the header (`dmlEntries.ts:1-30`): `builder` = Drizzle thunk (single statement or `db.batch`); `fragment` = a Drizzle `sql` fragment the builder cannot express (counter increment, `excluded.*`); `build` = assembles a whole Drizzle SQL object for a dynamically-shaped query (marketplace repository). One thunk may itself contain `sql`` (resource totals bucket `CAST(ts_ms / ? AS INTEGER)`) — catalogued content, not an inline escape.

### 1.6 `doDmlCatalogue.ts` + `doDmlEntries.ts` — DO DML (repository/template), 81 entries

- `doDmlCatalogue.ts:65-90` — `DoDmlParams`, `DoDmlEntryForm = repository | template`, `DoDmlRepositoryMethod`, `PARAMETERIZED_TABLE = "__table__"` (`:90`). `createDoDmlCatalogue()` at `:332`, `buildDoDmlCatalogue()` at `:422`, `DO_DML_CATALOGUE` at `:431`.
- `doDmlEntries.ts` — `DO_DML_CATALOGUE_ENTRIES`: **81 entries, all literal codes** (`grep -c 'code: "'` = 81). Forms: `repository` 64, `template` 17. Operations: read 42, insert 14, update 9, delete 16. **15 named tables + 10 parameterized `__table__` entries** (the 9 generator templates' + facade browse/count reads' form: one entry per Repository operation, runtime table as a parameter).
- Named tables (entries): `mas_discovery_alerts` 4, `mas_discovery_runs` 6, `mas_discovery_setup_runs` 7, `mas_enrichment_runs` 3, `mas_events` 3, `mas_feed_snapshots` 5, `mas_index_lists` 4, `mas_iv_history` 11, `mas_job_outcomes_meta` 1, `mas_memory` 4, `mas_messages` 2, `mas_opportunity_scans` 8, `mas_settings` 3, `mas_strategy_profiles` 5, `mas_transactions` 5.
- Per the header (`doDmlEntries.ts:1-40`): P6b first tranche = 9 already-templated files, 53 statements; P6c added the ORM-core tables (same catalogue, REUSE — column maps moved to `src/data/ormColumnMaps.ts`); P6d added the route-held DELETEs (`mas_job_outcomes_meta`, `mas_events` template entries). The `orchestratorMigration` INSERT OR REPLACE did NOT join — it stays the P3 remainder seed entry, resolved via `remainderStatementSql`.

### 1.7 Catalogue totals

| Catalogue | File | Entries (recounted) | Tables | Kinds | Planes |
|---|---|---|---|---|---|
| DO DDL | `doCatalogue.ts` | 103 | 66 | schema 103 | do 66, index 37 |
| D1 DDL+seed | `d1Catalogue.ts` | 222 | 101 | schema 211, seed 11 | d1 222 |
| ORM/index DDL | `ormCatalogue.ts` | 26 | 16 | schema 26 | orm 16, index 10 |
| Remainder DDL | `remainderCatalogue.ts` | 57 | 20 | schema 56, seed 1 | do 47, orm 5, index 3, d1 1, route 1 |
| D1 DML | `dmlEntries.ts` | 64 runtime (43 source lines) | 19 | — (ops: read 25, insert 10, update 19, delete 6, upsert 4) | d1 |
| DO DML | `doDmlEntries.ts` | 81 | 15 named + `__table__` | — (ops: read 42, insert 14, update 9, delete 16) | do |
| **Total** | | **553** | | | |

---

## 2. Tables

Union across the four schema catalogues + the two DML entry files + `ormSchema.ts` + `drizzleSchema.ts` + `migrationRunner.ts`: **181 distinct table names**. The full per-table map follows (generated by script; "catalogues" = schema-catalogue planes holding the table's DDL; "DML" = DML entry file; "drizzle" = defined in `drizzleSchema.ts`; "DO/D1 adapter?" = literal table-name mention — or, for D1, drizzle-export-name mention — in an adapter file, approximate, see §8.11; "store home" = D1 and/or DO as stated by the catalogue plane / adapter family).

UNION: 181 distinct tables

| table | catalogues | DML | drizzle | DO adapter? | D1 adapter? | store home |
|---|---|---|---|---|---|---|
| _migrations | - | - | Y | Y | Y | ? |
| agent_ads | d1 | D1 | Y | - | Y | D1 |
| agent_approved_free_quota_counts | d1 | D1 | - | - | Y | D1 |
| agent_approved_free_quota_settings | d1 | - | Y | - | Y | D1 |
| agent_approved_free_quotas | d1 | - | Y | - | Y | D1 |
| agent_async_jobs | d1 | D1 | Y | - | Y | D1 |
| agent_audit_chain | d1 | - | Y | - | Y | D1 |
| agent_audit_policy_actions | d1 | - | Y | - | Y | D1 |
| agent_audit_policy_settings | d1 | - | Y | - | Y | D1 |
| agent_billing_customers | d1 | - | Y | - | Y | D1 |
| agent_billing_policy | d1 | - | Y | - | Y | D1 |
| agent_breaker_state | d1 | - | Y | - | Y | D1 |
| agent_bulk_moves | d1 | - | Y | - | Y | D1 |
| agent_bundle_entitlements | d1 | - | Y | - | Y | D1 |
| agent_bundle_purchases | d1 | D1 | Y | - | Y | D1 |
| agent_calibration_decisions | d1 | - | Y | - | Y | D1 |
| agent_categories | d1 | D1 | Y | - | Y | D1 |
| agent_cfpay_channel_purchases | d1 | - | Y | - | Y | D1 |
| agent_chain_audit | d1 | - | Y | - | Y | D1 |
| agent_chains | d1 | - | Y | - | Y | D1 |
| agent_code_redemption_counts | d1 | D1 | - | - | Y | D1 |
| agent_code_redemptions | d1 | - | Y | - | Y | D1 |
| agent_code_run_balances | d1 | D1 | Y | - | Y | D1 |
| agent_commercial_accounts | d1 | - | Y | - | Y | D1 |
| agent_conformance_cells | d1 | - | - | - | Y | D1 |
| agent_credit_claims | d1 | - | Y | - | Y | D1 |
| agent_credit_redemptions | d1 | - | Y | - | Y | D1 |
| agent_data_captures | d1 | - | Y | - | Y | D1 |
| agent_data_provider_routes | d1 | - | - | - | Y | D1 |
| agent_data_providers | d1 | - | Y | - | Y | D1 |
| agent_dead_letter_records | d1 | - | Y | - | Y | D1 |
| agent_digest_pass_days | d1 | - | Y | - | Y | D1 |
| agent_digest_sends | d1 | - | - | - | Y | D1 |
| agent_digest_subscriber_emails | d1 | - | Y | - | Y | D1 |
| agent_external_ads | d1 | D1 | Y | - | Y | D1 |
| agent_fleet_registry | d1 | - | Y | - | Y | D1 |
| agent_free_access_grants | d1 | - | Y | - | Y | D1 |
| agent_free_run_allowances | d1 | - | Y | - | Y | D1 |
| agent_free_run_counts | d1 | D1 | - | - | Y | D1 |
| agent_governance | d1 | - | Y | - | Y | D1 |
| agent_iv_history | d1 | - | - | - | Y | D1 |
| agent_journal_accounts | d1 | - | Y | - | Y | D1 |
| agent_journal_entries | d1 | - | Y | - | Y | D1 |
| agent_market_edges | d1 | - | - | - | Y | D1 |
| agent_market_nodes | d1 | - | - | - | Y | D1 |
| agent_mesh_eval_results | d1 | - | - | - | Y | D1 |
| agent_mesh_proposals | d1 | - | Y | - | Y | D1 |
| agent_mesh_trace_hops | d1 | - | - | - | Y | D1 |
| agent_native_ledger_rows | d1 | - | Y | - | Y | D1 |
| agent_notification_preferences | d1 | - | Y | - | Y | D1 |
| agent_offer_suppressions | d1 | - | - | - | Y | D1 |
| agent_onboarding_state | d1 | - | Y | - | Y | D1 |
| agent_paid_submissions | d1 | - | Y | - | Y | D1 |
| agent_payment_proof_redemptions | d1 | - | Y | - | Y | D1 |
| agent_price_catalogue | d1 | - | Y | - | Y | D1 |
| agent_price_catalogue_legacy | d1 | - | - | - | Y | D1 |
| agent_product_bundles | d1 | - | Y | - | Y | D1 |
| agent_products | d1 | - | Y | - | Y | D1 |
| agent_profile_idempotency_keys | d1 | - | Y | - | Y | D1 |
| agent_proposal_transitions | d1 | - | Y | - | Y | D1 |
| agent_proposals | d1 | D1 | Y | - | Y | D1 |
| agent_referral_attributions | d1 | - | Y | - | Y | D1 |
| agent_referral_code_rules | d1 | D1 | Y | - | Y | D1 |
| agent_referral_codes | d1 | D1 | Y | - | Y | D1 |
| agent_referral_earnings | d1 | - | Y | - | Y | D1 |
| agent_referral_rules | d1 | - | Y | - | Y | D1 |
| agent_referrals | d1 | D1 | Y | - | Y | D1 |
| agent_refund_policy | d1 | - | Y | - | Y | D1 |
| agent_refunds | d1 | - | Y | - | Y | D1 |
| agent_reports | d1 | - | - | - | Y | D1 |
| agent_runs_pack_balances | d1 | D1 | Y | - | Y | D1 |
| agent_runs_pack_drafts | d1 | - | Y | - | Y | D1 |
| agent_runs_pack_versions | d1 | - | Y | - | Y | D1 |
| agent_shard_jobs | d1 | - | - | - | Y | D1 |
| agent_store_operators | d1 | - | Y | - | Y | D1 |
| agent_subscription_plans | d1 | - | Y | - | Y | D1 |
| agent_subscriptions | d1 | - | Y | - | Y | D1 |
| agent_synthesized_schedules | d1 | - | - | - | Y | D1 |
| agent_tenant_channels | d1 | - | Y | - | Y | D1 |
| agent_tenant_projection_carriers | d1 | - | Y | - | Y | D1 |
| agent_tenant_settings | d1 | - | Y | - | Y | D1 |
| agent_thesis_realizations | d1 | - | - | - | Y | D1 |
| agent_top_up_drafts | d1 | - | Y | - | Y | D1 |
| agent_trace_records | d1 | - | Y | - | Y | D1 |
| agent_user_profiles | d1 | D1 | Y | - | Y | D1 |
| agent_version_moves | d1 | - | Y | - | Y | D1 |
| agent_work_item_events | d1 | - | - | - | Y | D1 |
| breaker_trip_alerts | d1 | - | Y | - | Y | D1 |
| cf_agents_jobs | orm | - | - | - | Y | DO |
| dlq_depth_state | d1 | - | Y | - | Y | D1 |
| job_analyzed_datasets | d1,do | - | Y | Y | Y | D1+DO |
| job_delivery_datasets | d1,do | - | Y | Y | Y | D1+DO |
| job_enriched_datasets | d1,do | - | Y | Y | Y | D1+DO |
| job_generated_datasets | d1,do | - | Y | Y | Y | D1+DO |
| job_pipeline_artifacts | d1,do | - | Y | Y | Y | D1+DO |
| job_pipeline_definitions | d1,do,rem | - | Y | Y | Y | D1+DO |
| job_pipeline_instances | d1,do,rem | - | Y | Y | Y | D1+DO |
| job_run_records | d1,do,orm,rem | - | Y | Y | Y | D1+DO |
| job_stage_events | do | - | - | Y | Y | DO |
| kv_store | do | - | - | - | Y | DO |
| mas_adaptation_audit | do | - | - | Y | Y | DO |
| mas_ads | orm | - | - | Y | Y | DO |
| mas_agent_workspace_files | do | - | - | Y | Y | DO |
| mas_async_jobs | do,rem | - | - | Y | Y | DO |
| mas_autopilot | do | - | - | Y | Y | DO |
| mas_cancel_previews | rem | - | - | - | Y | DO |
| mas_categories | orm | - | - | Y | Y | DO |
| mas_challenger_approvals | do | - | - | Y | Y | DO |
| mas_challenger_promotions | do | - | - | Y | Y | DO |
| mas_challengers | do | - | - | Y | Y | DO |
| mas_comparison_arm_outcomes | do | - | - | Y | Y | DO |
| mas_data_captures | do,rem | - | - | Y | Y | DO |
| mas_data_provider_routes | do,rem | - | - | Y | Y | DO |
| mas_data_providers | do | - | - | Y | Y | DO |
| mas_delivery_claims | rem | - | - | - | Y | DO |
| mas_discovery_alerts | do | +DO | - | Y | Y | DO |
| mas_discovery_runs | do | +DO | - | Y | Y | DO |
| mas_discovery_setup_runs | do | +DO | - | Y | Y | DO |
| mas_do_schema_marker | do | - | - | Y | Y | DO |
| mas_enrichment_runs | do | +DO | - | Y | Y | DO |
| mas_events | orm | +DO | - | Y | Y | DO |
| mas_external_ads | orm | - | - | Y | Y | DO |
| mas_feed_datasets | rem | D1 | Y | - | Y | D1+DO |
| mas_feed_snapshots | do | +DO | - | Y | Y | DO |
| mas_goals | do | - | - | Y | Y | DO |
| mas_index_lists | do | D1+DO | Y | Y | Y | D1+DO |
| mas_iv_history | do,rem | +DO | - | Y | Y | DO |
| mas_job_outcomes | do | - | - | Y | Y | DO |
| mas_job_outcomes_meta | do | +DO | - | Y | Y | DO |
| mas_ladder_states | rem | - | - | - | Y | DO |
| mas_learnings | rem | - | - | - | Y | DO |
| mas_memory | orm | +DO | - | Y | Y | DO |
| mas_messages | orm | +DO | - | Y | Y | DO |
| mas_opportunity_scans | do,rem | +DO | - | Y | Y | DO |
| mas_options_chain_cache | orm | - | - | Y | Y | DO |
| mas_outcome_tracking | do | - | - | Y | Y | DO |
| mas_outcomes | do | - | - | Y | Y | DO |
| mas_policy_verdicts | do | - | - | Y | Y | DO |
| mas_promotions | orm | - | - | - | Y | DO |
| mas_referrals | orm | - | - | Y | Y | DO |
| mas_report_confirmations | do,rem | - | - | Y | Y | DO |
| mas_reports | do,rem | - | - | Y | Y | DO |
| mas_scenarios | do | - | - | Y | Y | DO |
| mas_schema_migrations | do | - | - | Y | Y | DO |
| mas_screener_presets | do | - | - | Y | Y | DO |
| mas_screening_activity | do | - | - | Y | Y | DO |
| mas_settings | do | +DO | - | Y | Y | DO |
| mas_stage_claims | rem | - | - | - | Y | DO |
| mas_strategy_bank_active | do | - | - | Y | Y | DO |
| mas_strategy_bank_proposals | do | - | - | Y | Y | DO |
| mas_strategy_gates | do | - | - | Y | Y | DO |
| mas_strategy_profiles | do | +DO | - | Y | Y | DO |
| mas_strategy_reviews | do | - | - | Y | Y | DO |
| mas_strategy_weight_caps | do | - | - | Y | Y | DO |
| mas_strategy_weight_versions | do | - | - | Y | Y | DO |
| mas_strategy_weights_v2 | do | - | - | Y | Y | DO |
| mas_trades | orm,rem | - | - | Y | Y | DO |
| mas_transactions | orm | +DO | - | Y | Y | DO |
| mas_watchlists | orm | - | - | Y | Y | DO |
| orchestrator_migration | rem | - | - | - | Y | DO |
| paused_schedules | do | - | - | - | Y | DO |
| pending_schedule_approvals | do | - | - | Y | Y | DO |
| quote_source_setting | d1 | D1 | Y | - | Y | D1 |
| research_evaluations | do | - | - | Y | Y | DO |
| research_runs | do | - | - | Y | Y | DO |
| research_settings | do | - | - | Y | Y | DO |
| research_task_store | do | - | - | Y | Y | DO |
| resource_alert_state | d1 | D1 | - | - | Y | D1 |
| resource_comparison_reports | d1 | D1 | Y | - | Y | D1 |
| resource_daily_rollups | d1 | D1 | - | - | Y | D1 |
| resource_sql_ops | d1 | D1 | Y | - | Y | D1 |
| screen_run_locks | do | - | - | Y | Y | DO |
| stock_copilot_activity | do,rem | - | - | Y | Y | DO |
| stock_copilot_control | do | - | - | Y | Y | DO |
| stock_copilot_learnings | do | - | - | Y | Y | DO |
| stock_copilot_positions | do,rem | - | - | Y | Y | DO |
| unified_schedules | do,orm | - | - | Y | Y | DO |
| usage_events | do | - | - | Y | Y | DO |
| user_request_quota_charges | do | - | - | Y | Y | DO |
| user_request_quota_overrides | do | - | - | Y | Y | DO |
| webhook_replay_nonces | orm | - | - | Y | Y | DO |

### 2.1 Reading the table (caveats)

- The "D1 adapter?" column is **approximate**: it is a substring match of the table name or its `drizzleSchema.ts` export name across `d1*Adapter.ts` files, so comments and migration-constant imports cause false positives (e.g. DO-only tables showing `Y`). The authoritative D1-ownership signals are the `drizzleSchema.ts` definition and the creating migration in `migrationRunner.ts` / `d1Catalogue.ts`, not this column.
- `_migrations` shows "DO adapter? Y" only because `doSchemaMigrations.ts` mentions it in a comment ("D1 has `_migrations`"); the table itself is D1-only and runner-owned.
- Store home "D1+DO" means the same table name is defined in both planes (see §2.2), not that one physical table is shared.

### 2.2 Overlaps and dual-homing (the important structure)

- **Job tables are dual-homed.** `job_pipeline_artifacts`, `job_pipeline_definitions`, `job_pipeline_instances`, `job_run_records`, `job_analyzed_datasets`, `job_delivery_datasets`, `job_enriched_datasets`, `job_generated_datasets` appear in **both** `d1Catalogue.ts` (migrations 0046/0047/0051/0052/0056/0057; also in `drizzleSchema.ts`) **and** `doCatalogue.ts` (DO SQLite). Per the wrangler comment (`wrangler.jsonc:60-62`, issue #1546) D1 AgentDB is "shared cross-agent query projection. DO storage stays authoritative for execution state." Both sides have live adapters (`d1JobPipelineAdapter.ts` / `doSqliteJobPipelineAdapter.ts`, etc.). Cross-store discipline for these paths is pinned by `tests/cross_store_consistency_pin_4935.test.ts` (see §7).
- **`mas_feed_datasets` / `mas_index_lists` are cross-plane.** Both are in `drizzleSchema.ts` and have D1 DML entries (`dmlEntries.ts`: 6 and 4 entries), but their DDL is **not** in `d1Catalogue.ts`: `mas_feed_datasets` DDL is in `remainderCatalogue.ts`, `mas_index_lists` DDL is in `doCatalogue.ts`. `mas_index_lists` additionally has DO DML entries in `doDmlEntries.ts` (4) — DML in both planes for one table.
- **ORM tables vs D1 tables are disjoint by name except `mas_feed_datasets`/`mas_index_lists`-style edge cases**: the `mas_*` ORM core lives only in DO SQLite (`ormCatalogue.ts` + `doCatalogue.ts` + `doDmlEntries.ts`); the `agent_*` fleet lives in D1 (`d1Catalogue.ts` + `drizzleSchema.ts`). The two `agent_iv_history` (D1, migration 0020) vs `mas_iv_history` (DO) names are distinct tables, not one table in two stores.
- **`ormSchema.ts` (`src/data/ormSchema.ts:69-81`)**: `SHARED_MAS_TABLES` = 8 (`mas_messages`, `mas_events`, `mas_memory`, `mas_referrals`, `mas_ads`, `mas_watchlists`, `mas_transactions`, `mas_promotions`); `SHARED_TABLE_DDL` re-exports their DDL by code from `ormCatalogue.ts`. ORM-only tables (DDL in `ormCatalogue.ts`, ensured by `DatabaseORM.initializeSchema`, `ormFacade.ts`): `mas_categories`, `mas_external_ads`, `webhook_replay_nonces`, `mas_trades`, `mas_options_chain_cache` — 5 tables, matching the ormCatalogue header. `mas_reports` is **not** an ORM-catalogue entry; its DDL is the parameterized doCatalogue entry, ensured only by `DoSqliteCanonicalReportStore.ensureSchema` (`doSqliteCanonicalReportStoreAdapter.ts`, issue #389 single-source rule).
- **Tables with DDL but no dedicated adapter family (by literal-name check, DO side clean)**: every `doCatalogue.ts` table has at least one literal mention in a `doSqlite*`/`do*` file (0 missing of 66). On the D1 side the equivalent check is not meaningful by literal grep (adapters reference drizzle export objects, e.g. `agentGovernance`, not table-name strings) — see §8.11.
- **Tables whose DDL lives only in `remainderCatalogue.ts`** (no DO/D1/ORM home): `mas_cancel_previews`, `mas_delivery_claims`, `mas_ladder_states`, `mas_learnings`, `mas_stage_claims` (+ the frozen `job_pipeline_*` v1 copies and `orchestrator_migration`). These are the allow-listed above-layer stores of §7 (`learnings.ts`, `cancelPreviewStore.ts`, `ladderStateStore.ts`, `orchestratorMigration.ts`, `schedules.ts` retention legs).

---

## 3. Ports + adapters

### 3.1 Counts

```sh
ls src/data/*Ports.ts | wc -l            # 164 (includes create* files)
ls src/data/*Ports.ts | grep -v create | wc -l   # 95 port-definition files
ls src/data/create*Ports.ts | wc -l      # 69 composition-root files
ls src/data/doSqlite*Adapter.ts | wc -l  # 46 DO-SQLite adapter files
ls src/data/d1*Adapter.ts | wc -l        # 55 D1 adapter files
ls src/data/inMemory*Adapter.ts | wc -l  # 81 in-memory twin files
```

### 3.2 Port-definition files (95, non-create)

`adaptationAuditPorts.ts`, `analyzedDatasetPorts.ts`, `approvedFreeQuotaPorts.ts`, `asyncJobPorts.ts`, `auditLogPorts.ts`, `auditPolicyPorts.ts`, `auditReportPorts.ts`, `billingCustomerPorts.ts`, `billingPolicyPorts.ts`, `bucketPorts.ts`, `buildDataProviderPorts.ts`, `buildMarketplacePorts.ts`, `canonicalReportPorts.ts`, `canonicalReportStorePorts.ts`, `cfpayChannelPorts.ts`, `chainSchedulePorts.ts`, `challengerPorts.ts`, `commercialPorts.ts`, `comparisonLedgerPorts.ts`, `deliveryDatasetPorts.ts`, `discoveryAlertPorts.ts`, `discoveryRunPorts.ts`, `discoverySetupPorts.ts`, `enrichedDatasetPorts.ts`, `eventLogPorts.ts`, `feedDatasetPorts.ts`, `feedSnapshotPorts.ts`, `fleetRegistryPorts.ts`, `freeAccessGrantPorts.ts`, `freeRunCounterPorts.ts`, `generatedDatasetPorts.ts`, `goalScenarioPorts.ts`, `governancePorts.ts`, `indexListPorts.ts`, `ivHistoryPorts.ts`, `jobOutcomePorts.ts`, `jobPipelinePorts.ts`, `jobRunRecordPorts.ts`, `jobStageEventPorts.ts`, `journalPorts.ts`, `lifecyclePorts.ts`, `marketplacePorts.ts`, `memoryPorts.ts`, `meshEvalPorts.ts`, `meshProposalPorts.ts`, `meshTracePorts.ts`, `messagePorts.ts`, `nativeLedgerPorts.ts`, `offerSuppressionPorts.ts`, `onboardingPorts.ts`, `optionsChainCachePorts.ts`, `orchestratorTablePorts.ts`, `outcomeTrackingPorts.ts`, `priceCataloguePorts.ts`, `productPorts.ts`, `profilePorts.ts`, `proofRedemptionPorts.ts`, `proposalLedgerPorts.ts`, `providerCapturePorts.ts`, `providerConfigPorts.ts`, `quoteSourcePorts.ts`, `referralCodePorts.ts`, `refundPorts.ts`, `repositoryPorts.ts` (defines `RepositoryPort`, `RepositoryWhere`, `SqlStorage`), `researchStorePorts.ts`, `reselectionPorts.ts`, `resourceRollupPorts.ts`, `retentionPorts.ts`, `runLedgerPorts.ts`, `runsPackPorts.ts`, `scanRunPorts.ts`, `screenRunLockPorts.ts`, `screeningActivityPorts.ts`, `sessionPorts.ts`, `settingsReadPorts.ts`, `shardJobPorts.ts`, `stockCopilotStorePorts.ts`, `storeOperatorsPorts.ts`, `strategyPolicyPorts.ts`, `strategyProfilePorts.ts`, `strategyReviewPorts.ts`, `strategyWeightsPorts.ts`, `subscriptionPorts.ts`, `tenantChannelPorts.ts`, `tenantDirectoryPorts.ts`, `tokenPorts.ts`, `topUpPorts.ts`, `traceRecordPorts.ts`, `tradePorts.ts`, `transactionLedgerPorts.ts`, `unifiedSchedulePorts.ts`, `watchlistPorts.ts`, `webhookReplayPorts.ts`, `workItemEventPorts.ts`.

Plus the family-adjacent port files that also live in `src/data/`: `dataProviderPortsProvider.ts`, `transactionRunnerProvider.ts`, `deliveryClaimsStore.ts`, `stageClaimsStore.ts`, `durableKv.ts` (KV client, §6).

### 3.3 Composition roots (`create*Ports.ts`, 69 files) and their storage handles

Three handle shapes, sampled (not every one of the 69 read individually):

- **DO SqlStorage handle** (the common shape): `createOrmPorts(sql: SqlStorage)` (`createOrmPorts.ts:77`) — composes the 9 DO-resident ORM aggregates + canonical-report + settings ports over one instance's storage. Same shape: `createAsyncJobPorts(sql: AsyncJobSqlExecutor)` (`createAsyncJobPorts.ts:35`), `createStockCopilotPositionPort` / `...ActivityPort` / `...ControlPort` / `...MemoryPort` (`createStockCopilotStorePorts.ts:35-78`), and most other `create*Ports.ts`.
- **DO-namespace handle (env `SESSION_STORE`)**: `createSessionPorts` / `createSessionPortsFromNamespace` (`createSessionPorts.ts:42,69`), `createTokenPorts` (`createTokenPorts.ts:57-68`, namespaces `etrade` + `public`), `createAuditPorts` (`createAuditPorts.ts:60,71`, `namespaceName: "sessions"`), `createBucketPorts(env)` (`createBucketPorts.ts:80,88`). These go through `durableKv.ts` over `stub.fetch` to the SessionStore DO, not through `SqlStorage`.
- **D1 handle (env `AGENT_DB`)**: `buildMarketplacePorts(env: { AGENT_DB?: unknown }, sql)` (`buildMarketplacePorts.ts:35,51`) — D1 adapters when `AGENT_DB` is bound, DO-SQLite adapters over the instance handle when it is not. `createJobPipelinePorts` — "a workflow host passes the AGENT_DB D1 binding" (`createJobPipelinePorts.ts:6`). `createMarketplacePorts(sql: SqlStorage)` (`createMarketplacePorts.ts:16`) is the DO-only variant. `buildRegisteredDataProviderPorts(env)` (`dataProviderPortsProvider.ts:42`) is the provider-tables builder registry.
- **In-memory twin**: nearly every root has a `createInMemory*Ports()` sibling (e.g. `createInMemoryAsyncJobPorts()` at `createAsyncJobPorts.ts:41`, `createInMemorySessionPorts()` at `createSessionPorts.ts:93`, `createInMemoryBucketPorts()` at `createBucketPorts.ts:95`), backed by the 81 `inMemory*Adapter.ts` files. Tests run port contracts over both the DO-SQLite and the in-memory adapters (e.g. `tests/evidence_satellites_step4c_conformance_2356.test.ts`).

### 3.4 Adapters

- **DO-SQLite adapters** (46 files, `doSqlite*Adapter.ts`): one file per family, e.g. `doSqliteAsyncJobAdapter.ts`, `doSqliteJobPipelineAdapter.ts`, `doSqliteIvHistoryAdapter.ts`, `doSqliteStockCopilotStoreAdapter.ts`. `doSqliteOrmAdapters.ts` is the big one — it holds the 13 ORM-core repositories + canonical-report/event/memory/message/transaction adapters (15 exported `createDo*`/class entries by grep). Total exported `DoSqlite*` classes + `createDo*` functions across the DO files: **54** by `grep -c "export class DoSqlite\|export function createDo"` (see §8.10 — this does not reconcile cleanly with the doCatalogue header's "49 DO adapters").
- **D1 adapters** (55 files, `d1*Adapter.ts`): e.g. `d1MarketplaceAdapter.ts`, `d1JobPipelineAdapter.ts`, `d1SubscriptionAdapter.ts`, `d1GovernanceAdapter.ts`. Each `ensure*` calls `applyMigrations` with a named subset or `ALL_MIGRATIONS` (see §5). Also `d1IndexListAdapter.ts`, `d1IvHistoryAdapter.ts`, `d1QuoteSourceAdapter.ts`, `d1ResourceUsageAdapter.ts`, `d1ResourceRollupAdapter.ts` (the P6a DML-catalogue adapters — their raw `.prepare(` calls moved into the catalogue).
- **Deprecated**: `doSqlitePausedScheduleAdapter.deprecated.ts`, `inMemoryPausedScheduleAdapter.deprecated.ts`, `pausedSchedulePorts.deprecated.ts`.

---

## 4. ORM — `ormFacade.ts`, `ormRepositoryCore.ts`, `DatabaseORM`

### 4.1 What the ORM covers

`src/data/ormFacade.ts` (741 lines) — `DatabaseORM` is the legacy accessor shape, now a composition root over the data layer (`ormFacade.ts:1-22`). Constructor takes one `SqlStorage` (`ormFacade.ts:238-240`); every repository property is a port backed by a DO-SQLite adapter from `doSqliteOrmAdapters.ts` over `ormRepositoryCore.ts`.

Repository properties (13 + reports): `categories` (`mas_categories`), `referrals` (`mas_referrals`), `ads` (`mas_ads`), `externalAds` (`mas_external_ads`), `transactions` (`mas_transactions`, `TransactionLedgerPort`), `messages` (`mas_messages`), `memory` (`mas_memory`), `events` (`mas_events`, `ChainedAuditRepository`), `webhookReplay` (`webhook_replay_nonces`), `trades` (`mas_trades`), `watchlists` (`mas_watchlists`), `optionsChainCache` (`mas_options_chain_cache`), `reports` (`mas_reports`, `CanonicalReportPort`). Plus `marketplacePorts(env)` (`ormFacade.ts:227-230`) for the async D1 marketplace ports, and `getSql()` exposing the raw handle (deprecated, `ormFacade.ts:199-201`).

`initializeSchema(sessionId)` (`ormFacade.ts:249+`) creates the 13 tables from `ormCatalogue.ts` via `ormTableSql()` / `ensureSharedTable()` (`ormSchema.ts`), runs the guarded ALTER reconciliations for `mas_trades` (broker, price_source, mode, stop_price, time_in_force — via `remainderAlterSql`), the `mas_events` audit-chain columns, the `mas_transactions` tenant column, the `mas_promotions` index, and seeds categories/external-ads/ads from `marketplaceSeedData` when empty. Per-DO coverage is documented in the `ormSchema.ts:1-57` header: only OrchestratorAgent's `getOrm()` runs both `ensureTables()` and `initializeSchema()`; ResearchAgent never invokes its `getOrm()`; ScreenerAgent uses the ORM only optionally/guarded; SlackAgent has no DO binding and reads `orm.trades` without initializing.

### 4.2 Where-language and repository operations

`src/data/ormRepositoryCore.ts` (428 lines) — `Repository<T>` (`ormRepositoryCore.ts:47`) over `SqlStorage`, with a camelCase↔snake_case `columnMap` and `is_*` boolean coercion (`fromDbRow`, `:149`). Where-language (`buildWhereClause`, `:109-136`): equality per key, plus operator objects with `$lt` / `$lte` / `$gt` / `$gte` (added #4385, one language for `findMany`/`count`/`updateWhere`/`deleteWhere`). Operations: `findMany` (`SELECT * … WHERE … ORDER BY … LIMIT … OFFSET …`, `:157`), `findById`, `findOne`, `create` (INSERT-or-throw), `createOrIgnore` (INSERT OR IGNORE, `:221`), `createOrReplace` (INSERT OR REPLACE, full-row, map-driven, `:250`), `update` (verified re-read, throws on divergence — D-E.2 fix, `:327`), `updateWhere` (refuses empty predicate, `:262`), `delete` (verified, `:311`), `deleteWhere` (refuses empty predicate, `:290`), `upsert` (check-then-act), `count` (`SELECT COUNT(*)`, `:360`). `ChainedAuditRepository` (`:369`) overrides `create` for `mas_events`: hash-chains each insert onto the table tail (`previous_event_hash` / `event_hash`).

### 4.3 Browse SELECT (deliberately inline)

`DatabaseORM.getTableData()` (`ormFacade.ts:527+`) builds its SELECT inline: `SELECT * FROM ${cleanTable}` + `WHERE lower(col) LIKE ? OR …` across runtime-discovered TEXT columns + `ORDER BY created_at DESC` when the column exists + interpolated `LIMIT/OFFSET`. The comment (`ormFacade.ts:551-560`) records this as a ruled point that does **not** move into the catalogue: the WHERE is dynamic (columns discovered from `PRAGMA table_info` at runtime) and per-table baked entries would be ~44 near-duplicates fragile to DDL drift. The count half *did* move: `executeDoDml(DO_DML_CATALOGUE, sql, \`dml.do.${tbl}.count\`, { table: tbl })`. The census pins the facade at **17 exec sites** (`tests/orm_dml_catalogue_4386.test.ts:48`, "census 19 → 17").

### 4.4 What goes through the ORM vs bypasses it

- **Through the ORM**: the 13 core tables + `mas_reports` + `mas_settings` (settings port in `createOrmPorts`) + `mas_promotions` (shared table). `src/orm/index.ts` and `src/orm/schema.ts` are §22 re-export shims over `src/data/`.
- **Bypassing the ORM (by design)**: every other family goes through its own `*Ports.ts` + DO/D1 adapter directly (job pipeline, async jobs, discovery, IV history, stock copilot, governance, billing, etc.). The raw passthroughs `exec` / `execQuery` / `getSql` are deprecated (`ormFacade.ts:600-680`): `execQuery` retains only the step-4 satellite services (learnings, reflection, strategy reviews, adaptation audit) as callers, and `exec` exists so `SqlStorage`-shaped services handed `ctx.getOrm()` keep working (issue #887). `execQuery` is also the #2280 resource-measurement contract surface (`tests/ormExecQueryMeasurement`).
- **Marketplace dual residency**: the marketplace tables are reachable as async D1 ports through `marketplacePorts(env)` when `AGENT_DB` is bound, and as DO-SQLite adapters over the instance's own tables when it is not (`ormFacade.ts:215-225`).

---

## 5. Migrations

### 5.1 D1 — `migrationRunner.ts` (1,512 lines)

- **No `migrations/` directory exists.** Migrations are `DataMigration` consts (`{ version, name, sql }`, `migrationRunner.ts:48-53`) in the single file: **67 consts, `MIGRATION_0001_AGENT_GOVERNANCE` (`:67`) through `MIGRATION_0067_JOB_PIPELINE_RUN_WORKFLOW_INSTANCE_ID`**, collected in `ALL_MIGRATIONS` (`migrationRunner.ts:1359-1426`, 67 entries, versions 1–67). Declaration order in the file is not version order (0026–0029 are declared after 0035; 0048/0049 are swapped) — `applyMigrations` sorts by version.
- **How they run**: `applyMigrations(db, migrations, nowMs)` (`migrationRunner.ts:1460`). Creates the runner-owned `_migrations` table (`version INTEGER PRIMARY KEY, name TEXT, applied_at_ms INTEGER`, `:1466-1472`, inline SQL — deliberately not catalogued); per migration, skips if the version row exists (throwing on name mismatch), else splits `sql` on `;` (so no semicolon may appear inside a string literal) and runs each statement, writing the `_migrations` row **LAST** as the commit marker. Idempotent and re-runnable; concurrent ensures race on the marker's PRIMARY KEY and re-read before failing. Deliberately **not** wrapped in a multi-statement transaction — drizzle-orm/d1 implements `db.transaction()` as sequential BEGIN/COMMIT, which is not atomic on D1 (see `d1_transaction_pin_4937`, §7).
- **Statement text lives in exactly one place**: each migration const assembles its `sql` from `d1Catalogue.ts` via `d1MigrationSql()` (`migrationRunner.ts:36-46`); the runner only executes. Migration 0022 is the "D1 regularization" migration.
- **Call sites**: each D1 adapter's `ensure*` calls `applyMigrations` with either a named subset or `ALL_MIGRATIONS`. `ALL_MIGRATIONS` users include `d1ChainScheduleAdapter.ts:49`, `d1FleetRegistryAdapter.ts:46`, `d1GovernanceAdapter.ts:44`, `d1IvHistoryAdapter.ts:63`, `d1MarketplaceAdapter.ts:279`, `d1ProposalLedgerAdapter.ts:55`, `d1ProviderCaptureAdapter.ts:56`, `d1ProviderConfigAdapter.ts:75`, `d1TraceRecordAdapter.ts:36`, `d1WorkItemEventAdapter.ts:42` — plus above-layer callers `src/retrieval/d1MarketGraphAdapter.ts:51` and `src/telemetry/d1TelemetryAdapter.ts:61`. Subset users include `d1BillingCustomerAdapter.ts:37` (only 0030), `d1StoreOperatorsAdapter.ts:50` (only 0032), `d1SubscriptionAdapter.ts:66` (12 named migrations), `d1JobRunRecordAdapter.ts:43` (only 0047).
- **`drizzleSchema.ts`** (84 distinct `sqliteTable(...)` tables, incl. `_migrations` as `dataMigrations` at `:317`) is the Drizzle-side D1 schema the adapters code against. 19 `d1Catalogue.ts` tables are **not** in `drizzleSchema.ts` (`agent_approved_free_quota_counts`, `agent_code_redemption_counts`, `agent_conformance_cells`, `agent_data_provider_routes`, `agent_digest_sends`, `agent_free_run_counts`, `agent_iv_history`, `agent_market_edges`, `agent_market_nodes`, `agent_mesh_eval_results`, `agent_mesh_trace_hops`, `agent_offer_suppressions`, `agent_price_catalogue_legacy`, `agent_reports`, `agent_shard_jobs`, `agent_synthesized_schedules`, `agent_thesis_realizations`, `agent_work_item_events`, `resource_alert_state`, `resource_daily_rollups`) — DDL-only-via-migration tables with no Drizzle object.

### 5.2 DO — `doSchemaMigrations.ts` (202 lines) + `doSchemaMarker.ts`

- `doSchemaMigrations.ts` implements the schema-migration port (`src/ports/schemaMigration.ts`): ledger table `mas_schema_migrations` (owned by the module, one row per `(store, version)`, written LAST), `applyDoSchemaMigrations(sql, store, migrations)` (declaration order, skip-if-recorded), `rollbackDoSchemaMigration` (latest-only, `down` statements in reverse, ledger row deleted LAST), `checkDoSchemaDrift` / `listAppliedDoSchemaMigrations`. The ledger is **per-instance** — drift is read by comparing per-instance reports (`aggregateDoSchemaDrift`), never by assuming one shared ledger.
- **Opt-in only**: "only stores whose adapter opts into managed mode run through it. Every other adapter's legacy ensureSchema is untouched." Adapters referencing `applyDoSchemaMigrations`: `doSqliteAnalyzedDatasetAdapter.ts`, `doSqliteDeliveryDatasetAdapter.ts`, `doSqliteEnrichedDatasetAdapter.ts`, `doSqliteGeneratedDatasetAdapter.ts`, `doSqliteJobPipelineAdapter.ts`, `doSqliteScreenRunLockAdapter.ts` (plus `src/config/schemaMigrationModes.ts`). Most DO adapters still use legacy `ensureSchema` with `IF NOT EXISTS` + PRAGMA-guarded ALTERs.
- `doSchemaMarker.ts` — the per-instance DO schema-version marker: single-row table `mas_do_schema_marker` (`DO_SCHEMA_MARKER_TABLE`), `runDoSchemaMigration` writes the marker only AFTER the body completes; read through `reportDoSchemaVersion` into the fleet-registry read model. DDL from `doTableSql("mas_do_schema_marker")`.

### 5.3 D1 vs DO split (summary)

| | D1 | DO |
|---|---|---|
| Runner | `migrationRunner.ts:applyMigrations` | `doSchemaMigrations.ts:applyDoSchemaMigrations` (+ `doSchemaMarker.ts`) |
| Ledger | `_migrations` (shared, runner-owned, not catalogued) | `mas_schema_migrations` per (store, version), per instance; `mas_do_schema_marker` single-row version |
| Migration count | 67 versions (0001–0067) | Per-store declared lists; no global version count |
| Statement home | `d1Catalogue.ts` (222 entries) | `doCatalogue.ts` (103) + `remainderCatalogue.ts` (57) + `ormCatalogue.ts` (26) |
| Transactions | No multi-statement txn (D1 `db.transaction()` non-atomic) | No txn primitive on `SqlStorage`; ledger-last marker gives retry convergence |
| Rollback | None (marker-last + idempotent re-apply only) | Latest-only, via declared `down` |

---

## 6. Other stores — KV, R2, Vectorize, AI Search

### 6.1 KV — no Workers KV binding; DO-SQLite KV instead

- `wrangler.jsonc` declares **no `kv_namespaces`** (`grep -n kv_namespaces wrangler.jsonc` → no match). Workers KV survives only as a legacy migration/fallback source.
- `src/data/durableKv.ts` — "Durable Object-backed KV replacement (issue #329)": a tiny JSON protocol over `stub.fetch` to the SessionStore DO namespace (`env.SESSION_STORE`). `namespaceName` is the logical bucket (`durableKv.ts:44-60`); `legacyFallback` consults legacy KV on a DO miss. Backing table: `kv_store` in `doCatalogue.ts`. DO SQLite is itself capped (5M rows read/day, 100k writes/day — issue #1819 correction, `durableKv.ts:9-18`).
- Key segments in use (from `create*Ports.ts` + `bucketPorts.ts`):
  - `namespaceName: "sessions"` — sessions + audit (`createSessionPorts.ts:54,62,78,86`, `createAuditPorts.ts:52`). Session keys live behind `sessionFamilyKvImpl.ts` (prefix-scoped `listRawEntries(prefix)`).
  - `namespaceName: "etrade"` and `"public"` — credentials/tokens (`createTokenPorts.ts:57-68`, `tokenFamilyKvImpl.ts`, `listEtrade(prefix)` / `listTokenEntries(prefix)`).
  - Claim buckets, closed set (`bucketPorts.ts:125-131`): `payments`, `slack_principal_links`, `etrade` — atomic consume/release over the SessionStore DO's serialized consume op (`ClaimPort`, `bucketPorts.ts:134-160`).
  - Residual bucket families, closed registry (`bucketPorts.ts:166-196`): `apiKeys` → bucket `api_keys`, keys `key:<keyId> · hash:<sha256> · user:<login>` (owner `src/security/apiKeys.ts`); `serviceTokens` → `service_tokens`, keys `token:<tokenId> · hash:<sha256> · subject:<id> · index:all`; `payments` → `payments`, keys `x402tx:<txhash> · draftowner:<draftId>`; `slackLinks` → `slack_principal_links`, keys `link:<teamId>:<userId> · code:<code> · code-claim:<code>`. Implementation: `bucketFamilyKvImpl.ts`, `sessionFamilyKvImpl.ts`, `tokenFamilyKvImpl.ts`.

### 6.2 R2 — one bucket

- `wrangler.jsonc:58`: `"r2_buckets": [{ "binding": "REPORTS_BUCKET", "bucket_name": "screener" }]` (issue #605: report PDF blobs live in R2; DO storage keeps only metadata pointers; `reportBlobStore` maps `screener:*`/`options:*` keys to `stocks/*`, `options/*`).
- Usage sites: `src/data/r2CaptureBlobAdapter.ts` (returns null when `REPORTS_BUCKET` is unbound), `src/services/blobStoreR2Adapter.ts` / `src/services/blobStorePorts.ts` (`put`/`get`/`delete`/`list`), `src/data/providerCapturePorts.ts:138` (`REPORTS_BUCKET?: R2Bucket`), `src/data/retention1766.ts:14` (`reports/<reportId>.json` in `REPORTS_BUCKET`).

### 6.3 Vectorize — one index

- `wrangler.jsonc:278-283`: `"vectorize": [{ "binding": "VECTOR_MEMORY", "index_name": "vector-memory" }]` (PR #6, VectorMemory).
- Usage: `src/agentic/compositionMemory.ts:207,222` (`env: { AI?: any; VECTOR_MEMORY?: any }`).

### 6.4 AI Search + Workers AI + Analytics Engine

- `wrangler.jsonc:66`: `"ai": { "binding": "AI" }` (Workers AI).
- `wrangler.jsonc:186-188`: `"ai_search_namespaces": [{ "binding": "AI_SEARCH", "namespace": "default", "remote": true }]` (issue #1169; instance `"screener-search"`). Usage: `src/agents/aiSearchPaths.ts` (`env.AI_SEARCH.get(AI_SEARCH_INSTANCE).search({ messages })`, `AI_SEARCH_REPORT_DOCUMENT_PREFIX = "report:"` at `:308`); report indexing gated by `AI_SEARCH_REPORT_INDEXING_ENABLED` (default OFF); `storeReportAtGeneration` threads the `AI`/`VECTOR_MEMORY` bindings through `IndexEnv` (`ormFacade.ts:666-670`, issue #1169 S4-1). Also referenced from `src/agents/orchestrator.ts`, `chatTurnHelpers.ts`, `goalScreenDispatch.ts`, `researchPublish.ts`, `tableSchema.ts`, `src/agents/routes/knowledgeCorpus.ts`, `reports.ts`, `adsRevenueReferrals.ts`.
- `wrangler.jsonc:61-64`: `"analytics_engine_datasets": [{ "binding": "OBSERVABILITY", "dataset": "observability" }]` (issue #1743; unbound degrades to local logging). Usage: `src/observability/createObservabilityPorts.ts:46-48`, `src/observability/aspects.ts:150`, `src/observability/scheduledJobOutcomes.ts:451`, `src/data/createMeshTracePorts.ts:32`.
- Durable Object bindings (`wrangler.jsonc:125+`): `ORCHESTRATOR_AGENT`, `OPTIONS_SCANNER_MCP`, `PAYMENTS_AGENT`, `SCHEDULED_AGENT`, `SCREENER_AGENT`, `RESEARCH_AGENT`, `SESSION_STORE`, `REPORT_ASSET_AGENT`, `TRADING_AGENT`, `BROWSER_AGENT`, `SLACK_AGENT`, `TICKER_AGENT`, `AI_SEARCH_AGENT` (AiSearchAgent DO), plus workflow bindings `TRADE_WORKFLOW`, `SCREENER_WORKFLOW`, `PAYMENT_WORKFLOW`, `SAGA_WORKFLOW`, `JOB_PIPELINE_WORKFLOW` and queues `screener-events` / `screener-events-delivery` (with DLQs).

---

## 7. Existing pins/censuses guarding the model

One line per test file (all under `tests/`):

- `neutrality_census_3525.test.ts` (2,349 lines) — shrink-only provider-brand census: total brand mentions ≤ `PLATFORM_BASELINE_TOTAL` = **991** (sum of the first 188 `BASELINE` rows; 1,303 rows / 10,407 mentions parsed in total), with `measured.size > 500` and `total > 5000` sanity floors.
- `global_dd_census_2356.test.ts` (1,457 lines) — the global D-D census: above-layer storage-exec sites pinned to an allow-list totalling **27** across 8 files (learnings 7, cfAgentsAdapter 1, cancelPreviewStore 5, receiptSurface 2, orchestratorMigration 3, schedules 3, screenerResearch 2, ladderStateStore 4); D1 `prepare()` above the layer pinned to **1** site (`src/aspects/transactionAspect.ts`); `src/data/doSessionStoreAdapter.ts` pinned to exactly **2** sites.
- `do_dml_mechanism_mix_4385.test.ts` (217 lines) — DO mechanism mix: catalogue **81** entries (64 repository + 17 template, 15 tables); remaining inline DO statements **228** (117 read + 111 write; 297 surveyed − 53 P6b − 16 P6c); 12 exempt.
- `orm_dml_catalogue_4386.test.ts` (538 lines) — ORM-core DML lives only in the DO DML catalogue (**81** / 64 / 17); the facade is pinned at **17** exec sites (down from 19).
- `dml_do_catalogue_4385.test.ts` (592 lines) — DO DML catalogue pin: **81** entries (64 repository, 17 template), per-table counts, frozen entries, unknown-code rejection.
- `dml_d1_catalogue_4384.test.ts` (220 lines) — D1 DML catalogue pin: zero raw `.prepare(` / raw DML strings / `sql`` outside the catalogue; catalogue size == `DML_CATALOGUE_ENTRIES.length` (self-consistent, no literal).
- `cross_store_consistency_pin_4935.test.ts` (1,087 lines) — ADR 0033 DO+D1 dual-write / read-your-writes conformance for the named projection paths; exactly **2** exceptions (F-2, F-3).
- `d1_transaction_pin_4937.test.ts` (328 lines) — forbids drizzle `db.transaction()` on D1 in CI (non-atomic; use `batch()` / the aspect runner).
- `async_jobs_step4a_census_2358.test.ts` (152 lines) — async-job family: 6 files hold **0** storage-exec sites.
- `orchestrator_tables_step4d_census_2359.test.ts` (325 lines) — orchestrator-tables family: **0** storage-exec sites above the layer.
- `orm_step3a_census_2345.test.ts` (128 lines) — ORM dissolution: ORM-family statements only in the data layer; `src/orm/*` are re-export shims; **0** sites above.
- `strategy_cluster_step4b_census_2357.test.ts` (96 lines) — strategy-cluster family: in-layer count **45**, service files **0**.
- `options_discovery_step2_census_2337.test.ts` (166 lines) — options/discovery family: total **28** statements in the data layer.
- `evidence_satellites_step4c_characterization_2356.test.ts` + `evidence_satellites_step4c_conformance_2356.test.ts` — evidence satellites: characterization pins of pre-port behaviour, then one contract suite per port run over **every** adapter the roots can serve (DO-SQLite + in-memory).
- `schema_component_do_catalogue.test.ts` (788 lines) — sha256 pins for every DO entry; **103** entries, **66** tables, **39** indexes in the expected model, **56** delegated adapter statements.
- `schema_component_d1_catalogue.test.ts` (355 lines) — sha256 pins for every D1 entry; **222** entries, **211** schema, **11** seed, **101** tables.
- `schema_component_orm_catalogue.test.ts` (375 lines) — sha256 pins; **26** entries, **13** CREATE TABLE, **16** tables, **10** index entries.
- `schema_component_remainder_catalogue.test.ts` (913 lines) — sha256 pins; **57** entries, **56** schema, 8 CREATE TABLE, **45** ALTER TABLE, **19** tables in the expected model, **25** delegated adapter statements.
- `schema_single_source.test.ts` — issue #782 dual-DDL drift pin: the 7 (now 8) shared `mas_*` tables' effective DDL in both initialization paths equals the canonical strings.

---

## 8. Gaps noticed (evidence only; nothing filed)

1. **Stale header arithmetic in three catalogues.** `d1Catalogue.ts:14-22` says "221 statements … plus 0066 … 10 more" (= 231) but the recount is **222**; it also says 49 ALTERs but the recount is **50**. `ormCatalogue.ts:14-21` says "22 statements — 12 CREATE TABLE, 2 ALTER, 8 INDEX" but the recount is **26** (13 CREATE, 3 ALTER, 10 INDEX). `remainderCatalogue.ts:14-19` says "51 entries" but the recount is **57**. Only `doCatalogue.ts` (103) reconciles. The pin tests assert the recounted numbers, so the headers are stale, not the code.
2. **DO verb-grep undercount (measurement caveat).** `grep 'statement: \`CREATE TABLE'` matches 60 entries in `doCatalogue.ts`, not the 66 table statements the header/test claim — 6 entries carry leading whitespace/newline inside the template literal. UNVERIFIED which six; the 103 total is pinned by `schema_component_do_catalogue.test.ts`.
3. **19 D1-catalogue tables have no Drizzle object.** Listed in §5.1 (`agent_approved_free_quota_counts`, `agent_code_redemption_counts`, `agent_conformance_cells`, `agent_data_provider_routes`, `agent_digest_sends`, `agent_free_run_counts`, `agent_iv_history`, `agent_market_edges`, `agent_market_nodes`, `agent_mesh_eval_results`, `agent_mesh_trace_hops`, `agent_offer_suppressions`, `agent_price_catalogue_legacy`, `agent_reports`, `agent_shard_jobs`, `agent_synthesized_schedules`, `agent_thesis_realizations`, `agent_work_item_events`, `resource_alert_state`, `resource_daily_rollups`). They exist only as migration DDL — no typed Drizzle access, so any adapter touching them must use raw SQL or the DML catalogue.
4. **Cross-plane DDL/DML split for two tables.** `mas_feed_datasets` (DDL in `remainderCatalogue.ts`, DML in `dmlEntries.ts`) and `mas_index_lists` (DDL in `doCatalogue.ts`, DML in **both** `dmlEntries.ts` D1 and `doDmlEntries.ts` DO) — the D1-catalogue/Drizzle view of these tables is incomplete by design, but nothing states which plane owns them.
5. **Job tables dual-homed with live adapters on both sides.** `job_pipeline_*`, `job_run_records`, `job_*_datasets` are created in D1 (migrations 0046/0047/0051/0052/0056/0057) and in DO SQLite (`doCatalogue.ts`), with live adapters in both families (`d1JobPipelineAdapter.ts` + `doSqliteJobPipelineAdapter.ts`, etc.). The stated rule is "D1 is a projection, DO is authoritative" (`wrangler.jsonc:60-62`), but the survey found no single-writer enforcement beyond the `cross_store_consistency_pin_4935` conformance suite for named paths.
6. **27 above-layer exec sites remain, dispositioned but not removed.** `global_dd_census_2356.test.ts:116-145` allow-list: `src/services/learnings.ts` 7, `src/services/cancelPreviewStore.ts` 5, `src/services/ladderStateStore.ts` 4, `src/agents/routes/orchestratorMigration.ts` 3, `src/agents/routes/schedules.ts` 3, `src/services/receiptSurface.ts` 2, `src/agents/routes/screenerResearch.ts` 2, `src/actors/cfAgentsAdapter.ts` 1. The first three own whole tables (`mas_learnings`, `mas_cancel_previews`, `mas_ladder_states`) with no port/adapter; `screenerResearch.ts:2` reads `mas_promotions` with no adapter or D1 migration ("the stagedPromotion module that owned it was deleted").
7. **228 inline DO DML statements remain.** `do_dml_mechanism_mix_4385.test.ts:187-197` pins 228 (117 read + 111 write) still inline; only the 81-entry first tranche (+ P6c/P6d additions) is catalogued.
8. **Facade browse SELECT stays inline by decision, not by oversight** (`ormFacade.ts:551-560`), and the facade carries 17 exec sites — recorded here because it is the largest single remaining inline-SQL site inside the data layer.
9. **Barrel omission.** `src/data/schemaComponent/index.ts` exports the D1 DML modules but not `doDmlCatalogue`, `doDmlEntries`, or `doDmlExecutor` — consumers must import the DO DML modules by direct path.
10. **DO adapter count does not reconcile.** `doCatalogue.ts:7` says "the 49 DO adapters"; there are 46 `doSqlite*Adapter.ts` files, and `grep -c "export class DoSqlite\|export function createDo"` across them totals **54** (15 of them in `doSqliteOrmAdapters.ts` alone). UNVERIFIED which basis "49" uses.
11. **D1 table→adapter ownership not verifiable by literal grep.** 66 of 101 `d1Catalogue.ts` tables have no literal mention in any `d1*Adapter.ts` — because adapters reference drizzle export objects (`agentGovernance`, …), not table-name strings. The §2 "D1 adapter?" column therefore uses drizzle-export-name matching and is approximate; a true per-table D1 adapter map would need to resolve drizzle objects to tables.
12. **Stale `mas_reports` DDL comment.** `ormFacade.ts:330-336` says the DDL "lives in `src/services/scheduledReports.ts` `ensureScheduledReportsTable()`", but that function only delegates to `storePorts(sql).write.ensureSchema()` (`scheduledReports.ts:175-177`) — no live duplicate DDL was found; the comment is stale, the code is single-sourced per issue #389.
13. **Migration-subset drift risk.** 11+ adapters apply `ALL_MIGRATIONS`, but many apply named subsets (e.g. `d1BillingCustomerAdapter.ts:37` applies only 0030; `d1SubscriptionAdapter.ts:66` lists 12). A new migration is applied only by adapters whose list includes it (or `ALL_MIGRATIONS`); `applyMigrations` is idempotent, so the failure mode is silent omission on the subset paths, not double-apply. Two above-layer callers (`src/retrieval/d1MarketGraphAdapter.ts:51`, `src/telemetry/d1TelemetryAdapter.ts:61`) apply `ALL_MIGRATIONS` from outside `src/data/`.
14. **Legacy Workers KV fallback is dead in config but alive in code.** No `kv_namespaces` binding in `wrangler.jsonc`, yet `durableKv.ts` still carries the `legacy`/`legacyFallback` path. UNVERIFIED whether a dashboard binding exists outside wrangler.
15. **DO migration coverage is opt-in and partial.** Only 6 adapters reference `applyDoSchemaMigrations` (§5.2); the rest use legacy `ensureSchema` with per-adapter PRAGMA-guarded ALTERs, so DO schema evolution has two live mechanisms with no global version count.

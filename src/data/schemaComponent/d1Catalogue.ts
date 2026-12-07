/**
 * #4282 P1 — catalogue D1 section: the migrationRunner's statements.
 *
 * This module is the D1 plane's single home for statement text.
 * `src/data/migrationRunner.ts` assembles each migration's sql from
 * its codes here (see `d1MigrationSql`) and remains the single D1
 * executor — delegation, not absorption. The `_migrations`
 * bookkeeping table is runner infrastructure (created by
 * `applyMigrations`) and is NOT catalogued.
 *
 * Contents: 645 statements. Migration 0114 (#6116) adds 65 D1 schema homes. Migration 0115 (#7298) adds 1 D1 schema entry (mas_reports D1 home). Migration 0116 (#6892) adds 4 D1 schema entries (re-create of the research stores under suffixed codes; the plain codes stay with 0114).
 * The pin tests (`tests/schema_component_*`) are the live source of truth
 * for exact entry membership as migrations land. (Historical baseline at
 * 534e8903 + 0053 was 221 statements; 0066 added 10 more, and subsequent
 * migrations updated the live catalogue to 283 entries; main added #6102
 * (0089, 7 entries) + #6557 (0090 + 0091, 5 entries), 283 → 295; #6503
 * adds migration 0092's 4 schema entries + 6 seed entries, 295 → 305;
 * #6101 adds migration 0093's 6 schema entries, 305 → 311; the
 * carrier-table CREATE (migration 0059) is removed in the #6101
 * fix round — the table dies with the projector, so the
 * catalogue must not plan its creation (a create-then-drop pair
 * re-selects on every recreate run) — 311 → 310; #6604 adds
 * migration 0094's 6 schema entries, 310 → 316; #6768 adds
 * migration 0095's 4 schema entries, 316 → 320; #6837 adds
 * migration 0096's 7 schema entries (4 tables + 3 indexes),
 * 320 → 327; #6699 adds migration 0097's 4 schema entries
 * (3 tables + 1 index), 327 → 331; #6874 adds migration
 * 0098's 2 schema entries (2 tables), 331 → 333; #6926 adds
 * migrations 0099/0100's 4 schema entries (2 tables +
 * 2 indexes), 333 → 337; #7036 adds migration 0101's 4 schema
 * entries (2 tables + 2 indexes), 337 → 341; #6734 adds migration 0102's 3 schema entries (3 ALTERs on job_run_records), 341 → 344; #6799 adds migration 0103's 3 entries (1 table + 2 tombstones), 344 → 347; #7080 adds migration 0104's 4 schema entries (1 table + 3 indexes), 347 → 351; #7126 adds migration 0105's 9 schema entries (4 tables + 5 indexes), 351 → 360; #7143 adds migration 0106's 13 schema entries (5 tables + 8 indexes), 360 → 373; #7167 adds migration 0107's 3 schema entries (1 table + 2 indexes), 373 → 376; #7173 adds migration 0108's 1 schema entry (1 table), 376 → 377; #6115 adds migration 0109's 186 entries (6 new tables + 26 re-creates + 40 indexes + 36 preserved indexes), 377 → 563; #7146 adds migration 0110's 3 schema entries (1 table + 2 indexes), 563 → 566; #7221 adds migration 0111's 3 entries, #7223 adds migration 0112's 3 entries (2 tables + 1 index), 566 → 572; #7195 adds migration 0113's 3 schema entries (2 tables + 1 index), 572 → 575; #6116 adds migration 0114's 65 entries (65 D1 schema homes), 575 → 640; #7298 adds migration 0115's 1 entry (mas_reports D1 home), 640 → 641; #6892 adds migration 0116's 4 entries (4 tables, re-create), 641 → 645.)
 *
 * Code naming (`<kind>.d1.<table>.<action>`):
 *  - CREATE TABLE: `create_table`. A re-create of an existing
 *    table takes `create_table_m<version>` — the version suffix
 *    exists only on collision, so the plain code keeps its plain
 *    meaning (v58 rebuilds `agent_price_catalogue`; v0109 rebuilds
 *    26 tables for the S1 referential spine).
 *  - CREATE [UNIQUE] INDEX: `create[_unique]_index_<index-name>`.
 *  - ALTER TABLE ADD COLUMN: `alter_table_add_column_<column>`.
 *  - ALTER TABLE RENAME TO: `alter_table_rename_to_<new-name>`.
 *  - DROP TABLE: `drop_table`.
 *  - Seeds: a descriptive action per statement (e.g.
 *    `seed.d1.agent_referral_rules.insert_default_rule`).
 * Migration 0109 (#6115) is the first to carry named CONSTRAINTs
 * (the S1 foreign keys, `fk_<child>_<column>`); earlier CREATE
 * TABLEs carry none, so only 0109 entries set `constraint`.
 *
 * Assembly shape: most migrations are `\n` + statements joined
 * by `;\n` + `;\n`. 19 migrations are compact (no leading /
 * trailing newline); 6 of those indent continuation statements
 * by 4 spaces; v45 and v46 carry no trailing `;`. The shape
 * table below records exactly those deviations, so
 * `d1MigrationSql` reproduces every migration's sql byte-for-byte
 * (pinned by the sha256 test in
 * tests/schema_component_d1_catalogue.test.ts).
 *
 * This file was GENERATED from the base runner by
 * scripts/d1-catalogue/gen-d1-catalogue.py +
 * emit-d1-catalogue.py — re-run the generator to change it, and
 * review the emitted diff; do not hand-edit the entries.
 *
 * DEVIATION (#6503, migration 0092): the generator is gone — the
 * directory above does not exist in this workspace and the generator
 * is not in the repo — so 0092's four entries were hand-added in
 * exactly the generated format, and the sha256 pin in
 * tests/schema_component_d1_catalogue.test.ts was updated deliberately
 * for the new migration. Recorded in the #6503 PR body. (Renumbered
 * 0089 → 0092 at rebase: main landed #6102's mas_events as 0089 and
 * #6557's provenance columns as 0090/0091 first.) Restored in
 * #6115 (migration 0109): the generator now lives in
 * scripts/d1-catalogue/ and 0109's entries are generated, not hand-added.
 */
import { createCatalogue, type SchemaCatalogue } from "./catalogue";
import type { CatalogueEntry } from "./catalogueTypes";

/** The D1 section's entries, in migration order (version, then statement). */
export const D1_CATALOGUE_ENTRIES: CatalogueEntry[] = [
  {
    code: "schema.d1.agent_governance.create_table",
    plane: "d1",
    table: "agent_governance",
    statement: `CREATE TABLE IF NOT EXISTS agent_governance (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  scope TEXT NOT NULL,
  scope_id TEXT,
  state TEXT NOT NULL,
  set_by TEXT NOT NULL,
  set_at_ms INTEGER NOT NULL,
  reason TEXT NOT NULL,
  version INTEGER NOT NULL,
  provenance TEXT NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_governance.create_index_agent_governance_tenant_scope_idx",
    plane: "d1",
    table: "agent_governance",
    index: "agent_governance_tenant_scope_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_governance_tenant_scope_idx ON agent_governance (tenant_id, scope, scope_id, set_at_ms DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_chains.create_table",
    plane: "d1",
    table: "agent_chains",
    statement: `CREATE TABLE IF NOT EXISTS agent_chains (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  workspace_id TEXT NOT NULL,
  chain_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  status TEXT NOT NULL,
  goal TEXT NOT NULL,
  steps_json TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  provenance_writer TEXT NOT NULL,
  provenance_source_do TEXT NOT NULL,
  provenance_source_version TEXT NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_chains.create_index_agent_chains_tenant_chain_idx",
    plane: "d1",
    table: "agent_chains",
    index: "agent_chains_tenant_chain_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_chains_tenant_chain_idx ON agent_chains (tenant_id, chain_id, version DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_synthesized_schedules.create_table",
    plane: "d1",
    table: "agent_synthesized_schedules",
    statement: `CREATE TABLE IF NOT EXISTS agent_synthesized_schedules (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  workspace_id TEXT NOT NULL,
  schedule_id TEXT NOT NULL,
  chain_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  status TEXT NOT NULL,
  kind TEXT NOT NULL,
  cron TEXT,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  provenance_writer TEXT NOT NULL,
  provenance_source_do TEXT NOT NULL,
  provenance_source_version TEXT NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_synthesized_schedules.create_index_agent_synthesized_schedules_tenant_schedule_idx",
    plane: "d1",
    table: "agent_synthesized_schedules",
    index: "agent_synthesized_schedules_tenant_schedule_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_synthesized_schedules_tenant_schedule_idx ON agent_synthesized_schedules (tenant_id, schedule_id, version DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_shard_jobs.create_table",
    plane: "d1",
    table: "agent_shard_jobs",
    statement: `CREATE TABLE IF NOT EXISTS agent_shard_jobs (
  tenant_id TEXT NOT NULL,
  workspace_id TEXT NOT NULL,
  chain_id TEXT NOT NULL,
  job_key TEXT NOT NULL,
  version INTEGER NOT NULL,
  status TEXT NOT NULL,
  stage TEXT NOT NULL,
  capability_id TEXT NOT NULL,
  detail TEXT NOT NULL,
  result_json TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  provenance_writer TEXT NOT NULL,
  provenance_source_do TEXT NOT NULL,
  provenance_source_version TEXT NOT NULL,
    PRIMARY KEY (tenant_id, chain_id, job_key, version)
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_chain_audit.create_table",
    plane: "d1",
    table: "agent_chain_audit",
    statement: `CREATE TABLE IF NOT EXISTS agent_chain_audit (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  workspace_id TEXT NOT NULL,
  chain_id TEXT,
  event_kind TEXT NOT NULL,
  subject_type TEXT NOT NULL,
  subject_id TEXT NOT NULL,
  actor TEXT NOT NULL,
  detail_json TEXT NOT NULL,
  occurred_at_ms INTEGER NOT NULL,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  version INTEGER NOT NULL,
  provenance_writer TEXT NOT NULL,
  provenance_source_do TEXT NOT NULL,
  provenance_source_version TEXT NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_chain_audit.create_index_agent_chain_audit_tenant_chain_idx",
    plane: "d1",
    table: "agent_chain_audit",
    index: "agent_chain_audit_tenant_chain_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_chain_audit_tenant_chain_idx ON agent_chain_audit (tenant_id, chain_id, occurred_at_ms DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_chain_audit.create_index_agent_chain_audit_tenant_kind_idx",
    plane: "d1",
    table: "agent_chain_audit",
    index: "agent_chain_audit_tenant_kind_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_chain_audit_tenant_kind_idx ON agent_chain_audit (tenant_id, event_kind, occurred_at_ms DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_reports.create_table",
    plane: "d1",
    table: "agent_reports",
    statement: `CREATE TABLE IF NOT EXISTS agent_reports (
  tenant_id TEXT NOT NULL,
  workspace_id TEXT NOT NULL,
  report_id TEXT NOT NULL,
  run_id TEXT NOT NULL,
  generation_id TEXT,
  title TEXT NOT NULL,
  source TEXT NOT NULL,
  summary TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  version INTEGER NOT NULL,
  provenance_writer TEXT NOT NULL,
  provenance_source_do TEXT NOT NULL,
  provenance_source_version TEXT NOT NULL,
    PRIMARY KEY (tenant_id, report_id, version)
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_reports.create_index_agent_reports_tenant_report_idx",
    plane: "d1",
    table: "agent_reports",
    index: "agent_reports_tenant_report_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_reports_tenant_report_idx ON agent_reports (tenant_id, report_id, version DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_market_nodes.create_table",
    plane: "d1",
    table: "agent_market_nodes",
    statement: `CREATE TABLE IF NOT EXISTS agent_market_nodes (
  tenant_id TEXT NOT NULL,
  node_type TEXT NOT NULL,
  node_key TEXT NOT NULL,
  label TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
    PRIMARY KEY (tenant_id, node_type, node_key)
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_market_nodes.create_index_agent_market_nodes_tenant_type_idx",
    plane: "d1",
    table: "agent_market_nodes",
    index: "agent_market_nodes_tenant_type_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_market_nodes_tenant_type_idx ON agent_market_nodes (tenant_id, node_type, node_key)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_market_edges.create_table",
    plane: "d1",
    table: "agent_market_edges",
    statement: `CREATE TABLE IF NOT EXISTS agent_market_edges (
  tenant_id TEXT NOT NULL,
  from_type TEXT NOT NULL,
  from_key TEXT NOT NULL,
  relation TEXT NOT NULL,
  to_type TEXT NOT NULL,
  to_key TEXT NOT NULL,
  weight REAL NOT NULL,
  provenance TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
    PRIMARY KEY (tenant_id, from_type, from_key, relation, to_type, to_key)
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_market_edges.create_index_agent_market_edges_tenant_from_idx",
    plane: "d1",
    table: "agent_market_edges",
    index: "agent_market_edges_tenant_from_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_market_edges_tenant_from_idx ON agent_market_edges (tenant_id, from_type, from_key, relation)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_thesis_realizations.create_table",
    plane: "d1",
    table: "agent_thesis_realizations",
    statement: `CREATE TABLE IF NOT EXISTS agent_thesis_realizations (
  tenant_id TEXT NOT NULL,
  outcome_id TEXT NOT NULL,
  thesis TEXT NOT NULL,
  agent_key TEXT NOT NULL,
  structure TEXT NOT NULL,
  regime TEXT NOT NULL,
  symbol TEXT NOT NULL,
  run_id TEXT NOT NULL,
  report_id TEXT,
  chain_id TEXT,
  predicted_direction TEXT NOT NULL,
  realized_direction TEXT NOT NULL,
  direction_correct INTEGER NOT NULL,
  falsified INTEGER NOT NULL,
  invalidated INTEGER NOT NULL,
  pnl_estimate_per_unit REAL,
  r_multiple REAL,
  evaluated_at_ms INTEGER NOT NULL,
  created_at_ms INTEGER NOT NULL,
    PRIMARY KEY (tenant_id, outcome_id)
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_thesis_realizations.create_index_agent_thesis_realizations_tenant_evaluated_idx",
    plane: "d1",
    table: "agent_thesis_realizations",
    index: "agent_thesis_realizations_tenant_evaluated_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_thesis_realizations_tenant_evaluated_idx ON agent_thesis_realizations (tenant_id, evaluated_at_ms DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_thesis_realizations.create_index_agent_thesis_realizations_tenant_thesis_idx",
    plane: "d1",
    table: "agent_thesis_realizations",
    index: "agent_thesis_realizations_tenant_thesis_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_thesis_realizations_tenant_thesis_idx ON agent_thesis_realizations (tenant_id, thesis)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_calibration_decisions.create_table",
    plane: "d1",
    table: "agent_calibration_decisions",
    statement: `CREATE TABLE IF NOT EXISTS agent_calibration_decisions (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  actor_key TEXT NOT NULL,
  prompt_key TEXT NOT NULL,
  dimension TEXT NOT NULL,
  slice_key TEXT NOT NULL,
  snapshot_json TEXT NOT NULL,
  falsifying_outcome_ids_json TEXT NOT NULL,
  calibration_note TEXT NOT NULL,
  proposed_by TEXT NOT NULL,
  proposed_at_ms INTEGER NOT NULL,
  status TEXT NOT NULL,
  decided_by TEXT,
  decided_at_ms INTEGER,
  applied_by TEXT,
  applied_at_ms INTEGER,
  prior_note TEXT,
  superseded_by TEXT,
  expired_by TEXT,
  expired_at_ms INTEGER,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_calibration_decisions.create_index_agent_calibration_decisions_tenant_actor_prompt_idx",
    plane: "d1",
    table: "agent_calibration_decisions",
    index: "agent_calibration_decisions_tenant_actor_prompt_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_calibration_decisions_tenant_actor_prompt_idx ON agent_calibration_decisions (tenant_id, actor_key, prompt_key, status)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_commercial_accounts.create_table",
    plane: "d1",
    table: "agent_commercial_accounts",
    statement: `CREATE TABLE IF NOT EXISTS agent_commercial_accounts (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  tier TEXT NOT NULL,
  credits_usd REAL NOT NULL,
  included_runs INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_tenant_settings.create_table",
    plane: "d1",
    table: "agent_tenant_settings",
    statement: `CREATE TABLE IF NOT EXISTS agent_tenant_settings (
  tenant_id TEXT PRIMARY KEY,
  ads_enabled INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_credit_claims.create_table",
    plane: "d1",
    table: "agent_credit_claims",
    statement: `CREATE TABLE IF NOT EXISTS agent_credit_claims (
  credit_run_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  family TEXT NOT NULL,
  amount_usd REAL NOT NULL,
  created_at_ms INTEGER NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_credit_claims.create_index_agent_credit_claims_user_family_created_idx",
    plane: "d1",
    table: "agent_credit_claims",
    index: "agent_credit_claims_user_family_created_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_credit_claims_user_family_created_idx ON agent_credit_claims (user_id, family, created_at_ms)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_credit_redemptions.create_table",
    plane: "d1",
    table: "agent_credit_redemptions",
    statement: `CREATE TABLE IF NOT EXISTS agent_credit_redemptions (
  credit_run_id TEXT PRIMARY KEY,
  redeemed_by_run_id TEXT NOT NULL,
  redeemed_at_ms INTEGER NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_subscriptions.create_table",
    plane: "d1",
    table: "agent_subscriptions",
    statement: `CREATE TABLE IF NOT EXISTS agent_subscriptions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  tenant_id TEXT NOT NULL,
  plan_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  provider_payment_ref TEXT NOT NULL,
  status TEXT NOT NULL,
  period_start_ms INTEGER NOT NULL,
  period_end_ms INTEGER NOT NULL,
  canceled_at_ms INTEGER,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_subscriptions.create_unique_index_agent_subscriptions_payment_ref_idx",
    plane: "d1",
    table: "agent_subscriptions",
    index: "agent_subscriptions_payment_ref_idx",
    statement: `CREATE UNIQUE INDEX IF NOT EXISTS agent_subscriptions_payment_ref_idx ON agent_subscriptions (provider_payment_ref)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_subscriptions.create_index_agent_subscriptions_user_created_idx",
    plane: "d1",
    table: "agent_subscriptions",
    index: "agent_subscriptions_user_created_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_subscriptions_user_created_idx ON agent_subscriptions (user_id, created_at_ms)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_subscription_plans.create_table",
    plane: "d1",
    table: "agent_subscription_plans",
    statement: `CREATE TABLE IF NOT EXISTS agent_subscription_plans (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  price_usd REAL NOT NULL,
  period_days INTEGER NOT NULL,
  included_runs INTEGER NOT NULL,
  active INTEGER NOT NULL,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_commercial_accounts.alter_table_add_column_tier_source",
    plane: "d1",
    table: "agent_commercial_accounts",
    statement: `ALTER TABLE agent_commercial_accounts ADD COLUMN tier_source TEXT`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_journal_accounts.create_table",
    plane: "d1",
    table: "agent_journal_accounts",
    statement: `CREATE TABLE IF NOT EXISTS agent_journal_accounts (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_journal_entries.create_table",
    plane: "d1",
    table: "agent_journal_entries",
    statement: `CREATE TABLE IF NOT EXISTS agent_journal_entries (
  id TEXT PRIMARY KEY,
  transaction_ref TEXT NOT NULL,
  account_code TEXT NOT NULL,
  debit_usd REAL NOT NULL,
  credit_usd REAL NOT NULL,
  currency TEXT NOT NULL,
  tenant_id TEXT NOT NULL,
  run_request_id TEXT NOT NULL,
  family TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_journal_entries.create_index_agent_journal_entries_tenant_account_idx",
    plane: "d1",
    table: "agent_journal_entries",
    index: "agent_journal_entries_tenant_account_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_journal_entries_tenant_account_idx ON agent_journal_entries (tenant_id, account_code)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_journal_entries.create_index_agent_journal_entries_ref_idx",
    plane: "d1",
    table: "agent_journal_entries",
    index: "agent_journal_entries_ref_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_journal_entries_ref_idx ON agent_journal_entries (transaction_ref)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_paid_submissions.create_table",
    plane: "d1",
    table: "agent_paid_submissions",
    statement: `CREATE TABLE IF NOT EXISTS agent_paid_submissions (
  workflow_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  run_request_id TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_price_catalogue.create_table",
    plane: "d1",
    table: "agent_price_catalogue",
    statement: `CREATE TABLE IF NOT EXISTS agent_price_catalogue (
  family TEXT PRIMARY KEY,
  price_usd REAL NOT NULL,
  updated_at_ms INTEGER NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_native_ledger_rows.create_table",
    plane: "d1",
    table: "agent_native_ledger_rows",
    statement: `CREATE TABLE IF NOT EXISTS agent_native_ledger_rows (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  action TEXT NOT NULL,
  amount_usd REAL NOT NULL,
  currency TEXT NOT NULL,
  customer TEXT NOT NULL,
  gateway TEXT NOT NULL,
  gateway_ref TEXT NOT NULL,
  status TEXT NOT NULL,
  checkout_url TEXT NOT NULL,
  proposer_did TEXT NOT NULL,
  proof_signature TEXT NOT NULL,
  note TEXT NOT NULL,
  tenant_id TEXT NOT NULL,
  family TEXT NOT NULL,
  run_request_id TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_native_ledger_rows.create_unique_index_agent_native_ledger_rows_session_action_idx",
    plane: "d1",
    table: "agent_native_ledger_rows",
    index: "agent_native_ledger_rows_session_action_idx",
    statement: `CREATE UNIQUE INDEX IF NOT EXISTS agent_native_ledger_rows_session_action_idx ON agent_native_ledger_rows (session_id, action)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_native_ledger_rows.create_index_agent_native_ledger_rows_tenant_idx",
    plane: "d1",
    table: "agent_native_ledger_rows",
    index: "agent_native_ledger_rows_tenant_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_native_ledger_rows_tenant_idx ON agent_native_ledger_rows (tenant_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_native_ledger_rows.create_index_agent_native_ledger_rows_run_idx",
    plane: "d1",
    table: "agent_native_ledger_rows",
    index: "agent_native_ledger_rows_run_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_native_ledger_rows_run_idx ON agent_native_ledger_rows (run_request_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_subscriptions.alter_table_add_column_stripe_session_id",
    plane: "d1",
    table: "agent_subscriptions",
    statement: `ALTER TABLE agent_subscriptions ADD COLUMN stripe_session_id TEXT`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_subscriptions.alter_table_add_column_stripe_payment_intent_id",
    plane: "d1",
    table: "agent_subscriptions",
    statement: `ALTER TABLE agent_subscriptions ADD COLUMN stripe_payment_intent_id TEXT`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_billing_policy.create_table",
    plane: "d1",
    table: "agent_billing_policy",
    statement: `CREATE TABLE IF NOT EXISTS agent_billing_policy (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at_ms INTEGER NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_subscriptions.alter_table_add_column_provider_subscription_id",
    plane: "d1",
    table: "agent_subscriptions",
    statement: `ALTER TABLE agent_subscriptions ADD COLUMN provider_subscription_id TEXT`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_subscriptions.alter_table_add_column_provider_status",
    plane: "d1",
    table: "agent_subscriptions",
    statement: `ALTER TABLE agent_subscriptions ADD COLUMN provider_status TEXT`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_subscriptions.create_unique_index_agent_subscriptions_provider_subscription_idx",
    plane: "d1",
    table: "agent_subscriptions",
    index: "agent_subscriptions_provider_subscription_idx",
    statement: `CREATE UNIQUE INDEX IF NOT EXISTS agent_subscriptions_provider_subscription_idx ON agent_subscriptions (provider_subscription_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_referral_rules.create_table",
    plane: "d1",
    table: "agent_referral_rules",
    statement: `CREATE TABLE IF NOT EXISTS agent_referral_rules (
  id TEXT PRIMARY KEY,
  earn_amount_usd REAL NOT NULL,
  vesting_delay_ms INTEGER NOT NULL,
  redemption_scope TEXT NOT NULL,
  updated_at_ms INTEGER NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "seed.d1.agent_referral_rules.insert_default_rule",
    plane: "d1",
    table: "agent_referral_rules",
    statement: `INSERT OR IGNORE INTO agent_referral_rules (id, earn_amount_usd, vesting_delay_ms, redemption_scope, updated_at_ms) VALUES ('default', 0.5, 604800000, 'pay-per-run', 0)`,
    kind: "seed",
    form: "literal",
  },
  {
    code: "schema.d1.agent_referral_earnings.create_table",
    plane: "d1",
    table: "agent_referral_earnings",
    statement: `CREATE TABLE IF NOT EXISTS agent_referral_earnings (
  id TEXT PRIMARY KEY,
  referrer_user_id TEXT NOT NULL,
  referred_user_id TEXT NOT NULL,
  tenant_id TEXT NOT NULL,
  amount_usd REAL NOT NULL,
  redeemed_amount_usd REAL NOT NULL,
  earned_at_ms INTEGER NOT NULL,
  vested_at_ms INTEGER NOT NULL,
  redeemed_by_run_id TEXT,
  redeemed_at_ms INTEGER
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_referral_earnings.create_unique_index_agent_referral_earnings_referred_idx",
    plane: "d1",
    table: "agent_referral_earnings",
    index: "agent_referral_earnings_referred_idx",
    statement: `CREATE UNIQUE INDEX IF NOT EXISTS agent_referral_earnings_referred_idx ON agent_referral_earnings (referred_user_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_referral_earnings.create_index_agent_referral_earnings_referrer_idx",
    plane: "d1",
    table: "agent_referral_earnings",
    index: "agent_referral_earnings_referrer_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_referral_earnings_referrer_idx ON agent_referral_earnings (referrer_user_id, earned_at_ms)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_notification_preferences.create_table",
    plane: "d1",
    table: "agent_notification_preferences",
    statement: `CREATE TABLE IF NOT EXISTS agent_notification_preferences (
  user_id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  digest_enabled INTEGER NOT NULL,
  welcome_enabled INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_digest_sends.create_table",
    plane: "d1",
    table: "agent_digest_sends",
    statement: `CREATE TABLE IF NOT EXISTS agent_digest_sends (
  user_id TEXT NOT NULL,
  day TEXT NOT NULL,
  sent_at_ms INTEGER NOT NULL,
  PRIMARY KEY (user_id, day)
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_audit_policy_actions.create_table",
    plane: "d1",
    table: "agent_audit_policy_actions",
    statement: `CREATE TABLE IF NOT EXISTS agent_audit_policy_actions (
  action TEXT PRIMARY KEY,
  block_on_audit_failure INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_audit_policy_settings.create_table",
    plane: "d1",
    table: "agent_audit_policy_settings",
    statement: `CREATE TABLE IF NOT EXISTS agent_audit_policy_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at_ms INTEGER NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_audit_chain.create_table",
    plane: "d1",
    table: "agent_audit_chain",
    statement: `CREATE TABLE IF NOT EXISTS agent_audit_chain (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  sequence INTEGER NOT NULL,
  action TEXT NOT NULL,
  payload_hash TEXT NOT NULL,
  prev_hash TEXT NOT NULL,
  entry_hash TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_audit_chain.create_index_agent_audit_chain_tenant_seq_idx",
    plane: "d1",
    table: "agent_audit_chain",
    index: "agent_audit_chain_tenant_seq_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_audit_chain_tenant_seq_idx ON agent_audit_chain (tenant_id, sequence)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_audit_chain.create_index_agent_audit_chain_tenant_created_idx",
    plane: "d1",
    table: "agent_audit_chain",
    index: "agent_audit_chain_tenant_created_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_audit_chain_tenant_created_idx ON agent_audit_chain (tenant_id, created_at_ms)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_trace_records.create_table",
    plane: "d1",
    table: "agent_trace_records",
    statement: `CREATE TABLE IF NOT EXISTS agent_trace_records (
  id TEXT PRIMARY KEY,
  correlation_id TEXT NOT NULL,
  causation_id TEXT,
  acting_agent TEXT NOT NULL,
  principal TEXT NOT NULL,
  operation TEXT NOT NULL,
  outcome_code TEXT NOT NULL,
  latency_ms INTEGER,
  cost_units REAL,
  cost_detail_json TEXT,
  occurred_at_ms INTEGER NOT NULL,
  created_at_ms INTEGER NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_trace_records.create_index_agent_trace_records_correlation_idx",
    plane: "d1",
    table: "agent_trace_records",
    index: "agent_trace_records_correlation_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_trace_records_correlation_idx ON agent_trace_records (correlation_id, occurred_at_ms)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_trace_records.create_index_agent_trace_records_agent_idx",
    plane: "d1",
    table: "agent_trace_records",
    index: "agent_trace_records_agent_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_trace_records_agent_idx ON agent_trace_records (acting_agent, occurred_at_ms DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_proposals.create_table",
    plane: "d1",
    table: "agent_proposals",
    statement: `CREATE TABLE IF NOT EXISTS agent_proposals (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  proposer_agent TEXT NOT NULL,
  principal TEXT NOT NULL,
  state TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_proposals.create_index_agent_proposals_state_idx",
    plane: "d1",
    table: "agent_proposals",
    index: "agent_proposals_state_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_proposals_state_idx ON agent_proposals (state, updated_at_ms DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_proposal_transitions.create_table",
    plane: "d1",
    table: "agent_proposal_transitions",
    statement: `CREATE TABLE IF NOT EXISTS agent_proposal_transitions (
  id TEXT PRIMARY KEY,
  proposal_id TEXT NOT NULL,
  from_state TEXT,
  to_state TEXT NOT NULL,
  actor TEXT NOT NULL,
  gate_ref TEXT,
  created_at_ms INTEGER NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_proposal_transitions.create_index_agent_proposal_transitions_proposal_idx",
    plane: "d1",
    table: "agent_proposal_transitions",
    index: "agent_proposal_transitions_proposal_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_proposal_transitions_proposal_idx ON agent_proposal_transitions (proposal_id, created_at_ms)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_fleet_registry.create_table",
    plane: "d1",
    table: "agent_fleet_registry",
    statement: `CREATE TABLE IF NOT EXISTS agent_fleet_registry (
  agent_key TEXT PRIMARY KEY,
  class_name TEXT NOT NULL,
  binding TEXT NOT NULL,
  instance_scheme TEXT NOT NULL,
  migration_tag TEXT,
  operations_json TEXT NOT NULL,
  identity_json TEXT,
  do_schema_version INTEGER,
  updated_at_ms INTEGER NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_conformance_cells.create_table",
    plane: "d1",
    table: "agent_conformance_cells",
    statement: `CREATE TABLE IF NOT EXISTS agent_conformance_cells (
  agent_key TEXT NOT NULL,
  dimension TEXT NOT NULL,
  status TEXT NOT NULL,
  reference TEXT,
  updated_at_ms INTEGER NOT NULL,
    PRIMARY KEY (agent_key, dimension)
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_work_item_events.create_table",
    plane: "d1",
    table: "agent_work_item_events",
    statement: `CREATE TABLE IF NOT EXISTS agent_work_item_events (
  source TEXT NOT NULL,
  external_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  state TEXT NOT NULL,
  actor TEXT,
  occurred_at_ms INTEGER NOT NULL,
  payload_digest TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
    PRIMARY KEY (source, external_id)
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_work_item_events.create_index_agent_work_item_events_kind_idx",
    plane: "d1",
    table: "agent_work_item_events",
    index: "agent_work_item_events_kind_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_work_item_events_kind_idx ON agent_work_item_events (kind, occurred_at_ms DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_refund_policy.create_table",
    plane: "d1",
    table: "agent_refund_policy",
    statement: `CREATE TABLE IF NOT EXISTS agent_refund_policy (
  id TEXT PRIMARY KEY,
  window_days INTEGER NOT NULL,
  approver TEXT NOT NULL,
  allow_partial INTEGER NOT NULL,
  subscription_full_effect TEXT NOT NULL,
  subscription_partial_effect TEXT NOT NULL,
  pay_per_run_effect TEXT NOT NULL,
  credit_effect TEXT NOT NULL,
  updated_at_ms INTEGER NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_refunds.create_table",
    plane: "d1",
    table: "agent_refunds",
    statement: `CREATE TABLE IF NOT EXISTS agent_refunds (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  rail TEXT NOT NULL,
  tenant_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  original_payment_ref TEXT NOT NULL,
  subscription_id TEXT,
  payment_intent_id TEXT,
  family TEXT,
  original_amount_usd REAL NOT NULL,
  amount_usd REAL NOT NULL,
  original_paid_at_ms INTEGER NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL,
  approver_login TEXT,
  decision_note TEXT,
  gateway_refund_id TEXT,
  executed_at_ms INTEGER,
  entitlement_consequence TEXT,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_data_providers.create_table",
    plane: "d1",
    table: "agent_data_providers",
    statement: `CREATE TABLE IF NOT EXISTS agent_data_providers (
  id TEXT PRIMARY KEY,
  adapter_kind TEXT NOT NULL,
  lifecycle_state TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 0,
  precedence INTEGER NOT NULL,
  credential_ref TEXT,
  config_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_data_providers.create_index_agent_data_providers_precedence_idx",
    plane: "d1",
    table: "agent_data_providers",
    index: "agent_data_providers_precedence_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_data_providers_precedence_idx ON agent_data_providers (precedence)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_data_provider_routes.create_table",
    plane: "d1",
    table: "agent_data_provider_routes",
    statement: `CREATE TABLE IF NOT EXISTS agent_data_provider_routes (
  capability TEXT PRIMARY KEY,
  primary_provider_id TEXT NOT NULL,
  gap_fill_provider_id TEXT,
  min_tier TEXT NOT NULL DEFAULT 'freemium',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_data_captures.create_table",
    plane: "d1",
    table: "agent_data_captures",
    statement: `CREATE TABLE IF NOT EXISTS agent_data_captures (
  id TEXT PRIMARY KEY,
  provider_id TEXT NOT NULL,
  capability TEXT NOT NULL,
  request_params_json TEXT NOT NULL DEFAULT '{}',
  run_id TEXT NOT NULL,
  tenant_id TEXT NOT NULL,
  user_login TEXT,
  fetched_at TEXT NOT NULL,
  status TEXT NOT NULL,
  raw_kind TEXT,
  raw_blob_ref TEXT,
  raw_byte_size INTEGER,
  raw_sha256 TEXT,
  normalized_digest TEXT,
  retention_class TEXT NOT NULL,
  failure_error TEXT,
  failure_kind TEXT,
  failure_message TEXT,
  created_at TEXT NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_data_captures.create_index_agent_data_captures_run_idx",
    plane: "d1",
    table: "agent_data_captures",
    index: "agent_data_captures_run_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_data_captures_run_idx ON agent_data_captures (tenant_id, run_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_data_captures.create_index_agent_data_captures_provider_idx",
    plane: "d1",
    table: "agent_data_captures",
    index: "agent_data_captures_provider_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_data_captures_provider_idx ON agent_data_captures (tenant_id, provider_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_iv_history.create_table",
    plane: "d1",
    table: "agent_iv_history",
    statement: `CREATE TABLE IF NOT EXISTS agent_iv_history (
  symbol TEXT NOT NULL,
  date TEXT NOT NULL,
  atm_iv REAL NOT NULL,
  spot REAL NOT NULL,
  expiry_date TEXT NOT NULL,
  dte INTEGER NOT NULL,
  collected_at TEXT NOT NULL,
  PRIMARY KEY (symbol, date)
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_iv_history.create_index_agent_iv_history_symbol_date_idx",
    plane: "d1",
    table: "agent_iv_history",
    index: "agent_iv_history_symbol_date_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_iv_history_symbol_date_idx ON agent_iv_history (symbol, date DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_categories.create_table",
    plane: "d1",
    table: "agent_categories",
    statement: `CREATE TABLE IF NOT EXISTS agent_categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  description TEXT NOT NULL,
  icon TEXT NOT NULL,
  is_active INTEGER DEFAULT 1,
  sort_order INTEGER DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_referrals.create_table",
    plane: "d1",
    table: "agent_referrals",
    statement: `CREATE TABLE IF NOT EXISTS agent_referrals (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  title TEXT NOT NULL,
  url TEXT NOT NULL,
  category TEXT NOT NULL,
  reward_text TEXT NOT NULL,
  clicks INTEGER DEFAULT 0,
  signups INTEGER DEFAULT 0,
  created_at TEXT NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_ads.create_table",
    plane: "d1",
    table: "agent_ads",
    statement: `CREATE TABLE IF NOT EXISTS agent_ads (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  tagline TEXT NOT NULL,
  sponsor TEXT NOT NULL,
  badge TEXT NOT NULL,
  url TEXT NOT NULL,
  cta_text TEXT NOT NULL,
  accent_color TEXT NOT NULL,
  impressions INTEGER DEFAULT 0,
  clicks INTEGER DEFAULT 0,
  created_at TEXT NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_external_ads.create_table",
    plane: "d1",
    table: "agent_external_ads",
    statement: `CREATE TABLE IF NOT EXISTS agent_external_ads (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  network TEXT NOT NULL,
  placement TEXT NOT NULL,
  title TEXT NOT NULL,
  tagline TEXT NOT NULL,
  cta_text TEXT NOT NULL,
  target_url TEXT NOT NULL,
  banner_image_url TEXT,
  cpm_rate REAL DEFAULT 15.0,
  cpc_rate REAL DEFAULT 1.25,
  impressions INTEGER DEFAULT 0,
  clicks INTEGER DEFAULT 0,
  earnings REAL DEFAULT 0.0,
  is_active INTEGER DEFAULT 1,
  created_at TEXT NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.quote_source_setting.create_table",
    plane: "d1",
    table: "quote_source_setting",
    statement: `CREATE TABLE IF NOT EXISTS quote_source_setting (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  source TEXT NOT NULL,
  updated_at INTEGER NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.resource_sql_ops.create_table",
    plane: "d1",
    table: "resource_sql_ops",
    statement: `CREATE TABLE IF NOT EXISTS resource_sql_ops (
  ts_ms INTEGER NOT NULL,
  ns TEXT NOT NULL,
  op TEXT NOT NULL,
  rows_read INTEGER NOT NULL,
  rows_written INTEGER NOT NULL,
  caller TEXT,
  trigger TEXT,
  statement TEXT,
  tenant_id TEXT,
  run_id TEXT,
  session_ref TEXT
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.resource_daily_rollups.create_table",
    plane: "d1",
    table: "resource_daily_rollups",
    statement: `CREATE TABLE IF NOT EXISTS resource_daily_rollups (
  day TEXT NOT NULL,
  ns TEXT NOT NULL,
  op TEXT NOT NULL,
  caller TEXT NOT NULL,
  trigger TEXT NOT NULL,
  ops INTEGER NOT NULL,
  rows_read INTEGER NOT NULL,
  rows_written INTEGER NOT NULL,
  PRIMARY KEY (day, ns, op, caller, trigger)
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.resource_alert_state.create_table",
    plane: "d1",
    table: "resource_alert_state",
    statement: `CREATE TABLE IF NOT EXISTS resource_alert_state (
  budget TEXT NOT NULL,
  day TEXT NOT NULL,
  alerted_at INTEGER NOT NULL,
  delivered INTEGER NOT NULL,
  note TEXT,
  PRIMARY KEY (budget, day)
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.resource_comparison_reports.create_table",
    plane: "d1",
    table: "resource_comparison_reports",
    statement: `CREATE TABLE IF NOT EXISTS resource_comparison_reports (
  day TEXT PRIMARY KEY,
  generated_at INTEGER NOT NULL,
  report_json TEXT NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_mesh_trace_hops.create_table",
    plane: "d1",
    table: "agent_mesh_trace_hops",
    statement: `CREATE TABLE IF NOT EXISTS agent_mesh_trace_hops (
  trace_id TEXT NOT NULL,
  span_id TEXT NOT NULL,
  parent_span_id TEXT,
  kind TEXT NOT NULL,
  operation TEXT NOT NULL,
  timestamp_ms INTEGER NOT NULL,
  tenant_id TEXT,
  caller TEXT,
  agent_name TEXT,
  job_id TEXT,
  note TEXT,
  PRIMARY KEY (trace_id, span_id)
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_mesh_trace_hops.create_index_agent_mesh_trace_hops_trace_idx",
    plane: "d1",
    table: "agent_mesh_trace_hops",
    index: "agent_mesh_trace_hops_trace_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_mesh_trace_hops_trace_idx ON agent_mesh_trace_hops (trace_id, timestamp_ms)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_mesh_eval_results.create_table",
    plane: "d1",
    table: "agent_mesh_eval_results",
    statement: `CREATE TABLE IF NOT EXISTS agent_mesh_eval_results (
  run_id TEXT NOT NULL,
  task_id TEXT NOT NULL,
  door TEXT NOT NULL,
  class_name TEXT NOT NULL,
  seq INTEGER NOT NULL,
  passed INTEGER NOT NULL,
  outcome TEXT NOT NULL,
  refusal_code TEXT,
  failures_json TEXT NOT NULL,
  trace_id TEXT,
  trace_hop_kinds_json TEXT,
  trace_complete INTEGER,
  facts_json TEXT NOT NULL,
  started_at_ms INTEGER NOT NULL,
  duration_ms INTEGER NOT NULL,
  PRIMARY KEY (run_id, task_id)
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_mesh_eval_results.create_index_agent_mesh_eval_results_task_idx",
    plane: "d1",
    table: "agent_mesh_eval_results",
    index: "agent_mesh_eval_results_task_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_mesh_eval_results_task_idx ON agent_mesh_eval_results (task_id, started_at_ms)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_mesh_proposals.create_table",
    plane: "d1",
    table: "agent_mesh_proposals",
    statement: `CREATE TABLE IF NOT EXISTS agent_mesh_proposals (
  id TEXT PRIMARY KEY,
  signal_key TEXT NOT NULL,
  title TEXT NOT NULL,
  problem TEXT NOT NULL,
  proposed_change TEXT NOT NULL,
  expected_effect TEXT NOT NULL,
  falsification_criterion TEXT NOT NULL,
  evidence_refs_json TEXT NOT NULL,
  state TEXT NOT NULL,
  bar_verdict_json TEXT,
  filed_issue_number INTEGER,
  filed_issue_url TEXT,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_mesh_proposals.create_index_agent_mesh_proposals_signal_idx",
    plane: "d1",
    table: "agent_mesh_proposals",
    index: "agent_mesh_proposals_signal_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_mesh_proposals_signal_idx ON agent_mesh_proposals (signal_key, created_at_ms)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_mesh_proposals.create_index_agent_mesh_proposals_state_idx",
    plane: "d1",
    table: "agent_mesh_proposals",
    index: "agent_mesh_proposals_state_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_mesh_proposals_state_idx ON agent_mesh_proposals (state, created_at_ms)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_tenant_settings.alter_table_add_column_auto_refresh_enabled",
    plane: "d1",
    table: "agent_tenant_settings",
    statement: `ALTER TABLE agent_tenant_settings ADD COLUMN auto_refresh_enabled INTEGER NOT NULL DEFAULT 0`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_tenant_settings.alter_table_add_column_auto_refresh_interval_s",
    plane: "d1",
    table: "agent_tenant_settings",
    statement: `ALTER TABLE agent_tenant_settings ADD COLUMN auto_refresh_interval_s INTEGER NOT NULL DEFAULT 15`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_price_catalogue.alter_table_add_column_approval_status",
    plane: "d1",
    table: "agent_price_catalogue",
    statement: `ALTER TABLE agent_price_catalogue ADD COLUMN approval_status TEXT NOT NULL DEFAULT 'proposed'`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_price_catalogue.alter_table_add_column_approved_by",
    plane: "d1",
    table: "agent_price_catalogue",
    statement: `ALTER TABLE agent_price_catalogue ADD COLUMN approved_by TEXT`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_price_catalogue.alter_table_add_column_approved_at_ms",
    plane: "d1",
    table: "agent_price_catalogue",
    statement: `ALTER TABLE agent_price_catalogue ADD COLUMN approved_at_ms INTEGER`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_tenant_settings.alter_table_add_column_data_provider_id",
    plane: "d1",
    table: "agent_tenant_settings",
    statement: `ALTER TABLE agent_tenant_settings ADD COLUMN data_provider_id TEXT NOT NULL DEFAULT 'etrade'`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_tenant_settings.alter_table_add_column_broker_id",
    plane: "d1",
    table: "agent_tenant_settings",
    statement: `ALTER TABLE agent_tenant_settings ADD COLUMN broker_id TEXT NOT NULL DEFAULT 'etrade'`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_tenant_settings.alter_table_add_column_turn_step_timeout_ms",
    plane: "d1",
    table: "agent_tenant_settings",
    statement: `ALTER TABLE agent_tenant_settings ADD COLUMN turn_step_timeout_ms INTEGER`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_tenant_settings.alter_table_add_column_slo_uptime_target_ratio",
    plane: "d1",
    table: "agent_tenant_settings",
    statement: `ALTER TABLE agent_tenant_settings ADD COLUMN slo_uptime_target_ratio REAL`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_tenant_settings.alter_table_add_column_slo_p95_latency_max_ms",
    plane: "d1",
    table: "agent_tenant_settings",
    statement: `ALTER TABLE agent_tenant_settings ADD COLUMN slo_p95_latency_max_ms INTEGER`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_payment_proof_redemptions.create_table",
    plane: "d1",
    table: "agent_payment_proof_redemptions",
    statement: `CREATE TABLE IF NOT EXISTS agent_payment_proof_redemptions (
  redemption_key TEXT PRIMARY KEY,
  run_request_id TEXT NOT NULL,
  rail TEXT NOT NULL,
  payer TEXT,
  redeemed_at_ms INTEGER NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_billing_customers.create_table",
    plane: "d1",
    table: "agent_billing_customers",
    statement: `CREATE TABLE IF NOT EXISTS agent_billing_customers (
  user_id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  stripe_customer_id TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_referral_attributions.create_table",
    plane: "d1",
    table: "agent_referral_attributions",
    statement: `CREATE TABLE IF NOT EXISTS agent_referral_attributions (
  referred_user_id TEXT PRIMARY KEY,
  referrer_user_id TEXT NOT NULL,
  tenant_id TEXT NOT NULL,
  source TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_referral_attributions.create_index_agent_referral_attributions_referrer_idx",
    plane: "d1",
    table: "agent_referral_attributions",
    index: "agent_referral_attributions_referrer_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_referral_attributions_referrer_idx ON agent_referral_attributions (referrer_user_id, created_at_ms)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_store_operators.create_table",
    plane: "d1",
    table: "agent_store_operators",
    statement: `CREATE TABLE IF NOT EXISTS agent_store_operators (
  login TEXT PRIMARY KEY,
  added_by TEXT NOT NULL,
  added_at_ms INTEGER NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_dead_letter_records.create_table",
    plane: "d1",
    table: "agent_dead_letter_records",
    statement: `CREATE TABLE IF NOT EXISTS agent_dead_letter_records (
  id TEXT PRIMARY KEY,
  queue TEXT NOT NULL,
  reason TEXT NOT NULL,
  message_id TEXT,
  run_id TEXT,
  unit_id TEXT,
  actor_login TEXT,
  actor_kind TEXT,
  subscriber TEXT,
  detail TEXT,
  envelope_json TEXT,
  created_at_ms INTEGER NOT NULL,
  replayed_at_ms INTEGER,
  replay_outcome TEXT,
  replay_token TEXT
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.dlq_depth_state.create_table",
    plane: "d1",
    table: "dlq_depth_state",
    statement: `CREATE TABLE IF NOT EXISTS dlq_depth_state (
  id TEXT PRIMARY KEY,
  alerted_at_ms INTEGER,
  depth_at_alert INTEGER,
  claim_token TEXT
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_breaker_state.create_table",
    plane: "d1",
    table: "agent_breaker_state",
    statement: `CREATE TABLE IF NOT EXISTS agent_breaker_state (
  provider_id TEXT PRIMARY KEY,
  state TEXT NOT NULL,
  consecutive_failures INTEGER NOT NULL,
  opened_at_ms INTEGER,
  last_failure_at_ms INTEGER,
  total_calls INTEGER NOT NULL,
  total_successes INTEGER NOT NULL,
  total_failures INTEGER NOT NULL,
  total_trips INTEGER NOT NULL,
  total_fallbacks INTEGER NOT NULL,
  total_rejected INTEGER NOT NULL,
  transition_seq INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.breaker_trip_alerts.create_table",
    plane: "d1",
    table: "breaker_trip_alerts",
    statement: `CREATE TABLE IF NOT EXISTS breaker_trip_alerts (
  transition_id TEXT PRIMARY KEY,
  alerted_at_ms INTEGER,
  claim_token TEXT
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_digest_subscriber_emails.create_table",
    plane: "d1",
    table: "agent_digest_subscriber_emails",
    statement: `CREATE TABLE IF NOT EXISTS agent_digest_subscriber_emails (
  user_id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  email TEXT NOT NULL,
  updated_at_ms INTEGER NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_digest_pass_days.create_table",
    plane: "d1",
    table: "agent_digest_pass_days",
    statement: `CREATE TABLE IF NOT EXISTS agent_digest_pass_days (
  day TEXT PRIMARY KEY,
  ran_at_ms INTEGER NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_refund_policy.alter_table_add_column_approved_kinds",
    plane: "d1",
    table: "agent_refund_policy",
    statement: `ALTER TABLE agent_refund_policy ADD COLUMN approved_kinds TEXT NOT NULL DEFAULT '[]'`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_refund_policy.alter_table_add_column_approved_by",
    plane: "d1",
    table: "agent_refund_policy",
    statement: `ALTER TABLE agent_refund_policy ADD COLUMN approved_by TEXT`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_refund_policy.alter_table_add_column_approved_at_ms",
    plane: "d1",
    table: "agent_refund_policy",
    statement: `ALTER TABLE agent_refund_policy ADD COLUMN approved_at_ms INTEGER`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_cfpay_channel_purchases.create_table",
    plane: "d1",
    table: "agent_cfpay_channel_purchases",
    statement: `CREATE TABLE IF NOT EXISTS agent_cfpay_channel_purchases (
  id TEXT PRIMARY KEY,
  user_login TEXT NOT NULL,
  tenant_id TEXT NOT NULL,
  email TEXT NOT NULL,
  family TEXT NOT NULL,
  expected_price_usd REAL NOT NULL,
  status TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL,
  fulfilled_at_ms INTEGER,
  payment_intent_id TEXT,
  fulfil_skipped_reason TEXT
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_cfpay_channel_purchases.create_index_idx_cfpay_channel_user",
    plane: "d1",
    table: "agent_cfpay_channel_purchases",
    index: "idx_cfpay_channel_user",
    statement: `CREATE INDEX IF NOT EXISTS idx_cfpay_channel_user ON agent_cfpay_channel_purchases (user_login)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_shard_jobs.alter_table_add_column_workflow_run_id",
    plane: "d1",
    table: "agent_shard_jobs",
    statement: `ALTER TABLE agent_shard_jobs ADD COLUMN workflow_run_id TEXT`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_tenant_channels.create_table",
    plane: "d1",
    table: "agent_tenant_channels",
    statement: `CREATE TABLE IF NOT EXISTS agent_tenant_channels (
  tenant_id TEXT PRIMARY KEY,
  email_enabled INTEGER NOT NULL DEFAULT 1,
  slack_enabled INTEGER NOT NULL DEFAULT 1,
  webhook_enabled INTEGER NOT NULL DEFAULT 1,
  copilot_enabled INTEGER NOT NULL DEFAULT 1,
  docs_enabled INTEGER NOT NULL DEFAULT 1,
  updated_at_ms INTEGER NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_commercial_accounts.alter_table_add_column_unlimited_free_granted_by",
    plane: "d1",
    table: "agent_commercial_accounts",
    statement: `ALTER TABLE agent_commercial_accounts ADD COLUMN unlimited_free_granted_by TEXT`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_commercial_accounts.alter_table_add_column_unlimited_free_reason",
    plane: "d1",
    table: "agent_commercial_accounts",
    statement: `ALTER TABLE agent_commercial_accounts ADD COLUMN unlimited_free_reason TEXT`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_commercial_accounts.alter_table_add_column_unlimited_free_expires_at_ms",
    plane: "d1",
    table: "agent_commercial_accounts",
    statement: `ALTER TABLE agent_commercial_accounts ADD COLUMN unlimited_free_expires_at_ms INTEGER`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_subscription_plans.alter_table_add_column_trial_days",
    plane: "d1",
    table: "agent_subscription_plans",
    statement: `ALTER TABLE agent_subscription_plans ADD COLUMN trial_days INTEGER`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_onboarding_state.create_table",
    plane: "d1",
    table: "agent_onboarding_state",
    statement: `CREATE TABLE IF NOT EXISTS agent_onboarding_state (
  user_login TEXT PRIMARY KEY,
  tenant_id TEXT,
  current_step INTEGER NOT NULL DEFAULT 1,
  completed_at_ms INTEGER,
  trial_plan_id TEXT,
  trial_started_at_ms INTEGER,
  updated_at_ms INTEGER NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_free_run_allowances.create_table",
    plane: "d1",
    table: "agent_free_run_allowances",
    statement: `CREATE TABLE IF NOT EXISTS agent_free_run_allowances (
  family TEXT PRIMARY KEY,
  runs INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_free_run_counts.create_table",
    plane: "d1",
    table: "agent_free_run_counts",
    statement: `CREATE TABLE IF NOT EXISTS agent_free_run_counts (
  user_login TEXT NOT NULL,
  family TEXT NOT NULL,
  month TEXT NOT NULL,
  used INTEGER NOT NULL DEFAULT 0,
  updated_at_ms INTEGER NOT NULL,
  PRIMARY KEY (user_login, family, month)
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "seed.d1.agent_free_run_allowances.insert_default_allowances",
    plane: "d1",
    table: "agent_free_run_allowances",
    statement: `INSERT OR IGNORE INTO agent_free_run_allowances (family, runs, updated_at_ms) VALUES
  ('stock', 10, 0),
  ('goal', 10, 0),
  ('options', 10, 0),
  ('strategy', 10, 0)`,
    kind: "seed",
    form: "literal",
  },
  {
    code: "schema.d1.agent_iv_history.alter_table_add_column_broker",
    plane: "d1",
    table: "agent_iv_history",
    statement: `ALTER TABLE agent_iv_history ADD COLUMN broker TEXT NOT NULL DEFAULT 'etrade'`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.job_pipeline_definitions.create_table",
    plane: "d1",
    table: "job_pipeline_definitions",
    statement: `CREATE TABLE IF NOT EXISTS job_pipeline_definitions (
      job_id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      definition_json TEXT NOT NULL,
      version INTEGER NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #5865 — the append-only definition history (historical replay).
    code: "schema.d1.job_pipeline_definition_versions.create_table",
    plane: "d1",
    table: "job_pipeline_definition_versions",
    statement: `CREATE TABLE IF NOT EXISTS job_pipeline_definition_versions (
      id TEXT PRIMARY KEY,
      job_id TEXT NOT NULL,
      version INTEGER NOT NULL,
      definition_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #5865 — every existing job's current definition becomes its
    // first history row. INSERT OR IGNORE: idempotent, so a retry (or a
    // recreation) never duplicates a version. DML lives here as a seed,
    // the same way the other data migrations in this plane do.
    code: "seed.d1.job_pipeline_definition_versions.backfill_from_definitions",
    plane: "d1",
    table: "job_pipeline_definition_versions",
    statement: `INSERT OR IGNORE INTO job_pipeline_definition_versions (id, job_id, version, definition_json, updated_at) SELECT job_id || ':' || version, job_id, version, definition_json, updated_at FROM job_pipeline_definitions`,
    kind: "seed",
    form: "literal",
  },
  {
    code: "schema.d1.job_pipeline_instances.create_table",
    plane: "d1",
    table: "job_pipeline_instances",
    statement: `CREATE TABLE IF NOT EXISTS job_pipeline_instances (
      job_id TEXT PRIMARY KEY,
      state TEXT NOT NULL,
      desired_state TEXT NOT NULL,
      current_run_id TEXT,
      run_started_at TEXT,
      run_trigger TEXT,
      checkpoint_json TEXT,
      stage_checkpoint_json TEXT,
      stage_desired_json TEXT,
      last_error TEXT,
      updated_at TEXT NOT NULL
    )`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.job_pipeline_artifacts.create_table",
    plane: "d1",
    table: "job_pipeline_artifacts",
    statement: `CREATE TABLE IF NOT EXISTS job_pipeline_artifacts (
      id TEXT PRIMARY KEY,
      run_id TEXT NOT NULL,
      artifact_key TEXT NOT NULL,
      value_json TEXT NOT NULL
    )`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.job_pipeline_artifacts.create_index_idx_job_pipeline_artifacts_run",
    plane: "d1",
    table: "job_pipeline_artifacts",
    index: "idx_job_pipeline_artifacts_run",
    statement: `CREATE INDEX IF NOT EXISTS idx_job_pipeline_artifacts_run
      ON job_pipeline_artifacts (run_id, artifact_key)`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6028/#6202 — the D1 mirror of the DO stage rows (one terminal
    // row per executed stage). `tenant_id` is the projection stamp, as
    // job_run_records carries it.
    code: "schema.d1.job_stage_events.create_table",
    plane: "d1",
    table: "job_stage_events",
    statement: `CREATE TABLE IF NOT EXISTS job_stage_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_key TEXT NOT NULL UNIQUE,
      claim_key TEXT NOT NULL,
      run_id TEXT NOT NULL,
      job_id TEXT NOT NULL,
      stage_id TEXT NOT NULL,
      unit_id TEXT,
      action TEXT NOT NULL,
      at TEXT NOT NULL,
      started_at TEXT,
      ended_at TEXT,
      detail TEXT,
      stage_status TEXT,
      duration_ms INTEGER,
      unit_count INTEGER,
      failed_unit_count INTEGER,
      result_ref TEXT,
      definition_version INTEGER,
      tenant_id TEXT
    )`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.job_stage_events.create_index_job_stage_events_run_stage_idx",
    plane: "d1",
    table: "job_stage_events",
    index: "job_stage_events_run_stage_idx",
    statement: `CREATE UNIQUE INDEX IF NOT EXISTS job_stage_events_run_stage_idx
      ON job_stage_events (run_id, stage_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    // #6151 S3 — saved nav presets (migration 0085). One row per
    // saved preset: the map is a JSON object over the availability
    // ids (top-level + `<parentId>:<subId>` sub-item keys). Names
    // are unique per user (UNIQUE index below) — a duplicate name
    // is a 409, never a second row.
    code: "schema.d1.agent_nav_presets.create_table",
    plane: "d1",
    table: "agent_nav_presets",
    statement: `CREATE TABLE IF NOT EXISTS agent_nav_presets (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      map_json TEXT NOT NULL,
      created_at_ms INTEGER NOT NULL,
      updated_at_ms INTEGER NOT NULL
    )`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_nav_presets.create_index_agent_nav_presets_user_name_idx",
    plane: "d1",
    table: "agent_nav_presets",
    index: "agent_nav_presets_user_name_idx",
    statement: `CREATE UNIQUE INDEX IF NOT EXISTS agent_nav_presets_user_name_idx
      ON agent_nav_presets (user_id, name)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_nav_presets.create_index_agent_nav_presets_user_idx",
    plane: "d1",
    table: "agent_nav_presets",
    index: "agent_nav_presets_user_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_nav_presets_user_idx
      ON agent_nav_presets (user_id, updated_at_ms DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    // #6151 S3 — current nav selection (migration 0085). One row
    // per user: the active saved preset id (null for a custom
    // selection) and the current map. The nav-availability
    // endpoint reads this row as its base.
    code: "schema.d1.agent_nav_preset_state.create_table",
    plane: "d1",
    table: "agent_nav_preset_state",
    statement: `CREATE TABLE IF NOT EXISTS agent_nav_preset_state (
      user_id TEXT PRIMARY KEY,
      active_preset_id TEXT,
      map_json TEXT,
      updated_at_ms INTEGER NOT NULL
    )`,
    kind: "schema",
    form: "literal",
  },
  {
    // #6151 S4 — tenant nav allowance (migration 0087). One row
    // per tenant: the nav ids the tenant gets at all (JSON array
    // over the availability ids). Absent means the tenant gets
    // everything the platform enables.
    code: "schema.d1.agent_nav_tenant_allowances.create_table",
    plane: "d1",
    table: "agent_nav_tenant_allowances",
    statement: `CREATE TABLE IF NOT EXISTS agent_nav_tenant_allowances (
      tenant_id TEXT PRIMARY KEY,
      allowed_ids_json TEXT NOT NULL,
      updated_at_ms INTEGER NOT NULL,
      updated_by TEXT NOT NULL
    )`,
    kind: "schema",
    form: "literal",
  },
  {
    // #6151 S4 — per-user nav allow-list (migration 0087). One
    // row per user: the nav ids that user may see (JSON array)
    // plus whether saved presets are available to them. The row
    // never widens beyond the tenant allowance (the store refuses
    // an exceeding write).
    code: "schema.d1.agent_nav_user_allowlists.create_table",
    plane: "d1",
    table: "agent_nav_user_allowlists",
    statement: `CREATE TABLE IF NOT EXISTS agent_nav_user_allowlists (
      user_id TEXT PRIMARY KEY,
      tenant_id TEXT,
      allowed_ids_json TEXT NOT NULL,
      saved_presets_allowed INTEGER NOT NULL,
      updated_at_ms INTEGER NOT NULL,
      updated_by TEXT NOT NULL
    )`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_nav_user_allowlists.create_index_agent_nav_user_allowlists_tenant_idx",
    plane: "d1",
    table: "agent_nav_user_allowlists",
    index: "agent_nav_user_allowlists_tenant_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_nav_user_allowlists_tenant_idx
      ON agent_nav_user_allowlists (tenant_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    // #6151 S4 — persona-default override (migration 0087). One
    // row per persona: the built-in preset key that persona's
    // fresh users start from. Absent means the shipped config
    // (nav-config.json `personaDefaults`).
    code: "schema.d1.agent_nav_persona_defaults.create_table",
    plane: "d1",
    table: "agent_nav_persona_defaults",
    statement: `CREATE TABLE IF NOT EXISTS agent_nav_persona_defaults (
      persona TEXT PRIMARY KEY,
      preset_key TEXT NOT NULL,
      updated_at_ms INTEGER NOT NULL,
      updated_by TEXT NOT NULL
    )`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.job_run_records.create_table",
    plane: "d1",
    table: "job_run_records",
    statement: `CREATE TABLE IF NOT EXISTS job_run_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      system TEXT NOT NULL,
      job_id TEXT NOT NULL,
      operation TEXT NOT NULL,
      started TEXT NOT NULL,
      finished TEXT NOT NULL,
      outcome TEXT NOT NULL,
      triggered_by TEXT NOT NULL,
      trigger_text TEXT,
      schedule_id TEXT,
      async_job_id TEXT,
      workflow_id TEXT,
      error_text TEXT,
      detail TEXT,
      descriptor TEXT,
      artifact_refs_json TEXT
    )`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.job_run_records.create_index_job_run_records_job_idx",
    plane: "d1",
    table: "job_run_records",
    index: "job_run_records_job_idx",
    statement: `CREATE INDEX IF NOT EXISTS job_run_records_job_idx
      ON job_run_records (job_id, started DESC, id DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.job_run_records.create_index_job_run_records_recent_idx",
    plane: "d1",
    table: "job_run_records",
    index: "job_run_records_recent_idx",
    statement: `CREATE INDEX IF NOT EXISTS job_run_records_recent_idx ON job_run_records (started DESC, id DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_top_up_drafts.create_table",
    plane: "d1",
    table: "agent_top_up_drafts",
    statement: `CREATE TABLE IF NOT EXISTS agent_top_up_drafts (
  id TEXT PRIMARY KEY,
  user_login TEXT NOT NULL,
  tenant_id TEXT NOT NULL,
  email TEXT NOT NULL,
  amount_usd REAL NOT NULL,
  rail TEXT NOT NULL,
  status TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL,
  credited_at_ms INTEGER,
  payment_intent_id TEXT,
  checkout_session_id TEXT,
  challenge_nonce TEXT
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_top_up_drafts.create_index_idx_top_up_user",
    plane: "d1",
    table: "agent_top_up_drafts",
    index: "idx_top_up_user",
    statement: `CREATE INDEX IF NOT EXISTS idx_top_up_user ON agent_top_up_drafts (user_login)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_subscription_plans.alter_table_add_column_approval_status",
    plane: "d1",
    table: "agent_subscription_plans",
    statement: `ALTER TABLE agent_subscription_plans ADD COLUMN approval_status TEXT NOT NULL DEFAULT 'proposed'`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_subscription_plans.alter_table_add_column_approved_by",
    plane: "d1",
    table: "agent_subscription_plans",
    statement: `ALTER TABLE agent_subscription_plans ADD COLUMN approved_by TEXT`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_subscription_plans.alter_table_add_column_approved_at_ms",
    plane: "d1",
    table: "agent_subscription_plans",
    statement: `ALTER TABLE agent_subscription_plans ADD COLUMN approved_at_ms INTEGER`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "seed.d1.agent_subscription_plans.update_approve_proposed",
    plane: "d1",
    table: "agent_subscription_plans",
    statement: `UPDATE agent_subscription_plans SET approval_status = 'approved' WHERE approval_status = 'proposed'`,
    kind: "seed",
    form: "literal",
  },
  {
    code: "schema.d1.agent_user_profiles.create_table",
    plane: "d1",
    table: "agent_user_profiles",
    statement: `CREATE TABLE IF NOT EXISTS agent_user_profiles (
  user_login TEXT PRIMARY KEY,
  display_name TEXT,
  phone TEXT,
  updated_at_ms INTEGER NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_user_profiles.alter_table_add_column_email",
    plane: "d1",
    table: "agent_user_profiles",
    statement: `ALTER TABLE agent_user_profiles ADD COLUMN email TEXT`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_profile_idempotency_keys.create_table",
    plane: "d1",
    table: "agent_profile_idempotency_keys",
    statement: `CREATE TABLE IF NOT EXISTS agent_profile_idempotency_keys (
  idempotency_key TEXT PRIMARY KEY,
  user_login TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    // #5160 — migration 0088 rebuilds agent_user_profiles (the
    // 0058 price-catalogue rebuild precedent): the old key was
    // the login alone, which cannot hold one row per tenant for
    // the same user. The new key is (internal_user_id,
    // tenant_id); user_login stays as a column (backfill + compat
    // reads). Legacy rows carry NULL keys and are re-keyed by
    // the sign-in refresh (provenance 'user' is stamped in code,
    // not SQL — the columns hold user-saved values by definition).
    code: "schema.d1.agent_user_profiles.alter_table_rename_to_agent_user_profiles_legacy",
    plane: "d1",
    table: "agent_user_profiles",
    statement: `ALTER TABLE agent_user_profiles RENAME TO agent_user_profiles_legacy`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_user_profiles.create_table_m0088",
    plane: "d1",
    table: "agent_user_profiles",
    statement: `CREATE TABLE agent_user_profiles (
  user_login TEXT NOT NULL,
  display_name TEXT,
  phone TEXT,
  email TEXT,
  updated_at_ms INTEGER NOT NULL,
  internal_user_id TEXT,
  tenant_id TEXT,
  idp_issuer TEXT,
  idp_attributes_json TEXT,
  provenance_json TEXT,
  idp_updated_at_ms INTEGER,
  PRIMARY KEY (internal_user_id, tenant_id)
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "seed.d1.agent_user_profiles.insert_from_legacy",
    plane: "d1",
    table: "agent_user_profiles",
    statement: `INSERT INTO agent_user_profiles (user_login, display_name, phone, email, updated_at_ms, internal_user_id, tenant_id, idp_issuer, idp_attributes_json, provenance_json, idp_updated_at_ms)
  SELECT user_login, display_name, phone, email, updated_at_ms, NULL, NULL, NULL, NULL, NULL, NULL
  FROM agent_user_profiles_legacy`,
    kind: "seed",
    form: "literal",
  },
  {
    code: "schema.d1.agent_user_profiles_legacy.drop_table",
    plane: "d1",
    table: "agent_user_profiles_legacy",
    statement: `DROP TABLE agent_user_profiles_legacy`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_user_profiles.create_unique_index_agent_user_profiles_login_tenant_idx",
    plane: "d1",
    table: "agent_user_profiles",
    index: "agent_user_profiles_login_tenant_idx",
    statement: `CREATE UNIQUE INDEX IF NOT EXISTS agent_user_profiles_login_tenant_idx
      ON agent_user_profiles (user_login, tenant_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    // #5160 — the lookup index: one row per (tenant, attribute,
    // normalized value, identity) → the match source (idp =
    // provider-verified attribute, user = user-typed contact
    // field). The identity is part of the key so two identities
    // in one tenant can claim the same value — the lookup then
    // returns BOTH and the caller fails closed ambiguous.
    // Exact-match lookup only.
    code: "schema.d1.agent_identity_attribute_index.create_table",
    plane: "d1",
    table: "agent_identity_attribute_index",
    statement: `CREATE TABLE IF NOT EXISTS agent_identity_attribute_index (
  tenant_id TEXT NOT NULL,
  attribute_name TEXT NOT NULL,
  attribute_value_normalized TEXT NOT NULL,
  internal_user_id TEXT NOT NULL,
  source TEXT NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  PRIMARY KEY (tenant_id, attribute_name, attribute_value_normalized, internal_user_id)
)`,
    kind: "schema",
    form: "literal",
  },
  {
    // #6102 — migration 0089 replaces the DO mas_events data layer
    // with D1: the D1 row IS the record (no projection, no
    // projected_at_ms, no backfill of existing DO rows). Columns
    // mirror the DO row exactly; the six indexes mirror the DO
    // table's six (see schema.orm.mas_events in ormCatalogue.ts).
    code: "schema.d1.mas_events.create_table",
    plane: "d1",
    table: "mas_events",
    statement: `CREATE TABLE IF NOT EXISTS mas_events (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  type TEXT NOT NULL,
  agent TEXT NOT NULL,
  payload TEXT NOT NULL,
  created_at TEXT NOT NULL,
  previous_event_hash TEXT,
  event_hash TEXT,
  platform_id TEXT,
  tenant_id TEXT,
  principal_id TEXT,
  correlation_id TEXT,
  trace_id TEXT
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.mas_events.create_index_idx_mas_events_created",
    plane: "d1",
    table: "mas_events",
    index: "idx_mas_events_created",
    statement: `CREATE INDEX IF NOT EXISTS idx_mas_events_created ON mas_events(created_at, id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.mas_events.create_index_idx_mas_events_session_type",
    plane: "d1",
    table: "mas_events",
    index: "idx_mas_events_session_type",
    statement: `CREATE INDEX IF NOT EXISTS idx_mas_events_session_type ON mas_events(session_id, type, created_at DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.mas_events.create_index_idx_mas_events_tenant_created",
    plane: "d1",
    table: "mas_events",
    index: "idx_mas_events_tenant_created",
    statement: `CREATE INDEX IF NOT EXISTS idx_mas_events_tenant_created ON mas_events(tenant_id, created_at DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.mas_events.create_index_idx_mas_events_principal_created",
    plane: "d1",
    table: "mas_events",
    index: "idx_mas_events_principal_created",
    statement: `CREATE INDEX IF NOT EXISTS idx_mas_events_principal_created ON mas_events(principal_id, created_at DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.mas_events.create_index_idx_mas_events_type_created",
    plane: "d1",
    table: "mas_events",
    index: "idx_mas_events_type_created",
    statement: `CREATE INDEX IF NOT EXISTS idx_mas_events_type_created ON mas_events(type, created_at DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.mas_events.create_index_idx_mas_events_correlation",
    plane: "d1",
    table: "mas_events",
    index: "idx_mas_events_correlation",
    statement: `CREATE INDEX IF NOT EXISTS idx_mas_events_correlation ON mas_events(correlation_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.job_enriched_datasets.create_table",
    plane: "d1",
    table: "job_enriched_datasets",
    statement: `CREATE TABLE IF NOT EXISTS job_enriched_datasets (
      id TEXT PRIMARY KEY,
      created_at TEXT NOT NULL,
      job_id TEXT NOT NULL,
      feed_job_id TEXT NOT NULL,
      source_id TEXT NOT NULL,
      dataset TEXT NOT NULL,
      run_id TEXT NOT NULL,
      status TEXT NOT NULL,
      as_of TEXT NOT NULL,
      rows_persisted INTEGER NOT NULL,
      artifact_json TEXT NOT NULL
    )`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.job_enriched_datasets.create_index_idx_job_enriched_datasets_job",
    plane: "d1",
    table: "job_enriched_datasets",
    index: "idx_job_enriched_datasets_job",
    statement: `CREATE INDEX IF NOT EXISTS idx_job_enriched_datasets_job
      ON job_enriched_datasets (job_id, created_at DESC, id DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.job_analyzed_datasets.create_table",
    plane: "d1",
    table: "job_analyzed_datasets",
    statement: `CREATE TABLE IF NOT EXISTS job_analyzed_datasets (
      id TEXT PRIMARY KEY,
      created_at TEXT NOT NULL,
      job_id TEXT NOT NULL,
      enrich_job_id TEXT NOT NULL,
      source_id TEXT NOT NULL,
      dataset TEXT NOT NULL,
      run_id TEXT NOT NULL,
      status TEXT NOT NULL,
      as_of TEXT NOT NULL,
      rows_persisted INTEGER NOT NULL,
      artifact_json TEXT NOT NULL
    )`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.job_analyzed_datasets.create_index_idx_job_analyzed_datasets_job",
    plane: "d1",
    table: "job_analyzed_datasets",
    index: "idx_job_analyzed_datasets_job",
    statement: `CREATE INDEX IF NOT EXISTS idx_job_analyzed_datasets_job
      ON job_analyzed_datasets (job_id, created_at DESC, id DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_product_bundles.create_table",
    plane: "d1",
    table: "agent_product_bundles",
    statement: `CREATE TABLE IF NOT EXISTS agent_product_bundles (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  member_product_ids TEXT NOT NULL,
  price_usd REAL NOT NULL,
  period_days INTEGER NOT NULL,
  included_runs_per_member INTEGER NOT NULL,
  approval_status TEXT NOT NULL DEFAULT 'proposed',
  approved_by TEXT,
  approved_at_ms INTEGER,
  active INTEGER NOT NULL,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_bundle_purchases.create_table",
    plane: "d1",
    table: "agent_bundle_purchases",
    statement: `CREATE TABLE IF NOT EXISTS agent_bundle_purchases (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  tenant_id TEXT NOT NULL,
  bundle_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  provider_payment_ref TEXT NOT NULL,
  stripe_session_id TEXT,
  stripe_payment_intent_id TEXT,
  provider_subscription_id TEXT UNIQUE,
  provider_status TEXT,
  status TEXT NOT NULL,
  period_start_ms INTEGER NOT NULL,
  period_end_ms INTEGER NOT NULL,
  canceled_at_ms INTEGER,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_bundle_entitlements.create_table",
    plane: "d1",
    table: "agent_bundle_entitlements",
    statement: `CREATE TABLE IF NOT EXISTS agent_bundle_entitlements (
  id TEXT PRIMARY KEY,
  bundle_purchase_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  tenant_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  included_runs INTEGER NOT NULL,
  period_start_ms INTEGER NOT NULL,
  period_end_ms INTEGER NOT NULL,
  status TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_bundle_purchases.create_index_idx_bundle_purchases_user",
    plane: "d1",
    table: "agent_bundle_purchases",
    index: "idx_bundle_purchases_user",
    statement: `CREATE INDEX IF NOT EXISTS idx_bundle_purchases_user ON agent_bundle_purchases (user_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_bundle_entitlements.create_index_idx_bundle_entitlements_user",
    plane: "d1",
    table: "agent_bundle_entitlements",
    index: "idx_bundle_entitlements_user",
    statement: `CREATE INDEX IF NOT EXISTS idx_bundle_entitlements_user ON agent_bundle_entitlements (user_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_bundle_entitlements.create_index_idx_bundle_entitlements_purchase",
    plane: "d1",
    table: "agent_bundle_entitlements",
    index: "idx_bundle_entitlements_purchase",
    statement: `CREATE INDEX IF NOT EXISTS idx_bundle_entitlements_purchase ON agent_bundle_entitlements (bundle_purchase_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_approved_free_quotas.create_table",
    plane: "d1",
    table: "agent_approved_free_quotas",
    statement: `CREATE TABLE IF NOT EXISTS agent_approved_free_quotas (
  family TEXT PRIMARY KEY,
  cap_runs INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  updated_by TEXT
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_approved_free_quota_counts.create_table",
    plane: "d1",
    table: "agent_approved_free_quota_counts",
    statement: `CREATE TABLE IF NOT EXISTS agent_approved_free_quota_counts (
  tenant_id TEXT NOT NULL,
  user_login TEXT NOT NULL,
  family TEXT NOT NULL,
  period TEXT NOT NULL,
  used INTEGER NOT NULL DEFAULT 0,
  updated_at_ms INTEGER NOT NULL,
  PRIMARY KEY (tenant_id, user_login, family, period)
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_approved_free_quota_settings.create_table",
    plane: "d1",
    table: "agent_approved_free_quota_settings",
    statement: `CREATE TABLE IF NOT EXISTS agent_approved_free_quota_settings (
  id TEXT PRIMARY KEY,
  window_kind TEXT NOT NULL,
  at_limit_action TEXT NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  updated_by TEXT
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "seed.d1.agent_approved_free_quotas.insert_default_quotas",
    plane: "d1",
    table: "agent_approved_free_quotas",
    statement: `INSERT OR IGNORE INTO agent_approved_free_quotas (family, cap_runs, updated_at_ms, updated_by) VALUES
  ('stock', 10, 0, NULL),
  ('goal', 10, 0, NULL),
  ('options', 10, 0, NULL),
  ('strategy', 10, 0, NULL)`,
    kind: "seed",
    form: "literal",
  },
  {
    code: "seed.d1.agent_approved_free_quota_settings.insert_default_settings",
    plane: "d1",
    table: "agent_approved_free_quota_settings",
    statement: `INSERT OR IGNORE INTO agent_approved_free_quota_settings (id, window_kind, at_limit_action, updated_at_ms, updated_by) VALUES
  ('default', 'month', 'upgrade_or_buy_credits', 0, NULL)`,
    kind: "seed",
    form: "literal",
  },
  {
    code: "schema.d1.job_generated_datasets.create_table",
    plane: "d1",
    table: "job_generated_datasets",
    statement: `CREATE TABLE IF NOT EXISTS job_generated_datasets (
      id TEXT PRIMARY KEY,
      created_at TEXT NOT NULL,
      job_id TEXT NOT NULL,
      analyze_job_id TEXT NOT NULL,
      source_id TEXT NOT NULL,
      dataset TEXT NOT NULL,
      run_id TEXT NOT NULL,
      status TEXT NOT NULL,
      as_of TEXT NOT NULL,
      rows_persisted INTEGER NOT NULL,
      artifact_json TEXT NOT NULL
    )`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.job_generated_datasets.create_index_idx_job_generated_datasets_job",
    plane: "d1",
    table: "job_generated_datasets",
    index: "idx_job_generated_datasets_job",
    statement: `CREATE INDEX IF NOT EXISTS idx_job_generated_datasets_job
      ON job_generated_datasets (job_id, created_at DESC, id DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.job_delivery_datasets.create_table",
    plane: "d1",
    table: "job_delivery_datasets",
    statement: `CREATE TABLE IF NOT EXISTS job_delivery_datasets (
      id TEXT PRIMARY KEY,
      created_at TEXT NOT NULL,
      job_id TEXT NOT NULL,
      generate_job_id TEXT NOT NULL,
      source_id TEXT NOT NULL,
      dataset TEXT NOT NULL,
      run_id TEXT NOT NULL,
      status TEXT NOT NULL,
      as_of TEXT NOT NULL,
      rows_persisted INTEGER NOT NULL,
      input_artifact_id TEXT NOT NULL,
      artifact_json TEXT NOT NULL
    )`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.job_delivery_datasets.create_index_idx_job_delivery_datasets_job",
    plane: "d1",
    table: "job_delivery_datasets",
    index: "idx_job_delivery_datasets_job",
    statement: `CREATE INDEX IF NOT EXISTS idx_job_delivery_datasets_job
      ON job_delivery_datasets (job_id, created_at DESC, id DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_products.create_table",
    plane: "d1",
    table: "agent_products",
    statement: `CREATE TABLE IF NOT EXISTS agent_products (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL,
  description TEXT,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "seed.d1.agent_products.insert_per_run_products",
    plane: "d1",
    table: "agent_products",
    statement: `INSERT OR IGNORE INTO agent_products (id, name, kind, description, created_at_ms, updated_at_ms)
  VALUES
    ('prod-per-run-stock', 'stock', 'per_run', NULL, 0, 0),
    ('prod-per-run-goal', 'goal', 'per_run', NULL, 0, 0),
    ('prod-per-run-options', 'options', 'per_run', NULL, 0, 0),
    ('prod-per-run-strategy', 'strategy', 'per_run', NULL, 0, 0),
    ('prod-free', 'Free', 'subscription', NULL, 0, 0)`,
    kind: "seed",
    form: "literal",
  },
  {
    code: "seed.d1.agent_products.insert_subscription_products",
    plane: "d1",
    table: "agent_products",
    statement: `INSERT OR IGNORE INTO agent_products (id, name, kind, description, created_at_ms, updated_at_ms)
  SELECT 'prod-sub-' || lower(replace(trim(name), ' ', '-')), MIN(name), 'subscription', NULL, MIN(created_at_ms), MIN(created_at_ms)
  FROM agent_subscription_plans
  GROUP BY 'prod-sub-' || lower(replace(trim(name), ' ', '-'))`,
    kind: "seed",
    form: "literal",
  },
  {
    code: "schema.d1.agent_subscription_plans.alter_table_add_column_product_id",
    plane: "d1",
    table: "agent_subscription_plans",
    statement: `ALTER TABLE agent_subscription_plans ADD COLUMN product_id TEXT NOT NULL DEFAULT ''`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_subscription_plans.alter_table_add_column_segment",
    plane: "d1",
    table: "agent_subscription_plans",
    statement: `ALTER TABLE agent_subscription_plans ADD COLUMN segment TEXT NOT NULL DEFAULT 'default'`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_subscription_plans.alter_table_add_column_version",
    plane: "d1",
    table: "agent_subscription_plans",
    statement: `ALTER TABLE agent_subscription_plans ADD COLUMN version INTEGER NOT NULL DEFAULT 1`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_subscription_plans.alter_table_add_column_effective_from_ms",
    plane: "d1",
    table: "agent_subscription_plans",
    statement: `ALTER TABLE agent_subscription_plans ADD COLUMN effective_from_ms INTEGER NOT NULL DEFAULT 0`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_subscription_plans.alter_table_add_column_effective_to_ms",
    plane: "d1",
    table: "agent_subscription_plans",
    statement: `ALTER TABLE agent_subscription_plans ADD COLUMN effective_to_ms INTEGER`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_subscription_plans.alter_table_add_column_billing_period",
    plane: "d1",
    table: "agent_subscription_plans",
    statement: `ALTER TABLE agent_subscription_plans ADD COLUMN billing_period TEXT NOT NULL DEFAULT 'monthly'`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_subscription_plans.alter_table_add_column_features_json",
    plane: "d1",
    table: "agent_subscription_plans",
    statement: `ALTER TABLE agent_subscription_plans ADD COLUMN features_json TEXT`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_subscription_plans.alter_table_add_column_stripe_price_id",
    plane: "d1",
    table: "agent_subscription_plans",
    statement: `ALTER TABLE agent_subscription_plans ADD COLUMN stripe_price_id TEXT`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "seed.d1.agent_subscription_plans.update_assign_product",
    plane: "d1",
    table: "agent_subscription_plans",
    statement: `UPDATE agent_subscription_plans SET
  product_id = 'prod-sub-' || lower(replace(trim(name), ' ', '-')),
  segment = 'default',
  version = (
    SELECT COUNT(*) FROM agent_subscription_plans AS p2
    WHERE 'prod-sub-' || lower(replace(trim(p2.name), ' ', '-')) = 'prod-sub-' || lower(replace(trim(agent_subscription_plans.name), ' ', '-'))
      AND (p2.created_at_ms < agent_subscription_plans.created_at_ms OR (p2.created_at_ms = agent_subscription_plans.created_at_ms AND p2.id <= agent_subscription_plans.id))
  ),
  effective_from_ms = created_at_ms + (
    SELECT COUNT(*) FROM agent_subscription_plans AS p2
    WHERE 'prod-sub-' || lower(replace(trim(p2.name), ' ', '-')) = 'prod-sub-' || lower(replace(trim(agent_subscription_plans.name), ' ', '-'))
      AND (p2.created_at_ms < agent_subscription_plans.created_at_ms OR (p2.created_at_ms = agent_subscription_plans.created_at_ms AND p2.id < agent_subscription_plans.id))
  ),
  effective_to_ms = NULL,
  billing_period = CASE WHEN period_days = 365 THEN 'annual' ELSE 'monthly' END,
  features_json = NULL,
  stripe_price_id = NULL`,
    kind: "seed",
    form: "literal",
  },
  {
    code: "schema.d1.agent_subscription_plans.create_unique_index_agent_subscription_plans_product_segment_version_idx",
    plane: "d1",
    table: "agent_subscription_plans",
    index: "agent_subscription_plans_product_segment_version_idx",
    statement: `CREATE UNIQUE INDEX IF NOT EXISTS agent_subscription_plans_product_segment_version_idx ON agent_subscription_plans (product_id, segment, version)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_price_catalogue.alter_table_rename_to_agent_price_catalogue_legacy",
    plane: "d1",
    table: "agent_price_catalogue",
    statement: `ALTER TABLE agent_price_catalogue RENAME TO agent_price_catalogue_legacy`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_price_catalogue.create_table_m0058",
    plane: "d1",
    table: "agent_price_catalogue",
    statement: `CREATE TABLE agent_price_catalogue (
  id TEXT PRIMARY KEY,
  family TEXT NOT NULL,
  price_usd REAL NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  approval_status TEXT NOT NULL DEFAULT 'proposed',
  approved_by TEXT,
  approved_at_ms INTEGER,
  product_id TEXT NOT NULL,
  segment TEXT NOT NULL DEFAULT 'default',
  version INTEGER NOT NULL,
  effective_from_ms INTEGER NOT NULL,
  effective_to_ms INTEGER
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "seed.d1.agent_price_catalogue.insert_from_legacy",
    plane: "d1",
    table: "agent_price_catalogue",
    statement: `INSERT INTO agent_price_catalogue (id, family, price_usd, updated_at_ms, approval_status, approved_by, approved_at_ms, product_id, segment, version, effective_from_ms, effective_to_ms)
  SELECT 'cat-' || family || '-default-v1', family, price_usd, updated_at_ms, approval_status, approved_by, approved_at_ms, 'prod-per-run-' || family, 'default', 1, updated_at_ms, NULL
  FROM agent_price_catalogue_legacy`,
    kind: "seed",
    form: "literal",
  },
  {
    code: "schema.d1.agent_price_catalogue_legacy.drop_table",
    plane: "d1",
    table: "agent_price_catalogue_legacy",
    statement: `DROP TABLE agent_price_catalogue_legacy`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_price_catalogue.create_unique_index_agent_price_catalogue_product_segment_version_idx",
    plane: "d1",
    table: "agent_price_catalogue",
    index: "agent_price_catalogue_product_segment_version_idx",
    statement: `CREATE UNIQUE INDEX IF NOT EXISTS agent_price_catalogue_product_segment_version_idx ON agent_price_catalogue (product_id, segment, version)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_commercial_accounts.alter_table_add_column_segment",
    plane: "d1",
    table: "agent_commercial_accounts",
    statement: `ALTER TABLE agent_commercial_accounts ADD COLUMN segment TEXT NOT NULL DEFAULT 'default'`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_journal_entries.alter_table_add_column_product_id",
    plane: "d1",
    table: "agent_journal_entries",
    statement: `ALTER TABLE agent_journal_entries ADD COLUMN product_id TEXT`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_journal_entries.alter_table_add_column_version_id",
    plane: "d1",
    table: "agent_journal_entries",
    statement: `ALTER TABLE agent_journal_entries ADD COLUMN version_id TEXT`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_journal_entries.alter_table_add_column_price_usd",
    plane: "d1",
    table: "agent_journal_entries",
    statement: `ALTER TABLE agent_journal_entries ADD COLUMN price_usd REAL`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_native_ledger_rows.alter_table_add_column_product_id",
    plane: "d1",
    table: "agent_native_ledger_rows",
    statement: `ALTER TABLE agent_native_ledger_rows ADD COLUMN product_id TEXT`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_native_ledger_rows.alter_table_add_column_version_id",
    plane: "d1",
    table: "agent_native_ledger_rows",
    statement: `ALTER TABLE agent_native_ledger_rows ADD COLUMN version_id TEXT`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_native_ledger_rows.alter_table_add_column_price_usd",
    plane: "d1",
    table: "agent_native_ledger_rows",
    statement: `ALTER TABLE agent_native_ledger_rows ADD COLUMN price_usd REAL`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_credit_claims.alter_table_add_column_product_id",
    plane: "d1",
    table: "agent_credit_claims",
    statement: `ALTER TABLE agent_credit_claims ADD COLUMN product_id TEXT`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_credit_claims.alter_table_add_column_version_id",
    plane: "d1",
    table: "agent_credit_claims",
    statement: `ALTER TABLE agent_credit_claims ADD COLUMN version_id TEXT`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_credit_claims.alter_table_add_column_price_usd",
    plane: "d1",
    table: "agent_credit_claims",
    statement: `ALTER TABLE agent_credit_claims ADD COLUMN price_usd REAL`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_version_moves.create_table",
    plane: "d1",
    table: "agent_version_moves",
    statement: `CREATE TABLE IF NOT EXISTS agent_version_moves (
  id TEXT PRIMARY KEY,
  bulk_move_id TEXT,
  user_id TEXT NOT NULL,
  product_id TEXT,
  from_version_id TEXT,
  to_version_id TEXT,
  segment TEXT NOT NULL,
  moved_by TEXT NOT NULL,
  reason TEXT,
  moved_at_ms INTEGER NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_version_moves.create_unique_index_agent_version_moves_bulk_user_idx",
    plane: "d1",
    table: "agent_version_moves",
    index: "agent_version_moves_bulk_user_idx",
    statement: `CREATE UNIQUE INDEX IF NOT EXISTS agent_version_moves_bulk_user_idx ON agent_version_moves (bulk_move_id, user_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_bulk_moves.create_table",
    plane: "d1",
    table: "agent_bulk_moves",
    statement: `CREATE TABLE IF NOT EXISTS agent_bulk_moves (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL,
  segment_scope TEXT,
  target_version_ids_json TEXT NOT NULL,
  moved_by TEXT NOT NULL,
  reason TEXT,
  status TEXT NOT NULL,
  moved_count INTEGER NOT NULL,
  skipped_count INTEGER NOT NULL,
  failed_count INTEGER NOT NULL,
  started_at_ms INTEGER NOT NULL,
  finished_at_ms INTEGER
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_async_jobs.create_table",
    plane: "d1",
    table: "agent_async_jobs",
    statement: `CREATE TABLE IF NOT EXISTS agent_async_jobs (
  job_id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  capability TEXT NOT NULL,
  display_name TEXT NOT NULL,
  status TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  result_json TEXT,
  response_status TEXT,
  error TEXT,
  error_code TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  started_at TEXT,
  completed_at TEXT,
  parent_job_id TEXT,
  job_kind TEXT,
  channel TEXT,
  not_before TEXT,
  stage TEXT,
  chain_id TEXT,
  stuck_alerted_at TEXT,
  trigger TEXT,
  triggered_by TEXT,
  schedule_id TEXT,
  last_activity_at TEXT,
  projected_at_ms INTEGER NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_async_jobs.create_index_agent_async_jobs_tenant_idx",
    plane: "d1",
    table: "agent_async_jobs",
    index: "agent_async_jobs_tenant_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_async_jobs_tenant_idx
  ON agent_async_jobs (tenant_id, created_at DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #3185 (bridge slice) — the D1 mirror of usage_events:
    // the ONE queryable tenant surface across the split DOs
    // (OrchestratorAgent research_run rows, per-login
    // ResearchAgent research_evaluation rows, shared_orchestrator
    // saga rows). Same columns as the DO table plus
    // source_instance (which DO instance projected the row) and
    // projected_at (when it landed here). The DO table stays
    // authoritative; this mirror is a projection — rows are
    // created, never updated, except the backfill's
    // NULL-tenant stamp (a write-time NULL filled from the paid
    // transaction's login). No #5865-style backfill seed lives
    // here: there is no D1 source table to seed from, so the
    // mirror fills through the projection hook + the reconcile
    // sweep (migration 0077 creates the table only).
    code: "schema.d1.agent_usage_events.create_table",
    plane: "d1",
    table: "agent_usage_events",
    statement: `CREATE TABLE IF NOT EXISTS agent_usage_events (
  id TEXT PRIMARY KEY,
  user_login TEXT NOT NULL,
  run_id TEXT NOT NULL,
  category TEXT NOT NULL,
  created_at TEXT NOT NULL,
  detail_json TEXT,
  tenant_id TEXT,
  source_instance TEXT,
  projected_at TEXT NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_usage_events.create_index_agent_usage_events_tenant_idx",
    plane: "d1",
    table: "agent_usage_events",
    index: "agent_usage_events_tenant_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_usage_events_tenant_idx
  ON agent_usage_events (tenant_id, created_at DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_usage_events.create_index_agent_usage_events_user_idx",
    plane: "d1",
    table: "agent_usage_events",
    index: "agent_usage_events_user_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_usage_events_user_idx
  ON agent_usage_events (user_login, created_at DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_reports.alter_table_add_column_linked_job_run_id",
    plane: "d1",
    table: "agent_reports",
    statement: `ALTER TABLE agent_reports ADD COLUMN linked_job_run_id TEXT`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_reports.alter_table_add_column_user_login",
    plane: "d1",
    table: "agent_reports",
    statement: `ALTER TABLE agent_reports ADD COLUMN user_login TEXT`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_reports.alter_table_add_column_body_r2_key",
    plane: "d1",
    table: "agent_reports",
    statement: `ALTER TABLE agent_reports ADD COLUMN body_r2_key TEXT`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_reports.create_index_agent_reports_tenant_user_idx",
    plane: "d1",
    table: "agent_reports",
    index: "agent_reports_tenant_user_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_reports_tenant_user_idx
  ON agent_reports (tenant_id, user_login, created_at_ms DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.job_pipeline_instances.alter_table_add_column_run_schedule_id",
    plane: "d1",
    table: "job_pipeline_instances",
    statement: `ALTER TABLE job_pipeline_instances ADD COLUMN run_schedule_id TEXT`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_offer_suppressions.create_table",
    plane: "d1",
    table: "agent_offer_suppressions",
    statement: `CREATE TABLE IF NOT EXISTS agent_offer_suppressions (
  login TEXT NOT NULL,
  trigger TEXT NOT NULL,
  suppressed_until_ms INTEGER NOT NULL,
  dismissed_at_ms INTEGER NOT NULL,
  PRIMARY KEY (login, trigger)
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_products.alter_table_add_column_rank",
    plane: "d1",
    table: "agent_products",
    statement: `ALTER TABLE agent_products ADD COLUMN rank INTEGER`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "seed.d1.agent_products.update_free_rank",
    plane: "d1",
    table: "agent_products",
    statement: `UPDATE agent_products SET rank = 1 WHERE id = 'prod-free'`,
    kind: "seed",
    form: "literal",
  },
  {
    code: "schema.d1.agent_runs_pack_versions.create_table",
    plane: "d1",
    table: "agent_runs_pack_versions",
    statement: `CREATE TABLE IF NOT EXISTS agent_runs_pack_versions (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  segment TEXT NOT NULL,
  runs INTEGER NOT NULL,
  price_usd REAL NOT NULL,
  approval_status TEXT NOT NULL,
  approved_by TEXT,
  approved_at_ms INTEGER,
  active INTEGER NOT NULL DEFAULT 1,
  effective_from_ms INTEGER NOT NULL,
  effective_to_ms INTEGER,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_runs_pack_balances.create_table",
    plane: "d1",
    table: "agent_runs_pack_balances",
    statement: `CREATE TABLE IF NOT EXISTS agent_runs_pack_balances (
  login TEXT PRIMARY KEY,
  runs_remaining INTEGER NOT NULL DEFAULT 0,
  updated_at_ms INTEGER NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_runs_pack_drafts.create_table",
    plane: "d1",
    table: "agent_runs_pack_drafts",
    statement: `CREATE TABLE IF NOT EXISTS agent_runs_pack_drafts (
  id TEXT PRIMARY KEY,
  user_login TEXT NOT NULL,
  tenant_id TEXT NOT NULL,
  email TEXT NOT NULL,
  version_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  runs INTEGER NOT NULL,
  price_usd REAL NOT NULL,
  rail TEXT NOT NULL,
  status TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL,
  credited_at_ms INTEGER,
  payment_intent_id TEXT,
  checkout_session_id TEXT,
  challenge_nonce TEXT
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_free_access_grants.create_table",
    plane: "d1",
    table: "agent_free_access_grants",
    statement: `CREATE TABLE IF NOT EXISTS agent_free_access_grants (
  id TEXT PRIMARY KEY,
  login TEXT NOT NULL,
  kind TEXT NOT NULL,
  granted_by TEXT NOT NULL,
  granted_at_ms INTEGER NOT NULL,
  expires_at_ms INTEGER,
  revoked_at_ms INTEGER,
  reason TEXT NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_free_access_grants.create_index_agent_free_access_grants_login_idx",
    plane: "d1",
    table: "agent_free_access_grants",
    index: "agent_free_access_grants_login_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_free_access_grants_login_idx ON agent_free_access_grants (login)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.job_pipeline_instances.alter_table_add_column_run_async_job_id",
    plane: "d1",
    table: "job_pipeline_instances",
    statement: `ALTER TABLE job_pipeline_instances ADD COLUMN run_async_job_id TEXT`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.job_pipeline_instances.alter_table_add_column_run_workflow_instance_id",
    plane: "d1",
    table: "job_pipeline_instances",
    statement: `ALTER TABLE job_pipeline_instances ADD COLUMN run_workflow_instance_id TEXT`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.job_pipeline_instances.alter_table_add_column_run_kind",
    plane: "d1",
    table: "job_pipeline_instances",
    statement: `ALTER TABLE job_pipeline_instances ADD COLUMN run_kind TEXT`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.job_pipeline_instances.alter_table_add_column_run_origin_id",
    plane: "d1",
    table: "job_pipeline_instances",
    statement: `ALTER TABLE job_pipeline_instances ADD COLUMN run_origin_id TEXT`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.job_run_records.alter_table_add_column_kind",
    plane: "d1",
    table: "job_run_records",
    statement: `ALTER TABLE job_run_records ADD COLUMN kind TEXT`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.job_run_records.alter_table_add_column_origin_run_id",
    plane: "d1",
    table: "job_run_records",
    statement: `ALTER TABLE job_run_records ADD COLUMN origin_run_id TEXT`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_referral_code_rules.create_table",
    plane: "d1",
    table: "agent_referral_code_rules",
    statement: `CREATE TABLE IF NOT EXISTS agent_referral_code_rules (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL,
  issuer TEXT NOT NULL,
  runs_per_code INTEGER NOT NULL,
  reusable INTEGER NOT NULL,
  expiry_days INTEGER,
  attribution_mode TEXT NOT NULL,
  max_redemptions_per_code INTEGER,
  max_redemptions_per_login INTEGER,
  global_cap INTEGER,
  redemption_count INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 0,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  UNIQUE (product_id, issuer)
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_referral_codes.create_table",
    plane: "d1",
    table: "agent_referral_codes",
    statement: `CREATE TABLE IF NOT EXISTS agent_referral_codes (
  id TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL UNIQUE,
  display_prefix TEXT NOT NULL,
  rule_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  issuer_login TEXT NOT NULL,
  issuer_kind TEXT NOT NULL,
  referrer_user_id TEXT,
  tenant_scope TEXT,
  runs INTEGER NOT NULL,
  reusable INTEGER NOT NULL,
  expires_at_ms INTEGER,
  revoked_at_ms INTEGER,
  redemption_count INTEGER NOT NULL DEFAULT 0,
  created_at_ms INTEGER NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_referral_codes.create_index_agent_referral_codes_rule_idx",
    plane: "d1",
    table: "agent_referral_codes",
    index: "agent_referral_codes_rule_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_referral_codes_rule_idx ON agent_referral_codes (rule_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_referral_codes.create_index_agent_referral_codes_issuer_idx",
    plane: "d1",
    table: "agent_referral_codes",
    index: "agent_referral_codes_issuer_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_referral_codes_issuer_idx ON agent_referral_codes (issuer_login)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_code_redemptions.create_table",
    plane: "d1",
    table: "agent_code_redemptions",
    statement: `CREATE TABLE IF NOT EXISTS agent_code_redemptions (
  id TEXT PRIMARY KEY,
  code_id TEXT NOT NULL,
  redeemer_login TEXT NOT NULL,
  redeemer_tenant_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  runs_granted INTEGER NOT NULL,
  attribution_written INTEGER NOT NULL,
  created_at_ms INTEGER NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_code_redemptions.create_index_agent_code_redemptions_code_login_idx",
    plane: "d1",
    table: "agent_code_redemptions",
    index: "agent_code_redemptions_code_login_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_code_redemptions_code_login_idx ON agent_code_redemptions (code_id, redeemer_login)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_code_redemptions.create_index_agent_code_redemptions_login_idx",
    plane: "d1",
    table: "agent_code_redemptions",
    index: "agent_code_redemptions_login_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_code_redemptions_login_idx ON agent_code_redemptions (redeemer_login, created_at_ms)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_code_redemption_counts.create_table",
    plane: "d1",
    table: "agent_code_redemption_counts",
    statement: `CREATE TABLE IF NOT EXISTS agent_code_redemption_counts (
  code_id TEXT NOT NULL,
  redeemer_login TEXT NOT NULL,
  redemption_count INTEGER NOT NULL DEFAULT 0,
  updated_at_ms INTEGER NOT NULL,
  PRIMARY KEY (code_id, redeemer_login)
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_code_run_balances.create_table",
    plane: "d1",
    table: "agent_code_run_balances",
    statement: `CREATE TABLE IF NOT EXISTS agent_code_run_balances (
  login TEXT PRIMARY KEY,
  runs_remaining INTEGER NOT NULL DEFAULT 0,
  updated_at_ms INTEGER NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "seed.d1.agent_referral_code_rules.insert_default_rules",
    plane: "d1",
    table: "agent_referral_code_rules",
    statement: `INSERT OR IGNORE INTO agent_referral_code_rules (id, product_id, issuer, runs_per_code, reusable, expiry_days, attribution_mode, max_redemptions_per_code, max_redemptions_per_login, global_cap, redemption_count, active, created_at_ms, updated_at_ms)
  VALUES
    ('coderule-seed-prod-per-run-stock', 'prod-per-run-stock', 'platform_admin', 5, 0, 30, 'ledger', 1, 1, NULL, 0, 0, 0, 0),
    ('coderule-seed-prod-per-run-goal', 'prod-per-run-goal', 'platform_admin', 5, 0, 30, 'ledger', 1, 1, NULL, 0, 0, 0, 0),
    ('coderule-seed-prod-per-run-options', 'prod-per-run-options', 'platform_admin', 5, 0, 30, 'ledger', 1, 1, NULL, 0, 0, 0, 0),
    ('coderule-seed-prod-per-run-strategy', 'prod-per-run-strategy', 'platform_admin', 5, 0, 30, 'ledger', 1, 1, NULL, 0, 0, 0, 0)`,
    kind: "seed",
    form: "literal",
  },
  {
    code: "schema.d1.agent_referral_rules.alter_table_add_column_expiry_period_ms",
    plane: "d1",
    table: "agent_referral_rules",
    statement: `ALTER TABLE agent_referral_rules ADD COLUMN expiry_period_ms INTEGER NOT NULL DEFAULT 7776000000`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_referral_rules.alter_table_add_column_extension_days",
    plane: "d1",
    table: "agent_referral_rules",
    statement: `ALTER TABLE agent_referral_rules ADD COLUMN extension_days INTEGER NOT NULL DEFAULT 7`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_referral_rules.alter_table_add_column_referred_trial_days",
    plane: "d1",
    table: "agent_referral_rules",
    statement: `ALTER TABLE agent_referral_rules ADD COLUMN referred_trial_days INTEGER NOT NULL DEFAULT 14`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_referral_rules.alter_table_add_column_max_extensions_per_day",
    plane: "d1",
    table: "agent_referral_rules",
    statement: `ALTER TABLE agent_referral_rules ADD COLUMN max_extensions_per_day INTEGER NOT NULL DEFAULT 3`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_referral_rules.alter_table_add_column_max_extensions_per_month",
    plane: "d1",
    table: "agent_referral_rules",
    statement: `ALTER TABLE agent_referral_rules ADD COLUMN max_extensions_per_month INTEGER NOT NULL DEFAULT 10`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_referral_rules.alter_table_add_column_referral_trial_plan_id",
    plane: "d1",
    table: "agent_referral_rules",
    statement: `ALTER TABLE agent_referral_rules ADD COLUMN referral_trial_plan_id TEXT`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_referral_rules.alter_table_add_column_share_message_template",
    plane: "d1",
    table: "agent_referral_rules",
    statement: `ALTER TABLE agent_referral_rules ADD COLUMN share_message_template TEXT NOT NULL DEFAULT 'Join me on OpenAIMP — sign up with my link and get a {trialDays}-day free trial of the paid tier, plus free runs every month: {link}'`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_referral_trial_extensions.create_table",
    plane: "d1",
    table: "agent_referral_trial_extensions",
    statement: `CREATE TABLE IF NOT EXISTS agent_referral_trial_extensions (
  id TEXT PRIMARY KEY,
  referrer_user_id TEXT NOT NULL,
  referred_user_id TEXT NOT NULL,
  tenant_id TEXT NOT NULL,
  days_granted INTEGER NOT NULL,
  status TEXT NOT NULL,
  subscription_id TEXT,
  granted_at_ms INTEGER NOT NULL,
  expires_at_ms INTEGER,
  applied_at_ms INTEGER,
  consumed_at_ms INTEGER
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_referral_trial_extensions.create_index_agent_referral_trial_extensions_referrer_idx",
    plane: "d1",
    table: "agent_referral_trial_extensions",
    index: "agent_referral_trial_extensions_referrer_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_referral_trial_extensions_referrer_idx ON agent_referral_trial_extensions (referrer_user_id, granted_at_ms)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_referral_trial_extensions.create_index_agent_referral_trial_extensions_referred_idx",
    plane: "d1",
    table: "agent_referral_trial_extensions",
    index: "agent_referral_trial_extensions_referred_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_referral_trial_extensions_referred_idx ON agent_referral_trial_extensions (referred_user_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.otel_config_overrides.create_table",
    plane: "d1",
    table: "otel_config_overrides",
    statement: `CREATE TABLE IF NOT EXISTS otel_config_overrides (
  config_key TEXT NOT NULL,
  value_json TEXT,
  version INTEGER NOT NULL,
  updated_by TEXT NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  reason TEXT NOT NULL,
  PRIMARY KEY (config_key, version)
)`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #5887 — the definition version a run executed (replay reads it).
    code: "schema.d1.job_run_records.alter_table_add_column_definition_version",
    plane: "d1",
    table: "job_run_records",
    statement: `ALTER TABLE job_run_records ADD COLUMN definition_version INTEGER`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6099 — the projection tenant: a DO-written row's owning
    // tenant, stamped by the projector. Engine-written rows read
    // NULL (the engine never had a tenant) — null is honest, never
    // a default.
    code: "schema.d1.job_run_records.alter_table_add_column_tenant_id",
    plane: "d1",
    table: "job_run_records",
    statement: `ALTER TABLE job_run_records ADD COLUMN tenant_id TEXT`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6099 — when the row landed via the projector (null for
    // engine-written rows, which never pass through the projector).
    code: "schema.d1.job_run_records.alter_table_add_column_projected_at_ms",
    plane: "d1",
    table: "job_run_records",
    statement: `ALTER TABLE job_run_records ADD COLUMN projected_at_ms INTEGER`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6099 — the derived identity (job_id, started,
    // finished) as the projector's conflict target: one D1 row per
    // run, so a re-projection is an idempotent no-op instead of a
    // duplicate. The engine's sequential per-job execution already
    // guarantees the identity unique per run.
    code: "schema.d1.job_run_records.create_unique_index_job_run_records_identity_idx",
    plane: "d1",
    table: "job_run_records",
    index: "job_run_records_identity_idx",
    statement: `CREATE UNIQUE INDEX IF NOT EXISTS job_run_records_identity_idx ON job_run_records (job_id, started, finished)`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #5102 (F5 of #5094) — the binding tuple the run
    // executed against (migration 0084). Nullable: rows written
    // before F5 carry NULL (unbound), never a guessed binding.
    code: "schema.d1.job_run_records.alter_table_add_column_account_type",
    plane: "d1",
    table: "job_run_records",
    statement: `ALTER TABLE job_run_records ADD COLUMN account_type TEXT`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #5102 (F5 of #5094) — the full account id, stored
    // (display is masked everywhere; see maskAccountId).
    code: "schema.d1.job_run_records.alter_table_add_column_account_id",
    plane: "d1",
    table: "job_run_records",
    statement: `ALTER TABLE job_run_records ADD COLUMN account_id TEXT`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #5102 (F5 of #5094) — the scope the tuple was
    // resolved for (tenant / autopilot / copilot / schedule).
    code: "schema.d1.job_run_records.alter_table_add_column_binding_scope",
    plane: "d1",
    table: "job_run_records",
    statement: `ALTER TABLE job_run_records ADD COLUMN binding_scope TEXT`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #5102 (F5 of #5094) — how the tuple was resolved
    // (explicit / binding / unset).
    code: "schema.d1.job_run_records.alter_table_add_column_binding_source",
    plane: "d1",
    table: "job_run_records",
    statement: `ALTER TABLE job_run_records ADD COLUMN binding_source TEXT`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #5102 (F5 of #5094) — binding-filtered recent
    // reads (the §6 retention/export queries filter by
    // account, then read newest-first).
    code: "schema.d1.job_run_records.create_index_job_run_records_binding_idx",
    plane: "d1",
    table: "job_run_records",
    index: "job_run_records_binding_idx",
    statement: `CREATE INDEX IF NOT EXISTS job_run_records_binding_idx ON job_run_records (account_id, started DESC, id DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6006 — the outcome facts a mas_job_outcomes row carries
    // that the one run source must hold so GET /api/runs can surface
    // them: the coded error (distinct from the free-text error_text),
    // the origin label (distinct from origin_run_id, the #4767 retry
    // lineage), the scan counts, the per-channel delivery states
    // (JSON), and the typed artifact keys.
    code: "schema.d1.job_run_records.alter_table_add_column_coded_error",
    plane: "d1",
    table: "job_run_records",
    statement: `ALTER TABLE job_run_records ADD COLUMN coded_error TEXT`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.job_run_records.alter_table_add_column_origin",
    plane: "d1",
    table: "job_run_records",
    statement: `ALTER TABLE job_run_records ADD COLUMN origin TEXT`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.job_run_records.alter_table_add_column_scanned",
    plane: "d1",
    table: "job_run_records",
    statement: `ALTER TABLE job_run_records ADD COLUMN scanned INTEGER`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.job_run_records.alter_table_add_column_matched",
    plane: "d1",
    table: "job_run_records",
    statement: `ALTER TABLE job_run_records ADD COLUMN matched INTEGER`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.job_run_records.alter_table_add_column_delivery_states_json",
    plane: "d1",
    table: "job_run_records",
    statement: `ALTER TABLE job_run_records ADD COLUMN delivery_states_json TEXT`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.job_run_records.alter_table_add_column_pdf_key",
    plane: "d1",
    table: "job_run_records",
    statement: `ALTER TABLE job_run_records ADD COLUMN pdf_key TEXT`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.job_run_records.alter_table_add_column_xlsx_key",
    plane: "d1",
    table: "job_run_records",
    statement: `ALTER TABLE job_run_records ADD COLUMN xlsx_key TEXT`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.job_run_records.alter_table_add_column_csv_key",
    plane: "d1",
    table: "job_run_records",
    statement: `ALTER TABLE job_run_records ADD COLUMN csv_key TEXT`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.job_run_records.alter_table_add_column_report_url",
    plane: "d1",
    table: "job_run_records",
    statement: `ALTER TABLE job_run_records ADD COLUMN report_url TEXT`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #5887 — the run-stamp on the instance, captured at dispatch.
    code: "schema.d1.job_pipeline_instances.alter_table_add_column_run_definition_version",
    plane: "d1",
    table: "job_pipeline_instances",
    statement: `ALTER TABLE job_pipeline_instances ADD COLUMN run_definition_version INTEGER`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6072 (#4437 slice 6d-a) — the D1-resident screener task
    // ledger's entries: the key/value store behind `ScreenerTaskStore`
    // (the ledger's port). The key carries the `screener:` namespace
    // the DO-storage implementation prefixes with; the value is the
    // JSON task record (`screener:task:<id>`) or the task id
    // (`screener:idem:<key>`). A `list(prefix)` read is a PK range
    // scan on the key prefix — no secondary index.
    code: "schema.d1.agent_screener_task_entries.create_table",
    plane: "d1",
    table: "agent_screener_task_entries",
    statement: `CREATE TABLE IF NOT EXISTS agent_screener_task_entries (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6557 â€” the provenance carrier on the instance: stamped at
    // dispatch from the firing schedule payload, read at settle (the
    // settle path can be another process).
    code: "schema.d1.job_pipeline_instances.alter_table_add_column_run_provenance_json",
    plane: "d1",
    table: "job_pipeline_instances",
    statement: `ALTER TABLE job_pipeline_instances ADD COLUMN run_provenance_json TEXT`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6503 — migration 0092: the one unified schedule store
    // moves to D1 (owner direction 2026-11-25: schedule data lives in
    // D1 only). The table mirrors the DO `unified_schedules` table
    // column-for-column (doCatalogue `schema.do.unified_schedules`
    // + the kind/state indexes + ormCatalogue's created_idx), so the
    // Drizzle mapping agrees with this DDL. No rows are copied —
    // D1 starts empty (NO-COPY owner direction 2026-11-25). HAND-ADDED (not generator-
    // emitted): the d1Catalogue generator is gone (see the header
    // note); the sha256 pin in tests/schema_component_d1_catalogue
    // .test.ts is updated deliberately for this migration.
    code: "schema.d1.unified_schedules.create_table",
    plane: "d1",
    table: "unified_schedules",
    statement: `CREATE TABLE IF NOT EXISTS unified_schedules (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  state TEXT NOT NULL,
  callback TEXT,
  operation TEXT,
  definition_json TEXT NOT NULL,
  owner_login TEXT,
  provenance_json TEXT,
  alarm_id TEXT,
  paused_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6557 â€” the four #3655 provenance fields on the D1 record, so
    // a D1-recorded run and a DO-recorded run agree on them. The DO table
    // has carried them since #3655; D1 could not store them.
    code: "schema.d1.job_run_records.alter_table_add_column_broker_id",
    plane: "d1",
    table: "job_run_records",
    statement: `ALTER TABLE job_run_records ADD COLUMN broker_id TEXT`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.unified_schedules.create_index_unified_schedules_kind_idx",
    plane: "d1",
    table: "unified_schedules",
    index: "unified_schedules_kind_idx",
    statement: `CREATE INDEX IF NOT EXISTS unified_schedules_kind_idx ON unified_schedules (kind, created_at ASC, id ASC)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.job_run_records.alter_table_add_column_data_provider_id",
    plane: "d1",
    table: "job_run_records",
    statement: `ALTER TABLE job_run_records ADD COLUMN data_provider_id TEXT`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.unified_schedules.create_index_unified_schedules_state_idx",
    plane: "d1",
    table: "unified_schedules",
    index: "unified_schedules_state_idx",
    statement: `CREATE INDEX IF NOT EXISTS unified_schedules_state_idx ON unified_schedules (state, created_at ASC, id ASC)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.job_run_records.alter_table_add_column_mode",
    plane: "d1",
    table: "job_run_records",
    statement: `ALTER TABLE job_run_records ADD COLUMN mode TEXT`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.unified_schedules.create_index_unified_schedules_created_idx",
    plane: "d1",
    table: "unified_schedules",
    index: "unified_schedules_created_idx",
    statement: `CREATE INDEX IF NOT EXISTS unified_schedules_created_idx ON unified_schedules (created_at ASC, id ASC)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.job_run_records.alter_table_add_column_mode_source",
    plane: "d1",
    table: "job_run_records",
    statement: `ALTER TABLE job_run_records ADD COLUMN mode_source TEXT`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6503 — Recreate registration (Mars tap 2026-11-25):
    // the system-schedule seeds and the built-in-goal re-seed are
    // catalogued D1 seed steps (phase 3 of the Recreate flow), so
    // the Data Lifecycle panel can re-run them when the table is
    // rebuilt. The five system seeds are Recreate steps ONLY —
    // they are not in migration 0092's applied codes (#6503 step
    // 7: a fresh store starts empty; the onStart reconcile seeds
    // them), while the goals seed IS migration-applied. Each row
    // mirrors its automatic path exactly:
    // the five schedules mirror `reconcileSystemScheduleRecords`
    // (kind `internal`, created paused on the monthly interval
    // 2,592,000s, live firing callback, system provenance); the
    // goals mirror `goalToRecord` (whole goal object as the
    // definition, state from `enabled`, no provenance, paused_at
    // NULL — goalToRecord never sets it). NO entry for
    // `sweep-stale-ledger-tasks`: its row is per-user (the userLogin
    // rides the payload) and the handler skips with no owner, so a
    // payload-less catalogue row would be dead AND would block the
    // reconcile's per-user seeding (it only seeds when no row
    // exists) — the reconcile remains its only seeding path.
    // Timestamps are the fixed literal '2026-11-25T00:00:00.000Z'
    // (catalogue convention is fixed literals; no SQL time-function
    // precedent exists here). `INSERT OR IGNORE` keeps the steps
    // idempotent for Recreate re-runs. HAND-ADDED like the 0092
    // schema entries; the sha256 pin is updated deliberately.
    code: "seed.d1.unified_schedules.insert_token_renewal",
    plane: "d1",
    table: "unified_schedules",
    statement: `INSERT OR IGNORE INTO unified_schedules (id, kind, state, callback, operation, definition_json, owner_login, provenance_json, alarm_id, paused_at, created_at, updated_at) VALUES ('token-renewal', 'internal', 'paused', 'autoRenewETradeTokens', NULL, '{"type":"interval","intervalSeconds":2592000,"callback":"autoRenewETradeTokens"}', NULL, '{"origin":"system","createdBy":"system","reason":"token-renewal","createdAt":"2026-11-25T00:00:00.000Z"}', NULL, '2026-11-25T00:00:00.000Z', '2026-11-25T00:00:00.000Z', '2026-11-25T00:00:00.000Z')`,
    kind: "seed",
    form: "literal",
  },
  {
    code: "seed.d1.unified_schedules.insert_retention",
    plane: "d1",
    table: "unified_schedules",
    statement: `INSERT OR IGNORE INTO unified_schedules (id, kind, state, callback, operation, definition_json, owner_login, provenance_json, alarm_id, paused_at, created_at, updated_at) VALUES ('retention', 'internal', 'paused', 'retention', NULL, '{"type":"interval","intervalSeconds":2592000,"callback":"retention"}', NULL, '{"origin":"system","createdBy":"system","reason":"retention","createdAt":"2026-11-25T00:00:00.000Z"}', NULL, '2026-11-25T00:00:00.000Z', '2026-11-25T00:00:00.000Z', '2026-11-25T00:00:00.000Z')`,
    kind: "seed",
    form: "literal",
  },
  {
    code: "seed.d1.unified_schedules.insert_nightly_research",
    plane: "d1",
    table: "unified_schedules",
    statement: `INSERT OR IGNORE INTO unified_schedules (id, kind, state, callback, operation, definition_json, owner_login, provenance_json, alarm_id, paused_at, created_at, updated_at) VALUES ('nightly-research', 'internal', 'active', 'runResearchSchedule', NULL, '{"type":"interval","intervalSeconds":86400,"callback":"runResearchSchedule"}', NULL, '{"origin":"system","createdBy":"system","reason":"nightly-research","createdAt":"2026-11-25T00:00:00.000Z"}', NULL, NULL, '2026-11-25T00:00:00.000Z', '2026-11-25T00:00:00.000Z')`,
    kind: "seed",
    form: "literal",
  },
  {
    code: "seed.d1.unified_schedules.insert_sweep_stale_async_jobs",
    plane: "d1",
    table: "unified_schedules",
    statement: `INSERT OR IGNORE INTO unified_schedules (id, kind, state, callback, operation, definition_json, owner_login, provenance_json, alarm_id, paused_at, created_at, updated_at) VALUES ('sweep-stale-async-jobs', 'internal', 'paused', 'sweepStaleAsyncJobs', NULL, '{"type":"interval","intervalSeconds":2592000,"callback":"sweepStaleAsyncJobs"}', NULL, '{"origin":"system","createdBy":"system","reason":"sweep-stale-async-jobs","createdAt":"2026-11-25T00:00:00.000Z"}', NULL, '2026-11-25T00:00:00.000Z', '2026-11-25T00:00:00.000Z', '2026-11-25T00:00:00.000Z')`,
    kind: "seed",
    form: "literal",
  },
  {
    code: "seed.d1.unified_schedules.insert_schedule_watchdog",
    plane: "d1",
    table: "unified_schedules",
    statement: `INSERT OR IGNORE INTO unified_schedules (id, kind, state, callback, operation, definition_json, owner_login, provenance_json, alarm_id, paused_at, created_at, updated_at) VALUES ('schedule-watchdog', 'internal', 'paused', 'watchdogMissedSchedules', NULL, '{"type":"interval","intervalSeconds":2592000,"callback":"watchdogMissedSchedules"}', NULL, '{"origin":"system","createdBy":"system","reason":"schedule-watchdog","createdAt":"2026-11-25T00:00:00.000Z"}', NULL, '2026-11-25T00:00:00.000Z', '2026-11-25T00:00:00.000Z', '2026-11-25T00:00:00.000Z')`,
    kind: "seed",
    form: "literal",
  },
  {
    code: "seed.d1.unified_schedules.insert_builtin_goals",
    plane: "d1",
    table: "unified_schedules",
    statement: `INSERT OR IGNORE INTO unified_schedules (id, kind, state, callback, operation, definition_json, owner_login, provenance_json, alarm_id, paused_at, created_at, updated_at) VALUES ('daily-qa-sweep', 'goal', 'active', NULL, 'qa.run_sweep', '{"budgetCents":500,"cron":"0 6 * * *","enabled":true,"id":"daily-qa-sweep","name":"Daily QA sweep","operation":"qa.run_sweep"}', NULL, NULL, NULL, NULL, '2026-11-25T00:00:00.000Z', '2026-11-25T00:00:00.000Z'), ('opportunity-hunt', 'goal', 'active', NULL, 'search.opportunity_hunt', '{"budgetCents":1000,"cron":"0 7 * * *","enabled":true,"id":"opportunity-hunt","name":"Opportunity hunt","operation":"search.opportunity_hunt"}', NULL, NULL, NULL, NULL, '2026-11-25T00:00:00.000Z', '2026-11-25T00:00:00.000Z'), ('daily-social-post', 'goal', 'paused', NULL, 'social.publish', '{"budgetCents":1,"cron":"0 9 * * 1-5","enabled":false,"id":"daily-social-post","name":"Daily social post","operation":"social.publish","timeZone":"America/New_York"}', NULL, NULL, NULL, NULL, '2026-11-25T00:00:00.000Z', '2026-11-25T00:00:00.000Z'), ('resource-daily-rollup', 'goal', 'active', NULL, 'resource.rollup_daily', '{"budgetCents":1,"cron":"30 1 * * *","enabled":true,"id":"resource-daily-rollup","name":"SessionStore daily resource rollup","operation":"resource.rollup_daily","timeZone":"UTC"}', NULL, NULL, NULL, NULL, '2026-11-25T00:00:00.000Z', '2026-11-25T00:00:00.000Z'), ('resource-cap-alert', 'goal', 'active', NULL, 'resource.cap_alert', '{"budgetCents":1,"cron":"0 0 * * *","enabled":true,"id":"resource-cap-alert","name":"SessionStore 70% cap alert","operation":"resource.cap_alert","timeZone":"UTC"}', NULL, NULL, NULL, NULL, '2026-11-25T00:00:00.000Z', '2026-11-25T00:00:00.000Z'), ('resource-dashboard-comparison', 'goal', 'active', NULL, 'resource.dashboard_comparison', '{"budgetCents":1,"cron":"0 2 * * *","enabled":true,"id":"resource-dashboard-comparison","name":"SessionStore dashboard comparison","operation":"resource.dashboard_comparison","timeZone":"UTC"}', NULL, NULL, NULL, NULL, '2026-11-25T00:00:00.000Z', '2026-11-25T00:00:00.000Z'), ('autopilot-monthly-evaluation', 'goal', 'active', NULL, 'autopilot.evaluate', '{"budgetCents":1,"cron":"0 9 1 * *","enabled":true,"id":"autopilot-monthly-evaluation","name":"Autopilot monthly evaluation","operation":"autopilot.evaluate","timeZone":"UTC"}', NULL, NULL, NULL, NULL, '2026-11-25T00:00:00.000Z', '2026-11-25T00:00:00.000Z')`,
    kind: "seed",
    form: "literal",
  },
  {
    // Issue #6101 — the run-record identity columns (Q7/Q8): the
    // platform, user and session ids plus correlation/trace as plain
    // columns. Nullable additive, NULL for pre-cutover rows, never
    // backfilled (the #5102 precedent). HAND-ADDED like the 0092
    // entries; the sha256 pin is updated deliberately.
    code: "schema.d1.job_run_records.alter_table_add_column_platform_id",
    plane: "d1",
    table: "job_run_records",
    statement: `ALTER TABLE job_run_records ADD COLUMN platform_id TEXT`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.job_run_records.alter_table_add_column_user_id",
    plane: "d1",
    table: "job_run_records",
    statement: `ALTER TABLE job_run_records ADD COLUMN user_id TEXT`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.job_run_records.alter_table_add_column_session_id",
    plane: "d1",
    table: "job_run_records",
    statement: `ALTER TABLE job_run_records ADD COLUMN session_id TEXT`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.job_run_records.alter_table_add_column_correlation_id",
    plane: "d1",
    table: "job_run_records",
    statement: `ALTER TABLE job_run_records ADD COLUMN correlation_id TEXT`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.job_run_records.alter_table_add_column_trace_id",
    plane: "d1",
    table: "job_run_records",
    statement: `ALTER TABLE job_run_records ADD COLUMN trace_id TEXT`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6101 — the carrier table dies with the projector: no
    // carrier is ever configured again, and no code reads it.
    code: "schema.d1.agent_tenant_projection_carriers.drop_table",
    plane: "d1",
    table: "agent_tenant_projection_carriers",
    statement: `DROP TABLE IF EXISTS agent_tenant_projection_carriers`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6604 (P0, #6593) — migration 0094: the stock strategy
    // catalog in D1. One row per canonical entry; definition_json
    // carries parameters + data-requirements block + output
    // contract + labels, gates_json carries entry guardrails.
    code: "schema.d1.strategies.create_table",
    plane: "d1",
    table: "strategies",
    statement: `CREATE TABLE IF NOT EXISTS strategies (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  name TEXT NOT NULL,
  status TEXT NOT NULL,
  definition_json TEXT NOT NULL,
  gates_json TEXT NOT NULL,
  owner TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.strategies.create_index_strategies_kind_status_idx",
    plane: "d1",
    table: "strategies",
    index: "strategies_kind_status_idx",
    statement: `CREATE INDEX IF NOT EXISTS strategies_kind_status_idx ON strategies (kind, status, created_at ASC, id ASC)`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6604 (P0, #6593) — migration 0094: append-only
    // version history. A parameter change creates a NEW row;
    // history is never mutated.
    code: "schema.d1.strategy_versions.create_table",
    plane: "d1",
    table: "strategy_versions",
    statement: `CREATE TABLE IF NOT EXISTS strategy_versions (
  strategy_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  definition_json TEXT NOT NULL,
  gates_json TEXT NOT NULL,
  status TEXT NOT NULL,
  change_reason TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL,
  PRIMARY KEY (strategy_id, version)
)`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6604 (P0, #6593) — migration 0094: append-only usage
    // per run (plan §3 D6, option (a)). One row per
    // (strategy_id, strategy_version, run_ref); the primary key is
    // the idempotency guarantee, so re-recording a run is a no-op.
    code: "schema.d1.strategy_usage.create_table",
    plane: "d1",
    table: "strategy_usage",
    statement: `CREATE TABLE IF NOT EXISTS strategy_usage (
  strategy_id TEXT NOT NULL,
  strategy_version INTEGER NOT NULL,
  run_ref TEXT NOT NULL,
  tenant_id TEXT,
  used_at TEXT NOT NULL,
  PRIMARY KEY (strategy_id, strategy_version, run_ref)
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.strategy_usage.create_index_strategy_usage_run_ref_idx",
    plane: "d1",
    table: "strategy_usage",
    index: "strategy_usage_run_ref_idx",
    statement: `CREATE INDEX IF NOT EXISTS strategy_usage_run_ref_idx ON strategy_usage (run_ref, strategy_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.strategy_usage.create_index_strategy_usage_strategy_used_idx",
    plane: "d1",
    table: "strategy_usage",
    index: "strategy_usage_strategy_used_idx",
    statement: `CREATE INDEX IF NOT EXISTS strategy_usage_strategy_used_idx ON strategy_usage (strategy_id, used_at ASC)`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6768 (Epic #6765, migration 0095; renumbered 0094 -> 0095
    // on rebase after #6604 claimed 0094) — Worker-hosted MCP runtime
    // settings on D1 (`AGENT_DB`), zero historical data migration.
    code: "schema.d1.agent_mcp_settings.create_table",
    plane: "d1",
    table: "agent_mcp_settings",
    statement: `CREATE TABLE IF NOT EXISTS agent_mcp_settings (
  scope_id TEXT NOT NULL,
  setting_key TEXT NOT NULL,
  setting_value TEXT NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  updated_by TEXT,
  PRIMARY KEY (scope_id, setting_key)
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_mcp_jobs.create_table",
    plane: "d1",
    table: "agent_mcp_jobs",
    statement: `CREATE TABLE IF NOT EXISTS agent_mcp_jobs (
  id TEXT PRIMARY KEY,
  owner_login TEXT NOT NULL,
  tenant_id TEXT,
  receipt_hash TEXT,
  capability TEXT NOT NULL,
  tool_name TEXT NOT NULL,
  status TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  result_json TEXT,
  error_text TEXT,
  traceparent TEXT,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_mcp_jobs.create_index_agent_mcp_jobs_owner_created_idx",
    plane: "d1",
    table: "agent_mcp_jobs",
    index: "agent_mcp_jobs_owner_created_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_mcp_jobs_owner_created_idx
  ON agent_mcp_jobs (owner_login, created_at_ms DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_mcp_jobs.create_index_agent_mcp_jobs_receipt_created_idx",
    plane: "d1",
    table: "agent_mcp_jobs",
    index: "agent_mcp_jobs_receipt_created_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_mcp_jobs_receipt_created_idx
  ON agent_mcp_jobs (receipt_hash, created_at_ms DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.iaaa_sessions.create_table",
    plane: "d1",
    table: "iaaa_sessions",
    statement: `CREATE TABLE IF NOT EXISTS iaaa_sessions (
  id TEXT PRIMARY KEY,
  internal_user_id TEXT,
  tenant_id TEXT,
  provider_issuer TEXT,
  provider_subject TEXT,
  login TEXT,
  created_at_ms INTEGER NOT NULL,
  expires_at_ms INTEGER NOT NULL,
  last_activity_at_ms INTEGER,
  status TEXT NOT NULL,
  revoked_at_ms INTEGER,
  revoked_reason TEXT,
  session_json TEXT NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6734 — the hunt run record's rule references + bars
    // provenance: the rules JSON the run executed (null until the
    // catalog lands, #6605 step 5) and the bars' asOf + staleness
    // at read time. Nullable additive, NULL for pre-#6734 rows,
    // never backfilled (the #5102 precedent). HAND-ADDED like the
    // 0093 entries; the sha256 pin is updated deliberately.
    // Numbered 0102 after migrations 0099-0101 landed on main.
    code: "schema.d1.job_run_records.alter_table_add_column_rules_json",
    plane: "d1",
    table: "job_run_records",
    statement: `ALTER TABLE job_run_records ADD COLUMN rules_json TEXT`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.iaaa_sessions.create_index_iaaa_sessions_internal_user_id_idx",
    plane: "d1",
    table: "iaaa_sessions",
    index: "iaaa_sessions_internal_user_id_idx",
    statement: `CREATE INDEX IF NOT EXISTS iaaa_sessions_internal_user_id_idx
  ON iaaa_sessions (internal_user_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.job_run_records.alter_table_add_column_bars_as_of",
    plane: "d1",
    table: "job_run_records",
    statement: `ALTER TABLE job_run_records ADD COLUMN bars_as_of TEXT`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.iaaa_identity_bindings.create_table",
    plane: "d1",
    table: "iaaa_identity_bindings",
    statement: `CREATE TABLE IF NOT EXISTS iaaa_identity_bindings (
  issuer TEXT NOT NULL,
  subject TEXT NOT NULL,
  internal_user_id TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL,
  PRIMARY KEY (issuer, subject)
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.iaaa_identity_bindings.create_index_iaaa_identity_bindings_internal_user_id_idx",
    plane: "d1",
    table: "iaaa_identity_bindings",
    index: "iaaa_identity_bindings_internal_user_id_idx",
    statement: `CREATE INDEX IF NOT EXISTS iaaa_identity_bindings_internal_user_id_idx
  ON iaaa_identity_bindings (internal_user_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.iaaa_identity_aliases.create_table",
    plane: "d1",
    table: "iaaa_identity_aliases",
    statement: `CREATE TABLE IF NOT EXISTS iaaa_identity_aliases (
  alias_key TEXT PRIMARY KEY,
  internal_user_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.iaaa_identity_aliases.create_index_iaaa_identity_aliases_internal_user_id_idx",
    plane: "d1",
    table: "iaaa_identity_aliases",
    index: "iaaa_identity_aliases_internal_user_id_idx",
    statement: `CREATE INDEX IF NOT EXISTS iaaa_identity_aliases_internal_user_id_idx
  ON iaaa_identity_aliases (internal_user_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.iaaa_user_login_counts.create_table",
    plane: "d1",
    table: "iaaa_user_login_counts",
    statement: `CREATE TABLE IF NOT EXISTS iaaa_user_login_counts (
  internal_user_id TEXT PRIMARY KEY,
  total_logins INTEGER NOT NULL,
  total_sessions INTEGER NOT NULL,
  active_sessions INTEGER NOT NULL,
  last_login_at_ms INTEGER NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.mas_delivery_claims.create_table",
    plane: "d1",
    table: "mas_delivery_claims",
    statement: `CREATE TABLE IF NOT EXISTS mas_delivery_claims (key TEXT PRIMARY KEY, claimed_at TEXT NOT NULL)`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6874 — account bindings + broker registry move from the
    // SessionStore DO to D1. Clean-slate cutover, zero historical data
    // migration: the tables start from defaults.
    code: "schema.d1.account_bindings.create_table",
    plane: "d1",
    table: "account_bindings",
    statement: `CREATE TABLE IF NOT EXISTS account_bindings (
  user_login TEXT NOT NULL,
  broker TEXT NOT NULL,
  mode TEXT NOT NULL,
  account_type TEXT NOT NULL,
  scope TEXT NOT NULL,
  account_id TEXT NOT NULL,
  account_name TEXT,
  updated_at TEXT NOT NULL,
  updated_by TEXT NOT NULL,
  PRIMARY KEY (user_login, broker, mode, account_type, scope)
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.user_request_quota_charges.create_table",
    plane: "d1",
    table: "user_request_quota_charges",
    statement: `CREATE TABLE IF NOT EXISTS user_request_quota_charges (
      tenant_id TEXT NOT NULL,
      user_login TEXT NOT NULL,
      window_kind TEXT NOT NULL,
      window_key TEXT NOT NULL,
      kind TEXT NOT NULL,
      run_id TEXT NOT NULL,
      charged_at INTEGER NOT NULL,
      PRIMARY KEY (tenant_id, user_login, window_kind, window_key, run_id)
    )`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.user_request_quota_overrides.create_table",
    plane: "d1",
    table: "user_request_quota_overrides",
    statement: `CREATE TABLE IF NOT EXISTS user_request_quota_overrides (
      id TEXT NOT NULL PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      user_login TEXT NOT NULL,
      window_kind TEXT NOT NULL,
      window_key TEXT NOT NULL,
      extra_runs INTEGER NOT NULL,
      granted_by TEXT NOT NULL,
      reason TEXT NOT NULL,
      created_ms INTEGER NOT NULL,
      expires_ms INTEGER
    )`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.user_request_quota_overrides.create_index_user_request_quota_overrides_scope_idx",
    plane: "d1",
    table: "user_request_quota_overrides",
    index: "user_request_quota_overrides_scope_idx",
    statement: `CREATE INDEX IF NOT EXISTS user_request_quota_overrides_scope_idx
  ON user_request_quota_overrides (tenant_id, user_login, window_kind, window_key)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.account_binding_registries.create_table",
    plane: "d1",
    table: "account_binding_registries",
    statement: `CREATE TABLE IF NOT EXISTS account_binding_registries (
  user_login TEXT PRIMARY KEY,
  registry_json TEXT NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  updated_by TEXT
)`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6926 (migration 0099) — the options-discovery scan
    // runs on D1: the same columns as the DO table
    // (mas_opportunity_scans), so the D1 adapter mirrors the DO
    // adapter's row shape exactly. The table starts EMPTY: no
    // backfill, no copy of the DO rows — new runs write here
    // natively, old DO rows stay where they are.
    code: "schema.d1.mas_opportunity_scans.create_table",
    plane: "d1",
    table: "mas_opportunity_scans",
    statement: `CREATE TABLE IF NOT EXISTS mas_opportunity_scans (
  id TEXT PRIMARY KEY,
  generated_at TEXT NOT NULL,
  mode TEXT NOT NULL,
  model_version TEXT NOT NULL,
  user_login TEXT,
  schedule_id TEXT,
  async_job_id TEXT,
  workflow_id TEXT,
  summary_json TEXT NOT NULL,
  result_json TEXT NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.mas_opportunity_scans.create_index_idx_mas_opportunity_scans_generated_at",
    plane: "d1",
    table: "mas_opportunity_scans",
    index: "idx_mas_opportunity_scans_generated_at",
    statement: `CREATE INDEX IF NOT EXISTS idx_mas_opportunity_scans_generated_at ON mas_opportunity_scans (generated_at DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6926 (migration 0100) — the options-discovery
    // scheduled runs on D1: the same columns as the DO table
    // (mas_discovery_runs), so the D1 adapter mirrors the DO
    // adapter's row shape exactly. The table starts EMPTY: no
    // backfill, no copy of the DO rows — new runs write here
    // natively, old DO rows stay where they are.
    code: "schema.d1.mas_discovery_runs.create_table",
    plane: "d1",
    table: "mas_discovery_runs",
    statement: `CREATE TABLE IF NOT EXISTS mas_discovery_runs (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  status TEXT NOT NULL,
  user_login TEXT,
  summary_json TEXT NOT NULL,
  run_json TEXT NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.mas_discovery_runs.create_index_idx_mas_discovery_runs_created_at",
    plane: "d1",
    table: "mas_discovery_runs",
    index: "idx_mas_discovery_runs_created_at",
    statement: `CREATE INDEX IF NOT EXISTS idx_mas_discovery_runs_created_at ON mas_discovery_runs (created_at DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #7036 (#6803 Memberships family) — memberships +
    // genesis markers move from the SessionStore DO to D1.
    // Clean-slate cutover, zero historical data migration: the
    // tables start empty; memberships are re-created through
    // bootstrap / the IAAA Admin grant form.
    code: "schema.d1.iaaa_memberships.create_table",
    plane: "d1",
    table: "iaaa_memberships",
    statement: `CREATE TABLE IF NOT EXISTS iaaa_memberships (
  id TEXT PRIMARY KEY,
  internal_user_id TEXT NOT NULL,
  tenant_id TEXT NOT NULL,
  role TEXT NOT NULL,
  status TEXT NOT NULL,
  granted_by TEXT,
  granted_at_ms INTEGER NOT NULL,
  expires_at_ms INTEGER,
  revoked_at_ms INTEGER,
  revoked_reason TEXT,
  membership_json TEXT NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.iaaa_memberships.create_index_iaaa_memberships_internal_user_id_idx",
    plane: "d1",
    table: "iaaa_memberships",
    index: "iaaa_memberships_internal_user_id_idx",
    statement: `CREATE INDEX IF NOT EXISTS iaaa_memberships_internal_user_id_idx
  ON iaaa_memberships (internal_user_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.iaaa_memberships.create_index_iaaa_memberships_tenant_id_idx",
    plane: "d1",
    table: "iaaa_memberships",
    index: "iaaa_memberships_tenant_id_idx",
    statement: `CREATE INDEX IF NOT EXISTS iaaa_memberships_tenant_id_idx
  ON iaaa_memberships (tenant_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.iaaa_genesis_markers.create_table",
    plane: "d1",
    table: "iaaa_genesis_markers",
    statement: `CREATE TABLE IF NOT EXISTS iaaa_genesis_markers (
  tenant_id TEXT NOT NULL,
  internal_user_id TEXT NOT NULL,
  granted_to TEXT NOT NULL,
  roles TEXT NOT NULL,
  claimed_at_ms INTEGER NOT NULL,
  PRIMARY KEY (tenant_id, internal_user_id)
)`,
   kind: "schema",
   form: "literal",
 },
 {
    code: "schema.d1.job_run_records.alter_table_add_column_bars_stale",
    plane: "d1",
    table: "job_run_records",
    statement: `ALTER TABLE job_run_records ADD COLUMN bars_stale INTEGER`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6799 — the feed-job config table (slice design §2): one row
    // per feed-job config key (billing-policy shape: key / value_json /
    // updated_at_ms), D1-backed so the Engine Tuning surface edits the
    // same rows the server reads. DDL authority lives in migration 0103.
    code: "schema.d1.agent_feed_job_config.create_table",
    plane: "d1",
    table: "agent_feed_job_config",
    statement: `CREATE TABLE IF NOT EXISTS agent_feed_job_config (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at_ms INTEGER NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #7080 (#6803 Audit family) — the canonical IAAA
    // audit events move from the SessionStore DO to D1.
    // Clean-slate cutover, zero historical data migration: the
    // table starts empty; the DO audit history is retained in
    // place, unread by the canonical store. seq is the 1-based
    // append-only chain position (the PK arbiter under
    // concurrency); event_json is the lossless record.
    code: "schema.d1.iaaa_audit_events.create_table",
    plane: "d1",
    table: "iaaa_audit_events",
    statement: `CREATE TABLE IF NOT EXISTS iaaa_audit_events (
  seq INTEGER PRIMARY KEY,
  event_json TEXT NOT NULL,
  prev_hash TEXT,
  event_hash TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL,
  tenant_id TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  action TEXT NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6799 — retire the index-refresh goals: the #6503 tombstone
    // for index-refresh-wikipedia. The row exists (migration 0092's seed
    // plants it, and the runtime seed re-plants it); the UPDATE flips it
    // to deleted, so the seed rule (which subtracts deleted ids) never
    // resurrects it. Idempotent: re-running the migration re-marks the
    // same row. Fixed literal timestamp, catalogue convention.
    code: "seed.d1.unified_schedules.update_retire_index_refresh_wikipedia",
    plane: "d1",
    table: "unified_schedules",
    statement: `UPDATE unified_schedules SET state = 'deleted', updated_at = '2026-12-01T00:00:00.000Z' WHERE id = 'index-refresh-wikipedia'`,
    kind: "seed",
    form: "literal",
  },
  {
    // Issue #6799 — the #6503 tombstone for index-refresh-holdings (same
    // shape as the wikipedia one above).
    code: "seed.d1.unified_schedules.update_retire_index_refresh_holdings",
    plane: "d1",
    table: "unified_schedules",
    statement: `UPDATE unified_schedules SET state = 'deleted', updated_at = '2026-12-01T00:00:00.000Z' WHERE id = 'index-refresh-holdings'`,
    kind: "seed",    form: "literal",
  },
  {
    code: "schema.d1.iaaa_audit_events.create_index_iaaa_audit_events_tenant_id_idx",
    plane: "d1",
    table: "iaaa_audit_events",
    index: "iaaa_audit_events_tenant_id_idx",
    statement: `CREATE INDEX IF NOT EXISTS iaaa_audit_events_tenant_id_idx
  ON iaaa_audit_events (tenant_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.iaaa_audit_events.create_index_iaaa_audit_events_actor_id_idx",
    plane: "d1",
    table: "iaaa_audit_events",
    index: "iaaa_audit_events_actor_id_idx",
    statement: `CREATE INDEX IF NOT EXISTS iaaa_audit_events_actor_id_idx
  ON iaaa_audit_events (actor_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.iaaa_audit_events.create_index_iaaa_audit_events_action_idx",
    plane: "d1",
    table: "iaaa_audit_events",
    index: "iaaa_audit_events_action_idx",
    statement: `CREATE INDEX IF NOT EXISTS iaaa_audit_events_action_idx
  ON iaaa_audit_events (action)`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #7126 (#6803 Credentials family) — service tokens
    // on D1 (migration 0105). One row per token; token_hash is
    // the verify lookup (SHA-256 only — the secret itself is
    // never stored); record_json is the lossless
    // ServiceTokenRecord (label, prefix, roles, createdBy,
    // lastUsedAtMs). Zero data migration: the table starts
    // empty; pre-slice tokens are re-issued through the
    // Service Tokens panel.
    code: "schema.d1.iaaa_service_tokens.create_table",
    plane: "d1",
    table: "iaaa_service_tokens",
    statement: `CREATE TABLE IF NOT EXISTS iaaa_service_tokens (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL,
  tenant_id TEXT,
  service_login TEXT NOT NULL,
  service_internal_user_id TEXT NOT NULL,
  expires_at_ms INTEGER NOT NULL,
  status TEXT NOT NULL,
  revoked_at_ms INTEGER,
  created_at_ms INTEGER NOT NULL,
  record_json TEXT NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.iaaa_service_tokens.create_index_iaaa_service_tokens_token_hash_idx",
    plane: "d1",
    table: "iaaa_service_tokens",
    index: "iaaa_service_tokens_token_hash_idx",
    statement: `CREATE INDEX IF NOT EXISTS iaaa_service_tokens_token_hash_idx
  ON iaaa_service_tokens (token_hash)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.iaaa_service_tokens.create_index_iaaa_service_tokens_tenant_id_idx",
    plane: "d1",
    table: "iaaa_service_tokens",
    index: "iaaa_service_tokens_tenant_id_idx",
    statement: `CREATE INDEX IF NOT EXISTS iaaa_service_tokens_tenant_id_idx
  ON iaaa_service_tokens (tenant_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #7126 (#6803 Credentials family) — per-user MCP API
    // keys on D1 (migration 0105). One row per key; key_hash is
    // the verify lookup (SHA-256 only); internal_user_id carries
    // the minting login (API keys are login-bound); record_json
    // is the lossless ApiKeyRecord. Revocation deletes the row.
    code: "schema.d1.iaaa_api_keys.create_table",
    plane: "d1",
    table: "iaaa_api_keys",
    statement: `CREATE TABLE IF NOT EXISTS iaaa_api_keys (
  id TEXT PRIMARY KEY,
  key_hash TEXT NOT NULL,
  internal_user_id TEXT NOT NULL,
  tenant_id TEXT,
  expires_at_ms INTEGER,
  status TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL,
  record_json TEXT NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.iaaa_api_keys.create_index_iaaa_api_keys_key_hash_idx",
    plane: "d1",
    table: "iaaa_api_keys",
    index: "iaaa_api_keys_key_hash_idx",
    statement: `CREATE INDEX IF NOT EXISTS iaaa_api_keys_key_hash_idx
  ON iaaa_api_keys (key_hash)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.iaaa_api_keys.create_index_iaaa_api_keys_internal_user_id_idx",
    plane: "d1",
    table: "iaaa_api_keys",
    index: "iaaa_api_keys_internal_user_id_idx",
    statement: `CREATE INDEX IF NOT EXISTS iaaa_api_keys_internal_user_id_idx
  ON iaaa_api_keys (internal_user_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #7126 (#6803 Credentials family) — broker OAuth
    // token sets on D1 (migration 0105). One row per credential
    // key (the full etrade/ibkr/public key is the id);
    // token_set_json holds the ENCRYPTED token set (the AES-GCM
    // v1 envelope from src/security/fieldEncryption.ts, #6819
    // seam) — plaintext is never stored. internal_user_id is
    // the best-effort owner, indexed for the per-user read.
    code: "schema.d1.iaaa_broker_tokens.create_table",
    plane: "d1",
    table: "iaaa_broker_tokens",
    statement: `CREATE TABLE IF NOT EXISTS iaaa_broker_tokens (
  id TEXT PRIMARY KEY,
  internal_user_id TEXT,
  broker TEXT NOT NULL,
  token_set_json TEXT NOT NULL,
  expires_at_ms INTEGER,
  status TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.iaaa_broker_tokens.create_index_iaaa_broker_tokens_internal_user_id_idx",
    plane: "d1",
    table: "iaaa_broker_tokens",
    index: "iaaa_broker_tokens_internal_user_id_idx",
    statement: `CREATE INDEX IF NOT EXISTS iaaa_broker_tokens_internal_user_id_idx
  ON iaaa_broker_tokens (internal_user_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #7126 (#6803 Credentials family) — agent
    // authorization grants/delegations on D1 (migration 0105).
    // One row per agent (agent:<kind>:<slug> PK); grants_json
    // is the agent's AgentGrant array, delegation_json the
    // Delegation array where this agent is the delegate.
    code: "schema.d1.iaaa_agent_access.create_table",
    plane: "d1",
    table: "iaaa_agent_access",
    statement: `CREATE TABLE IF NOT EXISTS iaaa_agent_access (
  agent_id TEXT PRIMARY KEY,
  grants_json TEXT NOT NULL,
  delegation_json TEXT NOT NULL,
  status TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #7143 (#6803 Proposals family) — grant proposals
    // on D1 (migration 0106). One row per proposal (the
    // proposalId is the id); tenant_id and status are the
    // queryable projection (tenant-scoped list, pending
    // list); record_json is the lossless GrantProposal.
    // Zero data migration: the table starts empty.
    code: "schema.d1.iaaa_grant_proposals.create_table",
    plane: "d1",
    table: "iaaa_grant_proposals",
    statement: `CREATE TABLE IF NOT EXISTS iaaa_grant_proposals (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  status TEXT NOT NULL,
  grantee_internal_user_id TEXT NOT NULL,
  proposer_internal_user_id TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL,
  record_json TEXT NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.iaaa_grant_proposals.create_index_iaaa_grant_proposals_tenant_id_idx",
    plane: "d1",
    table: "iaaa_grant_proposals",
    index: "iaaa_grant_proposals_tenant_id_idx",
    statement: `CREATE INDEX IF NOT EXISTS iaaa_grant_proposals_tenant_id_idx
  ON iaaa_grant_proposals (tenant_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.iaaa_grant_proposals.create_index_iaaa_grant_proposals_status_idx",
    plane: "d1",
    table: "iaaa_grant_proposals",
    index: "iaaa_grant_proposals_status_idx",
    statement: `CREATE INDEX IF NOT EXISTS iaaa_grant_proposals_status_idx
  ON iaaa_grant_proposals (status)`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #7143 (#6803 Proposals family) — access requests
    // on D1 (migration 0106). One row per request (the
    // requestId is the id); tenant_id and status are the
    // queryable projection; record_json is the lossless
    // AccessRequest. Zero data migration: the table starts
    // empty.
    code: "schema.d1.iaaa_access_requests.create_table",
    plane: "d1",
    table: "iaaa_access_requests",
    statement: `CREATE TABLE IF NOT EXISTS iaaa_access_requests (
  id TEXT PRIMARY KEY,
  requester_internal_user_id TEXT NOT NULL,
  tenant_id TEXT NOT NULL,
  status TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL,
  record_json TEXT NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.iaaa_access_requests.create_index_iaaa_access_requests_tenant_id_idx",
    plane: "d1",
    table: "iaaa_access_requests",
    index: "iaaa_access_requests_tenant_id_idx",
    statement: `CREATE INDEX IF NOT EXISTS iaaa_access_requests_tenant_id_idx
  ON iaaa_access_requests (tenant_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.iaaa_access_requests.create_index_iaaa_access_requests_status_idx",
    plane: "d1",
    table: "iaaa_access_requests",
    index: "iaaa_access_requests_status_idx",
    statement: `CREATE INDEX IF NOT EXISTS iaaa_access_requests_status_idx
  ON iaaa_access_requests (status)`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #7143 (#6803 Proposals family) — bootstrap-list
    // change proposals on D1 (migration 0106). One row per
    // proposal (the proposalId is the id); status is the
    // queryable projection; record_json is the lossless
    // BootstrapProposal. Zero data migration: the table
    // starts empty. Genesis is unaffected: the bootstrap
    // LIST stays in the env var; only the proposals move.
    code: "schema.d1.iaaa_bootstrap_proposals.create_table",
    plane: "d1",
    table: "iaaa_bootstrap_proposals",
    statement: `CREATE TABLE IF NOT EXISTS iaaa_bootstrap_proposals (
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL,
  action TEXT NOT NULL,
  identifier TEXT NOT NULL,
  proposer TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL,
  record_json TEXT NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.iaaa_bootstrap_proposals.create_index_iaaa_bootstrap_proposals_status_idx",
    plane: "d1",
    table: "iaaa_bootstrap_proposals",
    index: "iaaa_bootstrap_proposals_status_idx",
    statement: `CREATE INDEX IF NOT EXISTS iaaa_bootstrap_proposals_status_idx
  ON iaaa_bootstrap_proposals (status)`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #7143 (#6803 Proposals family) — policy-change
    // proposals on D1 (migration 0106). One row per proposal
    // (the proposalId is the id) plus one sentinel row (id
    // "__active__") holding the PAP-active snapshot; status
    // is the queryable projection ("active" for the
    // sentinel); record_json is the lossless PolicyProposal
    // (the sentinel's is the canonical snapshot JSON).
    // Zero data migration: the table starts empty.
    code: "schema.d1.iaaa_policy_proposals.create_table",
    plane: "d1",
    table: "iaaa_policy_proposals",
    statement: `CREATE TABLE IF NOT EXISTS iaaa_policy_proposals (
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL,
  proposer TEXT,
  created_at_ms INTEGER NOT NULL,
  record_json TEXT NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.iaaa_policy_proposals.create_index_iaaa_policy_proposals_status_idx",
    plane: "d1",
    table: "iaaa_policy_proposals",
    index: "iaaa_policy_proposals_status_idx",
    statement: `CREATE INDEX IF NOT EXISTS iaaa_policy_proposals_status_idx
  ON iaaa_policy_proposals (status)`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #7143 (#6803 Proposals family) — per-user
    // permission denials on D1 (migration 0106). One row per
    // denial (the denialId is the id); internal_user_id and
    // tenant_id are the queryable projection (the per-user
    // read, the tenant-scoped read); record_json is the
    // lossless PermissionDenial. No expiry: a denial must
    // not silently vanish; clearing is explicit. Zero data
    // migration: the table starts empty.
    code: "schema.d1.iaaa_permission_denials.create_table",
    plane: "d1",
    table: "iaaa_permission_denials",
    statement: `CREATE TABLE IF NOT EXISTS iaaa_permission_denials (
  id TEXT PRIMARY KEY,
  internal_user_id TEXT NOT NULL,
  tenant_id TEXT NOT NULL,
  permission TEXT NOT NULL,
  denied_by TEXT NOT NULL,
  denied_at_ms INTEGER NOT NULL,
  record_json TEXT NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.iaaa_permission_denials.create_index_iaaa_permission_denials_internal_user_id_idx",
    plane: "d1",
    table: "iaaa_permission_denials",
    index: "iaaa_permission_denials_internal_user_id_idx",
    statement: `CREATE INDEX IF NOT EXISTS iaaa_permission_denials_internal_user_id_idx
  ON iaaa_permission_denials (internal_user_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.iaaa_permission_denials.create_index_iaaa_permission_denials_tenant_id_idx",
    plane: "d1",
    table: "iaaa_permission_denials",
    index: "iaaa_permission_denials_tenant_id_idx",
    statement: `CREATE INDEX IF NOT EXISTS iaaa_permission_denials_tenant_id_idx
  ON iaaa_permission_denials (tenant_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #7167 (#6935 S6 pre-work, D7 source home) — synthesized
    // records as SOURCE on D1 (migration 0107). One row per record
    // (the record id is the id); tenant_id and status are the
    // queryable projection (tenant-scoped list, status list);
    // record_json is the lossless SynthesizedSchedule. Independent
    // of agent_chains / agent_synthesized_schedules, which are the
    // projection TARGETS — using them as source would compare the
    // projection against itself. Zero data migration: the table
    // starts empty; the DO KV history is not backfilled.
    code: "schema.d1.agent_synthesized_source.create_table",
    plane: "d1",
    table: "agent_synthesized_source",
    statement: `CREATE TABLE IF NOT EXISTS agent_synthesized_source (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  workspace_id TEXT NOT NULL,
  status TEXT NOT NULL,
  kind TEXT NOT NULL,
  cron TEXT,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  provenance_writer TEXT NOT NULL,
  provenance_source_do TEXT NOT NULL,
  provenance_source_version TEXT NOT NULL,
  record_json TEXT NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_synthesized_source.create_index_agent_synthesized_source_tenant_id_idx",
    plane: "d1",
    table: "agent_synthesized_source",
    index: "agent_synthesized_source_tenant_id_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_synthesized_source_tenant_id_idx
  ON agent_synthesized_source (tenant_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_synthesized_source.create_index_agent_synthesized_source_tenant_status_idx",
    plane: "d1",
    table: "agent_synthesized_source",
    index: "agent_synthesized_source_tenant_status_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_synthesized_source_tenant_status_idx
  ON agent_synthesized_source (tenant_id, status)`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #7173 (#6803 Quotas family) — the consolidated
    // per-user quota counter on D1 (migration 0108). One row
    // per (internal_user_id, window); the window is the full
    // window identity `<tenantId>:<windowKind>:<windowKey>`,
    // so the composite PK preserves the #2842 partition.
    // `used` is the charged runs in the window (a derived
    // projection of the charges ledger, refreshed after
    // each charge — never a second counter); `limit` the
    // tier limit in force; window_start_ms / window_end_ms
    // the window bounds (UTC, end exclusive). Zero data
    // migration: the table starts empty.
    code: "schema.d1.iaaa_user_quotas.create_table",
    plane: "d1",
    table: "iaaa_user_quotas",
    statement: `CREATE TABLE IF NOT EXISTS iaaa_user_quotas (
  internal_user_id TEXT NOT NULL,
  window TEXT NOT NULL,
  used INTEGER NOT NULL,
  "limit" INTEGER NOT NULL,
  window_start_ms INTEGER NOT NULL,
  window_end_ms INTEGER NOT NULL,
  PRIMARY KEY (internal_user_id, window)
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.platforms.create_table",
    plane: "d1",
    table: "platforms",
    statement: `CREATE TABLE IF NOT EXISTS platforms (
  id TEXT PRIMARY KEY,
  display_name TEXT,
  created_at TEXT NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.tenants.create_table",
    plane: "d1",
    table: "tenants",
    statement: `CREATE TABLE IF NOT EXISTS tenants (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('real', 'personal')),
  display_name TEXT,
  created_at TEXT NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.users.create_table",
    plane: "d1",
    table: "users",
    statement: `CREATE TABLE IF NOT EXISTS users (
  tenant_id TEXT NOT NULL,
  user_login TEXT NOT NULL,
  internal_user_id TEXT NOT NULL,
  display_name TEXT,
  email TEXT,
  created_at TEXT NOT NULL,
  PRIMARY KEY (tenant_id, user_login),
  UNIQUE (tenant_id, internal_user_id)
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_chain_identities.create_table",
    plane: "d1",
    table: "agent_chain_identities",
    statement: `CREATE TABLE IF NOT EXISTS agent_chain_identities (
  tenant_id TEXT NOT NULL,
  chain_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (tenant_id, chain_id)
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_report_identities.create_table",
    plane: "d1",
    table: "agent_report_identities",
    statement: `CREATE TABLE IF NOT EXISTS agent_report_identities (
  tenant_id TEXT NOT NULL,
  report_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (tenant_id, report_id)
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.product_versions.create_table",
    plane: "d1",
    table: "product_versions",
    statement: `CREATE TABLE IF NOT EXISTS product_versions (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL,
  family TEXT NOT NULL,
  segment TEXT NOT NULL,
  version TEXT,
  runs INTEGER,
  price_usd REAL,
  effective_from TEXT,
  effective_to TEXT,
  approval_status TEXT,
  active INTEGER,
  created_at TEXT NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_bundle_purchases.alter_table_rename_to_agent_bundle_purchases_legacy",
    plane: "d1",
    table: "agent_bundle_purchases",
    statement: `ALTER TABLE agent_bundle_purchases RENAME TO agent_bundle_purchases_legacy`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_bundle_purchases.create_table_m0109",
    plane: "d1",
    table: "agent_bundle_purchases",
    constraint: "fk_agent_bundle_purchases_bundle_id",
    statement: `CREATE TABLE agent_bundle_purchases (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  tenant_id TEXT NOT NULL,
  bundle_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  provider_payment_ref TEXT NOT NULL,
  stripe_session_id TEXT,
  stripe_payment_intent_id TEXT,
  provider_subscription_id TEXT UNIQUE,
  provider_status TEXT,
  status TEXT NOT NULL,
  period_start_ms INTEGER NOT NULL,
  period_end_ms INTEGER NOT NULL,
  canceled_at_ms INTEGER,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  CONSTRAINT fk_agent_bundle_purchases_bundle_id FOREIGN KEY (bundle_id) REFERENCES agent_product_bundles(id) ON DELETE NO ACTION ON UPDATE NO ACTION,
  CONSTRAINT fk_agent_bundle_purchases_user FOREIGN KEY (tenant_id, user_id) REFERENCES users(tenant_id, user_login) ON DELETE NO ACTION ON UPDATE NO ACTION
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "seed.d1.agent_bundle_purchases.insert_copy_from_legacy",
    plane: "d1",
    table: "agent_bundle_purchases",
    statement: `INSERT INTO agent_bundle_purchases (id, user_id, tenant_id, bundle_id, provider, provider_payment_ref, stripe_session_id, stripe_payment_intent_id, provider_subscription_id, provider_status, status, period_start_ms, period_end_ms, canceled_at_ms, created_at_ms, updated_at_ms) SELECT id, user_id, tenant_id, bundle_id, provider, provider_payment_ref, stripe_session_id, stripe_payment_intent_id, provider_subscription_id, provider_status, status, period_start_ms, period_end_ms, canceled_at_ms, created_at_ms, updated_at_ms FROM agent_bundle_purchases_legacy`,
    kind: "seed",
    form: "literal",
  },
  {
    code: "schema.d1.agent_bundle_purchases_legacy.drop_table",
    plane: "d1",
    table: "agent_bundle_purchases_legacy",
    statement: `DROP TABLE agent_bundle_purchases_legacy`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_bundle_entitlements.alter_table_rename_to_agent_bundle_entitlements_legacy",
    plane: "d1",
    table: "agent_bundle_entitlements",
    statement: `ALTER TABLE agent_bundle_entitlements RENAME TO agent_bundle_entitlements_legacy`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_bundle_entitlements.create_table_m0109",
    plane: "d1",
    table: "agent_bundle_entitlements",
    constraint: "fk_agent_bundle_entitlements_bundle_purchase_id",
    statement: `CREATE TABLE agent_bundle_entitlements (
  id TEXT PRIMARY KEY,
  bundle_purchase_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  tenant_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  included_runs INTEGER NOT NULL,
  period_start_ms INTEGER NOT NULL,
  period_end_ms INTEGER NOT NULL,
  status TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  CONSTRAINT fk_agent_bundle_entitlements_bundle_purchase_id FOREIGN KEY (bundle_purchase_id) REFERENCES agent_bundle_purchases(id) ON DELETE NO ACTION ON UPDATE NO ACTION,
  CONSTRAINT fk_agent_bundle_entitlements_product_id FOREIGN KEY (product_id) REFERENCES agent_products(id) ON DELETE NO ACTION ON UPDATE NO ACTION,
  CONSTRAINT fk_agent_bundle_entitlements_user FOREIGN KEY (tenant_id, user_id) REFERENCES users(tenant_id, user_login) ON DELETE NO ACTION ON UPDATE NO ACTION
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "seed.d1.agent_bundle_entitlements.insert_copy_from_legacy",
    plane: "d1",
    table: "agent_bundle_entitlements",
    statement: `INSERT INTO agent_bundle_entitlements (id, bundle_purchase_id, user_id, tenant_id, product_id, included_runs, period_start_ms, period_end_ms, status, created_at_ms, updated_at_ms) SELECT id, bundle_purchase_id, user_id, tenant_id, product_id, included_runs, period_start_ms, period_end_ms, status, created_at_ms, updated_at_ms FROM agent_bundle_entitlements_legacy`,
    kind: "seed",
    form: "literal",
  },
  {
    code: "schema.d1.agent_bundle_entitlements_legacy.drop_table",
    plane: "d1",
    table: "agent_bundle_entitlements_legacy",
    statement: `DROP TABLE agent_bundle_entitlements_legacy`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_referral_code_rules.alter_table_rename_to_agent_referral_code_rules_legacy",
    plane: "d1",
    table: "agent_referral_code_rules",
    statement: `ALTER TABLE agent_referral_code_rules RENAME TO agent_referral_code_rules_legacy`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_referral_code_rules.create_table_m0109",
    plane: "d1",
    table: "agent_referral_code_rules",
    constraint: "fk_agent_referral_code_rules_product_id",
    statement: `CREATE TABLE agent_referral_code_rules (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL,
  issuer TEXT NOT NULL,
  runs_per_code INTEGER NOT NULL,
  reusable INTEGER NOT NULL,
  expiry_days INTEGER,
  attribution_mode TEXT NOT NULL,
  max_redemptions_per_code INTEGER,
  max_redemptions_per_login INTEGER,
  global_cap INTEGER,
  redemption_count INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 0,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  UNIQUE (product_id, issuer),
  CONSTRAINT fk_agent_referral_code_rules_product_id FOREIGN KEY (product_id) REFERENCES agent_products(id) ON DELETE NO ACTION ON UPDATE NO ACTION
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "seed.d1.agent_referral_code_rules.insert_copy_from_legacy",
    plane: "d1",
    table: "agent_referral_code_rules",
    statement: `INSERT INTO agent_referral_code_rules (id, product_id, issuer, runs_per_code, reusable, expiry_days, attribution_mode, max_redemptions_per_code, max_redemptions_per_login, global_cap, redemption_count, active, created_at_ms, updated_at_ms) SELECT id, product_id, issuer, runs_per_code, reusable, expiry_days, attribution_mode, max_redemptions_per_code, max_redemptions_per_login, global_cap, redemption_count, active, created_at_ms, updated_at_ms FROM agent_referral_code_rules_legacy`,
    kind: "seed",
    form: "literal",
  },
  {
    code: "schema.d1.agent_referral_code_rules_legacy.drop_table",
    plane: "d1",
    table: "agent_referral_code_rules_legacy",
    statement: `DROP TABLE agent_referral_code_rules_legacy`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_referral_codes.alter_table_rename_to_agent_referral_codes_legacy",
    plane: "d1",
    table: "agent_referral_codes",
    statement: `ALTER TABLE agent_referral_codes RENAME TO agent_referral_codes_legacy`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_referral_codes.create_table_m0109",
    plane: "d1",
    table: "agent_referral_codes",
    constraint: "fk_agent_referral_codes_rule_id",
    statement: `CREATE TABLE agent_referral_codes (
  id TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL UNIQUE,
  display_prefix TEXT NOT NULL,
  rule_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  issuer_login TEXT NOT NULL,
  tenant_id TEXT NOT NULL,
  issuer_kind TEXT NOT NULL,
  referrer_user_id TEXT,
  tenant_scope TEXT,
  runs INTEGER NOT NULL,
  reusable INTEGER NOT NULL,
  expires_at_ms INTEGER,
  revoked_at_ms INTEGER,
  redemption_count INTEGER NOT NULL DEFAULT 0,
  created_at_ms INTEGER NOT NULL,
  CONSTRAINT fk_agent_referral_codes_rule_id FOREIGN KEY (rule_id) REFERENCES agent_referral_code_rules(id) ON DELETE NO ACTION ON UPDATE NO ACTION,
  CONSTRAINT fk_agent_referral_codes_product_id FOREIGN KEY (product_id) REFERENCES agent_products(id) ON DELETE NO ACTION ON UPDATE NO ACTION,
  CONSTRAINT fk_agent_referral_codes_issuer FOREIGN KEY (tenant_id, issuer_login) REFERENCES users(tenant_id, user_login) ON DELETE NO ACTION ON UPDATE NO ACTION,
  CONSTRAINT fk_agent_referral_codes_referrer FOREIGN KEY (tenant_id, referrer_user_id) REFERENCES users(tenant_id, user_login) ON DELETE NO ACTION ON UPDATE NO ACTION
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "seed.d1.agent_referral_codes.insert_copy_from_legacy",
    plane: "d1",
    table: "agent_referral_codes",
    statement: `INSERT INTO agent_referral_codes (id, code_hash, display_prefix, rule_id, product_id, kind, issuer_login, tenant_id, issuer_kind, referrer_user_id, tenant_scope, runs, reusable, expires_at_ms, revoked_at_ms, redemption_count, created_at_ms) SELECT id, code_hash, display_prefix, rule_id, product_id, kind, issuer_login, (SELECT CASE WHEN COUNT(*) = 1 THEN MAX(p.tenant_id) ELSE NULL END FROM agent_user_profiles p WHERE p.user_login = agent_referral_codes_legacy.issuer_login), issuer_kind, referrer_user_id, tenant_scope, runs, reusable, expires_at_ms, revoked_at_ms, redemption_count, created_at_ms FROM agent_referral_codes_legacy`,
    kind: "seed",
    form: "literal",
  },
  {
    code: "schema.d1.agent_referral_codes_legacy.drop_table",
    plane: "d1",
    table: "agent_referral_codes_legacy",
    statement: `DROP TABLE agent_referral_codes_legacy`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_code_redemptions.alter_table_rename_to_agent_code_redemptions_legacy",
    plane: "d1",
    table: "agent_code_redemptions",
    statement: `ALTER TABLE agent_code_redemptions RENAME TO agent_code_redemptions_legacy`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_code_redemptions.create_table_m0109",
    plane: "d1",
    table: "agent_code_redemptions",
    constraint: "fk_agent_code_redemptions_code_id",
    statement: `CREATE TABLE agent_code_redemptions (
  id TEXT PRIMARY KEY,
  code_id TEXT NOT NULL,
  redeemer_login TEXT NOT NULL,
  redeemer_tenant_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  runs_granted INTEGER NOT NULL,
  attribution_written INTEGER NOT NULL,
  created_at_ms INTEGER NOT NULL,
  CONSTRAINT fk_agent_code_redemptions_code_id FOREIGN KEY (code_id) REFERENCES agent_referral_codes(id) ON DELETE NO ACTION ON UPDATE NO ACTION,
  CONSTRAINT fk_agent_code_redemptions_product_id FOREIGN KEY (product_id) REFERENCES agent_products(id) ON DELETE NO ACTION ON UPDATE NO ACTION
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "seed.d1.agent_code_redemptions.insert_copy_from_legacy",
    plane: "d1",
    table: "agent_code_redemptions",
    statement: `INSERT INTO agent_code_redemptions (id, code_id, redeemer_login, redeemer_tenant_id, product_id, runs_granted, attribution_written, created_at_ms) SELECT id, code_id, redeemer_login, redeemer_tenant_id, product_id, runs_granted, attribution_written, created_at_ms FROM agent_code_redemptions_legacy`,
    kind: "seed",
    form: "literal",
  },
  {
    code: "schema.d1.agent_code_redemptions_legacy.drop_table",
    plane: "d1",
    table: "agent_code_redemptions_legacy",
    statement: `DROP TABLE agent_code_redemptions_legacy`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_bulk_moves.alter_table_rename_to_agent_bulk_moves_legacy",
    plane: "d1",
    table: "agent_bulk_moves",
    statement: `ALTER TABLE agent_bulk_moves RENAME TO agent_bulk_moves_legacy`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_bulk_moves.create_table_m0109",
    plane: "d1",
    table: "agent_bulk_moves",
    constraint: "fk_agent_bulk_moves_product_id",
    statement: `CREATE TABLE agent_bulk_moves (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL,
  segment_scope TEXT,
  target_version_ids_json TEXT NOT NULL,
  moved_by TEXT NOT NULL,
  reason TEXT,
  status TEXT NOT NULL,
  moved_count INTEGER NOT NULL,
  skipped_count INTEGER NOT NULL,
  failed_count INTEGER NOT NULL,
  started_at_ms INTEGER NOT NULL,
  finished_at_ms INTEGER,
  CONSTRAINT fk_agent_bulk_moves_product_id FOREIGN KEY (product_id) REFERENCES agent_products(id) ON DELETE NO ACTION ON UPDATE NO ACTION
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "seed.d1.agent_bulk_moves.insert_copy_from_legacy",
    plane: "d1",
    table: "agent_bulk_moves",
    statement: `INSERT INTO agent_bulk_moves (id, product_id, segment_scope, target_version_ids_json, moved_by, reason, status, moved_count, skipped_count, failed_count, started_at_ms, finished_at_ms) SELECT id, product_id, segment_scope, target_version_ids_json, moved_by, reason, status, moved_count, skipped_count, failed_count, started_at_ms, finished_at_ms FROM agent_bulk_moves_legacy`,
    kind: "seed",
    form: "literal",
  },
  {
    code: "schema.d1.agent_bulk_moves_legacy.drop_table",
    plane: "d1",
    table: "agent_bulk_moves_legacy",
    statement: `DROP TABLE agent_bulk_moves_legacy`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_version_moves.alter_table_rename_to_agent_version_moves_legacy",
    plane: "d1",
    table: "agent_version_moves",
    statement: `ALTER TABLE agent_version_moves RENAME TO agent_version_moves_legacy`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_version_moves.create_table_m0109",
    plane: "d1",
    table: "agent_version_moves",
    constraint: "fk_agent_version_moves_bulk_move_id",
    statement: `CREATE TABLE agent_version_moves (
  id TEXT PRIMARY KEY,
  bulk_move_id TEXT,
  user_id TEXT NOT NULL,
  tenant_id TEXT NOT NULL,
  product_id TEXT,
  from_version_id TEXT,
  to_version_id TEXT,
  segment TEXT NOT NULL,
  moved_by TEXT NOT NULL,
  reason TEXT,
  moved_at_ms INTEGER NOT NULL,
  CONSTRAINT fk_agent_version_moves_bulk_move_id FOREIGN KEY (bulk_move_id) REFERENCES agent_bulk_moves(id) ON DELETE NO ACTION ON UPDATE NO ACTION,
  CONSTRAINT fk_agent_version_moves_from_version_id FOREIGN KEY (from_version_id) REFERENCES product_versions(id) ON DELETE NO ACTION ON UPDATE NO ACTION,
  CONSTRAINT fk_agent_version_moves_to_version_id FOREIGN KEY (to_version_id) REFERENCES product_versions(id) ON DELETE NO ACTION ON UPDATE NO ACTION,
  CONSTRAINT fk_agent_version_moves_product_id FOREIGN KEY (product_id) REFERENCES agent_products(id) ON DELETE NO ACTION ON UPDATE NO ACTION,
  CONSTRAINT fk_agent_version_moves_user FOREIGN KEY (tenant_id, user_id) REFERENCES users(tenant_id, user_login) ON DELETE NO ACTION ON UPDATE NO ACTION
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "seed.d1.agent_version_moves.insert_copy_from_legacy",
    plane: "d1",
    table: "agent_version_moves",
    statement: `INSERT INTO agent_version_moves (id, bulk_move_id, user_id, tenant_id, product_id, from_version_id, to_version_id, segment, moved_by, reason, moved_at_ms) SELECT id, bulk_move_id, user_id, (SELECT CASE WHEN COUNT(*) = 1 THEN MAX(p.tenant_id) ELSE NULL END FROM agent_user_profiles p WHERE p.user_login = agent_version_moves_legacy.user_id), product_id, from_version_id, to_version_id, segment, moved_by, reason, moved_at_ms FROM agent_version_moves_legacy`,
    kind: "seed",
    form: "literal",
  },
  {
    code: "schema.d1.agent_version_moves_legacy.drop_table",
    plane: "d1",
    table: "agent_version_moves_legacy",
    statement: `DROP TABLE agent_version_moves_legacy`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_runs_pack_drafts.alter_table_rename_to_agent_runs_pack_drafts_legacy",
    plane: "d1",
    table: "agent_runs_pack_drafts",
    statement: `ALTER TABLE agent_runs_pack_drafts RENAME TO agent_runs_pack_drafts_legacy`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_runs_pack_drafts.create_table_m0109",
    plane: "d1",
    table: "agent_runs_pack_drafts",
    constraint: "fk_agent_runs_pack_drafts_version_id",
    statement: `CREATE TABLE agent_runs_pack_drafts (
  id TEXT PRIMARY KEY,
  user_login TEXT NOT NULL,
  tenant_id TEXT NOT NULL,
  email TEXT NOT NULL,
  version_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  runs INTEGER NOT NULL,
  price_usd REAL NOT NULL,
  rail TEXT NOT NULL,
  status TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL,
  credited_at_ms INTEGER,
  payment_intent_id TEXT,
  checkout_session_id TEXT,
  challenge_nonce TEXT,
  CONSTRAINT fk_agent_runs_pack_drafts_version_id FOREIGN KEY (version_id) REFERENCES product_versions(id) ON DELETE NO ACTION ON UPDATE NO ACTION,
  CONSTRAINT fk_agent_runs_pack_drafts_product_id FOREIGN KEY (product_id) REFERENCES agent_products(id) ON DELETE NO ACTION ON UPDATE NO ACTION
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "seed.d1.agent_runs_pack_drafts.insert_copy_from_legacy",
    plane: "d1",
    table: "agent_runs_pack_drafts",
    statement: `INSERT INTO agent_runs_pack_drafts (id, user_login, tenant_id, email, version_id, product_id, runs, price_usd, rail, status, created_at_ms, credited_at_ms, payment_intent_id, checkout_session_id, challenge_nonce) SELECT id, user_login, tenant_id, email, version_id, product_id, runs, price_usd, rail, status, created_at_ms, credited_at_ms, payment_intent_id, checkout_session_id, challenge_nonce FROM agent_runs_pack_drafts_legacy`,
    kind: "seed",
    form: "literal",
  },
  {
    code: "schema.d1.agent_runs_pack_drafts_legacy.drop_table",
    plane: "d1",
    table: "agent_runs_pack_drafts_legacy",
    statement: `DROP TABLE agent_runs_pack_drafts_legacy`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_subscription_plans.alter_table_rename_to_agent_subscription_plans_legacy",
    plane: "d1",
    table: "agent_subscription_plans",
    statement: `ALTER TABLE agent_subscription_plans RENAME TO agent_subscription_plans_legacy`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_subscription_plans.create_table_m0109",
    plane: "d1",
    table: "agent_subscription_plans",
    constraint: "fk_agent_subscription_plans_product_id",
    statement: `CREATE TABLE agent_subscription_plans (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  price_usd REAL NOT NULL,
  period_days INTEGER NOT NULL,
  included_runs INTEGER NOT NULL,
  active INTEGER NOT NULL,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  trial_days INTEGER,
  approval_status TEXT NOT NULL DEFAULT 'proposed',
  approved_by TEXT,
  approved_at_ms INTEGER,
  product_id TEXT NOT NULL,
  segment TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  effective_from_ms INTEGER NOT NULL DEFAULT 0,
  effective_to_ms INTEGER,
  billing_period TEXT NOT NULL DEFAULT 'monthly',
  features_json TEXT,
  stripe_price_id TEXT,
  CONSTRAINT fk_agent_subscription_plans_product_id FOREIGN KEY (product_id) REFERENCES agent_products(id) ON DELETE NO ACTION ON UPDATE NO ACTION
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "seed.d1.agent_subscription_plans.insert_copy_from_legacy",
    plane: "d1",
    table: "agent_subscription_plans",
    statement: `INSERT INTO agent_subscription_plans (id, name, price_usd, period_days, included_runs, active, created_at_ms, updated_at_ms, trial_days, approval_status, approved_by, approved_at_ms, product_id, segment, version, effective_from_ms, effective_to_ms, billing_period, features_json, stripe_price_id) SELECT id, name, price_usd, period_days, included_runs, active, created_at_ms, updated_at_ms, trial_days, approval_status, approved_by, approved_at_ms, product_id, segment, version, effective_from_ms, effective_to_ms, billing_period, features_json, stripe_price_id FROM agent_subscription_plans_legacy`,
    kind: "seed",
    form: "literal",
  },
  {
    code: "schema.d1.agent_subscription_plans_legacy.drop_table",
    plane: "d1",
    table: "agent_subscription_plans_legacy",
    statement: `DROP TABLE agent_subscription_plans_legacy`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_subscriptions.alter_table_rename_to_agent_subscriptions_legacy",
    plane: "d1",
    table: "agent_subscriptions",
    statement: `ALTER TABLE agent_subscriptions RENAME TO agent_subscriptions_legacy`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_subscriptions.create_table_m0109",
    plane: "d1",
    table: "agent_subscriptions",
    constraint: "fk_agent_subscriptions_plan_id",
    statement: `CREATE TABLE agent_subscriptions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  tenant_id TEXT NOT NULL,
  plan_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  provider_payment_ref TEXT NOT NULL,
  status TEXT NOT NULL,
  period_start_ms INTEGER NOT NULL,
  period_end_ms INTEGER NOT NULL,
  canceled_at_ms INTEGER,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  stripe_session_id TEXT,
  stripe_payment_intent_id TEXT,
  provider_subscription_id TEXT,
  provider_status TEXT,
  CONSTRAINT fk_agent_subscriptions_plan_id FOREIGN KEY (plan_id) REFERENCES agent_subscription_plans(id) ON DELETE NO ACTION ON UPDATE NO ACTION,
  CONSTRAINT fk_agent_subscriptions_user FOREIGN KEY (tenant_id, user_id) REFERENCES users(tenant_id, user_login) ON DELETE NO ACTION ON UPDATE NO ACTION
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "seed.d1.agent_subscriptions.insert_copy_from_legacy",
    plane: "d1",
    table: "agent_subscriptions",
    statement: `INSERT INTO agent_subscriptions (id, user_id, tenant_id, plan_id, provider, provider_payment_ref, status, period_start_ms, period_end_ms, canceled_at_ms, created_at_ms, updated_at_ms, stripe_session_id, stripe_payment_intent_id, provider_subscription_id, provider_status) SELECT id, user_id, tenant_id, plan_id, provider, provider_payment_ref, status, period_start_ms, period_end_ms, canceled_at_ms, created_at_ms, updated_at_ms, stripe_session_id, stripe_payment_intent_id, provider_subscription_id, provider_status FROM agent_subscriptions_legacy`,
    kind: "seed",
    form: "literal",
  },
  {
    code: "schema.d1.agent_subscriptions_legacy.drop_table",
    plane: "d1",
    table: "agent_subscriptions_legacy",
    statement: `DROP TABLE agent_subscriptions_legacy`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_refunds.alter_table_rename_to_agent_refunds_legacy",
    plane: "d1",
    table: "agent_refunds",
    statement: `ALTER TABLE agent_refunds RENAME TO agent_refunds_legacy`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_refunds.create_table_m0109",
    plane: "d1",
    table: "agent_refunds",
    constraint: "fk_agent_refunds_subscription_id",
    statement: `CREATE TABLE agent_refunds (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  rail TEXT NOT NULL,
  tenant_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  original_payment_ref TEXT NOT NULL,
  subscription_id TEXT,
  payment_intent_id TEXT,
  family TEXT,
  original_amount_usd REAL NOT NULL,
  amount_usd REAL NOT NULL,
  original_paid_at_ms INTEGER NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL,
  approver_login TEXT,
  decision_note TEXT,
  gateway_refund_id TEXT,
  executed_at_ms INTEGER,
  entitlement_consequence TEXT,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  CONSTRAINT fk_agent_refunds_subscription_id FOREIGN KEY (subscription_id) REFERENCES agent_subscriptions(id) ON DELETE NO ACTION ON UPDATE NO ACTION,
  CONSTRAINT fk_agent_refunds_user FOREIGN KEY (tenant_id, user_id) REFERENCES users(tenant_id, user_login) ON DELETE NO ACTION ON UPDATE NO ACTION
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "seed.d1.agent_refunds.insert_copy_from_legacy",
    plane: "d1",
    table: "agent_refunds",
    statement: `INSERT INTO agent_refunds (id, kind, rail, tenant_id, user_id, original_payment_ref, subscription_id, payment_intent_id, family, original_amount_usd, amount_usd, original_paid_at_ms, reason, status, approver_login, decision_note, gateway_refund_id, executed_at_ms, entitlement_consequence, created_at_ms, updated_at_ms) SELECT id, kind, rail, tenant_id, user_id, original_payment_ref, subscription_id, payment_intent_id, family, original_amount_usd, amount_usd, original_paid_at_ms, reason, status, approver_login, decision_note, gateway_refund_id, executed_at_ms, entitlement_consequence, created_at_ms, updated_at_ms FROM agent_refunds_legacy`,
    kind: "seed",
    form: "literal",
  },
  {
    code: "schema.d1.agent_refunds_legacy.drop_table",
    plane: "d1",
    table: "agent_refunds_legacy",
    statement: `DROP TABLE agent_refunds_legacy`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_journal_entries.alter_table_rename_to_agent_journal_entries_legacy",
    plane: "d1",
    table: "agent_journal_entries",
    statement: `ALTER TABLE agent_journal_entries RENAME TO agent_journal_entries_legacy`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_journal_entries.create_table_m0109",
    plane: "d1",
    table: "agent_journal_entries",
    constraint: "fk_agent_journal_entries_product_id",
    statement: `CREATE TABLE agent_journal_entries (
  id TEXT PRIMARY KEY,
  transaction_ref TEXT NOT NULL,
  account_code TEXT NOT NULL,
  debit_usd REAL NOT NULL,
  credit_usd REAL NOT NULL,
  currency TEXT NOT NULL,
  tenant_id TEXT NOT NULL,
  run_request_id TEXT NOT NULL,
  family TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL,
  product_id TEXT,
  version_id TEXT,
  price_usd REAL,
  CONSTRAINT fk_agent_journal_entries_product_id FOREIGN KEY (product_id) REFERENCES agent_products(id) ON DELETE NO ACTION ON UPDATE NO ACTION,
  CONSTRAINT fk_agent_journal_entries_account_code FOREIGN KEY (account_code) REFERENCES agent_journal_accounts(code) ON DELETE NO ACTION ON UPDATE NO ACTION,
  CONSTRAINT fk_agent_journal_entries_version_id FOREIGN KEY (version_id) REFERENCES product_versions(id) ON DELETE NO ACTION ON UPDATE NO ACTION
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "seed.d1.agent_journal_entries.insert_copy_from_legacy",
    plane: "d1",
    table: "agent_journal_entries",
    statement: `INSERT INTO agent_journal_entries (id, transaction_ref, account_code, debit_usd, credit_usd, currency, tenant_id, run_request_id, family, created_at_ms, product_id, version_id, price_usd) SELECT id, transaction_ref, account_code, debit_usd, credit_usd, currency, tenant_id, run_request_id, family, created_at_ms, product_id, version_id, price_usd FROM agent_journal_entries_legacy`,
    kind: "seed",
    form: "literal",
  },
  {
    code: "schema.d1.agent_journal_entries_legacy.drop_table",
    plane: "d1",
    table: "agent_journal_entries_legacy",
    statement: `DROP TABLE agent_journal_entries_legacy`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_credit_claims.alter_table_rename_to_agent_credit_claims_legacy",
    plane: "d1",
    table: "agent_credit_claims",
    statement: `ALTER TABLE agent_credit_claims RENAME TO agent_credit_claims_legacy`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_credit_claims.create_table_m0109",
    plane: "d1",
    table: "agent_credit_claims",
    constraint: "fk_agent_credit_claims_product_id",
    statement: `CREATE TABLE agent_credit_claims (
  credit_run_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  family TEXT NOT NULL,
  amount_usd REAL NOT NULL,
  created_at_ms INTEGER NOT NULL,
  product_id TEXT,
  version_id TEXT,
  price_usd REAL,
  CONSTRAINT fk_agent_credit_claims_product_id FOREIGN KEY (product_id) REFERENCES agent_products(id) ON DELETE NO ACTION ON UPDATE NO ACTION,
  CONSTRAINT fk_agent_credit_claims_version_id FOREIGN KEY (version_id) REFERENCES product_versions(id) ON DELETE NO ACTION ON UPDATE NO ACTION
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "seed.d1.agent_credit_claims.insert_copy_from_legacy",
    plane: "d1",
    table: "agent_credit_claims",
    statement: `INSERT INTO agent_credit_claims (credit_run_id, user_id, family, amount_usd, created_at_ms, product_id, version_id, price_usd) SELECT credit_run_id, user_id, family, amount_usd, created_at_ms, product_id, version_id, price_usd FROM agent_credit_claims_legacy`,
    kind: "seed",
    form: "literal",
  },
  {
    code: "schema.d1.agent_credit_claims_legacy.drop_table",
    plane: "d1",
    table: "agent_credit_claims_legacy",
    statement: `DROP TABLE agent_credit_claims_legacy`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_native_ledger_rows.alter_table_rename_to_agent_native_ledger_rows_legacy",
    plane: "d1",
    table: "agent_native_ledger_rows",
    statement: `ALTER TABLE agent_native_ledger_rows RENAME TO agent_native_ledger_rows_legacy`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_native_ledger_rows.create_table_m0109",
    plane: "d1",
    table: "agent_native_ledger_rows",
    constraint: "fk_agent_native_ledger_rows_product_id",
    statement: `CREATE TABLE agent_native_ledger_rows (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  action TEXT NOT NULL,
  amount_usd REAL NOT NULL,
  currency TEXT NOT NULL,
  customer TEXT NOT NULL,
  gateway TEXT NOT NULL,
  gateway_ref TEXT NOT NULL,
  status TEXT NOT NULL,
  checkout_url TEXT NOT NULL,
  proposer_did TEXT NOT NULL,
  proof_signature TEXT NOT NULL,
  note TEXT NOT NULL,
  tenant_id TEXT NOT NULL,
  family TEXT NOT NULL,
  run_request_id TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  product_id TEXT,
  version_id TEXT,
  price_usd REAL,
  CONSTRAINT fk_agent_native_ledger_rows_product_id FOREIGN KEY (product_id) REFERENCES agent_products(id) ON DELETE NO ACTION ON UPDATE NO ACTION,
  CONSTRAINT fk_agent_native_ledger_rows_version_id FOREIGN KEY (version_id) REFERENCES product_versions(id) ON DELETE NO ACTION ON UPDATE NO ACTION
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "seed.d1.agent_native_ledger_rows.insert_copy_from_legacy",
    plane: "d1",
    table: "agent_native_ledger_rows",
    statement: `INSERT INTO agent_native_ledger_rows (id, session_id, action, amount_usd, currency, customer, gateway, gateway_ref, status, checkout_url, proposer_did, proof_signature, note, tenant_id, family, run_request_id, created_at_ms, updated_at_ms, product_id, version_id, price_usd) SELECT id, session_id, action, amount_usd, currency, customer, gateway, gateway_ref, status, checkout_url, proposer_did, proof_signature, note, tenant_id, family, run_request_id, created_at_ms, updated_at_ms, product_id, version_id, price_usd FROM agent_native_ledger_rows_legacy`,
    kind: "seed",
    form: "literal",
  },
  {
    code: "schema.d1.agent_native_ledger_rows_legacy.drop_table",
    plane: "d1",
    table: "agent_native_ledger_rows_legacy",
    statement: `DROP TABLE agent_native_ledger_rows_legacy`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.job_run_records.alter_table_rename_to_job_run_records_legacy",
    plane: "d1",
    table: "job_run_records",
    statement: `ALTER TABLE job_run_records RENAME TO job_run_records_legacy`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.job_run_records.create_table_m0109",
    plane: "d1",
    table: "job_run_records",
    constraint: "fk_job_run_records_job_id",
    statement: `CREATE TABLE job_run_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  system TEXT NOT NULL,
  job_id TEXT NOT NULL,
  operation TEXT NOT NULL,
  started TEXT NOT NULL,
  finished TEXT NOT NULL,
  outcome TEXT NOT NULL,
  triggered_by TEXT NOT NULL,
  trigger_text TEXT,
  schedule_id TEXT,
  async_job_id TEXT,
  workflow_id TEXT,
  error_text TEXT,
  detail TEXT,
  descriptor TEXT,
  artifact_refs_json TEXT,
  kind TEXT,
  origin_run_id TEXT,
  definition_version INTEGER,
  tenant_id TEXT NOT NULL,
  projected_at_ms INTEGER,
  account_type TEXT,
  account_id TEXT,
  binding_scope TEXT,
  binding_source TEXT,
  coded_error TEXT,
  origin TEXT,
  scanned INTEGER,
  matched INTEGER,
  delivery_states_json TEXT,
  pdf_key TEXT,
  xlsx_key TEXT,
  csv_key TEXT,
  report_url TEXT,
  broker_id TEXT,
  data_provider_id TEXT,
  mode TEXT,
  mode_source TEXT,
  platform_id TEXT NOT NULL,
  user_id TEXT,
  session_id TEXT,
  correlation_id TEXT,
  trace_id TEXT,
  rules_json TEXT,
  bars_as_of TEXT,
  bars_stale INTEGER,
  CONSTRAINT fk_job_run_records_job_id FOREIGN KEY (job_id) REFERENCES job_pipeline_definitions(job_id) ON DELETE NO ACTION ON UPDATE NO ACTION,
  CONSTRAINT fk_job_run_records_platform_id FOREIGN KEY (platform_id) REFERENCES platforms(id) ON DELETE NO ACTION ON UPDATE NO ACTION,
  CONSTRAINT fk_job_run_records_tenant_id FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE NO ACTION ON UPDATE NO ACTION,
  CONSTRAINT fk_job_run_records_user FOREIGN KEY (tenant_id, user_id) REFERENCES users(tenant_id, user_login) ON DELETE NO ACTION ON UPDATE NO ACTION,
  CONSTRAINT fk_job_run_records_session_id FOREIGN KEY (session_id) REFERENCES iaaa_sessions(id) ON DELETE NO ACTION ON UPDATE NO ACTION
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "seed.d1.job_run_records.insert_copy_from_legacy",
    plane: "d1",
    table: "job_run_records",
    statement: `INSERT INTO job_run_records (id, system, job_id, operation, started, finished, outcome, triggered_by, trigger_text, schedule_id, async_job_id, workflow_id, error_text, detail, descriptor, artifact_refs_json, kind, origin_run_id, definition_version, tenant_id, projected_at_ms, account_type, account_id, binding_scope, binding_source, coded_error, origin, scanned, matched, delivery_states_json, pdf_key, xlsx_key, csv_key, report_url, broker_id, data_provider_id, mode, mode_source, platform_id, user_id, session_id, correlation_id, trace_id, rules_json, bars_as_of, bars_stale) SELECT id, system, job_id, operation, started, finished, outcome, triggered_by, trigger_text, schedule_id, async_job_id, workflow_id, error_text, detail, descriptor, artifact_refs_json, kind, origin_run_id, definition_version, tenant_id, projected_at_ms, account_type, account_id, binding_scope, binding_source, coded_error, origin, scanned, matched, delivery_states_json, pdf_key, xlsx_key, csv_key, report_url, broker_id, data_provider_id, mode, mode_source, platform_id, user_id, session_id, correlation_id, trace_id, rules_json, bars_as_of, bars_stale FROM job_run_records_legacy`,
    kind: "seed",
    form: "literal",
  },
  {
    code: "schema.d1.job_run_records_legacy.drop_table",
    plane: "d1",
    table: "job_run_records_legacy",
    statement: `DROP TABLE job_run_records_legacy`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_async_jobs.alter_table_rename_to_agent_async_jobs_legacy",
    plane: "d1",
    table: "agent_async_jobs",
    statement: `ALTER TABLE agent_async_jobs RENAME TO agent_async_jobs_legacy`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_async_jobs.create_table_m0109",
    plane: "d1",
    table: "agent_async_jobs",
    constraint: "fk_agent_async_jobs_parent_job_id",
    statement: `CREATE TABLE agent_async_jobs (
  job_id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  capability TEXT NOT NULL,
  display_name TEXT NOT NULL,
  status TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  result_json TEXT,
  response_status TEXT,
  error TEXT,
  error_code TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  started_at TEXT,
  completed_at TEXT,
  parent_job_id TEXT,
  job_kind TEXT,
  channel TEXT,
  not_before TEXT,
  stage TEXT,
  chain_id TEXT,
  stuck_alerted_at TEXT,
  trigger TEXT,
  triggered_by TEXT,
  schedule_id TEXT,
  last_activity_at TEXT,
  projected_at_ms INTEGER NOT NULL,
  CONSTRAINT fk_agent_async_jobs_parent_job_id FOREIGN KEY (parent_job_id) REFERENCES agent_async_jobs(job_id) ON DELETE NO ACTION ON UPDATE NO ACTION
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "seed.d1.agent_async_jobs.insert_copy_from_legacy",
    plane: "d1",
    table: "agent_async_jobs",
    statement: `INSERT INTO agent_async_jobs (job_id, tenant_id, session_id, capability, display_name, status, payload_json, result_json, response_status, error, error_code, created_at, updated_at, started_at, completed_at, parent_job_id, job_kind, channel, not_before, stage, chain_id, stuck_alerted_at, trigger, triggered_by, schedule_id, last_activity_at, projected_at_ms) SELECT job_id, tenant_id, session_id, capability, display_name, status, payload_json, result_json, response_status, error, error_code, created_at, updated_at, started_at, completed_at, parent_job_id, job_kind, channel, not_before, stage, chain_id, stuck_alerted_at, trigger, triggered_by, schedule_id, last_activity_at, projected_at_ms FROM agent_async_jobs_legacy`,
    kind: "seed",
    form: "literal",
  },
  {
    code: "schema.d1.agent_async_jobs_legacy.drop_table",
    plane: "d1",
    table: "agent_async_jobs_legacy",
    statement: `DROP TABLE agent_async_jobs_legacy`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_proposal_transitions.alter_table_rename_to_agent_proposal_transitions_legacy",
    plane: "d1",
    table: "agent_proposal_transitions",
    statement: `ALTER TABLE agent_proposal_transitions RENAME TO agent_proposal_transitions_legacy`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_proposal_transitions.create_table_m0109",
    plane: "d1",
    table: "agent_proposal_transitions",
    constraint: "fk_agent_proposal_transitions_proposal_id",
    statement: `CREATE TABLE agent_proposal_transitions (
  id TEXT PRIMARY KEY,
  proposal_id TEXT NOT NULL,
  from_state TEXT,
  to_state TEXT NOT NULL,
  actor TEXT NOT NULL,
  gate_ref TEXT,
  created_at_ms INTEGER NOT NULL,
  CONSTRAINT fk_agent_proposal_transitions_proposal_id FOREIGN KEY (proposal_id) REFERENCES agent_proposals(id) ON DELETE NO ACTION ON UPDATE NO ACTION
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "seed.d1.agent_proposal_transitions.insert_copy_from_legacy",
    plane: "d1",
    table: "agent_proposal_transitions",
    statement: `INSERT INTO agent_proposal_transitions (id, proposal_id, from_state, to_state, actor, gate_ref, created_at_ms) SELECT id, proposal_id, from_state, to_state, actor, gate_ref, created_at_ms FROM agent_proposal_transitions_legacy`,
    kind: "seed",
    form: "literal",
  },
  {
    code: "schema.d1.agent_proposal_transitions_legacy.drop_table",
    plane: "d1",
    table: "agent_proposal_transitions_legacy",
    statement: `DROP TABLE agent_proposal_transitions_legacy`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_data_provider_routes.alter_table_rename_to_agent_data_provider_routes_legacy",
    plane: "d1",
    table: "agent_data_provider_routes",
    statement: `ALTER TABLE agent_data_provider_routes RENAME TO agent_data_provider_routes_legacy`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_data_provider_routes.create_table_m0109",
    plane: "d1",
    table: "agent_data_provider_routes",
    constraint: "fk_agent_data_provider_routes_primary_provider_id",
    statement: `CREATE TABLE agent_data_provider_routes (
  capability TEXT PRIMARY KEY,
  primary_provider_id TEXT NOT NULL,
  gap_fill_provider_id TEXT,
  min_tier TEXT NOT NULL DEFAULT 'freemium',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CONSTRAINT fk_agent_data_provider_routes_primary_provider_id FOREIGN KEY (primary_provider_id) REFERENCES agent_data_providers(id) ON DELETE NO ACTION ON UPDATE NO ACTION,
  CONSTRAINT fk_agent_data_provider_routes_gap_fill_provider_id FOREIGN KEY (gap_fill_provider_id) REFERENCES agent_data_providers(id) ON DELETE NO ACTION ON UPDATE NO ACTION
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "seed.d1.agent_data_provider_routes.insert_copy_from_legacy",
    plane: "d1",
    table: "agent_data_provider_routes",
    statement: `INSERT INTO agent_data_provider_routes (capability, primary_provider_id, gap_fill_provider_id, min_tier, created_at, updated_at) SELECT capability, primary_provider_id, gap_fill_provider_id, min_tier, created_at, updated_at FROM agent_data_provider_routes_legacy`,
    kind: "seed",
    form: "literal",
  },
  {
    code: "schema.d1.agent_data_provider_routes_legacy.drop_table",
    plane: "d1",
    table: "agent_data_provider_routes_legacy",
    statement: `DROP TABLE agent_data_provider_routes_legacy`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_data_captures.alter_table_rename_to_agent_data_captures_legacy",
    plane: "d1",
    table: "agent_data_captures",
    statement: `ALTER TABLE agent_data_captures RENAME TO agent_data_captures_legacy`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_data_captures.create_table_m0109",
    plane: "d1",
    table: "agent_data_captures",
    constraint: "fk_agent_data_captures_provider_id",
    statement: `CREATE TABLE agent_data_captures (
  id TEXT PRIMARY KEY,
  provider_id TEXT NOT NULL,
  capability TEXT NOT NULL,
  request_params_json TEXT NOT NULL DEFAULT '{}',
  run_id TEXT NOT NULL,
  tenant_id TEXT NOT NULL,
  user_login TEXT,
  fetched_at TEXT NOT NULL,
  status TEXT NOT NULL,
  raw_kind TEXT,
  raw_blob_ref TEXT,
  raw_byte_size INTEGER,
  raw_sha256 TEXT,
  normalized_digest TEXT,
  retention_class TEXT NOT NULL,
  failure_error TEXT,
  failure_kind TEXT,
  failure_message TEXT,
  created_at TEXT NOT NULL,
  CONSTRAINT fk_agent_data_captures_provider_id FOREIGN KEY (provider_id) REFERENCES agent_data_providers(id) ON DELETE NO ACTION ON UPDATE NO ACTION,
  CONSTRAINT fk_agent_data_captures_user FOREIGN KEY (tenant_id, user_login) REFERENCES users(tenant_id, user_login) ON DELETE NO ACTION ON UPDATE NO ACTION
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "seed.d1.agent_data_captures.insert_copy_from_legacy",
    plane: "d1",
    table: "agent_data_captures",
    statement: `INSERT INTO agent_data_captures (id, provider_id, capability, request_params_json, run_id, tenant_id, user_login, fetched_at, status, raw_kind, raw_blob_ref, raw_byte_size, raw_sha256, normalized_digest, retention_class, failure_error, failure_kind, failure_message, created_at) SELECT id, provider_id, capability, request_params_json, run_id, tenant_id, user_login, fetched_at, status, raw_kind, raw_blob_ref, raw_byte_size, raw_sha256, normalized_digest, retention_class, failure_error, failure_kind, failure_message, created_at FROM agent_data_captures_legacy`,
    kind: "seed",
    form: "literal",
  },
  {
    code: "schema.d1.agent_data_captures_legacy.drop_table",
    plane: "d1",
    table: "agent_data_captures_legacy",
    statement: `DROP TABLE agent_data_captures_legacy`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_credit_redemptions.alter_table_rename_to_agent_credit_redemptions_legacy",
    plane: "d1",
    table: "agent_credit_redemptions",
    statement: `ALTER TABLE agent_credit_redemptions RENAME TO agent_credit_redemptions_legacy`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_credit_redemptions.create_table_m0109",
    plane: "d1",
    table: "agent_credit_redemptions",
    constraint: "fk_agent_credit_redemptions_credit_run_id",
    statement: `CREATE TABLE agent_credit_redemptions (
  credit_run_id TEXT PRIMARY KEY,
  redeemed_by_run_id TEXT NOT NULL,
  redeemed_at_ms INTEGER NOT NULL,
  CONSTRAINT fk_agent_credit_redemptions_credit_run_id FOREIGN KEY (credit_run_id) REFERENCES agent_credit_claims(credit_run_id) ON DELETE NO ACTION ON UPDATE NO ACTION
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "seed.d1.agent_credit_redemptions.insert_copy_from_legacy",
    plane: "d1",
    table: "agent_credit_redemptions",
    statement: `INSERT INTO agent_credit_redemptions (credit_run_id, redeemed_by_run_id, redeemed_at_ms) SELECT credit_run_id, redeemed_by_run_id, redeemed_at_ms FROM agent_credit_redemptions_legacy`,
    kind: "seed",
    form: "literal",
  },
  {
    code: "schema.d1.agent_credit_redemptions_legacy.drop_table",
    plane: "d1",
    table: "agent_credit_redemptions_legacy",
    statement: `DROP TABLE agent_credit_redemptions_legacy`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_reports.alter_table_rename_to_agent_reports_legacy",
    plane: "d1",
    table: "agent_reports",
    statement: `ALTER TABLE agent_reports RENAME TO agent_reports_legacy`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_reports.create_table_m0109",
    plane: "d1",
    table: "agent_reports",
    constraint: "fk_agent_reports_user",
    statement: `CREATE TABLE agent_reports (
  tenant_id TEXT NOT NULL,
  workspace_id TEXT NOT NULL,
  report_id TEXT NOT NULL,
  run_id TEXT NOT NULL,
  generation_id TEXT,
  title TEXT NOT NULL,
  source TEXT NOT NULL,
  summary TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  version INTEGER NOT NULL,
  provenance_writer TEXT NOT NULL,
  provenance_source_do TEXT NOT NULL,
  provenance_source_version TEXT NOT NULL,
  linked_job_run_id TEXT,
  user_login TEXT,
  body_r2_key TEXT,
  PRIMARY KEY (tenant_id, report_id, version),
  CONSTRAINT fk_agent_reports_user FOREIGN KEY (tenant_id, user_login) REFERENCES users(tenant_id, user_login) ON DELETE NO ACTION ON UPDATE NO ACTION,
  CONSTRAINT fk_agent_reports_report FOREIGN KEY (tenant_id, report_id) REFERENCES agent_report_identities(tenant_id, report_id) ON DELETE NO ACTION ON UPDATE NO ACTION
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "seed.d1.agent_reports.insert_copy_from_legacy",
    plane: "d1",
    table: "agent_reports",
    statement: `INSERT INTO agent_reports (tenant_id, workspace_id, report_id, run_id, generation_id, title, source, summary, body, created_at_ms, updated_at_ms, version, provenance_writer, provenance_source_do, provenance_source_version, linked_job_run_id, user_login, body_r2_key) SELECT tenant_id, workspace_id, report_id, run_id, generation_id, title, source, summary, body, created_at_ms, updated_at_ms, version, provenance_writer, provenance_source_do, provenance_source_version, linked_job_run_id, user_login, body_r2_key FROM agent_reports_legacy`,
    kind: "seed",
    form: "literal",
  },
  {
    code: "schema.d1.agent_reports_legacy.drop_table",
    plane: "d1",
    table: "agent_reports_legacy",
    statement: `DROP TABLE agent_reports_legacy`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_referral_earnings.alter_table_rename_to_agent_referral_earnings_legacy",
    plane: "d1",
    table: "agent_referral_earnings",
    statement: `ALTER TABLE agent_referral_earnings RENAME TO agent_referral_earnings_legacy`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_referral_earnings.create_table_m0109",
    plane: "d1",
    table: "agent_referral_earnings",
    constraint: "fk_agent_referral_earnings_referrer",
    statement: `CREATE TABLE agent_referral_earnings (
  id TEXT PRIMARY KEY,
  referrer_user_id TEXT NOT NULL,
  referred_user_id TEXT NOT NULL,
  tenant_id TEXT NOT NULL,
  amount_usd REAL NOT NULL,
  redeemed_amount_usd REAL NOT NULL,
  earned_at_ms INTEGER NOT NULL,
  vested_at_ms INTEGER NOT NULL,
  redeemed_by_run_id TEXT,
  redeemed_at_ms INTEGER,
  CONSTRAINT fk_agent_referral_earnings_referrer FOREIGN KEY (tenant_id, referrer_user_id) REFERENCES users(tenant_id, user_login) ON DELETE NO ACTION ON UPDATE NO ACTION,
  CONSTRAINT fk_agent_referral_earnings_referred FOREIGN KEY (tenant_id, referred_user_id) REFERENCES users(tenant_id, user_login) ON DELETE NO ACTION ON UPDATE NO ACTION
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "seed.d1.agent_referral_earnings.insert_copy_from_legacy",
    plane: "d1",
    table: "agent_referral_earnings",
    statement: `INSERT INTO agent_referral_earnings (id, referrer_user_id, referred_user_id, tenant_id, amount_usd, redeemed_amount_usd, earned_at_ms, vested_at_ms, redeemed_by_run_id, redeemed_at_ms) SELECT id, referrer_user_id, referred_user_id, tenant_id, amount_usd, redeemed_amount_usd, earned_at_ms, vested_at_ms, redeemed_by_run_id, redeemed_at_ms FROM agent_referral_earnings_legacy`,
    kind: "seed",
    form: "literal",
  },
  {
    code: "schema.d1.agent_referral_earnings_legacy.drop_table",
    plane: "d1",
    table: "agent_referral_earnings_legacy",
    statement: `DROP TABLE agent_referral_earnings_legacy`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_chains.alter_table_rename_to_agent_chains_legacy",
    plane: "d1",
    table: "agent_chains",
    statement: `ALTER TABLE agent_chains RENAME TO agent_chains_legacy`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_chains.create_table_m0109",
    plane: "d1",
    table: "agent_chains",
    constraint: "fk_agent_chains_chain",
    statement: `CREATE TABLE agent_chains (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  workspace_id TEXT NOT NULL,
  chain_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  status TEXT NOT NULL,
  goal TEXT NOT NULL,
  steps_json TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  provenance_writer TEXT NOT NULL,
  provenance_source_do TEXT NOT NULL,
  provenance_source_version TEXT NOT NULL,
  CONSTRAINT fk_agent_chains_chain FOREIGN KEY (tenant_id, chain_id) REFERENCES agent_chain_identities(tenant_id, chain_id) ON DELETE NO ACTION ON UPDATE NO ACTION
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "seed.d1.agent_chains.insert_copy_from_legacy",
    plane: "d1",
    table: "agent_chains",
    statement: `INSERT INTO agent_chains (id, tenant_id, workspace_id, chain_id, version, status, goal, steps_json, created_at_ms, updated_at_ms, provenance_writer, provenance_source_do, provenance_source_version) SELECT id, tenant_id, workspace_id, chain_id, version, status, goal, steps_json, created_at_ms, updated_at_ms, provenance_writer, provenance_source_do, provenance_source_version FROM agent_chains_legacy`,
    kind: "seed",
    form: "literal",
  },
  {
    code: "schema.d1.agent_chains_legacy.drop_table",
    plane: "d1",
    table: "agent_chains_legacy",
    statement: `DROP TABLE agent_chains_legacy`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_chain_audit.alter_table_rename_to_agent_chain_audit_legacy",
    plane: "d1",
    table: "agent_chain_audit",
    statement: `ALTER TABLE agent_chain_audit RENAME TO agent_chain_audit_legacy`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_chain_audit.create_table_m0109",
    plane: "d1",
    table: "agent_chain_audit",
    constraint: "fk_agent_chain_audit_chain",
    statement: `CREATE TABLE agent_chain_audit (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  workspace_id TEXT NOT NULL,
  chain_id TEXT,
  event_kind TEXT NOT NULL,
  subject_type TEXT NOT NULL,
  subject_id TEXT NOT NULL,
  actor TEXT NOT NULL,
  detail_json TEXT NOT NULL,
  occurred_at_ms INTEGER NOT NULL,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  version INTEGER NOT NULL,
  provenance_writer TEXT NOT NULL,
  provenance_source_do TEXT NOT NULL,
  provenance_source_version TEXT NOT NULL,
  CONSTRAINT fk_agent_chain_audit_chain FOREIGN KEY (tenant_id, chain_id) REFERENCES agent_chain_identities(tenant_id, chain_id) ON DELETE NO ACTION ON UPDATE NO ACTION
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "seed.d1.agent_chain_audit.insert_copy_from_legacy",
    plane: "d1",
    table: "agent_chain_audit",
    statement: `INSERT INTO agent_chain_audit (id, tenant_id, workspace_id, chain_id, event_kind, subject_type, subject_id, actor, detail_json, occurred_at_ms, created_at_ms, updated_at_ms, version, provenance_writer, provenance_source_do, provenance_source_version) SELECT id, tenant_id, workspace_id, chain_id, event_kind, subject_type, subject_id, actor, detail_json, occurred_at_ms, created_at_ms, updated_at_ms, version, provenance_writer, provenance_source_do, provenance_source_version FROM agent_chain_audit_legacy`,
    kind: "seed",
    form: "literal",
  },
  {
    code: "schema.d1.agent_chain_audit_legacy.drop_table",
    plane: "d1",
    table: "agent_chain_audit_legacy",
    statement: `DROP TABLE agent_chain_audit_legacy`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_thesis_realizations.alter_table_rename_to_agent_thesis_realizations_legacy",
    plane: "d1",
    table: "agent_thesis_realizations",
    statement: `ALTER TABLE agent_thesis_realizations RENAME TO agent_thesis_realizations_legacy`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_thesis_realizations.create_table_m0109",
    plane: "d1",
    table: "agent_thesis_realizations",
    constraint: "fk_agent_thesis_realizations_chain",
    statement: `CREATE TABLE agent_thesis_realizations (
  tenant_id TEXT NOT NULL,
  outcome_id TEXT NOT NULL,
  thesis TEXT NOT NULL,
  agent_key TEXT NOT NULL,
  structure TEXT NOT NULL,
  regime TEXT NOT NULL,
  symbol TEXT NOT NULL,
  run_id TEXT NOT NULL,
  report_id TEXT,
  chain_id TEXT,
  predicted_direction TEXT NOT NULL,
  realized_direction TEXT NOT NULL,
  direction_correct INTEGER NOT NULL,
  falsified INTEGER NOT NULL,
  invalidated INTEGER NOT NULL,
  pnl_estimate_per_unit REAL,
  r_multiple REAL,
  evaluated_at_ms INTEGER NOT NULL,
  created_at_ms INTEGER NOT NULL,
  PRIMARY KEY (tenant_id, outcome_id),
  CONSTRAINT fk_agent_thesis_realizations_chain FOREIGN KEY (tenant_id, chain_id) REFERENCES agent_chain_identities(tenant_id, chain_id) ON DELETE NO ACTION ON UPDATE NO ACTION,
  CONSTRAINT fk_agent_thesis_realizations_report FOREIGN KEY (tenant_id, report_id) REFERENCES agent_report_identities(tenant_id, report_id) ON DELETE NO ACTION ON UPDATE NO ACTION
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "seed.d1.agent_thesis_realizations.insert_copy_from_legacy",
    plane: "d1",
    table: "agent_thesis_realizations",
    statement: `INSERT INTO agent_thesis_realizations (tenant_id, outcome_id, thesis, agent_key, structure, regime, symbol, run_id, report_id, chain_id, predicted_direction, realized_direction, direction_correct, falsified, invalidated, pnl_estimate_per_unit, r_multiple, evaluated_at_ms, created_at_ms) SELECT tenant_id, outcome_id, thesis, agent_key, structure, regime, symbol, run_id, report_id, chain_id, predicted_direction, realized_direction, direction_correct, falsified, invalidated, pnl_estimate_per_unit, r_multiple, evaluated_at_ms, created_at_ms FROM agent_thesis_realizations_legacy`,
    kind: "seed",
    form: "literal",
  },
  {
    code: "schema.d1.agent_thesis_realizations_legacy.drop_table",
    plane: "d1",
    table: "agent_thesis_realizations_legacy",
    statement: `DROP TABLE agent_thesis_realizations_legacy`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.job_stage_events.alter_table_rename_to_job_stage_events_legacy",
    plane: "d1",
    table: "job_stage_events",
    statement: `ALTER TABLE job_stage_events RENAME TO job_stage_events_legacy`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.job_stage_events.create_table_m0109",
    plane: "d1",
    table: "job_stage_events",
    constraint: "fk_job_stage_events_job_id",
    statement: `CREATE TABLE job_stage_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_key TEXT NOT NULL UNIQUE,
  claim_key TEXT NOT NULL,
  run_id TEXT NOT NULL,
  job_id TEXT NOT NULL,
  stage_id TEXT NOT NULL,
  unit_id TEXT,
  action TEXT NOT NULL,
  at TEXT NOT NULL,
  started_at TEXT,
  ended_at TEXT,
  detail TEXT,
  stage_status TEXT,
  duration_ms INTEGER,
  unit_count INTEGER,
  failed_unit_count INTEGER,
  result_ref TEXT,
  definition_version INTEGER,
  tenant_id TEXT,
  CONSTRAINT fk_job_stage_events_job_id FOREIGN KEY (job_id) REFERENCES job_pipeline_definitions(job_id) ON DELETE NO ACTION ON UPDATE NO ACTION
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "seed.d1.job_stage_events.insert_copy_from_legacy",
    plane: "d1",
    table: "job_stage_events",
    statement: `INSERT INTO job_stage_events (id, event_key, claim_key, run_id, job_id, stage_id, unit_id, action, at, started_at, ended_at, detail, stage_status, duration_ms, unit_count, failed_unit_count, result_ref, definition_version, tenant_id) SELECT id, event_key, claim_key, run_id, job_id, stage_id, unit_id, action, at, started_at, ended_at, detail, stage_status, duration_ms, unit_count, failed_unit_count, result_ref, definition_version, tenant_id FROM job_stage_events_legacy`,
    kind: "seed",
    form: "literal",
  },
  {
    code: "schema.d1.job_stage_events_legacy.drop_table",
    plane: "d1",
    table: "job_stage_events_legacy",
    statement: `DROP TABLE job_stage_events_legacy`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_subscriptions.create_index_agent_subscriptions_plan_id_fk_idx",
    plane: "d1",
    table: "agent_subscriptions",
    index: "agent_subscriptions_plan_id_fk_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_subscriptions_plan_id_fk_idx ON agent_subscriptions (plan_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_refunds.create_index_agent_refunds_subscription_id_fk_idx",
    plane: "d1",
    table: "agent_refunds",
    index: "agent_refunds_subscription_id_fk_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_refunds_subscription_id_fk_idx ON agent_refunds (subscription_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_bundle_purchases.create_index_agent_bundle_purchases_bundle_id_fk_idx",
    plane: "d1",
    table: "agent_bundle_purchases",
    index: "agent_bundle_purchases_bundle_id_fk_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_bundle_purchases_bundle_id_fk_idx ON agent_bundle_purchases (bundle_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_bundle_entitlements.create_index_agent_bundle_entitlements_product_id_fk_idx",
    plane: "d1",
    table: "agent_bundle_entitlements",
    index: "agent_bundle_entitlements_product_id_fk_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_bundle_entitlements_product_id_fk_idx ON agent_bundle_entitlements (product_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_referral_codes.create_index_agent_referral_codes_product_id_fk_idx",
    plane: "d1",
    table: "agent_referral_codes",
    index: "agent_referral_codes_product_id_fk_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_referral_codes_product_id_fk_idx ON agent_referral_codes (product_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_code_redemptions.create_index_agent_code_redemptions_product_id_fk_idx",
    plane: "d1",
    table: "agent_code_redemptions",
    index: "agent_code_redemptions_product_id_fk_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_code_redemptions_product_id_fk_idx ON agent_code_redemptions (product_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_referral_code_rules.create_index_agent_referral_code_rules_product_id_fk_idx",
    plane: "d1",
    table: "agent_referral_code_rules",
    index: "agent_referral_code_rules_product_id_fk_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_referral_code_rules_product_id_fk_idx ON agent_referral_code_rules (product_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_version_moves.create_index_agent_version_moves_from_version_id_fk_idx",
    plane: "d1",
    table: "agent_version_moves",
    index: "agent_version_moves_from_version_id_fk_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_version_moves_from_version_id_fk_idx ON agent_version_moves (from_version_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_version_moves.create_index_agent_version_moves_to_version_id_fk_idx",
    plane: "d1",
    table: "agent_version_moves",
    index: "agent_version_moves_to_version_id_fk_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_version_moves_to_version_id_fk_idx ON agent_version_moves (to_version_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_version_moves.create_index_agent_version_moves_product_id_fk_idx",
    plane: "d1",
    table: "agent_version_moves",
    index: "agent_version_moves_product_id_fk_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_version_moves_product_id_fk_idx ON agent_version_moves (product_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_bulk_moves.create_index_agent_bulk_moves_product_id_fk_idx",
    plane: "d1",
    table: "agent_bulk_moves",
    index: "agent_bulk_moves_product_id_fk_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_bulk_moves_product_id_fk_idx ON agent_bulk_moves (product_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_runs_pack_drafts.create_index_agent_runs_pack_drafts_version_id_fk_idx",
    plane: "d1",
    table: "agent_runs_pack_drafts",
    index: "agent_runs_pack_drafts_version_id_fk_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_runs_pack_drafts_version_id_fk_idx ON agent_runs_pack_drafts (version_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_runs_pack_drafts.create_index_agent_runs_pack_drafts_product_id_fk_idx",
    plane: "d1",
    table: "agent_runs_pack_drafts",
    index: "agent_runs_pack_drafts_product_id_fk_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_runs_pack_drafts_product_id_fk_idx ON agent_runs_pack_drafts (product_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_journal_entries.create_index_agent_journal_entries_account_code_fk_idx",
    plane: "d1",
    table: "agent_journal_entries",
    index: "agent_journal_entries_account_code_fk_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_journal_entries_account_code_fk_idx ON agent_journal_entries (account_code)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_journal_entries.create_index_agent_journal_entries_product_id_fk_idx",
    plane: "d1",
    table: "agent_journal_entries",
    index: "agent_journal_entries_product_id_fk_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_journal_entries_product_id_fk_idx ON agent_journal_entries (product_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_credit_claims.create_index_agent_credit_claims_product_id_fk_idx",
    plane: "d1",
    table: "agent_credit_claims",
    index: "agent_credit_claims_product_id_fk_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_credit_claims_product_id_fk_idx ON agent_credit_claims (product_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_native_ledger_rows.create_index_agent_native_ledger_rows_product_id_fk_idx",
    plane: "d1",
    table: "agent_native_ledger_rows",
    index: "agent_native_ledger_rows_product_id_fk_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_native_ledger_rows_product_id_fk_idx ON agent_native_ledger_rows (product_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_async_jobs.create_index_agent_async_jobs_parent_job_id_fk_idx",
    plane: "d1",
    table: "agent_async_jobs",
    index: "agent_async_jobs_parent_job_id_fk_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_async_jobs_parent_job_id_fk_idx ON agent_async_jobs (parent_job_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_data_provider_routes.create_index_agent_data_provider_routes_primary_provider_id_fk_idx",
    plane: "d1",
    table: "agent_data_provider_routes",
    index: "agent_data_provider_routes_primary_provider_id_fk_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_data_provider_routes_primary_provider_id_fk_idx ON agent_data_provider_routes (primary_provider_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_data_provider_routes.create_index_agent_data_provider_routes_gap_fill_provider_id_fk_idx",
    plane: "d1",
    table: "agent_data_provider_routes",
    index: "agent_data_provider_routes_gap_fill_provider_id_fk_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_data_provider_routes_gap_fill_provider_id_fk_idx ON agent_data_provider_routes (gap_fill_provider_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_data_captures.create_index_agent_data_captures_provider_id_fk_idx",
    plane: "d1",
    table: "agent_data_captures",
    index: "agent_data_captures_provider_id_fk_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_data_captures_provider_id_fk_idx ON agent_data_captures (provider_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.job_run_records.create_index_job_run_records_platform_id_fk_idx",
    plane: "d1",
    table: "job_run_records",
    index: "job_run_records_platform_id_fk_idx",
    statement: `CREATE INDEX IF NOT EXISTS job_run_records_platform_id_fk_idx ON job_run_records (platform_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.job_run_records.create_index_job_run_records_tenant_id_user_id_fk_idx",
    plane: "d1",
    table: "job_run_records",
    index: "job_run_records_tenant_id_user_id_fk_idx",
    statement: `CREATE INDEX IF NOT EXISTS job_run_records_tenant_id_user_id_fk_idx ON job_run_records (tenant_id, user_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.job_run_records.create_index_job_run_records_session_id_fk_idx",
    plane: "d1",
    table: "job_run_records",
    index: "job_run_records_session_id_fk_idx",
    statement: `CREATE INDEX IF NOT EXISTS job_run_records_session_id_fk_idx ON job_run_records (session_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_subscriptions.create_index_agent_subscriptions_tenant_id_user_id_fk_idx",
    plane: "d1",
    table: "agent_subscriptions",
    index: "agent_subscriptions_tenant_id_user_id_fk_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_subscriptions_tenant_id_user_id_fk_idx ON agent_subscriptions (tenant_id, user_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_refunds.create_index_agent_refunds_tenant_id_user_id_fk_idx",
    plane: "d1",
    table: "agent_refunds",
    index: "agent_refunds_tenant_id_user_id_fk_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_refunds_tenant_id_user_id_fk_idx ON agent_refunds (tenant_id, user_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_bundle_purchases.create_index_agent_bundle_purchases_tenant_id_user_id_fk_idx",
    plane: "d1",
    table: "agent_bundle_purchases",
    index: "agent_bundle_purchases_tenant_id_user_id_fk_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_bundle_purchases_tenant_id_user_id_fk_idx ON agent_bundle_purchases (tenant_id, user_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_bundle_entitlements.create_index_agent_bundle_entitlements_tenant_id_user_id_fk_idx",
    plane: "d1",
    table: "agent_bundle_entitlements",
    index: "agent_bundle_entitlements_tenant_id_user_id_fk_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_bundle_entitlements_tenant_id_user_id_fk_idx ON agent_bundle_entitlements (tenant_id, user_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_version_moves.create_index_agent_version_moves_tenant_id_user_id_fk_idx",
    plane: "d1",
    table: "agent_version_moves",
    index: "agent_version_moves_tenant_id_user_id_fk_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_version_moves_tenant_id_user_id_fk_idx ON agent_version_moves (tenant_id, user_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_data_captures.create_index_agent_data_captures_tenant_id_user_login_fk_idx",
    plane: "d1",
    table: "agent_data_captures",
    index: "agent_data_captures_tenant_id_user_login_fk_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_data_captures_tenant_id_user_login_fk_idx ON agent_data_captures (tenant_id, user_login)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_referral_codes.create_index_agent_referral_codes_tenant_id_issuer_login_fk_idx",
    plane: "d1",
    table: "agent_referral_codes",
    index: "agent_referral_codes_tenant_id_issuer_login_fk_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_referral_codes_tenant_id_issuer_login_fk_idx ON agent_referral_codes (tenant_id, issuer_login)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_referral_codes.create_index_agent_referral_codes_tenant_id_referrer_user_id_fk_idx",
    plane: "d1",
    table: "agent_referral_codes",
    index: "agent_referral_codes_tenant_id_referrer_user_id_fk_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_referral_codes_tenant_id_referrer_user_id_fk_idx ON agent_referral_codes (tenant_id, referrer_user_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_referral_earnings.create_index_agent_referral_earnings_tenant_id_referrer_user_id_fk_idx",
    plane: "d1",
    table: "agent_referral_earnings",
    index: "agent_referral_earnings_tenant_id_referrer_user_id_fk_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_referral_earnings_tenant_id_referrer_user_id_fk_idx ON agent_referral_earnings (tenant_id, referrer_user_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_referral_earnings.create_index_agent_referral_earnings_tenant_id_referred_user_id_fk_idx",
    plane: "d1",
    table: "agent_referral_earnings",
    index: "agent_referral_earnings_tenant_id_referred_user_id_fk_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_referral_earnings_tenant_id_referred_user_id_fk_idx ON agent_referral_earnings (tenant_id, referred_user_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_thesis_realizations.create_index_agent_thesis_realizations_tenant_id_chain_id_fk_idx",
    plane: "d1",
    table: "agent_thesis_realizations",
    index: "agent_thesis_realizations_tenant_id_chain_id_fk_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_thesis_realizations_tenant_id_chain_id_fk_idx ON agent_thesis_realizations (tenant_id, chain_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_thesis_realizations.create_index_agent_thesis_realizations_tenant_id_report_id_fk_idx",
    plane: "d1",
    table: "agent_thesis_realizations",
    index: "agent_thesis_realizations_tenant_id_report_id_fk_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_thesis_realizations_tenant_id_report_id_fk_idx ON agent_thesis_realizations (tenant_id, report_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.job_stage_events.create_index_job_stage_events_job_id_fk_idx",
    plane: "d1",
    table: "job_stage_events",
    index: "job_stage_events_job_id_fk_idx",
    statement: `CREATE INDEX IF NOT EXISTS job_stage_events_job_id_fk_idx ON job_stage_events (job_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_journal_entries.create_index_agent_journal_entries_version_id_fk_idx",
    plane: "d1",
    table: "agent_journal_entries",
    index: "agent_journal_entries_version_id_fk_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_journal_entries_version_id_fk_idx ON agent_journal_entries (version_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_native_ledger_rows.create_index_agent_native_ledger_rows_version_id_fk_idx",
    plane: "d1",
    table: "agent_native_ledger_rows",
    index: "agent_native_ledger_rows_version_id_fk_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_native_ledger_rows_version_id_fk_idx ON agent_native_ledger_rows (version_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_credit_claims.create_index_agent_credit_claims_version_id_fk_idx",
    plane: "d1",
    table: "agent_credit_claims",
    index: "agent_credit_claims_version_id_fk_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_credit_claims_version_id_fk_idx ON agent_credit_claims (version_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_subscriptions.create_unique_index_agent_subscriptions_payment_ref_idx_m0109",
    plane: "d1",
    table: "agent_subscriptions",
    index: "agent_subscriptions_payment_ref_idx",
    statement: `CREATE UNIQUE INDEX IF NOT EXISTS agent_subscriptions_payment_ref_idx ON agent_subscriptions (provider_payment_ref)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_subscriptions.create_index_agent_subscriptions_user_created_idx_m0109",
    plane: "d1",
    table: "agent_subscriptions",
    index: "agent_subscriptions_user_created_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_subscriptions_user_created_idx ON agent_subscriptions (user_id, created_at_ms)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_subscriptions.create_unique_index_agent_subscriptions_provider_subscription_idx_m0109",
    plane: "d1",
    table: "agent_subscriptions",
    index: "agent_subscriptions_provider_subscription_idx",
    statement: `CREATE UNIQUE INDEX IF NOT EXISTS agent_subscriptions_provider_subscription_idx ON agent_subscriptions (provider_subscription_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_bundle_purchases.create_index_idx_bundle_purchases_user_m0109",
    plane: "d1",
    table: "agent_bundle_purchases",
    index: "idx_bundle_purchases_user",
    statement: `CREATE INDEX IF NOT EXISTS idx_bundle_purchases_user ON agent_bundle_purchases (user_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_bundle_entitlements.create_index_idx_bundle_entitlements_user_m0109",
    plane: "d1",
    table: "agent_bundle_entitlements",
    index: "idx_bundle_entitlements_user",
    statement: `CREATE INDEX IF NOT EXISTS idx_bundle_entitlements_user ON agent_bundle_entitlements (user_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_bundle_entitlements.create_index_idx_bundle_entitlements_purchase_m0109",
    plane: "d1",
    table: "agent_bundle_entitlements",
    index: "idx_bundle_entitlements_purchase",
    statement: `CREATE INDEX IF NOT EXISTS idx_bundle_entitlements_purchase ON agent_bundle_entitlements (bundle_purchase_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_referral_codes.create_index_agent_referral_codes_rule_idx_m0109",
    plane: "d1",
    table: "agent_referral_codes",
    index: "agent_referral_codes_rule_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_referral_codes_rule_idx ON agent_referral_codes (rule_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_referral_codes.create_index_agent_referral_codes_issuer_idx_m0109",
    plane: "d1",
    table: "agent_referral_codes",
    index: "agent_referral_codes_issuer_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_referral_codes_issuer_idx ON agent_referral_codes (issuer_login)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_code_redemptions.create_index_agent_code_redemptions_code_login_idx_m0109",
    plane: "d1",
    table: "agent_code_redemptions",
    index: "agent_code_redemptions_code_login_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_code_redemptions_code_login_idx ON agent_code_redemptions (code_id, redeemer_login)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_code_redemptions.create_index_agent_code_redemptions_login_idx_m0109",
    plane: "d1",
    table: "agent_code_redemptions",
    index: "agent_code_redemptions_login_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_code_redemptions_login_idx ON agent_code_redemptions (redeemer_login, created_at_ms)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_version_moves.create_unique_index_agent_version_moves_bulk_user_idx_m0109",
    plane: "d1",
    table: "agent_version_moves",
    index: "agent_version_moves_bulk_user_idx",
    statement: `CREATE UNIQUE INDEX IF NOT EXISTS agent_version_moves_bulk_user_idx ON agent_version_moves (bulk_move_id, user_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_subscription_plans.create_unique_index_agent_subscription_plans_product_segment_version_idx_m0109",
    plane: "d1",
    table: "agent_subscription_plans",
    index: "agent_subscription_plans_product_segment_version_idx",
    statement: `CREATE UNIQUE INDEX IF NOT EXISTS agent_subscription_plans_product_segment_version_idx ON agent_subscription_plans (product_id, segment, version)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_journal_entries.create_index_agent_journal_entries_tenant_account_idx_m0109",
    plane: "d1",
    table: "agent_journal_entries",
    index: "agent_journal_entries_tenant_account_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_journal_entries_tenant_account_idx ON agent_journal_entries (tenant_id, account_code)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_journal_entries.create_index_agent_journal_entries_ref_idx_m0109",
    plane: "d1",
    table: "agent_journal_entries",
    index: "agent_journal_entries_ref_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_journal_entries_ref_idx ON agent_journal_entries (transaction_ref)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_credit_claims.create_index_agent_credit_claims_user_family_created_idx_m0109",
    plane: "d1",
    table: "agent_credit_claims",
    index: "agent_credit_claims_user_family_created_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_credit_claims_user_family_created_idx ON agent_credit_claims (user_id, family, created_at_ms)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_native_ledger_rows.create_unique_index_agent_native_ledger_rows_session_action_idx_m0109",
    plane: "d1",
    table: "agent_native_ledger_rows",
    index: "agent_native_ledger_rows_session_action_idx",
    statement: `CREATE UNIQUE INDEX IF NOT EXISTS agent_native_ledger_rows_session_action_idx ON agent_native_ledger_rows (session_id, action)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_native_ledger_rows.create_index_agent_native_ledger_rows_tenant_idx_m0109",
    plane: "d1",
    table: "agent_native_ledger_rows",
    index: "agent_native_ledger_rows_tenant_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_native_ledger_rows_tenant_idx ON agent_native_ledger_rows (tenant_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_native_ledger_rows.create_index_agent_native_ledger_rows_run_idx_m0109",
    plane: "d1",
    table: "agent_native_ledger_rows",
    index: "agent_native_ledger_rows_run_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_native_ledger_rows_run_idx ON agent_native_ledger_rows (run_request_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.job_run_records.create_index_job_run_records_job_idx_m0109",
    plane: "d1",
    table: "job_run_records",
    index: "job_run_records_job_idx",
    statement: `CREATE INDEX IF NOT EXISTS job_run_records_job_idx
      ON job_run_records (job_id, started DESC, id DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.job_run_records.create_index_job_run_records_recent_idx_m0109",
    plane: "d1",
    table: "job_run_records",
    index: "job_run_records_recent_idx",
    statement: `CREATE INDEX IF NOT EXISTS job_run_records_recent_idx ON job_run_records (started DESC, id DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.job_run_records.create_unique_index_job_run_records_identity_idx_m0109",
    plane: "d1",
    table: "job_run_records",
    index: "job_run_records_identity_idx",
    statement: `CREATE UNIQUE INDEX IF NOT EXISTS job_run_records_identity_idx ON job_run_records (job_id, started, finished)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.job_run_records.create_index_job_run_records_binding_idx_m0109",
    plane: "d1",
    table: "job_run_records",
    index: "job_run_records_binding_idx",
    statement: `CREATE INDEX IF NOT EXISTS job_run_records_binding_idx ON job_run_records (account_id, started DESC, id DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_async_jobs.create_index_agent_async_jobs_tenant_idx_m0109",
    plane: "d1",
    table: "agent_async_jobs",
    index: "agent_async_jobs_tenant_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_async_jobs_tenant_idx
  ON agent_async_jobs (tenant_id, created_at DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_proposal_transitions.create_index_agent_proposal_transitions_proposal_idx_m0109",
    plane: "d1",
    table: "agent_proposal_transitions",
    index: "agent_proposal_transitions_proposal_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_proposal_transitions_proposal_idx ON agent_proposal_transitions (proposal_id, created_at_ms)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_data_captures.create_index_agent_data_captures_run_idx_m0109",
    plane: "d1",
    table: "agent_data_captures",
    index: "agent_data_captures_run_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_data_captures_run_idx ON agent_data_captures (tenant_id, run_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_data_captures.create_index_agent_data_captures_provider_idx_m0109",
    plane: "d1",
    table: "agent_data_captures",
    index: "agent_data_captures_provider_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_data_captures_provider_idx ON agent_data_captures (tenant_id, provider_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_reports.create_index_agent_reports_tenant_report_idx_m0109",
    plane: "d1",
    table: "agent_reports",
    index: "agent_reports_tenant_report_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_reports_tenant_report_idx ON agent_reports (tenant_id, report_id, version DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_reports.create_index_agent_reports_tenant_user_idx_m0109",
    plane: "d1",
    table: "agent_reports",
    index: "agent_reports_tenant_user_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_reports_tenant_user_idx
  ON agent_reports (tenant_id, user_login, created_at_ms DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_referral_earnings.create_unique_index_agent_referral_earnings_referred_idx_m0109",
    plane: "d1",
    table: "agent_referral_earnings",
    index: "agent_referral_earnings_referred_idx",
    statement: `CREATE UNIQUE INDEX IF NOT EXISTS agent_referral_earnings_referred_idx ON agent_referral_earnings (referred_user_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_referral_earnings.create_index_agent_referral_earnings_referrer_idx_m0109",
    plane: "d1",
    table: "agent_referral_earnings",
    index: "agent_referral_earnings_referrer_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_referral_earnings_referrer_idx ON agent_referral_earnings (referrer_user_id, earned_at_ms)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_chains.create_index_agent_chains_tenant_chain_idx_m0109",
    plane: "d1",
    table: "agent_chains",
    index: "agent_chains_tenant_chain_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_chains_tenant_chain_idx ON agent_chains (tenant_id, chain_id, version DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_chain_audit.create_index_agent_chain_audit_tenant_chain_idx_m0109",
    plane: "d1",
    table: "agent_chain_audit",
    index: "agent_chain_audit_tenant_chain_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_chain_audit_tenant_chain_idx ON agent_chain_audit (tenant_id, chain_id, occurred_at_ms DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_chain_audit.create_index_agent_chain_audit_tenant_kind_idx_m0109",
    plane: "d1",
    table: "agent_chain_audit",
    index: "agent_chain_audit_tenant_kind_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_chain_audit_tenant_kind_idx ON agent_chain_audit (tenant_id, event_kind, occurred_at_ms DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_thesis_realizations.create_index_agent_thesis_realizations_tenant_evaluated_idx_m0109",
    plane: "d1",
    table: "agent_thesis_realizations",
    index: "agent_thesis_realizations_tenant_evaluated_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_thesis_realizations_tenant_evaluated_idx ON agent_thesis_realizations (tenant_id, evaluated_at_ms DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.agent_thesis_realizations.create_index_agent_thesis_realizations_tenant_thesis_idx_m0109",
    plane: "d1",
    table: "agent_thesis_realizations",
    index: "agent_thesis_realizations_tenant_thesis_idx",
    statement: `CREATE INDEX IF NOT EXISTS agent_thesis_realizations_tenant_thesis_idx ON agent_thesis_realizations (tenant_id, thesis)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.job_stage_events.create_unique_index_job_stage_events_run_stage_idx",
    plane: "d1",
    table: "job_stage_events",
    index: "job_stage_events_run_stage_idx",
    statement: `CREATE UNIQUE INDEX IF NOT EXISTS job_stage_events_run_stage_idx
      ON job_stage_events (run_id, stage_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #7146 (Gap 4b) — the report-confirmation holds on D1
    // (migration 0110). Renumbered from 0109 at rebase: main's 0109
    // is #6115's D1 referential spine. Same columns as the DO table
    // mas_report_confirmations (id, kind, payload_json, status,
    // created_at, decided_at, decided_by, report_id, created_by);
    // the table starts EMPTY: no rows are seeded, copied, or
    // backfilled from the DO store — new holds write here
    // natively via the D1 adapter, and old DO rows stay where
    // they are, frozen and unread. This is the migration that
    // clears the live pending-queue 503 ("Could not load the
    // pending-review queue"): the list route no longer needs a
    // DO sql handle.
    code: "schema.d1.mas_report_confirmations.create_table",
    plane: "d1",
    table: "mas_report_confirmations",
    statement: `CREATE TABLE IF NOT EXISTS mas_report_confirmations (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  status TEXT NOT NULL,
  created_at TEXT NOT NULL,
  decided_at TEXT,
  decided_by TEXT,
  report_id TEXT,
  created_by TEXT
)`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #7146 (Gap 4b) — the pending-queue read orders by
    // created_at newest-first (migration 0110).
    code: "schema.d1.mas_report_confirmations.create_index_mas_report_confirmations_created_at_idx",
    plane: "d1",
    table: "mas_report_confirmations",
    index: "mas_report_confirmations_created_at_idx",
    statement: `CREATE INDEX IF NOT EXISTS mas_report_confirmations_created_at_idx ON mas_report_confirmations (created_at DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #7146 (Gap 4b) — the per-report confirmations join
    // filters by report_id newest-first (migration 0110).
    code: "schema.d1.mas_report_confirmations.create_index_mas_report_confirmations_report_id_idx",
    plane: "d1",
    table: "mas_report_confirmations",
    index: "mas_report_confirmations_report_id_idx",
    statement: `CREATE INDEX IF NOT EXISTS mas_report_confirmations_report_id_idx ON mas_report_confirmations (report_id, created_at DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #7221 — trade drafts on D1 (migration 0111).
    code: "schema.d1.mas_trades.create_table",
    plane: "d1",
    table: "mas_trades",
    statement: `CREATE TABLE IF NOT EXISTS mas_trades (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  symbol TEXT NOT NULL,
  action TEXT NOT NULL,
  order_type TEXT NOT NULL,
  quantity REAL NOT NULL,
  price REAL NOT NULL,
  total_value REAL NOT NULL,
  status TEXT NOT NULL,
  order_ref TEXT,
  proposer_did TEXT NOT NULL,
  authorizer_did TEXT,
  proof_signature TEXT NOT NULL,
  preview_notes TEXT,
  expiration_schedule_id TEXT,
  broker TEXT,
  price_source TEXT,
  mode TEXT,
  stop_price REAL,
  time_in_force TEXT,
  account_id TEXT,
  account_type TEXT,
  binding_scope TEXT,
  binding_source TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.mas_trades.create_index_mas_trades_created_at_idx",
    plane: "d1",
    table: "mas_trades",
    index: "mas_trades_created_at_idx",
    statement: `CREATE INDEX IF NOT EXISTS mas_trades_created_at_idx ON mas_trades (created_at DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.mas_trades.create_index_mas_trades_status_idx",
    plane: "d1",
    table: "mas_trades",
    index: "mas_trades_status_idx",
    statement: `CREATE INDEX IF NOT EXISTS mas_trades_status_idx ON mas_trades (status, created_at DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.mas_autopilot.create_table",
    plane: "d1",
    table: "mas_autopilot",
    statement: `CREATE TABLE IF NOT EXISTS mas_autopilot (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #7195 (#6803 DO-exit slice) — the atomic claim store
    // on D1 (migration 0113). One row per (bucket, key); the
    // claim is a single-flight lock, not token storage. `value`
    // is the claim holder's marker; `expires_at_ms` the claim
    // deadline (UTC ms) — an expired claim is treated as no
    // claim and may be overwritten. The PRIMARY KEY makes a
    // single INSERT ... ON CONFLICT DO NOTHING atomic, and the
    // single D1 batch() in the D1 ClaimPort serializes
    // the read-modify-write. Zero data migration: the table
    // starts empty; the DO ClaimPort's live claims are not
    // carried over (a claim lives at most 120s).
    code: "schema.d1.iaaa_claims.create_table",
    plane: "d1",
    table: "iaaa_claims",
    statement: `CREATE TABLE IF NOT EXISTS iaaa_claims (
  bucket TEXT NOT NULL,
  key TEXT NOT NULL,
  value TEXT NOT NULL,
  expires_at_ms INTEGER NOT NULL,
  PRIMARY KEY (bucket, key)
)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.mas_policy_verdicts.create_table",
    plane: "d1",
    table: "mas_policy_verdicts",
    statement: `CREATE TABLE IF NOT EXISTS mas_policy_verdicts (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  symbol TEXT NOT NULL,
  action TEXT NOT NULL,
  quantity REAL NOT NULL,
  notional REAL,
  mode TEXT NOT NULL,
  dry_run INTEGER NOT NULL DEFAULT 0,
  passed INTEGER NOT NULL,
  execution_allowed INTEGER NOT NULL,
  requires_approval INTEGER NOT NULL,
  binding_rule TEXT,
  detail TEXT NOT NULL,
  limits_json TEXT NOT NULL,
  projections_json TEXT NOT NULL,
  findings_json TEXT NOT NULL,
  signature TEXT NOT NULL,
  signing_key_id TEXT NOT NULL,
  proposer_did TEXT NOT NULL,
  authorizer_did TEXT NOT NULL,
  created_at TEXT NOT NULL,
  broker TEXT,
  account_type TEXT,
  account_id TEXT,
  binding_scope TEXT,
  binding_source TEXT
)`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #7195 — index on the claim deadline, for the
    // expired-claim sweep (a periodic delete of rows whose
    // deadline has passed, so the table does not grow with
    // dead claims).
    code: "schema.d1.iaaa_claims.create_index_iaaa_claims_expires_at_ms_idx",
    plane: "d1",
    table: "iaaa_claims",
    index: "iaaa_claims_expires_at_ms_idx",
    statement: `CREATE INDEX IF NOT EXISTS iaaa_claims_expires_at_ms_idx
  ON iaaa_claims (expires_at_ms)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.d1.mas_policy_verdicts.create_index_idx_mas_policy_verdicts_created",
    plane: "d1",
    table: "mas_policy_verdicts",
    index: "idx_mas_policy_verdicts_created",
    statement: `CREATE INDEX IF NOT EXISTS idx_mas_policy_verdicts_created ON mas_policy_verdicts (created_at DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #7195 (#6803 DO-exit slice) — the user email
    // destination store on D1 (migration 0113). One row per
    // user login; the destination a user set for delivery
    // paths (see src/services/userEmailDestination.ts). The
    // columns carry the record the KvLike store produces
    // (email, updated_at_ms, updated_by) so the table is
    // queryable without parsing JSON. Zero data migration:
    // the table starts empty; destinations are re-set
    // through the UX.
    code: "schema.d1.iaaa_user_email_destinations.create_table",
    plane: "d1",
    table: "iaaa_user_email_destinations",
    statement: `CREATE TABLE IF NOT EXISTS iaaa_user_email_destinations (
  user_login TEXT NOT NULL PRIMARY KEY,
  email TEXT NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  updated_by TEXT NOT NULL
  )`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.kv_store.create_table",
    plane: "d1",
    table: "kv_store",
    statement: `CREATE TABLE IF NOT EXISTS kv_store (
         ns TEXT NOT NULL,
         key TEXT NOT NULL,
         value TEXT NOT NULL,
         expires_at INTEGER,
         PRIMARY KEY (ns, key)
       )`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.mas_adaptation_audit.create_table",
    plane: "d1",
    table: "mas_adaptation_audit",
    statement: `CREATE TABLE IF NOT EXISTS mas_adaptation_audit (
    id TEXT PRIMARY KEY,
    actor TEXT NOT NULL,
    subject TEXT NOT NULL,
    parameter TEXT NOT NULL,
    before_value TEXT NOT NULL,
    after_value TEXT NOT NULL,
    delta REAL,
    rationale TEXT NOT NULL,
    data_window TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'applied',
    block_reason TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.mas_agent_workspace_files.create_table",
    plane: "d1",
    table: "mas_agent_workspace_files",
    statement: `CREATE TABLE IF NOT EXISTS mas_agent_workspace_files (
        user_login TEXT NOT NULL,
        path TEXT NOT NULL,
        content TEXT NOT NULL,
        size INTEGER NOT NULL,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (user_login, path)
      )`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.mas_async_jobs.create_table",
    plane: "d1",
    table: "mas_async_jobs",
    statement: `CREATE TABLE IF NOT EXISTS mas_async_jobs (
        job_id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        capability TEXT NOT NULL,
        display_name TEXT NOT NULL,
        status TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        result_json TEXT,
        response_status INTEGER,
        error TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        started_at TEXT,
        completed_at TEXT,
        tenant_id TEXT
      )`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.mas_challenger_approvals.create_table",
    plane: "d1",
    table: "mas_challenger_approvals",
    statement: `CREATE TABLE IF NOT EXISTS mas_challenger_approvals (
    id TEXT PRIMARY KEY,
    challenger_id TEXT NOT NULL,
    user_login TEXT NOT NULL,
    approver TEXT NOT NULL,
    decision TEXT NOT NULL,
    created_at TEXT NOT NULL,
    CONSTRAINT fk_mas_challenger_approvals_challenger_id FOREIGN KEY (challenger_id) REFERENCES mas_challengers(id) ON DELETE NO ACTION
  )`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.mas_challenger_promotions.create_table",
    plane: "d1",
    table: "mas_challenger_promotions",
    statement: `CREATE TABLE IF NOT EXISTS mas_challenger_promotions (
    id TEXT PRIMARY KEY,
    challenger_id TEXT NOT NULL,
    user_login TEXT NOT NULL,
    action TEXT NOT NULL,
    prior_json TEXT NOT NULL,
    applied_json TEXT NOT NULL,
    weights_version INTEGER,
    actor TEXT NOT NULL,
    reason TEXT,
    created_at TEXT NOT NULL,
    CONSTRAINT fk_mas_challenger_promotions_challenger_id FOREIGN KEY (challenger_id) REFERENCES mas_challengers(id) ON DELETE NO ACTION
  )`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.mas_challengers.create_table",
    plane: "d1",
    table: "mas_challengers",
    statement: `CREATE TABLE IF NOT EXISTS mas_challengers (
    id TEXT PRIMARY KEY,
    user_login TEXT NOT NULL,
    kind TEXT NOT NULL,
    title TEXT NOT NULL,
    regime TEXT,
    spec_json TEXT NOT NULL,
    criteria_json TEXT NOT NULL,
    eval_set_version TEXT NOT NULL,
    source_proposal_id TEXT,
    status TEXT NOT NULL,
    evaluation_json TEXT,
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT fk_mas_challengers_source_proposal_id FOREIGN KEY (source_proposal_id) REFERENCES mas_strategy_bank_proposals(id) ON DELETE NO ACTION
  )`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.mas_comparison_arm_outcomes.create_table",
    plane: "d1",
    table: "mas_comparison_arm_outcomes",
    statement: `CREATE TABLE IF NOT EXISTS mas_comparison_arm_outcomes (id TEXT PRIMARY KEY, run_id TEXT NOT NULL, arm TEXT NOT NULL, candidate_id TEXT NOT NULL, structure TEXT NOT NULL, symbol TEXT NOT NULL, status TEXT NOT NULL, provenance TEXT NOT NULL, created_at TEXT NOT NULL)`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.mas_data_captures.create_table",
    plane: "d1",
    table: "mas_data_captures",
    statement: `CREATE TABLE IF NOT EXISTS mas_data_captures (
    id TEXT PRIMARY KEY,
    provider_id TEXT NOT NULL,
    capability TEXT NOT NULL,
    request_params_json TEXT NOT NULL DEFAULT '{}',
    run_id TEXT NOT NULL,
    tenant_id TEXT NOT NULL,
    user_login TEXT,
    fetched_at TEXT NOT NULL,
    status TEXT NOT NULL,
    raw_kind TEXT,
    raw_blob_ref TEXT,
    raw_byte_size INTEGER,
    raw_sha256 TEXT,
    normalized_digest TEXT,
    retention_class TEXT NOT NULL,
    failure_error TEXT,
    failure_kind TEXT,
    failure_message TEXT,
    created_at TEXT NOT NULL
  )`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.mas_data_provider_routes.create_table",
    plane: "d1",
    table: "mas_data_provider_routes",
    statement: `CREATE TABLE IF NOT EXISTS mas_data_provider_routes (
    capability TEXT PRIMARY KEY,
    primary_provider_id TEXT NOT NULL,
    gap_fill_provider_id TEXT,
    min_tier TEXT NOT NULL DEFAULT 'freemium',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.mas_data_providers.create_table",
    plane: "d1",
    table: "mas_data_providers",
    statement: `CREATE TABLE IF NOT EXISTS mas_data_providers (
    id TEXT PRIMARY KEY,
    adapter_kind TEXT NOT NULL,
    lifecycle_state TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 0,
    precedence INTEGER NOT NULL,
    credential_ref TEXT,
    config_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.mas_discovery_alerts.create_table",
    plane: "d1",
    table: "mas_discovery_alerts",
    statement: `CREATE TABLE IF NOT EXISTS mas_discovery_alerts (id TEXT PRIMARY KEY, run_id TEXT NOT NULL, scope_key TEXT NOT NULL, symbol TEXT NOT NULL, thesis TEXT NOT NULL, score REAL NOT NULL, day TEXT NOT NULL, evidence TEXT NOT NULL, fired_signals TEXT NOT NULL, created_at TEXT NOT NULL, UNIQUE(scope_key, symbol, thesis, day))`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.mas_discovery_setup_runs.create_table",
    plane: "d1",
    table: "mas_discovery_setup_runs",
    statement: `CREATE TABLE IF NOT EXISTS mas_discovery_setup_runs (id TEXT PRIMARY KEY, created_at TEXT NOT NULL, scope_key TEXT NOT NULL, user_login TEXT, run_json TEXT NOT NULL)`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.mas_do_schema_marker.create_table",
    plane: "d1",
    table: "mas_do_schema_marker",
    statement: `CREATE TABLE IF NOT EXISTS mas_do_schema_marker (
  id INTEGER PRIMARY KEY,
  version INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL
)`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.mas_enrichment_runs.create_table",
    plane: "d1",
    table: "mas_enrichment_runs",
    statement: `CREATE TABLE IF NOT EXISTS mas_enrichment_runs (id TEXT PRIMARY KEY, created_at TEXT NOT NULL, job_id TEXT NOT NULL, stage TEXT NOT NULL, record_json TEXT NOT NULL)`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.mas_feed_snapshots.create_table",
    plane: "d1",
    table: "mas_feed_snapshots",
    statement: `CREATE TABLE IF NOT EXISTS mas_feed_snapshots (id TEXT PRIMARY KEY, created_at TEXT NOT NULL, user_login TEXT NOT NULL, symbol TEXT NOT NULL, as_of TEXT NOT NULL, data_source TEXT NOT NULL, snapshot_json TEXT NOT NULL, load_params_json TEXT NOT NULL)`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.mas_goals.create_table",
    plane: "d1",
    table: "mas_goals",
    statement: `CREATE TABLE IF NOT EXISTS mas_goals (
    id TEXT PRIMARY KEY,
    user_login TEXT NOT NULL,
    kind TEXT NOT NULL,
    title TEXT NOT NULL,
    status TEXT NOT NULL,
    source TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.mas_index_lists.create_table",
    plane: "d1",
    table: "mas_index_lists",
    statement: `CREATE TABLE IF NOT EXISTS mas_index_lists (id TEXT PRIMARY KEY, created_at TEXT NOT NULL, index_id TEXT NOT NULL, snapshot_date TEXT NOT NULL, source TEXT NOT NULL, source_label TEXT NOT NULL, derived_from_holdings INTEGER NOT NULL, members_json TEXT NOT NULL)`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.mas_iv_history.create_table",
    plane: "d1",
    table: "mas_iv_history",
    statement: `CREATE TABLE IF NOT EXISTS mas_iv_history (symbol TEXT NOT NULL, date TEXT NOT NULL, atm_iv REAL NOT NULL, spot REAL NOT NULL, expiry_date TEXT NOT NULL, dte INTEGER NOT NULL, collected_at TEXT NOT NULL, broker TEXT NOT NULL DEFAULT 'etrade', PRIMARY KEY (symbol, date))`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.mas_job_outcomes.create_table",
    plane: "d1",
    table: "mas_job_outcomes",
    statement: `CREATE TABLE IF NOT EXISTS mas_job_outcomes (id TEXT PRIMARY KEY, kind TEXT, trigger TEXT, status TEXT, scanned INTEGER, matched INTEGER, coded_error TEXT, report_url TEXT, pdf_key TEXT, xlsx_key TEXT, csv_key TEXT, delivery_json TEXT, origin TEXT, created_at TEXT)`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.mas_job_outcomes_meta.create_table",
    plane: "d1",
    table: "mas_job_outcomes_meta",
    statement: `CREATE TABLE IF NOT EXISTS mas_job_outcomes_meta (k TEXT PRIMARY KEY, v TEXT)`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.mas_outcome_tracking.create_table",
    plane: "d1",
    table: "mas_outcome_tracking",
    statement: `CREATE TABLE IF NOT EXISTS mas_outcome_tracking (
    id TEXT PRIMARY KEY,
    user_login TEXT NOT NULL,
    recommendation_ref TEXT NOT NULL,
    seq INTEGER NOT NULL,
    event_kind TEXT NOT NULL,
    event_json TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.mas_outcomes.create_table",
    plane: "d1",
    table: "mas_outcomes",
    statement: `CREATE TABLE IF NOT EXISTS mas_outcomes (
    id TEXT PRIMARY KEY,
    user_login TEXT NOT NULL,
    goal_id TEXT,
    scenario_id TEXT,
    recommendation_ref TEXT,
    screen_run_ref TEXT,
    kind TEXT NOT NULL,
    metrics_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    CONSTRAINT fk_mas_outcomes_goal_id FOREIGN KEY (goal_id) REFERENCES mas_goals(id) ON DELETE NO ACTION,
    CONSTRAINT fk_mas_outcomes_scenario_id FOREIGN KEY (scenario_id) REFERENCES mas_scenarios(id) ON DELETE NO ACTION
  )`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.mas_run_aliases.create_table",
    plane: "d1",
    table: "mas_run_aliases",
    statement: `CREATE TABLE IF NOT EXISTS mas_run_aliases (
    alias TEXT PRIMARY KEY,
    run_id TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.mas_runs.create_table",
    plane: "d1",
    table: "mas_runs",
    statement: `CREATE TABLE IF NOT EXISTS mas_runs (
    run_id TEXT PRIMARY KEY,
    family TEXT,
    job_kind TEXT,
    trigger TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.mas_scenarios.create_table",
    plane: "d1",
    table: "mas_scenarios",
    statement: `CREATE TABLE IF NOT EXISTS mas_scenarios (
    id TEXT PRIMARY KEY,
    user_login TEXT NOT NULL,
    goal_id TEXT NOT NULL,
    portfolio_ref_kind TEXT NOT NULL,
    portfolio_ref TEXT,
    shocks_json TEXT NOT NULL,
    constraints_json TEXT NOT NULL,
    status TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT fk_mas_scenarios_goal_id FOREIGN KEY (goal_id) REFERENCES mas_goals(id) ON DELETE NO ACTION
  )`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.mas_schema_migrations.create_table",
    plane: "d1",
    table: "mas_schema_migrations",
    statement: `CREATE TABLE IF NOT EXISTS mas_schema_migrations (
  store TEXT NOT NULL,
  version INTEGER NOT NULL,
  name TEXT NOT NULL,
  applied_at_ms INTEGER NOT NULL,
  PRIMARY KEY (store, version)
)`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.mas_screener_presets.create_table",
    plane: "d1",
    table: "mas_screener_presets",
    statement: `CREATE TABLE IF NOT EXISTS mas_screener_presets (
        id TEXT PRIMARY KEY,
        user_login TEXT NOT NULL,
        name TEXT NOT NULL,
        asset_class TEXT NOT NULL,
        criteria_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.mas_screening_activity.create_table",
    plane: "d1",
    table: "mas_screening_activity",
    statement: `CREATE TABLE IF NOT EXISTS mas_screening_activity (
    id TEXT PRIMARY KEY,
    user_login TEXT NOT NULL,
    kind TEXT NOT NULL,
    summary TEXT NOT NULL,
    detail_json TEXT,
    ref_id TEXT,
    actor TEXT,
    created_at TEXT NOT NULL
  )`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.mas_settings.create_table",
    plane: "d1",
    table: "mas_settings",
    statement: `CREATE TABLE IF NOT EXISTS mas_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL)`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.mas_strategy_bank_active.create_table",
    plane: "d1",
    table: "mas_strategy_bank_active",
    statement: `CREATE TABLE IF NOT EXISTS mas_strategy_bank_active (
    id TEXT PRIMARY KEY,
    user_login TEXT NOT NULL,
    version INTEGER NOT NULL,
    strategies_json TEXT NOT NULL,
    challenger_id TEXT,
    created_at TEXT NOT NULL
  )`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.mas_strategy_bank_proposals.create_table",
    plane: "d1",
    table: "mas_strategy_bank_proposals",
    statement: `CREATE TABLE IF NOT EXISTS mas_strategy_bank_proposals (
    id TEXT PRIMARY KEY,
    user_login TEXT NOT NULL,
    regime TEXT NOT NULL,
    proposal_json TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.mas_strategy_gates.create_table",
    plane: "d1",
    table: "mas_strategy_gates",
    statement: `CREATE TABLE IF NOT EXISTS mas_strategy_gates (
    strategy TEXT PRIMARY KEY,
    gated_off INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.mas_strategy_profiles.create_table",
    plane: "d1",
    table: "mas_strategy_profiles",
    statement: `CREATE TABLE IF NOT EXISTS mas_strategy_profiles (id TEXT PRIMARY KEY, user_login TEXT NOT NULL, name TEXT NOT NULL, version INTEGER NOT NULL, spec_json TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.mas_strategy_reviews.create_table",
    plane: "d1",
    table: "mas_strategy_reviews",
    statement: `CREATE TABLE IF NOT EXISTS mas_strategy_reviews (
    id TEXT PRIMARY KEY,
    symbol TEXT NOT NULL,
    candidate_id TEXT NOT NULL,
    label TEXT NOT NULL,
    rank INTEGER NOT NULL,
    rationale TEXT NOT NULL,
    quant_status TEXT NOT NULL DEFAULT 'unverified',
    decision TEXT NOT NULL DEFAULT 'pending',
    decided_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.mas_strategy_weight_caps.create_table",
    plane: "d1",
    table: "mas_strategy_weight_caps",
    statement: `CREATE TABLE IF NOT EXISTS mas_strategy_weight_caps (
    strategy TEXT PRIMARY KEY,
    cap REAL NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.mas_strategy_weight_versions.create_table",
    plane: "d1",
    table: "mas_strategy_weight_versions",
    statement: `CREATE TABLE IF NOT EXISTS mas_strategy_weight_versions (
    id TEXT PRIMARY KEY,
    version INTEGER NOT NULL,
    strategy TEXT NOT NULL,
    regime TEXT NOT NULL,
    before_weight REAL,
    after_weight REAL NOT NULL,
    signal REAL,
    evaluated INTEGER NOT NULL DEFAULT 0,
    win_rate_after_cost REAL,
    avg_r_after_cost REAL,
    actor TEXT NOT NULL,
    rationale TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.mas_strategy_weights_v2.create_table",
    plane: "d1",
    table: "mas_strategy_weights_v2",
    statement: `CREATE TABLE IF NOT EXISTS mas_strategy_weights_v2 (
    strategy TEXT NOT NULL,
    regime TEXT NOT NULL,
    weight REAL NOT NULL,
    version INTEGER NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (strategy, regime)
  )`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.paused_schedules.create_table",
    plane: "d1",
    table: "paused_schedules",
    statement: `CREATE TABLE IF NOT EXISTS paused_schedules (
      id TEXT PRIMARY KEY,
      callback TEXT NOT NULL,
      payload_json TEXT,
      sched_type TEXT NOT NULL,
      cron TEXT,
      interval_seconds INTEGER,
      time INTEGER,
      delay_seconds INTEGER,
      paused_at TEXT NOT NULL
    )`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.pending_schedule_approvals.create_table",
    plane: "d1",
    table: "pending_schedule_approvals",
    statement: `CREATE TABLE IF NOT EXISTS pending_schedule_approvals (
      id TEXT PRIMARY KEY,
      kind TEXT NOT NULL,
      requested_by TEXT NOT NULL,
      agent_id TEXT NOT NULL,
      requested_at TEXT NOT NULL,
      definition_json TEXT NOT NULL,
      approval_reasons_json TEXT NOT NULL,
      status TEXT NOT NULL,
      decided_by TEXT,
      decided_at TEXT
    )`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.research_evaluations.create_table",
    plane: "d1",
    table: "research_evaluations",
    statement: `CREATE TABLE IF NOT EXISTS research_evaluations (
      id TEXT PRIMARY KEY, run_id TEXT NOT NULL, evaluated_at TEXT NOT NULL,
      evaluation_json TEXT NOT NULL,
      CONSTRAINT fk_research_evaluations_run_id FOREIGN KEY (run_id) REFERENCES research_runs(run_id) ON DELETE NO ACTION
    )`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.research_runs.create_table",
    plane: "d1",
    table: "research_runs",
    statement: `CREATE TABLE IF NOT EXISTS research_runs (
      run_id TEXT PRIMARY KEY, trigger TEXT NOT NULL, user_login TEXT NOT NULL,
      created_at TEXT NOT NULL, rules_version TEXT NOT NULL, status TEXT NOT NULL,
      ideas_count INTEGER NOT NULL, report_json TEXT NOT NULL
    )`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.research_settings.create_table",
    plane: "d1",
    table: "research_settings",
    statement: `CREATE TABLE IF NOT EXISTS research_settings (
      key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL
    )`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.research_task_store.create_table",
    plane: "d1",
    table: "research_task_store",
    statement: `CREATE TABLE IF NOT EXISTS research_task_store (
      key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL
    )`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6892 — migration 0116 re-creates this store under a suffixed code; the plain code stays with migration 0114.
    code: "schema.d1.research_evaluations.create_table_m116",
    plane: "d1",
    table: "research_evaluations",
    statement: `CREATE TABLE IF NOT EXISTS research_evaluations (
      id TEXT PRIMARY KEY, run_id TEXT NOT NULL, evaluated_at TEXT NOT NULL,
      evaluation_json TEXT NOT NULL,
      CONSTRAINT fk_research_evaluations_run_id FOREIGN KEY (run_id) REFERENCES research_runs(run_id) ON DELETE NO ACTION
    )`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6892 — migration 0116 re-creates this store under a suffixed code; the plain code stays with migration 0114.
    code: "schema.d1.research_runs.create_table_m116",
    plane: "d1",
    table: "research_runs",
    statement: `CREATE TABLE IF NOT EXISTS research_runs (
      run_id TEXT PRIMARY KEY, trigger TEXT NOT NULL, user_login TEXT NOT NULL,
      created_at TEXT NOT NULL, rules_version TEXT NOT NULL, status TEXT NOT NULL,
      ideas_count INTEGER NOT NULL, report_json TEXT NOT NULL
    )`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6892 — migration 0116 re-creates this store under a suffixed code; the plain code stays with migration 0114.
    code: "schema.d1.research_settings.create_table_m116",
    plane: "d1",
    table: "research_settings",
    statement: `CREATE TABLE IF NOT EXISTS research_settings (
      key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL
    )`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6892 — migration 0116 re-creates this store under a suffixed code; the plain code stays with migration 0114.
    code: "schema.d1.research_task_store.create_table_m116",
    plane: "d1",
    table: "research_task_store",
    statement: `CREATE TABLE IF NOT EXISTS research_task_store (
      key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL
    )`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.screen_run_locks.create_table",
    plane: "d1",
    table: "screen_run_locks",
    statement: `CREATE TABLE IF NOT EXISTS screen_run_locks (
      user_login TEXT NOT NULL,
      universe TEXT NOT NULL,
      token TEXT NOT NULL,
      started_at INTEGER NOT NULL,
      PRIMARY KEY (user_login, universe)
    )`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.stock_copilot_activity.create_table",
    plane: "d1",
    table: "stock_copilot_activity",
    statement: `CREATE TABLE IF NOT EXISTS stock_copilot_activity (
        id TEXT PRIMARY KEY,
        user_login TEXT NOT NULL,
        cycle_at TEXT NOT NULL,
        outcome TEXT NOT NULL,
        entries_json TEXT NOT NULL,
        exits_json TEXT NOT NULL,
        detail TEXT,
        session TEXT
      )`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.stock_copilot_control.create_table",
    plane: "d1",
    table: "stock_copilot_control",
    statement: `CREATE TABLE IF NOT EXISTS stock_copilot_control (
        user_login TEXT PRIMARY KEY,
        paused INTEGER NOT NULL,
        updated_at TEXT NOT NULL,
        updated_by TEXT NOT NULL
      )`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.stock_copilot_learnings.create_table",
    plane: "d1",
    table: "stock_copilot_learnings",
    statement: `CREATE TABLE IF NOT EXISTS stock_copilot_learnings (
        id TEXT PRIMARY KEY,
        user_login TEXT NOT NULL,
        cycle_id TEXT,
        timestamp TEXT NOT NULL,
        category TEXT NOT NULL,
        insight TEXT NOT NULL,
        source_verdict TEXT,
        suggested_action TEXT
      )`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.stock_copilot_positions.create_table",
    plane: "d1",
    table: "stock_copilot_positions",
    statement: `CREATE TABLE IF NOT EXISTS stock_copilot_positions (
        id TEXT PRIMARY KEY,
        user_login TEXT NOT NULL,
        symbol TEXT NOT NULL,
        strategy TEXT NOT NULL,
        quantity REAL NOT NULL,
        entry_price REAL NOT NULL,
        stop_price REAL NOT NULL,
        target_price REAL NOT NULL,
        broker_order_ref TEXT NOT NULL,
        status TEXT NOT NULL,
        opened_at TEXT NOT NULL,
        closed_at TEXT,
        exit_broker_order_ref TEXT,
        exit_price REAL,
        exit_reason TEXT,
        entry_session TEXT,
        entry_order_type TEXT
      )`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.usage_events.create_table",
    plane: "d1",
    table: "usage_events",
    statement: `CREATE TABLE IF NOT EXISTS usage_events (
      id TEXT PRIMARY KEY,
      user_login TEXT NOT NULL,
      run_id TEXT NOT NULL,
      category TEXT NOT NULL,
      created_at TEXT NOT NULL,
      detail_json TEXT,
      tenant_id TEXT
    )`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.mas_messages.create_table",
    plane: "d1",
    table: "mas_messages",
    statement: `CREATE TABLE IF NOT EXISTS mas_messages (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        role TEXT NOT NULL,
        content TEXT NOT NULL,
        agent TEXT NOT NULL,
        created_at TEXT NOT NULL
      )`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.mas_memory.create_table",
    plane: "d1",
    table: "mas_memory",
    statement: `CREATE TABLE IF NOT EXISTS mas_memory (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.mas_referrals.create_table",
    plane: "d1",
    table: "mas_referrals",
    statement: `CREATE TABLE IF NOT EXISTS mas_referrals (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        title TEXT NOT NULL,
        url TEXT NOT NULL,
        category TEXT NOT NULL,
        reward_text TEXT NOT NULL,
        clicks INTEGER DEFAULT 0,
        signups INTEGER DEFAULT 0,
        created_at TEXT NOT NULL
      )`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.mas_ads.create_table",
    plane: "d1",
    table: "mas_ads",
    statement: `CREATE TABLE IF NOT EXISTS mas_ads (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        tagline TEXT NOT NULL,
        sponsor TEXT NOT NULL,
        badge TEXT NOT NULL,
        url TEXT NOT NULL,
        cta_text TEXT NOT NULL,
        accent_color TEXT NOT NULL,
        impressions INTEGER DEFAULT 0,
        clicks INTEGER DEFAULT 0,
        created_at TEXT NOT NULL
      )`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.mas_watchlists.create_table",
    plane: "d1",
    table: "mas_watchlists",
    statement: `CREATE TABLE IF NOT EXISTS mas_watchlists (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        user_login TEXT NOT NULL,
        symbols_json TEXT NOT NULL,
        items_json TEXT,
        source TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.mas_transactions.create_table",
    plane: "d1",
    table: "mas_transactions",
    statement: `CREATE TABLE IF NOT EXISTS mas_transactions (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        action TEXT NOT NULL,
        amount REAL NOT NULL,
        currency TEXT NOT NULL,
        customer TEXT NOT NULL,
        gateway TEXT NOT NULL,
        gateway_ref TEXT,
        status TEXT NOT NULL,
        checkout_url TEXT,
        proposer_did TEXT NOT NULL,
        authorizer_did TEXT,
        proof_signature TEXT,
        note TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        tenant_id TEXT,
        CONSTRAINT fk_mas_transactions_tenant_id FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE NO ACTION
      )`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.mas_promotions.create_table",
    plane: "d1",
    table: "mas_promotions",
    statement: `CREATE TABLE IF NOT EXISTS mas_promotions (
        id TEXT PRIMARY KEY,
        candidate_id TEXT NOT NULL,
        stage TEXT NOT NULL DEFAULT 'shadow',
        stage_started_at TEXT NOT NULL,
        baseline_json TEXT NOT NULL DEFAULT '{}',
        applied_json TEXT NOT NULL DEFAULT '{}',
        last_check_json TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.mas_categories.create_table",
    plane: "d1",
    table: "mas_categories",
    statement: `CREATE TABLE IF NOT EXISTS mas_categories (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        slug TEXT NOT NULL,
        description TEXT NOT NULL,
        icon TEXT NOT NULL,
        is_active INTEGER DEFAULT 1,
        sort_order INTEGER DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.mas_external_ads.create_table",
    plane: "d1",
    table: "mas_external_ads",
    statement: `CREATE TABLE IF NOT EXISTS mas_external_ads (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        network TEXT NOT NULL,
        placement TEXT NOT NULL,
        title TEXT NOT NULL,
        tagline TEXT NOT NULL,
        cta_text TEXT NOT NULL,
        target_url TEXT NOT NULL,
        banner_image_url TEXT,
        cpm_rate REAL DEFAULT 15.0,
        cpc_rate REAL DEFAULT 1.25,
        impressions INTEGER DEFAULT 0,
        clicks INTEGER DEFAULT 0,
        earnings REAL DEFAULT 0.0,
        is_active INTEGER DEFAULT 1,
        created_at TEXT NOT NULL
      )`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.webhook_replay_nonces.create_table",
    plane: "d1",
    table: "webhook_replay_nonces",
    statement: `CREATE TABLE IF NOT EXISTS webhook_replay_nonces (
        nonce TEXT PRIMARY KEY,
        source TEXT NOT NULL,
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL
      )`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.mas_options_chain_cache.create_table",
    plane: "d1",
    table: "mas_options_chain_cache",
    statement: `CREATE TABLE IF NOT EXISTS mas_options_chain_cache (
        id TEXT PRIMARY KEY,
        symbol TEXT NOT NULL,
        expirations_json TEXT NOT NULL,
        chains_json TEXT NOT NULL,
        fetched_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL,
        contract_count INTEGER NOT NULL DEFAULT 0
      )`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.mas_cancel_previews.create_table",
    plane: "d1",
    table: "mas_cancel_previews",
    statement: `CREATE TABLE IF NOT EXISTS mas_cancel_previews (token TEXT PRIMARY KEY, ids_json TEXT, created_at TEXT, expires_at TEXT, used_at TEXT)`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.mas_ladder_states.create_table",
    plane: "d1",
    table: "mas_ladder_states",
    statement: `CREATE TABLE IF NOT EXISTS mas_ladder_states (ladder_id TEXT PRIMARY KEY, symbol TEXT, entry_mode TEXT, spec_json TEXT, plan_json TEXT, placed_json TEXT, committed_notional REAL, stopped_by TEXT, created_at TEXT, updated_at TEXT)`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.mas_learnings.create_table",
    plane: "d1",
    table: "mas_learnings",
    statement: `CREATE TABLE IF NOT EXISTS mas_learnings (
    id TEXT PRIMARY KEY,
    domain TEXT NOT NULL,
    observation TEXT NOT NULL,
    evidence_refs TEXT NOT NULL DEFAULT '[]',
    confidence REAL NOT NULL DEFAULT 0.5,
    source TEXT NOT NULL DEFAULT 'reflection',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    superseded_by TEXT,
    CONSTRAINT fk_mas_learnings_superseded_by FOREIGN KEY (superseded_by) REFERENCES mas_learnings(id) ON DELETE NO ACTION
  )`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #6116 — moved from the DO catalogue.
    code: "schema.d1.mas_stage_claims.create_table",
    plane: "d1",
    table: "mas_stage_claims",
    statement: `CREATE TABLE IF NOT EXISTS mas_stage_claims (key TEXT PRIMARY KEY, claimed_at TEXT NOT NULL)`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #7298 / #6116 — D1 home for canonical mas_reports (88th table).
    code: "schema.d1.mas_reports.create_table",
    plane: "d1",
    table: "mas_reports",
    statement: `CREATE TABLE IF NOT EXISTS mas_reports (
    id TEXT PRIMARY KEY,
    run_id TEXT NOT NULL,
    title TEXT NOT NULL,
    source TEXT NOT NULL,
    summary TEXT NOT NULL,
    body TEXT NOT NULL,
    created_at TEXT NOT NULL,
    generation_id TEXT
  )`,
    kind: "schema",
    form: "literal",
  },
];

/** Per-migration-version code lists, in statement order. */
export const D1_MIGRATION_CODES: Record<number, readonly string[]> = {
  1: [
    "schema.d1.agent_governance.create_table",
    "schema.d1.agent_governance.create_index_agent_governance_tenant_scope_idx",
  ],
  2: [
    "schema.d1.agent_chains.create_table",
    "schema.d1.agent_chains.create_index_agent_chains_tenant_chain_idx",
    "schema.d1.agent_synthesized_schedules.create_table",
    "schema.d1.agent_synthesized_schedules.create_index_agent_synthesized_schedules_tenant_schedule_idx",
  ],
  3: [
    "schema.d1.agent_shard_jobs.create_table",
  ],
  4: [
    "schema.d1.agent_chain_audit.create_table",
    "schema.d1.agent_chain_audit.create_index_agent_chain_audit_tenant_chain_idx",
    "schema.d1.agent_chain_audit.create_index_agent_chain_audit_tenant_kind_idx",
    "schema.d1.agent_reports.create_table",
    "schema.d1.agent_reports.create_index_agent_reports_tenant_report_idx",
  ],
  5: [
    "schema.d1.agent_market_nodes.create_table",
    "schema.d1.agent_market_nodes.create_index_agent_market_nodes_tenant_type_idx",
    "schema.d1.agent_market_edges.create_table",
    "schema.d1.agent_market_edges.create_index_agent_market_edges_tenant_from_idx",
  ],
  6: [
    "schema.d1.agent_thesis_realizations.create_table",
    "schema.d1.agent_thesis_realizations.create_index_agent_thesis_realizations_tenant_evaluated_idx",
    "schema.d1.agent_thesis_realizations.create_index_agent_thesis_realizations_tenant_thesis_idx",
    "schema.d1.agent_calibration_decisions.create_table",
    "schema.d1.agent_calibration_decisions.create_index_agent_calibration_decisions_tenant_actor_prompt_idx",
  ],
  7: [
    "schema.d1.agent_commercial_accounts.create_table",
    "schema.d1.agent_tenant_settings.create_table",
    "schema.d1.agent_credit_claims.create_table",
    "schema.d1.agent_credit_claims.create_index_agent_credit_claims_user_family_created_idx",
    "schema.d1.agent_credit_redemptions.create_table",
  ],
  8: [
    "schema.d1.agent_subscriptions.create_table",
    "schema.d1.agent_subscriptions.create_unique_index_agent_subscriptions_payment_ref_idx",
    "schema.d1.agent_subscriptions.create_index_agent_subscriptions_user_created_idx",
    "schema.d1.agent_subscription_plans.create_table",
    "schema.d1.agent_commercial_accounts.alter_table_add_column_tier_source",
  ],
  9: [
    "schema.d1.agent_journal_accounts.create_table",
    "schema.d1.agent_journal_entries.create_table",
    "schema.d1.agent_journal_entries.create_index_agent_journal_entries_tenant_account_idx",
    "schema.d1.agent_journal_entries.create_index_agent_journal_entries_ref_idx",
  ],
  10: [
    "schema.d1.agent_paid_submissions.create_table",
  ],
  11: [
    "schema.d1.agent_price_catalogue.create_table",
  ],
  12: [
    "schema.d1.agent_native_ledger_rows.create_table",
    "schema.d1.agent_native_ledger_rows.create_unique_index_agent_native_ledger_rows_session_action_idx",
    "schema.d1.agent_native_ledger_rows.create_index_agent_native_ledger_rows_tenant_idx",
    "schema.d1.agent_native_ledger_rows.create_index_agent_native_ledger_rows_run_idx",
  ],
  13: [
    "schema.d1.agent_subscriptions.alter_table_add_column_stripe_session_id",
    "schema.d1.agent_subscriptions.alter_table_add_column_stripe_payment_intent_id",
  ],
  14: [
    "schema.d1.agent_billing_policy.create_table",
    "schema.d1.agent_subscriptions.alter_table_add_column_provider_subscription_id",
    "schema.d1.agent_subscriptions.alter_table_add_column_provider_status",
    "schema.d1.agent_subscriptions.create_unique_index_agent_subscriptions_provider_subscription_idx",
  ],
  15: [
    "schema.d1.agent_referral_rules.create_table",
    "seed.d1.agent_referral_rules.insert_default_rule",
    "schema.d1.agent_referral_earnings.create_table",
    "schema.d1.agent_referral_earnings.create_unique_index_agent_referral_earnings_referred_idx",
    "schema.d1.agent_referral_earnings.create_index_agent_referral_earnings_referrer_idx",
    "schema.d1.agent_notification_preferences.create_table",
    "schema.d1.agent_digest_sends.create_table",
  ],
  16: [
    "schema.d1.agent_audit_policy_actions.create_table",
    "schema.d1.agent_audit_policy_settings.create_table",
    "schema.d1.agent_audit_chain.create_table",
    "schema.d1.agent_audit_chain.create_index_agent_audit_chain_tenant_seq_idx",
    "schema.d1.agent_audit_chain.create_index_agent_audit_chain_tenant_created_idx",
  ],
  17: [
    "schema.d1.agent_trace_records.create_table",
    "schema.d1.agent_trace_records.create_index_agent_trace_records_correlation_idx",
    "schema.d1.agent_trace_records.create_index_agent_trace_records_agent_idx",
    "schema.d1.agent_proposals.create_table",
    "schema.d1.agent_proposals.create_index_agent_proposals_state_idx",
    "schema.d1.agent_proposal_transitions.create_table",
    "schema.d1.agent_proposal_transitions.create_index_agent_proposal_transitions_proposal_idx",
    "schema.d1.agent_fleet_registry.create_table",
    "schema.d1.agent_conformance_cells.create_table",
    "schema.d1.agent_work_item_events.create_table",
    "schema.d1.agent_work_item_events.create_index_agent_work_item_events_kind_idx",
  ],
  18: [
    "schema.d1.agent_refund_policy.create_table",
    "schema.d1.agent_refunds.create_table",
  ],
  19: [
    "schema.d1.agent_data_providers.create_table",
    "schema.d1.agent_data_providers.create_index_agent_data_providers_precedence_idx",
    "schema.d1.agent_data_provider_routes.create_table",
    "schema.d1.agent_data_captures.create_table",
    "schema.d1.agent_data_captures.create_index_agent_data_captures_run_idx",
    "schema.d1.agent_data_captures.create_index_agent_data_captures_provider_idx",
  ],
  20: [
    "schema.d1.agent_iv_history.create_table",
    "schema.d1.agent_iv_history.create_index_agent_iv_history_symbol_date_idx",
  ],
  21: [
    "schema.d1.agent_categories.create_table",
    "schema.d1.agent_referrals.create_table",
    "schema.d1.agent_ads.create_table",
    "schema.d1.agent_external_ads.create_table",
  ],
  22: [
    "schema.d1.quote_source_setting.create_table",
    "schema.d1.resource_sql_ops.create_table",
    "schema.d1.resource_daily_rollups.create_table",
    "schema.d1.resource_alert_state.create_table",
    "schema.d1.resource_comparison_reports.create_table",
  ],
  23: [
    "schema.d1.agent_mesh_trace_hops.create_table",
    "schema.d1.agent_mesh_trace_hops.create_index_agent_mesh_trace_hops_trace_idx",
  ],
  24: [
    "schema.d1.agent_mesh_eval_results.create_table",
    "schema.d1.agent_mesh_eval_results.create_index_agent_mesh_eval_results_task_idx",
  ],
  25: [
    "schema.d1.agent_mesh_proposals.create_table",
    "schema.d1.agent_mesh_proposals.create_index_agent_mesh_proposals_signal_idx",
    "schema.d1.agent_mesh_proposals.create_index_agent_mesh_proposals_state_idx",
  ],
  26: [
    "schema.d1.agent_tenant_settings.alter_table_add_column_auto_refresh_enabled",
    "schema.d1.agent_tenant_settings.alter_table_add_column_auto_refresh_interval_s",
  ],
  27: [
    "schema.d1.agent_price_catalogue.alter_table_add_column_approval_status",
    "schema.d1.agent_price_catalogue.alter_table_add_column_approved_by",
    "schema.d1.agent_price_catalogue.alter_table_add_column_approved_at_ms",
  ],
  28: [
    "schema.d1.agent_tenant_settings.alter_table_add_column_data_provider_id",
    "schema.d1.agent_tenant_settings.alter_table_add_column_broker_id",
  ],
  29: [
    "schema.d1.agent_payment_proof_redemptions.create_table",
  ],
  30: [
    "schema.d1.agent_billing_customers.create_table",
  ],
  31: [
    "schema.d1.agent_referral_attributions.create_table",
    "schema.d1.agent_referral_attributions.create_index_agent_referral_attributions_referrer_idx",
  ],
  32: [
    "schema.d1.agent_store_operators.create_table",
  ],
  33: [
    "schema.d1.agent_dead_letter_records.create_table",
    "schema.d1.dlq_depth_state.create_table",
  ],
  34: [
    "schema.d1.agent_breaker_state.create_table",
    "schema.d1.breaker_trip_alerts.create_table",
  ],
  35: [
    "schema.d1.agent_digest_subscriber_emails.create_table",
    "schema.d1.agent_digest_pass_days.create_table",
  ],
  36: [
    "schema.d1.agent_refund_policy.alter_table_add_column_approved_kinds",
    "schema.d1.agent_refund_policy.alter_table_add_column_approved_by",
    "schema.d1.agent_refund_policy.alter_table_add_column_approved_at_ms",
  ],
  37: [
    "schema.d1.agent_cfpay_channel_purchases.create_table",
    "schema.d1.agent_cfpay_channel_purchases.create_index_idx_cfpay_channel_user",
  ],
  38: [
    "schema.d1.agent_shard_jobs.alter_table_add_column_workflow_run_id",
  ],
  39: [
    "schema.d1.agent_tenant_channels.create_table",
  ],
  40: [
    "schema.d1.agent_commercial_accounts.alter_table_add_column_unlimited_free_granted_by",
    "schema.d1.agent_commercial_accounts.alter_table_add_column_unlimited_free_reason",
    "schema.d1.agent_commercial_accounts.alter_table_add_column_unlimited_free_expires_at_ms",
  ],
  41: [
    "schema.d1.agent_subscription_plans.alter_table_add_column_trial_days",
  ],
  42: [
    "schema.d1.agent_onboarding_state.create_table",
  ],
  43: [
    "schema.d1.agent_free_run_allowances.create_table",
    "schema.d1.agent_free_run_counts.create_table",
  ],
  44: [
    "seed.d1.agent_free_run_allowances.insert_default_allowances",
  ],
  45: [
    "schema.d1.agent_iv_history.alter_table_add_column_broker",
  ],
  46: [
    "schema.d1.job_pipeline_definitions.create_table",
    "schema.d1.job_pipeline_instances.create_table",
    "schema.d1.job_pipeline_artifacts.create_table",
    "schema.d1.job_pipeline_artifacts.create_index_idx_job_pipeline_artifacts_run",
  ],
  47: [
    "schema.d1.job_run_records.create_table",
    "schema.d1.job_run_records.create_index_job_run_records_job_idx",
  ],
  48: [
    "schema.d1.agent_top_up_drafts.create_table",
    "schema.d1.agent_top_up_drafts.create_index_idx_top_up_user",
  ],
  49: [
    "schema.d1.agent_subscription_plans.alter_table_add_column_approval_status",
    "schema.d1.agent_subscription_plans.alter_table_add_column_approved_by",
    "schema.d1.agent_subscription_plans.alter_table_add_column_approved_at_ms",
    "seed.d1.agent_subscription_plans.update_approve_proposed",
  ],
  50: [
    "schema.d1.agent_user_profiles.create_table",
    "schema.d1.agent_profile_idempotency_keys.create_table",
  ],
  51: [
    "schema.d1.job_enriched_datasets.create_table",
    "schema.d1.job_enriched_datasets.create_index_idx_job_enriched_datasets_job",
  ],
  52: [
    "schema.d1.job_analyzed_datasets.create_table",
    "schema.d1.job_analyzed_datasets.create_index_idx_job_analyzed_datasets_job",
  ],
  53: [
    "schema.d1.agent_product_bundles.create_table",
    "schema.d1.agent_bundle_purchases.create_table",
    "schema.d1.agent_bundle_entitlements.create_table",
    "schema.d1.agent_bundle_purchases.create_index_idx_bundle_purchases_user",
    "schema.d1.agent_bundle_entitlements.create_index_idx_bundle_entitlements_user",
    "schema.d1.agent_bundle_entitlements.create_index_idx_bundle_entitlements_purchase",
  ],
  54: [
    "schema.d1.agent_approved_free_quotas.create_table",
    "schema.d1.agent_approved_free_quota_counts.create_table",
    "schema.d1.agent_approved_free_quota_settings.create_table",
  ],
  55: [
    "seed.d1.agent_approved_free_quotas.insert_default_quotas",
    "seed.d1.agent_approved_free_quota_settings.insert_default_settings",
  ],
  56: [
    "schema.d1.job_generated_datasets.create_table",
    "schema.d1.job_generated_datasets.create_index_idx_job_generated_datasets_job",
  ],
  57: [
    "schema.d1.job_delivery_datasets.create_table",
    "schema.d1.job_delivery_datasets.create_index_idx_job_delivery_datasets_job",
  ],
  58: [
    "schema.d1.agent_products.create_table",
    "seed.d1.agent_products.insert_per_run_products",
    "seed.d1.agent_products.insert_subscription_products",
    "schema.d1.agent_subscription_plans.alter_table_add_column_product_id",
    "schema.d1.agent_subscription_plans.alter_table_add_column_segment",
    "schema.d1.agent_subscription_plans.alter_table_add_column_version",
    "schema.d1.agent_subscription_plans.alter_table_add_column_effective_from_ms",
    "schema.d1.agent_subscription_plans.alter_table_add_column_effective_to_ms",
    "schema.d1.agent_subscription_plans.alter_table_add_column_billing_period",
    "schema.d1.agent_subscription_plans.alter_table_add_column_features_json",
    "schema.d1.agent_subscription_plans.alter_table_add_column_stripe_price_id",
    "seed.d1.agent_subscription_plans.update_assign_product",
    "schema.d1.agent_subscription_plans.create_unique_index_agent_subscription_plans_product_segment_version_idx",
    "schema.d1.agent_price_catalogue.alter_table_rename_to_agent_price_catalogue_legacy",
    "schema.d1.agent_price_catalogue.create_table_m0058",
    "seed.d1.agent_price_catalogue.insert_from_legacy",
    "schema.d1.agent_price_catalogue_legacy.drop_table",
    "schema.d1.agent_price_catalogue.create_unique_index_agent_price_catalogue_product_segment_version_idx",
    "schema.d1.agent_commercial_accounts.alter_table_add_column_segment",
    "schema.d1.agent_journal_entries.alter_table_add_column_product_id",
    "schema.d1.agent_journal_entries.alter_table_add_column_version_id",
    "schema.d1.agent_journal_entries.alter_table_add_column_price_usd",
    "schema.d1.agent_native_ledger_rows.alter_table_add_column_product_id",
    "schema.d1.agent_native_ledger_rows.alter_table_add_column_version_id",
    "schema.d1.agent_native_ledger_rows.alter_table_add_column_price_usd",
    "schema.d1.agent_credit_claims.alter_table_add_column_product_id",
    "schema.d1.agent_credit_claims.alter_table_add_column_version_id",
    "schema.d1.agent_credit_claims.alter_table_add_column_price_usd",
    "schema.d1.agent_version_moves.create_table",
    "schema.d1.agent_version_moves.create_unique_index_agent_version_moves_bulk_user_idx",
    "schema.d1.agent_bulk_moves.create_table",
  ],
  59: [
    "schema.d1.agent_async_jobs.create_table",
    "schema.d1.agent_async_jobs.create_index_agent_async_jobs_tenant_idx",
    "schema.d1.agent_reports.alter_table_add_column_linked_job_run_id",
  ],
  60: [
    "schema.d1.agent_reports.alter_table_add_column_user_login",
    "schema.d1.agent_reports.alter_table_add_column_body_r2_key",
    "schema.d1.agent_reports.create_index_agent_reports_tenant_user_idx",
  ],
  61: [
    "schema.d1.job_pipeline_instances.alter_table_add_column_run_schedule_id",
  ],
  62: [
    "schema.d1.agent_offer_suppressions.create_table",
    "schema.d1.agent_products.alter_table_add_column_rank",
    "seed.d1.agent_products.update_free_rank",
  ],
  63: [
    "schema.d1.agent_runs_pack_versions.create_table",
    "schema.d1.agent_runs_pack_balances.create_table",
    "schema.d1.agent_runs_pack_drafts.create_table",
  ],
  64: [
    "schema.d1.agent_free_access_grants.create_table",
    "schema.d1.agent_free_access_grants.create_index_agent_free_access_grants_login_idx",
  ],
  65: [
    "schema.d1.job_pipeline_instances.alter_table_add_column_run_async_job_id",
  ],
  66: [
    "schema.d1.agent_referral_code_rules.create_table",
    "schema.d1.agent_referral_codes.create_table",
    "schema.d1.agent_referral_codes.create_index_agent_referral_codes_rule_idx",
    "schema.d1.agent_referral_codes.create_index_agent_referral_codes_issuer_idx",
    "schema.d1.agent_code_redemptions.create_table",
    "schema.d1.agent_code_redemptions.create_index_agent_code_redemptions_code_login_idx",
    "schema.d1.agent_code_redemptions.create_index_agent_code_redemptions_login_idx",
    "schema.d1.agent_code_redemption_counts.create_table",
    "schema.d1.agent_code_run_balances.create_table",
    "seed.d1.agent_referral_code_rules.insert_default_rules",
  ],
  67: [
    "schema.d1.job_pipeline_instances.alter_table_add_column_run_workflow_instance_id",
  ],
  68: [
    "schema.d1.agent_user_profiles.alter_table_add_column_email",
  ],
  69: [
    "schema.d1.agent_referral_rules.alter_table_add_column_expiry_period_ms",
  ],
  70: [
    "schema.d1.otel_config_overrides.create_table",
  ],
  71: [
    "schema.d1.job_pipeline_instances.alter_table_add_column_run_kind",
    "schema.d1.job_pipeline_instances.alter_table_add_column_run_origin_id",
  ],
  72: [
    "schema.d1.job_run_records.alter_table_add_column_kind",
    "schema.d1.job_run_records.alter_table_add_column_origin_run_id",
  ],
  76: [
    "schema.d1.job_run_records.alter_table_add_column_definition_version",
  ],
  77: [
    "schema.d1.agent_usage_events.create_table",
    "schema.d1.agent_usage_events.create_index_agent_usage_events_tenant_idx",
    "schema.d1.agent_usage_events.create_index_agent_usage_events_user_idx",
  ],
  78: [
    "schema.d1.agent_tenant_settings.alter_table_add_column_turn_step_timeout_ms",
  ],
  79: [
    "schema.d1.agent_tenant_settings.alter_table_add_column_slo_uptime_target_ratio",
    "schema.d1.agent_tenant_settings.alter_table_add_column_slo_p95_latency_max_ms",
  ],
  80: ["schema.d1.agent_screener_task_entries.create_table"],
  83: [
    "schema.d1.job_stage_events.create_table",
    "schema.d1.job_stage_events.create_index_job_stage_events_run_stage_idx",
  ],
  85: [
    "schema.d1.agent_nav_presets.create_table",
    "schema.d1.agent_nav_presets.create_index_agent_nav_presets_user_name_idx",
    "schema.d1.agent_nav_presets.create_index_agent_nav_presets_user_idx",
    "schema.d1.agent_nav_preset_state.create_table",
  ],
  87: [
    "schema.d1.agent_nav_tenant_allowances.create_table",
    "schema.d1.agent_nav_user_allowlists.create_table",
    "schema.d1.agent_nav_user_allowlists.create_index_agent_nav_user_allowlists_tenant_idx",
    "schema.d1.agent_nav_persona_defaults.create_table",
  ],
  // #5160 — rebuild agent_user_profiles to the (internal_user_id,
  // tenant_id) key + the lookup-index table.
  88: [
    "schema.d1.agent_user_profiles.alter_table_rename_to_agent_user_profiles_legacy",
    "schema.d1.agent_user_profiles.create_table_m0088",
    "seed.d1.agent_user_profiles.insert_from_legacy",
    "schema.d1.agent_user_profiles_legacy.drop_table",
    "schema.d1.agent_user_profiles.create_unique_index_agent_user_profiles_login_tenant_idx",
    "schema.d1.agent_identity_attribute_index.create_table",
  ],
  // #6102 — mas_events moves from the DO to D1 by replacement
  // (no backfill, no projection): the D1 table + the six DO indexes.
  89: [
    "schema.d1.mas_events.create_table",
    "schema.d1.mas_events.create_index_idx_mas_events_created",
    "schema.d1.mas_events.create_index_idx_mas_events_session_type",
    "schema.d1.mas_events.create_index_idx_mas_events_tenant_created",
    "schema.d1.mas_events.create_index_idx_mas_events_principal_created",
    "schema.d1.mas_events.create_index_idx_mas_events_type_created",
    "schema.d1.mas_events.create_index_idx_mas_events_correlation",
  ],
  // Issue #6503 — migration 0092 applies the unified_schedules
  // schema (table + 3 indexes) and the built-in-goals seed. The
  // five system-schedule seed entries are deliberately NOT in this
  // list: they are Recreate steps (run by the Data Lifecycle
  // Recreate flow, phase 3) and the onStart reconcile
  // (`reconcileSystemScheduleRecords`) is their automatic seeding
  // path. A migration-applied seed would plant the five rows on
  // the first store use, so a fresh store would never be empty and
  // the list route could never show "none of the six" before the
  // reconcile runs (#6503 step 7: D1 starts empty; the list reads
  // the store only). The entries stay in the catalogue, so the
  // Recreate selection and the seed-agreement pins still see them.
  92: [
    "schema.d1.unified_schedules.create_table",
    "schema.d1.unified_schedules.create_index_unified_schedules_kind_idx",
    "schema.d1.unified_schedules.create_index_unified_schedules_state_idx",
    "schema.d1.unified_schedules.create_index_unified_schedules_created_idx",
    "seed.d1.unified_schedules.insert_builtin_goals",
  ],
  // Issue #6101 — the run-record identity columns (Q7/Q8) + the
  // carrier-table drop (the table dies with the projector).
  93: [
    "schema.d1.job_run_records.alter_table_add_column_platform_id",
    "schema.d1.job_run_records.alter_table_add_column_user_id",
    "schema.d1.job_run_records.alter_table_add_column_session_id",
    "schema.d1.job_run_records.alter_table_add_column_correlation_id",
    "schema.d1.job_run_records.alter_table_add_column_trace_id",
    "schema.d1.agent_tenant_projection_carriers.drop_table",
  ],
  // Issue #6604 (P0, #6593) — the stock strategy catalog in D1:
  // strategies + strategy_versions + strategy_usage.
  94: [
    "schema.d1.strategies.create_table",
    "schema.d1.strategies.create_index_strategies_kind_status_idx",
    "schema.d1.strategy_versions.create_table",
    "schema.d1.strategy_usage.create_table",
    "schema.d1.strategy_usage.create_index_strategy_usage_run_ref_idx",
    "schema.d1.strategy_usage.create_index_strategy_usage_strategy_used_idx",
  ],
  // Issue #6768 (Epic #6765; renumbered 0094 -> 0095 on rebase) —
  // Worker-hosted MCP settings and async job/receipt records on D1.
  95: [
    "schema.d1.agent_mcp_settings.create_table",
    "schema.d1.agent_mcp_jobs.create_table",
    "schema.d1.agent_mcp_jobs.create_index_agent_mcp_jobs_owner_created_idx",
    "schema.d1.agent_mcp_jobs.create_index_agent_mcp_jobs_receipt_created_idx",
  ],
  // Issue #6837 (#6803 Sessions family) — the Sessions state
  // family on D1: iaaa_sessions, iaaa_identity_bindings,
  // iaaa_identity_aliases, iaaa_user_login_counts.
  96: [
    "schema.d1.iaaa_sessions.create_table",
    "schema.d1.iaaa_sessions.create_index_iaaa_sessions_internal_user_id_idx",
    "schema.d1.iaaa_identity_bindings.create_table",
    "schema.d1.iaaa_identity_bindings.create_index_iaaa_identity_bindings_internal_user_id_idx",
    "schema.d1.iaaa_identity_aliases.create_table",
    "schema.d1.iaaa_identity_aliases.create_index_iaaa_identity_aliases_internal_user_id_idx",
    "schema.d1.iaaa_user_login_counts.create_table",
  ],
  // Issue #6699 — workflow-residency delivery claims and the
  // per-user request quota ledger on D1: mas_delivery_claims,
  // user_request_quota_charges, user_request_quota_overrides.
  97: [
    "schema.d1.mas_delivery_claims.create_table",
    "schema.d1.user_request_quota_charges.create_table",
    "schema.d1.user_request_quota_overrides.create_table",
    "schema.d1.user_request_quota_overrides.create_index_user_request_quota_overrides_scope_idx",
  ],
  // Issue #6874 — account bindings + broker registry on D1
  // (2 tables): 2 statements.
  98: [
    "schema.d1.account_bindings.create_table",
    "schema.d1.account_binding_registries.create_table",
  ],
  // Issue #6926 — the options-discovery scan runs on D1:
  // mas_opportunity_scans (same columns as the DO table). The
  // table starts EMPTY: no backfill, no copy of the DO rows.
  99: [
    "schema.d1.mas_opportunity_scans.create_table",
    "schema.d1.mas_opportunity_scans.create_index_idx_mas_opportunity_scans_generated_at",
  ],
  // Issue #6926 — the options-discovery scheduled runs on D1:
  // mas_discovery_runs (same columns as the DO table). The
  // table starts EMPTY: no backfill, no copy of the DO rows.
  100: [
    "schema.d1.mas_discovery_runs.create_table",
    "schema.d1.mas_discovery_runs.create_index_idx_mas_discovery_runs_created_at",
  ],
  // Issue #7036 (#6803 Memberships family) — memberships +
  // genesis markers on D1 (2 tables + 2 indexes): 4 statements.
  101: [
    "schema.d1.iaaa_memberships.create_table",
    "schema.d1.iaaa_memberships.create_index_iaaa_memberships_internal_user_id_idx",
    "schema.d1.iaaa_memberships.create_index_iaaa_memberships_tenant_id_idx",
    "schema.d1.iaaa_genesis_markers.create_table",
  ],
  // Issue #6734 — hunt run record rule references + bar provenance.
  102: [
    "schema.d1.job_run_records.alter_table_add_column_rules_json",
    "schema.d1.job_run_records.alter_table_add_column_bars_as_of",
    "schema.d1.job_run_records.alter_table_add_column_bars_stale",
  ],
  // Issue #7080 (#6803 Audit family) — the canonical IAAA
  // audit events on D1 (1 table + 3 indexes): 4 statements.
  104: [
    "schema.d1.iaaa_audit_events.create_table",
    "schema.d1.iaaa_audit_events.create_index_iaaa_audit_events_tenant_id_idx",
    "schema.d1.iaaa_audit_events.create_index_iaaa_audit_events_actor_id_idx",
    "schema.d1.iaaa_audit_events.create_index_iaaa_audit_events_action_idx",
  ],
  // Issue #7126 (#6803 Credentials family) — service tokens,
  // API keys, broker tokens, agent access on D1 (4 tables +
  // 5 indexes): 9 statements.
  105: [
    "schema.d1.iaaa_service_tokens.create_table",
    "schema.d1.iaaa_service_tokens.create_index_iaaa_service_tokens_token_hash_idx",
    "schema.d1.iaaa_service_tokens.create_index_iaaa_service_tokens_tenant_id_idx",
    "schema.d1.iaaa_api_keys.create_table",
    "schema.d1.iaaa_api_keys.create_index_iaaa_api_keys_key_hash_idx",
    "schema.d1.iaaa_api_keys.create_index_iaaa_api_keys_internal_user_id_idx",
    "schema.d1.iaaa_broker_tokens.create_table",
    "schema.d1.iaaa_broker_tokens.create_index_iaaa_broker_tokens_internal_user_id_idx",
    "schema.d1.iaaa_agent_access.create_table",
  ],
  // Issue #7143 (#6803 Proposals family) — grant proposals,
  // access requests, bootstrap proposals, policy proposals,
  // permission denials on D1 (5 tables + 8 indexes):
  // 13 statements.
  106: [
    "schema.d1.iaaa_grant_proposals.create_table",
    "schema.d1.iaaa_grant_proposals.create_index_iaaa_grant_proposals_tenant_id_idx",
    "schema.d1.iaaa_grant_proposals.create_index_iaaa_grant_proposals_status_idx",
    "schema.d1.iaaa_access_requests.create_table",
    "schema.d1.iaaa_access_requests.create_index_iaaa_access_requests_tenant_id_idx",
    "schema.d1.iaaa_access_requests.create_index_iaaa_access_requests_status_idx",
    "schema.d1.iaaa_bootstrap_proposals.create_table",
    "schema.d1.iaaa_bootstrap_proposals.create_index_iaaa_bootstrap_proposals_status_idx",
    "schema.d1.iaaa_policy_proposals.create_table",
    "schema.d1.iaaa_policy_proposals.create_index_iaaa_policy_proposals_status_idx",
    "schema.d1.iaaa_permission_denials.create_table",
    "schema.d1.iaaa_permission_denials.create_index_iaaa_permission_denials_internal_user_id_idx",
    "schema.d1.iaaa_permission_denials.create_index_iaaa_permission_denials_tenant_id_idx",
  ],
  107: [
    "schema.d1.agent_synthesized_source.create_table",
    "schema.d1.agent_synthesized_source.create_index_agent_synthesized_source_tenant_id_idx",
    "schema.d1.agent_synthesized_source.create_index_agent_synthesized_source_tenant_status_idx",
  ],
  // Issue #7173 (#6803 Quotas family) — the consolidated
  // per-user quota counter on D1 (1 table): 1 statement.
  108: [
    "schema.d1.iaaa_user_quotas.create_table",
  ],
  109: [
    "schema.d1.platforms.create_table",
    "schema.d1.tenants.create_table",
    "schema.d1.users.create_table",
    "schema.d1.agent_chain_identities.create_table",
    "schema.d1.agent_report_identities.create_table",
    "schema.d1.product_versions.create_table",
    "schema.d1.agent_bundle_purchases.alter_table_rename_to_agent_bundle_purchases_legacy",
    "schema.d1.agent_bundle_purchases.create_table_m0109",
    "seed.d1.agent_bundle_purchases.insert_copy_from_legacy",
    "schema.d1.agent_bundle_purchases_legacy.drop_table",
    "schema.d1.agent_bundle_entitlements.alter_table_rename_to_agent_bundle_entitlements_legacy",
    "schema.d1.agent_bundle_entitlements.create_table_m0109",
    "seed.d1.agent_bundle_entitlements.insert_copy_from_legacy",
    "schema.d1.agent_bundle_entitlements_legacy.drop_table",
    "schema.d1.agent_referral_code_rules.alter_table_rename_to_agent_referral_code_rules_legacy",
    "schema.d1.agent_referral_code_rules.create_table_m0109",
    "seed.d1.agent_referral_code_rules.insert_copy_from_legacy",
    "schema.d1.agent_referral_code_rules_legacy.drop_table",
    "schema.d1.agent_referral_codes.alter_table_rename_to_agent_referral_codes_legacy",
    "schema.d1.agent_referral_codes.create_table_m0109",
    "seed.d1.agent_referral_codes.insert_copy_from_legacy",
    "schema.d1.agent_referral_codes_legacy.drop_table",
    "schema.d1.agent_code_redemptions.alter_table_rename_to_agent_code_redemptions_legacy",
    "schema.d1.agent_code_redemptions.create_table_m0109",
    "seed.d1.agent_code_redemptions.insert_copy_from_legacy",
    "schema.d1.agent_code_redemptions_legacy.drop_table",
    "schema.d1.agent_bulk_moves.alter_table_rename_to_agent_bulk_moves_legacy",
    "schema.d1.agent_bulk_moves.create_table_m0109",
    "seed.d1.agent_bulk_moves.insert_copy_from_legacy",
    "schema.d1.agent_bulk_moves_legacy.drop_table",
    "schema.d1.agent_version_moves.alter_table_rename_to_agent_version_moves_legacy",
    "schema.d1.agent_version_moves.create_table_m0109",
    "seed.d1.agent_version_moves.insert_copy_from_legacy",
    "schema.d1.agent_version_moves_legacy.drop_table",
    "schema.d1.agent_runs_pack_drafts.alter_table_rename_to_agent_runs_pack_drafts_legacy",
    "schema.d1.agent_runs_pack_drafts.create_table_m0109",
    "seed.d1.agent_runs_pack_drafts.insert_copy_from_legacy",
    "schema.d1.agent_runs_pack_drafts_legacy.drop_table",
    "schema.d1.agent_subscription_plans.alter_table_rename_to_agent_subscription_plans_legacy",
    "schema.d1.agent_subscription_plans.create_table_m0109",
    "seed.d1.agent_subscription_plans.insert_copy_from_legacy",
    "schema.d1.agent_subscription_plans_legacy.drop_table",
    "schema.d1.agent_subscriptions.alter_table_rename_to_agent_subscriptions_legacy",
    "schema.d1.agent_subscriptions.create_table_m0109",
    "seed.d1.agent_subscriptions.insert_copy_from_legacy",
    "schema.d1.agent_subscriptions_legacy.drop_table",
    "schema.d1.agent_refunds.alter_table_rename_to_agent_refunds_legacy",
    "schema.d1.agent_refunds.create_table_m0109",
    "seed.d1.agent_refunds.insert_copy_from_legacy",
    "schema.d1.agent_refunds_legacy.drop_table",
    "schema.d1.agent_journal_entries.alter_table_rename_to_agent_journal_entries_legacy",
    "schema.d1.agent_journal_entries.create_table_m0109",
    "seed.d1.agent_journal_entries.insert_copy_from_legacy",
    "schema.d1.agent_journal_entries_legacy.drop_table",
    "schema.d1.agent_credit_claims.alter_table_rename_to_agent_credit_claims_legacy",
    "schema.d1.agent_credit_claims.create_table_m0109",
    "seed.d1.agent_credit_claims.insert_copy_from_legacy",
    "schema.d1.agent_credit_claims_legacy.drop_table",
    "schema.d1.agent_native_ledger_rows.alter_table_rename_to_agent_native_ledger_rows_legacy",
    "schema.d1.agent_native_ledger_rows.create_table_m0109",
    "seed.d1.agent_native_ledger_rows.insert_copy_from_legacy",
    "schema.d1.agent_native_ledger_rows_legacy.drop_table",
    "schema.d1.job_run_records.alter_table_rename_to_job_run_records_legacy",
    "schema.d1.job_run_records.create_table_m0109",
    "seed.d1.job_run_records.insert_copy_from_legacy",
    "schema.d1.job_run_records_legacy.drop_table",
    "schema.d1.agent_async_jobs.alter_table_rename_to_agent_async_jobs_legacy",
    "schema.d1.agent_async_jobs.create_table_m0109",
    "seed.d1.agent_async_jobs.insert_copy_from_legacy",
    "schema.d1.agent_async_jobs_legacy.drop_table",
    "schema.d1.agent_proposal_transitions.alter_table_rename_to_agent_proposal_transitions_legacy",
    "schema.d1.agent_proposal_transitions.create_table_m0109",
    "seed.d1.agent_proposal_transitions.insert_copy_from_legacy",
    "schema.d1.agent_proposal_transitions_legacy.drop_table",
    "schema.d1.agent_data_provider_routes.alter_table_rename_to_agent_data_provider_routes_legacy",
    "schema.d1.agent_data_provider_routes.create_table_m0109",
    "seed.d1.agent_data_provider_routes.insert_copy_from_legacy",
    "schema.d1.agent_data_provider_routes_legacy.drop_table",
    "schema.d1.agent_data_captures.alter_table_rename_to_agent_data_captures_legacy",
    "schema.d1.agent_data_captures.create_table_m0109",
    "seed.d1.agent_data_captures.insert_copy_from_legacy",
    "schema.d1.agent_data_captures_legacy.drop_table",
    "schema.d1.agent_credit_redemptions.alter_table_rename_to_agent_credit_redemptions_legacy",
    "schema.d1.agent_credit_redemptions.create_table_m0109",
    "seed.d1.agent_credit_redemptions.insert_copy_from_legacy",
    "schema.d1.agent_credit_redemptions_legacy.drop_table",
    "schema.d1.agent_reports.alter_table_rename_to_agent_reports_legacy",
    "schema.d1.agent_reports.create_table_m0109",
    "seed.d1.agent_reports.insert_copy_from_legacy",
    "schema.d1.agent_reports_legacy.drop_table",
    "schema.d1.agent_referral_earnings.alter_table_rename_to_agent_referral_earnings_legacy",
    "schema.d1.agent_referral_earnings.create_table_m0109",
    "seed.d1.agent_referral_earnings.insert_copy_from_legacy",
    "schema.d1.agent_referral_earnings_legacy.drop_table",
    "schema.d1.agent_chains.alter_table_rename_to_agent_chains_legacy",
    "schema.d1.agent_chains.create_table_m0109",
    "seed.d1.agent_chains.insert_copy_from_legacy",
    "schema.d1.agent_chains_legacy.drop_table",
    "schema.d1.agent_chain_audit.alter_table_rename_to_agent_chain_audit_legacy",
    "schema.d1.agent_chain_audit.create_table_m0109",
    "seed.d1.agent_chain_audit.insert_copy_from_legacy",
    "schema.d1.agent_chain_audit_legacy.drop_table",
    "schema.d1.agent_thesis_realizations.alter_table_rename_to_agent_thesis_realizations_legacy",
    "schema.d1.agent_thesis_realizations.create_table_m0109",
    "seed.d1.agent_thesis_realizations.insert_copy_from_legacy",
    "schema.d1.agent_thesis_realizations_legacy.drop_table",
    "schema.d1.job_stage_events.alter_table_rename_to_job_stage_events_legacy",
    "schema.d1.job_stage_events.create_table_m0109",
    "seed.d1.job_stage_events.insert_copy_from_legacy",
    "schema.d1.job_stage_events_legacy.drop_table",
    "schema.d1.agent_subscriptions.create_index_agent_subscriptions_plan_id_fk_idx",
    "schema.d1.agent_refunds.create_index_agent_refunds_subscription_id_fk_idx",
    "schema.d1.agent_bundle_purchases.create_index_agent_bundle_purchases_bundle_id_fk_idx",
    "schema.d1.agent_bundle_entitlements.create_index_agent_bundle_entitlements_product_id_fk_idx",
    "schema.d1.agent_referral_codes.create_index_agent_referral_codes_product_id_fk_idx",
    "schema.d1.agent_code_redemptions.create_index_agent_code_redemptions_product_id_fk_idx",
    "schema.d1.agent_referral_code_rules.create_index_agent_referral_code_rules_product_id_fk_idx",
    "schema.d1.agent_version_moves.create_index_agent_version_moves_from_version_id_fk_idx",
    "schema.d1.agent_version_moves.create_index_agent_version_moves_to_version_id_fk_idx",
    "schema.d1.agent_version_moves.create_index_agent_version_moves_product_id_fk_idx",
    "schema.d1.agent_bulk_moves.create_index_agent_bulk_moves_product_id_fk_idx",
    "schema.d1.agent_runs_pack_drafts.create_index_agent_runs_pack_drafts_version_id_fk_idx",
    "schema.d1.agent_runs_pack_drafts.create_index_agent_runs_pack_drafts_product_id_fk_idx",
    "schema.d1.agent_journal_entries.create_index_agent_journal_entries_account_code_fk_idx",
    "schema.d1.agent_journal_entries.create_index_agent_journal_entries_product_id_fk_idx",
    "schema.d1.agent_credit_claims.create_index_agent_credit_claims_product_id_fk_idx",
    "schema.d1.agent_native_ledger_rows.create_index_agent_native_ledger_rows_product_id_fk_idx",
    "schema.d1.agent_async_jobs.create_index_agent_async_jobs_parent_job_id_fk_idx",
    "schema.d1.agent_data_provider_routes.create_index_agent_data_provider_routes_primary_provider_id_fk_idx",
    "schema.d1.agent_data_provider_routes.create_index_agent_data_provider_routes_gap_fill_provider_id_fk_idx",
    "schema.d1.agent_data_captures.create_index_agent_data_captures_provider_id_fk_idx",
    "schema.d1.job_run_records.create_index_job_run_records_platform_id_fk_idx",
    "schema.d1.job_run_records.create_index_job_run_records_tenant_id_user_id_fk_idx",
    "schema.d1.job_run_records.create_index_job_run_records_session_id_fk_idx",
    "schema.d1.agent_subscriptions.create_index_agent_subscriptions_tenant_id_user_id_fk_idx",
    "schema.d1.agent_refunds.create_index_agent_refunds_tenant_id_user_id_fk_idx",
    "schema.d1.agent_bundle_purchases.create_index_agent_bundle_purchases_tenant_id_user_id_fk_idx",
    "schema.d1.agent_bundle_entitlements.create_index_agent_bundle_entitlements_tenant_id_user_id_fk_idx",
    "schema.d1.agent_version_moves.create_index_agent_version_moves_tenant_id_user_id_fk_idx",
    "schema.d1.agent_data_captures.create_index_agent_data_captures_tenant_id_user_login_fk_idx",
    "schema.d1.agent_referral_codes.create_index_agent_referral_codes_tenant_id_issuer_login_fk_idx",
    "schema.d1.agent_referral_codes.create_index_agent_referral_codes_tenant_id_referrer_user_id_fk_idx",
    "schema.d1.agent_referral_earnings.create_index_agent_referral_earnings_tenant_id_referrer_user_id_fk_idx",
    "schema.d1.agent_referral_earnings.create_index_agent_referral_earnings_tenant_id_referred_user_id_fk_idx",
    "schema.d1.agent_thesis_realizations.create_index_agent_thesis_realizations_tenant_id_chain_id_fk_idx",
    "schema.d1.agent_thesis_realizations.create_index_agent_thesis_realizations_tenant_id_report_id_fk_idx",
    "schema.d1.job_stage_events.create_index_job_stage_events_job_id_fk_idx",
    "schema.d1.agent_journal_entries.create_index_agent_journal_entries_version_id_fk_idx",
    "schema.d1.agent_native_ledger_rows.create_index_agent_native_ledger_rows_version_id_fk_idx",
    "schema.d1.agent_credit_claims.create_index_agent_credit_claims_version_id_fk_idx",
    "schema.d1.agent_subscriptions.create_unique_index_agent_subscriptions_payment_ref_idx_m0109",
    "schema.d1.agent_subscriptions.create_index_agent_subscriptions_user_created_idx_m0109",
    "schema.d1.agent_subscriptions.create_unique_index_agent_subscriptions_provider_subscription_idx_m0109",
    "schema.d1.agent_bundle_purchases.create_index_idx_bundle_purchases_user_m0109",
    "schema.d1.agent_bundle_entitlements.create_index_idx_bundle_entitlements_user_m0109",
    "schema.d1.agent_bundle_entitlements.create_index_idx_bundle_entitlements_purchase_m0109",
    "schema.d1.agent_referral_codes.create_index_agent_referral_codes_rule_idx_m0109",
    "schema.d1.agent_referral_codes.create_index_agent_referral_codes_issuer_idx_m0109",
    "schema.d1.agent_code_redemptions.create_index_agent_code_redemptions_code_login_idx_m0109",
    "schema.d1.agent_code_redemptions.create_index_agent_code_redemptions_login_idx_m0109",
    "schema.d1.agent_version_moves.create_unique_index_agent_version_moves_bulk_user_idx_m0109",
    "schema.d1.agent_subscription_plans.create_unique_index_agent_subscription_plans_product_segment_version_idx_m0109",
    "schema.d1.agent_journal_entries.create_index_agent_journal_entries_tenant_account_idx_m0109",
    "schema.d1.agent_journal_entries.create_index_agent_journal_entries_ref_idx_m0109",
    "schema.d1.agent_credit_claims.create_index_agent_credit_claims_user_family_created_idx_m0109",
    "schema.d1.agent_native_ledger_rows.create_unique_index_agent_native_ledger_rows_session_action_idx_m0109",
    "schema.d1.agent_native_ledger_rows.create_index_agent_native_ledger_rows_tenant_idx_m0109",
    "schema.d1.agent_native_ledger_rows.create_index_agent_native_ledger_rows_run_idx_m0109",
    "schema.d1.job_run_records.create_index_job_run_records_job_idx_m0109",
    "schema.d1.job_run_records.create_index_job_run_records_recent_idx_m0109",
    "schema.d1.job_run_records.create_unique_index_job_run_records_identity_idx_m0109",
    "schema.d1.job_run_records.create_index_job_run_records_binding_idx_m0109",
    "schema.d1.agent_async_jobs.create_index_agent_async_jobs_tenant_idx_m0109",
    "schema.d1.agent_proposal_transitions.create_index_agent_proposal_transitions_proposal_idx_m0109",
    "schema.d1.agent_data_captures.create_index_agent_data_captures_run_idx_m0109",
    "schema.d1.agent_data_captures.create_index_agent_data_captures_provider_idx_m0109",
    "schema.d1.agent_reports.create_index_agent_reports_tenant_report_idx_m0109",
    "schema.d1.agent_reports.create_index_agent_reports_tenant_user_idx_m0109",
    "schema.d1.agent_referral_earnings.create_unique_index_agent_referral_earnings_referred_idx_m0109",
    "schema.d1.agent_referral_earnings.create_index_agent_referral_earnings_referrer_idx_m0109",
    "schema.d1.agent_chains.create_index_agent_chains_tenant_chain_idx_m0109",
    "schema.d1.agent_chain_audit.create_index_agent_chain_audit_tenant_chain_idx_m0109",
    "schema.d1.agent_chain_audit.create_index_agent_chain_audit_tenant_kind_idx_m0109",
    "schema.d1.agent_thesis_realizations.create_index_agent_thesis_realizations_tenant_evaluated_idx_m0109",
    "schema.d1.agent_thesis_realizations.create_index_agent_thesis_realizations_tenant_thesis_idx_m0109",
    "schema.d1.job_stage_events.create_unique_index_job_stage_events_run_stage_idx",
  ],
  82: [
    "schema.d1.agent_referral_rules.alter_table_add_column_extension_days",
    "schema.d1.agent_referral_rules.alter_table_add_column_referred_trial_days",
    "schema.d1.agent_referral_rules.alter_table_add_column_max_extensions_per_day",
    "schema.d1.agent_referral_rules.alter_table_add_column_max_extensions_per_month",
    "schema.d1.agent_referral_rules.alter_table_add_column_referral_trial_plan_id",
    "schema.d1.agent_referral_rules.alter_table_add_column_share_message_template",
    "schema.d1.agent_referral_trial_extensions.create_table",
    "schema.d1.agent_referral_trial_extensions.create_index_agent_referral_trial_extensions_referrer_idx",
    "schema.d1.agent_referral_trial_extensions.create_index_agent_referral_trial_extensions_referred_idx",
  ],
  75: [
    "schema.d1.job_pipeline_instances.alter_table_add_column_run_definition_version",
  ],
  74: [
    "schema.d1.job_pipeline_definition_versions.create_table",
    "seed.d1.job_pipeline_definition_versions.backfill_from_definitions",
  ],
  73: [
    "schema.d1.job_run_records.create_index_job_run_records_recent_idx",
  ],
  81: [
    "schema.d1.job_run_records.alter_table_add_column_tenant_id",
    "schema.d1.job_run_records.alter_table_add_column_projected_at_ms",
    "schema.d1.job_run_records.create_unique_index_job_run_records_identity_idx",
  ],
  // Issue #5102 (F5 of #5094) — the binding tuple on every run
  // record: four nullable columns + the binding-read index.
  84: [
    "schema.d1.job_run_records.alter_table_add_column_account_type",
    "schema.d1.job_run_records.alter_table_add_column_account_id",
    "schema.d1.job_run_records.alter_table_add_column_binding_scope",
    "schema.d1.job_run_records.alter_table_add_column_binding_source",
    "schema.d1.job_run_records.create_index_job_run_records_binding_idx",
  ],
  86: [
    "schema.d1.job_run_records.alter_table_add_column_coded_error",
    "schema.d1.job_run_records.alter_table_add_column_origin",
    "schema.d1.job_run_records.alter_table_add_column_scanned",
    "schema.d1.job_run_records.alter_table_add_column_matched",
    "schema.d1.job_run_records.alter_table_add_column_delivery_states_json",
    "schema.d1.job_run_records.alter_table_add_column_pdf_key",
    "schema.d1.job_run_records.alter_table_add_column_xlsx_key",
    "schema.d1.job_run_records.alter_table_add_column_csv_key",
    "schema.d1.job_run_records.alter_table_add_column_report_url",
  ],
  // Issue #6557 â€” the instance's provenance carrier (one ALTER, its own
  // migration because the job-pipeline store applies only this one).
  90: [
    "schema.d1.job_pipeline_instances.alter_table_add_column_run_provenance_json",
  ],
  // Issue #6557 â€” the four #3655 provenance columns on the run record (the
  // run-record store applies this one; same split as 0075/0076).
  91: [
    "schema.d1.job_run_records.alter_table_add_column_broker_id",
    "schema.d1.job_run_records.alter_table_add_column_data_provider_id",
    "schema.d1.job_run_records.alter_table_add_column_mode",
    "schema.d1.job_run_records.alter_table_add_column_mode_source",
  ],
  // Issue #6799 — the feed-job config table + the index-refresh goal
  // retirements (3 statements; renumbered 0099 -> 0103 at re-push: main
  // already owns 0099-0102).
  103: [
    "schema.d1.agent_feed_job_config.create_table",
    "seed.d1.unified_schedules.update_retire_index_refresh_wikipedia",
    "seed.d1.unified_schedules.update_retire_index_refresh_holdings",
  ],
  // Issue #7146 (Gap 4b) — the report-confirmation holds on D1
  // (1 table + 2 indexes): 3 statements.
  110: [
    "schema.d1.mas_report_confirmations.create_table",
    "schema.d1.mas_report_confirmations.create_index_mas_report_confirmations_created_at_idx",
    "schema.d1.mas_report_confirmations.create_index_mas_report_confirmations_report_id_idx",
  ],
  // #7221 trade drafts (1 table + 2 indexes).
  111: [
    "schema.d1.mas_trades.create_table",
    "schema.d1.mas_trades.create_index_mas_trades_created_at_idx",
    "schema.d1.mas_trades.create_index_mas_trades_status_idx",
  ],
  // #7223 autopilot state and policy-verdict ledger (2 tables + 1 index).
  112: [
    "schema.d1.mas_autopilot.create_table",
    "schema.d1.mas_policy_verdicts.create_table",
    "schema.d1.mas_policy_verdicts.create_index_idx_mas_policy_verdicts_created",
  ],  // #7195 DO-exit slice (2 tables + 1 index); renumbered from 0110.
  113: [
    "schema.d1.iaaa_claims.create_table",
    "schema.d1.iaaa_claims.create_index_iaaa_claims_expires_at_ms_idx",
    "schema.d1.iaaa_user_email_destinations.create_table",
  ],

  // Issue #6116 — remaining DO/ORM/remainder homes move to D1 with no data copy.
  114: [
    "schema.d1.kv_store.create_table",
    "schema.d1.mas_adaptation_audit.create_table",
    "schema.d1.mas_agent_workspace_files.create_table",
    "schema.d1.mas_async_jobs.create_table",
    "schema.d1.mas_challenger_approvals.create_table",
    "schema.d1.mas_challenger_promotions.create_table",
    "schema.d1.mas_challengers.create_table",
    "schema.d1.mas_comparison_arm_outcomes.create_table",
    "schema.d1.mas_data_captures.create_table",
    "schema.d1.mas_data_provider_routes.create_table",
    "schema.d1.mas_data_providers.create_table",
    "schema.d1.mas_discovery_alerts.create_table",
    "schema.d1.mas_discovery_setup_runs.create_table",
    "schema.d1.mas_do_schema_marker.create_table",
    "schema.d1.mas_enrichment_runs.create_table",
    "schema.d1.mas_feed_snapshots.create_table",
    "schema.d1.mas_goals.create_table",
    "schema.d1.mas_index_lists.create_table",
    "schema.d1.mas_iv_history.create_table",
    "schema.d1.mas_job_outcomes.create_table",
    "schema.d1.mas_job_outcomes_meta.create_table",
    "schema.d1.mas_outcome_tracking.create_table",
    "schema.d1.mas_outcomes.create_table",
    "schema.d1.mas_run_aliases.create_table",
    "schema.d1.mas_runs.create_table",
    "schema.d1.mas_scenarios.create_table",
    "schema.d1.mas_schema_migrations.create_table",
    "schema.d1.mas_screener_presets.create_table",
    "schema.d1.mas_screening_activity.create_table",
    "schema.d1.mas_settings.create_table",
    "schema.d1.mas_strategy_bank_active.create_table",
    "schema.d1.mas_strategy_bank_proposals.create_table",
    "schema.d1.mas_strategy_gates.create_table",
    "schema.d1.mas_strategy_profiles.create_table",
    "schema.d1.mas_strategy_reviews.create_table",
    "schema.d1.mas_strategy_weight_caps.create_table",
    "schema.d1.mas_strategy_weight_versions.create_table",
    "schema.d1.mas_strategy_weights_v2.create_table",
    "schema.d1.paused_schedules.create_table",
    "schema.d1.pending_schedule_approvals.create_table",
    "schema.d1.research_evaluations.create_table",
    "schema.d1.research_runs.create_table",
    "schema.d1.research_settings.create_table",
    "schema.d1.research_task_store.create_table",
    "schema.d1.screen_run_locks.create_table",
    "schema.d1.stock_copilot_activity.create_table",
    "schema.d1.stock_copilot_control.create_table",
    "schema.d1.stock_copilot_learnings.create_table",
    "schema.d1.stock_copilot_positions.create_table",
    "schema.d1.usage_events.create_table",
    "schema.d1.mas_messages.create_table",
    "schema.d1.mas_memory.create_table",
    "schema.d1.mas_referrals.create_table",
    "schema.d1.mas_ads.create_table",
    "schema.d1.mas_watchlists.create_table",
    "schema.d1.mas_transactions.create_table",
    "schema.d1.mas_promotions.create_table",
    "schema.d1.mas_categories.create_table",
    "schema.d1.mas_external_ads.create_table",
    "schema.d1.webhook_replay_nonces.create_table",
    "schema.d1.mas_options_chain_cache.create_table",
    "schema.d1.mas_cancel_previews.create_table",
    "schema.d1.mas_ladder_states.create_table",
    "schema.d1.mas_learnings.create_table",
    "schema.d1.mas_stage_claims.create_table",
  ],
  // Issue #7298: final S2 DO→D1 home for canonical mas_reports (base table DDL;
  // additive columns + indexes run on D1 via the catalogue).
  115: ["schema.d1.mas_reports.create_table"],

  // #6892 research stores on D1 (re-create under suffixed codes; the plain codes stay with 0114).
  116: [
    "schema.d1.research_evaluations.create_table_m116",
    "schema.d1.research_runs.create_table_m116",
    "schema.d1.research_settings.create_table_m116",
    "schema.d1.research_task_store.create_table_m116",
  ],
};

/** Migration versions in the D1 section (1–73; 0070 added by #5086, 0071–0072 added by #4767 — renumbered from 0070–0071 at ship time, main already owned 0070; 0073 added by #4204). */
export const D1_MIGRATION_VERSIONS: readonly number[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71, 72, 73, 74, 75, 76, 77, 78, 79, 80, 81, 82, 83, 84, 85, 86, 87, 88, 89, 90, 91, 92, 93, 94, 95, 96, 97, 98, 99, 100, 101, 102, 103, 104, 105, 106, 107, 108, 109, 110, 111, 112, 113, 114, 115, 116];

export interface D1MigrationSqlShape {
  /** Text before the first statement: "\n" or "". */
  prefix: string;
  /** Text between statements, including the ";": ";\n" or ";\n    ". */
  separator: string;
  /** Text after the last statement: ";\n", ";", or "" (no trailing ";"). */
  suffix: string;
}

/** The assembly shape most migrations use: "\n" + statements joined by ";\n" + ";\n". */
export const DEFAULT_D1_MIGRATION_SQL_SHAPE: D1MigrationSqlShape = {
  prefix: "\n",
  separator: ";\n",
  suffix: ";\n",
};

/** Only the migrations whose shape differs from the default. */
export const D1_MIGRATION_SQL_SHAPES: Readonly<Partial<Record<number, D1MigrationSqlShape>>> = {
  3: {
    prefix: "",
    separator: ";\n",
    suffix: ";",
  },
  38: {
    prefix: "",
    separator: ";\n",
    suffix: ";",
  },
  41: {
    prefix: "",
    separator: ";\n",
    suffix: ";",
  },
  42: {
    prefix: "",
    separator: ";\n",
    suffix: ";",
  },
  43: {
    prefix: "",
    separator: ";\n",
    suffix: ";",
  },
  44: {
    prefix: "",
    separator: ";\n",
    suffix: ";",
  },
  45: {
    prefix: "",
    separator: ";\n",
    suffix: "",
  },
  46: {
    prefix: "",
    separator: ";\n    ",
    suffix: "",
  },
  47: {
    prefix: "",
    separator: ";\n    ",
    suffix: "",
  },
  49: {
    prefix: "",
    separator: ";\n",
    suffix: ";",
  },
  50: {
    prefix: "",
    separator: ";\n",
    suffix: ";",
  },
  51: {
    prefix: "",
    separator: ";\n    ",
    suffix: "",
  },
  52: {
    prefix: "",
    separator: ";\n    ",
    suffix: "",
  },
  53: {
    prefix: "",
    separator: ";\n",
    suffix: ";",
  },
  54: {
    prefix: "",
    separator: ";\n",
    suffix: ";",
  },
  55: {
    prefix: "",
    separator: ";\n",
    suffix: ";",
  },
  56: {
    prefix: "",
    separator: ";\n    ",
    suffix: "",
  },
  57: {
    prefix: "",
    separator: ";\n    ",
    suffix: "",
  },
  61: {
    prefix: "",
    separator: ";\n",
    suffix: ";",
  },
  65: {
    prefix: "",
    separator: ";\n",
    suffix: ";",
  },
};

/** Build a fresh catalogue holding the D1 section (registration validates every entry). */
export function buildD1Catalogue(): SchemaCatalogue {
  const catalogue = createCatalogue();
  for (const entry of D1_CATALOGUE_ENTRIES) {
    catalogue.register(entry);
  }
  return catalogue;
}

/** The D1 section as a registered catalogue (built once at import). */
export const D1_CATALOGUE: SchemaCatalogue = buildD1Catalogue();

/**
 * The table statement for one D1 table, byte-identical to the base.
 * Added in P3 for the D1 adapters that delegate to existing entries
 * (d1QuoteSourceAdapter, d1ResourceUsageAdapter,
 * d1ResourceRollupAdapter) — the entries themselves are P1's, this
 * accessor only reads them.
 */
/**
 * One catalogue statement by its code (issue #6202 — an adapter that owns a
 * table names both its CREATE and its index through the catalogue, never a
 * literal of its own).
 */
export function d1StatementSql(code: string): string {
  return D1_CATALOGUE.get(code).statement;
}

export function d1TableSql(table: string): string {
  return D1_CATALOGUE.get(`schema.d1.${table}.create_table`).statement;
}

function stripForeignKeyConstraints(sql: string): string {
  return sql
    .replace(
      /,\s*(?:CONSTRAINT\s+\w+\s+)?FOREIGN\s+KEY\s*\([^)]+\)\s*REFERENCES\s+[\w"`]+(?:\s*\([^)]+\))?(?:\s+ON\s+(?:DELETE|UPDATE)\s+(?:CASCADE|RESTRICT|NO\s+ACTION|SET\s+NULL|SET\s+DEFAULT))*/gi,
      "",
    )
    .replace(
      /\s+REFERENCES\s+[\w"`]+(?:\s*\([^)]+\))?(?:\s+ON\s+(?:DELETE|UPDATE)\s+(?:CASCADE|RESTRICT|NO\s+ACTION|SET\s+NULL|SET\s+DEFAULT))*/gi,
      "",
    );
}

/**
 * Look up the latest `.create_table` entry for a table across `D1_CATALOGUE_ENTRIES`,
 * stripping cross-table FK constraints for single-table DO/ORM SQLite callers.
 */
export function findLatestD1CreateTableEntry(
  table: string,
): (typeof D1_CATALOGUE_ENTRIES)[number] | undefined {
  for (let i = D1_CATALOGUE_ENTRIES.length - 1; i >= 0; i--) {
    const candidate = D1_CATALOGUE_ENTRIES[i];
    if (candidate.table === table && candidate.code.endsWith(".create_table")) {
      return {
        ...candidate,
        statement: stripForeignKeyConstraints(candidate.statement),
      };
    }
  }
  return undefined;
}

/**
 * Assemble one migration's sql from its catalogue codes,
 * byte-identical to the base runner's inline string (the shape
 * table carries the per-migration whitespace deviations).
 */
export function d1MigrationSql(version: number): string {
  const codes = D1_MIGRATION_CODES[version];
  if (!codes) {
    throw new Error(`no D1 catalogue section for migration version ${version}`);
  }
  const shape = D1_MIGRATION_SQL_SHAPES[version] ?? DEFAULT_D1_MIGRATION_SQL_SHAPE;
  const statements = codes.map((code) => D1_CATALOGUE.get(code).statement);
  return shape.prefix + statements.join(shape.separator) + shape.suffix;
}

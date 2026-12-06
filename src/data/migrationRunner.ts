/**
 * Issue #1548 ([AGENTIC] Slice 0) — portable versioned migration
 * runner (R3).
 *
 * Rules this runner enforces:
 *  - A table's DDL lives in exactly one migration file. The runner
 *    never invents DDL; it only executes listed migrations in
 *    version order.
 *  - The `_migrations` bookkeeping table is owned by the runner
 *    itself, not by any migration file.
 *  - Application is idempotent and re-runnable: a migration whose
 *    version is already recorded is skipped, and a migration's
 *    statements are all `IF NOT EXISTS` / `OR IGNORE` shaped, so a
 *    partial apply (crash between statements) converges on retry.
 *    EXCEPTION (#7245): migration 0109's re-create statements are NOT
 *    idempotent (bare RENAME / CREATE TABLE / plain INSERT SELECT /
 *    DROP TABLE), so a partial 0109 apply does NOT converge on retry —
 *    the retry fails at the first statement whose precondition no
 *    longer holds. 0109 is reconciled, not retried: before attempting
 *    it, `applyMigrations` runs `reconcileReferentialSpine` (which
 *    completes 0109 from whatever partial state exists) and records
 *    the marker when the spine is complete. See
 *    `src/data/migrationReconciler.ts`.
 *  - The `_migrations` row is written LAST for each migration, so
 *    the row is the commit marker: no row means "not applied",
 *    regardless of how many statements already landed.
 *  - Concurrent ensures can both observe a version as unrecorded
 *    before either writes that marker. The marker's PRIMARY KEY is
 *    the race arbiter: the caller whose insert loses re-reads the
 *    row, and only a row matching the migration's version and name
 *    reads as already applied by the winner; every other outcome
 *    (no row, or a row under a different name) still fails.
 *  - Atomicity (#7245): each migration's statements (+ the marker
 *    insert) run as ONE D1 batch when the db exposes the raw client's
 *    prepare/batch (the store's atomic primitive — D1 `batch()` — as
 *    this header always required for a multi-statement need, never
 *    `db.transaction()`, which drizzle-orm/d1 implements as sequential
 *    BEGIN/COMMIT statements and is not Postgres-equivalent atomicity
 *    on D1's request-per-statement API). A batch failure rolls back
 *    the whole chunk, so a migration can never again be left
 *    half-applied inside a chunk. Batches are chunked (50 statements)
 *    to stay within D1's batch limits; a failure between chunks leaves
 *    a chunk-boundary partial state, which the 0109 reconciler
 *    converges (other migrations keep the pre-existing retry
 *    behavior). A db without a batch-capable raw client (e.g. the
 *    node:sqlite test doubles) falls back to the statement loop,
 *    unchanged.
 *  - Migration SQL constraint: statements are split on `;`, so a
 *    migration file must not contain a semicolon inside a string
 *    literal. All slice-0 DDL satisfies this.
 *  - Delegation (#4282 P1): a migration's statement text lives in
 *    exactly one place — its catalogue entries in
 *    `src/data/schemaComponent/d1Catalogue.ts` — and each const below
 *    assembles its `sql` from those entries via `d1MigrationSql`.
 *    The runner still executes (version order, idempotent,
 *    marker-last) and still owns the `_migrations` table; only the
 *    text moved. P6e decision (recorded here): the inline seed copies
 *    do NOT remain — every seed line's text lives only in its
 *    catalogue entry, so P6e has nothing left to remove.
 */
import { sql, type SQL } from "drizzle-orm";
import { resetD1ForeignKeysGate, resolveD1ForeignKeysKey } from "./d1ForeignKeys";
import {
  isReferentialSpineComplete,
  REFERENTIAL_SPINE_MIGRATION_VERSION,
  reconcileReferentialSpine,
} from "./migrationReconciler";
import { d1MigrationSql } from "./schemaComponent/d1Catalogue";

export interface DataMigration {
  version: number;
  name: string;
  sql: string;
}

/** Minimal structural surface the runner needs from a Drizzle DB. */
export interface MigrationDb {
  all<T>(query: SQL): Promise<T[]>;
  run(query: SQL): Promise<unknown>;
}

/**
 * Migration 0001 — agent_governance (halt rows only). Portable
 * subset (R2): `?` params only where params exist (DDL has none),
 * epoch-ms integers, no dialect date functions, no RETURNING.
 * The tenant/scope index serves the latest-row read; the
 * `set_at_ms DESC` ordering matches the read's ORDER BY.
 */
export const MIGRATION_0001_AGENT_GOVERNANCE: DataMigration = {
  version: 1,
  name: "0001_agent_governance",
  sql: d1MigrationSql(1),
};

/**
 * Migration 0002 — agent_chains + agent_synthesized_schedules
 * (slice 1, issue #1651). Portable subset (R2): epoch-ms
 * integers, no dialect date functions, no RETURNING. The `id`
 * column is the deterministic replay key
 * `<tenant_id>:<chain_or_schedule_id>:<version>`, so replaying
 * the same version conflicts on the primary key and is a no-op
 * under the adapters' onConflictDoNothing writes. The
 * tenant/chain/version indexes serve the latest-row reads.
 */
export const MIGRATION_0002_AGENT_CHAINS_SCHEDULES: DataMigration = {
  version: 2,
  name: "0002_agent_chains_schedules",
  sql: d1MigrationSql(2),
};

/**
 * Issue #1676: agent_shard_jobs. Grain: one row per (chain,
 * job, version). The PRIMARY KEY on (tenant_id, chain_id,
 * job_key, version) is the idempotency guarantee: replaying
 * the same version is ON CONFLICT DO NOTHING, so at-least-once
 * projection delivery is safe. Row shape mirrors the R4
 * columns: tenant/workspace/chain/version, timestamps,
 * provenance. The result_json column is capped by the
 * projector (see src/data/shardJobProjection.ts), never by
 * the database.
 */
export const MIGRATION_0003_AGENT_SHARD_JOBS: DataMigration = {
  version: 3,
  name: "0003_agent_shard_jobs",
  sql: d1MigrationSql(3),
};

/**
 * Issue #1688: agent_chain_audit + agent_reports. Grain:
 * agent_chain_audit is one row per lifecycle event (never a
 * log blob); agent_reports is one row per (tenant, report,
 * version). The PRIMARY KEY lines below use four-space
 * indent so the DDL/schema parity test's two-space column
 * matcher reads columns only, not the constraint line.
 */
export const MIGRATION_0004_AGENT_AUDIT_REPORTS: DataMigration = {
  version: 4,
  name: "0004_agent_audit_reports",
  sql: d1MigrationSql(4),
};

/**
 * Migration 0005 — agent_market_nodes + agent_market_edges
 * (issue #1740, Hybrid RAG). Portable subset (R2): epoch-ms
 * integers, no dialect date functions, no RETURNING. Grain:
 * one row per (tenant, node type, node key) / one row per
 * (tenant, from, relation, to). The 4-space PRIMARY KEY lines
 * are constraint lines, not columns, for the parity test's
 * two-space column matcher (same shape as migration 0004).
 */
export const MIGRATION_0005_AGENT_MARKET_GRAPH: DataMigration = {
  version: 5,
  name: "0005_agent_market_graph",
  sql: d1MigrationSql(5),
};

/**
 * Migration 0006 — agent_thesis_realizations +
 * agent_calibration_decisions (issue #1742, RSI telemetry &
 * calibration engine). Portable subset (R2): epoch-ms
 * integers, booleans as INTEGER 0/1, no dialect date
 * functions, no RETURNING. Grain: realizations one row per
 * (tenant, outcome) — the PRIMARY KEY is the idempotency
 * guarantee, so at-least-once projection delivery is safe
 * (adapters check-then-insert and report duplicates);
 * decisions one row per decision id, updated in place through
 * the governed lifecycle (the row IS the audit trail: frozen
 * snapshot + proposer/decider/applier actors + timestamps).
 * The 4-space PRIMARY KEY lines are constraint lines, not
 * columns, for the parity test's two-space column matcher
 * (same shape as migrations 0004/0005).
 */
export const MIGRATION_0006_AGENT_TELEMETRY_CALIBRATION: DataMigration = {
  version: 6,
  name: "0006_agent_telemetry_calibration",
  sql: d1MigrationSql(6),
};

/**
 * Migration 0007 — commercial account store (#2015/#2020/#2022).
 * Portable subset (same rules as migrations 0001-0006): `?` params
 * only where params exist (DDL has none), epoch-ms integers, no
 * dialect date functions, no RETURNING. The claims index serves
 * the oldest-unredeemed lookup (user + family, FIFO by created).
 */
export const MIGRATION_0007_COMMERCIAL_STORE: DataMigration = {
  version: 7,
  name: "0007_commercial_store",
  sql: d1MigrationSql(7),
};

/**
 * Migration 0008 — subscriptions (#2020/#2127). Portable subset
 * (same rules as migrations 0001-0007): `?` params only where
 * params exist (DDL has none), epoch-ms integers, no dialect
 * date functions, no RETURNING. The tier_source column on the
 * accounts table records WHO granted a stored Subscribed tier:
 * pre-0008 rows have NULL, which the effective-tier helper reads
 * as "operator" (every pre-subscription row was operator-set).
 * The UNIQUE index on provider_payment_ref is the replay guard
 * for purchase: one verified checkout, one subscription.
 */
export const MIGRATION_0008_SUBSCRIPTIONS: DataMigration = {
  version: 8,
  name: "0008_subscriptions",
  sql: d1MigrationSql(8),
};

/**
 * Minimal double-entry journal (#2155, sub-issue of #2012). DDL
 * authority for the journal tables lives here; the Drizzle
 * mapping in drizzleSchema.ts must agree (pinned by test).
 * The chart accounts themselves are seeded by
 * ensureJournalSchema, not by DDL — seeding is data, not schema.
 */
export const MIGRATION_0009_JOURNAL: DataMigration = {
  version: 9,
  name: "0009_journal",
  sql: d1MigrationSql(9),
};

/**
 * Migration 0010 — paid-submission ownership (#2137 follow-ups).
 * Portable subset (same rules as migrations 0001-0009): `?` params
 * only where params exist (DDL has none), epoch-ms integers, no
 * dialect date functions, no RETURNING. One row per submitted
 * paid run; workflow_id is the primary key because the status
 * read is keyed by it.
 */
export const MIGRATION_0010_PAID_SUBMISSIONS: DataMigration = {
  version: 10,
  name: "0010_paid_submissions",
  sql: d1MigrationSql(10),
};

/**
 * Migration 0011 — externalized price catalogue (#2185, sub-issue
 * of #2012). Portable subset (same rules as migrations
 * 0001-0010): `?` params only where params exist (DDL has none),
 * epoch-ms integers, no dialect date functions, no RETURNING.
 * Seeding is data, not schema: the proposed seed rows are written
 * by ensurePriceCatalogueSchema (INSERT OR IGNORE), not by DDL,
 * so an operator-edited price survives re-ensure.
 */
export const MIGRATION_0011_PRICE_CATALOGUE: DataMigration = {
  version: 11,
  name: "0011_price_catalogue",
  sql: d1MigrationSql(11),
};

/**
 * Native ledger (#2192, sub-issue of #2012, umbrella #2146).
 * DDL authority for the native ledger table lives here; the
 * Drizzle mapping in drizzleSchema.ts must agree (pinned by
 * test). Migration number 0012 is KEPT from the superseded
 * PRs #2194/#2234 and was verified free on current main at
 * rebuild time (2026-10-29, main 3d90dfb2: migrations
 * 0001-0011 and 0015 are on main; 0012 is free on main).
 * The UNIQUE index on (session_id, action) is
 * the dedupe backstop: the adapters read-before-write, and
 * the unique index makes a racing second write a no-op
 * instead of a duplicate row.
 */
export const MIGRATION_0012_NATIVE_LEDGER: DataMigration = {
  version: 12,
  name: "0012_native_ledger",
  sql: d1MigrationSql(12),
};

/**
 * Migration 0013 — native subscription payment ids (#2198,
 * sub-issue of #2012, slice 2 of #2146). Number claimed
 * deliberately, not next-in-line: 0010 is claimed by #2187/#2188,
 * 0011 by the price catalogue (#2189, in this stack), and 0012 by
 * the native-ledger draft — so this slice claims 0013 to avoid a
 * merge-sequencing collision. Portable subset (same rules as
 * migrations 0001-0011): DDL only, no params, no dialect date
 * functions, no RETURNING. Both columns are nullable: pre-native
 * (cfpay-era) subscription rows have no Stripe ids, and the
 * replay guard stays the UNIQUE index on provider_payment_ref,
 * unchanged. The Drizzle mapping in drizzleSchema.ts must agree
 * with this DDL.
 */
export const MIGRATION_0013_SUBSCRIPTION_STRIPE_IDS: DataMigration = {
  version: 13,
  name: "0013_subscription_stripe_ids",
  sql: d1MigrationSql(13),
};

/**
 * Migration 0014 — Billing (#2202, sub-issue of #2020,
 * implementation of design #2145). Number claimed
 * deliberately, not next-in-line in this stack alone:
 * 0010 is claimed by #2187/#2188, 0011 by the price
 * catalogue (#2189, in this stack), 0012 by the
 * native-ledger draft (#2194), and 0013 by the
 * subscription-routes slice (#2236, in this stack) — so
 * this slice claims 0014 to avoid a merge-sequencing
 * collision (no open draft claimed 0014 at check time).
 * Portable subset (same rules as migrations 0001-0013):
 * DDL only, no params, no dialect date functions, no
 * RETURNING. Both subscription columns are nullable:
 * repurchase rows have no provider subscription, and the
 * replay guard stays the UNIQUE index on
 * provider_payment_ref, unchanged. The policy table is
 * seeded by ensureBillingPolicySchema (INSERT OR
 * IGNORE), not by DDL, so operator edits survive
 * re-ensure. PREREQUISITE: migrations 0008 + 0013 must
 * be applied first (0014 alters agent_subscriptions).
 */
export const MIGRATION_0014_BILLING: DataMigration = {
  version: 14,
  name: "0014_billing",
  sql: d1MigrationSql(14),
};

/**
 * Migration 0015 — lifecycle email + referral credits (#2208,
 * sub-issue of #2012; advances #2021/#2020; source #1076).
 * Numbering (rebuild onto current main): main tops out at 0011;
 * 0010, 0012, 0013, 0014, 0016, 0017 are claimed by sibling
 * rebuilds in flight, so 0015 stays free for this slice.
 * Merge sequencing: this migration must land AFTER any lower
 * number it is rebased onto; the version column, not file
 * order, decides application order.
 *
 * Tables are referral-only: agent_referral_earnings is a
 * SEPARATE balance from the failure-credit claims
 * (agent_credit_claims) — the two are never joined, and a
 * referral earning never becomes a failure-credit claim.
 *
 * The rule seed below is DATA in the migration, not a code
 * constant: operators change it via the port's setRules with
 * no code deploy. Values are PROPOSED pending owner approval:
 * earn $0.50 on a referred user's first paid run, 7-day vesting
 * before redemption, pay-per-run redemption only (subscription
 * application deferred). The monetization flag stays OFF, so no
 * paid run exists to earn against until activation.
 */
export const MIGRATION_0015_LIFECYCLE_REFERRAL: DataMigration = {
  version: 15,
  name: "0015_lifecycle_referral",
  sql: d1MigrationSql(15),
};

/**
 * Migration 0016 — Q7 audit-policy mechanism (#2183, sub-issue
 * of #2012; proposal slice for CISO+CDO review under #945).
 * DDL authority for the audit-policy tables lives here; the
 * Drizzle mapping in drizzleSchema.ts must agree (pinned by
 * test). The policy rows are OPERATOR DATA, not code: the
 * blocking set, the enforcement mode, and the retention period
 * below are PROPOSED seeds (INSERT OR IGNORE semantics in the
 * ensure path — re-seeding never overwrites an operator edit),
 * pending CISO+CDO sign-off. Enforcement seeds to audit-only;
 * nothing in this migration enables blocking.
 */
export const MIGRATION_0016_AUDIT_POLICY: DataMigration = {
  version: 16,
  name: "0016_audit_policy",
  sql: d1MigrationSql(16),
};

/**
 * Migration 0017 — the #1976 intelligence substrate (issue
 * #2288, step 0 of ADR 0022; D-F + D-F2). Portable subset
 * (same rules as migrations 0001-0016): epoch-ms integers, no
 * dialect date functions, no RETURNING. Numbering: versions
 * 13/14 are absent from the registered sequence and are NOT
 * filled here — their disposition is gate G-3 (owner/CAIO);
 * this migration takes the next number after the highest
 * registered (16).
 *
 * Four families, all D1-native per the ratified R9 restatement:
 *  - agent_trace_records: one row per cross-agent call /
 *    workflow step (correlation + causation, acting agent +
 *    principal per G14, catalog outcome code, latency/cost).
 *    Append-only; retention is gate G-4 and deliberately NOT
 *    encoded here beyond the schema.
 *  - agent_proposals + agent_proposal_transitions: the
 *    proposal ledger state machine (proposed → approved →
 *    applied → verified). Transitions are append-only rows and
 *    carry the gate as data (actor + gate_ref); the port
 *    refuses a gated transition without one.
 *  - agent_fleet_registry + agent_conformance_cells: the
 *    fleet registry / conformance matrix read model. Tables +
 *    ports only in this slice — the production writer is
 *    gate G-6.
 *  - agent_work_item_events: the GitHub work-item projection
 *    (issues / PRs / check-runs) the Sentinel (#2279) reads;
 *    the (source, external_id) PRIMARY KEY is the redelivery
 *    idempotency guarantee, in the migration-0003 pattern.
 *    The 4-space PRIMARY KEY lines are constraint lines, not
 *    columns, for the parity test's two-space column matcher
 *    (same shape as migrations 0004/0005).
 */
export const MIGRATION_0017_INTELLIGENCE_SUBSTRATE: DataMigration = {
  version: 17,
  name: "0017_intelligence_substrate",
  sql: d1MigrationSql(17),
};

/**
 * Migration 0018 — refund records + externalized refund policy
 * (#2204, sub-issue of #2012, implementation of #2147). Numbered
 * 0018: main already carries a different 0017 (intelligence
 * substrate, #2288), and 0014 is claimed by a sibling in flight,
 * so this slice takes max(registered)+1 at build time.
 * Portable subset (same
 * rules as migrations 0001-0013): DDL only, no params, no dialect
 * date functions, no RETURNING. Policy seeding is data, not
 * schema: the proposed policy row is written by
 * ensureRefundSchema (INSERT OR IGNORE), not by DDL, so an
 * operator-edited policy survives re-ensure. The Drizzle mapping
 * in drizzleSchema.ts must agree with this DDL.
 */
export const MIGRATION_0018_REFUNDS: DataMigration = {
  version: 18,
  name: "0018_refunds",
  sql: d1MigrationSql(18),
};

/**
 * Migration 0019 — the #1116 data-provider platform stores
 * (issue #2303, step 1 of ADR 0022; D-0 + D-I step 1).
 * Portable subset (same rules as migrations 0001-0018) with
 * ONE stated deviation: created_at / updated_at / fetched_at
 * are ISO-8601 TEXT, not epoch-ms integers — these tables
 * mirror an existing record contract (the platform stores'
 * ProviderConfigRecord / DataCaptureRecord carry ISO strings,
 * and the port's conformance suite requires the D1 and DO
 * adapters to return identical records), so the D1 columns
 * store the same strings the DO tables store today.
 *
 *  - agent_data_providers + agent_data_provider_routes: the
 *    provider-configuration family. ADR D-0 ruled it
 *    D1-sufficient (fleet-global records, no DO property
 *    consumed) — the programme's first D1 migration.
 *  - agent_data_captures: the capture log. The step-1 audit
 *    ruled D1 by read locality: the family's durable reader
 *    is provider health (a cross-run aggregation) while its
 *    writers are append-only single-row inserts that consume
 *    no DO serialization. Indexes mirror the DO table's
 *    (tenant_id, run_id) and (tenant_id, provider_id).
 */
export const MIGRATION_0019_DATA_PROVIDER_PLATFORM: DataMigration = {
  version: 19,
  name: "0019_data_provider_platform",
  sql: d1MigrationSql(19),
};

/**
 * Migration 0020 — the IV-history table on D1 (issue #2337,
 * step 2 of ADR 0022; D-0 + D-I step 2).
 *
 * The options/discovery family's only D1 residency: the table
 * is tenant-free market data keyed (symbol, date) — the same
 * columns and key as the DO table (mas_iv_history) — while its
 * durable read is a whole-series read whose correctness
 * depends on seeing ALL collected observations, which DO
 * residency silently fragments per collecting instance.
 *
 * CUTOVER GATE (R-2 on #2337): this migration creates the
 * table and the D1 adapter is conformance-proven, but
 * production composition defaults to the DO adapter; the
 * read/write cutover waits on the owner ruling recorded on
 * the issue (backfill vs warming-up restart). Creating an
 * empty table changes no production behaviour.
 */
export const MIGRATION_0020_IV_HISTORY: DataMigration = {
  version: 20,
  name: "0020_iv_history",
  sql: d1MigrationSql(20),
};

/**
 * Migration 0021 — the marketplace tables on D1 (issue #2345,
 * #1976 step 3a; ADR 0022 D-0 + D-I step 3a).
 *
 * mas_categories / mas_referrals / mas_ads / mas_external_ads
 * are fleet-global reference data: seeded identically into
 * every DO instance, with counters (clicks / impressions /
 * signups / earnings) that diverge per instance today. They
 * move to the shared database as agent_* tables with the
 * identical columns, so the marketplace counters become
 * fleet-wide (the disclosed counter-semantics change on
 * #2345). The DO tables are NOT dropped — the unbound
 * composition keeps serving them, and initializeSchema still
 * creates them; this migration only creates the D1 home.
 */
export const MIGRATION_0021_MARKETPLACE: DataMigration = {
  version: 21,
  name: "0021_marketplace",
  sql: d1MigrationSql(21),
};

/**
 * Migration 0022 — D1 regularization (issue #2362, #1976
 * step 4f; ADR 0022 D-A consequences). Five tables that were
 * self-created at runtime — absent from this runner and from
 * drizzleSchema.ts (step-4 audit R-8) — come under version
 * control:
 *
 * - quote_source_setting (src/services/quoteSourceSetting.ts,
 *   issue #2108): the deployment-wide quote source pick.
 * - resource_sql_ops (the #1819 D1 resource-usage adapter):
 *   the table ADR D-A named for early regularization when it
 *   was the only known violation.
 * - resource_daily_rollups / resource_alert_state /
 *   resource_comparison_reports (the #1819 rollup store).
 *
 * The DDL below is the modules' own self-create DDL, verbatim
 * in shape (characterization in
 * tests/d1_regularization_step4f_characterization_2362.test.ts
 * PRAGMA-pins the self-created shapes; the conformance suite
 * pins that this migration produces the identical shapes), so
 * applying 0022 against an instance that already self-created
 * the tables is a no-op (CREATE TABLE IF NOT EXISTS), and the
 * adapters' declared ensure-on-first-use stays a no-op where
 * the runner has already applied it. No data moves; no
 * residency changes.
 */
export const MIGRATION_0022_D1_REGULARIZATION: DataMigration = {
  version: 22,
  name: "0022_d1_regularization",
  sql: d1MigrationSql(22),
};

/**
 * Migration 0023 — agent_mesh_trace_hops (issue #2428, Agent
 * Mesh S17 / G13a unified traces). Portable subset (R2): no
 * dialect functions, epoch-ms integers. One row per recorded
 * trace hop; the (trace_id, span_id) primary key is the
 * idempotency rule — a durable-replay re-record of the same
 * deterministic span converges via ON CONFLICT DO NOTHING in
 * the adapter. The trace index serves the read surface's
 * ordered assembly. Retention: hops are diagnostic records,
 * bounded by the trace volume they observe; no purge contract
 * is declared in this slice (the table joins the retention
 * review with the other AgentDB tables, #1701's contract).
 */
export const MIGRATION_0023_AGENT_MESH_TRACE_HOPS: DataMigration = {
  version: 23,
  name: "0023_agent_mesh_trace_hops",
  sql: d1MigrationSql(23),
};

/**
 * Issue #2439 (Agent Mesh S18, G13b): one row per scored
 * golden-task result, written by the eval harness
 * (src/services/meshGoldenTasks.ts) through the eval result
 * store port and read back by S19's RSI proposal pipeline. The
 * (run_id, task_id) primary key is the recording idempotency
 * rule. Facts/failures/hop-kinds are JSON text carrying scalar
 * evidence only. Retention: eval results are small (one row per
 * task per run) and are the RSI loop's outcome history; no purge
 * contract is declared in this slice (the table joins the
 * retention review with the other AgentDB tables, #1701's
 * contract).
 */
export const MIGRATION_0024_AGENT_MESH_EVAL_RESULTS: DataMigration = {
  version: 24,
  name: "0024_agent_mesh_eval_results",
  sql: d1MigrationSql(24),
};

/**
 * Issue #2460 (Agent Mesh S19, G13c): one row per RSI proposal
 * record, written and advanced by the proposal pipeline
 * (src/services/meshProposalPipeline.ts) through the proposal
 * store port. Evidence refs and the bar verdict are JSON text
 * carrying scalar evidence only (run ids, trace ids, counts,
 * codes). Retention: proposals are the improvement loop's own
 * history — one row per drafted proposal, small by construction;
 * no purge contract is declared in this slice (the table joins
 * the retention review with the other AgentDB tables, #1701's
 * contract).
 */
export const MIGRATION_0025_AGENT_MESH_PROPOSALS: DataMigration = {
  version: 25,
  name: "0025_agent_mesh_proposals",
  sql: d1MigrationSql(25),
};

/**
 * Migration 0026 — per-tenant auto-refresh switch (#2481).
 *
 * Owner decision 2026-10-30: the auto-refresh switch is a
 * per-tenant setting whose source of truth is the tenant store,
 * edited via the dynamic panel. The columns ride the existing
 * agent_tenant_settings row (#2022) so the switch shares the
 * tenant row with the ads flag instead of inventing a second
 * tenant-settings table. Absent row = OFF (see the port
 * defaults); a fresh column default of 0 / 15 matches that.
 * Marker-gated like the other ALTER migrations (0010, 0013),
 * so a re-apply is skipped, never re-ALTERed.
 */
/**
 * Migration 0027 — per-tenant data-provider / broker selection.
 * Two independent selections on the existing agent_tenant_settings
 * row: data_provider_id and broker_id, both defaulting to 'etrade'
 * so an absent row, a pre-migration row, and a store read failure
 * all preserve the pre-existing E*TRADE behaviour. Marker-gated
 * like the other ALTER migrations, so a re-apply is skipped.
 */
export const MIGRATION_0028_TENANT_PROVIDERS: DataMigration = {
  version: 28,
  name: "0028_tenant_providers",
  sql: d1MigrationSql(28),
};

/**
 * Migration 0030 — Billing customer mapping (#2656, Phase 2.1
 * of #2405). Renumbered from 0029 during the rebase onto main
 * 80285a15: main's #2548 claimed 0029 (proof redemptions) while
 * this slice was in flight, so 0030 is the next free number.
 * Standalone table, no prerequisite migration: one
 * row per user (user_id PK), the provider customer id for that
 * user's Billing checkouts. First-wins is enforced by the port
 * (recordCustomer refuses a different id), not by DDL — a
 * UNIQUE index on stripe_customer_id would wrongly forbid two
 * users ever sharing a provider customer (e.g. an operator
 * correction), so none is declared.
 */
export const MIGRATION_0030_BILLING_CUSTOMERS: DataMigration = {
  version: 30,
  name: "0030_billing_customers",
  sql: d1MigrationSql(30),
};

/**
 * Migration 0031 — referral attribution store (#2657, sub-issue of #2405).
 * The ledger itself is #2208 (migration 0015); this migration adds ONLY the
 * missing link #2208 named as follow-up: which referrer a user came from.
 * One row per referred user (referred_user_id PRIMARY KEY = the set-once
 * backstop). Column names match the Drizzle mapping in drizzleSchema.ts
 * (pinned by test). No seed rows: without an operator-recorded attribution
 * the store records nothing and grants nothing (fail closed). The table is
 * referral-only: it never joins agent_credit_claims (failure credits).
 */
export const MIGRATION_0031_REFERRAL_ATTRIBUTION: DataMigration = {
  version: 31,
  name: "0031_referral_attribution",
  sql: d1MigrationSql(31),
};

export const MIGRATION_0032_STORE_OPERATORS: DataMigration = {
  version: 32,
  name: "0032_store_operators",
  sql: d1MigrationSql(32),
};

export const MIGRATION_0033_DEAD_LETTER_STORE: DataMigration = {
  version: 33,
  name: "0033_dead_letter_store",
  sql: d1MigrationSql(33),
};

/**
 * Migration 0035 — scheduled digest pass (#2659, monetization
 * Phase 2.4; renumbered from 0032 during the d768ed02 rebase
 * because #2680 claimed 0032 for store operators, again from
 * 0033 during the 8476478b rebase because #2000 Phase 5 slice 1
 * claimed 0033 for the dead-letter store, and again from 0034
 * during the d7f6057b rebase because #2000 Phase 5 slice 2
 * claimed 0034 for breaker state). Two new
 * tables, no changes to existing tables:
 * - agent_digest_subscriber_emails: the address mail was last
 *   successfully sent to for a subscriber, recorded by the send
 *   routes. Never guessed, never derived from a login; a
 *   subscriber with no row is reported `no-email-on-file` by the
 *   pass and never sent to. Tenant-scoped on write (see
 *   setSubscriberEmail's #1761 fail-closed rule); the pass JOIN
 *   is tenant-aware so an address never leaks across tenants.
 * - agent_digest_pass_days: the once-per-UTC-day marker for the
 *   scheduled pass (written only after a completed pass, so a
 *   thrown pass retries on the next tick; per-user day guards
 *   make the retry idempotent).
 */
export const MIGRATION_0035_DIGEST_PASS: DataMigration = {
  version: 35,
  name: "0035_digest_pass",
  sql: d1MigrationSql(35),
};

export const MIGRATION_0026_TENANT_AUTO_REFRESH: DataMigration = {
  version: 26,
  name: "0026_tenant_auto_refresh",
  sql: d1MigrationSql(26),
};

/**
 * Migration 0027 — price catalogue approval state (#2547, from
 * the #2013 review). Existing rows take the column default
 * 'proposed': every price stored before this migration is a
 * proposal until an operator approves it, which is exactly the
 * fail-closed direction. The approval columns are written only
 * by the catalogue adapters' approvePrice path.
 */
export const MIGRATION_0027_PRICE_CATALOGUE_APPROVAL: DataMigration = {
  version: 27,
  name: "0027_price_catalogue_approval",
  sql: d1MigrationSql(27),
};

/**
 * Migration 0029 — durable payment-proof redemptions (#2548,
 * from the #2013 review). One row per redemption key; the
 * PRIMARY KEY is the cross-instance replay backstop for the
 * native gate's proof redemption (the in-memory byClaim maps
 * remain a per-instance fast path). Numbering: 0027 is #2547's
 * price-catalogue approval migration and 0028 was taken by
 * #2594's tenant-providers migration, both landed ahead of
 * this slice.
 */
export const MIGRATION_0029_PROOF_REDEMPTIONS: DataMigration = {
  version: 29,
  name: "0029_proof_redemptions",
  sql: d1MigrationSql(29),
};

export const MIGRATION_0034_BREAKER_STATE: DataMigration = {
  version: 34,
  name: "0034_breaker_state",
  sql: d1MigrationSql(34),
};

/**
 * Migration 0036 — refund policy owner approval per kind (#2662,
 * monetization Phase 2.7). Mirrors the #2547 price-catalogue approval
 * pattern (migration 0027): approval is operator data, never a code
 * constant. approved_kinds is a JSON array of kinds whose CURRENT
 * values an operator has explicitly approved; approved_by/at record
 * who approved and when. A fresh column defaults to '[]' (nothing
 * approved): pre-#2662 stores read as unapproved, so refunds refuse
 * fail-closed until an operator approves — a seeded PROPOSED value is
 * never an approval. Portable subset: ALTER TABLE ADD COLUMN only,
 * no params, no dialect date functions.
 */
export const MIGRATION_0036_REFUND_POLICY_APPROVAL: DataMigration = {
  version: 36,
  name: "0036_refund_policy_approval",
  sql: d1MigrationSql(36),
};

export const MIGRATION_0037_CFPAY_CHANNEL: DataMigration = {
  version: 37,
  name: "0037_cfpay_channel",
  sql: d1MigrationSql(37),
};

/**
 * Issue #2989: the Cloudflare workflow run-id on shard job rows.
 * Additive only (nullable TEXT, no backfill): rows projected
 * before #2989 keep correlating via the derived id, and the
 * seam's resolveWorkflowRunId prefers a stored id when present.
 * A separate migration (never an edit to 0003, which is already
 * applied): 0003 still owns the table's CREATE DDL.
 */
export const MIGRATION_0038_AGENT_SHARD_JOBS_WORKFLOW_RUN_ID: DataMigration = {
  version: 38,
  name: "0038_agent_shard_jobs_workflow_run_id",
  sql: d1MigrationSql(38),
};

/**
 * Migration 0039 — per-tenant delivery-channel enablement flags
 * (#3169, program #2218). One row per tenant, one flag per
 * channel (email, Slack, webhook, Copilot card, Docs). Absent
 * row = every channel enabled (the port default). Flags ONLY:
 * no URL, token, or secret column — secrets stay in worker
 * bindings. Portable subset: CREATE TABLE IF NOT EXISTS only,
 * no params, no dialect date functions.
 */
export const MIGRATION_0039_TENANT_CHANNELS: DataMigration = {
  version: 39,
  name: "0039_tenant_channels",
  sql: d1MigrationSql(39),
};

/**
 * Migration 0040 — unlimited-free grant columns on the commercial
 * account row (#3245, slice 1 of #3241). Additive only (nullable,
 * no backfill): pre-grant rows read as "no grant", so configuring
 * nothing changes nothing. The three columns are the grant: who
 * granted it (session-verified operator login), why, and the
 * optional expiry epoch-ms (NULL = no expiry). Portable subset:
 * ALTER TABLE ADD COLUMN only, no params, no dialect date
 * functions. A separate migration (never an edit to 0007, which
 * is already applied): 0007 still owns the table's CREATE DDL.
 */
export const MIGRATION_0040_UNLIMITED_FREE_GRANT: DataMigration = {
  version: 40,
  name: "0040_unlimited_free_grant",
  sql: d1MigrationSql(40),
};

/**
 * Migration 0041 — trial days on subscription plans (#3243,
 * slice 3 of #3241). One nullable column: how many days a
 * trial of the plan runs, as OPERATOR DATA. A null/absent
 * trialDays means the plan offers no trial; no trial length
 * is hardcoded anywhere. Additive only (nullable INTEGER,
 * no backfill): existing plans keep no trial. Portable
 * subset: ALTER TABLE only, no params, no dialect date
 * functions. NOTE: 0040 landed first (#3267); 0041 sits
 * after it in ALL_MIGRATIONS (rebuilt as a fresh PR).
 */
export const MIGRATION_0041_PLAN_TRIAL_DAYS: DataMigration = {
  version: 41,
  name: "0041_plan_trial_days",
  sql: d1MigrationSql(41),
};

/**
 * Migration 0042 — server-side onboarding state (#3256, sub-issue
 * of #3241). One row per verified login: the current step (1..5),
 * completion, and the trial plan started from the flow. The
 * tenantId is stamped server-side from the resolved platform
 * identity at write time; it is informational only, never a
 * scoping input. Additive only (new table, no backfill): users
 * who finished the #2471 localStorage-only flow have no row and
 * keep the localStorage fallback.
 */
export const MIGRATION_0042_ONBOARDING_STATE: DataMigration = {
  version: 42,
  name: "0042_onboarding_state",
  sql: d1MigrationSql(42),
};

/**
 * Migration 0043 — free-run counter (#3305, sub-issue of #3241).
 * The agreed Free allowance (10 runs per product per month,
 * operator-managed, changeable) needs durable per-account
 * counts: agent_free_run_counts holds one row per (login,
 * family, UTC calendar month) with the runs consumed in that
 * month (a missing row reads as 0), and
 * agent_free_run_allowances holds one row per family with the
 * current allowance (seeded by migration 0044, INSERT OR
 * IGNORE, so an operator edit survives re-ensure). Additive
 * only (new tables, no backfill): accounts with no rows have
 * consumed nothing.
 */
export const MIGRATION_0043_FREE_RUN_COUNTER: DataMigration = {
  version: 43,
  name: "0043_free_run_counter",
  sql: d1MigrationSql(43),
};

/**
 * Migration 0044 — free-run allowance seed rows (#3315,
 * sub-issue of #3241). The seed value is operator-managed
 * seeded DATA, never a code constant: these INSERT OR IGNORE
 * rows are the only place the decided allowance (10 runs per
 * product per month, entitlements-01.md §4.1) is written for a
 * fresh store. An operator edit survives (INSERT OR IGNORE
 * never overwrites), and a family with no row stays
 * fail-closed — the gate reads the store only and treats a
 * missing row as "no free runs for that family". updated_at_ms
 * 0 marks a seed row no operator has touched yet.
 */
export const MIGRATION_0044_FREE_RUN_ALLOWANCE_SEED: DataMigration = {
  version: 44,
  name: "0044_free_run_allowance_seed",
  sql: d1MigrationSql(44),
};

/**
 * Migration 0045 — IV-history provenance (#3326, programme #3292).
 *
 * `agent_iv_history` was keyed (symbol, date) with no record of which broker's
 * chain produced the observation, so serving an "Alpaca" series would have
 * meant relabelling E*TRADE rows. This adds the provenance column; every
 * pre-existing row defaults to `etrade`, which is what actually produced it.
 * One observation per (symbol, date) is unchanged: the day has one value, and
 * the column says who measured it.
 */
export const MIGRATION_0045_IV_HISTORY_BROKER: DataMigration = {
  version: 45,
  name: "0045_iv_history_broker",
  sql: d1MigrationSql(45),
};

/**
 * #3534/#3548 — the job pipeline's tables, added to the
 * foundation (the pipeline's contribution to it, not a parallel
 * track): definitions, live instances (management state, the
 * resume cursor, and the #3549 stage-runner checkpoint ledger),
 * and persisted step hand-off artifacts. The same DDL is the DO
 * residency's declared v1 schema migration — one table shape in
 * every residency.
 */
export const MIGRATION_0046_JOB_PIPELINE: DataMigration = {
  version: 46,
  name: "0046_job_pipeline",
  sql: d1MigrationSql(46),
};

/**
 * #3534/#3548 — the run-record family's table (job_run_records),
 * declared for the D1 residency: until now the family lived only
 * in its DO adapter's DDL, and workflow-hosted runs had no D1
 * residency to record into. Same columns, same history index.
 */
export const MIGRATION_0047_JOB_RUN_RECORDS: DataMigration = {
  version: 47,
  name: "0047_job_run_records",
  sql: d1MigrationSql(47),
};

/**
 * Migration 0049 — plan price approval (#3357, sub-issue of
 * #2012). Extends the #2547 approval discipline (which covers
 * the per-run price catalogue only) to subscription plan prices:
 * new columns on agent_subscription_plans, mirroring the
 * catalogue's approval_status / approved_by / approved_at_ms.
 * Pre-existing rows are grandfathered as approved: the owner
 * states today's monthly prices (Basic $49.99, Premium $59.99)
 * are approved, so a legacy row must stay chargeable — with
 * approved_by / approved_at_ms NULL, because no approval was
 * recorded for it and none is invented. Any plan created after
 * this migration lands as PROPOSED (the adapter inserts it
 * explicitly) until an operator approves it.
 */
export const MIGRATION_0049_PLAN_PRICE_APPROVAL: DataMigration = {
  version: 49,
  name: "0049_plan_price_approval",
  sql: d1MigrationSql(49),
};

/**
 * Migration 0048 — self-service top-up drafts (#3262).
 *
 * One row per minted top-up: the amount bound at mint, the rail, and
 * the provider evidence needed to verify the payment. The draft id
 * (`topup-<uuid>`) is the replay guard: a draft credits exactly once.
 *
 * Renumbered 0046 → 0048 on the rebase onto main 651d1a9a: #3534
 * landed migrations 0046 (job pipeline) and 0047 (job run records)
 * first. This migration never shipped, so no store has applied
 * the old number.
 */
export const MIGRATION_0048_TOP_UP_DRAFTS: DataMigration = {
  version: 48,
  name: "0048_top_up_drafts",
  sql: d1MigrationSql(48),
};

/**
 * Migration 0050 — user profiles (#3261, sub-issue of #3256).
 * One row per verified login: the display name and phone number
 * the user sets from the account flow. Additive only (new table,
 * no backfill): users with no row have no profile, and callers
 * fall back to the login as the display name (PROPOSED default,
 * display-only). Phone is an UNVERIFIED contact field. No email
 * column: email change needs CISO review first (#3261 comment
 * 6681436382, refs #945).
 */
export const MIGRATION_0050_USER_PROFILES: DataMigration = {
  version: 50,
  name: "0050_user_profiles",
  sql: d1MigrationSql(50),
};

/**
 * Migration 0051 — enriched datasets (#3536, Pipeline J3).
 *
 * The enrich stage's persisted output: one row per enrich run,
 * keyed by enrich job id, the full artifact in artifact_json
 * (the feed-dataset family's pattern) with status and row count
 * denormalized for the latestUsable filter. Declared in the
 * foundation's Drizzle schema (jobEnrichedDatasets) — the same
 * shape in every residency (the DO residency's declared v1
 * schema migration carries the identical DDL).
 */
export const MIGRATION_0051_JOB_ENRICHED_DATASETS: DataMigration = {
  version: 51,
  name: "0051_job_enriched_datasets",
  sql: d1MigrationSql(51),
};

/**
/**
 * Migration 0052 — analyzed datasets (#3537, Pipeline J4).
 *
 * The analyze stage's persisted output: one row per analyze
 * run, keyed by analyze job id, the full artifact in
 * artifact_json (the feed/enriched families' pattern) with
 * status and row count denormalized for the latestUsable
 * filter. Declared in the foundation's Drizzle schema
 * (jobAnalyzedDatasets) — the same shape in every residency
 * (the DO residency's declared v1 schema migration carries
 * the identical DDL).
 */
export const MIGRATION_0052_JOB_ANALYZED_DATASETS: DataMigration = {
  version: 52,
  name: "0052_job_analyzed_datasets",
  sql: d1MigrationSql(52),
};

/**
 * Migration 0054 — approved-free per-service quota (#3263, sub-issue
 * of #3256; ownership COO-spr9).
 *
 * The #3245 unlimited-free grant needs a bound: a per-service cap per
 * period, counted per account. agent_approved_free_quota_counts holds
 * one row per (tenant, login, family, period) with the runs consumed
 * in that period (a missing row reads as 0); the tenant_id is part of
 * the key (#1069 §10 — usage in Tenant A never leaks to Tenant B).
 * agent_approved_free_quotas holds one row per family with the current
 * cap (seeded by migration 0055, INSERT OR IGNORE, so an operator edit
 * survives re-ensure). agent_approved_free_quota_settings holds the
 * single settings row (window kind + at-limit action). Additive only
 * (new tables, no backfill): accounts with no rows have consumed
 * nothing, and a family with no cap row reads as unconfigured.
 */
export const MIGRATION_0054_APPROVED_FREE_QUOTA: DataMigration = {
  version: 54,
  name: "0054_approved_free_quota",
  sql: d1MigrationSql(54),
};

/**
 * Migration 0055 — approved-free quota seed rows (#3263).
 *
 * The seed values are operator-managed seeded DATA, never a code
 * constant: these INSERT OR IGNORE rows are the only place the
 * decided defaults are written for a fresh store — 10 runs per
 * service per period (owner direction 2026-11-06, matching the live
 * #3308 free-run allowance), monthly window, at-limit per #3241
 * decision 4 (upgrade or buy credits). An operator edit survives
 * (INSERT OR IGNORE never overwrites), and a family with no row
 * stays fail-closed — the gate reads the store only and treats a
 * missing row as "no quota configured". updated_at_ms 0 marks a
 * seed row no operator has touched yet.
 */
export const MIGRATION_0055_APPROVED_FREE_QUOTA_SEED: DataMigration = {
  version: 55,
  name: "0055_approved_free_quota_seed",
  sql: d1MigrationSql(55),};

/**
 * Migration 0056 — generated datasets (#3538, Pipeline J5).
 *
 * The generate stage's persisted output: one row per generate
 * run, keyed by generate job id, the full artifact in
 * artifact_json (the feed-dataset family's pattern) with status
 * and the generated-format count denormalized for the
 * latestUsable filter. Declared in the foundation's Drizzle
 * schema (jobGeneratedDatasets) — the same shape in every
 * residency (the DO residency's declared v1 schema migration
 * carries the identical DDL).
 *
 * Version note: 0053 was skipped by the #3263 line before J4
 * landed (its migrations are 0054/0055), so this family takes
 * the next version above the current maximum rather than
 * backfilling a number another lane may have reserved.
 */
export const MIGRATION_0056_JOB_GENERATED_DATASETS: DataMigration = {
  version: 56,
  name: "0056_job_generated_datasets",
  sql: d1MigrationSql(56),
};

/**
 * Migration 0057 — delivery datasets (#3539, Pipeline J6).
 *
 * The deliver stage's persisted output: one row per deliver
 * run, keyed by deliver job id, the full artifact in
 * artifact_json (the sibling families' pattern) with status,
 * the delivered-channel count, and the consumed generated
 * artifact's id denormalized (the resume lookup is an exact
 * query). Declared in the foundation's Drizzle schema
 * (jobDeliveryDatasets) — the same shape in every residency
 * (the DO residency's declared v1 schema migration carries
 * the identical DDL).
 */
export const MIGRATION_0057_JOB_DELIVERY_DATASETS: DataMigration = {
  version: 57,
  name: "0057_job_delivery_datasets",
  sql: d1MigrationSql(57),
};
/**
 * Migration 0058 — product versions (#3289 slice 1, sub-issue of
 * #3241). Products are identity; versions are immutable terms
 * snapshots; plan rows ARE versions and catalogue rows ARE
 * versions (design docs/architecture — #3289 §3).
 *
 * What it does:
 * - agent_products: the product identity table, seeded with the
 *   four per-run products (stock/goal/options/strategy) and the
 *   read-only Free baseline, plus one product per distinct
 *   existing plan name (dynamic backfill — the live store's plan
 *   rows are operator data, never assumed here).
 * - agent_subscription_plans gains the version columns
 *   (product_id, segment, version, effective_from_ms,
 *   effective_to_ms, billing_period, features_json,
 *   stripe_price_id). Every existing row becomes version 1 of
 *   its name-derived product in segment "default", keeping its
 *   approval status; effective_from_ms is the row's own
 *   created_at_ms (the row is already live, so it must be
 *   effective — see the date-function note below).
 * - agent_price_catalogue is REBUILT: its PRIMARY KEY was
 *   `family` (one row per family), which cannot hold versions.
 *   The rebuild renames the old table aside, creates the new
 *   table with a surrogate `id` PK (deterministic
 *   `cat-<family>-default-v1`), copies every row as v1 of its
 *   family product in segment "default" (approval status
 *   preserved), then drops the old table. The (product, segment,
 *   version) unique index makes the version number unambiguous.
 *   There is deliberately NO unique index on (product, segment,
 *   effective_from_ms): two versions may share a start instant
 *   (same-millisecond creation is a race, not a caller error —
 *   the design's "duplicate effectiveFromMs rejected" is
 *   superseded here), and the resolver tiebreaks ties by
 *   greatest version, so the pick stays total and a version
 *   created "effective now" is effective now, never 1ms in the
 *   future (a +1ms bump broke setPrice→approvePrice in the
 *   same millisecond: the bumped version was not yet effective
 *   when approvePrice ran, so it approved the old version).
 * - agent_commercial_accounts gains `segment` (default
 *   "default"); agent_journal_entries, agent_native_ledger_rows
 *   and agent_credit_claims gain product_id / version_id /
 *   price_usd (nullable in DDL — legacy rows predate
 *   versioning; the mapping layer requires them for new per-run
 *   events, fail-closed).
 * - agent_version_moves + agent_bulk_moves: the move audit
 *   (§3.8). The (bulk_move_id, user_id) unique index is the
 *   bulk-job idempotency backstop; SQLite treats NULLs as
 *   distinct, so per-customer moves (bulk_move_id NULL) never
 *   collide on it. DEVIATION from the design's §3.8 table:
 *   to_version_id is NULLABLE here (the design shows it NOT
 *   NULL) — a segment-only move by a customer holding no
 *   version has no version to record, and the audit row must
 *   still exist (the segment change is the audited fact).
 *   product_id was already nullable in the design for the same
 *   case.
 *
 * Deviations from the design, recorded not hidden:
 * - effective_from_ms is the row's own created_at_ms /
 *   updated_at_ms, not "migration time": the portable-subset
 *   rule (no dialect date functions) forbids strftime('now')
 *   in migration SQL, and the row's recorded instant is the
 *   more accurate "live since" value anyway.
 * - The catalogue rebuild is the one statement sequence in
 *   this repo that is not crash-convergent: a crash between the
 *   RENAME and the CREATE leaves the old table as
 *   agent_price_catalogue_legacy and a re-run fails at the
 *   RENAME. Recovery is one statement —
 *   `ALTER TABLE agent_price_catalogue_legacy RENAME TO
 *   agent_price_catalogue` — before re-running the ensure.
 *   The window is two adjacent statements; every other
 *   statement here is IF NOT EXISTS / OR IGNORE shaped.
 * - The product id for a plan is derived from its name
 *   (`prod-sub-` + lowercase, spaces to hyphens) so the
 *   backfill is deterministic in pure SQL; the same derivation
 *   lives in src/data/productPorts.ts
 *   (subscriptionProductIdForName) and the two must agree.
 *   Duplicate plan names share one product and are numbered
 *   by creation order (version = rank, effective_from_ms
 *   staggered by rank-1 ms so the effective ordering matches
 *   creation order — the (product, segment, effective_from_ms)
 *   unique index was dropped; ties are allowed and resolve by
 *   greatest version, see the rebuild note above).
 * - The four per-run catalogue prices are NOT seeded here:
 *   the ensure-time seed (PROPOSED_SEED_PRICES in
 *   ensurePriceCatalogueSchema) stays the seed, because the
 *   fail-closed empty-catalogue test needs a seed-free path
 *   and the #2185 pin is "an operator edit survives re-ensure".
 *   The products seeded here are identity rows, not prices.
 *
 * Prerequisites: any ensure path that applies 0058 must have
 * applied 0007 (accounts/claims), 0008 (plans), 0009
 * (journal), 0011 (catalogue), 0012 (native ledger) and 0027
 * (catalogue approval columns) first — the backfill reads the
 * plans table, the rebuild copies the approval columns, and
 * the account/journal/ledger/claim ALTERs need their tables.
 * The six ensure lists that include 0058 (product,
 * subscription, catalogue, commercial, journal, native ledger)
 * carry those prerequisites (applyMigrations sorts by version,
 * so list order does not matter).
 */
/** D1 migration 0061 (#3310) — the dispatching schedule id on the pipeline instance. */
export const MIGRATION_0061_JOB_PIPELINE_RUN_SCHEDULE_ID: DataMigration = {
  version: 61,
  name: "0061_job_pipeline_run_schedule_id",
  sql: d1MigrationSql(61),
};

/**
 * Issue #4357 — the join key: the engine instance carries the id of
 * the async job that dispatched its run, so the terminal D1 run
 * record links to the bridge row. Additive column only; existing
 * rows read back as NULL (unlinked, rendered as today).
 */
export const MIGRATION_0065_JOB_PIPELINE_RUN_ASYNC_JOB_ID: DataMigration = {
  version: 65,
  name: "0065_job_pipeline_run_async_job_id",
  sql: d1MigrationSql(65),
};

/**
 * Issue #4454 — the replay proof: the engine instance carries the
 * id of the workflow instance that dispatched its run, so a
 * replayed workflow flow resumes a still-`running` instance only
 * when the recorded id matches its own. Additive column only;
 * existing rows read back as NULL (unstamped, never replayable).
 */
export const MIGRATION_0067_JOB_PIPELINE_RUN_WORKFLOW_INSTANCE_ID: DataMigration = {
  version: 67,
  name: "0067_job_pipeline_run_workflow_instance_id",
  sql: d1MigrationSql(67),
};

/**
 * Issue #3261 (email completion, owner-directed 2026-11-16 —
 * the CISO-review deferral is LIFTED by explicit owner
 * direction; no CISO review happened and none is claimed):
 * the contact email column on agent_user_profiles. Additive
 * column only; existing rows read back as NULL (no contact
 * email set). Contact email only: it never changes the login
 * (the login IS the verified identity) and is never used for
 * auth or recovery.
 */
export const MIGRATION_0068_USER_PROFILE_EMAIL: DataMigration = {
  version: 68,
  name: "0068_user_profile_email",
  sql: d1MigrationSql(68),
};

/**
 * Issue #5229 (slice 2.31): referral-credit expiry period on
 * agent_referral_rules. Additive column only, DEFAULT 7776000000
 * (90 days — the PROPOSED default; operator-editable via the
 * referral-rules route + Billing UX). Existing rows read back
 * with the 90-day expiry, matching the seeded rule.
 */
export const MIGRATION_0069_REFERRAL_EXPIRY: DataMigration = {
  version: 69,
  name: "0069_referral_expiry",
  sql: d1MigrationSql(69),
};

/**
 * Issue #5086 (S7, observability program #5080): the runtime
 * override store for the one OTel config port. Append-only and
 * versioned — one row per change (config_key, version), a NULL
 * value_json is the tombstone that clears an override (the
 * deploy-time value governs again) while keeping the history.
 * No seed rows: with no overrides the deploy-time config
 * governs, exactly as before.
 */
export const MIGRATION_0070_OTEL_CONFIG_OVERRIDES: DataMigration = {
  version: 70,
  name: "0070_otel_config_overrides",
  sql: d1MigrationSql(70),
};

/**
 * Issue #4767 — the run kind + origin run id on the pipeline
 * instance. Additive columns only; existing rows read back as
 * NULL (kind unrecorded, origin unlinked — the read normalizer
 * renders them as a first dispatch with no origin).
 * Renumbered 0070 → 0071 at ship time: main already owns 0070
 * (#5086 OTel config overrides).
 */
export const MIGRATION_0071_JOB_PIPELINE_RUN_KIND: DataMigration = {
  version: 71,
  name: "0071_job_pipeline_run_kind",
  sql: d1MigrationSql(71),
};

/**
 * Issue #4767 — the run kind + origin run id on the run record.
 * Additive columns only; existing rows read back as NULL (the
 * read normalizer renders them as kind "original" with no
 * origin — a first dispatch, never an invented re-run).
 * Renumbered 0071 → 0072 at ship time (see 0071 above).
 */
export const MIGRATION_0072_JOB_RUN_RECORDS_RUN_KIND: DataMigration = {
  version: 72,
  name: "0072_job_run_records_run_kind",
  sql: d1MigrationSql(72),
};

/**
 * Migration 0073 — D1 job_run_records recent-read index (#4204,
 * [Out-of-Scope] sub-issue of #3124, sub-issue of #3121).
 *
 * The DO-SQLite half of the ledger got this index in #3124
 * (`jobRunRecordIndexSchema.ts`); the D1 half (`ensureJobRunRecordsSchema`,
 * migration 0047) kept only the `(job_id, started DESC, id DESC)` index,
 * so the unfiltered recent read (`listRecent` / `listD1JobRunRecords`:
 * `SELECT * ... ORDER BY started DESC, id DESC LIMIT ?`) walked the
 * whole D1 table and sorted it on every call. A new migration — never
 * an edit to 0047.
 *
 * The index SQL is NOT duplicated here: the statement text lives in
 * the D1 catalogue (`src/data/schemaComponent/d1Catalogue.ts`,
 * `schema.d1.job_run_records.create_index_job_run_records_recent_idx`,
 * #4282 P1 delegation) and is byte-identical to the DO half's
 * `JOB_RUN_RECORD_INDEXES[0].sql` — one index, two residencies.
 * The parity is pinned by 4204-P2 in
 * tests/d1-job-run-records-recent-index-4204.test.ts, which fails if
 * the two ever diverge. Additive only (CREATE INDEX IF NOT EXISTS);
 * no table is altered and no row is deleted.
 */
export const MIGRATION_0073_JOB_RUN_RECORDS_RECENT_IDX: DataMigration = {
  version: 73,
  name: "0073_job_run_records_recent_idx",
  sql: d1MigrationSql(73),
};

/**
 * Issue #5865 — the append-only definition history that historical replay
 * (#4467) needs. Additive: the table, then one idempotent backfill that
 * seeds every existing job's current definition as its first version (a
 * seed statement, the same way this plane's other data migrations land).
 */
export const MIGRATION_0074_JOB_PIPELINE_DEFINITION_VERSIONS: DataMigration = {
  version: 74,
  name: "0074_job_pipeline_definition_versions",
  sql: d1MigrationSql(74),
};

/**
 * Issue #5887 — the definition-version stamp, both halves of it: the
 * terminal record's version and the instance's run-stamp (captured at
 * dispatch, read at settle). Additive and nullable: a row written
 * before this migration reads null, which a replay refuses by name.
 */
export const MIGRATION_0075_JOB_INSTANCE_DEFINITION_VERSION: DataMigration = {
  version: 75,
  name: "0075_job_instance_definition_version",
  sql: d1MigrationSql(75),
};

/**
 * Issue #5887 — the terminal record's definition version. Its own
 * migration because the run-record store owns this table: a shared
 * migration would run this ALTER before that store created the table.
 */
export const MIGRATION_0076_JOB_RUN_DEFINITION_VERSION: DataMigration = {
  version: 76,
  name: "0076_job_run_definition_version",
  sql: d1MigrationSql(76),
};

/**
 * Issue #3185 (bridge slice) — the D1 mirror of usage_events
 * (agent_usage_events + tenant/user indexes). Additive: the table
 * only, no seed — there is no D1 source table to backfill from
 * (the #5865 D1→D1 seed does not fit: the source rows live only
 * in DO SQLite), so the mirror fills through the projection hook
 * (live) + the reconcile sweep (one-off backfill, POST
 * /api/ops/usage-events-reconcile).
 */
export const MIGRATION_0077_USAGE_EVENTS_MIRROR: DataMigration = {
  version: 77,
  name: "0077_usage_events_mirror",
  sql: d1MigrationSql(77),
};

/**
 * Migration 0078 — per-tenant MAS turn-loop step timeout (#5423,
 * #3515 S4). Adds the nullable `turn_step_timeout_ms` column to
 * `agent_tenant_settings`: null / absent row = UNCONFIGURED, and
 * turns for the tenant refuse (named refusal) instead of running
 * unbounded. Marker-gated like the other ALTER migrations, so a
 * re-apply is skipped.
 */
export const MIGRATION_0078_TENANT_TURN_STEP_TIMEOUT: DataMigration = {
  version: 78,
  name: "0078_tenant_turn_step_timeout",
  sql: d1MigrationSql(78),
};

/**
 * Migration 0079 — the #3515 S5 SLO thresholds (#5425).
 * Adds the nullable `slo_uptime_target_ratio` (REAL) and
 * `slo_p95_latency_max_ms` (INTEGER) columns to
 * `agent_tenant_settings`: null / absent row = UNCONFIGURED,
 * and the SLO reports "unconfigured" and claims no compliance
 * instead of evaluating against an invented number.
 * Marker-gated like the other ALTER migrations, so a re-apply
 * is skipped.
 */
export const MIGRATION_0079_TENANT_SLO_THRESHOLDS: DataMigration = {
  version: 79,
  name: "0079_tenant_slo_thresholds",
  sql: d1MigrationSql(79),
};

/**
/**
 * Migration 0080 — the D1-resident screener task ledger's entries
 * (#6072, #4437 slice 6d-a; renumbered from 0079 on the 2026-11-22
 * rebase: another lane's #5425 SLO-thresholds migration landed as
 * 0079 on main first). Creates `agent_screener_task_entries`,
 * the key/value store behind `ScreenerTaskStore`: the ledger the
 * goal composition's claim/complete steps write to, so a goal run's
 * ledger survives a workflow eviction (the DO-storage ledger does
 * not — its rows live in the evicted instance's storage). Keys carry
 * the `screener:` namespace; values are JSON task records / task ids.
 */
export const MIGRATION_0080_SCREENER_TASK_ENTRIES: DataMigration = {
  version: 80,
  name: "0080_screener_task_entries",
  sql: d1MigrationSql(80),
};
/**
 * Issue #6099 — the job_run_records projection columns + unique
 * identity (sub-issue of #4116). Additive only; existing rows read
 * back as NULL (the engine never had a tenant; engine rows never
 * pass through the projector, so their projected_at_ms stays NULL
 * — an honest absence, never a backfilled guess). The unique index
 * on (job_id, started, finished) is the projector's conflict
 * target: the derived D1 identity the read surfaces already use
 * (d1: + jobId + started + finished), so a re-projection is an
 * idempotent no-op. The table itself is NOT new (migration 0047);
 * this migration is the projection's additive columns.
 * Renumbered 0079 → 0080 → 0081 on rebase: main landed the #3515
 * S5 SLO thresholds as 0079, then the #6072 screener task ledger
 * as 0080.
 */
export const MIGRATION_0081_JOB_RUN_RECORDS_PROJECTION: DataMigration = {
  version: 81,
  name: "0081_job_run_records_projection",
  sql: d1MigrationSql(81),
};
/**
 * Migration 0082 — referral trial-extension model (#6141).
 * Adds the trial-extension rule columns to `agent_referral_rules`
 * (extension days, referred trial days, daily/monthly caps,
 * referral trial plan id, share-message template — all seeded
 * with the PROPOSED defaults, operator-editable via the existing
 * referral-rules route) and creates the extension ledger
 * `agent_referral_trial_extensions` (one row per referred user,
 * ever; applied | banked | consumed). Marker-gated like the
 * other ALTER migrations, so a re-apply is skipped.
 * Renumbered 0079 → 0082 on rebase: main landed the #3515 S5 SLO
 * thresholds as 0079, then the #6072 screener task ledger as 0080
 * and the #6099 job-run-records projection as 0081.
 */
/**
 * Migration 0083 — the D1 mirror of the DO stage rows (#6028/#6202).
 * `job_stage_events`: one terminal row per executed stage, tenant-stamped,
 * unique on (run_id, stage_id) so the mirror's upsert has a conflict target.
 */
export const MIGRATION_0083_JOB_STAGE_EVENTS: DataMigration = {
  version: 83,
  name: "0083_job_stage_events",
  sql: d1MigrationSql(83),
};
/**
 * Migration 0084 — the binding tuple on job run records (#5102,
 * F5 of #5094). Four nullable columns on `job_run_records`
 * (account_type, account_id, binding_scope, binding_source) plus
 * the binding-read index (account_id, started DESC, id DESC) for
 * the binding-filtered list reads. Nullable: rows written before
 * F5 carry NULL and read as unbound — never backfilled.
 */
export const MIGRATION_0084_JOB_RUN_RECORDS_BINDING: DataMigration = {
  version: 84,
  name: "0084_job_run_records_binding",
  sql: d1MigrationSql(84),
};
/**
 * Migration 0085 — saved nav presets (#6151 S3).
 * `agent_nav_presets` (one row per saved preset: id, user, name,
 * map JSON over the availability ids, timestamps; UNIQUE
 * (user_id, name)) + `agent_nav_preset_state` (one row per user:
 * the active saved preset id + the current map). The nav
 * endpoint reads the state row as its base — a saved preset
 * overrides the persona default — and gates it by subscription
 * on every call, so filtering is always at read time.
 *
 * Numbering: 0084 is F5's migration (job_run_records binding
 * columns, #5102), merged 2026-11-23 as f7b55d2 — 0085 follows
 * it in ALL_MIGRATIONS below (the registry test requires
 * strictly increasing versions in list order).
 */
export const MIGRATION_0085_NAV_PRESETS: DataMigration = {
  version: 85,
  name: "0085_nav_presets",
  sql: d1MigrationSql(85),
};
/**
 * Migration 0087 — nav admin config (#6151 S4).
 * `agent_nav_tenant_allowances` (one row per tenant: the nav ids
 * the tenant gets) + `agent_nav_user_allowlists` (one row per
 * user: the nav ids that user may see + saved-preset availability;
 * tenant_id index for the per-tenant list) +
 * `agent_nav_persona_defaults` (one row per persona: the built-in
 * preset key override). The nav endpoint reads all three as
 * narrowing on top of the subscription gating; an absent row
 * means "no narrowing" for that layer.
 *
 * Numbering: 0085 is S3's migration (saved nav presets),
 * merged 2026-11-23 as bf2058a — 0087 follows it in
 * ALL_MIGRATIONS below (the registry test requires strictly
 * increasing versions in list order).
 */
export const MIGRATION_0087_NAV_ADMIN_CONFIG: DataMigration = {
  version: 87,
  name: "0087_nav_admin_config",
  sql: d1MigrationSql(87),
};
/**
 * Migration 0088 — IDP attributes as a durable multi-tenant
 * profile (#5160). Renumbered 0086 -> 0087 on rebase (main took
 * 0086 for #6006's outcome facts), then 0087 -> 0088 on rebase
 * (main took 0087 for #6151's nav admin config). Rebuilds agent_user_profiles to the
 * (internal_user_id, tenant_id) key (the 0058 rebuild
 * precedent): the old login key cannot hold one row per tenant
 * for the same user. New columns: internal_user_id, tenant_id,
 * idp_issuer, idp_attributes_json (the full sanitized IDP
 * userinfo doc), provenance_json (per-field source), and
 * idp_updated_at_ms. Plus agent_identity_attribute_index, the
 * exact-match lookup index (tenant, attribute, normalized
 * value, identity). Legacy rows carry NULL keys and are re-keyed
 * in place by the sign-in refresh.
 */
export const MIGRATION_0088_IDP_ATTRIBUTES_PROFILE: DataMigration = {
  version: 88,
  name: "0088_idp_attributes_profile",
  sql: d1MigrationSql(88),
};
/**
 * Migration 0089 — mas_events moves from the DO to D1 (#6102).
 * Replacement, not projection: new writes go to D1, old DO rows
 * stay where they are, history restarts at cutover. The D1 row IS
 * the record (no projected_at_ms); the table + six indexes mirror
 * the DO table exactly.
 */
export const MIGRATION_0089_MAS_EVENTS: DataMigration = {
  version: 89,
  name: "0089_mas_events",
  sql: d1MigrationSql(89),
};
/**
 * Migration 0090 â€” run provenance on the instance (#6557). One nullable
 * JSON column: the broker/provider/mode facts are stamped at dispatch from
 * the firing schedule payload and read at settle, and the settle path can
 * be a different process (resume, replay, a cancelled run settled by the
 * control plane) â€” an in-memory pass would lose them exactly there.
 * Its own migration because the job-pipeline store applies only this one
 * (the 0075/0076 precedent: a shared migration altered a table the other
 * store had not created yet).
 */
export const MIGRATION_0090_JOB_INSTANCE_RUN_PROVENANCE: DataMigration = {
  version: 90,
  name: "0090_job_instance_run_provenance",
  sql: d1MigrationSql(90),
};
/**
 * Migration 0091 â€” the four #3655 provenance fields on the D1 run record
 * (#6557). The DO table has carried broker_id / data_provider_id / mode /
 * mode_source since #3655 and the engine never had values to fill them;
 * with the instance carrier in place, D1 gains the columns so both
 * residencies record the same facts.
 */
export const MIGRATION_0091_JOB_RUN_RECORD_PROVENANCE: DataMigration = {
  version: 91,
  name: "0091_job_run_record_provenance",
  sql: d1MigrationSql(91),
};
/**
 * Migration 0092 — D1 unified_schedules table + built-in-goals seed (#6503).
 *
 * The one unified schedule store moves to D1 (owner direction
 * 2026-11-25: schedule data lives in D1 only — no DO fallback,
 * fail-closed on an unbound AGENT_DB). The table mirrors the DO
 * `unified_schedules` table column-for-column, plus the kind/state/
 * created indexes, so the Drizzle mapping agrees with this DDL.
 * NO rows are copied — D1 starts empty (NO-COPY owner direction
 * 2026-11-25); the DO tables stop being written after the cutover
 * and their rows are left untouched. The six system schedules are
 * seeded fresh by the onStart reconcile
 * (`reconcileSystemScheduleRecords`, the only path that knows a
 * user for the per-user ledger sweep); the five catalogued system
 * seed entries are Recreate steps (phase 3 of the Data Lifecycle
 * Recreate flow, #4383), NOT migration-applied — a migration
 * seed would plant them on the first store use, so a fresh store
 * would never be empty (#6503 step 7). The built-in goals re-seed
 * from config and ARE migration-applied, as before.
 */
export const MIGRATION_0092_UNIFIED_SCHEDULES_D1: DataMigration = {
  version: 92,
  name: "0092_unified_schedules_d1",
  sql: d1MigrationSql(92),
};
/**
 * Migration 0093 — the run-record identity columns + the carrier-table
 * drop (#6101). The D1 run record gains platform_id / user_id /
 * session_id (Q7) and correlation_id / trace_id as plain columns (Q8):
 * nullable additive, NULL for pre-cutover rows, never backfilled (the
 * #5102 precedent). The agent_tenant_projection_carriers table is
 * dropped in the same migration: it dies with the #6099 projector, no
 * carrier is ever configured again, and no code reads it. No rows are
 * copied — the columns land empty and the table is dropped, not migrated.
 */
export const MIGRATION_0093_JOB_RUN_RECORD_IDENTITIES: DataMigration = {
  version: 93,
  name: "0093_job_run_record_identities",
  sql: d1MigrationSql(93),
};
/**
 * Migration 0094 — the stock strategy catalog in D1 (issue #6604,
 * P0 of #6593). Creates `strategies` (one row per canonical entry),
 * `strategy_versions` (append-only version history; a parameter
 * change creates a NEW row, history is never mutated), and
 * `strategy_usage` (append-only usage per run, one row per
 * (strategy_id, strategy_version, run_ref) — the primary key is the
 * idempotency guarantee). No rows are seeded by this migration:
 * seeding goes through the catalog UX (owner direction 2026-11-26),
 * and usage starts empty (plan §3 D1). No batch/saga assumption is
 * baked into these tables (#6642 owns the promotion-unit redesign).
 */
export const MIGRATION_0094_STRATEGY_CATALOG: DataMigration = {
  version: 94,
  name: "0094_strategy_catalog",
  sql: d1MigrationSql(94),
};
export const MIGRATION_0082_REFERRAL_TRIAL_EXTENSION: DataMigration = {
  version: 82,
  name: "0082_referral_trial_extension",
  sql: d1MigrationSql(82),
};
/**
 * Migration 0086 — outcome facts onto the one run source (#6006).
 * Renumbered 0083 → 0086 on rebase: main took 0083 for the job_stage_events
 * D1 mirror (#6028), 0084 for the binding tuple (#5102) and 0085 for the
 * saved nav presets (#6151) in the same window.
 * Adds the mas_job_outcomes fact columns to `job_run_records`
 * (coded error, origin label, scan counts, delivery states JSON,
 * typed artifact keys) so the fold can land the facts in D1 and
 * GET /api/runs can surface them. Marker-gated like the other
 * ALTER migrations, so a re-apply is skipped.
 */
export const MIGRATION_0086_JOB_RUN_RECORDS_OUTCOME_FACTS: DataMigration = {
  version: 86,
  name: "0086_job_run_records_outcome_facts",
  sql: d1MigrationSql(86),
};
export const MIGRATION_0058_PRODUCT_VERSIONS: DataMigration = {
  version: 58,
  name: "0058_product_versions",
  sql: d1MigrationSql(58),
};

/**
 * Migration 0059 — run ledger projection (#4116, sub-issue of #3946).
 * D1 becomes the system of record for run history: the DO run
 * ledgers (mas_reports, mas_async_jobs) project here.
 * - agent_async_jobs: the D1 mirror of mas_async_jobs (one row
 *   per async job, natural key job_id), plus the owning tenant
 *   and the twin link to the engine's job_run_records.
 * - agent_tenant_projection_carriers: per-tenant carrier flags
 *   (queues / ORM / sweep) + read mode. NO defaults on any
 *   column: an absent row is unconfigured, never a default
 *   carrier (the #1069 rule; contrast agent_tenant_settings,
 *   whose broker_id carries a built-in default).
 * - agent_reports.linked_job_run_id: the twin link for projected
 *   canonical reports (nullable; the ALTER is idempotent — the
 *   migration runner applies each version once, and the column
 *   addition is guarded by the runner's applied-set).
 * Prerequisites: 0004 (agent_reports) and 0047 (job_run_records).
 */
export const MIGRATION_0059_RUN_LEDGER: DataMigration = {
  version: 59,
  name: "0059_run_ledger",
  sql: d1MigrationSql(59),
};

/**
 * Migration 0060 — run ledger projection, owner scope + body
 * pointer (#4116). agent_reports.user_login: the projected
 * report's owning login (the DO row's user_login). The D1-only
 * reads filter by it exactly like the DO read filters by
 * userLogin, so the cutover preserves owner scoping. Nullable:
 * rows projected before this column landed carry NULL (the
 * sweep backfills them on its next pass — the projector
 * upgrades a null owner to a known owner as a new version).
 * agent_reports.body_r2_key: the R2 pointer for pointer rows
 * (the DO row's body_r2_key). Without it a D1-only read of an
 * R2-backed row would see an empty body — the pointer is what
 * makes the projected row readable from D1 alone.
 */
export const MIGRATION_0060_RUN_LEDGER_OWNER: DataMigration = {
  version: 60,
  name: "0060_run_ledger_owner",
  sql: d1MigrationSql(60),
};

/**
 * Migration 0062 — upgrade-offer dismissal suppressions + product
 * ladder rank (#3246 slice 1, sub-issue of #3241).
 * - agent_offer_suppressions: one row per (login, trigger) — a
 *   dismissed offer trigger stays suppressed until
 *   suppressed_until_ms. Expired rows are inert (read as
 *   absent); no deletion sweeper exists in v1.
 * - agent_products.rank: the nullable explicit ladder position
 *   (1 = the lowest rung, larger = higher; NULL = unranked, and
 *   the derived order applies). `rank` is safe unquoted in
 *   SQLite DDL/DML (verified against node:sqlite); Drizzle
 *   quotes the identifier in generated queries.
 * - The Free baseline row (prod-free) is seeded to rank 1: it is
 *   the definitional ladder floor and its rank is not editable.
 * Prerequisites: 0058 (agent_products).
 */
export const MIGRATION_0062_OFFER_SUPPRESSIONS_RANK: DataMigration = {
  version: 62,
  name: "0062_offer_suppressions_rank",
  sql: d1MigrationSql(62),
};

/**
 * Migration 0063 — runs packs (#3246 slice 3, sub-issue of #3241).
 * - agent_runs_pack_versions: one row per pack version — the
 *   approval-gated (runs, price) terms for a runs_pack product.
 *   A version lands PROPOSED; only an operator approval makes
 *   its price buyable. The version NUMBER is server-assigned
 *   (max existing + 1 for the product+segment), mirroring the
 *   plan versions of migration 0058.
 * - agent_runs_pack_balances: one row per login — the dedicated
 *   pack balance (runs_remaining). The gate spends it AFTER
 *   subscription included runs and BEFORE credits; included
 *   runs spend only when Subscribed, so the pack balance is
 *   never the included-runs counter.
 * - agent_runs_pack_drafts: one row per pack checkout — the
 *   mint/confirm binding, mirroring the top-up drafts of
 *   migration 0041 (draft id `pack-<uuid>` is the Stripe
 *   client_reference_id / x402 checkout id and the replay guard).
 * Prerequisites: 0058 (agent_products).
 */
export const MIGRATION_0063_RUNS_PACKS: DataMigration = {
  version: 63,
  name: "0063_runs_packs",
  sql: d1MigrationSql(63),
};

/**
 * Migration 0064 — free-access grants (#3247 slice 1, sub-issue of #3241).
 * - agent_free_access_grants: one row per grant — the durable,
 *   auditable, revocable record of free access for one login
 *   (kind lifetime|limited, grantedBy, grantedAtMs, expiresAtMs,
 *   revokedAtMs, reason). Expired and revoked rows stay as
 *   history; no seed rows; no tenant column (keyed by login —
 *   the audit event carries the tenant from the account row).
 *   The login index serves the per-login history reads.
 *   No prerequisites: a standalone table.
 */
export const MIGRATION_0064_FREE_ACCESS_GRANTS: DataMigration = {
  version: 64,
  name: "0064_free_access_grants",
  sql: d1MigrationSql(64),
};

/**
 * Migration 0066 — referral / invite codes (#3307 slice 1, sub-issue of #3241).
 * - agent_referral_code_rules: one row per (productId, issuer) — the ONLY
 *   source of issuance/redemption terms. A missing or inactive rule
 *   disables codes for that (product, issuer) entirely (fail-closed).
 * - agent_referral_codes: one row per issued code. The code VALUE is
 *   never stored — only its SHA-256 hash + display prefix. Terms
 *   (runs, reusable, expiry) are snapshotted at issuance; caps are
 *   read live from the rule at redemption.
 * - agent_code_redemptions: one row per redemption (the audit +
 *   idempotency record for one-time replay).
 * - agent_code_redemption_counts: one row per (code, login) — the
 *   per-login cap's conditional-increment counter (the cap is
 *   enforced by the counter, NOT by counting redemption rows).
 * - agent_code_run_balances: one row per login — the family-agnostic
 *   code-runs balance (mirrors agent_runs_pack_balances).
 * Seeds (INSERT OR IGNORE, inactive): one rule row per per-run
 * product x platform_admin issuer, with PROPOSED defaults (5 runs,
 * one-time, 30-day expiry, attribution ledger, caps 1/1, no global
 * cap, active 0). No seed codes, no seed balances. Prerequisite:
 * 0058 (agent_products, for the seed product ids).
 */
export const MIGRATION_0066_REFERRAL_CODES: DataMigration = {
  version: 66,
  name: "0066_referral_codes",
  sql: d1MigrationSql(66),
};

/**
 * Migration 0053 — commercial product bundles (#2781,
 * Monetization Phase 2.15). Three tables, additive only:
 *   agent_product_bundles — one row per operator-defined bundle
 *     (member_product_ids is a JSON array of catalog product ids,
 *     `family:PayPerUse`, ≥2, unique; approval columns mirror
 *     the #3357 plan-price approval columns — a bundle is
 *     PROPOSED until an operator approves it).
 *   agent_bundle_purchases — one row per verified Billing
 *     checkout; provider_subscription_id is UNIQUE (the replay
 *     guard, mirroring agent_subscriptions).
 *   agent_bundle_entitlements — one row per member product per
 *     purchase; written in the SAME atomic batch as the purchase
 *     row (no partial entitlement, ever).
 * Number 0053: 0051/0052 are reserved for #3263 (settled
 * assignment, 2026-11-06). No bundles are seeded: bundles exist
 * only when an operator creates one.
 */
export const MIGRATION_0053_PRODUCT_BUNDLES: DataMigration = {
  version: 53,
  name: "0053_product_bundles",
  sql: d1MigrationSql(53),
};

/**
 * Migration 0095 — Worker-hosted MCP runtime settings and async
 * job/scanner receipt records on D1 (#6768, Epic #6765; renumbered
 * 0094 -> 0095 on rebase after #6604 claimed 0094).
 */
export const MIGRATION_0095_MCP_SETTINGS_AND_JOBS: DataMigration = {
  version: 95,
  name: "0095_mcp_settings_and_jobs",
  sql: d1MigrationSql(95),
};

/**
 * Migration 0096 — the Sessions state family on D1 (#6837, program
 * #6803): iaaa_sessions, iaaa_identity_bindings,
 * iaaa_identity_aliases, iaaa_user_login_counts, out of the
 * SessionStore DO. DDL authority: the D1 catalogue
 * (src/data/schemaComponent/d1Catalogue.ts); the Drizzle mapping
 * is src/data/drizzleSchema.ts.
 */
export const MIGRATION_0096_IAAA_SESSIONS: DataMigration = {
  version: 96,
  name: "0096_iaaa_sessions",
  sql: d1MigrationSql(96),
};

/**
 * Migration 0097 — workflow-residency delivery claims and the
 * per-user request quota ledger on D1 (#6699): mas_delivery_claims,
 * user_request_quota_charges, user_request_quota_overrides. DDL
 * authority: the D1 catalogue
 * (src/data/schemaComponent/d1Catalogue.ts); the Drizzle mapping
 * is src/data/drizzleSchema.ts.
 */
export const MIGRATION_0097_WORKFLOW_CLAIMS_AND_QUOTA: DataMigration = {
  version: 97,
  name: "0097_workflow_claims_and_quota",
  sql: d1MigrationSql(97),
};

/**
 * Migration 0098 — account bindings + broker registry on D1 (#6874).
 * Clean-slate cutover with zero historical data migration (Ceos,
 * 2026-11-29): the tables start from defaults — the default
 * registry and empty bindings — and the SessionStore DO
 * `account_bindings` namespace is never read again. Two tables:
 * `account_bindings` (one row per binding slot, PK
 * user_login/broker/mode/account_type/scope) and
 * `account_binding_registries` (one row per user: the registry
 * document as JSON).
 */
export const MIGRATION_0098_ACCOUNT_BINDINGS_D1: DataMigration = {
  version: 98,
  name: "0098_account_bindings_d1",
  sql: d1MigrationSql(98),
};

/**
 * Migration 0099 — the options-discovery scan runs on D1 (#6926).
 * Creates `mas_opportunity_scans` (same columns as the DO table)
 * + the generated_at index. The table starts EMPTY: no rows are
 * seeded, copied, or backfilled from the DO store — new scan runs
 * write here natively via the D1 adapter, and old DO rows stay
 * where they are, unread by the ledger.
 */
export const MIGRATION_0099_OPPORTUNITY_SCANS: DataMigration = {
  version: 99,
  name: "0099_opportunity_scans",
  sql: d1MigrationSql(99),
};

/**
 * Migration 0100 — the options-discovery scheduled runs on D1 (#6926).
 * Creates `mas_discovery_runs` (same columns as the DO table)
 * + the created_at index. The table starts EMPTY: no rows are
 * seeded, copied, or backfilled from the DO store — new discovery
 * runs write here natively via the D1 adapter, and old DO rows stay
 * where they are, unread by the Discovery panel or the run ledger.
 * This is the migration that clears the live Discovery-runs
 * Refresh crash ("Cannot read properties of undefined (reading
 * 'exec')"): the list route no longer needs a DO sql handle.
 */
export const MIGRATION_0100_DISCOVERY_RUNS: DataMigration = {
  version: 100,
  name: "0100_discovery_runs",
  sql: d1MigrationSql(100),
};

/**
 * Migration 0101 — memberships + genesis markers on D1 (#7036,
 * #6803 Memberships family). Clean-slate cutover with zero
 * historical data migration: the tables start empty; memberships
 * are re-created through bootstrap (genesis re-provisions the
 * listed identities on first login) and the IAAA Admin grant
 * form. Two tables: `iaaa_memberships` (one row per membership,
 * membership_json the lossless record) and
 * `iaaa_genesis_markers` (one row per (tenant, identity) genesis
 * claim, composite PK). The per-user membership index is a
 * secondary index on internal_user_id, not a separate KV key —
 * the #6238 repair problem disappears by construction.
 */
export const MIGRATION_0101_IAAA_MEMBERSHIPS: DataMigration = {
  version: 101,
  name: "0101_iaaa_memberships",
  sql: d1MigrationSql(101),
};

/**
/**
 * Migration 0102 — hunt run rules + bars provenance (#6734).
 */
export const MIGRATION_0102_HUNT_RUN_RECORD_RULES_BARS: DataMigration = {
  version: 102,
  name: "0102_hunt_run_record_rules_bars",
  sql: d1MigrationSql(102),
};

/**
 * Migration 0103 — the feed-job config table + the index-refresh goal
 * retirements (#6799). One table: `agent_feed_job_config` (one row per
 * feed-job config key: key / value_json / updated_at_ms — the
 * billing-policy shape). Two tombstones: the `index-refresh-wikipedia`
 * and `index-refresh-holdings` goal rows in `unified_schedules` flip to
 * state `deleted` (#6503 mechanism), so the seed rule never resurrects
 * them. The CREATE is idempotent and the UPDATEs are idempotent.
 */
export const MIGRATION_0103_FEED_JOB_CONFIG: DataMigration = {
  version: 103,
  name: "0103_feed_job_config",
  sql: d1MigrationSql(103),
};

/**
 * Migration 0104 — the canonical IAAA audit events on D1
 * (#7080, #6803 Audit family). Clean-slate cutover with zero
 * historical data migration: the table starts empty; the DO
 * audit history is retained in place, unread by the canonical
 * store. One table: `iaaa_audit_events` (one row per event,
 * seq the 1-based append-only chain position, event_json the
 * lossless record) + 3 indexes (tenant_id, actor_id, action).
 * The D1 table carries NO capacity cap: the DO store's
 * 22,000-event bound does not carry over; retention is the Q7
 * owner decision, not a storage bound.
 */
export const MIGRATION_0104_IAAA_AUDIT_EVENTS: DataMigration = {
  version: 104,
  name: "0104_iaaa_audit_events",
  sql: d1MigrationSql(104),
};

/**
 * Migration 0105 — the Credentials family on D1 (#7126,
 * #6803 slice 5). Clean-slate cutover with zero historical
 * data migration: the tables start empty; the DO credential
 * KV paths are retained in place, unread by the credential
 * stores. Four tables: `iaaa_service_tokens` (one row per
 * service token, token_hash indexed — the verify lookup —
 * tenant_id indexed, record_json the lossless
 * ServiceTokenRecord; hash-only storage, the secret itself
 * is never stored) + 2 indexes; `iaaa_api_keys` (one row
 * per MCP API key, key_hash indexed, internal_user_id
 * indexed, record_json the lossless ApiKeyRecord) + 2
 * indexes; `iaaa_broker_tokens` (one row per broker
 * credential key, token_set_json the ENCRYPTED token set —
 * the #6819 AES-GCM v1 envelope — internal_user_id indexed)
 * + 1 index; `iaaa_agent_access` (one row per agent,
 * grants_json + delegation_json the agent's grants and
 * delegations). The CREATEs are idempotent.
 */
export const MIGRATION_0105_IAAA_CREDENTIALS: DataMigration = {
  version: 105,
  name: "0105_iaaa_credentials",
  sql: d1MigrationSql(105),
};

/**
 * Migration 0106 — the Proposals family on D1 (#7143,
 * #6803 slice 6). Clean-slate cutover with zero historical
 * data migration: the tables start empty; the DO proposals
 * KV paths are retained in place, unread by the proposals
 * stores. Five tables: `iaaa_grant_proposals` (one row per
 * grant proposal, tenant_id + status indexed, record_json
 * the lossless GrantProposal) + 2 indexes;
 * `iaaa_access_requests` (one row per access request,
 * tenant_id + status indexed, record_json the lossless
 * AccessRequest) + 2 indexes; `iaaa_bootstrap_proposals`
 * (one row per bootstrap-list proposal, status indexed,
 * record_json the lossless BootstrapProposal) + 1 index;
 * `iaaa_policy_proposals` (one row per policy proposal
 * plus the "__active__" sentinel row holding the
 * PAP-active snapshot, status indexed, record_json the
 * lossless PolicyProposal / the canonical snapshot JSON)
 * + 1 index; `iaaa_permission_denials` (one row per
 * denial, internal_user_id + tenant_id indexed, record_json
 * the lossless PermissionDenial) + 2 indexes. The CREATEs
 * are idempotent.
 */
export const MIGRATION_0106_IAAA_PROPOSALS: DataMigration = {
  version: 106,
  name: "0106_iaaa_proposals",
  sql: d1MigrationSql(106),
};

/**
 * Migration 0107 — the synthesized-records source home on D1 (#7167,
 * #6935 S6 pre-work, D7). Clean-slate cutover with zero historical
 * data migration: the table starts empty; the DO synthesized-records
 * KV history is not backfilled (named edge — the D1 home holds rows
 * written from now on). One table: `agent_synthesized_source` (one row
 * per record, record_json the lossless SynthesizedSchedule) + 2 indexes.
 * The CREATEs are idempotent.
 */
export const MIGRATION_0107_SYNTHESIZED_SOURCE: DataMigration = {
  version: 107,
  name: "0107_synthesized_source",
  sql: d1MigrationSql(107),
};

/**
 * Migration 0108 — the Quotas family on D1 (#7173,
 * #6803 slice 7). Clean-slate cutover with zero historical
 * data migration: the table starts empty; the DO quota
 * counters are retained in place, unread by the quota
 * stores. One table: `iaaa_user_quotas` (one row per
 * (internal_user_id, window) — the consolidated per-user
 * quota counter, a derived projection of the charges
 * ledger refreshed after each charge, never a second
 * counter). The CREATE is idempotent.
 */
export const MIGRATION_0108_IAAA_QUOTAS: DataMigration = {
  version: 108,
  name: "0108_iaaa_quotas",
  sql: d1MigrationSql(108),
};

/**
 * Migration 0109 — the D1 referential spine (#6115, S1).
 * Declares the 53 REFERENCES of DESIGN.md §1b as named table-level
 * FOREIGN KEY constraints (`fk_<child>_<column>`, ON DELETE/UPDATE
 * NO ACTION) by re-creating the 26 child tables (rename → create →
 * plain SELECT copy → drop; no CAST anywhere — the five run-id
 * columns ride #7137 and are copied verbatim as TEXT). Creates the
 * six new masters the spine needs: `platforms`, `tenants`, `users`,
 * `agent_chain_identities`, `agent_report_identities`,
 * `product_versions` (the Q-b union: price catalogue + runs-pack
 * versions + subscription plans as rows). Adds `tenant_id` to
 * `agent_version_moves` and `agent_referral_codes` (fail-closed
 * CASE over `agent_user_profiles` by login: exactly one tenant or
 * NULL, which the NOT NULL rejects). Flips
 * `job_run_records.platform_id` + `.tenant_id` to NOT NULL (§4) and
 * drops the `DEFAULT ''` on `agent_subscription_plans.product_id`
 * and its `segment DEFAULT 'default'` (§6). Adds the 40 FK indexes
 * (§7). Clean-slate cutover: the tables start empty under the
 * empty-DB premise, so the copies preserve every row and the
 * enforcement flag (`d1_fk_enforcement`, default OFF) is read by the
 * pragma gate, never by this migration.
 */
export const MIGRATION_0109_D1_REFERENTIAL_SPINE: DataMigration = {
  version: 109,
  name: "0109_d1_referential_spine",
  sql: d1MigrationSql(109),
};

/**
 * Migration 0110 — the report-confirmation holds on D1 (#7146,
 * Gap 4b). Renumbered from 0109 at rebase: main's 0109 is #6115's
 * D1 referential spine, so this migration takes the next free number.
 * Creates `mas_report_confirmations` (same columns as the DO
 * table) + the created_at and report_id indexes. The table
 * starts EMPTY: no rows are seeded, copied, or backfilled from
 * the DO store — new holds write here natively via the D1
 * adapter, and old DO rows stay where they are, frozen and
 * unread. This is the migration that clears the live
 * pending-queue 503: the list route no longer needs a DO sql
 * handle.
 */
export const MIGRATION_0110_REPORT_CONFIRMATIONS: DataMigration = {
  version: 110,
  name: "0110_report_confirmations",
  sql: d1MigrationSql(110),
};

/**
 * Migration 0111 — the trade drafts on D1 (#7221, #6935 S7 pre-work).
 * Creates `mas_trades` (same columns as the DO table) + the created_at
 * and status indexes. The table starts EMPTY: no rows are seeded,
 * copied, or backfilled from the DO store — new drafts write here
 * natively via the D1 adapter, and old DO rows stay where they are,
 * frozen and unread. This is the migration that clears the live
 * broker-orders 500: the list route no longer needs a DO sql handle.
 */
export const MIGRATION_0111_TRADES: DataMigration = {
  version: 111,
  name: "0111_trades",
  sql: d1MigrationSql(111),
};

/**
 * Issue #7223 (#6935 S7 pre-work) — the D1 home of the autopilot
 * envelope (mas_autopilot) and the signed policy-verdict ledger
 * (mas_policy_verdicts). Both tables start EMPTY: no backfill from
 * the DO store. CUTOVER EDGE: the live autopilot envelope resets to
 * defaults on first D1 cutover (kill switch OFF, limits default,
 * ordersToday 0, peakEquity null, running false) — the operator must
 * verify/re-apply the envelope after deploy.
 */
export const MIGRATION_0112_AUTOPILOT_HOME: DataMigration = {
  version: 112,
  name: "0112_autopilot_home",
  sql: d1MigrationSql(112),
};

/**
 * Migration 0113 — the DO-exit slice on D1 (#7195,
 * #6803 slice 8; renumbered from 0110 at rebase — main took
 * 0110/0111/0112 while this branch was built). Clean-slate cutover with zero historical
 * data migration: both tables start empty. `iaaa_claims` is
 * the atomic claim store (one row per (bucket, key) — the
 * single-flight lock for the broker-token renewal and the
 * payments/intake claims, moved off the DO ClaimPort; the
 * DO's live claims are not carried over, a claim lives at
 * most 120s). `iaaa_user_email_destinations` is the user
 * email destination store (one row per user login; the
 * destination a user set for delivery paths). The CREATEs
 * are idempotent.
 */
export const MIGRATION_0113_DO_EXIT: DataMigration = {
  version: 113,
  name: "0113_do_exit",
  sql: d1MigrationSql(113),
};
/**
 * Migration 0114 — complete the remaining DO-to-D1 moves (#6116).
 * Moved tables start empty; no rows are copied or backfilled from DO.
 */
export const MIGRATION_0114_DO_TO_D1_MOVES: DataMigration = {
  version: 114,
  name: "0114_do_to_d1_moves",
  sql: d1MigrationSql(114),
};

/**
 * Migration 0115 — D1 home for mas_reports (#7298 / #6116), completing the
 * 88-table DO-to-D1 schema normalization. Starts empty; no DO rows copied.
 */
export const MIGRATION_0115_MAS_REPORTS: DataMigration = {
  version: 115,
  name: "0115_mas_reports",
  sql: d1MigrationSql(115),
};

export const ALL_MIGRATIONS: DataMigration[] = [  MIGRATION_0001_AGENT_GOVERNANCE,
  MIGRATION_0002_AGENT_CHAINS_SCHEDULES,
  MIGRATION_0003_AGENT_SHARD_JOBS,
  MIGRATION_0004_AGENT_AUDIT_REPORTS,
  MIGRATION_0005_AGENT_MARKET_GRAPH,
  MIGRATION_0006_AGENT_TELEMETRY_CALIBRATION,
  MIGRATION_0007_COMMERCIAL_STORE,
  MIGRATION_0008_SUBSCRIPTIONS,
  MIGRATION_0009_JOURNAL,
  MIGRATION_0010_PAID_SUBMISSIONS,
  MIGRATION_0011_PRICE_CATALOGUE,
  MIGRATION_0012_NATIVE_LEDGER,
  MIGRATION_0013_SUBSCRIPTION_STRIPE_IDS,
  MIGRATION_0014_BILLING,
  MIGRATION_0015_LIFECYCLE_REFERRAL,
  MIGRATION_0016_AUDIT_POLICY,
  MIGRATION_0017_INTELLIGENCE_SUBSTRATE,
  MIGRATION_0018_REFUNDS,
  MIGRATION_0019_DATA_PROVIDER_PLATFORM,
  MIGRATION_0020_IV_HISTORY,
  MIGRATION_0021_MARKETPLACE,
  MIGRATION_0022_D1_REGULARIZATION,
  MIGRATION_0023_AGENT_MESH_TRACE_HOPS,
  MIGRATION_0024_AGENT_MESH_EVAL_RESULTS,
  MIGRATION_0025_AGENT_MESH_PROPOSALS,
  MIGRATION_0026_TENANT_AUTO_REFRESH,
  MIGRATION_0027_PRICE_CATALOGUE_APPROVAL,
  MIGRATION_0028_TENANT_PROVIDERS,
  MIGRATION_0029_PROOF_REDEMPTIONS,
  MIGRATION_0030_BILLING_CUSTOMERS,
  MIGRATION_0031_REFERRAL_ATTRIBUTION,
  MIGRATION_0032_STORE_OPERATORS,
  MIGRATION_0033_DEAD_LETTER_STORE,
  MIGRATION_0034_BREAKER_STATE,
  MIGRATION_0035_DIGEST_PASS,
  MIGRATION_0036_REFUND_POLICY_APPROVAL,
  MIGRATION_0037_CFPAY_CHANNEL,
  MIGRATION_0038_AGENT_SHARD_JOBS_WORKFLOW_RUN_ID,
  MIGRATION_0039_TENANT_CHANNELS,
  MIGRATION_0040_UNLIMITED_FREE_GRANT,
  MIGRATION_0041_PLAN_TRIAL_DAYS,
  MIGRATION_0042_ONBOARDING_STATE,
  MIGRATION_0043_FREE_RUN_COUNTER,
  MIGRATION_0044_FREE_RUN_ALLOWANCE_SEED,
  MIGRATION_0045_IV_HISTORY_BROKER,
  MIGRATION_0046_JOB_PIPELINE,
  MIGRATION_0047_JOB_RUN_RECORDS,
  MIGRATION_0048_TOP_UP_DRAFTS,
  MIGRATION_0049_PLAN_PRICE_APPROVAL,
  MIGRATION_0050_USER_PROFILES,
  MIGRATION_0051_JOB_ENRICHED_DATASETS,
  MIGRATION_0052_JOB_ANALYZED_DATASETS,
  MIGRATION_0053_PRODUCT_BUNDLES,
  MIGRATION_0054_APPROVED_FREE_QUOTA,
  MIGRATION_0055_APPROVED_FREE_QUOTA_SEED,
  MIGRATION_0056_JOB_GENERATED_DATASETS,
  MIGRATION_0057_JOB_DELIVERY_DATASETS,
  MIGRATION_0058_PRODUCT_VERSIONS,
  MIGRATION_0059_RUN_LEDGER,
  MIGRATION_0060_RUN_LEDGER_OWNER,
  MIGRATION_0061_JOB_PIPELINE_RUN_SCHEDULE_ID,
  MIGRATION_0062_OFFER_SUPPRESSIONS_RANK,
  MIGRATION_0063_RUNS_PACKS,
  MIGRATION_0064_FREE_ACCESS_GRANTS,
  MIGRATION_0065_JOB_PIPELINE_RUN_ASYNC_JOB_ID,
  MIGRATION_0066_REFERRAL_CODES,
  MIGRATION_0067_JOB_PIPELINE_RUN_WORKFLOW_INSTANCE_ID,
  MIGRATION_0068_USER_PROFILE_EMAIL,
  MIGRATION_0069_REFERRAL_EXPIRY,
  MIGRATION_0070_OTEL_CONFIG_OVERRIDES,
  MIGRATION_0071_JOB_PIPELINE_RUN_KIND,
  MIGRATION_0072_JOB_RUN_RECORDS_RUN_KIND,
  MIGRATION_0073_JOB_RUN_RECORDS_RECENT_IDX,
  MIGRATION_0074_JOB_PIPELINE_DEFINITION_VERSIONS,
  MIGRATION_0075_JOB_INSTANCE_DEFINITION_VERSION,
  MIGRATION_0076_JOB_RUN_DEFINITION_VERSION,
  MIGRATION_0077_USAGE_EVENTS_MIRROR,
  MIGRATION_0078_TENANT_TURN_STEP_TIMEOUT,
  MIGRATION_0079_TENANT_SLO_THRESHOLDS,
  MIGRATION_0080_SCREENER_TASK_ENTRIES,
  MIGRATION_0081_JOB_RUN_RECORDS_PROJECTION,
  MIGRATION_0082_REFERRAL_TRIAL_EXTENSION,
  MIGRATION_0083_JOB_STAGE_EVENTS,
  MIGRATION_0084_JOB_RUN_RECORDS_BINDING,
  MIGRATION_0085_NAV_PRESETS,
  MIGRATION_0086_JOB_RUN_RECORDS_OUTCOME_FACTS,
  MIGRATION_0087_NAV_ADMIN_CONFIG,
  MIGRATION_0088_IDP_ATTRIBUTES_PROFILE,
  MIGRATION_0089_MAS_EVENTS,
  MIGRATION_0090_JOB_INSTANCE_RUN_PROVENANCE,
  MIGRATION_0091_JOB_RUN_RECORD_PROVENANCE,
  MIGRATION_0092_UNIFIED_SCHEDULES_D1,
  MIGRATION_0093_JOB_RUN_RECORD_IDENTITIES,
  MIGRATION_0094_STRATEGY_CATALOG,
  MIGRATION_0095_MCP_SETTINGS_AND_JOBS,
  MIGRATION_0096_IAAA_SESSIONS,
  MIGRATION_0097_WORKFLOW_CLAIMS_AND_QUOTA,
  MIGRATION_0098_ACCOUNT_BINDINGS_D1,
  MIGRATION_0099_OPPORTUNITY_SCANS,
  MIGRATION_0100_DISCOVERY_RUNS,
  MIGRATION_0101_IAAA_MEMBERSHIPS,
  MIGRATION_0102_HUNT_RUN_RECORD_RULES_BARS,
  MIGRATION_0103_FEED_JOB_CONFIG,
  MIGRATION_0104_IAAA_AUDIT_EVENTS,
  MIGRATION_0105_IAAA_CREDENTIALS,
  MIGRATION_0106_IAAA_PROPOSALS,
  MIGRATION_0107_SYNTHESIZED_SOURCE,
  MIGRATION_0108_IAAA_QUOTAS,
  MIGRATION_0109_D1_REFERENTIAL_SPINE,
  MIGRATION_0110_REPORT_CONFIRMATIONS,
  MIGRATION_0111_TRADES,
  MIGRATION_0112_AUTOPILOT_HOME,
  MIGRATION_0113_DO_EXIT,
  MIGRATION_0114_DO_TO_D1_MOVES,
  MIGRATION_0115_MAS_REPORTS,
];

function splitStatements(sqlText: string): string[] {
  return sqlText
    .split(";")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

interface MigrationMarkerRow {
  version: number;
  name: string;
}

function migrationMarkerMismatchError(
  migration: DataMigration,
  recordedName: string,
): Error {
  return new Error(
    `Migration ${migration.version} is recorded in _migrations with a different name ("${recordedName}") than expected ("${migration.name}").`,
  );
}

async function readMigrationMarker(
  db: MigrationDb,
  migration: DataMigration,
): Promise<MigrationMarkerRow | undefined> {
  const rows = await db.all<MigrationMarkerRow>(sql`
    SELECT version, name FROM _migrations WHERE version = ${migration.version}
  `);
  return rows[0];
}

// #7249 — statement-level already-achieved skips.
//
// In the non-batch fallback path (see applyOneMigration), the runner
// executes a migration's statements one by one, NOT in a transaction,
// and writes the marker LAST. A half-applied migration
// (a statement failed, or two concurrent ensures raced — both read
// "not applied" and both ran the DDL, e.g. the pin run's
// "duplicate column name: tier_source" 3ms after the same statement
// succeeded) has no marker, so the next ensure re-runs every
// statement — and the non-idempotent shapes wedge the retry forever:
// a bare `ALTER TABLE … ADD COLUMN` (95 in the catalogue), a bare
// `ALTER TABLE … RENAME TO …` (29 — the live 0109 Schedules wedge),
// a bare `CREATE TABLE …` (the 0109 version-move recreates), a bare
// `DROP TABLE …` (28 — the version-move legacy drops), and the
// 0109 copy `INSERT INTO … SELECT … FROM <legacy>` (a re-run hits a
// UNIQUE violation on the already-copied rows). The header contract
// ("statements are all `IF NOT EXISTS` / `OR IGNORE` shaped, so a
// partial apply converges on retry") is false for these shapes.
//
// The fix is error-based, never a pre-check: a pre-check has a
// check-then-act race against a concurrent ensure (both see "column
// missing", both ALTER, one throws). Instead the statement is
// attempted, and on failure the runner verifies — against the live
// catalog — that the statement's effect already landed. Only then is
// it skipped; any other failure, or a verification that does not
// prove the effect, rethrows the original error. A statement is
// therefore never silently skipped, and a genuinely-failing
// statement still fails loudly on every retry until it is fixed.
// Single SQLite statements are atomic, so there is no partial-copy
// stuck state for the INSERT case: either all rows landed (skip) or
// none did (the INSERT runs cleanly).

const SAFE_IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;

function unquoteIdentifier(raw: string): string | null {
  const name = raw.replace(/^"|"$/g, "");
  return SAFE_IDENTIFIER.test(name) ? name : null;
}

async function tableExists(db: MigrationDb, table: string): Promise<boolean> {
  const rows = await db.all<{ name: string }>(sql`
    SELECT name FROM sqlite_master WHERE type = 'table' AND name = ${table}
  `);
  return rows.length > 0;
}

interface PragmaTableInfoRow {
  name: string;
  pk: number;
}

async function tableColumns(
  db: MigrationDb,
  table: string,
): Promise<PragmaTableInfoRow[]> {
  // PRAGMA takes no bound parameters: the table name is interpolated
  // only after the SAFE_IDENTIFIER check in unquoteIdentifier.
  return db.all<PragmaTableInfoRow>(
    sql.raw(`PRAGMA table_info("${table}")`),
  );
}

async function columnExists(
  db: MigrationDb,
  table: string,
  column: string,
): Promise<boolean> {
  const columns = await tableColumns(db, table);
  return columns.some((c) => c.name === column);
}

/**
 * True when a failed statement's effect is provably already in the
 * catalog. `errorMessage` is the message of the error the statement
 * threw. Never returns true on an unverifiable shape — the caller
 * then rethrows the original error.
 */
async function isAlreadyAchieved(
  db: MigrationDb,
  statement: string,
  errorMessage: string,
): Promise<boolean> {
  const normalized = statement.replace(/\s+/g, " ").trim();
  const lowerError = errorMessage.toLowerCase();
  try {
    const addColumn =
      /^ALTER TABLE\s+("?[A-Za-z_][A-Za-z0-9_]*"?)\s+ADD COLUMN\s+("?[A-Za-z_][A-Za-z0-9_]*"?)(?:\s|$)/i.exec(
        normalized,
      );
    if (addColumn) {
      const table = unquoteIdentifier(addColumn[1]);
      const column = unquoteIdentifier(addColumn[2]);
      if (!table || !column || !lowerError.includes("duplicate column")) {
        return false;
      }
      return columnExists(db, table, column);
    }
    const rename =
      /^ALTER TABLE\s+("?[A-Za-z_][A-Za-z0-9_]*"?)\s+RENAME TO\s+("?[A-Za-z_][A-Za-z0-9_]*"?)(?:\s|$)/i.exec(
        normalized,
      );
    if (rename) {
      const source = unquoteIdentifier(rename[1]);
      const target = unquoteIdentifier(rename[2]);
      // Two SQLite wordings for the same already-renamed state:
      // "no such table: <source>" (the source is gone) and "there
      // is already another table or index with this name: <target>"
      // (the legacy table is already there). The proof is that
      // EITHER name exists at check time — and the check is
      // race-free, because the version-move sequence never has
      // both names absent at once: initial (source present),
      // renamed (target present), recreated (both present), dropped
      // (source present). A throw-time verification would race: a
      // concurrent ensure can DROP the target between this
      // caller's throw and its check. Both-absent means the source
      // never existed at all — a real error, rethrown. (A
      // `<name>_legacy` target is created only by this migration's
      // own RENAME, so its existence means the rename landed.)
      if (
        !source ||
        !target ||
        (!lowerError.includes("no such table") &&
          !lowerError.includes("already another table or index with this name"))
      ) {
        return false;
      }
      return (
        (await tableExists(db, target)) || (await tableExists(db, source))
      );
    }
    const createTable =
      /^CREATE TABLE\s+(?:IF NOT EXISTS\s+)?("?[A-Za-z_][A-Za-z0-9_]*"?)\s*\(/i.exec(
        normalized,
      );
    if (createTable) {
      const table = unquoteIdentifier(createTable[1]);
      if (!table || !lowerError.includes("already exists")) return false;
      return tableExists(db, table);
    }
    const dropTable =
      /^DROP TABLE\s+(?:IF EXISTS\s+)?("?[A-Za-z_][A-Za-z0-9_]*"?)(?:\s|$)/i.exec(
        normalized,
      );
    if (dropTable) {
      const table = unquoteIdentifier(dropTable[1]);
      if (!table || !lowerError.includes("no such table")) return false;
      return !(await tableExists(db, table));
    }
    const copyInsert =
      /^INSERT INTO\s+("?[A-Za-z_][A-Za-z0-9_]*"?)\s*\(([^)]*)\)\s*SELECT\s+([A-Za-z0-9_,\s"]+)\s+FROM\s+("?[A-Za-z_][A-Za-z0-9_]*"?)\s*$/i.exec(
        normalized,
      );
    if (copyInsert) {
      const target = unquoteIdentifier(copyInsert[1]);
      const source = unquoteIdentifier(copyInsert[4]);
      const columns = copyInsert[2]
        .split(",")
        .map((c) => unquoteIdentifier(c.trim()))
        .filter((c): c is string => c !== null);
      const selected = copyInsert[3]
        .split(",")
        .map((c) => unquoteIdentifier(c.trim()))
        .filter((c): c is string => c !== null);
      if (
        !target ||
        !source ||
        columns.length === 0 ||
        columns.length !== selected.length
      ) {
        return false;
      }
      // The source table is gone: the version-move's DROP already
      // ran, and that DROP runs only after the copy in this same
      // migration (the `<name>_legacy` source is created only by
      // this migration's RENAME and dropped only by its DROP). A
      // concurrent ensure completed the copy; this caller's copy is
      // redundant. The target must exist — a missing target means
      // the CREATE never ran, which is a real failure, not a skip.
      if (
        lowerError.includes("no such table") &&
        lowerError.includes(source.toLowerCase())
      ) {
        return !(await tableExists(db, source)) && (await tableExists(db, target));
      }
      if (!lowerError.includes("unique constraint failed")) {
        return false;
      }
      // The copy is achieved when every source row is already in the
      // target, keyed on the target's single-column primary key (the
      // first listed column in every version-move copy). If the key
      // is not the PK, or the source lacks it, the effect is not
      // provable — rethrow.
      const key = columns[0];
      const targetColumns = await tableColumns(db, target);
      const pkColumns = targetColumns.filter((c) => c.pk !== 0);
      if (pkColumns.length !== 1 || pkColumns[0].name !== key) return false;
      if (!(await columnExists(db, source, key))) return false;
      const missing = await db.all<{ n: number }>(
        sql.raw(
          `SELECT COUNT(*) AS n FROM "${source}" WHERE "${key}" NOT IN (SELECT "${key}" FROM "${target}")`,
        ),
      );
      return (missing[0]?.n ?? -1) === 0;
    }
    return false;
  } catch {
    // A verification failure is not proof of achievement: rethrow the
    // original statement error.
    return false;
  }
}

async function runMigrationStatement(
  db: MigrationDb,
  statement: string,
): Promise<void> {
  try {
    await db.run(sql.raw(statement));
  } catch (err) {
    // Drizzle wraps the SQLite error: the wrapper message is only
    // "Failed query: <sql>" and the reason ("duplicate column
    // name: …", "no such table: …") lives in `cause`. The
    // already-achieved check matches on the reason, so walk the
    // cause chain — matching on the wrapper message alone would
    // rethrow every convergent retry (and the floating ensure that
    // triggered it surfaces as an unhandled rejection).
    const messages: string[] = [];
    let current: unknown = err;
    while (current instanceof Error && messages.length < 5) {
      messages.push(current.message);
      current = (current as { cause?: unknown }).cause;
    }
    if (messages.length === 0) messages.push(String(err));
    if (await isAlreadyAchieved(db, statement, messages.join("\n"))) return;
    throw err;
  }
}

/**
 * Insert a migration's `_migrations` marker row (commit marker LAST).
 * A concurrent ensure may have won the PRIMARY KEY race after this
 * caller's initial read. Verify the winning row before treating that
 * loss as "already applied": no row means this insert failed for
 * another reason, and a row under another name is bookkeeping drift,
 * not this migration.
 */
async function recordMigrationMarker(
  db: MigrationDb,
  migration: DataMigration,
  nowMs: number,
): Promise<void> {
  let markerError: unknown;
  let markerInserted = true;
  try {
    await db.run(sql`
      INSERT INTO _migrations (version, name, applied_at_ms)
      VALUES (${migration.version}, ${migration.name}, ${nowMs})
    `);
  } catch (err) {
    markerInserted = false;
    markerError = err;
  }
  if (!markerInserted) {
    const recorded = await readMigrationMarker(db, migration);
    if (!recorded) throw markerError;
    if (recorded.name !== migration.name) {
      throw migrationMarkerMismatchError(migration, recorded.name);
    }
  }
}

/** Minimal raw-client surface the atomic batch needs (D1Database). */
interface RawBatchClient {
  prepare(sqlText: string): {
    bind(...params: unknown[]): { run(): Promise<unknown> };
  };
  batch(statements: Array<{ run(): Promise<unknown> }>): Promise<unknown[]>;
}

/**
 * The db's raw client when it can batch, else undefined. `db.$client`
 * is the raw binding every wrapper around it shares (see the finally
 * in applyMigrations); a db that never went through the wrapper — or
 * whose raw client has no batch (node:sqlite test doubles) — simply
 * has no batch path, and the caller falls back to the statement loop.
 *
 * The capability check MUST run against the RAW binding, not the
 * client as seen: the query-logger Proxy synthesizes `batch` (its get
 * trap returns a wrapper that calls `target.batch`), so a duck-type
 * check on the wrapped client passes even when the underlying binding
 * has no batch at all — and the call then throws `target.batch is not
 * a function` (the resource-goals schedule adapter's minimal D1
 * stand-in, #7245 shard 1). The logger registers every proxy it builds
 * in the FK-key registry, so `resolveD1ForeignKeysKey` recovers the raw
 * binding; an unregistered client resolves to itself. The WRAPPED
 * client is still what is returned (and used): its batch unwraps the
 * logger's statements and forwards to the real batch.
 */
function batchClientFor(db: MigrationDb): RawBatchClient | undefined {
  const raw = (db as unknown as { $client?: unknown }).$client;
  if (!raw || typeof raw !== "object") return undefined;
  const target = resolveD1ForeignKeysKey(raw) as Partial<RawBatchClient>;
  if (typeof target.prepare !== "function" || typeof target.batch !== "function") {
    return undefined;
  }
  return raw as RawBatchClient;
}

/** Statements per atomic batch chunk (#7245 — stays within D1's batch limits). Shared with the recreate D1 leg (#7284): one definition for the D1 batch limit, reused by both batching paths. */
export const MIGRATION_BATCH_CHUNK_SIZE = 50;

/**
 * Apply one unrecorded migration. When the db exposes the raw client's
 * batch, the migration's statements (+ the marker insert, last) run as
 * chunked atomic batches: a batch failure rolls back its whole chunk,
 * so the migration can never be left half-applied inside a chunk. Any
 * failure is checked against the marker first — a concurrent ensure may
 * have applied the migration while this caller was running, in which
 * case the failure is the winner's commit, not a defect. Without a
 * batch-capable client the statement loop runs instead, unchanged.
 */
async function applyOneMigration(
  db: MigrationDb,
  migration: DataMigration,
  nowMs: number,
): Promise<void> {
  const statements = splitStatements(migration.sql);
  const client = batchClientFor(db);
  if (!client) {
    for (const statement of statements) {
      // #7249: a statement whose effect already landed (half-applied
      // migration, or a concurrent ensure racing the same DDL) is
      // skipped after catalog verification — see
      // runMigrationStatement / isAlreadyAchieved above.
      await runMigrationStatement(db, statement);
    }
    await recordMigrationMarker(db, migration, nowMs);
    return;
  }
  try {
    const chunks: string[][] = [];
    for (let i = 0; i < statements.length; i += MIGRATION_BATCH_CHUNK_SIZE) {
      chunks.push(statements.slice(i, i + MIGRATION_BATCH_CHUNK_SIZE));
    }
    for (let c = 0; c < chunks.length; c++) {
      const chunk = chunks[c];
      const isLast = c === chunks.length - 1;
      const markerSql =
        "INSERT INTO _migrations (version, name, applied_at_ms) VALUES (?, ?, ?)";
      let prepared: Array<{ run(): Promise<unknown> }>;
      try {
        prepared = chunk.map((s) => client.prepare(s).bind());
        if (isLast) {
          prepared.push(client.prepare(markerSql).bind(migration.version, migration.name, nowMs));
        }
      } catch {
        // This client's prepare validates against the current schema
        // (node:sqlite test doubles do; D1 does not): a statement
        // later in the chunk names an object an earlier statement in
        // the same chunk creates (e.g. 0094's CREATE INDEX on a table
        // its own CREATE TABLE just made), so the chunk cannot be
        // pre-prepared. Nothing has executed yet — prepare each
        // statement at execution time instead, inside the SAME atomic
        // batch, so a failure still rolls the whole chunk back. (This
        // path cannot trigger on D1, whose prepare never validates;
        // it exists for the eager-validating clients. A genuinely
        // invalid statement still fails — at execution, inside the
        // batch — exactly as it would have at preparation.)
        const lazy = (sqlText: string, params: unknown[] = []) => ({
          async run(): Promise<unknown> {
            return client.prepare(sqlText).bind(...params).run();
          },
        });
        prepared = chunk.map((s) => lazy(s));
        if (isLast) {
          prepared.push(lazy(markerSql, [migration.version, migration.name, nowMs]));
        }
      }
      await client.batch(prepared);
    }
    if (chunks.length === 0) {
      await recordMigrationMarker(db, migration, nowMs);
    }
  } catch (error) {
    const recorded = await readMigrationMarker(db, migration);
    if (recorded) {
      if (recorded.name !== migration.name) {
        throw migrationMarkerMismatchError(migration, recorded.name);
      }
      return;
    }
    throw error;
  }
}

/** Apply every unapplied migration in version order. Idempotent. */
export async function applyMigrations(
  db: MigrationDb,
  migrations: DataMigration[],
  nowMs: number = Date.now(),
): Promise<number[]> {
  // S1 (#6115) — FK enforcement OFF for the migration itself: a
  // re-create must not trip on the constraints it is declaring (its
  // copy-INSERT references parents the migration has not seeded
  // yet — e.g. 0109's version-moves copy names users the empty
  // masters do not hold). Cloudflare D1 defaults foreign_keys OFF,
  // but node:sqlite (the test double) defaults it ON, so the
  // default cannot be assumed: state it. The query gate (§2 rule 4)
  // is what turns enforcement ON for normal writes, per the flag —
  // never this runner, and never this pragma.
  //
  // The gate memo is reset in the finally: the gate issues PRAGMA ON
  // once per binding (memoized), so a bare OFF here would silently
  // leave enforcement off for the rest of the session even with the
  // flag ON — enforcement would depend on whether an env-created db
  // happened to query before the migration ran. The reset makes the
  // next normal write re-evaluate the flag and re-issue ON. The OFF
  // itself is NOT restored: after a migration the session is OFF
  // until the next gated write, which is exactly D1's default and
  // what the flag-OFF contract requires (a bare restore of the
  // pre-migration state would re-introduce node:sqlite's default-ON).
  await db.run(sql.raw("PRAGMA foreign_keys = OFF"));
  try {
    // D5e — the marker table is created on EVERY call, exactly as
    // the old statement loop did: it is the ensure's DDL probe. A
    // DB that cannot create it fails the ensure loudly instead of
    // the fast path below silently returning "already applied" on a
    // read-only or broken connection. The identity ensure pin
    // (tests/identity_coded_outcomes_3335.test.ts) depends on this:
    // a CREATE TABLE failure at route time must surface as 503.
    await db.run(sql`
      CREATE TABLE IF NOT EXISTS _migrations (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at_ms INTEGER NOT NULL
      )
    `);
    // #7245 — double-checked locking. The batch path holds a
    // transaction across awaits, so concurrent ensures on one
    // connection must serialize when there is work to do
    // (D1QuotaPort runs three ensures concurrently over three
    // handles on the same binding — the second BEGIN threw
    // "cannot start a transaction within a transaction"). But
    // serializing EVERY call is a bottleneck of its own: the
    // Data Providers panel builds a fresh pipeline control per
    // job per door list, and one GET /data-providers issues
    // ~1,000 ensure calls on one binding — serializing the
    // already-applied case turned a 2.9s route into 11.3s (the
    // 25s test timeout in shard 2). Marker reads are plain
    // autocommit SELECTs, safe under concurrency exactly as in
    // the old statement loop, so the hot path skips the lock:
    // a lock-free scan first, and the lock only when a marker
    // is missing (or unreadable — a fresh DB has no _migrations
    // table yet). The inner loop re-checks the markers under
    // the lock, so a caller that waited while another applied
    // the migration still skips it instead of re-applying.
    const client = (db as unknown as { $client?: object }).$client ?? db;
    const bindingKey = resolveD1ForeignKeysKey(client as object);
    if (!(await hasUnappliedMigrations(db, migrations))) {
      return [];
    }
    // One lock per RAW binding (see withBindingLock): the key
    // is the FK-registry resolution of db.$client — the same
    // object every wrapper around one binding shares — so those
    // three handles serialize onto one lock; a db with no
    // $client falls back to itself.
    const applied = await withBindingLock(bindingKey, () =>
      applyMigrationsInner(db, migrations, nowMs),
    );
    return applied;
  } finally {
    // Forget the gate memo for this binding (see the S1 comment
    // above): the next gated write re-evaluates the flag and
    // re-issues PRAGMA ON if it is ON. `db.$client` is a wrapped
    // binding the gate is registered against, so it resolves to
    // the raw binding every wrapper around it shares; a db that
    // never went through the wrapper simply has no memo to
    // forget, and the fallback keeps the call total.
    const client = (db as unknown as { $client?: object }).$client ?? db;
    resetD1ForeignKeysGate(resolveD1ForeignKeysKey(client as object));
  }
}

/**
 * Lock-free scan: true when any requested migration still needs
 * work. A missing marker, an unreadable marker (a fresh DB has
 * no `_migrations` table yet — the read throws), or a name
 * mismatch all count as "needs work": the locked path re-does
 * the reads and surfaces the real outcome (creates the table,
 * applies the migration, or throws the mismatch), so this scan
 * never masks an error — it only decides whether the lock is
 * needed at all.
 */
async function hasUnappliedMigrations(
  db: MigrationDb,
  migrations: DataMigration[],
): Promise<boolean> {
  for (const migration of [...migrations].sort((a, b) => a.version - b.version)) {
    let existing: MigrationMarkerRow | undefined;
    try {
      existing = await readMigrationMarker(db, migration);
    } catch {
      return true;
    }
    if (!existing || existing.name !== migration.name) {
      return true;
    }
  }
  return false;
}

/**
 * Per-binding promise-chain lock (#7245). Several ensures share
 * one connection and must serialize when they hold a transaction
 * or converge shared state: `applyMigrations` holds BEGIN…COMMIT
 * across awaits (a second BEGIN throws "cannot start a
 * transaction within a transaction"), and the pipeline ensures
 * converge the same stored definitions (concurrent first-round
 * ensures redundantly re-define every job). One lock per raw
 * binding serializes the critical section on that connection.
 * The lock is a promise chain (no new dependency, no polling):
 * each call awaits its predecessor, runs, and releases in a
 * finally, so a failure never wedges the chain; a predecessor's
 * rejection is swallowed by the gate so it never poisons the
 * next waiter. Callers resolve the key the same way (the
 * FK-registry resolution of the binding, or the binding
 * itself) so handles over one binding share one lock.
 */
const bindingLocks = new WeakMap<object, Promise<void>>();

async function withBindingLock<T>(key: object, run: () => Promise<T>): Promise<T> {
  const prev = bindingLocks.get(key);
  const gate = (prev ?? Promise.resolve()).then(
    () => undefined,
    () => undefined,
  );
  let release!: () => void;
  const mine = new Promise<void>((resolve) => {
    release = resolve;
  });
  bindingLocks.set(key, gate.then(() => mine));
  await gate;
  try {
    return await run();
  } finally {
    release();
  }
}

async function applyMigrationsInner(
  db: MigrationDb,
  migrations: DataMigration[],
  nowMs: number = Date.now(),
): Promise<number[]> {
  // The PRAGMA + marker-table CREATE run in applyMigrations (the
  // outer call) on every call, before the fast-path scan — this
  // inner loop only applies unapplied migrations, under the lock.
  const applied: number[] = [];
  for (const migration of [...migrations].sort((a, b) => a.version - b.version)) {
      const existing = await readMigrationMarker(db, migration);
      if (existing) {
        if (existing.name !== migration.name) {
          throw migrationMarkerMismatchError(migration, existing.name);
        }
        continue;
      }
      // #7245 — 0109 is not resumable by retry (see the header): a
      // partial 0109 apply must be reconciled, not re-run. Complete
      // the spine from whatever partial state exists; when the spine
      // is complete, record the marker and treat 0109 as applied.
      // When it is still incomplete (the reconciler cannot converge
      // it — e.g. a state it refuses to guess), fall through to the
      // plain application below, which fails loudly as before.
      if (migration.version === REFERENTIAL_SPINE_MIGRATION_VERSION) {
        await reconcileReferentialSpine(db);
        if (await isReferentialSpineComplete(db)) {
          await recordMigrationMarker(db, migration, nowMs);
          applied.push(migration.version);
          continue;
        }
      }
      try {
        await applyOneMigration(db, migration, nowMs);
      } catch (error) {
        // A concurrent ensure may have applied this migration while
        // this caller was running its statements (the winner's commit
        // makes this caller's redundant statements fail — e.g. a
        // duplicate ADD COLUMN). Verify the marker before treating
        // the failure as real: a recorded row under this migration's
        // name means the migration IS applied, whoever applied it.
        const recorded = await readMigrationMarker(db, migration);
        if (recorded) {
          if (recorded.name !== migration.name) {
            throw migrationMarkerMismatchError(migration, recorded.name);
          }
          continue;
        }
        throw error;
      }
      applied.push(migration.version);
  }
  return applied;
}

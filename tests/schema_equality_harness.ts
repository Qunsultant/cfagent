/**
 * #4282 P4 — test-side harness for the all-planes equality pin and the
 * recreate + tenant-isolation suite.
 *
 * This is TEST code, not a production module: it composes the P0
 * substrate (catalogue, executor, equality harness, recreate planner)
 * into the recreate-runner contract P5 will wire into production.
 * Nothing here executes against a real database — the clean instance
 * is a fresh InMemorySchemaInstance per run (the P0 harness; the repo
 * test harness has no real SQLite).
 *
 * Combined catalogue: D1 + DO + ORM + remainder entries in plane
 * order, 874 entries, resolving to 885 statements (the mas_reports
 * generic ALTER expands to 11 pairs, the confirmations generic ALTER
 * to 2 — the pairs come from the frozen P3 base captures, the same
 * ground truth the P3 suite uses).
 *
 * Combined-run order (proven by the P4 probe; the P3 rule applied
 * across planes): base CREATEs first, then ALTER reconciliation /
 * DROPs, then indexes, then seeds. The order is load-bearing: the
 * P0 planner's catalogue order runs the remainder DROP after the DO
 * CREATE UNIQUE INDEX and silently loses idx_mas_reports_generation
 * (characterized in schema_equality_all_planes.test.ts; P5 must adopt
 * this phased order in the production planner).
 *
 * Report counting: the P0 RecreateReport is code-level, but a
 * parameterized entry expanded to N pairs executes N statements. The
 * runner's report keeps the P0 shape and counts RESOLVED statements
 * (a code appears once per pair it executed), so "zero statements
 * executed" is literal. P5's production runner must adopt the
 * resolved-statement report (or expand parameterized entries into
 * distinct steps at plan time).
 *
 * Uncreatable layers: the caller supplies them (P0 rule — the list
 * stays a deployment fact, not a component constant). The two layers
 * here are the survey's: the Vectorize index (no re-index flow) and
 * the R2 corpus (seed documents, not SQL).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { D1_CATALOGUE_ENTRIES } from "../src/data/schemaComponent/d1Catalogue";
import { DO_CATALOGUE_ENTRIES } from "../src/data/schemaComponent/doCatalogue";
import { ORM_CATALOGUE_ENTRIES } from "../src/data/schemaComponent/ormCatalogue";
import { REMAINDER_CATALOGUE_ENTRIES } from "../src/data/schemaComponent/remainderCatalogue";
import { createCatalogue } from "../src/data/schemaComponent/catalogue";
import type { SchemaCatalogue } from "../src/data/schemaComponent/catalogue";
import type { CatalogueEntry } from "../src/data/schemaComponent/catalogueTypes";
import {
  executeStatement,
  resolveStatementText,
  type SqlExecutor,
} from "../src/data/schemaComponent/executor";
import { createSchemaError, SchemaErrorCode } from "../src/data/schemaComponent/schemaErrors";
import {
  diffSchema,
  InMemorySchemaInstance,
  isEmptyDiff,
  type SchemaModel,
} from "../src/data/schemaComponent/equalityHarness";
import type { UncreatableLayer } from "../src/data/schemaComponent/recreatePlanner";
import {
  legOfEntry,
  renameTarget,
  type RecreateLeg,
} from "../src/data/schemaComponent/recreateRunner";

const HERE = path.dirname(fileURLToPath(import.meta.url));

/** sha256 of tests/schema_component_combined_expected_model.json as seeded. */
/** Issue #5229 (migration 0069) re-seeds it: agent_referral_rules gains expiry_period_ms. */
/** Issue #5175 slice 2 re-seeds it: mas_runs + mas_run_aliases + 1 index. */
/** Issue #5086 (migration 0070) re-seeds it: otel_config_overrides table added. */
/** Issue #4767 re-seeds it (renumbered 0071/0072 at ship time): run_kind +
 *  run_origin_id on job_pipeline_instances, kind + origin_run_id on
 *  job_run_records. Merged sha recomputed from the merged fixture file
 *  (sha256 of the file bytes, CRLF-normalized). */
/** Issue #3185 (stamp slice) re-seeds it: tenant_id on usage_events + idx_usage_events_tenant. */
/** Issue #3185 (bridge slice) re-seeds it: agent_usage_events mirror table + 2 indexes. */
/** Issue #5423 (migration 0078) re-seeds it: turn_step_timeout_ms on agent_tenant_settings. */
/** Issue #5425 (migration 0079) re-seeds it: SLO threshold columns on agent_tenant_settings. */
/** Issue #6072 (migration 0080) re-seeds it: agent_screener_task_entries table added. */
/** Issue #6099 (migration 0081) re-seeds it: tenant_id + projected_at_ms on job_run_records + the unique identity index. */
/** Issue #6141 (migration 0082) re-seeds it: referral trial-extension rule columns + agent_referral_trial_extensions table + 2 indexes. */
/** Issue #6167 re-seeds it: host_version on mas_async_jobs (remainder ALTER). */
/** Issue #5102 (F5 of #5094) re-seeds it: the binding tuple moves
 *  from the DO-plane tail to the D1-plane position on
 *  job_run_records (migration 0084 owns the columns now) +
 *  the job_run_records_binding_idx index. */
/** #6151 S3 (migration 0085) re-seeds it: agent_nav_presets +
 *  agent_nav_preset_state + 2 indexes. */
/** Issue #6100 re-seeds it: 5 mas_events envelope columns + 4 indexes. */
/** #6151 S4 (migration 0087) re-seeds it: agent_nav_tenant_allowances +
 *  agent_nav_user_allowlists + agent_nav_persona_defaults + 1 index.
 *  #5160 (migration 0088) re-seeds it: agent_user_profiles rebuilt
 *  with the (internal_user_id, tenant_id) key + the
 *  agent_identity_attribute_index table + 1 unique index. */
/** #6101 re-seeds it: migration 0093 adds the job_run_records identity
 *  columns (platform_id, user_id, session_id, correlation_id, trace_id)
 *  and DROPs agent_tenant_projection_carriers (the #6101 fix round also
 *  removes the dead carriers CREATE leg from the catalogue). */
/** #6604 re-seeds it: migration 0094 adds the stock strategy catalog
 *  (strategies + strategy_versions + strategy_usage tables + 3
 *  indexes). */
/** #6768 (Epic #6765, migration 0095) re-seeds it: agent_mcp_settings +
 *  agent_mcp_jobs + 2 indexes. */
/** #6837 (Sessions family, migration 0096) re-seeds it: iaaa_sessions +
 *  iaaa_identity_bindings + iaaa_identity_aliases +
 *  iaaa_user_login_counts + 3 indexes. */
/** #6699 (migration 0097) re-seeds it: D1 delivery-claims and quota
 *  tables (already in the combined union) + the quota scope index. */
/** #6874 (migration 0098) re-seeds it: account_bindings +
 *  account_binding_registries tables. */
/** #7036 (Memberships family, migration 0101) re-seeds it:
 *  iaaa_memberships + iaaa_genesis_markers + 2 indexes. */
/** #6734 (migration 0102) re-seeds it: rules_json, bars_as_of, and
 *  bars_stale on job_run_records. */
/** #6799 (migration 0103, renumbered from 0099 at re-push) re-seeds it: agent_feed_job_config table. */
/** #7080 (Audit family, migration 0104) re-seeds it:
 *  iaaa_audit_events + 3 indexes. The table already lived in
 *  the union via the DO plane (new overlap, not a new table);
 *  the 3 indexes are D1-only. Re-seeded via computeCombinedUnion
 *  — this also re-aligns mas_opportunity_scans /
 *  mas_discovery_runs to their D1-plane positions, which #6926's
 *  hand-merged re-seed had left at their pre-D1 positions. */
/** #7126 (Credentials family, migration 0105) re-seeds it:
 *  iaaa_service_tokens + iaaa_api_keys + iaaa_broker_tokens +
 *  iaaa_agent_access + 5 indexes. All four tables and all five
 *  indexes are D1-only (no new overlap). Re-seeded via
 *  computeCombinedUnion. */
/** #7143 (Proposals family, migration 0106) re-seeds it:
 *  iaaa_grant_proposals + iaaa_access_requests +
 *  iaaa_bootstrap_proposals + iaaa_policy_proposals +
 *  iaaa_permission_denials + 8 indexes. All five tables and
 *  all eight indexes are D1-only (no new overlap). Re-seeded
 *  via computeCombinedUnion. */
/** #7167 (Synthesized source home, migration 0107) re-seeds it:
 *  agent_synthesized_source + 2 indexes. The table and both
 *  indexes are D1-only (no new overlap). Re-seeded
 *  via computeCombinedUnion. */
/** #7173 (Quotas family, migration 0108) re-seeds it:
 *  iaaa_user_quotas. The table is D1-only (no new overlap).
 *  Re-seeded via computeCombinedUnion. */
/** #6115 (D1 referential spine, migration 0109) re-seeds it:
 *  6 new identity-master tables (platforms, tenants, users,
 *  agent_chain_identities, agent_report_identities,
 *  product_versions) + 40 new FK indexes + FK constraints on the
 *  26 re-created tables (53 REFERENCES). No new overlap (all six
 *  tables and all forty indexes are D1-only). Re-seeded via
 *  computeCombinedUnion.
 *  #7146 (migration 0110) re-seeds it: mas_report_confirmations +
 *  2 indexes. The table already lived in the union via the DO
 *  plane, so the table count is unchanged at 221; the 2 indexes
 *  are D1-only (no new overlap), indexes 188 → 190. Re-seeded
 *  via computeCombinedUnion — this also re-aligns
 *  mas_report_confirmations to its D1-plane position, which the
 *  previous hand-merged seed had left at its DO-plane position. */
/** #7221 (trade drafts home, migration 0111) re-seeds it:
 *  mas_trades + 2 indexes. The table already lived in the union
 *  via the ORM plane (and the remainder plane), so the table count
 *  is unchanged at 221; the 2 indexes are D1-only, indexes
 *  190 → 192. No new overlap: mas_trades already overlapped
 *  ORM ∩ remainder, so overlapTables stays 27. Re-seeded
 *  via computeCombinedUnion — this also re-aligns
 *  mas_report_confirmations to its D1-plane position, which the
 *  #7146 hand-merged seed had left at its DO-plane position.
 *  #7221 re-seeds the fixture sha256 below. */
/** #7195 (DO-exit, migration 0113) re-seeds it: iaaa_claims +
 *  iaaa_user_email_destinations + 1 index. Both tables and the
 *  index are D1-only (no new overlap). Re-seeded via
 *  computeCombinedUnion. */
/** #6116 (migration 0114) adds 65 D1 schema homes for tables already
 *  represented on the DO/ORM/remainder planes. It adds 59 new
 *  cross-plane overlaps and no new tables or indexes to the combined
 *  union. Re-seeded via computeCombinedUnion. */
/** #7380 (migration 0116) re-seeds it: iaaa_mail_suppressions. The
 *  table is D1-only (no new overlap). Re-seeded via
 *  computeCombinedUnion. */
/** #7320 S2 (migration 0003) re-seeds it: schedule_tick_history +
 *  1 index. The table is D1-only (no new overlap). Re-seeded via
 *  computeCombinedUnion. */
/** #7381 (migration 0117) re-seeds it: iaaa_privacy_preferences. The
 *  table is D1-only (no new overlap). Re-seeded via
 *  computeCombinedUnion. Merged sha recomputed from the merged fixture
 *  file (sha256 of the file bytes, CRLF-normalized). */
/** #6117 (S3 key atomization) re-seeds it: the five encoded keys
 *  become composite PKs (agent_price_catalogue, job_pipeline_artifacts,
 *  job_pipeline_definition_versions, job_pipeline_instances,
 *  mas_delivery_claims) across the D1/DO/remainder planes, and the two
 *  indexes the new PKs subsume are dropped
 *  (agent_price_catalogue_product_segment_version_idx,
 *  idx_job_pipeline_artifacts_run). Re-seeded via computeCombinedUnion.
 *  Merged sha recomputed from the merged fixture file (sha256 of the
 *  file bytes, CRLF-normalized). */
/** #7481 (migration 0005) re-seeds it: agent_schedule_loop_settings.
 *  The table is D1-only (no new overlap). Re-seeded via
 *  computeCombinedUnion. #7402 S3 (migration 0008) re-seeds it:
 *  the broker column on mas_strategy_profiles only (no new table;
 *  no data migration). Re-seeded via computeCombinedUnion.
 *  #7424 (migration 0010) re-seeds it: schedule_watchdog_first_seen +
 *  goal_firing_markers. Both tables are D1-only (no new overlap).
 *  Re-seeded via computeCombinedUnion. #6118 (S4 join tables,
 *  migration 0011) re-seeds it: the three join tables
 *  (agent_bundle_members, agent_calibration_falsifying_outcomes,
 *  agent_bulk_move_targets) and their three reverse indexes join the
 *  D1 plane; the three JSON FK columns leave the parent tables.
 *  D1 tables 228 → 231, D1 indexes 156 → 159; combined 229 → 232
 *  tables, 192 → 195 indexes. Re-seeded via computeCombinedUnion.
 *  #7385 (SessionQuota exit, timestamp migration) re-seeds it: six
 *  D1 tables (social_briefs, social_drafts, social_pending_approvals,
 *  social_pipeline_runs, iaaa_slack_principal_links,
 *  data_lifecycle_recreate_reports), no new indexes. D1 tables
 *  231 → 237; combined 232 → 238 tables, indexes unchanged.
 *  Merged sha recomputed from the merged fixture file (sha256 of the
 *  file bytes, LF-normalized — see fixtureSha256 in
 *  schema_equality_all_planes.test.ts). */
/** Union re-entry (2026-12-24) re-seeds it: #7853 tik_goals +
 * tik_goal_provenance + 2 indexes join the D1 plane; #7530
 * stock_copilot mode/critic columns join the D1 fixture (already
 * in the union via DO). #8015 preset scope/cloned_from are NOT
 * journaled (CTO ruling), so they do not enter the catalogue.
 * D1 tables 240 → 242, D1 indexes 163 → 165; combined
 * 241 → 243 tables, 199 → 201 indexes. Re-seeded via
 * computeCombinedUnion. Merged
 * sha recomputed from the merged fixture file (sha256 of the file
 * bytes, LF-normalized). */
/** #7894 (migration 20261217144600) re-seeds it:
 *  unified_schedule_settings. #7895 (migration 20261218001338)
 *  re-seeds it: research_tasks + research_task_history + 4 indexes.
 *  All three tables and all four indexes are D1-only (no new
 *  overlap). D1 tables 237 → 240, D1 indexes 159 → 163; combined
 *  238 → 241 tables, 195 → 199 indexes. Re-seeded via
 *  computeCombinedUnion. Merged sha recomputed from the merged
 *  fixture file (sha256 of the file bytes, LF-normalized). */
/** #8572 re-conform: fixture JSON prettier-formatted (SupraOps QA); sha recomputed, model unchanged. */
/** #8572 re-conform onto eneo_s8 (#6128): typed agent_billing_policy
 *  + periods/dunning/stripe_prices + agent_subscription_plan_features,
 *  features_json dropped. D1 tables 242 → 246; combined 243 → 247
 *  tables, indexes unchanged. Re-seeded via computeCombinedUnion. */
/** #7827 (migration 20261225235900) re-seeds it: seed_hash /
 *  seed_version / operator_modified provenance columns on the 14
 *  seed-area tables. Tables/indexes unchanged (247 / 201).
 *  Re-seeded via computeCombinedUnion; sha recomputed. */
export const COMBINED_FIXTURE_SHA256 =
  "aaeabb4958dbb5e7abf0606299225d52aada1323eb5bb8c70a13d8e9f092ad32";
/** All four planes' entries in plane order: D1, DO, ORM, remainder. */
export const COMBINED_CATALOGUE_ENTRIES: CatalogueEntry[] = [
  ...D1_CATALOGUE_ENTRIES,
  ...DO_CATALOGUE_ENTRIES,
  ...ORM_CATALOGUE_ENTRIES,
  ...REMAINDER_CATALOGUE_ENTRIES,
];

export function buildCombinedCatalogue(): SchemaCatalogue {
  const catalogue = createCatalogue();
  for (const entry of COMBINED_CATALOGUE_ENTRIES) {
    catalogue.register(entry);
  }
  return catalogue;
}

export function combinedExpectedModel(): SchemaModel {
  return JSON.parse(
    readFileSync(path.join(HERE, "schema_component_combined_expected_model.json"), "utf8"),
  ) as SchemaModel;
}

export type PlaneName = "d1" | "do" | "orm" | "remainder";

export function perPlaneExpectedModel(plane: PlaneName): SchemaModel {
  return JSON.parse(
    readFileSync(path.join(HERE, `schema_component_${plane}_expected_model.json`), "utf8"),
  ) as SchemaModel;
}

interface BaseCapture {
  adapter: string;
  queries: string[];
}

function baseCaptures(): BaseCapture[] {
  return (
    JSON.parse(readFileSync(path.join(HERE, "schema_component_p3_base_sql.json"), "utf8")) as {
      captures: BaseCapture[];
    }
  ).captures;
}

/**
 * The (column, type) pairs a generic ALTER reconciles, read from the
 * frozen P3 base captures — the same ground truth the P3 suite uses.
 * (Pair-parsing logic copied from the P3 suite; this helper is its
 * single home for the P4 suites.)
 */
function parsePairs(adapter: string): [string, string][] {
  const capture = baseCaptures().find((c) => c.adapter === adapter)!;
  const seen = new Set<string>();
  const pairs: [string, string][] = [];
  for (const q of capture.queries) {
    if (!q.trim().startsWith("ALTER TABLE")) continue;
    const m = q.match(/ADD COLUMN\s+([a-z0-9_]+)\s+(.+)$/i);
    if (!m) continue;
    const key = `${m[1]}|${m[2].trim()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    pairs.push([m[1], m[2].trim()]);
  }
  return pairs;
}

export interface ResolvedStep {
  code: string;
  params: Record<string, string>;
  /** Position in the resolved run (0-based). */
  order: number;
}

/**
 * Resolve the combined catalogue to its executed statements, in the
 * phased order: CREATEs, then ALTERs/DROPs, then indexes, then seeds.
 * A parameterized entry resolves to one step per parameter set (the
 * two generic ALTERs expand to their reconciled pairs). Fail-closed:
 * an unclassified schema entry or an unknown parameterized form
 * throws instead of being silently skipped.
 */
export function resolveCombinedSteps(): ResolvedStep[] {
  const reportPairs = parsePairs("CanonicalReportEnsure");
  const confirmPairs = parsePairs("ReportConfirmationEnsure");
  const phaseOf = (entry: CatalogueEntry): number => {
    if (entry.kind === "seed") return 3;
    const sql = entry.statement.trim();
    if (/^CREATE TABLE/i.test(sql)) return 0;
    if (/^(ALTER TABLE|DROP TABLE|DROP INDEX)/i.test(sql)) return 1;
    if (/^CREATE (UNIQUE )?INDEX/i.test(sql)) return 2;
    throw new Error(
      `P4 harness: entry ${entry.code} matches no recreate phase: ${sql.slice(0, 80)}`,
    );
  };
  const paramSets = (entry: CatalogueEntry): Record<string, string>[] => {
    if (entry.form !== "parameterized") return [{}];
    if (entry.code === "seed.route.orchestrator_migration.insert_or_replace") {
      // DML seed: model-inert in the harness. Resolved with the
      // representative call-site values the P3 suite pins
      // (routes/orchestratorMigration assembles table/cols/placeholders
      // per migration payload); the values cannot change the model.
      return [{ table: "mas_reports", cols: "id, title", placeholders: "?, ?" }];
    }
    if (entry.code === "schema.do.mas_report_confirmations.alter_table_add_column") {
      return confirmPairs.map(([column, type]) => ({ column, type }));
    }
    if (entry.code === "schema.do.mas_reports.alter_table_add_column") {
      return reportPairs.map(([column, type]) => ({
        TABLE: "mas_reports",
        column,
        type,
      }));
    }
    if (entry.parameters?.length === 1 && entry.parameters[0] === "TABLE") {
      return [{ TABLE: entry.table }];
    }
    throw new Error(
      `P4 harness: unknown parameterized form for entry ${entry.code} (parameters: ${entry.parameters?.join(",")})`,
    );
  };
  const tagged: { entry: CatalogueEntry; leg: RecreateLeg }[] = [];
  for (const entry of D1_CATALOGUE_ENTRIES) {
    tagged.push({ entry, leg: legOfEntry(entry, "d1") });
  }
  for (const entry of DO_CATALOGUE_ENTRIES) {
    tagged.push({ entry, leg: legOfEntry(entry, "do") });
  }
  for (const entry of ORM_CATALOGUE_ENTRIES) {
    tagged.push({ entry, leg: legOfEntry(entry, "orm") });
  }
  for (const entry of REMAINDER_CATALOGUE_ENTRIES) {
    tagged.push({ entry, leg: legOfEntry(entry, "remainder") });
  }
  // Effective phases, computed in catalogue order: a table-creation
  // that follows a rename-away or drop of the same (leg, table)
  // inherits that step's phase, so it cannot run before the table is
  // cleared — the same rule the production runner applies
  // (recreateRunner.resolveRecreatePlan), computed here independently
  // so the "matches the P4 harness's phased order" test still
  // cross-checks two implementations. The key is (leg, table): legs
  // are separate stores. S1 (#6115) proved a table-keyed rule wrong:
  // 0109 renames job_run_records and job_stage_events on the D1 leg,
  // and a table-keyed rule would push their DO creations into phase
  // 1 — after the D1 re-creates — where CREATE-TABLE-as-replace wipes
  // the D1-only columns and the new FK constraints from the phased
  // model (the equality pin's diff then lists 6 missing FKs).
  const clearedPhase = new Map<string, number>();
  const withPhase = tagged.map(({ entry, leg }) => {
    let effective = phaseOf(entry);
    if (/^CREATE TABLE/i.test(entry.statement.trim())) {
      effective = Math.max(0, clearedPhase.get(`${leg}:${entry.table}`) ?? 0);
    }
    if (renameTarget(entry) !== null) {
      clearedPhase.set(`${leg}:${entry.table}`, 1);
    }
    if (/^DROP TABLE/i.test(entry.statement.trim())) {
      clearedPhase.set(`${leg}:${entry.table}`, 1);
    }
    return { entry, phase: effective };
  });
  const phased = withPhase.sort((a, b) => a.phase - b.phase).map((x) => x.entry);
  const steps: ResolvedStep[] = [];
  for (const entry of phased) {
    for (const params of paramSets(entry)) {
      steps.push({ code: entry.code, params, order: steps.length });
    }
  }
  return steps;
}

/**
 * The phased driver (P3 per-plane pattern: resolve + instance.exec).
 * Returns the executed codes (one per resolved statement) and the
 * resolved-statement count.
 */
export async function executeCombinedPhased(
  instance: InMemorySchemaInstance,
): Promise<{ executedCodes: string[]; executedStatements: number }> {
  const catalogue = buildCombinedCatalogue();
  const executedCodes: string[] = [];
  for (const step of resolveCombinedSteps()) {
    const entry = catalogue.get(step.code);
    instance.exec(resolveStatementText(entry, step.params));
    executedCodes.push(step.code);
  }
  return { executedCodes, executedStatements: executedCodes.length };
}

/**
 * The P0 planner's order (schema entries in catalogue order, then
 * seeds) — characterization driver only. It loses
 * idx_mas_reports_generation (the remainder DROP runs after the DO
 * CREATE); see the ordering test. Never the production order.
 */
export async function executeCombinedInPlanOrder(
  instance: InMemorySchemaInstance,
): Promise<{ executedCodes: string[]; executedStatements: number }> {
  const catalogue = buildCombinedCatalogue();
  const ordered = [
    ...COMBINED_CATALOGUE_ENTRIES.filter((e) => e.kind === "schema"),
    ...COMBINED_CATALOGUE_ENTRIES.filter((e) => e.kind === "seed"),
  ];
  const reportPairs = parsePairs("CanonicalReportEnsure");
  const confirmPairs = parsePairs("ReportConfirmationEnsure");
  const executedCodes: string[] = [];
  const execOne = (entry: CatalogueEntry, params: Record<string, string>) => {
    instance.exec(resolveStatementText(entry, params));
    executedCodes.push(entry.code);
  };
  for (const entry of ordered) {
    if (entry.code === "seed.route.orchestrator_migration.insert_or_replace") {
      execOne(entry, {
        table: "mas_reports",
        cols: "id, title",
        placeholders: "?, ?",
      });
      continue;
    }
    if (entry.code === "schema.do.mas_report_confirmations.alter_table_add_column") {
      for (const [column, type] of confirmPairs) execOne(entry, { column, type });
      continue;
    }
    if (entry.code === "schema.do.mas_reports.alter_table_add_column") {
      for (const [column, type] of reportPairs) {
        execOne(entry, { TABLE: "mas_reports", column, type });
      }
      continue;
    }
    execOne(entry, entry.form === "parameterized" ? { TABLE: entry.table } : {});
  }
  return { executedCodes, executedStatements: executedCodes.length };
}

/**
 * Recompute the combined union from the four per-plane fixtures.
 * Returns the union, any cross-plane disagreements (the seed fails
 * loudly on any), and the overlap counts.
 */
export function computeCombinedUnion(): {
  union: SchemaModel;
  disagreements: string[];
  overlapTables: number;
  overlapIndexes: number;
} {
  const planes: PlaneName[] = ["d1", "do", "orm", "remainder"];
  const union: SchemaModel = { tables: {}, indexes: {} };
  const disagreements: string[] = [];
  const overlappingTables = new Set<string>();
  const overlappingIndexes = new Set<string>();
  for (const plane of planes) {
    const model = perPlaneExpectedModel(plane);
    for (const [name, table] of Object.entries(model.tables)) {
      const existing = union.tables[name];
      if (!existing) {
        union.tables[name] = JSON.parse(JSON.stringify(table));
        continue;
      }
      // Distinct tables appearing in more than one plane (a table in
      // three planes counts once, not twice).
      overlappingTables.add(name);
      for (const col of table.columns) {
        const prev = existing.columns.find((c) => c.name === col.name);
        if (!prev) {
          existing.columns.push(col);
        } else if (prev.type !== col.type) {
          disagreements.push(
            `table ${name} column ${col.name}: ${plane} says ${col.type}, earlier says ${prev.type}`,
          );
        } else if (prev.pk !== col.pk) {
          disagreements.push(
            `table ${name} column ${col.name}: ${plane} says pk=${col.pk}, earlier says pk=${prev.pk}`,
          );
        }
      }
      for (const [key, constraint] of Object.entries(table.constraints)) {
        const prev = existing.constraints[key];
        if (!prev) {
          existing.constraints[key] = constraint;
        } else if (JSON.stringify(prev) !== JSON.stringify(constraint)) {
          disagreements.push(`table ${name} constraint ${key}: ${plane} disagrees`);
        }
      }
    }
    for (const [name, index] of Object.entries(model.indexes)) {
      const existing = union.indexes[name];
      if (!existing) {
        union.indexes[name] = JSON.parse(JSON.stringify(index));
        continue;
      }
      overlappingIndexes.add(name);
      if (
        JSON.stringify(existing.columns) !== JSON.stringify(index.columns) ||
        existing.unique !== index.unique ||
        existing.table !== index.table
      ) {
        disagreements.push(`index ${name}: ${plane} disagrees`);
      }
    }
  }
  return {
    union,
    disagreements,
    overlapTables: overlappingTables.size,
    overlapIndexes: overlappingIndexes.size,
  };
}

/** Layers the SQL recreate cannot create (survey §4; caller-supplied). */
export const UNCREATABLE_LAYERS: UncreatableLayer[] = [
  {
    layer: "vectorize:vector-memory",
    reason:
      "The recreate rebuilds SQL schema only; the Vectorize index has no re-index flow from a route.",
    remedy:
      "Provision and re-index via deployment (wrangler / Cloudflare dashboard), then re-run the recreate.",
  },
  {
    layer: "r2:screener:knowledge/",
    reason:
      "The corpus lives in R2 as seed documents, not in SQL; the recreate cannot re-upload them.",
    remedy: "Owner uploads the three seed documents from the Corpus tab, then re-run the recreate.",
  },
];

/** Thrown when a recreate's tenant scope does not match its executor. */
export class TenantScopeError extends Error {
  constructor(scopeTenant: string, executorTenant: string) {
    super(
      `recreate scope tenant "${scopeTenant}" does not match executor tenant "${executorTenant}": refusing to execute`,
    );
    this.name = "TenantScopeError";
  }
}

/**
 * One tenant's executor: bound to exactly one instance. An optional
 * failOn predicate simulates an executor failure at a chosen
 * statement (the sabotage tests use it for the duplicate-values
 * unique-index failure); without it the executor is faithful.
 */
export class TenantExecutor implements SqlExecutor {
  readonly tenant: string;
  readonly instance: InMemorySchemaInstance;
  private readonly failOn?: (sql: string) => boolean;

  constructor(tenant: string, instance: InMemorySchemaInstance, failOn?: (sql: string) => boolean) {
    this.tenant = tenant;
    this.instance = instance;
    this.failOn = failOn;
  }

  exec(sql: string): void {
    if (this.failOn?.(sql)) {
      throw new Error(`simulated executor failure for tenant ${this.tenant}: ${sql.slice(0, 100)}`);
    }
    this.instance.exec(sql);
  }
}

export interface ResolvedRecreateReport {
  executed: string[];
  failed: { code: string; error: string }[];
  skipped: string[];
  uncreatable: UncreatableLayer[];
  summary: {
    totalSteps: number;
    executed: number;
    failed: number;
    skipped: number;
    uncreatableLayers: number;
  };
}

export interface TenantRecreateOptions {
  catalogue: SchemaCatalogue;
  expected: SchemaModel;
  tenant: string;
  executor: TenantExecutor;
  uncreatable: UncreatableLayer[];
  /**
   * Extra resolved steps appended to the plan (the sabotage tests use
   * this to smuggle an unregistered code into the plan). Every step —
   * planned or extra — is validated against the catalogue before
   * anything executes.
   */
  extraSteps?: ResolvedStep[];
}

/**
 * The recreate-runner contract (test-side; P5 wires it into
 * production). Diff-gated at the run level: introspect first, and an
 * empty diff plans zero steps — the second run is a provable no-op
 * report (zero statements executed, report lists zero changes).
 * Scope and code validation happen BEFORE any execution: a
 * tenant-scope mismatch throws TenantScopeError, an unregistered code
 * throws SCHEMA_UNKNOWN_CODE, both with zero statements executed.
 * An executor failure mid-run stops the run and returns the truthful
 * partial report (executed / failed / skipped as resolved statements);
 * it never throws the report away.
 *
 * Known limits (P5 follow-ups, see the P4 build report): the runner
 * executes the full plan whenever the diff is non-empty — it does not
 * yet select only the steps that close the diff (delta-to-steps
 * mapping); and seed execution order relative to schema steps is not
 * proven here (the harness treats DML as a no-op — the D1 legacy seed
 * reads a table a later schema step drops, which only real SQLite
 * would feel).
 */
export async function runTenantRecreate(
  options: TenantRecreateOptions,
): Promise<ResolvedRecreateReport> {
  const { catalogue, expected, tenant, executor, uncreatable } = options;
  if (executor.tenant !== tenant) {
    throw new TenantScopeError(tenant, executor.tenant);
  }
  const current = executor.instance.introspect();
  if (isEmptyDiff(diffSchema(current, expected))) {
    return {
      executed: [],
      failed: [],
      skipped: [],
      uncreatable,
      summary: {
        totalSteps: 0,
        executed: 0,
        failed: 0,
        skipped: 0,
        uncreatableLayers: uncreatable.length,
      },
    };
  }
  const steps = [...resolveCombinedSteps(), ...(options.extraSteps ?? [])];
  // Validate every code before executing anything: an uncoded
  // statement cannot execute (P0 enforcement point: executeStatement).
  for (const step of steps) {
    if (!catalogue.has(step.code)) {
      throw createSchemaError(
        SchemaErrorCode.UNKNOWN_CODE,
        `code ${step.code} is not registered in the schema catalogue`,
      );
    }
  }
  const executed: string[] = [];
  const failed: { code: string; error: string }[] = [];
  let stoppedAt = steps.length;
  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    try {
      await executeStatement(catalogue, step.code, executor, step.params);
      executed.push(step.code);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      failed.push({ code: step.code, error: message });
      stoppedAt = i;
      break;
    }
  }
  const skipped = steps.slice(stoppedAt + (failed.length > 0 ? 1 : 0)).map((s) => s.code);
  return {
    executed,
    failed,
    skipped,
    uncreatable,
    summary: {
      totalSteps: steps.length,
      executed: executed.length,
      failed: failed.length,
      skipped: skipped.length,
      uncreatableLayers: uncreatable.length,
    },
  };
}

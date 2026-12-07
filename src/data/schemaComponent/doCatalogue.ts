/**
 * #4282 P2b — DO catalogue: the Durable Object adapters' single
 * home for statement text.
 *
 * The catalogue is the DO plane's single home for statement
 * text; the DO SQLite adapters (47 `src/data/doSqlite*Adapter.ts` files
 * on disk; 50+ exported adapter classes/factories) and the schema-marker
 * modules assemble their DDL from its codes and remain the executors
 * (delegation, not absorption). The DO execution idiom is
 * unchanged: `this.sql.exec(...)` against the DO SqlStorage
 * handle, with the catalogue statement as the argument.
 *
 * Scope: 107 statements — 69 CREATE TABLE statements (note: 8 entries —
 * `mas_agent_workspace_files`, `mas_async_jobs`, `mas_autopilot`,
 * `mas_policy_verdicts`, `mas_report_confirmations`, `mas_run_aliases`,
 * `mas_runs`, `mas_screener_presets` — carry leading whitespace/newline
 * inside their template literal, so un-trimmed verb greps undercount),
 * 37 index statements, 1 unique-index statement. The pin tests
 * (`tests/schema_component_*`) are the live source of truth.
 *
 * What stays inline (P3's scope, asserted by the wiring test):
 * every probed/guarded reconciliation statement — the additive
 * column pattern (probe, then add only when missing) — plus
 * the frozen JobPipeline v1 migration copies, which are
 * history and must never change.
 *
 * The four mas_reports entries are parameterized on ${TABLE}:
 * the adapter's template-assembled statements live in the
 * catalogue in their parameterized form, resolved at the call
 * site with the adapter's TABLE constant.
 *
 * Code naming (`<kind>.<plane>.<table>.<action>`), mirroring
 * the ORM catalogue:
 *  - table statement: `create_table` (plane "do").
 *  - index statement: `create_index_<index-name>` (plane
 *    "index").
 *  - unique-index statement: `create_unique_index_<index-name>`
 *    (plane "index").
 *
 * Anchors (measured from the base helpers at b3062e2e, before
 * the delegation — never re-derived from the delegated
 * helpers): the sha256 map in
 * tests/schema_component_do_catalogue.test.ts pins every
 * entry's statement byte-for-byte, and the expected-model
 * fixture (tests/schema_component_do_expected_model.json)
 * pins the schema the catalogue builds.
 */
import type { CatalogueEntry } from "./catalogueTypes";
import { createCatalogue, type SchemaCatalogue } from "./catalogue";
import { resolveStatementText } from "./executor";
import { D1_CATALOGUE_ENTRIES, findLatestD1CreateTableEntry } from "./d1Catalogue";

/** The DO section: every statement the DO adapters execute, in code order. */
export const DO_CATALOGUE_ENTRIES: CatalogueEntry[] = [
  {
    code: "schema.index.job_analyzed_datasets.create_index_idx_job_analyzed_datasets_job",
    plane: "index",
    table: "job_analyzed_datasets",
    index: "idx_job_analyzed_datasets_job",
    statement: `CREATE INDEX IF NOT EXISTS idx_job_analyzed_datasets_job
      ON job_analyzed_datasets (job_id, created_at DESC, id DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.index.job_delivery_datasets.create_index_idx_job_delivery_datasets_job",
    plane: "index",
    table: "job_delivery_datasets",
    index: "idx_job_delivery_datasets_job",
    statement: `CREATE INDEX IF NOT EXISTS idx_job_delivery_datasets_job
      ON job_delivery_datasets (job_id, created_at DESC, id DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.index.job_enriched_datasets.create_index_idx_job_enriched_datasets_job",
    plane: "index",
    table: "job_enriched_datasets",
    index: "idx_job_enriched_datasets_job",
    statement: `CREATE INDEX IF NOT EXISTS idx_job_enriched_datasets_job
      ON job_enriched_datasets (job_id, created_at DESC, id DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.index.job_generated_datasets.create_index_idx_job_generated_datasets_job",
    plane: "index",
    table: "job_generated_datasets",
    index: "idx_job_generated_datasets_job",
    statement: `CREATE INDEX IF NOT EXISTS idx_job_generated_datasets_job
      ON job_generated_datasets (job_id, created_at DESC, id DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.index.job_pipeline_artifacts.create_index_idx_job_pipeline_artifacts_run",
    plane: "index",
    table: "job_pipeline_artifacts",
    index: "idx_job_pipeline_artifacts_run",
    statement: `CREATE INDEX IF NOT EXISTS idx_job_pipeline_artifacts_run
      ON job_pipeline_artifacts (run_id, artifact_key)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.index.job_run_records.create_index_job_run_records_job_idx",
    plane: "index",
    table: "job_run_records",
    index: "job_run_records_job_idx",
    statement: `CREATE INDEX IF NOT EXISTS job_run_records_job_idx ON job_run_records (job_id, started DESC, id DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.index.job_stage_events.create_index_idx_job_stage_events_run",
    plane: "index",
    table: "job_stage_events",
    index: "idx_job_stage_events_run",
    statement: `CREATE INDEX IF NOT EXISTS idx_job_stage_events_run ON job_stage_events (run_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.index.mas_adaptation_audit.create_index_idx_adaptation_audit_subject",
    plane: "index",
    table: "mas_adaptation_audit",
    index: "idx_adaptation_audit_subject",
    statement: `CREATE INDEX IF NOT EXISTS idx_adaptation_audit_subject ON mas_adaptation_audit(subject, created_at)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.index.mas_async_jobs.create_index_idx_mas_async_jobs_chain",
    plane: "index",
    table: "mas_async_jobs",
    index: "idx_mas_async_jobs_chain",
    statement: `CREATE INDEX IF NOT EXISTS idx_mas_async_jobs_chain ON mas_async_jobs(chain_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.index.mas_async_jobs.create_index_idx_mas_async_jobs_parent",
    plane: "index",
    table: "mas_async_jobs",
    index: "idx_mas_async_jobs_parent",
    statement: `CREATE INDEX IF NOT EXISTS idx_mas_async_jobs_parent ON mas_async_jobs(parent_job_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.index.mas_async_jobs.create_index_idx_mas_async_jobs_session_created",
    plane: "index",
    table: "mas_async_jobs",
    index: "idx_mas_async_jobs_session_created",
    statement: `CREATE INDEX IF NOT EXISTS idx_mas_async_jobs_session_created ON mas_async_jobs(session_id, created_at DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.index.mas_async_jobs.create_index_idx_mas_async_jobs_status_created",
    plane: "index",
    table: "mas_async_jobs",
    index: "idx_mas_async_jobs_status_created",
    statement: `CREATE INDEX IF NOT EXISTS idx_mas_async_jobs_status_created ON mas_async_jobs(status, created_at)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.index.mas_data_captures.create_index_idx_mas_data_captures_provider",
    plane: "index",
    table: "mas_data_captures",
    index: "idx_mas_data_captures_provider",
    statement: `CREATE INDEX IF NOT EXISTS idx_mas_data_captures_provider ON mas_data_captures(tenant_id, provider_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.index.mas_data_captures.create_index_idx_mas_data_captures_run",
    plane: "index",
    table: "mas_data_captures",
    index: "idx_mas_data_captures_run",
    statement: `CREATE INDEX IF NOT EXISTS idx_mas_data_captures_run ON mas_data_captures(tenant_id, run_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.index.mas_data_providers.create_index_idx_mas_data_providers_precedence",
    plane: "index",
    table: "mas_data_providers",
    index: "idx_mas_data_providers_precedence",
    statement: `CREATE INDEX IF NOT EXISTS idx_mas_data_providers_precedence ON mas_data_providers(precedence)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.index.mas_discovery_runs.create_index_idx_mas_discovery_runs_created_at",
    plane: "index",
    table: "mas_discovery_runs",
    index: "idx_mas_discovery_runs_created_at",
    statement: `CREATE INDEX IF NOT EXISTS idx_mas_discovery_runs_created_at ON mas_discovery_runs (created_at DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.index.mas_discovery_setup_runs.create_index_idx_mas_discovery_setup_runs_created_at",
    plane: "index",
    table: "mas_discovery_setup_runs",
    index: "idx_mas_discovery_setup_runs_created_at",
    statement: `CREATE INDEX IF NOT EXISTS idx_mas_discovery_setup_runs_created_at ON mas_discovery_setup_runs (created_at DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.index.mas_enrichment_runs.create_index_idx_mas_enrichment_runs_job",
    plane: "index",
    table: "mas_enrichment_runs",
    index: "idx_mas_enrichment_runs_job",
    statement: `CREATE INDEX IF NOT EXISTS idx_mas_enrichment_runs_job ON mas_enrichment_runs (job_id, stage, created_at DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.index.mas_feed_snapshots.create_index_idx_mas_feed_snapshots_lookup",
    plane: "index",
    table: "mas_feed_snapshots",
    index: "idx_mas_feed_snapshots_lookup",
    statement: `CREATE INDEX IF NOT EXISTS idx_mas_feed_snapshots_lookup ON mas_feed_snapshots (user_login, symbol, created_at DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.index.mas_goals.create_index_idx_mas_goals_user_status",
    plane: "index",
    table: "mas_goals",
    index: "idx_mas_goals_user_status",
    statement: `CREATE INDEX IF NOT EXISTS idx_mas_goals_user_status ON mas_goals(user_login, status)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.index.mas_index_lists.create_index_idx_mas_index_lists_lookup",
    plane: "index",
    table: "mas_index_lists",
    index: "idx_mas_index_lists_lookup",
    statement: `CREATE INDEX IF NOT EXISTS idx_mas_index_lists_lookup ON mas_index_lists (index_id, created_at DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.index.mas_iv_history.create_index_idx_mas_iv_history_symbol_date",
    plane: "index",
    table: "mas_iv_history",
    index: "idx_mas_iv_history_symbol_date",
    statement: `CREATE INDEX IF NOT EXISTS idx_mas_iv_history_symbol_date ON mas_iv_history (symbol, date DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.index.mas_job_outcomes.create_index_idx_mas_job_outcomes_created",
    plane: "index",
    table: "mas_job_outcomes",
    index: "idx_mas_job_outcomes_created",
    statement: `CREATE INDEX IF NOT EXISTS idx_mas_job_outcomes_created ON mas_job_outcomes(created_at DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.index.mas_opportunity_scans.create_index_idx_mas_opportunity_scans_generated_at",
    plane: "index",
    table: "mas_opportunity_scans",
    index: "idx_mas_opportunity_scans_generated_at",
    statement: `CREATE INDEX IF NOT EXISTS idx_mas_opportunity_scans_generated_at ON mas_opportunity_scans (generated_at DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.index.mas_outcomes.create_index_idx_mas_outcomes_user_scenario",
    plane: "index",
    table: "mas_outcomes",
    index: "idx_mas_outcomes_user_scenario",
    statement: `CREATE INDEX IF NOT EXISTS idx_mas_outcomes_user_scenario ON mas_outcomes(user_login, scenario_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.index.mas_policy_verdicts.create_index_idx_mas_policy_verdicts_created",
    plane: "index",
    table: "mas_policy_verdicts",
    index: "idx_mas_policy_verdicts_created",
    statement: `CREATE INDEX IF NOT EXISTS idx_mas_policy_verdicts_created ON mas_policy_verdicts(created_at DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.index.mas_reports.create_index_idx_mas_reports_created",
    plane: "index",
    table: "mas_reports",
    index: "idx_mas_reports_created",
    statement: `CREATE INDEX IF NOT EXISTS idx_mas_reports_created ON \${TABLE} (created_at DESC)`,
    kind: "schema",
    form: "parameterized",
    parameters: ["TABLE"],
  },
  {
    code: "schema.index.mas_reports.create_index_idx_mas_reports_user",
    plane: "index",
    table: "mas_reports",
    index: "idx_mas_reports_user",
    statement: `CREATE INDEX IF NOT EXISTS idx_mas_reports_user ON \${TABLE} (user_login)`,
    kind: "schema",
    form: "parameterized",
    parameters: ["TABLE"],
  },
  {
    code: "schema.index.mas_reports.create_unique_index_idx_mas_reports_generation",
    plane: "index",
    table: "mas_reports",
    index: "idx_mas_reports_generation",
    statement: `CREATE UNIQUE INDEX IF NOT EXISTS idx_mas_reports_generation ON \${TABLE} (user_login, generation_id)`,
    kind: "schema",
    form: "parameterized",
    parameters: ["TABLE"],
  },
  {
    // Issue #5175 slice 2: the alias reverse lookup — list the
    // aliases of one run without scanning the alias table.
    code: "schema.index.mas_run_aliases.create_index_idx_mas_run_aliases_run_id",
    plane: "index",
    table: "mas_run_aliases",
    index: "idx_mas_run_aliases_run_id",
    statement: `CREATE INDEX IF NOT EXISTS idx_mas_run_aliases_run_id ON mas_run_aliases (run_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.index.mas_scenarios.create_index_idx_mas_scenarios_user_goal",
    plane: "index",
    table: "mas_scenarios",
    index: "idx_mas_scenarios_user_goal",
    statement: `CREATE INDEX IF NOT EXISTS idx_mas_scenarios_user_goal ON mas_scenarios(user_login, goal_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.index.mas_screening_activity.create_index_idx_screening_activity_user",
    plane: "index",
    table: "mas_screening_activity",
    index: "idx_screening_activity_user",
    statement: `CREATE INDEX IF NOT EXISTS idx_screening_activity_user ON mas_screening_activity (user_login, created_at DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.index.mas_strategy_profiles.create_index_idx_mas_strategy_profiles_user_name",
    plane: "index",
    table: "mas_strategy_profiles",
    index: "idx_mas_strategy_profiles_user_name",
    statement: `CREATE INDEX IF NOT EXISTS idx_mas_strategy_profiles_user_name ON mas_strategy_profiles (user_login, name)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.index.mas_strategy_reviews.create_index_idx_strategy_reviews_decision",
    plane: "index",
    table: "mas_strategy_reviews",
    index: "idx_strategy_reviews_decision",
    statement: `CREATE INDEX IF NOT EXISTS idx_strategy_reviews_decision ON mas_strategy_reviews(decision)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.index.mas_strategy_reviews.create_index_idx_strategy_reviews_symbol",
    plane: "index",
    table: "mas_strategy_reviews",
    index: "idx_strategy_reviews_symbol",
    statement: `CREATE INDEX IF NOT EXISTS idx_strategy_reviews_symbol ON mas_strategy_reviews(symbol)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.index.unified_schedules.create_index_unified_schedules_kind_idx",
    plane: "index",
    table: "unified_schedules",
    index: "unified_schedules_kind_idx",
    statement: `CREATE INDEX IF NOT EXISTS unified_schedules_kind_idx ON unified_schedules (kind, created_at ASC, id ASC)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.index.unified_schedules.create_index_unified_schedules_state_idx",
    plane: "index",
    table: "unified_schedules",
    index: "unified_schedules_state_idx",
    statement: `CREATE INDEX IF NOT EXISTS unified_schedules_state_idx ON unified_schedules (state, created_at ASC, id ASC)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.index.usage_events.create_index_idx_usage_events_user",
    plane: "index",
    table: "usage_events",
    index: "idx_usage_events_user",
    statement: `CREATE INDEX IF NOT EXISTS idx_usage_events_user ON usage_events (user_login, created_at DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #3185 (stamp slice): the per-tenant meter index —
    // the tenant-filtered metering view reads (tenant_id,
    // created_at) without scanning the login index.
    code: "schema.index.usage_events.create_index_idx_usage_events_tenant",
    plane: "index",
    table: "usage_events",
    index: "idx_usage_events_tenant",
    statement: `CREATE INDEX IF NOT EXISTS idx_usage_events_tenant ON usage_events (tenant_id, created_at DESC)`,
    kind: "schema",
    form: "literal",
  }
];

/** Build a fresh catalogue holding the DO section. */
export function buildDoCatalogue(): SchemaCatalogue {
  const catalogue = createCatalogue();
  for (const entry of DO_CATALOGUE_ENTRIES) {
    catalogue.register(entry);
  }
  return catalogue;
}

/** The DO section as a registered catalogue (built once at import). */
export const DO_CATALOGUE: SchemaCatalogue = buildDoCatalogue();

/** The table statement for one DO table, byte-identical to the base. */
export function doTableSql(table: string): string {
  try {
    return DO_CATALOGUE.get(`schema.do.${table}.create_table`).statement;
  } catch {
    const entry = findLatestD1CreateTableEntry(table);
    if (!entry) throw new Error(`no DO or D1 catalogue entry for table ${table}`);
    return entry.statement;
  }
}

/** The index statement for one DO index, byte-identical to the base. */
export function doIndexSql(indexName: string): string {
  const entry = DO_CATALOGUE.entries().find((e) => e.index === indexName);
  if (entry) return entry.statement;
  const d1Entry = D1_CATALOGUE_ENTRIES.find((candidate) => candidate.index === indexName);
  if (d1Entry) return d1Entry.statement;
  throw new Error(`no DO or D1 catalogue entry for index ${indexName}`);
}

/**
 * Resolve one DO catalogue statement (literal or parameterized)
 * to its executable text. Parameterized entries (the mas_reports
 * ${TABLE} form) resolve through the executor's resolver, so a
 * missing parameter fails closed with MISSING_PARAMETER.
 */
export function doStatementSql(
  code: string,
  params: Record<string, string> = {},
): string {
  try {
    return resolveStatementText(DO_CATALOGUE.get(code), params);
  } catch {
    const tableMatch = code.match(/^schema\.do\.([^.]+)\.create_table$/);
    const table = tableMatch?.[1];
    if (!table) throw new Error(`no DO catalogue entry for ${code}`);
    const entry = findLatestD1CreateTableEntry(table);
    if (!entry) throw new Error(`no D1 replacement catalogue entry for ${table}`);
    if (table === "mas_reports") {
      if (!params.TABLE) {
        return resolveStatementText(
          {
            ...entry,
            statement: entry.statement.replace(/\bmas_reports\b/, "$" + "{TABLE}"),
            form: "parameterized",
            parameters: ["TABLE"],
          },
          params,
        );
      }
      return entry.statement.replace(/\bmas_reports\b/, params.TABLE);
    }
    return entry.statement;
  }
}

/**
 * #6437 — D1-first enforcement pin: the DO application-table set
 * can only shrink.
 *
 * ADR 0035 ("D1-first writes", accepted 2026-11-22, owner, PR #6140)
 * states the governing rule: write to D1 unless there is a named
 * reason to use the DO, platform-wide. Nothing in code enforced it:
 * the DO catalogue pin (tests/schema_component_do_catalogue.test.ts)
 * freezes statement text by SHA-256 plus the expected-model fixture,
 * but a new DO table fails that pin only until its author regenerates
 * the fixture — which a PR can do silently. This test is the tripwire
 * the rule was missing: it enumerates the DO application tables from
 * the catalogues (the source of truth, not a hand-written list) and
 * asserts the set EQUALS the baselined set checked in below.
 *
 * - An added table fails, naming the table + ADR 0035 + the remedy.
 * - A removed table fails until the baseline is updated to the new
 *   (smaller) set in the same PR — so the baseline always tracks
 *   reality, and re-adding a removed table fails too.
 * - Growing the set requires a deliberate, review-visible edit to
 *   the expected set below — never a silent fixture refresh. That is
 *   the enforcement this test buys. (Honest limit, stated not hidden:
 *   the pin cannot be cryptographically un-bypassable — a PR can
 *   always edit the expected set. Its power is that growing the set
 *   becomes an explicit, named, review-visible decision instead of a
 *   silent refresh.)
 *
 * Enumeration rule (measured from main tip 67bf91a96, 2026-12-05 —
 * first measured at 997560d93, re-verified on the rebased tree):
 * a DO application table is a distinct `table` named by a
 * `.create_table` entry with plane "do" in the DO or remainder
 * catalogues, or plane "orm" in the ORM catalogue (the ORM tables
 * are created against DO SqlStorage by DatabaseORM, so they are
 * DO-resident). Frozen `create_table_v1` copies are not live tables
 * (their `.create_table` suffix never matches), and the remainder
 * catalogue's one d1-plane entry (mas_feed_datasets) is not a DO
 * table. Measured: 70 (DO) + 13 (ORM) + 5 (remainder) = 88, zero
 * overlap — identical to the S2 design's DO-resident set
 * (~/workspace/w6116/DESIGN.md; census-final.json `do_resident`).
 *
 * Excluded by name: the framework-five substrate stores of the #5852
 * ruling (comment 7059685694). Only two are tables — `cf_agents_jobs`
 * and `cf_ai_chat_agent_messages` — and neither is a live
 * `.create_table` table in these catalogues (cf_agents_jobs appears
 * only as index entries, which the rule ignores). R2, Vectorize and
 * AI Search are not tables and can never appear. The three former
 * stays-by-design (`mas_do_schema_marker`, `mas_schema_migrations`,
 * `screen_run_locks`) ARE in the set: the 2026-12-05 owner ruling
 * moves all 88 DO-resident tables to D1 in S2, so only the
 * framework-five are excluded.
 *
 * Updating the baseline: when a migration slice (starting with S2,
 * #6116) removes a DO table, update BASELINE_DO_APPLICATION_TABLES
 * to the new smaller set in the same PR. Never add a table to the
 * baseline without a named exception recorded on #5852 / #6113 —
 * an exception is a decision, not a silent refresh.
 */
import { describe, expect, it } from "vitest";
import { DO_CATALOGUE_ENTRIES } from "../src/data/schemaComponent/doCatalogue";
import { ORM_CATALOGUE_ENTRIES } from "../src/data/schemaComponent/ormCatalogue";
import { REMAINDER_CATALOGUE_ENTRIES } from "../src/data/schemaComponent/remainderCatalogue";
import type { CatalogueEntry } from "../src/data/schemaComponent/catalogueTypes";

/**
 * Framework-five table names (#5852 ruling, comment 7059685694).
 * The other three substrate stores (R2, Vectorize, AI Search) are
 * not tables and are listed here only so the exclusion reads whole.
 */
const FRAMEWORK_FIVE_TABLES: readonly string[] = [
  "cf_agents_jobs",
  "cf_ai_chat_agent_messages",
];

/**
 * Baseline DO application-table set, measured from main tip
 * 67bf91a96 (2026-12-05; first measured at 997560d93, re-verified
 * on the rebased tree) — 88 tables, sorted. S2 (#6116) shrinks
 * this set to zero, one removal PR at a time.
 */
const BASELINE_DO_APPLICATION_TABLES: readonly string[] = [
  "iaaa_audit_events",
  "job_analyzed_datasets",
  "job_delivery_datasets",
  "job_enriched_datasets",
  "job_generated_datasets",
  "job_pipeline_artifacts",
  "job_pipeline_definition_versions",
  "job_pipeline_definitions",
  "job_pipeline_instances",
  "job_run_records",
  "job_stage_events",
  "kv_store",
  "mas_adaptation_audit",
  "mas_ads",
  "mas_agent_workspace_files",
  "mas_async_jobs",
  "mas_autopilot",
  "mas_cancel_previews",
  "mas_categories",
  "mas_challenger_approvals",
  "mas_challenger_promotions",
  "mas_challengers",
  "mas_comparison_arm_outcomes",
  "mas_data_captures",
  "mas_data_provider_routes",
  "mas_data_providers",
  "mas_delivery_claims",
  "mas_discovery_alerts",
  "mas_discovery_runs",
  "mas_discovery_setup_runs",
  "mas_do_schema_marker",
  "mas_enrichment_runs",
  "mas_events",
  "mas_external_ads",
  "mas_feed_snapshots",
  "mas_goals",
  "mas_index_lists",
  "mas_iv_history",
  "mas_job_outcomes",
  "mas_job_outcomes_meta",
  "mas_ladder_states",
  "mas_learnings",
  "mas_memory",
  "mas_messages",
  "mas_opportunity_scans",
  "mas_options_chain_cache",
  "mas_outcome_tracking",
  "mas_outcomes",
  "mas_policy_verdicts",
  "mas_promotions",
  "mas_referrals",
  "mas_report_confirmations",
  "mas_reports",
  "mas_run_aliases",
  "mas_runs",
  "mas_scenarios",
  "mas_schema_migrations",
  "mas_screener_presets",
  "mas_screening_activity",
  "mas_settings",
  "mas_stage_claims",
  "mas_strategy_bank_active",
  "mas_strategy_bank_proposals",
  "mas_strategy_gates",
  "mas_strategy_profiles",
  "mas_strategy_reviews",
  "mas_strategy_weight_caps",
  "mas_strategy_weight_versions",
  "mas_strategy_weights_v2",
  "mas_trades",
  "mas_transactions",
  "mas_watchlists",
  "paused_schedules",
  "pending_schedule_approvals",
  "research_evaluations",
  "research_runs",
  "research_settings",
  "research_task_store",
  "screen_run_locks",
  "stock_copilot_activity",
  "stock_copilot_control",
  "stock_copilot_learnings",
  "stock_copilot_positions",
  "unified_schedules",
  "usage_events",
  "user_request_quota_charges",
  "user_request_quota_overrides",
  "webhook_replay_nonces",
];

/**
 * Enumerate the DO application tables from the catalogues — the
 * source of truth, not a hand-written list. A `.create_table` entry
 * with plane "do" (DO + remainder catalogues) or plane "orm" (ORM
 * catalogue) names a live DO-resident table; anything else (indexes,
 * ALTERs, frozen v1 copies, d1-plane entries, seed rows) does not.
 * Framework-five tables are excluded by name.
 */
function enumerateDoApplicationTables(): string[] {
  const isLiveCreateTable = (entry: CatalogueEntry): boolean =>
    entry.code.endsWith(".create_table") &&
    (entry.plane === "do" || entry.plane === "orm");
  const tables = new Set<string>();
  for (const entry of [
    ...DO_CATALOGUE_ENTRIES,
    ...ORM_CATALOGUE_ENTRIES,
    ...REMAINDER_CATALOGUE_ENTRIES,
  ]) {
    if (isLiveCreateTable(entry)) tables.add(entry.table);
  }
  for (const frameworkTable of FRAMEWORK_FIVE_TABLES) {
    tables.delete(frameworkTable);
  }
  return [...tables].sort();
}

function buildFailureMessage(added: string[], removed: string[]): string {
  const lines = [
    "D1-first pin (#6437, ADR 0035): the DO application-table set changed.",
  ];
  if (added.length > 0) {
    lines.push(
      `Added DO application table(s): ${added.join(", ")}. ` +
        "ADR 0035 requires new tables to be written to D1, not to a DO. " +
        "Either move the table to D1, or record a named exception on #5852 / #6113.",
    );
  }
  if (removed.length > 0) {
    lines.push(
      `Removed DO application table(s): ${removed.join(", ")}. ` +
        "Update BASELINE_DO_APPLICATION_TABLES in this test to the new smaller set in the same PR.",
    );
  }
  lines.push(
    "The set can only shrink: a migration slice removes a DO table and updates the baseline with it.",
  );
  return lines.join("\n");
}

describe("D1-first pin — DO application-table set can only shrink (#6437)", () => {
  it("the enumerated DO application-table set equals the baseline (88 tables)", () => {
    const actual = enumerateDoApplicationTables();
    const added = actual.filter(
      (table) => !BASELINE_DO_APPLICATION_TABLES.includes(table),
    );
    const removed = BASELINE_DO_APPLICATION_TABLES.filter(
      (table) => !actual.includes(table),
    );
    // One assertion, so the failure message below — naming the
    // added/removed table(s), ADR 0035 and the remedy — is what the
    // author sees, not a bare count mismatch.
    expect(
      { added, removed },
      buildFailureMessage(added, removed),
    ).toEqual({ added: [], removed: [] });
  });

  it("the framework-five substrate stores never trip the pin", () => {
    const actual = enumerateDoApplicationTables();
    for (const frameworkTable of FRAMEWORK_FIVE_TABLES) {
      expect(actual).not.toContain(frameworkTable);
    }
    // R2, Vectorize and AI Search are not tables: they cannot appear
    // in a table enumeration at all, so there is nothing to exclude.
  });
});

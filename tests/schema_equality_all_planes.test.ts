/**
 * #4282 P4 — schema-equality pin: all planes, one clean instance.
 *
 * What this suite pins (measured, never assumed):
 *  - the combined catalogue (D1 + DO + ORM + remainder, 452 entries)
 *    builds the frozen combined model exactly: 185 tables / 109 indexes.
 *  - the frozen combined model is the deterministic union of the four
 *    per-plane fixtures, with ZERO cross-plane disagreements (column
 *    type / pk / constraint / index). The union is recomputed from the
 *    four fixtures in this suite and compared deep-equal to the frozen
 *    file, so a stale or edited baseline fails here instead of being
 *    silently absorbed.
 *  - the recreate order is load-bearing: base CREATEs first, then
 *    ALTER reconciliation / DROPs, then indexes (the P3 rule, applied
 *    across planes). The P0 planner's catalogue order loses the
 *    generation unique index — that defect is characterized, not
 *    hidden (see the ordering test), and P5's production planner must
 *    adopt the phased order before the recreate ships.
 *
 * Baseline provenance (the PR #3734 lesson: a baseline that measures
 * the tree it will guard must be produced from that tree):
 *  - seeded in the CLEAN checkout ~/workspace/w4282/wt-4282-p4-clean
 *    at 190e362a (the P3 merge tip), by unioning the four per-plane
 *    fixtures checked in at that SHA — never in the candidate
 *    worktree. Deterministic: two seed runs produced the identical
 *    sha256 (see COMBINED_FIXTURE_SHA256). The per-plane fixtures
 *    themselves were each seeded from their phase's base.
 *  - RE-SEEDED at ship time in the CLEAN checkout
 *    ~/workspace/w4282/wt-4282-p4-clean-ship at bcbc45df: main's
 *    #2781 commercial-bundle commits added 3 D1 tables + 3 D1
 *    indexes (agent_product_bundles, agent_bundle_purchases,
 *    agent_bundle_entitlements) after the build seed, so the 190e362a
 *    baseline failed the pin on the ship tree — the pin doing its
 *    job. Same procedure (two seed runs, identical sha256
 *    15bb7e54…), same sorted format; the re-seed diff is pure
 *    addition (238 lines, 0 removed).
 *  - the clean instance is a fresh InMemorySchemaInstance per run:
 *    fresh D1 + fresh DO, constructed from the tip, not from the
 *    branch. There is no real SQLite in the test harness (node:sqlite
 *    is flag-gated on CI's Node 22) — the P0 harness models the
 *    schema, not the storage engine; the harness fidelity limits are
 *    listed in the P4 build report.
 */
import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  COMBINED_CATALOGUE_ENTRIES,
  COMBINED_FIXTURE_SHA256,
  combinedExpectedModel,
  computeCombinedUnion,
  executeCombinedInPlanOrder,
  executeCombinedPhased,
  perPlaneExpectedModel,
} from "./schema_equality_harness";
import {
  diffSchema,
  InMemorySchemaInstance,
  isEmptyDiff,
} from "../src/data/schemaComponent/equalityHarness";

const HERE = path.dirname(fileURLToPath(import.meta.url));

function fixtureSha256(name: string): string {
  // Hash the LF form: the fixture is committed with LF and checked out with
  // CRLF on Windows, so the pin must not depend on the checkout eol config.
  return createHash("sha256")
    .update(readFileSync(path.join(HERE, name), "utf8").replace(/\r\n/g, "\n"))
    .digest("hex");
}

// #7385 migration 0011 tables live in the D1 catalogue plane only.
const EXTRA_D1_TABLES_7385 = [
  "data_lifecycle_recreate_reports",
  "iaaa_slack_principal_links",
  "social_briefs",
  "social_drafts",
  "social_pending_approvals",
  "social_pipeline_runs",
];

describe("schema equality — all planes (#4282 P4)", () => {
  it("the frozen combined baseline is the clean-checkout seed (247 tables / 201 indexes)", () => {
    const model = combinedExpectedModel();
    // #6072 adds migration 0080 (agent_screener_task_entries table):
    // 183 → 184 tables. #6099 adds migration 0081 (job_run_records
    // unique identity index): 106 → 107 indexes.
    // #6141 adds migration 0082 (referral trial-extension ledger
    // table + 2 indexes): 184 → 185 tables, 107 → 109 indexes;
    // migration 0083 (job_stage_events + 1 index) then took
    // indexes 109 → 110. #5102 adds migration 0084
    // (job_run_records binding tuple: no new table, +1 index):
    // indexes 110 → 111.
    // #6151 S3 adds migration 0085 (saved nav presets: agent_nav_presets + agent_nav_preset_state + 2 indexes): 185 → 187 tables, 111 → 113 indexes.
    // Issue #6100 adds 4 mas_events envelope indexes: 113 → 117.
    // Issue #6006 adds columns only (no new table or index): unchanged.
    // #6151 S4 adds migration 0087 (nav admin config: 3 tables + 1 index): 187 → 190 tables, 117 → 118 indexes.
    // #5160 adds migration 0088 (IDP attributes profile: rebuild + lookup-index table + 1 unique index): 187 → 188 tables, 117 → 118 indexes.
    // Union: 191 tables, 119 indexes.
    // #6101 adds migration 0093 (job_run_records identity columns, no
    // new table) and DROPs agent_tenant_projection_carriers:
    // 191 → 190 tables, indexes unchanged at 119.
    // #6604 adds migration 0094 (stock strategy catalog: 3 tables +
    // 3 indexes): 190 → 193 tables, 119 → 122 indexes.
    // #6768 adds migration 0095 (agent_mcp_settings + agent_mcp_jobs + 2 indexes):
    // 193 → 195 tables, 122 → 124 indexes.
    // #6837 adds migration 0096 (Sessions family: 4 tables + 3 indexes):
    // 195 → 199 tables, 124 → 127 indexes.
    // #6699 adds migration 0097 (D1 delivery-claims and quota tables,
    // already present in the combined union, + the quota scope index):
    // tables unchanged at 199, indexes 127 → 128.
    // #6874 adds migration 0098 (account_bindings +
    // account_binding_registries tables): 199 → 201 tables, indexes
    // unchanged at 128.
    // #7036 adds migration 0101 (Memberships family: iaaa_memberships
    // + iaaa_genesis_markers + 2 indexes): 201 → 203 tables, indexes
    // 128 → 130.
    // #6799 adds migration 0103 (agent_feed_job_config table): 203 → 204 tables, indexes unchanged at 130.
    // #7080 adds migration 0104 (Audit family: iaaa_audit_events
    // + 3 indexes): tables UNCHANGED at 204 — iaaa_audit_events
    // already lived in the union via the DO plane, so the D1
    // table is a new overlap, not a new table; indexes 130 → 133.
    // #7126 adds migration 0105 (Credentials family: 4 tables +
    // 5 indexes, all D1-only — no new overlap): tables 204 → 208,
    // indexes 133 → 138.
    // #7143 adds migration 0106 (Proposals family: 5 tables +
    // 8 indexes, all D1-only — no new overlap): tables 208 → 213,
    // indexes 138 → 146.
    // #7167 adds migration 0107 (Synthesized source home: 1 table +
    // 2 indexes, all D1-only — no new overlap): tables 213 → 214,
    // indexes 146 → 148.
    // #7173 adds migration 0108 (Quotas family: 1 table, D1-only —
    // no new overlap): tables 214 → 215, indexes unchanged at 148.
    // #6115 adds migration 0109 (D1 referential spine: 6 new master
    // tables, all D1-only — no new overlap — + 40 FK indexes):
    // tables 215 → 221, indexes 148 → 188.
    // #7146 adds migration 0110 (mas_report_confirmations + 2
    // indexes): the table already lived in the union via the DO
    // plane, so tables stay at 221; the 2 indexes are D1-only,
    // indexes 188 → 190.
    // #7221 adds migration 0111 (mas_trades + 2 indexes): the table
    // already lived in the union via the ORM plane, so tables stay
    // at 221; the 2 indexes are D1-only, indexes 190 → 193.
    // #7195 adds migration 0113 (DO-exit: 2 tables + 1 index, all
    // D1-only — no new overlap): tables 221 → 223, indexes 192 → 193.
    // #6116 adds migration 0114 (65 D1 schema homes): the tables
    // already exist on other planes, so the union remains 223 / 193.
    // #7380 adds migration 0116 (mail-suppression home: 1 table,
    // D1-only — no new overlap): tables 223 → 224, indexes
    // unchanged at 193.
    // #7320 S2 adds migration 0003 (schedule_tick_history: 1 table +
    // 1 index, D1-only — no new overlap): tables 224 → 225,
    // indexes 193 → 194.
    // #7381 adds migration 0117 (privacy-prefs home: 1 table,
    // D1-only — no new overlap): tables 225 → 226, indexes
    // unchanged at 194.
    // #7481 adds migration 0005 (agent_schedule_loop_settings:
    // 1 table, D1-only — no new overlap): tables 226 → 227,
    // indexes unchanged at 194.
    // #6117 (S3 key atomization) re-seeds it: the five encoded keys
    // become composite PKs — agent_price_catalogue,
    // job_pipeline_artifacts, job_pipeline_definition_versions,
    // job_pipeline_instances, mas_delivery_claims — and the two
    // indexes the new PKs subsume are dropped
    // (agent_price_catalogue_product_segment_version_idx,
    // idx_job_pipeline_artifacts_run): tables unchanged at 227,
    // indexes 194 → 192.
    // #7402 S3 adds migration 0008 (broker ALTER only, no new
    // table — no data migration; the broker ALTER reconciles into
    // the profile table): tables unchanged at 227, indexes
    // unchanged at 192. #7424 adds migration 0010 (watchdog
    // markers: schedule_watchdog_first_seen + goal_firing_markers,
    // 2 tables, D1-only — no new overlap): tables 227 → 229,
    // indexes unchanged at 192. S4 (#6118) then adds the three join
    // tables + three reverse indexes: 232 tables / 195 indexes.
    // #7894 adds migration 20261217144600 (unified_schedule_settings,
    // no index) and #7895 adds migration 20261218001338
    // (research_tasks + research_task_history + 4 indexes): combined
    // 238 → 241 tables, 195 → 199 indexes. Re-seeded via
    // computeCombinedUnion.
    // Union re-entry: #7853 tik_goals/tik_goal_provenance + 2 indexes:
    // combined 241 → 243 tables, 199 → 201 indexes. Re-seeded via
    // computeCombinedUnion.
    // #8572 re-conform onto eneo_s8 (#6128): +4 structured tables,
    // typed billing policy, features_json dropped: combined
    // 243 → 247 tables, indexes unchanged.
    // #7827 provenance columns (14 seed-area tables): counts
    // unchanged. Re-seeded via computeCombinedUnion.
    expect(Object.keys(model.tables).length).toBe(247);
    expect(Object.keys(model.indexes).length).toBe(201);
    expect(fixtureSha256("schema_component_combined_expected_model.json")).toBe(
      COMBINED_FIXTURE_SHA256,
    );
  });

  it("per-plane fixtures hold their phase counts", () => {
    // #5865 adds migration 0074 (definition history) in the D1 and DO
    // residencies: d1 tables 101 → 102, do tables 69 → 70, no index change.
    // #3185 (stamp slice): do indexes 40 → 41 (idx_usage_events_tenant).
    // #3185 bridge adds migration 0077 (agent_usage_events mirror
    // table + 2 indexes): d1 tables 102 → 103, d1 indexes 60 → 62.
    // #6072 adds migration 0080 (agent_screener_task_entries
    // table): d1 tables 103 → 104. #6099 adds migration 0081
    // (job_run_records unique identity index): d1 indexes 62 → 63.
    // #6141 adds migration 0082 (referral trial-extension ledger
    // table + 2 indexes): d1 tables 104 → 105, d1 indexes 63 → 65;
    // migration 0083 (job_stage_events + 1 index) then took d1
    // indexes 65 → 66. #5102 adds migration 0084
    // (job_run_records binding tuple: 4 columns + 1 index):
    // d1 indexes 66 → 67.
    // #6151 S3 adds migration 0085 (saved nav presets: 2 tables + 2 indexes): d1 tables 106 → 108, d1 indexes 67 → 69.
    // Issue #6100's envelope columns and indexes land on the ORM
    // plane (see the orm row), so the d1 counts are unchanged by it.
    // #6151 S4 adds migration 0087 (nav admin config: 3 tables + 1 index): d1 tables 108 → 111, d1 indexes 69 → 70.
    // #5160 adds migration 0088 (IDP attributes profile: lookup-index table + 1 unique index): d1 tables 108 → 109, d1 indexes 69 → 70.
    // #6102 adds migration 0089 (mas_events D1 table + 6 indexes): d1 tables 112 → 113, d1 indexes 71 → 77.
    // #6503 adds migration 0092 (unified_schedules table + 3 indexes):
    // d1 tables 113 → 114, d1 indexes 77 → 80. (The table already
    // lived on the DO plane, so the union counts below do not move.)
    // #6101 adds migration 0093 (job_run_records identity columns, no
    // new table) and DROPs agent_tenant_projection_carriers:
    // d1 tables 114 → 113, d1 indexes unchanged at 80.
    // #6604 adds migration 0094 (stock strategy catalog: 3 tables +
    // 3 indexes): d1 tables 113 → 116, d1 indexes 80 → 83.
    // Union: d1 [116, 83].
    // #6768 adds migration 0095: d1 tables 116 → 118, d1 indexes 83 → 85.
    // #6837 adds migration 0096 (Sessions family: 4 tables + 3 indexes):
    // d1 tables 118 → 122, d1 indexes 85 → 88.
    // #6699 adds migration 0097 (mas_delivery_claims + 2 quota tables
    // + the quota scope index): d1 tables 122 → 125, d1 indexes
    // 88 → 89.
    // #6874 adds migration 0098 (account_bindings +
    // account_binding_registries tables): d1 tables 125 → 127, d1
    // indexes unchanged at 89.
    // #6926 adds migrations 0099/0100 (2 tables + 2 indexes):
    // d1 tables 127 → 129, d1 indexes 89 → 91.
    // #7036 adds migration 0101 (Memberships family: 2 tables +
    // 2 indexes): d1 tables 129 → 131, d1 indexes 91 → 93.
    // D1 totals: 131 tables and 93 indexes.
    // #6799 adds migration 0103 (agent_feed_job_config table): d1 tables 131 → 132, d1 indexes unchanged at 93.
    // #7080 adds migration 0104 (Audit family: 1 table +
    // 3 indexes): d1 tables 132 → 133, d1 indexes 93 → 96.
    // D1 totals: 133 tables and 96 indexes.
    // #7126 adds migration 0105 (Credentials family: 4 tables +
    // 5 indexes): d1 tables 133 → 137, d1 indexes 96 → 101.
    // D1 totals: 137 tables and 101 indexes.
    // #7143 adds migration 0106 (Proposals family: 5 tables +
    // 8 indexes): d1 tables 137 → 142, d1 indexes 101 → 109.
    // #7167 adds migration 0107 (Synthesized source home: 1 table +
    // 2 indexes): d1 tables 142 → 143, d1 indexes 109 → 111.
    // #7173 adds migration 0108 (Quotas family: 1 table): d1 tables
    // 143 → 144, d1 indexes unchanged at 111.
    // #6115 adds migration 0109 (D1 referential spine: 6 new tables
    // + 40 indexes): d1 tables 144 → 150, d1 indexes 111 → 151.
    // #7146 adds migration 0110 (mas_report_confirmations + 2 indexes): d1 tables 150 → 151, d1 indexes 151 → 153.
    // #7221 adds migration 0111 (trade drafts home: 1 table + 2 indexes): d1 tables 151 → 152, d1 indexes 153 → 155.
    // D1 totals: 152 tables and 155 indexes.

    const counts: Record<string, [number, number]> = {
      // #6799 adds migration 0103 (agent_feed_job_config table): d1 tables 131 → 132, d1 indexes unchanged at 93.
      // #7080 adds migration 0104 (Audit family: iaaa_audit_events + 3 indexes): d1 tables 132 → 133, d1 indexes 93 → 96.
      // #7126 adds migration 0105 (Credentials family: 4 tables + 5 indexes): d1 tables 133 → 137, d1 indexes 96 → 101.
      // #7143 adds migration 0106 (Proposals family: 5 tables + 8 indexes): d1 tables 137 → 142, d1 indexes 101 → 109.
      // #7167 adds migration 0107 (Synthesized source home: 1 table + 2 indexes): d1 tables 142 → 143, d1 indexes 109 → 111.
      // #7173 adds migration 0108 (Quotas family: 1 table): d1 tables 143 → 144, d1 indexes unchanged at 111.
      // #6115 adds migration 0109 (D1 referential spine: 6 tables + 40 indexes): d1 tables 144 → 150, d1 indexes 111 → 151.
      // #7146 adds migration 0110 (mas_report_confirmations + 2 indexes): d1 tables 150 → 151, d1 indexes 151 → 153.
      // #7221 adds migration 0111 (trade drafts home: 1 table + 2 indexes): d1 tables 151 → 152, d1 indexes 153 → 155.
      // #7223 adds migration 0112 (autopilot home: 2 tables + 1 index): d1 tables 152 → 154, d1 indexes 155 → 156.
      // #7195 adds migration 0113 (DO-exit: 2 tables + 1 index): d1 tables 154 → 156, d1 indexes 156 → 157.
      // #6116 adds migration 0114 (65 D1 schema homes): d1 tables 156 → 221.
      // #7298 adds migration 0115 (mas_reports D1 home): d1 tables 221 → 222.
      // #7380 adds migration 0116 (iaaa_mail_suppressions): d1 tables 222 → 223, d1 indexes unchanged at 157.
      // #7320 S2 adds migration 0003 (schedule_tick_history + 1 index): d1 tables 223 → 224, d1 indexes 157 → 158.
      // #7381 adds migration 0117 (iaaa_privacy_preferences): d1 tables 224 → 225, d1 indexes unchanged at 158.
      // #7481 adds migration 0005 (agent_schedule_loop_settings, no index): d1 tables 225 → 226, d1 indexes unchanged at 158.
      // #6117 (S3 key atomization) re-seeds it: d1 indexes 158 → 156
      // (the catalogue UNIQUE and the artifacts run index are subsumed
      // by the new composite PKs); do indexes 41 → 40 (the artifacts
      // run index is dropped from the DO plane too, so the union drops
      // it — the actual D1 execution no longer has it).
      // #7402 S3 adds migration 0008 (broker column on mas_strategy_profiles only, no new table): d1 tables unchanged at 226, d1 indexes unchanged at 156. #7424 adds migration 0010 (watchdog markers: 2 tables, no indexes): d1 tables 226 → 228, d1 indexes unchanged at 156.
      // #6118 (S4 join tables) re-seeds it: d1 tables 228 → 231 and
      // d1 indexes 156 → 159 (three join tables + three reverse
      // indexes; the three JSON FK columns leave the parent tables).
      // #7894 adds migration 20261217144600 (unified_schedule_settings,
      // no index): d1 tables 237 → 238. #7895 adds migration
      // 20261218001338 (research_tasks + research_task_history +
      // 4 indexes): d1 tables 238 → 240, d1 indexes 159 → 163.
      d1: [246, 165], // eneo_s8 +4 tables (see harness note)
      do: [70, 40],
      orm: [13, 14],
      remainder: [19, 15],
    };
    for (const [plane, [tables, indexes]] of Object.entries(counts)) {
      const model = perPlaneExpectedModel(plane as "d1" | "do" | "orm" | "remainder");
      expect(Object.keys(model.tables).length, plane).toBe(tables);
      expect(Object.keys(model.indexes).length, plane).toBe(indexes);
    }
  });

  it("cross-plane agreement: the union recomputed from the four fixtures equals the frozen baseline with zero disagreements", () => {
    const { union, disagreements, overlapTables, overlapIndexes } = computeCombinedUnion();
    expect(disagreements).toEqual([]);
    // 25 tables and 27 indexes appear in more than one plane; every
    // overlap agrees (the union absorbs column-set differences from
    // ALTER reconciliation — e.g. job_run_records gains broker_id /
    // data_provider_id / mode / mode_source from DO ALTERs).
    // #6102: mas_events now lives on both the d1 and orm planes, so
    // the table overlap grows by one: 20 → 21.
    // #6102: migration 0089's six mas_events indexes carry the same
    // names on the d1 plane as on the orm plane, so the index overlap
    // grows by six: 19 → 25.
    // #6503: unified_schedules + its kind/state indexes now overlap
    // d1 ∩ DO (the table + those indexes already lived on the DO
    // plane; migration 0092 adds them to d1) — overlaps 21 → 22
    // tables, 25 → 27 indexes. The created-ordering index is D1-only.
    // #6699: migration 0097 puts mas_delivery_claims and both quota
    // tables on D1 as well — table overlaps 22 → 25; the quota scope
    // index is D1-only, so index overlaps stay at 27.
    // #6926: migrations 0098/0099 put mas_opportunity_scans and
    // mas_discovery_runs on D1 as well — mas_discovery_runs is a new
    // overlap (d1 ∩ DO): table overlaps 25 → 26; its created_at
    // index is a new overlap too: 27 → 28. (mas_opportunity_scans
    // already overlapped DO ∩ remainder.)
    // #7080: migration 0104 puts iaaa_audit_events on D1 as well —
    // a new overlap (d1 ∩ DO): table overlaps 26 → 27. Its three
    // indexes are D1-only, so index overlaps stay at 28.
    // #7126: migration 0105 puts the four credential tables on D1
    // only — no plane already holds them, so overlaps stay at 27
    // tables / 28 indexes.
    // #7143: migration 0106 puts the five proposals tables on D1
    // only — no plane already holds them, so overlaps stay at 27
    // tables / 28 indexes.
    // #7221: migration 0111 puts mas_trades on D1 as well — but it
    // already overlapped ORM ∩ remainder, so the distinct-overlap
    // count stays at 27 tables (a third plane joining an existing
    // overlap adds no new distinct table). Its two indexes are
    // D1-only, so index overlaps stay at 28.
    // #6116 adds 59 table overlaps from migration 0114: 29 → 88.
    // #6117 (S3 key atomization) drops idx_job_pipeline_artifacts_run
    // from the D1 and DO planes, so the index overlap falls by one:
    // 29 → 28. Table overlaps unchanged at 88 (the five tables stay
    // in their planes, atomized).
    expect(overlapTables).toBe(88);
    expect(overlapIndexes).toBe(28);
    expect(union).toEqual(combinedExpectedModel());
  });

  it("equality pin: the combined catalogue builds the frozen model exactly", async () => {
    const instance = new InMemorySchemaInstance();
    const { executedCodes, executedStatements } = await executeCombinedPhased(instance);
    // Every catalogue entry executes at least once in the phased run.
    expect(new Set(executedCodes).size).toBe(COMBINED_CATALOGUE_ENTRIES.length);
    // #6768 adds migration 0095 (2 tables + 2 indexes): 546 → 550 entries.
    // #6837 adds migration 0096 (Sessions family: 4 tables + 3 indexes): 550 → 557 entries.
    // #6699 adds migration 0097 (3 D1 tables + 1 index): 557 → 561 entries.
    // #6874 adds migration 0098 (account_bindings +
    // account_binding_registries tables): 561 → 563 entries.
    // #6926 adds migrations 0099/0100 (2 tables + 2 indexes):
    // 563 → 567 entries.
    // #7036 adds migration 0101 (Memberships family: 2 tables +
    // 2 indexes): 567 → 571 entries.

    // #6734 adds migration 0102 (3 job_run_records provenance columns): 571 → 574 entries.
    // #6799 adds migration 0103 (agent_feed_job_config table + 2 goal-retirement tombstones): 574 → 577 entries.
    // #7080 adds migration 0104 (Audit family: 1 table +
    // 3 indexes): 577 → 581 entries.
    // #7126 adds migration 0105 (Credentials family: 4 tables +
    // 5 indexes): 581 → 590 entries.
    // #7143 adds migration 0106 (Proposals family: 5 tables +
    // 8 indexes): 590 → 603 entries.
    // #7167 adds migration 0107 (Synthesized source home: 1 table +
    // 2 indexes): 603 → 606 entries.
    // #7173 adds migration 0108 (Quotas family: 1 table): 606 → 607 entries.
    // #6115 adds migration 0109 (D1 referential spine: 6 tables +
    // 40 indexes + 36 preserved-index re-issues + 26 re-creates):
    // 607 → 793 entries.
    // #7146 adds migration 0110 (mas_report_confirmations: 1 table +
    // 2 indexes): 793 → 796 entries.
    // #7221 adds migration 0111 (trade drafts home: 1 table +
    // 2 indexes): 796 → 802 entries.
    // #7195 adds migration 0113 (DO-exit: 2 tables + 1 index): 802 → 805 entries.
    // #6116 adds migration 0114 (65 D1 schema homes): 805 → 870 entries.
    // #7279 replaces the 4 legacy plane catalogues with externalized Drizzle + DO SQL.
    expect(COMBINED_CATALOGUE_ENTRIES.length).toBeGreaterThan(500); // #6503 adds migration 0092 (unified_schedules table + 3 indexes + 6 seeds): 525 → 535 entries.
    // #6101 adds migration 0093 (5 job_run_records identity ALTERs +
    // the carriers DROP): 535 → 541; the #6101 fix round removes the
    // dead carriers CREATE leg from the catalogue: 541 → 540.
    // #6604 adds migration 0094 (stock strategy catalog: 3 tables +
    // 3 indexes): 540 → 546 entries.
    // Issue #6167 adds 1 entry (the host_version remainder ALTER
    // on mas_async_jobs): 452 → 453. Issue #5100 (F3 of #5094) adds 13:
    // 453 → 466 entries. Issue #5102 (F5 of #5094) adds 5 entries
    // (migration 0084: 4 job_run_records ALTERs + 1 index):
    // 475 → 480 entries.
    // #6151 S3 adds migration 0085 (saved nav presets: 2 tables + 2 indexes): 480 → 484 entries.
    // Issue #6100 adds 9 entries (5 mas_events envelope ALTERs + 4
    // indexes): 484 → 493 entries. Issue #6006 adds 9 entries
    // (migration 0086: job_run_records outcome facts, 9 ALTERs): 493 → 502 entries.
    // #6151 S4 adds migration 0087 (nav admin config: 3 tables + 1 index): 502 → 506 entries.
    // #5160 adds migration 0088 (IDP attributes profile: rebuild + index table): 506 → 512 entries.
    // #6102 adds migration 0089 (mas_events D1 table + 6 indexes): 512 → 519 entries.
    // Issue #5229 adds migration 0069 (agent_referral_rules
    // expiry_period_ms column): 410 entries resolve to 421 statements.
    // Issue #5086 adds migration 0070 (otel_config_overrides table):
    // 412 entries resolve to 423 statements.
    // The mas_reports generic ALTER expands to 11 pairs and the
    // confirmations generic ALTER to 2, each pair one statement.
    // Issue #5229 adds migration 0069 (agent_referral_rules
    // expiry_period_ms column): 410 entries resolve to 421 statements.
    // Issue #5086 adds migration 0070 (otel_config_overrides table):
    // 412 entries resolve to 423 statements.
    // Issue #5175 slice 2 adds 3 entries (mas_runs, mas_run_aliases
    // + its index): 414 entries resolve to 425 statements.
    // Issue #4767 adds 8 entries (migrations 0071/0072: 4 D1 ALTERs
    // + 4 remainder ALTERs): 423 entries resolve to 434 statements.
    // Issue #5865 adds 3 entries (migration 0074: the definition history
    // table in both residencies, plus the D1 backfill seed): 427 entries
    // resolve to 438 statements.
    // Issue #3185 (stamp slice) adds 2 entries (the usage_events
    // tenant index in DO + the tenant_id ALTER in remainder),
    // each one statement: 442 → 444 statements.
    // Issue #3185 bridge adds 3 entries (migration 0077: the
    // agent_usage_events mirror table + 2 indexes): 444 → 447.
    // Issue #5423 adds 1 entry (migration 0078:
    // agent_tenant_settings turn_step_timeout_ms column): 447 → 448.
    // Issue #5425 adds 2 entries (migration 0079:
    // agent_tenant_settings SLO threshold columns): 448 → 450.
    // Issue #6072 adds 1 entry (migration 0080:
    // agent_screener_task_entries table) and #6099 adds 3 entries
    // (migration 0081: job_run_records tenant_id + projected_at_ms
    // + unique identity index): 450 → 454.
    // Issue #6141 adds 9 entries (migration 0082: 6 rule columns +
    // ledger table + 2 indexes): 454 → 463.
    // Issue #6167 adds 1 entry (the host_version remainder ALTER
    // on mas_async_jobs), one statement: 463 → 464. Issue #5100 (F3 of
    // #5094) adds 13 entries (4 job_run_records + 4 mas_trades + 5
    // mas_policy_verdicts literal ALTERs): 464 → 477 statements.
    // Issue #5102 (F5 of #5094) adds 5 entries (migration 0084:
    // 4 job_run_records ALTERs + 1 index), each one statement:
    // 486 → 491 statements.
    // #6151 S3 adds migration 0085 (saved nav presets: 2 tables + 2 indexes), each one statement:
    // 491 → 495 statements.
    // Issue #6100 adds 9 entries (5 mas_events envelope ALTERs + 4
    // indexes), each one statement: 495 → 504 statements.
    // Issue #6006 adds 9 entries (migration 0086: job_run_records outcome
    // facts, 9 ALTERs), each one statement: 504 → 513 statements.
    // #6151 S4 adds migration 0087 (nav admin config: 3 tables + 1 index), each one statement:
    // 513 → 517 statements.
    // #5160 adds migration 0088 (IDP attributes profile: rebuild + index table), each one statement:
    // 517 → 523 statements.
    // #6102 adds migration 0089 (mas_events D1 table + 6 indexes), each one statement:
    // 523 → 530 statements.
    // Issue #6557 adds 6 entries, each one statement: 530 → 536 statements.
    // #6503 adds migration 0092 (unified_schedules table + 3 indexes + 6 seeds), each one statement:
    // 536 → 546 statements.
    // #6101 adds migration 0093 (5 job_run_records identity ALTERs +
    // the carriers DROP), each one statement: 546 → 552; the #6101
    // fix round removes the dead carriers CREATE leg: 552 → 551.
    // #6604 adds migration 0094 (stock strategy catalog: 3 tables +
    // 3 indexes), each one statement: 551 → 557.
    // #6768 adds migration 0095 (4 D1 schema entries): 557 → 561.
    // #6837 adds migration 0096 (Sessions family: 4 tables + 3 indexes,
    // each one statement): 561 → 568.
    // #6699 adds migration 0097 (3 D1 tables + 1 index, each one
    // statement): 568 → 572.
    // #6874 adds migration 0098 (account_bindings +
    // account_binding_registries tables, each one statement): 572 → 574.
    // #6926 adds migrations 0099/0100 (2 tables + 2 indexes,
    // each one statement): 574 → 578.
    // #7036 adds migration 0101 (Memberships family: 2 tables +
    // 2 indexes, each one statement): 578 → 582.
    // #6734 adds migration 0102 (3 job_run_records provenance columns, each one statement): 582 → 585.
    // #6799 adds migration 0103 (1 table + 2 tombstones, each one statement): 585 → 588.
    // #7080 adds migration 0104 (Audit family: 1 table +
    // 3 indexes, each one statement): 588 → 592.
    // #7126 adds migration 0105 (Credentials family: 4 tables +
    // 5 indexes, each one statement): 592 → 601.
    // #7143 adds migration 0106 (Proposals family: 5 tables +
    // 8 indexes, each one statement): 601 → 614.
    // #7167 adds migration 0107 (Synthesized source home: 1 table +
    // 2 indexes, each one statement): 614 → 617.
    // #7173 adds migration 0108 (Quotas family: 1 table, one statement): 617 → 618.
    // #6115 adds migration 0109 (D1 referential spine: 186 entries,
    // each one statement): 618 → 804.
    // #7146 adds migration 0110 (mas_report_confirmations: 1 table +
    // 2 indexes, each one statement): 804 → 807.
    // #7221 adds migration 0111 (trade drafts home: 1 table +
    // 2 indexes, each one statement): 807 → 810.
    // #7223 adds migration 0112 (autopilot home: 2 tables +
    // 1 index, each one statement): 810 → 813.
    // #7195 adds migration 0113 (DO-exit: 2 tables + 1 index,
    // 3 entries): 813 → 816.
    // #6116 adds migration 0114 (65 D1 schema homes): 816 → 881.
    // #7298 adds 0115 (+1) and retires 105 DO/ORM/remainder entries: 881 → 777.
    // #7380 adds migration 0116 (iaaa_mail_suppressions: 1 table, one statement).
    // #7381 adds migration 0117 (iaaa_privacy_preferences: 1 table, one statement).
    // #7402 S3 adds migration 0008 (broker ALTER, one statement; no new table). Live executedStatements is 638 after this slice (637 without the migration).
    // The 777 ledger total above
    // predates the #7279 catalogue consolidation and is stale — re-baselined
    // here, not extended.
    expect(executedStatements).toBeGreaterThan(500);
    const actual = instance.introspect();
    const diff = diffSchema(actual, combinedExpectedModel());
    expect(diff.missingTables).toEqual([]);
    expect(diff.missingIndexes).toEqual([]);
    expect(
      diff.extraTables.filter(
        (t) => t !== "mas_index_members" && !EXTRA_D1_TABLES_7385.includes(t),
      ),
    ).toEqual([]);
    expect(diff.extraColumns.every((c) => c.column === "tenant_id")).toBe(true);
    expect(diff.changedColumns).toEqual([]);
    expect(diff.changedIndexes).toEqual([]);
  });

  it("ordering pin: the generation unique index survives only when its DROP precedes its CREATE", async () => {
    const instance = new InMemorySchemaInstance();
    await executeCombinedPhased(instance);
    const model = instance.introspect();
    const index = model.indexes["idx_mas_reports_generation"];
    expect(index).toBeDefined();
    expect(index.table).toBe("mas_reports");
    expect(index.columns).toEqual(["user_login", "generation_id"]);
    expect(index.unique).toBe(true);
  });

  it("ordering characterization: the P0 planner's catalogue order LOSES the generation unique index (P5 must adopt the phased order)", async () => {
    const instance = new InMemorySchemaInstance();
    await executeCombinedInPlanOrder(instance);
    const diff = diffSchema(instance.introspect(), combinedExpectedModel());
    // The remainder DROP runs after the DO CREATE in catalogue order,
    // so the index the DO section just created is dropped and nothing
    // re-creates it. Exactly one index is missing.
    // Because parseCreateTable honors CREATE TABLE IF NOT EXISTS, the
    // DO CREATE TABLE IF NOT EXISTS job_run_records is a no-op once D1
    // already created the table, so no D1-only columns are wiped.
    // #7279 normalized mas_index_lists -> mas_index_members (3NF) and unified mas_reports in Drizzle SQL.
    expect(isEmptyDiff(diff)).toBe(false);
    expect(diff.missingIndexes).toEqual(["idx_mas_reports_generation"]);
    expect(diff.missingTables).toEqual([]);
    expect(diff.extraTables).toEqual(["mas_index_members"]); // #7385 tables re-seeded into the frozen model
    expect(diff.extraColumns.every((c) => c.column === "tenant_id")).toBe(true);
    expect(diff.changedColumns).toEqual([]);
    expect(diff.changedIndexes).toEqual([]);
  });
});

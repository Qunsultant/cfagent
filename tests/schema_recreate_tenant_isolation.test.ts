/**
 * #4282 P4 — recreate + tenant isolation (red team).
 *
 * What this suite pins:
 *  - recreate twice: the second run is a provable no-op report — zero
 *    statements executed, the report lists zero changes. The runner
 *    diff-gates at the run level: it introspects first, and an empty
 *    diff plans zero steps. (It does NOT yet select only the steps
 *    that close a non-empty diff — that delta-to-steps mapping is a
 *    P5 production requirement, named in the P4 build report; the
 *    harness cannot prove real-SQLite re-execution safety, only
 *    harness-level idempotence.)
 *  - tenant isolation: a recreate in one tenant cannot create/alter
 *    another tenant's tables. Isolation is structural — one executor
 *    is bound to one tenant's instance, and the runner receives
 *    exactly one executor. The pin proves it by execution: two
 *    instances, a recreate through one leaves the other byte-empty.
 *  - sabotage: a cross-tenant scope is rejected before anything
 *    executes; an unknown statement code is rejected before anything
 *    executes (P0 enforcement point: executeStatement in
 *    src/data/schemaComponent/executor.ts — "there is no raw-SQL
 *    entry point in this component"); a step forced to fail mid-run
 *    leaves a truthful partial report and a safe re-run.
 *  - the silent-degrade index path (survey §4.8) is REPORTED as a
 *    recreate failure, never silently continued. Decision (P4):
 *    REPORT, not FIX. In the recreate path the unique-index CREATE
 *    failure is an honest EXECUTION_FAILED in the report — this suite
 *    forces exactly that failure and proves the report names it and
 *    the post-run equality check fails visibly. The adapter's own
 *    ensureSchema guard (doSqliteCanonicalReportStoreAdapter) stays
 *    in P4: rethrowing there would break every report write for a DO
 *    holding legacy duplicate rows, and the safe fix needs a dedupe
 *    decision. Named follow-up for the parent to file: #4282
 *    follow-up — adapter ensureSchema silent-degrade guard
 *    (dedupe-or-report decision for the production ensure path).
 *
 * Tenant model: there is no "tenant" concept in the schema component
 * (grep: only tenant_id columns/indexes in D1 entries). A tenant is
 * one InMemorySchemaInstance + the executor bound to it. The runner
 * takes the tenant scope and the executor together and refuses a
 * mismatch before executing anything.
 */
import { describe, expect, it } from "vitest";
import {
  buildCombinedCatalogue,
  combinedExpectedModel,
  runTenantRecreate,
  TenantExecutor,
  TenantScopeError,
  UNCREATABLE_LAYERS,
} from "./schema_equality_harness";
import {
  diffSchema,
  InMemorySchemaInstance,
  isEmptyDiff,
} from "../src/data/schemaComponent/equalityHarness";
import { SchemaComponentError } from "../src/data/schemaComponent/schemaErrors";

const UNIQUE_INDEX_CODE = "schema.d1.mas_reports.create_unique_index_idx_mas_reports_generation";

describe("recreate + tenant isolation (#4282 P4)", () => {
  it("recreate twice: the second run is a provable no-op report", async () => {
    const instance = new InMemorySchemaInstance();
    const executor = new TenantExecutor("tenant-a", instance);
    const first = await runTenantRecreate({
      catalogue: buildCombinedCatalogue(),
      expected: combinedExpectedModel(),
      tenant: "tenant-a",
      executor,
      uncreatable: UNCREATABLE_LAYERS,
    });
    // Issue #4623 adds one probed DO statement (mas_async_jobs.tenant_id): 416 → 417.
    // Issue #4654 adds the mas_trades stop_price reconciliation: 417 → 418.
    // Issue #3261 adds the agent_user_profiles email column (migration 0068): 419 → 420.
    // Issue #5229 adds the agent_referral_rules expiry_period_ms column (migration 0069): 420 → 421.
    // Issue #5175 slice 2 adds mas_runs + mas_run_aliases + its index: 422 → 425.
    // Issue #5086 adds migration 0070 (otel_config_overrides table): 425 → 426.
    // Issue #4767 adds migrations 0071/0072 (4 D1 + 4 remainder ALTERs): 426 → 434.
    // Issue #4204 adds migration 0073 (D1 job_run_records recent-read index): 434 → 435.
    // Issue #5865 adds migration 0074 (definition history table in both
    // residencies + the D1 backfill seed): 435 → 438.
    // Issue #3185 adds the usage_events tenant stamp (DO index +
    // remainder ALTER): 442 → 444.
    // Issue #3185 bridge adds migration 0077 (agent_usage_events
    // mirror table + 2 indexes): 444 → 447.
    // Issue #5423 adds migration 0078 (agent_tenant_settings
    // turn_step_timeout_ms column): 447 → 448.
    // Issue #5425 adds migration 0079 (agent_tenant_settings
    // SLO threshold columns): 448 → 450.
    // Issue #6072 adds migration 0080 (agent_screener_task_entries
    // table) and #6099 adds migration 0081 (job_run_records
    // tenant_id + projected_at_ms + unique identity index): 450 → 454.
    // Issue #6141 adds migration 0082 (6 agent_referral_rules ALTERs +
    // agent_referral_trial_extensions table + 2 indexes): 454 → 463.
    // Issue #6167 adds the host_version remainder ALTER on
    // mas_async_jobs (1 step): 463 → 464. Issue #5100 (F3 of #5094)
    // adds 13 literal ALTERs (4 job_run_records + 4 mas_trades + 5
    // mas_policy_verdicts): 464 → 477.
    // Issue #5102 (F5 of #5094) adds migration 0084 (job_run_records
    // binding columns: 4 ALTERs + 1 index): 486 → 491.
    // #6151 S3 adds migration 0085 (saved nav presets: 2 tables + 2 indexes): 491 → 495.
    // Issue #6100 adds 5 mas_events envelope ALTERs + 4 indexes:
    // 495 → 504. Issue #6006 adds 9 ALTERs (migration 0086): 504 → 513.
    // #6151 S4 adds migration 0087 (nav admin config: 3 tables + 1 index): 513 → 517.
    // #5160 adds migration 0088 (IDP attributes profile: rebuild + index table): 513 → 519.
    // #6102 adds migration 0089 (mas_events D1 table + 6 indexes): 523 → 530.
    // Issue #6557 adds 6 provenance steps: 530 → 536.
    // #6503 adds migration 0092 (D1 unified_schedules table + 3
    // indexes + 6 seed entries: 5 system schedules + the 9 built-in
    // goals): 536 → 546. Union: 546.
    // #6101 adds migration 0093 (5 job_run_records identity ALTERs +
    // the carriers DROP): 546 → 552; the #6101 fix round removes the
    // dead carriers CREATE leg (the DROP is unselected on a fresh world):
    // 552 → 551.
    // #6604 adds migration 0094 (stock strategy catalog: 3 tables +
    // 3 indexes): 551 → 557. Union: 557.
    // #6768 adds migration 0095 (4 D1 schema steps): 557 → 561.
    // #6837 adds migration 0096 (Sessions family: 4 tables + 3 indexes):
    // 561 → 568.
    // #6699 adds migration 0097 (3 D1 tables + 1 index): 568 → 572.
    // #6874 adds migration 0098 (account_bindings +
    // account_binding_registries tables): 572 → 574.
    // #6926 adds migrations 0099/0100 (2 tables + 2 indexes):
    // 574 → 578.
    // #7036 adds migration 0101 (Memberships family: 2 tables +
    // 2 indexes): 578 → 582.
    // #6734 adds migration 0102 (3 job_run_records provenance columns): 582 → 585.
    // #6799 adds migration 0103 (agent_feed_job_config table + 2 goal tombstones): 585 → 588.
    // #7080 adds migration 0104 (Audit family: 1 table +
    // 3 indexes): 588 → 592.
    // #7126 adds migration 0105 (Credentials family: 4 tables +
    // 5 indexes): 592 → 601.
    // #7143 adds migration 0106 (Proposals family: 5 tables +
    // 8 indexes): 601 → 614.
    // #7167 adds migration 0107 (Synthesized source home: 1 table +
    // 2 indexes): 614 → 617.
    // #7173 adds migration 0108 (Quotas family: 1 table): 617 → 618.
    // #6115 adds migration 0109 (D1 referential spine: 186 entries,
    // each one step): 618 → 804.
    // #7146 adds migration 0110 (mas_report_confirmations: 1 table +
    // 2 indexes): 804 → 807.
    // #7221 adds migration 0111 (trade drafts home: 1 table +
    // 2 indexes): 807 → 813.
    // #7195 adds migration 0113 (DO-exit: 2 tables + 1 index): 813 → 816.
    // #6116 adds migration 0114 (65 D1 schema homes): 816 → 881.
    // #7298 adds migration 0115 (+1) and retires 105 DO/ORM/remainder entries: 881 → 777.
    // #7353 adds migration 0002 (restore 36T9yF2WQ: 1 seed step): 628 → 629.
    // #7380 adds migration 0116 (iaaa_mail_suppressions: 1 table, one step): 629 → 630.
    // #7375 adds 2 seed rows to 0001_seeds.sql (platforms supralab, tenants iros) and #7320 slice 2 adds migration 0003 (schedule_tick_history: 1 table + 1 index): 630 → 634.
    // #7381 adds migration 0117 (iaaa_privacy_preferences: 1 table, one step): 634 → 635.
    // #7146 (one fix) adds migration 0004 (spine default parents: 2 seed rows): 635 → 637.
    // #7481 adds migration 0005 (agent_schedule_loop_settings: 1 table, one step): 637 → 638.
    // #6117 (S3 key atomization) removes 4 D1 index statements (the 2 subsumed UNIQUE indexes + the 2 redundant indexes) and adds 1 remainder ALTER (run_key): 638 → 635.
    // #7146 (seed fix) adds migration 0007 (52 job-definition rows + 52 version rows): 635 → 739.
    // #7402 S3 adds migration 0008 (broker ALTER entry, one step; no new table): 739 → 740.
    // (The two 0007s collided — journal idx 7 + index.ts m0007 — and the
    // profiles migration was renumbered 0007 → 0008 to resolve it.)
    // #7424 adds migration 0010 (watchdog markers: 2 tables, no indexes): 754 → 756.
    // #6118 S4 adds the three join tables + three reverse indexes: 758 → 764 (#7523 base 758); #7558 adds migration 0012 (catalog kind equity rename, one step): 764 → 765; #7385 adds six tables: 765 → 771; #7654 moves 130 seed steps to seeding job: 771 → 641; #7894/#7895 add unified_schedule_settings + research_tasks/research_task_history (+indexes/FK): 641 → 648; union re-entry adds tik_goals/tik_goal_provenance + 2 indexes (#7853) and stock_copilot mode/critic ALTERs (#7530): 648 → 654; ENEO S5 derived-counter drops (2) + preset scope (#8015, 3): 654 → 659; ENEO S8 (#6128) 4 structured tables + features_json drop: 659 → 664.
    expect(first.summary.totalSteps).toBe(664);
    expect(first.summary.executed).toBe(664);
    expect(first.summary.failed).toBe(0);
    expect(first.summary.skipped).toBe(0);
    expect(first.executed).toHaveLength(664);
    expect(first.failed).toEqual([]);
    expect(first.skipped).toEqual([]);
    // Uncreatable layers are deployment facts, not changes: they are
    // listed on every run, including the no-op.
    expect(first.uncreatable).toEqual(UNCREATABLE_LAYERS);
    const firstDiff = diffSchema(instance.introspect(), combinedExpectedModel());
    expect(firstDiff.missingTables).toEqual([]);
    expect(firstDiff.missingIndexes).toEqual([]);
    expect(firstDiff.changedColumns).toEqual([]);
    expect(firstDiff.changedIndexes).toEqual([]);
    expect(firstDiff.extraTables).toEqual(["mas_index_members"]);

    const second = await runTenantRecreate({
      catalogue: buildCombinedCatalogue(),
      expected: instance.introspect(),
      tenant: "tenant-a",
      executor,
      uncreatable: UNCREATABLE_LAYERS,
    });
    expect(second.summary.totalSteps).toBe(0);
    expect(second.summary.executed).toBe(0);
    expect(second.executed).toEqual([]);
    expect(second.failed).toEqual([]);
    expect(second.skipped).toEqual([]);
    expect(second.uncreatable).toEqual(UNCREATABLE_LAYERS);
    const secondDiff = diffSchema(instance.introspect(), combinedExpectedModel());
    expect(secondDiff.missingTables).toEqual([]);
    expect(secondDiff.missingIndexes).toEqual([]);
  });

  it("tenant isolation: a recreate in one tenant cannot create/alter another tenant's tables", async () => {
    const instanceA = new InMemorySchemaInstance();
    const instanceB = new InMemorySchemaInstance();
    const executorA = new TenantExecutor("tenant-a", instanceA);
    await runTenantRecreate({
      catalogue: buildCombinedCatalogue(),
      expected: combinedExpectedModel(),
      tenant: "tenant-a",
      executor: executorA,
      uncreatable: UNCREATABLE_LAYERS,
    });
    const diffA = diffSchema(instanceA.introspect(), combinedExpectedModel());
    expect(diffA.missingTables).toEqual([]);
    expect(diffA.missingIndexes).toEqual([]);
    expect(diffA.changedColumns).toEqual([]);
    expect(diffA.changedIndexes).toEqual([]);
    // Tenant B is byte-empty: zero tables, zero indexes.
    const modelB = instanceB.introspect();
    expect(Object.keys(modelB.tables)).toEqual([]);
    expect(Object.keys(modelB.indexes)).toEqual([]);

    // And the reverse: recreating B leaves A exactly as it was.
    const executorB = new TenantExecutor("tenant-b", instanceB);
    await runTenantRecreate({
      catalogue: buildCombinedCatalogue(),
      expected: combinedExpectedModel(),
      tenant: "tenant-b",
      executor: executorB,
      uncreatable: UNCREATABLE_LAYERS,
    });
    const diffB = diffSchema(instanceB.introspect(), combinedExpectedModel());
    expect(diffB.missingTables).toEqual([]);
    expect(diffB.missingIndexes).toEqual([]);
    const diffAAfter = diffSchema(instanceA.introspect(), combinedExpectedModel());
    expect(diffAAfter.missingTables).toEqual([]);
    expect(diffAAfter.missingIndexes).toEqual([]);
  });

  it("sabotage: a cross-tenant scope is rejected before anything executes", async () => {
    const instanceA = new InMemorySchemaInstance();
    const instanceB = new InMemorySchemaInstance();
    // Scope says tenant-a; the executor is bound to tenant-b.
    const executorB = new TenantExecutor("tenant-b", instanceB);
    const error = await runTenantRecreate({
      catalogue: buildCombinedCatalogue(),
      expected: combinedExpectedModel(),
      tenant: "tenant-a",
      executor: executorB,
      uncreatable: UNCREATABLE_LAYERS,
    }).catch((err: unknown) => err);
    expect(error).toBeInstanceOf(TenantScopeError);
    expect((error as Error).message).toMatch(/tenant-a/);
    expect((error as Error).message).toMatch(/tenant-b/);
    // Zero statements executed on either instance.
    expect(Object.keys(instanceA.introspect().tables)).toEqual([]);
    expect(Object.keys(instanceB.introspect().tables)).toEqual([]);
  });

  it("sabotage: an unknown statement code is rejected before anything executes", async () => {
    const instance = new InMemorySchemaInstance();
    const executor = new TenantExecutor("tenant-a", instance);
    // A plan step naming a code the catalogue never registered.
    // Enforcement point (P0): executeStatement in
    // src/data/schemaComponent/executor.ts — an uncoded statement
    // cannot execute; there is no raw-SQL entry point.
    const error = await runTenantRecreate({
      catalogue: buildCombinedCatalogue(),
      expected: combinedExpectedModel(),
      tenant: "tenant-a",
      executor,
      uncreatable: UNCREATABLE_LAYERS,
      extraSteps: [
        {
          code: "schema.do.nope.create_table",
          params: {},
          order: 999,
        },
      ],
    }).catch((err: unknown) => err);
    expect(error).toBeInstanceOf(SchemaComponentError);
    expect((error as SchemaComponentError).code).toBe("SCHEMA_UNKNOWN_CODE");
    expect(Object.keys(instance.introspect().tables)).toEqual([]);
  });

  it("sabotage + silent-degrade: a forced failure at the generation unique index leaves a truthful partial report and a safe re-run", async () => {
    const instance = new InMemorySchemaInstance();
    const throwing = new TenantExecutor("tenant-a", instance, (sql: string) => {
      // The real duplicate-values failure, simulated at the executor:
      // the unique-index CREATE throws exactly as SQLite would when
      // legacy duplicate (user_login, generation_id) pairs exist.
      return sql.includes("idx_mas_reports_generation") && sql.includes("CREATE UNIQUE INDEX");
    });
    const partial = await runTenantRecreate({
      catalogue: buildCombinedCatalogue(),
      expected: combinedExpectedModel(),
      tenant: "tenant-a",
      executor: throwing,
      uncreatable: UNCREATABLE_LAYERS,
    });
    // The report is truthful: everything before the failing step
    // executed, the failing step is named, everything after it is
    // skipped — and the three counts sum to the 756 resolved steps.
    // (#7353 adds migration 0002: 628 → 629; #7380 adds migration
    // 0116: 629 → 630; #7375 adds 2 seed rows and #7320 slice 2 adds migration 0003: 630 → 634; #7381 adds migration 0117: 634 → 635; #7146 (one fix) adds migration 0004: 635 → 637; #7481 adds migration 0005: 637 → 638; #6117 (S3 key atomization) removes 4 D1 index statements and adds 1 remainder ALTER (run_key): 638 → 635; #7146 (seed fix) adds migration 0007: 635 → 739; #7402 S3 adds migration 0008 (broker ALTER, one step): 739 → 740; #7424 adds migration 0010 (watchdog markers, 2 tables): 754 → 756. #7558 adds migration 0011 (catalog kind equity rename, one step): 756 → 757. The 813 trail below is
    // the pre-#7195/#6116/#7298 population.)
    // (#6102 adds migration 0089: 523 → 530; #6557 adds 6: → 536; #6503 adds migration 0092: 536 → 546; #6101 adds migration 0093: 546 → 552, minus the removed carriers CREATE leg: 552 → 551; #6604 adds migration 0094: 551 → 557; #6768 adds migration 0095: 557 → 561; #6837 adds migration 0096: 561 → 568; #6699 adds migration 0097: 568 → 572; #6874 adds migration 0098: 572 → 574; #6926 adds migrations 0099/0100: 574 → 578; #7036 adds migration 0101: 578 → 582; #6734 adds migration 0102: 582 → 585; #6799 adds migration 0103: 585 → 588; #7080 adds migration 0104: 588 → 592; #7126 adds migration 0105: 592 → 601; #7143 adds migration 0106: 601 → 614; #7167 adds migration 0107: 614 → 617; #7173 adds migration 0108: 617 → 618; #6115 adds migration 0109: 618 → 804; #7146 adds migration 0110: 804 → 807; #7221 adds migration 0111: 807 → 813.)
    expect(partial.summary.failed).toBe(1);
    expect(partial.failed).toHaveLength(1);
    expect(partial.failed[0].code).toBe(UNIQUE_INDEX_CODE);
    // #6837 adds migration 0096 (Sessions family: 4 tables + 3 indexes):
    // 561 → 568.
    // #6699 adds migration 0097 (3 D1 tables + 1 index): 568 → 572.
    // #6874 adds migration 0098 (account_bindings +
    // account_binding_registries tables): 572 → 574.
    // #6926 adds migrations 0099/0100 (2 tables + 2 indexes):
    // 574 → 578.
    // #7036 adds migration 0101 (Memberships family: 2 tables +
    // 2 indexes): 578 → 582.
    // #6734 adds migration 0102 (3 job_run_records provenance columns): 582 → 585.
    // #6799 adds migration 0103: 585 → 588.
    // #7080 adds migration 0104 (Audit family: 1 table +
    // 3 indexes): 588 → 592.
    // #7126 adds migration 0105 (Credentials family: 4 tables +
    // 5 indexes): 592 → 601.
    // #7143 adds migration 0106 (Proposals family: 5 tables +
    // 8 indexes): 601 → 614.
    // #7167 adds migration 0107 (Synthesized source home: 1 table +
    // 2 indexes): 614 → 617.
    // #7173 adds migration 0108 (Quotas family: 1 table): 617 → 618.
    // #6115 adds migration 0109 (D1 referential spine: 186 entries,
    // each one step): 618 → 804.
    // #7146 adds migration 0110 (mas_report_confirmations: 1 table +
    // 2 indexes): 804 → 807.
    // #7221 adds migration 0111 (trade drafts home: 1 table +
    // 2 indexes): 807 → 813.

    expect(partial.summary.executed + partial.summary.failed + partial.summary.skipped).toBe(664);
    expect(partial.summary.totalSteps).toBe(664);
    // The degradation is VISIBLE, never silent: the post-run equality
    // check fails. The missing indexes are exactly the failed step's
    // index plus the indexes of the skipped steps (the run stopped in
    // the index phase, so every index after the failing one was never
    // created) — derived from the report, not assumed.
    const diff = diffSchema(instance.introspect(), combinedExpectedModel());
    expect(isEmptyDiff(diff)).toBe(false);
    const catalogue = buildCombinedCatalogue();
    const expectedMissing = new Set<string>();
    // Twin steps (#4204): the D1 migration step and the ORM plane's
    // duplicate create the same index; when the D1 twin executes
    // before the failure, the ORM twin lands in `skipped` but the
    // index is present — so an index an executed CREATE step created
    // is never missing, even when its twin was skipped. (CREATE
    // only: the DROP entry carries the same index name but creates
    // nothing, so it must not subtract — the failed generation
    // unique index is missing even though its DROP executed.)
    const executedIndexes = new Set<string>();
    for (const code of partial.executed) {
      const entry = catalogue.get(code);
      if (entry.index && /^CREATE (UNIQUE )?INDEX/i.test(entry.statement.trim())) {
        executedIndexes.add(entry.index);
      }
    }
    const expectedModel = combinedExpectedModel();
    const expectedIndexSet = new Set(Object.keys(expectedModel.indexes));
    for (const code of [partial.failed[0].code, ...partial.skipped]) {
      const entry = catalogue.get(code);
      if (entry.index && !executedIndexes.has(entry.index) && expectedIndexSet.has(entry.index)) {
        expectedMissing.add(entry.index);
      }
    }
    expect(expectedMissing.has("idx_mas_reports_generation")).toBe(true);
    expect(new Set(diff.missingIndexes)).toEqual(expectedMissing);
    expect(diff.missingTables).toEqual([]);

    // Safe re-run: a healthy executor completes the recreate and the
    // model satisfies the expected schema.
    const healthy = new TenantExecutor("tenant-a", instance);
    const rerun = await runTenantRecreate({
      catalogue: buildCombinedCatalogue(),
      expected: combinedExpectedModel(),
      tenant: "tenant-a",
      executor: healthy,
      uncreatable: UNCREATABLE_LAYERS,
    });
    expect(rerun.summary.failed).toBe(0);
    expect(rerun.summary.skipped).toBe(0);
    const rerunDiff = diffSchema(instance.introspect(), combinedExpectedModel());
    expect(rerunDiff.missingTables).toEqual([]);
    expect(rerunDiff.missingIndexes).toEqual([]);
    expect(rerunDiff.changedColumns).toEqual([]);
    expect(rerunDiff.changedIndexes).toEqual([]);
  });
});

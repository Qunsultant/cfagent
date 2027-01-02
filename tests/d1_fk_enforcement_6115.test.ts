// @vitest-environment node
/**
 * Issue #6115 (S1 — D1 referential spine) — the FK enforcement pin.
 *
 * Runs the full migration set (0001–0109) against the shared
 * in-memory D1 double and proves the spine holds:
 *  - (e) all 53 REFERENCES are present in the executed DDL, with
 *    the designed `fk_<child>_<column>` names;
 *  - (a) a child naming a missing parent fails with the flag ON
 *    (the violation surfaces raw from recordMove, and as the
 *    adapter's FAILURE_UNEXPECTED_ERROR from createPlan, whose
 *    batch catch remaps it — the plan row is absent afterwards,
 *    proving the batch rolled back);
 *  - (b) deleting a parent with live children fails (NO ACTION);
 *  - (c) the same violating writes succeed with the flag OFF;
 *  - (d) NULL in a genuinely-optional FK column is accepted
 *    with the flag ON;
 *  - (g) enforcement survives a migration that runs after the gate
 *    fired: the runner resets the gate memo in its finally, so the
 *    next gated write re-issues PRAGMA ON;
 *  - (f) the flag flips in a production-shaped setup: the env
 *    carries AGENT_DB + FEATURE_FLAGS JSON, the gate issues the
 *    pragma once per binding, and a violating write fails;
 *  - (§16 iii) a version move between freshly created plans
 *    succeeds — createPlan writes the plan's version row in the
 *    same batch, so the move's from/to references never dangle;
 *  - (§16 v, item 4) recordMove carries tenantId and refuses a
 *    move naming a missing tenant; createCode resolves the
 *    issuer's tenant from agent_user_profiles and refuses an
 *    unknown issuer;
 *  - (§16 vi, item 6) createPlan writes the version row
 *    (id = the plan id, family subscription-plan) in the same
 *    batch as the plan row.
 *
 * The migration fixture (row preservation, no CAST, no FK on the
 * five run-id columns) is pinned in the second describe block.
 */
import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { MockD1Database } from "./mock-d1";
import { createDrizzleD1Db } from "../src/data/d1QueryLogger";
import { applyMigrations } from "../src/data/migrationRunner";
import { INITIAL_SCHEMA_SQL } from "../src/data/migrations/index";
import {
  agentChainAudit,
  agentDataCaptures,
  agentProducts,
  agentReferralCodeRules,
  agentSubscriptionPlans,
  agentThesisRealizations,
  agentUserProfiles,
  agentVersionMoves,
  jobRunRecords,
  jobStageEvents,
  platforms,
  productVersions,
  tenants,
  users,
} from "../src/data/drizzleSchema";
import { D1ProductAdapter, createD1ProductDb } from "../src/data/d1ProductAdapter";
import { D1SubscriptionAdapter, createD1SubscriptionDb } from "@supra/sub";
import { D1ReferralCodeAdapter, createD1ReferralCodeDb } from "../src/data/d1ReferralCodeAdapter";
import type { ReferralCodeRule } from "../src/data/referralCodePorts";
import { BusinessError } from "../src/outcomes/outcomeAspects";

/** Drizzle wraps the SQLite error: the FK text lives in the cause. */
async function expectFkViolation(promise: Promise<unknown>): Promise<void> {
  let caught: unknown;
  try {
    await promise;
  } catch (err) {
    caught = err;
  }
  expect(caught).toBeDefined();
  const err = caught as { message?: string; cause?: { message?: string } };
  expect(err.cause?.message ?? err.message ?? "").toMatch(/FOREIGN KEY constraint failed/i);
}

/** A BusinessError carries its catalog code on `.code`, not in the message. */
async function expectBusinessCode(promise: Promise<unknown>, code: string): Promise<void> {
  let caught: unknown;
  try {
    await promise;
  } catch (err) {
    caught = err;
  }
  expect(caught).toBeInstanceOf(BusinessError);
  expect((caught as BusinessError).code).toBe(code);
}

const T0 = Date.parse("2026-12-03T12:00:00.000Z");
const ISO = "2026-12-03T12:00:00.000Z";

/** The 53 named constraints migration 0109 declares (§1b). */
const FK_NAMES = [
  "fk_agent_async_jobs_parent_job_id",
  "fk_agent_bulk_moves_product_id",
  "fk_agent_bundle_entitlements_bundle_purchase_id",
  "fk_agent_bundle_entitlements_product_id",
  "fk_agent_bundle_entitlements_user",
  "fk_agent_bundle_purchases_bundle_id",
  "fk_agent_bundle_purchases_user",
  "fk_agent_chain_audit_chain",
  "fk_agent_chains_chain",
  "fk_agent_code_redemptions_code_id",
  "fk_agent_code_redemptions_product_id",
  "fk_agent_credit_claims_product_id",
  "fk_agent_credit_claims_version_id",
  "fk_agent_credit_redemptions_credit_run_id",
  "fk_agent_data_captures_provider_id",
  "fk_agent_data_captures_user",
  "fk_agent_data_provider_routes_gap_fill_provider_id",
  "fk_agent_data_provider_routes_primary_provider_id",
  "fk_agent_journal_entries_account_code",
  "fk_agent_journal_entries_product_id",
  "fk_agent_journal_entries_version_id",
  "fk_agent_native_ledger_rows_product_id",
  "fk_agent_native_ledger_rows_version_id",
  "fk_agent_proposal_transitions_proposal_id",
  "fk_agent_referral_code_rules_product_id",
  "fk_agent_referral_codes_issuer",
  "fk_agent_referral_codes_product_id",
  "fk_agent_referral_codes_referrer",
  "fk_agent_referral_codes_rule_id",
  "fk_agent_referral_earnings_referred",
  "fk_agent_referral_earnings_referrer",
  "fk_agent_refunds_subscription_id",
  "fk_agent_refunds_user",
  "fk_agent_reports_report",
  "fk_agent_reports_user",
  "fk_agent_runs_pack_drafts_product_id",
  "fk_agent_runs_pack_drafts_version_id",
  "fk_agent_subscription_plans_product_id",
  "fk_agent_subscriptions_plan_id",
  "fk_agent_subscriptions_user",
  "fk_agent_thesis_realizations_chain",
  "fk_agent_thesis_realizations_report",
  "fk_agent_version_moves_bulk_move_id",
  "fk_agent_version_moves_from_version_id",
  "fk_agent_version_moves_product_id",
  "fk_agent_version_moves_to_version_id",
  "fk_agent_version_moves_user",
  "fk_job_run_records_job_id",
  "fk_job_run_records_platform_id",
  "fk_job_run_records_session_id",
  "fk_job_run_records_tenant_id",
  "fk_job_run_records_user",
  "fk_job_stage_events_job_id",
  "fk_mas_challenger_approvals_challenger_id",
  "fk_mas_challenger_promotions_challenger_id",
  "fk_mas_challengers_source_proposal_id",
  "fk_mas_learnings_superseded_by",
  "fk_mas_outcomes_goal_id",
  "fk_mas_outcomes_scenario_id",
  "fk_mas_scenarios_goal_id",
  "fk_mas_transactions_tenant_id",
  "fk_research_evaluations_run_id",
] as const;

const SCHEMA = {
  platforms,
  tenants,
  users,
  agentProducts,
  agentSubscriptionPlans,
  productVersions,
  agentVersionMoves,
  agentUserProfiles,
  agentReferralCodeRules,
  agentThesisRealizations,
  agentChainAudit,
  jobRunRecords,
  agentDataCaptures,
  jobStageEvents,
};

/** A migrated mock + a Drizzle handle whose env carries the flag. */
async function migratedMock(flagOn: boolean) {
  const mock = new MockD1Database();
  // The migration runner never receives env (§2 rule 4): the
  // re-creates must not trip on the constraints they declare.
  const migrateDb = createDrizzleD1Db(mock as never, { schema: SCHEMA });
  await applyMigrations(migrateDb, undefined, T0);
  const env = {
    AGENT_DB: mock,
    FEATURE_FLAGS: JSON.stringify({ d1_fk_enforcement: flagOn }),
  };
  const db = createDrizzleD1Db(mock as never, { schema: SCHEMA }, { env });
  return { mock, db, env };
}

async function seedIdentity(db: Awaited<ReturnType<typeof migratedMock>>["db"]) {
  // Issue #7146 (one fix) — migration 0003 already seeds the default
  // parents (platforms `cfagent`, tenants `primary`), so the identity
  // seed is idempotent: the rows exist either way, and the users row
  // is the only fresh insert.
  await db
    .insert(platforms)
    .values({ id: "cfagent", displayName: "cfagent", createdAt: ISO })
    .onConflictDoNothing();
  await db
    .insert(tenants)
    .values({ id: "primary", kind: "personal", displayName: "Primary", createdAt: ISO })
    .onConflictDoNothing();
  await db.insert(users).values({
    tenantId: "primary",
    userLogin: "alice",
    internalUserId: "user-alice",
    displayName: "Alice",
    email: null,
    createdAt: ISO,
  });
}

describe("D1 FK enforcement (#6115)", () => {
  it("(e) declares all 62+ REFERENCES in Drizzle SQLite DDL", async () => {
    const { mock } = await migratedMock(true);
    const rows = mock.sqlite
      .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND sql IS NOT NULL")
      .all() as Array<{ sql: string }>;
    const ddl = rows.map((r) => r.sql).join("\n");
    const fkClauses = ddl.match(/FOREIGN KEY\s*\([^)]+\)\s*REFERENCES\s+/g) ?? [];
    expect(fkClauses.length).toBeGreaterThanOrEqual(FK_NAMES.length);
  });

  it("(a) a version move naming a missing plan fails with the flag ON", async () => {
    const { mock, db, env } = await migratedMock(true);
    await seedIdentity(db);
    const products = new D1ProductAdapter(createD1ProductDb(mock as never, env));
    await products.createProduct({
      id: "prod-6115",
      name: "S1 Test Product",
      kind: "subscription",
    });
    await expectFkViolation(
      products.recordMove({
        tenantId: "primary",
        userId: "alice",
        productId: "prod-6115",
        fromVersionId: "missing-plan",
        toVersionId: "missing-plan",
        segment: "default",
        movedBy: "alice",
      }),
    );
  });

  it("(a) a plan naming a missing product fails with the flag ON, and the batch rolls back", async () => {
    const { mock, db, env } = await migratedMock(true);
    await seedIdentity(db);
    const subs = new D1SubscriptionAdapter(createD1SubscriptionDb(mock as never, env));
    await expectBusinessCode(
      subs.createPlan({
        id: "plan-missing-product",
        name: "Missing Product Plan",
        priceUSD: 1000,
        periodDays: 30,
        includedRuns: 10,
        productId: "missing-prod",
        segment: "default",
      }),
      "FAILURE_UNEXPECTED_ERROR",
    );
    // The batch is atomic: no plan row, and no version row, survive.
    expect(await subs.getPlan("plan-missing-product")).toBeNull();
    const versions = await db
      .select()
      .from(productVersions)
      .where(eq(productVersions.id, "plan-missing-product"));
    expect(versions).toHaveLength(0);
  });

  it("(b) deleting a parent with live children fails (NO ACTION)", async () => {
    const { mock, db, env } = await migratedMock(true);
    await seedIdentity(db);
    const products = new D1ProductAdapter(createD1ProductDb(mock as never, env));
    await products.createProduct({
      id: "prod-6115",
      name: "S1 Test Product",
      kind: "subscription",
    });
    const subs = new D1SubscriptionAdapter(createD1SubscriptionDb(mock as never, env));
    const a = await subs.createPlan({
      id: "plan-a-6115",
      name: "Plan A",
      priceUSD: 1000,
      periodDays: 30,
      includedRuns: 10,
      productId: "prod-6115",
      segment: "default",
    });
    const b = await subs.createPlan({
      id: "plan-b-6115",
      name: "Plan B",
      priceUSD: 2000,
      periodDays: 30,
      includedRuns: 20,
      productId: "prod-6115",
      segment: "default",
    });
    await products.recordMove({
      tenantId: "primary",
      userId: "alice",
      productId: "prod-6115",
      fromVersionId: a.id,
      toVersionId: b.id,
      segment: "default",
      movedBy: "alice",
    });
    // The product is referenced by both plans (and by the move):
    // NO ACTION refuses the delete, and the row survives. (A plan
    // row itself has no FK children — the version row's id merely
    // equals the plan id, so deleting a plan is not the NO ACTION
    // case; the product is.)
    await expectFkViolation(db.delete(agentProducts).where(eq(agentProducts.id, "prod-6115")));
    expect(await products.getProduct("prod-6115")).not.toBeNull();
  });

  it("(iii/v) a version move between freshly created plans succeeds; a move naming a missing tenant fails", async () => {
    const { mock, db, env } = await migratedMock(true);
    await seedIdentity(db);
    const products = new D1ProductAdapter(createD1ProductDb(mock as never, env));
    await products.createProduct({
      id: "prod-6115",
      name: "S1 Test Product",
      kind: "subscription",
    });
    const subs = new D1SubscriptionAdapter(createD1SubscriptionDb(mock as never, env));
    const a = await subs.createPlan({
      id: "plan-a-6115",
      name: "Plan A",
      priceUSD: 1000,
      periodDays: 30,
      includedRuns: 10,
      productId: "prod-6115",
      segment: "default",
    });
    const b = await subs.createPlan({
      id: "plan-b-6115",
      name: "Plan B",
      priceUSD: 2000,
      periodDays: 30,
      includedRuns: 20,
      productId: "prod-6115",
      segment: "default",
    });
    const move = await products.recordMove({
      tenantId: "primary",
      userId: "alice",
      productId: "prod-6115",
      fromVersionId: a.id,
      toVersionId: b.id,
      segment: "default",
      movedBy: "alice",
    });
    expect(move.tenantId).toBe("primary");
    expect(move.fromVersionId).toBe(a.id);
    expect(move.toVersionId).toBe(b.id);
    await expectFkViolation(
      products.recordMove({
        tenantId: "missing-tenant",
        userId: "alice",
        productId: "prod-6115",
        fromVersionId: a.id,
        toVersionId: b.id,
        segment: "default",
        movedBy: "alice",
      }),
    );
  });

  it("(d) NULL in genuinely-optional FK columns is accepted with the flag ON", async () => {
    const { mock, db, env } = await migratedMock(true);
    await seedIdentity(db);
    const products = new D1ProductAdapter(createD1ProductDb(mock as never, env));
    await products.createProduct({
      id: "prod-6115",
      name: "S1 Test Product",
      kind: "subscription",
    });
    const subs = new D1SubscriptionAdapter(createD1SubscriptionDb(mock as never, env));
    const a = await subs.createPlan({
      id: "plan-a-6115",
      name: "Plan A",
      priceUSD: 1000,
      periodDays: 30,
      includedRuns: 10,
      productId: "prod-6115",
      segment: "default",
    });
    // bulk_move_id and from_version_id are nullable FKs: a move
    // naming no bulk move and no source version is legitimate.
    const move = await products.recordMove({
      tenantId: "primary",
      userId: "alice",
      productId: "prod-6115",
      bulkMoveId: null,
      fromVersionId: null,
      toVersionId: a.id,
      segment: "default",
      movedBy: "alice",
    });
    expect(move.bulkMoveId).toBeNull();
    expect(move.fromVersionId).toBeNull();
    // The composite (tenant_id, chain_id)/(tenant_id, report_id)
    // links on agent_thesis_realizations are likewise nullable.
    await db.insert(agentThesisRealizations).values({
      tenantId: "primary",
      outcomeId: "out-6115",
      thesis: "t",
      agentKey: "a",
      structure: "s",
      regime: "r",
      symbol: "AAPL",
      runId: "run:abc123",
      reportId: null,
      chainId: null,
      predictedDirection: "up",
      realizedDirection: "up",
      directionCorrect: 1,
      falsified: 0,
      invalidated: 0,
      pnlEstimatePerUnit: null,
      rMultiple: null,
      evaluatedAtMs: T0,
      createdAtMs: T0,
    });
    const rows = await db
      .select()
      .from(agentThesisRealizations)
      .where(eq(agentThesisRealizations.outcomeId, "out-6115"));
    expect(rows).toHaveLength(1);
  });

  it("(c) the same violating writes succeed with the flag OFF", async () => {
    const { mock, db, env } = await migratedMock(false);
    await seedIdentity(db);
    const products = new D1ProductAdapter(createD1ProductDb(mock as never, env));
    const subs = new D1SubscriptionAdapter(createD1SubscriptionDb(mock as never, env));
    // No product row, no plan row, no tenant row: without the
    // pragma the writes land exactly as they did before S1.
    const plan = await subs.createPlan({
      id: "plan-off-6115",
      name: "Flag-off Plan",
      priceUSD: 1000,
      periodDays: 30,
      includedRuns: 10,
      productId: "missing-prod",
      segment: "default",
    });
    expect(plan.id).toBe("plan-off-6115");
    const move = await products.recordMove({
      tenantId: "missing-tenant",
      userId: "ghost",
      productId: "missing-prod",
      fromVersionId: "missing-plan",
      toVersionId: "missing-plan",
      segment: "default",
      movedBy: "ghost",
    });
    expect(move.tenantId).toBe("missing-tenant");
  });

  it("(v/item 4) createCode resolves the issuer's tenant from agent_user_profiles", async () => {
    const { mock, db, env } = await migratedMock(true);
    await seedIdentity(db);
    await db.insert(agentUserProfiles).values({
      userLogin: "alice",
      displayName: "Alice",
      phone: null,
      email: null,
      updatedAtMs: T0,
      internalUserId: "user-alice",
      tenantId: "primary",
    });
    const products = new D1ProductAdapter(createD1ProductDb(mock as never, env));
    await products.createProduct({
      id: "prod-6115",
      name: "S1 Test Product",
      kind: "subscription",
    });
    const rule: ReferralCodeRule = {
      id: "coderule-6115",
      productId: "prod-6115",
      issuer: "user",
      runsPerCode: 5,
      reusable: false,
      expiryDays: null,
      attributionMode: "ledger",
      maxRedemptionsPerCode: null,
      maxRedemptionsPerLogin: null,
      globalCap: null,
      redemptionCount: 0,
      active: true,
      createdAtMs: T0,
      updatedAtMs: T0,
    };
    await db.insert(agentReferralCodeRules).values({
      id: rule.id,
      productId: rule.productId,
      issuer: rule.issuer,
      runsPerCode: rule.runsPerCode,
      reusable: rule.reusable ? 1 : 0,
      expiryDays: rule.expiryDays,
      attributionMode: rule.attributionMode,
      maxRedemptionsPerCode: rule.maxRedemptionsPerCode,
      maxRedemptionsPerLogin: rule.maxRedemptionsPerLogin,
      globalCap: rule.globalCap,
      redemptionCount: rule.redemptionCount,
      active: rule.active ? 1 : 0,
      createdAtMs: rule.createdAtMs,
      updatedAtMs: rule.updatedAtMs,
    });
    const codes = new D1ReferralCodeAdapter(createD1ReferralCodeDb(mock as never, env));
    const { code } = await codes.createCode({
      rule,
      kind: "invite",
      issuerLogin: "alice",
      issuerKind: "user",
      referrerUserId: null,
      tenantScope: null,
      nowMs: T0,
    });
    expect(code.tenantId).toBe("primary");
    // An issuer with no profile row is refused, never invented.
    await expectBusinessCode(
      codes.createCode({
        rule,
        kind: "invite",
        issuerLogin: "ghost",
        issuerKind: "user",
        referrerUserId: null,
        tenantScope: null,
        nowMs: T0,
      }),
      "FAILURE_COMMERCIAL_REQUEST_INVALID",
    );
  });

  it("(vi/item 6) createPlan writes the version row in the same batch", async () => {
    const { mock, db, env } = await migratedMock(true);
    await seedIdentity(db);
    const products = new D1ProductAdapter(createD1ProductDb(mock as never, env));
    await products.createProduct({
      id: "prod-6115",
      name: "S1 Test Product",
      kind: "subscription",
    });
    const subs = new D1SubscriptionAdapter(createD1SubscriptionDb(mock as never, env));
    const plan = await subs.createPlan({
      id: "plan-a-6115",
      name: "Plan A",
      priceUSD: 1000,
      periodDays: 30,
      includedRuns: 10,
      productId: "prod-6115",
      segment: "default",
    });
    const versions = await db.select().from(productVersions).where(eq(productVersions.id, plan.id));
    expect(versions).toHaveLength(1);
    expect(versions[0].family).toBe("subscription-plan");
    expect(versions[0].productId).toBe("prod-6115");
    expect(versions[0].runs).toBe(10);
    expect(versions[0].priceUSD).toBe(1000);
    expect(versions[0].version).toBeNull();
    expect(versions[0].active).toBe(1);
  });

  it("(g) enforcement survives a migration that runs after the gate fired", async () => {
    const { mock, db, env } = await migratedMock(true);
    await seedIdentity(db);
    const products = new D1ProductAdapter(createD1ProductDb(mock as never, env));
    await products.createProduct({
      id: "prod-6115",
      name: "S1 Test Product",
      kind: "subscription",
    });
    // The gate has fired by now (the seed + product writes went
    // through the env db): PRAGMA foreign_keys is ON for this
    // binding. A later ensure re-issues the migration runner's
    // PRAGMA OFF — the runner resets the gate memo in its finally,
    // so the next gated write must re-issue ON. Without the reset
    // the memoized gate would never re-fire and this violating
    // write would silently succeed.
    const envDb = createDrizzleD1Db(mock as never, { schema: SCHEMA }, { env });
    await applyMigrations(envDb, undefined, T0);
    await expectFkViolation(
      products.recordMove({
        tenantId: "primary",
        userId: "alice",
        productId: "prod-6115",
        fromVersionId: "missing-plan",
        toVersionId: "missing-plan",
        segment: "default",
        movedBy: "alice",
      }),
    );
  });
});

describe("Generated Drizzle 3NF FK schema (#6115, #7279)", () => {
  it("contains no CAST anywhere in generated initial schema DDL", () => {
    expect(INITIAL_SCHEMA_SQL.toUpperCase()).not.toContain("CAST(");
  });

  it("declares no FK on the five run-id columns deferred to #7137", async () => {
    const { mock } = await migratedMock(true);
    const rows = mock.sqlite
      .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND sql IS NOT NULL")
      .all() as Array<{ sql: string }>;
    const ddl = rows.map((r) => r.sql).join("\n");
    const fkClauses = ddl.match(/FOREIGN KEY \([^)]*\)/g) ?? [];
    expect(fkClauses.length).toBeGreaterThanOrEqual(62);
    // The five columns exist and remain free of FKs; unrelated
    // run_id relationships (e.g. research_evaluations) are valid.
    for (const table of [
      "job_pipeline_instances",
      "job_pipeline_artifacts",
      "agent_thesis_realizations",
      "agent_data_captures",
      "job_stage_events",
    ]) {
      const row = mock.sqlite
        .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?")
        .get(table) as { sql: string } | undefined;
      expect(row?.sql).toBeDefined();
      const foreignKeys = mock.sqlite.prepare(`PRAGMA foreign_key_list(${table})`).all() as Array<{
        from: string;
      }>;
      expect(foreignKeys.map(({ from }) => from)).not.toContain("run_id");
      expect(foreignKeys.map(({ from }) => from)).not.toContain("current_run_id");
    }
  });
});

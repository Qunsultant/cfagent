// @vitest-environment node
/**
 * Referral regression: baseline-only DB -> seeding job -> referral
 * rules. The #8399 baseline renames new-shape tables to *_legacy;
 * legacy transforms must not query old-shape columns (e.g.
 * mas_delivery_claims.key) or seeding fails before referralRules
 * and GET /referral/balance 500s generic in the profile panel.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { MockD1Database } from "../../../mock-d1";
import { createJobPipelineStoresFromD1 } from "../../../../src/data/createJobPipelinePorts";
import {
  runSeedingJob,
  seedingStepDepsForHost,
} from "../../../../src/supra/supraflo/core/seeding/seedingJob";
import { createD1LifecycleDb, D1LifecycleAdapter } from "../../../../src/data/d1LifecycleAdapter";
import { cboSchemasFor } from "../../../../src/api/commercialSchemas";
import { projectJsonResponse } from "../../../../src/api/v2/routes/domainBridge";

const MIG = path.resolve(__dirname, "../../../../src/data/migrations");

function pristineDb() {
  const db = new MockD1Database({ empty: true });
  const journal = JSON.parse(readFileSync(path.join(MIG, "meta/_journal.json"), "utf8")) as {
    entries: { tag: string }[];
  };
  for (const entry of journal.entries) {
    db.sqlite.exec(
      readFileSync(path.join(MIG, `${entry.tag}.sql`), "utf8").replaceAll(
        "--> statement-breakpoint",
        ";",
      ),
    );
  }
  db.sqlite.exec("PRAGMA foreign_keys = ON;");
  return db;
}

describe("referral pristine seeding", () => {
  it("baseline only, then seeding job seeds referral rules", async () => {
    const db = pristineDb();
    const count = () =>
      (
        db.sqlite
          .prepare("SELECT COUNT(*) AS n FROM agent_referral_rules WHERE id='default'")
          .get() as { n: number }
      ).n;
    expect(count()).toBe(0);
    const lifecycle = new D1LifecycleAdapter(createD1LifecycleDb(db as unknown as D1Database));
    await expect(lifecycle.getRules()).rejects.toMatchObject({
      code: "FAILURE_UNEXPECTED_ERROR",
    });

    const stores = createJobPipelineStoresFromD1(db as unknown as D1Database);
    const seeded = await runSeedingJob(
      seedingStepDepsForHost({ AGENT_DB: db }, stores.definitions, {}),
    );
    expect(seeded.areas.find((a) => a.name === "referralRules")).toMatchObject({
      expected: 1,
      before: 0,
      inserted: 1,
      after: 1,
    });
    expect(count()).toBe(1);
    const rules = await lifecycle.getRules();
    expect(rules).toMatchObject({
      id: "default",
      redemptionScope: "pay-per-run",
      referredTrialDays: 14,
    });
    expect(rules.shareMessageTemplate).toContain("{link}");
  });
});

const rules = {
  earnAmountUSD: 5,
  vestingDelayMs: 0,
  redemptionScope: "all",
  expiryPeriodMs: 0,
  extensionDays: 7,
  referredTrialDays: 14,
  maxExtensionsPerDay: 5,
  maxExtensionsPerMonth: 20,
  referralTrialPlanId: null,
  shareMessageTemplate: "Join {link} for {trialDays} days",
};

describe("referral door projection", () => {
  it("balance preserves full handler view", () => {
    const body = {
      code: "SUCCESS_REFERRAL_BALANCE_READ",
      userId: "OpenAIMP",
      redeemableUSD: 0,
      expiredUSD: 0,
      totalEarnedUSD: 0,
      attribution: null,
      extension: {
        referredCount: 0,
        totalExtensionDays: 0,
        appliedDays: 0,
        bankedDays: 0,
        expiredDays: 0,
        trialEndsAtMs: null,
      },
      rules,
    };
    const schema = cboSchemasFor("commercial", "referralBalance", "GET").response;
    expect(projectJsonResponse(schema as never, body)).toEqual(body);
  });
  it("code-rules GET and POST preserve handler view", () => {
    const getBody = { productId: "prod-1", rules: [{ id: "r1" }] };
    const getSchema = cboSchemasFor("commercial", "referralCodeRules", "GET").response;
    expect(projectJsonResponse(getSchema as never, getBody)).toEqual(getBody);
    const postBody = { rule: { id: "r1", productId: "prod-1" } };
    const postSchema = cboSchemasFor("commercial", "referralCodeRules", "POST").response;
    expect(projectJsonResponse(postSchema as never, postBody)).toEqual(postBody);
  });
  it("rules GET and POST preserve code+rules", () => {
    const body = { code: "SUCCESS_REFERRAL_RULES_READ", rules };
    for (const m of ["GET", "POST"] as const) {
      const schema = cboSchemasFor("commercial", "referralRules", m).response;
      expect(projectJsonResponse(schema as never, body)).toEqual(body);
    }
  });
});

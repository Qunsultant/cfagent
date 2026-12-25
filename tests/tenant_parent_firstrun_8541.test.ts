// @vitest-environment node
/**
 * Issue #8541 — first-run tenant parent.
 *
 * S6 (#8489) added tenant_id FKs to tenants(id) on the commercial
 * account, onboarding state, and user profile tables, but nothing
 * created the tenants parent for a login-derived tenant
 * (login:OpenAIMP), so first-run setup failed FK and rendered
 * FAILURE_UNEXPECTED_ERROR. The adapters that write those rows
 * must ensure the parent first; the FK is never relaxed.
 */
import { describe, expect, it } from "vitest";
import { MockD1Database } from "./mock-d1";
import { createDrizzleD1Db } from "../src/data/d1QueryLogger";
import { applyMigrations } from "../src/data/migrationRunner";
import { tenants } from "../src/data/drizzleSchema";
import { D1CommercialAdapter, createD1CommercialDb } from "../src/data/d1CommercialAdapter";
import { D1OnboardingAdapter, createD1OnboardingDb } from "../src/data/d1OnboardingAdapter";
import { D1ProfileAdapter, createD1ProfileDb } from "../src/supra/suprasec/adapters/d1ProfileAdapter";

const T0 = Date.parse("2026-12-25T06:14:00.000Z");

async function migrated() {
  const mock = new MockD1Database();
  const migrateDb = createDrizzleD1Db(mock as never, { schema: { tenants } });
  await applyMigrations(migrateDb, undefined, T0);
  mock.sqlite.exec("PRAGMA foreign_keys = ON");
  const env = {
    AGENT_DB: mock,
    FEATURE_FLAGS: JSON.stringify({ d1_fk_enforcement: true }),
  };
  return { mock, env };
}

function count(mock: MockD1Database, sql: string): number {
  const row = mock.sqlite.prepare(sql).get() as { n: number };
  return row.n;
}

describe("first-run tenant parent (#8541)", () => {
  it("commercial setup creates login tenant parent, FK intact", async () => {
    const { mock, env } = await migrated();
    const commercial = new D1CommercialAdapter(createD1CommercialDb(mock as never, env));
    const record = await commercial.upsertAccount({
      userId: "OpenAIMP",
      tenantId: "login:OpenAIMP",
      tier: "Free",
    });
    expect(record.tenantId).toBe("login:OpenAIMP");
    expect(count(mock, "SELECT COUNT(*) n FROM tenants WHERE id='login:OpenAIMP'")).toBe(1);
    expect(count(mock, "SELECT COUNT(*) n FROM agent_commercial_accounts WHERE id='OpenAIMP'")).toBe(1);
    expect(count(mock, "SELECT COUNT(*) n FROM pragma_foreign_key_check")).toBe(0);
    // Idempotent: second setup neither duplicates tenant nor fails.
    await commercial.upsertAccount({ userId: "OpenAIMP", tenantId: "login:OpenAIMP", tier: "Free" });
    expect(count(mock, "SELECT COUNT(*) n FROM tenants WHERE id='login:OpenAIMP'")).toBe(1);
  });

  it("onboarding save creates tenant parent", async () => {
    const { mock, env } = await migrated();
    const onboarding = new D1OnboardingAdapter(createD1OnboardingDb(mock as never, env as never));
    await onboarding.saveOnboardingState({
      userLogin: "OpenAIMP",
      tenantId: "login:OpenAIMP",
      currentStep: 2,
      completedAtMs: null,
      trialPlanId: null,
      trialStartedAtMs: null,
      updatedAtMs: T0,
    });
    expect(count(mock, "SELECT COUNT(*) n FROM tenants WHERE id='login:OpenAIMP'")).toBe(1);
    expect(count(mock, "SELECT COUNT(*) n FROM agent_onboarding_state WHERE user_login='OpenAIMP'")).toBe(1);
    expect(count(mock, "SELECT COUNT(*) n FROM pragma_foreign_key_check")).toBe(0);
  });

  it("profile save creates tenant parent", async () => {
    const { mock } = await migrated();
    const profile = new D1ProfileAdapter(createD1ProfileDb(mock as never));
    await profile.saveProfileOnce(
      {
        userLogin: "OpenAIMP",
        displayName: null,
        phone: null,
        email: null,
        updatedAtMs: T0,
        internalUserId: "user-openaimp",
        tenantId: "login:OpenAIMP",
        idpIssuer: null,
        idpAttributes: {},
        provenance: {},
        idpUpdatedAtMs: null,
      },
      "key-8541",
      T0,
    );
    expect(count(mock, "SELECT COUNT(*) n FROM tenants WHERE id='login:OpenAIMP'")).toBe(1);
    expect(count(mock, "SELECT COUNT(*) n FROM agent_user_profiles WHERE user_login='OpenAIMP'")).toBe(1);
    expect(count(mock, "SELECT COUNT(*) n FROM pragma_foreign_key_check")).toBe(0);
  });
});

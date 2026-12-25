import { describe, expect, it } from "vitest";
import { cboSchemasFor } from "../src/api/commercialSchemas";
import { projectJsonResponse } from "../src/api/v2/routes/domainBridge";

const rules = {
  earnAmountUSD: 5, vestingDelayMs: 0, redemptionScope: "all", expiryPeriodMs: 0,
  extensionDays: 7, referredTrialDays: 14, maxExtensionsPerDay: 5,
  maxExtensionsPerMonth: 20, referralTrialPlanId: null,
  shareMessageTemplate: "Join {link} for {trialDays} days",
};

describe("referral door projection", () => {
  it("balance preserves full handler view", () => {
    const body = {
      code: "SUCCESS_REFERRAL_BALANCE_READ", userId: "OpenAIMP", redeemableUSD: 0,
      expiredUSD: 0, totalEarnedUSD: 0, attribution: null,
      extension: { referredCount: 0, totalExtensionDays: 0, appliedDays: 0, bankedDays: 0, expiredDays: 0, trialEndsAtMs: null },
      rules,
    };
    const schema = cboSchemasFor("commercial", "referralBalance", "GET").response;
    expect(projectJsonResponse(schema as never, body)).toEqual(body);
  });
  it("rules GET and POST preserve code+rules", () => {
    const body = { code: "SUCCESS_REFERRAL_RULES_READ", rules };
    for (const m of ["GET", "POST"] as const) {
      const schema = cboSchemasFor("commercial", "referralRules", m).response;
      expect(projectJsonResponse(schema as never, body)).toEqual(body);
    }
  });
});

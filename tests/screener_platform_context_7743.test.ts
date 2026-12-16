/**
 * #7743 — screener doors are the second consumer of the one
 * PlatformContext / SupraReg catalogue / serviceDefaults, after
 * feed jobs. TDD.
 */
import { describe, expect, it } from "vitest";
import { createScreenerDoors } from "../src/supra/suprares/doors/screenerDoors";
import { screenerPlatformContextFor } from "../src/supra/suprares/doors/screenerPlatformContext";
import { dispatchScreenerA2A } from "../src/supra/suprares/doors/screenerA2aDoors";
import { createPlatformContext } from "../src/supra/supraset/core/platformContext";

describe("#7743 screener doors consume PlatformContext/catalogue", () => {
  it("stockscr resolves catalogue providers + broker default tuple", () => {
    const ctx = screenerPlatformContextFor({
      serviceId: "stockscr", userLogin: "op", tenantId: "t1",
      accountId: "a1", runId: "r1", trigger: "manual",
    });
    expect(ctx.providers.map((p) => p.providerId))
      .toEqual(["alpaca", "yahoo", "nasdaq", "ishares"]);
    expect(ctx.brokers).toEqual([{
      brokerId: "alpaca", mode: "paper", assetType: "stock",
      accountType: "margin", accountId: "a1",
    }]);
    expect(ctx.identity).toMatchObject({ tenantId: "t1", userLogin: "op", serviceId: "stockscr" });
    expect(ctx.execution).toMatchObject({ runId: "r1", trigger: "manual" });
    expect(ctx.delivery.channels.map((c) => c.channelId)).toEqual(["ui"]);
  });

  it("no account known ⇒ no broker tuple, defaults still catalogue", () => {
    const ctx = screenerPlatformContextFor({ serviceId: "optionsscr", userLogin: "op" });
    expect(ctx.providers.map((p) => p.providerId)).toEqual(["alpaca", "yahoo", "nasdaq"]);
    expect(ctx.brokers).toEqual([]);
    expect(ctx.identity.tenantId).toBeTruthy();
  });

  it("unknown service / provider refuses by name, never substitutes", () => {
    expect(() => screenerPlatformContextFor({ serviceId: "nope", userLogin: "op" }))
      .toThrowError(expect.objectContaining({ code: "FAILURE_SCREENER_PROVIDER_MISMATCH" }));
    expect(() => screenerPlatformContextFor({
      serviceId: "stockscr", userLogin: "op", providerId: "not-a-provider",
    })).toThrowError(expect.objectContaining({ code: "FAILURE_SCREENER_PROVIDER_MISMATCH" }));
  });

  it("supplied context naming other providers refuses mismatch", () => {
    const supplied = createPlatformContext({
      identity: { tenantId: "t1", principalId: "p1", principalType: "user" },
      environment: { name: "prod" },
      providers: [{ providerId: "etrade" }],
      execution: {}, observability: {},
    });
    expect(() => screenerPlatformContextFor({
      serviceId: "stockscr", userLogin: "op", providerId: "yahoo",
      platformContext: supplied,
    })).toThrowError(expect.objectContaining({ code: "FAILURE_SCREENER_PROVIDER_MISMATCH" }));
    const ok = screenerPlatformContextFor({
      serviceId: "stockscr", userLogin: "op", providerId: "etrade",
      platformContext: supplied, runId: "r9",
    });
    expect(ok.providers.map((p) => p.providerId)).toEqual(["etrade"]);
    expect(ok.execution.runId).toBe("r9");
  });

  it("doors carry resolved platformContext; chargeQuota uses its identity", async () => {
    const charges: unknown[] = [];
    const doors = createScreenerDoors({}, {
      userLogin: "alice", tenantId: "t7",
      chargeQuota: async (input) => { charges.push(input); },
    });
    expect(doors.platformContext.identity)
      .toMatchObject({ tenantId: "t7", userLogin: "alice", serviceId: "stockscr" });
    expect(doors.platformContext.providers.map((p) => p.providerId))
      .toEqual(["alpaca", "yahoo", "nasdaq", "ishares"]);
    await doors.chargeScreenQuota({ runId: "run-1" });
    expect(charges).toEqual([{ userLogin: "alice", tenantId: "t7", runId: "run-1" }]);
  });

  it("A2A dispatch result carries platformContext; bad provider invalid_input", async () => {
    const env = { SERVICE_USER_LOGIN: "svc" } as never;
    const doors = {
      getLatest: async () => null,
      getHistory: async () => [],
      listScreenerTasks: async () => [],
    };
    const ok = await dispatchScreenerA2A(env, { operation: "screener.latest" }, { doors });
    expect(ok.ok).toBe(true);
    expect(ok.platformContext?.identity)
      .toMatchObject({ userLogin: "svc", serviceId: "stockscr" });
    expect(ok.platformContext?.providers.map((p) => p.providerId))
      .toEqual(["alpaca", "yahoo", "nasdaq", "ishares"]);
    const bad = await dispatchScreenerA2A(
      env, { operation: "screener.run_screen", provider: "tastytrade" }, { doors },
    );
    // tastytrade is a catalogue provider/broker but not a stock-screen
    // engine provider today: still refused, by catalogue-aware name.
    expect(bad.ok).toBe(false);
    expect(bad.code).toBe("invalid_input");
  });
});

/**
 * Generated mirrored contract (#8621): retired flat manual test
 * tests/shared_platform_context_resolver_7743.test.ts moved into the mirrored generated suite preserving its
 * titles on generated equivalence (#8643).
 */
/**
 * #7743 correction — ONE shared SupraSet resolver absorbs
 * ExecutionContext (SupraWho/SupraSec identity/PDP) +
 * UniversalEnvContext (SupraSet env/modes) + SupraReg
 * catalogue/defaults/routes into the one PlatformContext.
 * Screener and feed both consume it; no per-consumer construction.
 */
import { describe, expect, it } from "vitest";
import { composePlatformContext, invalidatePlatformContext } from "../../../../src/supra/supraset/core/composePlatformContext";
import { feedPlatformContextFor } from "@supra/tap";
import { screenerPlatformContextFor } from "../../../../src/supra/suprares/doors/screenerPlatformContext";

const execution = {
  tenantId: "t-exec", workspaceId: "w1", principalId: "p1",
  principalType: "user", initiatingPrincipalId: "p1", taskId: "task1",
  delegationId: "d1", serviceId: "stockscr", environment: "paper",
  policyVersion: "pv7", correlationId: "corr1", sessionId: "sess1",
  runId: "run-exec", platformId: "suprahub", traceId: "trace1",
  dispatchMode: "manual",
} as never;

const universal = {
  name: "paper", adapterName: "TEST", label: "Paper", isLive: false,
  platform: { id: "suprahub" }, tenant: { id: "t-config" },
  user: { principalId: "p1" }, modes: { screener: { mode: "x" } },
} as never;

describe("#7743 shared resolver absorbs Execution+Universal", () => {
  it("composes identity/PDP + env/modes + catalogue defaults", () => {
    const ctx = composePlatformContext({
      serviceId: "stockscr", execution, universal,
      userLogin: "op", accountId: "a1", trigger: "manual",
    });
    expect(ctx.identity).toMatchObject({
      tenantId: "t-exec", workspaceId: "w1", principalId: "p1",
      userLogin: "op", delegationId: "d1", serviceId: "stockscr",
      policyVersion: "pv7", sessionId: "sess1",
    });
    expect(ctx.environment.name).toBe("paper");
    expect(ctx.environment.platformId).toBe("suprahub");
    expect(ctx).not.toHaveProperty("execution");
    expect(ctx).not.toHaveProperty("observability");
    expect(ctx.providers.map((p) => p.providerId))
      .toEqual(["alpaca", "yahoo", "nasdaq", "ishares"]);
    expect(ctx.brokers[0]).toMatchObject({ brokerId: "alpaca", accountId: "a1" });
  });

  it("screener and feed adapters delegate to same resolver", () => {
    const s = screenerPlatformContextFor({
      serviceId: "stockscr", execution, universal, userLogin: "op",
    } as never);
    expect(s.identity.tenantId).toBe("t-exec");
    const f = feedPlatformContextFor(
      { id: "alpaca-nasdaq100-quotes", sourceId: "alpaca", dataset: "quotes" },
      { execution, universal, userLogin: "op", accountId: "a1" } as never,
    );
    expect(f.identity.tenantId).toBe("t-exec");
    expect(f.providers.map((p) => p.providerId)).toEqual(["alpaca", "etrade"]);
    expect(f).not.toHaveProperty("execution");
  });

  it("stable context cached once, reused, invalidated only on change events", () => {
    const a = composePlatformContext({ serviceId: "stockscr", execution, universal, userLogin: "op", accountId: "a1", runId: "r-A" } as never);
    const b = composePlatformContext({ serviceId: "stockscr", execution, universal, userLogin: "op", accountId: "a1", runId: "r-B", trigger: "scheduled" } as never);
    expect(b).toBe(a);
    expect(Object.isFrozen(a)).toBe(true);
    invalidatePlatformContext("config-change");
    const c = composePlatformContext({ serviceId: "stockscr", execution, universal, userLogin: "op", accountId: "a1" } as never);
    expect(c).not.toBe(a);
    expect(c).toEqual(a);
  });

  it("mismatch refuses with caller code, never substitutes", () => {
    expect(() => composePlatformContext({
      serviceId: "stockscr", providerId: "nope",
      mismatchCode: "SCREENER_PROVIDER_MISMATCH",
    })).toThrowError(expect.objectContaining({ code: "FAILURE_SCREENER_PROVIDER_MISMATCH" }));
  });
});

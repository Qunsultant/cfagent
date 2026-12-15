import { describe, expect, it } from "vitest";
import {
  CAPABILITY_ROUTES, PLATFORM_CATALOGUE, SERVICE_DEFAULTS, pickerEntries, pickerEntry, serviceDefaults,
} from "../src/supra/suprareg/catalogue/index";
import {
  createPlatformContext, PlatformContextError,
} from "../src/supra/supraset/core/platformContext";
import { DEFAULT_PROVIDER_SEEDS } from "../src/supra/supratap/seeds/providers";
import { DEFAULT_CAPABILITY_ROUTES } from "../src/supra/supratap/seeds/capabilityRoutes";

describe("#7743 one catalogue + one PlatformContext", () => {
  it("every broker is also a provider; provider-only sources present", () => {
    for (const b of pickerEntries("broker")) {
      expect(pickerEntry("provider", b.id), b.id).not.toBeNull();
    }
    for (const id of ["yahoo", "nasdaq", "ishares", "wikipedia"]) {
      expect(pickerEntry("provider", id)).not.toBeNull();
      expect(pickerEntry("broker", id)).toBeNull();
    }
    expect(pickerEntries("broker").map((x) => x.id)).toContain("ibkr");
    expect(pickerEntries("provider").map((x) => x.id)).toContain("tastytrade");
  });

  it("Alpaca paper precedence incl. optionsChains", () => {
    expect(pickerEntries("provider")[0].id).toBe("alpaca");
    expect(DEFAULT_PROVIDER_SEEDS.find((s) => s.precedence === 1)?.id).toBe("alpaca");
    expect(CAPABILITY_ROUTES.find((r) => r.capability === "optionsChains")?.primaryProviderId).toBe("alpaca");
    expect(DEFAULT_CAPABILITY_ROUTES.find((r) => r.capability === "optionsChains")?.primaryProviderId).toBe("alpaca");
    expect(DEFAULT_CAPABILITY_ROUTES.find((r) => r.capability === "quotes")?.primaryProviderId).toBe("alpaca");
    // E*TRADE is the declared gap-fill for both (#7743).
    expect(CAPABILITY_ROUTES.find((r) => r.capability === "quotes")?.gapFillProviderId).toBe("etrade");
    expect(CAPABILITY_ROUTES.find((r) => r.capability === "optionsChains")?.gapFillProviderId).toBe("etrade");
    expect(DEFAULT_CAPABILITY_ROUTES.find((r) => r.capability === "quotes")?.gapFillProviderId).toBe("etrade");
    expect(DEFAULT_CAPABILITY_ROUTES.find((r) => r.capability === "optionsChains")?.gapFillProviderId).toBe("etrade");
  });

  it("canonical picker shape + research services", () => {
    for (const x of PLATFORM_CATALOGUE) {
      expect(x.id && x.shortName && x.description && x.capability && x.lifecycle).toBeTruthy();
      expect(x.precedence).toBeGreaterThan(0);
    }
    expect(pickerEntries("researchService")).toHaveLength(20);
    for (const kind of ["channel", "mode", "universe", "index", "sector", "job",
      "pattern", "strategy", "assetType", "accountType", "session", "horizon",
      "reportFormat", "tierPlan"] as const) {
      expect(pickerEntries(kind).length, kind).toBeGreaterThan(0);
    }
    // stock/options are asset types, not account types
    expect(pickerEntry("accountType", "stock")).toBeNull();
    expect(pickerEntry("assetType", "options")).not.toBeNull();
  });

  it("per-service defaults: multi-provider, valid catalogue ids", () => {
    expect(serviceDefaults("stockscr")?.providerIds).toEqual(["alpaca", "yahoo", "nasdaq", "ishares"]);
    expect(SERVICE_DEFAULTS).toHaveLength(20);
    for (const s of SERVICE_DEFAULTS) {
      expect(pickerEntry("researchService", s.serviceId), s.serviceId).not.toBeNull();
      for (const id of s.providerIds) expect(pickerEntry("provider", id), id).not.toBeNull();
      for (const b of s.brokers) {
        expect(pickerEntry("broker", b.brokerId)).not.toBeNull();
        expect(pickerEntry("assetType", b.assetType)).not.toBeNull();
        expect(pickerEntry("accountType", b.accountType)).not.toBeNull();
      }
      expect(pickerEntry("universe", s.universeId)).not.toBeNull();
      expect(pickerEntry("session", s.sessionId)).not.toBeNull();
      expect(pickerEntry("horizon", s.horizonId)).not.toBeNull();
      expect(pickerEntry("reportFormat", s.reportFormatId)).not.toBeNull();
      for (const id of s.channelIds) expect(pickerEntry("channel", id), id).not.toBeNull();
    }
  });

  it("PlatformContext carries broker tuple, multiple brokers/providers/channels", () => {
    const ctx = createPlatformContext({
      identity: { tenantId: "t1", principalId: "p1", principalType: "user" },
      environment: { name: "paper" },
      brokers: [
        { brokerId: "alpaca", mode: "paper", assetType: "options", accountType: "margin", accountId: "a1" },
        { brokerId: "etrade", mode: "live", assetType: "stock", accountType: "cash", accountId: "a2" },
      ],
      providers: [{ providerId: "alpaca" }, { providerId: "yahoo" }],
      execution: { runId: "r1" },
      delivery: { channels: [{ channelId: "email", target: "x@y.z" }, { channelId: "slack" }] },
      observability: { traceId: "tr1" },
    });
    expect(ctx.version).toBe(1);
    expect(ctx.brokers).toHaveLength(2);
    expect(() => createPlatformContext({
      identity: { tenantId: "t", principalId: "p", principalType: "user" },
      environment: { name: "paper" },
      brokers: [{ brokerId: "nope", mode: "paper", assetType: "stock", accountType: "cash", accountId: "a" }],
      execution: {}, observability: {},
    })).toThrow(PlatformContextError);
  });
});

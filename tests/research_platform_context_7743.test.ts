/**
 * #7743 — OODA + Opportunity Hunt are the next consumers of the one
 * PlatformContext / SupraReg catalogue, after feed + screener. TDD.
 * Code under test lives in src/supra/suprares/doors/ (Supra home);
 * src/services and routes delegate only.
 */
import { describe, expect, it } from "vitest";
import {
  huntPlatformContextFor,
  oodaPlatformContextFor,
  researchPickerEntries,
} from "../src/supra/suprares/doors/researchPlatformContext";
import { createPlatformContext } from "../src/supra/supraset/core/platformContext";

describe("#7743 OODA/hunt consume PlatformContext/catalogue", () => {
  it("oodares resolves catalogue providers, sp500 universe, ui+email channels", () => {
    const r = oodaPlatformContextFor({ userLogin: "op", tenantId: "t1" });
    expect(r.platformContext.identity).toMatchObject({
      tenantId: "t1", userLogin: "op", serviceId: "oodares",
    });
    expect(r.platformContext.providers.map((p) => p.providerId))
      .toEqual(["alpaca", "yahoo", "nasdaq", "wikipedia"]);
    expect(r.universeId).toBe("sp500");
    expect(r.platformContext.delivery.channels.map((c) => c.channelId))
      .toEqual(["ui", "email"]);
  });

  it("opphunt resolves catalogue providers + nasdaq100 universe", () => {
    const r = huntPlatformContextFor({ userLogin: "op" });
    expect(r.platformContext.identity.serviceId).toBe("opphunt");
    expect(r.platformContext.providers.map((p) => p.providerId))
      .toEqual(["alpaca", "yahoo", "nasdaq", "ishares"]);
    expect(r.universeId).toBe("nasdaq100");
  });

  it("universe/sector selections are catalogue pickers, refused by name", () => {
    const ok = oodaPlatformContextFor({
      userLogin: "op", universeId: "nasdaq100",
      sectorIds: ["energy", "information-technology"],
    });
    expect(ok.universeId).toBe("nasdaq100");
    expect(ok.sectorIds).toEqual(["energy", "information-technology"]);
    expect(() => oodaPlatformContextFor({ userLogin: "op", universeId: "nope" }))
      .toThrowError(expect.objectContaining({ code: "FAILURE_OODA_PROVIDER_MISMATCH" }));
    expect(() => huntPlatformContextFor({ userLogin: "op", sectorIds: ["nope"] }))
      .toThrowError(expect.objectContaining({ code: "FAILURE_OPPHUNT_PROVIDER_MISMATCH" }));
  });

  it("provider mismatch refuses named, never substitutes", () => {
    expect(() => huntPlatformContextFor({ userLogin: "op", providerId: "not-a-provider" }))
      .toThrowError(expect.objectContaining({ code: "FAILURE_OPPHUNT_PROVIDER_MISMATCH" }));
    const supplied = createPlatformContext({
      identity: { tenantId: "t1", principalId: "p1", principalType: "user" },
      environment: { name: "prod" },
      providers: [{ providerId: "etrade" }],
    });
    expect(() => oodaPlatformContextFor({
      userLogin: "op", providerId: "yahoo", platformContext: supplied,
    })).toThrowError(expect.objectContaining({ code: "FAILURE_OODA_PROVIDER_MISMATCH" }));
  });

  it("picker entries come from the one SupraReg catalogue", () => {
    expect(researchPickerEntries("universe").map((e) => e.id))
      .toContain("sp500");
    expect(researchPickerEntries("sector").map((e) => e.id))
      .toContain("energy");
  });

  it("stable context is reused per scope (run state never enters it)", () => {
    const a = huntPlatformContextFor({ userLogin: "op", tenantId: "t9" });
    const b = huntPlatformContextFor({ userLogin: "op", tenantId: "t9" });
    expect(a.platformContext).toBe(b.platformContext);
  });
});

import { describe, expect, it } from "vitest";
import { TastytradeDataPlatform } from "@supra/tap";
import { TastytradeTradingPlatform } from "@supra/exe";

describe("supratap barrel cycle", () => {
  it("Tastytrade data platform initializes before SupraExe extends it", () => {
    expect(typeof TastytradeDataPlatform).toBe("function");
    expect(Object.getPrototypeOf(TastytradeTradingPlatform)).toBe(
      TastytradeDataPlatform,
    );
  });
});

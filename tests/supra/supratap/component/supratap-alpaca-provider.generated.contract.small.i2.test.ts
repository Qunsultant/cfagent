/**
 * Generated mirrored contract (#8621): retired flat manual test
 * tests/supratap_alpaca_provider_8043.test.ts moved into the mirrored generated suite preserving its
 * titles on generated equivalence (#8643).
 */
/** #8043 pin: Alpaca data code lives in SupraTap, barrel-only, seed-registered. */
import { describe, it, expect } from "vitest";
import { TEST_TIMEOUTS } from "../../../../config/timeouts";
import * as fs from "node:fs";
import * as path from "node:path";
const ROOT = path.resolve(__dirname, "../../../..");
describe("supratap alpaca broker home (#8043)", () => {
  it("adapter files exist in SupraTap and old locations are archived", () => {
    for (const f of ["optionsData.ts", "occSymbol.ts", "index.ts"])
      expect(fs.existsSync(path.join(ROOT, "src/supra/supratap/adapters/brokers/alpaca", f))).toBe(true);
    for (const f of ["optionsData.ts", "occSymbol.ts"]) {
      expect(fs.existsSync(path.join(ROOT, "src/trading/alpaca", f))).toBe(false);
      expect(fs.existsSync(path.join(ROOT, "archive/src/trading/alpaca", f.replace(".ts", ".deprecated.ts")))).toBe(true);
    }
  });
  it("seed registers alpaca-market-data precedence 1", async () => {
    const { DEFAULT_PROVIDER_SEEDS } = await import("@supra/tap/seeds");
    const row = DEFAULT_PROVIDER_SEEDS.find((r: { id: string }) => r.id === "alpaca");
    expect(row?.adapterKind).toBe("alpaca-market-data");
    expect(row?.precedence).toBe(1);
  });
  it("barrel exposes the data surface", async () => {
    const m = await import("@supra/tap/brokers/alpaca");
    expect(typeof m.createAlpacaOptionsChainSource).toBe("function");
    expect(typeof m.parseOccSymbol).toBe("function");
  }, TEST_TIMEOUTS.supratapAlpacaBarrelMs);
});

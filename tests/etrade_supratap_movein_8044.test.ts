import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const read = (p: string) => readFileSync(join(root, p), "utf8");
const dirs = (p: string) =>
  readdirSync(join(root, p), { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort();

describe("E*TRADE SupraTap move-in (#8044)", () => {
  it("broker data code lives in the SupraTap brokers/etrade home", () => {
    for (const f of ["etradeDataProvider.ts", "quoteConfig.ts", "quoteTrace.ts", "types.ts"]) {
      expect(existsSync(join(root, "src/supra/supratap/adapters/brokers/etrade", f))).toBe(true);
    }
    expect(existsSync(join(root, "src/supra/supratap/adapters/adapterEnvelope.ts"))).toBe(true);
  });

  it("brokers allowlist holds and etrade is not a provider", () => {
    // SupraTap one data door: brokers only these five; providers only
    // Yahoo/Nasdaq/iShares/Wikipedia (tastytrade/ibkr placeholders retire
    // in their own slice, #8054).
    expect(dirs("src/supra/supratap/adapters/brokers")).toEqual([
      "alpaca",
      "etrade",
      "ibkr",
      "public",
      "tastytrade",
    ]);
    expect(dirs("src/supra/supratap/adapters/providers")).not.toContain("etrade");
    expect(dirs("src/supra/supratap/adapters/providers")).not.toContain("alpaca");
    expect(dirs("src/supra/supratap/adapters/providers")).not.toContain("public");
  });

  it("old locations are gone and adapters.ts only re-exports", () => {
    expect(existsSync(join(root, "src/trading/etrade/quoteConfig.ts"))).toBe(false);
    expect(existsSync(join(root, "src/trading/etrade/quoteTrace.ts"))).toBe(false);
    expect(existsSync(join(root, "src/services/etrade/types.ts"))).toBe(false);
    const adapters = read("src/trading/dataProviders/adapters.ts");
    expect(adapters).not.toContain("export function createETradeDataProvider(");
    expect(adapters).toContain("supratap/adapters/brokers/etrade/etradeDataProvider");
  });

  it("barrel exports the strategy and seed identity is unchanged", () => {
    const barrel = read("src/supra/supratap/index.ts");
    expect(barrel).toContain("createETradeDataProvider");
    expect(barrel).toContain("adapters/brokers/etrade/etradeDataProvider");
    const seeds = read("src/supra/supratap/seeds/providers.ts");
    expect(seeds).toContain('adapterKind: "etrade-service"');
    expect(seeds).toContain("precedence: 2");
  });

  it("no orders/agent/DO code in the data home", () => {
    const src = read("src/supra/supratap/adapters/brokers/etrade/etradeDataProvider.ts");
    expect(src).not.toMatch(/placeOrder|executeOrder|DurableObject|src\/agents/);
  });
});

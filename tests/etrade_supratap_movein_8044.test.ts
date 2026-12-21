import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const read = (p: string) => readFileSync(join(root, p), "utf8");

describe("E*TRADE SupraTap move-in (#8044)", () => {
  it("provider code lives in the SupraTap etrade home", () => {
    for (const f of ["etradeDataProvider.ts", "quoteConfig.ts", "quoteTrace.ts", "types.ts"]) {
      expect(existsSync(join(root, "src/supra/supratap/adapters/providers/etrade", f))).toBe(true);
    }
    expect(existsSync(join(root, "src/supra/supratap/adapters/providers/providerEnvelope.ts"))).toBe(true);
  });

  it("old locations are gone and adapters.ts only re-exports", () => {
    expect(existsSync(join(root, "src/trading/etrade/quoteConfig.ts"))).toBe(false);
    expect(existsSync(join(root, "src/trading/etrade/quoteTrace.ts"))).toBe(false);
    expect(existsSync(join(root, "src/services/etrade/types.ts"))).toBe(false);
    const adapters = read("src/trading/dataProviders/adapters.ts");
    expect(adapters).not.toContain("export function createETradeDataProvider(");
    expect(adapters).toContain("supratap/adapters/providers/etrade/etradeDataProvider");
  });

  it("barrel exports the strategy and seed identity is unchanged", () => {
    const barrel = read("src/supra/supratap/index.ts");
    expect(barrel).toContain("createETradeDataProvider");
    const seeds = read("src/supra/supratap/seeds/providers.ts");
    expect(seeds).toContain('adapterKind: "etrade-service"');
    expect(seeds).toContain("precedence: 2");
  });

  it("no orders/agent/DO code in the data home", () => {
    const src = read("src/supra/supratap/adapters/providers/etrade/etradeDataProvider.ts");
    expect(src).not.toMatch(/placeOrder|executeOrder|DurableObject|src\/agents/);
  });
});

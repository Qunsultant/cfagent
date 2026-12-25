/**
 * @deprecated superseded by tests/supra/supratap/component/provider-strategies.generated.contract.small.i2.test.ts
 * Generated mirrored equivalent (#8621/#8643), titles preserved;
 * archived path-mirrored, never deleted outright.
 */
import { describe, expect, it } from "vitest";
import { TEST_TIMEOUTS } from "../config/timeouts";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(__dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");

describe("SupraTap Yahoo/Nasdaq provider + Public broker homes (#8046)", () => {
  it("adapter code lives in SupraTap homes: providers under providers/, Public (broker) under brokers/, old locations archived", () => {
    for (const p of [
      "src/supra/supratap/adapters/providers/nasdaq/nasdaqListings.ts",
      "src/supra/supratap/adapters/brokers/public/publicData.ts",
      "src/supra/supratap/adapters/providers/yahoo/yahooDataMode.ts",
      "archive/src/services/nasdaqListings.deprecated.ts",
      "archive/src/services/publicData.deprecated.ts",
      "archive/src/config/yahooDataMode.deprecated.ts",
    ]) expect(existsSync(join(root, p)), p).toBe(true);
    for (const p of [
      "src/services/nasdaqListings.ts",
      "src/services/publicData.ts",
      "src/config/yahooDataMode.ts",
    ]) expect(existsSync(join(root, p)), p).toBe(false);
  });

  it("strategy registry is keyed by seed adapterKind with precedence", async () => {
    const tap = await import("@supra/tap");
    const reg = (tap as any).SUPRATAP_PROVIDER_STRATEGIES;
    expect(reg["public"].precedence).toBe(3);
    expect(reg["yahoo-finance"].precedence).toBe(4);
    expect(reg["nasdaq-listings"].precedence).toBe(5);
    expect(typeof tap.fetchAllUsStockListings).toBe("function");
    expect(typeof tap.isYahooDataMode).toBe("function");
    expect(tap.isYahooDataMode("gap-fill")).toBe(true);
    expect(typeof (tap as any).PublicDataError).toBe("function");
  }, TEST_TIMEOUTS.supratapProvidersRegistryMs);

  it("no src consumer imports the old provider paths", () => {
    const { execSync } = require("node:child_process");
    const out = execSync(
      "grep -rnE 'services/nasdaqListings|services/publicData|config/yahooDataMode' src --include='*.ts' --include='*.tsx' || true",
      { cwd: root, encoding: "utf8" },
    );
    // historical comments naming the old path are not imports
    const imports = out.split("\n").filter((l: string) => /(?:from|import|require\()\s*["'][^"']*(?:services\/nasdaqListings|services\/publicData|config\/yahooDataMode)["']/.test(l));
    expect(imports).toEqual([]);
  });
});

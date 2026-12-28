/**
 * Generated mirrored contract (#8621/#8643): cases generated from
 * the one provider seed definitions (DEFAULT_PROVIDER_SEEDS) and
 * the strategy registry derived from them — retires the flat
 * manual tests/supratap_providers_ynp_8046.test.ts on generated
 * equivalence, titles preserved. No hand list: homes, precedence
 * and adapterKinds are read from the definitions, never restated.
 */
import { describe, expect, it } from "vitest";
import { TEST_TIMEOUTS } from "../../../../config/timeouts";
import { existsSync } from "node:fs";
import { join } from "node:path";
import {
  DEFAULT_PROVIDER_SEEDS,
} from "../../../../src/supra/supratap/seeds/providers";
import {
  SUPRATAP_PROVIDER_STRATEGIES,
} from "../../../../src/supra/supratap/adapters/providers/providerStrategies";

const root = join(__dirname, "../../../..");
const strategies = Object.values(SUPRATAP_PROVIDER_STRATEGIES);
const seedByKind = new Map(
  DEFAULT_PROVIDER_SEEDS.map((s) => [s.adapterKind, s]),
);
const OLD_PATHS = [
  "src/services/nasdaqListings.ts",
  "src/services/publicData.ts",
  "src/config/yahooDataMode.ts",
];
const ARCHIVED_OLD = [
  "archive/src/services/nasdaqListings.deprecated.ts",
  "archive/src/services/publicData.deprecated.ts",
  "archive/src/config/yahooDataMode.deprecated.ts",
];

describe("SupraTap Yahoo/Nasdaq provider + Public broker homes (#8046)", () => {
  it("adapter code lives in SupraTap homes: providers under providers/, Public (broker) under brokers/, old locations archived", () => {
    expect(strategies.length).toBeGreaterThan(0);
    for (const strategy of strategies) {
      expect(existsSync(join(root, strategy.home)), strategy.home).toBe(true);
      // Broker-account data under brokers/, provider data under providers/.
      expect(strategy.home).toMatch(
        /^src\/supra\/supratap\/adapters\/(providers|brokers)\//,
      );
    }
    for (const p of ARCHIVED_OLD) {
      expect(existsSync(join(root, p)), p).toBe(true);
    }
    for (const p of OLD_PATHS) {
      expect(existsSync(join(root, p)), p).toBe(false);
    }
  });

  it("strategy registry is keyed by seed adapterKind with precedence", async () => {
    for (const strategy of strategies) {
      const seed = seedByKind.get(strategy.adapterKind);
      expect(seed, strategy.adapterKind).toBeDefined();
      expect(strategy.precedence).toBe(seed?.precedence);
      expect(strategy.providerId).toBe(seed?.id);
      expect(SUPRATAP_PROVIDER_STRATEGIES[strategy.adapterKind]).toBe(
        strategy,
      );
    }
    const tap = await import("@supra/tap");
    const reg = (tap as any).SUPRATAP_PROVIDER_STRATEGIES;
    for (const strategy of strategies) {
      expect(reg[strategy.adapterKind].precedence).toBe(strategy.precedence);
    }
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
    const imports = out
      .split("\n")
      .filter((l: string) =>
        /(?:from|import|require\()\s*["'][^"']*(?:services\/nasdaqListings|services\/publicData|config\/yahooDataMode)["']/.test(
          l,
        ),
      );
    expect(imports).toEqual([]);
  });
});

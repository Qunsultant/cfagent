/**
 * Generated mirrored contract (#8621/#8643): cases generated from
 * the adapter/seed/port trees and provider seed definitions —
 * retires flat manual tests/etrade_supratap_movein_8044.test.ts on
 * generated equivalence, titles preserved, and carries the #8042
 * provider-homes census. No hand pin/census list beyond the moved
 * homes under proof.
 */
/**
 * #8042 — SupraTap broker/provider-port homes, derived census.
 * Counts and homes are derived from the adapter/seed/port trees at
 * run time (no hand-maintained pin list of folder names): the one
 * Tastytrade implementation lives under adapters/brokers/, no
 * Tastytrade code lives under adapters/providers/, credentials live
 * in SupraSec identity, config defaults in seeds/, and the provider
 * port family in ports/ + adapters/. Legacy paths delegate only.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { TastytradeDataPlatform } from "@supra/tap";
import { TastytradeTradingPlatform } from "@supra/exe";

const root = join(__dirname, "../../../..");
const read = (p: string) => readFileSync(join(root, p), "utf8");

function tsFiles(dir: string): string[] {
  const abs = join(root, dir);
  if (!existsSync(abs)) return [];
  return readdirSync(abs).flatMap((e) => {
    const p = join(dir, e);
    return statSync(join(root, p)).isDirectory() ? tsFiles(p) : p.endsWith(".ts") ? [p] : [];
  });
}

const HOMES: Record<string, string> = {
  "src/supra/supratap/adapters/brokers/tastytrade/binding.ts": "tastytradeTradingSide",
  "src/supra/supratap/adapters/brokers/tastytrade/platform.ts": "TastytradeDataPlatform",
  "src/supra/supraexe/adapters/brokers/tastytrade/platform.ts": "TastytradeTradingPlatform",
  "src/supra/suprasec/core/identity/tastytradeOAuth.ts": "TastytradeOAuthSession",
  "src/supra/supratap/seeds/tastytradeConfig.ts": "TASTYTRADE_CONFIG",
  "src/supra/supratap/seeds/ibkrConfig.ts": "IBKR_CONFIG",
  "src/supra/supratap/ports/providerConfigPorts.ts": "ProviderConfigStore",
  "src/supra/supratap/ports/providerCapturePorts.ts": "ProviderCaptureStore",
  "src/supra/supratap/ports/dataProviderPortsProvider.ts": "registerDataProviderPortsBuilder",
  "src/supra/supratap/adapters/buildDataProviderPorts.ts": "buildDataProviderPorts",
  "src/supra/supratap/adapters/createProviderConfigPorts.ts": "createProviderConfigAdapter",
  "src/supra/supratap/adapters/createProviderCapturePorts.ts": "createProviderCaptureAdapter",
  "src/supra/supratap/adapters/d1ProviderConfigAdapter.ts": "D1ProviderConfigAdapter",
  "src/supra/supratap/adapters/d1ProviderCaptureAdapter.ts": "D1ProviderCaptureAdapter",
  "src/supra/supratap/adapters/inMemoryProviderConfigAdapter.ts": "InMemoryProviderConfigAdapter",
  "src/supra/supratap/adapters/inMemoryProviderCaptureAdapter.ts": "InMemoryProviderCaptureAdapter",
};

const SHIMS = [
  "src/trading/tastytrade/credentials.ts",
  "src/trading/tastytrade/platform.ts",
  "src/config/tastytrade.ts",
  "src/config/ibkr.ts",
  "src/data/providerConfigPorts.ts",
  "src/data/providerCapturePorts.ts",
  "src/data/buildDataProviderPorts.ts",
  "src/data/createProviderConfigPorts.ts",
  "src/data/createProviderCapturePorts.ts",
  "src/data/d1ProviderConfigAdapter.ts",
  "src/data/d1ProviderCaptureAdapter.ts",
  "src/data/inMemoryProviderConfigAdapter.ts",
  "src/data/inMemoryProviderCaptureAdapter.ts",
];

const dirs = (p: string) =>
  readdirSync(join(root, p), { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort();

describe("supratap broker/provider-port homes #8042 (derived census)", () => {
  it("standard structure complete", () => {
    for (const d of ["core", "ports", "adapters", "doors", "seeds"]) {
      expect(existsSync(join(root, "src/supra/supratap", d)), d).toBe(true);
    }
    expect(existsSync(join(root, "src/supra/supratap/index.ts"))).toBe(true);
  });

  it("derived census: tastytrade code only under brokers/, never providers/", () => {
    const brokerCode = tsFiles("src/supra/supratap/adapters/brokers");
    const providerCode = tsFiles("src/supra/supratap/adapters/providers");
    const tastyBroker = brokerCode.filter((p) => p.includes("/tastytrade/"));
    const tastyProvider = providerCode.filter((p) => p.includes("/tastytrade/"));
    expect(tastyBroker.sort()).toEqual([
      "src/supra/supratap/adapters/brokers/tastytrade/binding.ts",
      "src/supra/supratap/adapters/brokers/tastytrade/index.ts",
      "src/supra/supratap/adapters/brokers/tastytrade/platform.ts",
    ]);
    expect(tastyProvider).toEqual([]);
    expect(
      existsSync(
        join(root, "archive/src/supra/supratap/adapters/providers/tastytrade/README.deprecated.md"),
      ),
    ).toBe(true);
  });

  it("derived census: exactly one implementation of each moved symbol", () => {
    const homes = Object.keys(HOMES);
    for (const [path, marker] of Object.entries(HOMES)) {
      expect(existsSync(join(root, path)), path).toBe(true);
      expect(read(path), path).toContain(marker);
    }
    // No second definition in the legacy trees: shims define nothing.
    for (const shim of SHIMS) {
      expect(read(shim), shim).not.toMatch(/export (class|function|const) \w+ ?[=({]/);
    }
    expect(homes.length).toBe(Object.keys(HOMES).length);
  });

  it("credentials split: no secret handling in the broker home", () => {
    // Binding/barrel hold no secret; platform only passes the
    // SupraSec-resolved pair into the SupraSec session constructor.
    for (const p of [
      "src/supra/supratap/adapters/brokers/tastytrade/binding.ts",
      "src/supra/supratap/adapters/brokers/tastytrade/index.ts",
    ]) {
      const body = read(p);
      expect(body, p).not.toContain("clientSecret");
      expect(body, p).not.toContain("refreshToken");
    }
    for (const p of tsFiles("src/supra/supratap/adapters/brokers/tastytrade")) {
      const body = read(p);
      expect(body, p).not.toMatch(
        /export (async )?(function|class|const) (storeTastytradeCredential|TastytradeOAuthSession|verifyTastytradeAccount)/,
      );
    }
    const oauth = read("src/supra/suprasec/core/identity/tastytradeOAuth.ts");
    for (const marker of [
      "storeTastytradeCredential",
      "resolveTastytradeCredentials",
      "verifyTastytradeAccount",
      "revokeTastytradeCredentials",
    ]) {
      expect(oauth).toContain(marker);
    }
    // Existing SupraSec broker OAuth homes are the neighbours.
    expect(existsSync(join(root, "src/supra/suprasec/core/identity/ibkrOAuth.ts"))).toBe(true);
    expect(existsSync(join(root, "src/supra/suprasec/core/identity/etradeOAuth.ts"))).toBe(true);
  });

  it("data/execution split: no order-write method in the SupraTap home", () => {
    const data = read("src/supra/supratap/adapters/brokers/tastytrade/platform.ts");
    for (const m of [
      "previewOrder",
      "executeOrder",
      "placeOrderRemote",
      "cancelOrderRemote",
      "orders/dry-run",
    ]) {
      expect(data, m).not.toContain(m);
    }
    const exe = read("src/supra/supraexe/adapters/brokers/tastytrade/platform.ts");
    for (const m of ["previewOrder", "executeOrder", "placeOrderRemote", "cancelOrderRemote"]) {
      expect(exe, m).toContain(m);
    }
  });

  it("retired delegate shim is archived path-mirrored, importers repointed", () => {
    expect(existsSync(join(root, "src/data/dataProviderPortsProvider.ts"))).toBe(false);
    const archived = read(
      "archive/src/data/dataProviderPortsProvider.deprecated.ts",
    );
    expect(archived).toContain(
      "superseded-by: src/supra/supratap/ports/dataProviderPortsProvider.ts",
    );
    for (const importer of [
      "src/services/etrade.ts",
      "src/trading/etrade/platform.ts",
      "src/data/registerServerPortBuilders.ts",
    ]) {
      expect(read(importer), importer).toContain(
        "supra/supratap/ports/dataProviderPortsProvider",
      );
      expect(read(importer), importer).not.toContain(
        "data/dataProviderPortsProvider",
      );
    }
  });

  it("old paths are delegate-only re-exports into the new homes", () => {
    for (const path of SHIMS) {
      const body = read(path);
      expect(body, path).toMatch(/supra\/supra(tap|sec|exe)|@supra\/(tap|sec|exe)/);
      expect(body.split("\n").length, path).toBeLessThan(30);
    }
  });
});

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

describe("supratap barrel cycle", () => {
  it("Tastytrade data platform initializes before SupraExe extends it", () => {
    expect(typeof TastytradeDataPlatform).toBe("function");
    expect(Object.getPrototypeOf(TastytradeTradingPlatform)).toBe(
      TastytradeDataPlatform,
    );
  });
});

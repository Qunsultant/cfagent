/**
 * #8042 — SupraTap provider homes pin.
 * Tastytrade adapter, Tastytrade/IBKR config, and the provider
 * port family live in SupraTap; old paths are delegate-only.
 */
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(p, "utf8");

const HOMES: Record<string, string> = {
  "src/supra/supratap/adapters/providers/tastytrade/credentials.ts":
    "TastytradeOAuthSession",
  "src/supra/supratap/adapters/providers/tastytrade/platform.ts":
    "TastytradePlatform",
  "src/supra/supratap/seeds/tastytradeConfig.ts": "TASTYTRADE_CONFIG",
  "src/supra/supratap/seeds/ibkrConfig.ts": "IBKR_CONFIG",
  "src/supra/supratap/ports/providerConfigPorts.ts": "ProviderConfigStore",
  "src/supra/supratap/ports/providerCapturePorts.ts": "ProviderCaptureStore",
  "src/supra/supratap/ports/dataProviderPortsProvider.ts":
    "registerDataProviderPortsBuilder",
  "src/supra/supratap/adapters/buildDataProviderPorts.ts":
    "buildDataProviderPorts",
  "src/supra/supratap/adapters/createProviderConfigPorts.ts":
    "createProviderConfigAdapter",
  "src/supra/supratap/adapters/createProviderCapturePorts.ts":
    "createProviderCaptureAdapter",
  "src/supra/supratap/adapters/d1ProviderConfigAdapter.ts":
    "D1ProviderConfigAdapter",
  "src/supra/supratap/adapters/d1ProviderCaptureAdapter.ts":
    "D1ProviderCaptureAdapter",
  "src/supra/supratap/adapters/inMemoryProviderConfigAdapter.ts":
    "InMemoryProviderConfigAdapter",
  "src/supra/supratap/adapters/inMemoryProviderCaptureAdapter.ts":
    "InMemoryProviderCaptureAdapter",
};

const SHIMS = [
  "src/trading/tastytrade/credentials.ts",
  "src/trading/tastytrade/platform.ts",
  "src/config/tastytrade.ts",
  "src/config/ibkr.ts",
  "src/data/providerConfigPorts.ts",
  "src/data/providerCapturePorts.ts",
  "src/data/dataProviderPortsProvider.ts",
  "src/data/buildDataProviderPorts.ts",
  "src/data/createProviderConfigPorts.ts",
  "src/data/createProviderCapturePorts.ts",
  "src/data/d1ProviderConfigAdapter.ts",
  "src/data/d1ProviderCaptureAdapter.ts",
  "src/data/inMemoryProviderConfigAdapter.ts",
  "src/data/inMemoryProviderCaptureAdapter.ts",
];

describe("supratap provider homes #8042", () => {
  it("standard structure complete", () => {
    for (const d of ["core", "ports", "adapters", "doors", "seeds"]) {
      expect(existsSync(`src/supra/supratap/${d}`), d).toBe(true);
    }
    expect(existsSync("src/supra/supratap/index.ts")).toBe(true);
  });

  it("provider code lives in SupraTap homes", () => {
    for (const [path, marker] of Object.entries(HOMES)) {
      expect(existsSync(path), path).toBe(true);
      expect(read(path), path).toContain(marker);
    }
  });

  it("old paths are delegate-only re-exports into SupraTap", () => {
    for (const path of SHIMS) {
      const body = read(path);
      expect(body, path).toContain("supra/supratap");
      expect(body.split("\n").length, path).toBeLessThan(30);
      expect(body, path).not.toMatch(/export (class|function|const) \w+ ?[=({]/);
    }
  });

  it("IBKR OAuth boundary stays in SupraSec", () => {
    expect(existsSync("src/supra/suprasec/core/identity/ibkrOAuth.ts")).toBe(true);
    expect(existsSync("src/supra/supratap/adapters/providers/ibkr")).toBe(false);
  });

  it("doSqlite deprecated adapters stay CDO DO-exit partition", () => {
    expect(existsSync("src/data/doSqliteProviderConfigAdapter.deprecated.ts")).toBe(true);
    expect(existsSync("src/data/doSqliteProviderCaptureAdapter.deprecated.ts")).toBe(true);
  });
});

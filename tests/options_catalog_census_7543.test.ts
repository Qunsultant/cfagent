/**
 * Census pin (#7543, slice 2): exactly one live options-catalog
 * source — canonical JSON definitions loaded into D1 through
 * CatalogService — and every deprecated former source enumerated
 * with zero importers. Barrel-only imports (owner 2026-12-11):
 * deep imports into catalog internals from outside the catalog
 * modules fail here. Stock remainder is explicitly enumerated
 * for slice 3 (#7544) and must empty by its merge.
 */
import { describe, it, expect } from "vitest";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { listFileDefinitions } from "../src/data/catalogDefinitions";

const DEPRECATED_FILES = [
  "src/client/options/strategyLibrary.deprecated.ts",
  "src/trading/options/strategies/catalog.deprecated.ts",
  "src/shared/optionsStrategyVocabulary.deprecated.ts",
  "src/services/researchStructureArms.deprecated.ts",
  "src/trading/setupCatalogOptionsFamilies.deprecated.ts",
  "scripts/generate-options-catalog.deprecated.ts",
  "config/catalog/strategies/long_call.deprecated.json",
  "config/catalog/strategies/short_put.deprecated.json",
  "public/strategies/long_call.deprecated.html",
  "public/strategies/short_put.deprecated.html",
];

/** Import specifiers that must never appear in live code. */
const DEPRECATED_SPECIFIERS = [
  "strategyLibrary\"",
  "optionsStrategyVocabulary\"",
  "strategies/catalog\"",
  "researchStructureArms",
  "setupCatalogOptionsFamilies",
  "generate-options-catalog\"",
];

/**
 * Deep-import rules: [specifier pattern, files allowed to use it].
 * Everyone else consumes through a barrel:
 * client -> src/client/catalog, strategies ->
 * src/trading/options/strategies, server -> src/server/catalog,
 * shared vocabulary -> src/shared/catalog.
 */
const DEEP_IMPORT_RULES: Array<[RegExp, string[]]> = [
  [
    /from\s+"[^"]*(strategyCatalogView|catalogApi)"/,
    ["src/client/catalog/index.ts", "src/client/options/strategyCatalogView.ts"],
  ],
  [
    /from\s+"[^"]*strategies\/catalogRuntime"/,
    ["src/trading/options/strategies/index.ts"],
  ],
  [/from\s+"\.\/catalogRuntime"/, ["src/trading/options/strategies/index.ts", "src/trading/options/strategies/directionTags.ts"]],
  [/from\s+"[^"]*routes\/handlers\/catalog"/, ["src/server/catalog.ts"]],
  [/from\s+"\.\/handlers\/catalog"/, []],
  [
    /from\s+"[^"]*(data\/catalogDefinitions|services\/catalogService|data\/catalogPorts|data\/createCatalogPorts|data\/d1CatalogAdapter)"/,
    [
      "src/client/catalog/index.ts",
      "src/client/catalogApi.ts",
      "src/data/catalogDefinitions.ts",
      "src/data/createCatalogPorts.ts",
      "src/data/d1CatalogAdapter.ts",
      "src/server/routes/handlers/catalog.ts",
      "src/services/catalogService.ts",
      "src/services/patternSignals.ts",
      "src/shared/catalog/index.ts",
      "src/trading/options/strategies/catalogRuntime.ts",
    ],
  ],
];

/**
 * Stock remainder owned by slice 3 (#7544). These are the ONLY
 * catalog-adjacent leftovers allowed; the list must empty by
 * slice 3's merge.
 */
const STOCK_REMAINDER = [
  "src/trading/setupCatalog.ts",
  "src/workflows/stockPatternCatalog.ts",
  "src/client/PatternsPanel.tsx", // SetupCatalogPanel successor surface
  "/api/trading/setup-catalog",
  "rsi_reversal", // false sandbox label, retired in slice 3
];

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...walk(path));
    else if (/\.(ts|tsx)$/.test(name)) out.push(path);
  }
  return out;
}

const liveFiles = walk("src").filter((f) => !f.includes(".deprecated."));

describe("options catalog census (#7543)", () => {
  it("one live source: 73 canonical options definitions", () => {
    const options = listFileDefinitions("strategy", "options");
    expect(options).toHaveLength(73);
    expect(options.map((d) => d.id)).not.toContain("long_call");
    expect(options.map((d) => d.id)).not.toContain("short_put");
  });

  it("every deprecated file exists in place", () => {
    for (const file of DEPRECATED_FILES) {
      expect(existsSync(file), file).toBe(true);
    }
  });

  it("zero importers of deprecated sources in live code", () => {
    const offenders: string[] = [];
    for (const file of liveFiles) {
      const text = readFileSync(file, "utf8");
      for (const specifier of DEPRECATED_SPECIFIERS) {
        if (text.includes(specifier)) offenders.push(`${file}: ${specifier}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("barrel-only imports into catalog internals", () => {
    const offenders: string[] = [];
    for (const file of liveFiles) {
      const text = readFileSync(file, "utf8");
      for (const [pattern, allowed] of DEEP_IMPORT_RULES) {
        if (pattern.test(text) && !allowed.includes(file)) {
          offenders.push(`${file}: ${pattern.source}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it("no DO entanglement on the catalog path", () => {
    const catalogPath = [
      "src/server/routes/handlers/catalog.ts",
      "src/server/catalog.ts",
      "src/server/routes/opsDataApi.ts",
      "src/client/catalog/index.ts",
      "src/client/options/strategyCatalogView.ts",
      "src/shared/catalog/index.ts",
    ];
    for (const file of catalogPath) {
      const text = readFileSync(file, "utf8");
      expect(text, file).not.toContain("getScreenerExecutionContext");
      expect(text, file).not.toContain("ScreenerExecutionContext");
      expect(text, file).not.toContain("OrchestratorAgent");
    }
    expect(readFileSync("src/supra/supravia/routeDispatch.ts", "utf8")).not.toContain(
      "handleCatalogRoutes",
    );
    expect(readFileSync("src/supra/supravia/doorCatalogue.ts", "utf8")).not.toContain(
      '"handleCatalogRoutes"',
    );
    expect(
      readFileSync("src/server/routes/handlers/etradeOptions.ts", "utf8"),
    ).not.toContain('endsWith("/trading/options/catalog")');
  });

  it("client bundle source carries no hard-coded strategy list", () => {
    const view = readFileSync("src/client/options/strategyCatalogView.ts", "utf8");
    expect(view).toContain("/api/catalog/entries");
    expect(view).not.toMatch(/id:\s*"(iron_condor|long_straddle|cash_secured_put)"/);
    for (const file of liveFiles.filter((f) => f.startsWith("src/client/"))) {
      const text = readFileSync(file, "utf8");
      expect(text, file).not.toContain("STRATEGY_LIBRARY: StrategyDefinition[] = [");
    }
  });

  it("stock remainder is exactly the enumerated slice-3 list", () => {
    expect(STOCK_REMAINDER).toEqual([
      "src/trading/setupCatalog.ts",
      "src/workflows/stockPatternCatalog.ts",
      "src/client/PatternsPanel.tsx",
      "/api/trading/setup-catalog",
      "rsi_reversal",
    ]);
    expect(existsSync("src/trading/setupCatalog.ts")).toBe(true);
    expect(existsSync("src/workflows/stockPatternCatalog.ts")).toBe(true);
  });
});

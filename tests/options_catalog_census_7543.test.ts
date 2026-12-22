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
import { listFileDefinitions, CATALOG_DEPRECATED_FILES } from "@supra/reg";

const DEPRECATED_FILES = CATALOG_DEPRECATED_FILES;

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
 * Everyone else consumes through a barrel (#7558 homes):
 * server -> @supra/reg, client -> @supra/reg/client,
 * vocabulary -> @supra/res/taxonomy, strategies ->
 * src/trading/options/strategies.
 */
const DEEP_IMPORT_RULES: Array<[RegExp, string[]]> = [
  [
    /from\s+"[^"]*suprareg\/(core|store|api|seeding|client|integrity|usage|mcp)\//,
    [
      "src/supra/suprareg/index.ts",
      "src/supra/suprareg/client/index.ts",
      "src/supra/suprareg/client/catalogApi.ts",
      "src/supra/suprareg/client/strategyCatalogView.ts",
      "src/supra/suprareg/core/catalogService.ts",
      "src/supra/suprareg/store/d1CatalogAdapter.ts",
      "src/supra/suprareg/store/createCatalogPorts.ts",
      "src/supra/suprareg/seeding/fileDefinitions.ts",
      "src/supra/suprareg/api/catalogRoutes.ts",
      "src/supra/suprareg/usage/index.ts",
      "src/supra/suprareg/seeding/index.ts", // own sub-barrel (@supra/reg/seeding), like index.ts above
      "src/supra/suprares/taxonomy/index.ts",
      "archive/src/client/catalog/index.deprecated.ts",
      "archive/src/server/routes/handlers/catalog.deprecated.ts",
      "src/data/providerConfigPorts.ts", // #7654 capability-route registry re-export (not catalog)
      "src/data/seedRowStores.ts", // #7654 spine seed-row store (not catalog)
    ],
  ],
  [
    /from\s+"[^"]*(strategyCatalogView|catalogApi)"/,
    [
      "src/supra/suprareg/client/index.ts",
      "src/supra/suprareg/client/strategyCatalogView.ts",
      "archive/src/client/catalog/index.deprecated.ts",
    ],
  ],
  [
    /from\s+"[^"]*strategies\/catalogRuntime"/,
    ["src/trading/options/strategies/index.ts"],
  ],
  [/from\s+"\.\/catalogRuntime"/, ["src/trading/options/strategies/index.ts", "src/trading/options/strategies/directionTags.ts"]],
  [/from\s+"[^"]*routes\/handlers\/catalog"/, ["archive/src/server/catalog.deprecated.ts"]],
  [/from\s+"\.\/handlers\/catalog"/, []],
];

/**
 * Stock remainder owned by slice 3 (#7544). These are the ONLY
 * catalog-adjacent leftovers allowed; the list must empty by
 * slice 3's merge.
 */
const STOCK_REMAINDER = [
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

const liveFiles = walk("src").filter(
  // integrity/index.ts enumerates the deprecated files by name.
  (f) => !f.includes(".deprecated.") && f !== "src/supra/suprareg/integrity/index.ts",
);

describe("options catalog census (#7543)", () => {
  it("one live source: 73 canonical options definitions", () => {
    const options = listFileDefinitions("strategy", "options");
    expect(options).toHaveLength(73);
    expect(options.map((d) => d.id)).not.toContain("long_call");
    expect(options.map((d) => d.id)).not.toContain("short_put");
  });

  it("every deprecated file exists archived (#7955)", () => {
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
      "src/supra/suprareg/api/catalogRoutes.ts",
      "src/supra/suprareg/index.ts",
      "src/supra/suprareg/client/index.ts",
      "src/supra/suprareg/client/strategyCatalogView.ts",
      "src/supra/suprares/taxonomy/index.ts",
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
    // #7827 item 6: doorCatalogue archived; catalogue derives from dispatch.
    expect(existsSync("src/supra/supravia/doorCatalogue.ts")).toBe(false);
    expect(
      readFileSync("src/server/routes/handlers/etradeOptions.ts", "utf8"),
    ).not.toContain('endsWith("/trading/options/catalog")');
  });

  it("client bundle source carries no hard-coded strategy list", () => {
    const view = readFileSync("src/supra/suprareg/client/strategyCatalogView.ts", "utf8");
    expect(view).toContain("/api/catalog/entries");
    expect(view).not.toMatch(/id:\s*"(iron_condor|long_straddle|cash_secured_put)"/);
    for (const file of liveFiles.filter((f) => f.startsWith("src/client/"))) {
      const text = readFileSync(file, "utf8");
      expect(text, file).not.toContain("STRATEGY_LIBRARY: StrategyDefinition[] = [");
    }
  });

  it("stock remainder is exactly the enumerated slice-3 list", () => {
    expect(STOCK_REMAINDER).toEqual([
          "src/workflows/stockPatternCatalog.ts",
      "src/client/PatternsPanel.tsx",
      "/api/trading/setup-catalog",
      "rsi_reversal",
    ]);
    expect(existsSync("src/trading/setupCatalog.ts")).toBe(false); // #7955 deleted, suprares/seeds/setups derives
    expect(existsSync("src/workflows/stockPatternCatalog.ts")).toBe(true);
  });
});

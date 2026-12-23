/**
 * Issue #6604 (P0 amendment, #6593) — pins for the JSON-files-first
 * catalog definitions (src/supra/suprareg/seeding/fileDefinitions.ts): the files are
 * the one source of truth, the loader validates them, and the values
 * are pinned against the sources they came from.
 */
import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import {
  CATALOG_FILE_DEFINITIONS,
  FILE_DEFINITION_IDS,
  getFileDefinition,
  getLayer,
  listFileDefinitions,
  toEntryInput,
  validateFileDefinitions,
  type CatalogFileDefinition,
} from "@supra/reg";
import { CATALOG_UNKNOWN_ID } from "@supra/reg";
import { defaultRegistry } from "../src/trading/options/strategies/catalogRuntime";

const LAYER_DIRS = [
  "equity/patterns",
  "equity/strategies",
  "equity/indicators",
  "equity/signals",
  "options/strategies",
] as const;

function readFile(layer: string, id: string): Record<string, unknown> {
  return JSON.parse(
    readFileSync(`src/supra/suprares/assets/equity/${layer}/${id}.json`, "utf8"),
  ) as Record<string, unknown>;
}

describe("catalog file definitions (JSON first)", () => {
  it("loads every definition file on disk, by kind and asset (SW-23 derived census)", () => {
    // pin-source: definition JSON files under src/supra/suprares/assets
    const onDisk = (layer: string) =>
      readdirSync(`src/supra/suprares/assets/${layer}`).filter(
        (f) => f.endsWith(".json") && !f.endsWith(".deprecated.json"),
      ).length;
    const patterns = onDisk("equity/patterns");
    const equityStrategies = onDisk("equity/strategies");
    const indicators = onDisk("equity/indicators");
    const signals = onDisk("equity/signals");
    const optionsStrategies = onDisk("options/strategies");
    expect(listFileDefinitions("pattern")).toHaveLength(patterns);
    expect(listFileDefinitions("pattern", "equity")).toHaveLength(patterns);
    expect(listFileDefinitions("strategy", "equity")).toHaveLength(equityStrategies);
    expect(listFileDefinitions("strategy", "options")).toHaveLength(optionsStrategies);
    expect(listFileDefinitions("strategy")).toHaveLength(equityStrategies + optionsStrategies);
    expect(listFileDefinitions("indicator")).toHaveLength(indicators);
    expect(listFileDefinitions("signal")).toHaveLength(signals);
    expect(CATALOG_FILE_DEFINITIONS).toHaveLength(
      patterns + equityStrategies + optionsStrategies + indicators + signals,
    );
    expect(CATALOG_FILE_DEFINITIONS.length).toBeGreaterThan(0);
  });

  it("every file on disk is loaded, and filename === id (no stray files)", () => {
    const onDisk: string[] = [];
    const tombstones: string[] = [];
    for (const layer of LAYER_DIRS) {
      for (const file of readdirSync(`src/supra/suprares/assets/${layer}`)) {
        expect(file.endsWith(".json")).toBe(true);
        // #7542: merge-loser tombstones are renamed in place
        // (gitops §22) and are not loaded definitions.
        if (file.endsWith(".deprecated.json")) {
          tombstones.push(file);
          continue;
        }
        onDisk.push(file.replace(/\.json$/, ""));
      }
    }
    // Deprecated-archive-all (domain C): tombstones archived
    // path-mirrored; no live layer directory carries one.
    expect(tombstones).toEqual([]);
    expect(
      readdirSync("archive/src/supra/suprares/assets/options/strategies")
        .filter((f) => f.endsWith(".deprecated.json"))
        .sort(),
    ).toEqual(["long_call.deprecated.json", "short_put.deprecated.json"]);
    expect(onDisk.sort()).toEqual([...FILE_DEFINITION_IDS].sort());
    for (const id of FILE_DEFINITION_IDS) {
      expect(getFileDefinition(id)?.id).toBe(id);
    }
  });

  it("the whole file set validates: structure, layers, resolvable references", () => {
    expect(() => validateFileDefinitions()).not.toThrow();
  });

  it("every file carries a valid layer via details.entryKind", () => {
    for (const def of CATALOG_FILE_DEFINITIONS) {
      expect(["indicator", "pattern", "strategy", "signal"]).toContain(getLayer(def));
    }
  });

  it("the 5 original stock entries keep their values (fixture, mechanically converted)", () => {
    const params = (id: string): Record<string, number> => {
      const def = getFileDefinition(id);
      expect(def).toBeDefined();
      return Object.fromEntries(
        (def as CatalogFileDefinition).definition.parameters.map((p) => [p.name, p.default]),
      ) as Record<string, number>;
    };
    expect(params("trend_breakout")).toEqual({ smaPeriod: 50, volumeAvgDays: 20, volumeRatioMin: 1.2 });
    expect(params("pullback_reversion")).toEqual({ rsiMax: 30 });
    expect(params("sma_crossover")).toEqual({ fast: 5, slow: 20 });
    expect(params("mean_reversion")).toEqual({ dipPct: 1.5, exitPct: 3, minBar: 14 });
    expect(params("baseBreakout")).toEqual({ baseBars: 20, maxRangePercent: 4, minVolumeRatio: 1 });
    expect(getFileDefinition("trend_breakout")?.gates).toEqual({ volumeRatioMin: 1.2 });
    expect(getFileDefinition("pullback_reversion")?.gates).toEqual({ rsiMax: 30 });
    expect(getFileDefinition("sma_crossover")?.gates).toEqual({});
    expect(getFileDefinition("mean_reversion")?.gates).toEqual({});
    expect(getFileDefinition("baseBreakout")?.gates).toEqual({ minVolumeRatio: 1 });
    const details = getFileDefinition("mean_reversion")?.definition.details as Record<
      string,
      unknown
    >;
    expect(details.canonicalFor).toEqual(["rsi_reversal", "breakout"]);
  });

  it("pattern indicator references are canonical computation ids (D3)", () => {
    const all = CATALOG_FILE_DEFINITIONS.flatMap(
      (d) =>
        ((d.definition.details as Record<string, unknown> | undefined)?.indicators ??
          []) as string[],
    );
    for (const stale of ["sma50", "sma_fast", "sma_slow", "sma20_distance"]) {
      expect(all).not.toContain(stale);
    }
    expect(
      (getFileDefinition("trend_breakout")?.definition.details as Record<string, unknown>)
        .indicators,
    ).toEqual(["sma", "volume_ratio", "high_52w_distance"]);
    expect(
      (getFileDefinition("sma_crossover")?.definition.details as Record<string, unknown>)
        .indicators,
    ).toEqual(["sma"]);
  });

  it("an unknown referenced indicator raises catalog_unknown_id", () => {
    const broken = JSON.parse(JSON.stringify(getFileDefinition("trend_breakout"))) as CatalogFileDefinition;
    broken.id = "broken_indicator_ref";
    (broken.definition.details as Record<string, unknown>).indicators = ["no_such_indicator"];
    expect(() =>
      validateFileDefinitions([...CATALOG_FILE_DEFINITIONS, broken]),
    ).toThrow(CATALOG_UNKNOWN_ID);
  });

  it("an unknown paired strategy raises catalog_unknown_id; pending_p2 is skipped", () => {
    const broken = JSON.parse(JSON.stringify(getFileDefinition("trend_breakout"))) as CatalogFileDefinition;
    broken.id = "broken_paired_ref";
    (broken.definition.details as Record<string, unknown>).pairedStrategies = [
      { id: "no_such_strategy", status: "active" },
    ];
    expect(() =>
      validateFileDefinitions([...CATALOG_FILE_DEFINITIONS, broken]),
    ).toThrow(CATALOG_UNKNOWN_ID);
    const pending = JSON.parse(JSON.stringify(getFileDefinition("trend_breakout"))) as CatalogFileDefinition;
    (pending.definition.details as Record<string, unknown>).pairedStrategies = [
      { id: "not_yet_catalogued", status: "pending_p2" },
    ];
    expect(() =>
      validateFileDefinitions(
        CATALOG_FILE_DEFINITIONS.map((d) => (d.id === pending.id ? pending : d)),
      ),
    ).not.toThrow();
  });

  it("canonicalFor retired ids are not resolved (by design)", () => {
    // mean_reversion canonicalFor [rsi_reversal, breakout] — retired,
    // unresolvable, and validation still passes (see the validate test).
    expect(getFileDefinition("rsi_reversal")).toBeUndefined();
    expect(getFileDefinition("breakout")).toBeUndefined();
    expect(() => validateFileDefinitions()).not.toThrow();
  });

  it("the canonical options files match the runtime registry", () => {
    // #7542: all 73 canonical ids have files; 72 come from the server
    // registry (74 minus merge losers long_call/short_put, whose
    // tombstones are not loaded) and iron_condor_unbalanced is the
    // one client-only structure. Full union checks live in
    // tests/options_catalog_json_7542.test.ts.
    const slice = defaultRegistry
      .ids()
      .filter((id) => id !== "long_call" && id !== "short_put");
    // pin-source: options strategy definition files on disk (SW-23)
    expect(new Set(slice)).toEqual(
      new Set(listFileDefinitions("strategy", "options").map((d) => d.id)),
    );
    expect(getFileDefinition("long_call")).toBeUndefined();
    expect(getFileDefinition("short_put")).toBeUndefined();
    expect(getFileDefinition("iron_condor_unbalanced")).toBeDefined();
    for (const id of slice) {
      const file = getFileDefinition(id);
      const reg = defaultRegistry.get(id);
      expect(file).toBeDefined();
      expect(reg).toBeDefined();
      expect(file?.name).toBe(reg?.label);
      expect(file?.definition.outputContract.thesis).toBe(reg?.description);
      expect(file?.definition.outputContract.outputs).toEqual(reg?.theses);
      const details = file?.definition.details as Record<string, unknown>;
      expect(details.category).toBe(reg?.category);
      expect(details.aliases).toEqual(expect.arrayContaining(reg?.aliases ?? []));
      expect(details.usesStock).toBe(reg?.usesStock);
      expect(details.multiExpiry).toBe(reg?.multiExpiry);
      expect(Array.isArray(details.legs)).toBe(true);
      expect((details.legs as unknown[]).length).toBeGreaterThan(0);
    }
    expect(getFileDefinition("leaps_call")?.definition.parameters).toContainEqual(
      expect.objectContaining({ name: "minDte", default: 365 }),
    );
    expect(getFileDefinition("leaps_call")?.definition.parameters).toContainEqual(
      expect.objectContaining({ name: "searchMaxDte", default: 550 }),
    );
    expect(getFileDefinition("call_debit_spread")?.definition.parameters).toContainEqual(
      expect.objectContaining({ name: "preferFibLevels", default: true }),
    );
  });

  it("toEntryInput returns the file shape the create route accepts", () => {
    const input = toEntryInput(getFileDefinition("trend_breakout") as CatalogFileDefinition);
    expect(Object.keys(input).sort()).toEqual(
      ["definition", "gates", "id", "kind", "name", "owner", "status"].sort(),
    );
    expect(input.id).toBe("trend_breakout");
  });

  it("signal files carry their emitting evaluation", () => {
    for (const def of listFileDefinitions("signal")) {
      const details = def.definition.details as Record<string, unknown>;
      expect(typeof details.emittedBy).toBe("string");
    }
    const overbought = getFileDefinition("screener_overbought");
    expect(overbought?.definition.parameters).toContainEqual(
      expect.objectContaining({ name: "rsiOverbought", default: 70 }),
    );
    expect(getFileDefinition("rangezone_overbought")?.definition.parameters).toContainEqual(
      expect.objectContaining({ name: "rangeOverbought", default: 0.9 }),
    );
    expect(getFileDefinition("factor_grade_value")?.definition.parameters).toContainEqual(
      expect.objectContaining({ name: "valuePeWeight", default: 0.6 }),
    );
  });
});

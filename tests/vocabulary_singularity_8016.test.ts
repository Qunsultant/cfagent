// @vitest-environment node
/**
 * Issue #8016 stream B (parent #7949) — vocabulary singularity pin.
 *
 * One definition: the SupraReg catalogue (src/supra/suprareg/catalogue/*)
 * owns sectors, universes, providers, modes and capabilities. Every other
 * surface derives: the server vocabulary reader (src/config/vocabulary.ts),
 * the sector leaf (src/data/sectorIds.ts), the trading universe registry
 * (src/trading/universes.ts), the stock-screen provider list
 * (src/supra/suprareg/client/stockScreenProviders.ts) and the client pickers.
 *
 * Zero-duplicate rule pinned here: no second literal definition of any of
 * those vocabularies may reappear in the named duplicate homes, and
 * the seed vocabulary.json carries no derived axis (exchange/asset only).
 */
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SECTORS } from "../src/supra/suprareg/catalogue/sectors";
import { SCREENER_UNIVERSES, UNIVERSES } from "../src/supra/suprareg/catalogue/universes";
import { UNIVERSE_DEFINITIONS } from "../src/supra/supratap/seeds/universes";
import { PROVIDERS } from "../src/supra/suprareg/catalogue/providers";
import { BROKERS } from "../src/supra/suprareg/catalogue/brokers";
import {
  BROKER_MODES,
  SCREENER_DATA_MODES,
  SCREEN_MODES,
} from "../src/supra/suprareg/catalogue/modes";
import { CAPABILITIES, providerCapabilities } from "../src/supra/suprareg/catalogue/capabilities";
import { axisIds, getVocabulary } from "../src/supra/supraflo/seeds/vocabulary";
import { SECTOR_GICS_NAME, SECTOR_IDS } from "../src/supra/suprareg/catalogue/sectors";
import { STOCK_SCREEN_PROVIDERS } from "../src/supra/suprareg/client/stockScreenProviders";
import { UNIVERSES as TRADING_UNIVERSES } from "../src/trading/universes";

function read(path: string): string {
  return readFileSync(path, "utf8");
}

describe("#8016 vocabulary singularity — one catalogue definition", () => {
  it("sectors: catalogue carries the 11 GICS sectors with real labels; leaf derives", () => {
    expect(SECTORS).toHaveLength(11);
    for (const sector of SECTORS) {
      expect(sector.shortName, sector.id).not.toBe(sector.id);
    }
    expect(SECTOR_IDS).toEqual(SECTORS.map((s) => `sector-${s.id}`));
    for (const sector of SECTORS) {
      expect(SECTOR_GICS_NAME[`sector-${sector.id}` as keyof typeof SECTOR_GICS_NAME]).toBe(
        sector.shortName,
      );
    }
    // The former leaf is a deprecated stub defining nothing; the
    // redundant duplicate is archived path-mirrored.
    expect(read("src/data/sectorIds.ts")).not.toMatch(/"sector-(energy|materials|industrials)"/);
    expect(read("archive/src/data/sectorIds.deprecated.ts")).toContain("superseded by");
    expect(read("archive/src/trading/sectorIds.deprecated.ts")).toContain("superseded by");
  });

  it("universes: trading registry derives id/name/description from the catalogue", () => {
    // #7827: the catalogue picker is the one universe list — 22
    // definitions (indices + listings-derived + sectors) + the ALL
    // shard plan. The trading registry is the screener subset + ALL.
    expect(UNIVERSE_DEFINITIONS).toHaveLength(22);
    expect(UNIVERSES.map((u) => u.id)).toEqual([...UNIVERSE_DEFINITIONS.map((d) => d.id), "all"]);
    const catalogueIds = SCREENER_UNIVERSES.map((u) => u.id.toUpperCase());
    expect(Object.keys(TRADING_UNIVERSES)).toEqual(catalogueIds);
    for (const entry of SCREENER_UNIVERSES) {
      const def = TRADING_UNIVERSES[entry.id.toUpperCase() as keyof typeof TRADING_UNIVERSES];
      expect(def.name).toBe(entry.shortName);
      expect(def.description).toBe(entry.description);
    }
    expect(read("src/trading/universes.ts")).not.toMatch(/name: "(Nasdaq-100|S&P 500)"/);
  });

  it("providers: stock-screen list derives from the catalogue capability declaration", () => {
    const derived = PROVIDERS.filter((p) => providerCapabilities(p).includes("stockScreen")).map(
      (p) => p.id,
    );
    expect([...STOCK_SCREEN_PROVIDERS].sort()).toEqual([...derived].sort());
    expect(read("src/supra/suprareg/client/stockScreenProviders.ts")).not.toMatch(
      /\[\s*"etrade"\s*,\s*"yahoo"/,
    );
  });

  it("capabilities: every provider capability token is a declared capability", () => {
    const declared = new Set<string>(CAPABILITIES.map((c) => c.id));
    for (const provider of PROVIDERS) {
      for (const capability of providerCapabilities(provider)) {
        expect(declared.has(capability), `${provider.id}:${capability}`).toBe(true);
      }
    }
  });

  it("modes: broker, screener-data and screen modes are catalogue-defined once", () => {
    expect(BROKER_MODES.map((m) => m.id)).toEqual(["paper", "live"]);
    expect(SCREENER_DATA_MODES.map((m) => m.id)).toEqual(["broker-yahoo", "yahoo-only"]);
    expect(SCREEN_MODES.map((m) => m.id)).toEqual(["deterministic", "non-deterministic"]);
    expect(axisIds("mode")).toEqual(BROKER_MODES.map((m) => m.id));
  });

  it("server vocabulary axes derive from the catalogue, not the seed JSON", () => {
    const vocab = getVocabulary();
    expect(vocab.axes.sector.map((e) => e.id)).toEqual(SECTOR_IDS);
    expect(vocab.axes.universe.filter((e) => e.kind === "screener").map((e) => e.id)).toEqual(
      SCREENER_UNIVERSES.map((u) => u.id),
    );
    for (const entry of vocab.axes.provider) {
      expect(
        PROVIDERS.some((p) => p.id === entry.id),
        entry.id,
      ).toBe(true);
    }
    // #7827: config/vocabulary.json is gone; the seed file carries
    // only the exchange/asset axes (no picker kind), the provider x
    // dataset matrix, conflations and externalized defaults. The
    // provider/broker/universe/sector/dataset/mode axes derive from
    // the one definition lists — never from JSON.
    expect(existsSync("config/vocabulary.json")).toBe(false);
    const raw = JSON.parse(read("src/supra/supraflo/seeds/vocabulary.json")) as {
      axes: Record<string, unknown>;
      providerDatasets: unknown[];
      conflations: unknown[];
      defaults: unknown;
    };
    expect(Object.keys(raw.axes).sort()).toEqual(["asset", "exchange"]);
    expect(raw.providerDatasets.length).toBeGreaterThan(0);
    expect(raw.conflations.length).toBeGreaterThan(0);
    expect(raw.defaults).toBeTruthy();
  });
  it("providers vs brokers: separate lists, never conflated (CEO settlement 2026-12-20)", () => {
    // Providers = read-only data (SupraTap adapters); brokers =
    // account/execution (SupraExe only, seed rows CEO #8059/#8061).
    expect(PROVIDERS).toHaveLength(9);
    expect(BROKERS).toHaveLength(5);
    expect(PROVIDERS.every((p) => p.kind === "provider")).toBe(true);
    expect(BROKERS.every((b) => b.kind === "broker")).toBe(true);
    // No provider entry declares trading/execution capability.
    for (const provider of PROVIDERS) {
      expect(providerCapabilities(provider), provider.id).not.toContain("trading");
    }
    // Vocabulary axes stay separate: provider axis is data-serving
    // providers only; broker axis is the selectable broker list.
    expect(axisIds("broker")).toEqual(["alpaca", "etrade", "public", "tastytrade"]);
    for (const id of axisIds("provider")) {
      expect(PROVIDERS.map((p) => p.id)).toContain(id);
    }
  });
});

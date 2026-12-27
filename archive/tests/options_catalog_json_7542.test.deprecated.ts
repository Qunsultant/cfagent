// superseded-by: tests/options_catalog_json_7542.test.ts (#8070 archive absorption, Joint-Successors #8763)
/**
 * #7542/#7543 — the 73 canonical options JSON definitions are the
 * one live source; runtime, client view, and OODA vocabulary all
 * derive from them. Former representations are deprecated.
 */
import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import {
  CATALOG_FILE_DEFINITIONS,
  getFileDefinition,
  listFileDefinitions,
  validateFileDefinitions,
} from "@supra/reg";
import { validateCatalogDefinition } from "@supra/reg";
import { defaultRegistry } from "../src/trading/options/strategies";
import { OPTIONS_STRATEGY_VOCABULARY } from "@supra/res/taxonomy";
import { STRATEGY_LIBRARY } from "./strategyCatalogFixture";

const DIR = "src/supra/suprares/assets/options/strategies";
const THESES = ["bullish", "bearish", "range_bound", "large_move"];
type Details = Record<string, any>;
const optionsDefs = () => listFileDefinitions("strategy", "options");
const detailsOf = (id: string): Details =>
  getFileDefinition(id)!.definition.details as Details;
const paramsOf = (id: string) =>
  new Map(getFileDefinition(id)!.definition.parameters.map((p) => [p.name, p]));

describe("options catalog JSON definitions (#7542/#7543)", () => {
  it("directory pin: 73 live canonical ids; 2 tombstones archived (#7955)", () => {
    const files = readdirSync(DIR).sort();
    expect(files.filter((f) => f.endsWith(".deprecated.json"))).toEqual([]);
    expect(files).toHaveLength(73);
    const archived = readdirSync(
      "archive/src/supra/suprares/assets/options/strategies",
    ).sort();
    expect(archived).toEqual([
      "long_call.deprecated.json",
      "short_put.deprecated.json",
    ]);
    const ids = optionsDefs().map((d) => d.id);
    expect(ids).toHaveLength(73);
    expect(ids).not.toContain("long_call");
    expect(ids).not.toContain("short_put");
    expect(ids).toContain("iron_condor_unbalanced");
  });

  it("tombstones name survivors and are not loaded", () => {
    for (const [file, survivor] of [
      ["long_call.deprecated.json", "leaps_call"],
      ["short_put.deprecated.json", "cash_secured_put"],
    ] as const) {
      const tomb = JSON.parse(readFileSync(`archive/src/supra/suprares/assets/options/strategies/${file}`, "utf8"));
      expect(tomb.status).toBe("deprecated");
      expect(tomb.successor).toBe(survivor);
      expect(getFileDefinition(tomb.id)).toBeUndefined();
    }
  });

  it("every definition validates; no functions in JSON", () => {
    expect(() => validateFileDefinitions()).not.toThrow();
    expect(CATALOG_FILE_DEFINITIONS).toHaveLength(99);
    for (const def of optionsDefs()) {
      expect(() =>
        validateCatalogDefinition(def.id, def.definition as never),
      ).not.toThrow();
      expect(def.kind).toBe("options");
      expect(def.gates).toEqual({});
      expect(detailsOf(def.id).gatesDecision).toMatch(/no evaluation gate/i);
    }
    for (const file of readdirSync(DIR)) {
      expect(readFileSync(`${DIR}/${file}`, "utf8")).not.toMatch(/=>|function\s*\(/);
    }
  });

  it("server runtime parity; losing names never resolve", () => {
    expect(defaultRegistry.ids().sort()).toEqual(
      optionsDefs().map((d) => d.id).sort(),
    );
    for (const def of optionsDefs()) {
      const reg = defaultRegistry.get(def.id)!;
      const details = detailsOf(def.id);
      expect(def.name).toBe(reg.label);
      expect(details.category).toBe(reg.category);
      expect(details.theses).toEqual(reg.theses);
      expect(details.usesStock).toBe(reg.usesStock);
      expect(details.multiExpiry).toBe(reg.multiExpiry);
      expect(paramsOf(def.id).get("requiredMaxDte")?.default).toBe(
        reg.requiredMaxDte ?? 0,
      );
      expect(details.legs.length).toBeGreaterThan(0);
    }
    expect(defaultRegistry.resolve("Long Call")).toEqual([]);
    expect(defaultRegistry.resolve("Short Put")).toEqual([]);
    expect(defaultRegistry.resolve("long_call")).toEqual([]);
    expect(defaultRegistry.resolve("short_put")).toEqual([]);
  });

  it("client union: 73 preserved forms; cached-view parity", () => {
    const forms = optionsDefs().flatMap(
      (def) => (detailsOf(def.id).clientForms ?? []) as any[],
    );
    expect(forms).toHaveLength(73);
    for (const form of forms) {
      expect(form.strikeRules).toHaveLength(form.legsCount);
      expect(["Defined", "Undefined", "Covered"]).toContain(form.riskType);
      for (const rule of form.strikeRules) {
        expect(["CALL", "PUT", "STOCK"]).toContain(rule.type);
        expect(["spot", "spotMultiple", "centerOffset"]).toContain(rule.strike.kind);
      }
    }
    expect(STRATEGY_LIBRARY.map((d) => d.id).sort()).toEqual(
      optionsDefs().map((d) => d.id).sort(),
    );
    for (const def of STRATEGY_LIBRARY) {
      expect(def.buildLegs(200, 30, "2026-11-20", 0.35).length).toBeGreaterThan(0);
    }
  });

  it("thesis vocabulary and merge parameters are data", () => {
    for (const def of optionsDefs()) {
      for (const thesis of detailsOf(def.id).theses) expect(THESES).toContain(thesis);
      expect(detailsOf(def.id).thesisVocabulary.canonical).toEqual(THESES);
    }
    expect(detailsOf("box_spread").theses).toEqual(THESES);
    expect(paramsOf("cash_secured_put").get("marginOrCollateral")).toMatchObject({
      type: "enum",
      default: "cash",
    });
    expect(paramsOf("leaps_call").get("minDte")?.default).toBe(365);
    expect(paramsOf("risk_reversal").get("strikeWidth")).toMatchObject({
      type: "percent",
      default: 0.07,
    });
    for (const id of ["risk_reversal", "skip_strike_butterfly", "broken_wing_butterfly", "unbalanced_butterfly", "unbalanced_condor"]) {
      expect(detailsOf(id).legs, id).toHaveLength(2);
    }
  });

  it("PMCC strikeFilter data; riskType ladders", () => {
    for (const id of ["poor_mans_covered_call", "poor_mans_covered_put"]) {
      const spec = detailsOf(id).legs[0];
      expect(spec.farMinDte).toBe(180);
      expect(Array.isArray(spec.strikeFilter.conditions)).toBe(true);
    }
    expect(detailsOf("call_ladder").riskType).toBe("Undefined");
    expect(detailsOf("bear_call_ladder").riskType).toBe("Defined");
    expect(detailsOf("cash_secured_put").riskType).toBe("Defined");
  });

  it("OODA vocabulary and collections derive from entries", () => {
    expect(OPTIONS_STRATEGY_VOCABULARY).toHaveLength(10);
    for (const entry of OPTIONS_STRATEGY_VOCABULARY) {
      expect(detailsOf(entry.id).researchNames).toEqual(entry.researchNames);
      expect(entry.researchOutlooks.length).toBeGreaterThan(0);
    }
    const collections = new Set<string>();
    for (const def of optionsDefs()) {
      for (const c of (detailsOf(def.id).collections ?? []) as any[]) {
        collections.add(c.id);
        expect(c.pairedStrategies).toContain(def.id);
      }
    }
    expect([...collections].sort()).toEqual(["defined_risk_spread", "pmcc", "pullback_reversion", "trend_breakout"]);
  });

  it("nameNotes carried; strikeRule provenance", () => {
    const notes = (id: string) => (detailsOf(id).nameNotes ?? []) as any[];
    expect(notes("cash_secured_put").some((n) => n.name === "Short Put")).toBe(true);
    for (const id of ["call_debit_spread", "put_debit_spread", "call_credit_spread", "put_credit_spread"]) {
      expect(notes(id).some((n) => n.name === "Vertical Spread"), id).toBe(true);
    }
    const sources = (detailsOf("risk_reversal").clientForms as any[]).map((f) => f.source);
    expect(sources).toEqual(
      expect.arrayContaining(["risk_reversal_bull", "risk_reversal_bear", "long_combo", "short_combo"]),
    );
  });
});

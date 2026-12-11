/**
 * Issue #7542 (slice 1 of #6606) — the 73 canonical options JSON
 * definitions: directory pin, schema validation, lossless field
 * union against the live sources (server registry, client library,
 * OODA vocabulary, setup catalog), thesis vocabulary, gates decision,
 * PMCC strikeFilter data form, merge parameters, riskType derivation,
 * nameNotes, collections, strikeRules, and no functions in JSON.
 */
import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import {
  CATALOG_FILE_DEFINITIONS,
  getFileDefinition,
  listFileDefinitions,
  validateFileDefinitions,
} from "../src/data/catalogDefinitions";
import { validateCatalogDefinition } from "../src/services/catalogService";
import { defaultRegistry } from "../src/trading/options/strategies/catalog";
import { STRATEGY_LIBRARY } from "../src/client/options/strategyLibrary";
import { OPTIONS_STRATEGY_VOCABULARY } from "../src/shared/optionsStrategyVocabulary";
import { listSetups } from "../src/trading/setupCatalog";
import {
  CANONICAL_OPTIONS_IDS,
  CLIENT_TO_CANONICAL,
  GATES_DECISION,
  deriveRiskType,
  evaluateStrikeFilter,
  parseServerSpecs,
} from "../scripts/generate-options-catalog";

const STRATEGIES_DIR = "config/catalog/strategies";
const TOMBSTONES = ["long_call.deprecated.json", "short_put.deprecated.json"];
const THESES = ["bullish", "bearish", "range_bound", "large_move"];

type Details = Record<string, any>;

function optionsDefs() {
  return listFileDefinitions("strategy", "options");
}
function detailsOf(id: string): Details {
  const def = getFileDefinition(id);
  expect(def, id).toBeDefined();
  return def!.definition.details as Details;
}
function paramsOf(id: string): Map<string, any> {
  return new Map(
    getFileDefinition(id)!.definition.parameters.map((p) => [p.name, p]),
  );
}

describe("options catalog JSON definitions (#7542)", () => {
  it("directory pin: exactly 73 live canonical ids + 2 tombstones", () => {
    const files = readdirSync(STRATEGIES_DIR).sort();
    const tombstones = files.filter((f) => f.endsWith(".deprecated.json"));
    expect(tombstones).toEqual(TOMBSTONES);
    const live = files.filter((f) => !f.endsWith(".deprecated.json"));
    // 73 options + 2 stock strategies share the directory.
    expect(live).toHaveLength(75);
    const optionsIds = optionsDefs().map((d) => d.id).sort();
    expect(optionsIds).toEqual([...CANONICAL_OPTIONS_IDS].sort());
    expect(optionsIds).toHaveLength(73);
    expect(optionsIds).not.toContain("long_call");
    expect(optionsIds).not.toContain("short_put");
    expect(optionsIds).toContain("iron_condor_unbalanced");
    for (const id of optionsIds) {
      expect(live).toContain(`${id}.json`);
    }
  });

  it("tombstones name their survivors and are not loaded", () => {
    const survivors: Record<string, string> = {
      "long_call.deprecated.json": "leaps_call",
      "short_put.deprecated.json": "cash_secured_put",
    };
    for (const [file, survivor] of Object.entries(survivors)) {
      const tomb = JSON.parse(readFileSync(`${STRATEGIES_DIR}/${file}`, "utf8"));
      expect(tomb.status).toBe("deprecated");
      expect(tomb.successor).toBe(survivor);
      expect(getFileDefinition(tomb.id)).toBeUndefined();
    }
  });

  it("every options definition validates against the canonical schema", () => {
    expect(() => validateFileDefinitions()).not.toThrow();
    for (const def of optionsDefs()) {
      expect(() =>
        validateCatalogDefinition(def.id, def.definition as never),
      ).not.toThrow();
      expect(def.kind).toBe("options");
      expect(def.owner).toBe("cio");
      expect(def.status).toBe("draft");
    }
    expect(CATALOG_FILE_DEFINITIONS).toHaveLength(99);
  });

  it("no function in any JSON file", () => {
    for (const file of readdirSync(STRATEGIES_DIR)) {
      const raw = readFileSync(`${STRATEGIES_DIR}/${file}`, "utf8");
      expect(raw).not.toMatch(/=>|function\s*\(/);
      const parsed = JSON.parse(raw);
      const walk = (v: unknown): void => {
        expect(typeof v).not.toBe("function");
        if (v && typeof v === "object") Object.values(v).forEach(walk);
      };
      walk(parsed);
    }
  });

  it("server union: label, category, description, aliases, theses, specs", () => {
    const specs = parseServerSpecs();
    for (const id of CANONICAL_OPTIONS_IDS) {
      const def = getFileDefinition(id)!;
      const details = detailsOf(id);
      const reg = defaultRegistry.get(id);
      if (id === "iron_condor_unbalanced") {
        expect(reg).toBeUndefined();
        expect(details.category).toBe("condor");
        continue;
      }
      expect(reg, id).toBeDefined();
      expect(def.name).toBe(reg!.label);
      expect(details.category).toBe(reg!.category);
      expect(def.definition.outputContract.thesis).toBe(reg!.description);
      for (const alias of reg!.aliases) {
        expect(details.aliases, `${id} alias ${alias}`).toContain(alias);
      }
      expect(details.theses).toEqual(reg!.theses);
      expect(def.definition.outputContract.outputs).toEqual(reg!.theses);
      expect(details.usesStock).toBe(reg!.usesStock);
      expect(details.multiExpiry).toBe(reg!.multiExpiry);
      // Authored DTE parameters pin the registry's derived values (Q10).
      const params = paramsOf(id);
      expect(params.get("requiredMaxDte")?.default).toBe(reg!.requiredMaxDte ?? 0);
      expect(params.get("dataHorizonDte")?.default).toBe(reg!.dataHorizonDte ?? 0);
      // Specs preserved (strikeFilter as data, everything else verbatim).
      const serverSpecs = specs.get(id)!;
      expect(details.legs).toHaveLength(serverSpecs.length);
      serverSpecs.forEach((spec: any, i: number) => {
        const jsonSpec = details.legs[i];
        expect(jsonSpec.strikes).toBe(spec.strikes);
        expect(jsonSpec.legs).toEqual(
          spec.legs.map((leg: any) => ({
            type: leg.type,
            side: leg.side,
            k: leg.k ?? 0,
            qty: leg.qty ?? 1,
            ...(leg.expiry ? { expiry: leg.expiry } : {}),
          })),
        );
        for (const key of ["wings", "minDte", "farMinDte", "searchMaxDte", "preferFibLevels"]) {
          if (spec[key] !== undefined) expect(jsonSpec[key]).toBe(spec[key]);
        }
      });
    }
  });

  it("client union: every client entry preserved as a form, nothing dropped", () => {
    expect(Object.keys(CLIENT_TO_CANONICAL).sort()).toEqual(
      STRATEGY_LIBRARY.map((s) => s.id).sort(),
    );
    for (const client of STRATEGY_LIBRARY) {
      const canonical = CLIENT_TO_CANONICAL[client.id];
      const details = detailsOf(canonical);
      const form = (details.clientForms as any[]).find((f) => f.source === client.id);
      expect(form, `${client.id} -> ${canonical}`).toBeDefined();
      expect(form.name).toBe(client.name);
      expect(form.category).toBe(client.category);
      expect(form.subtitle).toBe(client.subtitle);
      expect(form.description).toBe(client.description);
      expect(form.theses).toEqual(client.theses);
      expect(form.riskType).toBe(client.riskType);
      expect(form.legsCount).toBe(client.legsCount);
      expect(form.thumbnail).toBe(client.pnlSvgPath);
      expect(Array.isArray(form.strikeRules)).toBe(true);
      expect(form.strikeRules).toHaveLength(client.legsCount);
    }
    // Primary presentation fields ride on details for the control (slice 6).
    for (const id of CANONICAL_OPTIONS_IDS) {
      const details = detailsOf(id);
      if ((details.clientForms as any[]).length > 0) {
        expect(typeof details.subtitle).toBe("string");
        expect(typeof details.thumbnail).toBe("string");
      }
      expect(["Defined", "Undefined", "Covered"]).toContain(details.riskType);
      expect(typeof details.legsCount).toBe("number");
    }
  });

  it("thesis vocabulary: server 4 canonical, client mapping recorded (Q6)", () => {
    for (const def of optionsDefs()) {
      const details = def.definition.details as Details;
      for (const thesis of details.theses) expect(THESES).toContain(thesis);
      expect(details.thesisVocabulary).toEqual({
        canonical: THESES,
        clientMapping: {
          neutral: "range_bound",
          directional: "large_move",
          very_bullish: "bullish (intensity)",
          very_bearish: "bearish (intensity)",
          all: "filter value, not a thesis",
        },
      });
    }
    // box_spread takes the server's all four theses (Q18).
    expect(detailsOf("box_spread").theses).toEqual(THESES);
    // Intensity preserved where the client carried it.
    expect(detailsOf("leaps_call").thesisIntensity).toContain("very_bullish");
    expect(detailsOf("long_put").thesisIntensity).toContain("very_bearish");
  });

  it("gates stay {} for options by recorded decision (Q20)", () => {
    expect(GATES_DECISION).toMatch(/no evaluation gate/i);
    for (const def of optionsDefs()) {
      expect(def.gates).toEqual({});
      expect((def.definition.details as Details).gatesDecision).toBe(GATES_DECISION);
    }
  });

  it("merge parameters are data (Q1/Q2/Q3/Q4)", () => {
    const csp = paramsOf("cash_secured_put");
    expect(csp.get("marginOrCollateral")).toMatchObject({
      type: "enum",
      default: "cash",
      bounds: { values: ["cash", "margin"] },
    });
    const leaps = paramsOf("leaps_call");
    expect(leaps.get("minDte")?.default).toBe(365);
    expect(leaps.get("minDte")?.bounds).toEqual({ min: 0, max: 550 });
    expect(leaps.get("searchMaxDte")?.default).toBe(550);
    const rr = paramsOf("risk_reversal");
    expect(rr.get("strikeWidth")).toMatchObject({
      type: "percent",
      default: 0.07,
      bounds: { min: 0.05, max: 0.07 },
    });
    // One id, 2 specs for the multi-form strategies (Q4).
    for (const id of [
      "risk_reversal",
      "skip_strike_butterfly",
      "broken_wing_butterfly",
      "unbalanced_butterfly",
      "unbalanced_condor",
    ]) {
      expect(detailsOf(id).legs, id).toHaveLength(2);
    }
    // Losing ids are not resolvable names anywhere in details.aliases.
    for (const def of optionsDefs()) {
      const aliases = (def.definition.details as Details).aliases as string[];
      expect(aliases).not.toContain("long_call");
      expect(aliases).not.toContain("short_put");
    }
  });

  it("PMCC strikeFilter is data and evaluates like the server function", () => {
    const specs = parseServerSpecs();
    for (const id of ["poor_mans_covered_call", "poor_mans_covered_put"]) {
      const jsonSpec = detailsOf(id).legs[0];
      expect(jsonSpec.farMinDte).toBe(180);
      expect(jsonSpec.strikeFilter.id).toBeTruthy();
      expect(Array.isArray(jsonSpec.strikeFilter.conditions)).toBe(true);
      const serverFilter = specs.get(id)![0].strikeFilter as (
        ks: number[],
        underlying: number,
      ) => boolean;
      for (const ks of [
        [80, 90],
        [80, 100],
        [80, 110],
        [100, 110],
        [110, 120],
        [90, 80],
        [100, 100],
      ]) {
        expect(
          evaluateStrikeFilter(jsonSpec.strikeFilter, ks, 100),
          `${id} ${ks}`,
        ).toBe(serverFilter(ks, 100));
      }
    }
  });

  it("riskType derivation reproduces the client (Q7)", () => {
    for (const client of STRATEGY_LIBRARY) {
      const canonical = CLIENT_TO_CANONICAL[client.id];
      const derived = deriveRiskType(detailsOf(canonical).legs, canonical);
      if (client.id === "short_put") {
        // The one documented exception: naked form is Undefined,
        // the cash-secured survivor is Defined via marginOrCollateral.
        expect(client.riskType).toBe("Undefined");
        expect(derived).toBe("Defined");
        continue;
      }
      expect(derived, `${client.id} -> ${canonical}`).toBe(client.riskType);
    }
    // The two named ladders.
    expect(detailsOf("call_ladder").riskType).toBe("Undefined");
    expect(detailsOf("put_ladder").riskType).toBe("Undefined");
    expect(detailsOf("bear_call_ladder").riskType).toBe("Defined");
    expect(detailsOf("bull_put_ladder").riskType).toBe("Defined");
    expect(detailsOf("cash_secured_put").riskType).toBe("Defined");
  });

  it("OODA researchNames preserved", () => {
    for (const entry of OPTIONS_STRATEGY_VOCABULARY) {
      expect(detailsOf(entry.id).researchNames).toEqual(entry.researchNames);
    }
  });

  it("collections dissolve into members, identical copies (Q11)", () => {
    const byCollection = new Map<string, string[]>();
    for (const def of optionsDefs()) {
      const details = def.definition.details as Details;
      for (const collection of (details.collections ?? []) as any[]) {
        const copies = byCollection.get(collection.id) ?? [];
        copies.push(JSON.stringify(collection));
        byCollection.set(collection.id, copies);
        expect(collection.pairedStrategies).toContain(def.id);
      }
    }
    for (const [id, copies] of byCollection) {
      expect(new Set(copies).size, id).toBe(1);
    }
    const definedRisk = detailsOf("call_debit_spread").collections.find(
      (c: any) => c.id === "defined_risk_spread",
    );
    expect(definedRisk.signature.guardrails.ivRankMin).toBe(30);
    // Every setup family member (canonicalized) carries the record.
    const canonicalize = (id: string) =>
      id === "long_call" ? "leaps_call" : id === "bull_call_spread" ? "call_debit_spread" : id;
    for (const setup of listSetups()) {
      for (const member of new Set(setup.pairedStrategies.map(canonicalize))) {
        const collections = detailsOf(member).collections ?? [];
        expect(
          collections.some((c: any) => c.id === setup.id),
          `${setup.id} on ${member}`,
        ).toBe(true);
      }
    }
  });

  it("nameNotes carried, pure alias notes excluded (Q15)", () => {
    const notesFor = (id: string) =>
      (detailsOf(id).nameNotes ?? []) as Array<{ name: string; note: string }>;
    // The 4 contradictory names land on their real strategies.
    expect(notesFor("put_debit_spread").some((n) => n.name === "Bull Put Debit Spread")).toBe(true);
    expect(notesFor("call_credit_spread").some((n) => n.name === "Bull Call Credit Spread")).toBe(true);
    expect(notesFor("call_debit_spread").some((n) => n.name === "Bear Call Debit Spread")).toBe(true);
    expect(notesFor("put_credit_spread").some((n) => n.name === "Bear Put Credit Spread")).toBe(true);
    // The short_put margin note lands on the survivor.
    expect(notesFor("cash_secured_put").some((n) => n.name === "Short Put")).toBe(true);
    // Generic expansions land on each entry they expand to.
    for (const id of ["call_debit_spread", "put_debit_spread", "call_credit_spread", "put_credit_spread"]) {
      expect(notesFor(id).some((n) => n.name === "Vertical Spread"), id).toBe(true);
    }
    // No pure "Alias of X" notes survive.
    for (const def of optionsDefs()) {
      for (const note of notesFor(def.id)) {
        expect(note.note).not.toMatch(/^Alias of /);
      }
    }
  });

  it("strikeRules are spot-relative data with provenance (Q13)", () => {
    const rr = detailsOf("risk_reversal");
    const sources = (rr.clientForms as any[]).map((f) => f.source);
    expect(sources).toEqual(
      expect.arrayContaining([
        "risk_reversal_bull",
        "risk_reversal_bear",
        "long_combo",
        "short_combo",
      ]),
    );
    for (const def of optionsDefs()) {
      const details = def.definition.details as Details;
      for (const form of (details.clientForms ?? []) as any[]) {
        for (const rule of form.strikeRules) {
          expect(["CALL", "PUT", "STOCK"]).toContain(rule.type);
          expect(["BUY", "SELL"]).toContain(rule.side);
          expect(typeof rule.qty).toBe("number");
          expect(["spot", "spotMultiple", "centerOffset"]).toContain(rule.strike.kind);
          expect(["single", "near", "far"]).toContain(rule.expiry);
        }
      }
    }
  });
});

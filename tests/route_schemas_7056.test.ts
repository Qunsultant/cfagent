/**
 * Issue #7056 (G2) — route schemas generated from zod.
 *
 * The pilot + report OpenAPI component schemas are generated from the
 * single zod registry in src/api/routeSchemas.ts, not hand-written in
 * src/supra/suprasec/doors/openapiSpec.ts. This pin freezes the served shapes:
 * the registry output must equal the pre-G2 served components
 * (tests/fixtures/route_schemas_7056.expected.json, dumped from the
 * served spec before the cutover) for the remaining component names (stock-screener components moved to SupraRes doors, #7835), so the
 * cutover changes the generator, never the served contract.
 *
 * Accepted conversion diffs (zod v4 `z.toJSONSchema` via the shared
 * `zodSchemaToJsonSchema` converter, plus the local normalizations in
 * routeComponentSchemas) are normalized by the builder itself, so
 * this test asserts equality modulo ONE documented equivalence:
 * in JSON Schema an absent `additionalProperties` allows additional
 * properties — exactly what the converter's `true` means — so the
 * comparison strips `additionalProperties: true` (deep) from both
 * sides before comparing. Any other diff fails here and must be
 * recorded in the builder with a reason, G1-style.
 *
 * Recorded drift (#7388 slice 7, 2026-12-10 — the iaaa overview
 * response was missing fields the handler serves, so the registry
 * now declares them): `Membership` gains optional `login`
 * (string|null, #6164 server-resolved login); `AdminAuditEventView`
 * gains optional `actorLogin` and `initiatingLogin` (string|null,
 * #6164); `IaaaOverviewResponse` gains optional `adminCounts`
 * (#2173 system-wide + per-tenant admin counts). The fixture
 * (route_schemas_7056.expected.json) carries the new shapes.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import expected from "./fixtures/route_schemas_7056.expected.json";
import {
  ROUTE_SCHEMAS,
  ROUTE_SCHEMA_NAMES,
  routeComponentSchemas,
} from "../src/api/routeSchemas";
import { screenerUniverseSpellings } from "../src/supra/supraflo/seeds/vocabulary";
import { StockScreenRequestSchema } from "../src/supra/suprares/doors/screenerSchemas";
import { zodSchemaToJsonSchema } from "../src/api/commercialSchemas";

const EXPECTED_NAMES = Object.keys(expected).sort();

/**
 * Strip `additionalProperties: true` (deep) — in JSON Schema an
 * absent `additionalProperties` allows additional properties, which
 * is exactly what the converter's `true` means, so the two spellings
 * are the same contract.
 */
function stripOpenAdditionalProperties(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripOpenAdditionalProperties);
  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      if (key === "additionalProperties" && child === true) continue;
      out[key] = stripOpenAdditionalProperties(child);
    }
    return out;
  }
  return value;
}

describe("route schemas generated from zod (#7056)", () => {
  it("the registry holds exactly the pilot+report component names (#7835: screener moved out)", () => {
    expect([...ROUTE_SCHEMA_NAMES].sort()).toEqual(EXPECTED_NAMES);
    expect(Object.keys(ROUTE_SCHEMAS).sort()).toEqual(EXPECTED_NAMES);
  });

  it("every generated component equals the frozen served shape", () => {
    const generated = routeComponentSchemas();
    // StockRow/StockStandout and their nested FactorGrades/
    // ScreenedIndicators/StockTechnicals are hoisted $defs of the
    // replay envelopes; their definitions live in SupraRes doors
    // (#7835/#7838 typed rows). 15 registry + 5 hoisted = 20.
    expect(Object.keys(generated).sort()).toEqual(
      [
        ...EXPECTED_NAMES,
        "FactorGrades",
        "ScreenedIndicators",
        "StockRow",
        "StockStandout",
        "StockTechnicals",
      ].sort(),
    );
    for (const name of EXPECTED_NAMES) {
      expect(
        stripOpenAdditionalProperties(generated[name]),
        `component ${name} drifted from the frozen shape`,
      ).toEqual(
        stripOpenAdditionalProperties((expected as Record<string, unknown>)[name]),
      );
    }
  });

  it("every $ref in the generated components resolves inside the map", () => {
    const generated = routeComponentSchemas();
    const names = new Set(Object.keys(generated));
    const seen = new Set<string>();
    const walk = (value: unknown): void => {
      if (Array.isArray(value)) {
        for (const item of value) walk(item);
        return;
      }
      if (value !== null && typeof value === "object") {
        for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
          if (key === "$ref" && typeof child === "string") {
            const target = child.replace("#/components/schemas/", "");
            expect(names.has(target), `unresolved $ref ${child}`).toBe(true);
            seen.add(target);
          }
          walk(child);
        }
      }
    };
    walk(generated);
    // The shared sub-schemas must be referenced from another
    // component (the rest are referenced from operations, not from
    // components, so they are not expected here).
    const SHARED = [
      "RoleBinding",
      "Membership",
      "AdminAuditEventView",
      "StockRow",
      "StockStandout",
      "FactorGrades",
      "ScreenedIndicators",
      "StockTechnicals",
      "ReportListItem",
      "ReplayArtifacts",
      "ReplayProvenance",
      "StockReplayEnvelope",
      "ResearchReplayEnvelope",
    ];
    for (const name of SHARED) {
      expect(seen.has(name), `component ${name} is never referenced`).toBe(true);
    }
  });


  it("the bridge generator is archived out of src/ (#7706)", () => {
    expect(() => readFileSync("src/supra/suprasec/doors/openapiSpec.ts", "utf8")).toThrow();
  });

  it("StockScreenRequest rejects TECH as a universe (#6683): it is a sector, not a universe (#5515)", () => {
    const schema = StockScreenRequestSchema;
    // TECH is refused by the schema — the API can never accept it again.
    expect(schema.safeParse({ universe: "TECH" }).success).toBe(false);
    // Every vocabulary screener universe is accepted.
    for (const value of screenerUniverseSpellings()) {
      expect(schema.safeParse({ universe: value }).success, `universe ${value}`).toBe(true);
    }
    // The generated component's enum IS the vocabulary's screener
    // spellings — the schema is derived from the registry, so the API
    // can never drift from the picker again.
    const converted = zodSchemaToJsonSchema(schema) as {
      $defs: Record<string, { properties: { universe: { enum: string[] } } }>;
    };
    const generated = converted.$defs["StockScreenRequest"];
    expect(generated.properties.universe.enum).toEqual(screenerUniverseSpellings());
    expect(generated.properties.universe.enum).not.toContain("TECH");
  });
});

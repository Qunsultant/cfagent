/**
 * Issue #7056 (G2) — route schemas generated from zod.
 *
 * The pilot + stock OpenAPI component schemas are generated from the
 * single zod registry in src/api/routeSchemas.ts, not hand-written in
 * src/supra/suprasec/doors/openapiSpec.ts. This pin freezes the served shapes:
 * the registry output must equal the pre-G2 served components
 * (tests/fixtures/route_schemas_7056.expected.json, dumped from the
 * served spec before the cutover) for all 29 component names, so the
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
import { screenerUniverseSpellings } from "../src/config/vocabulary";
import { buildOpenApiSpec } from "@supra/sec/doors/openapiSpec";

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
  it("the registry holds exactly the 29 pilot+stock component names", () => {
    expect([...ROUTE_SCHEMA_NAMES].sort()).toEqual(EXPECTED_NAMES);
    expect(Object.keys(ROUTE_SCHEMAS).sort()).toEqual(EXPECTED_NAMES);
  });

  it("every generated component equals the frozen served shape", () => {
    const generated = routeComponentSchemas();
    expect(Object.keys(generated).sort()).toEqual(EXPECTED_NAMES);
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
      "StockScreenRequest",
      "StockRow",
      "StockStandout",
      "StockScreenUniverseResult",
      "ReportListItem",
      "ReplayArtifacts",
      "ReplayProvenance",
      "StockReplayEnvelope",
      "ResearchReplayEnvelope",
      "ScreenerPreset",
    ];
    for (const name of SHARED) {
      expect(seen.has(name), `component ${name} is never referenced`).toBe(true);
    }
  });

  it("the served spec components for the 29 names ARE the registry output", () => {
    const spec = buildOpenApiSpec() as unknown as {
      components: { schemas: Record<string, unknown> };
    };
    const generated = routeComponentSchemas();
    for (const name of EXPECTED_NAMES) {
      expect(spec.components.schemas[name], `served component ${name} is not the registry output`).toEqual(
        generated[name],
      );
    }
  });

  it("no hand-written pilot/stock component literal remains in openapiSpec.ts", () => {
    const source = readFileSync("src/supra/suprasec/doors/openapiSpec.ts", "utf8");
    expect(source).not.toContain("export function stockSchemas");
    for (const name of EXPECTED_NAMES) {
      // The hand-written literals were 8-space-indented object keys
      // inside the components.schemas block (e.g. `        MeResponse: {`).
      expect(
        source.includes(`        ${name}: {`),
        `hand-written component literal ${name} still in openapiSpec.ts`,
      ).toBe(false);
    }
  });

  it("StockScreenRequest rejects TECH as a universe (#6683): it is a sector, not a universe (#5515)", () => {
    const schema = ROUTE_SCHEMAS["StockScreenRequest"];
    // TECH is refused by the schema — the API can never accept it again.
    expect(schema.safeParse({ universe: "TECH" }).success).toBe(false);
    // Every vocabulary screener universe is accepted.
    for (const value of screenerUniverseSpellings()) {
      expect(schema.safeParse({ universe: value }).success, `universe ${value}`).toBe(true);
    }
    // The generated component's enum IS the vocabulary's screener
    // spellings — the schema is derived from the registry, so the API
    // can never drift from the picker again.
    const generated = routeComponentSchemas()["StockScreenRequest"] as {
      properties: { universe: { enum: string[] } };
    };
    expect(generated.properties.universe.enum).toEqual(screenerUniverseSpellings());
    expect(generated.properties.universe.enum).not.toContain("TECH");
  });
});

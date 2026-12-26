import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import * as path from "node:path";
import { GENERATE_FORMATS, GENERATE_REPORT_KINDS } from "@supra/doc";
import {
  GENERATE_REPORT_KIND_TO_SUPRADOC_TYPE,
  SUPRADOC_FORMATS,
  SUPRADOC_REPORT_TYPES,
  assertSupraDocFormat,
  assertSupraDocType,
  createSupraDocRegistries,
  resolveGenerateJobType,
  SUPRADOC_UNKNOWN_FORMAT,
  SUPRADOC_UNKNOWN_TYPE,
} from "../src/supra/supradoc/core/registry";
import { createDefaultSupraDocRegistries } from "../src/supra/supradoc/core/contentRenderers";

const read = (relativePath: string) =>
  readFileSync(path.resolve(__dirname, "..", relativePath), "utf8");

// SupraDoc vocabulary pin (#7152, owner rule 2026-12-03): the type
// and format lists are stated once, in the registries, and in sync
// everywhere — supradoc.md §2, the engine registries, GENERATE_FORMATS,
// and ReportAssetKind state the same sets. A drift in any one place
// fails this pin. A renderer added without registration fails too.

const supradocDoc = read("docs/supra/supradoc.md");
const unifiedPipeline = read("src/supra/supradoc/core/reportPipeline.ts");

function section(doc: string, startMarker: string, endMarker: string): string {
  const start = doc.indexOf(startMarker);
  expect(start, `missing section marker: ${startMarker}`).toBeGreaterThan(-1);
  const end = doc.indexOf(endMarker, start + startMarker.length);
  expect(end, `missing section marker: ${endMarker}`).toBeGreaterThan(-1);
  return doc.slice(start, end);
}

describe("the canonical vocabularies", () => {
  it("states the 6 report types once, in registry order", () => {
    expect([...SUPRADOC_REPORT_TYPES]).toEqual([
      "screener",
      "options",
      "research",
      "opportunity-hunt",
      "goal-screen",
      "discovery",
    ]);
  });

  it("states the 7 report formats once, in registry order", () => {
    expect([...SUPRADOC_FORMATS]).toEqual([
      "pdf",
      "xlsx",
      "csv",
      "json",
      "markdown",
      "ux",
      "chat",
    ]);
  });

  it("matches supradoc.md §2's type list", () => {
    const typeSection = section(
      supradocDoc,
      "1. **Report type**",
      "2. **Format**",
    );
    const backticked = [...typeSection.matchAll(/`([^`]+)`/g)].map((m) => m[1]);
    const types = backticked.filter((t) => /^[a-z]+(-[a-z]+)?$/.test(t));
    expect([...new Set(types)].sort()).toEqual([...SUPRADOC_REPORT_TYPES].sort());
  });

  it("matches supradoc.md §2's format list", () => {
    const formatSection = section(
      supradocDoc,
      "2. **Format**",
      "3. **Configuration**",
    );
    const found = [
      ...formatSection.matchAll(/\b(pdf|xlsx|csv|json|markdown|ux|chat)\b/gi),
    ].map((m) => m[1].toLowerCase());
    expect([...new Set(found)].sort()).toEqual([...SUPRADOC_FORMATS].sort());
  });

  it("is GENERATE_FORMATS plus ux and chat (no second format vocabulary)", () => {
    expect(new Set(SUPRADOC_FORMATS)).toEqual(
      new Set([...GENERATE_FORMATS, "ux", "chat"]),
    );
  });

  it("is ReportAssetKind plus goal-screen and discovery (no second type vocabulary)", () => {
    const match = unifiedPipeline.match(
      /export type ReportAssetKind = ((?:"[^"]+"(?: \| )?)+);/,
    );
    expect(match, "ReportAssetKind declaration not found").not.toBeNull();
    const kinds = [...match![1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
    expect(new Set(SUPRADOC_REPORT_TYPES)).toEqual(
      new Set([...kinds, "goal-screen", "discovery"]),
    );
  });

  it("keeps OPTIONS_ARTIFACT_FORMATS a scope subset, not a second vocabulary", () => {
    const match = unifiedPipeline.match(
      /export const OPTIONS_ARTIFACT_FORMATS[^=]*=\s*\[([^\]]*)\]/,
    );
    expect(match, "OPTIONS_ARTIFACT_FORMATS not found").not.toBeNull();
    const formats = [...match![1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
    expect(formats.length).toBeGreaterThan(0);
    for (const format of formats) {
      expect(
        SUPRADOC_FORMATS,
        `options scope format "${format}" is outside the canonical format list`,
      ).toContain(format);
    }
  });
});

describe("refusal by name", () => {
  it("refuses an unknown report type by name, with its code", () => {
    expect(() => assertSupraDocType("teaser")).toThrowError(
      expect.objectContaining({ code: SUPRADOC_UNKNOWN_TYPE }),
    );
    expect(() => assertSupraDocType("teaser")).toThrowError(/teaser/);
    expect(() => assertSupraDocType("screener-report")).toThrowError(
      /screener-report/,
    );
  });

  it("refuses an unknown format by name, with its code", () => {
    expect(() => assertSupraDocFormat("html")).toThrowError(
      expect.objectContaining({ code: SUPRADOC_UNKNOWN_FORMAT }),
    );
    expect(() => assertSupraDocFormat("html")).toThrowError(/html/);
  });

  it("accepts every canonical type and format", () => {
    for (const type of SUPRADOC_REPORT_TYPES) {
      expect(assertSupraDocType(type)).toBe(type);
    }
    for (const format of SUPRADOC_FORMATS) {
      expect(assertSupraDocFormat(format)).toBe(format);
    }
  });
});

describe("the generate-job kind mapping (#7174)", () => {
  it("maps every generate report kind to a registered SupraDoc type, and nothing else", () => {
    expect(Object.keys(GENERATE_REPORT_KIND_TO_SUPRADOC_TYPE).sort()).toEqual(
      [...GENERATE_REPORT_KINDS].sort(),
    );
    for (const type of Object.values(GENERATE_REPORT_KIND_TO_SUPRADOC_TYPE)) {
      expect(SUPRADOC_REPORT_TYPES).toContain(type);
    }
  });

  it("resolves both kinds to screener, and refuses an unmapped kind or a mixed-type set by name", () => {
    expect(resolveGenerateJobType(["analysis"])).toBe("screener");
    expect(resolveGenerateJobType(["screener-report"])).toBe("screener");
    expect(resolveGenerateJobType(["analysis", "screener-report"])).toBe(
      "screener",
    );
    expect(() => resolveGenerateJobType(["teaser"])).toThrowError(
      expect.objectContaining({ code: SUPRADOC_UNKNOWN_TYPE }),
    );
    expect(() => resolveGenerateJobType(["teaser"])).toThrowError(/teaser/);
    expect(() => resolveGenerateJobType([])).toThrowError(/type/);
  });
});

describe("registration completeness", () => {
  it("registers a content renderer for every canonical type", () => {
    const registries = createDefaultSupraDocRegistries();
    for (const type of SUPRADOC_REPORT_TYPES) {
      expect(
        () => registries.contentRendererFor(type),
        `no content renderer registered for type "${type}"`,
      ).not.toThrow();
    }
  });

  it("registers a format renderer for every canonical format", () => {
    const registries = createDefaultSupraDocRegistries();
    for (const format of SUPRADOC_FORMATS) {
      expect(
        () => registries.formatRendererFor(format),
        `no format renderer registered for format "${format}"`,
      ).not.toThrow();
    }
  });

  it("refuses a registered-list type with no renderer by name", () => {
    const registries = createSupraDocRegistries();
    expect(() => registries.contentRendererFor("screener")).toThrowError(
      /screener/,
    );
    expect(() => registries.formatRendererFor("pdf")).toThrowError(/pdf/);
  });

  // #1023 one PDF path: generators are invoked ONLY through the
  // pipeline's generateReportPdf dispatch, so this pin asserts each
  // generator name in the dispatch — not in contentRenderers.ts,
  // which names report types, not generators. A generator added
  // without a dispatch branch fails this pin.
  it("names every existing PDF generator in the one dispatch — a generator added without a dispatch branch fails this pin", () => {
    const generatorFiles = [
      "src/supra/supradoc/core/renderers/screenerReportPdf.ts",
      "src/supra/supradoc/core/renderers/researchReportPdf.ts",
      "src/supra/supradoc/core/renderers/optionsReportPdf.ts",
      "src/supra/supradoc/core/renderers/opportunityHuntReportPdf.ts",
      "src/supra/supradoc/core/renderers/discoveryReportPdf.ts",
      "src/supra/supradoc/core/renderers/goalScreenReports.ts",
    ];
    const generators = new Set<string>();
    for (const file of generatorFiles) {
      const src = read(file);
      for (const m of src.matchAll(
        /export (?:async )?function (generate\w+Pdf)\(/g,
      )) {
        generators.add(m[1]);
      }
    }
    expect(generators.size).toBeGreaterThan(0);
    for (const name of generators) {
      expect(
        unifiedPipeline,
        `PDF generator ${name} exists but has no branch in the one PDF dispatch (generateReportPdf, unifiedReportPipeline.ts)`,
      ).toContain(name);
    }
  });
});

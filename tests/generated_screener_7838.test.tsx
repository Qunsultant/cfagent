/** @vitest-environment jsdom */
/**
 * Issue #7838 Slice 2 — first Zod-schema-generated Fluent UI.
 *
 * Pins: sections derive from the published operation schema (planted
 * schema change regenerates with no UX code change), generated code
 * names no business field, renderer/theme imports stay behind the
 * seam, consumer composition carries the surface with no machinery,
 * and the generated form/table actually render (jsdom smoke).
 */
import { afterEach, describe, expect, it } from "vitest";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

import {
  bindCatalogueEnum,
  deriveColumns,
  EQUITY_REPORT_PRESENTATION,
  EQUITY_SCREENER_SECTIONS,
  formatCell,
  GeneratedFormSection,
  GeneratedTableSection,
  navConfigData,
  operationSchemas,
  rowSchemaOf,
  SupraExpThemeProvider,
} from "@supra/exp";
import { PERSONA_COMPOSITIONS } from "../src/client/navConfig";

const HERE = join(__dirname, "..");

const FIXTURE_DOC = {
  openapi: "3.1.0",
  paths: {
    "/api/market-data/screen": {
      post: {
        requestBody: {
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/StockScreenRequest" },
            },
          },
        },
        responses: {
          "200": {
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    opportunities: {
                      type: "array",
                      items: { $ref: "#/components/schemas/StockStandout" },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  },
  components: {
    schemas: {
      StockScreenRequest: {
        type: "object",
        properties: {
          universe: { type: "string", enum: ["NASDAQ100", "SP500"], description: "Universe" },
          minScore: { type: "number", title: "Minimum score" },
        },
      },
      // The current door truth: rows are untyped loose objects.
      StockStandout: { type: "object", additionalProperties: true },
    },
  },
};

describe("#7838 Slice 2 schema derivation", () => {
  it("extracts request/response schemas and resolves refs", () => {
    const { request, response } = operationSchemas(
      FIXTURE_DOC,
      "/api/market-data/screen",
      "post",
    );
    expect(Object.keys(request?.properties as object)).toEqual(["universe", "minScore"]);
    expect(rowSchemaOf(response, "opportunities")).toEqual({
      type: "object",
      additionalProperties: true,
    });
    expect(operationSchemas(FIXTURE_DOC, "/nope", "post")).toEqual({
      request: null,
      response: null,
    });
  });

  it("binds the universe enum to catalogue options only", () => {
    const { request } = operationSchemas(FIXTURE_DOC, "/api/market-data/screen", "post");
    const bound = bindCatalogueEnum(request!, "universe", [
      { value: "NASDAQ100", label: "NASDAQ-100" },
    ]);
    const universe = (bound.properties as any).universe;
    expect(universe.oneOf).toEqual([{ const: "NASDAQ100", title: "NASDAQ-100" }]);
  });

  it("binding strips the operation enum so catalogue labels render (no blank/raw picker)", () => {
    const schema = {
      type: "object",
      properties: {
        universe: { type: "string", enum: ["NASDAQ100", "SP500"] },
        providerId: { type: "string", enum: ["yahoo", "alpaca"] },
      },
    };
    const bound = bindCatalogueEnum(
      bindCatalogueEnum(schema as never, "universe", [
        { value: "NASDAQ100", label: "Nasdaq-100" },
        { value: "SP500", label: "" },
      ]),
      "providerId",
      [{ value: "yahoo", label: "Yahoo Finance" }],
    ) as any;
    // RJSF optionsList prefers enum over oneOf: enum must be gone.
    expect(bound.properties.universe.enum).toBeUndefined();
    expect(bound.properties.providerId.enum).toBeUndefined();
    expect(bound.properties.universe.oneOf).toEqual([
      { const: "NASDAQ100", title: "Nasdaq-100" },
      { const: "SP500", title: "SP500" },
    ]);
    expect(bound.properties.providerId.oneOf).toEqual([
      { const: "yahoo", title: "Yahoo Finance" },
    ]);
  });

  it("untyped rows: columns derive from returned keys in report order", () => {
    const rows = [
      {
        symbol: "NVDA",
        lastPrice: 131.5,
        indicators: { screenScore: 91, sentiment: null },
        factorGrades: { quantRating: "Strong Buy" },
        mysteryField: "x",
      },
    ];
    const columns = deriveColumns(
      { type: "object", additionalProperties: true },
      rows,
      EQUITY_REPORT_PRESENTATION,
    );
    expect(columns.map((c) => c.title)).toEqual([
      "Symbol",
      "Price",
      "Score",
      "Quant rating",
      "Sentiment",
      "Mystery Field",
    ]);
    // No column invented for data the door did not send.
    expect(columns.map((c) => c.key)).not.toContain("rsi14");
  });

  it("planted schema change regenerates columns with no UX code change", () => {
    const typed = {
      type: "object",
      properties: {
        symbol: { type: "string", title: "Symbol" },
        brandNewMetric: { type: "number", title: "Brand new metric" },
      },
    };
    expect(deriveColumns(typed, [], EQUITY_REPORT_PRESENTATION)).toEqual([
      { key: "symbol", title: "Symbol" },
      { key: "brandNewMetric", title: "Brand new metric" },
    ]);
  });

  it("null is not reported, never zero", () => {
    expect(formatCell(null)).toBe("—");
    expect(formatCell(undefined)).toBe("—");
    expect(formatCell(0)).toBe("0");
    expect(formatCell(91.234)).toBe("91.23");
  });
});

describe("#7838 Slice 2 gates", () => {
  it("generated code names no business field", () => {
    const dir = join(HERE, "src/supra/supraexp/generated");
    const banned = [
      "symbol", "lastPrice", "changePercent", "screenScore", "quantRating",
      "momentumScore", "rsi14", "gapPercent", "valueZone", "universe",
    ];
    for (const name of readdirSync(dir)) {
      const source = readFileSync(join(dir, name), "utf8");
      for (const field of banned) {
        expect(source, `${name} must not name ${field}`).not.toContain(`"${field}"`);
        expect(source, `${name} must not name ${field}`).not.toContain(`.${field}`);
      }
    }
  });

  it("only the seam imports @fluentui / @rjsf", () => {
    const fluent: string[] = [];
    const rjsf: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) walk(path);
        else if (/\.(ts|tsx)$/.test(entry.name)) {
          const source = readFileSync(path, "utf8");
          if (source.includes("@fluentui/")) fluent.push(path.slice(HERE.length + 1));
          if (source.includes("@rjsf/")) rjsf.push(path.slice(HERE.length + 1));
        }
      }
    };
    walk(join(HERE, "src"));
    expect(fluent).toEqual(["src/supra/supraexp/seam/fluent.tsx"]);
    expect(rjsf).toEqual(["src/supra/supraexp/seam/generatedForm.tsx"]);
  });

  it("consumer composition carries the screener, no machinery", () => {
    const compositions = PERSONA_COMPOSITIONS;
    expect(compositions.consumer).toContain("stock-screener-v2");
    expect(compositions.consumer).not.toContain("stock-screener-v2:" + "stock-screener-v2");
    for (const machinery of ["schedules", "workflows", "workflow-runs", "agents"]) {
      expect(compositions.consumer).not.toContain(machinery);
    }
    expect(EQUITY_SCREENER_SECTIONS.every((s) => s.audience === "consumer")).toBe(true);
    expect(
      EQUITY_SCREENER_SECTIONS.filter((s) => s.kind === "generated").map((s) => s.id),
    ).toEqual([
      "equityhub.run-form",
      "equityhub.opportunities-table",
      "equityhub.all-symbols-table",
    ]);
  });
});

describe("#7838 Slice 2 renderer smoke (jsdom)", () => {
  let root: Root | null = null;
  let container: HTMLDivElement | null = null;
  afterEach(() => {
    if (root) act(() => root!.unmount());
    container?.remove();
    root = null;
    container = null;
  });

  it("renders the generated form and table from fixture schema", async () => {
    const { request, response } = operationSchemas(
      FIXTURE_DOC,
      "/api/market-data/screen",
      "post",
    );
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => {
      root!.render(
        <SupraExpThemeProvider>
          <GeneratedFormSection
            sectionId="equityhub.run-form"
            schema={request!}
            formData={{ universe: "NASDAQ100" }}
            submitLabel="Run screener"
            onSubmit={() => {}}
          />
          <GeneratedTableSection
            sectionId="equityhub.opportunities-table"
            ariaLabel="Opportunities"
            rowSchema={rowSchemaOf(response, "opportunities")}
            rows={[
              {
                symbol: "NVDA",
                lastPrice: 131.5,
                indicators: { screenScore: 91, sentiment: null },
              },
            ]}
            presentation={EQUITY_REPORT_PRESENTATION}
            emptyText="No opportunities"
          />
        </SupraExpThemeProvider>,
      );
    });
    const text = container.textContent ?? "";
    expect(text).toContain("Minimum score");
    expect(text).toContain("Run screener");
    expect(text).toContain("Symbol");
    expect(text).toContain("NVDA");
    expect(text).toContain("131.5");
    expect(text).toContain("91");
    expect(text).toContain("—"); // null sentiment = not reported
    expect(
      container.querySelector('[data-section-id="equityhub.run-form"]'),
    ).not.toBeNull();
  });
});

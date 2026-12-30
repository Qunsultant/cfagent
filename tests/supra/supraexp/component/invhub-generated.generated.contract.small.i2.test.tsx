/** @vitest-environment jsdom */
/**
 * InvHub generation pins (#7838): 21 areas each with
 * generated/custom folders + barrels, generated/custom split (custom
 * is chart/digest/KPI placeholders only), form/table/run derivation
 * from the published operation schema with SupraReg picker labels,
 * Fluent rendering of the equity StockHub sections and a non-equity
 * area, and the v2 page wired to the generated equity surface with
 * the original StockHub untouched.
 */
import { describe, expect, it } from "vitest";
import React from "react";
import { renderToString } from "react-dom/server";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  deriveGeneratedSection,
  EQUITY_GENERATED_SECTIONS,
  EquityGeneratedSurface,
  INVHUB_AREAS,
  INVHUB_SURFACE_REGISTRY,
  InvHubAreaSurfaceView,
  StockScreenerV2FluentSurface,
  SupraExpThemeProvider,
} from "@supra/exp";

const AREAS = [
  "equity",
  "options",
  "forex",
  "futures",
  "commodities",
  "bonds",
  "crypto",
  "etf",
  "opphunt",
  "goal-screen",
  "market-screen",
  "ooda",
  "discovery",
  "planning",
  "risk",
  "capital",
  "simulation",
  "evaluation",
  "trading",
  "feed",
  "sandbox",
];

/** Published-operation fixture: endpoint schema as OpenAPI publishes it. */
const FIXTURE_DOC = {
  openapi: "3.1.0",
  paths: {
    "/api/v2/screener/screens": {
      post: {
        requestBody: {
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  universe: { type: "string", title: "Universe" },
                  providerId: { type: "string", title: "Provider" },
                  dataMode: {
                    type: "string",
                    title: "Data mode",
                    enum: ["broker-yahoo", "yahoo-only"],
                  },
                  pushToSlack: { type: "boolean", title: "Push to Slack" },
                  generatePdf: { type: "boolean", title: "Generate PDF" },
                  internalOnlyField: { type: "string" },
                },
                additionalProperties: false,
                required: ["universe"],
              },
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
                    stocks: {
                      type: "array",
                      items: {
                        type: "object",
                        properties: {
                          symbol: { type: "string", title: "Symbol" },
                          price: { type: "number", title: "Price" },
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
    },
  },
};

describe("InvHub generated registry (#7838)", () => {
  it("registers exactly the 21 areas, each with generated/custom barrels", () => {
    expect([...INVHUB_AREAS]).toEqual(AREAS);
    expect(INVHUB_SURFACE_REGISTRY.map((entry) => entry.area)).toEqual(AREAS);
    for (const area of AREAS) {
      const root = join(process.cwd(), "src/supra/supraexp/invhub", area);
      for (const file of [
        "index.ts",
        "generated/index.ts",
        "custom/index.ts",
      ]) {
        expect(existsSync(join(root, file)), `${area}/${file}`).toBe(true);
      }
    }
  });

  it("generated/custom split: custom is chart/digest/KPI only, ids unique", () => {
    const ids = new Set<string>();
    for (const entry of INVHUB_SURFACE_REGISTRY) {
      expect(entry.generated.length, entry.area).toBeGreaterThan(0);
      expect(entry.custom.length, entry.area).toBeGreaterThan(0);
      for (const section of entry.generated) {
        expect(section.kind).toBe("generated");
        expect(section.area).toBe(entry.area);
        expect(ids.has(section.id), section.id).toBe(false);
        ids.add(section.id);
      }
      for (const section of entry.custom) {
        expect(section.kind).toBe("custom");
        expect(["chart", "digest", "kpi"]).toContain(section.customKind);
        expect(section.area).toBe(entry.area);
        expect(ids.has(section.id), section.id).toBe(false);
        ids.add(section.id);
      }
    }
  });

  it("equity carries the entire StockHub section set as generated", () => {
    expect(EQUITY_GENERATED_SECTIONS.map((section) => section.id)).toEqual([
      "invhub.equity.stocks",
      "invhub.equity.new-screen",
      "invhub.equity.research",
      "invhub.equity.patterns",
      "invhub.equity.opportunity-hunt",
      "invhub.equity.presets",
    ]);
  });

  it("derives form/table/run from the operation schema + SupraReg pickers", () => {
    const descriptor = EQUITY_GENERATED_SECTIONS.find(
      (section) => section.id === "invhub.equity.new-screen",
    )!;
    const derived = deriveGeneratedSection(FIXTURE_DOC, descriptor);
    expect(derived.run).toEqual({
      path: "/api/v2/screener/screens",
      method: "POST",
      submitLabel: "Run screen",
    });
    const properties = derived.formSchema?.properties as Record<string, any>;
    // Presentation subset of the operation schema; nothing invented.
    // #8103: delivery selection presented too — omitting it made
    // AJV refuse the page form data as additional properties.
    expect(Object.keys(properties)).toEqual([
      "universe",
      "providerId",
      "dataMode",
      "pushToSlack",
      "generatePdf",
    ]);
    const universeLabels = properties.universe.oneOf.map((o: any) => o.title);
    const providerLabels = properties.providerId.oneOf.map((o: any) => o.title);
    expect(universeLabels).toContain("Nasdaq-100");
    expect(providerLabels).toContain("Yahoo Finance");
    expect(Object.keys(derived.rowSchema?.properties as object)).toEqual([
      "symbol",
      "price",
    ]);
    // Unpublished operation derives nulls, never invented fields.
    const unpublished = deriveGeneratedSection(
      FIXTURE_DOC,
      EQUITY_GENERATED_SECTIONS.find(
        (section) => section.id === "invhub.equity.patterns",
      )!,
    );
    expect(unpublished.formSchema).toBeNull();
    expect(unpublished.run).toBeNull();
  });
});

describe("InvHub generated Fluent rendering (#7838)", () => {
  it("renders equity StockHub sections with SupraReg labels", () => {
    const html = renderToString(
      <SupraExpThemeProvider>
        <EquityGeneratedSurface
          openApiDocument={FIXTURE_DOC}
          formData={{
            universe: "NASDAQ100",
            providerId: "yahoo",
            dataMode: "yahoo-only",
          }}
        />
      </SupraExpThemeProvider>,
    );
    expect(html).toContain("fui-");
    expect(html).toContain('data-invhub-surface="equity"');
    expect(html).toContain('data-section-kind="generated"');
    for (const label of [
      "Stocks",
      "Run a New Screen",
      "Market Research",
      "Patterns",
      "Opportunity Hunt",
      "Presets",
    ]) {
      expect(html, label).toContain(label);
    }
    expect(html).toContain("Run a New Screen");
    expect(html).toContain("Presets");
    // No duplicate sections: run-screen alias must not render a
    // second "Run a New Screen" tab (tab + active h2 = 2 mentions).
    expect(html.split("Run a New Screen").length - 1).toBe(2);
    const titles = EQUITY_GENERATED_SECTIONS.map((section) => section.title);
    expect(new Set(titles).size).toBe(titles.length);
  });

  it("renders stocks table rows + typed digest/KPI placeholders", () => {
    const html = renderToString(
      <SupraExpThemeProvider>
        <EquityGeneratedSurface
          activeSection="stocks"
          rowsBySection={{ stocks: [{ symbol: "NVDA", price: 129 }] }}
        />
      </SupraExpThemeProvider>,
    );
    expect(html).toContain("NVDA");
    expect(html).toContain('data-custom-kind="digest"');
    expect(html).toContain('data-custom-kind="kpi"');
    expect(html).toContain('data-section-kind="custom"');
  });

  it("renders a non-equity area from the registry, honestly unpublished", () => {
    const html = renderToString(
      <SupraExpThemeProvider>
        <InvHubAreaSurfaceView area="options" />
      </SupraExpThemeProvider>,
    );
    expect(html).toContain("fui-");
    expect(html).toContain('data-invhub-surface="options"');
    expect(html).toContain("Options");
    expect(html).toContain("not");
    expect(html).toContain('data-custom-kind="chart"');
    expect(html).toContain('data-custom-kind="digest"');
    expect(html).toContain('data-custom-kind="kpi"');
  });

  it("v2 page mounts the generated equity surface; original untouched", () => {
    const html = renderToString(<StockScreenerV2FluentSurface />);
    expect(html).toContain('data-page-root="stock-screener-v2"');
    expect(html).toContain('data-invhub-surface="equity"');
    expect(html).toContain("Run a New Screen");
    expect(html).toContain("Presets");
    const page = readFileSync(
      "src/supra/supraexp/hubs/equityhub/fluent/StockScreenerFluentPage.tsx",
      "utf8",
    );
    expect(page).toContain("<EquityGeneratedSurface");
    expect(page).toContain("/api/v2/openapi.json");
    const tradeHub = readFileSync("src/client/TradeHub.tsx", "utf8");
    expect(tradeHub).toContain("<StockScreenerV2FluentSurface />");
    expect(tradeHub).toContain("<EquityHub");
  });
});

describe("presets/opportunity loading and tab URLs (#9096)", () => {
  it("operation-null section never renders the run-form fallback", () => {
    const html = renderToString(
      React.createElement(
        SupraExpThemeProvider,
        { theme: "light" },
        React.createElement(EquityGeneratedSurface, {
          openApiDocument: null,
          activeSection: "opportunity-hunt",
          unpublishedFallback: React.createElement(
            "div",
            null,
            "Loading generated run form",
          ),
        }),
      ),
    );
    expect(html).not.toContain("Loading generated run form");
    expect(html).toContain("no published operation");
  });
  it("every rendered equity section has a unique section URL in nav registry", () => {
    const nav = JSON.parse(
      readFileSync(
        join(process.cwd(), "src/supra/supraexp/config/nav-config.json"),
        "utf8",
      ),
    );
    const entry = nav.deepLinkSurfaces.find(
      (x: any) => x.surface === "stock-screener-v2" && x.param === "section",
    );
    expect(entry).toBeTruthy();
    expect(new Set(entry.values).size).toBe(entry.values.length);
    for (const s of EQUITY_GENERATED_SECTIONS)
      expect(entry.values).toContain(s.id.replace("invhub.equity.", ""));
  });
});

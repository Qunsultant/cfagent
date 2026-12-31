/**
 * @deprecated Archived with its surface (#7838): the mesh screen gateway /
 * stock-screener-v2 pilot is retired; the generated
 * mcp_screener_screen_run gateway and EquityHub are covered by
 * tests/screener_direct_gateway_7838.test.ts. Path-mirrored; not run.
 */
/** @vitest-environment jsdom */
/**
 * Issue #7788 — Stock Screener v2, the Microsoft Fluent pilot page.
 *
 * Pins: the additive route + sub-menu entry (Stock Hub untouched),
 * the Fluent seam as the only @fluentui importer, catalogue-to-gateway
 * universe mapping (catalogue reconciled to gateway universes), defensive row
 * parsing (null = not reported), and a rendered page over mocked
 * v2 gateway showing real rows and honest KPI states.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

import { StockScreenerV2Page } from "../src/client/StockScreenerV2Page";
import {
  opportunitiesFromPayload,
  screenGatewayUniverse,
  screenRunMetaFromPayload,
} from "../src/client/stockScreenerV2Model";
import { getRoute } from "../src/client/routes";
import { navConfigData } from "@supra/exp";

const HERE = join(__dirname, "..");

describe("#7788 route registration", () => {
  it("registers stock-screener-v2 grouped under stock-hub, no navEntry", () => {
    const route = getRoute("stock-screener-v2") as any;
    expect(route).toBeDefined();
    expect(route.navGroup).toBe("stock-hub");
    expect(route.url).toBe("?tab=stock-screener-v2");
    expect(route.navEntry).toBeUndefined();
    expect(route.surfaceFile).toBe("src/client/StockScreenerV2Page.tsx");
  });

  it("adds a stock-hub sub-menu entry and leaves Stock Hub entries intact", () => {
    const subMenus = (navConfigData as any).subMenus["stock-hub"];
    const ids = subMenus.map((x: any) => x.id);
    expect(ids).toContain("stock-screener-v2");
    expect(ids).toContain("screeners");
    expect(ids).toContain("presets");
    const entry = subMenus.find((x: any) => x.id === "stock-screener-v2");
    expect(entry.url).toBe("?tab=stock-screener-v2");
  });
});

describe("#7788 Fluent seam", () => {
  it("only the SupraExp seam imports @fluentui", () => {
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, name.name);
        if (name.isDirectory()) walk(path);
        else if (/\.(ts|tsx)$/.test(name.name)) {
          const src = readFileSync(path, "utf8");
          if (src.includes("@fluentui/")) offenders.push(path.slice(HERE.length + 1));
        }
      }
    };
    walk(join(HERE, "src"));
    expect(offenders).toEqual(["src/supra/supraexp/seam/fluent.tsx"]);
  });

  it("page consumes the seam and platformApiClient, no emoji glyphs", () => {
    const src = readFileSync(join(HERE, "src/client/StockScreenerV2Page.tsx"), "utf8");
    expect(src).toContain('from "@supra/exp"');
    expect(src).toContain("platformApiClient");
    expect(src).toContain('pickerEntries("universe")');
    expect(src).not.toMatch(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u);
  });
});

describe("#7788 universe mapping", () => {
  it("maps catalogue ids to gateway enum; dow30 is not a screener universe", () => {
    expect(screenGatewayUniverse("nasdaq100")).toBe("NASDAQ100");
    expect(screenGatewayUniverse("sp500")).toBe("SP500");
    expect(screenGatewayUniverse("dow30")).toBeNull();
    expect(screenGatewayUniverse("unknown")).toBeNull();
  });
});

describe("#7788 row parsing", () => {
  it("parses screen-gateway and latest-gateway shapes, nulls stay null", () => {
    const rows = opportunitiesFromPayload({
      opportunities: [
        { symbol: "NVDA", signal: "breakout", momentumScore: 91.2, lastPrice: 131.5, changePercent: 2.4 },
        { symbol: "AMD" },
        { companyName: "No symbol" },
      ],
    });
    expect(rows).toHaveLength(2);
    expect(rows[0].symbol).toBe("NVDA");
    expect(rows[1]).toEqual({
      symbol: "AMD",
      companyName: null,
      signal: null,
      momentumScore: null,
      lastPrice: null,
      changePercent: null,
    });
    const wrapped = opportunitiesFromPayload({
      ok: true,
      result: { opportunities: [{ symbol: "MSFT", signal: "trend" }] },
    });
    expect(wrapped[0].symbol).toBe("MSFT");
    expect(opportunitiesFromPayload(null)).toEqual([]);
    expect(screenRunMetaFromPayload({ universe: "NASDAQ100", totalScanned: 100 }).totalScanned).toBe(100);
  });
});

describe("#7788 rendered page over mocked v2 gateway", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    // Fluent MessageBar/DataGrid observe size; jsdom has no ResizeObserver.
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: any) => {
        const url = String(input?.url ?? input);
        const body = url.includes("/api/v2/openapi.json")
          ? {
              openapi: "3.1.0",
              paths: {
                "/api/v2/screener/screen_run": {
                  post: {
                    requestBody: {
                      content: {
                        "application/json": {
                          schema: {
                            type: "object",
                            properties: {
                              universe: { type: "string", enum: ["NASDAQ100", "SP500"] },
                              minScore: { type: "number", title: "Minimum score" },
                            },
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
                                opportunities: {
                                  type: "array",
                                  items: { type: "object", additionalProperties: true },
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
            }
          : url.includes("/api/v2/screener/latest")
          ? {
              ok: true,
              result: {
                universe: "NASDAQ100",
                provider: "yahoo",
                totalScanned: 100,
                matchedCount: 3,
                opportunities: [
                  { symbol: "NVDA", companyName: "NVIDIA", signal: "breakout", momentumScore: 91.2, lastPrice: 131.5, changePercent: 2.4 },
                ],
              },
            }
          : url.includes("/api/v2/broker/positions")
            ? {
                broker: "alpaca",
                environment: "paper",
                result: {
                  account: { marginBuyingPower: 104820 },
                  positions: [
                    { symbol: "MSFT", quantity: 10, marketValue: 4200, daysGain: 35.5 },
                  ],
                },
              }
            : { count: 0, schedules: [] };
        return new Response(JSON.stringify(body), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }),
    );
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });

  it("renders mock layout with real gateway data", async () => {
    await act(async () => {
      root.render(<StockScreenerV2Page userLogin="tester" />);
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 250));
    });
    const text = container.textContent ?? "";
    expect(text).toContain("SupraExp · Screener");
    expect(text).toContain("Buying power");
    expect(text).toContain("$104,820.00");
    expect(text).toContain("Day P&L");
    expect(text).toContain("Opportunities");
    expect(text).toContain("Positions");
    expect(text).toContain("Schedules");
    expect(text).toContain("Run screener");
    expect(text).toContain("NVDA");
    expect(text).toContain("breakout");
    expect(text).not.toContain("Dow 30");
    // Slice 2: generated form section from the published schema.
    expect(text).toContain("Minimum score");
    expect(
      container.querySelector('[data-section-id="equityhub.run-form"]'),
    ).not.toBeNull();
    expect(
      container.querySelector('[data-section-id="equityhub.opportunities-table"]'),
    ).not.toBeNull();
  });
});

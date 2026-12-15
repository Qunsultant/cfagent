/**
 * Issue #3272 S3: the goal screen runs on the selected broker and says so.
 *
 * Two defects are pinned here:
 *   1. The goal path built its stock leg on the E*TRADE engine whatever the
 *      selection was — so a scheduled run for an Alpaca tenant screened
 *      E*TRADE data.
 *   2. Even with a neutral engine, the registry labels results with whichever
 *      provider registered first (`etrade-yahoo-stocks`), i.e. the provenance
 *      would lie.
 *
 * The fix: a request may name its provider, and the goal run passes the
 * neutral id when it was built on the neutral engine.
 */
import { describe, it, expect, vi } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { createProductionScreeningRegistry } from "../src/services/screeningRuntime";
import {
  NEUTRAL_STOCK_SCREENING_PROVIDER_ID,
  STOCK_SCREENING_PROVIDER_ID,
  OPTIONS_SCREENING_PROVIDER_ID,
} from "../src/trading/screeningProvider";
import { NeutralMarketScreener } from "../src/trading/neutralMarketScreener";

const optionsStub = { screenOptions: async () => ({ contracts: [] }) as any };

function stockStub(label: string) {
  return {
    label,
    screenMarkets: async () => ({
      totalScanned: 1,
      totalScreened: 1,
      matchedCount: 1,
      filterApplied: {},
      filterSummary: label,
      stocks: [{ symbol: "AAPL" }],
      scannedAt: new Date().toISOString(),
      status: "matches_found" as const,
    }),
  };
}

describe("a goal run labels the engine that served it (#3272 S3)", () => {
  it("keeps E*TRADE as the default stock provider", async () => {
    const registry = createProductionScreeningRegistry({
      stockScreener: stockStub("legacy") as any,
      optionsScreener: optionsStub,
    });
    const result = await registry.screen({ assetClass: "stocks", filter: {} });
    expect(result.providerId).toBe(STOCK_SCREENING_PROVIDER_ID);
  });

  it("labels a named neutral run with the neutral id, not E*TRADE's", async () => {
    const registry = createProductionScreeningRegistry({
      stockScreener: stockStub("legacy") as any,
      optionsScreener: optionsStub,
      neutralStockScreener: stockStub("neutral") as any,
    });
    const result = await registry.screen({
      assetClass: "stocks",
      filter: {},
      providerId: NEUTRAL_STOCK_SCREENING_PROVIDER_ID,
    });
    expect(result.providerId).toBe(NEUTRAL_STOCK_SCREENING_PROVIDER_ID);
    expect(result.providerId).not.toBe(STOCK_SCREENING_PROVIDER_ID);
  });

  it("refuses an unknown provider id instead of falling back to the first one", async () => {
    const registry = createProductionScreeningRegistry({
      stockScreener: stockStub("legacy") as any,
      optionsScreener: optionsStub,
    });
    await expect(registry.screen({ assetClass: "stocks", filter: {}, providerId: "nope" })).rejects.toThrow(
      /Unknown screening provider "nope"/,
    );
  });

  it("still refuses honestly when the neutral provider has no broker source", async () => {
    const registry = createProductionScreeningRegistry({
      stockScreener: stockStub("legacy") as any,
      optionsScreener: optionsStub,
    });
    const result = await registry.screen({
      assetClass: "stocks",
      filter: {},
      providerId: NEUTRAL_STOCK_SCREENING_PROVIDER_ID,
    });
    expect(result.providerId).toBe(NEUTRAL_STOCK_SCREENING_PROVIDER_ID);
    expect(result.result.status).toBe("no_universe");
    expect((result.result as any).validationError).toContain("No broker quote source");
  });
});

describe("the legacy goal dispatch is deleted with the DO (#5828)", () => {
  // #5828: ScreenerAgent DO deleted; the neutral-engine goal
  // wiring that lived in screener-agent.ts did not move to the
  // stage services — screenGoalStage refuses the legacy dispatch
  // by name (goal composition on generic nodes is the production
  // path), so no E*TRADE-assuming fallback can run from here.
  const source = readFileSync(
    new URL("../src/services/screenerStageServices.ts", import.meta.url),
    "utf8",
  );

  it("screener-agent.ts is gone and the goal stage refuses by name", () => {
    expect(existsSync(new URL("../src/agents/screener-agent.ts", import.meta.url))).toBe(false);
    expect(source).toContain("async screenGoalStage()");
    expect(source).toContain("SCREENER_GOAL_STAGE_WORKFLOW_RESIDENCY_AGENT_BOUND");
    expect(source).toContain("workflow residency runs goal composition on generic nodes");
  });

  it("carries none of the deleted agent's broker-assuming wiring", () => {
    expect(source).not.toContain("readTenantBrokerSelection(this.env)");
    expect(source).not.toContain("platformQuoteSource(goalPlatform)");
    expect(source).not.toContain("platformChainSource(goalPlatform)");
  });

  it("does not label a goal run from the deleted dispatch", () => {
    expect(source).not.toContain("stockProviderId: NEUTRAL_STOCK_SCREENING_PROVIDER_ID");
  });

  it("refuses instead of falling back to E*TRADE (#3460, by deletion)", () => {
    expect(source).not.toContain("createRefusingOptionsScreener(selectedBroker)");
    expect(source).toContain("refuses the legacy dispatch by name");
  });
});

describe("the neutral engines are real, not placeholders (#3272 S3)", () => {
  it("the class the agent constructs is the neutral screener", () => {
    const screener = new NeutralMarketScreener({ quoteSource: { getQuote: async () => ({}) as any } });
    expect(typeof screener.screenMarkets).toBe("function");
  });

  it("the options provider id is still the dynamic one", () => {
    expect(OPTIONS_SCREENING_PROVIDER_ID).toBe("dynamic-options");
  });
});

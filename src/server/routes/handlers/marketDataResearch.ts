/**
 * Issue #359-14: market-data research routes extracted from
 * OrchestratorAgent.routeRequest (src/agents/orchestrator.ts). Pure move -
 * no behavior change.
 *
 * Owns the non-alpaca market-data research & quoting routes in two groups
 * (invoked at their exact original positions in routeRequest's sequential
 * matching sequence).
 * #1906: each canonical /market-data/* path keeps its deprecated /foss/*
 * alias on the same handler and response; use canonical paths instead.
 * Alias removal is a follow-up.
 *
 * Group 1 (before the slice #359-13 handleAlpacaMarketDataRoutes delegation):
 *   GET         /market-data/quote
 *   GET         /market-data/fundamentals
 *   GET         /market-data/bars
 *   GET         /market-data/research
 *
 * Group 2 (after the slice #359-13 handleAlpacaMarketDataRoutes delegation):
 *   POST|GET    /market-data/compare
 *   GET         /market-data/providers
 * (The screen routes moved to the SupraRes screener service, #7838.)
 *
 * The alpaca-named market-data routes (/market-data/snapshot, /market-data/alpaca/*) stay owned
 * by slice #359-13's handleAlpacaMarketDataRoutes - this module never handles
 * them.
 *
 * Every handler ends with an explicit `return null` - never undefined.
 *
 * Handlers that used OrchestratorAgent state receive it via the explicit
 * MarketDataResearchRouteDeps parameter; there are no new globals and no
 * back-references into the class. Audit events stay funneled through the
 * single-owner recordAudit() via deps.audit (no behavior change to audit
 * semantics). Issue #1007: the screen block now stores its canonical
 * report through the #308 seam via deps.persistScreenerReportCanonical
 * (the REST idiom), like the E*TRADE screen route;
 * generateResearchReport still carries its own persistence inside the
 * service.
 */

import {
  MarketDataResearchService,
  marketDataResearchBarsSourceLabel,
} from "../../../services/marketDataResearch";
import {
  MARKET_DATA_BARS_MODE_SWITCH,
  MARKET_DATA_FUNDAMENTALS_MODE_SWITCH,
  MARKET_DATA_QUOTE_MODE_SWITCH,
  MARKET_DATA_RESEARCH_MODE_SWITCH,
  marketDataConfigErrorEvent,
  marketDataQuoteAuditEvent,
  marketDataFundamentalsAuditEvent,
  marketDataResearchAuditEvent,
  marketDataBarsAuditEvent,
  resolveMarketDataBarsMode,
  resolveMarketDataFundamentalsMode,
  resolveMarketDataQuoteMode,
  resolveMarketDataResearchMode,
  type MarketDataBarsMode,
  type MarketDataFundamentalsMode,
  type MarketDataQuoteMode,
  type MarketDataResearchMode,
} from "../../../config/marketDataModes";
import { levelsFromOutcome } from "../../../config/modeSwitch";
import { universalModesOf } from "../../../config/universalModes";
import { runStockScreenViaEngine } from "../../../supra/supraflo/workflows/runStockScreenViaEngine";
import type { ScreenerDoors } from "../../../supra/suprares/doors/screenerDoors";
import type { AgentName, Env } from "../../../types";
import type { UniversalEnvContext } from "../../../config/environment";
import type { ExecutionContext } from "@supra/sec/doors/executionContext";

/** The subset of OrchestratorAgent surface the market-data research handlers need. */
export interface MarketDataResearchRouteDeps {
  /** Worker environment (owner: OrchestratorAgent - was `deps.env`). */
  env: Env;
  /** Single-owner audit funnel (owner: OrchestratorAgent.recordAudit - was `this.audit`). */
  audit(
    type: string,
    agent: AgentName | "judge" | "nlq" | "orchestrator",
    payload: Record<string, unknown>,
  ): void;
  /**
   * Issue #3922: optional per-login settings reader (owner:
   * OrchestratorAgent — the readSettingRaw idiom), forwarded
   * to the spec builder's mode admission and the execution
   * broker so the screener ND gate's stored layer resolves on
   * this route too. Absent → env-only admission, as before.
   */
  readSettingRaw?: ((key: string) => string | null) | undefined;
  /** Screener agent (owner: OrchestratorAgent.getScreenerDoors) — optional in Worker mode. */
  getScreenerDoors?: (userLogin?: string) => ScreenerDoors;
  /**
   * Issue #4278: the one engine seam (runStockScreenViaEngine)
   * this route's sync screen runs through. Optional: absent in
   * production construction, the route calls the real seam;
   * tests inject a fake. The field exists only so a test can
   * substitute the seam — it never selects a different engine.
   */
  runStockScreenViaEngine?: import("../../../supra/supraflo/workflows/runStockScreenViaEngine").RunStockScreenViaEngine;
  /** Canonical-copy screener persistence (owner: OrchestratorAgent.persistScreenerReportCanonical) — optional in Worker mode. */
  persistScreenerReportCanonical?: (result: {
    timestamp: string;
    universe?: unknown;
    sector?: unknown;
    provider?: unknown;
    success: boolean;
    totalScanned: number;
    matchedCount: number;
    opportunities: unknown[];
    allStocks: unknown[];
    pdfKey?: string;
    error?: string;
    trigger?: unknown;
    userLogin?: string;
    /** Issue #2863: replay criteria/refs (additive; older readers ignore). */
    criteria?: unknown;
    patternRef?: unknown;
    presetRef?: unknown;
    /** Issue #2773: Pareto evaluation (additive). */
    pareto?: unknown;
  }) => Promise<void>;
}

/**
 * #6983: resolves one market-data switch for a route from the composed
 * section (run `?mode=` over the section's session/user/env/file levels)
 * with the route's legacy. An invalid winning value fails closed to the
 * legacy and is audited as market_data.config_error (agent "research",
 * this family's audit category) with the same payload the RestSwitch
 * host wrapper audited. A caller with no composed universal (the Worker
 * API, a test) falls back to an env-only resolution with identical
 * answers.
 */
function marketDataModeFromSection(
  universal: UniversalEnvContext | undefined,
  deps: MarketDataResearchRouteDeps,
  key: "quote",
  run: unknown,
  legacy: MarketDataQuoteMode,
): MarketDataQuoteMode;
function marketDataModeFromSection(
  universal: UniversalEnvContext | undefined,
  deps: MarketDataResearchRouteDeps,
  key: "fundamentals",
  run: unknown,
  legacy: MarketDataFundamentalsMode,
): MarketDataFundamentalsMode;
function marketDataModeFromSection(
  universal: UniversalEnvContext | undefined,
  deps: MarketDataResearchRouteDeps,
  key: "bars",
  run: unknown,
  legacy: MarketDataBarsMode,
): MarketDataBarsMode;
function marketDataModeFromSection(
  universal: UniversalEnvContext | undefined,
  deps: MarketDataResearchRouteDeps,
  key: "research",
  run: unknown,
  legacy: MarketDataResearchMode,
): MarketDataResearchMode;
function marketDataModeFromSection(
  universal: UniversalEnvContext | undefined,
  deps: MarketDataResearchRouteDeps,
  key: "quote" | "fundamentals" | "bars" | "research",
  run: unknown,
  legacy: string,
): string {
  const section = universalModesOf(
    universal,
    deps.env as unknown as Record<string, unknown> | undefined,
  ).marketData;
  const auditInvalid = (
    resolved: { mode: string; invalid: boolean; raw?: string; source: string },
    envVar: string,
  ): void => {
    if (resolved.invalid) {
      deps.audit(marketDataConfigErrorEvent(), "research", {
        switch: envVar,
        raw: resolved.raw,
        level: resolved.source,
        failedClosedTo: resolved.mode,
      });
    }
  };
  switch (key) {
    case "quote": {
      const resolved = resolveMarketDataQuoteMode(
        levelsFromOutcome(section.quote, run),
        legacy as MarketDataQuoteMode,
      );
      auditInvalid(resolved, MARKET_DATA_QUOTE_MODE_SWITCH);
      return resolved.mode;
    }
    case "fundamentals": {
      const resolved = resolveMarketDataFundamentalsMode(
        levelsFromOutcome(section.fundamentals, run),
        legacy as MarketDataFundamentalsMode,
      );
      auditInvalid(resolved, MARKET_DATA_FUNDAMENTALS_MODE_SWITCH);
      return resolved.mode;
    }
    case "bars": {
      const resolved = resolveMarketDataBarsMode(
        levelsFromOutcome(section.bars, run),
        legacy as MarketDataBarsMode,
      );
      auditInvalid(resolved, MARKET_DATA_BARS_MODE_SWITCH);
      return resolved.mode;
    }
    case "research": {
      const resolved = resolveMarketDataResearchMode(
        levelsFromOutcome(section.research, run),
        legacy as MarketDataResearchMode,
      );
      auditInvalid(resolved, MARKET_DATA_RESEARCH_MODE_SWITCH);
      return resolved.mode;
    }
  }
}

/**
 * Non-alpaca market-data research & quoting routes (quote, fundamentals,
 * bars, research). Invoked from routeRequest at the exact position the
 * original blocks occupied (before the handleAlpacaMarketDataRoutes delegation);
 * returns a Response when one of the owned paths matches, or null to
 * continue sequential matching.
 */
export async function handleMarketDataQuoteResearchRoutes(
  // #6983: the composed pair leads every handler signature.
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: MarketDataResearchRouteDeps,
  request: Request,
  url: URL,
  path: string,
  sessionId: string,
): Promise<Response | null> {
  void execution;
  // Real-time quote (Yahoo Finance, Alpaca, or Hybrid)
  // #1727 F01: quote mode (run `?mode=` > session > user > env >
  // rest legacy). mcp mode = the MCP command's contract (symbol
  // required, 400 when missing, market_data.quote.fetched audit); rest
  // mode = this route's legacy (NVDA default, no audit).
  if (
    (path.endsWith("/market-data/quote") || path.endsWith("/foss/quote")) &&
    request.method === "GET"
  ) {
    try {
      const quoteMode = marketDataModeFromSection(
        universal,
        deps,
        "quote",
        url.searchParams.get("mode"),
        "rest",
      );
      const symbol =
        quoteMode === "mcp"
          ? url.searchParams.get("symbol") || ""
          : url.searchParams.get("symbol") || "NVDA";
      if (quoteMode === "mcp" && !symbol.trim()) {
        return Response.json({ error: "symbol is required" }, { status: 400 });
      }
      const provider = (url.searchParams.get("provider") || "hybrid") as any;
      const marketDataResearch = new MarketDataResearchService(deps.env);
      const quote = await marketDataResearch.getQuote(symbol, provider);
      const event = marketDataQuoteAuditEvent(quoteMode);
      if (event)
        deps.audit(event, "research", {
          symbol,
          provider: quote.provider,
          price: quote.price,
          provenance: quote.provenance,
        });
      return Response.json(quote);
    } catch (err) {
      return Response.json(
        { error: err instanceof Error ? err.message : "Failed to fetch market-data quote" },
        { status: 500 },
      );
    }
  }

  // Company fundamentals & valuation metrics (yfinance)
  // #1727 F01: fundamentals mode, same shape as quote (mcp =
  // required + market_data.fundamentals.fetched audit; rest = NVDA
  // default, no audit).
  if (
    (path.endsWith("/market-data/fundamentals") || path.endsWith("/foss/fundamentals")) &&
    request.method === "GET"
  ) {
    try {
      const fundamentalsMode = marketDataModeFromSection(
        universal,
        deps,
        "fundamentals",
        url.searchParams.get("mode"),
        "rest",
      );
      const symbol =
        fundamentalsMode === "mcp"
          ? url.searchParams.get("symbol") || ""
          : url.searchParams.get("symbol") || "NVDA";
      if (fundamentalsMode === "mcp" && !symbol.trim()) {
        return Response.json({ error: "symbol is required" }, { status: 400 });
      }
      const marketDataResearch = new MarketDataResearchService(deps.env);
      const fundamentals = await marketDataResearch.getFundamentals(symbol);
      const event = marketDataFundamentalsAuditEvent(fundamentalsMode);
      if (event)
        deps.audit(event, "research", {
          symbol,
          marketCap: fundamentals.marketCap,
          pe: fundamentals.peTrailing,
          provenance: fundamentals.provenance,
        });
      return Response.json(fundamentals);
    } catch (err) {
      return Response.json(
        { error: err instanceof Error ? err.message : "Failed to fetch fundamentals" },
        { status: 500 },
      );
    }
  }

  // Historical OHLCV bars (yfinance / Alpaca)
  // #1727 F02: bars mode. mcp = the MCP command's contract (no
  // provider input — service default — small envelope, audit
  // market_data.bars.fetched); rest = this route's legacy (explicit
  // provider default yfinance, fuller envelope, no audit).
  // Issue #1888: the bars route's canonical path is now
  // /market-data/bars; the legacy /market-data/bars path is retained as a
  // backwards-compatible alias (same handler, same response).
  if (
    (path.endsWith("/market-data/bars") || path.endsWith("/foss/bars")) &&
    request.method === "GET"
  ) {
    try {
      const barsMode = marketDataModeFromSection(
        universal,
        deps,
        "bars",
        url.searchParams.get("mode"),
        "rest",
      );
      const symbol =
        barsMode === "mcp"
          ? url.searchParams.get("symbol") || ""
          : url.searchParams.get("symbol") || "NVDA";
      if (barsMode === "mcp" && !symbol.trim()) {
        return Response.json({ error: "symbol is required" }, { status: 400 });
      }
      const timeframe = url.searchParams.get("timeframe") || "1D";
      const limit = Number(url.searchParams.get("limit") || "30");
      const marketDataResearch = new MarketDataResearchService(deps.env);
      if (barsMode === "mcp") {
        const bars = await marketDataResearch.getHistoricalBars(symbol, timeframe, limit);
        const provenance = bars[0]?.provenance ?? "generated";
        const event = marketDataBarsAuditEvent("mcp");
        if (event) deps.audit(event, "research", { symbol, count: bars.length, provenance });
        return Response.json({
          symbol: symbol.toUpperCase(),
          count: bars.length,
          provenance,
          bars,
        });
      }
      const provider = (url.searchParams.get("provider") || "yfinance") as
        "yfinance" | "alpaca" | "hybrid";
      const bars = await marketDataResearch.getHistoricalBars(symbol, timeframe, limit, provider);
      // Issue #117: `source` is stamped from the bars' actual provenance —
      // a provider API name only when the bars were really fetched live;
      // generated/static fallback bars are labelled as such, and the
      // provenance rides in the response alongside the per-bar fields.
      const provenance = bars[0]?.provenance ?? "generated";
      return Response.json({
        symbol: symbol.toUpperCase(),
        provider,
        timeframe,
        count: bars.length,
        bars,
        provenance,
        source: marketDataResearchBarsSourceLabel(provider, provenance),
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      return Response.json(
        { error: err instanceof Error ? err.message : "Failed to fetch historical bars" },
        { status: 500 },
      );
    }
  }

  // Comprehensive equity research report with Agent DID stamp
  // #1727 F01: research mode. mcp = market_data.research.generated audit
  // + required symbol; rest = market_data.research_generated audit (the
  // canonical spelling, see src/config/marketDataModes.ts) + NVDA
  // default. The payload shape is identical in both modes.
  if (
    (path.endsWith("/market-data/research") || path.endsWith("/foss/research")) &&
    request.method === "GET"
  ) {
    try {
      const researchMode = marketDataModeFromSection(
        universal,
        deps,
        "research",
        url.searchParams.get("mode"),
        "rest",
      );
      const symbol =
        researchMode === "mcp"
          ? url.searchParams.get("symbol") || ""
          : url.searchParams.get("symbol") || "NVDA";
      if (researchMode === "mcp" && !symbol.trim()) {
        return Response.json({ error: "symbol is required" }, { status: 400 });
      }
      const marketDataResearch = new MarketDataResearchService(deps.env);
      const report = await marketDataResearch.generateResearchReport(symbol);
      deps.audit(marketDataResearchAuditEvent(researchMode), "research", {
        symbol,
        rating: report.analystRating,
        did: report.agentAttestation.did,
        provenance: report.provenance,
      });
      return Response.json(report);
    } catch (err) {
      return Response.json(
        { error: err instanceof Error ? err.message : "Failed to generate research report" },
        { status: 500 },
      );
    }
  }

  return null;
}

/**
 * Non-alpaca market-data comparison, provider status, and screening routes.
 * Invoked from routeRequest at the exact position the original blocks
 * occupied (after the handleAlpacaMarketDataRoutes delegation); returns a
 * Response when one of the owned paths matches, or null to continue
 * sequential matching.
 */
export async function handleMarketDataCompareScreenRoutes(
  // #6983: the composed pair leads every handler signature.
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: MarketDataResearchRouteDeps,
  request: Request,
  url: URL,
  path: string,
  sessionId: string,
): Promise<Response | null> {
  void execution;
  // Multi-ticker valuation comparison
  if (
    (path.endsWith("/market-data/compare") || path.endsWith("/foss/compare")) &&
    (request.method === "POST" || request.method === "GET")
  ) {
    try {
      let symbols = ["NVDA", "AAPL", "MSFT"];
      if (request.method === "POST") {
        const body = (await request.json().catch(() => ({}))) as any;
        if (Array.isArray(body.symbols) && body.symbols.length > 0) {
          symbols = body.symbols;
        }
      } else {
        const symParam = url.searchParams.get("symbols");
        if (symParam) symbols = symParam.split(",").map((s) => s.trim());
      }
      const marketDataResearch = new MarketDataResearchService(deps.env);
      const comparison = await marketDataResearch.compareStocks(symbols);
      return Response.json({ count: comparison.length, comparison });
    } catch (err) {
      return Response.json(
        { error: err instanceof Error ? err.message : "Failed to compare stocks" },
        { status: 500 },
      );
    }
  }

  // market-data provider statuses (Yahoo Finance + Alpaca)
  if (
    (path.endsWith("/market-data/providers") || path.endsWith("/foss/providers")) &&
    request.method === "GET"
  ) {
    try {
      const marketDataResearch = new MarketDataResearchService(deps.env);
      const statuses = marketDataResearch.getProviderStatuses();
      return Response.json({ providers: statuses });
    } catch (err) {
      return Response.json(
        { error: err instanceof Error ? err.message : "Failed to fetch market-data providers" },
        { status: 500 },
      );
    }
  }
  // Issue #7949: the screener screen door (POST|GET
  // /api/v2/screener/screens) lives in the SupraRes capability
  // service (src/supra/suprares/core/screenerScreenService.ts)
  // behind the generated door definition. The deprecated foss/yfinance
  // screen aliases are retired with it — no aliases.
  return null;
}

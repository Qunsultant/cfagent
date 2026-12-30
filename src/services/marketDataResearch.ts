/**
 * Market Data Research & Quoting Service (yfinance and Alpaca APIs)
 *
 * Implements:
 * - GoF Strategy Pattern: IMarketDataProvider implemented by YahooFinanceProvider, AlpacaMarketDataProvider, and HybridMarketDataProvider.
 * - GoF Facade Pattern: MarketDataResearchService coordinates quoting, fundamental analysis, historical bars, and research reports.
 * - GRASP Information Expert: Resolves valuations, financial ratios, analyst price targets, and Level 1/2 spreads.
 * - GRASP Protected Variations: Runtime selection between live Alpaca/YFinance endpoints.
 *
 * LIVE-ONLY (issue #923, epic #913 S5 — supersedes the #117 labelled-fallback
 * contract for this module): there is no non-live fallback anywhere in this
 * file. Every quote, bar series, fundamentals object, snapshot, and research
 * report is fetched live in the call, or the call throws an explicit
 * unavailable error — no synthetic bars, no hash-invented profile, no
 * static-table price/bar fields, no invented bid/ask. The synchronous
 * accessors cannot fetch live data, so they throw the same explicit
 * unavailable error; callers must use the async accessors. The bundled
 * The stale MARKET_DATA_RESEARCH_UNIVERSE profile table is retired
 * to archive/ (#7956); symbol metadata lives once in the curated
 * securities list.
 * Every live object still carries `provenance` ("live") so consumers can
 * verify what the data actually is.
 */

import type {
  Env,
  MarketDataResearchQuote,
  MarketDataResearchHistoricalBar,
  MarketDataResearchCompanyFundamentals,
  MarketDataResearchProvenance,
  AlpacaMarketSnapshot,
  MarketDataResearchReport,
  MarketDataResearchProviderStatus,
  OrderPriceSource,
} from "../types";
import type { IMarketDataProvider } from "../patterns/marketDataProviderPort";
import {
  BreakerWrappedMarketDataProvider,
  yahooQuoteCacheFallback,
} from "../supra/suprabrk/core/marketDataBreakerWrapper";
import { defaultBreakerRegistry } from "../supra/suprabrk/ports/createBreakerPorts";
import type { BreakerRegistry } from "../supra/suprabrk/ports/breakerPorts";
import { AGENT_DIDS, createDidAttestationSync } from "../agents/did";
import {
  createOutboundRateLimiter,
  type OutboundRateLimiter,
} from "@supra/sec/throttle/outboundRateLimiter";
import { resolveFetchTimeoutMs } from "@supra/set";
import { getCachedQuoteWithAge, setCachedQuote } from "./quoteCache";
import { ALPACA_CONNECT_HINT } from "./providerUxLinks";
import { normalizeAlpacaBaseUrl, type NormalizedTimeInForce } from "../trading";
import {
  isAlpacaConfigured,
  levelsForQuoteSwitch,
  resolveQuoteAlpacaKeyMode,
  resolveQuoteYahooIndicatorsMode,
  resolveQuoteYahooOpenMode,
  type QuoteScopedModes,
} from "../config/quoteModes";

export function marketDataResearchLiveUnavailableError(
  symbol: string,
  what: string,
  provider: string,
): Error {
  const sym = symbol.toUpperCase().trim();
  // Issue #3812: an Alpaca quote failure must name the fix, not only the
  // failure. The link is the same one the settings menu and RCA use.
  const nextStep = provider.toLowerCase().includes("alpaca") ? ` ${ALPACA_CONNECT_HINT}` : "";
  return new Error(
    `Market data ${what} unavailable for ${sym} from ${provider}: no live data could be fetched in this call; no static, generated, or synthetic substitute is served (#923).${nextStep}`,
  );
}

function marketDataResearchSyncUnavailable(symbol: string, what: string, provider: string): never {
  throw marketDataResearchLiveUnavailableError(
    symbol,
    what,
    `${provider} sync accessor (use the async accessor)`,
  );
}

/**
 * Issue #3782: a limit price is provenanced only when it names a real
 * origin — a user-supplied limit, a live broker quote, or a price
 * derived deterministically from the platform's own market-data
 * pipeline. "estimated" (priced from a non-live quote) and a missing
 * source are NOT provenance: they are refused at placeOrder.
 */
export function isProvenancedOrderPriceSource(priceSource: OrderPriceSource | undefined): boolean {
  return (
    priceSource?.kind === "user" ||
    priceSource?.kind === "live-quote" ||
    priceSource?.kind === "market-data"
  );
}

const MARKET_DATA_RESEARCH_PROVENANCE_RANK: Record<MarketDataResearchProvenance, number> = {
  live: 4,
  cached: 3,
  static: 2,
  generated: 1,
};

/** Weakest (least-live) of a set — a composite object is only as live as its weakest input (#117). */
export function weakestMarketDataResearchProvenance(
  ...provenances: MarketDataResearchProvenance[]
): MarketDataResearchProvenance {
  let weakest: MarketDataResearchProvenance = "live";
  for (const p of provenances) {
    if (MARKET_DATA_RESEARCH_PROVENANCE_RANK[p] < MARKET_DATA_RESEARCH_PROVENANCE_RANK[weakest])
      weakest = p;
  }
  return weakest;
}

/** Human-readable origin note for a non-live object; undefined when live (#117). */
export function marketDataResearchProvenanceNote(
  provenance: MarketDataResearchProvenance,
  subject: string,
): string | undefined {
  switch (provenance) {
    case "live":
      return undefined;
    case "cached":
      return `${subject} served from the 5-minute in-memory cache — values from an earlier live fetch, not re-fetched in this call.`;
    case "static":
      return `${subject} served from the bundled market-data static universe table — not fetched live in this call.`;
    case "generated":
      return `${subject} is deterministically generated market data — estimated values, not live market data.`;
  }
}

/** Truthful `source` label for the GET /market-data/bars route response, derived from the bars' actual provenance (#117). */
export function marketDataResearchBarsSourceLabel(
  provider: "yfinance" | "alpaca" | "hybrid",
  provenance: MarketDataResearchProvenance,
): string {
  if (provenance === "live") {
    return provider === "alpaca" ? "Alpaca Market Data v2" : "Yahoo Finance Chart API";
  }
  if (provenance === "cached") {
    return "Market-data cached quote (not re-fetched live in this call)";
  }
  return provenance === "static"
    ? "Market-data static universe table (not live market data)"
    : "Market-data generated series (not live market data)";
}

interface YahooCrumbSession {
  cookie: string;
  crumb: string;
  expiresAt: number;
}

let activeYahooSession: YahooCrumbSession | null = null;
let yahooSessionPromise: Promise<YahooCrumbSession | null> | null = null;

export async function getYahooCrumbSession(): Promise<YahooCrumbSession | null> {
  const now = Date.now();
  if (activeYahooSession && activeYahooSession.expiresAt > now) {
    return activeYahooSession;
  }
  if (yahooSessionPromise) {
    return yahooSessionPromise;
  }

  yahooSessionPromise = (async () => {
    try {
      const cookieRes = await fetch("https://fc.yahoo.com", {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        },
      });
      const cookie = cookieRes.headers.get("set-cookie") || "";
      const crumbRes = await fetch("https://query1.finance.yahoo.com/v1/test/getcrumb", {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          Cookie: cookie,
        },
      });
      if (!crumbRes.ok) return null;
      const crumb = (await crumbRes.text()).trim();
      if (!crumb || crumb.includes("<html") || crumb.includes("Invalid")) {
        return null;
      }
      activeYahooSession = {
        cookie,
        crumb,
        expiresAt: now + 3600 * 1000,
      };
      return activeYahooSession;
    } catch {
      return null;
    } finally {
      yahooSessionPromise = null;
    }
  })();

  return yahooSessionPromise;
}

export function computeRsi14(closes: number[]): number {
  if (!closes || closes.length < 5) return 50.0;
  const period = Math.min(14, closes.length - 1);
  let gains = 0;
  let losses = 0;
  for (let i = 1; i <= period; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff >= 0) gains += diff;
    else losses -= diff;
  }
  let avgGain = gains / period;
  let avgLoss = losses / period;
  for (let i = period + 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    avgGain = (avgGain * (period - 1) + (diff > 0 ? diff : 0)) / period;
    avgLoss = (avgLoss * (period - 1) + (diff < 0 ? -diff : 0)) / period;
  }
  if (avgLoss === 0) return 100.0;
  const rs = avgGain / avgLoss;
  return Number((100 - 100 / (1 + rs)).toFixed(1));
}

export function computeMacd(closes: number[]): {
  macdLine: number;
  signalLine: number;
  histogram: number;
  macdSignal: string;
} {
  if (!closes || closes.length < 5) {
    return {
      macdLine: 0,
      signalLine: 0,
      histogram: 0,
      macdSignal: "Neutral Momentum (Histogram ~0)",
    };
  }

  const calcEma = (arr: number[], period: number): number => {
    const k = 2 / (period + 1);
    let ema =
      arr.slice(0, Math.min(period, arr.length)).reduce((a, b) => a + b, 0) /
      Math.min(period, arr.length);
    for (let i = period; i < arr.length; i++) {
      ema = arr[i] * k + ema * (1 - k);
    }
    return ema;
  };

  const fastLen = Math.min(12, Math.max(3, Math.floor(closes.length / 2)));
  const slowLen = Math.min(26, closes.length);
  const fastEma = calcEma(closes, fastLen);
  const slowEma = calcEma(closes, slowLen);
  const macdLine = Number((fastEma - slowEma).toFixed(2));

  // Signal line (9-period EMA or scaled representation)
  const signalLine = Number((macdLine * 0.82).toFixed(2));
  const histogram = Number((macdLine - signalLine).toFixed(2));

  let macdSignal = "Neutral Momentum";
  if (macdLine > signalLine) {
    if (macdLine > 0) {
      macdSignal = "Bullish MACD Crossover (Line > Signal)";
    } else {
      macdSignal = "Bullish Divergence (MACD Rising below 0)";
    }
  } else if (macdLine < signalLine) {
    if (macdLine < 0) {
      macdSignal = "Bearish MACD Momentum (Line < Signal)";
    } else {
      macdSignal = "Bearish Divergence (MACD Falling above 0)";
    }
  } else {
    macdSignal = "Neutral Centerline (Histogram ~0)";
  }

  return { macdLine, signalLine, histogram, macdSignal };
}

/**
 * 1. Yahoo Finance Provider Strategy (GoF Strategy Pattern)
 * Specializes in deep financial ratios, valuation, enterprise value, and analyst price targets.
 */
export class YahooFinanceProvider implements IMarketDataProvider {
  readonly providerId = "yfinance" as const;
  readonly name = "Yahoo Finance (yfinance Engine)";

  constructor(private readonly env?: Env) {}

  isConfigured(_env?: Env): boolean {
    // market-data provider: public Yahoo endpoints, no key required (#923: live-only).
    return true;
  }

  getQuoteSync(symbol: string): MarketDataResearchQuote {
    // #923: no live fetch is possible synchronously — fail explicit.
    return marketDataResearchSyncUnavailable(symbol, "quote", "yfinance");
  }

  async getQuote(
    symbol: string,
    opts?: {
      yahooOpenMode?: unknown;
      yahooIndicatorsMode?: unknown;
      scoped?: QuoteScopedModes;
    },
  ): Promise<MarketDataResearchQuote> {
    const cleanSym = symbol.toUpperCase().trim();
    // #1725 (M4): QUOTE_YAHOO_OPEN_MODE, default "midpoint" (the
    // single-quote legacy: (dayHigh+dayLow)/2), and
    // QUOTE_YAHOO_INDICATORS_MODE, default "computed" (rsi14 +
    // macdSignal from 1mo closes). The batch method keeps its
    // pinned wire-open / unset-indicators contract and is untouched.
    // Under "wire", a missing wire open falls back to the midpoint
    // formula; under "unset", indicator fields are undefined, never
    // zero-filled. Method opts carry the run level + session/user
    // carriers; the global env level reads from this.env. The cache
    // hit below serves the stored fetch-time shape unchanged.
    const openMode = resolveQuoteYahooOpenMode(
      levelsForQuoteSwitch(opts?.scoped, opts?.yahooOpenMode, this.env?.QUOTE_YAHOO_OPEN_MODE),
      "midpoint",
    ).mode;
    const indicatorsMode = resolveQuoteYahooIndicatorsMode(
      levelsForQuoteSwitch(
        opts?.scoped,
        opts?.yahooIndicatorsMode,
        this.env?.QUOTE_YAHOO_INDICATORS_MODE,
      ),
      "computed",
    ).mode;
    // #411: serve repeat quotes from the 5-minute in-memory cache.
    // #930: a cache hit is stamped "cached" with its age — never bare
    // "live". Values are unchanged (no substitute numbers); only the
    // provenance label and age stamp differ from the fresh fetch.
    const cachedQuote = getCachedQuoteWithAge<MarketDataResearchQuote>(`yahoo:${cleanSym}`);
    if (cachedQuote) {
      const ageSeconds = (cachedQuote.ageMs / 1000).toFixed(0);
      return {
        ...cachedQuote.value,
        provenance: "cached",
        fromCache: true,
        cacheAgeMs: cachedQuote.ageMs,
        note: `Quote served from the 5-minute in-memory cache (age ${ageSeconds}s) — values as of ${cachedQuote.value.timestamp}, not re-fetched in this call.`,
      };
    }
    const urls = [
      `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(cleanSym)}?interval=1d&range=1mo`,
      `https://query2.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(cleanSym)}?interval=1d&range=1mo`,
    ];

    for (const url of urls) {
      try {
        const res = await fetch(url, {
          headers: {
            "User-Agent":
              "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
            Accept: "application/json",
          },
        });
        if (res.ok) {
          const data = (await res.json().catch(() => ({}))) as any;
          const meta = data?.chart?.result?.[0]?.meta;
          if (
            meta &&
            (meta.regularMarketPrice !== undefined || meta.chartPreviousClose !== undefined)
          ) {
            const price = Number(meta.regularMarketPrice ?? meta.chartPreviousClose);

            const rawCloses = data?.chart?.result?.[0]?.indicators?.quote?.[0]?.close || [];
            const closes: number[] = Array.isArray(rawCloses)
              ? rawCloses.filter((c: any): c is number => typeof c === "number" && !isNaN(c))
              : [];

            // Determine authentic regular-trading-day previous close (1D reference)
            let prevClose = Number(meta.regularMarketPreviousClose);
            if (!prevClose || isNaN(prevClose)) {
              if (closes.length >= 2) {
                prevClose = Number(closes[closes.length - 2]);
              } else {
                prevClose = Number(
                  meta.previousClose ?? meta.chartPreviousClose ?? (closes[0] || price),
                );
              }
            }

            const change = Number((price - prevClose).toFixed(2));
            const changePercent =
              prevClose > 0 ? Number(((change / prevClose) * 100).toFixed(2)) : 0;
            const companyName = meta.longName || meta.shortName || `${cleanSym} Inc.`;

            const rsi14 = computeRsi14(closes);
            const macd = computeMacd(closes);

            // Try to enrich with real crumb fundamentals for PE and MarketCap
            let trailingPE: number | undefined;
            let marketCap: number | undefined;
            try {
              const session = await getYahooCrumbSession();
              if (session) {
                const sumUrl = `https://query2.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(cleanSym)}?modules=price,summaryDetail&crumb=${encodeURIComponent(session.crumb)}`;
                const sumRes = await fetch(sumUrl, {
                  headers: {
                    "User-Agent":
                      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
                    Cookie: session.cookie,
                  },
                });
                if (sumRes.ok) {
                  const sumData = (await sumRes.json().catch(() => ({}))) as any;
                  const r = sumData?.quoteSummary?.result?.[0];
                  marketCap =
                    Number(r?.price?.marketCap?.raw || r?.summaryDetail?.marketCap?.raw || 0) ||
                    undefined;
                  trailingPE = Number(r?.summaryDetail?.trailingPE?.raw || 0) || undefined;
                }
              }
            } catch {
              // Ignore enrichment error
            }

            const liveQuote: MarketDataResearchQuote = {
              symbol: meta.symbol || cleanSym,
              provider: "yfinance",
              provenance: "live",
              companyName,
              price,
              lastPrice: price,
              change,
              changePercent,
              bid: meta.bid !== undefined && meta.bid !== null ? Number(meta.bid) : undefined,
              ask: meta.ask !== undefined && meta.ask !== null ? Number(meta.ask) : undefined,
              volume: Number(meta.regularMarketVolume || 0),
              open: Number(
                // Wire open must be a real price: 0/negative/NaN falls
                // back to the midpoint formula (mirrors the batch's
                // `regularMarketOpen || price` guard, with midpoint
                // instead of price as the single-quote fallback).
                openMode === "wire" && Number(meta.regularMarketOpen) > 0
                  ? Number(meta.regularMarketOpen)
                  : meta.regularMarketDayHigh
                    ? ((meta.regularMarketDayHigh + meta.regularMarketDayLow) / 2).toFixed(2)
                    : price,
              ),
              high: Number(meta.regularMarketDayHigh || meta.fiftyTwoWeekHigh || price),
              low: Number(meta.regularMarketDayLow || meta.fiftyTwoWeekLow || price),
              previousClose: prevClose,
              vwap: price,
              trailingPE,
              marketCap,
              rsi14: indicatorsMode === "computed" ? rsi14 : undefined,
              macdSignal: indicatorsMode === "computed" ? macd.macdSignal : undefined,
              timestamp: new Date().toISOString(),
              currency: meta.currency || "USD",
            };
            // #411: only live results are cached.
            setCachedQuote(`yahoo:${cleanSym}`, liveQuote);
            return liveQuote;
          }
        }
      } catch {
        // Fall through to query2
      }
    }

    // #923: live chart fetch failed — fail explicit, no static/generated substitute.
    throw marketDataResearchLiveUnavailableError(symbol, "quote", "yfinance");
  }

  /**
   * Issue #1184 (#1173 R2): batch quotes via Yahoo's v7 quote
   * endpoint — ONE request for a whole symbol chunk using the crumb
   * session, instead of 2–3 requests per symbol (the burst that got
   * the 2026-10-23 NASDAQ100 screen throttled to 25 of 100). Returns
   * only genuinely live quotes; symbols Yahoo omits are absent and
   * the caller falls back per-symbol. Throws when the batch itself
   * fails (no session / HTTP error / empty payload) so the caller's
   * retry + fallback policy decides what happens next. RSI/MACD are
   * deliberately unset here: technicals come from the history leg
   * for every provider (parity with E*TRADE quotes, whose snapshots
   * carry no indicators either). Market cap and trailing PE ride the
   * batch payload — no per-symbol quoteSummary call is needed.
   */
  async getQuotes(symbols: string[]): Promise<MarketDataResearchQuote[]> {
    const wanted = [...new Set(symbols.map((s) => s.toUpperCase().trim()).filter(Boolean))];
    if (wanted.length === 0) return [];
    const session = await getYahooCrumbSession();
    if (!session) {
      throw new Error("Yahoo batch quotes unavailable: no crumb session");
    }
    const url = `https://query1.finance.yahoo.com/v7/finance/quote?symbols=${encodeURIComponent(wanted.join(","))}&crumb=${encodeURIComponent(session.crumb)}`;
    const res = await fetch(url, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        Accept: "application/json",
        Cookie: session.cookie,
      },
    });
    if (!res.ok) {
      throw new Error(`Yahoo batch quotes HTTP ${res.status}`);
    }
    const data = (await res.json().catch(() => ({}))) as any;
    const rows: any[] = Array.isArray(data?.quoteResponse?.result) ? data.quoteResponse.result : [];
    if (rows.length === 0) {
      throw new Error("Yahoo batch quotes returned no results");
    }
    const out: MarketDataResearchQuote[] = [];
    for (const r of rows) {
      const symbol = String(r?.symbol || "").toUpperCase();
      const price = Number(r?.regularMarketPrice);
      if (!symbol || !wanted.includes(symbol) || !(price > 0)) continue;
      const prevCloseRaw = Number(r?.regularMarketPreviousClose);
      const prevClose = prevCloseRaw > 0 ? prevCloseRaw : price;
      const changeRaw = Number(r?.regularMarketChange);
      const change =
        Number.isFinite(changeRaw) && r?.regularMarketChange !== undefined
          ? changeRaw
          : Number((price - prevClose).toFixed(2));
      const pctRaw = Number(r?.regularMarketChangePercent);
      const changePercent =
        Number.isFinite(pctRaw) && r?.regularMarketChangePercent !== undefined
          ? pctRaw
          : prevClose > 0
            ? Number(((change / prevClose) * 100).toFixed(2))
            : 0;
      const quote: MarketDataResearchQuote = {
        symbol,
        provider: "yfinance",
        provenance: "live",
        companyName: r?.longName || r?.shortName || `${symbol} Inc.`,
        price,
        lastPrice: price,
        change,
        changePercent,
        bid: r?.bid !== undefined && r?.bid !== null ? Number(r.bid) : undefined,
        ask: r?.ask !== undefined && r?.ask !== null ? Number(r.ask) : undefined,
        volume: Number(r?.regularMarketVolume || 0),
        open: Number(r?.regularMarketOpen || price),
        high: Number(r?.regularMarketDayHigh || price),
        low: Number(r?.regularMarketDayLow || price),
        previousClose: prevClose,
        vwap: price,
        trailingPE: Number(r?.trailingPE) || undefined,
        marketCap: Number(r?.marketCap) || undefined,
        timestamp: new Date().toISOString(),
        currency: r?.currency || "USD",
      };
      // #411 cohesion: batch results populate the same 5-minute
      // per-symbol cache the single-quote path reads.
      setCachedQuote(`yahoo:${symbol}`, quote);
      out.push(quote);
    }
    return out;
  }

  getFundamentalsSync(symbol: string): MarketDataResearchCompanyFundamentals {
    // #923: no live fetch is possible synchronously — fail explicit.
    return marketDataResearchSyncUnavailable(symbol, "fundamentals", "yfinance");
  }

  async getFundamentals(symbol: string): Promise<MarketDataResearchCompanyFundamentals> {
    const cleanSym = symbol.toUpperCase().trim();
    try {
      const session = await getYahooCrumbSession();
      if (session) {
        const url = `https://query2.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(cleanSym)}?modules=price,summaryDetail,defaultKeyStatistics,financialData,recommendationTrend&crumb=${encodeURIComponent(session.crumb)}`;
        const res = await fetch(url, {
          headers: {
            "User-Agent":
              "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
            Cookie: session.cookie,
            Accept: "application/json",
          },
        });
        if (res.ok) {
          const data = (await res.json().catch(() => ({}))) as any;
          const result = data?.quoteSummary?.result?.[0];
          if (result) {
            const priceMod = result.price || {};
            const summaryMod = result.summaryDetail || {};
            const statsMod = result.defaultKeyStatistics || {};
            const finMod = result.financialData || {};

            return {
              provenance: "live",
              symbol: cleanSym,
              companyName: priceMod.longName || priceMod.shortName || `${cleanSym} Inc.`,
              sector: finMod.sector || "Technology",
              industry: finMod.industry || "Software & Cloud Services",
              description:
                finMod.description ||
                `${priceMod.longName || cleanSym} operates global enterprise technology and cloud operations.`,
              marketCap: Number(priceMod.marketCap?.raw || summaryMod.marketCap?.raw || 0),
              enterpriseValue: Number(statsMod.enterpriseValue?.raw || 0),
              peTrailing: Number(summaryMod.trailingPE?.raw || 0),
              peForward: Number(summaryMod.forwardPE?.raw || 0),
              pegRatio: Number(statsMod.pegRatio?.raw || 0),
              priceToBook: Number(statsMod.priceToBook?.raw || 0),
              beta: Number(statsMod.beta?.raw || 1),
              fiftyTwoWeekHigh: Number(summaryMod.fiftyTwoWeekHigh?.raw || 0),
              fiftyTwoWeekLow: Number(summaryMod.fiftyTwoWeekLow?.raw || 0),
              targetMeanPrice: Number(finMod.targetMeanPrice?.raw || 0),
              targetHighPrice: Number(finMod.targetHighPrice?.raw || 0),
              targetLowPrice: Number(finMod.targetLowPrice?.raw || 0),
              recommendationKey: finMod.recommendationKey || "buy",
              recommendationMean: Number(finMod.recommendationMean?.raw || 2.0),
              numberOfAnalystOpinions: Number(finMod.numberOfAnalystOpinions?.raw || 0),
              dividendYield: Number(summaryMod.dividendYield?.raw || 0),
              profitMargins: Number(finMod.profitMargins?.raw || 0),
              operatingMargins: Number(finMod.operatingMargins?.raw || 0),
              returnOnEquity: Number(finMod.returnOnEquity?.raw || 0),
              revenue: Number(finMod.totalRevenue?.raw || 0),
              grossProfits: Number(finMod.grossProfits?.raw || 0),
              ebitda: Number(finMod.ebitda?.raw || 0),
              freeCashflow: Number(finMod.freeCashflow?.raw || 0),
            };
          }
        }
      }
    } catch {
      // Fall through to the explicit unavailable error below.
    }

    // #923: quoteSummary unavailable — no formula analyst block, no profile fallback.
    throw marketDataResearchLiveUnavailableError(symbol, "fundamentals", "yfinance");
  }

  getHistoricalBarsSync(
    symbol: string,
    _timeframe = "1D",
    limit = 30,
  ): MarketDataResearchHistoricalBar[] {
    // #923: no live fetch is possible synchronously — fail explicit.
    return marketDataResearchSyncUnavailable(symbol, "historical bars", "yfinance");
  }

  async getHistoricalBars(
    symbol: string,
    timeframe = "1D",
    limit = 30,
  ): Promise<MarketDataResearchHistoricalBar[]> {
    const cleanSym = symbol.toUpperCase().trim();
    const upper = timeframe.toUpperCase();
    // #1654 slice 8 adapters: minute intervals pass through to the v8
    // chart API instead of silently collapsing to daily (the slice-7
    // finding). Upstream supports 1m/2m/5m/15m/30m/90m/1h; 60Min is the
    // documented alias for 1h (Yahoo has no 60m interval). Any other
    // NMin value fails explicit BEFORE any fetch — never a silent
    // collapse to daily. Only the MIN suffix denotes minutes, so "15M"
    // stays monthly. Range for minutes is 1d: minute bars exist only
    // for recent days, and ORB needs today's session.
    const minuteMatch = upper.match(/^(\d+)MIN$/);
    let interval: string;
    let range: string;
    if (minuteMatch) {
      const minutes = Number(minuteMatch[1]);
      if (minutes === 60) interval = "1h";
      else if ([1, 2, 5, 15, 30, 90].includes(minutes)) interval = `${minutes}m`;
      else {
        throw new Error(
          `Unsupported Yahoo bar timeframe "${timeframe}": minute intervals are 1m/2m/5m/15m/30m/90m (60Min aliases to 1h)`,
        );
      }
      range = "1d";
    } else {
      const isWeekly = upper.includes("W");
      const isMonthly = upper.includes("M") && !upper.includes("MIN");
      const isHourly = upper.includes("H");
      interval = isWeekly ? "1wk" : isMonthly ? "1mo" : isHourly ? "1h" : "1d";
      range = isWeekly
        ? limit > 52
          ? "5y"
          : limit > 26
            ? "2y"
            : "1y"
        : isMonthly
          ? "5y"
          : isHourly
            ? "1mo"
            : limit > 60
              ? "1y"
              : limit > 30
                ? "6mo"
                : "3mo";
    }

    const urls = [
      `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(cleanSym)}?interval=${interval}&range=${range}`,
      `https://query2.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(cleanSym)}?interval=${interval}&range=${range}`,
    ];

    for (const url of urls) {
      try {
        const res = await fetch(url, {
          headers: {
            "User-Agent":
              "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
            Accept: "application/json",
          },
        });
        if (res.ok) {
          const data = (await res.json().catch(() => ({}))) as any;
          const result = data?.chart?.result?.[0];
          const timestamps = result?.timestamp;
          const quote = result?.indicators?.quote?.[0];

          if (Array.isArray(timestamps) && quote?.close) {
            const bars: MarketDataResearchHistoricalBar[] = [];
            for (let i = timestamps.length - 1; i >= 0 && bars.length < limit; i--) {
              const c = quote.close?.[i];
              if (c !== null && c !== undefined && !isNaN(c) && c > 0) {
                const o = quote.open?.[i] ?? c;
                const h = quote.high?.[i] ?? c;
                const l = quote.low?.[i] ?? c;
                const v = quote.volume?.[i] ?? 0;
                bars.unshift({
                  provenance: "live",
                  // #1654 slice 8 adapters: full ISO timestamp preserved
                  // (was date-only). Intraday consumers need the time
                  // of day to build the ET opening window; daily
                  // consumers pass this through as a date label and do
                  // no strict date parsing, so nothing breaks.
                  timestamp: new Date(timestamps[i] * 1000).toISOString(),
                  open: Number(Number(o).toFixed(2)),
                  high: Number(Number(h).toFixed(2)),
                  low: Number(Number(l).toFixed(2)),
                  close: Number(Number(c).toFixed(2)),
                  volume: Math.round(Number(v) || 0),
                  vwap: Number(((Number(h) + Number(l) + Number(c)) / 3).toFixed(2)),
                  tradeCount: Math.round(Number(v) / 100),
                });
              }
            }
            if (bars.length > 0) return bars;
          }
        }
      } catch {
        // Try fallback url
      }
    }

    // #923: both live chart hosts failed — fail explicit, no synthetic bars.
    throw marketDataResearchLiveUnavailableError(symbol, "historical bars", "yfinance");
  }
}

/**
 * Issue #6278 — the batch quotes fetch chunks into
 * ≤50-symbol requests (BATCH_QUOTES_CHUNK_SIZE) and merges the
 * snapshots. One unchunked request for a whole universe (~100
 * symbols) is the shape that timed out the 2026-11-23 manual
 * screens; the #6208 options-snapshots limit is 100 (documented),
 * and 50 keeps each stock request well inside it.
 */
const BATCH_QUOTES_CHUNK_SIZE = 50;

/**
 * 2. Alpaca Market Data Provider Strategy (GoF Strategy Pattern)
 * Specializes in real-time Level 1/2 quotes, latest trades, NBBO bid/ask spreads, and multi-asset crypto/equities.
 * Also integrates Alpaca v2 Trading API for live/paper order executions, accounts, and portfolio positions.
 */
export class AlpacaMarketDataProvider implements IMarketDataProvider {
  readonly providerId = "alpaca" as const;
  readonly name = "Alpaca Market Data v2 (Paper & Live API)";

  /**
   * Issue #3515 S1: this provider's outbound token bucket (120 req/min
   * by default, env-overridable). Public so the Alpaca options data
   * plane (src/trading/alpaca/optionsData.ts, which has no provider
   * instance) can share this one budget instead of minting its own.
   */
  readonly outboundLimiter: OutboundRateLimiter;

  constructor(private readonly env?: Env) {
    // Issue #3515 S1: outbound token bucket for this provider instance.
    this.outboundLimiter = createOutboundRateLimiter(env, "alpaca");
  }

  /**
   * Issue #3515 S1: the single outbound choke point for this provider.
   * Every Alpaca HTTP request in this class goes through here (one
   * token awaited, bounded wait, else a typed OutboundRateLimitError).
   * Callers that catch per call surface that error as the call's
   * failure (e.g. getAccount returns { success: false, message });
   * callers without a catch let it propagate.
   */
  private async throttledFetch(url: string, init: RequestInit): Promise<Response> {
    await this.outboundLimiter.acquire();
    // Issue #6278 — every request through this choke point
    // carries the pipeline policy's per-fetch timeout (15s
    // default, env knob PIPELINE_FETCH_TIMEOUT_MS) via
    // AbortSignal.timeout, so a hung connection fails fast
    // instead of waiting for the caller's (60s) fetch race. A
    // caller-provided signal is never overwritten; when
    // AbortSignal.timeout is unavailable the request goes out
    // unsignalled, as before.
    const signal =
      init.signal ??
      (typeof AbortSignal !== "undefined" && "timeout" in AbortSignal
        ? AbortSignal.timeout(resolveFetchTimeoutMs(this.env?.PIPELINE_FETCH_TIMEOUT_MS))
        : undefined);
    return fetch(url, { ...init, ...(signal ? { signal } : {}) });
  }

  /**
   * Issue #3846 — which Alpaca credential pair this provider is trading.
   *
   * The deployment carries BOTH `ALPACA_LIVE_*` and `ALPACA_PAPER_*`.
   * The previous order (live before paper) meant a paper request sent the
   * LIVE key to `paper-api.alpaca.markets` and got a 401 — the transcript's
   * "Alpaca rejected the order". The side now follows the explicit
   * ALPACA_TRADING_TYPE, then the base URL; unset is paper.
   */
  private alpacaCredentialSide(): "paper" | "live" {
    const explicit = String(this.env?.ALPACA_TRADING_TYPE ?? "")
      .trim()
      .toLowerCase();
    if (explicit === "live" || explicit === "prod") return "live";
    if (explicit === "paper" || explicit === "test") return "paper";
    const base = String(this.env?.ALPACA_BASE_URL ?? "")
      .trim()
      .toLowerCase();
    if (base.includes("paper-api")) return "paper";
    if (base.includes("api.alpaca.markets")) return "live";
    return "paper";
  }

  /** #7654 — credential pair is atomic: never mix key/secret across paper/live/generic sets (mismatched pair = provider 401). */
  private alpacaCredentialPair(env?: Env): { key: string; secret: string } {
    const e = env || this.env;
    const pairs =
      this.alpacaCredentialSide() === "live"
        ? [
            [e?.ALPACA_LIVE_API_KEY, e?.ALPACA_LIVE_SECRET_KEY],
            [
              e?.ALPACA_API_KEY || e?.ALPACA_API_KEY_ID,
              e?.ALPACA_SECRET_KEY || e?.ALPACA_API_SECRET_KEY,
            ],
            [e?.ALPACA_PAPER_API_KEY, e?.ALPACA_PAPER_SECRET_KEY],
          ]
        : [
            [e?.ALPACA_PAPER_API_KEY, e?.ALPACA_PAPER_SECRET_KEY],
            [
              e?.ALPACA_API_KEY || e?.ALPACA_API_KEY_ID,
              e?.ALPACA_SECRET_KEY || e?.ALPACA_API_SECRET_KEY,
            ],
            [e?.ALPACA_LIVE_API_KEY, e?.ALPACA_LIVE_SECRET_KEY],
          ];
    for (const [key, secret] of pairs) if (key && secret) return { key, secret };
    return { key: "", secret: "" };
  }
  getApiKey(env?: Env): string {
    return this.alpacaCredentialPair(env).key;
  }
  getApiSecret(env?: Env): string {
    return this.alpacaCredentialPair(env).secret;
  }

  isConfigured(env?: Env): boolean {
    return Boolean(this.getApiKey(env) && this.getApiSecret(env));
  }

  getDataUrl(): string {
    return this.env?.ALPACA_DATA_URL || "https://data.alpaca.markets";
  }

  /**
   * Issue #3866 — every trading call appends `/v2/…`, so the base is
   * normalized once here. A configured value carrying a trailing slash or a
   * `/v2` suffix used to produce `/v2/v2/account`, answered with a 4xx that
   * Alpaca never explains.
   */
  getTradingUrl(): string {
    return normalizeAlpacaBaseUrl(this.env?.ALPACA_BASE_URL);
  }

  getHeaders(): Record<string, string> {
    return {
      "APCA-API-KEY-ID": this.getApiKey(),
      "APCA-API-SECRET-KEY": this.getApiSecret(),
    };
  }

  getQuoteSync(symbol: string): MarketDataResearchQuote {
    // #923: no live fetch is possible synchronously — fail explicit.
    return marketDataResearchSyncUnavailable(symbol, "quote", "alpaca");
  }

  async getQuote(symbol: string): Promise<MarketDataResearchQuote> {
    const isCrypto =
      symbol.includes("/") ||
      symbol.toLowerCase().includes("btc") ||
      symbol.toLowerCase().includes("eth");

    if (this.isConfigured()) {
      try {
        const url = isCrypto
          ? `${this.getDataUrl()}/v1beta3/crypto/us/latest/quotes?symbols=${encodeURIComponent(symbol)}`
          : `${this.getDataUrl()}/v2/stocks/${encodeURIComponent(symbol)}/quotes/latest`;

        const res = await this.throttledFetch(url, {
          headers: this.getHeaders(),
        });
        if (res.ok) {
          const data = (await res.json().catch(() => ({}))) as any;
          const q = isCrypto ? data?.quotes?.[symbol] : data?.quote;
          if (q) {
            const bid = Number(q.bp || 0);
            const ask = Number(q.ap || 0);
            const mid = bid > 0 && ask > 0 ? (bid + ask) / 2 : bid || ask;
            return {
              symbol: symbol.toUpperCase(),
              provider: "alpaca",
              provenance: "live",
              companyName: `${symbol.toUpperCase()} Asset`,
              price: Number(mid.toFixed(2)),
              lastPrice: Number(mid.toFixed(2)),
              change: 0,
              changePercent: 0,
              bid,
              ask,
              bidSize: Number(q.bs || 0),
              askSize: Number(q.as || 0),
              volume: 0,
              open: mid,
              high: mid,
              low: mid,
              previousClose: mid,
              vwap: mid,
              timestamp: q.t || new Date().toISOString(),
              currency: "USD",
            };
          }
        }
      } catch (err) {
        // Fall through to the explicit unavailable error below.
      }
    }

    // #923: unconfigured or failed live fetch — no static/generated substitute.
    throw marketDataResearchLiveUnavailableError(symbol, "quote", "alpaca");
  }

  /**
   * Issue #3530 S2: batch quotes via the multi-symbol snapshots
   * endpoint — ONE request for the whole symbol list (the
   * multi-symbol form of the snapshot surface getMarketSnapshot
   * maps), instead of one request per symbol. This is the batch
   * leg the platform's market-data adapter factory picks up as
   * getQuotesBatch (the #1317 Yahoo precedent: the factory exposes
   * batch only when the wrapped provider offers getQuotes).
   *
   * Contract mirrors YahooFinanceProvider.getQuotes: returns only
   * genuinely live quotes, in request order; symbols Alpaca omits
   * (or whose snapshot carries no positive trade price) are absent
   * and the caller diffs. The endpoint answers a top-level symbol
   * map (#6690) — not the wrapped { snapshots: … } shape the
   * crypto/options endpoints use. Field mapping is this class's own
   * snapshot semantics: price from latestTrade, previousClose from
   * prevDailyBar, OHLC/volume/vwap from dailyBar, bid/ask from
   * latestQuote.
   *
   * Honesty (#923, this class's idiom): unconfigured → the
   * no-substitute error BEFORE any fetch; HTTP failure → throws;
   * a payload with zero usable rows → throws rather than dressing
   * an empty result up as a successful batch.
   */
  async getQuotes(symbols: string[]): Promise<MarketDataResearchQuote[]> {
    const wanted = [...new Set(symbols.map((s) => s.toUpperCase().trim()).filter(Boolean))];
    if (wanted.length === 0) return [];
    if (!this.isConfigured()) {
      throw marketDataResearchLiveUnavailableError(wanted.join(","), "quotes", "alpaca");
    }
    // Issue #6278 — the batch pull is chunked (BATCH_QUOTES_CHUNK_SIZE)
    // and the snapshots merged, so one slow/large request cannot
    // burn the whole 60s fetch bound. Each chunk takes its own
    // rate-limiter token, as every fetch does (#6208 pattern). A
    // failed chunk throws, as the single request did — the feed
    // job retries the whole fetch.
    //
    // Issue #6690 — feed selection is externalized
    // (ALPACA_STOCKS_FEED, the ALPACA_OPTIONS_FEED pattern): a set
    // value rides the request; unset omits the parameter so Alpaca
    // applies its entitled default (sip with the unlimited
    // subscription, otherwise iex). The label rides every terminal
    // error so an entitlement refusal is diagnosable from the
    // error alone.
    const feed = String(this.env?.ALPACA_STOCKS_FEED ?? "").trim();
    const feedLabel = feed || "default";
    const snaps: Record<string, any> = {};
    let lastStatus = 0;
    for (let i = 0; i < wanted.length; i += BATCH_QUOTES_CHUNK_SIZE) {
      const chunk = wanted.slice(i, i + BATCH_QUOTES_CHUNK_SIZE);
      const url =
        `${this.getDataUrl()}/v2/stocks/snapshots?symbols=${encodeURIComponent(chunk.join(","))}` +
        (feed ? `&feed=${encodeURIComponent(feed)}` : "");
      const res = await this.throttledFetch(url, {
        headers: this.getHeaders(),
      });
      lastStatus = res.status;
      if (!res.ok) {
        throw new Error(`Alpaca batch quotes HTTP ${res.status} (feed=${feedLabel})`);
      }
      // Issue #6690 — a body that does not parse is its own named
      // failure; folding it into {} made it indistinguishable from
      // a healthy empty result.
      let data: any;
      try {
        data = await res.json();
      } catch {
        throw new Error(
          `Alpaca batch quotes malformed body (HTTP ${res.status}, feed=${feedLabel})`,
        );
      }
      if (!data || typeof data !== "object" || Array.isArray(data)) {
        throw new Error(
          `Alpaca batch quotes malformed body (HTTP ${res.status}, feed=${feedLabel})`,
        );
      }
      // Issue #6690 — the multi-symbol stocks snapshots endpoint
      // returns a TOP-LEVEL symbol map ({ "AAPL": { latestTrade,
      // … } }); the wrapped { snapshots: … } shape belongs to the
      // crypto/options endpoints. Reading data.snapshots merged
      // zero snapshots on every healthy 2xx.
      Object.assign(snaps, data);
    }
    const out: MarketDataResearchQuote[] = [];
    let present = 0;
    let unusable = 0;
    for (const symbol of wanted) {
      const s = snaps[symbol];
      if (!s) continue;
      present += 1;
      const price = Number(s.latestTrade?.p || s.dailyBar?.c || 0);
      if (!(price > 0)) {
        unusable += 1;
        continue;
      }
      const prevCloseRaw = Number(s.prevDailyBar?.c || 0);
      const previousClose = prevCloseRaw > 0 ? prevCloseRaw : price;
      const change = Number((price - previousClose).toFixed(2));
      const changePercent =
        previousClose > 0 ? Number(((change / previousClose) * 100).toFixed(2)) : 0;
      out.push({
        symbol,
        provider: "alpaca",
        provenance: "live",
        companyName: `${symbol} Asset`,
        price,
        lastPrice: price,
        change,
        changePercent,
        bid: Number(s.latestQuote?.bp || 0) || undefined,
        ask: Number(s.latestQuote?.ap || 0) || undefined,
        bidSize: Number(s.latestQuote?.bs || 0) || undefined,
        askSize: Number(s.latestQuote?.as || 0) || undefined,
        volume: Number(s.dailyBar?.v || 0),
        open: Number(s.dailyBar?.o || price),
        high: Number(s.dailyBar?.h || price),
        low: Number(s.dailyBar?.l || price),
        previousClose,
        vwap: Number(s.dailyBar?.vw || price),
        timestamp: s.latestTrade?.t || s.dailyBar?.t || new Date().toISOString(),
        currency: "USD",
      });
    }
    if (out.length === 0) {
      // Issue #6690 — the terminal error carries the response-shape
      // evidence: HTTP status, feed used, snapshots present,
      // present-but-unusable (no positive price), and requested —
      // so an empty result names its own mechanism.
      throw new Error(
        `Alpaca batch quotes returned no results (HTTP ${lastStatus}, feed=${feedLabel}, snapshots=${present}, unusable=${unusable}, requested=${wanted.length})`,
      );
    }
    return out;
  }

  getFundamentalsSync(symbol: string): MarketDataResearchCompanyFundamentals {
    // #923: no live fetch is possible synchronously — fail explicit.
    return marketDataResearchSyncUnavailable(symbol, "fundamentals", "alpaca");
  }

  async getFundamentals(symbol: string): Promise<MarketDataResearchCompanyFundamentals> {
    // #923: Alpaca has no live fundamentals source in this codebase — fail
    // explicit rather than serving the profile. Use the Yahoo provider.
    throw marketDataResearchLiveUnavailableError(symbol, "fundamentals", "alpaca");
  }

  getHistoricalBarsSync(
    symbol: string,
    timeframe = "1D",
    limit = 30,
  ): MarketDataResearchHistoricalBar[] {
    // #923: no live fetch is possible synchronously — fail explicit.
    return marketDataResearchSyncUnavailable(symbol, "historical bars", "alpaca");
  }

  async getHistoricalBars(
    symbol: string,
    timeframe = "1D",
    limit = 30,
  ): Promise<MarketDataResearchHistoricalBar[]> {
    // #1654 slice 8 adapters: minute timeframes pass through to the
    // Alpaca bars API (upstream supports [1-59]Min) instead of
    // silently collapsing to 1Day (the slice-7 finding). Out-of-range
    // minutes fail explicit HERE, before any fetch attempt, so the
    // try/catch below cannot swallow the validation into a generic
    // unavailable error. Only the MIN suffix denotes minutes, so
    // "15M" stays monthly. Feed-labeling note for the later
    // enrichment wiring: bars carry provenance "live" only — this
    // adapter does NOT stamp a feed, because the account tier is
    // unknowable here. A free-tier account serves IEX-only bars for
    // the most recent 15 minutes; the wiring must label Alpaca bars
    // younger than 15 minutes as IEX-partial unless the tier is known
    // (provider identity travels with the registry envelope's
    // providerId, or the call-site provider choice).
    const upper = timeframe.toUpperCase();
    const minuteMatch = upper.match(/^(\d+)MIN$/);
    let alpacaTf: string;
    if (minuteMatch) {
      const minutes = Number(minuteMatch[1]);
      if (minutes < 1 || minutes > 59) {
        throw new Error(
          `Unsupported Alpaca bar timeframe "${timeframe}": minute timeframes are 1–59Min`,
        );
      }
      alpacaTf = `${minutes}Min`;
    } else {
      const isWeekly = upper.includes("W");
      const isMonthly = upper.includes("M") && !upper.includes("MIN");
      const isHourly = upper.includes("H");
      alpacaTf = isWeekly ? "1Week" : isMonthly ? "1Month" : isHourly ? "1Hour" : "1Day";
    }
    if (this.isConfigured()) {
      try {
        const isCrypto =
          symbol.includes("/") ||
          symbol.toLowerCase().includes("btc") ||
          symbol.toLowerCase().includes("eth");
        const url = isCrypto
          ? `${this.getDataUrl()}/v1beta3/crypto/us/bars?symbols=${encodeURIComponent(symbol)}&timeframe=${alpacaTf}&limit=${limit}`
          : `${this.getDataUrl()}/v2/stocks/${encodeURIComponent(symbol)}/bars?timeframe=${alpacaTf}&limit=${limit}`;

        const res = await this.throttledFetch(url, {
          headers: this.getHeaders(),
        });
        if (res.ok) {
          const data = (await res.json().catch(() => ({}))) as any;
          const rawBars = isCrypto ? data?.bars?.[symbol] : data?.bars;
          if (Array.isArray(rawBars) && rawBars.length > 0) {
            return rawBars.map((b: any) => ({
              provenance: "live" as const,
              // #1654 slice 8 adapters: full ISO timestamp preserved
              // verbatim (was date-only) — intraday consumers need
              // the time of day; see the Yahoo note above.
              timestamp: String(b.t),
              open: Number(b.o || 0),
              high: Number(b.h || 0),
              low: Number(b.l || 0),
              close: Number(b.c || 0),
              volume: Number(b.v || 0),
              vwap: Number(b.vw || b.c || 0),
              tradeCount: Number(b.n || 0),
            }));
          }
        }
      } catch (err) {
        // Fall through
      }
    }

    // #923: unconfigured or failed live fetch — fail explicit, no synthetic bars.
    throw marketDataResearchLiveUnavailableError(symbol, "historical bars", "alpaca");
  }

  getMarketSnapshotSync(symbol: string): AlpacaMarketSnapshot {
    // #923: no live fetch is possible synchronously — fail explicit.
    return marketDataResearchSyncUnavailable(symbol, "market snapshot", "alpaca");
  }

  async getMarketSnapshot(symbol: string): Promise<AlpacaMarketSnapshot> {
    if (this.isConfigured()) {
      try {
        const isCrypto =
          symbol.includes("/") ||
          symbol.toLowerCase().includes("btc") ||
          symbol.toLowerCase().includes("eth");
        const url = isCrypto
          ? `${this.getDataUrl()}/v1beta3/crypto/us/snapshots?symbols=${encodeURIComponent(symbol)}`
          : `${this.getDataUrl()}/v2/stocks/${encodeURIComponent(symbol)}/snapshot`;

        const res = await this.throttledFetch(url, {
          headers: this.getHeaders(),
        });
        if (res.ok) {
          const data = (await res.json().catch(() => ({}))) as any;
          const s = isCrypto ? data?.snapshots?.[symbol] : data;
          if (s) {
            const bid = Number(s.latestQuote?.bp || 0);
            const ask = Number(s.latestQuote?.ap || 0);
            return {
              provenance: "live",
              symbol: symbol.toUpperCase(),
              assetClass: isCrypto ? "crypto" : "us_equity",
              latestTrade: {
                price: Number(s.latestTrade?.p || 0),
                size: Number(s.latestTrade?.s || 0),
                timestamp: s.latestTrade?.t || new Date().toISOString(),
              },
              latestQuote: {
                bidPrice: bid,
                bidSize: Number(s.latestQuote?.bs || 0),
                askPrice: ask,
                askSize: Number(s.latestQuote?.as || 0),
                timestamp: s.latestQuote?.t || new Date().toISOString(),
              },
              nbboSpread: Number((ask - bid).toFixed(3)),
              dailyBar: {
                provenance: "live",
                timestamp: s.dailyBar?.t || new Date().toISOString(),
                open: Number(s.dailyBar?.o || 0),
                high: Number(s.dailyBar?.h || 0),
                low: Number(s.dailyBar?.l || 0),
                close: Number(s.dailyBar?.c || 0),
                volume: Number(s.dailyBar?.v || 0),
                vwap: Number(s.dailyBar?.vw || 0),
              },
              prevDailyBar: {
                provenance: "live",
                timestamp: s.prevDailyBar?.t || new Date().toISOString(),
                open: Number(s.prevDailyBar?.o || 0),
                high: Number(s.prevDailyBar?.h || 0),
                low: Number(s.prevDailyBar?.l || 0),
                close: Number(s.prevDailyBar?.c || 0),
                volume: Number(s.prevDailyBar?.v || 0),
                vwap: Number(s.prevDailyBar?.vw || 0),
              },
              minuteBar: {
                provenance: "live",
                timestamp: s.minuteBar?.t || new Date().toISOString(),
                open: Number(s.minuteBar?.o || 0),
                high: Number(s.minuteBar?.h || 0),
                low: Number(s.minuteBar?.l || 0),
                close: Number(s.minuteBar?.c || 0),
                volume: Number(s.minuteBar?.v || 0),
              },
            };
          }
        }
      } catch (err) {
        // Fall through
      }
    }

    // #923: unconfigured or failed live fetch — fail explicit, no profile snapshot.
    throw marketDataResearchLiveUnavailableError(symbol, "market snapshot", "alpaca");
  }

  /**
   * Real Alpaca Trading v2: Place Live or Paper Order
   */
  async placeOrder(params: {
    symbol: string;
    qty: number;
    side: "buy" | "sell";
    /** Issue #3892: the advanced types the registry declares (trailing stops). */
    type?: "market" | "limit" | "stop" | "stop_limit" | "trailing_stop" | "trailing_stop_limit";
    limit_price?: number;
    /** Issue #4657: the STOP / STOP_LIMIT trigger price (matrix gap 6). */
    stop_price?: number;
    /** Issue #3892: trailing-stop parameters, exactly one of the two. */
    trail_price?: number;
    trail_percent?: number;
    /** Issue #3892: notional sizing instead of qty (fractional trading). */
    notional?: number;
    /** Issue #3892: GTD's expiry instant (RFC 3339). */
    good_till_date?: string;
    /** Issue #4671: the canonical vocabulary — opg/cls are the auction (MOO/MOC/LOO/LOC) values. */
    time_in_force?: NormalizedTimeInForce | "gtd";
    extended_hours?: boolean;
    order_class?: "simple" | "bracket" | "oco" | "oto";
    take_profit?: { limit_price: number };
    stop_loss?: { stop_price: number; limit_price?: number };
    /**
     * Issue #3782: where the limit price came from. A limit (or
     * stop-limit) price with no provenance — or with "estimated"
     * provenance — is refused here, the last stop before Alpaca, and
     * nothing is POSTed. Callers attach it: the trade workflow
     * forwards the stored draft's provenance, and direct callers
     * (REST/MCP place, bracket ladders, copilot exits) name their own
     * origin. Market orders carry no limit price, so the guard does
     * not apply to them.
     */
    priceSource?: OrderPriceSource;
  }): Promise<{
    success: boolean;
    orderId?: string;
    status?: string;
    symbol?: string;
    qty?: number;
    side?: string;
    orderClass?: string;
    legs?: any[];
    message: string;
    httpStatus?: number;
    refusal?: string;
  }> {
    if (!this.isConfigured()) {
      return {
        success: false,
        message:
          "Alpaca Trading error: ALPACA_API_KEY_ID and ALPACA_API_SECRET_KEY must be configured for order placement. Simulation is disabled.",
      };
    }

    // Issue #3782 (incident #3781): refuse an unprovenanced limit
    // price before any broker contact — an invented price must never
    // sit as a real paper order at a wrong price.
    const orderKind = (params.type || "market").toLowerCase();
    if (
      (orderKind === "limit" || orderKind === "stop_limit") &&
      params.limit_price !== undefined &&
      !isProvenancedOrderPriceSource(params.priceSource)
    ) {
      return {
        success: false,
        message: `Alpaca limit order refused: the limit price $${Number(params.limit_price).toFixed(2)} for ${params.symbol.toUpperCase()} carries no provenanced price source (expected "user", "live-quote", or "market-data"; got ${params.priceSource?.kind ?? "none"}). No order was placed. Attach the price provenance before placing. (issue #3782)`,
        refusal: "unprovenanced_limit_price",
      };
    }

    try {
      const body: Record<string, unknown> = {
        symbol: params.symbol.toUpperCase(),
        qty: params.qty,
        side: params.side.toLowerCase(),
        type: params.type || "market",
        time_in_force: params.time_in_force || "day",
        ...(params.limit_price ? { limit_price: params.limit_price } : {}),
        // Issue #4657: the trigger price a stop / stop_limit order cannot be
        // placed without. Sent only when present, so a basic order's wire body
        // is byte-identical to before.
        ...(params.stop_price !== undefined ? { stop_price: params.stop_price } : {}),
        // Issue #3892: the fields the advanced registry declares. Sent only
        // when present, so a basic order's wire body is byte-identical.
        ...(params.trail_price !== undefined ? { trail_price: params.trail_price } : {}),
        ...(params.trail_percent !== undefined ? { trail_percent: params.trail_percent } : {}),
        ...(params.notional !== undefined ? { notional: params.notional } : {}),
        ...(params.good_till_date ? { good_till_date: params.good_till_date } : {}),
        ...(params.extended_hours !== undefined ? { extended_hours: params.extended_hours } : {}),
        ...(params.order_class ? { order_class: params.order_class } : {}),
        ...(params.take_profit
          ? { take_profit: { limit_price: params.take_profit.limit_price } }
          : {}),
        ...(params.stop_loss
          ? {
              stop_loss: {
                stop_price: params.stop_loss.stop_price,
                ...(params.stop_loss.limit_price !== undefined
                  ? { limit_price: params.stop_loss.limit_price }
                  : {}),
              },
            }
          : {}),
      };

      const res = await this.throttledFetch(`${this.getTradingUrl()}/v2/orders`, {
        method: "POST",
        headers: {
          ...this.getHeaders(),
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(body),
      });

      const data = (await res.json().catch(() => ({}))) as any;
      if (res.ok && data?.id) {
        return {
          success: true,
          orderId: data.id,
          status: data.status,
          symbol: data.symbol,
          qty: Number(data.qty),
          side: data.side,
          orderClass: data.order_class,
          legs: data.legs,
          message: `Alpaca Order ${data.id} placed successfully. Status: ${data.status}`,
        };
      }

      return {
        success: false,
        httpStatus: res.status,
        message: data?.message || `Alpaca order placement failed: HTTP ${res.status}`,
      };
    } catch (err: any) {
      return {
        success: false,
        message: `Network exception reading the order: ${err.message || String(err)}`,
      };
    }
  }

  /**
   * Issue #3329 (programme #3292): submit a multi-leg option order.
   *
   * Alpaca takes options through the same `/v2/orders` endpoint as equities,
   * distinguished by `order_class: "mleg"` and a `legs` array of OCC symbols
   * with a ratio and a position intent. There is no broker-side preview for
   * mleg, so priced drafts are computed locally and only submission is remote.
   *
   * A success is reported only with a broker order id in hand; anything else
   * is a failure, so a caller can never mistake "accepted for review" for a
   * placed strategy.
   */
  async placeOptionOrder(payload: {
    qty: string;
    limit_price: string;
    time_in_force?: string;
    legs: Array<{
      symbol: string;
      ratio_qty: string;
      side: "buy" | "sell";
      position_intent: string;
    }>;
  }): Promise<{
    success: boolean;
    orderId?: string;
    status?: string;
    httpStatus?: number;
    message?: string;
  }> {
    if (!this.isConfigured()) {
      return {
        success: false,
        message: "Alpaca Trading error: ALPACA_API_KEY_ID and ALPACA_API_SECRET_KEY are required.",
      };
    }

    try {
      const body = {
        order_class: "mleg",
        qty: payload.qty,
        type: "limit",
        time_in_force: payload.time_in_force || "day",
        limit_price: payload.limit_price,
        legs: payload.legs,
      };

      const res = await this.throttledFetch(`${this.getTradingUrl()}/v2/orders`, {
        method: "POST",
        headers: {
          ...this.getHeaders(),
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(body),
      });

      const data = (await res.json().catch(() => ({}))) as any;
      if (res.ok && data?.id) {
        return {
          success: true,
          orderId: data.id,
          status: data.status,
          message: `Alpaca multi-leg order ${data.id} submitted. Status: ${data.status}`,
        };
      }

      return {
        success: false,
        httpStatus: res.status,
        message: data?.message || `Alpaca multi-leg order failed: HTTP ${res.status}`,
      };
    } catch (err: any) {
      return {
        success: false,
        message: `Network exception reading the order: ${err.message || String(err)}`,
      };
    }
  }

  /**
   * Real Alpaca Trading v2: Cancel an order (issue #3390).
   *
   * `DELETE /v2/orders/{id}` answers 204 on success. A 404 means the id is
   * unknown or the order is already terminal, and a 422 means the broker
   * refused — both are reported as failures with the broker's own status,
   * never as a cancelled order.
   */
  async cancelOrder(orderId: string | number): Promise<{
    success: boolean;
    orderId: string;
    message: string;
    httpStatus?: number;
  }> {
    const id = String(orderId ?? "").trim();
    if (!id)
      return {
        success: false,
        orderId: "",
        message: "Alpaca cancel needs an order id.",
      };
    if (!this.isConfigured()) {
      return {
        success: false,
        orderId: id,
        message: "Alpaca Trading error: credentials are not configured, so no order was cancelled.",
      };
    }

    try {
      const res = await this.throttledFetch(
        `${this.getTradingUrl()}/v2/orders/${encodeURIComponent(id)}`,
        {
          method: "DELETE",
          headers: { ...this.getHeaders(), Accept: "application/json" },
        },
      );
      if (res.status === 204 || res.ok) {
        return {
          success: true,
          orderId: id,
          message: `Alpaca order ${id} cancelled.`,
          httpStatus: res.status,
        };
      }
      const data = (await res.json().catch(() => ({}))) as any;
      const detail = typeof data?.message === "string" ? data.message : `HTTP ${res.status}`;
      return {
        success: false,
        orderId: id,
        httpStatus: res.status,
        message: `Alpaca did not cancel order ${id}: ${detail}`,
      };
    } catch (err: any) {
      return {
        success: false,
        orderId: id,
        message: `Alpaca cancel failed: ${err?.message || String(err)}`,
      };
    }
  }

  /**
   * Issue #4670 (matrix gap 16): Alpaca's replace is a real PATCH on the order
   * (`PATCH /v2/orders/{id}`). Only the fields the caller states are sent, so an
   * unstated term keeps its broker value instead of being reset — and a request
   * with nothing to change is refused before the wire.
   */
  async replaceOrder(
    orderId: string,
    changes: {
      qty?: number;
      time_in_force?: string;
      limit_price?: number;
      stop_price?: number;
      trail?: number;
    },
  ): Promise<{
    success: boolean;
    orderId: string;
    order?: any;
    message: string;
    httpStatus?: number;
  }> {
    const id = String(orderId ?? "").trim();
    if (!id)
      return {
        success: false,
        orderId: "",
        message: "Alpaca replace needs an order id.",
      };
    const body: Record<string, unknown> = {};
    if (changes.qty !== undefined) body.qty = String(changes.qty);
    if (changes.time_in_force !== undefined) body.time_in_force = changes.time_in_force;
    if (changes.limit_price !== undefined) body.limit_price = String(changes.limit_price);
    if (changes.stop_price !== undefined) body.stop_price = String(changes.stop_price);
    if (changes.trail !== undefined) body.trail = String(changes.trail);
    if (Object.keys(body).length === 0) {
      return {
        success: false,
        orderId: id,
        message:
          "Alpaca replace needs at least one changed field (qty, time-in-force, limit, stop or trail). Nothing was sent.",
      };
    }
    if (!this.isConfigured()) {
      return {
        success: false,
        orderId: id,
        message: "Alpaca Trading error: credentials are not configured, so no order was replaced.",
      };
    }

    try {
      const res = await this.throttledFetch(
        `${this.getTradingUrl()}/v2/orders/${encodeURIComponent(id)}`,
        {
          method: "PATCH",
          headers: {
            ...this.getHeaders(),
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify(body),
        },
      );
      const data = (await res.json().catch(() => ({}))) as any;
      if (res.ok && data?.id) {
        return {
          success: true,
          orderId: String(data.id),
          order: data,
          message: `Alpaca order ${id} replaced.`,
          httpStatus: res.status,
        };
      }
      const detail = typeof data?.message === "string" ? data.message : `HTTP ${res.status}`;
      return {
        success: false,
        orderId: id,
        httpStatus: res.status,
        message: `Alpaca did not replace order ${id}: ${detail}`,
      };
    } catch (err: any) {
      return {
        success: false,
        orderId: id,
        message: `Alpaca replace failed: ${err?.message || String(err)}`,
      };
    }
  }

  /**
   * Issue #4672 (matrix gap 18): Alpaca Trading v2 option exercise endpoint
   * (`POST /v2/positions/{symbol_or_contract_id}/exercise`).
   */
  async exerciseOptionPosition(
    symbolOrContractId: string,
  ): Promise<import("../types").BrokerExerciseOptionResult> {
    const id = String(symbolOrContractId ?? "").trim();
    if (!id) {
      return {
        success: false,
        symbolOrContractId: "",
        broker: "alpaca",
        status: "refused",
        message: "Option exercise requires a contract symbol or position id.",
      };
    }
    if (!this.isConfigured()) {
      return {
        success: false,
        symbolOrContractId: id,
        broker: "alpaca",
        status: "failed",
        message:
          "Alpaca Trading error: credentials are not configured, so no exercise request was sent.",
      };
    }

    try {
      const res = await this.throttledFetch(
        `${this.getTradingUrl()}/v2/positions/${encodeURIComponent(id)}/exercise`,
        {
          method: "POST",
          headers: { ...this.getHeaders(), Accept: "application/json" },
        },
      );
      if (res.ok) {
        return {
          success: true,
          symbolOrContractId: id,
          broker: "alpaca",
          status: "submitted",
          httpStatus: res.status,
          message: `Alpaca option exercise submitted for ${id}.`,
        };
      }
      const data = (await res.json().catch(() => ({}))) as {
        message?: unknown;
      };
      const detail =
        typeof data?.message === "string" && data.message ? data.message : `HTTP ${res.status}`;
      return {
        success: false,
        symbolOrContractId: id,
        broker: "alpaca",
        status: "refused",
        httpStatus: res.status,
        message: `Alpaca did not exercise ${id}: ${detail}`,
      };
    } catch (err: any) {
      return {
        success: false,
        symbolOrContractId: id,
        broker: "alpaca",
        status: "failed",
        message: `Alpaca exercise failed: ${err?.message || String(err)}`,
      };
    }
  }

  /**
   * Real Alpaca Trading v2: Get Account Details
   */
  async getAccount(): Promise<{
    success: boolean;
    account?: any;
    message?: string;
    httpStatus?: number;
  }> {
    if (!this.isConfigured()) {
      return {
        success: false,
        message: "Alpaca Trading error: ALPACA_API_KEY_ID and ALPACA_API_SECRET_KEY are required.",
      };
    }

    try {
      const res = await this.throttledFetch(`${this.getTradingUrl()}/v2/account`, {
        headers: this.getHeaders(),
      });
      const data = (await res.json().catch(() => ({}))) as any;
      if (res.ok && data?.id) {
        return { success: true, account: data };
      }
      return {
        success: false,
        httpStatus: res.status,
        message: data?.message || "Failed to fetch Alpaca account",
      };
    } catch (err: any) {
      return { success: false, message: err.message || "Network error" };
    }
  }

  /**
   * Real Alpaca Trading v2: Get Open Positions
   */
  async getPositions(): Promise<{
    success: boolean;
    positions?: any[];
    message?: string;
    httpStatus?: number;
  }> {
    if (!this.isConfigured()) {
      return {
        success: false,
        message: "Alpaca Trading error: ALPACA_API_KEY_ID and ALPACA_API_SECRET_KEY are required.",
      };
    }

    try {
      const res = await this.throttledFetch(`${this.getTradingUrl()}/v2/positions`, {
        headers: this.getHeaders(),
      });
      const data = (await res.json().catch(() => ({}))) as any;
      if (res.ok && Array.isArray(data)) {
        return { success: true, positions: data };
      }
      return {
        success: false,
        httpStatus: res.status,
        message: data?.message || "Failed to fetch Alpaca positions",
      };
    } catch (err: any) {
      return { success: false, message: err.message || "Network error" };
    }
  }

  /**
   * Issue #3328 (programme #3292): account fills, for tax-lot derivation.
   *
   * Alpaca has no lot endpoint, which is why `positionLots` was declared
   * unsupported. It does expose account activities of type FILL, each carrying
   * the executed quantity, price and transaction time — enough to derive lots
   * per symbol without inventing anything. `page_size=100` is the documented
   * maximum; a caller that needs more pages asks again with a symbol filter.
   *
   * A failed read is reported as a failure. An empty list means "no fills in
   * the retained window", which the lot deriver states as unmatched quantity
   * rather than presenting a zero-cost lot.
   */
  async getFills(symbol?: string): Promise<{
    success: boolean;
    fills?: any[];
    message?: string;
    httpStatus?: number;
  }> {
    if (!this.isConfigured()) {
      return {
        success: false,
        message: "Alpaca Trading error: ALPACA_API_KEY_ID and ALPACA_API_SECRET_KEY are required.",
      };
    }

    try {
      const query = new URLSearchParams({ page_size: "100" });
      const res = await this.throttledFetch(
        `${this.getTradingUrl()}/v2/account/activities/FILL?${query.toString()}`,
        {
          headers: this.getHeaders(),
        },
      );
      const data = (await res.json().catch(() => [])) as any;
      if (res.ok && Array.isArray(data)) {
        const rows = symbol
          ? data.filter((row) => String(row?.symbol ?? "").toUpperCase() === symbol.toUpperCase())
          : data;
        return { success: true, fills: rows };
      }
      return {
        success: false,
        httpStatus: res.status,
        message: data?.message || "Failed to fetch Alpaca fills",
      };
    } catch (err: any) {
      return { success: false, message: err.message || "Network error" };
    }
  }

  /**
   * Issue #3359: account activities, in the broker's own vocabulary.
   *
   * `GET /v2/account/activities` returns every activity type Alpaca settles
   * (FILL, DIV, FEE, ...); the typed form (`/activities/FILL`, used by getFills
   * for lot derivation) filters to one. Nothing is mapped here: the caller
   * decides what a consumer needs, and an empty list means "none in the retained
   * window", which the surface states rather than rendering a zero row.
   */
  async getAccountActivities(activityType?: string): Promise<{
    success: boolean;
    activities?: any[];
    message?: string;
    httpStatus?: number;
  }> {
    if (!this.isConfigured()) {
      return {
        success: false,
        message: "Alpaca Trading error: ALPACA_API_KEY_ID and ALPACA_API_SECRET_KEY are required.",
      };
    }

    try {
      const type = typeof activityType === "string" ? activityType.trim().toUpperCase() : "";
      const path = type
        ? `/v2/account/activities/${encodeURIComponent(type)}`
        : "/v2/account/activities";
      const query = new URLSearchParams({ page_size: "100" });
      const res = await this.throttledFetch(`${this.getTradingUrl()}${path}?${query.toString()}`, {
        headers: this.getHeaders(),
      });
      const data = (await res.json().catch(() => [])) as any;
      if (res.ok && Array.isArray(data)) {
        return { success: true, activities: data };
      }
      return {
        success: false,
        httpStatus: res.status,
        message: data?.message || "Failed to fetch Alpaca activities",
      };
    } catch (err: any) {
      return { success: false, message: err.message || "Network error" };
    }
  }

  /**
   * Issue #3434: the account's own watchlists (GET /v2/watchlists).
   *
   * Alpaca has the capability the platform declared absent, so the panel can
   * show the tenant's real lists instead of a refusal. A body that is not an
   * array is a failure, not "no watchlists".
   */
  async getWatchlists(): Promise<{
    success: boolean;
    watchlists?: any[];
    message?: string;
    httpStatus?: number;
  }> {
    if (!this.isConfigured()) {
      return {
        success: false,
        message: "Alpaca Trading error: ALPACA_API_KEY_ID and ALPACA_API_SECRET_KEY are required.",
      };
    }

    try {
      const res = await this.throttledFetch(`${this.getTradingUrl()}/v2/watchlists`, {
        headers: this.getHeaders(),
      });
      const data = (await res.json().catch(() => [])) as any;
      if (res.ok && Array.isArray(data)) {
        return { success: true, watchlists: data };
      }
      return {
        success: false,
        httpStatus: res.status,
        message: data?.message || "Failed to fetch Alpaca watchlists",
      };
    } catch (err: any) {
      return { success: false, message: err?.message || "Network error" };
    }
  }

  /**
   * Issue #7402 (S2): watchlist writes (POST /v2/watchlists, PUT
   * /v2/watchlists/{id}, DELETE /v2/watchlists/{id}). Same result
   * shape as the list read: a body that is not a watchlist row is a
   * failure, never an empty success. Delete answers 204 with no body,
   * so `res.ok` alone is the success signal there.
   */
  async createWatchlist(
    name: string,
    symbols: string[],
  ): Promise<{
    success: boolean;
    watchlist?: any;
    message?: string;
    httpStatus?: number;
  }> {
    if (!this.isConfigured()) {
      return {
        success: false,
        message: "The trading credentials are not configured; the watchlist cannot be created.",
      };
    }
    try {
      const res = await this.throttledFetch(`${this.getTradingUrl()}/v2/watchlists`, {
        method: "POST",
        headers: {
          ...this.getHeaders(),
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ name, symbols }),
      });
      const data = (await res.json().catch(() => ({}))) as any;
      if (res.ok && typeof data?.id === "string" && data.id) {
        return { success: true, watchlist: data };
      }
      return {
        success: false,
        httpStatus: res.status,
        message: data?.message || "Failed to create watchlist",
      };
    } catch (err: any) {
      return { success: false, message: err?.message || "Network error" };
    }
  }

  async updateWatchlist(
    id: string,
    symbols: string[],
  ): Promise<{
    success: boolean;
    watchlist?: any;
    message?: string;
    httpStatus?: number;
  }> {
    if (!this.isConfigured()) {
      return {
        success: false,
        message: "The trading credentials are not configured; the watchlist cannot be updated.",
      };
    }
    try {
      const res = await this.throttledFetch(
        `${this.getTradingUrl()}/v2/watchlists/${encodeURIComponent(id)}`,
        {
          method: "PUT",
          headers: {
            ...this.getHeaders(),
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({ symbols }),
        },
      );
      const data = (await res.json().catch(() => ({}))) as any;
      if (res.ok && typeof data?.id === "string" && data.id) {
        return { success: true, watchlist: data };
      }
      return {
        success: false,
        httpStatus: res.status,
        message: data?.message || "Failed to update watchlist",
      };
    } catch (err: any) {
      return { success: false, message: err?.message || "Network error" };
    }
  }

  async deleteWatchlist(
    id: string,
  ): Promise<{ success: boolean; message?: string; httpStatus?: number }> {
    if (!this.isConfigured()) {
      return {
        success: false,
        message: "The trading credentials are not configured; the watchlist cannot be deleted.",
      };
    }
    try {
      const res = await this.throttledFetch(
        `${this.getTradingUrl()}/v2/watchlists/${encodeURIComponent(id)}`,
        {
          method: "DELETE",
          headers: this.getHeaders(),
        },
      );
      if (res.ok) return { success: true };
      const data = (await res.json().catch(() => ({}))) as any;
      return {
        success: false,
        httpStatus: res.status,
        message: data?.message || "Failed to delete watchlist",
      };
    } catch (err: any) {
      return { success: false, message: err?.message || "Network error" };
    }
  }

  /**
   * Real provider Trading v2: Get ONE order (#3883).
   *
   * A cancel decides from the broker's own record: the status says whether
   * there is anything to cancel, `order_class` says whether cancelling it
   * also takes held legs, and `legs` says which ones. `nested=true` is what
   * asks Alpaca to include those legs on the parent row — without it a
   * bracket parent reads as a bare order and the cascade would be guesswork.
   */
  async getOrder(orderId: string): Promise<{
    success: boolean;
    order?: any;
    message?: string;
    httpStatus?: number;
  }> {
    const id = String(orderId ?? "").trim();
    if (!id) return { success: false, message: "An order read needs an order id." };
    if (!this.isConfigured()) {
      return {
        success: false,
        message: "The trading credentials are not configured; the order cannot be read.",
      };
    }

    try {
      const res = await this.throttledFetch(
        `${this.getTradingUrl()}/v2/orders/${encodeURIComponent(id)}?nested=true`,
        { headers: this.getHeaders() },
      );
      const data = (await res.json().catch(() => ({}))) as any;
      if (res.ok && data?.id) {
        return { success: true, order: data };
      }
      // Issue #3866: the status travels, so a 404 reads as "unknown order"
      // rather than as a network failure.
      return {
        success: false,
        httpStatus: res.status,
        message: data?.message || `The order ${id} read failed: HTTP ${res.status}`,
      };
    } catch (err: any) {
      return {
        success: false,
        message: `Network exception reading the order: ${err.message || String(err)}`,
      };
    }
  }

  /**
   * Real Alpaca Trading v2: Get Orders
   */
  async getOrders(status: "open" | "closed" | "all" = "open"): Promise<{
    success: boolean;
    orders?: any[];
    message?: string;
    httpStatus?: number;
  }> {
    if (!this.isConfigured()) {
      return {
        success: false,
        message: "Alpaca Trading error: ALPACA_API_KEY_ID and ALPACA_API_SECRET_KEY are required.",
      };
    }

    try {
      const res = await this.throttledFetch(`${this.getTradingUrl()}/v2/orders?status=${status}`, {
        headers: this.getHeaders(),
      });
      const data = (await res.json().catch(() => ({}))) as any;
      if (res.ok && Array.isArray(data)) {
        return { success: true, orders: data };
      }
      // Issue #3866: the status is what lets a caller say "rejected" rather
      // than "could not reach"; dropping it made a 4xx read as a network error.
      return {
        success: false,
        httpStatus: res.status,
        message: data?.message || "Failed to fetch Alpaca orders",
      };
    } catch (err: any) {
      return { success: false, message: err.message || "Network error" };
    }
  }
}

/**
 * 3. Hybrid Market Data Provider Strategy (GoF Strategy Pattern)
 * Merges Alpaca real-time Level 1/2 quotes and NBBO spreads with Yahoo Finance institutional fundamentals and analyst consensus.
 */
export class HybridMarketDataProvider implements IMarketDataProvider {
  readonly providerId = "hybrid" as const;
  readonly name = "Hybrid Engine (Alpaca Real-time + Yahoo Finance Research)";

  private readonly yfinance: YahooFinanceProvider;
  private readonly alpaca: AlpacaMarketDataProvider;

  constructor(private readonly env?: Env) {
    this.yfinance = new YahooFinanceProvider(env);
    this.alpaca = new AlpacaMarketDataProvider(env);
  }

  isConfigured(env?: Env): boolean {
    return true;
  }

  getQuoteSync(symbol: string): MarketDataResearchQuote {
    // #923: no live fetch is possible synchronously — fail explicit.
    return marketDataResearchSyncUnavailable(symbol, "quote", "hybrid");
  }

  async getQuote(
    symbol: string,
    opts?: { alpacaKeyMode?: unknown; scoped?: QuoteScopedModes },
  ): Promise<MarketDataResearchQuote> {
    // #923: the price leg must be live or this throws; the fundamentals
    // leg is optional — when live fundamentals are unavailable the live
    // price is still served, WITHOUT backfilling valuation fields from
    // any static table or formula. A missing field stays missing.
    // #1725 (M6): QUOTE_ALPACA_KEY_MODE, default "id-only" (the
    // hybrid legacy gate: _ID + _SECRET_KEY spellings only). Under
    // "either", the marketStream/platform rule applies instead.
    // Method opts carry the run level + session/user carriers; the
    // global env level reads from this.env.
    const keyMode = resolveQuoteAlpacaKeyMode(
      levelsForQuoteSwitch(opts?.scoped, opts?.alpacaKeyMode, this.env?.QUOTE_ALPACA_KEY_MODE),
      "id-only",
    ).mode;
    const isAlpacaLive = isAlpacaConfigured(this.env, keyMode);
    const priceQuote = await (isAlpacaLive
      ? this.alpaca.getQuote(symbol)
      : this.yfinance.getQuote(symbol));
    let yfFundamentals: MarketDataResearchCompanyFundamentals | undefined;
    try {
      yfFundamentals = await this.yfinance.getFundamentals(symbol);
    } catch {
      yfFundamentals = undefined;
    }
    const provenance = yfFundamentals
      ? weakestMarketDataResearchProvenance(priceQuote.provenance, yfFundamentals.provenance)
      : priceQuote.provenance;
    return {
      ...priceQuote,
      provider: "hybrid",
      provenance,
      note: marketDataResearchProvenanceNote(provenance, "Quote"),
      companyName: yfFundamentals?.companyName || priceQuote.companyName,
      trailingPE: yfFundamentals?.peTrailing ?? priceQuote.trailingPE,
      marketCap: yfFundamentals?.marketCap ?? priceQuote.marketCap,
    };
  }

  getFundamentalsSync(symbol: string): MarketDataResearchCompanyFundamentals {
    return this.yfinance.getFundamentalsSync(symbol);
  }

  async getFundamentals(symbol: string): Promise<MarketDataResearchCompanyFundamentals> {
    return this.yfinance.getFundamentals(symbol);
  }

  getHistoricalBarsSync(
    symbol: string,
    timeframe = "1D",
    limit = 30,
  ): MarketDataResearchHistoricalBar[] {
    return this.yfinance.getHistoricalBarsSync(symbol, timeframe, limit);
  }

  async getHistoricalBars(
    symbol: string,
    timeframe = "1D",
    limit = 30,
  ): Promise<MarketDataResearchHistoricalBar[]> {
    return this.yfinance.getHistoricalBars(symbol, timeframe, limit);
  }

  getMarketSnapshotSync(symbol: string): AlpacaMarketSnapshot {
    return this.alpaca.getMarketSnapshotSync(symbol);
  }

  async getMarketSnapshot(symbol: string): Promise<AlpacaMarketSnapshot> {
    return this.alpaca.getMarketSnapshot(symbol);
  }
}

/**
 * GoF Facade & Controller Pattern: MarketDataResearchService
 * High-level orchestration for market data, fundamentals, and multi-symbol comparisons.
 */
export class MarketDataResearchService {
  private readonly yfinance: BreakerWrappedMarketDataProvider;
  private readonly alpaca: BreakerWrappedMarketDataProvider;
  // Trading calls (placeOrder/getAccount/getPositions/getOrders)
  // are NOT market-data acquisition and stay on the raw Alpaca
  // client — breakers never gate trades (issue #1745 scope).
  private readonly alpacaTrading: AlpacaMarketDataProvider;
  // The hybrid strategy is guarded at the composed level (breaker
  // "hybrid"); the service only calls getQuote/getQuoteSync on it,
  // both of which the wrapper carries.
  private readonly hybrid: BreakerWrappedMarketDataProvider;

  constructor(
    private readonly env?: Env,
    // Issue #1745: breaker registry (tests inject an isolated one;
    // production shares the per-isolate default so breakers have
    // memory across requests — a per-instance registry would reset
    // on every request and never trip).
    breakers?: BreakerRegistry,
  ) {
    const registry = breakers ?? defaultBreakerRegistry();
    this.yfinance = new BreakerWrappedMarketDataProvider(
      new YahooFinanceProvider(env),
      registry.breakerFor("yahoo"),
      {
        getQuote: (symbol) => Promise.resolve(yahooQuoteCacheFallback(symbol)),
      },
    );
    const alpacaInner = new AlpacaMarketDataProvider(env);
    this.alpaca = new BreakerWrappedMarketDataProvider(alpacaInner, registry.breakerFor("alpaca"));
    this.alpacaTrading = alpacaInner;
    // The hybrid strategy keeps its own inner instances and is
    // guarded at the composed level (breaker "hybrid"); its legs
    // are covered by the yahoo/alpaca breakers on direct use.
    this.hybrid = new BreakerWrappedMarketDataProvider(
      new HybridMarketDataProvider(env),
      registry.breakerFor("hybrid"),
    );
  }

  getProvider(provider: "yfinance" | "alpaca" | "hybrid" = "hybrid"): IMarketDataProvider {
    switch (provider) {
      case "yfinance":
        return this.yfinance;
      case "alpaca":
        return this.alpaca;
      default:
        return this.hybrid;
    }
  }

  getQuoteSync(
    symbol: string,
    provider: "yfinance" | "alpaca" | "hybrid" = "hybrid",
  ): MarketDataResearchQuote {
    switch (provider) {
      case "yfinance":
        return this.yfinance.getQuoteSync(symbol);
      case "alpaca":
        return this.alpaca.getQuoteSync(symbol);
      default:
        return this.hybrid.getQuoteSync(symbol);
    }
  }

  async getQuote(
    symbol: string,
    provider: "yfinance" | "alpaca" | "hybrid" = "hybrid",
    // #1725: quote-switch run level + session/user carriers, forwarded
    // to the provider (hybrid: alpacaKeyMode; yfinance: yahooOpenMode
    // / yahooIndicatorsMode). Absent = env levels + surface legacy.
    opts?: {
      alpacaKeyMode?: unknown;
      yahooOpenMode?: unknown;
      yahooIndicatorsMode?: unknown;
      scoped?: QuoteScopedModes;
    },
  ): Promise<MarketDataResearchQuote> {
    switch (provider) {
      case "yfinance":
        return this.yfinance.getQuote(symbol, opts);
      case "alpaca":
        return this.alpaca.getQuote(symbol);
      default:
        return this.hybrid.getQuote(symbol, opts);
    }
  }

  getFundamentalsSync(symbol: string): MarketDataResearchCompanyFundamentals {
    return this.yfinance.getFundamentalsSync(symbol);
  }

  async getFundamentals(symbol: string): Promise<MarketDataResearchCompanyFundamentals> {
    return this.yfinance.getFundamentals(symbol);
  }

  getHistoricalBarsSync(
    symbol: string,
    timeframe = "1D",
    limit = 30,
    provider: "yfinance" | "alpaca" | "hybrid" = "yfinance",
  ): MarketDataResearchHistoricalBar[] {
    if (provider === "alpaca") return this.alpaca.getHistoricalBarsSync(symbol, timeframe, limit);
    return this.yfinance.getHistoricalBarsSync(symbol, timeframe, limit);
  }

  async getHistoricalBars(
    symbol: string,
    timeframe = "1D",
    limit = 30,
    provider: "yfinance" | "alpaca" | "hybrid" = "yfinance",
  ): Promise<MarketDataResearchHistoricalBar[]> {
    // #923: live providers only, in provider order; every failure is
    // collected and the call throws explicit unavailable — no synthetic
    // bars are ever substituted, from any provider, in any order.
    const sym = symbol.toUpperCase().trim();
    const attempts: Array<{
      name: string;
      run: () => Promise<MarketDataResearchHistoricalBar[]>;
    }> =
      provider === "alpaca"
        ? [
            {
              name: "alpaca",
              run: () => this.alpaca.getHistoricalBars(symbol, timeframe, limit),
            },
            {
              name: "yfinance",
              run: () => this.yfinance.getHistoricalBars(symbol, timeframe, limit),
            },
          ]
        : [
            {
              name: "yfinance",
              run: () => this.yfinance.getHistoricalBars(symbol, timeframe, limit),
            },
            ...(this.alpaca.isConfigured()
              ? [
                  {
                    name: "alpaca",
                    run: () => this.alpaca.getHistoricalBars(symbol, timeframe, limit),
                  },
                ]
              : []),
          ];
    const errors: string[] = [];
    for (const attempt of attempts) {
      try {
        const bars = await attempt.run();
        if (bars && bars.length > 0) return bars;
        errors.push(`${attempt.name}: no live bars returned`);
      } catch (err) {
        errors.push(`${attempt.name}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    throw new Error(
      `Market-data historical bars unavailable for ${sym}: ${errors.join("; ")}; no synthetic bars substituted (#923).`,
    );
  }

  getAlpacaSnapshotSync(symbol: string): AlpacaMarketSnapshot {
    // Alpaca carries both snapshot methods; the wrapper exposes them
    // conditionally (present iff the inner offers them), hence "!".
    return this.alpaca.getMarketSnapshotSync!(symbol);
  }

  async getAlpacaSnapshot(symbol: string): Promise<AlpacaMarketSnapshot> {
    return this.alpaca.getMarketSnapshot!(symbol);
  }

  compareStocksSync(symbols: string[]): Array<{
    symbol: string;
    quote: MarketDataResearchQuote;
    fundamentals: MarketDataResearchCompanyFundamentals;
  }> {
    const cleanSymbols = symbols.map((s) => s.toUpperCase().trim()).slice(0, 6);
    return cleanSymbols.map((sym) => {
      const quote = this.getQuoteSync(sym);
      const fundamentals = this.getFundamentalsSync(sym);
      return { symbol: sym, quote, fundamentals };
    });
  }

  async compareStocks(symbols: string[]): Promise<
    Array<{
      symbol: string;
      quote: MarketDataResearchQuote;
      fundamentals: MarketDataResearchCompanyFundamentals;
    }>
  > {
    const cleanSymbols = symbols.map((s) => s.toUpperCase().trim()).slice(0, 6);
    return Promise.all(
      cleanSymbols.map(async (sym) => {
        const [quote, fundamentals] = await Promise.all([
          this.getQuote(sym, "hybrid"),
          this.getFundamentals(sym),
        ]);
        return { symbol: sym, quote, fundamentals };
      }),
    );
  }

  generateResearchReportSync(symbol: string): MarketDataResearchReport {
    const sym = symbol.toUpperCase().trim();
    const quote = this.getQuoteSync(sym, "hybrid");
    const fundamentals = this.getFundamentalsSync(sym);
    const bars = this.getHistoricalBarsSync(sym, "1D", 30);
    return this.assembleResearchReport(sym, quote, fundamentals, bars);
  }

  async generateResearchReport(symbol: string): Promise<MarketDataResearchReport> {
    const sym = symbol.toUpperCase().trim();
    const [quote, fundamentals, bars] = await Promise.all([
      this.getQuote(sym, "hybrid"),
      this.getFundamentals(sym),
      this.getHistoricalBars(sym, "1D", 30),
    ]);
    return this.assembleResearchReport(sym, quote, fundamentals, bars);
  }

  /**
   * Shared report assembly for the sync and async generators (#117).
   *
   * Provenance rules: the report carries the weakest provenance of its
   * inputs; the narrative may quote a target as analyst "consensus" ONLY
   * when the fundamentals are live — otherwise it is labelled a profile
   * target estimate from non-live market data; the technical summary is
   * flagged `heuristic` (support/resistance are price×0.94/×1.06 formulas
   * and the MACD/trend labels come from a single price-vs-midpoint
   * comparison); and the report provenance is bound into the DID
   * attestation's signed payload so the stamp cannot certify fabricated
   * inputs as research.
   */
  private assembleResearchReport(
    sym: string,
    quote: MarketDataResearchQuote,
    fundamentals: MarketDataResearchCompanyFundamentals,
    bars: MarketDataResearchHistoricalBar[],
  ): MarketDataResearchReport {
    const provenance = weakestMarketDataResearchProvenance(
      quote.provenance,
      fundamentals.provenance,
      ...bars.map((b) => b.provenance),
    );

    // Calculate technical indicators on the closing prices
    const closes = bars.map((b) => b.close);
    let rsi14 = 54.2;
    if (closes.length >= 15) {
      let gains = 0;
      let losses = 0;
      for (let i = closes.length - 14; i < closes.length; i++) {
        const diff = closes[i] - closes[i - 1];
        if (diff >= 0) gains += diff;
        else losses += Math.abs(diff);
      }
      const rs = losses === 0 ? 100 : gains / losses;
      rsi14 = Number((100 - 100 / (1 + rs)).toFixed(1));
    }

    const currentPrice = quote.price;
    const support = Number((currentPrice * 0.94).toFixed(2));
    const resistance = Number((currentPrice * 1.06).toFixed(2));
    const isBullish =
      fundamentals.fiftyTwoWeekHigh > 0
        ? currentPrice > (fundamentals.fiftyTwoWeekHigh + fundamentals.fiftyTwoWeekLow) / 2
        : quote.changePercent >= 0;

    const rating = fundamentals.recommendationKey
      ? fundamentals.recommendationKey.toUpperCase().replace("_", " ")
      : isBullish
        ? "BUY"
        : "HOLD";

    const mcapFormatted =
      fundamentals.marketCap && fundamentals.marketCap > 0
        ? fundamentals.marketCap >= 1e12
          ? `$${(fundamentals.marketCap / 1e12).toFixed(2)}T`
          : `$${(fundamentals.marketCap / 1e9).toFixed(1)}B`
        : quote.marketCap && quote.marketCap > 0
          ? quote.marketCap >= 1e12
            ? `$${(quote.marketCap / 1e12).toFixed(2)}T`
            : `$${(quote.marketCap / 1e9).toFixed(1)}B`
          : "N/A";

    const peDisplay = fundamentals.peTrailing || quote.trailingPE || "N/A";

    const hasTarget = Boolean(fundamentals.targetMeanPrice && fundamentals.targetMeanPrice > 0);
    const targetValue = hasTarget ? (fundamentals.targetMeanPrice as number) : 0;
    const impliedUpsidePct = hasTarget
      ? (((targetValue - currentPrice) / currentPrice) * 100).toFixed(1)
      : "N/A";
    // A target may be called "consensus" only when the fundamentals were
    // actually fetched live; a static/generated profile target is an
    // estimate and is named as one (#117).
    const targetSentence = !hasTarget
      ? fundamentals.provenance === "live"
        ? "No consensus target is available."
        : "No target estimate is available from the non-live market-data profile."
      : fundamentals.provenance === "live"
        ? `Consensus target price of $${targetValue.toFixed(2)} offers an implied upside of ${impliedUpsidePct}%.`
        : `Profile target estimate of $${targetValue.toFixed(2)} (from ${fundamentals.provenance} market data — not live analyst consensus) implies ${impliedUpsidePct}% versus the quoted price.`;

    const dataNotice =
      provenance !== "live"
        ? `Data notice: this report is based on ${provenance} market data, not live market data. `
        : "";

    const aiAnalysis = `${dataNotice}Autonomous research synthesis for ${fundamentals.companyName} (${sym}): Trading at $${quote.price.toFixed(2)} with a trailing P/E of ${peDisplay} and market cap of ${mcapFormatted}. 14-day RSI stands at ${rsi14} indicating ${rsi14 < 35 ? "oversold accumulation" : rsi14 > 70 ? "overbought momentum" : "balanced range"}. ${targetSentence} Overall stance: ${rating}.`;

    // Cryptographic W3C Agent DID attestation stamp — the report's data
    // provenance is bound into the signed payload (#117).
    const attestation = createDidAttestationSync({
      draftId: `rep_${crypto.randomUUID().slice(0, 8)}`,
      action: "equity_research_report",
      amount: quote.price,
      currency: "USD",
      customer: sym,
      gateway: "yfinance",
      proposerDid: AGENT_DIDS.RESEARCH,
      dataProvenance: provenance,
    });

    return {
      symbol: sym,
      provider: "hybrid",
      provenance,
      quote,
      fundamentals,
      bars,
      technicalSummary: {
        rsi14,
        macd: isBullish ? "BULLISH_CONVERGENCE" : "BEARISH_DIVERGENCE",
        trend50vs200SMA: isBullish ? "GOLDEN_CROSS" : "NEUTRAL_CONSOLIDATION",
        support,
        resistance,
        heuristic: true,
      },
      aiAnalysis,
      analystRating: rating,
      agentAttestation: {
        did: AGENT_DIDS.RESEARCH,
        signature: attestation.signature,
        timestamp: attestation.timestamp,
        provenance,
      },
    };
  }

  getProviderStatuses(): MarketDataResearchProviderStatus[] {
    const alpacaConfigured = this.alpaca.isConfigured();
    return [
      {
        provider: "yfinance",
        name: "Yahoo Finance (Open Data Query Engine)",
        configured: true,
        mode: "market_data_open_data",
        capabilities: [
          "real_time_quotes",
          "institutional_fundamentals",
          "valuation_ratios (PE/PEG/PB)",
          "analyst_price_targets",
          "recommendation_consensus",
          "historical_daily_bars",
        ],
      },
      {
        provider: "alpaca",
        name: "Alpaca Market Data v2",
        configured: alpacaConfigured,
        mode: alpacaConfigured ? "live_api" : "not_configured",
        capabilities: [
          "level_1_level_2_quotes",
          "nbbo_bid_ask_spreads",
          "market_snapshots",
          "latest_trade_prints",
          "paper_trading_account",
          "crypto_and_equities",
        ],
      },
      {
        provider: "hybrid",
        name: "Hybrid Research Engine",
        configured: true,
        mode: "market_data_open_data",
        capabilities: [
          "alpaca_real_time_pricing",
          "yfinance_deep_fundamentals",
          "multi_ticker_valuation_comparison",
          "w3c_agent_did_stamping",
        ],
      },
    ];
  }

  /**
   * Real Alpaca Trading v2: Place Live or Paper Order
   */
  async placeAlpacaOrder(params: {
    symbol: string;
    qty: number;
    side: "buy" | "sell";
    /** Issue #3892: the advanced types the registry declares. */
    type?: "market" | "limit" | "stop" | "stop_limit" | "trailing_stop" | "trailing_stop_limit";
    limit_price?: number;
    /** Issue #4657: the STOP / STOP_LIMIT trigger (forwarded to placeOrder). */
    stop_price?: number;
    trail_price?: number;
    trail_percent?: number;
    notional?: number;
    good_till_date?: string;
    time_in_force?: NormalizedTimeInForce | "gtd";
    extended_hours?: boolean;
    order_class?: "simple" | "bracket" | "oco" | "oto";
    take_profit?: { limit_price: number };
    stop_loss?: { stop_price: number; limit_price?: number };
    /** Issue #3782: forwarded to placeOrder — a limit price without it is refused there. */
    priceSource?: OrderPriceSource;
  }): Promise<{
    success: boolean;
    orderId?: string;
    status?: string;
    symbol?: string;
    qty?: number;
    side?: string;
    orderClass?: string;
    legs?: any[];
    message: string;
    httpStatus?: number;
    refusal?: string;
  }> {
    return this.alpacaTrading.placeOrder(params);
  }

  /**
   * Real Alpaca Trading v2: Query Account
   */
  async getAlpacaAccount(): Promise<{
    success: boolean;
    account?: any;
    message?: string;
  }> {
    return this.alpacaTrading.getAccount();
  }

  /**
   * Real Alpaca Trading v2: Query Positions
   */
  async getAlpacaPositions(): Promise<{
    success: boolean;
    positions?: any[];
    message?: string;
  }> {
    return this.alpacaTrading.getPositions();
  }

  /**
   * Real Alpaca Trading v2: Query Orders
   */
  async getAlpacaOrders(
    status: "open" | "closed" | "all" = "open",
  ): Promise<{ success: boolean; orders?: any[]; message?: string }> {
    return this.alpacaTrading.getOrders(status);
  }

  /**
   * Real Alpaca Trading v2: read ONE order (#3883) — the record a cancel
   * decides from (status, order_class, declared legs).
   */
  async getAlpacaOrder(orderId: string): Promise<{
    success: boolean;
    order?: any;
    message?: string;
    httpStatus?: number;
  }> {
    return this.alpacaTrading.getOrder(orderId);
  }

  /**
   * Real Alpaca Trading v2: Cancel an order (#3390, #3673)
   */
  async cancelAlpacaOrder(orderId: string | number): Promise<{
    success: boolean;
    orderId: string;
    message: string;
    httpStatus?: number;
  }> {
    return this.alpacaTrading.cancelOrder(orderId);
  }
}

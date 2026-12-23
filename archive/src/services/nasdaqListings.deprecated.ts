// DEPRECATED (#8046): superseded by src/supra/supratap/adapters/providers/nasdaq/nasdaqListings.ts — moved as-is into SupraTap provider home; archive copy, do not import.
// superseded-by: src/supra/supratap/adapters/providers/nasdaq/nasdaqListings.ts
import { withBreaker } from "../breakers/breakerDecorator";
import { defaultBreakerRegistry } from "../breakers/createBreakerPorts";
import type { CircuitBreaker } from "../breakers/breakerPorts";

export type NasdaqExchange = "nasdaq" | "nyse" | "amex";

/**
 * Issue #7838 (owner report 2026-12-18): where a listings row came
 * from. This field is what #1554 lacked — without it a substituted
 * row was indistinguishable from a live row, so substitution was
 * forbidden and a feed timeout hard-failed the whole screen. With
 * provenance stamped on every row, a labeled last-good or catalogue
 * universe may serve when the live feed fails: never silent, never
 * a hard failure while a labeled universe exists.
 */
export interface ListingProvenance {
  source: "live" | "last-good-cache" | "curated-catalogue";
  /** ISO timestamp the membership was captured (live fetch or catalogue). */
  asOf: string;
  /** Why the live feed did not serve, when source is not live. */
  reason?: string;
}

export interface NasdaqStockListing {
  provenance?: ListingProvenance;
  symbol: string;
  companyName: string;
  exchange: NasdaqExchange;
  /** Optional listings-feed snapshot; screening prices always come from E*TRADE. */
  lastPrice?: number;
  change: number;
  changePercent: number;
  marketCap?: number;
  /** Live sector metadata from Nasdaq's listings feed; never a local ticker map. */
  sector?: string;
  industry?: string;
  etf?: string;
}

interface NasdaqScreenerRow {
  symbol?: string;
  name?: string;
  lastsale?: string;
  netchange?: string;
  pctchange?: string;
  marketCap?: string;
  sector?: string;
  industry?: string;
  etf?: string;
}

function parseNumber(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const normalized = value.replace(/[$,%\s,]/g, "");
  if (!normalized || normalized === "-" || normalized.toLowerCase() === "n/a") return undefined;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function parseRow(row: NasdaqScreenerRow, exchange: NasdaqExchange): NasdaqStockListing | null {
  const symbol = String(row.symbol || "").trim().toUpperCase();
  const lastPrice = parseNumber(row.lastsale);
  // This endpoint defines membership, not tradable quote availability. Keep
  // valid symbols even when Nasdaq omits last-sale data; E*TRADE quote
  // acquisition decides whether the screen can complete for the full set.
  if (!/^[A-Z0-9./-]+$/.test(symbol)) return null;

  return {
    symbol,
    companyName: String(row.name || symbol).trim(),
    exchange,
    lastPrice: lastPrice && lastPrice > 0 ? lastPrice : undefined,
    change: parseNumber(row.netchange) ?? 0,
    changePercent: parseNumber(row.pctchange) ?? 0,
    marketCap: parseNumber(row.marketCap),
    sector: String(row.sector || "").trim() || undefined,
    industry: String(row.industry || "").trim() || undefined,
    etf: String(row.etf || "").trim() || undefined,
  };
}

import { getExternalApisConfig } from "../config/etapiConfig";
import { getCachedQuote, setCachedQuote } from "./quoteCache";
import { getCuratedStockUniverse } from "../config/curatedStockUniverse";

export async function fetchAllUsStockListings(
  fetcher: typeof fetch = fetch,
  // Issue #1745: breaker (tests inject an isolated one; production
  // shares the per-isolate default). No fallback: listings have no
  // stale cache beyond the 5-minute quoteCache checked above, and
  // #1554 forbids substituting the curated universe.
  opts?: { breaker?: CircuitBreaker; maxRetries?: number; retryDelayMs?: number }
): Promise<NasdaqStockListing[]> {
  // #411: the full-universe sweep is cached for 5 minutes in memory.
  const cachedListings = getCachedQuote<NasdaqStockListing[]>("nasdaq:listings:all");
  if (cachedListings && cachedListings.length > 0) return cachedListings;
  const nasdaqBreaker = opts?.breaker ?? defaultBreakerRegistry().breakerFor("nasdaq");
  const extConfig = getExternalApisConfig();
  const exchanges: NasdaqExchange[] = (extConfig?.nasdaqListings?.exchanges as NasdaqExchange[]) || ["nasdaq", "nyse", "amex"];
  const pageSize = extConfig?.nasdaqListings?.pageSize || 5000;
  const timeoutMs = extConfig?.nasdaqListings?.timeoutMs || 20000;
  const maxRetries = opts?.maxRetries ?? extConfig?.nasdaqListings?.maxRetries ?? 2;
  const retryDelayMs = opts?.retryDelayMs ?? 300;
  const baseUrl = extConfig?.nasdaqListings?.url || "https://api.nasdaq.com/api/screener/stocks";

  let pages: NasdaqStockListing[][] = [];
  try {
    pages = (
      await withBreaker(nasdaqBreaker, () =>
        Promise.all(exchanges.map(async (exchange) => {
      const listings: NasdaqStockListing[] = [];
      let offset = 0;
      let totalRecords = Number.POSITIVE_INFINITY;

      while (offset < totalRecords) {
        const url = new URL(baseUrl);
        url.searchParams.set("tableonly", "true");
        url.searchParams.set("limit", String(pageSize));
        url.searchParams.set("offset", String(offset));
        url.searchParams.set("exchange", exchange);

        // Bounded retry with backoff (#7838): one timed-out page must
        // not kill the whole universe. Retry network/timeout, 429, 5xx.
        let response: Response | null = null;
        let lastErr: Error | null = null;
        for (let attempt = 0; attempt <= maxRetries; attempt++) {
          if (attempt > 0) await new Promise((r) => setTimeout(r, retryDelayMs * 2 ** (attempt - 1)));
          try {
            response = await fetcher(url.toString(), {
              signal: typeof AbortSignal !== "undefined" && "timeout" in AbortSignal ? AbortSignal.timeout(timeoutMs) : undefined,
              headers: {
                Accept: "application/json, text/plain, */*",
                Origin: "https://www.nasdaq.com",
                "User-Agent": "Mozilla/5.0",
              },
            });
          } catch (fetchErr) {
            lastErr = new Error(`Nasdaq ${exchange.toUpperCase()} listings timed out or failed: ${fetchErr instanceof Error ? fetchErr.message : String(fetchErr)}`);
            response = null;
            continue;
          }
          if (response.ok) break;
          lastErr = new Error(`Nasdaq ${exchange.toUpperCase()} listings failed [HTTP ${response.status}]`);
          if (response.status !== 429 && response.status < 500) break;
          response = null;
        }
        if (!response) throw lastErr ?? new Error(`${exchange.toUpperCase()} listings failed`);

        const payload = await response.json() as {
          data?: {
            totalrecords?: number | string;
            table?: { rows?: NasdaqScreenerRow[] };
          };
        };
        const rows = payload.data?.table?.rows || [];
        totalRecords = Number(payload.data?.totalrecords ?? rows.length);
        listings.push(...rows.map((row) => parseRow(row, exchange)).filter((row): row is NasdaqStockListing => row !== null));
        if (rows.length === 0) break;
        offset += rows.length;
      }

      return listings;
    })))).value;
  } catch (err) {
    // #7838 owner direction supersedes #1554's hard failure: rows now
    // carry provenance, so serve the labeled last-good universe, else
    // the labeled curated catalogue. Never silent, never hard-fail
    // while a labeled universe exists. Breaker-open takes same path.
    const reason = err instanceof Error ? err.message : String(err);
    return labeledFallbackListings(reason);
  }

  const unique = new Map<string, NasdaqStockListing>();
  for (const exchangeListings of pages) {
    for (const listing of exchangeListings) {
      if (!unique.has(listing.symbol)) unique.set(listing.symbol, listing);
    }
  }
  const listings = Array.from(unique.values());
  if (listings.length === 0) {
    return labeledFallbackListings("Live listings feed returned no listings");
  }
  const asOf = new Date().toISOString();
  for (const listing of listings) listing.provenance = { source: "live", asOf };
  lastGoodListings = { listings, asOf };
  setCachedQuote("nasdaq:listings:all", listings);
  return listings;
}

/**
 * Last successful live sweep this isolate saw (#7838). Served, labeled
 * with its original as-of, when the live feed fails after retries.
 * In-isolate by design: the curated catalogue below is the cold-start
 * floor, so persistence is an optimization, never a correctness need.
 */
let lastGoodListings: { listings: NasdaqStockListing[]; asOf: string } | null = null;

/** Test seam: clear the last-good sweep. */
export function __resetLastGoodListings(): void {
  lastGoodListings = null;
}

/** Human label for a listings provenance, for summaries/reports. */
export function listingProvenanceLabel(listings: NasdaqStockListing[]): string {
  const p = listings[0]?.provenance;
  if (!p) return "universe source: live Nasdaq listings";
  if (p.source === "live") return `universe source: live Nasdaq listings as of ${p.asOf}`;
  if (p.source === "last-good-cache")
    return `universe source: last-good listings cached as of ${p.asOf} (live feed failed: ${p.reason ?? "unknown"})`;
  return `universe source: curated index-membership catalogue as of ${p.asOf} (live feed failed: ${p.reason ?? "unknown"})`;
}

export function labeledFallbackListings(reason: string): NasdaqStockListing[] {
  if (lastGoodListings && lastGoodListings.listings.length > 0) {
    return lastGoodListings.listings.map((l) => ({
      ...l,
      provenance: { source: "last-good-cache" as const, asOf: lastGoodListings!.asOf, reason },
    }));
  }
  // Cold start, live feed down: declared curated catalogue, labeled.
  // Catalogue-declared default price rides only as display membership
  // data under the curated-catalogue provenance label; screening
  // quotes always come from the selected broker.
  const asOf = new Date().toISOString();
  return getCuratedStockUniverse().map((item) => ({
    symbol: item.symbol.toUpperCase(),
    companyName: item.companyName,
    exchange: item.exchange,
    lastPrice: item.defaultPrice,
    change: 0,
    changePercent: 0,
    marketCap: item.marketCap,
    sector: item.sector,
    provenance: { source: "curated-catalogue" as const, asOf, reason },
  }));
}

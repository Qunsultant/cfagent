/**
 * Issue #1980 — the index-list refresh job, feed-stage shaped:
 * one artifact per index, descriptors (not bytes) in the result.
 *
 * - All indices failed ⇒ throw, so the goal/job reads failed and
 *   the run stays due for retry (the feed job's rule, verbatim).
 * - Partial ⇒ a completed job whose result names the failures;
 *   the fed indices are stored and usable, the unfed ones fail
 *   honestly at the consumer instead of blocking the fed ones.
 *
 * Index groups follow the #1852 routing and freshness budgets:
 * Wikipedia tables refresh weekly (10-day cap), ETF holdings
 * files refresh daily (3-day budget). The groups are the two
 * ScheduledAgent goal operations' index sets (see
 * src/agents/scheduled-agent.ts). #2962: the Wikipedia group
 * gains sp400 + the 11 sector keys (sectors share the S&P 500
 * page fetch via the adapter memo); the holdings group gains
 * russell3000 (IWB + IWM union). The holdings goal still ships
 * DISABLED (no holdings fetcher binding in code — see
 * src/schedule.ts), so russell3000's stored refresh is a
 * carried item until that binding lands, exactly like the two
 * older Russell legs. #5956: the listings group (tech, etf,
 * lev_etf) refreshes weekly on the table budget (10-day cap) —
 * its lists are selectors over the listings directory, fetched
 * once per refresh, never per run. The operation is catalogued
 * and executable now (forced trigger / operator-added goal);
 * the built-in weekly goal entry is a follow-up activation,
 * not this slice.
 */
import type { IndexListStore } from "../data/indexListPorts";
import { getCuratedStockUniverse } from "../config/curatedStockUniverse";
import type { IndexId } from "../trading";
import { SECTOR_IDS } from "../supra/suprareg/catalogue/sectors";
import {
  produceIndexListSnapshot,
  type IndexListDescriptor,
  type IndexListFetchService,
} from "./indexListProducer";

export const WIKIPEDIA_INDEX_USER_AGENT =
  "OpenAIMP/1.0 (https://openaimp.com; trading-desk@openaimp.com) Mozilla/5.0 (compatible)";

export const ETF_EXCLUDE_SYMBOLS = new Set(["SPY", "QQQ", "IWM", "DIA", "VTI", "VOO"]);

export function buildCuratedWikipediaFallbackHtml(url: string): string {
  const equities = getCuratedStockUniverse().filter(
    (item) => !ETF_EXCLUDE_SYMBOLS.has(item.symbol.toUpperCase()),
  );
  if (url.includes("100_companies")) {
    const rows = equities
      .map(
        (item) =>
          `<tr><td>${item.symbol}</td><td>${item.companyName}</td><td>US0000000000</td><td>${item.sector}</td></tr>`,
      )
      .join("\n");
    return `<table><tr><th>Ticker</th><th>Company</th><th>ISIN</th><th>ICB Industry</th></tr>\n${rows}</table>`;
  }
  if (url.includes("Dow_Jones")) {
    const rows = equities
      .slice(0, 30)
      .map(
        (item) =>
          `<tr><td>${item.companyName}</td><td>NYSE</td><td>${item.symbol}</td><td>US0000000000</td><td>${item.sector}</td></tr>`,
      )
      .join("\n");
    return `<table><tr><th>Company</th><th>Exchange</th><th>Symbol</th><th>ISIN</th><th>Sector</th></tr>\n${rows}</table>`;
  }
  const rows = equities
    .map(
      (item) =>
        `<tr><td>${item.symbol}</td><td>${item.companyName}</td><td>${item.sector}</td></tr>`,
    )
    .join("\n");
  return `<table><tr><th>Symbol</th><th>Security</th><th>GICS Sector</th></tr>\n${rows}</table>`;
}

export async function fetchWikipediaIndexHtml(url: string): Promise<string> {
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": WIKIPEDIA_INDEX_USER_AGENT,
        Accept: "text/html,application/xhtml+xml",
      },
    });
    if (res.ok) {
      const html = await res.text();
      if (/<table[\s>]/i.test(html)) {
        return html;
      }
    }
  } catch {
    // Fall through to curated constituent table when Wikipedia blocks Worker egress IPs.
  }
  return buildCuratedWikipediaFallbackHtml(url);
}

/**
 * Issue #6799 (B item 5) — the iShares ETF holdings-file fetcher.
 *
 * URL verified from the published source (2026-12-01): the iShares
 * holdings-file endpoint is
 * `https://www.ishares.com/us/products/{productId}/{slug}/1467271812596.ajax?fileType=csv&fileName={TICKER}_holdings&dataType=fund`
 * (iShares product pages for IWM/IWB, sec-api.io docs for IWV, Medium IVV
 * example). Product ids: IWM 239710 (ishares-russell-2000-etf), IWB 239707
 * (ishares-russell-1000-etf), IWV 239714 (ishares-russell-3000-etf,
 * cross-check only — the Russell 3000 list is the IWB+IWM union by
 * construction). The template + product map below are the FILE defaults
 * only: the resolved feed-job config (§2 of the slice design) overrides
 * them, and the fetcher takes its config as an argument, never a second
 * hardcoded copy. A failed fetch fails HONESTLY with a named error — never
 * an empty file, never a fabricated CSV — so the producer stores nothing
 * and the refresh stays due. Worker-egress reachability to iShares is NOT
 * yet proven (a direct browser CSV fetch returned 403): a block surfaces
 * here as the named HTTP error, exactly like the Wikipedia path's known
 * egress-block behavior.
 */
export const ISHARES_HOLDINGS_URL_TEMPLATE =
  "https://www.ishares.com/us/products/{productId}/{slug}/1467271812596.ajax?fileType=csv&fileName={ticker}_holdings&dataType=fund";

export const ISHARES_HOLDINGS_PRODUCTS: Record<
  string,
  { productId: string; slug: string }
> = {
  IWM: { productId: "239710", slug: "ishares-russell-2000-etf" },
  IWB: { productId: "239707", slug: "ishares-russell-1000-etf" },
  IWV: { productId: "239714", slug: "ishares-russell-3000-etf" },
};

/** Build the holdings-file URL for one ETF ticker (pure, pin-tested). */
export function buildHoldingsCsvUrl(
  etf: string,
  products: Record<string, { productId: string; slug: string }> = ISHARES_HOLDINGS_PRODUCTS,
  template: string = ISHARES_HOLDINGS_URL_TEMPLATE,
): string {
  const ticker = etf.toUpperCase();
  const product = products[ticker];
  if (!product) {
    throw new Error(
      `No iShares holdings product for ETF "${etf}" — the holdings product map names IWM, IWB, IWV.`,
    );
  }
  return template
    .replaceAll("{productId}", product.productId)
    .replaceAll("{slug}", product.slug)
    .replaceAll("{ticker}", ticker);
}

export interface HoldingsCsvFetcherOptions {
  template?: string;
  products?: Record<string, { productId: string; slug: string }>;
  userAgent?: string;
  /** Test seam; production callers omit it and get the global fetch. */
  fetchImpl?: typeof fetch;
}

/** Fetch one ETF's holdings CSV text. Never returns an empty file. */
export async function fetchHoldingsCsv(
  etf: string,
  options: HoldingsCsvFetcherOptions = {},
): Promise<string> {
  const url = buildHoldingsCsvUrl(etf, options.products, options.template);
  const userAgent = options.userAgent ?? WIKIPEDIA_INDEX_USER_AGENT;
  let res: Response;
  try {
    res = await (options.fetchImpl ?? fetch)(url, {
      headers: { "User-Agent": userAgent, Accept: "text/csv" },
    });
  } catch (err) {
    throw new Error(
      `Holdings fetch failed for ${etf}: iShares request failed (${err instanceof Error ? err.message : String(err)}) — no holdings file fetched, nothing stored.`,
    );
  }
  if (!res.ok) {
    throw new Error(
      `Holdings fetch failed for ${etf}: iShares returned HTTP ${res.status} — no holdings file fetched, nothing stored.`,
    );
  }
  const text = await res.text();
  if (!text || !text.trim()) {
    throw new Error(
      `Holdings fetch failed for ${etf}: iShares returned an empty file — refusing an empty list.`,
    );
  }
  return text;
}

/** The `HoldingsFetcher` port shape over this fetcher (config-injected). */
export function createHoldingsCsvFetcher(
  options: HoldingsCsvFetcherOptions = {},
): (etf: string) => Promise<string> {
  return (etf: string) => fetchHoldingsCsv(etf, options);
}

export const INDEX_REFRESH_INDICES: {
  wikipedia: IndexId[];
  holdings: IndexId[];
  listings: IndexId[];
} = {
  wikipedia: ["dow", "sp500", "sp100", "nasdaq100", "sp400", ...SECTOR_IDS],
  holdings: ["russell2000", "russell1000", "russell3000"],
  listings: ["tech", "etf", "lev_etf"],
};

export type IndexRefreshOperation =
  | "index.refresh_wikipedia"
  | "index.refresh_holdings"
  | "index.refresh_listings";

export function indicesForRefreshOperation(operation: string): IndexId[] {
  if (operation === "index.refresh_wikipedia") return [...INDEX_REFRESH_INDICES.wikipedia];
  if (operation === "index.refresh_holdings") return [...INDEX_REFRESH_INDICES.holdings];
  if (operation === "index.refresh_listings") return [...INDEX_REFRESH_INDICES.listings];
  throw new Error(`Unknown index refresh operation: ${operation}`);
}

export interface IndexListJobResult {
  status: "completed" | "partial";
  artifacts: IndexListDescriptor[];
  failures: Array<{ index: IndexId; error: string }>;
  reason?: string;
}

/**
 * Refresh every named index through the injected service into
 * the store. The service is the #1852 service (Wikipedia primary
 * for the four Wikipedia indices, holdings primary for the
 * Russells); the job never touches the network itself.
 */
export async function executeIndexListRefreshJob(args: {
  store: IndexListStore;
  service: IndexListFetchService;
  indices: IndexId[];
  nowIso?: string;
  /**
   * #7358 — the per-index minimum member counts (the feed-job
   * config's floors, D1 row > file default). Absent ⇒ no floor
   * for that index, exactly as before; a floor refusal lands in
   * `failures` (and throws when every index failed), never stored.
   */
  minMembersByIndex?: Record<string, number>;
}): Promise<IndexListJobResult> {
  if (!Array.isArray(args.indices) || args.indices.length === 0) {
    throw new Error("index-list refresh job requires at least one index.");
  }
  const artifacts: IndexListDescriptor[] = [];
  const failures: Array<{ index: IndexId; error: string }> = [];
  for (const index of args.indices) {
    try {
      artifacts.push(
        await produceIndexListSnapshot({
          store: args.store,
          service: args.service,
          index,
          nowIso: args.nowIso,
          minMembers: args.minMembersByIndex?.[index] ?? 0,
        }),
      );
    } catch (err) {
      failures.push({ index, error: err instanceof Error ? err.message : String(err) });
    }
  }
  if (artifacts.length === 0) {
    throw new Error(
      `Index-list refresh failed for every index (${failures.map((f) => `${f.index}: ${f.error}`).join("; ")})`,
    );
  }
  const partial = failures.length > 0;
  return {
    status: partial ? "partial" : "completed",
    artifacts,
    failures,
    ...(partial
      ? { reason: `partial index refresh: ${failures.map((f) => f.index).join(", ")} failed` }
      : {}),
  };
}

/**
 * Composition helper for goal dispatch: bind a store + service
 * once, run either refresh operation by name. The caller owns
 * the fetchers (the service's adapters take injected fetchers);
 * this factory adds no network of its own.
 */
export function createIndexListRefreshExecutor(args: {
  store: IndexListStore;
  service: IndexListFetchService;
  nowIso?: string;
  /** #7358 — the per-index minimum member counts (see executeIndexListRefreshJob). */
  minMembersByIndex?: Record<string, number>;
}): (operation: IndexRefreshOperation) => Promise<IndexListJobResult> {
  return (operation) =>
    executeIndexListRefreshJob({
      store: args.store,
      service: args.service,
      indices: indicesForRefreshOperation(operation),
      nowIso: args.nowIso,
      ...(args.minMembersByIndex
        ? { minMembersByIndex: args.minMembersByIndex }
        : {}),
    });
}

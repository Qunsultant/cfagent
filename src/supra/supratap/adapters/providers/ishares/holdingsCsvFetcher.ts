/**
 * #8032 (#7553 ishares slice) — iShares holdings CSV adapter,
 * moved method by method from src/services/indexListJob.ts into
 * its SupraTap home. Deterministic only: no agent, no Durable
 * Object. Consumers import via the @supra/tap barrel.
 */
/** Named holdings failure — never a silent partial/empty list. */
export class HoldingsFetchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "HoldingsFetchError";
  }
}

export const ISHARES_HOLDINGS_USER_AGENT =
  "OpenAIMP/1.0 (https://openaimp.com; trading-desk@openaimp.com) Mozilla/5.0 (compatible)";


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
    throw new HoldingsFetchError(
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
  const userAgent = options.userAgent ?? ISHARES_HOLDINGS_USER_AGENT;
  let res: Response;
  try {
    res = await (options.fetchImpl ?? fetch)(url, {
      headers: { "User-Agent": userAgent, Accept: "text/csv" },
    });
  } catch (err) {
    throw new HoldingsFetchError(
      `Holdings fetch failed for ${etf}: iShares request failed (${err instanceof Error ? err.message : String(err)}) — no holdings file fetched, nothing stored.`,
    );
  }
  if (!res.ok) {
    throw new HoldingsFetchError(
      `Holdings fetch failed for ${etf}: iShares returned HTTP ${res.status} — no holdings file fetched, nothing stored.`,
    );
  }
  const text = await res.text();
  if (!text || !text.trim()) {
    throw new HoldingsFetchError(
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


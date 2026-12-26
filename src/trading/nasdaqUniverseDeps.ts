/**
 * The Nasdaq universe seam — mirrors YahooScreenerDeps: an injected
 * listings fetcher. Production binds the platform nasdaq provider
 * (bindNasdaqUniverseDeps in screenerPipeline); tests bind fixtures.
 *
 * Leaf contract so options/screen consumers read the seam type
 * without importing the screener pipeline graph.
 */
import { type NasdaqStockListing } from "@supra/tap";

export interface NasdaqUniverseDeps {
  /** Fetch the full listings directory. Throws on failure. */
  fetchListings: () => Promise<NasdaqStockListing[]>;
}

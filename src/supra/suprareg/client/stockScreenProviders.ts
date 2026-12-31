/**
 * Issue #9162 residency move: formerly src/shared/stockScreenProviders.ts,
 * now in the SupraReg client entry beside the catalogue it derives from (Policy Gate check (w)).
 * Issue #8016 — the stock-screen provider list, DERIVED from the one
 * SupraReg catalogue definition: a provider that may serve a stock
 * screen declares the `stockScreen` capability in
 * src/supra/suprareg/catalogue/providers.ts, and this module reads
 * that declaration. The former hand-narrowed literal list here was a
 * redundant duplicate of the catalogue and is gone; this module
 * remains only as the import seam for consumers outside stream B's
 * scope (door schema, generated sections), which migrate to the
 * catalogue import in their own streams.
 *
 * Issue #3990/#4431 semantics preserved: the listings-only provider
 * is excluded (it serves the universe listing, never a run's quotes),
 * and a run naming a non-screen provider refuses by name instead of
 * screening another provider's data.
 */
import {
  STOCK_SCREEN_PROVIDER_IDS,
  type StockScreenProviderId,
} from "../catalogue/providers";

export const STOCK_SCREEN_PROVIDERS: readonly StockScreenProviderId[] =
  STOCK_SCREEN_PROVIDER_IDS;
export type StockScreenProvider = StockScreenProviderId;

export function isStockScreenProvider(value: unknown): value is StockScreenProvider {
  return (STOCK_SCREEN_PROVIDERS as readonly unknown[]).includes(value);
}

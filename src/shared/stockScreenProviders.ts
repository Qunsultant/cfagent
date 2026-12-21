/**
 * Leaf module (#7964): the stock-screen provider ids, defined once
 * in neutral src/shared/ with zero imports so both trading and
 * schema/door modules derive from it directly — neither side
 * enters the other's barrel, so no import cycle can leave
 * STOCK_SCREEN_PROVIDERS undefined at module-evaluation time
 * (trading barrel → suprares doors → trading barrel did exactly that).
 *
 * Issue #3990 — the providers a stock screen may run on: the four
 * that serve quotes. The listings-only provider is excluded by
 * design (it serves the universe listing, never a run's quotes).
 * Issue #5516 derives the type from this one list.
 */
export const STOCK_SCREEN_PROVIDERS = ["etrade", "yahoo", "alpaca", "public"] as const;
export type StockScreenProvider = (typeof STOCK_SCREEN_PROVIDERS)[number];

/**
 * Issue #4431 (S5/N3): the stock-screen provider guard — the four
 * ids a stock-screen run can name. Any other data-provider id
 * (notably `nasdaq`, a listings feed, not a screen provider) is
 * not a screen provider: a run that would name it refuses with
 * FAILURE_NO_SCREENING_PROVIDER instead of screening another
 * provider's data.
 */
export function isStockScreenProvider(value: unknown): value is StockScreenProvider {
  return (STOCK_SCREEN_PROVIDERS as readonly unknown[]).includes(value);
}

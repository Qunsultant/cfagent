/**
 * SupraTap public surface (#7523) — the ONE capability barrel
 * (SW-45, docs/supra/supraway.md; standard capability layout,
 * docs/supra/suprahub.md §4). Consumers import via the @supra/tap
 * alias; no deep imports into Tap internals.
 *
 * Today the client-safe surface is exactly the feed barrel
 * (./feed/index, #7412), which already re-exports seeds/; this
 * root barrel re-exports it unchanged, so repointing @supra/tap
 * here is cycle-safe (feed/ imports nothing from this file) and
 * changes no binding. The two server-only entries keep their
 * aliases for the proven browser-build reason in the feed barrel
 * header: @supra/tap/commands and @supra/tap/registry pull the
 * Workers-only door graph; @supra/tap/seeds likewise, with cycle
 * evidence in supratik/core/feedSchedules.ts (the barrel graph
 * cycles through the schedule services; seed files are leaves).
 * Remainder, named: as #7553 folds
 * feed/ into core/ + ports/ + adapters/ + doors/ and moves the
 * contract, membership, datasets, and providers in, their public
 * surface is exported HERE and the feed barrel retires — consumers
 * never change. No new subpath aliases without cycle/build
 * evidence of the commands/registry kind.
 */
export * from "./feed/index";

/** Home identity marker (#7631 directory structure). */
export const SUPRATAP_IDENTITY = {
  capability: "SupraTap",
  alias: "@supra/tap",
  hub: "WisHub",
  group: "extension",
  home: "src/supra/supratap",
} as const;

/** E*TRADE data-provider strategy (#8044) — server-side adapter home. */
export {
  createETradeDataProvider,
  createETradeDataProviderFromEnv,
  verifyETradeDataProvider,
  type ETradeCaptureDeps,
  type ETradeDataProviderOptions,
  type ETradeDataSurface,
} from "./adapters/providers/etrade/etradeDataProvider";
export { QuoteTrace } from "./adapters/providers/etrade/quoteTrace";
export type { ETradePortfolioResult } from "./adapters/providers/etrade/types";

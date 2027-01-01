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
 * header: @supra/tap/registry pulls the
 * Workers-only door graph; @supra/tap/seeds likewise, with cycle
 * evidence in supratik/core/feedSchedules.ts (the barrel graph
 * cycles through the schedule services; seed files are leaves).
 * Index-list door (#8045) is server-only (@supra/tap/doors, MCP SDK graph), same reason as registry. Remainder, named: as #7553 folds
 * feed/ into core/ + ports/ + adapters/ + doors/ and moves the
 * contract, membership, datasets, and providers in, their public
 * surface is exported HERE and the feed barrel retires — consumers
 * never change. No new subpath aliases without cycle/build
 * evidence of the registry kind.
 */
/**
 * Provider contract first (slice A): vocabulary consumers
 * (optionsProviderContext) read DATA_PROVIDER_IDS at module
 * scope; initializing the contract before the feed/adapter
 * graph keeps the barrel cycle-safe.
 */
export * from "./core/providers/providerContract";
/** Cycle-safe: SupraExe extends this class; initialize before feed graph reaches trading -> SupraExe -> @supra/tap. */
export { TastytradeDataPlatform } from "./adapters/brokers/tastytrade/platform";
/** Seed definitions (#7827): SupraReg consumes through the barrel only. */
export { DEFAULT_PROVIDER_SEEDS } from "./seeds/providers";
export { UNIVERSE_DEFINITIONS } from "./seeds/universes";
export { FEED_JOB_SEEDS } from "./seeds/feedJobs";
export * from "./feed/index";
export { D1EnrichmentStore } from "./adapters/d1EnrichmentAdapter";
export * from "./adapters/providers/ishares/holdingsCsvFetcher";
export * from "./core/indexListJob";
export * from "./core/indexListProducer";
export * from "./core/indexListStrategyFactory";
export * from "./ports/indexListStrategy";
export * from "./adapters/providers/wikipedia/indexHtmlFetcher";
export * from "./adapters/providers/nasdaq/nasdaqListings";

/** Adapter strategies (#8046): Yahoo/Nasdaq providers, Public broker data reads, barrel-only. */
export * from "./adapters/brokers/public/publicData";
export * from "./adapters/providers/yahoo/yahooDataMode";
export * from "./adapters/providers/providerStrategies";

/** Home identity marker (#7631 directory structure). */
export const SUPRATAP_IDENTITY = {
  capability: "SupraTap",
  alias: "@supra/tap",
  hub: "WisHub",
  group: "extension",
  home: "src/supra/supratap",
} as const;

/** E*TRADE broker data strategy (#8044) — server-side adapter home (brokers/etrade). */
export {
  createETradeDataProvider,
  createETradeDataProviderFromEnv,
  verifyETradeDataProvider,
  type ETradeCaptureDeps,
  type ETradeDataProviderOptions,
  type ETradeDataSurface,
} from "./adapters/brokers/etrade/etradeDataProvider";
export { QuoteTrace } from "./adapters/brokers/etrade/quoteTrace";
/**
 * Provider contract, routing, lifecycle, conformance, health and
 * adapters (slice A residency, #7665): moved from
 * src/trading/dataProviders into meaningful SupraTap folders —
 * core/providers (contract/lifecycle/conformance/health/fetch
 * outcome), core/routing (registry: primary + gap-fill routing),
 * adapters/providers (source adapters). Provider identity is
 * SupraReg catalogue data; this barrel is the one consumer entry.
 */
export * from "./core/routing/providerRegistry";
export * from "./core/providers/providerLifecycle";
export * from "./core/providers/providerConformance";
export * from "./core/providers/fetchOutcome";
export * from "./core/providers/providerHealth";
export * from "./adapters/providers/providerAdapters";
/** Provider capture/config ports + adapters (data delegate stubs archived, slice A). */
export * from "./ports/providerCapturePorts";
export * from "./ports/providerConfigPorts";
export * from "./ports/dataProviderPortsProvider";
export * from "./adapters/buildDataProviderPorts";
export * from "./adapters/createProviderCapturePorts";
export * from "./adapters/createProviderConfigPorts";
export * from "./adapters/d1ProviderCaptureAdapter";
export * from "./adapters/d1ProviderConfigAdapter";
export * from "./adapters/inMemoryProviderCaptureAdapter";
export * from "./adapters/inMemoryProviderConfigAdapter";
export type { ETradePortfolioResult } from "./adapters/brokers/etrade/types";

/** One configuration declaration (SupraSet resolution, slice A). */
export * from "./config/feedJobConfiguration";

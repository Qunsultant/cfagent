/**
 * SupraReg client barrel (#7558; barrel-only imports).
 *
 * The client cached view of the catalog: typed API client +
 * version-stamped strategy view, consuming only the v2 catalog
 * routes. Consumers import through `@supra/reg/client`, never the
 * internals, and never the server barrel (`@supra/reg` re-exports
 * Drizzle/D1 modules that must not reach the client bundle).
 */
export * from "./catalogApi";
export {
  STOCK_SCREEN_PROVIDERS,
  isStockScreenProvider,
  type StockScreenProvider,
} from "./stockScreenProviders";
export * from "./strategyCatalogView";
export type { CatalogFileDefinition } from "../seeding/fileDefinitions";

/**
 * The one platform catalogue (#7743) — pure picker data, safe for
 * the client bundle. Consumers select by id; no consumer hardcodes
 * its own provider/universe list (#7788 first client consumer).
 */
export {
  pickerEntries,
  pickerEntry,
  PLATFORM_CATALOGUE,
  UNIVERSES,
  PROVIDERS,
  BROKERS,
  SECTORS,
  MODES,
  BROKER_MODES,
  SCREENER_DATA_MODES,
  SCREEN_MODES,
  CAPABILITIES,
  DATASETS,
  STOCK_SCREEN_PROVIDER_IDS,
  NAV_SURFACES,
  PATTERNS,
} from "../catalogue/index";
export type {
  PickerEntry,
  PickerKind,
  ScreenerDataModeId,
  ScreenModeId,
  BrokerModeId,
} from "../catalogue/index";

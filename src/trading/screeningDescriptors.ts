/**
 * Issue #8328 — screening provider descriptors: pure data, split out of
 * screeningProvider.ts so the browser bundle can import the descriptor
 * table (via src/trading/client.ts) without dragging the runtime
 * registry / screener implementations — and through them the server
 * module graph (node:async_hooks) — into the client. screeningProvider.ts
 * re-exports everything here, so server consumers keep their path.
 */

export type ScreeningProviderAssetClass = "stocks" | "options";

/** Filter capability vocabulary the hub form can ask a provider about. */
export type ScreeningFilter =
  | "search"
  | "limit"
  | "exchange"
  | "price-range"
  | "trend"
  | "contract-type"
  | "dte-range"
  | "min-volume"
  | "min-open-interest"
  | "max-spread";

export type ScreeningProviderKind = "broker-api" | "market-data-api" | "mcp";

/** A client-selectable endpoint variant of a registry provider. */
export interface ScreeningProviderEndpointVariant {
  id: string;
  label: string;
  kind: ScreeningProviderKind;
  endpoint: string;
  filters: readonly ScreeningFilter[];
}

export interface ScreeningProviderDescriptor {
  /** Registry provider id (the provenance id stamped on results). */
  id: string;
  label: string;
  kind: ScreeningProviderKind;
  assetClasses: readonly ScreeningProviderAssetClass[];
  /** The production route that executes this provider, per asset class. */
  routes: Partial<Record<ScreeningProviderAssetClass, string>>;
  /**
   * Endpoint variants the client may offer for this provider, per
   * asset class. The options provider declares none: the hub's options
   * tab is the options research surface, not the adapter-driven form
   * (the #958 S8 design), so getScreeningProviders("options") stays
   * empty — by derivation now, not by a second hand-kept list.
   */
  clientEndpoints: Partial<
    Record<ScreeningProviderAssetClass, readonly ScreeningProviderEndpointVariant[]>
  >;
}

export const STOCK_SCREENING_PROVIDER_ID = "etrade-yahoo-stocks";
export const NEUTRAL_STOCK_SCREENING_PROVIDER_ID = "broker-neutral-stocks";
export const OPTIONS_SCREENING_PROVIDER_ID = "dynamic-options";

const STOCK_PROVIDER_FILTERS: readonly ScreeningFilter[] = [
  "search",
  "limit",
  "exchange",
  "price-range",
  "trend",
];

export const SCREENING_PROVIDER_DESCRIPTORS: readonly ScreeningProviderDescriptor[] = [
  {
    id: STOCK_SCREENING_PROVIDER_ID,
    label: "E*TRADE / Yahoo stock screening pipeline",
    kind: "broker-api",
    assetClasses: ["stocks"],
    routes: { stocks: "/api/etrade/screen" },
    clientEndpoints: {
      stocks: [
        {
          id: "etrade",
          label: "Nasdaq All-Exchange Listing Feed (Live API · E*TRADE Execution)",
          kind: "broker-api",
          endpoint: "/api/etrade/screen",
          filters: STOCK_PROVIDER_FILTERS,
        },
        {
          id: "yahoo-finance",
          label: "Yahoo Finance Engine (Market Data API)",
          kind: "market-data-api",
          endpoint: "/api/v2/screener/screens",
          filters: STOCK_PROVIDER_FILTERS,
        },
      ],
    },
  },
  {
    id: OPTIONS_SCREENING_PROVIDER_ID,
    label: "Dynamic Options Screener",
    kind: "broker-api",
    assetClasses: ["options"],
    routes: { options: "/trading/options/screen" },
    clientEndpoints: {},
  },
  {
    // Issue #3272: the same screening math over the SELECTED broker quotes.
    // The universe is explicit via filter.universe; no broker context is a
    // named refusal, never an empty result.
    id: NEUTRAL_STOCK_SCREENING_PROVIDER_ID,
    label: "Selected broker quotes (neutral stock screen)",
    kind: "broker-api",
    assetClasses: ["stocks"],
    routes: { stocks: "/api/broker/screen" },
    clientEndpoints: {
      stocks: [
        {
          id: "selected-broker",
          label: "Selected broker quotes (explicit universe)",
          kind: "broker-api",
          endpoint: "/api/broker/screen",
          filters: STOCK_PROVIDER_FILTERS,
        },
      ],
    },
  },
];

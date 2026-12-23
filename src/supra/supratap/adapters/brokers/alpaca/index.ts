/**
 * SupraTap Alpaca broker adapter barrel (#8043) — server-only surface,
 * alias @supra/tap/brokers/alpaca. Not re-exported from the client-safe
 * @supra/tap root barrel: optionsData reads credentials/env and imports
 * feed knobs from @supra/tap, so root re-export would cycle and pull
 * server code into the browser graph (same evidence class as
 * @supra/tap/commands and @supra/tap/registry).
 * Registered against seed adapterKind "alpaca-market-data", precedence 1
 * (src/supra/supratap/seeds/providers.ts). Data reads only: options
 * contracts/snapshots/chains + OCC symbol codec. Orders/fills/account
 * remain trading/SupraExe; credentials remain SupraSec boundary.
 */
export * from "./optionsData";
export * from "./credentials";
export * from "./occSymbol";

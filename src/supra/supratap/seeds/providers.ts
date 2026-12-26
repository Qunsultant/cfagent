/**
 * Issue #7523 — the data-provider seed file: the ONE canonical list of
 * ALL nine providers (#8059; five owner-set selectable providers from
 * epic #1116 keep precedence 1-5 unchanged, four added rows follow).
 *
 * This file is the seed source (supratap-SW-1): the SupraFlo seeding job
 * reads these rows and writes them into D1 (agent_data_providers)
 * idempotently — existing rows are untouched, missing rows are
 * inserted. NO runtime code loads provider data into the DB: the
 * port methods (`seedProviderConfigs`, `bootstrapDataProviders`)
 * are the seeding job's write path only, and every runtime read is
 * DB-first with file fallback to this list (read-only in-memory
 * composition, never a DB write).
 *
 * Lifecycle states reflect reality at seed time (#8547, owner
 * ruling 2026-12-24: providers enabled all the time, the platform
 * must work on a fresh DB): configured providers with credentials
 * or public endpoints AND an existing adapter (alpaca, etrade,
 * yahoo, nasdaq; ishares/wikipedia rows) seed "enabled" with the
 * enabled flag on, so the registry gate (lifecycle enabled + flag
 * + registered adapter + capability) resolves immediately after
 * seeding. Descriptor-only rows with no data adapter yet (public,
 * tastytrade, ibkr) stay "registered" + disabled and never
 * resolve until their integration slice enables them.
 *
 * Moved verbatim from `src/data/providerConfigPorts.ts` (#7523):
 * the canonical definition lives here now; that module re-exports
 * it so existing importers keep resolving to the same symbols.
 */
import type { ProviderConfigInput } from "../ports/providerConfigPorts";

/** Every provider identity with a folder home, selectable or descriptor. */
export type ProviderSeedId =
  | "alpaca"
  | "etrade"
  | "public"
  | "yahoo"
  | "nasdaq"
  | "ishares"
  | "wikipedia"
  | "tastytrade"
  | "ibkr";

export interface ProviderSeedRow extends Omit<ProviderConfigInput, "id"> {
  id: ProviderSeedId;
  /** Datasets this provider serves; index sources never serve quotes. */
  datasets: readonly string[];
}

const SELECTABLE_PROVIDER_SEEDS: readonly ProviderSeedRow[] = [
  {
    id: "etrade",
    adapterKind: "etrade-service",
    lifecycleState: "enabled",
    enabled: true,
    datasets: ["quotes", "optionsChains"],
    precedence: 2,
    // Per-user OAuth tokens live in the SessionStore "etrade" namespace
    // (etrade:token:<ENV>:<login>, #1066) — a reference, never a value.
    credentialRef: "sessionstore:etrade:token",
    config: { tokenNamespace: "etrade", environments: ["TEST", "PROD"] },
  },
  {
    id: "public",
    adapterKind: "public",
    lifecycleState: "registered",
    enabled: false,
    datasets: ["quotes"],
    precedence: 3,
    credentialRef: null,
    config: {},
  },
  {
    id: "yahoo",
    adapterKind: "yahoo-finance",
    lifecycleState: "enabled",
    enabled: true,
    datasets: ["historicalBars", "fundamentals", "news"],
    precedence: 4,
    credentialRef: null, // public endpoints + crumb session; no credentials
    config: {},
  },
  {
    id: "nasdaq",
    adapterKind: "nasdaq-listings",
    lifecycleState: "enabled",
    enabled: true,
    datasets: ["screenUniverse", "listings"],
    precedence: 5,
    credentialRef: null, // public listings feed; no credentials
    config: {},
  },
  {
    id: "alpaca",
    adapterKind: "alpaca-market-data",
    lifecycleState: "enabled",
    enabled: true,
    datasets: ["quotes", "optionsChains", "historicalBars"],
    precedence: 1, // Alpaca paper precedence (owner 2026-12-14, #7743)
    // Deploy-time Worker env keys (marketDataResearch.ts reads ALPACA_API_KEY
    // et al.) — the env var NAME is the reference, never the value.
    credentialRef: "env:ALPACA_API_KEY",
    config: { dataUrl: "https://data.alpaca.markets" },
  },
];

/**
 * #8059 — rows added so catalogue/picker/precedence see every provider.
 * Lifecycle honest (#8547): ishares/wikipedia are enabled index-list
 * sources (public endpoints, fetchers exist; datasets scoped, never
 * quote providers); tastytrade/ibkr are registered + disabled
 * descriptors until their data adapters land in supratap. D1 seeding
 * still writes only the selectable five (DEFAULT_PROVIDER_SEEDS) —
 * widening DataProviderId is its own slice.
 */
export const ALL_PROVIDER_SEEDS: readonly ProviderSeedRow[] = [
  ...SELECTABLE_PROVIDER_SEEDS,
  {
    id: "ishares",
    adapterKind: "ishares-holdings",
    lifecycleState: "enabled",
    enabled: true,
    datasets: ["holdings", "screenUniverse"],
    precedence: 6,
    credentialRef: null, // public ETF holdings files; no credentials
    config: {},
  },
  {
    id: "wikipedia",
    adapterKind: "wikipedia-index-tables",
    lifecycleState: "enabled",
    enabled: true,
    datasets: ["reference", "screenUniverse"],
    precedence: 7,
    credentialRef: null, // public reference tables; no credentials
    config: {},
  },
  {
    id: "tastytrade",
    adapterKind: "tastytrade-market-data",
    lifecycleState: "registered",
    enabled: false,
    datasets: ["quotes", "optionsChains"],
    precedence: 8,
    // Per-user OAuth2 refresh tokens in the tastytrade credential
    // namespace (tastytrade:cred:<SIDE>:<login>) — reference, never value.
    credentialRef: "sessionstore:tastytrade:cred",
    config: { credentialNamespace: "tastytrade" },
  },
  {
    id: "ibkr",
    adapterKind: "ibkr-mcp-market-data",
    lifecycleState: "registered",
    enabled: false,
    datasets: ["quotes"],
    precedence: 9,
    credentialRef: "oauth:ibkr", // hosted MCP OAuth; reference only
    config: {},
  },
];

/** The five selectable providers seeded to D1 today, unchanged. */
export const DEFAULT_PROVIDER_SEEDS: readonly ProviderConfigInput[] = SELECTABLE_PROVIDER_SEEDS;

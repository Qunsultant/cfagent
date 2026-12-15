/**
 * Issue #7523 — the data-provider seed file: the ONE canonical list of
 * the five owner-set providers (epic #1116, decision comment
 * 6358627401), in owner precedence order.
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
 * Lifecycle states reflect reality at seed time: the four existing
 * providers are "configured"; "public" is a descriptor only —
 * "registered", no adapter until its integration slice. NOTHING is
 * seeded "enabled": enablement is a deliberate lifecycle act (P4),
 * never a seed default.
 *
 * Moved verbatim from `src/data/providerConfigPorts.ts` (#7523):
 * the canonical definition lives here now; that module re-exports
 * it so existing importers keep resolving to the same symbols.
 */
import type {
  ProviderConfigInput,
} from "../../../data/providerConfigPorts";

export const DEFAULT_PROVIDER_SEEDS: readonly ProviderConfigInput[] = [
  {
    id: "etrade",
    adapterKind: "etrade-service",
    lifecycleState: "configured",
    enabled: false,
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
    precedence: 3,
    credentialRef: null,
    config: {},
  },
  {
    id: "yahoo",
    adapterKind: "yahoo-finance",
    lifecycleState: "configured",
    enabled: false,
    precedence: 4,
    credentialRef: null, // public endpoints + crumb session; no credentials
    config: {},
  },
  {
    id: "nasdaq",
    adapterKind: "nasdaq-listings",
    lifecycleState: "configured",
    enabled: false,
    precedence: 5,
    credentialRef: null, // public listings feed; no credentials
    config: {},
  },
  {
    id: "alpaca",
    adapterKind: "alpaca-market-data",
    lifecycleState: "configured",
    enabled: false,
    precedence: 1, // Alpaca paper precedence (owner 2026-12-14, #7743)
    // Deploy-time Worker env keys (marketDataResearch.ts reads ALPACA_API_KEY
    // et al.) — the env var NAME is the reference, never the value.
    credentialRef: "env:ALPACA_API_KEY",
    config: { dataUrl: "https://data.alpaca.markets" },
  },
];

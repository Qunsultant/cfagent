---
type: survey
status: snapshot
domains: [integration, platform, data]
capabilities: [SupraVia]
issue: "#6926"
adr: []
---

# Circuit-breaker pattern, platform-wide — survey for #6926

Surveyed 2026-11-30 ~13:08 EST on fresh main `11edbe051`
(`~/workspace/cfagent-work`), answering the user's 2026-11-30 17:19 UTC
question: "where else [is the] circuit-breaker pattern implemented...
is it platform-wide?"

## Answer in one line

Yes, platform-wide — but through ONE class and ONE construction site,
so the fix is one place, not five. Every provider breaker is a
`DurableCircuitBreaker` from the same shared per-isolate registry, and
every one of them carried the same constructor-hydration hazard that
killed the E*TRADE feed run.

## The pattern's footprint

- **One class with the hazard:** `DurableCircuitBreaker`
  (`src/breakers/durableBreakerAdapter.ts:62`). Its constructor started
  the D1 state load immediately (`this.hydration = this.hydrateOnce()`,
  :81) and `execute()` awaited it (`ensureHydrated()`, :148-150).
  Any request that built a breaker without executing it left a dead
  promise; the next request's `execute()` awaited it forever.
- **One construction site:** `createDurableBreakerRegistry`'s `create()`
  (`src/breakers/createBreakerPorts.ts:122-129`). No other site in `src/`
  constructs a `DurableCircuitBreaker` (verified by `rg`).
- **Five provider ids, eagerly constructed:** `BREAKER_PROVIDER_IDS`
  (`src/breakers/breakerPorts.ts:48-54`) = `etrade`, `public`, `yahoo`,
  `alpaca`, `nasdaq`. Both registries built one breaker per id at
  registry creation — the durable one at
  `createBreakerPorts.ts:129`, the in-memory one at
  `breakerPorts.ts:331`.
- **One lazy id:** `hybrid` is not in the list; it is created on demand
  by `breakerFor()` (`src/services/marketDataResearch.ts:3412`) — same
  class, same hazard once constructed.
- **One shared registry:** `defaultBreakerRegistry()`
  (`createBreakerPorts.ts:175-188`) is module-level shared per isolate.
  The FIRST request in an isolate that touches it constructed all five
  durable breakers and started five D1 reads. A status read that ended
  without executing poisoned all five at once — the next feed, screen,
  or research call on ANY provider would hang the same way.
- **One call layer:** `withBreaker` (`src/breakers/breakerDecorator.ts:42`)
  is the single layering point; every provider call goes through it.

## Call sites per provider (all through the same class)

- **etrade** — `src/services/etrade.ts:645` (single-quote
  `fetchQuoteDetailed`), `:707`/`:710`/`:718` (`fetchQuotesRemote` batch).
- **public** — `src/services/publicData.ts:394` (quotes), `:863`
  (price history).
- **yahoo** — `src/services/marketDataResearch.ts:3398`,
  `src/trading/platformHistory.ts:173`, `src/services/shardExecutors.ts:413`,
  `src/supra/supraflo/adapters/screenerPipelineJobs.ts:2362,2414`,
  `src/agents/screener-agent.ts:2293,3600,3671`.
- **alpaca** — `src/services/marketDataResearch.ts:3404` (via
  `BreakerWrappedMarketDataProvider`).
- **nasdaq** — `src/services/nasdaqListings.ts:79,89`.
- **hybrid** — `src/services/marketDataResearch.ts:3412`.

## What is NOT affected

- The in-memory registry (`createBreakerRegistry`,
  `breakerPorts.ts:325`) also eagerly constructs, but
  `InMemoryCircuitBreaker` takes no store and starts no async load in
  its constructor — no cross-request promise exists there. It is the
  fallback when durability is configured late (warning
  `breaker.durability_configured_late`); production uses the durable
  path once `configureDefaultBreakerDurability()` runs at server entry.
- `MarketDataBreakerWrapper` (`src/breakers/marketDataBreakerWrapper.ts:182`)
  wraps the same breakers via `withBreaker` — no second implementation.

## Status of the fix (builder tree, read-only check 2026-11-30 ~13:08 EST)

The in-progress #6926 build (`~/workspace/ooda-followups/fix-6926`,
uncommitted, 26 files changed) already fixes this at the class level:

1. `durableBreakerAdapter.ts` — constructor starts NO load; hydration
   starts lazily in `ensureHydrated()` on first `execute()` (and in
   `reset()` so a reset before first execute still persists).
2. `createBreakerPorts.ts` — the durable registry no longer eagerly
   constructs all five ids; `breakerFor()` builds on demand, and
   `snapshots()`/`resetAll()` materialize all ids only for their own
   contracts.

So the fix as built is platform-wide by construction: one class change
covers etrade, public, yahoo, alpaca, nasdaq, and hybrid. What remains
is the builder's verification (tests, local build, PR open on the user's
go-ahead per the main chat) plus live verification in the owner's
Chrome — and, separately, the token half: no E*TRADE token is stored
(last live check 2026-11-30 ~12:17 EST, still absent in all scopes),
and the token-store code is in scope to fix if the E*TRADE OAuth
reconnect does not persist.

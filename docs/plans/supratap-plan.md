---
type: plans
owner: ceo-aimp
status: active
issue: "#8042"
---

# SupraTap — Plan

Capability document: [`docs/supra/supratap.md`](../supra/supratap.md).
SupraWay: [`docs/supra/supraways/supratap-supraway.md`](../supra/supraways/supratap-supraway.md).
Solution: [`docs/architecture/solution/supratap-solution.md`](../architecture/solution/supratap-solution.md).

## Sequence status

- #8042 provider move-in: Tastytrade broker home, IBKR/Tastytrade
  config seeds, and the provider port family move whole-file as-is
  into SupraTap homes; behaviour unchanged. Importer repoint and
  delegate-shim archive remain #8050. Remaining outside code #8035.
- Providers read, brokers are classified by source; credentials live
  in SupraSec identity, never in the data adapter home.

## Tastytrade data/execution split (issue 8042)

Owner ruling: data in SupraTap, execution in SupraExe. The SupraTap
Tastytrade platform is data-only (`TastytradeDataPlatform`:
status/accounts/positions/quotes/order history); order preview
(dry-run), execution, placement, and cancel live in
`src/supra/supraexe/adapters/brokers/tastytrade/platform.ts`, composing
the data platform. No execution export remains in SupraTap.
## Seeding conformance delta (#7827, #8070 successor)

Touched in this slice: 16 file(s) under `src/supra/supratap/`
(adapters/brokers, adapters/d1ProviderCaptureAdapter.ts, adapters/d1ProviderConfigAdapter.ts, adapters/inMemoryProviderCaptureAdapter.ts, adapters/inMemoryProviderConfigAdapter.ts, client.ts, feed/catalog, feed/pipeline). Seed definitions live in `src/supra/supratap/seeds/` and register in the generated seed index; the SupraReg seeding engine (SupraFlo R2, startup-gated) is the one seeding place — no capability-local seeding, catalogue, or config copy beside it. Duplicates removed in this
slice stay archived path-mirrored with superseded-by markers
(SupraOne); merged is not delivered — owner Docker proof
(readiness ready, catalogue/provider/route counts, clean-reseed
stages > 0, FK 0) is owed after merge before #7827 closes.


## Slice A — residency and one configuration (#7665)

Delivered in this slice: provider/routing/config logic resident
in `src/supra/supratap` meaningful folders, consumers migrated
to the one barrel, originals archived proof-based, cadence
removed from definitions (freshness budget only, SupraTik owns
schedule), one configuration declaration with SupraSet
resolution. Named residue for later slices: direct source
endpoints in `src/services` (market-data research, quote
source setting), the E*TRADE client/platform outside the home
(`src/trading/etrade`, execution-adjacent — split data from
execution before moving), remaining config homes
(`src/config` broker/mode/universe files), and the cadence
config view in the client/route surface converging onto the
SupraTik schedule surface. Merged is not live: Docker/live
proof after serial merge.

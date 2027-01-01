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


## Slice 3 — One job, declared parameters (in progress)

The parameterized acquisition runner lands in
`src/supra/supratap/core/acquisition/` with dataset strategies,
acquisition ports, behaviour tests, and the declared job
definition builder. Evidence in this slice: shard planning at
declared sizes, sequential and capped-parallel execution,
gap-fill of missing symbols/fields only, merged provenance with
delayed completeness and freshness verdicts, declared universe
dependency refusal and hydration dispatch, and Yahoo-only
equivalence with broker plus gap-fill. Remaining in the plan:
generated interface and scheduling surface (Slice 4), platform
capability leverage (Slice 5), and deployed live proof (Slice 6);
merged is not live.

Consumer evidence added on DEFECTS fix: `feed.acquire` registered on the feed step registry and reached by SupraFlo's composed registry, proven by the generated mirrored contract suite; flat manual curated-universe suite retired into the mirrored generated suite, index-list delegate remainder archived with importers repointed to the barrel, census baseline regenerated in-diff (nonResident and manualTest each shrink by one). Remaining: generated interface and scheduling surface (Slice 4), non-quotes dataset adapter legs and platform capability leverage (Slice 5), deployed live proof (Slice 6).

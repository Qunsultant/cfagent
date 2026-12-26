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

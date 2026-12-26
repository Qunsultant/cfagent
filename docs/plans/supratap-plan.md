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

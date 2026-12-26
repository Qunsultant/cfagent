---
type: plans
owner: ceo-aimp
status: active
issue: "#8042"
---

# SupraSec — Plan

Capability document: [`docs/supra/suprasec.md`](../supra/suprasec.md).
SupraWay: [`docs/supra/supraways/suprasec-supraway.md`](../supra/supraways/suprasec-supraway.md).
Solution: [`docs/architecture/solution/suprasec-solution.md`](../architecture/solution/suprasec-solution.md).

## Sequence status

- #8042 broker credential seam: Tastytrade credential store, OAuth
  session, and account verification live in SupraSec identity beside
  the existing broker OAuth modules; broker binding and config
  defaults stay in SupraTap. Behaviour unchanged; legacy path is a
  delegate-only re-export pending #8050.

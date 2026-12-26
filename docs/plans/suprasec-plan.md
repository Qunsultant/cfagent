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

- #8711 screener quota identity: quota charges reconcile the stable
  identity from the first-run canonical `login:<login>` users row
  when no alias row exists (ambiguous/absent fails closed); the paid
  seam names non-quota start failures
  `FAILURE_SCREENER_PAYMENT_WORKFLOW_UNAVAILABLE` with the exact
  cause. Owner Docker screener proof owed after merge; production
  deploy held, merged is not live.

SupraPub static MCP scopes derive from the one access declaration
`src/supra/suprapub/core/operationAccess.ts` (#8741, screener
precedent) — generated in `mcpPermissionPorts.ts`, never hand-listed,
so the gate cannot drift from the `defineDoor` permission.

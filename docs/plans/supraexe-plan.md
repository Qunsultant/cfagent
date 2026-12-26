---
type: plans
owner: ceo-aimp
status: active
issue: "#8042"
---

# SupraExe — Plan

Capability document: [`docs/supra/supraexe.md`](../supra/supraexe.md).
SupraWay: [`docs/supra/supraways/supraexe-supraway.md`](../supra/supraways/supraexe-supraway.md).
Solution: [`docs/architecture/solution/supraexe-solution.md`](../architecture/solution/supraexe-solution.md).

## Sequence status

## Tastytrade execution home (issue 8042)

Owner ruling: data in SupraTap, execution in SupraExe.
`src/supra/supraexe/adapters/brokers/tastytrade/platform.ts`
(`TastytradeTradingPlatform`) composes the SupraTap data platform and
adds the write path only: order preview (dry-run), human-approved
execution, placement, and cancel. Human approval before any trade.

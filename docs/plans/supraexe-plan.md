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
# supraexe plan

## Seeding conformance delta (#7827, #8070 successor)

Touched in this slice: 1 file(s) under `src/supra/supraexe/`
(seeds/index.ts). Seed definitions live in `src/supra/supraexe/seeds/` and register in the generated seed index; the SupraReg seeding engine (SupraFlo R2, startup-gated) is the one seeding place — no capability-local seeding, catalogue, or config copy beside it. Duplicates removed in this
slice stay archived path-mirrored with superseded-by markers
(SupraOne); merged is not delivered — owner Docker proof
(readiness ready, catalogue/provider/route counts, clean-reseed
stages > 0, FK 0) is owed after merge before #7827 closes.

Gateway #8769: operations defined once with `defineOperation`, API+MCP through the one Hono middleware gateway (`registerApiOperations`/`registerMcpOperations`); baseline `docs/architecture/standards/suprahub-development-process.md`.

# GRCHub — Governance, Risk & Compliance Platform

**Status:** Hub document, 2026-12-17 (hub reallocation, owner ruling
2026-12-17). Program: Composable Platform Program #7665; SupraPre #7691,
SupraAud #7667, SupraIVV #7770 (SupraAud and SupraIVV transferred from
SecHub 2026-12-17). Platform definition:
[`suprahub.md`](../suprahub.md) §1/§3.

GRCHub is the governance, risk, and compliance platform of SupraHub:
the independence triad. It sets the limits (SupraPre), records the
verdicts (SupraAud), and proves correctness independently
(SupraIVV) — the three assurance functions that must stay independent
of the hubs they govern. GRCHub executes nothing and decides no trust;
it gates, verdicts, and verifies. Every other hub consumes GRCHub
through generated gateway operations.

## 1. Capabilities owned

| Capability | Doc | Role in this hub |
|---|---|---|
| SupraPre | [`../suprapre.md`](../suprapre.md) | Pre-execution risk gates: limits, circuit breakers, kill switches, refusals. The limits half of the triad — every execution path passes its generated gateway operations before value moves. |
| SupraAud | [`../supraaud.md`](../supraaud.md) | Performance and alpha-decay audit; the verdict over ledger evidence, with audit reporting. The verdicts half of the triad. |
| SupraIVV | [`../supraivv.md`](../supraivv.md) | Independent verification & validation: selective capability suites, pins/censuses, preflight, nightly verdicts. Deterministic only. The proof half of the triad. |

## 2. Generated gateway operations (public API / MCP surface)

- **Risk-guard operations** — limit checks, circuit-breaker state, kill
  switch state, and refusal records (SupraPre). Refusals are data:
  every refusal is recorded and readable, never silent.
- **Audit operations** — audit verdict write/read and audit reporting
  (SupraAud) over SupraRec ledger evidence; verdicts never mutate
  the evidence they judge.
- **Verification operations** — suite selection, preflight, and verdict
  reads (SupraIVV); verdicts record through SupraRec/SupraAud ports
  and never write security or execution state.
- **MCP tools** — the same operations generated as MCP tools with the same
  schemas; no second surface.

## 3. Deployment

In-process in the SupraHub composition today (Docker
Compose/Miniflare). Target: GRCHub as its own hub worker in the
hub-composition model (`docs/supra/suprapod.md` §7), so assurance
keeps running — and keeps its evidence — independently of the hubs
it governs.

## 4. Ownership

Owner: CLO-arsi (legal, risk, compliance, governance). Daily
governance: GRCHub capability programs (#7691, #7667, #7770) report
through the fleet daily-products mechanism. Allocation is stated in
[`suprahub.md`](../suprahub.md) §1 and here; capability documents do
not restate it.

## 5. Boundaries

- Within GRCHub: SupraPre limits, SupraAud verdicts, SupraIVV proves
  — one assurance boundary, no duplicate logic.
- SecHub decides trust (SupraSec) and carries context (SupraWho);
  GRCHub consumes both through generated gateway operations and writes no security state.
  Security evidence flows into SupraRec; verdicts over it are
  GRCHub's.
- OpsHub executes (SupraExe) only inside SupraPre's limits — the
  separation of duties: GRC gates, Ops executes, neither does the
  other's job.
- InvHub mandates investment policy (SupraCap); GRCHub gates it and
  verdicts its outcomes, never sets the mandate.

## 6. Status

- **Building:** SupraIVV selective-suite mechanism (#7748/PR #7761
  landed; way suprahub-SW-21); SupraAud verdict operations over the
  SupraRec run ledger; SupraPre risk-guard operations for the SupraExe
  path.
- **Retiring:** audit and verification evidence held outside the
  SupraRec ledger folds into it (#5264 audit-store consolidation);
  verdicts recorded in SecHub-era surfaces move behind SupraAud
  generated gateway operations.

## 7. Gaps and prioritized plan

| # | Gap | Close it | Enables |
|---|-----|----------|---------|
| 1 | SupraAud verdict operations not yet the single verdict surface | Route all verdict writes/reads through SupraAud | One verdict record, no second verdict path |
| 2 | SupraPre refusals not yet consumed uniformly by every execution path | Wire risk-guard operations into SupraExe and SupraFlo dispatch | No execution outside limits |
| 3 | Nightly IVV verdicts not yet a gating input to the merge queue | Publish verdicts as a queue input | Independent proof before merge |

## 8. References

- Platform definition: [`suprahub.md`](../suprahub.md) §1/§3/§6
- Base/extension partition: [`suprapod.md`](../suprapod.md) §3/§5/§7
- Fleet operating plan: `docs/agentic-org/operating-plan.md`
- Programs: SupraPre #7691, SupraAud #7667, SupraIVV #7770 (parent
  #7665); IVV mechanism #7748 / PR #7761

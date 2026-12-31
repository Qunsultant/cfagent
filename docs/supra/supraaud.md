# SupraAud — the performance audit capability

**Status:** Capability document, 2026-12-01. Issue: #7033.
**Capability map:** [`supralab.md`](supralab.md).
**Identity:** `src/supra/supraaud/core/identity.ts` is the capability identity record; its allocation fields conform to [`suprahub.md`](suprahub.md) §1.

Governed by [`supralab.md`](supralab.md) §1 governing rule: every change is full-stack and platform-wide by default, defined and implemented once and only once, and reused without duplication; exceptions require named grounds.

SupraAud owns performance evaluation and alpha-decay auditing: live vs
simulated, drift detection. It judges — a verdict names whether a strategy,
a run, or a track record performed, and by how much. A verdict is a judgment
with provenance, not an opinion.

SupraAud does not allocate capital. It judges; SupraCap allocates.

## 1. Audit contract

1. **A verdict names its comparison.** Live vs simulated, with the drift
   detected. A verdict without a comparison is not an audit.
2. **Verdicts carry provenance.** A verdict names the records it judged.
   A verdict without records is not evidence.
3. **Live judgment stays live.** Simulated evaluation is SupraSim's.
   SupraAud judges live performance; it does not re-judge a simulation as
   if it were live.
4. **Honest status.** Evaluation exists; continuous alpha-decay auditing is
   incomplete. A capability that is not continuous does not claim to be.

## 2. Auditing on main

Evaluation exists, in Workers evaluator services with D1 verdict/provenance
records; Analytics Engine and OTel serve as operational signals only.
Continuous alpha-decay auditing is incomplete.

## 3. Boundaries

- **SupraAud vs SupraSim:** SupraSim evaluates before capital. SupraAud
  judges live vs simulated. Simulated judgment stays simulated; live
  judgment is SupraAud's.
- **SupraAud vs SupraCap:** SupraAud judges. SupraCap allocates. A verdict
  never sizes a position.
- **SupraAud vs SupraKno:** SupraKno remembers verdicts. SupraAud makes
  them. A stored verdict is memory; the judgment is SupraAud's.
- **SupraAud vs SupraLin:** SupraLin traces lineage over SupraRec records.
  SupraAud judges over the same evidence. Tracing is not judging.

## 4. Landed vs open

**Landed on main:**

- Performance evaluation with D1 verdict/provenance records.

**Open:**

- Continuous alpha-decay auditing incomplete (supralab.md §4). The gap is a
  stated boundary, not a tracked issue in this record.

## Platform qualities, products, and features

This capability is independently configurable through SupraSet and independently
deployable as a platform in a multi-Worker environment by boundary: its products,
features, configuration, records, and deployment seams are named here so it can be
configured, deployed, scaled, secured, reused, and maintained without duplicating
another capability's implementation. Current deployment state remains as stated in
the landed-vs-open section above.

**Complete enumeration scope:** every product surface in this capability's contract
on main is listed below. Finite code/registry lists are enumerated in full. Registry
data rows remain single-sourced in their code/config reader and are enumerated by
that reader's validation, not copied into this document as a second list.

| Product | Complete features | Evidence |
|---|---|---|
| Performance evaluation | Live vs simulated comparison; drift detection; verdicts with provenance | Workers evaluator services; D1 verdict/provenance records, supralab.md §3 |

**Qualities:** loosely coupled through named ports/gateway/records, highly cohesive
around the one capability boundary above, secure by fail-closed named refusals,
scalable through the Cloudflare mapping in [`supralab.md`](supralab.md), reusable
through the one definition/implementation rule, and maintainable through the
landed-vs-open evidence in this document.


SecHub documents: [plans](../plans/sechub-plans.md) · [architecture](../architecture/domains/security/sechub-architecture.md) · [design](../architecture/solution/sechub-solution.md) · [hub](hubs/sechub.md). Capability document not absorbed (#8003). #CISO-bhdm
## Residency (#8125 slice 2, 2026-12-22)
Security-audit units live in the SupraAud home (`src/supra/supraaud/`):
audit log and audit policy ports in `ports/`, store adapters and their
composition factories in `adapters/`, and the audit gate, chain
verification, and tamper alert in `core/`. Consumers import the one
`@supra/aud` barrel; no deep imports into capability internals. The former
data/services locations are archived path-mirrored with zero callers,
pinned by `tests/supra/supraaud/static/supraaud-residency.static-pin.small.i3.test.ts`. Audit-report
projection and adaptation-audit units remain with their owning
capabilities (reporting and lineage) and are not security-audit store
code. #CISO-bhdm

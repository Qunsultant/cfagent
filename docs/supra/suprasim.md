# SupraSim — the strategy evaluation capability

**Status:** Capability document, 2026-12-01. Issue: #7033.
**Capability map:** [`supralab.md`](supralab.md). **Execution account:**
[`supraflo.md`](supraflo.md).

Governed by [`supralab.md`](supralab.md) §1 governing rule: every change is full-stack and platform-wide by default, defined and implemented once and only once, and reused without duplication; exceptions require named grounds.

SupraSim owns strategy evaluation and simulation before capital is risked.
An evaluation takes a strategy and a market, runs it, and returns a result
with a quality and a simulated outcome. Simulation is the rehearsal; live is
the performance, and SupraSim never confuses the two.

SupraSim does not allocate capital, place orders, or judge live performance.
SupraCap allocates; SupraExe executes; SupraAud judges live vs simulated.

## 1. Evaluation contract

1. **Evaluation is before capital.** A strategy is evaluated before it
   touches capital. An evaluation that runs after capital is risked is not
   an evaluation; it is an audit.
2. **Simulated is labelled simulated.** A simulated outcome carries its
   simulation identity. A simulated result presented as live performance is
   not a result; it is a misrepresentation.
3. **Results are records.** An evaluation result names its strategy, its
   inputs, and its outcome. A result without inputs is not evidence.
4. **Tick-level replay is not available.** The boundary is stated, not
   hidden: simulation exists; tick-level market replay does not.

## 2. Evaluation on main

Strategy evaluation exists, in Workers bounded computation and Workflows for
long simulations, with D1 run/results metadata and R2 artifacts. Tick-level
replay is not available today.

## 3. Boundaries

- **SupraSim vs SupraRes:** SupraRes finds candidates and states hypotheses.
  SupraSim evaluates strategies before capital is risked. A screen is not an
  evaluation and an evaluation is not a screen.
- **SupraSim vs SupraAud:** SupraSim evaluates before capital. SupraAud
  judges live vs simulated performance and alpha decay. Simulated judgment
  stays simulated; live judgment is SupraAud's.
- **SupraSim vs SupraCap:** SupraSim returns evaluation results. SupraCap
  decides allocation. An evaluation never allocates.
- **SupraSim vs SupraExe:** SupraSim never places an order. Orders are
  SupraExe's, gated by SupraPre.
- **SupraSim vs SupraBox:** An evaluation that needs isolation runs inside
  SupraBox. Isolation is not evaluation.

## 4. Landed vs open

**Landed on main:**

- Strategy evaluation with D1 run/results metadata and R2 artifacts.

**Open:**

- Tick-level market replay not available (supralab.md §4). The gap is a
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
| Strategy evaluation | Evaluation before capital; simulated outcome with quality; D1 run/results metadata; R2 artifacts | Workers bounded computation; Workflows for long simulations, supralab.md §3 |

**Qualities:** loosely coupled through named ports/gateway/records, highly cohesive
around the one capability boundary above, secure by fail-closed named refusals,
scalable through the Cloudflare mapping in [`supralab.md`](supralab.md), reusable
through the one definition/implementation rule, and maintainable through the
landed-vs-open evidence in this document.

# SupraIVV ways — build, optimize, consume

Capability: [`../supraivv.md`](../supraivv.md). Governing cross-cutting
way: suprahub-SW-21 (quality way) in [`../supraway.md`](../supraway.md).

## The build way (supraivv-SW-1)
Build IVV by moving the existing selector/preflight/pin mechanism into the
SupraIVV home by rename — never a second selector. Every capability builds
its mirrored suite `tests/supra/<capability>/`; new tests land mirrored,
flat suites migrate on touch, census-pinned.

## The optimize way (supraivv-SW-2)
Optimize selection only with evidence: classification reason named on
every run, cross-cutting full fallback fail-closed, threshold in config,
nightly full suite retained, first-attempt merge rate measured in daily
duty. A selective run that misses an affected test is an IVV defect (Bug
type), root-caused same day.

## The consume way (supraivv-SW-3)
Consumers (CI, preflight, daily duty, capability lanes) consume IVV
verdicts and selection through the one mechanism; no lane builds its own
test picker, pin list, or quality gate. Proposer ≠ approver: builder
claims never substitute for IVV evidence.

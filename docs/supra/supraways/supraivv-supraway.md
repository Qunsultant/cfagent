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

Rendered-page tracking consumes the same one-mechanism rule: the Playwright route universe is generated from the one nav catalogue (every route dispositioned template/hub/shell/exception), selection and duration budget are config-externalized, nightly runs all configured routes and PRs run related + critical smoke, advisory separate from blocking screener tests (#8168), and advisory at enrollment: the queue verdict is required-checks-by-name from externalized config, advisory excluded, missing required fails closed — one verdict mechanism, no whole-rollup veto. See `docs/architecture/domains/cicd/machinery-reference.md`.

Generated QA tools (#8526): ts-morph/ast-grep/fast-check/Stryker proving slice — generated property tests and AST checks replace manual pins; see docs/supra/supraivv.md.

Generated mirrored tests (#8621): new tests land mirrored
`tests/supra/<capability>/`, generated classified per QA grammar (#8187); every
capability-code PR generates its mirrored delta and retires at least
one flat manual test on equivalence — Policy Gate check (r) fails
named otherwise. See docs/supra/supraivv.md.

## The generated-tests way (#8612)

Generate tests from the one definition through the one
component (`src/supra/supraops/generation/`); never hand-write
a pin, list, or private generator where generation covers.
Enhance the registered generator in place when it does not
meet a need, so one solution evolves. Generated artifacts are
regenerated with `gen:all`, never hand-edited; `gen:check`
drift failure is a defect in the change, not a pin to flip.

Manual census way (#8643): generate the family, retire the
equivalent manual test in the same PR, census down — never
add-only. The gate derives the census; nobody maintains a count.

Automated live proof (#8614): every merge is proved against the rebuilt
Docker system by the one harness (`npm run proof:live`), evidence is
machine-readable, failures become owned issues automatically, and a
failure closes only on a passing re-proof — recursive self-improvement
is mechanical, not chat verification.

Surface-testing way (#8744): state per surface where it is actually
tested, required vs advisory, and the named gap — never imply journey
coverage from server-side proof. Proof selection is all/one/some and
fail-closed; a partial proof records its suites in evidence and never
reads as a full one.

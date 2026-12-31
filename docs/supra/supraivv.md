# SupraIVV — independent verification & validation

**Status:** Capability document, 2026-12-15. Program: #7770 under Composable Platform Program
parent #7665; extension capability composing on SupraPod base #7697
(base-17 unchanged). Design: [`docs/architecture/solution/supraivv-solution.md`](../architecture/solution/supraivv-solution.md).
Ways: [`supraways/supraivv-supraway.md`](supraways/supraivv-supraway.md).
Governing quality way: suprahub-SW-21 in [`supraway.md`](supraway.md).

**Canonical live-proof specification (owner, 2026-12-28): this
document is the one document fully defining automated live proof**
for SupraHub (P0, #9061 combined cycle). The daily optimization
plan, solution/machinery documents, orghub.md, and the CAIO
decision record carry pointers to this document only; no
fragmented live-proof definition lives elsewhere. The complete
specification is the "Automated live proof — canonical
specification" section below.

SupraIVV owns independent verification & validation for SupraHub: proving,
independently of the builder, that a change does what it claims and breaks
nothing it should not — selective capability-suite testing, pin/census
evidence, preflight, nightly full-suite verdicts, and first-attempt merge
quality. Deterministic only: no agent classes, no Durable Objects, no
chat/turn logic. A thin agent may drive IVV operations over MCP later; IVV
itself never thinks.

**Honest status:** capability defined and registered 2026-12-15 (owner
direction). Mechanism already landed under #7748/PR #7761: affected-test
selector, pin registry/catalogue, preflight gate, nightly full suite.
No `src/supra/supraivv/` home yet and `tests/supra/` does not exist —
home move (#7771) and mirrored-suite reorganization (#7772) are named
slices, not claimed done.

## 1. What SupraIVV owns

- **Test selection** — affected-test classification per PR (import graph,
  textual references, pin registry), fail-safe full fallback for
  cross-cutting diffs, threshold in config.
- **Capability suites** — `tests/supra/<capability>/` mirrors
  `src/supra/<capability>/`; each capability owns its suite, IVV owns the
  routing/census that proves a SupraFlo-only diff runs the SupraFlo suite
  plus named consumers/pins, not the full suite.
- **Pins & censuses** — pin registry/catalogue, conformance censuses,
  stale-base and pin-impact preflight.
- **Verdicts & metrics** — nightly full-suite result, first-attempt merge
  rate, flaky quarantine; evaluated in daily Composable duty.
- **Independence** — proposer ≠ approver: IVV evidence is produced by the
  mechanism, not asserted by the builder.

## 2. Boundaries

- **vs SupraAud:** SupraAud judges performance/alpha-decay and keeps audit
  verdict records; SupraIVV verifies change correctness before merge.
  IVV verdicts record through SupraRec/SupraAud ports (#7774).
- **vs SupraSec:** SupraSec decides trust (allowed); SupraIVV proves
  quality (correct). Neither writes the other's state.
- **vs SupraPod:** SupraPod is the base platform definition; SupraIVV is
  an extension capability composing on it, filed under #7665 with
  mechanism work tracked from #7748.
- **Used:** SupraRec, SupraAud, SupraReg, SupraSet, SupraLin (ports).
  **Not used:** SupraFlo execution, SupraPay, SupraExp surfaces.

## 3. Slices

Definition/docs/mappings (#7770, this PR) → home move by rename (#7771) →
mirrored capability suites + routing proof (#7772) → selective-CI
hardening + metrics (#7773) → evidence doors only with a real consumer
(#7774). No fabricated surface: no API/MCP door is advertised before a
consumer exists.

## Platform qualities, products, and features

| Product                | Features                                                                                                                                                                                                          | Evidence            |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| Selective CI           | Affected classification, pin triggers, full fallback, nightly full                                                                                                                                                | #7761 on main       |
| Preflight              | Stale-base, pin-impact, local CI replication                                                                                                                                                                      | #7761 on main       |
| Capability suites      | Mirrored tests per capability, routing proof                                                                                                                                                                      | Design; #7772       |
| IVV verdicts           | Nightly/first-attempt metrics in daily duty                                                                                                                                                                       | Design; #7773/#7774 |
| Rendered-page tracking | Generated route universe, dispositioned profiles, nightly all / PR related+smoke, advisory — including at enrollment: verdict is required-checks-by-name, advisory shards excluded, missing required fails closed | #8168; cicd.md      |

SecHub documents: [plans](../plans/sechub-plans.md) · [architecture](../architecture/domains/security/sechub-architecture.md) · [design](../architecture/solution/sechub-solution.md) · [hub](hubs/sechub.md). Capability document not absorbed (#8003). #CISO-bhdm

No manual pins (#8523): generated QA and generated contract tests from operation definitions replace hand-maintained pins.

## Generated QA tools (#8526)

ts-morph, ast-grep, fast-check and Stryker are the generated-QA toolset:
property tests generated from definitions (fast-check), AST/codemod
checks generated from the source tree (ts-morph, ast-grep rules in
`config/rules/qa/`), and mutation testing config (`config/stryker.config.json`).
Generated invariants replace manual pins; a missing verdict is
pending/fail-closed, never a weakened check. SupraIVV owns the QA
standard/selection/verdict, capabilities own their classified tests,
SupraOps owns CI execution; this composes with generator #8116.

Formatter (Prettier, changed files), Knip unused-code report artifact, and
dependency-cruiser architecture rules run mechanically via modular
`scripts/supraops/` invoked by `.github/workflows/supraops-qa.yml`
(existing CI untouched). Rules: client-no-server, capability barrel-only,
agent-no-deterministic-internal, no-circular, no-NLQ, no-doors,
no-legacy-command, no-direct-provider; gate diffs exact (rule, from, to) violation tuples against the base ref
and fails only on violations the change introduces — no count baseline
pin to go stale or flip.

## Generated mirrored tests, manual retirement per PR (#8621)

Owner direction 2026-12-25: with every PR the manual tests go away,
generated tests come into play, and the test folder structure maps to
the capability folder structure. Mechanically enforced by Policy Gate
check (r) in the one gate (`scripts/ci/policy_gate.py`), diff-derived
only, no hand pin/list: no new flat manual test files (added tests
under `tests/supra/<capability>/`, generated tests classified mirrored per QA standard (#8187)
`tests/supra/<capability>/<level>/<subject>.<type>.<size>.<integrity>.test.ts`;
flat `tests/generated/` fails);
touching `src/supra/<capability>/**` requires a generated mirrored
test delta for that capability from the one CTO generation pipeline
(#8163/#8116, generated component #8612); a capability-code PR retires
at least one flat manual test (rename/move into the mirrored suite
preserving titles per check (i), or delete on named
generated-equivalence) until none remain. SupraIVV owns the
standard/verdict, CTO owns generation, SupraOps owns CI execution;
check (q) (#8610) carries the `Generation:` declaration, check (r)
proves the delta. Manual tests retire only on generated equivalence —
the IVV verdict, never the builder's assertion.

## Generated operation-contract tests (#8612)

The one generation component for tests lives in the SupraOps
generation pipeline home `src/supra/supraops/generation/`
(pipeline #8163, CTO-mbshr single owner #8116, CDO-mha7
pipeline collaborator): one `Generator` contract, one
`GeneratorRegistry`, one `GenerationRunner`; `gen:all`
regenerates, `gen:check` is the CI drift gate, and the
SupraOps QA runner executes it automatically for every lane.
From the one operation definition (#8578: operation, field-level
zod schema, permission, service) it generates deterministic
seeded contract cases (valid/invalid), definition invariants,
REST/MCP alias parity, catalogue parity, and the permission
matrix (anonymous/wrong-scope/exact-scope/wrong-tenant/
expired-credential, default deny). No second test schema, no
hand list, no manual pins where generation covers; generated
artifacts are never hand-edited (drift fails CI); manual tests
retire only on equivalence proof. Every lane consumes and
optimizes/enhances this same component in place — a second
generator is drift even when it works. First consumer:
SupraTap on the gateway registrar (#8599, PR #8601).
Partial, named: persona/audience, tenant binding, HITL,
audit, and immutable operationId wait for the #8578 definition
fields; `missingSecurityMetadata` names them and strict mode
fails closed until they land.

## Manual census ratchet (#8643)

Owner direction 2026-12-25, documented and mechanically
implemented in the same PR: a generated family retires its
equivalent manual test in the same PR, the manual census goes
down, and net manual growth fails. Census definition: a manual
test is a live test file whose name carries no `generated`
marker and which does not live under a `generated/` directory;
generated suites/artifacts are reproducible from the one
definition and drift-checked in SupraOps QA; authored inputs
are neither. The census is derived from the tree at base and
head by Policy Gate check (r) — no stored baseline or hand pin
(the stated 2779 flat manual tests at #8621 is history, not a
constant). Per-family manual counts never increase; total must
strictly decrease on code/generated PRs while manual tests
remain; docs-only PRs are exempt. Equivalence bar: per-test
mapping (operation/invariant/generated IDs, titles preserved),
assertion superset across principals/doors/verdicts/side
effects, permission matrix, HITL and audit where the definition
carries those fields, API/MCP parity; missing definition fields
(#8578) are named exceptions, never silently claimed. Rename
to a mirrored manual suite is not retirement; deletion/archive
on generated equivalence is.

## Automated live proof — canonical specification (#8614, P0 #9061)

Merged is not live, and live proof is not a manual chat checklist.
This section is the complete specification; every other document
points here.

**Ownership.** SupraIVV owns the verdict and the journeys.
SupraOps owns execution (CI/QA machinery, artifacts, failure-issue
loop). CTO generation owns definitions/catalogue. Lanes contribute
harness slices through this mechanism, never a parallel gate or
framework.

**Existing frameworks/libraries only.** Playwright journeys
(`tests/supra/supraivv/playwright/journeys/*.spec.ts`, discovered, filename = journey id,
classified `journeyMeta`); the existing live-proof runner
`scripts/ci/deploy/live-proof.mjs` (`npm run proof:live`) and
evidence schema `supraivv-live-proof/1`; fast-check property tests
and generated contract tests from operation definitions; gateway
API/MCP parity through the one SupraVia gateway (served catalogue
set-equal with MCP protocol listing, advertised == callable, auth
fail-closed); the OrgHub scorecard/dashboard consuming the
verdict; GitHub Actions artifacts carrying evidence. No custom
parallel proof framework, dashboard, or catalogue.

**Automation.** The proof runs automatically on every deploy and
in the Docker CI leg against the rebuilt system, consuming only
generated/recorded surfaces: app shell, generated OpenAPI/Scalar,
served MCP catalogue vs protocol listing, Docker health, recorded
readiness state, and Playwright journeys. Suites are
config-externalized (`config/ci/quality-gates.json` `ci.ivv`,
`config/ci/deploy.json` `liveProof`): `docker`, `api`, `mcp`,
`ux`, `journeys`, `counts`; unknown/empty selection fails closed
named. Exit 0 only when every check passes.

**Human journeys.** Referrals (rules seeded, balance surface,
console errors 0), payment (gate/charge/verify/receipt/compensate
counts, negative paths coded by name), screener (paid run
scanned > 0, no `instance.invalid_id`, outputs delivered),
outputs (report/delivery evidence), credits (credited and
consumed captured as counts), negative paths (auth fail-closed,
persona denial coded and audited, generic/500 failure is a
failure), and API/MCP parity. A journey that cannot run for a
named gap fails closed named or records the gap in evidence —
never a silent skip, never a banner pass.

**Checks and counts (config-externalized, expected vs actual).**
`ci.ivv.expectedCounts`: legacy tables 0, journal 1=1 (exactly
one migration stage recorded for the one journal), seed areas 18,
definitions 53, providers 9, routes 5, foreign-key violations 0,
startup run-count exactly 1 across readiness polls (recorded
state unchanged by polling; readiness reads state, never triggers
a job — zero coupling), referral rules >= 1. Counts derive from
the recorded readiness state; a count the state does not record
fails closed named (`LIVE_PROOF_COUNTS_NOT_RECORDED`), never
estimated. Mismatch fails by name
(`LIVE_PROOF_COUNTS_MISMATCH`).

**Legs and evidence.** Two legs, same proof: `existing-volume`
and `wipe-volume` (pristine first-run). Each leg emits one
`supraivv-live-proof/1` JSON evidence artifact (schema, issue,
base URL, started-at, suites, leg, named gaps, counts, checks
with expected/actual/pass, verdict) uploaded as a GitHub Actions
artifact; on failure an issue-ready summary feeds the owned
failure-issue loop: merge -> proof -> failure issue -> fix ->
re-proof, closing only on a passing verdict. The OrgHub
scorecard/dashboard consumes the verdict and counts into the
daily trend (orghub.md §6.8, pointer only there).

**Named gaps (carried in evidence, never hidden).**
Signed-in CI session (#8549): signed-in UI/paid journeys require
the session; absence is named in evidence until it lands. The
no-session Docker leg asserts scanned>0 or the exact coded error
verbatim and never `instance.invalid_id`; paid scanned>0 is
asserted on the signed-in leg only.
Credits capture: credits credited/consumed counts are a required
assertion not yet captured by the proof. Frontend results
discard: the CPO frontend results-discard defect must be caught
by journey assertions, not absorbed as a pass.

**Versioning and optimization.** This specification is versioned
in this document; changes land in the PR that learns them, with
config counts changed only in config and evidence schema changes
versioned (`supraivv-live-proof/1` until a breaking change earns
`/2`). Optimization means: asserted counts and journeys increase,
named gaps close, manual proof shrinks to zero, and the trend on
the OrgHub dashboard shows it — measured by census and verdict,
not asserted.

## Playwright folders — tests, fixtures, proof (#7772, owner 2026-12-30)

Playwright specs are tests (classified acceptance/journey family,
check (r)), not fixtures and not proof. Exact folders:
`tests/supra/supraivv/playwright/` (rendered-conformance + journeys),
`tests/supra/supraivv/fixtures/playwright/` (reviewed screenshot
baselines), `tests/supra/supraivv/proof/playwright/` (automated run
artifact: tracking-summary JSON, captures, runner output; generated
every run, gitignored). Structure defined in
`docs/architecture/solution/suprahub-solution.md` section 8.2;
execution in `docs/supra/supraops.md`. The current 17 baselines are
the experimental baseline moved blob-identical; the reviewed real
baseline replaces them as named residue — an unreviewed baseline is
never compared as proof. Signed-in journeys need a session
(`LIVE_PROOF_COOKIE`); absence is named residue, never coverage.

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

## Executors — itemized index

SupraIVV is not Playwright only. Playwright is one executor; the
verdict is the composition of every applicable executor below.
Each item is clickable and jumps to its defining section in this
document. An executor that cannot run for a named gap records
that gap in evidence and fails closed when selected — never a
silent skip, never a banner pass.

- [Playwright journeys](#playwright-journeys) — generated
  customer-journey proof executed in a real browser.
- [API contract](#api-contract) — generated REST contract cases
  against the one operation definition.
- [MCP contract and parity](#mcp-contract-and-parity) — MCP
  protocol listing, catalogue parity, advertised == callable.
- [Docker and live proof](#docker-and-live-proof) — rebuilt
  system proof on both volume legs, counts expected vs actual.
- [Security](#security) — auth fail-closed, permission matrix,
  secret/dependency/code scanning verdicts.
- [Data](#data) — schema, seed, journal, foreign-key and
  recorded-state integrity counts.
- [Performance](#performance) — budget verdicts on the surfaces
  the definition declares performance-critical.
- [Accessibility](#accessibility) — rendered-surface
  accessibility verdicts on generated journeys.
- [Generated contract tests](#generated-contract-tests) —
  definition invariants and permission matrix, generated.
- [Property, mutation and QA tools](#property-mutation-and-qa-tools)
  — fast-check, Stryker, ts-morph, ast-grep and architecture
  rules, generated from definitions/source.
- [Test selection and capability suites](#test-selection-and-capability-suites)
  — affected-suite routing, full fallback, nightly verdict.
- [Pins, censuses and manual retirement](#pins-censuses-and-manual-retirement)
  — derived censuses only; manual tests retire on equivalence.

### Executor folder structure (owner, 2026-12-30)

Every executor has its folder structure created up front, whether
or not its mechanism is wired yet — structure first, wiring named
as residue, never claimed as coverage. One executor, one folder;
specs, fixtures and proof nested under the executor, grouped by
owning hub, then capability (ownership: `docs/supra/suprahub.md`
section 3B; one externalized definition in
`config/ci/quality-gates.json` `ci.supraivv`, no hand registry —
`executors.json` retired. The structure is generated, never hand
padding in git: `scripts/generate/generate-supraivv-contract.mjs`
materializes every executor/kind/hub/capability folder on
`npm run gen` (gitignored scaffold trees; Playwright real
specs/fixtures/proof stay tracked), and the generated contract
test in `tests/supra/supraivv/component/` derives its
expectations from that config and proves the folders on disk
after gen — a clean checkout without gen has no scaffold folders
and claims none):

```text
tests/supra/supraivv/
  playwright/{specs,fixtures,proof}/<hub>/<capability>/
  api/{specs,fixtures,proof}/<hub>/<capability>/
  mcp/{specs,fixtures,proof}/<hub>/<capability>/
  docker/{specs,fixtures,proof}/<hub>/<capability>/
  security/{specs,fixtures,proof}/<hub>/<capability>/
  data/{specs,fixtures,proof}/<hub>/<capability>/
  performance/{specs,fixtures,proof}/<hub>/<capability>/
  accessibility/{specs,fixtures,proof}/<hub>/<capability>/
```

Specs are the tests, generated from the definition wherever
generation covers the behavior (manual only for custom behavior);
fixtures are reviewed expected-output records; proof is generated
run evidence, never hand-written. Playwright is wired; the other
executors are scaffolded structure with wiring as named residue.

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
(`tests/supra/supraivv/playwright/specs/journeys/*.spec.ts`, discovered, filename = journey id,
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

## Executor definitions

One definition per executor. SupraIVV owns the verdict and the
selection; SupraOps owns CI/Docker execution machinery and
artifacts; the owning capability owns its custom behavior;
generation owns everything derived from the one definition.
Evidence for every executor lands in the same proof artifact
family (`supraivv-live-proof/1` for live legs, CI artifacts for
merge legs) with expected vs actual — proof is generated by
the run, never hand-written.

### Playwright journeys

Generated from the customer-journey definition and the recorded
route/nav universe; hand-written only for custom behavior the
definition cannot express. Executes real browser flows —
menus, sub-menus, tabs, sub-tabs and actions the journey
declares — against the rebuilt system. Specs are tests,
reviewed screenshots are fixtures, run output is proof (see
the Playwright folders section below). Signed-in journeys need
a session; absence is a named gap (#8549), never coverage.

### API contract

Generated REST contract cases (valid/invalid) from the one
operation definition, executed against the generated gateway
surface. Covers schema, error format, tenant/broker binding
and default-deny. Hand cases only for custom business
behavior; generated cases are never hand-edited, drift fails
`gen:check`.

### MCP contract and parity

MCP protocol listing set-equal with the served catalogue,
advertised == callable, REST/MCP alias parity for the same
operation definition, auth fail-closed. Copilot reaches MCP
over protocol only; parity is proven through that same path,
never in-process.

### Docker and live proof

The automated live proof specification above: rebuilt Docker
system, `existing-volume` and `wipe-volume` legs, suites
`docker`, `api`, `mcp`, `ux`, `journeys`, `counts`, exit 0
only when every check passes. Merged is not live; this
executor is the live verdict.

### Security

Auth fail-closed and persona-denial negative paths, the
generated permission matrix (anonymous/wrong-scope/exact-scope/
wrong-tenant/expired-credential, default deny), secret
scanning, dependency review and code scanning verdicts
consumed into the IVV verdict — SupraSec decides trust,
SupraIVV proves the change did not break it. A missing
security verdict is pending/fail-closed, never a weakened
check. Named gap: security executor results are not yet
composed into the one `supraivv-live-proof/1` artifact;
until they are, each scanner verdict is required by name in
CI and the gap is carried in evidence.

### Data

Schema/journal/seed integrity as counts expected vs actual:
legacy tables, journal stage, seed areas, definitions,
providers, routes, foreign-key violations, startup run-count
exactly 1 across readiness polls. Counts derive from recorded
readiness state; an unrecorded count fails closed named,
never estimated. Data migration DO-to-D1 never happens; D1
starts empty and this executor proves the empty-start state.

### Performance

Budget verdicts for the surfaces and operations the
definition declares performance-critical: response-time and
resource budgets are externalized configuration, measured on
the rebuilt Docker system, expected vs actual in evidence.
Named gap: no performance executor is wired yet — budgets,
measurement harness (existing frameworks/libraries only) and
artifact composition are residue, carried named until the
executor runs; an unmeasured budget is never claimed met.

### Accessibility

Rendered-surface accessibility verdicts executed on the
generated Playwright journeys: every captured route and
declared sub-view is checked, violations fail by name with
the route and rule. Named gap: no accessibility executor is
wired into the journeys yet — checks, rule set (existing
frameworks/libraries only) and artifact composition are
residue, carried named until the executor runs; an unchecked
surface is never claimed accessible.

### Generated contract tests

Definition invariants, seeded valid/invalid cases, catalogue
parity and the permission matrix generated by the one
generation component (see "Generated operation-contract
tests" above). Manual tests retire only on generated
equivalence proven here.

### Property, mutation and QA tools

fast-check property tests generated from definitions,
Stryker mutation verdicts, ts-morph/ast-grep AST checks,
formatter, Knip and dependency-cruiser architecture rules
(see "Generated QA tools" above), executed mechanically in
SupraOps QA. Generated invariants replace manual pins.

### Test selection and capability suites

Affected-test classification per PR (import graph, textual
references, pin registry), capability-mirrored suites under
`tests/supra/<capability>/`, fail-safe full fallback for
cross-cutting diffs, nightly full-suite verdict. Selection
never silently narrows: unknown impact runs more, not less.

### Pins, censuses and manual retirement

Derived censuses only — manual-test, non-resident and archive
censuses computed from the tree at base and head by the one
Policy Gate; no hand pin/list. Every code/generated PR
shrinks a named census; rename to a mirrored manual suite is
not retirement (see "Manual census ratchet" above).

## Playwright folders — tests, fixtures, proof (#7772, owner 2026-12-30)

Playwright specs are tests (classified acceptance/journey family,
check (r)), not fixtures and not proof. Exact folders:
`tests/supra/supraivv/playwright/specs/` (the tests: rendered-conformance + journeys),
`tests/supra/supraivv/playwright/fixtures/` (reviewed screenshot
baselines), `tests/supra/supraivv/playwright/proof/` (automated run
artifact: tracking-summary JSON, captures, runner output; generated
every run, gitignored). Structure defined in
`docs/architecture/solution/suprahub-solution.md` section 8.2;
execution in `docs/supra/supraops.md`. The experimental 17-picture
baseline remains at its flat paths, never compared as proof, until
reviewed real fixtures replace it — then it is deleted in that same
completion commit (no archive without a proven successor). Signed-in journeys need a session
(`LIVE_PROOF_COOKIE`); absence is named residue, never coverage.
Playwright classification (#7772): `tests/supra/supraivv/playwright/**/*.spec.ts` is the classified Playwright acceptance/journey family in check (r), alongside legacy `tests/e2e/` until the rename lands.

Playwright classification: the Policy Gate mirrored-test check reuses the one `_is_classified_playwright_test` classification in `check_r_helpers.py`; classified specs in `tests/supra/supraivv/playwright/` (and legacy `tests/e2e/` until the rename lands) are not unclassified mirrored tests.

Scope note: Playwright journeys scope capability is supraivv; classified home is tests/supra/supraivv/playwright.

Declaration note: generated zero-do-boundary family retirement equivalents are named in PR #9099.
Declaration note: generated family retirement equivalents are named in PR #9099 Generation line.

## Real Playwright baseline — complete, generated, advisory (#7772)

The experimental 17-picture baseline is retired as a comparison
source. The real baseline is generated from the one registry
`src/supra/supraexp/config/nav-config.json` by
`stateUniverse()` in
`scripts/ci/selection/playwright-route-universe.mjs`: every route,
menu, sub-menu, tab, sub-tab, deep-link and generated-action mention
is dispositioned, deduplicated to canonical rendered states, and
listed in `fixtures/baseline-manifest.json` with its fixture name.
`specs/baseline.spec.ts` creates one test per state;
`specs/rendered-conformance.spec.ts` keeps route geometry.

**Advisory now, enforce later (owner 2026-12-31).** The baseline is
complete — entire platform, real fixtures, hub/capability grouping,
all/some/none selection, time budget — and advisory: missing fixture
(`BASELINE_FIXTURE_MISSING`), screenshot diff (`BASELINE_DIFF`),
overflow/no-heading, generic error, console/page error, unsigned
session, undispositioned action and time-budget excess are recorded
as findings in the proof artifact/report and do not fail CI or PRs.
Playwright was advisory and working before #9166; the fail-closed
change in this PR broke shard 1 and is removed. Enforcement is one
config flip later: `ci.playwright.baseline.enforcement` in
`config/ci/quality-gates.json` from `"advisory"` (default) to
`"enforcing"` — the same findings then fail, no spec rewrite.

Signed-in: dev mode asserts the deterministic dev identity in DOM;
Docker mode uses `LIVE_PROOF_BASE_URL` + `LIVE_PROOF_COOKIE`;
absence is a recorded `BASELINE_SIGNED_IN_SESSION_MISSING` finding,
never a silent skip and never a CI failure while advisory. Determinism (fixed clock,
seeded random, locale/timezone/color/reduced-motion, disabled
animations, hidden caret) is externalized in
`config/ci/quality-gates.json` `ci.playwright.baseline`.

Actions: every visible interactive element on every state is
inventoried in proof. Safe controls are clicked and form controls
filled/selected/checked with mutating and external requests
intercepted and fulfilled deterministically, so no trade, payment or
delete leaves the browser. Unsafe-labelled controls are not clicked;
each is dispositioned in proof with the exact matched pattern.
Undispositioned action = recorded finding in proof (advisory).

Fixtures update only by explicit reviewed
`--update-snapshots` in the same PR that changes the surface; the
manifest regenerates from the registry in the same PR. Proof
(`proof/baseline-proof-*.json`, schema
`supraivv-playwright-baseline/1`) is generated every run with
expected vs actual state/mention/action counts, and the same
proof is written to config `ci.playwright.baseline.proof.uploadDir`
(`test-results/`, the path ci.yml uploads as the Playwright
report artifact) so the advisory findings survive CI as an
inspectable artifact; `proof/` itself is gitignored local
evidence. PR/merge-group shards execute the related+smoke
selection; nightly/dispatch/Docker execute all states — a PR
shard never claims the full 241-state capture.

Full-page capture scrolls all: `specs/baseline-capture.ts` scrolls
the window and every scrollable element stepwise (lazy/virtualized
mounting), expands scroll containers, asserts the fullPage fixture,
then restores styles/scroll. Parameters externalized in
`ci.playwright.baseline.capture`; proof records scroller/step counts
per state. Playwright `fullPage` alone is not full capture.

Fixtures are grouped by hub then capability:
`fixtures/<hub>/<capability>/<state>-chromium-linux.png`, hub and
capability derived from the merged nav-config route record
(hub/product/feature/capability, #9154) in the generated manifest —
never a flat picture pile, never hand-sorted. Denominator re-derived
from merged nav-config: 241 canonical states, 551 mentions (48 routes

- 8 menus + 117 sub-menus + 8 deep-links + 185 sub-tabs + 185
  actions), 25 hub/capability groups; the stale 519-mention manifest is
  regenerated, never reused. One nav-config orphan
  (`submenu:sandbox:sandbox-checkout`, parent not a route) is
  dispositioned in config `ci.playwright.baseline.orphanOwners`
  (finhub/suprapay, checkout-route owner) until SupraExp records its
  hub/capability in nav-config.

Selection and time budget are config only, never UX:
`ci.playwright.baseline.selection` is all/some/none with per-hub and
per-capability overrides (capability wins over hub wins over
default; some = only `someStates` ids; unknown hub/capability/mode/
state fails closed; excluded states named in proof).
`ci.playwright.baseline.timeBudget` {totalMs, perStateMs,
failOnExceed} fails the run by name
(`BASELINE_TIME_BUDGET_EXCEEDED`) when exceeded.

Fixture generation is owed, not claimed: reviewed fixtures for every
selected state are generated by an explicit `--update-snapshots` run
against the running app (Codespace/CI, Node from `.nvmrc`), reviewed,
then a fail-closed rerun without update must pass before this
baseline is called done. Until then every missing fixture fails
`BASELINE_FIXTURE_MISSING` by name.

# SupraIVV — independent verification & validation

**Status:** Capability document, 2026-12-15. Hub: **SecHub** (quality/assurance).
Owner: **CISO-bhdm**. Program: #7770 under Composable Platform Program
parent #7665; extension capability composing on SupraPod base #7697
(base-17 unchanged). Design: [`docs/architecture/solution/supraivv-solution.md`](../architecture/solution/supraivv-solution.md).
Ways: [`supraways/supraivv-supraway.md`](supraways/supraivv-supraway.md).
Governing quality way: suprahub-SW-21 in [`supraway.md`](supraway.md).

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

## Automated Docker live proof (#8614)

Merged is not live, and live proof is not a manual chat checklist.
`scripts/ci/live-proof.mjs` (`npm run proof:live`) runs against the
rebuilt Docker/compose system and consumes only generated surfaces:
app shell, generated OpenAPI document (Scalar Try-It cookie/bearer
schemes, catalogue path documented), Scalar UI, and the served MCP
catalogue compared set-equal with MCP protocol listing
(tools/resources/prompts advertised == callable). Counts are read from
the running system, never pinned. Catalogue/MCP auth is fail-closed:
`LIVE_PROOF_TOKEN` or `LIVE_PROOF_COOKIE` must be supplied, a missing
credential is a named failure, never a skip. Evidence is
machine-readable JSON (`--evidence`); on failure an issue-ready summary
(`--issue-body`) feeds the owned failure-issue loop in the SupraOps
Docker CI job (#8548/#8549): merge -> proof -> failure issue -> fix ->
re-proof, closing only on a passing verdict. SupraIVV (CISO) owns the
verdict, CTO generation owns the definitions/catalogue, SupraOps owns
CI execution; lanes contribute harness slices, never a parallel gate.

Surface map (#8744): live proof is server-side only (api/mcp/ux suites,
selectable all/one/some, unknown/empty fails closed) — it does not
drive Copilot/autopilot/scheduler/webhook/UX customer journeys. Where
each surface is actually tested, required vs advisory, and the gap
owner are stated in
`docs/architecture/solution/supraivv-solution.md` (Surface testing
map). Closing mechanism: `ci.ivv` profiles + generated journey
inventory, CISO verdict; no parallel harness.

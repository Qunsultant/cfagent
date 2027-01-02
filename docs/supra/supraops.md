# SupraOps — Capability Definition

## 0. Document control

| Field               | Value                                                      |
| ------------------- | ---------------------------------------------------------- |
| Capability          | SupraOps                                                   |
| Document type       | Capability definition (business orientation: what and why) |
| Solution design     | `docs/architecture/solution/supraops-solution.md`          |
| Implementation plan | `docs/plans/supraops-plan.md`                              |
| Index               | `docs/supra/supraops/index.md`                             |

### 0.1 Table of contents

1. Business outcome
2. Scope and boundaries
3. Capability definition detail
4. Capability-definition gate
5. Daily generated SupraOne proof
6. Generation module
7. Derived zero-DO invariant
8. Manual census consumption
9. OrgHub dashboard generation and archive
10. Docker workerd optional dependency
11. Docker npm install resilience
12. Root layout
13. Allocation (owner via CIO, 2026-12-25 21:58 EST)
14. Generation — one-document model (owner, 2026-12-25)
15. QA — who owns what (named explicitly)
16. Docker live proof after merge
17. One home (owner, 2026-12-25)
18. Delivery model (owner, 2026-12-16; harvested from )
19. Merge process — queue only, no merge windows (owner, 2026-12-25)
20. SupraOps — build, verify, deliver, release, operate, automate
21. SupraOps — build
22. SupraOps — verify
23. SupraOps — deliver
24. Agent
25. SupraHub title fields
26. Summary
27. Type
28. Linked issue
29. Related issues
30. Full report
31. Checklist
32. Pre-merge checklist — first-attempt merge
33. Surface checklist
34. Systemic check
35. Loose-ends register
36. Full-stack proof
37. Live verification
38. Process documentation impact
39. Out of scope
40. Reuse class
41. Dependencies
42. SupraOps — release
43. SupraOps — operate
44. SupraOps — automate
45. SupraOps automation plan — full automation of GitOps and CI/CD
46. Generation + CI/CD machinery
47. DB evolution — complete, tool-based
48. Baseline idempotence
49. QA stack unmasked
50. Owner-review enforcement
51. Generated folder structure — execution
52. Changelog

## 1. Business outcome

SupraOps delivers SupraHub changes safely, quickly, and repeatably:
every change is generated from a single capability definition where
applicable, verified mechanically before merge, merged through native
platform configuration, and proven live after merge. The outcome is
maximum benefit in the least time, with the least risk and resources:
no duplicate process, no hand-authored surface that generation owns,
and no custom solution where underlying platform configuration suffices.

### 1.1 Documentation is the overarching document

Documentation defines and directs the solution. It is updated
**first**, before code; code is then brought in sync with the
documentation, never the reverse. Where past code changed without
documentation, the next touching change corrects the documentation
in the same change.

### 1.2 Every change updates relevant documentation

Every pull request updates the relevant owning-capability
documentation — there is no pull request without a documentation
update. The documentation reflects what the change enables: how the
capability is improved, which new product features are introduced,
how it integrates with other capabilities and hubs over API/MCP, and
which technical improvement it makes by leveraging capabilities
through APIs rather than direct references. Each hub is individually
deployable and integrates with other hubs over API/MCP only.

### 1.3 Shared checklist, no bottleneck

The approval checklist is the shared standard for the whole fleet;
no single reviewer is the bottleneck. Review process home:
`docs/agents/roles-and-review.md`. Duty roster home:
`docs/supra/supraone.md` section 5. Checklist home:
`docs/supra/supraops/verify.md` with the single criteria registry.

## 2. Scope and boundaries

### 2.1 In scope

Delivery automation, generation pipeline, verification gates,
census/ratchets, closure proof, and retirement of superseded process.

### 2.2 Out of scope

Business capability logic itself; issue sequencing (plan document only).

## 3. Capability definition detail

## 4. Capability-definition gate

## 5. Daily generated SupraOne proof

The daily SupraOne proof is mechanically generated in the one
generation pipeline: `scripts/generate/generate-supraone-proof.mjs`
(in `gen:all`/`gen:check`) consumes the existing archive census
(`scripts/ci/archive-census.mjs`, the census layer — no
parallel census) through the one proof component
(`src/supra/supraops/generation/supraOneProof.ts`) and writes
`src/generated/supraone-proof.generated.json` (ratchet counts,
verdict, failures, delta vs prior artifact). `--json` prints every
named gap: successor-less entries, deprecated successors, duplicate
groups, archive-equals-live, evidence-record gaps. An unnamed
survivor fails the proof verdict; any gap count rising vs the
prior artifact fails `gen:check` named. No hand list, no hand pin.

SupraOps CI enforces the capability definition in the one SupraHub solution baseline
(`docs/architecture/solution/suprahub-solution.md`)
through Policy Gate check (u): added or expanded manual
catalogue/registry/door surfaces fail named, including existing-file
expansion, rename to `operations.ts`, fake definition/generated
names or projections, incomplete or retired-spelling
defineDoor/defineOperation declarations, and retired
scope/inputSchema/outputSchema/handler entries beside a conforming
declaration (owner exact bypass 2026-12-26, ). Check (w)
derives the capability-residency census outside
`src/supra/<capability>/` (allowlist `config/residency.json`,
trusted-base read): per-family and total never increase, and a
capability-code PR shrinks the total strictly down until zero.
Static `.html` assets/entry shell are not capability code and are
not counted.
The SupraOps home barrel (`src/supra/supraops/index.ts`, )
exports the generation surface; `generation/` and `qa/` are the
resident surfaces recorded in the one-way register. The same PR
retires the flat merge-queue auto-enqueue manual test into the
generated mirrored suite under `tests/supra/supraops/component/`
(titles preserved) and archives the deprecated, zero-caller
`src/config/shardPacing.ts` path-mirrored on its named SupraFlo
successor, shrinking outside-home residency by one.
SupraOps QA is a required check by name
(owner direction 2026-12-27): enrollment and auto-ready gate on
it through `config/ci/enrollment.json` / `config/auto-merge.json`,
with the same name added by the owner to ruleset `protectmain`.
Policy Gate check (ac) (`scripts/supraops/verify/policy_gate/
boundary/standards.py`, dispatched from the verify registry)
enforces the externalized standards allow/block in `config/full-verification.json` — trusted-base,
diff-scoped, block wins, expired allow fails — covering
Stock-hub naming, PII telemetry, unstructured logs, raw hex in
`src/client`, and the business PR fields; delivery wording lives
in `docs/agents/gitops.md`.
Policy Gate check (ad) (`scripts/supraops/verify/policy_gate/checks/check_ad_pr_scope.py`,
separate script, parameters externalized in `config/ci/pr-scope.json`:
enabled, requireDeclaration, alwaysAllowedPaths, capabilityPathTemplates,
capabilities) enforces the PR scope boundary: every PR declares
Scope-Product/Scope-Feature/Scope-Capability/Scope-Paths/Scope-Generated/Scope-Tests/Scope-Docs/Scope-Acceptance in its body — the same Plan/Design/Build/Verify definition declared in the issue at creation (task template) and validated before build by `scripts/supraops/verify/validate_issue_definition.py`
(gitops §9), and the generated changed-file census must be 100% inside
the owning capability home plus declared paths, failing undeclared or
out-of-scope files by name with total/in/out/conformance % (owner
direction 2026-12-29, issue ).
Enrollment verdicts are required-by-name only with the rollup
paginated to exhaustion (advisory planted through `enrollDecision`
never blocks), the format check is line-scoped with baseline debt
named, and full verification annotates each failing sub-step by
name with the planted CI suites as its `ci-planted` step.
Automatic pre-merge gate checks (ae)-(ak) (owner direction
2026-12-30, CEO-aimp sole owner — lanes do not build the gate;
CEO reviews every PR before merge first, PASS is reviewer
agreement on exact head with 30-minute duty-roster routing
(process one home docs/supra/supraops/verify.md), automation
leveraged maximally with CEO review on top) extend this same Policy Gate in place, no new workflow and
no parallel gate: (ae) identity/scope recomputed — SupraHub
title, capability in the SupraReg list, lane label equals builder
hashtag, never skipped for pure-docs; (af) census claims
recomputed from the baseline diff, baseline shrink-only;
(ag) doors ban outright for new live paths/aliases/categories;
(ah) near-duplicate diff vs recently merged commits;
(ai) generated files name an existing generator, hand-renamed
generated output fails; (aj) wired consumer named and existing,
Fixes/Closes requires acceptance proof; (ak) no new Durable
Object, no SupraRes adapters, provider/broker homes by source.
Thresholds and lists are externalized in the `premerge` block of
`config/ci/policy-gate.json`; every check ships a planted bypass
fixture in `tests/ci/policy_gate/check_ae_ak_premerge_test.py`.
Process stages/risks, native Merge when ready under protectmain (custom enqueue retired/archived, queue.mjs label/summary only), generated 162-criteria table: `docs/supra/supraops/verify.md` "Pre-merge review gate" (pointer only).
Generation/drift remain the one CTO pipeline; SupraIVV verifies generated output.

SupraOps owns delivery automation: CI/CD machinery under
`scripts/supraops/verify/policy_gate/checks/` with `registry.py` preserving
evaluation order and thresholds in `config/ci/policy-gate.json`;
test/route selection under `scripts/ci/selection/`; summaries,
coverage, release-notes, and changelog under `scripts/ci/reporting/`;
quality gates in `config/ci/quality-gates.json`; replay fixtures in
`tests/ci/`; workflow YAML thins to trigger + env + one entrypoint
per job), the
SupraOps QA runner (`scripts/supraops/`, `qa:supraops`), and
the one generation pipeline. Generation is build-time, the
SupraVia gateway is runtime: one definition per capability
(operation, field-level zod schema, permission, service,
) registered once, everything else generated from it —
catalogue, barrels, API, MCP, OpenAPI, tests, docs. No second
hand-written copy, no parallel generator, no manual pins
where generation covers; generated artifacts are never
hand-edited and drift fails CI.

## 6. Generation module

`src/supra/supraops/generation/` is the pipeline module home:
one `Generator` contract, one `GeneratorRegistry`, one
`GenerationRunner`. Since , `npm run gen:all` regenerates
and `npm run gen:check` checks exactly the same generator set
(operations manifest/seed with REST+MCP parity, typed client,
OpenAPI, REST catalogue, deep-link catalogue, seed index,
Ctrl+K/nav catalogue, generated operation-contract artifact in
`generated/`), and the required CI Fast-gates build runs
`gen:check` before bundling — drift fails the required check
by name instead of being regenerated and discarded in the CI
workspace. The SupraOps QA runner executes the
Since every gen:check generator compares through the one
EOL-normalizing compare (`generated-output-compare.mjs`), so a CRLF
Windows checkout copied into Docker does not read as drift; content
drift still fails closed.
generated-tests step automatically for every lane. The
operation-contract test generator derives deterministic seeded
contract cases, invariants, REST/MCP + catalogue parity, and
the default-deny permission matrix from the one definition.
First consumer: SupraTap gateway. Every lane
consumes and optimizes/enhances the registered modules in
place; a second generator is drift even when it works.
Partial, named: persona/audience, tenant binding, HITL,
audit, and immutable operationId wait for definition
fields; strict mode fails closed on missing security metadata.

Component-contract family: capability owners author
panel contract definitions as structured scenarios in their
own home (SupraExp security:
`panelContracts.contractDefinition.ts`); the registered
`component-contract-tests` generator in the same registry
emits the mirrored generated suites, drift-checked by the
same `gen:check` door. Invalid definitions fail closed.

## 7. Derived zero-DO invariant

Policy Gate check (s) ratchets Durable Objects derived from
`wrangler.jsonc`: binding names and class_names at head must be
subsets of base, and no new migration tag may add
`new_sqlite_classes`/`new_classes`. Shrinking always passes; growth
requires editing the trusted gate itself. The mirrored generated
contract `tests/supra/supraops/component/do-exit-derived.generated.contract.small.i2.test.ts`
derives bound classes == migration arithmetic == Env
`DurableObjectNamespace` fields == registry bindings (all zero after
). No hand-maintained pin/list.

## 8. Manual census consumption

The SupraOps QA generated-tests step executes generated suites
(drift-checked); Policy Gate check (r) consumes the derived
manual census and family pairing verdict in CI. One pipeline,
one gate — no lane-local census, runner, or registry.

## 9. OrgHub dashboard generation and archive

SupraOps mechanism, OrgHub/CEO definition: the one modular scorecard
mechanism (`scripts/metrics/scorecard/governance-scorecard.mjs`,
`collect.mjs`, `render.mjs`, `core.mjs`) regenerates the exact OrgHub
Operational Excellence Dashboard format with collected current readings.
`.github/workflows/cobit-scorecard.yml` archives daily and posts the
monthly COBIT scorecard, uploading `org-dashboard-archive` (dated
HTML/JSON, latest `org-dashboard.html`, `index.html`) for daily,
monthly, quarterly, and annual comparison. The dashboard contract suite
is generated from the template by
`scripts/metrics/scorecard/generate-dashboard-test.mjs` and retires the
flat manual scorecard test; no second dashboard, script, or workflow.

## 10. Docker workerd optional dependency

Both Docker images (`Dockerfile`, `Dockerfile.hub`) install with
`--include=optional` and fail the image build if the platform
`@cloudflare/workerd-linux-*` binary is absent. Missing optional
dependency is a build failure, never an owner runtime crash-loop.
CISO Docker-build CI gate proves the image build in CI when
its workflow install lands.

## 11. Docker npm install resilience

Every `npm ci` in both Dockerfiles runs through one pattern:
BuildKit cache mount (`id=cfagent-npm`, `sharing=locked`) persisting
the npm tarball cache across builds, `--prefer-offline` with fetch
retries/timeout, and a bounded 3-attempt install retry resuming from
cache. A network reset (owner ECONNRESET after 4015s, 2026-12-25)
retries the missing tarballs only; it never restarts the download
from zero, and the runtime stage reuses build-stage downloads
instead of re-downloading the same tree in parallel. The retry
loop runs directly in the RUN shell — no inner `sh -c`, no
escaped dollars.

## 12. Root layout

No files in root (owner direction 2026-12-25): root keeps only
tool-mandated files plus named working folders. Folders/files live
where they belong — `config/` (backstage, infra, policy, rules,
tool configs), `src/generated/`, `src/data/evaluations/`,
`tests/evaluations/`, `docs/specs/`. The layout is externalized in
`config/root-layout.json`; Policy Gate check (t) reads it from the
trusted base and rejects new root files/folders outside the
allowlist. Residual root entries are named there with owner/blocker
and move on touch; root entries only shrink. Residuals finish: eslint/playwright/drizzle-sechub configs in `config/` with explicit callers, workflow templates in `config/workflows/`, strays archived; remaining residuals only `changelog.d/` and `.gitleaks.toml` + `drizzle.config.ts` (workflow default-discovery, GUI edit CTO ).

## 13. Allocation (owner via CIO, 2026-12-25 21:58 EST)

SupraOps counts as a capability: **33 capabilities** in total, and
SupraOps is allocated to **TekHub under the CTO**. The CEO (OrgHub)
owns no capability and stewards the SupraWay catalogue. Reconciled
against current main, not duplicated: SupraDoc and SupraPub are
OpsHub, SupraAud and SupraIVV are GRCHub, SupraSrv is OpsHub, and
SupraReg is TekHub — those allocations already landed on main
(including CIO hub reallocation) and are not restated as new
changes here. This document is the SupraOps allocation record; the
platform count and ownership tables that still read 32 are
reconciled to this ruling by their owning update, not by a second
allocation statement in another document.

## 14. Generation — one-document model (owner, 2026-12-25)

The Drizzle schema per capability,
`src/data/schema/<hub>/<capability>.ts`, is the one source.
Migrations are generated by drizzle-kit only — never hand-written.
drizzle-zod derives the schema shapes, and one Zod operation
definition per capability operation generates the Hono route,
OpenAPI document, Scalar surface, MCP tool, SupraReg registration,
and typed client. Generated mirrored tests are emitted from the
same definition; manual tests retire on equivalence proof.
`npm run gen:all` regenerates and `npm run gen:check` drift-checks
the one registered generator set in CI — hand-edits of generated
artifacts fail by name. Registry and census derive from the same
definitions and are recorded in the One-Way Register
(`docs/architecture/enterprise/one-way-register.md`); a mechanism
change names its census shrink or it does not merge. Sequence:
pipeline, then catalogue/census/barrel generators
register there with file-disjoint slices, then residency
gate on every PR. No parallel generator or mechanism.

## 15. QA — who owns what (named explicitly)

Quality assurance is split by name, never by implication:

- **SupraIVV** owns the IVV standard and the independent verdict:
  whether a change is proven correct is IVV's call, not the
  builder's.
- **CTO** is the single accountable owner of generation
  platform-wide; every lane optimizes the one
  pipeline in place.
- **CDO** is a pipeline collaborator (data-schema derivation and
  registry inputs), not a co-owner; CISO collaborates on security
  proof the same way.
- **SupraOps CI** executes: the QA runner (`qa:supraops`), Policy
  Gate, `gen:check` drift gate, and required checks run in CI on
  every PR — nobody runs the gates by hand as the proof.

## 16. Docker live proof after merge

Merged is not live. After a merge that touches delivery, runtime,
or a moved/renamed `src/`-imported file, live proof is a Docker
build and run of the merged main (both images where affected),
with the container checks green by name; `.dockerignore` is
updated in the same PR as any such move/rename. Until that proof
exists the change is reported as merged, not live, and the owner
Docker retest remains the closing evidence where the owner holds
it.

## 17. One home (owner, 2026-12-25)

SupraOps documentation lives in exactly two places: this capability
document (what SupraOps owns and the delivery process) and the design
in `docs/architecture/solution/supraops-solution.md`. The former
`docs/agents/supraops/` section files and
`docs/plans/supraops-automation.md` are consolidated below verbatim
and archived path-mirrored under `archive/`; they are not maintained
copies. `docs/agents/gitops.md` and other process documents point
here instead of restating SupraOps content.

## 18. Delivery model (owner, 2026-12-16; harvested from )

How one piece of work moves from product need to live proof. This
section is the one delivery model; `docs/agents/gitops.md` owns GitHub
mechanics and `docs/supra/supraway.md` owns the named ways, and both
point here rather than restating these rules. (Originally
`docs/agentic-org/operating-plan.md` §11 in ; that document is
archived and SupraOps is the one delivery home, owner 2026-12-25.)

- **Product-first vertical slices.** Deliver a slice that works live
  end-to-end — user surface, generated API/MCP operations,
  deterministic core, records, and report/delivery — before widening.
  A slice is done on live proof, not on merged code.
- **Platform work only when it unblocks multiple consumers.** A
  platform mechanism earns its slice by naming the consumers it
  unblocks; single-consumer platform work waits or ships inside that
  consumer's vertical slice.
- **WIP limits and queue-only merge sequencing.** Work in progress is
  limited (2–3 PRs per lane) so main stays mergeable and same-PR
  updates stay small. Merges enroll on green serially through the merge queue —
  no merge windows, CLEAR, or expiry (owner, 2026-12-25; see "Merge
  process" below, which supersedes the merge-window wording in the
  original text).
- **Every slice deletes duplication and lowers census counts.** One
  of everything: a slice that adds a mechanism retires the duplicate
  it replaces in the same change, and the relevant census/pin counts
  move down, never up.
- **No foundation-only PR presented as completion.** A foundation,
  catalogue, or template with no live consumer is a step, named as
  such with its first consumer and live proof still owed — never
  completion.
- **Build-versus-adopt recorded before each new capability.** The
  decision is recorded in the issue before building: reuse what
  exists, adopt a maintained open-source tool behind a replaceable
  adapter for generic platform plumbing, or build only where the
  capability differentiates SupraHub. Generic plumbing leverages open
  source; SupraHub keeps the domain, catalogue, context, and
  deterministic rules.

## 19. Merge process — queue only, no merge windows (owner, 2026-12-25)

Delivery relies on mechanisms, not manual coordination. There are
no merge windows: no timed holds, no CLEAR/expiry releases, no
parallel enqueue.

1. Enroll on green. A ready PR with required checks green is
   enrolled serially by the one enrollment mechanism
   (`scripts/ci/enrollment.mjs`, generated trusted workflow,
   ); the merge queue validates the merge-group commit
   against current main and merges. `BEHIND` does not mean not
   queued — read `isInMergeQueue` before touching a branch.
2. Conflict or red returns to the owning lane. Fix the root
   cause on the same PR, re-green, re-enroll. Other lanes are
   not held for a window while one PR is repaired.
3. Conflicts are prevented by mechanism. One definition
   generates catalogue/census/barrels/API/MCP/tests/docs; the drift gate fails
   hand-edits of generated artifacts; residency keeps
   slices file-disjoint. A shared-file hand-edit conflict is a
   generation gap to close, not a coordination event.
4. Sole exception: stop-the-line. A main-breaking defect pauses
   merges under a named owner with a corrective PR, and is
   released on merge proof — required checks green on main —
   never on expiry. A diff-only red (for example Dependency
   Review on one PR's diff) is that PR's fix, not a fleet hold.
5. Finish existing PRs before new work (PR-zero, owner
   directive 2026-12-25/26): every lane merges or closes its
   PRs to zero before new work. Fixes push to the same PR
   branch — same PR by default; a successor only when same-PR
   is genuinely impossible, named as such (§11; owner
   correction 2026-12-26). Once that PR
   is merged, the owning lane closes its own superseded PRs individually,
   without relying on any collaborator, approver, or other lane,
   verifies no genuine loss, and verifies each stays closed.
   Superseded PRs close only on successor proof PASS.

<!-- consolidated verbatim from docs/agents/supraops/README.md (archived path-mirrored) -->

## 20. SupraOps — build, verify, deliver, release, operate, automate

SupraOps is the delivery-automation capability (owner direction
2026-12-21): build, release, deployment and delivery defined in one
home, with sub-capabilities per section. Owner: CTO lane (ADD.md
CI/CD and technical controls). Stewardship: TekHub. Base: SupraPod.
COO owns service readiness outcomes.

Sections (one document each; existing gitops.md content moves here
in slices, gap automation is new content defined per section):

- build.md — CI, affected-test selection, tiered verify, fast gates
- verify.md — Policy Gate, census pins, closure verification, anti-work-loss
- deliver.md — GitOps: enrollment, merge queue, stacked-PR rule
- release.md — versioning, changelog, deploy, rollback
- operate.md — watchdog/sweep, alarm filing, daily duty, platform register
- automate.md — manual-work elimination backlog and gap fills

Architecture (components, relationships, workings):
docs/architecture/domains/cicd/. Plan: docs/plans/supraops-automation.md.
Process index references this folder once. #CDO-mha7

<!-- consolidated verbatim from docs/agents/supraops/build.md (archived path-mirrored) -->

## 21. SupraOps — build

Moved from docs/agents/gitops.md (owner direction 2026-12-21). Capability: README.md in this folder. #CDO-mha7

### 21.1 Test-driven development

Moved to [`engineering-process.md`](engineering-process.md) under — process document indexed in [`process-index.md`](process-index.md). This section is a pointer only; the process document governs.

### 21.2 CI/CD: stop-the-line policy

#### Required validation

Configure checks appropriate to the repository:

| Area         | Examples                                             |
| ------------ | ---------------------------------------------------- |
| Code quality | Formatting, linting, type checking                   |
| Behavior     | Unit, integration, end-to-end tests                  |
| Build        | Production build and packaging                       |
| Security     | Secret scanning, dependency and code analysis        |
| Supply chain | Lockfile integrity, artifact provenance              |
| Product      | Accessibility and contract checks                    |
| AI           | Versioned evaluation suite                           |
| Delivery     | Preview/staging smoke tests and migration validation |

Required check names and triggering conditions must be stable and intentional.

#### Before opening or readying a PR

Open a draft PR, then run `npm run preflight` from its branch before marking it
ready. It reads the PR metadata and runs, locally, only what CI does not
already prove on the PR head: the GitOps Policy Gate, the fast gates
(typecheck, lint-changed, pin suites, quarantine validation, build), all
configured Vitest shards once, and the same coverage ratchet. The deploy
dry-run and the startup measurement are NOT local preflight steps:
CI's fast-gates job already proves the deployable Worker bundle
(`wrangler deploy --dry-run`) and enforces the startup size budget
(`scripts/metrics/measure-startup.mjs`, baseline + 5%) on the same head, so running
them locally is pure duplication. Use
`npm run preflight -- --pr <number>` to select a PR explicitly and
`npm run preflight -- --base <ref>` when the intended base is not the remote
default branch. The command reports each gate and failed test names, does not
retry failures, and stops before expensive shards when a fast gate fails. It
requires the Node major version in `.nvmrc` for a CI-equivalent runtime.

The PR and merge queue remain authoritative: all required gates run on the PR
head and the merge-group commit. A local pass cannot guarantee provider or
integration health, and must never be used to bypass a red required check.
Vitest shard jobs publish concise failed-test summaries and attach their JSON
reports; coverage aggregation is skipped when its test shards failed so the
original test failure remains the diagnosis rather than a secondary
missing-coverage error.

#### Stuck-run detection (issue )

A run that hangs past its deadline is flagged, not left silent: queue entries, workflow runs, and browser tasks hanging past their deadline get flagged visibly (see for the detection mechanism). The ruleset browser task that died unnoticed after two hours waiting for a sign-in (2026-11-11) is the shape this catches. Flagging only — the retry decision stays with the lane.

GitHub can consider `skipped` or `neutral` statuses acceptable for required checks. Therefore, configure explicit gating so required tests cannot silently disappear behind conditions. [docs.github](https://docs.github.com/repositories/configuring-branches-and-merges-in-your-repository/defining-the-mergeability-of-pull-requests/about-protected-branches)

#### Failure procedure

When a required check fails:

1. Pause merging the affected PR and any PR that depends on its failing result. Unrelated feature work may continue on separate branches.
2. Inspect the failing job and logs.
3. Classify the failure:

- Change-induced.
- Existing baseline failure.
- Flaky test.
- Infrastructure/provider problem.
- Permission or configuration problem.

4. Fix the cause or use an approved recovery path.
5. Rerun relevant checks.
6. Verify the final commit’s checks.
7. Record evidence.

Do not repeatedly rerun a known failure until chance produces a pass.

#### Main is broken

If `main` is unhealthy:

- Pause merges to `main` until it is healthy; unrelated implementation may continue.
- Link an incident or corrective issue.
- Coordinate ownership.
- Prefer a safe revert or focused repair.
- Restore required checks before continuing.

An unrelated historical failure does not authorize bypassing the gate. Escalate when the repair is outside scope or authority.

#### CD boundary

Verify all delivery stages automatically required for that merge.

If production promotion requires separate release approval, verify the pipeline reached its expected approval gate. Do not deploy without permission merely to make a workflow appear fully complete.

A failed required deployment remains blocking; an intentional, documented approval wait is a different state.

---

<!-- consolidated verbatim from docs/agents/supraops/verify.md (archived path-mirrored) -->

## 22. SupraOps — verify

Moved from docs/agents/gitops.md (owner direction 2026-12-21). Capability: README.md in this folder. #CDO-mha7

### 22.1 Regression-prevention discipline

Moved to [`regression-discipline.md`](regression-discipline.md) under — process document indexed in [`process-index.md`](process-index.md). This section is a pointer only; the process document governs.

### 22.2 Regression assurance: detection, coverage, and enforcement

Moved to [`regression-discipline.md`](regression-discipline.md) under — process document indexed in [`process-index.md`](process-index.md). This section is a pointer only; the process document governs.

### 22.3 Enforcement: policy lives in GitHub, not in agent instructions

AGENTS.md and this document state policy; they cannot enforce it.
An agent can ignore a document, and every lane works through the
same OpenAIMP account, so GitHub identity alone cannot tell lanes
apart. Enforcement therefore lives in repository settings and
required checks, with documents as the specification those checks
implement.

- **Ruleset (owner-side setting, §19.4).** `main` must be protected
  by a ruleset that blocks direct pushes, force pushes, and
  deletions, requires a pull request, and requires seven status checks:
  Load Active Environment, Gitleaks secret scan, Test & Build (Node 22)
  [PROD], Policy Gate, Analyze (javascript-typescript), SupraOps QA
  (owner 2026-12-26), and Fast gates (typecheck + build) (owner
  2026-12-27). Bypass list empty — nobody skips. SupraOps QA executes
  gen:check (every generator, drift fails), definition validator,
  the one generated census baseline (archive + handDoor/duplicateHome/
  nonResident/manualTest, rise fails, target zero), full verification,
  Docker journeys (health + screener scanned>0), and qa:supraops.

| Required check                                    | Workflow                            |
| ------------------------------------------------- | ----------------------------------- |
| Load Active Environment                           | `.github/workflows/ci.yml`          |
| Test & Build (Node 22) [PROD]                     | `.github/workflows/ci.yml`          |
| Policy Gate                                       | `.github/workflows/policy-gate.yml` |
| Gitleaks secret scan                              | `.github/workflows/gitleaks.yml`    |
| Analyze (javascript-typescript)                   | `.github/workflows/codeql.yml`      |
| SupraOps QA (owner decision 2026-12-26)           | `.github/workflows/supraops-qa.yml` |
| Fast gates (typecheck + build) (owner 2026-12-27) | `.github/workflows/ci.yml`          |

**Verified against the live ruleset 2026-11-09.** Ruleset
`protectmain` (id 25543527) is active with `deletion`,
`non_fast_forward`, `pull_request`, `required_linear_history`,
`required_status_checks` and **`merge_queue`**. The queue merges by
`SQUASH` (rebase allowed) with `ALLGREEN` grouping and up to 5 entries; **live queue
params verified 2026-12-02: wait 0 min, check-response timeout
15 min** (earlier text recorded wait 5 min / timeout 60 min from a
2026-10-30 user report — the live values are 0 / 15);
`strict_required_status_checks_policy` is **true** (owner decision
2026-11-11, issue ; verified live 2026-11-11), so a branch must
be up to date with `main` before merging — the queue rebuilds the
merge group when `main` moves. Earlier text in this bullet claimed
strict was false; that is superseded. Re-verify with
`gh api repos/<owner>/<repo>/rulesets` before relying on this.
**Bypass final state (verified live 2026-12-26 22:58 EST):**
bypass list is empty — Organization admin always-allow was removed
by owner decision (nobody skips), SupraOps QA is the sixth required
check, enforcement Active; no bypass drift remains. Consequence:
no direct-to-main commits, workflow YAML edits via PR only. The
bypass list must stay empty, except for
a documented owner emergency path: an owner bypass is permitted
only when it files a restore issue in the same action (§18.1
emergency exception), and the bypass is recorded in the ruleset
audit log for review. A bypass list that silently includes the
owner account is an enforcement hole, not an emergency path.

- **Policy gate (required check).** `.github/workflows/policy-gate.yml`
  ("Policy Gate") fails any PR missing a linked issue, a §21 lane
  label, an agent hashtag, a CHANGELOG entry under
  `## [Unreleased]`, or (gitops §23) the §9 process-documentation
  checklist line. The "Policy Gate" job must be included in the
  ruleset's required checks. Treat the gate as active only after
  verifying the live ruleset includes it; if it is missing, report the
  enforcement gap.
- **Required checks reality (verified live 2026-12-26).** Until
  2026-12-26 the `protectmain` ruleset required exactly the five
  §19.4 checks above; SupraOps QA and Fast gates (typecheck + build)
  were NOT required and the merge queue merged with them red (proven
  , , ). SupraOps QA was never in the §19.4 spec
  (verified 2026-11-09, ) — not removed by anyone; who/when
  questions do not arise, and the audit log is Enterprise-gated with
  no repo trace either way. The `supraops-qa.yml` workflow comment
  claiming the check is required for the merge queue contradicted
  the ruleset until the decision below. SupraOps QA's value:
  `gen:check` generated-artifact drift, definition validator,
  archive census (successorLess), full verification, and the
  `qa:supraops` run-all steps (architecture, format, generated
  tests, knip). **Owner decision made 2026-12-26 22:53 EST: make
  SupraOps QA required in `protectmain`** (sixth check, §19.4 table
  above). Consequence, accepted with the decision: merges block
  while any SupraOps QA step is red — no bypassing the red check
  to land PRs meanwhile, and the empty bypass list means nobody
  can skip it. The archive census ratchet baseline had been raised
  519 -> 575 in when 56 `superseded-by` markers were stripped
  from archive files; this PR restores all 56 markers and
  regenerates the baseline at successorLess 519 (unmarked 504), so
  the census step passes on the restored count, not a raised
  baseline. Fast gates remains not required.
- **Gate checks the new rules (issue ).** The gate also checks the rules landed in PR : a sub-issue under an epic declares Parallelism (Parallel/Serial, Depends on, Conflicts with); a PR completes its linked issue in full (one sub-issue = one PR); a completed issue's §15 carries a Remaining work line. A PR violating them fails the gate with a named check.
- **No-deletion and deprecation rule (owner direction 2026-10-27, ; rename form owner direction 2026-10-29, ; deprecation lifecycle + archive owner direction 2026-12-13, ).**
  No PR may delete a file — the gate fails any deletion with no label
  bypass (the `allow-test-deletion` label no longer permits deletions).
  Retire by deprecating, never by deleting, through the deprecation
  lifecycle:

1.  Extract all deterministic ownership (code, data, configuration,
    schemas) to its successor home; prove zero callers both ways —
    nothing calls it, it calls nothing.
2.  Deprecate in place: rename the file so the name itself says it can
    be deleted (`foo.ts` → `foo.deprecated.ts`, matching extension),
    add a header marker naming what superseded it, remove it from
    exports/indexes, and record an entry in the single deprecation
    ledger at `docs/architecture/planning/transition/deprecations.md` (file,
    date, reason, replacement, consumers at deprecation, deletion
    condition). Deprecated code must not be used.
3.  Move out of the source tree into repo-root `archive/`, original
    path mirrored (`src/foo.ts` → `archive/src/foo.deprecated.ts`),
    in the same PR when the zero-caller proof is complete, otherwise
    the following PR. Deprecated files never sit in `src/` (or
    `tests/`, `config/`); `archive/` is excluded from build,
    typecheck, test collection, and census. Deprecated tests archive
    in non-collected form (`x.test.ts` → `archive/tests/x.deprecated.ts`)
    once successor suites carry the coverage.
4.  `archive/` is the end state; deletion from `archive/` only via a
    Policy Gate amendment.
    Policy Gate checks (i) and (j) enforce this mechanically: pure
    renames pass (i) — including snapshot-published archive moves whose
    delete-only commits pair with identical content at the mirrored
    `archive/` path — and a deprecation marker without a superseding
    reference fails (j). Deprecated files are frozen — no new features,
    refactoring only to migrate consumers off them — and gain no new
    consumers (no new imports of `*.deprecated.*` files). The earlier
    in-place form (keep the file, mark it `@deprecated`, remove it from
    exports/indexes) remains valid for marks already in the codebase
    until those files complete the lifecycle under this rule. Deprecation completeness (check j, ; refined )
    verifies deliberate deprecation markers in code files (`src/`, `scripts/`) —
    specifically `@deprecated` JSDoc/decorator tags, all-caps `DEPRECATED`
    directives, or comment-leading `Deprecated:` tags. Conversational prose and
    comments casually mentioning the word "deprecated" (e.g. "fallback for
    deprecated format") are not markers and are excluded. Genuine exceptions (removing an accidentally
    committed secret, legal takedown) are owner emergency exceptions:
    the gate stays red and only an owner admin bypass with an exception
    record merges. Deletion itself needs zero consumers plus an owner
    decision plus a gate amendment or exception, and is never part of a
    program slice.

- **Test-rename allowance (owner direction 2026-10-27, ).**
  A deleted TEST file passes check (i) when an added test file
  preserves every one of its test names — exact match, or fuzzy
  match at ratio >= 0.55 under a distinct assignment, so titles may
  be renamed along with the file but none may disappear — and git
  pairs the two as a rename at a 20% threshold, or every old title
  appears verbatim in the new file. Non-test deletions still fail
  unconditionally. The allowance proves no test title disappeared;
  it does not audit assertion strength.
- **Refactoring is the working method (owner direction 2026-10-29, ).**
  Consolidation slices are behavior-preserving refactorings plus
  consumer migration plus deprecation renames. A rewrite — a change
  that alters behavior — needs separate owner approval. Refactoring
  deprecated code is forbidden except to migrate consumers off it.
- **Cross-program alignment (owner direction 2026-10-29, ).**
  The deprecation and refactoring rule applies to every program: each
  program does its deprecation and refactoring inside its own slices,
  not as a standalone cleanup effort. owns the P0 ledger, the
  P1 rules, and the P5 gates; this document owns the rule text.
- **Single home for rules (owner direction 2026-10-29, ).**
  This document is the one place for all rules unless another place is
  justified. Issue bodies record proposals and point here; they are not
  parallel rule homes. Code standards are that justified other place
  (owner direction 2026-11-08): `docs/architecture/domains/code/` is the
  operational home for the standards code must follow. The set states
  each code standard operationally and points to its canonical source;
  it does not copy rule text wholesale, and delivery and process rules
  remain here.
- **Template and workflow sync (issue ).** Three sources state the same rules — this document's embedded templates (§5, §9, §15), the GitHub template files (`.github/ISSUE_TEMPLATE/`, `.github/PULL_REQUEST_TEMPLATE/`), and the workflow files (`.github/workflows/`) — and they drift. They are one rule: a change to any one updates the other two in the same PR. A doc-freshness test (`tests/gitops_doc_freshness_*.test.ts`) asserts the embedded templates match the GitHub files section for section, and that this document's description of the auto-merge workflow matches the workflow file's own header comment. Deliberate supersets — gate comments, the pre-merge checklist, the Type/Size/Priority sections — are documented in the test, not treated as drift.
- **SupraHub title governance (issue ).** The SupraHub title grammar, body mirror lines, use-case/user-journey capability fields, Surface checklist, Systemic check, Loose-ends register, Full-stack proof, and non-cloud-browser Live verification fields are required template fields. `tests/gitops_title_governance_7017.test.ts` pins their presence across this document and the synchronized GitHub templates. Review validates capability names against `docs/supra/supralab.md` and product/feature names against SupraReg; automated Policy Gate parsing of issue titles/bodies is separate enforcement work and is not claimed by this pin.
- **Skill files do not restate delivery rules (issue ).** Lane skill files point at this document instead of duplicating delivery rules. A rule that lives only in one lane's skill file is drift, not a rule — the no-stale-branch rule bound nobody until it was amended into this document (PR ).
- **Where agents meet these rules.** These rules are also stated in
  the PR template checklist (seen at PR creation), so an agent meets
  them before tripping the gate — not only in a gate failure message.
  Repo AGENTS.md points here without restating the rules. The gate remains the enforcement
  for agents that read neither (including external agents).
- **CODEOWNERS for shared surfaces (issue ).** `.github/CODEOWNERS` covers the shared surfaces (routers, ports, the recorder, the canonical report store) with the owning lane for each, and a change to a shared surface requires its owner's review. found CODEOWNERS did not cover control files; the same gap applied to shared surfaces. The owner mapping for each surface is a decision for the slice, not assumed here.
- **Zero-touch documentation merges.** A PR whose touched files are strictly confined
  to `docs/` or markdown files — and which touches nothing under
  `changelog.d/`, `src/`, `tests/`, `scripts/`, or `.github/` — is a
  pure documentation PR: the gate bypasses the linked-issue, lane
  label, agent-hashtag, §23 process-line, and CHANGELOG requirements
  for it (the `is_pure_docs` test in `scripts/supraops/verify/policy_gate/context.py` is
  the operative definition). The docs-scope rule and the no-deletion
  rule above remain strictly enforced for pure documentation PRs.
- **Gate evaluation (owner direction 2026-10-27, ).** The gate
  evaluates the PR branch head (a merge-commit HEAD resolves to its
  second parent) and reads attribution — linked issue, lane, hashtag —
  from the PR body and labels only; commit messages are not fallback
  context.
- **Policy-file handling.** Workflow changes follow the same automatic
  auto-merge path as any other PR (hold removed, owner decision
  2026-11-01, issue , superseding ). The live `protectmain`
  ruleset requires zero approving reviews and does not require Code
  Owner review. Required status checks and review-thread resolution
  still apply uniformly.
  **Required-check pre-flight (moved from repo AGENTS.md, ):**
  before waiting for queue admission, confirm that the checks required
  by ruleset 25543527 (`protectmain`) — Load Active Environment,
  Test & Build (Node 22) [PROD], Policy Gate, Gitleaks secret scan,
  Analyze (javascript-typescript), SupraOps QA, and Fast gates
  (typecheck + build) — are present and running on
  the PR branch head; a head where they never register is usually a
  stale base or a merge conflict, not slow CI.
- **Detection backstop — RETIRED.** `.github/workflows/main-audit.yml` ("Main Audit", daily + workflow_dispatch) used to check every new main commit for an associated merged PR and file an `[audit] Direct push to main detected` issue on a direct-push commit. It is DEPRECATED by rename (`.github/workflows/main-audit.yml.deprecated`, gitops §22 — never deleted): the renamed file no longer ends in `.yml`, so GitHub Actions ignores it and the workflow never runs. It was red on 27 of 27 runs since 2026-10-26 (root cause: `gh api -f` sends POST to GET-only endpoints; issue ), so it detected nothing — a detector that never runs is dead weight, not a safety net. The backstop is redundant anyway: the ruleset (§19.4, ruleset 25543527) blocks direct pushes to `main` at the API level (`pull_request` required, `deletion`/`non_fast_forward` blocked), so a direct push cannot land for the audit to find. The §23 process-documentation-drift detection that the second Main Audit job carried is retired with the workflow; the Policy Gate (§22) remains the enforcement — it fails any PR whose body lacks the §9 process-documentation checklist line. Deletion of the deprecated file needs the gate amendment (see the deprecation ledger).
- **Attribution.** Lane attribution is the §21 lane label plus the
  agent hashtag in the PR body — not the GitHub user, which is
  OpenAIMP for every lane. A PR with no label and no hashtag is
  unattributable, and the policy gate fails it on that ground.
- **Correction of record (2026-10-25).** Jules did NOT push directly
  to main. The six cited Jules commits landed via merged PRs, each with zero labels and
  no agent hashtag, with zero issue refs. The enforcement
  gap was therefore missing gates and shared-account attribution,
  not a bypassed branch rule — and this section closes the gate
  gap, not an imagined push gap. Direct-push detection remains a
  backstop for genuine direct pushes, whatever their source.
- **Out of scope for this section.** Lane identity separation
  (separate GitHub Apps/accounts per lane), Jules access changes,
  and cfpay branch protection are owner-side actions, tracked
  separately; this section does not claim them as done.

### 22.4 Anti-work-loss policy: diff-before-close and single-lease claiming

Moved to [`anti-work-loss.md`](anti-work-loss.md) under — process document indexed in [`process-index.md`](process-index.md). This section is a pointer only; the process document governs.

<!-- consolidated verbatim from docs/agents/supraops/deliver.md (archived path-mirrored) -->

## 23. SupraOps — deliver

Moved from docs/agents/gitops.md (owner direction 2026-12-21). Capability: README.md in this folder. #CDO-mha7

### 23.1 Branching and synchronization

#### Branch naming

```text
feat/123-short-description
fix/124-short-description
docs/125-short-description
refactor/126-short-description
ci/127-short-description
chore/128-short-description
hotfix/129-short-description
```

#### Starting an issue

After confirming a safe working tree and correct repository:

```bash
git fetch origin --prune
git switch main
git pull --ff-only origin main
git switch -c feat/123-short-description
```

These commands are examples. Adapt remote and branch names to the repository.

If fast-forward update fails, inspect the divergence. Do not reset away local commits.

#### Verified base (hard stop)

Before creating the issue branch, print both revisions and verify they are equal:

```bash
git rev-parse HEAD
git rev-parse origin/main
```

A failed fetch, pull, or fast-forward is a **hard stop**: do not branch from an unverified or stale base, and do not proceed on the assumption that the divergence is harmless. Branching from a stale base is how merged work gets silently overwritten — in the Phase 3a stack, a slice branched after a failed pull and its merge wiped the previous slice's `styles.css` changes from `main`; the loss was found two slices later and restored. The equality check costs seconds; the incident cost a repair slice. Before stacking on another PR's branch, verify that PR's merge state first: a stack built on the assumption its base has landed, when it has not, must be retargeted before it can gate (the branch assumed had landed).

#### Claim the issue before starting

Parallel lanes work this repository concurrently. Before starting an issue:

1. Read the issue and its recent comments for an existing claim or an open PR addressing it.
2. Post a short claim comment naming the slice you are starting and the branch you will use.

Two lanes working the same issue silently produce duplicate PRs (the fix was built twice in parallel; one PR landed and the other closed as superseded). A claim does not reserve the issue forever — it makes the collision visible before the work is duplicated.

Live work ledger (issue ): a single live index of active work — a docs page or a pinned issue — listing, per active claim: issue, branch, PR, lane, status. It is generated from GitHub (open branches, open PRs, claim comments), not hand-maintained, and refreshed when a claim is made or a PR merges. Check the ledger before claiming, alongside the branch/PR check above.

Push transport (issue ): a real git push stalls on the VM egress proxy, so branches are published with push-files (whole-file snapshot) — that snapshot push is what overwrote 's guard in . Until the proxy is fixed, the snapshot path is the transport; the no-routine-rebase rule (§11) still applies to it. Fixing the proxy is infra work, tracked by .

#### Updating an issue branch

Fetch first:

```bash
git fetch origin --prune
```

**No routine rebase (owner, 2026-12-26).** Push fixes to the
same PR branch. Update the branch only when a conflict, stale
checks, or the merge queue requires it — and then merge main
into the same branch, never rebase/force-push. Same PR by
default; a successor only when same-PR is genuinely
impossible, named as such (§11):

```bash
git merge origin/main
```

Behind main alone is not blocked; the merge queue handles it.

#### Rules

- “Always synchronize” does not mean running pull, rebase, and merge indiscriminately.
- Do not rebase `main` or rewrite shared history.
- Do not force-push by default.
- A rewritten remote feature branch requires explicit authorization; if permitted, use `--force-with-lease`, not unrestricted `--force`.
- Resolve conflicts deliberately.
- Rerun affected tests after conflict resolution.
- Never resolve conflicts by blindly choosing “ours” or “theirs.”

Where a merge queue is configured, use it instead of repeatedly updating a branch solely to chase a moving `main`. GitHub’s queue tests changes against the latest base and earlier queued changes. [docs.github](https://docs.github.com/repositories/configuring-branches-and-merges-in-your-repository/configuring-pull-request-merges/managing-a-merge-queue)

#### Conflict automation and elimination (issue )

Most merge conflicts in this repository are not real disagreements. Automate the class, not the decision:

- **Fragments-first.** Policy Gate check (d) already accepts a `changelog.d/<issue>-<slug>.md` fragment as an alternative to a CHANGELOG.md entry. Prefer the fragment: no two PRs write the same file, so the CHANGELOG race disappears. A direct CHANGELOG.md entry still passes the gate, but append it at the END of Unreleased, never the top (the prepend race).
- **Union driver, one file only.** `.gitattributes` gives CHANGELOG.md `merge=union` (both sides' added lines kept). That is correct for an append-only list and forbidden for code: never apply union, ours, or theirs to source, config, workflow, or test files, where a silent side-choice can drop a fix or weaken a gate.
- **Resolve a PR conflict on the same PR by merging main into its branch** (owner, 2026-12-26; supersedes the rebase/fresh-branch rule from ). Squash is the queue default, so a resolution merge commit on the branch does not land on main. No rebase, no force-push, no frivolous successor/fresh-branch
  rescue — same PR by default, successor only when same-PR is
  genuinely impossible, named as such (§11). The updater bot's own update call fails on a conflicted branch rather than resolving anything; that failure is the safe behavior, not a gap to automate away.
- **rerere, with its limit stated.** `git config rerere.enabled true` reuses a resolution you already made when the same conflict recurs across updates of a long-lived branch. The cache lives in the local clone/worktree, so it helps persistent checkouts and does almost nothing for ephemeral agent worktrees. A reused resolution is still reviewed, never blindly trusted.
- **Agent proposes, human approves.** An agent may resolve a conflict in a commit and run the gate; the merge decision stays human. Files on the never-list (permissions, approvals, spend, evaluation criteria, production config, deploys, unauthorized financial actions) are human-only, always.
- **Detection is automated, resolution is not.** The conflict-label workflow labels open PRs whose mergeable state turns dirty when main moves. It changes no PR content. No auto-resolution of code conflicts is authorized: no ours/theirs strategies on code, no third-party auto-resolve bots, no rebase bot.

---

### 23.2 Pull-request requirements

Open a draft PR early enough to expose scope and CI feedback, after issue and branch creation.

#### Required PR template

Every pull request carries its creating agent's name as a hashtag in the `## Agent` field — the same attribution rule as §5 (owner direction, 2026-10-20).

Template variants (issue ): the docs-only / chore shape lives in `.github/PULL_REQUEST_TEMPLATE/docs.md` and the hotfix shape in `.github/PULL_REQUEST_TEMPLATE/hotfix.md`. GitHub shows no chooser for PR templates — the single `.github/pull_request_template.md` auto-fills every new PR body, and the variants fill the body only when selected with `?template=docs.md` (or `?template=hotfix.md`) on the compare URL. The default template points at both variants so agents learn they exist.

```markdown
## 24. Agent

#<agent-hashtag>

## 25. SupraHub title fields

SupraHub capability:
Product: SupraHub
Feature:
Verb:
Use-case:
User-journey:

## 26. Summary

What changed and why?

## 27. Type

- [ ] Bug fix (`bug`)
- [ ] Enhancement (`enhancement`)
- [ ] Fix (`fix`)
- [ ] Hotfix (`hotfix`)
- [ ] Enterprise Architecture (`ent-arch`, `architecture`)
- [ ] Docs / Chore (no type label required)

## 28. Linked issue

OpenAIMP/cfagent#<number> (add a closing keyword only when this PR fully resolves the issue)

## 29. Related issues

Parent epic:
Blocks / Blocked by:
Related:
Supersedes:

## 30. Full report

The full report for this PR — implementation, test evidence, change management, value and impact, risk, delivery, and release — lives in the linked issue's completion report (gitops §15). This PR body is a pointer, not a second record.

This PR completes its linked issue in full (issue : one sub-issue = one PR). If the issue's work does not fit this PR, split the issue first — do not split the work across PRs.

## 31. Checklist

- [ ] Required checks green on the current merge with `main`
- [ ] Pins my change alters are updated in this PR (gitops §7)
- [ ] UX changes use ui/ primitives and tokens only (docs/architecture/domains/UX/ux-architecture.md §20)
- [ ] CHANGELOG fragment added (changelog.d/, preferred) or entry added (additive, under Unreleased)
- [ ] No file deleted in this PR (pure renames only; deprecate in place instead — gitops §22, gate check (i))
- [ ] Any new deprecation names what superseded it (gitops §22, gate check (j))
- [ ] Linked issue's completion report updated with this PR's full report
- [ ] This PR completes its linked issue in full — no follow-up PR carries the rest of this issue's work (gitops §5, issue )
- [ ] Related issues recorded above (parent epic, blocks/blocked-by, related, supersedes — or none)
- [ ] SupraHub title fields above match the linked issue title and body mirror lines
- [ ] Surface checklist complete (UX, API, MCP, chat, schedule, residencies, doors — touched with evidence or not-applicable with reason)
- [ ] Systemic check complete (existing machinery reused/enhanced and census/pin named)
- [ ] Loose-ends register complete (every out-of-scope item has a filed sub-issue link, or none)
- [ ] Full-stack proof recorded for every touched surface
- [ ] Live verification recorded through the non-cloud browser where a live surface exists, with expected-versus-actual counts where counts apply

## 32. Pre-merge checklist — first-attempt merge

- [ ] Linked issue uses the full reference OpenAIMP/cfagent#<number> (a bare #N fails gate check (a); add a closing keyword only when this PR fully resolves the issue)
- [ ] Every pin file this change affects is updated in this PR, including counts in files the slice did not otherwise touch (nav counts, panel/page pins, route inventory, orchestrator budgets — gitops §7)
- [ ] PR CI green on its head, with the full check set present — a head showing only the label check after ~15 min is a dropped trigger: re-trigger (no-op push) and re-judge; never mark ready on a partial tab
- [ ] A "CodeQL" check stuck QUEUED while "Analyze (javascript-typescript)" is green is a stale backend check, not a missing run: the check is owned by GitHub's code-scanning backend, not the Actions runner — it transitions only when the backend processes the SARIF, has no timeout, and vetoes the queue under ALLGREEN even though it is not a required check. The `codeql-stale` target of `watchdog.yml` re-triggers `codeql.yml` automatically after 15 minutes and escalates with an issue if it stalls again; a manual no-op push is the fallback until the watchdog's first run.
- [ ] Mark ready as soon as PR CI is green; the enrollment workflow puts it in the merge queue (this repo has no auto-merge request — see §11), and the queue validates (merge_group) against current main and merges — do NOT hold the PR as a draft while main moves.
- [ ] `BEHIND` does **not** mean "not queued": read `isInMergeQueue` before touching the branch (issue ). A queued PR reads `BEHIND`/`UNKNOWN` exactly like an un-enrolled one, the remote refuses a push to a queued branch ("Branches that are queued for merging cannot be updated"), and a PR that loses its queue slot restarts its wait — so "rebase because it says BEHIND" is the loop, not the fix. `node scripts/ci/pr-delivery-state.mjs` prints `queued` vs `not-queued` in one line. Manual base-update-judge cycles are the failure mode, not the fix: the queue absorbs main movement, and gate check (f) is bypassed in merge_group mode, so a stale-but-non-conflicting branch merges via the queue
- [ ] Intervene only if the queue kicks the PR out: conflict → rebuild once (keep both blocks, fix pins, verify the stacked tree); merge_group CI failure → fix the real failure once, then re-ready
- [ ] Multiple ready + auto-merge PRs are fine — the queue serializes them. A 405 means the queue owns the merge; never force-push; no routine rebase — merge main into the same PR only when needed
- [ ] Latest run per check name governs — a Cancelled run with a later Success is not a failure

## 33. Surface checklist

Surface checklist: <UX, API, MCP, chat, schedule, residencies, doors — touched with evidence or not-applicable with reason>

## 34. Systemic check

Systemic check: <existing machinery reused/enhanced; census/pin named>

## 35. Loose-ends register

Loose-ends register: <every out-of-scope item with its filed sub-issue link, or none>

## 36. Full-stack proof

Full-stack proof: <verification evidence for every touched surface>

## 37. Live verification

Live verification: <non-cloud browser production-surface evidence with expected-versus-actual counts where counts apply, or the named reason no live surface exists>

## 38. Process documentation impact

Process documentation impact: <none, or what process docs this PR changes>

## 39. Out of scope

Out of scope: <none, or [Out-of-Scope] sub-issue links — every item this PR leaves out of scope gets its own sub-issue titled `[Out-of-Scope] <thing>` (issue )>

## 40. Reuse class

Reuse class: <reuse / enhancement / new> — <mechanism reused or built, with file:line; for new, the search that confirmed nothing exists>

## 41. Dependencies

Dependencies: <blocking #NNN (state) — what it unblocks; or none>
```

Use automatic closing keywords only when the PR fully resolves the issue.

#### Web UI single-file submits (issue )

A submit from the GitHub web UI creates a patch branch (e.g. `OpenAIMP-patch-15`) and a PR whose body is the raw template. That PR fails Policy Gate — not because the file is wrong, but because the template placeholders are still in the body. Workflow files can only arrive this way (the API refuses `.github/workflows/` files with 403), so the web path must work first time. The three items that make it pass:

1. **Agent hashtag.** Replace the placeholder in `## Agent` with the lane hashtag that owns the work (the linked issue's lane). The gate needs a `#<agent>-<id>` hashtag or a `lane:*` label; the placeholder satisfies neither.
2. **Linked issue, full reference.** Write the linked issue as `Qunsultant/cfagent#<number>` (or `OpenAIMP/cfagent#<number>`, which redirects to the same issue) in `## Linked issue`. Either form satisfies the gate without auto-closing the issue. Use a closing keyword (`Closes #<number>`) only when the PR fully resolves the issue.
3. **Changelog fragment as a second file.** Before the PR merges, add a second file on the same patch branch via the web UI (branch view → Add file → Create new file) at `changelog.d/<issue>-<slug>.md` with a `### ` section header and at least one entry line. Do not edit CHANGELOG.md — that reintroduces the prepend race the fragments exist to end.

If the gate still fails after fixing the body: body edits re-trigger Policy Gate (the workflow triggers on `edited`), so a re-run reflects the new body; a stale-base failure means the branch predates files added to main — update the branch to current main and let checks re-run. No exemption class exists for web submits, and none is proposed: workflow files are the highest-privilege files in the repo and deserve the gate most. If the gate shows a failure you believe is wrong, read the failing check's name — (a) linked issue, (b) lane, (c) hashtag, (d) changelog, (e) docs scope, (f) stale base, (i) no deletion, (j) deprecation, (k) out of scope, (l) reuse class + dependencies — and fix that item, not the gate.

#### Review rules

- Self-review the complete diff.
- Verify the linked issue title uses the SupraHub grammar, the PR SupraHub fields match the issue body mirror lines, capability names validate against `docs/supra/supralab.md`, and product/feature names validate against SupraReg.
- Request the appropriate code owners. Roles, automatic proof first (manual-approval gate OFF), duty-roster approval where a manual approval is required, and approval rules: [`../agents/roles-and-review.md`](../agents/roles-and-review.md) (one home; do not restate).
- Address substantive comments.
- Do not equate silence with approval.
- Do not self-approve where independent review is required.
- Revalidate approvals after material changes according to repository policy.
- Keep review discussions factual and evidence-backed.

#### PR sizing: one logical change set

A pull request MUST contain one logical set of related changes — the complete change set for its issue, with code, tests, documentation, and configuration landing together in the same PR (owner direction, 2026-10-24).

- Do not split one implementation across multiple or stacked PRs by default. A stack of partial PRs multiplies merge round-trips, leaves `main` in intermediate states the issue never specified, and forces reviewers to reconstruct the whole from fragments.
- Split only when the parts are genuinely separable, and record the justification in the tracker issue before opening the extra PRs. Recognized grounds:
- An independently mergeable logical unit that is useful and safe on `main` without the rest.
- A precondition-gated landing (for example, a configuration or authorization step that must occur between two code changes).
- A change set so large that a single PR would defeat review.
- When in doubt, prefer fewer, coherent PRs: one PR that a reviewer can hold in their head whole beats three that each look reasonable and only make sense together.
- The pin rule (§7) is part of this rule, not an exception to it: a change and the pins it alters travel in the same PR, never in a follow-up.

#### Reconciliation with §5 phased work (issue follow-up, owner direction 2026-10-24)

The unit of this rule is the ISSUE, not the epic (§2 rule 5: one PR per issue):

- Phases of a single issue default to one PR. That is why the consolidation (one issue → one PR, ) was correct — and why the stack, five PRs for one issue, violated §2 rule 5.
- Sub-issues of an epic keep one PR each per §5, except §5's small-slice combination rule: this rule does NOT authorize bundling sub-issues into one PR outside that rule. A phase gets its own PR only when it passes §5's test 2 (independently shippable, independently revertible) — e.g. Phase 1 as an independently mergeable foundation — with the justification recorded in the tracker issue.
- Stacked PRs (base on a non-main branch) register ZERO CI checks — workflows are main-scoped — and that is not a failure. A stacked PR MUST state its base, its merge order, and that its gate runs only after retargeting to main; the author retargets, re-gates, and only then is it mergeable.
- A large-but-logical PR stays reviewable by organization, not by splitting the logical set: organize it as phase-grouped commits with a file-group map in the PR body (how the 88-file stays reviewable). §5's "reviewable in one pass" test is satisfied by commit grouping, not by breaking the set apart.

---

### 41.1 Merge policy and parallel execution

Machinery reference (workflow census, parameters, queue behavior, watchdog contracts, rollback): [`cicd.md`](../architecture/infrastructure/cicd.md) — this section states the rules, cicd.md documents the machinery that implements them.

#### Before merge

Confirm:

- Correct issue and target branch.
- Scope and acceptance criteria satisfied.
- Required approvals present.
- Required checks pass for the current commit.
- Conversations resolved.
- Integration against current `main` is validated.
- Migration and rollback reviewed.
- Merge authorization granted.

#### Merge strategy

Configured strategy (owner flip 2026-12-15, , after PR ): **squash is the merge-queue default, rebase remains allowed**, merge commits refused. `config/auto-merge.json` is the single source (`mergeMethod: SQUASH`, `allowedMergeMethods: [SQUASH, REBASE]`, `branchUpdateMode: queue`); live `protectmain` ruleset allows Rebase+Squash with queue method Squash. Squash avoids rebase-replay ejection on merge-commit/large branches; linear branches may still rebase-merge. Changing the default is a config value flip plus ruleset queue method — never a workflow edit.

Do not change merge strategy unilaterally.

If a merge queue is required, enqueue the PR. Ensure GitHub Actions workflows handle `merge_group` events so queue-created integration commits receive their required checks. [docs.github](https://docs.github.com/repositories/configuring-branches-and-merges-in-your-repository/configuring-pull-request-merges/managing-a-merge-queue)

**Merge-queue auto-merge enrollment (moved from repo AGENTS.md, ; corrected by /).**

Enrollment is the **queue entry**, and the entry is made with the `enqueuePullRequest` GraphQL mutation (issue ):

```bash
gh api graphql -F id="$(gh pr view <n> --json id --jq .id)" -f query='mutation($id: ID!) {
 enqueuePullRequest(input: { pullRequestId: $id }) { mergeQueueEntry { position state } }
}'
```

`gh pr merge <n>` without flags is **not** equivalent. On a PR whose checks are still running the CLI falls back to `enablePullRequestAutoMerge`, which records the repository's default method — SQUASH — even though enrollment is queue entry, not an auto-merge request. A request outside `allowedMergeMethods` can never merge, the queue does not have the PR, and nothing reports the difference (observed on on 2026-11-18: the CLI printed nothing, `autoMergeRequest.mergeMethod` was `SQUASH`, and the explicit mutation then enqueued the same head at position 5). Check with `gh pr view <n> --json autoMergeRequest`: a method outside SQUASH/REBASE is a dead request. `node scripts/ci/pr-delivery-state.mjs` reads one PR's payload and names the state.

Do **not** rely on GitHub's auto-merge request to merge here, and never pass strategy flags to `gh pr merge --auto`:

- The flags make the CLI exit without enqueuing.
- Worse, an auto-merge request records the repository's **default** merge method — SQUASH on this repo — even when the mutation asks for `mergeMethod: REBASE` (verified 2026-11-12 on a live PR: the mutation returned SQUASH). Historically under the rebase-only ruleset that request could never merge, so the PR sat green, `CLEAN` and unmerged; enrollment remains queue entry regardless of allowed method.

The trusted workflow (`auto-merge-trusted.yml`) therefore enrolls on **every gate completion** (`workflow_run` on CI, `Policy Gate`, `CodeQL`, `Secret Scanning`, PR-branch runs only), on `pull_request` (immediately, when the head is already green), and via a **re-enqueue watchdog** (`check_run` completions + manual dispatch, ): a re-run's `workflow_run` completion may not fire enrollment, but a re-run's check completion does, so the watchdog re-enrolls a green + CLEAN + unqueued PR whose head is older than 15 minutes. The 5-minute sweep is deleted. The verdict is the head's whole `statusCheckRollup`, not the triggering workflow's conclusion — that is what removes the original race: the 19:10:24Z run on 2026-11-13 carried PR 's branch, was rejected with UNPROCESSABLE (required status check "Policy Gate" is in progress), and nothing retried. Schedules are not a reliable retry here: 30+ minutes after merged neither new schedule had produced a run, while a `*/15` workflow was running about five times a day — so the event carries the latency and the watchdog only catches stragglers. A ready flip fires no CI completion, so `ready_for_review` is its own trigger, and the ready half (`auto-ready-drafts.yml`) uses the same gate-completion trigger. The flip itself is `markPullRequestReadyForReview` (GraphQL): the REST `POST /pulls/{n}/ready_for_review` answers 404 here, and a flip that leaves the PR a draft fails the run instead of reporting "already ready". The label, the gating workflow set and the sweep limit live in `config/auto-merge.json`, read from the default branch so a PR cannot widen its own eligibility (the run that introduces the file reads its own ref and logs a warning — a bootstrap path that never fires again). PRs authored by an account in `excludedAuthors` (Dependabot today) are never labelled for automation, never flipped ready and never enrolled — an owner rule, recorded 2026-11-14. The workflow creates no auto-merge request at all. A flagless `gh pr merge --auto` is the trap that produced the stall and is not a substitute for a queue entry. The queue call itself runs on a short-lived App token: `enqueuePullRequest` is FORBIDDEN to a workflow token.

Queue grouping (issue ): the queue groups at most 5 entries per group with ALLGREEN. The grouping value is an owner setting, recorded here when changed; a larger group size is tried and observed on a busy window, and reverted if a red entry blocks groups more than it helps. ALLGREEN and the required checks are unchanged by grouping. **Live settings (verified 2026-12-02 from ruleset 25543527, ):** min entries to merge 1, max entries to merge 5, **wait 0 min**, **check-response timeout 15 min**, merge method REBASE then; **2026-12-15 owner flip: queue SQUASH, allowed Rebase+Squash**. (Earlier text recorded wait 5 min / timeout 60 min from a 2026-10-30 user report; the live values are 0 / 15 — either the settings changed with no record, or the report was a misreport. Owner to confirm.)

**`pull_request_target` enforcement (from 2026-12-02, ).** GitHub blocks `pull_request_target` by default in public repositories unless an applicable Actions event policy explicitly allows it. Exactly one workflow in this repo triggers on it, `types: [closed]`: `pr-closed.yml`, whose two jobs are the anti-work-loss backstop (unmerged closures) and the §17 auto-close reconciliation (merged closures). If the policy is not allowed, it goes silent — the watchdog stops reopening wrongly-closed PRs and the §17 auto-close stops reconciling. Owner-only check: Settings → Actions → Policies on Qunsultant/cfagent. This is an owner setting, not something an agent can verify or fix from a workflow.

**No routine rebase; same PR by default (owner, 2026-12-26; supersedes linear-history-by-rebase, ; successor wording corrected by owner 2026-12-26 22:48 EST — the 21:35 directive was over-interpreted as an absolute ban).** Push fixes to the same PR branch. Update only when a conflict, stale checks, or the merge queue requires it, by merging main into the same branch. Behind main alone is not blocked — the queue handles it. No frivolous successor PRs after PRs: a successor is allowed only when same-PR is genuinely impossible — the PR is merged/closed, branch protection blocks the commit, or the branch is contaminated beyond clean removal — and the PR body names that impossibility. Snapshot stacking or a dirty branch that can be cleaned in place is not impossibility.

#### Staleness is the queue's job, not a rebase habit

With a merge queue configured, an up-to-date branch is **not** a
precondition for merging, and not a precondition for enqueueing either:
the queue builds each entry on the latest base and runs the
`merge_group` checks there. Do not rebase a PR merely because `main`
advanced. That converts every other lane's merge into a full CI cycle on
your branch, and the check it appears to satisfy is re-run by the queue
anyway.

The Policy Gate's check (f) is therefore a **diagnostic**, not an
enforcement gate: it names which of `main`'s additions a branch
predates, so the queue merge is expected rather than surprising.
Deletion enforcement belongs to check (i), which fails every deletion
(with its narrow test-rename allowance) and so still catches a branch
that genuinely removes a file `main` holds.

Merge main into the same branch only when the branch is
**conflicted** (`mergeable: CONFLICTING`), checks are stale, or
the queue requires it — not to chase `main`, and never by rebase.

The no-stale rule (issue , amended by ) governs the **merge**, not branch publication: a branch published from a base that later moves is normal — pushing to a feature branch cannot revert anything on `main`. Staleness is resolved at merge time, by the queue rebuilding the merge group on current `main` and by strict required status checks (see §19.5). The live-main re-check (issue ) therefore applies before opening the PR and before pushing further commits onto a PR branch — not before first publication, where the branch is created from live `main` by construction.

#### After merge

1. Record the merged PR and resulting commit SHA.
2. Verify post-merge checks.
3. Verify applicable delivery or smoke-test results.
4. Reconcile issue status.
5. Update local `main` using a fast-forward pull.
6. Head-branch deletion is automatic: the repo setting "Automatically delete head branches" is ON, so GitHub deletes the head branch on merge. Do not manually delete a branch automation already removed. If auto-delete is ever turned off, fall back to deleting the completed branch only when authorized and safe.
7. Record the completion summary.
8. Continue independent issue work without waiting for this issue’s post-merge gate. The gate determines when this issue is Done and whether additional merges can safely land.

If the PR cannot merge, the issue is blocked—not finished.

#### Duplicate and superseded pull requests

When the same change lands on `main` through another PR first (parallel lanes, §6 claim rule notwithstanding):

1. **Verify the landed change actually covers your PR's scope** — run the verification guardrail:

```bash
python3 scripts/ci/verify_pr_closure.py <branch>
# or: scripts/ci/verify-superseded.sh <branch>
```

Do not assume equivalence from the title or issue association alone. 2. **Diff-before-close enforcement (§24)**: If `verify_pr_closure.py` reports unmerged functional files against `origin/main`, **you cannot close the PR**. You must either:

- Merge latest `origin/main` into the same branch to preserve and merge the remaining delta, or
- Carve out the unique changes into a distinct follow-up issue and branch before closing.

3. Only close your PR as superseded once `verify_pr_closure.py` confirms zero unmerged functional diff, carrying that verification evidence and linking the landed PR in the closure comment.
4. Reconcile the issue from the landed PR (completion report, checklist state).
5. **Make the retirement automatic — closing keyword _and_ label, both.** GitHub
   closes a _referenced pull request_ only through a closing keyword: the
   superseding PR's description carries `Closes #<old PR>` (the keywords are
   `close` / `closes` / `closed`, `fix` / `fixes` / `fixed`,
   `resolve` / `resolves` / `resolved`; `Supersedes #<old PR>` is prose and
   closes nothing). The old PR also carries the `superseded` label, because
   `.github/workflows/pr-closed.yml` reopens **any** closed-unmerged
   PR to prevent work loss, and skips that reopen only for a PR carrying the
   label. The keyword does the closing; the label stops the watchdog undoing
   it. Omit either and the retirement does not hold: a keyword-less merge
   leaves the old PR open (its files landed, its record did not), and a
   label-less close is reopened within the minute. When the keyword was missed
   at merge time, apply the label and close the old PR by hand, carrying the
   guardrail output.
6. **Branches take care of themselves.** `delete_branch_on_merge` is ON for this
   repository, so GitHub deletes a merged PR's head branch — never delete it by
   hand. A closed-unmerged PR keeps its branch until the watchdog's `superseded`
   path removes it, which is the only intended path for that branch. Fork PRs
   are the exception: the base repository cannot delete a fork's branch.
7. **Run the guardrail against a freshly fetched base.** `verify_pr_closure.py`
   compares the branch against `origin/main`. A stale local `origin/main`
   reports the superseding PR's own files as "unmerged" and refuses the close
   with a message that reads like real work loss. `git fetch origin main` before
   judging; a refusal after a fresh fetch is real and blocks the close.

Never force-merge a colliding duplicate, and never leave a PR open and unexplained once its change is on `main`. Conversely, never blindly close a PR with unmerged code. A dangling PR misstates the state of the work, but a lost delta discards engineering value.

---

### 41.2 Parallel delivery

Parallel issue work is the default, not an exception limited to CI waits.
Every PR still requires its own green checks, current base, and
conflict-freedom (§11), and every merged issue gets post-merge verification
before it is Done (§17.2). A red `main` pauses further merges, not unrelated
implementation work (§18.2).

#### What may run in parallel

- While PR A is in CI (checks running), the agent may start issue B:
  new branch from latest `main`, separate worktree, claim comment naming B
  and noting A in flight.
- While post-merge verification for A is running (CI/Deploy/CodeQL/Secret
  Scanning on `main`), the agent may start issue B the same way.
- While awaiting a write approval (branch push, PR, merge, comment), the
  same: start the next independent issue instead of idling.
- Multiple PRs from one agent may be in CI simultaneously.

Every sub-issue declares its parallelism (issue ) in its body — Parallel or Serial, Depends on, Conflicts with — so a collaborator can tell from the issue alone whether they can start it now. The declaration is the source of truth for what may run in parallel; the independence test below is how to verify it when uncertain.

#### The independence test

Use this test to identify dependencies and coordinate shared surfaces.
When a dependency is uncertain, document it and coordinate the branches;
unrelated implementation does not wait for CI or post-merge verification.

1. No shared files between the in-flight branches (compare the file lists
   before starting).
2. No API, schema, contract, migration, or test-fixture dependency in
   either direction.
3. Neither issue's acceptance depends on the other's merge order.
4. Neither issue is a production activation (flag flip, secret sync,
   deploy step) — activations stay serial (below).

#### What stays serial, always

1. Each merge requires its own checks to be green, its branch current, and
   the merge conflict-free (§11). GitHub serializes updates to `main`.
2. A single issue's own lifecycle: branch → PR → merge → post-merge
   verification → Done, in that order, for that issue. Parallelism is
   across issues, never within one issue.
3. Production activations: flags, secrets, deploys, and any live-behavior
   flip — one at a time, verified before the next.
4. Post-merge red (§18.2): pause merges until `main` is healthy. Continue
   unrelated implementation work, but do not merge it onto a red `main`.
5. Overlapping files at merge time: if two sibling branches turn out to
   touch the same files (main moved, scope grew), the later merge updates
   in place and re-runs the full gate after ANY tree change. Never merge
   over a stale combination.

#### Branch and claim discipline for parallel streams

- One worktree per branch. Never share a worktree between streams: test
  runs and uncommitted changes collide.
- Every sibling branch forks from latest `main`, never from a sibling
  branch — unless the dependency is declared and the stack is explicit, in
  which case the dependent PR waits for its base and the branches merge in
  dependency order.
- The claim comment for each issue names the issue, the branch, and the
  other in-flight siblings, so other lanes see the whole set (§6).
- A branch with no PR open is still an in-flight stream. Do not let
  un-PR'd branches accumulate: open the PR promptly once the local gate
  is green, so CI starts and the wait becomes productive.
- No hard cap on in-flight streams, but each must show active progress
  (branch plus local gate, or open PR). A stale branch with no activity
  and no PR must be closed or converted to a draft PR with a status
  comment — a pile of stale branches is the parallel version of the
  dangling-PR problem (§11).

#### Merge-queue interaction (§19.5)

#### Auto-merge and queue discipline (no-wait Phase 1, issue )

Once the merge queue is enabled (§19.5), the agent never waits for the
merge moment:

- Enable GitHub auto-merge on the PR (squash queue default, §11) as
  soon as the local gate is green and the PR description is complete.
  Auto-merge fires only when branch protection is satisfied — required
  checks green on the queue's combination commit, branch current through
  the queue — so enabling it early grants nothing and bypasses nothing.
- The queue, not the agent, chases `main`: it builds the temporary merge
  commit against current `main` plus earlier queued PRs and runs required
  checks on it. A PR that fails there never lands; the agent fixes and
  re-queues instead of merging manually.
- Manual merge is the fallback only when the queue or auto-merge is
  unavailable, and then the §11 checklist applies in full (fetch, update
  in place, re-test on the updated head, confirm green checks).
- Never enable auto-merge on a PR whose scope, acceptance, or rollback
  is not yet written up: auto-merge removes the waiting, not the review.

- Where the merge queue is enabled, use it: it validates combinations
  (a PR against current `main` plus earlier queued PRs) instead of each
  lane chasing `main` manually.
- Until the queue is enabled, the manual substitute stands and is not
  waived by parallelism: update in place, re-test on the updated head,
  verify post-merge CI — per merge, per branch.

#### Rule of thumb

Start unrelated work without waiting for another PR's CI or post-merge
verification. Dependent work may use an explicitly stacked branch and PR;
document the dependency and merge order, then re-run checks against the
current base before merging.

#### Default auto-merge automation (issue )

The `auto-merge-trusted` workflow (`.github/workflows/auto-merge-trusted.yml`)
is the default for every PR targeting `main`, including drafts and PRs that
change workflow files (the withholding exception was removed by owner
decision 2026-11-01, issue — see the hold-removed note below). It applies
the `auto-merge` label on every `pull_request` event and **enrolls the PR in
the merge queue** — immediately when the head is already green, and otherwise
from a 5-minute sweep of open labeled PRs. The ready half,
`auto-ready-drafts.yml`, is a sweep on the same cadence: a labeled draft whose
full gating set is green is marked ready, and the next sweep enrolls it. No auto-merge request is created, and nothing is merged by these
workflows — the queue is the only merger. GitHub cannot merge a draft while it
remains a draft. There is no author allowlist. The PR template remains focused on
description and checklist content; the workflow applies the default label.

- Hold removed (owner decision 2026-11-01, issue , superseding ): the hold logic — withholding auto-merge for PRs touching workflow files, PRs by bot authors, PRs deleting files, and PRs marked as created automatically by Jules — is removed entirely. The workflow applies the `auto-merge` label to every PR targeting `main`, including workflow-touching PRs; ready PRs with green required checks are enrolled in the merge queue (squash default, rebase allowed). No file path is excluded from automatic labeling or queue enrollment. Dependabot remains excluded by the owner-directed `excludedAuthors` rule. The safety net is the required checks (Policy Gate including its no-deletion rule, Gitleaks, Test & Build, Load Active Environment) plus merge-queue validation on the merge-group commit.
- Enabling auto-merge does not bypass branch rules. GitHub merges only
  after all required checks pass, conversations are resolved, and queue
  validation passes when the merge queue is enabled. Removing the label
  does not disable an already-enabled auto-merge — disable it on the
  PR page.
- Prerequisite: the repo-level General → "Allow auto-merge" switch must
  be ON, or PR-level auto-merge does not exist at all.
- The workflow uses the short-lived installation token from the existing
  `AUTO_UPDATE_APP_CLIENT_ID` / `AUTO_UPDATE_APP_PRIVATE_KEY` GitHub App
  configuration for both labeling and enabling auto-merge. This lets the
  resulting merge push trigger the normal CI and Deploy workflows; pushes
  authenticated with the built-in `GITHUB_TOKEN` do not trigger follow-on
  workflows. The App requires `Contents: Read and write` and
  `Pull requests: Read and write`, as documented below.

#### Automatic PR branch updates

`.github/workflows/auto-update-prs-app.yml` updates eligible open PR branches
when `main` changes, including draft PR branches. It uses a short-lived
installation token from a GitHub App so the resulting `pull_request` checks
can start without the approval prompt that can occur for pushes made with the
repository `GITHUB_TOKEN`. The updater uses GitHub's update-branch API, which
merges the current base branch into the PR branch; it does not perform a
rebase. It does not dispatch CI workflows manually, avoiding duplicate runs.
Dependabot PRs are skipped by reference-only policy. Fork branches are only
updated when the App has write access; neither condition prevents those PRs
from being opened or considered by auto-merge.

Create a GitHub App under the OpenAIMP account, grant repository permissions
`Contents: Read and write` and `Pull requests: Read and write`, and install it
only on `OpenAIMP/cfagent`. In the repository's Settings → Secrets and
variables → Actions, store the App's client ID as the variable
`AUTO_UPDATE_APP_CLIENT_ID` and its generated private key PEM as the secret
`AUTO_UPDATE_APP_PRIVATE_KEY`. The workflow mints a narrowly scoped token per
run; do not store a long-lived installation token or PAT. The App installation
and both values must exist before merging a workflow change that enables this
updater, or the run will fail.

#### Default eligibility

All PRs targeting `main` are eligible regardless of changed paths or draft
status. Drafts are labeled while in draft and marked ready once their required
checks are green. Dependabot PRs are the sole author exception, per the
owner-directed `excludedAuthors` config; no file path is excluded. Required
checks and merge-queue validation provide the merge gate for every eligible PR.

#### Policy Gate requirement

The `Policy Gate` job must be included in the `protectmain` ruleset's
required status checks alongside CI and secret scanning. Its workflow
enforces the linked issue, lane label, agent hashtag, and changelog entry
requirements below. Recheck the live ruleset after changing this policy;
documentation alone does not enforce the gate.

---

<!-- consolidated verbatim from docs/agents/supraops/release.md (archived path-mirrored) -->

## 42. SupraOps — release

Moved from docs/agents/gitops.md (owner direction 2026-12-21). Capability: README.md in this folder. #CDO-mha7

### 42.1 Release management

#### Release ownership

Every release MUST have:

- A release owner.
- Defined scope.
- Version.
- Source commit.
- Artifact identifiers or digests.
- Test and evaluation evidence.
- Deployment plan.
- Rollback or compensating plan.
- Approval record.
- Release notes.

A merged PR is not automatically a released feature.

Deploy gated on CI (issue ): deploy starts only for a commit whose CI has passed — the gate is on the CI run for the exact deployed revision, and the deployed commit's CI run is named in the deploy record. A merged commit whose CI has not passed is not deployable.

#### Versioning

Use the repository’s approved versioning scheme.

Where Semantic Versioning applies to a declared public API:

- MAJOR: incompatible API changes.
- MINOR: backward-compatible functionality.
- PATCH: backward-compatible fixes. [semver](https://semver.org/)

Define compatibility for APIs, SDKs, events, configuration, and persisted formats. A SaaS interface change does not become “non-breaking” merely because it has no package version.

#### Release lifecycle

```text
Scope selected
→ release candidate
→ validation
→ approval
→ publish
→ staged deployment
→ production verification
→ release closure
```

#### Release preparation

- Confirm included PRs and exclusions.
- Generate notes from reviewed changes.
- Review breaking changes and deprecations.
- Validate migrations and environment configuration.
- Confirm supported upgrade paths.
- Verify artifact provenance.
- Prepare customer/support communication.
- Confirm monitoring and rollback readiness.

#### Artifact policy

Build once and promote the same immutable artifact across environments where feasible.

Record:

```text
Source SHA
Build identity
Artifact digest
Dependency inventory / SBOM where applicable
Test results
AI configuration/evaluation versions
Deployment target
```

Do not rebuild an ostensibly identical release independently for each environment without acknowledging the provenance difference.

#### GitHub Releases

Where supported and approved, enable immutable releases.

For immutable release publication:

1. Create a draft release.
2. Attach all intended assets.
3. Verify assets and metadata.
4. Publish.
5. Verify release integrity.

GitHub immutable releases protect associated assets and tags and generate release attestations. Published immutable release assets cannot simply be replaced; a correction requires a new release. [docs.github](https://docs.github.com/en/code-security/concepts/supply-chain-security/immutable-releases)

#### Release notes

Include:

- Features.
- Fixes.
- Security changes, using responsible disclosure.
- Breaking changes.
- Migrations.
- Deprecations.
- Known limitations.
- Operational guidance.
- Relevant issue and PR links.

Do not include confidential customer information or exploit details before coordinated disclosure.

#### Deployment and rollback

- Use protected environments and approvals as configured.
- Separate deployment from feature enablement where useful.
- Use staged rollout or canary policies appropriate to risk.
- Check health, error rate, latency, cost, and task outcomes.
- Stop or roll back when predefined thresholds are exceeded.
- Avoid destructive schema changes that make rollback impossible.
- Prefer expand/migrate/contract changes for compatibility-sensitive data transitions.

A Git revert is not a complete rollback plan for external actions or data migrations.

#### Hotfixes

Hotfixes still require:

- Issue or incident.
- Focused branch.
- Regression test where practical.
- PR.
- Required checks.
- Explicit approval.
- Verified delivery.

Emergency exceptions require named human authorization and subsequent review. Agents must not declare their own emergency bypass.

---

### 42.2 Post-merge verification discipline

Merging is not completion. A PR merged without verifying the feature works in production is an unverified change. Every merged PR MUST pass the verification steps below before its issue is marked Done; unrelated work may continue in parallel.

Auto-close reconciliation (issue , implemented by ): a merge-time check reconciles merged-but-open issues — for each open issue a merged PR's closing keyword names, `.github/workflows/pr-closed.yml` (`scripts/ci/closeMergedIssueRefs.mjs`) comments the merge commit and the PR, then closes the issue, with the merge commit as the evidence. An open issue may already be on main; the reconciliation keeps the board truthful. No bare force-close: a close without its merge evidence is not a reconciliation.

**Accepted closing forms.** A closing keyword may name **either** repository slug — `Qunsultant/cfagent#N` (current) or `OpenAIMP/cfagent#N` (the repository's former name) — or a bare `#N`, case-insensitively; any other `owner/repo` is ignored. This exists because GitHub's own auto-close honours only the current slug, so `Fixes OpenAIMP/cfagent#N` merged with its issue open (PR / , 2026-11-15) even though §9 and the Policy Gate accept that form. The reconciler uses the same closing verbs and slug set as the Policy Gate's check (a) — one grammar, not a second. It only closes an OPEN issue (a re-run is a no-op), does nothing for a closed-but-unmerged PR, and can be replayed with `workflow_dispatch`.

#### 17.1. Integration over unit tests

Unit tests verify logic in isolation. They do not catch integration failures:

- **Route registration**: a route handler that checks the wrong path prefix (e.g. `/api/...` when the server strips `/api`) passes unit tests but 404s in production. Every new route MUST be verified through the actual server path handling, not just string-matched in an inventory test.
- **Storage wiring**: a feature that writes to one store but reads from another (e.g. DO storage vs SQL) passes unit tests but shows empty in the UI. Every feature that persists data MUST verify the read path returns what the write path stored.
- **Config agreement**: a schedule that requests N items but a scanner that caps at M < N passes unit tests but truncates silently. Every configurable limit MUST be verified end-to-end with the actual values.

#### 17.2. Verification checklist (per merged PR)

For each merged issue, before marking it Done:

1. **Hit the endpoint**: `curl` the new/changed endpoint through the production path. Assert HTTP 200 and non-empty response.
2. **Check the UI**: if the change affects a UI tab, verify the tab loads data (not just renders without error).
3. **Check the logs**: verify no new errors in the worker logs for the affected path.
4. **Verify the fix**: if the PR fixes a bug, reproduce the original failure scenario and confirm it's resolved.
5. **Verify live through the non-cloud browser**: where a live surface exists, verification MUST be done live via the non-cloud browser at the production surface, with expected-versus-actual counts recorded where counts apply (requested, received, analyzed, and report rows for run-based proofs). A cloud-browser or unit-only verification does not satisfy this live-proof requirement. Where no live surface exists, the §15 report MUST name that reason instead of claiming live proof.

#### 17.3. Regression prevention

- **Routing integration test**: new routes MUST include a test that sends a request through `server.ts`'s path handling (including `/api` prefix stripping) and asserts the correct handler fires. String-matching in the inventory test is not sufficient.
- **Storage round-trip test**: new persistence MUST include a test that writes through the feature's write path and reads through the UI's read path, asserting the data appears.
- **No silent truncation**: any hardcoded limit that could truncate user-requested data MUST be surfaced as a configuration error, not a silent cap.

#### 17.4. When CI is unavailable

If CI PR events are not firing (e.g. API-created PRs), the agent MAY merge after local verification (`tsc` + relevant vitest files), per standing authorization. This is a degraded mode, not the norm — and it is conditional on a mandatory compensating control, not a softer version of the gate:

1. **Before merging**, run `scripts/ci/verify-before-merge.sh` (or its checks by hand): fetch `main`, merge current `main` into the same branch if an update is required (conflict/stale checks/queue), and pass typecheck plus the full test suite on that updated head. Local verification on a stale base does not satisfy this section — a tree that lacks another lane's merged change cannot catch a semantic conflict with it.
2. Verify the deploy run on `main` for the merged commit (Deploy NextGenTP, push-triggered) before marking the issue Done. If it is red, classify the failure under §18.2. Unrelated implementation work may continue. (There is no post-merge CI run: removed the `push: branches: [main]` trigger from `ci.yml` — the merge-group CI already proved the exact tree that lands, so re-running the full suite after the merge is redundant. Deploy triggers directly on `push: branches: [main]`, matching the push-only behavior this document already stated for `deploy.yml`.)
3. **If the post-merge Deploy run is red**, §18.2 applies immediately: restore green before merging further work. Unrelated feature implementation may continue while the repair proceeds.
4. **If the post-merge Deploy run cannot be verified** (CI unavailable, runs not visible, no access), the merge stays unverified: record that fact on the PR, keep the issue open, and report the gap to the owner instead of declaring the issue done. An unverified merge is never described as verified.

The 2026-10-22 incident is the reason this is mandatory: API merges on stale local trees landed on top of an already-red `main`, and the red state was only discovered when a human shared the CI run links. "Post-merge verification is more important" without a required check step did not prevent it.

<!-- consolidated verbatim from docs/agents/supraops/operate.md (archived path-mirrored) -->

## 43. SupraOps — operate

Moved from docs/agents/gitops.md (owner direction 2026-12-21). Capability: README.md in this folder. #CDO-mha7

### 43.1 Workflow and supply-chain security

Repository policy SHOULD require:

- Minimal workflow token permissions.
- Approved third-party actions.
- Full commit-SHA pinning for external actions where compatible.
- Dependency update automation.
- Short-lived deployment identity where supported.
- Protected deployment environments.
- Restricted secret access.
- Artifact retention and integrity controls.

Agents MUST NOT:

- Execute untrusted PR code with privileged secrets.
- Treat branch names or PR titles as safe shell input.
- Expose tokens in logs.
- Copy production secrets into local fixtures.
- Modify CI to hide security findings.
- Grant broad token permissions merely to make a job pass.

Workflow changes are security-sensitive and require appropriate review.

---

### 43.2 Collaboration and exception handling

Collaboration substance lives in
[`../../collaboration/`](../../supra/supraone.md) (operating
model); channel cadence in
[`../../communication/`](../../supra/supraone.md). Claiming,
parallel streams, and the exception record moved to
[`../../supra/supraone.md`](../../supra/supraone.md)
under — process document indexed in
[`../process-index.md`](../process-index.md). This section is a pointer
only; those documents govern their domains.

### 43.3 Agent execution checklist

Moved to [`agent-execution-checklist.md`](agent-execution-checklist.md) under — process document indexed in [`process-index.md`](process-index.md). This section is a pointer only; the process document governs.

### 43.4 Lane labels (issue )

Every issue and PR carries its lane label, so lane ownership is filterable,
not just visible in prose.

- Scheme: `lane:<agent-id>`. Current labels: `lane:ceo-aimp`,
  `lane:ciso-bhdm`, `lane:caio-quns`, `lane:cpo-dhmp`, `lane:cdo-mha7`,
  `lane:cto-mbshr`, `lane:coo-spr9`. Finance has no lane agent ID on record;
  no finance label exists until one does. A new lane gets its label by the
  mechanism below — never by inventing a name for an agent that has none.
- At creation: the creating agent applies its lane label to the issue or PR,
  alongside the `## Agent #` hashtag (the hashtag stays the human-readable
  attribution; the label is the filterable one). The hashtag rule is not
  replaced by labels.
- Mechanics: labels are applied with the issue-update call's labels
  parameter. Applying a name that does not exist yet auto-creates the label
  (default grey, no description) — there is no separate label-creation step.
  A label update MUST preserve existing labels: always pass the existing
  label set plus the lane label, never the lane label alone, or topic labels
  (`bug`, `security`, `epic`, ...) are wiped.
- Backfill rule: the lane signal is the first `Agent #` hashtag in the
  issue/PR body, matched case-insensitively against known agent IDs. No
  hashtag in the body → the item stays unlabeled; never guess a lane from
  title, author, or topic. Tags matching no known lane agent (`autoclaw`,
  `muse-cpo-dhmp`, `muse`) stay unlabeled.
- PRs are labeled exactly like issues (same issue-update path). A PR's lane
  label is its author's lane, not its reviewer's.
- Backfill record (2026-10-24): 311 of 1,358 items carried a body hashtag
  and were labeled; 1,047 stay unlabeled by this rule, not by omission.

### 43.5 Process decisions are recorded in the repository, not in chat

Moved to [`process-decisions.md`](process-decisions.md) under — process document indexed in [`process-index.md`](process-index.md). This section is a pointer only; the process document governs.

<!-- consolidated verbatim from docs/agents/supraops/automate.md (archived path-mirrored) -->

## 44. SupraOps — automate

Section document. Existing content moves from docs/agents/gitops.md
in slices; gap automation defined here as it is built. See README.md
in this folder for section scope. #CDO-mha7

Gap fills landed: scripts/ci/rederive_baselines.py re-derives
shrink-pin baselines from current tree (consumer files, live DO
adapters) — one command instead of manual census. #CDO-mha7

<!-- consolidated verbatim from docs/plans/supraops-automation.md (archived path-mirrored) -->

## 45. SupraOps automation plan — full automation of GitOps and CI/CD

Owner direction 2026-12-21. Capability: SupraOps
(docs/supra/supraops.md). Architecture: docs/architecture/domains/cicd/.

### 45.1 Existing issues brought under SupraOps (no new programme)

Enrollment/queue: , , , . Stacked PRs: .
GitOps core: , , (reconcile to one parent), .
Process rules: , , , , , , .
CI selection: . Anti-work-loss: .

### 45.2 Gaps (new sub-issues under SupraOps parent)

1. Baseline/pin re-derivation when main moves.
2. Completion-report (§15) drafting from merged PR.
3. Superseded close after replacement merges, with proof.
4. Known-class red-CI auto-fix (stale baseline, census doc, barrel import).
5. Daily-duty evidence collection automation.
6. Trusted-enrollment diagnosis (why green PRs were not enrolled).

### 45.3 Sequence

Enrollment first, stacked-PR rule, process rules, CI
selection, then gap fills. Each reuses watchdog/auto-merge
machinery; no new system. #CDO-mha7

### 45.4 Root reorganization

Scripts first, then root folders/files:
allowlist + named residuals in `config/root-layout.json`, check (t)
ratchet, generated mirrored contract. Residual sequence:
changelog.d -> docs/changelog/fragments (CDO ) and e2e ->
tests/supra/supraivv/playwright (CISO ) real-git renames; .gitleaks.toml +
drizzle.config.ts -> config/ via workflow GUI packet under CTO
(exact diff in machinery-reference). tmp/temp gone.
Generation pipeline: one gen:all/gen:check
generator set, required build fails on drift; explicit ci.yml
step via web-UI packet on .
EOL-normalizing drift compare landed (CRLF checkout safe).

### 45.5 Docker npm install resilience

One install pattern both Dockerfiles/stages: BuildKit npm cache
mount (locked sharing), prefer-offline, fetch retries/timeout,
bounded install retry from cache. CISO / Docker CI gate
consumed when its workflow install lands; no parallel gate.
Retry loop runs directly in the RUN shell (no inner `sh -c`,
no escaped dollars) after the syntax regression.

## 46. Generation + CI/CD machinery

CI/CD is its own architecture domain, not infrastructure: the
machinery reference and workflow/script target architecture live
in `docs/architecture/domains/cicd/` (`machinery-reference.md`,
`workflow-script-architecture.md`); the infrastructure copy is
deprecated/archived, no duplicate. Generation covers capability
surfaces; CI/CD machinery itself is modularized behavior-identically
per slice — slice 1: `scripts/ci/pr_closure/` package (≤300-line
modules), shared one-way helpers `scripts/ci/shared/`, policy in
`config/ci/pr-closure.json`, `pr-closed.yml` thin (trigger +
permissions + env + one entrypoint call), no Bash JSON assembly
in the closure path, replay fixtures in `tests/ci/pr_closure/`.
Slice 2: `scripts/ci/watchdog/` targets + cadence gate, policy in
`config/ci/watchdog.json`, `watchdog.yml` thin, replay fixtures in
`tests/ci/watchdog/`; `config/watchdogs.json` and
`scripts/ci/closed_pr_sweep.py` deprecated/archived path-mirrored.
Slices 3-5 (ci/policy-gate, deploy, remaining) follow
the target architecture; documentation updates ride every PR.
CEO verification requested for this Supra doc update.
Closure bundle determinism: bundle trees/blobs/content read
from the local git checkout first (fetch-depth 0; GitHub API fallback
only for absent objects), `gh` reads retry transient rate limits
(delays in `config/ci/pr-closure.json`), and a watchdog reopen alert
names the exact successor/disposition proof failure reason — a reopen
with no named reason is a mechanism defect, never a silent verdict.

### 46.1 Zero-approval closure

Superseded closure: zero approval, builder self-close on verifier
PASS, bundle audit record only, discard exceptions fail closed
until harvested/proven absorbed. Structured Supersedes dispatch
posts a verdict per declared old PR. Policy:
`config/ci/pr-closure.json` closure; logic
`scripts/ci/pr_closure/`.

Mechanical closure enforcement (owner 2026-12-26): one modular
verdict core (`pr_closure.workflow_watchdog.evaluate_closure`,
parameterized mode=door|watchdog|sweep, old PR, successor set,
head/main SHA) consumed by the close door, the closed-unmerged
watchdog, and the hourly reconciliation sweep
(`pr_closure.workflow_sweep`, cadence
`config/ci/watchdog.json` closed-pr-sweep.cadenceMinutes=60).
All policy externalized in `config/ci/pr-closure.json`
`enforcement.*`: modes, proof/alert markers, blocked label,
sweep window/max/page, alert limits, fail_closed=true,
label_bypasses=[] (no label, incl. `work-harvested`, and no
survivor claim is proof). Proof marker is bound to old PR +
successor + head SHA + main SHA and expires on head change;
watchdog/sweep always re-verify fresh. A manual close without a
valid PASS verdict auto-reopens with the blocked label and one
idempotent marker comment naming missing files/reasons; verifier
or API error fails closed to reopen/block. The standalone
`scripts/ci/closed_pr_sweep.py` is retired into the package
(script census -1, no new standalone script).
The `superseded` label (name externalized in
`config/ci/pr-closure.json` labels) is predecessor-only,
applied by the close door after successor merge + proof PASS;
a successor/survivor declaring `Supersedes #<old>` must not
carry it — the open/edit guard and hourly sweep remove and
report mislabelled successors and successor chains >1 by number; reconform the same PR instead of opening a new successor.
Doc-sync one owning capability (owner 2026-12-26): PR declares
one `Owning capability: supraX`; owning capability+plan+solution
docs in diff with distinct content, way only if rule changed, or
per-doc `Doc-sync no-change: <path|plan|way> — <reason>`.
Touched/consumed capabilities create no doc obligation.
Cross-cutting rule one home + pointers; Policy Gate (o) rejects
identical added paragraph in more than
`config/doc-sync-map.json` `duplicateStamp.maxDocs` docs
(owningCapability/duplicateStamp externalized there). Presence
in diff is not documentation. Relevant documents line names
only actually relevant docs.

Unique URL execution: generate deepLinks/ctrlK from nav-config.json, census duplicates, drift fails CI.

SupraOps executes generated unique URLs: `npm run gen:all` regenerates nav/deep-link/action catalogs from the one definition, `gen:check` fails on drift or duplicate canonical URLs, census `scripts/ci/unique-url-census.mjs` must report duplicateCanonical=0 with aliases named.

SupraOps enforces vendor/cloud/technology-agnostic, cloud/API/AI/MCP/service/observability-native architecture (suprahub-solution §2): ast-grep `no-vendor-sdk-outside-adapter` + dependency-cruiser `vendor-sdk-only-in-adapters` in qa:ast-grep/qa:architecture reject vendor SDK imports outside ports/adapters seams; planted violation must fail, real tree must pass new rules.

## 47. DB evolution — complete, tool-based

Persistent DB, evolving forever, never recreated, never journal-mismatch fatal.
Schema changes only via `drizzle-kit generate` (expand-contract: add nullable/backfill in seeding/contract later; merged migrations immutable, hash-verified). Apply only via `drizzle-kit migrate`. No hand SQL, no custom migration engine, no comment-only migrations (drizzle-kit exits 1 on zero statements — RCA of the Dec 26 Docker fatal, 0012).
Mechanism `scripts/data/apply-baseline.mjs` + `config/db-evolution.json`: backup (VACUUM INTO + integrity_check) before migrate, restore = rollback on any failure; empty/short journal with existing tables recovers by schema-fingerprint equality against a tool-built reference DB and adopts the tool journal, else `DB_EVOLUTION_SCHEMA_DIVERGED` naming differing objects; valid prefix journal resumes upgrade. Exact coded errors: DB_EVOLUTION_MIGRATE_FAILED / _SCHEMA_DIVERGED / _JOURNAL_MISMATCH / _MIGRATION_IMMUTABLE_VIOLATION / _BACKUP_FAILED / _RESTORE_FAILED.
CI proof every PR (`qa:db-evolution` in SupraOps QA): clean install, upgrade from old journal, partial-failure empty-journal recovery, planted divergence fails coded, backup/restore fingerprint equal.
Backup completion (#9153): the same mechanism also serves scheduled backup — `node scripts/ci/db-evolution.mjs --backup <dbFile>` (invoked by existing SupraTik/SupraFlo/Docker scheduling, no second scheduler) writes a VACUUM INTO backup, verify-restores it to a temp file (integrity + fingerprint equal), copies it to the operator-configured external directory (`DB_BACKUP_EXTERNAL_DIR`, e.g. a mounted external/R2 volume) when set, rotates by externalized retention in `config/db-evolution.json` (`backupRetention` values and env names both from config, fail-closed when missing/invalid, newest never pruned). The existing Docker entrypoint is the wired cadence consumer: after evolve it runs this scheduled backup on boot and re-runs it on the externalized interval (`backupRetention.scheduleIntervalSeconds`, env override named in config, fail-closed), logging `DB_BACKUP_OK ... verified=true pruned=<n> statusCount=<n>` each run; host schedulers may also invoke `--backup` directly. Each run writes `backup-status.json` including effective retention and cadence interval. `--status [backupDir]` reports count, bytes, latest/oldest, external directory and effective retention; `--verify-restore <backupFile>` verifies any backup standalone. Evolve success also rotates and writes status; evolve failure rollback is unchanged. The nightly retention/R2 logical snapshot remains the separate logical-snapshot mechanism.
Baseline squash: 24 pre-baseline migrations folded mechanically in journal order into one baseline `20261226214246_baseline_8399.sql`, zero old migration/snapshot files; journal+snapshot drizzle-kit generated (schema-only generated baseline dropped 10 tables, 259 vs 249, rejected). Clean fingerprint equals pre-squash; existing DB upgrade adopts baseline journal by fingerprint equality, data preserved; future `drizzle-kit generate` reports no schema changes.
Architectural enforcement: ast-grep rules `config/rules/qa/no-comment-only-migration.yml` (anchored full-text regex; ast-grep has no SQL grammar, `.sql` mapped in `config/sgconfig.yml` only as root container), `no-hand-ddl{,-js}`, `no-migration-sql-import`, `no-drizzle-kit-import{,-js}` — planted violations fail, real tree passes; one named legacy exception shrink-on-retirement. dependency-cruiser `only-db-evolution-drizzle-kit` + `no-hand-migration-imports` (only generated `migrations/index.ts` imports migration SQL/journal). fast-check property test `db-evolution-migrations.property` proves every journal prefix non-empty/sequential/unique and journal exactly covers SQL files. Full CFO QA stack proof: spectral, syncpack, size-limit, stryker, knip, jscpd, prettier, fast-check, ast-grep, dependency-cruiser.

### 47.1 PR-closure stale-base and composed-delta absorption

Superseded-PR closure proof (`scripts/ci/pr_closure/`, zero approval ) additionally proves, in `bundle_mechanical` after archived/moved-evolved/main-absorbed and before the generated discard exception: (1) successor-evolved added-lines — a merged successor touched the file and every substantive old added line is covered in the successor merge tree (exact multiplicity vs old head, import-by-symbol, census key, site-keyed count closing; removed lines not judged because composed delta retained successor/main evolution; deletion-only delta never qualifies; sensitive paths never qualify on absent symbols or obsolete-import); and (2) stale-base main-absorbed — the old-head blob is a historical blob on main for the same path (ancestor history of the current main sha) and current main carries a different, evolved blob at that path. Anything else remains an `obsolete-generated` discard exception, fail closed with the exact remainder named. Motivated by reopening after successor merged: 281 discard exceptions, census 92 historical-blob and 189 composed successor delta.

Docker build gate: required `Docker image build (compose)` CI job wired into the `Test & Build (Node 22) [PROD]` aggregator, parameters in `config/ci/quality-gates.json` `ci.docker`; staged workflow `docs/ci-staged/ci-8548-docker-build.yml` pending owner GUI install to `.github/workflows/ci.yml`.

Historical-lines absorption: after stale-base, `bundle_mechanical` also proves `main-absorbed` when every substantive old added line was present at the same path in current main ancestor history (first-parent merge diffs) or is covered in current main (exact/import/census), and current main evolved to a different blob. Never-on-main added lines, deletion-only delta, absent current main, unknown history, and sensitive absent-import outcomes fail closed. remainder after : 190 discard exceptions.

## 48. Baseline idempotence

Baseline is
final-schema idempotent DDL, regenerated each PR
(`scripts/data/regenerate-baseline.mjs --regenerate`); CI gate
`qa:baseline-idempotent` fails `BASELINE_NOT_IDEMPOTENT`,
`BASELINE_ACCUMULATED_MIGRATIONS`, `BASELINE_REGEN_REQUIRED`.

## 49. QA stack unmasked

No QA command masks failure (`|| true` is banned in `qa:*` scripts).
Spectral lints the generated OpenAPI document
(`src/generated/openapi/platformV2.json`, emitted by the one operations
generator and drift-checked by `gen:check`) at error severity;
warnings are named residue shrinking as definitions complete. Raw Spectral output is never stored: `scripts/supraops/spectral-summary.mjs` aggregates errors/warnings by rule into `src/generated/qa/spectral-summary.json` (generated QA home, all QA reports there), uploaded as a CI artifact with retention from `config/ci/quality-gates.json` `ci.artifactRetentionDays`; parameters externalized in `ci.spectral`, errors gate, warnings ratchet down derived from the previous committed summary with delta-only output, no manual pin.
Size-limit (`@size-limit/file`) measures the built `dist/assets/*.js`
brotlied against the 5 MB limit; missing dist fails coded
`QA_SIZE_DIST_MISSING`. Stryker mutation runs scoped to the dedicated
test files for its mutate target with related mode; the dry-run must
pass and the break threshold is enforced. The one canonical preflight
(`npm run preflight`) runs spectral, size and mutation after the
build, and SupraOps QA CI runs the same gates, so green means the
stack ran. Knip (report artifact) and jscpd (threshold 100) remain
named shrink-only residue, not gates.

## 50. Owner-review enforcement

Gate built but OFF by default (owner 2026-12-29): paths, roster
and evidence enforcement are all disabled, CODEOWNERS requests
nothing, and Policy Gate check (ab) passes on automatic
generated proof. Turn on later by config only:
`MANUAL_APPROVAL_ENABLED` in the one SupraReg definition
(`src/supra/supraops/generation/reviewOwners.ts`),
then regenerate `.github/CODEOWNERS` and
`config/ci/owner-reviews.json` through the registered
`codeowners` generator. When enabled, manual approval is
must-have only: security/auth, workflows/CI gate, payments,
live execution, and destructive/data-loss schema changes in
the owning capability (schema belongs to each capability;
additive schema is automatic, never blanket-sensitive).
Approval then requires current-head APPROVED from domain owner
or duty roster lead/co-lead 1/co-lead 2, author excluded, with
`Review domain:` plus Conforming/Converging/Optimizing/
Mission/Values evidence. Exactly one check (ab).
Registered distinct: CISO @bdhmrs73, CDO @mha786sh-droid, CIO
@bashree-sys, COO @coo-spr9; distinct logins owed fail-closed:
CPO, CTO, CFO, CBO, CAIO, CLO, CEO. The gate re-runs on `pull_request_review`
submitted/dismissed so approvals and their loss move the
verdict; with no PR context (local, replay) the check skips.

## 51. Generated folder structure — execution

Definition: `docs/architecture/solution/suprahub-solution.md` section
8.2 (capability-specific, by kind; no new root generated folder).
Execution: the one pipeline emits into `src/supra/<capability>/generated/<kind>/`
(api/mcp/client/ui/catalogue/config/jobs) and
`tests/supra/<capability>/{generated,fixtures,proof}/`; `gen:check`
drift-checks the same set, hand-edits fail by name, scattered legacy
generated homes move into the owning capability kind folder on touch.
Playwright executes from `tests/supra/supraivv/playwright/specs/`, compares
against fixtures in `tests/supra/supraivv/playwright/fixtures/`, and
writes the automated proof artifact to
`tests/supra/supraivv/playwright/proof/` (gitignored, regenerated
every run, never committed as closure evidence).
Check (r) classification: `tests/supra/supraivv/playwright/**/*.spec.ts` classified Playwright acceptance/journey; preflight and census mirrors agree.

## 52. Changelog

| Date       | Change                                                                                                                                                     |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-31 | Professional structure: document control, table of contents, numbered headings, business outcome; issue references moved to plan.                          |
| 2026-12-31 | Documentation-first: overarching document updated first, every change updates relevant documentation, enablement/features/API-MCP hub integration defined. |
| 2026-12-31 | Shared checklist standard and daily duty rotation; no single-reviewer bottleneck, proposer never approver, fifteen-minute roster routing.                  |

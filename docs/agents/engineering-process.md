# Engineering Process — TDD, Reuse, Derived Invariants

> Process document under the master index [`process-index.md`](process-index.md) (#7724). Moved verbatim from `gitops.md`; gitops keeps a pointer. This document wins its own domain; gitops wins GitHub-delivery conflicts.
>
> **Target state (owner direction 2026-12-22):** proof is behavior tests
> and derived invariants over a generated census — not hand-maintained
> pins, frozen counts, or list-restating census tests. Where pin
> machinery still exists in code or CI today it is **legacy being
> retired** under the registry/pin retirement programme (issue 8168,
> CTO lane) and the framework door middleware work (issue 8167), and
> this document marks it as such wherever it is mentioned. Silencing a
> pin job is not retiring the pin; nothing below claims retired what is
> only silenced.

## 7. Test-driven development

For behavioral changes, follow:

```text
Define cases → Red → Green → Refactor → Verify
```

TDD means writing a test for the next behavior, observing failure, implementing enough to pass, and then improving structure while retaining passing tests. [martinfowler](https://martinfowler.com/bliki/TestDrivenDevelopment.html)

### Step 1: Define cases

Translate acceptance criteria into tests covering:

- Happy path.
- Invalid inputs.
- Boundary conditions.
- Authorization.
- Failure and recovery.
- Relevant concurrency or duplication.
- Regression behavior.

### Step 2: Red

Write the smallest meaningful failing test.

Verify that it fails because the behavior is absent or incorrect—not because the test is broken, dependencies are missing, or the environment is misconfigured.

For a bug, reproduce the defect before fixing it whenever practical.

### Step 3: Green

Implement the smallest correct change.

Do not hard-code fixture values or bypass production logic merely to satisfy tests.

### Step 4: Refactor

Improve structure without changing intended behavior.

Refactor production code and tests where useful. Keep tests independent and understandable.

### Step 5: Verify

Verify in tiers (issue #4052):

- **Tier 1 — fast gate, before publishing (minutes):** strict typecheck, affected behavior/invariant suites, and the full Policy Gate on the exact PR body/title/labels (never `--diff-only`). Legacy pin suites and the migration-pin lint still run in the shared script today; they are legacy being retired (issue 8168), not a standing prescription — do not add to them, and a slice that touches a hand list deletes/derives it instead of updating a frozen value (see Generated census).
- **Tier 2 — full suite, in CI:** the full test suite runs in CI on the PR head and on the merge-group commit. A merge requires the queue + required checks green; the local full run does not gate the push.
- **Tier 2 locally** only when the change touches shared surfaces (shared routers/ports, workflow files, surfaces still covered by a legacy census being retired under issue 8168) or when CI cannot run.

One shared Tier 1 script (issue #4082): `scripts/ci/verify-tier1.sh` implements the Tier 1 gate once, identical for every lane. It runs, in order: strict typecheck (`npm run typecheck`); the affected suites selected from the diff (changed test files, plus tests that reference a changed `src/` module); the legacy pin suites (`npm run test:pins`) and migration latest-pin lint (`scripts/ci/check-migration-pins.sh`) — both legacy being retired under issue 8168, present in the script until that programme removes them, not a model for new proof; the changed-file lint ratchet (`scripts/ci/lint-changed.mjs`); and the **full** Policy Gate (`scripts/ci/policy_gate.py --base origin/main --head HEAD`, never `--diff-only`, with the exact PR body/title/labels via `--pr-body-file`/`--pr-title`/`--pr-labels` or `PR_BODY`/`PR_TITLE`/`PR_LABELS` env; fails closed without them — `--diff-only` excluded body/title/label letters and shipped CI-red PRs, #7654). `--list` prints the selected suites without running them; `--no-fetch` diffs against the local `origin/main` ref. It does **not** run the full suite or the build — those are Tier 2, in CI on the PR head and the merge-group commit.

Per-slice verify scripts are retired in place (deprecated, pointing at the shared script) — a lane does not re-implement the gate.

The merge gate is unchanged: the full suite still runs before any merge, in CI, on the exact merge-group commit.

### Additional rules

- Do not delete a failing test to obtain green status.
- Change expectations only when the approved behavior changes.
- Do not mock away the behavior under test.
- Use realistic integration coverage for storage, authorization, runtime, and external interfaces.
- Treat coverage as diagnostic evidence, not proof of correctness.
- Record commands and actual results.
- Do not claim Red/Green evidence that was not observed.

For prose-only documentation, static configuration, generated output, or other changes where classic TDD does not fit, use appropriate validation and document the exception.

### Static gates: lint and coverage (#3926)

Two decisions, recorded here because they change how every future PR is
checked. Both were adopted after measuring the suite: 1,391 test files,
14,940 test statements, no linter and no coverage report.

**Lint — adopted as a ratchet.** `eslint.config.mjs` enables
defect-class rules only: a finding is always a bug (`debugger`, `eval`,
`new Function`, duplicate keys or case labels, unreachable code,
self-assignment and self-comparison, an async promise executor, a
`${...}` in a non-template string, an unmodified loop condition, and so
on). Style, naming and formatting are deliberately out of scope —
`tsc --noEmit` owns types, and no formatter is enforced. The gate lints
**only the files a PR changes** (`scripts/ci/lint-changed.mjs`, wired into
`Fast gates`), so an untouched legacy file never blocks a PR and
touching a file adopts it into the ratchet. Recorded backlog at
adoption: **31 findings across 23 files**, listed by
`npm run lint:audit`; paying it down is #3926's follow-up and MUST NOT
ride along in a delivery slice.

**Coverage — adopted as a report, not a gate.** When shard jobs run,
shard 1 runs with the v8 provider and publishes a
`coverage-shard-1` artifact (7-day retention); shard jobs were
commented out on main (PR 8169) as part of the registry/pin
retirement programme (issue 8168), so this is legacy machinery being
retired/replaced by affected behavior tests in fast gates, not a
standing gate. The report is **partial by construction** — only the
files that shard executed — and carries no threshold, because a
threshold needs a recorded baseline first.

The rule for both: a new gate MUST NOT be able to fail a PR for code the
PR did not touch. Ratchet first, threshold later, baseline recorded in
between.

### Reuse before you build

This section implements SupraOne Create/Survivor ([`../supra/supraone.md`](../supra/supraone.md), programme #8287): Create on reuse proof, one survivor on evidence, identification on every issue and PR. Deprecate/Archive proof is `deprecation-process.md` §9/§10.

Every change MUST start from what already exists. Locate the capability, then extend it in preference to adding another path beside it. Parallel and near-duplicate implementations are the most expensive rework this repository produces: they drift silently, they disagree at the edges, and every later change must be made twice to stay consistent.

1. **Search before writing.** Look for the behavior you are about to add, its synonyms, its tests, and its documentation (§4). "There was nothing to reuse" is a finding to state, not an assumption to skip.
2. **Choose in this order: reuse, enhance, optimize, consolidate, extend.** Reuse the surface as it stands; enhance it when the gap is real; optimize it when it is correct but too slow or too blunt; consolidate when several partial implementations already cover the case; extend when the need is genuinely new. A new parallel implementation is the last option, never the first. The three issue classes (§5) map onto this order: Reuse is reuse; Enhancement is enhance / optimize / consolidate — state which in the issue; New is extend, the genuinely-new need.
3. **Justify the exception in the PR.** A second implementation of something the repository already does requires an explicit note: the existing surface you found, why extending or consolidating it was not viable, and what keeps the two from drifting. Silence is not a waiver — state it in the linked issue's completion report (§15).
4. **A copy is a second source of truth.** Duplicated validation rules, regexes, parsers, prompt text, and config blocks are defects even while they agree. Where a surface must be reached from a context that cannot import it — a client bundle, a separate runtime, a workflow file — extract the shared piece; where extraction is impossible, prove agreement with a derived invariant computed from both copies at test time — never a frozen list/count pin (§7, Derived invariants over pins).
5. **Consolidate on contact.** A change touching a duplicated implementation MUST fold it into the canonical one when the scope allows. When it does not, open the follow-up issue in the same PR and link it.
6. **Reviewers enforce this gate.** A PR that adds a parallel implementation without the note in item 3 is sent back, not merged.

### One document

One issue, one PR, one record. The issue holds everything; the PR body is a pointer.

1. **The issue is the document.** Intent at creation (Problem, Outcome, Scope, Acceptance criteria, Test plan, Dependencies, Change management expected); the full PR report in the completion report (§15) at close.
2. **The PR body is a pointer.** Summary, linked issue, and checklist only. Implementation, test evidence, change management actuals, value and impact, risk, and delivery live in the linked issue's completion report, not in the PR body.
3. **The author writes the report into the issue.** When opening the PR, the author writes the full report into the linked issue's completion report; it is finalized at close. A PR whose report is not in the linked issue is sent back, not merged — the same gate pattern as Reuse before you build item 6.
4. **One issue, one PR.** Each issue has exactly one PR, except that several small slices of one epic may share one PR under §5's small-slice combination rule — each issue still gets its own §15 slice report, so the completion report never needs a per-PR log. Follow-up work is a new issue, not a second PR.
5. **The completion report is the single source of truth** for the change record and for value-creation: what was built, what proves it, how it landed, and what value it created, in one place. Change management is required in every issue (expected field at creation, actuals in the completion report); production-behavior changes additionally name the owner approval or activation step, and agent work stops at that step.

### No drift (UX and architecture conformance — docs/compliance)

No UX drift, no architecture drift, no rework, no regression — reuse is mandatory.

1. **State it in the issue.** The issue template's `## Conformance` field names the UX surfaces touched and the primitives/tokens used, the architecture surfaces touched and the patterns/boundaries/ADRs followed, the existing surfaces reused, any rework justification, and the regression proof (behavior tests / derived invariants; legacy pins being retired under issue 8168 are named as such, never added to). An issue without it is incomplete.
2. **UX drift is primitive bypass.** UI work renders through `src/client/components/ui/` primitives and design tokens (`tokens.css` / `designTokens.ts`) only — no raw HTML controls with inline styles, no raw color literals outside tokens, no hardcoded density/spacing values. The active gates (zero raw hex gate, token parity script, theme matrix, freeze allowlist ratchet; the primitives inventory pin is legacy being retired under issue 8168, replaced by a derived invariant over the primitives tree) enforce this; a PR that trips them is sent back.
3. **Architecture drift is boundary bypass.** Routes stay thin and delegate to domain services (derived invariant: every declared route is mounted and delegates; the thin-router inventory pin is legacy being retired under issue 8168); no direct SQL or business logic in route handlers; no frontend/backend schema duplication (one service-core schema generating both doors; the single-source schema pin is legacy being retired under issue 8168); authorization through the PDP seam; agentic work through the Judge with step caps and HITL for consequential actions. A PR that bypasses a boundary is sent back.
4. **Reuse is mandatory; rework needs justification.** Before building, consult `docs/compliance/multiple-implementations.md` — the catalog of existing parallel engines, rankers, weight systems, promotion pipelines, and report generators. Do not add another parallel implementation; reuse, enhance, or consolidate the canonical one (see Reuse before you build). Rebuilding an existing capability without a stated justification is drift, and the PR is sent back.
5. **No regression.** Existing behavior and its proof are preserved. A behavior change updates its behavior tests / derived invariants in the same PR; it never updates a frozen pin value to go green — a touched hand list is deleted or derived from the generated census in the same PR, shrink-only where a legacy baseline must remain during retirement (issue 8168). The completion report's Conformance line confirms the actuals at close.

### Agentic design (docs/agents)

Every solution states its agentic design per docs/architecture/domains/agentic/agentic-architecture.md. Allocation is a decision, not a default.

1. **State it in the issue.** The issue template's `## Agentic design` field names the capability allocation (which parts are agent judgment vs deterministic service/tool, and why the agent earns its cost), the coordinator/delegation path, the evaluator with independent criteria, the task state and records, the adaptive policies and budgets, and the deterministic rules kept in code. An issue without it is incomplete.
2. **Agent only where judgment earns its cost.** An agent is assigned only where judgment, uncertain planning, interpretation, or dynamic tool selection earns its cost (agentic-architecture.md §2). Turning a service into an agent merely for architectural symmetry is drift, and the PR is sent back.
3. **Deterministic rules stay in code.** Calculations, risk limits, authorization, accounting, and schema validation stay in independently testable code — never inside a model loop. Model self-assessment is never sufficient evidence; evaluation is independent and, wherever possible, deterministic.
4. **The never-list is absolute.** No adaptive behavior may expand permissions, remove approvals, raise spend, rewrite evaluation criteria, change production config, deploy, or take unauthorized financial actions. Every adaptive behavior is an explicit, recorded policy with budgets.
5. **Confirm at close.** The completion report's Agentic design line confirms the allocation as built, the delegation path, the evaluator, the task records, and the policies/budgets.

### Derived invariants over pins — legacy pin machinery being retired

Standing process is the discipline in "Framework, product, capability
— and generated census over hand pins" below: **behavior tests stay,
list tests go; no new census/pin tests; delete the hand list your
slice touches and derive from the generated census; a pin failure is
a design question first, never flip a frozen value to go green.**

What still exists today is legacy, named here so nobody mistakes it
for the target state:

- Legacy pin/census suites still in the tree (route inventory,
  design-token mirror, dependency guard, binding/migration
  assertions, module-boundary suites, conformance adopter sets, and
  the `test:pins` aggregate) are **being retired** under the
  registry/pin retirement programme (issue 8168, CTO lane), which
  deletes list-restating pins/census losslessly as generation lands.
  This document does not execute that retirement and does not claim
  any of it retired until the list test is deleted and the
  invariant/generated artifact carries the proof. Shard jobs
  commented out on main (PR 8169) silenced pins; silenced is not
  retired, and their failures were not thereby proven fixed.
- Until a given legacy pin is retired, a red legacy pin is read as a
  design question first: behavior gap, stale list, or wrong home?
  The fix is the behavior, the derivation, or the deletion — in the
  same PR that touches the surface — not a hand-edited frozen count
  or list. Narrowing a false-firing legacy pin shrink-only is
  transition mechanics, not standing process.
- New shared surfaces get a declaration plus a derived invariant
  (every declared door mounted; every door declares permission and
  schema; one home per capability), never a new pin. Silence is not
  a waiver: a surface without invariant proof requires an explicit
  note in the PR body saying why.
- Migration "latest" ownership (`tests/supra/suprarec/component/migration-registry.generated.functional.small.i2.test.ts`,
  issue 3189) and `scripts/ci/check-migration-pins.sh` are legacy
  transition machinery of the same class: one owner, never scattered
  latest assertions, per-feature tests assert only their own
  registration — until generation/retirement (issue 8168) replaces
  the mechanism. Do not extend it to new surfaces.

### Agentic application requirements

Where applicable, test:

- Tenant isolation.
- Tool permissions.
- Approval binding.
- Budget enforcement.
- Retry safety.
- Interrupted execution.
- Evidence provenance.
- Model/provider failure.
- Prompt-injection resistance.
- Structured-output validation.

Pair deterministic tests with versioned AI evaluations. Do not use a model’s agreement as the sole correctness oracle.

***

### Framework, product, capability — and generated census over hand pins

Owner discussion 2026-12-22, recorded here so lanes refer to one text.
Related: SupraOps automation (issue 8109, `docs/supra/supraops.md`),
framework door middleware (issue 8167), registry/pin retirement
(issue 8168). This section wins its domain; `gitops.md` wins
GitHub-delivery conflicts.

#### Three different things

- **Capability** — a named unit of platform behavior with one home and
  one owner: scheduling, referrals/social, research. Business term:
  "what the platform can do, and who answers for it." Technical term:
  code under one capability home, exposed through the one API server
  and the one MCP server, data behind its service.
- **Product** — something a user consumes: a capability (or a bundle of
  capabilities) with user-facing behavior, pricing, and a roadmap.
  Business term: "what a customer gets." A product is built *on*
  frameworks and *from* capabilities.
- **Framework** — something builders build *on*. It inverts control:
  the builder declares, the framework wires. Business term: "the
  assembly line, not the car." Technical term: declaration in,
  generation and enforcement out; extension happens by adding a
  declaration, never by editing the framework. The standard web
  framework the platform builds its servers on is the standing
  example: routes are declared, dispatch/middleware/schema handling
  are the framework's job, not each route's hand-rolled copy.

SupraOps is framework-shaped, not a product: lanes declare a
capability once; SupraOps derives the catalogue, census, barrels and
route inventory and enforces invariants. The moment it grows its own
user-facing behavior, its own roadmap competing with capabilities, or
a hand-maintained central list, it has become a product — and a
registry in new clothes.

#### Framework tests (apply to anything claiming to be framework)

1. **Declaration in, generation out.** One declaration per
   capability/door (name, schema, permission, home). Catalogue,
   census, barrels, route inventory and API description are derived
   artifacts, regenerated, never hand-edited.
2. **Extension by declaration.** Adding a door means one declaration
   plus its handler. If adding a door means editing framework code or
   a central list, it is not a framework yet.
3. **Deletable-framework test.** If the framework vanished tomorrow,
   capabilities still run; only regeneration stops. A mechanism that
   must be consulted at runtime before a door works — a central list
   plus lookup plus dispatch — is a registry, whatever it is named.
   Standing owner rule: no platform commands and no registry besides
   the generated capability catalogue; a catalogue that is not
   generated from declarations does not survive.
4. **Framework-based, not custom-built.** Cross-cutting concerns
   (identity gate, schema validation, audit, trace, error mapping)
   are carried by shared framework middleware consumed by declaration
   — the standard web/MCP framework chain, schema library and
   tracing standard — never hand-rolled per door and never a bespoke
   re-implementation of what the framework already does. APIs the UX
   consumes matter as much as MCP tools: both doors are generated
   from the same service-core schemas.

#### Derived invariant vs pin

- A **pin** freezes a number or list a human must update: "112 inline
  sites", "these 58 doors", "this exact file list". When the world
  legitimately changes, the pin fails and a human edits the frozen
  value. Pins restating lists are maintenance debt: they fail on
  correct change and pass on incorrect change that keeps the count.
- A **derived invariant** states a property that must always be true
  and computes it from the tree/declarations at test time. Nobody
  updates it when a door is added; it fails only when the property
  breaks. Business term: "the rule, checked fresh every time."
  Technical term: a predicate over derived sets, not a literal.

Examples, business then technical:

- "Every door we offer actually opens." Invariant: every declared
  door is mounted on its server — computed by comparing the declared
  set with the mounted set. Pin version (retire): a hand list of
  mounted routes with a count.
- "Nothing research-shaped still lives in the agent." Invariant: no
  research doors remain in the agent home — computed by scanning the
  agent tree for door declarations. Pin version (retire): a frozen
  residue list a human prunes.
- "Every door states who may use it and what it accepts." Invariant:
  every capability door declares a permission and an input schema —
  computed over all door declarations. Pin version (retire): a census
  file listing doors that were checked once.
- "One home per capability." Invariant: every capability's code lives
  under its one home; consumers reach it through its doors.
  Pin version (retire): a hand-maintained file census per capability.

#### Generated census

"Census" means the inventory of what exists: catalogue entries,
barrels, route inventory, API description, door lists. Generated
census = those inventories are derived from declarations by the
framework/tooling and checked for drift by regeneration, not
maintained by hand and policed by list-restating tests.

- **Behavior tests stay.** Tests that prove behavior, authorization,
  isolation, or a derived invariant are proof; keep them.
- **List tests go.** Tests whose assertion is a frozen count or file
  list are retired as generation lands (registry/pin retirement,
  issue 8168). Silencing a test job is not retiring the test: when
  shard jobs were commented out on main (PR 8169), the pins stopped
  running; they were not removed, and their failures were not proven
  fixed. Nobody claims "gone" until the list test is deleted and the
  invariant/generated artifact carries the proof.

Worked example — PR 8158 (Options doors into their capability home)
shard failures, classified honestly: three were pins/paperwork (an
inline-site count 112 vs 110; an admin route not cited in a durable
doc; a driver-export failure proven main-side, not that PR's). Two
were real invariants pointing at behavior: door residue still counted
in the agent home, and a route file existing but not mounted — a door
built whose surface may be unreachable. The invariant kind is exactly
what generation must keep; the count kind is exactly what it deletes.

#### Interim discipline (until generation lands)

Adopted by the CBO lane 2026-12-22; proposed to the fleet.

1. **No new census/pin tests.** New proof is a behavior test or a
   derived invariant.
2. **Delete the hand list your slice touches.** Derive from the
   generated capability catalogue instead; shrink-only where a
   baseline must remain during transition.
3. **Legacy pin failure is a design question first** (CLO pin
   discipline): invariants asserted not hand counts, census
   generated — and never flip a frozen pin value just to go green.
   Ask what the failure proves: behavior gap, stale list, or wrong
   home. Running legacy pin suites before push is transition
   mechanics while they exist (issue 8168), not standing process.
4. **Affected behavior tests in fast gates** over full-suite shard
   runs as the merge signal, with typecheck/build retained.
5. **Framework door middleware** (issue 8167) carries
   gate/audit/trace/schema by declaration; per-door hand-rolling is
   retired as doors migrate, starting with doors already extracted.
6. **Registry/pin retirement** (issue 8168) deletes list-restating
   pins/census losslessly — behavior and invariant proof stays.
7. **Homes by ownership, never convenience.** Code parked in the
   wrong capability (the BizCopilot-in-referrals/social error) and
   schemas kept in door files instead of the service core are defects
   to rehome, with API and MCP doors generated from the one schema.

Attribution: derived-invariant discipline (formerly pin discipline) from the CLO lane; no-registry-besides-
generated-catalogue, framework-not-custom, generated-or-goes, and
APIs-matter rules from the owner; shard comment-out and retirement
programme from the CTO lane; the worked example and interim adoption
from the CBO lane.

## Capability ownership — no change without the owner (owner ruling 2026-12-28)

Incident: `*_legacy` seed tables introduced in #8763 outside the data-layer
owner's design broke Docker DB evolution platform-wide. This must not recur.

1. SupraReg registers one owner lane per capability, table and path.
2. Nobody changes a capability they do not own. Cross-owner work is split
   per owner, or the owning lane co-authors and ACKs on the PR.
3. Policy Gate enforces mechanically: diff paths map to registered owners;
   a non-owner change without owner ACK fails CI. Unregistered path fails —
   register first. Planted non-owner change must fail (proof in gate PR).
4. Data layer: no legacy/scratch tables, no data migration, canonical seed
   only, one declarative baseline/fingerprint, wipe-volume regeneration
   proven in CI. Symptom fixes are prohibited; mechanism fixes only.

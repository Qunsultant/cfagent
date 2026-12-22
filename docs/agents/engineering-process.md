# Engineering Process — TDD, Reuse, Pins

> Process document under the master index [`process-index.md`](process-index.md) (#7724). Moved verbatim from `gitops.md`; gitops keeps a pointer. This document wins its own domain; gitops wins GitHub-delivery conflicts.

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

- **Tier 1 — fast gate, before publishing (minutes):** strict typecheck, affected suites, pin suites, migration-pin lint, and the full Policy Gate on the exact PR body/title/labels (never `--diff-only`).
- **Tier 2 — full suite, in CI:** the full test suite runs in CI on the PR head and on the merge-group commit. A merge requires the queue + required checks green; the local full run does not gate the push.
- **Tier 2 locally** only when the change touches shared or censused surfaces (for example a doc under the neutrality census, shared routers/ports, workflow files) or when CI cannot run.

One shared Tier 1 script (issue #4082): `scripts/verify-tier1.sh` implements the Tier 1 gate once, identical for every lane. It runs, in order: strict typecheck (`npm run typecheck`); the affected suites selected from the diff (changed test files, plus tests that reference a changed `src/` module); the pin suites (`npm run test:pins`); the migration latest-pin lint (`scripts/check-migration-pins.sh`); the changed-file lint ratchet (`scripts/lint-changed.mjs`); and the **full** Policy Gate (`scripts/ci/policy_gate.py --base origin/main --head HEAD`, never `--diff-only`, with the exact PR body/title/labels via `--pr-body-file`/`--pr-title`/`--pr-labels` or `PR_BODY`/`PR_TITLE`/`PR_LABELS` env; fails closed without them — `--diff-only` excluded body/title/label letters and shipped CI-red PRs, #7654). `--list` prints the selected suites without running them; `--no-fetch` diffs against the local `origin/main` ref. It does **not** run the full suite or the build — those are Tier 2, in CI on the PR head and the merge-group commit.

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
**only the files a PR changes** (`scripts/lint-changed.mjs`, wired into
`Fast gates`), so an untouched legacy file never blocks a PR and
touching a file adopts it into the ratchet. Recorded backlog at
adoption: **31 findings across 23 files**, listed by
`npm run lint:audit`; paying it down is #3926's follow-up and MUST NOT
ride along in a delivery slice.

**Coverage — adopted as a report, not a gate.** Shard 1 runs with the
v8 provider and publishes a `coverage-shard-1` artifact (7-day
retention). The report is **partial by construction** — only the files
that shard executed — and carries no threshold, because a threshold
needs a recorded baseline first. A whole-suite merged report
(`vitest --merge-reports` across the shards) and the baseline that
would justify a gate are #3926's remaining work.

The rule for both: a new gate MUST NOT be able to fail a PR for code the
PR did not touch. Ratchet first, threshold later, baseline recorded in
between.

### Reuse before you build

Every change MUST start from what already exists. Locate the capability, then extend it in preference to adding another path beside it. Parallel and near-duplicate implementations are the most expensive rework this repository produces: they drift silently, they disagree at the edges, and every later change must be made twice to stay consistent.

1. **Search before writing.** Look for the behavior you are about to add, its synonyms, its tests, and its documentation (§4). "There was nothing to reuse" is a finding to state, not an assumption to skip.
2. **Choose in this order: reuse, enhance, optimize, consolidate, extend.** Reuse the surface as it stands; enhance it when the gap is real; optimize it when it is correct but too slow or too blunt; consolidate when several partial implementations already cover the case; extend when the need is genuinely new. A new parallel implementation is the last option, never the first. The three issue classes (§5) map onto this order: Reuse is reuse; Enhancement is enhance / optimize / consolidate — state which in the issue; New is extend, the genuinely-new need.
3. **Justify the exception in the PR.** A second implementation of something the repository already does requires an explicit note: the existing surface you found, why extending or consolidating it was not viable, and what keeps the two from drifting. Silence is not a waiver — state it in the linked issue's completion report (§15).
4. **A copy is a second source of truth.** Duplicated validation rules, regexes, parsers, prompt text, and config blocks are defects even while they agree. Where a surface must be reached from a context that cannot import it — a client bundle, a separate runtime, a workflow file — extract the shared piece, or pin the copies together with a test that fails when they diverge (§7, the pin rule).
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

1. **State it in the issue.** The issue template's `## Conformance` field names the UX surfaces touched and the primitives/tokens used, the architecture surfaces touched and the patterns/boundaries/ADRs followed, the existing surfaces reused, any rework justification, and the regression pins. An issue without it is incomplete.
2. **UX drift is primitive bypass.** UI work renders through `src/client/components/ui/` primitives and design tokens (`tokens.css` / `designTokens.ts`) only — no raw HTML controls with inline styles, no raw color literals outside tokens, no hardcoded density/spacing values. The active gates (zero raw hex gate, token parity script, primitives inventory pin, theme matrix, freeze allowlist ratchet) enforce this; a PR that trips them is sent back.
3. **Architecture drift is boundary bypass.** Routes stay thin and delegate to domain services/DOs (thin router pin); no direct SQL or business logic in route handlers; no frontend/backend schema duplication (single-source schema pin); authorization through the PDP seam; agentic work through the Judge with step caps and HITL for consequential actions. A PR that bypasses a boundary is sent back.
4. **Reuse is mandatory; rework needs justification.** Before building, consult `docs/compliance/multiple-implementations.md` — the catalog of existing parallel engines, rankers, weight systems, promotion pipelines, and report generators. Do not add another parallel implementation; reuse, enhance, or consolidate the canonical one (see Reuse before you build). Rebuilding an existing capability without a stated justification is drift, and the PR is sent back.
5. **No regression.** Existing behavior and pins are preserved; any behavior change updates its pin tests in the same PR (§7). The completion report's Conformance line confirms the actuals at close.

### Agentic design (docs/agents)

Every solution states its agentic design per docs/architecture/agentic/agentic-architecture.md. Allocation is a decision, not a default.

1. **State it in the issue.** The issue template's `## Agentic design` field names the capability allocation (which parts are agent judgment vs deterministic service/tool, and why the agent earns its cost), the coordinator/delegation path, the evaluator with independent criteria, the task state and records, the adaptive policies and budgets, and the deterministic rules kept in code. An issue without it is incomplete.
2. **Agent only where judgment earns its cost.** An agent is assigned only where judgment, uncertain planning, interpretation, or dynamic tool selection earns its cost (agentic-architecture.md §2). Turning a service into an agent merely for architectural symmetry is drift, and the PR is sent back.
3. **Deterministic rules stay in code.** Calculations, risk limits, authorization, accounting, and schema validation stay in independently testable code — never inside a model loop. Model self-assessment is never sufficient evidence; evaluation is independent and, wherever possible, deterministic.
4. **The never-list is absolute.** No adaptive behavior may expand permissions, remove approvals, raise spend, rewrite evaluation criteria, change production config, deploy, or take unauthorized financial actions. Every adaptive behavior is an explicit, recorded policy with budgets.
5. **Confirm at close.** The completion report's Agentic design line confirms the allocation as built, the delegation path, the evaluator, the task records, and the policies/budgets.

### The pin rule

A **pin** is a test that freezes a shared surface so that changes to it are deliberate and visible. This repository's pins include the route inventory (`tests/thin_router_inventory.test.ts`), the design-token mirror and contrast/drift suites, the dependency-pinning guard, Durable Object binding and migration assertions, module-boundary suites (e.g. the trading boundary), and the Think conformance adopter set.

1. **Same PR.** A change that alters a pinned surface MUST update the corresponding pin in the same pull request: adding or reordering a route updates the route inventory; changing tokens or themes regenerates the mirror and satisfies the contrast/drift suites; adding a binding or migration updates the identity assertions it touches; an import across a module boundary goes through the boundary's public surface instead of around it. A pin updated later, in a cleanup PR, means the surface changed unpinned — that gap is where drift accumulates (the #677 UX token regression is the standing example).
2. **No red pins merge.** A pull request MUST NOT merge while any pin fails, whether the pin guards its own surface or another one. A pin red on `main` is a stop-the-line event under §10, never background noise to be merged over.
3. **Scope pins narrowly.** A pin MUST assert the facts it exists to protect and no more. An over-broad pin — for example banning any new migration tag anywhere in `wrangler.jsonc` when the invariant is one class's migration — false-fires on legitimate parallel change and teaches everyone to ignore pins. When a pin false-fires, narrow it in the same PR that reveals it.
4. **New surfaces get pins.** Introducing a new shared surface (a route family, a token set, a binding, a module boundary) without a pin requires an explicit note in the PR body saying why. Silence is not a waiver.
5. **Latest is owned, never scattered.** The migration registry's "latest" (`ALL_MIGRATIONS[last]`, max version) is owned by exactly one test, `tests/migration_registry.test.ts` (#3189). No other test asserts on it: per-feature migration tests assert only their own migration's registration (position-independent containment) and their own DDL/schema parity. `scripts/check-migration-pins.sh` enforces the ownership; it runs in `scripts/verify-before-merge.sh`, and the CI Fast gates step (`bash scripts/check-migration-pins.sh`) is tracked on #3189 (landing `.github/workflows/ci.yml` via API requires workflow scope, which the current integration lacks). A PR that adds a latest assertion outside the canonical owner fails the lint where the lint runs. A new migration therefore needs zero updates to other tests' latest pins — there are none. (This carves out rule 1's "adding a migration updates the identity assertions it touches" for the latest class only; a migration's own registration assertions still travel in its PR.)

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
Related: SupraOps automation (issue 8109, `docs/agents/supraops/`),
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
3. **Pin failure is a design question first** (CLO pin discipline):
   pins derived from a single-source catalogue, invariants asserted
   not hand counts, census generated, full pin/census run before
   push — and never flip a pin value just to go green. Ask what the
   failure proves: behavior gap, stale list, or wrong home.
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

Attribution: pin discipline from the CLO lane; no-registry-besides-
generated-catalogue, framework-not-custom, generated-or-goes, and
APIs-matter rules from the owner; shard comment-out and retirement
programme from the CTO lane; the worked example and interim adoption
from the CBO lane.

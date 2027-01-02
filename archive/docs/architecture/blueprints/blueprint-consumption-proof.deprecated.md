<!-- @deprecated superseded-by: docs/architecture/solution/suprahub-solution.md (#8838) -->

---

type: blueprint
hub: platform
owner: CPO-dhmp
status: deprecated
version: 1.0.0
issue: "#8823"
---

# Blueprint → Consumption → Proof

Owner direction (Ceos, 2026-12-26): establish the blueprint, consume the
blueprint, generate proof journeys, fix what is missing — that is the job
of an autonomous agent. Legacy exits with each and every PR through the
mechanisms and processes, not in one PR. This blueprint is the whole
shape every capability instantiates so everybody knows what to do.

## The chain, and where it breaks today

Definition → Generate → Consume → Prove → Merge. Mechanisms exist as
fragments covering one hop each; no hop owns the chain, so agents
hand-carry every boundary. Verified on main `d62856dc` (2026-12-26):
the generation drift check and the live-proof command run in **zero**
workflows; authored definitions do not drive generation (the definition
helper appears in ~5 files); the generated typed client has **zero**
consumers; 524 API + 316 MCP operations are unmigrated; 2,678 of 2,761
test files are flat manual; 468 files sit in the non-resident client tree
vs 113 resident; 508 of 614 archive entries carry no canonical
superseded-by marker. Enforcement gates run every PR and _detect_ manual
work. Production mechanisms must _produce_ the correct thing. A gate
that only detects is a half mechanism.

## Lifecycle diagram

```mermaid
flowchart LR
  A["1. Blueprint / definition<br/>authored once"] --> B["2. Generation pipeline CI<br/>gen:all + gen:check drift"]
  B --> C["3. Consumption<br/>generated client/UI, codemod"]
  C --> D["4. Proof journeys<br/>generated, Docker + browser"]
  D --> E["5. Producer gates<br/>PR metadata generated, Policy Gate"]
  E --> F["6. Merge automation<br/>enrollment wait-not-fail, serial queue"]
  F --> G["9. Observability / deployment<br/>Docker only, run record, coded errors"]
  G --> H["7. Legacy ratchet every PR<br/>census only falls"]
  H --> A
  S["8. Security / monetization / audit<br/>persona denial, credits, audit matrix"] -.-> B
  S -.-> C
  S -.-> D
  S -.-> F
```

Sequence: author definition (1) → CI generates every layer (2) →
callers consume generated output, hand seam archives (3) → generated
journeys prove the real operation in the container (4) → producer
gates emit PR metadata and Policy Gate verifies (5) → enrollment
waits on pending, enrolls serially on green, merges, proof-closes
superseded (6) → Docker deployment + observability trace (9) → census
shrink named, next PR starts from a smaller legacy denominator (7).
Security/monetization/audit (8) is generated into every stage, never
bolted on after.

## Stage table

| Stage                             | Inputs                                      | Outputs                                                                         | Owner                                    | CI mechanism                                       | Failure mode                                          |
| --------------------------------- | ------------------------------------------- | ------------------------------------------------------------------------------- | ---------------------------------------- | -------------------------------------------------- | ----------------------------------------------------- |
| 1 Blueprint/definition            | Intent, denominator census, owner decisions | One authored definition                                                         | Capability owner (CPO StockHub)          | Check (u) rejects manual surfaces                  | Second copy beside definition = defect                |
| 2 Generation pipeline             | Definition                                  | Registry, API+MCP gateway, client, form, nav/palette, tests, docs, audit matrix | CTO pipeline, CDO builder                | `gen:all` + `gen:check` drift fail-closed every PR | Hand-edited generated output = red                    |
| 3 Consumption                     | Generated output, existing callers          | Callers on generated client/UI, hand seam archived zero-caller                  | Consuming lane                           | Derived zero-caller census, residency check (w)    | Hand seam survives = census does not fall             |
| 4 Proof journeys                  | Definition operations/surfaces              | Journey specs, evidence JSON, verdict                                           | CLO/CISO verdict, CPO builds, COO Docker | Live-proof journeys suite, `ci.ivv` selection      | Missing/silent-zero/generic error fails closed        |
| 5 Producer gates/PR metadata      | Definition + issue                          | PR body/title/labels/Generation line generated                                  | CFO gates                                | Policy Gate (o)/(q)/(r)/(u)/(v)/(w)                | Hand prose satisfying gate = retired failure mode     |
| 6 Merge automation/enrollment     | Green required checks                       | Serial queue enrollment, merge, proof-close superseded                          | COO enrollment, CFO gate                 | Auto-merge generated config, enrollment verdict    | Pending = wait, never terminal fail; red = fail named |
| 7 Legacy ratchet every PR         | Derived census at base/head                 | Named shrink delta, census strictly down                                        | Every lane                               | Check (r) + census ratchets                        | Census rises or delta unnamed = red                   |
| 8 Security/monetization/audit     | Permission/audience/payment in definition   | Enforcement, credit debit, denial+audit record                                  | CISO/CLO, capability owner               | Generated audit matrix, persona journey i3         | Bypass anyone incl. owner = failure                   |
| 9 Observability/deployment Docker | Merged main                                 | Docker image, run record trace, exact coded errors                              | COO Docker, capability owner             | Container CI leg + live-proof                      | Merged ≠ working until Docker+browser proof           |

## 1. Blueprint / definition (authored once)

One authored definition per capability, in its capability home behind
the barrel. It is the only hand-written source of truth; everything
else derives. It declares:

- Identity: slug, name, hub, capability, owner lane, generation owner,
  SupraOne identification (create/consolidate/deprecate/archive, existing
  searched, survivor, successor, evidence record).
- Operations: immutable id, method + path, field-level input/output
  schemas (table-backed shapes derived from the data definition by
  pick/omit/extend, never a raw row), permission/audience, payment or
  free declaration, sync vs workflow-submitted, audit, limits,
  idempotency, pagination, versioning, coded errors.
- Surface: audience/persona (role-driven profile, nothing stored,
  selector preview-only below the role ceiling), route/deep-link
  (distinct address per view, agreed identity preserved exactly),
  navigation + sub-menus, command-palette entry for every subtype,
  generated-vs-custom per section (custom only digest/charts/KPI/
  diagnostics/presentation), residency home.
- Data: owned tables, adapters, ports; picker bindings to canonical
  registry lists only — no hand lists, no hardcoded options; a labeled
  fallback is the only exception and says so.
- Proof: journey assertions per operation (see §4), test invariants.

Manual by design: authoring intent, custom presentation, owner
decisions. Everything else is machine output. A second copy of any of
the above — a hand registry, catalogue, navigation config, client,
form, or test list beside the definition — is a defect, not a variant.

## 2. Generation pipeline CI (one pipeline, every PR)

One pipeline, owned by the generation owner, executed in CI on every
PR: generate, then drift-check fail-closed. Hand-editing generated
output is red. From the one definition it emits:

- Registry catalogue entry; API routes + API description and agent
  tools from the same operation string, through the one gateway — no
  hand-built doors, no direct service calls, hubs never in the call
  path.
- Typed client; form controls through the one UI seam (adopted design
  system renders, seam passes through, one importer, swappable);
  navigation, sub-menus, command-palette index, deep-link catalogue;
  picker bindings.
- Generated contract/property/journey tests mapped to the capability;
  documentation stubs and indexes; security enforcement/audit matrix;
  error envelope and telemetry wiring.

Until the definition shape is consumable by the pipeline, a definition
plus a named deprecated shrink-only adapter seam is the honest interim:
the seam is labeled, its census only falls, and it is deleted the PR
the pipeline consumes the definition directly. Never claim "generated"
for hand-wired output.

## 3. Consumption (mechanical, zero-caller)

Consumption means callers use generated output and the hand seam dies
in the same PR:

- A codemod/AST rewrite moves callers to the generated client and
  generated surface; composition derives from the definition, never a
  hand list.
- A derived census proves zero callers of the hand seam both ways;
  then it archives path-mirrored with its evidence record in the same
  PR. Deprecate on proof better-or-equivalent **and consumed**; archive
  on full evidence — never on a label, filename, or claim.
- Residency move-on-touch: touched code lands in its capability home;
  consumers go through the generated definitions, never internals.
- Monetization consumes through the definition: payment credits or
  subscribes that specific user, the operation consumes; no bypass for
  anyone. Coded errors surface verbatim, never generic.

## 4. Proof journeys (generated, fail-closed)

Journeys are generated from the definition, not hand-written per
surface. Each operation/surface declaration emits a journey spec into
the one live-proof harness (no parallel harness): discovered specs, no
hand registry, duplicate/missing fails closed named. Selection
all/one/some/related+smoke from quality-gate configuration; evidence
is additive JSON; a missing verdict fails closed; silent skip is a
failure.

A journey asserts the real operation end to end in the deployed
container: sign in as the role, full role menus, command palette every
subtype, open the agreed address, fill the generated form, run, and
assert a nonzero result count with delivery/filters/record/audit — or
the exact coded error verbatim. Silent zero and generic errors fail.
Persona proof: a disallowed direct call is denied and audited; the
view filter is never the gate. Merged is not working: no working claim
until container + browser proof passes at the agreed address.
Deployment is the one container mechanism only; a held deployment is
named, never implied live.

## 5. Producer gates / PR metadata

Gates generate the correct artifact — PR body, title, labels,
Generation line naming each retired manual test, relevant-documents
lines from the doc-sync map, SupraOne identification — from the
definition/issue input, instead of detecting wrong prose after the
fact. Policy Gate checks (o) doc-sync, (q) generation, (r) generated
tests/manual census, (s) zero-DO, (u) manual-surface, (v)
registerTool, (w) residency verify; they do not author. Hand prose
satisfying a gate is the failure mode being retired (#8747 check (r)
is the worked example). Inputs: definition + issue. Outputs:
generated PR metadata. Owner: CFO gates. Failure: metadata drift or
unnamed retirement fails named, fix is regenerate, never reword by
hand until green.

## 6. Merge automation / enrollment

Missing/pending required checks mean wait and re-evaluate on each
gate completion; enroll serially in the merge queue on green; fail
only on a red required check, named. A terminal failure verdict on
pending checks is a mechanism defect. One PR per issue, fixes same
branch, stale-base reconform automatic, superseded proof-close
automatic on successor merge with absorption evidence, sensitive-path
approver ≠ proposer stays human. Auto-merge configuration is
generated, never hand-edited. Inputs: green required checks on exact
head. Outputs: merge commit on main, predecessor proof-closed and
verified stayed closed. Owner: COO enrollment, CFO gate. Failure:
enroll on red, parallel enqueue, or merged claim without main-log
verification.

## 7. Legacy ratchet every PR

Legacy exits with each and every PR, not in one PR. Every PR names
its derived census shrink — manual tests, hand seams/clients/doors,
non-resident files, unmarked archive entries, deprecated-but-live
files, unmigrated operations — and the census only falls. Counts
derive from the tree/registry at run time; no hand pins, no hand
baselines, no hand lists. Archive disposition per file: named
successor, equivalence, consumed in production, zero callers both
ways, evidence record, canonical superseded-by marker; wrongly
archived restores to capability home or proves successor. Inputs:
base/head census. Outputs: named delta in PR. Owner: every lane,
programme owners per capability. Failure: census rises, delta
unnamed, or archive on label/filename/claim.

## 8. Security / monetization / audit

Identity context through the port; server-side enforcement generated
from the definition's permission/audience — persona is a
role-driven profile, nothing stored, selector preview-only, view
filter never the gate. Audit matrix generated; security proof plugs
into the pipeline as a verdict, not a second generator. Archived
security modules need per-file evidence and approval before any
auto-merge fires; sensitive closure approver ≠ proposer.
Monetization: payment credits or subscribes that specific user, the
operation consumes; no bypass for anyone including the owner;
insufficient credit is an exact coded error. Inputs:
permission/audience/payment declaration. Outputs: enforcement,
denial + audit record, credit debit. Owner: CISO/CLO verdict,
capability owner. Failure: in-process duplicate, hand door, bypass,
unaudited denial.

Definition-validator completeness (extending
`scripts/ci/validate-definitions.mjs` in place, never a second
validator): the exact gaps being completed are sections denominator,
generated-vs-custom per section, Ctrl+K entries, persona/audience,
and monetization. Planted invalid-definition tests fail closed by
exact coded error for each gap; zero discovered definitions already
fails (`DEF_NO_DEFINITIONS_FOUND`) and stays failing. Validator
completeness for sections/denominator is required before generation,
not only identity/operations.

## 9. Observability / deployment Docker

Deployment is the one Docker mechanism only; a held deployment is
named, never implied live. Container build + live-proof leg runs in
CI; workflow-file changes go through the owner's GUI route until the
app permission exists — staged exactly, never hand-waved. One error
envelope: exact coded error with server detail at every surface,
never generic. Run/record path traceable hop by hop — caller →
gateway → service → record → audit → meter — with no prohibited
substrate in the path, named by census. Merged ≠ working: working
requires Docker + browser proof at the agreed address, nonzero
result or exact coded error. Inputs: merged main. Outputs: Docker
image, evidence JSON, run record. Owner: COO Docker, capability
owner. Failure: silent zero, generic error, live claim without
proof.

## 10. Ownership

Single owner per capability, single implementation, many collaborators;
builder ≠ owner, and building a slice never moves ownership.

| Concern                                                      | Owner                           | Collaborators                                            |
| ------------------------------------------------------------ | ------------------------------- | -------------------------------------------------------- |
| Generation platform (definition shape, gateway)              | CTO                             | CDO builds pipeline inputs/data derivation; CPO consumes |
| CI generation + drift wiring                                 | CDO (builder)                   | CTO owner; SupraOps executes                             |
| Standard + gates (manual-surface, generated tests, doc-sync) | CFO                             | all lanes conform                                        |
| Experience definition + consumption (StockHub)               | CPO                             | CTO generation; CISO security review                     |
| Independent verification verdict (journeys)                  | CLO/CISO per reconciliation     | CPO builds journeys; COO container execution             |
| CI/CD modularization + container proof leg                   | COO (builder)                   | CTO design owner                                         |
| Archive/SupraOne convergence                                 | programme owners per capability | every lane, ratchet every PR                             |

StockHub consumption acceptance (CPO-owned): 114/114 section
denominator, generated-vs-custom named per section, custom only
digest/charts/KPI/diagnostics/monetization presentation, residency in
`src/supra/supraexp/**`, hand client seam retired only at zero
callers with evidence, proof at both addresses (`?tab=stock-hub`
untouched, `?tab=stock-screener-v2` additive) with menus/Ctrl+K and
Run scanned >0 or exact coded error. Acceptance: generated output +
CI drift-fail + census delta, serial merge, live proof owed named;
merged ≠ live, deploy held.

## 11. Metrics — every metric, derived, target zero or 100%

Every metric below is derived mechanically from the tree, registry,
CI records, or run records at measurement time. No hand-maintained
list, literal expected count, or hand baseline is a metric source; a
number that cannot be re-derived is not reported. Each PR reports
base → head for the metrics it touches; the census only falls toward
zero (legacy) or rises toward 100% (generated/proven). A metric
moving the wrong way, or a delta left unnamed, fails the PR named.

| Metric                               | Definition                                                                   | Derived source                              | Target                      | Owner                           | CI gate                                 |
| ------------------------------------ | ---------------------------------------------------------------------------- | ------------------------------------------- | --------------------------- | ------------------------------- | --------------------------------------- |
| Manual test files                    | Flat hand-written test files outside the generated taxonomy                  | Test-tree census by path/name taxonomy      | 0                           | CFO gate, all lanes retire      | Check (r) ratchet                       |
| Generated test %                     | Generated-taxonomy test files ÷ all test files                               | Same census, both counts derived            | 100%                        | CTO pipeline                    | Check (r) + SupraOps QA generated-tests |
| Mapped test %                        | Tests mapped to a capability ÷ all tests                                     | Taxonomy path capability segment            | 100%                        | CFO                             | Check (r)                               |
| Hand seams                           | Hand client/form/nav/registry/catalogue files beside a definition            | Manual-surface census (check (u) paths)     | 0                           | Capability owner                | Check (u) reject-new + shrink           |
| Hand doors                           | Door files / door-definition occurrences                                     | Tree census of door homes                   | 0 (one gateway)             | CTO                             | Check (u)/(v)                           |
| Direct tool registrations            | `registerTool` occurrences outside generated gateway                         | AST census                                  | 0                           | CTO                             | Check (v)                               |
| Hand clients                         | Hand-written API client files + direct fetch call sites                      | Tree/AST census                             | 0                           | Consuming lane (CPO)            | Check (u), zero-caller census           |
| Generated-client consumers           | Callers importing the generated typed client                                 | Import-graph census                         | 100% of callers             | CPO consumption                 | Consumption census in PR                |
| Residency — non-resident files       | Capability files outside `src/supra/<capability>/**` (e.g. client tree)      | Tree census per capability home             | 0                           | Capability owner (CPO SupraExp) | Check (w) residency                     |
| Residency %                          | Resident capability files ÷ all capability files                             | Same census                                 | 100%                        | Capability owner                | Check (w)                               |
| Archive entries                      | Files under `archive/`                                                       | Tree census                                 | Falls only on restore/proof | Programme owners                | SupraOne duty proof                     |
| Archive without canonical marker     | Archive entries lacking machine-checkable superseded-by                      | Marker census over archive tree             | 0                           | Per-capability owners           | SupraOne gate (#8290)                   |
| Successor-less archive entries       | Entries with no named existing successor                                     | Marker + successor-existence check          | 0                           | Per-capability owners           | SupraOne gate                           |
| Duplicate archive copies             | Identical-blob groups in archive; archive = live copies                      | Blob-hash census                            | 0                           | Programme owners                | SupraOne duty proof                     |
| Deprecated-but-live files            | Live source files carrying deprecated marker                                 | Marker census over live tree                | 0                           | Capability owner                | Deprecation ratchet                     |
| Unmigrated operations                | API + MCP operations not generated from a definition                         | Legacy operations census artifact           | 0                           | CTO generation                  | Generation census ratchet               |
| Authored definitions                 | Capabilities with a consumable authored definition ÷ all capabilities        | Definition census in capability homes       | 100%                        | CTO, capability owners author   | Check (u)                               |
| Generation drift                     | Generated output differing from regeneration                                 | `gen:check` diff in CI                      | 0 drift, every PR           | CDO pipeline builder, CTO owner | `gen:check` required check              |
| Generation CI coverage               | PRs running generation + drift ÷ all PRs                                     | Workflow records                            | 100%                        | COO CI/CD                       | Workflow presence gate                  |
| Journey coverage                     | Surfaces/operations with a generated journey ÷ denominator                   | Journey discovery vs definition denominator | 100%                        | CPO builds, CLO/CISO verdict    | Live-proof discovery fail-closed        |
| Journey pass rate                    | Passing journeys ÷ selected journeys, evidence JSON                          | Live-proof evidence records                 | 100% selected               | CLO/CISO verdict                | `ci.ivv` verdict fail-closed            |
| Silent-zero / generic-error journeys | Journeys passing on zero results or generic error text                       | Journey assertions                          | 0                           | Capability owner                | Journey spec assertions                 |
| Enrollment wait                      | Time from green required checks to queue enrollment                          | Enrollment verdict records                  | Bounded, named              | COO enrollment                  | Enrollment mechanism                    |
| Enrollment terminal-fail on pending  | Enrollments failed while checks missing/pending                              | Enrollment verdict records                  | 0 — pending means wait      | COO                             | Enrollment verdict audit                |
| Enrollment fail on red               | Enrollments correctly refused on red required check, named                   | Enrollment verdict records                  | 100% named                  | COO/CFO                         | Enrollment verdict                      |
| Census shrink per PR                 | Base → head delta for every touched legacy census, named in PR               | Derived census both refs                    | Strictly down, named        | Every lane                      | Check (r) + ratchets                    |
| PR metadata generated %              | PR body/title/labels/Generation line produced by mechanism ÷ all PRs         | Producer-gate records                       | 100%                        | CFO gates                       | Producer gate                           |
| Scanned > 0 proof                    | Run journeys asserting nonzero scanned/matched with record                   | Journey evidence + run record               | 100% run journeys           | Capability owner                | Journey assertion                       |
| Coded-error rate                     | Errors surfaced with exact code + server detail ÷ all errors                 | Error-envelope telemetry/journey evidence   | 100% coded, 0 generic       | Capability owner                | Error-envelope gate                     |
| Persona denial proof                 | Disallowed direct calls denied + audited ÷ tested                            | i3 journey evidence, audit record           | 100%                        | CISO/CLO, CPO builds            | Journey i3                              |
| Monetization bypass                  | Operations run without credit/subscription consumption                       | Meter/audit records                         | 0, no bypass anyone         | Capability owner, CFO           | Journey + meter census                  |
| Docker proof coverage                | Surfaces proven in Docker + browser ÷ denominator                            | Live-proof evidence                         | 100%                        | COO Docker, CPO journeys        | Container CI leg                        |
| Doc-sync completeness                | PRs updating capability + way + plan + solution + relevant docs ÷ mapped PRs | Doc-sync map vs diff                        | 100%                        | CFO/CIO docs                    | Check (o)                               |
| SupraOne identification              | Issues/PRs carrying identification block ÷ all opened                        | Issue/PR census                             | 100%                        | Every lane                      | Policy Gate template check              |

Reading the table: legacy metrics (manual, hand, non-resident,
unmarked, unmigrated) converge to **zero**; production metrics
(generated %, mapped %, journey pass, coded-error, identification)
converge to **100%**. The 2026-12-26 baseline in the chain section
above is one derived snapshot, never a hand pin — re-derive before
citing.

## 12. Relationships — what derives from what, who relates to whom

### Definition → generated artifacts mapping

One authored definition is the single source; every artifact below is
generated from it and hand-editing any of them is drift (red).

| Definition element                                 | Generated artifacts                                                                                  | Consumed by                             |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | --------------------------------------- |
| Identity (slug/name/hub/owner/SupraOne ID)         | Registry catalogue entry, docs stub/index, PR metadata identity lines                                | Catalogue, docs, gates                  |
| Operation (id, method+path, schemas)               | API route + API description, agent tool (same operation string), typed client method, contract tests | Gateway, agents via protocol, UI client |
| Field-level schemas (derived pick/omit/extend)     | Validation, form controls, table columns, picker bindings                                            | Gateway middleware, generated form      |
| Permission/audience/payment                        | Enforcement middleware, audit matrix, credit-consumption wiring, persona journey                     | Gateway, meter, IVV                     |
| Surface (route, nav, sub-menus, palette, sections) | Navigation, command-palette index, deep-link catalogue, generated sections                           | Experience shell, Ctrl+K                |
| Data (tables/adapters/ports, picker bindings)      | Data shapes, canonical picker lists, seed index                                                      | Service, form pickers                   |
| Test invariants + journey assertions               | Contract/property tests, journey specs, evidence schema                                              | SupraOps QA, live-proof                 |
| Coded errors + telemetry                           | Error envelope, run-record trace, coded-error metric                                                 | Every surface, observability            |
| Relevant documents declaration                     | Doc-sync lines, generated PR body sections                                                           | Policy Gate check (o)                   |

### Owner / builder / collaborator per capability

Single owner per capability, single implementation, many
collaborators. Builder ≠ owner; building a slice never moves
ownership; another lane may optimize tomorrow without ownership
moving.

| Capability/concern                                      | Owner (accountable)             | Builder(s)                          | Collaborators                                      |
| ------------------------------------------------------- | ------------------------------- | ----------------------------------- | -------------------------------------------------- |
| Generation platform, definition shape, gateway          | CTO                             | CDO pipeline inputs/data derivation | CPO consumption, CISO security proof, CFO standard |
| CI generation + drift wiring                            | CTO                             | CDO                                 | COO CI execution, SupraOps QA                      |
| Standard + gates                                        | CFO                             | CFO                                 | All lanes conform; CIO docs                        |
| Experience (SupraExp) + StockHub definition/consumption | CPO                             | CPO                                 | CTO generation, CISO review                        |
| Independent verification (journeys/verdict)             | CLO/CISO per reconciliation     | CPO journey builder                 | COO Docker execution                               |
| CI/CD modularization + Docker proof leg                 | CTO design                      | COO builder                         | CPO journeys plug in                               |
| Security identity/audit                                 | CISO                            | CISO                                | CPO sign-in experience resident                    |
| Archive/SupraOne convergence                            | Programme owners per capability | Every lane ratchet                  | Lead/co-lead duty proof                            |

### Hub relationships

Hubs own and compose capabilities; hubs are never in the call path.
Caller → generated gateway definitions → capability service → record
→ audit → meter, with no hub hop and no direct service call. The
experience hub consumes other hubs' capabilities only through
generated definitions (registry pickers, typed client, agent tools
over protocol). A capability's definition names its hub; the hub
catalogue entry is generated from that declaration, never a second
hand list. Cross-hub duplication is a SupraOne defect: consolidate to
the survivor on evidence, deprecate the duplicate, archive on proof.

### Dependency graph

```mermaid
flowchart TD
  DEF["Authored definition<br/>(capability home)"] --> PIPE["Generation pipeline CI<br/>CTO owner, CDO builder"]
  PIPE --> REG["Registry catalogue"]
  PIPE --> GW["One gateway<br/>API + agent tools"]
  PIPE --> CLI["Generated typed client"]
  PIPE --> UI["Generated form/nav/palette/sections"]
  PIPE --> TST["Generated tests + journeys"]
  PIPE --> DOC["Docs stubs/indexes + PR metadata"]
  PIPE --> AUD["Security/audit matrix"]
  CLI --> CONS["Consumption<br/>codemod, zero-caller, archive hand seam"]
  UI --> CONS
  GW --> SVC["Capability service<br/>ports/adapters, record, meter"]
  CONS --> SVC
  TST --> PROOF["Live-proof verdict<br/>Docker + browser, fail-closed"]
  SVC --> PROOF
  AUD --> PROOF
  DOC --> GATE["Producer gates / Policy Gate"]
  PROOF --> GATE
  GATE --> MERGE["Enrollment + serial queue<br/>wait on pending, enroll on green"]
  MERGE --> DEPLOY["Docker deployment + observability"]
  DEPLOY --> RATCHET["Legacy census ratchet<br/>named shrink every PR"]
  RATCHET --> DEF
```

Dependency rule: nothing downstream hand-authors what an upstream
node generates. A missing edge (definition not consumable, generated
client unconsumed, journey not driven, metadata hand-written) is the
named mechanism defect to fix in the owning issue — never a reason
to hand-carry the boundary permanently.

## 13. Ownership RACI — all lanes

R = responsible (does), A = accountable (single owner), C =
consulted, I = informed. Exactly one A per row.

| Activity                                      | CEO | CTO        | CDO     | CPO              | CISO                   | CLO                    | COO     | CFO       | CIO        | CBO            | CAIO        |
| --------------------------------------------- | --- | ---------- | ------- | ---------------- | ---------------------- | ---------------------- | ------- | --------- | ---------- | -------------- | ----------- |
| Definition shape + gateway                    | I   | A/R        | C       | C                | C                      | I                      | I       | C         | I          | C              | C           |
| Generation pipeline build                     | I   | A          | R       | C                | C                      | I                      | C       | C         | I          | I              | C           |
| Capability definition authoring               | I   | C          | C       | A/R (experience) | C                      | I                      | I       | C         | I          | A/R (business) | A/R (agent) |
| Consumption + hand-seam archive               | I   | C          | C       | A/R              | C                      | I                      | I       | C         | I          | R (own)        | R (own)     |
| Proof journeys build                          | I   | C          | I       | R                | C                      | A                      | C       | I         | I          | C              | C           |
| Verification verdict                          | I   | I          | I       | C                | A/C per reconciliation | A/C per reconciliation | C       | I         | I          | I              | I           |
| Producer gates + standard                     | I   | C          | C       | C                | C                      | I                      | C       | A/R       | C          | I              | C           |
| Enrollment + merge automation                 | I   | C          | I       | I                | I                      | I                      | A/R     | C         | I          | I              | I           |
| Docker deployment + container CI              | I   | A (design) | I       | C                | I                      | I                      | R       | I         | I          | I              | I           |
| Legacy ratchet every PR                       | I   | R          | R       | R                | R                      | R                      | R       | A (gate)  | R          | R              | R           |
| Archive disposition per capability            | I   | A (own)    | A (own) | A (own)          | A (own)                | A (own)                | A (own) | A (own)   | A (own)    | A (own)        | A (own)     |
| Security/monetization/audit proof             | I   | C          | I       | R (experience)   | A                      | C                      | I       | C (meter) | I          | C              | C           |
| Documentation + doc-sync                      | I   | C          | C       | R (own)          | R (own)                | R (own)                | R (own) | A (gate)  | A/R (docs) | R (own)        | R (own)     |
| Owner decisions (scope, identity, deployment) | A   | C          | C       | C                | C                      | C                      | C       | C         | C          | C              | C           |

## 14. Visual description — reading the diagrams node by node

The lifecycle diagram (§ Lifecycle diagram) is a left-to-right loop,
not a waterfall. Read it as one PR's journey around the loop:

- **Node 1, Blueprint/definition** (leftmost): the only hand-authored
  box. Everything to its right is machine output or machine proof.
  If a second hand-written copy exists beside this box, the diagram
  is already broken.
- **Node 2, Generation pipeline CI**: the factory. One arrow in
  (the definition), many artifacts out (registry, gateway, client,
  form/nav/palette, tests, docs, audit matrix). The drift check is
  the factory's quality gate: regenerate and compare, any difference
  is red.
- **Node 3, Consumption**: where generated output meets existing
  callers. The codemod rewires callers onto the generated client/UI
  and the hand seam archives in the same PR — visually, the old
  hand-drawn path is erased, not left parallel.
- **Node 4, Proof journeys**: the generated journey drives the real
  deployed container at the agreed address. Green here means nonzero
  result or exact coded error with record/audit; silent zero or a
  generic error is a red node, never a pass.
- **Node 5, Producer gates**: PR metadata is emitted from the
  definition/issue and Policy Gate verifies it. The arrow direction
  matters: mechanism produces, gate checks — not human prose first,
  detective gate after.
- **Node 6, Merge automation**: enrollment waits while required
  checks are pending (a holding loop, not a failure exit), enrolls
  serially on green, merges, and proof-closes the superseded
  predecessor automatically.
- **Node 9, Observability/deployment** (numbered by stage, drawn
  after merge): Docker image, run-record trace, exact coded errors.
  Merged ≠ working until this node proves it in container + browser.
- **Node 7, Legacy ratchet**: the loop-back arrow. Every pass around
  the loop names a census shrink — manual tests, hand seams, doors,
  non-resident files, unmarked archive — so the next definition
  starts from a smaller legacy denominator. The loop only converges
  if this arrow carries a strictly negative delta every PR.
- **Node 8, Security/monetization/audit** (dashed arrows into
  generation, consumption, proof, merge): not a stage you visit
  once; it is generated into every stage — permission enforcement in
  the gateway, credit consumption in the operation, denial+audit in
  the journey, approver≠proposer at merge.

The relationship diagram (§12) is the same system drawn as
dependencies instead of time: definition at top, pipeline below it,
generated artifacts fanning out, consumption and service converging
into proof, proof and docs converging into gates, then merge →
deploy → ratchet → back to definition. A missing arrow in that
drawing is exactly a hand-carried boundary in the real system; the
fix is to build the arrow (mechanism), not to staff it permanently
with agent prose.

## 15. Worked example: StockHub, 114/114

Surface identity preserved exactly: `?tab=stock-hub` (Equity Hub /
Stocks, original untouched) and `?tab=stock-screener-v2` (additive,
separate) are never merged or renamed. Denominator: 6 views plus the
run-screen alias, 7 research sub-tabs, 15 command-palette entries,
114 section-occurrences (82 generated-kind / 32 custom-kind) — the
definition covers 114/114, derived from the composition registry, no
copy. The authored definition lives resident in the experience home
(`stockhubDefinition.ts`, #8823): identity, screener-run operation with
field-level schemas (universe/provider/mode/delivery pickers canonical
only), audience/persona, routes, palette derived from tabs,
monetization no-bypass, journey assertion "scanned > 0 or exact coded
error; silent zero fails". Consumption replaces the hand client/run
schema with the generated client, zero-caller proof, archive same PR.
Proof is the generated StockHub journey in the one harness. Archive
copies of the pre-rename surface get canonical superseded-by records
or restore-or-equivalent disposition. Sequence: definition consumable
→ CI generation wired → consumption → journeys → metadata generated;
each PR shrinks the manual census and names the delta.

## 16. Instantiation checklist

1. Census the denominator first (surfaces, sections, operations,
   tests, archive, residency) — itemized, derived, reconciled.
2. Author the one definition; name the deprecated seam if the pipeline
   cannot consume it yet, with its shrink census.
3. Validator completeness for sections/denominator (generated-vs-custom,
   Ctrl+K, persona/audience, monetization; planted invalid definitions
   fail closed) proven before generation; then wire generation + drift
   into CI and emit every layer from §2.
4. Codemod consumption; zero-caller proof; archive hand seams same PR.
5. Census before/after delta named as part of `gen:check` acceptance;
   generate journeys; container + browser proof nonzero or exact coded
   error; verdict fail-closed.
6. PR metadata generated; enrollment waits on pending, enrolls on
   green, serial queue only; proof-close superseded automatically.
7. Name the census shrink in the PR; update this blueprint's worked
   examples only by reference — capability documents keep their homes.

Conformance check: one definition, zero copies, generated output
consumed, journeys green in the container, census strictly down. Any
hand-carried boundary is named as the next mechanism to fix, with its
owning issue — describing the gap is not the fix.

## 17. Mechanical implementation — checklist item → exact CI/CD component

A checklist item is real only when a named component runs it on a
named trigger and fails closed. Status vocabulary, used exactly:
**exists-wired** = component in repo and invoked by a workflow on
the stated trigger; **exists-unwired** = component in repo, no
workflow invokes it (a human/agent remembering is not wiring);
**missing** = no component yet, the row defines what must be built,
in the owning issue, never as a parallel/private mechanism.
Evidence below verified in this tree (main `d62856dc` lineage):
literal `gen:check` and `proof:live` appear in **zero**
`.github/workflows/*.yml` files. `gen:check` runs only indirectly
because `package.json` `build` = `gen:check && vite build` and
`ci.yml` fast-gates runs `npm run build` — indirect, unnamed in the
workflow, and skipped whenever that job's fast path skips; that is
exists-unwired as a named drift gate. `proof:live`
(`scripts/ci/live-proof.mjs`, suites `api,mcp,ux` only) is invoked
by no workflow at all: exists-unwired, journeys missing.

### Pipeline regeneration components, defined exactly

`npm run gen:all` is exactly six generators, in this order, each
with a `--check` twin composed by `npm run gen:check`; no other
generator may be added outside this list without amending this
section and the pipeline owner (CTO) accepting it:

| #   | Generator                                                | Input (authored source)                    | Generated output                                                            | `--check` fail condition                    |
| --- | -------------------------------------------------------- | ------------------------------------------ | --------------------------------------------------------------------------- | ------------------------------------------- |
| 1   | `scripts/generate/operations/generate-operations.mjs`    | Operation declarations in capability homes | Registry catalogue, API description, gateway/agent-tool registration inputs | Regenerated bytes ≠ committed bytes         |
| 2   | `scripts/generate/generate-rest-catalog.mjs`             | Operation declarations                     | REST catalogue artifact                                                     | Drift, or operation without catalogue entry |
| 3   | `scripts/generate/generate-deep-link-catalog.mjs`        | Surface/route declarations                 | Deep-link catalogue                                                         | Drift, or route without deep link           |
| 4   | `scripts/generate/generate-seed-index.mjs`               | Seed declarations                          | Seed index                                                                  | Drift, or unindexed seed                    |
| 5   | `scripts/generate/generate-ctrlk-index.mjs`              | Surface/nav declarations                   | Command-palette index, every subtype                                        | Drift, or subtype without palette entry     |
| 6   | `scripts/generate/generate-operation-contract-tests.mjs` | Operation schemas + invariants             | Generated contract tests in taxonomy                                        | Drift, or operation without contract family |

Regeneration rule: author edits definition only → run `gen:all` →
commit definition + generated output in the same PR → CI runs
`gen:check` as its own named required step (not only inside
`build`) → any drift, hand-edited generated file, or missing
artifact fails named with the generator and path. Fix is always
regenerate from the definition, never hand-patch the output.

### Checklist → component map

| Checklist item (§16)                           | Exact component (workflow/job/script/config)                                                                                                                                                                                                                           | Trigger                                                             | Input                                                             | Output                                                                      | Fail condition                                                                                                   | Owner                                     | Status                                                                                                                            |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | ----------------------------------------------------------------- | --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| 1 Census denominator                           | Derived census scripts + SupraOne duty proof; config `config/pin-registry.json`, `config/residency.json`                                                                                                                                                               | Duty daily; PR base/head in Policy Gate                             | Tree/registry at base and head refs                               | Itemized counts, base→head delta                                            | Hand pin/list, count not re-derivable, delta unnamed                                                             | Programme owners; CFO gate                | Exists-wired (gate ratchets); in-repo SupraOne census gate missing (#8290)                                                        |
| 2 Author one definition — definition validator | Definition schema validator in generation pipeline (validate stage before generate); interim Policy Gate check (u) `scripts/ci/policy_gate.py`                                                                                                                         | `pull_request`, `merge_group`                                       | Authored definition in capability home; diff paths                | Validated definition or named violations                                    | Manual catalogue/registry/door/nav/client/form added; definition missing identity/operation/surface/proof fields | CTO shape; capability owner authors       | Check (u) exists-wired; consumable definition validator missing (#8578)                                                           |
| 3a Generation                                  | `npm run gen:all` — six generators table above                                                                                                                                                                                                                         | Author locally; CI regeneration step every PR                       | Definition                                                        | Registry/API+MCP/client/form/nav/palette/tests/docs/audit artifacts         | Generator error; artifact missing for a declared element                                                         | CTO owner, CDO builder                    | Exists-unwired as named CI step                                                                                                   |
| 3b Drift check                                 | `npm run gen:check` (six `--check` twins) as named required step in `ci.yml` fast-gates                                                                                                                                                                                | `pull_request`, `merge_group`                                       | Committed generated output vs regeneration                        | Pass, or drift diff named by generator/path                                 | Any byte drift; hand-edited generated output                                                                     | CDO builder, CTO owner                    | Exists-unwired directly (zero workflow refs; indirect via `npm run build` only)                                                   |
| 3c SupraOps QA                                 | `.github/workflows/supraops-qa.yml` job `SupraOps QA` → `npm run qa:supraops` (`scripts/supraops/run-all.mjs`)                                                                                                                                                         | `pull_request`, `push`, `merge_group`, `workflow_dispatch`          | Diff base ref, tree                                               | QA verdict per step                                                         | Any step red; fix code, never gate                                                                               | SupraOps/CTO; CFO standard                | Exists-wired                                                                                                                      |
| 3d Generated tests                             | `scripts/supraops/generated-tests.mjs` inside `qa:supraops`; generator #6 above                                                                                                                                                                                        | Same as SupraOps QA; generation in `gen:all`                        | Operation schemas, taxonomy tree                                  | Generated contract families; manual census delta                            | New generated family without named retired manual deleted same PR; manual census rises                           | CFO gate (r); CTO pipeline                | Exists-wired                                                                                                                      |
| 3e Format/knip/architecture                    | `scripts/supraops/format-check.mjs` (`config/prettierrc.json`), `knip-report.mjs` (`config/knip.json`), `architecture-check.mjs`; `qa:format`/`qa:knip`/`qa:architecture`                                                                                              | Inside `qa:supraops` triggers above                                 | Changed files, import graph                                       | Format/dead-code/architecture verdicts                                      | Unformatted changed file; dead export; architecture rule breach (incl. sole-importer seams)                      | SupraOps; CPO seam                        | Exists-wired                                                                                                                      |
| 4 Consumption codemod + zero-caller            | Codemod/AST rewrite (`scripts/qa/codemod-check.mjs` check leg); derived import-graph zero-caller census; Policy Gate check (w) residency, (v) registerTool                                                                                                             | `pull_request`, `merge_group`                                       | Generated client/UI, existing callers, hand seam                  | Callers rewired; seam archived path-mirrored with evidence                  | Hand seam retains a caller; non-resident touched file; direct tool registration added                            | Consuming lane (CPO StockHub); CTO client | Checks (v)/(w) exists-wired; consumption codemod + zero-caller producer missing (#8157)                                           |
| 5a Proof journeys — harness                    | `scripts/ci/live-proof.mjs` (`npm run proof:live`) + `journeys` suite, discovered `e2e/journeys/<id>.spec.ts`, selection `config/quality-gates.json` `ci.ivv`                                                                                                          | Docker CI leg on `pull_request`/`merge_group`; nightly all          | Definition operations/surfaces; deployed container; role session  | Evidence JSON per journey, verdict                                          | Missing/duplicate/unclassified journey; silent zero; generic error; missing verdict — all fail closed named      | CPO builds; CLO/CISO verdict; COO Docker  | Harness exists-unwired (zero workflow refs, suites api/mcp/ux only); journeys suite + `ci.ivv` + Docker leg missing (#8800/#8549) |
| 5b Playwright rendered proof                   | `.github/workflows/ci.yml` job `playwright-gate`; `config/playwright.config.ts`, `config/quality-gates.json` `ci.playwright`, `scripts/ci/select-playwright-routes.mjs`                                                                                                | `pull_request`, `merge_group` when routes selected                  | Changed routes, nav/route universe                                | Rendered-page tracking, screenshots/geometry                                | Selected route fails to render; advisory status must not be read as journey proof                                | COO CI; CPO surfaces                      | Exists-wired, advisory — not a substitute for 5a                                                                                  |
| 6a Producer gates / PR metadata                | Metadata producer from definition+issue (body/title/labels/Generation/Relevant-documents/SupraOne ID); verifier `.github/workflows/policy-gate.yml` job `Policy Gate` → trusted-base `scripts/ci/policy_gate.py` checks (o)/(q)/(r)/(s)/(u)/(v)/(w)                    | `pull_request`, `merge_group`                                       | Definition + issue; PR body/title/labels/diff                     | Generated metadata; gate verdict named by check letter                      | Metadata drift; unnamed retirement; manual surface; doc-sync miss                                                | CFO gates                                 | Policy Gate exists-wired; metadata producer missing                                                                               |
| 6b Doc-sync                                    | Policy Gate check (o) vs `config/doc-sync-map.json`                                                                                                                                                                                                                    | `pull_request`, `merge_group`                                       | Diff paths; `Relevant documents:` line                            | Pass or named missing document                                              | Mapped code without mapped/minimum doc in diff; named doc outside diff                                           | CFO/CIO docs                              | Exists-wired                                                                                                                      |
| 6c Enrollment wait-not-fail                    | `.github/workflows/auto-merge-trusted.yml` job `auto-merge: enroll` → `scripts/ci/enrollment.mjs` + `scripts/ci/enrollment-verdict.mjs`, generated `config/auto-merge.json` (generator `scripts/ci/generate-auto-merge-workflow.mjs`, never hand-edit workflow/config) | `workflow_run` gate completion, `pull_request`, `workflow_dispatch` | Required-check states on exact head; auto-merge label             | Verdict: wait (pending) / enroll serial queue (green) / refuse named (red)  | Terminal fail on missing/pending = mechanism defect; enroll on red; parallel enqueue                             | COO enrollment; CFO gate                  | Exists-wired; wait-not-fail verdict correction required where pending still terminal-fails                                        |
| 6d Closure proof                               | `.github/workflows/pr-closed.yml` (`pull_request_target` closed, base-branch code) → `scripts/ci/verify_pr_closure.py` + `scripts/ci/superseded_classify.py` clauses, `scripts/ci/superseded_proof_bundle.sh`                                                          | PR closed/merged; `workflow_dispatch`                               | Supersedes declaration, successor merge tree, old delta           | Absorption verdict; predecessor proof-closed, verified stayed closed        | Unabsorbed delta; sensitive approver = proposer; label alone as proof                                            | CTO mechanism; CBO/CPO collaborators      | Exists-wired                                                                                                                      |
| 7 Legacy census ratchet                        | Policy Gate check (r) manual census + (s) zero-DO + (u)/(v)/(w) ratchets; derived census base vs head                                                                                                                                                                  | `pull_request`, `merge_group`                                       | Census at base ref and head ref                                   | Named shrink delta in PR; census strictly down                              | Census rises; delta unnamed; archive without canonical marker/successor/evidence                                 | Every lane; CFO gate                      | Exists-wired for tests/DO/surface; archive-marker ratchet missing (#8290)                                                         |
| 8 Security/monetization/audit                  | Generated audit matrix from definition; CodeQL `.github/workflows/codeql.yml` job `Analyze (javascript-typescript)`; Gitleaks `.github/workflows/gitleaks.yml` job `Gitleaks secret scan`; persona/monetization assertions in journey 5a                               | `pull_request`, `merge_group`, schedule/dispatch backstop           | Permission/audience/payment declaration; diff; secrets scan range | Enforcement + audit record; CodeQL/Gitleaks verdicts; denial+debit evidence | Bypass anyone; unaudited denial; secret in diff; CodeQL alert on changed code                                    | CISO/CLO; capability owner                | CodeQL/Gitleaks exists-wired; generated audit matrix missing with definition validator                                            |
| 9 Observability/deployment Docker              | Docker build + container CI leg running live-proof 5a; `.github/workflows/deploy.yml` (workflow_run on schedule success / dispatch) is deployment, not proof; error-envelope + run-record trace from definition                                                        | Merge to main; nightly; dispatch                                    | Merged main exact SHA; container image                            | Docker image, evidence JSON, run record, exact coded errors                 | Live/working claim without Docker+browser proof; silent zero; generic error                                      | COO Docker; CTO design                    | Deploy exists-wired; Docker live-proof CI leg missing (#8549), workflow YAML via owner GUI route                                  |

### Wiring order — how unwired/missing becomes real

1. Named `gen:check` required step in `ci.yml` (workflow YAML via
   owner GUI route; stage exact delta in the PR) — drift becomes a
   named gate, not a side effect of `build`. Owner CDO/CTO, #8116.
2. Definition validator consumable (#8578 slice) so generator inputs
   are authored definitions, not hand registries; check (u) stays as
   reject-new backstop.
3. Consumption codemod + zero-caller census producer (#8157/#8720);
   generated client consumers metric moves off zero.
4. `journeys` suite + `ci.ivv` + Docker CI leg (#8800/#8549);
   `proof:live` invoked by workflow, verdict required, fail-closed.
5. PR-metadata producer (CFO) so Policy Gate verifies generated
   prose; enrollment verdict wait-not-fail audited to zero
   terminal-fail-on-pending.
6. Archive-marker/SupraOne census gate in repo (#8290) so ratchet
   row 7 covers archive, not only tests/doors/residency.

Each step is one issue, one PR, serial queue, census shrink named;
a step is done only when its row above flips to exists-wired with
workflow evidence — describing the wiring is not the wiring.

#CPO-dhmp — Issue #8823

## AI-DLC generative SDLC — producer (integrated, one document)

- `scripts/ci/pr-metadata.mjs`: produces PR title/body/labels from issue+diff, SupraOne ID, Generation pairing, doc-sync lines. Used before opening PR.
- Canonical `npm run preflight` (`scripts/ci/preflight.mjs`) orchestrates locally; pr-preflight/gen-check/full-verification parallel producers retired per COO convergence.
- Definition validator folds into existing check (u); archive census folds into checks (r)/(i); journeys generated from definition, no journeys-dry wiring.
  Relationships: SupraOps build phase → this blueprint → producer scripts → CI gates. One document, no parallel producer docs.

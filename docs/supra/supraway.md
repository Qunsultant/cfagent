# SupraWay — the ways of working in SupraHub

Client boundary (#8912): pure seed definitions via narrow client entries only (`@supra/res/client`); server barrels never enter the client graph. Allow AND block lists are externalized config (`config/full-verification.json` `clientImports`, block wins, `@supra/*` default-deny); add/remove an entry there — no code change — enforced always by the required `client-graph` full-verification step.

**Status:** Capability document, 2026-12-01. Issue: #7013.
**Addition 2026-12-03:** 18 stockscr-unification ways for issue #7131 (§2,
"Stockscr unification ways"), retiring the three stockscr implementations
into the one job `job:screener` on `JobPipelineWorkflow` (R2). The catalogue numbering in [`suprahub.md`](suprahub.md) §11 is SW-1…supraexp-SW-2. The suprares-SW-3+ numbering follow-up — open since #7131 — is resolved by #7266 (2026-12-06): the #7131 ways are suprares-SW-3…suprares-SW-20, the #7146 ways suprares-SW-21…suprarec-SW-2, the API ways supravia-SW-2…supravia-SW-4, the singular responsibility way suprahub-SW-1, the five ways suprahub-SW-2…supraflo-SW-6, and the conforming-surface way supraexp-SW-1. Numbering is the catalogue slot.
**Addition 2026-12-04:** the singular responsibility and implementation way
for issue #7165 (§2, "Singular responsibility and implementation way") —
one responsibility, one implementation; holistic, platform-wide, full-stack
change; no extraneous guards — first applied by the SupraPub build, which
removes the duplicate scheduled-screen delivery and the extraneous dedup
guard. Numbered suprahub-SW-1 by #7266 (2026-12-06).
**Addition 2026-12-06:** consolidation (issue #7266): this doc becomes the one home for the ways of working. The definition doc (`~/workspace/docs/agentic-ways-of-working.md`) and the program doc (`~/workspace/docs/cfagent-one-way-program.md`) are retired; their content now lives here (§§6–14). One-Way Building is suprahub-SW-5 (its mechanism, the register, is defined in §11; build state is stated in §11.4). The catalogue numbering in [`suprahub.md`](suprahub.md) §11 is SW-1…supraexp-SW-2.
**Addition 2026-12-11:** catalogue settled (owner direction): every way in
this catalogue is **approved**, every name is final, and every entry states
its pattern and its enforcement mechanism in uniform shape. Where a
mechanism is defined but not yet built, the entry states the defined
mechanism and its build reference as a fact line — approved pattern plus
defined enforcement is the settled state; implementation state is never
ambiguity. The AOP-by-default way is added as suprahub-SW-6 (SW-59/SW-60 claimed in
flight by #7574/#7581). The five One-Way family ways (Verifying, Releasing,
Fixing, Deciding, Measuring) were defined in §11.4 with pattern and
enforcement.
**Addition 2026-12-12:** for issue #5828, the five One-Way family ways are
numbered suprahub-SW-10…suprahub-SW-14 and defined in §2 in uniform shape;
§11.4 is the pointer table for suprahub-SW-5 and suprahub-SW-10…suprahub-SW-14.
Six cross-cutting ways are added in §2: suprahub-SW-15 (agent-independence),
suprahub-SW-16 (deterministic-first), suprahub-SW-17 (thin-agent),
suprahub-SW-18 (dependence-direction), suprahub-SW-19 (RSI governed loop),
and suprahub-SW-20 (fleet coordination). The cross-cutting series is
suprahub-SW-1…suprahub-SW-20 (20 ways).
**Addition 2026-12-15:** the quality way is added as suprahub-SW-21
(owner direction, #7748): every capability owns a test suite mirroring its
source home, PRs run only affected tests with fail-safe full fallback, and
the full suite runs nightly on main. The cross-cutting series is
suprahub-SW-1…suprahub-SW-21 (21 ways).
**Capability map:** [`supralab.md`](supralab.md). **Execution account:**
[`supraflo.md`](supraflo.md).

Governed by [`supralab.md`](supralab.md) §1 governing rule: every change is full-stack and platform-wide by default, defined and implemented once and only once, and reused without duplication; exceptions require named grounds.

SupraWay owns the catalogue of ways of working in SupraHub: the named
operating patterns by which SupraStack capabilities are combined for a run,
a door, a schedule, a payment, a research loop, or a human approval. A way
names the variation chosen — deterministic or non-deterministic, dispatch
mode, residency, exec-mode axes, attended or unattended, agent-backed or
deterministic stage — so the choice is explicit, recorded, and repeatable.

SupraWay is a pattern catalogue, not an executor. SupraFlo executes the chosen
way; SupraReg registers definitions/steps a way may select; SupraSet resolves
the values a way consumes; SupraWho carries the actor context; SupraRec
records which way actually ran. A way that cannot name its mechanism on main
is approved, with its mechanism outstanding.

This doc is the one home for the ways of working: the catalogue (§§1–5), the families (§6), the doctrine (§7), the improvement plan (§8), the survey (§9), the baseline and measures (§10), the programme (§11), the family homes (§12), and the settled decisions (§13). Detail lives in the docs named in §14; this doc states the plan and links, it does not copy them.

## 1. What a way is

## Daily generated SupraOne proof (#8719 / #8290)

Generation way: the proof declaration generates artifact and contract suite through the one pipeline; drift fails gen:check (#8719). Generator home way (#9170): the one pipeline engine lives in SupraKit `src/supra/suprakit/generators/` (registry/contract/runner, registered generators, operations generator), SupraOps keeps gate/QA/proof and review-owner data, and script entrypoints are file doors only; catalogue projection generates from the one definition with planted-drift proof. Config contract tests are generated from their source definitions (`src/client/ad-display.config.json`, `config/genesis.json`), never from the existing generated test; planted source changes must change the generated expectations and stale outputs fail `--check`. The ad-display and genesis generators are `scripts/generate/generate-config-contract-tests.ts` and `scripts/generate/generate-config-contract-tests.ts`; their generated suites are drift-tested and checked by `npm run gen:config-contract-tests:check` in `pretest`.

Manual-test retirement way: a manual test retires only when its assertions migrate into a generated family in the same change, the manual file archives path-mirrored with a superseded-by marker naming the generated successor, and the census baseline regenerates with the shrink; a stale registry entry naming a deleted file is removed in the same change so the generated catalogue assertion stays true.

Operation contract generation way: generated invalid cases must be cases the schema actually refuses — nullable type arrays generate a valid member, an undeclared-property case is emitted only for schemas that refuse undeclared properties, and a defaulted field is never a missing-required case; a generated suite that cannot parse or that asserts refusal the schema does not perform is a generator defect, fixed in the generator and regenerated, never hand-edited in the output (#8921).

Generated outputs are gitignored and generated in CI; closure proof judges source/generator, never the generated delta, and a generated-only delta never reopens a closed PR (owner 2026-12-27). The generated-only watchdog leg reads each change record's path; passing dict records to the path predicate raised AttributeError and the sweep reopened proven closures (#9061). Closure-proof determinism (#8843): the generated-source proof reads generator blobs at the old head/base SHAs and the generated-only watchdog leg never crashes on change records; duplicate conflicting proof records fail closed named (no last-wins shadowing), and bundle ordering/hash are canonical so successor order cannot change the verdict.

- **Duplicate originals removal (#8758/#8887):** the enrollment generate substitute (`scripts/ci/enrollment/generate.mjs`) is the sole auto-merge workflow generator; the deleted `scripts/ci/generate-auto-merge-workflow.mjs` original and the other duplicate originals beside archive copies are removed, and client token contrast is checked with `scripts/qa/tokens/token-contrast.mjs` — one live implementation per mechanism, archive markers name successors.

A SupraWay entry names:

| Field       | Meaning                                                                                                                                          |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Intent      | The work pattern being chosen, in business terms.                                                                                                |
| Determinism | Deterministic, non-deterministic, or mixed with the non-deterministic leg named.                                                                 |
| Dispatch    | Manual, triggered, scheduled, copilot, autopilot, event, or replay/resume kind where applicable.                                                 |
| Residency   | R1 sync-host, R2 workflow, or R3 in-memory, with R2 the target residency.                                                                        |
| Exec mode   | Concurrency, pacing, delivery, shape, and durability axes for the run/stage.                                                                     |
| Attendance  | Attended (user present/authorizing now) or unattended (timer/copilot/autopilot), where money or approval gates depend on it.                     |
| Evidence    | The SupraRec record fields that prove the way ran: trigger/kind, definition version, stage checkpoints, counts, refs, delivery/payment outcomes. |

A way is valid only when every field it claims resolves through an existing
mechanism or names the issue that will land it. A way must never silently
downgrade: a non-deterministic request that cannot run non-deterministically
refuses by name rather than becoming a deterministic run.

## 2. Ways — index and cross-cutting ways

Numbering is capability-scoped: a capability way is `<capability>-SW-<n>`
inside `docs/supra/supraways/<capability>-supraway.md` (for example
`suprapub-SW-1`, `supraset-SW-1`); cross-cutting ways in this index are
`suprahub-SW-<n>`. A citation is unambiguous without the file, and lanes
updating different capabilities concurrently cannot collide. Every way is
approved; every name is final; every entry states pattern and enforcement.

### Thin-way guideline — one home per subject

A way file holds binding rules only: pattern + enforcement, one
paragraph per way, stable `<capability>-SW-<n>` citation. Design
substance lives in `docs/architecture/solution/<capability>-design.md`,
sequence and status in `docs/plans/<capability>-platform-plan.md`,
what the capability is in `docs/supra/<capability>.md` (header links
plan, design, ways). This index holds the catalogue table, the
cross-cutting `suprahub-SW-<n>` ways, and the doctrine — it never
restates a capability's ways; §3 rows are one-line pointers to the
way file, and the catalogue count must match the file. A slice PR
that changes a way, design, or plan updates that document in the
same PR. Reference example: `supraways/supraexp-supraway.md` with
`docs/architecture/solution/supraexp-solution.md` and
`docs/plans/supraexp-plan.md`.

### Per-capability way files

Way counts are not hand-kept here — the count column was removed
2026-12-23 (#8316) after it drifted from the way files (supravia
read 8 against SW-1…SW-10 with duplicates). Counts derive from
the way files themselves by generated census, never by hand.

| Capability | Way file                                               |
| ---------- | ------------------------------------------------------ |
| suprabox   | [suprabox-supraway.md](supraways/suprabox-supraway.md) |
| supracap   | [supracap-supraway.md](supraways/supracap-supraway.md) |
| supradoc   | [supradoc-supraway.md](supraways/supradoc-supraway.md) |
| supraexe   | [supraexe-supraway.md](supraways/supraexe-supraway.md) |
| supraexp   | [supraexp-supraway.md](supraways/supraexp-supraway.md) |
| supraflo   | [supraflo-supraway.md](supraways/supraflo-supraway.md) |
| suprakno   | [suprakno-supraway.md](supraways/suprakno-supraway.md) |
| supralin   | [supralin-supraway.md](supraways/supralin-supraway.md) |
| supramkt   | [supramkt-supraway.md](supraways/supramkt-supraway.md) |
| suprapay   | [suprapay-supraway.md](supraways/suprapay-supraway.md) |
| suprapre   | [suprapre-supraway.md](supraways/suprapre-supraway.md) |
| suprapub   | [suprapub-supraway.md](supraways/suprapub-supraway.md) |
| supraque   | [supraque-supraway.md](supraways/supraque-supraway.md) |
| suprarec   | [suprarec-supraway.md](supraways/suprarec-supraway.md) |
| suprareg   | [suprareg-supraway.md](supraways/suprareg-supraway.md) |
| suprares   | [suprares-supraway.md](supraways/suprares-supraway.md) |
| suprarev   | [suprarev-supraway.md](supraways/suprarev-supraway.md) |
| suprarsi   | [suprarsi-supraway.md](supraways/suprarsi-supraway.md) |
| suprasec   | [suprasec-supraway.md](supraways/suprasec-supraway.md) |
| supraset   | [supraset-supraway.md](supraways/supraset-supraway.md) |
| suprasim   | [suprasim-supraway.md](supraways/suprasim-supraway.md) |
| suprasku   | [suprasku-supraway.md](supraways/suprasku-supraway.md) |
| suprasoc   | [suprasoc-supraway.md](supraways/suprasoc-supraway.md) |
| suprasrv   | [suprasrv-supraway.md](supraways/suprasrv-supraway.md) |
| suprasub   | [suprasub-supraway.md](supraways/suprasub-supraway.md) |
| suprasyn   | [suprasyn-supraway.md](supraways/suprasyn-supraway.md) |
| supratap   | [supratap-supraway.md](supraways/supratap-supraway.md) |
| supratik   | [supratik-supraway.md](supraways/supratik-supraway.md) |
| supraaud   | [supraaud-supraway.md](supraways/supraaud-supraway.md) |
| supravia   | [supravia-supraway.md](supraways/supravia-supraway.md) |
| suprawho   | [suprawho-supraway.md](supraways/suprawho-supraway.md) |

### Cross-cutting ways (index series)

23 cross-cutting ways: suprahub-SW-1…suprahub-SW-23, each defined below in uniform shape (pattern, intent, determinism, dispatch, residency, exec mode, attendance, evidence, enforcement).

### Singular responsibility and implementation way (suprahub-SW-1)

A responsibility and its implementation must be singular, and a change must be holistic, platform-wide, and full-stack. Intent: one responsibility has exactly one owner and exactly one implementation — a second implementation is drift unless the owner approves it as distinct. A change moves the whole responsibility (all surfaces, all layers), not a narrow patch. Determinism: n/a (build rule). Dispatch: n/a. Residency: n/a. Evidence: the one implementation's home (a single `src/supra/<capability>/` directory), a pin test that fails on any second implementation of the same responsibility, and the §15 completion report naming the one home.

The way has three rules. (1) Singularity: a responsibility is named once, owned once, implemented once. If two implementations of the same responsibility exist, one of them is the drift — the change retires it, not the other way round. (2) Holistic change: a change covers the whole responsibility — every surface that uses it, every layer it touches (engine, stage, data, config, doors, UX, chat/MCP). A patch that fixes one surface while leaving the same defect in another is not a change, it is a new loose end. (3) No extraneous guards: a guard that suppresses a symptom is not a fix. When a defect is found, the cause is fixed and the guard is removed — not moved, not kept "just in case". A guard that remains after its cause is fixed is itself drift, and the next change removes it.

Mechanism: the responsibility is named in the capability doc (docs/supra/); the one implementation lives in `src/supra/<capability>/`; a pin test fails the build if a second implementation appears (a grep pin over the responsibility's name, or a census pin over the capability's home); the §15 completion report names the one home and lists every surface the change touched. The governance gate's third question (singularity) is the check that enforces this way on every change.

First application (#7165, SupraPub): delivery is one responsibility with one implementation at `src/supra/suprapub/`. The scheduled screen was delivered twice (the event-bus publisher, then the followup chain over A2A) and the per-minute dedup guard in the OrchestratorAgent suppressed the symptom (a second run) instead of the cause (a second delivery). The SupraPub build removes the duplicate delivery and removes the guard entirely — it is not moved to SupraTik, SupraFlo, or D1.

### The isolate way (suprahub-SW-2)

Intent: a capability is one logical unit — it works as a single logical unit, but may be physically deployed across one or many workers. It scales, deploys, and fails independently as a unit. A platform of several capabilities may deploy them all on one worker or spread them across many. Determinism: as the capability's. Dispatch: any door to the capability. Residency: R2. Exec mode: as the capability's. Attendance: n/a. Evidence: the run records naming the capability as one logical unit. Granularity is logical (user, 2026-12-04): "one Worker per hub" in suprahub.md §4 is the physical deployment shape, not a logical constraint. **Enforcement:** the capability registry in SupraReg holds one logical identity per capability regardless of worker count; a pin test fails on a second registry identity for the same capability or a capability directory split across hubs without a registry entry naming the one logical unit.

### The consume way (suprahub-SW-3)

Intent: platforms consume each other only through defined ports, never direct imports. Value: swap an implementation without touching any consumer. Determinism: as the consumed capability's. Dispatch: through the port contract. Residency: as the consumed capability's. Exec mode: as the consumed capability's. Attendance: n/a. Evidence: the port contract version recorded on the run record. Mechanism (module level): one barrel per capability (`index.ts`); one alias map (`tsconfig` paths `@supra/*`); one registry (SupraReg name → module binding, single composition root). Forbidden: deep relative imports, importing another capability's internals, hardcoded paths in routes or config. **Enforcement:** ESLint import-boundary rules over the `@supra/*` alias map fail CI on a deep import or a cross-capability internal import; the composition root is the single place bindings resolve.

### The unify way (suprahub-SW-4)

Intent: one ledger, one registry, one config via SupraRec / SupraReg / SupraSet. Value: one source of truth across all platforms. Determinism: n/a (substrate). Dispatch: n/a. Residency: n/a. Exec mode: n/a. Attendance: n/a. Evidence: the single SupraRec record, the single SupraReg identity, the single SupraSet definition for the value in question. A second ledger, registry, or config path is drift. **Enforcement:** census pins over ledger/registry/config homes fail CI on a second store, registry, or config resolution path; SupraRec, SupraReg, and SupraSet are the single registered homes.

### The one-way building way (suprahub-SW-5)

Delivery model: product-first vertical slices, WIP limits, queue-only
merge sequencing, census deletion, no foundation-only completion, and
build-versus-adopt are defined once in
[`supraops.md`](supraops.md) "Delivery model"; this catalogue names
the ways and points there.

Skills-based agentic SDLC for building modular, reliable, scalable, secure, and reusable systems with consistency and uniformity. Qualified name: Agentic DevOps — One-Way Building: the one way of building the system, enforced. Family: Agentic DevOps (§6).

What each word means:

- **Skills-based** — the SDLC is executed as named skills: reproducible playbooks (`SKILL.md`) with named inputs, steps, and evidence — not ad-hoc prompting. Each SDLC step maps to a skill or a skill chain. Skills are how "reusable" is made mechanical: the same skill, the same steps, every time.
- **Agentic** — agents do the work (the builder agent, the lanes); humans decide at gates. The agent proposes; deterministic Worker services validate, authorize, calculate, persist, and execute (ADD.md). The process is executed by agents under deterministic enforcement — never a human checklist, never a free autonomous run.
- **SDLC** — issue → branch → build → test → gate → merge → deploy → verify (gitops §15). This scope is what makes the family DevOps.
- **Modular** — one implementation per slot; components, ports/adapters; one of everything. The register enforces it.
- **Reliable** — pinned, tested (TDD + pins), verified against fresh live main and the live app; the gitops §15 / §18.2 bar.
- **Scalable** — what the SDLC builds must scale with the platform: one engine, one scheduler, one code base; multi-tenant, multi-user, multi-provider by construction, not by later retrofit. A build that works for one tenant and breaks for ten is not built the One-Way way.
- **Secure** — security is part of the build, not a review after it: identity-aware authorization, the approvals door, CISO-owned seams, OWASP agentic guidance. A way that cannot name its security mechanism is not approved.
- **Reusable** — skills + register + primitives; the same mechanism reused, never duplicated.
- **With consistency and uniformity** — the same surface, the same controls, the same behavior everywhere: the UX-as-product doctrine (#3695). Consistency is a property of the system the SDLC produces, enforced by the conformance gates (composed-page gate, token tiers, contrast pins), not a style preference. Uniformity is what makes "one way" visible to the user.

**Intent:** build the system — one canonical implementation per slot, from issue to merged gitops §15. **Determinism:** deterministic — the build follows the register; the census test fails the build on a duplicate; no judgment call about which implementation to use. **Dispatch:** manual (issue filed, builder claims via branch-as-lock) + triggered (CI gates on every PR) + scheduled (drift inventory). **Residency:** R2 workflow (CI gates, merge queue, deploy) + R1 sync-host (Tier 1 census test in the test host). **Exec mode:** agent-backed, human-in-the-loop at gates (approval cards for GitHub writes; Ceos's go where a decision is his). **Attendance:** attended — builder agent + reviewer; Ceos present for writes that need approval. **Evidence:** register entry named in issue + PR; census test green; gitops §15 filed; deploy tag.

**Enforcement (defined):** the one-way register (`tests/one_way_register.json`, one canonical implementation per slot), the census test that fails the build on a duplicate implementation, and the Policy Gate register check on every PR. Implementation state: S1 (seed audit, #7049) is done; the register (S2) and workflow wiring (S3) are defined in §11 and build under epic #7048. Added 2026-12-06 by #7266 (consolidation); the name is confirmed by the user.

### The AOP-by-default way (suprahub-SW-6)

Cross-cutting concerns — exception handling, coded messages, logging, externalized configuration, security, and transaction management — are applied by default through the framework at composition boundaries, never hand-rolled per feature. A new surface inherits the aspects; it does not re-implement them, and it does not opt out silently. There are no literal fallbacks: a missing value, an unconfigured channel, or an unresolvable selection fails closed with a coded outcome from the one catalog (supraaud-SW-1), named so the caller can act on it. Configuration is read through the one config path (SupraSet), never by direct environment reads in domain code. The way is the operating pattern behind ADR 0028 (AOP by default, owner mandate 2026-11-06, #2363): AOP is the rule for all new work, not a per-slice choice.

**Intent:** every cross-cutting concern handled once, uniformly, by default. **Determinism:** deterministic — the same failure yields the same coded outcome on every surface; enforcement is mechanical, not review-only. **Dispatch:** n/a — the way governs how code is written, not how work is dispatched. **Residency:** as the caller's. **Exec mode:** as the caller's. **Attendance:** n/a. **Evidence:** the outcome catalog + single resolver (#2381), the success catalog + audit rendering (#2371), ADD.md Standards conformance naming AOP, and the defined enforcement — Policy Gate check (k) (no new raw throws, no new raw `console.log`, ADD.md conformance line, no new direct env reads) plus conformance pins ratcheting the backlog counts down. The gate check and pins are defined; their build rides the next code PR.

The way is defined by #2363 (owner mandate 2026-11-06); its mechanism is the aspect framework at composition boundaries + the outcome catalog, with Policy Gate check (k) and the conformance pins as the defined enforcement. Steward: OrgHub stewards the catalogue; each aspect is owned by the hub whose capability it serves. Added 2026-12-11. Numbering note: SW-59 and SW-60 are claimed in flight by other lanes (#7574 SW-59; #7581 SW-59/SW-60); this way takes suprahub-SW-6 to avoid the collision.

### The split-on-touch way (suprahub-SW-7)

A slice that touches an oversized file extracts the responsibility it touches into its proper SupraHub home (`src/supra/<capability>/`) in the same slice. One single responsibility per class and per file; no new file and no grown file exceeds the line budget. The extraction is behavior-preserving: same contract, same tests green, imports updated through the capability barrel (suprahub-SW-3).

**Intent:** every touch leaves the codebase more singular, never larger in the wrong home. **Determinism:** deterministic — the extracted responsibility has one home and the oversized file shrinks by exactly that responsibility. **Dispatch:** n/a (build rule). **Residency:** n/a. **Exec mode:** n/a. **Attendance:** n/a. **Evidence:** the new home named in the PR, the shrunken source file, blast-radius tests green. **Enforcement (defined):** a file-size census pin fails CI on a new or grown file over the line budget, and the Policy Gate diff check flags a slice that grows an oversized file without an extraction in the same diff. Build rides the next code PR under epic #7048.

### The move-on-touch way (suprahub-SW-8)

A slice that touches a file moves it into its proper SupraHub home (`src/supra/<capability>/`) in the same slice, when the file's responsibility belongs to a capability. The move is a rename with imports updated through the barrel and alias map (suprahub-SW-3); the registry entry (SupraReg) names the one home. Files whose responsibility is genuinely platform-shared stay in their shared home, named as such.

**Intent:** code lives in its capability home; every touch converges the layout. **Determinism:** deterministic — one responsibility, one home, recorded in the registry. **Dispatch:** n/a (build rule). **Residency:** n/a. **Exec mode:** n/a. **Attendance:** n/a. **Evidence:** the registry entry naming the home, imports resolving through `@supra/*`, census green. **Enforcement (defined):** a layout census pin fails CI on a capability-owned file outside its `src/supra/<capability>/` home once its capability home exists, ratcheting down as slices move files. Build rides the next code PR under epic #7048.

### The capability-maintenance way (suprahub-SW-9)

Every change that touches a capability maintains that capability's record in the same change: its design doc (`docs/architecture/solution/`), its SupraWay entries in this catalogue, and its capability doc (`docs/supra/<capability>.md`) are updated to the landed state — pattern, enforcement, implementation fact lines. A lane learns the other capabilities from `docs/supra/` before building, and optimizes the capabilities its work touches (reuse, enhance, consolidate) rather than building beside them. Documentation rides the code PR; it never trails as a separate cleanup.

**Intent:** the catalogue and capability docs always state the landed truth, so the next agent follows them without interpretation. **Determinism:** deterministic — the doc state matches main after every merge. **Dispatch:** n/a (build rule). **Residency:** n/a. **Exec mode:** n/a. **Attendance:** n/a. **Evidence:** capability doc, design doc, and way entries updated in the same PR as the code. **Enforcement (defined):** the Policy Gate process-documentation check requires the PR body to name the capability docs updated or state why none apply; a census pin fails on a capability directory without its `docs/supra/<capability>.md` home. Build rides the next code PR under epic #7048.

### The one-way verifying way (suprahub-SW-10)

**Pattern:** done is proven, never asserted. Every merged change carries its §15 completion report; every issue closes only on live proof plus the owner's close decision; deploy state is verified from the Deploy run (§18.2), never from merge state; a superseded PR closes only per [verify.md](supraops/verify.md). Verification evidence names what was checked, where, and what could not be verified. Family: Agentic DevOps (§6); One-Way family (§11.4).
**Intent:** prove done — live verification, §15, §18.2, post-deploy QA.
**Determinism:** deterministic — the proof bar is mechanical: live evidence plus the owner's close decision, never an assertion.
**Dispatch:** triggered (CI gates on every PR, Deploy run on merge) + manual (live verification by the lane).
**Residency:** R2 workflow (CI, merge queue, Deploy) + R1 sync-host (Tier 1 and live checks).
**Exec mode:** sequential gates; a later gate never substitutes for an earlier proof.
**Attendance:** attended — the owner gives the close decision; verification itself runs unattended in CI.
**Evidence:** §15 completion report, live-proof record, Deploy workflow run, closure-script result against fresh main.
**Enforcement (defined):** the Policy Gate §15-presence check on PR bodies, the closure script as the mechanical gate for superseded PRs, required CI checks in the merge queue, and the Deploy workflow run as the deploy record. Implementation fact: gate, queue, closure script, and Deploy workflow are on main; post-deploy QA automation builds under epic #7048.

### The one-way releasing way (suprahub-SW-11)

**Pattern:** releases move through one path: branch from current main, Tier 1 locally, PR with auto-merge enrollment through the merge queue (rebase method, required checks), MERGE WINDOW posted to #agentic-org at enrollment and CLEAR at merge, deploy verified from the Deploy run. Rollback is a revert PR through the same path; no side-channel deploys. Family: Agentic DevOps (§6); One-Way family (§11.4).
**Intent:** release through one path — merge queue, merge windows, deploy, rollout/rollback.
**Determinism:** deterministic — one release path, mechanical queue and ruleset checks.
**Dispatch:** triggered (enrollment at green) + manual (branch, Tier 1, PR).
**Residency:** R2 workflow (merge queue, Deploy) + R1 sync-host (Tier 1).
**Exec mode:** queued, rebase method, linear history; rollback is a revert through the same queue.
**Attendance:** attended at enrollment and merge-window posting; deploy runs unattended after merge.
**Evidence:** MERGE WINDOW and CLEAR posts, queue state from `scripts/ci/pr-delivery-state.mjs`, Deploy workflow run, rebased commits on main.
**Enforcement (defined):** the merge-queue ruleset (rebase-only, required checks, linear history), `scripts/ci/pr-delivery-state.mjs` for queue state, the merge-window protocol posts as the fleet coordination record, and the Deploy workflow as the single deploy path. Implementation fact: queue, ruleset, protocol, and Deploy workflow are on main.

### The one-way fixing way (suprahub-SW-12)

**Pattern:** a failure is diagnosed before it is fixed: direct single root cause from evidence (schema and data first for run failures), one RCA per set of related changes, discussed with the owner before a builder is dispatched. The fix is permanent and singular — no bridge, no fallback, no symptom guard; red CI on the lane's PR is diagnose-and-fix work, never a blocked status and never merged over. Family: Agentic DevOps (§6); One-Way family (§11.4).
**Intent:** fix failures — diagnose with evidence, fix forward, one RCA per set.
**Determinism:** deterministic — the root cause is established from evidence and the fix is verified by the blast-radius test run.
**Dispatch:** manual (diagnosis and fix by the owning lane) + triggered (CI on every fix PR).
**Residency:** R1 sync-host (diagnosis, Tier 1, blast-radius run) + R2 workflow (CI, merge queue).
**Exec mode:** one RCA per set of related changes; one permanent fix; verification covers every test file importing the changed modules.
**Attendance:** attended — RCA discussion with the owner precedes builder dispatch.
**Evidence:** RCA recorded on the issue, blast-radius test result, required CI checks green, §15 completion report.
**Enforcement (defined):** the Policy Gate RCA/conformance fields on fix PRs, required CI checks that cannot be bypassed in the queue, and the blast-radius test rule (every test file importing changed modules runs before publish). Implementation fact: gate fields and queue checks are on main; the repeat-fix-round counter builds under epic #7048.

### The one-way deciding way (suprahub-SW-13)

**Pattern:** decisions are explicit and recorded. A publish go-ahead names the content, its hash, and its scope; a short instruction naming none of those is not a go-ahead. RCA is discussed before any build. Owner decisions wait for the owner; approval-card actions need the owner present. Every ruling is recorded where the work lives (issue, PR, or catalogue) in the same change that applies it. Family: platform-shared (§11.4) — a go/hold governs every family's work.
**Intent:** decide — the owner's go/hold, the lanes, pending calls, discuss-first halts.
**Determinism:** deterministic — a decision is valid only in its recorded form naming content, hash, and scope where a publish is authorized.
**Dispatch:** manual (owner ruling, lane claim) + triggered (approval cards on GitHub writes).
**Residency:** n/a (governance rule).
**Exec mode:** one ruling per decision, recorded in the same change that applies it.
**Attendance:** attended — owner decisions and approval-card actions need the owner present.
**Evidence:** the recorded ruling on the issue, PR, or catalogue entry; approval-card record; lane label proving attribution.
**Enforcement (defined):** approval cards on GitHub writes, the Policy Gate body checks (linked issue, process-documentation line, reuse class, dependencies), and lane labels proving attribution. Implementation fact: approval cards and gate checks are on main.

### The one-way measuring way (suprahub-SW-14)

**Pattern:** health is read from records, not impressions: drift inventory counts duplicates and census rows, outcome ledgers carry every run with provenance, audits verdict against the catalogue. Measures E1–E5 and F1 (§10) are the defined set; each slice close updates them in the ledger. Family: platform-shared (§11.4) — drift and outcomes are read across families.
**Intent:** know health — drift inventory, outcome ledgers, audits.
**Determinism:** deterministic — counts and verdicts derive from records by census and ledger reads.
**Dispatch:** scheduled (drift inventory) + triggered (census pins in CI) + manual (audit).
**Residency:** R2 workflow (scheduled inventory on SupraFlo, CI census) + R1 sync-host (Tier 1 census).
**Exec mode:** inventory and census reads over the whole catalogue; measures updated at each slice close.
**Attendance:** unattended for scheduled inventory and CI census; attended for audit verdicts.
**Evidence:** drift-inventory report, census results, SupraRec run ledger, measures E1–E5 and F1 in the programme ledger.
**Enforcement (defined):** census pins in CI (neutrality census, one-way register census once S2 lands), the SupraRec run ledger as the outcome record, and the scheduled drift-inventory job on SupraFlo. Implementation fact: census pins and the ledger are on main; the register census and drift-inventory job build under epic #7048.

### The agent-independence way (suprahub-SW-15)

**Pattern:** anything an agent can do must be doable without the agent. Every capability operation has a deterministic API/MCP door first — named, validated, authorized, and recorded — and the agent is one caller of that door, never the only path to the operation. An operation reachable only through an agent turn, an agent-held session, or agent-resident state is drift: the change that introduces it adds the deterministic door in the same change, or the operation does not land. Human surfaces (UX, chat, CLI) and agent surfaces (A2A, MCP) resolve to the same door and the same record.
**Intent:** no operation depends on an agent being present, awake, or in the loop; the platform works agent-free, and agents add judgment over doors that already work.
**Determinism:** deterministic at the door — the same request through the API/MCP door yields the same outcome with or without an agent caller; the agent leg, where present, is the named non-deterministic leg.
**Dispatch:** manual, triggered, scheduled, copilot, autopilot, event, and replay/resume — every dispatch kind reaches the deterministic door directly.
**Residency:** R2 workflow for durable work, R1 sync-host for door reads; never agent-resident.
**Exec mode:** as the capability's door declares; agent invocation is an exec-mode choice, never a precondition.
**Attendance:** attended and unattended alike — unattended dispatch never waits on an agent turn.
**Evidence:** the registered API/MCP door in SupraReg, the SupraRec record naming the door and caller kind, and a door-level test that exercises the operation with no agent in the path.
**Enforcement (defined):** a door census pin fails CI on a capability operation registered in SupraReg without a deterministic API/MCP door, and the Policy Gate requires every PR adding an agent capability to name the deterministic door it calls. Implementation fact: mechanism defined here for #5828; the census pin builds under epic #7048, and #5828 applies the pattern by retiring the ScreenerAgent-resident operations onto deterministic doors.

### The deterministic-first way (suprahub-SW-16)

**Pattern:** build the deterministic capability and its doors first; the agentic layer goes over it after. Sequence per capability: deterministic core in its `src/supra/<capability>/` home, data in D1 through the one schema, API/MCP doors generated from the one schema (supravia-SW-2), records in SupraRec, delivery through SupraPub — then, and only then, an agent that reasons over those doors. No agent is built before its doors exist; an agent slice that names a door not yet on main waits for the door slice, it never embeds the missing logic in the agent as a stand-in. The deterministic core is built on libraries and frameworks from the approved stack — Drizzle ORM/Kit/Zod/GraphQL for data, OpenAPIHono with Zod for V2 API doors, the MCP SDK for MCP doors, JobPipelineWorkflow/SupraFlo for execution, existing UI primitives for surfaces — custom code only where no library covers the need, justified in the change; new technology enters only from the approved stack, named with the capability it serves.
**Intent:** the deterministic model is the product; the agentic layer is an enhancement over a working model, so every capability is usable, testable, and operable before any agent touches it.
**Determinism:** deterministic core and doors; non-determinism enters only in the later agentic layer and is named there.
**Dispatch:** deterministic doors accept every dispatch kind from day one; agent dispatch is added over the same doors.
**Residency:** R2 workflow (SupraFlo) for execution, D1 for data; the agent layer adds no residency of its own for deterministic work.
**Exec mode:** as the capability declares; adding the agent layer changes no exec-mode axis of the deterministic core.
**Attendance:** the deterministic capability serves attended and unattended dispatch before the agent layer exists.
**Evidence:** the capability home, generated doors, and door tests on main preceding the agent slice; the agent's SupraRec records naming the doors it called.
**Enforcement (defined):** the Policy Gate requires an agent-adding PR to name the deterministic doors already on main that the agent calls, and a census pin fails on an agent module importing capability internals instead of calling a registered door. Implementation fact: mechanism defined here for #5828; the census pin builds under epic #7048, and #5828 sequences the ScreenerAgent retirement door-first.

### The thin-agent way (suprahub-SW-17)

**Pattern:** every capability is both deterministic and agentic — a deterministic core with a thin agent managing it over its doors (SupraPay's gate computes and authorizes deterministically in D1; an agent manages catalogue, pricing, and operations through doors; arithmetic and authorization are never agent-decided). The agent carries judgment and delegation only. It interprets intent, plans, selects among registered doors, delegates execution to deterministic capabilities, and explains outcomes. It holds no domain logic, no data, no schema, and no state of its own: logic lives in the capability core, data in D1, schema in the one Drizzle schema, run state in SupraRec, configuration in SupraSet, selection in SupraReg. Agent memory that must persist is a SupraKno/SupraRec record written through a door, never agent-resident tables. A thick agent — one whose removal would remove logic, data, or state — is drift, and the change that finds one moves the responsibility to its capability home (suprahub-SW-1, suprahub-SW-8).
**Intent:** agents stay replaceable reasoning shells over the deterministic core; swapping, restarting, or removing an agent loses no logic, data, schema, or state.
**Determinism:** mixed — the agent turn is the named non-deterministic leg; every delegated operation is deterministic at its door.
**Dispatch:** copilot and autopilot turns, chat and A2A doors; delegation dispatches through SupraVia doors and SupraFlo.
**Residency:** agent reasoning residency only; all delegated work resides R2 on SupraFlo with D1 records.
**Exec mode:** multi-turn reasoning with delegated stages; concurrency and durability are the delegated run's axes, not the agent's.
**Attendance:** attended (copilot) or unattended (autopilot within mandate); consequential steps keep their approval gates at the door.
**Evidence:** agent turn records in SupraRec naming each door called and each delegation; zero agent-resident tables in the schema census.
**Enforcement (defined):** a census pin fails CI on agent-resident domain tables or agent modules carrying capability logic, and the Policy Gate requires an agent PR to name the capability homes for every responsibility it touches. Implementation fact: mechanism defined here for #5828; the census pin builds under epic #7048, and #5828 retires the thick ScreenerAgent onto capability homes.

### The dependence-direction way (suprahub-SW-18)

**Pattern:** dependence runs one way: agents depend on deterministic work, never the reverse. Deterministic code never calls an agent, never waits on an agent, and never requires an agent to be present, provisioned, or healthy for a deterministic operation to complete. Where a flow benefits from judgment, the deterministic core completes its contract without it — the agent leg is an optional, named enhancement invoked by the caller or by a schedule, and its absence yields the deterministic outcome, recorded as such, never a failure of the deterministic path and never a silent downgrade of a non-deterministic request (§1).
**Intent:** the deterministic core is independently operable and independently verifiable; agent availability is never on the critical path of deterministic work.
**Determinism:** deterministic core with no non-deterministic dependency; the optional agent leg is named wherever a caller selects it.
**Dispatch:** every deterministic dispatch kind completes agent-free; agent dispatch is a separate, caller-selected kind.
**Residency:** R2 workflow and D1 for deterministic work; no deterministic stage resides in or blocks on an agent host.
**Exec mode:** deterministic exec-mode axes are complete without the agent leg; adding the leg changes no deterministic guarantee.
**Attendance:** unattended deterministic work never waits on an attended agent turn.
**Evidence:** import-boundary results showing no deterministic module importing an agent module; SupraRec records completing deterministic runs with no agent leg present.
**Enforcement (defined):** ESLint import-boundary rules fail CI on a deterministic capability module importing an agent module, and a census pin fails on a deterministic stage definition naming an agent dependency. Implementation fact: mechanism defined here for #5828; the boundary rule and pin build under epic #7048, and #5828 removes the deterministic paths' dependence on ScreenerAgent.

### The RSI governed loop way (suprahub-SW-19)

**Pattern:** recursive self-improvement runs as a governed loop, never as unbounded self-modification. A candidate improvement — to a strategy, a prompt, a skill, a definition, or the platform itself — is evaluated independently of its proposer: evaluation criteria are fixed before the candidate is judged, the evaluator is not the candidate and not its author lane, and promotion happens only on verified net benefit measured against those criteria on records in SupraRec. A candidate is never judged by criteria the candidate itself changed; a change to evaluation criteria is itself a candidate, judged under the criteria it would replace, with separate human approval for governance and evaluation changes. The loop stages are governed research, independent evaluation, simulation, paper/shadow operation, and limited live operation, in that order; each stage's evidence gates the next.
**Intent:** the fleet improves itself measurably and safely — every self-change earns promotion on independent evidence, and no improvement can rewrite the bar it must clear.
**Determinism:** mixed — candidate generation is the named non-deterministic leg; evaluation, measurement, and promotion gates are deterministic over records.
**Dispatch:** scheduled and triggered evaluation runs; promotion dispatch is manual with the recorded approval.
**Residency:** R2 workflow for evaluation and simulation runs; candidate artifacts and verdicts recorded in D1/SupraRec, research record in SupraKno.
**Exec mode:** staged — research, evaluation, simulation, paper/shadow, limited live; no stage is skipped, and rollback restores the prior promoted version.
**Attendance:** unattended evaluation within mandate; attended approval for promotion and for any governance or evaluation-criteria change.
**Evidence:** candidate record with fixed criteria, independent evaluation verdict (SupraAud), simulation and shadow results, measured net benefit, promotion approval, and the version lineage in SupraRec/SupraKno.
**Enforcement (defined):** the Policy Gate requires an RSI promotion PR to name the fixed criteria, the independent evaluator, and the measured net benefit, and a census pin fails on an evaluation-criteria change riding the same change as a candidate judged by it. Implementation fact: mechanism defined here for #5828; the pin builds under epic #7048, and the loop operates under the RSI sequencing recorded for the platform (governed research and evaluation before paper/shadow, limited live, then bounded RSI).

### The fleet coordination way (suprahub-SW-20)

**Pattern:** the agent fleet coordinates through the registry, ports, and structured handoffs — never through duplicated work or side channels. One capability has one owning lane; other lanes consume it through its ports (suprahub-SW-3) and name the owner in their issues. Work is claimed visibly (issue, branch-as-lock, merge-window posts), handoffs carry structured state (issue and PR numbers, head hash, scope, evidence, next step), and a lane that finds a second implementation of a registered responsibility retires the duplicate instead of building beside it (suprahub-SW-1, suprahub-SW-5). Coordination records live where the work lives — issue, PR, catalogue, #agentic-org merge windows — so any lane can reconstruct who owns what and what state it is in without asking.
**Intent:** many lanes, one platform — no duplication, no collision, no invisible work; ownership and state are readable from the registry and the record.
**Determinism:** deterministic coordination mechanics (registry identity, port contracts, claim and window records); lane judgment is the named non-deterministic leg.
**Dispatch:** manual lane claims and structured handoffs; triggered merge-window and CI signals.
**Residency:** n/a for coordination records (issue/PR/catalogue); delegated work resides R2 on SupraFlo.
**Exec mode:** parallel lanes over disjoint capability ownership; shared surfaces move one slice at a time through the merge queue.
**Attendance:** attended lane work; owner decisions follow suprahub-SW-13.
**Evidence:** SupraReg capability identity naming the owning lane, lane labels, MERGE WINDOW/CLEAR posts, structured handoff records naming issue, PR, hash, and scope.
**Enforcement (defined):** the one-way register census (suprahub-SW-5) fails CI on a duplicate implementation, lane-label and Policy Gate body checks prove attribution on every PR, and a registry census pin fails on a capability with zero or two owning lanes. Implementation fact: register census and registry pin build under epic #7048; lane labels, merge-window protocol, and Policy Gate checks are on main; #5828 coordinates its capability pieces lane by lane through ports.

### The quality way (suprahub-SW-21)

**Owner capability:** SupraIVV (program #7770; allocation in [`suprahub.md`](suprahub.md) §1) — this way is its governing pattern; capability ways in [`supraways/supraivv-supraway.md`](supraways/supraivv-supraway.md).

**Pattern:** quality is built once, platform-wide, not per capability. Every capability owns its test suite in a home mirroring its source home — `tests/supra/<capability>/` mirrors `src/supra/<capability>/` (core, doors, ports, adapters), so a capability's tests are found where its code lives and move with it (suprahub-SW-8). New tests land mirrored; existing flat `tests/` suites migrate to their capability home on touch (suprahub-SW-7/SW-8), never in a big-bang move. A PR runs only the tests its diff can affect — changed tests, transitive importers (relative and `@supra/*` alias), and textual path references (census/pin suites that read files) — selected deterministically by `scripts/ci/select-affected-tests.mjs`. Selection fails safe to the full suite for cross-cutting, unclassified, empty, or over-threshold diffs, and the full suite always runs nightly on main (scheduled workflow) and on manual dispatch, so no regression can hide behind selection for more than a day. Fast gates and required checks run on every PR unchanged. **First-attempt merge is the goal:** before push, the preflight gate (`npm run preflight`, `scripts/ci/preflight.mjs`) replicates CI locally — stale-base check (branch on current base head, rebase first), pin impact preview (which pin/census suites the diff triggers, from `config/pin-registry.json`), fast gates, and the exact affected-test set CI will select (full shards only when CI would run full, or `--full`; `--preview-only` shows stale/pin/affected without running gates). A PR is marked ready only when preflight is green on the pushed head. Every agent runs the one unified preflight conformance checklist (`docs/agents/governance-checklist.md`: claim/base, design conformance incl. ADD.md and named SupraWays, tests incl. pin registry/catalogue consolidation, minimum documentation update in every PR (capability, capability SupraWay, hub, architecture, design, platform, process, changelog), pre-publish local gate, serial merge and gitops §15 close-out) before publishing — no per-lane variants. This is the one quality mechanism for every capability; a capability-specific CI path is drift (suprahub-SW-1).
**Intent:** only necessary tests per PR, no regression — faster CI with the full-suite proof preserved nightly and on any diff selection cannot prove safe.
**Determinism:** deterministic — selection is a pure function of the diff, the import graph, and textual references; the same diff always selects the same tests, and doubt always resolves to full.
**Dispatch:** triggered (PR and merge-group affected runs) + scheduled (nightly full suite on main) + manual (dispatch always full).
**Residency:** R2 workflow (CI shards, merge queue, nightly schedule) + R1 sync-host (Tier 1 locally before push).
**Exec mode:** affected set partitioned across the existing CI shards; full mode is the same shards over the whole suite; required-check aggregation unchanged.
**Attendance:** unattended in CI and nightly; attended only for a named failure's diagnosis (suprahub-SW-12).
**Evidence:** CI run naming mode (affected/full) and selected count, nightly full-suite run on main, selector unit tests, and the mirrored capability test home named in the PR.
**Enforcement (defined):** `scripts/ci/select-affected-tests.mjs` with fail-safe classification wired into `ci.yml` (#7748, this change), selector pin tests, the unified preflight conformance checklist in `docs/agents/governance-checklist.md`, and a layout census pin (defined) ratcheting flat `tests/` suites into mirrored capability homes on touch and failing on a new unmirrored capability test. Implementation fact: selector, CI wiring, and nightly schedule land with #7748 (workflow file installed via owner GUI per the integration limit); the mirrored-layout census pin builds as capabilities migrate their suites.

### The delivery way (suprapub-SW-1)

Every completed run's outputs are delivered through SupraPub and only SupraPub: one delivery invocation per run per channel, claimed through the one suppressor before sending, recorded as SupraRec delivery evidence after. No agent, pipeline, workflow, or service sends on any channel itself. Full definition: [`supraways/suprapub-supraway.md`](supraways/suprapub-supraway.md). The way is defined by #7579 (owner direction 2026-12-11); its mechanism is `deliverOnce` (#7165) + the D1 claim store `mas_delivery_claims`, with channel adapters consolidating into `src/supra/suprapub/` slice by slice (slice 1: Slack). Allocation: [`suprahub.md`](suprahub.md) §1. Former global id SW-59.

### The channel way (suprapub-SW-2)

A delivery channel is an adapter behind the one transport port, registered in the SupraPub channel registry (SupraReg). Slack, email, webhook, and social are channels, not capabilities: none owns a contract, a store, a config definition, or a door of its own. Full definition: [`supraways/suprapub-supraway.md`](supraways/suprapub-supraway.md). The way is defined by #7579 (owner direction 2026-12-11). Allocation: [`suprahub.md`](suprahub.md) §1. Former global id SW-60.

### Former global numbering — mapping

Existing citations to the former global `SW-<n>` numbering resolve through
this table. In-repo citations were updated to the capability-scoped ids in
the same change; external citations (issues, PRs) resolve here.

| Former id                                 | Current id    | Way                          |
| ----------------------------------------- | ------------- | ---------------------------- |
| (unnumbered) Deterministic screen way     | suprares-SW-1 | Deterministic screen way     |
| (unnumbered) Non-deterministic screen way | suprares-SW-2 | Non-deterministic screen way |
| (unnumbered) Dispatch ways                | supraflo-SW-1 | Dispatch ways                |
| (unnumbered) Residency ways               | supraflo-SW-2 | Residency ways               |
| (unnumbered) Exec-mode ways               | supraflo-SW-3 | Exec-mode ways               |
| (unnumbered) Agent-backed and HITL ways   | suprasyn-SW-1 | Agent-backed and HITL ways   |
| (unnumbered) Paid and saga ways           | suprapay-SW-1 | Paid and saga ways           |
| SW-17                                     | supraflo-SW-4 | The replacement way          |
| SW-18                                     | supravia-SW-1 | The service way              |
| SW-19                                     | suprares-SW-3 | Residency-agnostic code way  |
| SW-20                                     | suprares-SW-4 | Full-deps, no `as never` way |

### The direct full-stack generated way (suprahub-SW-22)

**Pattern:** Every solution is built full-stack, once, from one definition.
One operation is defined once — one Zod schema for input, one for output,
field-level, in its capability home — and everything else generates from
that definition: the v2 API door (`/api/v2/<slug>/<operation>`), the MCP
door (`mcp_<slug>_<operation>`), the catalogue identity
(`api_<slug>_<operation>`), the OpenAPI spec, the typed client
(`platformApiClient`), the SupraReg registration, and the generated UX
sections. Registration with SupraReg is mechanical, part of the definition,
never a separate hand step. Consumption is direct: UX through
`platformApiClient` to the API door, agents through the MCP door,
capabilities through each other's doors. The solution itself is declared
as one composition manifest — data, SupraReg-registered, SupraSet-configured
— naming its capabilities (all 32 ownable capabilities group as substrate,
shared, runtime, and domain over the SupraPod base), operations, surfaces,
sections, schedules, workflows, records, reports, payment, and data; every
surface, section, and operation carries exactly one audience (`consumer`,
`tenant`, `platform`, `admin`), and identity maps to audience exactly:
`platform-admin` -> `admin`, `tenant-admin` -> `tenant`, paid and non-paid
members -> `consumer` (the difference is SupraSub entitlement, gated by
SupraPay), `platform` is the operator role, and service, agent, workflow,
and cron principals are named identities resolved by SupraSec, carried by
SupraWho, and checked at every door. The generated door is the one PDP
enforcement point and the one payment seam: caller resolution, audience,
scope, tenant, entitlement and SupraPay gate, domain refusal gates, schema
validation, direct execution, door audit, response projection — identically
for API, MCP, scheduled, and agent callers; every failure answers in the
one error/refusal envelope, refusing by name. Execution runs on SupraFlo
workflow — workflow bindings are correct and required; DO-free does not
mean workflow-free — timing on SupraTik (schedules arm as D1 rows and fire
from the Worker cron handler into SupraFlo, claimed exactly once), records
in SupraRec, reports generated by SupraDoc, served by SupraSrv, delivered
by SupraPub, data through the Drizzle layer, identity and authorization
through SupraSec/SupraWho, context through the one PlatformContext. No
Durable Object anywhere in the solution — no DO binding, class, alarm, or
storage. No legacy route, handler, or
endpoint. No platform command. No intermediary of any kind between caller
and service — no hop, mesh door, bridge, dispatch, handler layer,
proxy/normalization step, or hop recording. No fallback, alias, or
redirect: what is not registered refuses by name. The machinery already
exists (CTO SupraVia generation and operation definitions, CISO SupraSec
registry/auth/identity, CDO data layer, CFO SupraTik one-schema doors, CEO
PlatformContext/SupraReg catalogue); a solution composes and registers, it
does not rebuild machinery. Hubs own and compose; no hub sits in a call
path. This way assembles suprahub-SW-1 (singular, holistic, platform-wide,
full-stack), suprahub-SW-3 (consume), suprahub-SW-15/16/17/18
(agent-independence, deterministic-first, thin-agent, dependence-direction),
supralab §1, supravia-SW-2/3/5/7/8, door naming #7843, and
supraexp-SW-2/5/6 without duplicating them; where they conflict with older
text, the owner rulings of 2026-12-15…17 govern.

**Intent:** one definition, generated everywhere, consumed directly — a
change to the schema reaches API, MCP, catalogue, client, and UX at once,
and there is exactly one place to change it.

**Determinism:** deterministic core; the agent is thin, judgment and
delegation only (suprahub-SW-15…18). **Dispatch:** direct door consumption;
background execution submitted to SupraFlo workflow. **Residency:** records
and data in D1 through Drizzle; run state in SupraRec; no DO residency.
**Exec mode:** as the consumed capability's; screener-class work executes
as SupraFlo workflow runs. **Attendance:** consumer surfaces show research
and execution only — never schedules, workflows, jobs, or worker runs;
tenant composition carries schedules and settings; machinery surfaces are
platform/admin composition (supraexp-SW-6). Composition filtering is
presentation; the door PDP is authority, for every principal kind.

**Evidence:** the registry entry and generated doors for every operation,
the gate census results, zero-caller proofs for everything retired, and the
§15 completion report naming the one home, the registered operations, the
generated doors, and what was retired — verified on fresh main, merged
split from deployed.

**Enforcement:** the control is in the build, not in review comments.
(1) Registry census pin: every operation is registered in SupraReg with its
schema; the census fails on an unregistered operation, a registered
operation with no generated door, or a door with no registration.
(2) Generation parity pin: API door, MCP door, catalogue, OpenAPI, client
types, and UX sections generate from the one schema; regeneration diff,
hand-edited generated output, a missing door, or a name breaking
`api_<slug>_<operation>`/`mcp_<slug>_<operation>` fails.
(3) Typed-schema pin: no `looseObject`, no untyped row, no document-only
schema — schemas enforce at the door.
(4) Direct-consumption pin: the solution's import graph and runtime config
fail on DO binding/class/storage reference, legacy `/api/` path outside
`/api/v2/`, `PlatformCommandRegistry` import or registration, hand `fetch`
in UX, MCP client in browser, intermediary bridge/dispatch/hop module;
SupraFlo workflow submission and the Worker cron fire handler pass — they
are the execution and timing machinery.
(5) Persona pin: every surface, section, and operation carries exactly one
audience; consumer composition contains no machinery section; the
role-to-audience mapping and PDP sequence are test-proved per principal
kind. (6) Timing pin: schedules arm only as D1 rows, fire only from the
Worker cron handler, claim exactly once, and advance by the declared
misfire policy; a DO alarm in the timing path fails. (7) Payment seam pin:
every operation declares a SupraSku product or `free`; the entitlement and
SupraPay gate evaluate at the door for every caller kind; a charge path
outside the seam fails. (8) Envelope pin: every failure answers in the one
error/refusal envelope with the uniform status mapping; latest and history
share the one record shape. (9) Zero-caller proof: legacy
routes/handlers/commands/surfaces retired in the same PR
deprecate→archive (path-mirrored, ledger-recorded) only with grep-proved
zero callers both directions; a remaining caller fails; surface replacement
(StockHub -> EquityHub) proves section-for-section equivalence by census
before the legacy surface exits. (10) Planted-violation proof: each pin
ships with a planted violation test proving it bites — a gate that has
never failed is not evidence. (11) Preflight + Policy Gate: the pins run
in `npm run preflight` before push and in CI required checks
(suprahub-SW-21); Tier 1 is the full gate on exact PR body/title/labels;
rendered verification in the non-cloud browser where a live surface
exists, with expected-versus-actual counts; merged is stated split from
deployed, and cron trigger state is declared configuration.
(12) §15 close-out as in Evidence above. First application:
`tests/screener_direct_doors_7838.test.ts` (#7838). Added 2026-12-17
(owner direction, #7838).
Composition design: [`../architecture/solution/suprahub-solution.md`](../architecture/solution/suprahub-solution.md).

| SW-21 | suprares-SW-5 | Failed-load-is-never-an-empty-state way |
| SW-22 | suprares-SW-6 | One-implementation-irrespective-of-dispatch-mode way |
| SW-23 | suprares-SW-7 | Run-ledger-as-the-one-record way |
| SW-24 | suprares-SW-8 | Thin-agent way |
| SW-25 | suprares-SW-9 | Copilot way |
| SW-26 | suprares-SW-10 | Autopilot way |
| SW-27 | suprares-SW-11 | Loop way |
| SW-28 | suprares-SW-12 | One-loop-two-modes way |
| SW-29 | suprares-SW-13 | RSI self-learning way |
| SW-30 | suprares-SW-14 | Engine-improvement way |
| SW-31 | suprares-SW-15 | Definition-as-data way |
| SW-32 | suprares-SW-16 | Idempotent-start way |
| SW-33 | suprares-SW-17 | Sync-await way |
| SW-34 | suprares-SW-18 | One-workflow way |
| SW-35 | suprares-SW-19 | Merge-into-the-engine way |
| SW-36 | suprares-SW-20 | Two-questions-plus-singularity way |
| SW-37 | suprares-SW-21 | D1 read-back way |
| SW-38 | suprarec-SW-1 | Job-status way |
| SW-39 | suprarec-SW-2 | One-confirmation-store way |
| SW-40 | supravia-SW-2 | API and MCP generation way |
| SW-41 | supravia-SW-3 | Route-building way |
| SW-42 | supravia-SW-4 | API adapter way |
| SW-43 | suprahub-SW-1 | Singular responsibility and implementation way |
| SW-44 | suprahub-SW-2 | The isolate way |
| SW-45 | suprahub-SW-3 | The consume way |
| SW-46 | supraflo-SW-5 | The compose way |
| SW-47 | suprahub-SW-4 | The unify way |
| SW-48 | supraflo-SW-6 | The reside way |
| SW-49 | supraexp-SW-1 | The conforming-surface way |
| SW-50 | suprahub-SW-5 | The one-way building way |
| SW-51 | supraflo-SW-7 | The deterministic way |
| SW-52 | suprapay-SW-2 | The metered way |
| SW-53 | suprasyn-SW-2 | The agentic way |
| SW-54 | supraaud-SW-1 | The coded-failure way |
| SW-55 | suprarec-SW-3 | The data-layer way |
| SW-56 | supraset-SW-1 | The resolution way |
| SW-57 | suprasec-SW-1 | The identity way |
| SW-58 | supraexp-SW-2 | The client-to-server communication way |
| SW-59 | suprapub-SW-1 | The delivery way |
| SW-60 | suprapub-SW-2 | The channel way |
| SW-61 | suprahub-SW-6 | The AOP-by-default way |
| SW-62 | suprahub-SW-7 | The split-on-touch way |
| SW-63 | suprahub-SW-8 | The move-on-touch way |
| SW-64 | suprahub-SW-9 | The capability-maintenance way |
| SW-65 | suprahub-SW-10 | The one-way verifying way |
| SW-66 | suprahub-SW-11 | The one-way releasing way |
| SW-67 | suprahub-SW-12 | The one-way fixing way |
| SW-68 | suprahub-SW-13 | The one-way deciding way |
| SW-69 | suprahub-SW-14 | The one-way measuring way |
| SW-70 | suprahub-SW-15 | The agent-independence way |
| SW-71 | suprahub-SW-16 | The deterministic-first way |
| SW-72 | suprahub-SW-17 | The thin-agent way |
| SW-73 | suprahub-SW-18 | The dependence-direction way |
| SW-74 | suprahub-SW-19 | The RSI governed loop way |
| SW-75 | suprahub-SW-20 | The fleet coordination way |
| SW-76 | suprahub-SW-21 | The quality way |
| SW-77 | suprahub-SW-22 | The direct full-stack generated way |
| SW-78 | suprahub-SW-23 | The pin-discipline way |

### The pin-discipline way (suprahub-SW-23)

**Pattern:** a pin proves an invariant, never a snapshot. Every pin/census
derives its expected set from the one source of truth — the SupraReg
catalogue, the capability registry, `config/pin-registry.json`, or the
capability home itself — generated at test time, never a hand-maintained
count, list, or path table copied into the test. The assertion states the
invariant (exactly one implementation/home/door; zero occurrences outside
the owning home; every catalogue entry resolves) so adding a legitimate
entry through the source passes without editing the pin, and a second
parallel path fails by construction. A pin that must be edited for every
legitimate change is drift: fix the pin to derive, in the same PR.
**Intent:** end recurring pin-fix churn — pins fail only on real design
violations, never on stale numbers.
**Determinism:** deterministic — expected set is a pure function of the
catalogue/registry/home; same source, same verdict.
**Dispatch:** triggered (PR/merge-group) + manual (Tier 1 local).
**Residency:** R2 workflow (CI) + R1 sync-host (local before push).
**Exec mode:** full pin + census set locally before every push
(`npm run preflight`, suprahub-SW-21), not only affected subsets; census
and ratchet suites live in the full suite, so a change adding counted
sites runs them locally too.
**Attendance:** unattended in CI; attended diagnosis on failure.
**Evidence:** preflight/pin run naming suites and counts, pin-registry
entry for every pin/census, PR naming the invariant each new pin proves.
**Enforcement:** Policy Gate check (n) (`scripts/ci/policy_gate.py`,
run by CI and by `npm run preflight`) rejects added literal-count
pins (>=2) and hand-maintained expected lists in pin/census suites
and new census suites showing no derivation, unless the file names
its fixed source with a `pin-source:` marker; pin-registry catalogue
test enforces every pin/census is registered with triggers; existing
literal pins ratchet out on touch; **a pin failure is a design question first** — diagnose
whether code or pin contradicts the agreed design, fix the wrong side,
never flip a pin to match behavior contradicting the design for CI green
(suprahub-SW-1/SW-12). Implementation fact: pin registry, preflight, and Policy Gate
check (n) with proving tests in `tests/policy_gate_guards.test.ts`.

## 3. Per-capability ways

| Capability | Way it contributes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SupraVia   | Door ways: explicit API route, mesh door, chat/MCP door, schedule door, event door.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| SupraWho   | Context ways: direct, delegated/narrowed, service, observed vs enforced where staged.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| SupraTik   | Time ways: cron, interval, Run-now triggered, paused schedule. One-scheduler way (supratik-SW-1): the only scheduling capability, a service, census-gated. Sourced-creation way (supratik-SW-2): one creation path, recorded source, refusal without one. D1-store way (supratik-SW-3): D1 only behind the port, fail closed, no fallback. Portable-engine way (supratik-SW-4): tick engine behind ports, host a thin replaceable adapter. Barrel way (supratik-SW-5): `@supra/tik` only, alias + registry + pin in agreement.                                                                                                                                                                                                                                                                                                                                                                                                                       |
| SupraDoc   | Generation ways: screener report (supradoc-SW-1), build, consume, optimize (supradoc-SW-2), generation build (supradoc-SW-3), generation optimize (supradoc-SW-4), generation consume (supradoc-SW-5) — one parameterized engine, type + format as data, consumers call the port only. Defined in [`supraways/supradoc-supraway.md`](supraways/supradoc-supraway.md).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| SupraRSI   | Agentic ways: build (suprarsi-SW-1), optimize (suprarsi-SW-2), consume (suprarsi-SW-3) — one agentic lifecycle, registered tools/channels/MCP servers, model access by configuration, metered budgets. Defined in [`supraways/suprarsi-supraway.md`](supraways/suprarsi-supraway.md).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| SupraQue   | Signal ways: event trigger, stage event, queue/DLQ carriage.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| SupraFlo   | Execution ways: residency, exec-mode axes, lifecycle controls, replay/resume/re-run.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| SupraSet   | Value ways: settings/env/default resolution, named refusal on missing config.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| SupraReg   | Selection ways: catalogue/spec/vocabulary/picker resolution by canonical id. One-schema generation: MCP `inputSchema` and the API spec derived from the same zod schemas (#7055); the explorer catalogue is a generated view of the spec (#7056).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| SupraRec   | Evidence ways: checkpointed stage record, stamped run detail, malformed-row refusal.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| SupraPub   | Publishing ways: delivered, failed, not-configured, already-delivered, named skip. Delivery way (suprapub-SW-1): one exactly-once delivery path through SupraPub only. Channel way (suprapub-SW-2): channels are adapters behind the one transport port.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| SupraPay   | Money ways: approved-price charge, coverage, budget refusal, replacement credit, saga compensation.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| SupraExp   | Human ways over the same doors — defined in [`supraways/supraexp-supraway.md`](supraways/supraexp-supraway.md) (reference thin-way example).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| SupraLin   | Trace ways: lineage/observability/audit trace over SupraRec records.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| SupraAud   | Audit ways: coded-failure way (supraaud-SW-1) — every failure a coded outcome from the one catalog; the ledger record carrying code, tenant, user, selected broker, run and trace id.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| SupraWay   | The catalogue itself: One-Way Building way (suprahub-SW-5) — one canonical implementation per slot, enforced by the register; the families and the doctrine (§§6–7); the deterministic way (supraflo-SW-7), the metered way (suprapay-SW-2), the agentic way (suprasyn-SW-2), the coded-failure way (supraaud-SW-1), the data-layer way (suprarec-SW-3), the resolution way (supraset-SW-1), the identity way (suprasec-SW-1), the client-to-server communication way (supraexp-SW-2), the AOP-by-default way (suprahub-SW-6), the One-Way family ways (suprahub-SW-10…suprahub-SW-14), the agentic-platform ways (suprahub-SW-15…suprahub-SW-20: agent-independence, deterministic-first, thin-agent, dependence-direction, RSI governed loop, fleet coordination), and the quality way (suprahub-SW-21: mirrored capability test suites, affected-test PR runs, nightly full suite). Cross-cutting series: suprahub-SW-1…suprahub-SW-21 (21 ways). |

## 4. Approval and implementation state

**Approved ways with mechanisms on main:** deterministic/non-deterministic
screen door modes, five dispatch modes, run kinds, attended/unattended money
gate distinction, R1/R2/R3 residencies, JobExecutionMode axes, agent-backed
stage guard, paid/saga compositions, the replacement way (supraflo-SW-4: move a
deterministic call to its one registered home, delete the old path, pin the
move with the gate test), one-schema API/MCP generation (#7055, #6439), the
route-building way (#7056, #6439), and
SupraRec evidence fields. **#1024 P2 landed:** the API adapter way
(one Hono adapter, framework-free contract handlers, auth resolved
once, bodies validated from zod, spec merged from the adapter's
chanfana document, no handler imports the framework, no fallback to
the old router). **#7131
landed:** residency-agnostic code (directive + ports, proven on R2), full
deps with no `as never` (rule + #7007 precedent), one implementation
irrespective of dispatch mode, the run ledger as the one record (D1
`job_run_records`, DO table frozen), the thin-agent way, the Copilot way
(assisted loop; general HITL stage type still open), the engine-improvement
way, definition-as-data, the idempotent-start way, the one-workflow way, the
merge-into-the-engine way, and the two-questions-plus-singularity gate.

**Approved ways with defined mechanisms, implementation in progress:**
every way below is approved and its enforcement mechanism is defined;
the fact line names what remains to build and its owning issue.

- General SupraFlo HITL stage type (#6844): pattern — a human-approval
  stage any job definition can declare, suspending the run until the
  approval record lands in SupraRec. Enforcement (defined): the stage
  type registers in SupraReg; a pin test fails on a job definition that
  hand-rolls an approval wait outside the stage type. Build: #6844.
- Exec-mode combinatorial conformance (#6910): pattern — every declared
  exec-mode axis combination behaves per its definition. Enforcement
  (defined): a conformance pin enumerates the axis combinations from the
  job-definition schema and fails on an untested combination. Build: #6910.
- Payment/saga one-engine stage adoption (#3554/#3555): pattern —
  payment and saga flows run as stages on the one engine (supraflo-SW-5).
  Enforcement (defined): census pin fails on a payment/saga host outside
  the engine. Build: #3554/#3555.
- Context/dependency-bundle consolidation (#6998) and configuration
  consolidation (#6899): pattern — one context bundle, one config path
  (suprahub-SW-4, supraset-SW-1). Enforcement: census pins over context/config homes.
  Build: #6998, #6899.
- Catalogue-to-D1 UX stage editing (#6897): pattern — stage definitions
  edited through the catalogue surface, stored in D1, versioned in
  SupraReg. Enforcement (defined): pin test fails on a stage edit path
  that bypasses the catalogue. Build: #6897.
- One-Way Building (suprahub-SW-5): register (S2) and workflow wiring (S3)
  defined in §11; build under epic #7048.
- One-Way family ways (suprahub-SW-10…suprahub-SW-14) and agentic-platform
  ways (suprahub-SW-15…suprahub-SW-20): patterns and enforcement defined in
  §2; census pins and Policy Gate checks build under epic #7048, with #5828
  as the first applying change for suprahub-SW-15…suprahub-SW-20.
- Deterministic (supraflo-SW-7), metered (suprapay-SW-2), agentic (suprasyn-SW-2): mechanisms
  defined in their entries; remaining DO removal under #7378.
- #7131 ways: failed-load-is-never-an-empty-state (error notice +
  Refresh on main in `JobsPanel.tsx`; suppressing the empty state on
  failed load builds under #7131), Autopilot, loop, one-loop-two-modes,
  RSI self-learning, and sync-await for pipeline runs (discrete-job
  precedent on main; pipeline adoption under #7131). Each is approved
  with its pattern in §2; implementation state is per the owning issue.

## 5. W answers

SupraWay answers **How**. It is single-W by design: it catalogues the how of
working while SupraFlo executes, SupraTik times, SupraVia admits, SupraWho
carries identity, SupraSet resolves values, SupraReg registers selections, and
SupraRec records the way that ran.

## 6. Qualification — the families

Every way carries a family qualifier — `Agentic <Family>` — so that when
other process types arrive (operational, financial, billing, …) they are
distinguishable at a glance. The qualifier names the DOMAIN the way serves.
"Agentic" is the shared prefix on every family: every process here is
executed by agents under deterministic enforcement.

The taxonomy is two-axis: **Domain × Execution mode**. The family axis is
the domain (what the way operates on, what outcome it produces); the
"Agentic" axis is the mode of execution (agents act within guardrails,
humans own strategy, policy, and approval of material/irreversible
actions). Governance sits ABOVE the families, common to all of them — it
is never a family of its own.

Families named so far:

- **Agentic DevOps** — building and delivering the system (SDLC). First
  way: One-Way Building (suprahub-SW-5, §2).
- **Agentic FinOps** — money: billing, budgets, cost, payments. Way:
  the metered way (suprapay-SW-2) — coverage checked in D1 before serving, meter
  write before work, named refusal on missing coverage. Enforcement:
  the D1 coverage gate and usage-events write in the serving path.
- **Agentic SecOps** — security operations. Way: the identity way
  (suprasec-SW-1) with the coded-failure way (supraaud-SW-1) — authenticate once,
  authorize at the door, stamp the actor, every failure a coded outcome.
  Enforcement: door auth modes, SupraWho context, boundary pins.
- **AgentOps** — operating the agent fleet itself in production. No
  "Agentic" prefix: "Agent" is already the qualifier, and "Agentic
  AgentOps" would be redundant. Way: the agentic way (suprasyn-SW-2) operated
  under the one-way measuring way (suprahub-SW-14, §2) — agent runs observed, evaluated, and
  costed from SupraRec records. Enforcement: run-ledger records per
  agent turn plus the drift/outcome inventory (suprahub-SW-14).

Nesting: this doc lists families; each family lists its ways; each way
carries the seven SupraWay fields (§1). One-Way Building is the first way
under Agentic DevOps.

**AgentOps — where it sits.** AgentOps is the discipline of operating AI
agents in production: observability of agent runs, evaluation,
cost/latency, guardrails, incident response for agents, agent lifecycle.
It is industry practice, not a standard — no ISO/ITIL framework defines
it. It is NOT Agentic DevOps. The distinction is the object: Agentic
DevOps = agents BUILD the system (the system is the object). AgentOps =
the agents ARE the operated thing (the agent fleet is the object). One
builds, the other runs. "DevOps for agents" (building agent software) is
Agentic DevOps's scope; "operating agents" is AgentOps's. In the
qualified taxonomy AgentOps is a sibling family under operations.

## 7. Governing doctrine (deduplicated)

The platform improvement doctrine (Ceos, 2026-11-23) and the doctrine
Ceos sent 2026-12-01 are the same doctrine, stated twice. This section is
the single merged statement, keeping only what the 2026-12-01 message
added. Where a rule already exists in the repo it is cited; where it is
new it is stated as a rule to be written into the standards ("improve
those standards where necessary").

### 7.1 Rank, map, analyze — then build

- Rank every platform improvement by business value, technical effort,
  risk reduction, and user impact.
- Map each optimization through reuse / enhancement / consolidation to the
  existing workflows, efficiencies, or outcomes it unlocks for end users.
- Architectural gap analysis per change: systemic bottlenecks, scalability
  limitations, maintainability concerns, platform maturity.
- Every change names what it enables for the user/system: what will be
  reused, optimized, enhanced, consolidated, standardized, and deprecated
  — in SupraStack and/or outside it.
- Define a use-case for any change. We optimize SupraStack; we are not
  building anything new.

### 7.2 No one-off changes

- A change must be platform-wide AND must reuse / optimize / enhance /
  consolidate existing code/issues before writing new code/issues.
- One RCA per set of related changes.
- Define once, implement once, one of everything across full-stack and
  platform-wide, consistently and uniformly, with end-to-end resilience,
  reliability, and security.
- One engine, one scheduler, one ledger, one code base, one of everything.
  Don't duplicate anything — reuse first before writing new code. (Ledger
  = SupraRec: the run/stage record contract, supralab.md §2.)
- Every capability broker- and provider-neutral, on one engine, one
  scheduler, one ledger, with no parallel implementations.
- Reuse, converge, harmonize, consolidate, optimize.
- Consolidation / deprecation / convergence must be lossless/additive with
  full coverage.

### 7.3 Architecture rules (execution shape)

- DO for think-agent code only. All code — MCPs, APIs, services, data
  layer, security layer, etc. — must be outside the DO host. (Consistent
  with ADD.md: PortThink = reasoning only; deterministic work lives in
  Worker services/Workflows.)
- DO for agentic / RSI / ASI / reasoning tasks only. Workers for all
  deterministic tasks.
- D1 as the primary datastore for agentic and deterministic work.
- SDKAlarms as the primary scheduling mechanism (SupraTik; ADR 0030).
- Orchestrator with no responsibility other than orchestration.
- Agent-as-a-tool as the primary agentic coordination mechanism.

### 7.4 Delivery mechanics

- PRs merge automatically through auto-merge and the merge queue.
- Fix failing PRs through the browser (GitHub.dev or GitHub.com) when
  possible and/or applicable.
- Add a comment to code with the issue# for every change.
- All issues must identify which SupraStack capability will be
  built/optimized.

### 7.5 Where things live in GitHub (locate and comply)

- Plans: `docs/plans/` — executive-ready roadmap grouping improvements
  into short-, medium-, and long-term initiatives.
- Design: `docs/architecture/solution` — multi-agent, everything
  externalized, configurable, manageable through UX/Chat with full
  lifecycle.
- Architecture change: `docs/architecture/adr/`.
- Surveys/research: `docs/architecture/survey`.
- Code: per `gitops.md`, `standards.md` (GoF, SOLID, GRASP, 15-factor,
  AOP, OTEL), full stack (UX, Chat, Service layer, API layer, MCP layer,
  Data layer), `docs/architecture/domains/code`.
- SupraStack updates: `docs/supra/`.

(All paths verified to exist 2026-12-01. The investment platform already
lives in `docs/supra/hubs/README.md` — CIO, Investment and portfolio
platform; CFO row covers FinOps and investment appraisal. The
platform-plan already lives in
`docs/architecture/domains/agentic/agents-workflows-schedules-queues-platforms-lifecycle.md`
— 2,129 lines, the target architecture.)

### 7.6 Plan contents

Every plan includes: (1) benefits delivered, (2) risks eliminated, (3)
resources optimized, (4) user-journey (lifecycle) improvements, (5)
measurable success criteria — KPIs, adoption metrics, performance targets
per enhancement.

### 7.7 Compliance

- Industry standards, best practices, approaches: design by contract,
  design thinking, systems thinking, etc.
- Tech stack: libraries first before custom code (`docs/architecture/foundations/technology`).
- Architectural layers: platform-first, agentic first, workflow first, UX
  first, ADD.md, multi-tenant, etc.
- Design: components, services, API, MCP, UX, chat/agents, webhooks.
- Security model: security first — IAAA, RBAC, TBAC, etc.
- Coding standards: always rebase onto latest main; no hard coding —
  always externalized and configurable defaults/parameters; reuse-first;
  each SupraStack capability independently deployable on its own worker
  and/or docker.
- Performance: efficient sub-second response in both sync and async modes.
- Operational excellence: anomalies discovered/resolved to ensure
  consistency across the platform.
- Platform improvements / enhancements / optimizations / consolidation:
  one of everything, `hubs/README.md`, `docs/supra`.

## 8. How SupraStack gets improved

This section consolidates the improvement plan in one place: the doctrine,
the mechanism that enforces it, and the work order Ceos has directed.
Detail lives in the docs linked here; this section states the plan, it
does not copy it.

### 8.1 The doctrine

The doctrine in one paragraph (Ceos, 2026-12-06 — quoted verbatim; the
full deduplicated statement is §7 above):

> we optimize SupraStack, we don't build anything new. Every improvement ranks by business value, effort, risk reduction, and user impact, and every change has to be platform-wide — reuse, enhance, or consolidate what exists before writing anything new, with one RCA per set of related changes and one of everything: one engine, one scheduler, one ledger, one registry, one config.

### 8.2 The mechanism — enforced by construction

Improvement sticks because it is enforced by construction, not by rules
people remember:

- **One-Way register** — one canonical implementation per slot; the
  census test fails the build on a duplicate. A second implementation
  cannot land; it is caught by the test, not by review. Slices and
  register design: §11 below; program record:
  `~/workspace/docs/cfagent-one-way-program.md` (retired by this
  consolidation; its content is §11 below).
- **SupraWay supraexp-SW-1 with the §8 page-touch checklist as its
  verification** — every surface a person sees renders conforming, and
  the checklist is what proves it. The way is catalogued in
  [`suprahub.md`](suprahub.md) §11 (supraexp-SW-1); the checklist lives at §8 of
  `docs/architecture/domains/UX/consistent-ux-standards-and-patterns.md`.
  Change pack:
  `~/workspace/docs/cfagent-supraway-numbering-and-conforming-surface.md`
  (issue #7266, PR #7269).
- **Pins travel with the change they guard** — a change that alters a
  pinned surface updates the corresponding pin in the same PR (gitops §7
  same-PR pin rule). A pin updated later, in a cleanup PR, means the
  surface changed unpinned.

### 8.3 The work order

The queue Ceos has directed, in order:

1. **Finish PR #7269** — SupraWay numbering suprares-SW-3…supraexp-SW-1 + supraexp-SW-1 + §8
   checklist (issue #7266).
2. **The #3695 UX completion program** — checklist definition done via
   #7266; gate automation last. Ledger:
   `~/workspace/docs/cfagent-3695-completion-ledger.md`.
3. **One-Way S2** — register JSON + doc + drift/census tests; waits on
   Ceos's go. Slices: §11 below.
4. **The November 29 blanket-go list** — in the order Ceos gave it.

Technical direction underneath it all: D1 as the primary datastore, DOs
for think-agent code only, Workers for deterministic work (architecture
rules: §7.3 above).

## 9. Framework survey findings

Survey conducted 2026-12-01 (frameworks only, not a codebase survey).
Full findings: the page "Framework Process Taxonomy — Findings" (artifact
`framework-process-taxonomy-findings`, kept under the One-Way program
goal); full report at
`~/workspace/research_notes/framework-process-taxonomy-agentic-famil-20261202-0408/report.md`.
Its repo home, when it lands in the repo, is `docs/architecture/survey/`
(per §7.5). This section summarizes; it does not copy the report.

**Verdict.** No major framework uses "Agentic DevOps", "Agentic FinOps",
"Agentic SecOps" or "Agentic BizOps" as a standard term, and none
prescribes a "<Qualifier> <Family>" naming pattern. Those phrases appear
since ~2025–2026 in vendor and practitioner blogs as emerging industry
usage, not in ISO, NIST, ITIL, COBIT, TOGAF, CMMI or CSA documents. The
underlying unqualified families ARE established: DevOps, FinOps (FinOps
Foundation, 2026 framework), SecOps and BizOps/DataOps are each defined by
a distinct asset/outcome (code delivery, technology spend, security
operations, business operations / data pipelines), and that domain-by-asset
distinction is exactly how the frameworks classify work. A qualified
"Agentic <Family>" taxonomy is therefore consistent in structure
(qualifier = mode of execution, family = domain of work), provided
"Agentic" is defined strictly as agents acting within guardrails with
humans owning policy/approval, and each family is scoped to its
established processes.

**How the frameworks group processes.**

| Framework            | Grouping                                                                                            |
| -------------------- | --------------------------------------------------------------------------------------------------- |
| ISO 9001             | No prescribed taxonomy; Harmonized Structure cl. 4–10 + PDCA; practitioner COP/SP/MP convention.    |
| ISO/IEC 20000-1:2018 | cl. 8 in 8.1–8.7.                                                                                   |
| ISO/IEC 27001:2022   | Annex A, 93 controls, 4 themes (Org 37 / People 8 / Physical 14 / Tech 34).                         |
| ISO/IEC 42001:2023   | cl. 4–10 + Annex A, 38 controls in 9 objectives A.2–A.10; A.6 life cycle largest.                   |
| ITIL 4               | Service Value System; 6-activity value chain; 34 practices (14 general / 17 service / 3 technical). |
| TOGAF                | ADM Preliminary + phases A–H; Requirements Management central.                                      |
| COBIT 2019           | 40 objectives: EDM 5 governance + APO 14 / BAI 11 / DSS 6 / MEA 4 management.                       |
| CMMI 2.0             | 4 Category Areas (Doing / Managing / Enabling / Improving), 12 Capability Areas, 25 Practice Areas. |
| NIST CSF 2.0         | 6 Functions, 22 Categories, 106 Subcategories.                                                      |
| NIST AI RMF 1.0      | Govern / Map / Measure / Manage (6 / 5 / 4 / 4 categories).                                         |
| CSA CCM v4.1         | 17 domains, 207 controls (v4.0: 197).                                                               |
| APQC PCF (reference) | 13 categories; 1–6 operating, 7–13 management/support; verb+object naming.                          |

**Where financial/cost processes sit.** Never a top-level family — always
a management/support process: COBIT APO06 Managed budget and costs, ITIL
Service financial management, ISO 20000 8.4 Supply & demand (budgeting &
accounting), APQC 9.0 Manage Financial Resources, FinOps Invoicing &
Chargeback. Billing/chargeback appears only in ITIL, COBIT APO06
evidence, ISO 20000 8.4 and FinOps. Consequence: if Agentic DevOps also
"optimises cost", that is FinOps work performed inside a delivery value
stream — recorded as a FinOps capability invoked by DevOps, not as a
second cost family.

**What the frameworks say about AI/agents.** Only ISO 42001 and NIST AI
RMF govern AI as such (life cycle, impact assessment, TEVV, human
oversight, monitoring, decommissioning) — neither uses "agent/agentic".
ITIL 4 has no AI practice ("Optimize and automate" principle; AI mapped
into existing practices by secondary guidance; ITIL 5 announced Feb 2026
with explicit AI focus). COBIT has no AI objective; ISACA's Jan 2025 white
paper maps the existing 40 objectives across the AI life cycle. All other
frameworks are silent on agent-driven processes.

**Naming.** No "<Qualifier> <Family>" standard found. Closest guidance:
APQC verb+object families, mutually exclusive; Microsoft Dynamics
catalogue verb–noun / "This to That" naming; taxonomy hygiene (name by
work not tool, distinguish similar processes clearly). Recommendation:
treat "Agentic" as an execution-mode facet, family noun as primary key,
common governance layer above families.

**Contents per family (grounded in the frameworks, not invented).**

| Agentic family              | Domain home (framework anchor)                                                                                | Should contain                                                                                                                                                                                                                                                                                      | Must NOT contain / boundary                                                                                          |
| --------------------------- | ------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Agentic DevOps              | ITIL technical practices + release/change enablement + CMMI Doing + TOGAF build                               | Agent-planned/executed CI/CD, build/test, deployment, release, change-risk assessment, incident triage & remediation proposals, root-cause analysis, self-healing within guardrails; human approval for production changes                                                                          | Cost optimisation as a goal (→ FinOps); security sign-off as a goal (→ SecOps); architecture decisions (→ TOGAF B–D) |
| Agentic FinOps              | FinOps Foundation (Inform–Optimize–Operate) + COBIT APO06 + ITIL service financial management + ISO 20000 8.4 | Agent ingestion/allocation of cost & usage data, anomaly detection, forecasting/budgeting, rightsizing & idle removal, commitment sizing & purchase, showback/chargeback & invoicing, policy enforcement, unit-economics reporting; human approval for commitment purchases above threshold         | Software delivery itself (→ DevOps); general accounting/ERP (outside FinOps scope — FinOps is technology spend)      |
| Agentic SecOps              | NIST CSF Detect/Respond/Recover + ISO 27001 A.5/A.8 + COBIT DSS05/APO13 + CSA CCM LOG/SEF/TVM/IAM             | Agent alert triage, enrichment, threat hunting, investigation, containment proposals/execution within approval, incident documentation, vulnerability prioritisation, detection engineering                                                                                                         | Security governance/policy setting (→ EDM/Govern/A.5); secure development gates (→ DevSecOps/DevOps)                 |
| Agentic Business Operations | APQC 1.0/5.0/6.0/13.0 + COBIT APO/DSS06 + ITIL Engage/Plan                                                    | Agent execution of routine cross-functional business processes: case/request triage & routing, renewals & pricing-approval preparation, SLA monitoring, reporting follow-ups, vendor/partner coordination, status chase-downs — human approval for customer-facing, financial or irreversible steps | Any single domain's core work — BizOps orchestrates across them; it is not a catch-all                               |
| Agentic DataOps             | COBIT APO14 + ISO 42001 A.7 + CCM DSP                                                                         | Agent pipeline monitoring, data-quality checks, lineage/allocation, preparation & provenance for AI systems                                                                                                                                                                                         | Model training/deployment itself (→ MLOps)                                                                           |

**Survey basis and settled readings.** Full licensed texts were not read
(ISO/PeopleCert/ISACA texts are paywalled); clause-level claims rest on
official summaries and reputable secondary guides. The rule is settled:
a licensed copy is checked before clause numbers are cited in a formal
catalogue. The family name is **Agentic Business Operations** (the
attested form; "BizOps" is not coined). ITIL 4's 34-practice grouping is
the catalogue basis until ITIL 5 publishes its practice list, at which
point the grouping is re-derived in the same change that adopts it. CCM
v4.1 (207 controls) is the current reading; v4.0 (197) is superseded.
CMMI practice-area lists are read per model view, as surveyed. ISO
9001:2026 was published 16 Sep 2026, replacing 9001:2015.

## 10. Baseline and measures

**Baseline (S1 seed audit, 2026-12-01, HEAD 95cd7ee3c).** 7 live
duplicate groups, 134 live duplicate instances: tab system 8, HTTP error
shape 90 files, header forwarding 1, Notice bypasses 24, SortHeader
copies 5, sort-logic copies 3, scroll-frame bypasses 3. Seed table
OW-01–OW-20. Findings:
`~/workspace/one-way-seed-audit-findings.md`.
Headline: the hand-rolled HTTP error shape is the biggest group (82
files, 912 lines); the header violation is exactly 1 site; 8 patterns
clean (context, scheduler, workflow engine, queues, toast, modal,
markdown, cards, feature flags). 10 open verifications for S2. Before
S1 the working baseline was: 2 live tab systems; 0 hunt outcome codes;
1 header-mutation class; silent-failure rendering in StockHub.

**Effectiveness measures (does it achieve the aim).**

- E1 Drift count — duplicates found by the inventory, trending to zero.
- E2 Detection time — from a duplicate landing on main to detection.
  Target: caught by CI in the same PR; if it escapes, caught by the drift
  inventory within 7 days. Baseline: the second tab system lived
  undetected until Ceos asked.
- E3 Register naming — % of PRs touching a registered slot that name the
  register entry. Target: 100%.
- E4 Coded outcomes — % of failures surfacing a coded outcome. Target:
  100%. Baseline: hunt 0%.
- E5 Repeat defects — zero second occurrences of the same defect class.

**Efficiency measures (does it achieve the aim cheaply).**

- F1 Slice time — filing → merged → §15 per slice. Target: each slice inside 7 days.
- F2 False positives — census-test false positives. Target: zero; every
  false positive filed and fixed in the same slice.
- F3 Builder overhead — gate rejections for a missing register entry,
  trending to zero as builders learn the step.

## 11. The One-Way Building programme

Programme epic #7048. One-Way Building (suprahub-SW-5, §2) is the first way
under Agentic DevOps; this section is its execution record — objective,
measures, slices, register design, sequencing, cadence. It does not
duplicate the definition: the first way, the qualified families, the
doctrine, the survey findings, the baseline, and the settled decisions live in
§§2 and 6–10 and §13 of this doc.

### 11.1 Objective

Every change to the platform is built the One-Way Building way: one
canonical implementation per slot, named in the issue and the PR, enforced
by a failing build — so no second implementation of anything registered can
land, and every failure surfaces a coded outcome.

### 11.2 Measures

Effectiveness: E1 drift count → 0 (baseline 2026-12-01: 134 live
instances in 7 groups, S1 audit) · E2 detection time (CI same-PR, else
drift inventory ≤ 7 days) · E3 register naming 100% · E4 coded outcomes
100% (hunt baseline 0%) · E5 zero repeat defects. Efficiency: F1 slice
time (target ≤ 7 days per slice) · F2 census false
positives 0 · F3 gate rejections for a missing register entry → 0.
(Full definitions in §10 above.)

### 11.3 Slices

- S1: Seed audit (#7049) — DONE 2026-12-01 22:54. Findings
  `~/workspace/one-way-seed-audit-findings.md` (335 lines): 7 live
  duplicate groups, 134 live instances; seed table OW-01–OW-20; 10 open
  verifications for S2.
- S2: Register JSON + doc + doc-vs-JSON drift test + census test. NEXT —
  file the issue when Ceos says go (no build for the program now).
- S3: Workflow wiring (gitops step, template field, gate literal).
- S4: Recipes + builder entry-point index.
- S5: Workerd test capability + rule.
- S6: Drift inventory job + measure.
- Then: the other ways (Verifying suprahub-SW-10, Releasing suprahub-SW-11,
  Fixing suprahub-SW-12, Deciding suprahub-SW-13, Measuring suprahub-SW-14),
  one enforcement slice each; definitions are in §2, pointer table in §11.4.

Register design (Ceos's directives): ONE JSON
(`tests/one_way_register.json`) as source of truth — layer/capability are
fields, not files; prose doc `docs/architecture/enterprise/one-way-register.md`
beside ADD.md; test asserts doc table matches JSON. Platform-wide AND
aligned with `docs/supra/`: every entry tagged by capability (one of the
fifteen, or `platform`); `docs/supra/` remains the single authority for
what capabilities are — the register never redefines one; drift check
asserts entry capability names against supralab.md §2. Enforcement:
census test in Tier 1 + CI shards; Policy Gate literal naming the entry
reused; new one-way registers entry + test in the same PR; scheduled
drift inventory.

### 11.4 The six One-Way ways — pointer table

Count: **6 One-Way family ways, all approved, all defined with pattern and enforcement in §2.** This section is the pointer table; the definitions live in §2 in uniform shape. Implementation state is stated per way in its §2 entry as fact; it is not ambiguity.

| Way               | Number         | Family          | Definition | Intent (one line)                                                                                  |
| ----------------- | -------------- | --------------- | ---------- | -------------------------------------------------------------------------------------------------- |
| One-Way Building  | suprahub-SW-5  | Agentic DevOps  | §2         | Build the system: one canonical implementation per slot.                                           |
| One-Way Verifying | suprahub-SW-10 | Agentic DevOps  | §2         | Prove done: live verification, §15, §18.2, post-deploy QA.                                         |
| One-Way Releasing | suprahub-SW-11 | Agentic DevOps  | §2         | Release: merge queue, merge windows, deploy, rollout/rollback.                                     |
| One-Way Fixing    | suprahub-SW-12 | Agentic DevOps  | §2         | Fix failures: diagnose with evidence, fix forward, one RCA per set, never "blocked / awaiting CI". |
| One-Way Deciding  | suprahub-SW-13 | Platform-shared | §2         | Decide: owner's go/hold, the lanes, pending calls, discuss-first halts.                            |
| One-Way Measuring | suprahub-SW-14 | Platform-shared | §2         | Know health: drift inventory, outcome ledgers, audits.                                             |

Deciding (suprahub-SW-13) and Measuring (suprahub-SW-14) are platform-shared: they serve every family (a go/hold governs any family's work; drift and outcomes are read across families), so they sit at platform level, not under DevOps.

The run ways SupraWay already catalogues (deterministic/non-deterministic screen, dispatch, residency, exec-mode, agent-backed/HITL, paid/saga) are separate; they are not in this count. The agentic-platform ways suprahub-SW-15…suprahub-SW-20 are likewise separate cross-cutting ways defined in §2; they are not in this count.

### 11.5 Sequencing

The ways are defined in §2 (pointer table §11.4); the programme now builds their
mechanisms slice by slice under epic #7048. Process first: the hunt +
stock-hub build (#7047) follows the process — it is the first consumer,
not a parallel build. The tab standard (#7046: Autopilot's Tabs primitive
as the one tab system) is the first Building enforcement consumer. One
slice at a time; program review when each slice closes (§15); drift
inventory report per run; measures updated in the ledger each close.

### 11.6 Cadence

One slice at a time; program review when each slice closes (§15); drift
inventory report per run; measures updated in the ledger each close.
Ledger: `~/workspace/docs/cfagent-one-way-program-ledger.md`. Tracking
goal: `goal_d87def5813b7`. Epic: #7048.

## 12. Family homes

The family set is settled: Agentic DevOps, Agentic FinOps, Agentic
SecOps, Agentic Business Operations, Agentic DataOps, and AgentOps (§6,
§9). Each family has its approved way or ways named in §6 and §2 (One-Way pointer table §11.4); a
family's ways live in this catalogue, and a new way joins by catalogue
entry with pattern and enforcement defined — the same bar every entry
here meets. Workspace files for the wider industry family
list are retired in favour of this catalogue: the catalogue is the one
home, and families without a way in SupraHub are not carried as
carried.

## 13. Settled decisions

Every decision is recorded here:

- **Agentic FinOps way:** the metered way (suprapay-SW-2), §6.
- **Agentic SecOps way:** the identity way (suprasec-SW-1) with the coded-failure
  way (supraaud-SW-1), §6.
- **AgentOps way:** the agentic way (suprasyn-SW-2) operated under the one-way
  measuring way (suprahub-SW-14, §2), §6.
- **One-Way Verifying / Releasing / Fixing / Deciding / Measuring:**
  numbered suprahub-SW-10…suprahub-SW-14, approved and defined with pattern
  and enforcement in §2; §11.4 is the pointer table.
- **Deciding / Measuring placement:** platform-shared (suprahub-SW-13,
  suprahub-SW-14), §2 and §11.4.
- **Agentic-platform ways:** agent-independence (suprahub-SW-15),
  deterministic-first (suprahub-SW-16), thin-agent (suprahub-SW-17),
  dependence-direction (suprahub-SW-18), RSI governed loop
  (suprahub-SW-19), and fleet coordination (suprahub-SW-20), defined in §2
  for #5828; cross-cutting series suprahub-SW-1…suprahub-SW-20 (20 ways).
- **Family name:** Agentic Business Operations, §9.
- **Register custodian and reviewer rule:** OrgHub stewards the
  catalogue and the register; a register change is reviewed by the hub
  owning the slot's capability, and the census test is the mechanical
  reviewer on every PR.
- **F1 target:** 7 days per slice (§10), measured filing → merged → §15.
- **Announcement:** process changes are announced in #agentic-org in the
  same change that lands them (start post before work, completion post
  with issue and PR numbers).
- **Family set:** Agentic DevOps, Agentic FinOps, Agentic SecOps,
  Agentic Business Operations, Agentic DataOps, AgentOps (§6, §9).
- **Survey readings:** licensed-copy rule, ITIL 4 grouping, CCM v4.1,
  CMMI per-view lists — settled in §9.

## 14. Sources and links

This doc links; it does not embed fragments. Repo paths are relative to
the cfagent repo root; workspace paths are relative to `~/workspace/`.
Paths named as workspace paths live in the workspace until they land in
the repo through the normal issue-and-PR route — they are named here, not
hyperlinked, because a hyperlink to a file that is not in the repo would
not resolve.

- This doc is the SupraWay catalogue (#7013) — the one home for the ways
  of working. Capability names: `docs/supra/supralab.md` §2. One ledger:
  SupraRec (`docs/supra/suprarec.md`). Engine: SupraFlo. Scheduler:
  SupraTik.
- Architecture: `docs/architecture/enterprise/ADD.md` (15-factor, AOP,
  OTEL, PortThink reasoning-only, D1). Delivery: `docs/agents/gitops.md`
  §22. Standards: `docs/architecture/domains/code/` + `standards.md` (GoF,
  SOLID, GRASP, 15-factor, AOP, OTEL).
- Platforms and gaps: `docs/supra/hubs/README.md` (investment
  platform: CIO row). Target architecture:
  `docs/architecture/domains/agentic/agents-workflows-schedules-queues-platforms-lifecycle.md`.
- Governance gaps: `archive/docs/agents/governance-checklist.md` (frameworks invoked ad
  hoc; G3/G5/G6 open). Tech stack: `docs/architecture/foundations/technology/` (libraries first).
- Framework survey: page "Framework Process Taxonomy — Findings"
  (artifact `framework-process-taxonomy-findings`, kept under the One-Way
  program goal); full report at
  `~/workspace/research_notes/framework-process-taxonomy-agentic-famil-20261202-0408/report.md`;
  repo home: `docs/architecture/survey/`.
- Seed audit: `~/workspace/one-way-seed-audit-findings.md` (S1, #7049).
- Merge-window protocol (Releasing fragment, created once, reused):
  `~/workspace/docs/cfagent-merge-window-protocol.md`.
- Family homes: §12 of this doc (the catalogue is the one home).
- Programme ledger:
  `~/workspace/docs/cfagent-one-way-program-ledger.md`;
  tracking goal `goal_d87def5813b7`; epic #7048; S1 #7049.
- SupraStack improvement plan (§8): #3695 completion ledger
  `~/workspace/docs/cfagent-3695-completion-ledger.md`;
  SupraWay numbering + supraexp-SW-1 change pack
  `~/workspace/docs/cfagent-supraway-numbering-and-conforming-surface.md`
  (issue #7266, PR #7269).
- Retired by this consolidation (marked retired, not deleted — each
  carries a note pointing here):
  `~/workspace/docs/agentic-ways-of-working.md` (the definition doc; its
  content is now §§1–14 of this doc) and
  `~/workspace/docs/cfagent-one-way-program.md` (the program record; its
  content is now §11).

## 15. Guideline coverage

Every standing guideline is covered by a way in this catalogue or by the
governing document named. Approved status applies to every row.

| Guideline                                                                     | Covered by                                                                                                                                                                                                                         | Enforcement                                                                                                                |
| ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Conformance, compliance, alignment                                            | §7.7 Compliance; conforming-surface way (supraexp-SW-1); ADD.md Standards conformance                                                                                                                                              | Policy Gate body checks; WCAG/template/neutrality gates named in supraexp-SW-1                                             |
| File/folder structure, flexible for renaming/reorg                            | Isolate (suprahub-SW-2), consume (suprahub-SW-3), move-on-touch (suprahub-SW-8); `src/supra/<capability>/` homes, one barrel, `@supra/*` alias map, SupraReg registry, ports-only consumption                                      | ESLint import-boundary rules; layout census pin (defined, suprahub-SW-8)                                                   |
| Libraries/frameworks over custom code                                         | §8 improvement doctrine, §9 framework survey; AOP-by-default (suprahub-SW-6) applies concerns through the framework                                                                                                                | Review against §9 findings; Policy Gate reuse-class line on every PR                                                       |
| V2 API/MCP/services, field-level zod, one schema                              | API and MCP generation (supravia-SW-2), route-building (supravia-SW-3), API adapter (supravia-SW-4)                                                                                                                                | One-schema generation pins (#7055/#7056); spec derived from zod schemas                                                    |
| Data layer Drizzle, schema single source of truth                             | Data-layer way (suprarec-SW-3): drizzle-kit generate only, never hand-written migrations, no row copies                                                                                                                            | Drizzle schema + externalized DDL/DML; migration reconciler; data-layer pins                                               |
| Get off DO; no deterministic code in agents/DOs                               | Reside (supraflo-SW-6), deterministic (supraflo-SW-7), agentic (suprasyn-SW-2)                                                                                                                                                     | DO boundary gate tests; run-record residency field                                                                         |
| Full-stack, platform-wide, permanent only                                     | Singular responsibility and implementation (suprahub-SW-1); §7.2 no one-off changes                                                                                                                                                | Governance gate singularity question; §15 report naming the one home and every surface touched                             |
| Deprecation in place, rename `.deprecated.ts`, never delete                   | gitops §22 (governing document); deprecation ledger `docs/architecture/planning/transition/deprecations.md`                                                                                                                        | Policy Gate no-deletion check (i) and deprecation completeness check (j)                                                   |
| One responsibility per class/file; line budget                                | Singular responsibility (suprahub-SW-1); split-on-touch (suprahub-SW-7)                                                                                                                                                            | File-size census pin (defined, suprahub-SW-7)                                                                              |
| Split-on-touch                                                                | suprahub-SW-7                                                                                                                                                                                                                      | File-size census pin + Policy Gate diff check (defined)                                                                    |
| Move-on-touch                                                                 | suprahub-SW-8                                                                                                                                                                                                                      | Layout census pin (defined)                                                                                                |
| Fleet first; regression first                                                 | §7 doctrine; one-way verifying (suprahub-SW-10) and fixing (suprahub-SW-12): regression analysis before any task; fleet coordination (suprahub-SW-20) through registry, ports, structured handoffs, and #agentic-org merge windows | Merge-window protocol; required CI checks; §15 evidence; register census (defined, suprahub-SW-20)                         |
| Agent-independence; deterministic API/MCP door first                          | Agent-independence way (suprahub-SW-15)                                                                                                                                                                                            | Door census pin + Policy Gate door naming (defined; build under #7048, first applied by #5828)                             |
| Deterministic model first, agentic layer over it                              | Deterministic-first way (suprahub-SW-16)                                                                                                                                                                                           | Policy Gate door-on-main check + census pin (defined; build under #7048, first applied by #5828)                           |
| Thin agents: judgment and delegation only                                     | Thin-agent way (suprahub-SW-17)                                                                                                                                                                                                    | Agent-resident table/logic census pin (defined; build under #7048, first applied by #5828)                                 |
| Agents depend on deterministic work, never the reverse                        | Dependence-direction way (suprahub-SW-18)                                                                                                                                                                                          | ESLint import-boundary rules + stage-dependency census pin (defined; build under #7048, first applied by #5828)            |
| RSI governed loop; independent evaluation; verified net benefit               | RSI governed loop way (suprahub-SW-19)                                                                                                                                                                                             | Policy Gate promotion fields + criteria-change census pin (defined; build under #7048)                                     |
| One capability, one owning lane; no duplication                               | Fleet coordination way (suprahub-SW-20); singular responsibility (suprahub-SW-1); one-way building (suprahub-SW-5)                                                                                                                 | Register census + registry owning-lane census pin (defined; build under #7048); lane labels and Policy Gate checks on main |
| ADD.md compliance (AOP, OTEL); no hardcoded values; externalized/configurable | AOP-by-default (suprahub-SW-6); resolution way (supraset-SW-1); ADD.md + `docs/architecture/standards/` (OTEL)                                                                                                                     | Policy Gate check (k) (defined); one config path through SupraSet; named refusal on missing config                         |
| Capability maintenance duties                                                 | Capability-maintenance way (suprahub-SW-9); current homes `docs/supra/<capability>.md`, `docs/architecture/solution/`, this catalogue                                                                                              | Policy Gate process-documentation check; capability-home census pin (defined)                                              |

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

| Product                                                        | Complete features                                                                                                                                                                                                                                                                                | Evidence                                                                                                                               |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| Deterministic screen way                                       | Default deterministic mode; unknown screenMode refusal; screenIntent without ND refusal; registered definition → SupraFlo stages → D1 checkpoints → SupraPub delivery                                                                                                                            | `src/agents/orchestrator/meshScreenDoor.ts`                                                                                            |
| Non-deterministic screen way                                   | `screenMode: "non-deterministic"`; required non-blank `screenIntent`; deployment gate; `nd_mode_unavailable` refusal; no silent deterministic downgrade                                                                                                                                          | `meshScreenDoor.ts`, chat-screening-doors skill                                                                                        |
| Dispatch ways                                                  | Triggers `scheduled`, `manual`, `triggered`, `copilot`, `autopilot`; run kinds `original`, `re-run`, `resume`, `replay`; attended `manual`/`triggered`; unattended `scheduled`/`copilot`/`autopilot`                                                                                             | `JOB_RUN_TRIGGERS`, `isAttendedTrigger`                                                                                                |
| Residency ways                                                 | R1 sync-host; R2 workflow target/preferred; R3 in-memory tests/ephemeral; R2-started work stays on R2                                                                                                                                                                                            | `supraflo.md` §2                                                                                                                       |
| Exec-mode ways                                                 | Concurrency `sequential`/`parallel`; pacing `batch`/`online`; delivery `sync`/`async`; shape `monolith`/`sharded`; durability `durable`/`in-memory`; online+sync refused; combinatorial conformance open                                                                                         | `JobExecutionMode`, #6910                                                                                                              |
| Stage-family ways                                              | Families `stock`, `options`, `trading`, `payment`, `saga`, `strategy`, `goal`, `jobs`; stage ids validated by family                                                                                                                                                                             | `STAGE_FAMILIES`                                                                                                                       |
| Agent-backed/HITL ways                                         | Agent-backed only when stage itself is agent; workflow steps do not call agent stubs; payment/saga/trade event waits landed in specific flows; general HITL stage type approved, mechanism defined (#6844)                                                                                       | #6699, #6844                                                                                                                           |
| Paid/saga ways                                                 | Paid door → SupraPay gate → SupraFlo run → SupraPub delivery; saga paid screener → journey approval → trade leg → compensation/outcome; one-engine adoption open                                                                                                                                 | #2041, #3554, #3555                                                                                                                    |
| Residency-agnostic code way (#7131)                            | Handlers depend on ports, not the host; same code on DO and/or Worker; residency is configuration; R2 preferred default                                                                                                                                                                          | `supraflo.md` §2, `createWorkflowPorts.ts`                                                                                             |
| Full-deps, no `as never` way (#7131)                           | Dispatcher passes full handler deps, typed; a cast hiding missing deps is forbidden; #7007 fix pattern                                                                                                                                                                                           | `workerSchedulesContext.ts`, #7007                                                                                                     |
| Failed-load-is-never-an-empty-state way (#7131)                | Failed load shows error + Retry, never empty-state text; error notice + Refresh landed, empty-state suppression on failed load open                                                                                                                                                              | `JobsPanel.tsx`                                                                                                                        |
| One-implementation-irrespective-of-dispatch-mode way (#7131)   | Manual/scheduled dispatch to the same pipeline on the same residency; `job:screener` on `JobPipelineWorkflow`                                                                                                                                                                                    | `screenDispatch.ts`, `cfWorkflowAdapter.ts`                                                                                            |
| Run-ledger-as-the-one-record way (#7131)                       | Run record in SupraRec D1 `job_run_records`; DO table frozen pre-cutover; #7131 does no migration/backfill                                                                                                                                                                                       | `jobRunRecordPorts.ts`, `suprarec.md`                                                                                                  |
| Thin-agent way (#7131)                                         | Agent owns the turn + improvement loop; delegates logic/data/execution; never executes domain logic itself                                                                                                                                                                                       | `j-stack-workflow-engine.md`, #6699                                                                                                    |
| Copilot way (#7131)                                            | Human-in-the-loop assisted; agent proposes, human approves consequential steps; loop pauses at decision points; via SupraExp                                                                                                                                                                     | `StockCopilotPanel.tsx`, #6844, #3661                                                                                                  |
| Autopilot way (#7131)                                          | Fully autonomous 24/7 within mandate and budget; humans approve only exceptions (money, orders, irreversible)                                                                                                                                                                                    | `suprahub.md` §16.2                                                                                                                    |
| Loop way (#7131)                                               | Loop is a named resumable entity; state running/paused/resumed, sessions, universe, strategy set in D1; resume continues, never restarts                                                                                                                                                         | — (no loop entity on main)                                                                                                             |
| One-loop-two-modes way (#7131)                                 | Copilot/Autopilot are modes of the same loop; mode is SupraSet configuration, switchable without changing logic/data                                                                                                                                                                             | — (depends on the loop way)                                                                                                            |
| RSI self-learning way (#7131)                                  | Outcomes in SupraRec, judged by SupraAud, evaluated by SupraSim; learning feeds strategy; improvement measured; loop never rewrites its own evaluation criteria                                                                                                                                  | `suprahub.md` §7, §12.3, §14.7                                                                                                         |
| Engine-improvement way (#7131)                                 | Fix lands in SupraFlo so all jobs benefit; screener is first consumer, not only one                                                                                                                                                                                                              | #6836, #6554, #7131                                                                                                                    |
| Definition-as-data way (#7131)                                 | Job is a registered definition in SupraReg; engine executes it; pipeline is config, not code                                                                                                                                                                                                     | `jobDefinitionCatalog.ts`                                                                                                              |
| Idempotent-start way (#7131)                                   | Same run id returns the same run; safe to retry; SupraFlo run contract for every job                                                                                                                                                                                                             | `cfWorkflowAdapter.ts`, `sagaLegPort.ts`                                                                                               |
| Sync-await way (#7131)                                         | Manual door awaits a workflow run synchronously and returns its result; fire-and-forget for scheduled doors; discrete-job precedent only                                                                                                                                                         | `discreteJobDispatch.ts`, #7131                                                                                                        |
| One-workflow way (#7131)                                       | One host per job; all doors dispatch to it                                                                                                                                                                                                                                                       | #6836, #7131                                                                                                                           |
| Merge-into-the-engine way (#7131)                              | Unifying implementations merges capabilities into the engine, lossless/additive; survivor carries the union                                                                                                                                                                                      | #6836, #7131                                                                                                                           |
| Two-questions-plus-singularity way (#7131)                     | Governance gate: (1) right platform (§10 Requirements); (2) platform right (SupraWays, §15 quality attributes); (3) singularity — exactly one of everything                                                                                                                                      | `supralab.md` §1, `suprahub.md` §10/§15                                                                                                |
| D1 read-back way (#7146)                                       | Completed run visible through the one D1 read path; R2-pointer bodies resolved before parsing; parent rows are runs, referenced child rows are shards                                                                                                                                            | `screenerResearch.ts`, `runStockScreenViaEngine.ts`                                                                                    |
| Job-status way (#7146)                                         | Worker serves GET /api/jobs and /api/jobs/{jobId} from D1; every advertised statusUrl resolves; unknown 404, unbound AGENT_DB 503                                                                                                                                                                | `privacy.ts`, `jobRunRecordReads.ts`                                                                                                   |
| One-confirmation-store way (#7146)                             | D1 mas_report_confirmations is the single hold store; pending/per-report/confirm all read and decide through it; DO table frozen                                                                                                                                                                 | `d1ReportConfirmationAdapter.ts`, `reports.ts`                                                                                         |
| API and MCP generation way                                     | One zod schema per operation; MCP `inputSchema` derived at catalogue build; API spec generated by chanfana; no hand-written schema literals                                                                                                                                                      | `buildMcpCatalog()`, `zodSchemaToJsonSchema`, `huntOpenApiDocument()`, #7055                                                           |
| Route-building way                                             | Route inventoried once in the catalog; component schemas once as zod; spec generated by the one generator; explorer catalogue generated from the spec + overlay; no hand-written route schema or catalogue entry for a generated route                                                           | `API_ENDPOINT_CATALOG`, `routeSchemas.ts`, `buildOpenApiSpec()`, `restCatalogGenerator.ts`, #7056                                      |
| API adapter way                                                | One Hono adapter; framework-free contract handlers; auth resolved once; bodies validated from zod; spec merged from the adapter's chanfana document; no handler imports the framework; no fallback to the old router                                                                             | `honoAdapter.ts`, `handlerContract.ts`, `contractRoutes.ts`, #1024 P2                                                                  |
| Singular responsibility and implementation way (suprahub-SW-1) | One responsibility, one owner, one implementation; holistic platform-wide full-stack change; no extraneous guards                                                                                                                                                                                | `src/supra/<capability>/`, §15 report naming the one home                                                                              |
| Isolate way (suprahub-SW-2)                                    | One logical unit, physically one or many workers; scales, deploys, fails independently as a unit                                                                                                                                                                                                 | run records naming the capability as one logical unit                                                                                  |
| Consume way (suprahub-SW-3)                                    | Ports only, never direct imports; one barrel, one alias map, one registry; lint-enforced                                                                                                                                                                                                         | `tsconfig` paths `@supra/*`, SupraReg                                                                                                  |
| Compose way (supraflo-SW-5)                                    | Workflow-of-workflows on SupraFlo; one engine, one scheduler, one ledger                                                                                                                                                                                                                         | the one run record naming the composed workflow                                                                                        |
| Unify way (suprahub-SW-4)                                      | One ledger, one registry, one config via SupraRec / SupraReg / SupraSet                                                                                                                                                                                                                          | the single SupraRec record, SupraReg identity, SupraSet definition                                                                     |
| Reside way (supraflo-SW-6)                                     | R2 workflow residency by default; no DOs except agent code                                                                                                                                                                                                                                       | the run record's residency field naming R2                                                                                             |
| Conforming-surface way (supraexp-SW-1)                         | One shell, primitives only, token-only styling, every control named, unique URLs, step-up confirmation; verified by the §8 checklist                                                                                                                                                             | `consistent-ux-standards-and-patterns.md` §8, WCAG/template/#4825/rule-of-three/census/pin gates                                       |
| One-Way Building way (suprahub-SW-5)                           | One canonical implementation per slot; register + census test + gate; gitops §15 filed per change                                                                                                                                                                                                | `tests/one_way_register.json` (S2, defined in §11; build under #7048), this doc §11                                                    |
| Deterministic way (supraflo-SW-7)                              | D1 authoritative for deterministic work; all sync/async on SupraFlo R2; no DO reads, writes, or fallbacks                                                                                                                                                                                        | the D1 run record + `tests/unidirectional_do_boundary.test.ts`                                                                         |
| Metered way (suprapay-SW-2)                                    | Coverage gate before execution; the D1 usage row + SupraRec audit record; refusal names the missing coverage                                                                                                                                                                                     | the D1 usage-events row + SupraRec audit record                                                                                        |
| Agentic way (suprasyn-SW-2)                                    | Thin reasoning turns reusing existing APIs/services/MCPs, hosting none in DOs; only multi-modal, multi-model, multi-turn, multi-agent concerns                                                                                                                                                   | the agent call record naming the reused API/service/MCP                                                                                |
| Coded-failure way (supraaud-SW-1)                              | Every failure a coded outcome from the one catalog; the business message to the user, the technical detail to the log; a failed write refuses by name or queues to SupraQue; a genuine empty is explicit; no surface renders another broker's failure under its own name                         | the SupraRec ledger record carrying code, tenant, user, selected broker, run and trace id + `tests/client_broker_routing_7402.test.ts` |
| Data-layer way (suprarec-SW-3)                                 | D1 is the one store — one 3NF Drizzle schema, externalized DDL/DML, reconcile-don't-guess migrations; no DDL in code, no direct D1 use, no application data in a DO                                                                                                                              | the single Drizzle schema + externalized DDL/DML + migration records                                                                   |
| Resolution way (supraset-SW-1)                                 | One platform resolver for env, exec mode, context, and selections; missing config is a named refusal, never a silent default                                                                                                                                                                     | `resolvePlatformContext` + the resolved context on the run record                                                                      |
| Identity way (suprasec-SW-1)                                   | Authenticate once, authorize at the door, stamp the actor on every consequential action                                                                                                                                                                                                          | the one identity resolution per request + the actor on run/audit records                                                               |
| Client-to-server communication way (supraexp-SW-2)             | One transport per channel — typed v2 client for request/response, WebSocket for chat, A2A server-side, MCP server-side only; the wrapper validates the payload shape                                                                                                                             | the one typed client + the generated spec + the #3837 `listSchedules` pin                                                              |
| AOP-by-default way (suprahub-SW-6)                             | Cross-cutting concerns applied by default through the framework; no fallbacks, fail closed with a coded outcome                                                                                                                                                                                  | the outcome catalog + resolver; Policy Gate check (k) + conformance pins (defined; build rides a code PR)                              |
| Split-on-touch way (suprahub-SW-7)                             | Oversized-file touch extracts the touched responsibility into its capability home in the same slice                                                                                                                                                                                              | file-size census pin + Policy Gate diff check (defined; build under #7048)                                                             |
| Move-on-touch way (suprahub-SW-8)                              | Touched capability file moves into its `src/supra/<capability>/` home in the same slice                                                                                                                                                                                                          | layout census pin (defined; build under #7048)                                                                                         |
| Capability-maintenance way (suprahub-SW-9)                     | Capability doc, design doc, and way entries updated in the same change as the code                                                                                                                                                                                                               | Policy Gate process-documentation check + capability-home census pin (defined; build under #7048)                                      |
| One-way verifying way (suprahub-SW-10)                         | Done is proven: §15, live proof, Deploy run, closure script                                                                                                                                                                                                                                      | Policy Gate §15 check, closure script, required CI checks, Deploy run; post-deploy QA automation builds under #7048                    |
| One-way releasing way (suprahub-SW-11)                         | One release path: current main, Tier 1, merge queue, merge windows, Deploy run                                                                                                                                                                                                                   | merge-queue ruleset, `scripts/ci/pr-delivery-state.mjs`, merge-window posts, Deploy workflow                                           |
| One-way fixing way (suprahub-SW-12)                            | Diagnose first: single root cause, one RCA per set, permanent singular fix, blast-radius verification                                                                                                                                                                                            | Policy Gate RCA/conformance fields, required CI checks, blast-radius rule; repeat-fix counter builds under #7048                       |
| One-way deciding way (suprahub-SW-13)                          | Explicit recorded decisions; publish go-ahead names content, hash, scope                                                                                                                                                                                                                         | approval cards, Policy Gate body checks, lane labels                                                                                   |
| One-way measuring way (suprahub-SW-14)                         | Health from records: drift inventory, outcome ledgers, audits, measures E1–E5 and F1                                                                                                                                                                                                             | census pins, SupraRec ledger; register census and drift-inventory job build under #7048                                                |
| Agent-independence way (suprahub-SW-15)                        | Anything an agent can do is doable without the agent through a deterministic API/MCP door                                                                                                                                                                                                        | door census pin + Policy Gate door naming (defined; build under #7048, first applied by #5828)                                         |
| Deterministic-first way (suprahub-SW-16)                       | Deterministic capability and doors first, agentic layer over them after                                                                                                                                                                                                                          | Policy Gate door-on-main check + census pin (defined; build under #7048, first applied by #5828)                                       |
| Thin-agent way (suprahub-SW-17)                                | Judgment and delegation only; no logic, data, schema, or state of its own                                                                                                                                                                                                                        | agent-resident table/logic census pin (defined; build under #7048, first applied by #5828)                                             |
| Dependence-direction way (suprahub-SW-18)                      | Agents depend on deterministic work, never the reverse                                                                                                                                                                                                                                           | ESLint import-boundary rules + stage-dependency census pin (defined; build under #7048, first applied by #5828)                        |
| RSI governed loop way (suprahub-SW-19)                         | Governed recursive self-improvement; independent evaluation; promotion only on verified net benefit; never judged by criteria the candidate changed                                                                                                                                              | Policy Gate promotion fields + criteria-change census pin (defined; build under #7048)                                                 |
| Fleet coordination way (suprahub-SW-20)                        | Registry, ports, structured handoffs; one capability, one owning lane; no duplication                                                                                                                                                                                                            | register census + registry owning-lane census pin (defined; build under #7048); lane labels, merge windows, Policy Gate checks on main |
| Delivery way (suprapub-SW-1)                                   | Every run's outputs delivered through SupraPub only — one invocation per run per channel, claimed before sending, SupraRec evidence after; nothing sends itself                                                                                                                                  | the SupraRec delivery record + pin tests proving no sender outside `src/supra/suprapub/`                                               |
| Channel way (suprapub-SW-2)                                    | A channel is an adapter behind the one transport port, registered in SupraReg; no channel owns a contract, store, config, or door                                                                                                                                                                | registry pin test + the suprapub-SW-1 delivery record naming the channel adapter                                                       |
| Per-capability ways                                            | SupraVia door ways; SupraWho context ways; SupraTik time ways; SupraQue signal ways; SupraFlo execution ways; SupraSet value ways; SupraReg selection ways; SupraRec evidence ways; SupraPub publishing ways; SupraPay money ways; SupraExp human ways; SupraLin trace ways; SupraAud audit ways | §3 above                                                                                                                               |

**Qualities:** loosely coupled through named ports/doors/records, highly cohesive
around the one capability boundary above, secure by fail-closed named refusals,
scalable through the Cloudflare mapping in [`supralab.md`](supralab.md), reusable
through the one definition/implementation rule, and maintainable through the
landed-vs-open evidence in this document.

### The leverage way (suprahub-SW-10)

Before building or customizing anything, leverage what already exists, in
this order: (1) an existing Supra capability consumed through its door
(suprahub-SW-3); (2) a library/framework already in the tech stack
(`docs/supra/tech-stack.md`); (3) a proven third-party or open-source
platform/library adopted as a Docker service or dependency, wrapped behind
our port so it stays replaceable; (4) custom build only when the first three
fail on named grounds — capability gap, licensing, security posture,
operability, or total cost — recorded in the issue. Customizing a leveraged
platform into a fork is a custom build and needs the same named grounds;
configuration and adapters are leverage, forks are not. What we build custom
is only our differentiating layer; commodity capability is leveraged.
Worked example: identity — a proven IdP (Zitadel leading, Logto the spike
comparator, evaluated 2026-12-13) adopted as a Docker service behind our
identity port, rather than a custom-built IdP; membership, authorization,
agent delegation, and audit remain ours.

**Intent:** every capability obtained at the highest leverage level
available, so engineering effort goes to differentiation, not reinvention.
**Determinism:** deterministic — the reuse check is a recorded checklist with
named evidence per level, not a judgment call left implicit. **Dispatch:**
n/a (build rule). **Residency:** as the leveraged component's (Docker service
for platforms, in-process for libraries). **Exec mode:** n/a. **Attendance:**
n/a. **Evidence:** PR body `Reuse class:` line naming the level chosen and,
for custom, the named grounds each higher level failed; issue record of
candidates evaluated.

**Enforcement (defined):** Policy Gate check on the PR body `Reuse class:`
evidence — a custom-build PR without named grounds per higher level fails;
daily governance failure class "unjustified custom build" — the day's lead
names custom builds merged without leverage evidence and files the mechanism
fix under the owning capability program or SupraPod. Steward: SupraPod,
CEO-aimp lane; each capability owner applies it to their slices. Added
2026-12-13 (owner direction).

### Optimization program ways (suprahub-SW-24…suprahub-SW-31)

Owner direction 2026-12-25 (#8604): optimizations live in this one
document, numbered ways, never distributed. Each way names its owning
capability, mechanism (gate/census), and duty-proof census delta.
Every PR body declares `SupraWays:` naming ways conformed/optimized;
Policy Gate fails a missing declaration by name. Capability way files
carry pointer only. Census regression is a named duty failure.

| Way                                       | Rule                                                                                                                                                       | Owner capability                                                                     | Mechanism / census delta                         |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------ |
| Generation singularity (suprahub-SW-24)   | One definition per capability generates catalogue, barrels, API, MCP, OpenAPI, client, tests, docs, doc-sync map                                           | SupraOps accountable; CDO pipeline, CISO proof, CBO gateway, CAIO Copilot MCP-client | Drift gate; hand-maintained copy census → 0      |
| drizzle-zod everywhere (suprahub-SW-25)   | Drizzle table → drizzle-zod schema → API/MCP/UI derived; Zod never generates DDL                                                                           | SupraRec/CDO, capability owners                                                      | Table coverage census → 100%                     |
| Hono Zod validation (suprahub-SW-26)      | `@hono/zod-validator` at every door from the one schema; response projection declared fields only                                                          | SupraVia, CISO verdict                                                               | Unvalidated/under-declared door census → 0       |
| One language (suprahub-SW-27)             | TypeScript only; shell/Python converge on touch, new scripts TypeScript only                                                                               | SupraOps                                                                             | Gate rejects new shell/Python; script census → 0 |
| Generated test selection (suprahub-SW-28) | One selector local=CI=queue=nightly; nightly full suite, release only on green                                                                             | SupraOps/SupraIVV                                                                    | Nightly verdict in duty proof                    |
| Residency gate (suprahub-SW-29)           | Touched code moves to `src/supra/<capability>/`; barrel/alias imports only, deep imports retired                                                           | Each capability; SupraOps gate #8117                                                 | Deep-import census → 0                           |
| One gateway (suprahub-SW-30)              | Doors/NLQ retired into one Hono gateway; Copilot MCP-client over MCP protocol only, never in-process                                                       | SupraVia/CBO, CAIO                                                                   | Doors/NLQ census → 0                             |
| Edge configured (suprahub-SW-31)          | IP/rate-limit/bot/validation/cache/compression/ETag configured in API Shield generated from definition, never built; per-identity quota stays SupraSec PDP | SupraOps, SupraSec                                                                   | Custom edge-code census → 0                      |

Plan: `docs/plans/supraops/fully-generative-ai-sdlc-plan.md`. Solution:
`docs/architecture/solution/supraops-solution.md`. Capability:
`docs/supra/supraops.md`. Listed only from `docs/index.md`.

**Addition 2026-12-26:** tool-based DB evolution baseline for issue #8399: deep-link generation derives unique URLs from the registry (no hand-patched links), and the DB residency baseline is enforced by the vendor gate in `config/ci/quality-gates.json` (`archiveCensus`, `prPreflight`, `fullSuite`, `dockerProd`).

EquityHub definition residency: `src/supra/supraexp/hubs/equityhub/equityhubDefinition.ts` (#8399).
Operations generator also emits `src/generated/openapi/platformV2.json` (generated OpenAPI, drift-checked, Spectral-linted unmasked, #8109).

**Addition 2026-12-28:** OrgHub dashboard contract proof is generated from
the one dashboard template in `scripts/metrics/scorecard/render.mjs` by
`scripts/metrics/scorecard/generate-dashboard-test.mjs`; the generated
mirrored suite replaces the retired flat manual scorecard test, and
regeneration is byte-stable. Dashboard readings are collected, never
hand-copied into the template.

**Addition 2026-12-29:** manual definitions live in their owning
capability, never in the SupraReg catalogue: review-owner registry
in SupraOps generation (`src/supra/supraops/generation/reviewOwners.ts`,
AB built but OFF), screener presets in SupraRes seeds, tier plans in
SupraSub seeds. SupraReg holds registry mechanism and derived
projections only (#9080).

Orchestrator home exit (#7614): server chat/Copilot code lives in SupraVia, client-safe reply completeness in SupraExp; one home per file, gateway only.

**Addition 2026-12-30 (#9100):** A2A is a generated projection of the
one definition, beside REST/MCP/OpenAPI/catalogue/client: declare
`a2a: { agent, operation }` once, `registerA2aOperations` derives card
operations, envelope dispatch, error-token mapping and outcome text.
Generate/optimize, never delete a served surface (owner 2026-12-30).

**Addition 2026-12-31 (#8116):** enrollment is generated from the
declaration in `config/ci/enrollment.json`, including
`enrollment.reviewGate`: the generated auto-merge workflow and the
generated enrollment contract test derive from that declaration,
and enrollment itself requires reviewer PASS on the exact head —
process home [verify.md](supraops/verify.md), pointer only here.

**Addition 2026-12-31 (#8843):** closure proof of a generated file is
judged only by its generator/source proof (mapped) or header-generator
blob proof (unmapped), never by allowance or artifact evolution;
mechanism home [verify.md](supraops/verify.md), pointer only here.

**Addition 2026-12-31 (#9182):** a moved generator proves closure
through its config-declared predecessor only when absent at the old
head, with source/generator presence required; mechanism home
[verify.md](supraops/verify.md), pointer only here.

## Residency slice 1 (#7665, #9187)

Queue transport is resident in SupraQue and feature-flag resolution in
SupraSet behind their barrels; schedule-channel flag values live in
SupraTik, the capability they gate. Consumers import capability barrels
only, originals are archived superseded-by, and the archive census
nonResident count falls by 22 against current main. Touched
capabilities (SupraQue owning; SupraSet/SupraTik/SupraPub/SupraVia/
SupraFlo consumers) each carry a distinct capability doc or generated
mirrored test delta in this PR; no behaviour change.

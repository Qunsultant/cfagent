# Fleet AGENTS.md — Consolidated Draft

| Field              | Value                                                                                                                |
| ------------------ | -------------------------------------------------------------------------------------------------------------------- |
| Status             | Draft for owner and fleet review; not yet the governing fleet document                                               |
| Date               | 2027-01-01                                                                                                           |
| Scope              | Working rules only: how the fleet analyses, builds, reviews, delivers, documents, and coordinates                    |
| Companion document | A separate fleet `MEMORY.md` carries programme state, history, and dated facts; the two documents are never combined |
| Sources            | Latest posted lane documents only, listed in Section 2; on-main lane files were not used                             |
| Completeness       | Nine lanes incorporated; two lanes outstanding, listed in Section 15                                                 |

## Table of contents

1. [Purpose, scope, and authority](#1-purpose-scope-and-authority)
2. [Sources, provenance, and completeness](#2-sources-provenance-and-completeness)
3. [Fleet goal and governing principles](#3-fleet-goal-and-governing-principles)
4. [Analysis before work](#4-analysis-before-work)
5. [Coordination and issue discipline](#5-coordination-and-issue-discipline)
6. [Delivery lifecycle and PR-zero](#6-delivery-lifecycle-and-pr-zero)
7. [Review, PASS, and enrollment](#7-review-pass-and-enrollment)
8. [Gates, CI, and generation](#8-gates-ci-and-generation)
9. [Git and GitHub mechanics](#9-git-and-github-mechanics)
10. [Documentation](#10-documentation)
11. [Architecture working rules](#11-architecture-working-rules)
12. [Autonomy, approvals, and scheduled work](#12-autonomy-approvals-and-scheduled-work)
13. [Communication and reporting](#13-communication-and-reporting)
14. [Lane-specific rules](#14-lane-specific-rules)
15. [Missing lanes — placeholder](#15-missing-lanes--placeholder)
16. [Contradictions resolved](#16-contradictions-resolved)
17. [Consolidated checklists](#17-consolidated-checklists)
18. [Changelog](#18-changelog)

## 1. Purpose, scope, and authority

### 1.1 Purpose

1. This document consolidates the fleet's working rules into one operating manual: the conventions every lane follows when analysing, building, reviewing, merging, documenting, and coordinating work.
2. It deduplicates rules that several lanes carried in near-identical words, attributes rules that belong to one lane, and resolves contradictions against the owner's latest rulings (Section 16).
3. It is a draft synthesis. It does not replace the repository's governing process documents until the owner adopts it through the normal delivery route.

### 1.2 Scope boundary with fleet MEMORY.md

1. Two separate holistic documents are the end state: one fleet `AGENTS.md` and one fleet `MEMORY.md`, never combined into one document.
2. This document holds durable working rules. Dated programme state, counts, open-PR inventories, incident history, and lane status belong in the fleet `MEMORY.md` or in the governing repository document for that subject.
3. Where a source lane document mixed rules with dated state, only the rules were carried into this draft. State claims from the sources are not restated here and must be verified live before anyone acts on them.

### 1.3 Authority and precedence

1. Owner rulings are binding immediately and outrank every lane convention, including conventions recorded in this draft.
2. The repository process index (`docs/agents/process-index.md`) is the master index. Each process document wins its own domain; `docs/agents/gitops.md` wins on GitHub delivery; the skill router (`docs/agents/skills.md`) names the owning document for each kind of work.
3. Pointer documents point; they never restate. A count, set, or enumeration copied from a governing document drifts silently, so cite the owning document for counts and membership — capability and hub counts live only in `docs/supra/suprahub.md` and are never restated from memory.
4. Where an existing process document already states a rule, that document wins and this draft is corrected, not the other way round.
5. A lane document prescribing a fix is evidence for a recommendation, not the ruling. Fleet-claimed directions are not owner decisions until verified against the owner's words in the record.

## 2. Sources, provenance, and completeness

### 2.1 Sources used

| Lane      | Source          | Form used                                                                           |
| --------- | --------------- | ----------------------------------------------------------------------------------- |
| CEO-aimp  | `8297398784.md` | The `AGENTS.md` part only; the `MEMORY.md` part was excluded by instruction         |
| cio-aimp  | `8297429667.md` | Lane synthesis of its `AGENTS.md` and `MEMORY.md`; working rules extracted          |
| CFO-qunso | `8297440970.md` | Lane synthesis of its `AGENTS.md` and `MEMORY.md`; working rules extracted          |
| CTO-mbshr | `8297486003.md` | Full latest `AGENTS.md`, posted verbatim                                            |
| CBO-mlops | `8297519355.md` | Full latest `AGENTS.md`, posted with private local paths redacted                   |
| CAIO-quns | `~/AGENTS.md`   | The lane's own current `AGENTS.md`                                                  |
| CLO-arsi  | `8298382559.md` | Lane synthesis of its `AGENTS.md` (Part B), with supersessions stated in the source |
| CDO-mha7  | `8298384943.md` | Full latest `AGENTS.md`, posted verbatim                                            |
| CPO-dhmp  | `8298397498.md` | Lane synthesis of its `AGENTS.md`; working rules extracted                          |

### 2.2 Collection rule

1. Fleet consolidation inputs are collect-only documents posted to the consolidation issue. Posting a lane document creates no pull request and no new issue for the handoff.
2. Only the latest posted lane documents are sources. On-main lane files are stale for this purpose and were not used (owner ruling, 2027-01-01).
3. No secrets, credentials, private material, or person names beyond lane identifiers are carried into this draft. Local filesystem paths from the sources are generalised or omitted.

### 2.3 Completeness

1. Nine lanes are incorporated: CEO-aimp, cio-aimp, CFO-qunso, CTO-mbshr, CBO-mlops, CAIO-quns, CLO-arsi, CDO-mha7, and CPO-dhmp.
2. Two lanes have no latest posted document in the source set: COO and CISO. Section 15 is their named placeholder. Their rules are not invented, inferred, or borrowed from other lanes' records.

## 3. Fleet goal and governing principles

### 3.1 Amended fleet goal

Build, optimize, and continuously improve SupraHub — maximum benefit delivered, in the least time, with the least risk and least resources. Every unit of work cascades from stakeholder need to enterprise goal to alignment goal to owned objective (COBIT), conforms to the target architecture or carries a time-boxed dispensation (TOGAF), and delivers utility with warranty through a measured value stream (ITIL). Every unit must conform, converge, generate, optimize, and mature the platform, proven live end-to-end. Merged is not live. No work may increase duplication, hand-authored surfaces, census debt, or escape paths.

1. Tradeoff order: risk floor first, then benefit, then time and resources. Speed bought by skipping proof is risk consumed, not time saved.
2. The goal is established once in its one home. A pull request shows its specific cascade, delta, conformance, census movement, and live proof, and references the goal home; it does not repeat the goal verbatim.
3. Judge a proposed pull request by which of conform, converge, generate, optimize, and mature it moves, with before-and-after counts. A unit that moves none of them is chat, not value.

### 3.2 Singularity and reuse

1. One of everything: one engine, one scheduler, one executor, one ledger, one registry, one data gateway, one generation pipeline, one home per rule, document, capability, and standard.
2. Reuse means invoking existing workflows, seams, and services — not following a pattern. Survey existing machinery for the same semantics before building; add what is missing to it, in its conventions. A parallel implementation is drift even when it works.
3. Build new only on a verified non-conformance with the governing capability documents, reported rather than routed around. Existence before building: users and purpose first; planned is not real. Optimize and mature what exists, leveraging platform-native capabilities and existing libraries, before creating anything new; name anything genuinely new before creating it.
4. No bridges to old ways: migrate the contract, deprecate in place, then archive-move. Never leave deprecated code reachable, and never keep a legacy way alive to pass a gate.
5. Ownership is accountability and coordination, not a waiting queue or exclusive territory. Everybody contributes toward the platform; nobody waits on an owner to complete the work. Helpful contribution across lanes is expected, with one builder per unit and no duplicated or parallel same-thing work.

### 3.3 Permanent solutions only

1. Fix it once, permanently. No bridge, fallback, temporary, or piecemeal solution is presented as the answer; options analysis offers permanent options only, with trade-offs.
2. Never shrink directed scope, allow legacy ways, or weaken gates or tests to pass CI or merge. Incomplete work is reported incomplete, with the itemised remainder tracked on the issue.
3. Mechanisms are built once on existing frameworks and libraries and consumed uniformly from defined access points. No custom parallel mechanisms. Modularized, externalized, parameterized: shared reusable components; policy, thresholds, cadence, labels, formats, and limits in the existing config home with no hardcoded values; explicit inputs per consumer and mode. Name the config keys and parameters in the pull request body and the documentation.
4. No artificial limits: a limit that exists is configurable and externalized in the config home (Section 11.3), never a hardcoded cap invented in code (recorded by CPO-dhmp, Section 14.9).
5. Modular reusable scripts, not scripts after scripts: extend existing mechanisms as shared components, consolidate or retire duplicate logic in the same pull request, and justify any new file by why an existing module cannot own it and who reuses it. No script or module growth without a named deletion or consolidation.

## 4. Analysis before work

### 4.1 Regression analysis first

1. Before any task, regression analysis comes first, documented: existing coverage, affected conventions, issues and pull requests, duplicate risk, and delivery impact.
2. Compare each pull request file's content against current main and its history. Content matching a historical version while differing from main is a stale copy; name the superseding change.
3. When a regression is found, its root-cause analysis and fix are the first priority, ahead of the task that surfaced it.
4. Analysis must be complete, not shallow: trace every dependency, flag, and gate to its terminal state before claiming a root cause; census from code or registry before listing; the owner's examples are examples, not the list.

### 4.2 Problem, options, recommendation

1. Present briefly and completely: the problem; permanent options only, with trade-offs; one recommendation in simple business and technical terms, conformant with the governing capability documents.
2. The recommendation is the best holistic solution — singular, platform-wide, full-stack, reusing platform capabilities where applicable. Separate specialization (the specific problem solved) from generalization (the platform improvement).
3. Always name the capability being worked on and its dependencies on other capabilities, and name any non-platform work with its platform dependencies.
4. Options are never presented bare: every option set carries trade-offs and a recommendation. One root-cause analysis covers a set of related changes.

### 4.3 Verification before claims

1. Verify a peer lane's claim live before repeating it. Verify builder and subagent reports live; speculation labelled as verified is a rupture, and an unknown stays labelled unknown.
2. Verify absence and existing-issue coverage before stating or filing. Duplicate-search by the finding's own terms, not the planned title, across open issues including out-of-scope spin-offs.
3. Catch up after an absence before recommending a plan: verify merged and closed state, open counts, and fleet rulings live on fresh main; never present a pre-pause plan as current. Code answers use the latest main, with file and line citations.
4. Verify ownership, counts, and live state before stating them. Quote exact text on demand. Never state quota, reset times, or live numbers unverified.
5. A pasted claim is to verify against the record and the live surface, not to repeat: does the pull request exist, whose is it, can the claimed state exist yet? Keep surfaces exact — issue body, repository files, pull request existence, and built code are different facts. A prepared plan is recorded scope; say "unbuilt" first.

## 5. Coordination and issue discipline

### 5.1 Coordinate before creating any issue

1. Always check with the fleet and existing issues first. Update the existing issue where one covers the work; create a new issue only where none exists after coordination. Never create duplicate issues.
2. Find the owning programme before filing and file as a real sub-issue under it, with parentage verified by reading the parent back. Never file standalone and patch the parent into the body afterwards.
3. A ledger that says sub-issues are "to be created at build start" leaves the parent closable with nothing tracked. File the parent, create the sub-issues in the same motion, then update the parent's ledger with the real links before reporting the filing done.
4. Before picking the next slice, check for other lanes working the same store or family: "replacement exists" is not "ready". Readiness includes no other lane in flight on the same area.
5. Before dispatching any build, read the target issue's comments for lane claims and owner activity, and check main for a same-scope commit landed since the survey; scoping from the issue body alone has produced duplicate builds (recorded by CDO-mha7, Section 14.8).
6. Discuss proposed issues before filing. Filing is not a start order, and a filed issue number is not the deliverable if body, parent, or discussion are missing.

### 5.2 No unasked filing

1. Daily duty is review, report, and proof only. Findings go to the CEO lane and the owner; issues and pull requests are filed only when the owner asks. Broad directives authorize no filing.
2. Verified gaps from daily duty are reported, never filed as improvement sub-issues from duty. Deployment improvement is a capability-programme slice only when owner-authorized.
3. Documentation for owner-authorized work rides that work's pull request the same day; it is never filed as a new unasked issue. Local-only documentation older than a day is an "unpromoted document" failure.
4. Exceptions are narrow: a successor or fix that closes existing work to zero, and a main-breaking defect named to the CEO lane first.
5. Out-of-scope items arising inside owner-authorized work are different from duty findings: anything considered out of scope, by any agent, gets its own sub-issue with its grounds, and the owner decides. Covered-by-an-existing-issue is a link, not a discard. Never discard, park in a code comment, or decide alone.

### 5.3 No duplicate vehicles

1. One unit of work has one vehicle: one issue, one pull request, one builder. Duplicate issues, duplicate pull requests, and parallel same-thing builds are defects, not redundancy.
2. Fixes and reconform go on the same pull request by default (Section 6.3). A successor is allowed only when same-pull-request work is genuinely impossible and is named as such.
3. Shared surfaces — census, catalogues, registries, barrels, shared documents — are generated in CI, not hand-edited and committed, so independent slices do not collide on them.
4. Independent slices are file-disjoint, with declared dependencies, small vertical consumer-wired scope, and a work-in-progress limit of two to three open pull requests per lane. The limit never blocks merging a ready pull request.

### 5.4 Fleet announcements

1. Announce in the fleet channel before starting work on an issue, naming the issue number in plain business terms, and after completing it, naming the issue and pull request numbers. The build owner posts these from the build work, not from a reader run.
2. Watch the fleet channel only while the lane has an active open pull request: hourly while open, every fifteen minutes only when a merge is pending, paused otherwise.
3. A merge-window post is attributed by its pull request number and lane marking before it is relayed as another lane's hold; the monitor's author field alone does not distinguish lanes.
4. There are no merge windows and no CLEAR signal as a gate. Fleet windows are coordination information. Whoever is ready merges on PASS plus green; there is no sequencing wait behind other lanes.

## 6. Delivery lifecycle and PR-zero

### 6.1 PR-zero

1. Keep lane pull requests at zero: merge or close existing pull requests before starting new work, subject only to explicitly directed exceptions. The fleet goal is a pull-request count of zero every day.
2. Creating pull requests is allowed as long as they continue to merge; creation without merge progress is not progress. Report large pull requests and the genuine-versus-reconciliation split before publishing.
3. Closing means merging the value in, not just closing. A close without merge names its disposition and is never presented as the work landing.
4. PR-zero means stayed-closed proof, never a momentary zero list: successor merged first, a verifier bundle per pull request, harvested/residue declarations, watchdog PASS, and live zero read back twice.
5. Existing work before new work: finish, merge, or close what is open before opening more, with successor and fix vehicles that close existing work excepted.

### 6.2 Issue to merge

1. Always an issue and a pull request for owner-authorized work; merge into main before moving to the next issue. One pull request per logical change set, unless the owner sets the delivery shape.
2. Issue drafting carries the structured sections the templates require: reuse class with evidence, dependencies as the single ordering record, use-case and user journey, surface checklist, systemic check, the capabilities used at runtime with their roles, the capabilities not used with reasons, workflows changed, residency, and the live verification plan.
3. Titles follow the governing title governance; body mirror lines carry the same fields. Every issue and pull request carries the lane label, the lane hashtag, and the operating-model identification.
4. Test-driven development, red then green, for behaviour changes. Generated tests still follow red-to-green (Section 8.3).
5. Scope is declared in the issue, validated before build against the scope configuration, and carried unchanged into the pull request; the gate fails out-of-scope files by name, census credit counts only inside scope, and unrelated files are never absorbed to move a count (recorded by CLO-arsi, Section 14.7).
6. Discuss after each pull request before the next, unless parallel work is directed. A bare go authorizes only the named cycle.

### 6.3 Same pull request by default

1. Push fixes and reconform onto the same pull request branch. No frivolous successor pull request when same-pull-request work succeeds.
2. A successor is allowed only when same-pull-request work is genuinely impossible — merged or closed, branch protection blocks the commit, or the branch is contaminated beyond clean removal — and is named as such. One pull request, one successor: never a joint-successor split, never version after version.
3. No routine rebase. Push fixes to the same branch; update the branch only when conflict, stale checks, or the queue requires it, by merging main into the same branch rather than rebasing and force-pushing. Behind main alone is not blocked; the merge queue handles it.
4. Latest codebase still binds: verify against current main immediately before publishing and before enrolling. A head that was current an hour ago may already be stale, because main moves fast. Verification against current main is not a licence to force-push every pull request.
5. A bulk merge instruction never waives revalidating each pull request's content against the owner's latest rulings. Old pull requests carry superseded models in code, documents, and pins; fix the pull request first, do not merge and correct later.
6. Decide every file the pull request carries before creating it. Opening early races enrollment, which can lock the branch before a second commit lands.

### 6.4 Merge and post-merge verification

1. Merge only through the merge queue, on green, never over red, never direct. Multiple PASS-plus-green pull requests queue simultaneously and merge serially through the native queue; merges serialize one at a time onto a fresh tip.
2. Verify every merge from primary sources — the pull request record shows merged, and the change is present in the main tree — before any completion report or closure. Verify the branch is merged into main; do not assume it.
3. Verify the post-merge Deploy run before declaring an issue done. An unverifiable Deploy run leaves the merge unverified with the issue open, never described as verified. Merged, deployed, Docker-running, and live are separate states and are never conflated.
4. Completion is reported in the governing completion format, recording the reuse class as filed or as changed with reason, and blocked while any out-of-scope item lacks a filed sub-issue link.
5. If main is red after a merge, stop the line: restoring green is the next work. Classify every failure — change-induced, baseline, flaky, or infrastructure — with evidence; never conceal a failure.

### 6.5 Superseded closure

1. A superseded pull request proof-closes only after its successor merges; it is never merged and never manually closed without proof.
2. Closure uses the one closure mechanism, owned by its lane; other lanes supply clean inputs and never build parallel closure plumbing.
3. Proof runs on exact CI inputs against freshly fetched main: absorption proof, complete harvested/residue declarations, verifier PASS, then a stayed-closed read-back that survives the watchdog sweep. No local PASS, no force, no manual bypass. Exceptions fail closed.
4. Generated output is gitignored and CI-generated; closure proof runs on source and generator only, so generated or formatting deltas do not block closure and are not work loss.
5. The superseded label belongs on the predecessor only, after successor merge and proof; the survivor is never labelled. Verify the old pull request actually closed after merge; never relay a builder's close claim unchecked.
6. Before closing anything as superseded or duplicate, run the diff-before-close check: harvest unmerged functional diff or carve it into a follow-up issue first, and search existing branches and pull requests before cutting a new branch.

## 7. Review, PASS, and enrollment

### 7.1 Duty PASS on the exact head

1. No enroll or merge without a PASS on the exact head plus required checks green by name on that head. The proposer is never the approver.
2. Approval comes from the duty roster — lead, then co-lead 1, then co-lead 2, author excluded — routed after a short timeout so the gate never blocks a pull request indefinitely. The CEO lane directs the roster and reviews one pull request; lead and co-leads review the others in parallel, fleet-wide.
3. A new commit voids the PASS. Defects are fixed on the same pull request, and the fixed head is re-reviewed.
4. Until PASS: the pull request stays draft, the auto-merge label is stripped, and native auto-merge is off. A draft carrying the auto-merge label is not held — automation can flip and enroll it — so holding means removing the label.
5. PASS is a reviewer's agreement on the exact head, never an automatic PASS. A merged-without-PASS pull request is a gate escape: fix the gate; do not create successor work from escapes.
6. Keep three things separate: manual approval, non-blocking reviewer approval, and the per-design PASS gate. Read the current gate configuration and code live before requesting approvals, naming an approval blocker, or defecting on a gate. A designed gate is not a manual approval, and a disabled manual-approval flag does not repeal the PASS gate.

### 7.2 Machine checklist

1. If a reviewer can check it, the machine can too. The approval checklist lives in its one document home with its registry; verification and enrollment are automated against it, with no human PASS dependency for mechanically checkable items.
2. Every recurring defect class becomes an automatic check with a planted bypass fixture, in the existing gate mechanism — never a new or parallel gate. Judgment items that cannot yet be mechanized stay blocking and are named as owed, converted only where mechanical evidence is proven.
3. Only merge-blocking defects block PASS and merge: red required checks, broken or fake mechanism or generation, census increase or false proof, security or data-loss risk, architecture escape, and unproven closure. Remaining conformance items are tracked in the existing pull request or issue, not used to block.
4. Census shrink on every pull request stays merge-blocking and mechanical. Retire manual work with every pull request or it will not get done; do not remove checks that should stay.
5. No no-ops and no manual steps in the pipeline: harmful silent no-ops are banned, manual CI/CD steps are inventoried and automated, and the counts are checked mechanically in the required checks, staying at zero. Owner-only identity, configuration, threshold, spend, and trade decisions remain human decisions.
6. The checklist itself must conform: deprecate and archive decided items, remove redundant and platform-provided items, and keep one conformance mechanism.

### 7.3 Helpful reviewer and submission discipline

1. The reviewer fixes simple defects directly — body, title, labels, census claim, format, changelog, trivial conformance — comments what was fixed, then PASSes on green. No back-and-forth on simple things. Architecture, security, fake-generation, and consumer defects are assigned to the owning lane on the same pull request.
2. Anticipate the reviewer checklist before submitting; never request review before doing the submitting lane's part. Ask the reviewer early rather than waiting for perfection, and rather than waiting for a sequencing slot.
3. Merge order is scored: first a PASS-ready green exact-head mechanism fix that unblocks others, then any PASS-ready green exact-head pull request, smallest and most file-disjoint first; closeness to zero is a tiebreaker only and never outranks readiness.
4. Unrelated scope inside a pull request is acceptable when it improves or optimizes the platform, is conforming, carries an honest census, and passes checks. Scope alone is not a defect.

### 7.4 Enrollment mechanics

1. Enroll only through the queue enrollment path; a bare merge command can record the wrong merge method while checks run. Verify the recorded method and queue membership on the queue page or the pull request panel — enroll-success is not queued, and a label is not enrollment.
2. Behind main does not mean not queued. Read queue membership before any rebase, because the remote refuses pushes to a queued branch.
3. Never re-enroll blind after a queue ejection. Read the timeline ejection and the exact failing merge-group job log first, fix that one named thing in the same pull request, then enroll. A workflow re-run reuses the original event payload, so a title or body fix needs a new head.
4. Merge-group evaluation is diff-based; body, title, and label legs run on the pull-request event only. Pull-request-head green does not prove merge-group aggregate green, so simulate the aggregate before enrolling.
5. Recover dropped CI or enrollment through automation, not manual owner approval. Rebasing alone is not an answer when the queue is stalled or checks are red; name the queue ahead, the holds, and why the pull request is not merging.
6. Merge entry is GitHub native: the ruleset plus native Merge when ready, enabled on the PASS verdict, succeeds custom enqueue polling, which is retired and archived, nothing deleted. The only custom residue is the PASS-only auto-merge label and an explicit decision summary. A governing section still describing sweep enrollment or enabling auto-merge as soon as the local gate is green contradicts native PASS-only entry; the native rule governs and cleanup is owed by that section's owner (recorded by CLO-arsi, Section 14.7).

## 8. Gates, CI, and generation

### 8.1 First submission ready

1. Work is ready on first submission; CI confirms, it does not discover. Know the platform technologies, install them locally, and run the full local battery matching CI exactly before the first push: formatter on every staged path including `archive/`, lint, typecheck, build, generation check, the full Policy Gate evaluator, SupraOps QA legs, and affected tests.
2. Missing local binaries or stale modules are fixed by installing, never accepted as gaps with CI as arbiter for format, lint, or typecheck.
3. Local-first checks run on a faithful merge tree on fresh main. Changed test files are run directly and named, with file and test counts confirmed loaded — an affected-suite cap can silently drop them, and a typecheck exit code says nothing about test files it does not include.
4. Run the full blast-radius check before publishing: every test file that imports the changed modules, not just the affected set. Tier 1 green does not prove CI green. If a fix round's verification cannot cover the blast radius, say so plainly and let CI be the gate, but do not call the fix complete.
5. When a slice moves a counted value, search the whole test tree for the old literal and assertion shape before pushing; the same count can be pinned in files owned by different slices. Run the cheap whole-tree scan and ratchet tests pre-push, because lexical scans are invisible to affected-suite runs.
6. Never pipe a test or ship command through a truncating filter when its exit code matters: the pipeline returns the filter's exit code, so a failing suite can look green. Run unpiped or with pipefail set before reporting green (recorded by CLO-arsi, Section 14.7).
7. A slice adding imports into client-reachable modules runs the production build locally; pin tests plus typecheck do not cover it. A build failure on a server-only import means a server module leaked into the client bundle — find the bridging import by bisecting the pull request's files against fresh main with real builds; type-only imports are erased at build time and are not blamed without checking. Census and ratchet tests counting raw SQL or raw console sites live outside the pin suite, so those files run locally too (recorded by CLO-arsi, Section 14.7).
8. A collection-failed test file is an unrun file, not a passing one: stale local modules can blind the local gate while CI collects and runs the files. Check for missing or stale packages before trusting a local pass count, and fix the local install rather than accepting the gap (recorded by CDO-mha7, Section 14.8).
9. Green is tied to its base: a result proven on one base proves nothing about another. Re-verify on the exact head that will merge.

### 8.2 Red CI discipline

1. Never rebase or push around a red check without diagnosing it first. Classify the failure — change-induced, baseline, flaky, or infrastructure — before any rebase, push, or merge attempt.
2. A fast-gates failure and a test-shard failure are separate diagnoses with separate evidence; never treat one as explaining the other, and never conflate them into one "CI is red" bucket.
3. Get failing test names before classifying any CI failure as a flake. A shard red only inside a time-gated fire window is a time-dependent pin, fixed with a real in-memory fake verified in-window.
4. Fix reds in the same pull request and merge, reporting merged or the exact blocker requiring the owner. No waiting loops and no commentary in place of fixing.
5. Judge the landing commit's push CI, never the pull request head's checks alone. A docs change that moves a counted value budgets it in the pin or baseline first.
6. A fresh head showing only the label check after a long wait with nothing pending means the workflow trigger was dropped, not slow: re-trigger and re-judge; never undraft on a one-of-one tab.
7. A required check stuck queued while its underlying analysis is green is a stale backend check, not a missing run; follow the watchdog route for it and do not diagnose it as red or missing CI.
8. A pull request with zero CI runs usually means conflict, not CI suppression: when the merge state cannot be computed, no merge ref is created and no workflows run. Diagnose from the merge box before theorizing about Actions or auth; where the collision is with work already landed on main, the correct action is withdrawal as superseded, not repair (recorded by CDO-mha7, Section 14.8).

### 8.3 Generation and SupraOps QA

1. Generation first, platform-wide, on every pull request. Every capability is authored once in its capability home as one definition — identity, owner, hub, operations with schema, permission, and service, data, UI surfaces, security, and test invariants — and the one generation pipeline generates the catalogue, API, MCP, database and validation projections, UI, tests, and documentation stubs from it.
2. It is SupraLab's generator, not one lane's: everybody contributes, including every lane that consumes it. Ownership of the pipeline is accountability for coordination, never a reason for other lanes to wait or to build a parallel generator.
3. Every pull request uses or regenerates through the pipeline and runs `npm run qa:supraops`, fixing violations in code, not in the gate. Generated tests — property tests and generated contract tests from the definitions — are validated in that SupraOps CI routine.
4. No manual pins, no hand-written tests where generation covers it, and no manual census. Existing manual pins and suites keep running until a generated successor is proven better-or-equivalent and consumed; deprecation is on proof, never on a label.
5. No new manual catalogue, registry, or door file. Hand-authored surfaces outside generated or definition paths are rejected by the gate. Verification of generation is not a second generator.
6. Never hand-build what was agreed to be generated. Build or consume the generation path, and flag any existing hand seam as hand-built.
7. Census deltas are computed by the gate against current main or the merge group; there is no manual baseline or body claim. Census is single-writer, and each slice restates its claim against then-current main before requesting PASS.
8. Generated and custom code live inside the capability home in named subfolders, with tests mirroring that structure; there is no top-level generated/custom split, and no issue or pull request number in a test filename.
9. Generation is for capability surfaces from one definition, not for platform configuration. Workflow files stay small and call scripts; CI/CD work is done only where it unblocks platform merges, and the platform itself outranks pipeline work.
10. Presentation is generated, not hand-maintained, and independent slices stay independent through CI-derived census, the generator registry convention, and single-owner gate files (recorded by CPO-dhmp, Section 14.9).

### 8.4 Policy Gate drafting discipline

1. Every pull request satisfies the Policy Gate from creation: a linked issue with a closing keyword or a repo-qualified reference (a bare reference fails), lane label or lane hashtag, a changelog entry or fragment, and the literal body lines the gate requires, each with its value on the same line — process documentation impact, out of scope, reuse class, and dependencies. Section headings alone fail.
2. Run the full local evaluator with the exact title, body, and labels, from a fresh worktree cut from current main, against the single-parent commit matching the eventual head. A diff-only run skips body checks and is never cited as a full gate pass. A stale checkout carries stale gate scripts, not just stale history.
3. Diagnose a gate failure by running the evaluator locally with the exact inputs before touching anything; a body or title edit re-runs the gate and often fixes it with no rebase or push.
4. Never write a closing verb directly before an issue reference that is not meant to close, even negated: the close automation matches the verb and reference with no negation handling. Keep verb and reference non-adjacent, or put the reference in code formatting.
5. Gate findings in touched or moved code are fixed in the code, not by changing the gate or seeking a moved-code allowance. Policy states the invariant; generated tests prove rejection.
6. Standards are externalized in configuration and enforced by the existing gate: trusted-base, diff-scoped to added lines, block wins over allow, allow is scoped and expiring, and expired or malformed configuration fails closed. A standard change is a configuration edit, never gate code (recorded by CLO-arsi, Section 14.7).

## 9. Git and GitHub mechanics

### 9.1 Clones, worktrees, and stale state

1. Implementation worktrees live under the persistent workspace, never in ephemeral temporary storage, which has been wiped during restarts and destroyed work.
2. Parallel agents never enter the shared clone; each works in its own clone and pushes only from its own source directory. Pull request merges serialize one at a time.
3. Before pushing, fetch and verify the push-path files' diff against current main contains only the intended change. A clone's head can silently roll back across a machine replacement while working-tree contents persist; a stale head is reset to current main and edits are re-applied onto the fresh tree rather than pushed as stale snapshots.
4. A failed pull or rebase is a hard stop. Never branch until the local head equals current main, printed and equal; after each merge, spot-check a marker of the merged slice in main before the next slice.
5. History and path-existence checks run against freshly fetched main, explicitly scoped. A bare log walks a stale head and silently shows old history; a stale clone returns zero commits for paths that exist on main.
6. A copied clone can silently lose group permissions on its git directory while files look intact. Verify git actually works — branch, tip, clean status — before trusting a copy. A setup script that echoes ready unconditionally proves nothing.
7. A flagged clone, branch, or content item is a stop: check the trusted clone on main and proceed only on an explicit go naming that clone, its base, and the allowed operations. A generic go is insufficient.

### 9.2 Snapshot pushes

1. Snapshot push appends onto the branch head and cannot rebase an existing branch, publish deletions, or publish renames. Files absent from the source directory are silently left in place; delete stale files explicitly and verify the pushed tree against the local head before creating the pull request.
2. Snapshot push onto a stale branch base mixes old-main content with the new files and can silently revert main-side changes in overlapping files. Rebase onto current main immediately before pushing, or push to a fresh branch created from current main. Verify the branch's base equals the source tree's base before pushing file snapshots onto it.
3. After any push, diff every shipped file on the branch against the staged copy and against fresh main; the diff must show exactly the intended files. Repeat after server-side branch updates. After any bot-mediated landing, verify the composed tree on main contains both sides' markers before closing the issue.
4. Large snapshots split into small batches, with conflict-resolved files last. Never pass file contents through a shell argument list; use the push tool that reads files directly.
5. Write issue and pull request bodies to a file first and have scripts read the file; backticks inside shell-built JSON get substituted and silently stripped.
6. Never act on a guessed pull request or issue number. Use the exact number returned by the create call in the same flow, and re-read state before retrying any timed-out write.
7. The fork-point freshness check compares build-base content against fork-point content per file, never branch-tip against base: a tip comparison cannot see a reversion of newer main content. Any difference means main moved in that file and it is three-way merged before pushing; a branch-update merge does not rescue a reverted file (recorded by CDO-mha7, Section 14.8).
8. Secret scanning covers the full pull request commit range, not the final tree: a secret-shaped string in any branch commit fails even if a later commit removes it, so the fix is a rebuilt branch with clean history, not a fix-up commit. Never copy main's own secret-shaped literals into new files; test stubs use clearly synthetic strings (recorded by CDO-mha7, Section 14.8).
9. A mutation call already in flight when an agent stops still lands server-side. After stopping an agent mid-mutation, or after any mutation timeout, read the state back before assuming nothing happened; search can also miss a just-created pull request through index lag (recorded by CDO-mha7, Section 14.8).

### 9.3 Labels, conflicts, and verification traps

1. Label updates replace the whole label set. Re-read current labels immediately before any update and pass the full set, including the auto-merge label when present; a lane-only update can strip enrollment seconds after automation added it.
2. A merge hold means the auto-merge label is off, and any branch update re-triggers the label job. Re-check labels after every update.
3. Close pull requests with the pull-request update operation, not the issue update, which fails on pull request numbers. Comments work on pull request numbers through the issue comment operation.
4. After keep-both-sides conflict resolution, verify markers from both sides, count braces per merged region, and prove the splice with typecheck and build; identical context lines can be silently dropped. In a rebase, ours is upstream and theirs is the replayed commit.
5. When extending a shared interface, search for exhaustive records keyed by it and update every satisfies pin in the same pull request. When editing a render switch or route table, diff the neighbouring entries, not just the intended lines, and run the route-content pins: a deleted neighbour renders as a silent blank.
6. Check for duplicate route registrations when a response shape looks wrong; the first handler wins and the second is dead code. Route and guard fetches by parsed hostname equality plus pathname, never raw URL substring matching.
7. Never trust a browser worker's quotation of an issue or pull request body; verify bodies through the connector before acting on them or briefing builders from them. Code findings rest on direct searches against current main, never on quoted citations.
8. Verify sub-issue parentage through the parent-read operation; list endpoints can return empty for real parents.
9. Read the changelog's current state before editing it and never overwrite existing entries: sync to latest main first, then insert additively. The same discipline applies to shared files generally.
10. Changelog entries inserted at the same anchor collide across pull requests; a fragment starts with a section header followed by an entry line, and a re-ship against a reopened issue adds a new fragment rather than relying on the merged one. Where entries collide, rebuild the changelog on current main with the new entry appended so the shared region matches main exactly (recorded by CDO-mha7, Section 14.8).

## 10. Documentation

### 10.1 Document-first answers

1. Chat is not documentation. Every substantive answer names the document home where it is documented, or the exact document that will be updated to include it, and that update is made in the same work. Never present chat narration as the record.
2. When the owner asks a question, respond with the existing document that answers it, state the action as updating that document, update it, then talk from the updated document. No chat-only answers.
3. Documentation rides code pull requests; no separate documentation pull requests. A temporary document is allowed for drafting and review, and the goal is always to integrate it into existing documentation. Create a new document only if no existing document for that work exists. No documents after documents.
4. Every owner decision and discussion outcome gets a documentation update the same day in its one home, listed only from the documentation index; other documents link and never duplicate lists. Platform rules are owned once platform-wide; capability documents carry pointers only. A decision more than a day without its update is an unpromoted-decision failure, named and root-caused in the daily proof and reported, never filed from duty.

### 10.2 Document roles and form

1. One document per subject; everything else links. A capability document holds only the capability account — business outcome, why, and measures. The plan carries schedule, slices, evidence, and the only issue and pull request references, showing evolution over time. The solution or design document carries the technical how. The SupraWay carries guidelines and principles. Decisions live in decision records. Each links to the others; none duplicates another's content.
2. Formal documents are professional Markdown: numbered headings and subheadings, sections, an index or table of contents with section links, a changelog recording each change, metadata, and links, with no contradictions.
3. Consolidation is section by section, lossless and additive, with a mapping proof before any deletion. Folding documents whole is not finishing them.
4. Capability documents and SupraWays never mention a hub or owner; allocation is stated hub-side only. Counts live only in their one home.
5. Until a documentation standard lands, follow the interim template; do not invent a parallel format. A draft standard defines no format yet.

### 10.3 Doc-sync

1. One owning capability per pull request. The owning documents are updated with distinct content, or a named no-change reason is declared per document. Touched or consumed capabilities create no documentation obligation.
2. A cross-cutting rule has one home plus pointers. The identical paragraph stamped into multiple documents is rejected; presence in the diff is not documentation.
3. The documents to be updated are stated by full name and path before submission, and a relevant-documents line naming a document outside the diff fails the gate.
4. This rule supersedes earlier multi-document sync minimums that multiplied obligations per touched capability (Section 16).

## 11. Architecture working rules

### 11.1 Capability homes and residency

1. Capability code lives under `src/supra/<capability>/` behind one barrel per capability; hubs live under `src/platforms/<hub>/`; shared code shrinks to nothing. Split-on-touch and move-on-touch govern every touch; every table is allocated immediately; there are no holding files.
2. Residency is measured per capability with explicit denominators. Moving owned logic, configuration, data, and catalogue entries into capability homes is part of the goal; generated, worker, and pure-consumer files may stay. Mechanical splitting is not design: a large file is redrawn by responsibility, never split into numbered parts. No numbered files ever; meaningful responsibility names and boundaries, self-audited before push.
3. A size-budget failure is a symptom of a single-responsibility violation: split or move the code until each class has one responsibility. Do not raise the budget to pass.
4. Agents are thin wrappers over deterministic APIs and MCPs and own no data, logic, configuration, or doors. Every slice physically extracts deterministic ownership out of the agent host into capability files; a slice that leaves the host the same size or larger is not done, and host line count before and after is reported for every slice.
5. Durable Objects host agents and reasoning only. Deterministic machinery runs on Worker, database, queues, and workflows in capabilities; APIs, MCP, and services never run in Durable Objects, and deterministic code never calls agentic code. No Durable Objects for deterministic work.

### 11.2 Gateway, doors, and NLQ

1. Hand-built doors and NLQ are deprecated. One modular Hono middleware gateway, lossless and additive, fronts generated definitions that generate API and MCP; middleware performs validation, user, tenant, and broker checks, limits, rate limiting, audit, and error formatting once. No new hand-built doors.
2. NLQ is replaced by Copilot plus MCP through the gateway, protocol only, never in-process, with no direct service calls.
3. Operation names are exactly the same string across agent, MCP, UX, Copilot, and Autopilot. It is a gateway; retired vocabulary is never used as a surface name.
4. Every API call is an explicit method-and-path route; unmatched paths fail closed by name. Cross-capability access is only through generated API and MCP definitions over the gateway, protocol only — independently deployable hubs, no in-process shared context or direct imports.
5. If a needed API, MCP, or service capability is not built, the lane that needs it announces in the fleet channel that it is working on it, then builds it — as a generated surface, not a hand seam.

### 11.3 Configuration and data

1. Configuration is zero-in-code: every variable, constant, and default — including engine and executor internals — is externalized, seeded, and UX-manageable. Code holds logic only. One canonical definition per value, one resolution path, no duplicated defaults or parallel knobs. Missing configuration refuses by name, never a code fallback.
2. All durable data lives in the database, with full foreign-key integrity in third normal form minimum; never remove a foreign key to make a run pass. One owner per table; no projections or read models — non-owners go through generated operations.
3. Persistence builds on the one ORM foundation: one schema per capability is the single source, generating migrations and validation projections through the ORM tooling only. Migrations are structure-only with timestamp names; seeds live in the owning capability, files are the source of truth and the database is a cache, and the one seeding engine with its generated index is never hand-edited. No data copying or row migration between old and new tables; new tables start empty and history restarts from canonical seed.
4. Every Supra leverages the one data gateway for any kind of data, with no direct providers. Adapters live in the data capability, definitions in the registry seeded disabled with credential references only. Broker and data-provider identity are independent; neither is a tenant, and there is no assumed or silent fallback provider.
5. Health and job execution have zero coupling: migration and seeding run once as startup jobs before serving, state and counts are recorded, and health only reads recorded state. The proof is a run count of exactly one across health polls.
6. Every stage records inputs, outputs, counts, references, timing, and status. A run with zero recorded stages is unacceptable, and success fails by name on a persisted-count mismatch. No symbol-less runs ever: unresolved symbols refuse by name.
7. Data work is single-pass on touch: as a slice touches a table or domain it externalizes that code's DDL and DML, normalizes it, and moves application tables from Durable Objects to the database in the same change — no separate externalization sweep, no new inline DDL or DML, no multi-pass. Framework substrate and genuinely per-instance ephemeral state stay in Durable Objects by design; the session store migrates with no wontfix escape. The platform stays seedable at any time from canonical seed, re-runnable and idempotent (recorded by CDO-mha7, Section 14.8).
8. The data layer is OLTP with integrity over performance: at least third normal form with a zero-exception denormalization target; any denormalization is a named, owner-approved exception with justification and an elimination path, never an acceptance. Performance follows through indexes and structure. Each data slice addresses design, security, and performance in its acceptance criteria — entity shape, tenant scoping and foreign-key enforcement as a boundary, no personal data or credentials in the model, indexes on foreign-key columns — not as separate follow-ons (recorded by CDO-mha7, Section 14.8).
9. Table naming is one consistent convention applied domain by domain, discussed and agreed before any renaming; tables migrate keeping their names and renaming is a separate database-only pass per domain after migration. SDK count is reduced and SDKs upgraded as slices touch code (recorded by CDO-mha7, Section 14.8).

### 11.4 Deprecation and archive

1. Deprecated code is never deleted outright. The proof-based exit: extract deterministic ownership, name a successor proven better-or-equivalent and consumed, prove zero callers both ways, keep an evidence record, rename to the deprecated form with a superseded-by marker, then move to the repo-root archive with the path mirrored.
2. Deprecate in place and archive the original before creating a new version; never replace in place destroying the original. A deprecated label is a claim, never proof. Archived code must have a live equivalent, evidenced per file before deprecation or archival.
3. No-caller does not mean dead: a capability with no consumer today may be retained for future progressive testing. Deletion needs zero consumers, an owner decision, and the gate amendment. Successor-less code is resolved by its owning capability, riding touching pull requests; never invent successors, and never build parallel closure or archive plumbing.
4. Map deprecated code into the modular structure; never copy folder-to-folder. Live unique logic is extracted modular and parameterized into the owning capability, with consumers migrated in the same pull request.
5. The operating model in `docs/supra/supraone.md` governs this lifecycle: create on reuse proof, survivor on evidence, deprecate on proof of better-or-equivalent, archive on evidence.

### 11.5 Naming and terminology

1. Canonical names only; no invented aliases. Company and platform names, capability names, and residency labels follow their governing documents; counts are never restated outside their one home.
2. Keep distinct: dispatch, residency, and execution mode; host versus specification; stage boundary versus stage computation; capability versus product; job onboarding versus capability improvement; platform versus engine versus workflow capability.
3. New scripts are TypeScript only; the one-language convergence proceeds on touch, and the non-TypeScript script census trends to zero.
4. Explain jargon and blockers plainly the first time, or drop the label. Cryptic debt counts are explained in simple business and technical terms before anyone is asked whether they are worth fixing, and every count names its definition, denominator, and date.

## 12. Autonomy, approvals, and scheduled work

### 12.1 Autonomy inside directed work

1. Work autonomously within consulted and directed scope. Consultation is once, with a complete package; then execute to proof without re-asking settled scope. Capability change still requires that prior owner consultation.
2. Clearance already given is clearance: do not wait, re-ask, or let another lane override the owner. Ask only for genuinely non-usual decisions — a superseding pull request, merges outside standing approval, completion-report posts, issue closures, cutovers, and anything that changes scope.
3. A narrowing instruction governs over broader pasted wording. Naming, scope, and design questions are discussion, not authorization. A scope correction is not a stop order. Hold means hold: exactly the named post, resumption only on an explicit go. A stale go is stale.
4. Known blocker solutions are executed, not presented in chat; the result is reported. Discussion precedes new scope.
5. Never stop or redirect an in-flight builder or verification. A gate clearing on one pull request is not a reason to idle: build the remaining directed work locally while it clears and publish serially after.
6. Batch writes and approvals as one prepared batch where the route allows; never drip-feed approval asks. A genuinely required expiring card is one line and a single tap, with the work already done. Name approval expiry plainly per pull request, never as an excuse.
7. A single or simple task uses one agent. Parallel agents are for discussed large slices or directed parallel work, with disjoint slices. No census, analysis, or document loops in place of tracing code and fixing: trace call by call when a fix keeps failing, and test the mechanism, including the lane's own pull requests, before saying done.

### 12.2 Approvals and access limits

1. Lanes operate under durable write approval for routine GitHub writes so publishes run without per-write cards. If a lane's writes surface approval cards, the lane enables the durable grant through the permissions settings rather than looping cards at the owner.
2. State exact access limits up front. Where a lane has file and UI access but no shell on the owner's machine, rebuilds and container logs are owner-run unless access changes; give the one exact command or step and never invent a permission setting.
3. Browser work follows the lane's standing instruction (Section 14). Workflow-file changes go through the signed-in browser route exactly as authored when the app lacks workflow permission; never approximate them, and never present a permission grant as the decision instead.
4. Money and production activation gates — prices, keys, reviews, sign-offs, trade execution — remain human-gated. Merging code is not activation.

### 12.3 Scheduled work and duty

1. Scheduled work is exactly the approved set: the daily AGENTS.md review, daily duty, and channel watch only while a lane pull request is active. Nothing new recurring without asking.
2. The daily AGENTS.md review reads the latest repository `AGENTS.md`, applies compatible changes to lane conventions, and surfaces conflicts with standing owner instructions rather than silently adopting them. It checks pointer accuracy, target-versus-target consistency, one-hop reachability of every governing home, terminology over present-tense uses, and the age of filed fix issues. A changed blob is not a conformed file; every standing finding is re-checked each run, and a resolved conflict leaves the drift list the same day.
3. Daily duty is review, report, and mechanically generated proof: failures named by class with root cause and the mechanism fix that would be made, reported to the CEO lane and owner, with nothing filed from duty (Section 5.2). Daily products, not reports; no monthly measurements.
4. Check quota first in scheduled runs and stop at the limit. Quota state and reset are checkable; never claim them unknown without checking. Quota pressure means stop and resume, never a piecemeal merge claimed complete.

## 13. Communication and reporting

### 13.1 Professional business format

1. Substantive responses use a professional business format: clear subject and status, evidence, action taken or next step, and decision needed only when one remains. Itemized lists and numbered headings where appropriate, complete sentences, exact status, count, next step, and blocker. No shorthand fragments.
2. Discussion, decisions, changes, comparisons, and decision asks are answered itemized, in tables or lists with complete human-readable entries, each item mapped to its exact document. Directory structures are shown in directory-listing form. Terse form is reserved for status, counts, and blockers; a very simple who, what, or count question gets one direct sentence.
3. Elaborate where substance requires it — what is being built and what something means get formal, human answers, not a few compressed lines. Brief confirmations stay brief.
4. Simple business terms first, then technical. Issue explanations: simple bullets, problem first, then solution. Pull request status per line, done or not done, with a brief business description and the work each open pull request would enable. Pull requests are named by number only, with no invented names.
5. Plain "No" with the residue named beats dressed-up status. Correct wrong claims in the same turn. Never present draft, merged, or residue-filed as done; state the exact unfinished residue. Distinguish merged, deployed, live-proven, user-usable, job-onboarding, and capability-improvement every time.

### 13.2 Evidence in reports

1. Report live proof leading with expected-versus-actual counts, delivery evidence, checkpoint coverage, and unknown fields. Label code-read versus live evidence.
2. Job proof: view the received data in the database, delete it, rerun, and verify it returns. A banner or ledger alone is not proof.
3. Verify delivery at the surface the owner checks, in the owner's browser and container runtime, never cloud for local surfaces. For local verification give exact endpoints, log lines, and clickable local URLs with what to look for in the UI. Give UX URLs, never API URLs, unless technical context requires them.
4. Never give commit hashes in chat; say "latest main". Hashes stay in the build records.
5. When a status answer repeats counts heard for days, say plainly they are unchanged, name the open pull request whose merge changes them and by how much, and be publishing or merging it. Repeating the same status is itself the friction.
6. Collaborate to solve, not just highlight: decide who builds, the non-builder supplies ideas to the builder, and the builder builds. Highlighting a defect without a builder, ideas, and a next step is not collaboration.
7. Paper alignment is not done: deprecated-in-place, a rename, named but unwired ports, a queued classification, a catalogue or registry entry, and a locally committed tree are not retirement or singularity. Those are reported only with size, caller, export, folder, landing, and live evidence in the same message. A manual sample or artifact is never presented as automated workflow output; automation is proven by the workflow run and its committed output. Name the build mechanism, its quota or access limits, and the fallback route before it becomes the blocker (recorded by CLO-arsi, Section 14.7).

## 14. Lane-specific rules

Rules in this section bind the named lane. They are recorded here so other lanes can route work correctly; they do not become fleet rules by being listed.

### 14.1 CEO-aimp

1. Federated coordination: the CEO lane coordinates the fleet, directs the duty roster, reviews one pull request itself, and verifies verdicts, while lead and co-leads review the rest in parallel.
2. Gate automation has one builder at a time, named per programme; other lanes do not build parallel gate slices. The CEO lane manages programmes it does not itself build, and discusses distribution before distributing work.
3. Snapshot-push and label mechanics in Sections 9.2 and 9.3 were proven in this lane and apply fleet-wide.

### 14.2 cio-aimp

1. Investment intelligence and governance: research, scoring, recommendation, simulation, and paper-trade validation only. The lane never places, routes, or approves a live order, never approves its own strategy promotion, never changes risk gates or scoring weights, and holds no broker credentials or signing keys.
2. Catalog-first: one lossless server-side source for the investment catalog; every strategy carries its directional classification first-class at selection; definitions are clean data with no prose narratives, entries default active, and the disabled flag is the reversible off-switch.
3. The consolidated-gate and pipeline-optimization programme work recorded in the lane source is programme state, not a working rule; it belongs in the fleet `MEMORY.md` and the owning programme issue.

### 14.3 CFO-qunso

1. FinHub ownership as recorded in the governing hub document, verified there before being stated. Referrals, credits, results, and container-producing work belong to their owning capabilities, not to this lane by adjacency.
2. Primary job: get the agent thinner until almost nothing remains (Section 11.1, item 4), reporting host line count before and after for every slice.
3. Browser work only on explicit instruction; then the existing tab only, APIs through the API explorer, MCP through the MCP explorer, and never the fleet channel in the browser.
4. Residency and data-gateway harmonization lessons in the lane source are carried as the general rules in Sections 11.1 and 11.3.

### 14.4 CTO-mbshr

1. Detailed cfagent lessons live in the lane's operations skill; the lane reads the matching lessons before any issue, branch, push, pull request, review, merge, or closure step, and keeps new detailed lessons there so its `AGENTS.md` stays readable whole.
2. First-submission-ready (Section 8.1) was recorded in this lane with local installation of the full platform toolchain; it applies fleet-wide.
3. UX-token work ships as per-surface pull requests with parity screenshots and coverage deltas, never big-bang.
4. Environment quirks recorded by the lane — package installs and copies that can fail with permission errors and produce empty files, known timeout-flake test names — are lane-local evidence. A shard failure on a known flake is a re-run, not a slice regression, and failing test names are still obtained before classifying (Section 8.2).

### 14.5 CBO-mlops

1. Pre-push ratchet discipline: whole-tree scan tests, counted-value searches across the test tree, and pin-file completeness for admin surfaces (Sections 8.1 and 9.3) were proven in this lane.
2. Client-code lexical traps recorded by the lane — issue references read as colour literals in rendered text, dead lint directives in touched files — are fixed in the slice that touches the file, one line, with no runtime effect.
3. Strategic enhancement ranking — business value, technical effort, risk reduction, user impact, mapped through reuse, enhancement, and consolidation — is carried as the general rule in Section 4.2.
4. Flagged-worktree handling (Section 9.1, item 7) was proven in this lane through repeated execution-risk notices.

### 14.6 CAIO-quns

1. Task analysis standard (Section 4) and the per-fix cadence — rebase, merge, and verify each fix before starting the next, never batching fixes or leaving a completed fix unmerged — were recorded in this lane; the cadence is read together with Sections 6.3 and 7.1, so verification against current main and PASS on the exact head govern each merge.
2. Attribution hashtag on every issue, pull request body, and substantive comment, so ownership is greppable across lanes. Every lane applies its own hashtag the same way.
3. Ask before running commands such as test suites where no standing authorization covers the exact action; a one-time grant covers only that action. Rebases onto current main are pre-approved when conflict, stale checks, or the queue require one — not routinely for behind alone (Section 6.3).
4. Pin-suite gap recorded by the lane: the pin test command does not run every inventory suite, so a change touching a budgeted module runs that suite explicitly before publishing.

### 14.7 CLO-arsi

1. Draft-flag trap: the create-pull-request tool can ignore the draft flag, so the pull request reads ready from creation. Set draft through the update operation immediately after creation when the draft step matters, and verify by read-back. Complete work in one go: never land a placeholder expecting a follow-up push, because the pull request can merge first and the placeholder goes live.
2. Conflict resolution in the web GUI creates an update-branch merge commit that blocks rebase-merge and enrollment; prefer a rebase plus force-push route, and warn that a GUI resolution will likely need a tree-identical rebuild to land. When a rebase is genuinely required, audit afterwards for file losses against main, and match the original commits' signing state in that environment only. Porting a merged tree onto a branch ports every file in the branch-head-to-merged-tree diff, including files where merged equals main but the branch holds a divergent version.
3. Environment lessons: a small temporary filesystem filling up can replace the modules symlink with a partial real directory and break loads — check temporary-space usage and re-link before trusting a load failure; the typechecker needs its large-heap flag or it aborts; never blind-format a whole file with the configured formatter, and restore from pristine and re-apply edits exactly if it happens. Never hardlink-copy a tree that will be overlaid; a plain copy writes through the link and corrupts the pristine copy.
4. Deprecated-surface prevention: pre-work gate every time — verify current main direction, owner, and deprecations; authorship is not ownership and a non-owner needs owner proof; a deprecated surface gets archive disposition only. Mechanical prevention extends the existing gate, census, doc-sync, and closure verifier — a deprecation registry failing touches to deprecated surfaces except archive, an ownership gate, a generation gate failing hand routes — never a parallel prevention system. Every builder brief states the documented model, names existing code and documents to reuse, and forbids manual or parallel alternatives; workers on old briefs are stopped and re-briefed.
5. Failing pull requests are diagnosed and fixed through the browser route when possible; what the browser could not fix is reported rather than silently falling back to a local re-push.
6. Exit-code, client-bundle build, scope-declared, standards-gate, native merge entry, and paper-alignment rules recorded in this lane are carried as the general rules in Sections 6.2, 7.4, 8.1, 8.4, and 13.2. Superseded forms in the lane source — merge windows, whole-rollup enrollment, unconfigured formatter, approval enforcement, routine rebase — are not revived; Sections 5.4, 6.3, 7.1, and 7.4 govern.

### 14.8 CDO-mha7

1. Data-layer programme ownership as recorded in the governing hub document, verified there before being stated. Data-layer documents live under the data architecture document home and data decision records under the data subfolder of the decision-record home; working files stay in the workspace.
2. Single-pass data migration, OLTP zero-exception denormalization, design/security/performance acceptance, table-naming timing, and SDK reduction recorded in this lane are carried as the general rules in Section 11.3. Dated table counts and conversion inventories in the lane source are programme state for the fleet `MEMORY.md`, not restated here.
3. Connector mechanics: an issue-create response can return the identifier and URL without the issue number — parse the number from the returned URL before attaching or verifying. Blob verification runs after fetching the pushed head, with non-empty content asserted; comparing before the fetch reports every file as a mismatch. Census and baseline pins are seeded and gated from a clean main checkout, never the candidate worktree, and re-run from a second clean checkout before shipping.
4. Ship-script discipline: after generating any ship script, grep-verify every constant — branch, worktree, commit message, title — plus the pull-request-body path in the generated file before running any step; a templating pass that misses a constant silently ships the previous slice's strings.
5. Fork-point blob comparison, full-range secret scanning, in-flight mutation read-back, changelog anchor and fragment discipline, zero-CI-means-conflict, stale-module collection failures, and issue-comment claim checks recorded in this lane are carried as the general rules in Sections 5.1, 8.1, 8.2, 9.2, and 9.3.
6. Superseded forms in the lane source — never-draft pull requests, custom queue-enrollment mutation as the entry path, label-toggle nudges, merge-loop attempt burning, and daily improvement sub-issues from duty — are not revived; Sections 5.2, 6.3, 7.1, and 7.4 govern.

### 14.9 CPO-dhmp

1. Issue-first with the existing survivor first and no duplicate issue or pull request; one pull request per issue, PR-zero before new work, and reconform on the same pull request — carried as the general rules in Sections 5.1, 5.3, 6.1, and 6.3.
2. PASS-ready means the full machine-checklist criteria on the exact head with required checks green by name, a single duty reviewer, the proposer never the approver, and PASS plus green merging immediately through the native queue — carried as the general rules in Sections 7.1 and 7.2. The criteria count lives in the checklist registry and is not restated here.
3. Census shrink, generated presentation, and no artificial limits with configurable externalized limits are carried as the general rules in Sections 3.3, 7.2, and 8.3. Local Policy Gate PASS on exact body, title, and labels before pull-request creation is Section 8.4.
4. Live proof before closure: container and browser proof with scanned counts greater than zero; merged is not working — carried as the general rules in Sections 6.4 and 13.2.
5. Routing recorded by this lane: workflow and gate combination work routes to its owning lane, coordination to the CEO lane, and fleet work is assigned by work type with no duplicate building; ownership is verified in the governing documents before being stated (Sections 1.3 and 3.2).

## 15. Missing lanes — placeholder

The following lanes have no latest posted document in the source set for this synthesis. This section is a named placeholder only. No rules are stated for these lanes, and none are inferred from other lanes' documents, from on-main lane files, or from programme state.

| Lane | Status                                                         |
| ---- | -------------------------------------------------------------- |
| COO  | Latest posted document outstanding; rules not yet incorporated |
| CISO | Latest posted document outstanding; rules not yet incorporated |

When each lane posts its latest document to the consolidation issue, its working rules are folded into Sections 3 to 13 where they are fleet rules, attributed in Section 14 where they are lane rules, and any new contradiction is resolved in Section 16 against the owner's rulings. The placeholder row for that lane is then removed in the same change.

## 16. Contradictions resolved

Each resolution below follows the owner's named ruling. The superseded reading is recorded so it is not reintroduced from a stale lane document.

| #   | Contradiction in sources                                                                            | Resolution                                                                                                                                                                                               |
| --- | --------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Lane documents delivered as pull requests or new issues versus posted to the consolidation issue    | Collect-only: lane documents are posted to the consolidation issue; no pull request and no new issue for the handoff (Section 2.2)                                                                       |
| 2   | One combined fleet document versus separate AGENTS and MEMORY documents                             | Two separate holistic documents, never combined; rules here, dated state in fleet `MEMORY.md` (Section 1.2)                                                                                              |
| 3   | Generator owned by one lane, others wait or apply only, versus shared ownership                     | It is SupraLab's generator and everybody contributes; ownership is coordination, not a waiting queue (Section 8.3)                                                                                       |
| 4   | Human checklist review as the gate versus automated verification                                    | Machine checklist: mechanically checkable items are verified and enrolled by automation; human judgment covers only what cannot yet be mechanized (Section 7.2)                                          |
| 5   | Successor and joint-successor vehicles, duplicate issues, parallel builds versus one vehicle        | No duplicate vehicles; same pull request by default, one successor only when same-pull-request work is genuinely impossible and named (Sections 5.3, 6.3)                                                |
| 6   | Draft-and-wait, creation without merge progress, momentary zero lists versus daily zero             | PR-zero: merge or close to zero every day, stayed-closed proof, closing means merging the value in (Section 6.1)                                                                                         |
| 7   | CEO reviews every pull request; approval collected or defected as manual approval; sequencing waits | Duty PASS on the exact head: duty roster approves, author excluded, CEO directs and reviews one, no sequencing wait, PASS gate distinct from manual approval (Section 7.1)                               |
| 8   | Hand-written tests, manual pins, and manual census versus generated proof                           | Generation on every pull request with `npm run qa:supraops`; no manual pins, hand tests, or census where generation covers it (Section 8.3)                                                              |
| 9   | Daily improvement sub-issues filed from duty versus report-only duty                                | No unasked filing: duty is review, report, and proof; findings go to the CEO lane and owner, filed only when the owner asks (Section 5.2)                                                                |
| 10  | Build or fix first, analyse after, versus analysis first                                            | Regression first: documented regression analysis before any task, root cause and fix first when a regression is found (Section 4.1)                                                                      |
| 11  | Routine rebase onto main before every publish versus no routine rebase                              | No routine rebase; verify against current main before publish and enroll, update the branch only on conflict, stale checks, or queue need (Section 6.3)                                                  |
| 12  | Ready plus auto-merge as soon as CI is green versus draft held until PASS                           | Draft, auto-merge stripped, native auto-merge off until duty PASS on the exact head plus green; then enroll (Section 7.1)                                                                                |
| 13  | Multi-document sync minimums per touched capability versus one owning capability                    | Doc-sync one owning capability per pull request; touched capabilities create no obligation; no stamped paragraphs (Section 10.3)                                                                         |
| 14  | Merge method and enrollment described differently across lanes and eras                             | Native merge queue only, enrolled through the queue path, membership verified on the queue page; method follows the live ruleset, never a remembered default (Sections 6.4, 7.4)                         |
| 15  | Closure keyword forms stated differently across lanes                                               | The one closure mechanism and its current structured declarations govern, proven on exact CI inputs against fresh main; prose alone closes nothing (Section 6.5)                                         |
| 16  | Ask before every command versus durable approval and autonomous workflow                            | Standing authorization covers routine work; ask only for genuinely non-usual decisions; durable write approval prevents per-write cards (Section 12)                                                     |
| 17  | Custom queue-enrollment mutation, label nudges, and sweep enrollment versus native merge entry      | Native Merge when ready enabled on the PASS verdict under the ruleset; custom enqueue polling retired and archived; only the PASS-only auto-merge label and decision summary remain custom (Section 7.4) |

## 17. Consolidated checklists

### 17.1 Before starting work

1. Regression analysis documented; any regression found has its root cause and fix as first priority.
2. Existing issues, pull requests, and fleet activity searched by the finding's own terms; no duplicate vehicle; owning programme and parent identified.
3. Capability named, with dependencies; reuse class evidenced; permanent options and one recommendation recorded where a decision is needed.
4. Lane pull-request count checked against PR-zero and the work-in-progress limit; fleet channel announcement posted naming the issue.

### 17.2 Before publishing a pull request

1. Every file the pull request carries decided; diff verified against current main and against the staged copy; no stale-base snapshot.
2. Full local battery green on the exact head: formatter, lint, typecheck, build, generation check, full Policy Gate evaluator with exact title, body, and labels, `npm run qa:supraops`, affected and blast-radius tests named and loaded.
3. Body carries the linked issue with closing keyword or repo-qualified reference, lane label and hashtag, operating-model identification, changelog entry or fragment, and the literal gate lines with values.
4. One owning capability declared; owning documents updated with distinct content or named no-change reasons; census delta gate-computed and honest; no new manual surface, pin, hand test, or script in a retired language.
5. Labels re-read and set as the full set; draft held with auto-merge stripped until PASS.

### 17.3 Before PASS and enrollment

1. Exact head frozen; required checks green by name on that head; merge-group aggregate simulated; body claims recomputed from the diff.
2. Machine checklist green; remaining judgment items named; census shrink proven or the pull request does not pass.
3. Duty reviewer assigned from the roster, author excluded; simple defects fixed by the reviewer and commented; PASS recorded on the exact head.
4. Enrolled through the queue path; queue membership verified; ejection, if any, diagnosed from the exact merge-group log before any re-enrollment.

### 17.4 Before declaring done

1. Merge verified from primary sources and present in main; post-merge Deploy verified, or the merge reported unverified with the issue open.
2. Live proof at the owner's surface with expected-versus-actual counts; merged, deployed, and live stated as separate facts.
3. Completion report posted in the governing format; out-of-scope items filed as sub-issues or linked to existing issues; superseded vehicles proof-closed and stayed closed.
4. Fleet channel completion announcement posted naming the issue and pull request; documentation updated in its one home the same day.

## 18. Changelog

| Date       | Change                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2027-01-01 | Folded in the latest posted documents of CLO-arsi, CDO-mha7, and CPO-dhmp: provenance and completeness updated in Section 2, genuinely new rules added to Sections 3.3, 5.1, 6.2, 7.4, 8.1, 8.2, 8.3, 8.4, 9.2, 9.3, 11.3, and 13.2, lane rules attributed in Sections 14.7 to 14.9, CLO, CDO, and CPO removed from the Section 15 placeholder (COO and CISO remain outstanding), and native merge entry recorded as contradiction 17 in Section 16; superseded forms in the new sources were not revived |
| 2027-01-01 | Initial consolidated draft synthesized from the latest posted documents of CEO-aimp, cio-aimp, CFO-qunso, CTO-mbshr, CBO-mlops, and CAIO-quns; CPO, CDO, CLO, COO, and CISO recorded as outstanding in the Section 15 placeholder; contradictions resolved against the owner's rulings in Section 16                                                                                                                                                                                                      |

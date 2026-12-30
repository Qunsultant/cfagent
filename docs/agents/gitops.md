# GitHub Engineering and Delivery Policy for Agents

> Delivery model: how work moves from product need to live proof
> (product-first vertical slices, WIP limits, queue-only merge
> sequencing, census deletion, no foundation-only completion,
> build-versus-adopt) is defined once in
> [`docs/supra/supraops.md`](../supra/supraops.md) "Delivery model".
> This document owns GitHub mechanics only and points there rather
> than restating the model.

Use this document as a repository policy, for example `docs/engineering/github-agent-policy.md`, and reference it from `AGENTS.md`.

This policy supports parallel issue work on separate branches. Each PR follows its own checks, merge requirements, and post-merge verification. Explicit dependencies and production activations may require ordering; unrelated work does not wait for another PR’s merge or post-merge checks.

---

SupraOps phase sections in `docs/supra/supraops.md` are the sole home for phase rules; this file points there and keeps GitHub mechanics only (#8758 slice 5).

SupraOps sections (single reference): [supraops/README.md](supraops/README.md) — build, verify, deliver, release, operate, automate documents live there. This file keeps issue lifecycle and completion report. #CDO-mha7

## 1. Purpose and applicability

This policy governs agents performing:

- Repository inspection.
- Issue planning and implementation.
- Branching and synchronization.
- Testing and code review.
- Pull-request creation and merging.
- CI/CD maintenance.
- Release preparation and deployment.
- Incident remediation and maintenance.

Use `main` as the integration branch unless the repository explicitly specifies another default branch.

### Policy terminology

- MUST: mandatory.
- SHOULD: expected unless a documented reason justifies an alternative.
- MAY: optional within granted authority.

Repository policies cannot override higher-priority security requirements, tool authorization, or required human approvals.

---

## 2. Non-negotiable operating rules

1. Every implementation change MUST have a GitHub issue.
2. Every change to `main` MUST arrive through a pull request.
3. Start each issue from the latest healthy `main`.
4. Fetch and synchronize before implementation, before requesting final review, and before merge when required.
5. Use one issue-scoped branch and one focused PR per issue. An agent may hold several issue-scoped branches at once under §20 (parallel delivery); one branch per issue is never waived.
6. Follow test-driven development for behavior changes.
7. Resolve required reviews, conversations, and checks before merging.
8. Independent issues MAY be developed in parallel on separate branches; declare and respect explicit dependencies.
9. Verify the post-merge Deploy run and applicable continuous-delivery checks before the merged issue is Done. This verification does not block starting or continuing unrelated work.
10. If required CI/CD fails, stop merges that depend on the unhealthy `main` state and restore a healthy state; unrelated implementation work may continue.
11. Never bypass checks, weaken tests, or conceal failures to make a PR appear ready.
12. Never claim completion without links or recorded evidence.
13. Never push directly to protected branches.
14. Every issue and PR MUST include the author's agent hashtag (e.g. #muse, #mubasher, #copilot) for attribution.
15. Never overwrite another contributor’s work.
16. Never publish, deploy, merge, delete, or change repository settings without the required authorization.
17. Every issue title MUST name its SupraHub capability, product, feature, and Build/Optimize/Retire verb in the title itself (§5).
18. All changes MUST be systematic, systemic, platform-wide, full-stack, and with no loose ends. Every change MUST be defined and implemented once and only once and reused without duplication (§5).
19. Every issue MUST name the SupraStack capabilities it uses at runtime, the capabilities it does not use, the workflows it changes, the SupraFlo residency it runs on (default R2 always), and its live-verification plan (non-cloud browser by default, performed autonomously) (§5).
20. Every change MUST conform to `docs/supra/suprahub.md` (the platform definition): any PR touching a hub, a capability, or the composition names the owning hub and the capability with its Build/Optimize/Retire verb, and states that no existing implementation is duplicated (§5).

### Required issue lifecycle

```text
Ready
→ In progress
→ PR open
→ Review and CI
→ Approved
→ Merged
→ Post-merge verified
→ Done
```

“PR opened,” “tests passed locally,” and “merged” are not individually sufficient to declare the issue done.

---

## 3. Authorization and external actions

Moved to [`authorization-and-external-actions.md`](authorization-and-external-actions.md) under #7724 — process document indexed in [`process-index.md`](process-index.md). This section is a pointer only; the process document governs.

## 4. Repository reconnaissance

Moved to [`repository-reconnaissance.md`](repository-reconnaissance.md) under #7724 — process document indexed in [`process-index.md`](process-index.md). This section is a pointer only; the process document governs.

## 5. Issue management and specification

### Always use an issue

**Native GitHub issue types (owner direction 2026-12-15).** Every issue
carries a native GitHub issue type, set at creation and verified by
reading the issue back — labels/titles never substitute for the type.
Mapping: **Epic** = program parent (e.g. Composable #7665) once the org
enables an Epic type; **Feature** = capability program / new capability
(e.g. SupraIVV #7770 and the 31 capability programs under #7665, typed
Feature 2026-12-15); **Task** = slice/sub-issue work; **Bug** = defect.
Verified 2026-12-15 via `list_issue_types`: only Task, Bug, Feature are
enabled for Qunsultant/cfagent — no Epic type exists, so program parents
carry Feature until an org admin creates Epic in organization settings,
then parents are re-typed Epic in one sweep. Daily duty checks new issues
for a native type; an untyped issue is a named governance failure.

Before coding:

1. Search for an existing matching issue.
2. Reuse it when appropriate.
3. Otherwise prepare and create a new issue with required approval.
4. Establish ownership to avoid duplicate implementation.

Documentation, dependencies, CI fixes, refactors, and release automation also require issues.

Private security findings MUST use the approved private reporting process rather than a public issue.

### Required issue template

Every issue carries its creating agent's name as a hashtag in the `## Agent` field — attribution is how lanes establish ownership and answer "whose work is this?" without archaeology (owner direction, 2026-10-20).

The issue templates live in `.github/ISSUE_TEMPLATE/` on the default branch — GitHub reads issue templates only from that directory, so a template anywhere else never surfaces in the New Issue chooser. Every template carries a per-doc conformance checklist (hubs/README.md, enterprise/ADD.md, standards.md, gitops.md, tech-standards.md, anti-drift.md, ux-architecture.md) and a required before/after journey-impact statement; an issue with an unanswered checklist line or a missing journey-impact statement is incomplete. The template also carries a required `## Reuse class` section (reuse / enhancement / new, with evidence — see Reuse class below) and a `## Dependencies` section that is the ordering record for prioritization (see Dependencies for prioritization below). Both live templates — `.github/ISSUE_TEMPLATE/task.yml` (the form) and `.github/ISSUE_TEMPLATE/task.md` (the markdown template) — carry both sections, kept in sync.

Task issues also carry a Full-stack coverage section (issue #4914): an architecture-first mapping table (one row per layer — 15-factors, full-stack areas, platforms enabled), a domain declaration, and a multi-dimensional enablement checklist, with one sub-issue per full-stack area; the tables live in `.github/ISSUE_TEMPLATE/task.md`.

Every issue title MUST use this grammar: `[SupraHub: <SupraStack capability>][Product: <product>][Feature: <feature>] <Build|Optimize|Retire> …`. Capability, product, feature, and verb MUST all appear in the title itself. The issue body MUST mirror the same four fields as literal lines (`SupraHub capability:`, `Product:`, `Feature:`, `Verb:`). Capability names are validated against `docs/supra/supralab.md`; product and feature names are validated against SupraReg. The product is SupraHub; cfagent is the repository name only and MUST never appear as the Product value — Policy Gate check (x) rejects it in PR title/body. A title/body mismatch, an unregistered capability, or an unregistered product/feature is a review finding fixed before merge.

Every issue MUST also name its use-case and user-journey and list all SupraStack capabilities built/optimized/retired for that use-case and user-journey, each capability with its own Build/Optimize/Retire verb. All changes MUST be systematic, systemic, platform-wide, full-stack, and with no loose ends; every change MUST be defined and implemented once and only once and reused without duplication.

Every issue MUST also name the five runtime answers for that use-case and user-journey: the SupraStack capabilities used at runtime, each with its role; the SupraStack capabilities NOT used at runtime, each with a reason; the workflows changed, with job families / job specs and residency; the SupraFlo residency the change runs on (default R2 always); and the live-verification plan — the production surfaces with expected-versus-actual counts, verified in the non-cloud browser by default, performed autonomously.

Every issue MUST also state its SupraHub conformance: the owning hub, the capability and its Build/Optimize/Retire verb, and that no existing implementation is duplicated (gitops §2 rule 19). Work conforms to `docs/supra/suprahub.md`, the platform definition; the conformance pin test (`tests/suprahub_conformance_7111.test.ts`) keeps the document's own consistency machine-checked.

```markdown
## Agent

#<agent-hashtag>

## SupraHub title fields

Issue title grammar: `[SupraHub: <SupraStack capability>][Product: <product>][Feature: <feature>] <Build|Optimize|Retire> …`
SupraHub capability:
Product: SupraHub
Feature:
Verb:

## Type

Type selection + label (check one; the selected type and label must match. The issue title uses the SupraHub grammar above, not a type prefix):

- [ ] Enterprise Architecture + `ent-arch` (+ `architecture`): cross-cutting architecture decision, standard, pattern, or governance item (usually epic or ADR-linked)
- [ ] Bug + `bug`: defect in shipped behavior
- [ ] Enhancement + `enhancement`: new or improved capability
- [ ] Fix + `fix`: planned correction (non-urgent)
- [ ] Hotfix + `hotfix`: urgent production fix (emergency rules, gitops §18.2, still apply)
- [ ] Task (`lane:<lane>` label still required)

## Size

Estimate the work, not the importance. Pick one.

- [ ] Small — one focused change, one PR, no migration, no cross-surface coordination
- [ ] Medium — several files or one migration, one PR, coordination with one other surface or lane
- [ ] Large — multi-slice work, migrations, or cross-lane coordination; split into smaller issues (each one-PR-sized) — a sub-issue's work never spans multiple PRs (gitops §5, issue #4072)

## Priority

How urgent this is, not how big it is. Pick one.

- [ ] Low — nice to have; no deadline, deferrable without user impact
- [ ] Medium — needed for a planned milestone; short deferral acceptable
- [ ] High — blocks users, a release, or another lane's work; needs prompt attention

## Problem

What is wrong or missing?

## Outcome

What observable result is required?

## User journey

Use-case:
User-journey:
Journey (which user journey this change serves):
User (who the user is):
How value surfaces in UX (what the user sees/does differently):

Journey impact — REQUIRED before/after statement (an issue without it is incomplete):

- Journey today (how it works now, before this change):
- Journey after this change (how it works once this lands):
- What the user sees/does differently (be specific; where the change touches navigation, name the nav/preset states — which items appear/disappear, which preset is active, what an empty selection shows):

### SupraStack capabilities for this use-case and user-journey

List every SupraStack capability built/optimized/retired for this use-case and user-journey. Each capability carries its own verb.

| Capability | Verb                      | Role in this use-case / user-journey |
| ---------- | ------------------------- | ------------------------------------ |
|            | Build / Optimize / Retire |                                      |

### SupraStack capabilities used at runtime (REQUIRED)

List every SupraStack capability this change uses when it runs, each with its role in this use-case / user-journey. A capability the run does not exercise belongs in the not-used list below, not here.

| Capability | Role in this use-case / user-journey |
| ---------- | ------------------------------------ |
|            |                                      |

### SupraStack capabilities NOT used at runtime (REQUIRED)

List every SupraStack capability this change does NOT use when it runs, each with a reason. A capability listed here must not appear in the used list above.

| Capability | Reason not used |
| ---------- | --------------- |
|            |                 |

### Workflows changed (REQUIRED)

Name every workflow this change touches: job families / job specs, and the SupraFlo residency each runs on.

| Workflow / job family | Job spec | Residency |
| --------------------- | -------- | --------- |
|                       |          |           |

### Residency (REQUIRED)

Which SupraFlo residency does this change run on? Residency: R2 (default R2 always). Any other residency needs a named reason.

Residency:

### Live-verification plan (REQUIRED)

How this change will be verified live: the production surfaces, with expected-versus-actual counts where counts apply. Verification runs in the non-cloud browser by default, performed autonomously.

| Surface | Expected | Actual (fill after the run) |
| ------- | -------- | --------------------------- |
|         |          |                             |

### SupraHub conformance (REQUIRED)

Work conforms to `docs/supra/suprahub.md` (gitops §2 rule 19). Name the owning hub, the capability and its verb, and state that no existing implementation is duplicated.

| Owning hub | Capability | Verb                      | No existing implementation duplicated (yes + evidence / no + reason) |
| ---------- | ---------- | ------------------------- | -------------------------------------------------------------------- |
|            |            | Build / Optimize / Retire |                                                                      |

## Existing / similar issues (required — search BEFORE creating)

- [ ] I searched existing issues (open and closed) for the same or similar work before creating this issue.
- Same or similar issues found (reference each by number; state whether it already covers this work, only overlaps it, or is distinct):
  - #NNNN — <title> — <covers / overlaps / distinct because …>
  - (If none found, write "None found" and give the search terms used below.)
- Search terms used:
- If an existing issue already covers this work, do NOT create a duplicate — comment on that issue instead. A new issue is justified only when no existing issue covers it, or when the difference is stated above. (Record confirmed relationships under Related issues below.)

## Reuse class (required — pick one; definitions: gitops §7 "Reuse before you build")

- [ ] Reuse — this issue delivers its outcome using an existing mechanism as it stands (call it, route to it, expose its existing read path, remove a fallback branch). No behaviour change.
- [ ] Enhancement — this issue delivers its outcome by extending or changing an existing mechanism's behaviour (new fields, branches, parameters, or a surface on something that already exists). State the §7 sub-kind: enhance / optimize / consolidate.
- [ ] New — this issue builds a mechanism or behaviour with no existing counterpart (new store, workflow, endpoint, surface, or mode). Last option.
- Reused mechanism (name + file:line, or "none — new"):
- Enhancement sub-kind and what changes (enhance / optimize / consolidate; or "n/a"):
- Search confirming nothing exists (for New: terms + what was checked; or "n/a"):

## SupraOne identification (required — every issue, from 2026-12-23)

SupraOne: <create | consolidate | deprecate | archive | none — reason>
Existing implementation searched: <what was searched, where, result>
Survivor: <the one implementation that survives, or n/a with reason>
Successor: <exact successor path/door for deprecate/archive, or n/a with reason>
Evidence record: <deprecation-process §10 record, required for deprecate/archive; otherwise n/a>
Model: `docs/supra/supraone.md` — Create on reuse proof, Survivor on evidence, Deprecate on proof better-or-equivalent, Archive on evidence.

## Related issues

Parent epic:
Blocks / Blocked by:
Related:
Supersedes:

## Scope

Included:
Excluded:
Scope discipline: every item excluded from this issue gets its own sub-issue under this issue, created at the time it is identified and linked under Related issues — never left as a follow-up note, TODO, or 'future work' line. An excluded item with no sub-issue is a review finding. Title it `[Out-of-Scope] <thing>` (issue #4099): anything this work identifies as out of scope, or as not considered, gets its own sub-issue under the relevant parent with that title, a one-line reason it is out of scope, and a link to the work that surfaced it.

## Surface checklist (REQUIRED — every line answered)

Mark every surface Touched with evidence or Not-applicable with a reason. An unanswered surface makes the issue incomplete.

| Surface     | Touched / not-applicable | Evidence or reason |
| ----------- | ------------------------ | ------------------ |
| UX          |                          |                    |
| API         |                          |                    |
| MCP         |                          |                    |
| Chat        |                          |                    |
| Schedule    |                          |                    |
| Residencies |                          |                    |
| Doors       |                          |                    |

## Systemic check (REQUIRED)

Existing machinery reused/enhanced:
Census/pin (the census or pin that keeps this change converged, or the new pin added in this PR):

## Loose-ends register (REQUIRED)

List every out-of-scope or not-considered item with its filed `[Out-of-Scope]` sub-issue link, or write None. §15 cannot be posted as PASS while any out-of-scope item lacks a filed sub-issue link.

## Full-stack coverage (architecture-first — REQUIRED)

Architecture first: one row per architecture layer, then the 15-factors mapped to that layer, then the full-stack areas mapped to that layer, then the platforms that layer enables. Layer rows, factor mappings, and full-stack mappings are fixed — do not edit them. Fill the Platforms column from the Domain table below, starting from the owning platform shown, and fill Status per row. A trailing `+` means: add the domain platform(s) this change affects. An unanswered row makes the issue incomplete. Factor numbers follow `docs/architecture/enterprise/ADD.md` §10.1 (fifteen-factor formulation): 1 One codebase, 2 API first, 3 Dependency management, 4 Design/build/release/run, 5 Configuration/credentials/code, 6 Logs, 7 Disposability, 8 Backing services, 9 Environment parity, 10 Administrative processes, 11 Port binding, 12 Stateless processes, 13 Concurrency, 14 Telemetry, 15 Authentication/authorization.

| Row  | Architecture layer   | 15-factor(s)                             | Full-stack area(s)     | Platform(s) enabled (fill from the Domain table; owning platform shown) | Status / evidence (Done + evidence, or N/A + reason) |
| ---- | -------------------- | ---------------------------------------- | ---------------------- | ----------------------------------------------------------------------- | ---------------------------------------------------- |
| L-1  | UX                   | 2, 9                                     | FS-1                   | D-6 CPO Product and experience (owning) +                               |                                                      |
| L-2  | Product architecture | 1, 2, 3, 7, 9, 12, 13                    | FS-1, FS-3             | D-6 CPO Product and experience; D-8 +                                   |                                                      |
| L-3  | Application          | 1, 2, 3, 5, 6, 7, 10, 11, 12, 13, 14, 15 | FS-2, FS-3, FS-4, FS-7 | D-8 CTO Technology and engineering (owning); D-10, D-16, D-18 +         |                                                      |
| L-4  | Data/storage         | 5, 8, 12                                 | FS-6                   | D-9 CDO Data and knowledge (owning) +                                   |                                                      |
| L-5  | Infrastructure       | 4, 5, 8, 9, 12, 14                       | FS-6, FS-8             | D-9 CDO Data and knowledge; D-7, D-8 +                                  |                                                      |
| L-6  | Network              | 2, 11, 15                                | FS-4                   | D-8 CTO Technology and engineering (owning) +                           |                                                      |
| L-7  | Integration          | 2, 7, 8, 10, 11, 13, 14, 15              | FS-4, FS-5, FS-7       | D-8 CTO Technology and engineering; D-10 +                              |                                                      |
| L-8  | Security             | 5, 6, 14, 15                             | FS-2                   | D-16 CISO Security and trust; D-18, D-8                                 |                                                      |
| L-9  | Observability        | 4, 5, 6, 9, 14, 15                       | FS-2, FS-8             | D-16 CISO Security and trust; D-18, D-8, D-7                            |                                                      |
| L-10 | Error-reporting      | 5, 6, 14, 15                             | FS-2                   | D-16 CISO Security and trust; D-18, D-8                                 |                                                      |
| L-11 | Agentic              | 2, 7, 8, 10, 13, 14, 15                  | FS-5, FS-7             | D-10 CAIO AI, agent, and improvement (owning); D-8 +                    |                                                      |

### Full-stack area sub-issues (one per area — REQUIRED)

Title each sub-issue `[Full-stack] <area>`. The parent closes only when every area sub-issue is closed. FS-2's scope is the `docs/architecture/enterprise/ADD-guidelines.md` AOP definition (Exception Handling, Coded Messages, Logging, Externalized Configuration, Security, Transaction Management).

| Area                                                                                                                    | Sub-issue | Status | Evidence |
| ----------------------------------------------------------------------------------------------------------------------- | --------- | ------ | -------- |
| FS-1 UX-URL (deployed page/route, UX-architecture conformance)                                                          |           |        |          |
| FS-2 AOP compliance (transactions, security, exceptions, coded messages, logging, error reporting, externalized config) |           |        |          |
| FS-3 Services (reused/created)                                                                                          |           |        |          |
| FS-4 API endpoints                                                                                                      |           |        |          |
| FS-5 MCP endpoints                                                                                                      |           |        |          |
| FS-6 Data layer (D1/DO, Vectorize, R2, AI search)                                                                       |           |        |          |
| FS-7 Agentic capabilities (channels, tools, schedules, workflows, copilots/autopilot)                                   |           |        |          |
| FS-8 Release & operations (build/release/run, rollout/rollback)                                                         |           |        |          |

### Domain declaration (REQUIRED — name every domain the change touches; platform names verbatim from `docs/supra/hubs/README.md` §1–§2)

| ID   | Domain / platform                                     | Applies to this change? (yes + note / no) |
| ---- | ----------------------------------------------------- | ----------------------------------------- |
| D-1  | Research                                              |                                           |
| D-2  | Trading                                               |                                           |
| D-3  | Payment                                               |                                           |
| D-4  | CEO — Organization and strategy platform              |                                           |
| D-5  | CBO — Business architecture and commercial platform   |                                           |
| D-6  | CPO — Product and experience platform                 |                                           |
| D-7  | COO — Operations and service-delivery platform        |                                           |
| D-8  | CTO — Technology and engineering platform             |                                           |
| D-9  | CDO — Data and knowledge platform                     |                                           |
| D-10 | CAIO — AI, agent, and improvement platform            |                                           |
| D-11 | CFO — Finance and capital platform                    |                                           |
| D-12 | CLO — Legal and obligation platform                   |                                           |
| D-13 | CIO — Investment and portfolio platform               |                                           |
| D-14 | Chief Research Officer — Research platform            |                                           |
| D-15 | CRO — Enterprise, investment, and model-risk platform |                                           |
| D-16 | CISO — Security and trust platform                    |                                           |
| D-17 | CCO — Compliance and market-integrity platform        |                                           |
| D-18 | CQO — Independent assurance platform                  |                                           |
| D-19 | Workforce — Human–agent workforce platform            |                                           |
| D-20 | Channels (name the channel)                           |                                           |
| D-21 | Other platform capability (name it)                   |                                           |

### Multi-dimensional enablement (REQUIRED — answer every line)

For each dimension state Enabled (this change adds it), Preserved (the change keeps it working, with evidence), or N/A (reason). A change must not silently narrow the platform to one provider, one broker, one user, one tenant, or one transaction at a time — any narrowing is a stated, reviewed decision recorded on the dimension's line, never an accident of implementation.

| ID   | Dimension                      | Answer |
| ---- | ------------------------------ | ------ |
| M-1  | Multi-data-provider            |        |
| M-2  | Multi-broker                   |        |
| M-3  | Multi-user                     |        |
| M-4  | Multi-tenant                   |        |
| M-5  | Multi-transaction              |        |
| M-6  | Concurrency                    |        |
| M-7  | Parallelism                    |        |
| M-8  | Multi-asset-class              |        |
| M-9  | Multi-channel                  |        |
| M-10 | Multi-environment (paper/live) |        |

### Coverage rules (fixed — do not edit)

| ID  | Rule                                                                                                                                                                                                                                                                                                          |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R-1 | Full coverage is the default: every layer row is implemented, evidenced through its full-stack areas' sub-issues, or recorded N/A with a reason; every full-stack area is Done with evidence or N/A with a reason. Unanswered = incomplete.                                                                   |
| R-2 | One sub-issue per full-stack area (see the ledger above). An N/A area's sub-issue closes with the N/A reason recorded.                                                                                                                                                                                        |
| R-3 | Platforms column: fill per layer row from the Domain table. Implemented rows name at least one platform; an empty cell on an implemented row is incomplete.                                                                                                                                                   |
| R-4 | Consistency: every platform named in the Domain declaration appears in at least one Platforms cell, and every platform in a Platforms cell is named in the Domain declaration or justified on the row.                                                                                                        |
| R-5 | No forced mappings: a layer row maps only to factors, areas, and platforms that genuinely apply.                                                                                                                                                                                                              |
| R-6 | Scope discipline (#4099): every excluded item gets its own sub-issue, created when identified — never a follow-up note, TODO, or 'future work' line.                                                                                                                                                          |
| R-7 | Scoped issues: an issue may be scoped to specific layer(s)/area(s) — state the scope in the Domain declaration and the table — but every out-of-scope full-stack area then gets its own `[Full-stack] <area>` sub-issue. N/A is reserved for areas that genuinely do not apply at all; scoped-out is not N/A. |

## Acceptance criteria

- [ ] Observable, testable criterion
- [ ] Failure/recovery criterion
- [ ] Relevant regression criterion

## Test plan

## Dependencies (for prioritization — the ordering record; Parallelism states whether this issue can start)

Blocking — this issue cannot start (or cannot merge) until these land. Each entry states the dependency's state and what it unblocks. A blocked slice names its unblocker here and states what is blocked; never work around a dependency (no parallel re-implementation, no silent fallback). If a dependency's state changes, update this section in the same PR that discovers it. A cross-lane need is a blocking dependency on that lane's separately created and assigned issue — link it here, do not fold their work into this issue.

- [ ] #NNNN — <title> — state: open / merged / blocked — unblocks: <what this issue needs from it>
- (None — write "None" if there are no blocking dependencies.)
  Related — linked work that is not blocking (parent, sub-issue, adjacent):
- #NNNN — <title> — <role>
  Blocked by this issue — work waiting on this issue (reverse dependencies, if any):
- #NNNN — <title>
- (None — write "None" if nothing waits on this issue.)

## Parallelism (issue #4070)

Parallel or Serial:
Depends on: see ## Dependencies (Blocking) — the list lives there, not here; do not duplicate it.
Conflicts with (shared files/surfaces, or none):

## Change management (expected)

Expected impact:
Migration and data impact:
Rollout plan:
Rollback plan:
Communication:

## Conformance (no drift — docs/compliance)

No UX drift, no architecture drift, no rework, no regression — reuse is mandatory.
UX surfaces touched + primitives/tokens used (or none):
Architecture surfaces touched + patterns/boundaries/ADRs followed (or none):
Reused surfaces (existing implementations reused — must match the ## Reuse class above):
Rework justification (if rebuilding an existing capability, why — otherwise none):
Regression risk + pins preserving existing behavior:

### Per-doc conformance checklist (REQUIRED — answer every line; an unanswered line makes the issue incomplete)

For each doc, write `applies (evidence: …)` or `N/A (reason: …)`:

- [ ] `docs/supra/hubs/README.md` — applies (evidence: ) / N/A (reason: )
- [ ] `docs/architecture/enterprise/ADD.md` — applies (evidence: ) / N/A (reason: )
- [ ] `docs/architecture/standards/standards.md` — applies (evidence: ) / N/A (reason: )
- [ ] `docs/agents/gitops.md` — applies (evidence: ) / N/A (reason: )
- [ ] `docs/architecture/foundations/technology/tech-standards.md` — applies (evidence: ) / N/A (reason: )
- [ ] `docs/compliance/anti-drift.md` — applies (evidence: ) / N/A (reason: )
- [ ] `docs/architecture/domains/UX/ux-architecture.md` — applies (evidence: ) / N/A (reason: )

## Agentic design (docs/agents)

Allocation is a decision, not a default — do NOT turn every service into an agent.
Capability allocation (agent judgment vs deterministic service/tool, and why the agent earns its cost):
Coordinator / delegation path + evaluator (independent criteria):
Task state + records (durable task ledger, execution path recorded):
Adaptive policies + budgets (explicit, recorded; never-list compliance):
Deterministic rules kept in code (calculations, risk limits, authorization, accounting, schema validation — never in a model loop):

## Engineering standards

All development on this issue must follow:

- SOLID principles
- GoF design patterns
- GRASP patterns
- 15-factor app methodology
- Design thinking — start from the user journey and UX: name the journey this change serves and how its value surfaces in UX

## Standing guardrails

- TDD (gitops §7): every behavior change updates its pin tests in the same PR
- No silent nulls, no lazy fallbacks — fix root causes
- User-facing messages carry business errors, not technical errors; technical detail stays in logs
- Everything user-scoped, session-scoped, run-scoped — no shared mutable client state
- Incremental changes only — never silently remove a capability
- Verify against live production before calling it done — merged is not working
- Pre-merge: no routine rebase (docs/supra/supraops.md §11); run scripts/ci/verify-before-merge.sh; post-merge Deploy verification is mandatory
- Branch-as-lock when collaborating: check live fix/<issue>-\* branches and open PRs before claiming
- Never place or cancel a trade/order without explicit confirmation

## Completion report (gitops §15 — fill on close; the single document for this issue)

- Issue / Pull request / Integration (merged, target, resulting commit):
- Implementation (key decisions, alternatives, scope exclusions):
- Reuse class (as filed, or as changed with reason — reuse / enhancement / new + evidence):
- Test evidence (red, green, regression, integration/evaluation; CI runs; post-merge checks):
- Change management (actual: change type, impacted surfaces, migration and data impact, rollout plan, rollback plan, communication, changelog entry):
- Conformance (actual: UX primitives/tokens used, architecture boundaries followed, reused surfaces, rework justification, regression pins):
- Agentic design (actual: allocation as built, delegation path, evaluator, task records, policies/budgets, never-list compliance):
- Full-stack coverage (actual, keyed by L/FS/D/M IDs):
- Use-case and user-journey capability actuals (use-case, user-journey, and every SupraStack capability built/optimized/retired with its verb):
- Surface checklist actuals (UX, API, MCP, chat, schedule, residencies, doors — touched with evidence or not-applicable with reason):
- Systemic check actuals (existing machinery reused/enhanced and census/pin evidence):
- Loose-ends register actuals (every out-of-scope item with its filed sub-issue link, or none):
- Live verification (non-cloud browser production-surface evidence with expected-versus-actual counts where counts apply, or the named reason no live surface exists):
- Value and impact (value created, capabilities enhanced, competencies improved, value proposition, delivery channels, user journey):
- Risk and limitations (security, tenant isolation, compatibility, performance/cost; known test-coverage gaps stated explicitly):
- Delivery and release (migration, feature flag, deployment impact, rollback; release state, version, environment):
- Workflows operationalized:
- How to harness this value from UX:
- Process docs updated (file + commit, or none with reason):
- Follow-ups ledger (G2 rule — every follow-up IS a sub-issue under this issue; list its sub-issue number here, or an explicit owner deferral with date and reason):
- Out-of-scope items filed (issue #4099): `[Out-of-Scope]` sub-issue numbers for anything this issue surfaced as out of scope or not considered, or none.
- Remaining work (issue #4071 — handoff-ready completion): next sub-issues with numbers and state (open / in progress / blocked + reason); branch/PR state (merged / closed / open, with numbers); where the evidence lives (logs, comments, files). A completed issue with no remaining-work statement is incomplete.
- Next-step gate (PASS / BLOCKED + reason):
```

### Title and type conventions (issues #1873, #7017)

Every issue title MUST use the SupraHub grammar `[SupraHub: <SupraStack capability>][Product: <product>][Feature: <feature>] <Build|Optimize|Retire> …`. Capability, product, feature, and verb MUST all appear in the title itself. The body MUST mirror the same four fields as literal lines. Capability names are validated against `docs/supra/supralab.md`; product and feature names are validated against SupraReg. The product is SupraHub; cfagent is the repository name only and MUST never appear as the Product value — Policy Gate check (x) rejects it in PR title/body. The work type is selected in the body's Type section, and the matching label is applied at creation. Convention is enforced by review and by the template-conformance pin; Policy Gate check (x) rejects Product: cfagent in PR title/body; cfagent is the repository name only, the product is SupraHub.

| Type selection          | Labels                     | Meaning                                                                                                 |
| ----------------------- | -------------------------- | ------------------------------------------------------------------------------------------------------- |
| Enterprise Architecture | `ent-arch`, `architecture` | Cross-cutting architecture decision, standard, pattern, or governance item (usually epic or ADR-linked) |
| Bug                     | `bug`                      | Defect in shipped behavior                                                                              |
| Enhancement             | `enhancement`              | New or improved capability                                                                              |
| Fix                     | `fix`                      | Planned correction (non-urgent)                                                                         |
| Hotfix                  | `hotfix`                   | Urgent production fix (emergency rules §18.2 still apply)                                               |

Rules:

- The selected type and the type label must match; a mismatch is a review finding, fixed before merge. The title's SupraHub capability, product, feature, and verb MUST match the body's literal mirror lines; a mismatch is also a review finding.
- Every issue also carries its `lane:<lane>` label (see Required issue metadata) — the type label does not replace the lane label.
- Related issues are recorded in the `## Related issues` body section with roles, not as a bare list: Parent epic, Blocks / Blocked by, Related, Supersedes. A related issue with no recorded role is invisible to sequencing (see Required issue metadata). Body recording is in addition to, never instead of, the required GitHub sub-issue relationship (see "Related work MUST be GitHub sub-issues" below): a body link alone does not satisfy the relationship requirement.
- PRs carry the same Type section in the PR template; the PR title itself has no type prefix requirement.
- Labels `fix`, `hotfix`, and `ent-arch` were created via the repo web UI on 2026-10-27 (labels cannot be created through the API tools available to agents); all five convention rows are live from that date.

### Required issue metadata

The issue body template is not enough — every issue must also have its sidebar fields deliberately set at creation. No field may sit at its empty default (`No labels`, `No projects`, `No milestone`, `None yet`) without a recorded reason in the issue body:

- **Assignees** — the creating agent assigns the issue to itself in the assignee field. An unassigned issue has no owner.
- **Labels** — at least one applicable label, including the lane label (`lane:<lane>`). Labels are how lanes, types, and CI failures are found.
- **Projects** — link the applicable project. If no project applies, record that in Traceability.
- **Milestone** — set the target milestone. If none applies, record that in Traceability.
- **Relationships** — link the parent epic and sub-issues via the GitHub sub-issue relationship, which is mandatory for all related work (see "Related work MUST be GitHub sub-issues" below), and blocked-by/blocking issues where they exist. A related issue with no recorded relationship is invisible to sequencing; a body link alone is not a relationship.
- **Development** — link the branch and pull request once they exist (a PR body `Closes #N` links automatically). An issue with no linked development has no delivery path.
- **Notifications** — the author stays subscribed to the issue thread while it is open. Unsubscribing from an issue you own breaks the feedback loop.

Collaboration: when a change requires creating or updating a shared capability that belongs to another agent's lane, do not fold it into your own issue. Create a separate issue for that agent and assign it to them in the assignee field, with the `## Agent` hashtag naming their lane. Your issue carries your part; their issue carries theirs. Cross-lane work with no separately assigned issue is unowned work.

Update these fields as the issue evolves — a label, milestone, or relationship that goes stale is the same defect as a stale body.

### Scope discipline

- Keep issues small enough for focused review.
- Split oversized work before implementation.
- Do not add unrelated improvements.
- Record discovered work separately.
- All changes MUST be systematic, systemic, platform-wide, full-stack, and with no loose ends. Every change MUST be defined and implemented once and only once and reused without duplication. The Surface checklist, Systemic check, Loose-ends register, Full-stack coverage, and Full-stack proof fields are the evidence for this rule; an unanswered field makes the issue incomplete.
- Independent issues may proceed on separate branches while another issue is unmerged or its pipeline is running. Respect dependencies and do not merge onto an unhealthy `main`.

If blocked, report the blocker and seek a decision. Do not quietly switch work.

### Reuse class (taxonomy)

Every issue states its reuse class in the `## Reuse class` template section, with evidence. The class is a claim about the change, reviewed like any other claim: a reviewer sends back an issue whose class contradicts its diff — a `New` class on a change that only wires an existing surface, or a `Reuse` class on a change that adds a new store.

- **Reuse** — the outcome is delivered using an existing mechanism as it stands: call it, route to it, expose its existing read path, or remove a fallback branch. No behaviour change. (§7 verb: reuse.)
- **Enhancement** — the outcome is delivered by extending or changing an existing mechanism's behaviour: new fields, branches, parameters, or a surface on something that already exists. State the §7 sub-kind: enhance / optimize / consolidate.
- **New** — the outcome needs a mechanism or behaviour with no existing counterpart: a new store, workflow, endpoint, surface, or mode. Last option. (§7 verb: extend — the need is genuinely new.) The issue must record the search that confirmed nothing exists (terms + what was checked); "there was nothing to reuse" is a finding to state, not an assumption to skip (§7 item 1).
- The class is filed at creation and confirmed at close: the §15 completion report records the class as filed, or as changed with reason. A class change during implementation (filed as New, built as Enhancement once an existing surface is found) is a finding to record, not a silent edit.
- The Policy Gate enforces the class on the PR: the PR body carries a `Reuse class:` line naming reuse / enhancement / new (gate check (l), presence only — the gate never judges whether the class is right; reviewers do).

### Sizing guidance (issue #1303)

There is deliberately no line-count limit: a line count misleads across
code, docs, and tests (a 40-line security rule can be harder to review
than 400 lines of generated snapshots). Use these two tests instead:

1. Reviewable in one pass: a reviewer can hold the whole change and its
   tests in mind in a single sitting. If the description needs a tour
   ("part 1 does X, part 2 does Y, part 3 is unrelated cleanup"), it is
   more than one PR.
2. Independently shippable, independently revertible: if the PR mixes
   two changes that could ship separately, split it. If it cannot be
   reverted without breaking something else, it is too big.

A PR that fails either test is split BEFORE implementation work starts
on the oversized half — not after review has already begun.

Single-PR sizing (issue #4072): size each sub-issue so all its relevant work completes in a SINGLE PR. If the work does not fit one PR, split the sub-issue — not the PR. Each new sub-issue is itself one-PR-sized, with its own Parallelism declaration and explicit ordering when the split is serial. A genuinely inseparable multi-PR change is the exception: it is recorded as sub-issues with explicit serial ordering under the parent, not as one sub-issue with many PRs.

### Phased work: epics and sub-issues (issue #1303)

Large work ships as phases, not as one PR. The structure is:

- One epic issue holds the goal, the acceptance criteria, and the
  rollout/rollback. The epic is the only issue that names the whole
  outcome.
- Each phase is a sub-issue of the epic with its own scope, acceptance,
  branch, and PR. Blocking order goes in the sub-issue Dependencies
  section, with each dependency's state and what it unblocks (see
  Dependencies for prioritization); dependent phases use §20 stacked PRs
  where they overlap in time.
- Each sub-issue declares its parallelism (issue #4070): Parallel or
  Serial, Depends on (see ## Dependencies — the list lives there),
  Conflicts with (shared files/surfaces, or none). A Parallel sub-issue
  may be claimed and worked at any time; a Serial sub-issue starts only
  once its dependencies are merged. If a sub-issue's status changes, the
  author updates the declaration in the same PR that discovers it.
- A phase PR closes only its own sub-issue, never the epic (see §9:
  closing keywords only when the PR fully resolves the issue). The epic
  closes only when every sub-issue is closed, with a §15 report covering
  the whole outcome.
- One PR per issue (§2 rule 5) is not waived by phasing: related work
  distributed across sub-issues still ships as one PR per sub-issue,
  except the small-slice combination rule below. Bundling sub-issues into
  one PR outside that rule breaks clean revert, coherent review,
  and §15 traceability, and stays forbidden.

### Dependencies for prioritization

The `## Dependencies` template section is the ordering record for prioritization. `## Related issues` records the relationship graph (roles); `## Dependencies` records what blocks what, with states.

- **Blocking** — dependencies this issue cannot start (or cannot merge) until they land. Each entry names the issue, its state (open / merged / blocked), and what it unblocks. A blocked slice names its unblocker here and states what is blocked; never work around a dependency: no parallel re-implementation, no silent fallback. If blocked, report the blocker and seek a decision (§5 Scope discipline).
- **Related** — linked work that is not blocking (parent, sub-issue, adjacent), with its role.
- **Blocked by this issue** — reverse dependencies: work waiting on this issue, if any.
- **One source of truth.** The blocking list lives in `## Dependencies` only. `## Parallelism` states whether the issue can start (Parallel / Serial) and what it conflicts with; its "Depends on" line points at `## Dependencies` and does not duplicate the list. If a dependency's state changes, update `## Dependencies` (and `## Parallelism`, if the startability changes) in the same PR that discovers it.
- **Prioritization reads Dependencies.** When ordering work, blocking dependencies come first: an issue whose blocking dependencies are open is not started (Serial), or is started only for the unblocked part with the blocked part named. The PR body carries a `Dependencies:` line (gate check (l), presence only — "None" is a valid value).

### Related work MUST be GitHub sub-issues

- ALL related work MUST be created as a GitHub sub-issue of its parent
  epic/blueprint issue, using GitHub's sub-issue relationship — not
  merely listed in a `## Related issues` body section, and not left as
  a standalone issue.
- At creation, attach the sub-issue to its parent. If no parent epic
  exists, create the parent epic first, then create the work as its
  sub-issue.
- A related issue that only has a body link and no GitHub sub-issue
  relationship is non-compliant and is a review finding, fixed before
  merge.
- Existing standalone related issues MUST be retroactively attached to
  their parent. Example: the Options Screener Product Programme slices,
  created as standalone issues and attached under blueprint #2528 on
  2026-11-02.
- The epic still closes only when every sub-issue is closed, with a
  §15 covering the whole outcome, as stated above in "Phased work:
  epics and sub-issues".

### Planning the PR count before implementation (#3917)

Decide how many PRs an epic needs **before** the first branch, and plan
by capability, not by minimality:

- one PR for the **substrate** everything else reads (a configuration
  surface, a shared engine, a vocabulary) — it lands first and unblocks
  the rest;
- one PR per **capability** that is independently shippable and
  revertible;
- one PR for **introspection/answers** over what the first two built.

Splitting further is not free: each extra PR costs a full CI cycle, and
— because every lane shares the same pinned counters — a fresh round of
pin edits that collides with whatever the other lanes merged meanwhile.
Making slices smaller is not a virtue when they are entangled; the
small-slice rule below exists to cut _merge cycles_, never to inflate
them.

Corollary for pins: a test that asserts a **size** (a catalog length, a
family count, a census total) must read that size from the table it
describes, or assert accounting (every member declared exactly once).
A literal size is a change detector that every additive PR must edit, in
every file that quotes it.

### Combining small slices into one PR (owner direction 2026-10-26)

Default stays one issue → one PR. Several small sub-issues of ONE epic
may share one PR — to save a full CI + merge cycle per slice — only when
every condition below holds. If any condition fails, the slices ship as
separate PRs.

1. **Same epic only.** Every combined slice is a sub-issue of one epic.
   Cross-epic bundling is never allowed.
2. **Jointly reviewable.** The COMBINED diff passes §5 test 1: a reviewer
   can hold the whole change and its tests in mind in a single sitting.
   No line-count cap is set here (§1303 deliberately sets none); test 1
   governs.
3. **Independently shippable, independently revertible in principle.**
   Each slice passes §5 test 2 on its own merits. Slices are combined for
   efficiency, not because they are entangled — entangled work is one
   issue, not a bundle.
4. **Excluded categories always ride alone,** even when small:
   production activations, flag/provider enablement, migrations/schemas,
   workflow files, pinned security modules, deploys, and
   permission/secret changes. A bundle containing any of these is split
   before it opens.
5. **Traceability is preserved, not waived.** The PR body lists EVERY
   linked issue, and EACH linked issue gets its own §15 slice report
   (implementation, test evidence, change management actuals for that
   slice). The one-document record stays per-issue; the combined PR is a
   pointer to N issues, not a second record and not a merged report.
   Each combined issue's body notes it ships in the combined PR.
6. **No failing slice merges.** A slice that fails review or its own
   acceptance is split out of the bundle before merge; the bundle never
   merges with a known-failing slice inside it.
7. **Rollback is atomic.** Reverting the PR reverts all slices together.
   That shared fate is the price of combining, and it is stated in the
   PR, not discovered at revert time.
8. **The PR closes all listed issues** only when every slice's §15 is
   finalized; the epic still closes only when every sub-issue is closed,
   with a §15 report covering the whole outcome.

---

### Architecture decision records (issue #1309)

Architecture decisions live in `docs/architecture/adr/` as ADRs, not
only in issue comments (which bury the reasoning). A PR MUST create or
update an ADR when it:

- makes a decision that is hard to reverse or cross-cutting (identity
  derivation, provider/framework choice, tier/pricing model, pipeline
  shape, security boundary), or
- overturns a decision recorded in an existing ADR.

Routine slices, bug fixes, docs-only conforming edits, and
configuration changes do not need an ADR. Each ADR is one file,
`NNNN-short-title.md`, with: Status (proposed → accepted →
superseded/deprecated), Context, Decision, Consequences, and
Alternatives considered. ADRs are never deleted or rewritten: a changed
decision gets a new ADR that supersedes the old one, and the old ADR's
Status is updated to superseded with a pointer. The issue that makes
the decision references the ADR, and the ADR references the issue and
the implementing PR. `docs/architecture/adr/README.md` is the index and
the template.

## 8. Commits and implementation hygiene

### Commit requirements

Commits MUST:

- Be focused.
- Exclude secrets and unrelated files.
- Include required generated files and lockfile changes.
- Explain intent.
- Reference the issue where useful.

Recommended format:

```text
feat(research): add bounded delegation (#123)
fix(auth): enforce workspace access on exports (#124)
ci(test): restore integration job execution (#127)
```

If the repository uses Conventional Commits or automated versioning, follow its exact parser rules.

Do not fabricate authorship, reviewer approval, or signatures.

### Before pushing

Publish early (issue #4051): when code is complete locally, publish it immediately — create the branch on GitHub from current `main`, push the changed files, and open a DRAFT pull request. The draft PR is the collaboration surface: collaborators can pull the branch, review the diff, and build on it. Verification runs on the branch (locally and in CI); fixes land as new commits on the same branch. The merge stays gated by the Merge Queue + required checks, so nothing unproven reaches `main`.

Inspect:

```bash
git status
git diff --check
git diff
```

Run the Tier 1 fast gate before publishing (see §7 Step 5):

- `npx tsc --noEmit -p tsconfig.json` — typecheck clean.
- Affected suites, not only the touched files.
- Pin suites (`npm run test:pins`) and the migration-pin lint.
- The **full** Policy Gate on the exact PR body/title/labels (`scripts/ci/verify-tier1.sh --pr-body-file <file> --pr-title "<title>" --pr-labels "<labels>"`, or `PR_BODY`/`PR_TITLE`/`PR_LABELS` env): `scripts/supraops/verify/policy_gate/__main__.py` **without** `--diff-only`. `--diff-only` excludes the body/title/label letters and shipped CI-red PRs (#7654) — it is never Tier 1. Draft the PR body before Tier 1; the script fails closed without exact body/title/labels.
- The production build.
- The repository gates the change touches (see §7, the pin rule): `node scripts/qa/tokens/token-coverage.mjs` reports TOTAL raw = 0 for client changes, the dangling-var() ratchet suite passes, `npm run tokens:gen -- --check` reports the token mirror in sync, and every pin the change alters is updated in the same change.

The full test suite (`npm run test:ci`) is Tier 2: it runs in CI on the PR head and the merge-group commit, not as a pre-push gate. A Tier 1 failure is classified under §10 before pushing. Never push a red Tier 1 battery "to let CI sort it out" — CI is the confirmation of a green Tier 1 run, not a substitute for one.

Check for:

- Debug statements.
- Temporary files.
- Sensitive data.
- Accidental dependency changes.
- Unrelated formatting churn.
- Disabled tests.
- Unexpected workflow modifications.
- Script paths: a script under `scripts/` resolves repository paths from its own location (`import.meta.url` / `__file__` / `$PSScriptRoot`), never from the caller's working directory; only explicit path arguments stay caller-relative (#8829).

---

## 9. Pull-request requirements

Open a draft PR early enough to expose scope and CI feedback, after issue and branch creation.

### Required PR template

Every pull request carries its creating agent's name as a hashtag in the `## Agent` field — the same attribution rule as §5 (owner direction, 2026-10-20).

Template variants (issue #4091): the docs-only / chore shape lives in `.github/PULL_REQUEST_TEMPLATE/docs.md` and the hotfix shape in `.github/PULL_REQUEST_TEMPLATE/hotfix.md`. GitHub shows no chooser for PR templates — the single `.github/pull_request_template.md` auto-fills every new PR body, and the variants fill the body only when selected with `?template=docs.md` (or `?template=hotfix.md`) on the compare URL. The default template points at both variants so agents learn they exist.

```markdown
## Agent

#<agent-hashtag>

## SupraHub title fields

SupraHub capability:
Product: SupraHub
Feature:
Verb:
Use-case:
User-journey:

## Summary

What changed and why?

## Type

- [ ] Bug fix (`bug`)
- [ ] Enhancement (`enhancement`)
- [ ] Fix (`fix`)
- [ ] Hotfix (`hotfix`)
- [ ] Enterprise Architecture (`ent-arch`, `architecture`)
- [ ] Docs / Chore (no type label required)

## Linked issue

OpenAIMP/cfagent#<number> (add a closing keyword only when this PR fully resolves the issue)

## Related issues

Parent epic:
Blocks / Blocked by:
Related:
Supersedes:

## Full report

The full report for this PR — implementation, test evidence, change management, value and impact, risk, delivery, and release — lives in the linked issue's completion report (gitops §15). This PR body is a pointer, not a second record.

This PR completes its linked issue in full (issue #4072: one sub-issue = one PR). If the issue's work does not fit this PR, split the issue first — do not split the work across PRs.

## Checklist

- [ ] Required checks green on the current merge with `main`
- [ ] Pins my change alters are updated in this PR (gitops §7)
- [ ] UX changes use ui/ primitives and tokens only (docs/architecture/domains/UX/ux-architecture.md §20)
- [ ] CHANGELOG fragment added (changelog.d/, preferred) or entry added (additive, under Unreleased)
- [ ] No file deleted in this PR (pure renames only; deprecate in place instead — gitops §22, gate check (i))
- [ ] Any new deprecation names what superseded it (gitops §22, gate check (j))
- [ ] Linked issue's completion report updated with this PR's full report
- [ ] This PR completes its linked issue in full — no follow-up PR carries the rest of this issue's work (gitops §5, issue #4072)
- [ ] Related issues recorded above (parent epic, blocks/blocked-by, related, supersedes — or none)
- [ ] SupraHub title fields above match the linked issue title and body mirror lines
- [ ] Surface checklist complete (UX, API, MCP, chat, schedule, residencies, doors — touched with evidence or not-applicable with reason)
- [ ] Systemic check complete (existing machinery reused/enhanced and census/pin named)
- [ ] Loose-ends register complete (every out-of-scope item has a filed sub-issue link, or none)
- [ ] Full-stack proof recorded for every touched surface
- [ ] Live verification recorded through the non-cloud browser where a live surface exists, with expected-versus-actual counts where counts apply

## Pre-merge checklist — first-attempt merge

- [ ] Linked issue uses the full reference OpenAIMP/cfagent#<number> (a bare #N fails gate check (a); add a closing keyword only when this PR fully resolves the issue)
- [ ] Every pin file this change affects is updated in this PR, including counts in files the slice did not otherwise touch (nav counts, panel/page pins, route inventory, orchestrator budgets — gitops §7)
- [ ] PR CI green on its head, with the full check set present — a head showing only the label check after ~15 min is a dropped trigger: re-trigger (no-op push) and re-judge; never mark ready on a partial tab
- [ ] A "CodeQL" check stuck QUEUED while "Analyze (javascript-typescript)" is green is a stale backend check, not a missing run (#7096, live on #6981): the check is owned by GitHub's code-scanning backend, not the Actions runner — it transitions only when the backend processes the SARIF, has no timeout, and vetoes the queue under ALLGREEN even though it is not a required check. The `codeql-stale` target of `watchdog.yml` (logic `scripts/ci/watchdog/targets/stale.py`, targets `config/ci/watchdog.json`, #8758 slice 2) re-triggers `codeql.yml` automatically after 15 minutes and escalates with an issue if it stalls again; a manual no-op push is the fallback until the watchdog's first run.
- [ ] Mark ready as soon as PR CI is green; the enrollment workflow puts it in the merge queue (this repo has no auto-merge request — see §11), and the queue validates (merge_group) against current main and merges — do NOT hold the PR as a draft while main moves.
- [ ] `BEHIND` does **not** mean "not queued": read `isInMergeQueue` before touching the branch (issue #5570). A queued PR reads `BEHIND`/`UNKNOWN` exactly like an un-enrolled one, the remote refuses a push to a queued branch ("Branches that are queued for merging cannot be updated"), and a PR that loses its queue slot restarts its wait — so "rebase because it says BEHIND" is the loop, not the fix. `node scripts/ci/enrollment/delivery-state-cli.mjs` prints `queued` vs `not-queued` in one line. Manual base-update-judge cycles are the failure mode, not the fix: the queue absorbs main movement, and gate check (f) is bypassed in merge_group mode, so a stale-but-non-conflicting branch merges via the queue
- [ ] Intervene only if the queue kicks the PR out: conflict → rebuild once (keep both blocks, fix pins, verify the stacked tree); merge_group CI failure → fix the real failure once, then re-ready
- [ ] Multiple ready + auto-merge PRs are fine — the queue serializes them. A 405 means the queue owns the merge; never force-push; no routine rebase (docs/supra/supraops.md §11)
- [ ] Latest run per check name governs — a Cancelled run with a later Success is not a failure

## Surface checklist

Surface checklist: <UX, API, MCP, chat, schedule, residencies, doors — touched with evidence or not-applicable with reason>

## Systemic check

Systemic check: <existing machinery reused/enhanced; census/pin named>

## Loose-ends register

Loose-ends register: <every out-of-scope item with its filed sub-issue link, or none>

## Full-stack proof

Full-stack proof: <verification evidence for every touched surface>

## Live verification

Live verification: <non-cloud browser production-surface evidence with expected-versus-actual counts where counts apply, or the named reason no live surface exists>

## Process documentation impact

Process documentation impact: <none, or what process docs this PR changes>

## Relevant documents

Owning capability: <supraX — one owner; doc-sync model docs/supra/supraops.md>
Doc-sync no-change: <path|plan|way — reason, per owning doc not in diff>
Relevant documents: <actually relevant docs updated in this PR, docs/…md paths | none beyond owning — reason>

## Out of scope

Out of scope: <none, or [Out-of-Scope] sub-issue links — every item this PR leaves out of scope gets its own sub-issue titled `[Out-of-Scope] <thing>` (issue #4099)>

## Scope definition

Scope-Product: <product, e.g. SupraHub>
Scope-Feature: <feature slug this PR builds>
Scope-Capability: <owning capability, e.g. supraops>
Scope-Paths: <comma-separated allowed path globs beyond the owning capability home>
Scope-Generated: <generated outputs, or none — reason>
Scope-Tests: <test paths>
Scope-Docs: <doc paths>
Scope-Acceptance: <measurable proof Verify will check>

The same definition is declared in the issue at creation (task template Scope definition block — Plan: product/feature/capability; Design: paths; Build: generated/tests/docs; Verify: acceptance), validated before build by `scripts/supraops/verify/validate_issue_definition.py` against `config/ci/pr-scope.json` (requiredFields/fieldPhases/placeholderValues externalized there), and carried unchanged into the PR body. Policy Gate check (ad) measures the generated changed-file census against this definition (owning capability home + declared paths + `config/ci/pr-scope.json` always-allowed): any changed file outside the declared scope fails by name with the in/out census and conformance %. Census credit (manual-test retirement, residency) only counts inside declared scope — never absorb unrelated files to move a count (owner direction 2026-12-29, issue #9080).

Enrollment judges required checks by name only (`config/ci/enrollment.json` `requiredChecks`): advisory checks never block enrollment, and the status-check rollup is paginated to exhaustion (`enrollment.contextsPageSize`, one mechanism in `scripts/ci/enrollment/verdict.mjs` consumed by queue and auto-ready) so a required check past the first page is seen, never read as missing forever. The format check is line-scoped: a touch fails only when a changed line is itself unformatted, pre-existing whole-file debt on untouched lines is named as baseline debt and does not block. Full verification emits one named annotation per failing sub-step, and the planted CI suites run as its `ci-planted` step (issue #9080).

## Reuse class

Reuse class: <reuse / enhancement / new> — <mechanism reused or built, with file:line; for new, the search that confirmed nothing exists>

## Generation

Generation: <generated — derived from the one definition, evidence named | behavior — generation does not cover this surface, reason named | not-applicable — reason>; no new manual pin/census

## Decision documentation

Decision documentation: <docs/…md updated in this PR recording the decision | none — reason no decision was made>

## Dependencies

Dependencies: <blocking #NNN (state) — what it unblocks; or none>

## SupraOne identification (required — every issue, from 2026-12-23)

SupraOne: <create | consolidate | deprecate | archive | none — reason>
Existing implementation searched: <what was searched, where, result>
Survivor: <the one implementation that survives, or n/a with reason>
Successor: <exact successor path/door for deprecate/archive, or n/a with reason>
Evidence record: <deprecation-process §10 record, required for deprecate/archive; otherwise n/a>
Model: `docs/supra/supraone.md` — Create on reuse proof, Survivor on evidence, Deprecate on proof better-or-equivalent, Archive on evidence.
```

Use automatic closing keywords only when the PR fully resolves the issue.

### Web UI single-file submits (issue #1864)

A submit from the GitHub web UI creates a patch branch (e.g. `OpenAIMP-patch-15`) and a PR whose body is the raw template. That PR fails Policy Gate — not because the file is wrong, but because the template placeholders are still in the body. Workflow files can only arrive this way (the API refuses `.github/workflows/` files with 403), so the web path must work first time. The three items that make it pass:

1. **Agent hashtag.** Replace the placeholder in `## Agent` with the lane hashtag that owns the work (the linked issue's lane). The gate needs a `#<agent>-<id>` hashtag or a `lane:*` label; the placeholder satisfies neither.
2. **Linked issue, full reference.** Write the linked issue as `Qunsultant/cfagent#<number>` (or `OpenAIMP/cfagent#<number>`, which redirects to the same issue) in `## Linked issue`. Either form satisfies the gate without auto-closing the issue. Use a closing keyword (`Closes #<number>`) only when the PR fully resolves the issue.
3. **Changelog fragment as a second file.** Before the PR merges, add a second file on the same patch branch via the web UI (branch view → Add file → Create new file) at `changelog.d/<issue>-<slug>.md` with a `### ` section header and at least one entry line. Do not edit CHANGELOG.md — that reintroduces the prepend race the fragments exist to end.

If the gate still fails after fixing the body: body edits re-trigger Policy Gate (the workflow triggers on `edited`), so a re-run reflects the new body; a stale-base failure means the branch predates files added to main — update the branch to current main and let checks re-run. No exemption class exists for web submits, and none is proposed: workflow files are the highest-privilege files in the repo and deserve the gate most. If the gate shows a failure you believe is wrong, read the failing check's name — (a) linked issue, (b) lane, (c) hashtag, (d) changelog, (e) docs scope, (f) stale base, (i) no deletion, (j) deprecation, (k) out of scope, (l) reuse class + dependencies, (n) pin discipline, (o) doc-sync, (p) client bundle boundary, (q) generation + decision documentation, (y) no code imports from `docs/` (#8550: seed/reference data lives in its owning capability, e.g. `src/supra/<capability>/seeds/`, never imported from the documentation tree) — and fix that item, not the gate.

### Review rules

- Self-review the complete diff.
- Verify the linked issue title uses the SupraHub grammar, the PR SupraHub fields match the issue body mirror lines, capability names validate against `docs/supra/supralab.md`, and product/feature names validate against SupraReg.
- Request the appropriate code owners.
- Address substantive comments.
- Do not equate silence with approval.
- Capability residency: code created or modified moves into its Supra capability folder in the same PR, consumers wired through doors, old path archived with proof — see `docs/architecture/foundations/guidelines/capability-residency.md` (Policy Gate enforcement #8117).
- Do not self-approve where independent review is required.
- Revalidate approvals after material changes according to repository policy.
- Keep review discussions factual and evidence-backed.

### PR sizing: one logical change set

A pull request MUST contain one logical set of related changes — the complete change set for its issue, with code, tests, documentation, and configuration landing together in the same PR (owner direction, 2026-10-24).

- Do not split one implementation across multiple or stacked PRs by default. A stack of partial PRs multiplies merge round-trips, leaves `main` in intermediate states the issue never specified, and forces reviewers to reconstruct the whole from fragments.
- Split only when the parts are genuinely separable, and record the justification in the tracker issue before opening the extra PRs. Recognized grounds:
  - An independently mergeable logical unit that is useful and safe on `main` without the rest.
  - A precondition-gated landing (for example, a configuration or authorization step that must occur between two code changes).
  - A change set so large that a single PR would defeat review.
- When in doubt, prefer fewer, coherent PRs: one PR that a reviewer can hold in their head whole beats three that each look reasonable and only make sense together.
- The pin rule (§7) is part of this rule, not an exception to it: a change and the pins it alters travel in the same PR, never in a follow-up.

### Reconciliation with §5 phased work (issue #1276 follow-up, owner direction 2026-10-24)

The unit of this rule is the ISSUE, not the epic (§2 rule 5: one PR per issue):

- Phases of a single issue default to one PR. That is why the #1185 consolidation (one issue → one PR, #1289) was correct — and why the #1185 stack, five PRs for one issue, violated §2 rule 5.
- Sub-issues of an epic keep one PR each per §5, except §5's small-slice combination rule: this rule does NOT authorize bundling sub-issues into one PR outside that rule. A phase gets its own PR only when it passes §5's test 2 (independently shippable, independently revertible) — e.g. #1262 Phase 1 (#1279) as an independently mergeable foundation — with the justification recorded in the tracker issue.
- Stacked PRs (base on a non-main branch) register ZERO CI checks — workflows are main-scoped — and that is not a failure. A stacked PR MUST state its base, its merge order, and that its gate runs only after retargeting to main; the author retargets, re-gates, and only then is it mergeable.
- A large-but-logical PR stays reviewable by organization, not by splitting the logical set: organize it as phase-grouped commits with a file-group map in the PR body (how the 88-file #1289 stays reviewable). §5's "reviewable in one pass" test is satisfied by commit grouping, not by breaking the set apart.

---

## 10. CI/CD: stop-the-line policy

### Required validation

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

### Before opening or readying a PR

One PR per issue by default (owner direction 2026-12-25,
corrected 2026-12-26): no frivolous version-after-version
successor PRs; a successor only when same-PR is genuinely
impossible, named as such (governing rule:
docs/supra/supraops.md §11). Run all gates locally
green before opening (Policy Gate, prettier, architecture
check, affected tests — under a minute); fixes push to the
same branch/PR; reconform the same PR when main moves.
Closing a PR means merging it; PR count goes to zero by
merge, queue-only, no merge windows. Docs synced same PR
(capability + solution + SupraWay).

Open a draft PR, then run `npm run preflight` from its branch before marking it
ready. It reads the PR metadata and runs, locally, only what CI does not
already prove on the PR head: the GitOps Policy Gate, the fast gates
(typecheck, lint-changed, pin suites, quarantine validation, build), all
configured Vitest shards once, and the same coverage ratchet. The deploy
dry-run and the startup measurement are NOT local preflight steps (#7198):
CI's fast-gates job already proves the deployable Worker bundle
(`wrangler deploy --dry-run`) and enforces the startup size budget
(`scripts/metrics/startup/measure-startup.mjs`, baseline + 5%) on the same head, so running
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

### Stuck-run detection (issue #4087)

A run that hangs past its deadline is flagged, not left silent: queue entries, workflow runs, and browser tasks hanging past their deadline get flagged visibly (see #3954 for the detection mechanism). The ruleset browser task that died unnoticed after two hours waiting for a sign-in (2026-11-11) is the shape this catches. Flagging only — the retry decision stays with the lane.

GitHub can consider `skipped` or `neutral` statuses acceptable for required checks. Therefore, configure explicit gating so required tests cannot silently disappear behind conditions. [docs.github](https://docs.github.com/repositories/configuring-branches-and-merges-in-your-repository/defining-the-mergeability-of-pull-requests/about-protected-branches)

### Failure procedure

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

### Main is broken

If `main` is unhealthy:

- Pause merges to `main` until it is healthy; unrelated implementation may continue.
- Link an incident or corrective issue.
- Coordinate ownership.
- Prefer a safe revert or focused repair.
- Restore required checks before continuing.

An unrelated historical failure does not authorize bypassing the gate. Escalate when the repair is outside scope or authority.

### CD boundary

Verify all delivery stages automatically required for that merge.

If production promotion requires separate release approval, verify the pipeline reached its expected approval gate. Do not deploy without permission merely to make a workflow appear fully complete.

A failed required deployment remains blocking; an intentional, documented approval wait is a different state.

---

## 11. Merge policy and parallel execution

Machinery reference (workflow census, parameters, queue behavior, watchdog contracts, rollback): [`machinery-reference.md`](../architecture/domains/cicd/machinery-reference.md) — this section states the rules, the machinery reference documents the machinery that implements them.

### Before merge

Confirm:

- Correct issue and target branch.
- Scope and acceptance criteria satisfied.
- Required approvals present.
- Required checks pass for the current commit.
- Conversations resolved.
- Integration against current `main` is validated.
- Migration and rollback reviewed.
- Merge authorization granted.

### Merge strategy

Configured strategy (owner flip 2026-12-15, #7712, after PR #7752): **squash is the merge-queue default, rebase remains allowed**, merge commits refused. `config/ci/enrollment.json` is the single source (`mergeMethod: SQUASH`, `allowedMergeMethods: [SQUASH, REBASE]`, `branchUpdateMode: queue`); live `protectmain` ruleset allows Rebase+Squash with queue method Squash. Squash avoids rebase-replay ejection on merge-commit/large branches; linear branches may still rebase-merge. Changing the default is a config value flip plus ruleset queue method — never a workflow edit.

Do not change merge strategy unilaterally.

If a merge queue is required, enqueue the PR. Ensure GitHub Actions workflows handle `merge_group` events so queue-created integration commits receive their required checks. [docs.github](https://docs.github.com/repositories/configuring-branches-and-merges-in-your-repository/configuring-pull-request-merges/managing-a-merge-queue)

**Merge-queue auto-merge enrollment (moved from repo AGENTS.md, #3816; corrected by #4305/#4313).**

Enrollment is the **queue entry**, and the entry is made with the `enqueuePullRequest` GraphQL mutation (issue #5569):

```bash
gh api graphql -F id="$(gh pr view <n> --json id --jq .id)" -f query='mutation($id: ID!) {
  enqueuePullRequest(input: { pullRequestId: $id }) { mergeQueueEntry { position state } }
}'
```

`gh pr merge <n>` without flags is **not** equivalent. On a PR whose checks are still running the CLI falls back to `enablePullRequestAutoMerge`, which records the repository's default method — SQUASH — even though enrollment is queue entry, not an auto-merge request. A request outside `allowedMergeMethods` can never merge, the queue does not have the PR, and nothing reports the difference (observed on #5531 on 2026-11-18: the CLI printed nothing, `autoMergeRequest.mergeMethod` was `SQUASH`, and the explicit mutation then enqueued the same head at position 5). Check with `gh pr view <n> --json autoMergeRequest`: a method outside SQUASH/REBASE is a dead request. `node scripts/ci/enrollment/delivery-state-cli.mjs` reads one PR's payload and names the state.

Do **not** rely on GitHub's auto-merge request to merge here, and never pass strategy flags to `gh pr merge --auto`:

- The flags make the CLI exit without enqueuing.
- Worse, an auto-merge request records the repository's **default** merge method — SQUASH on this repo — even when the mutation asks for `mergeMethod: REBASE` (verified 2026-11-12 on a live PR: the mutation returned SQUASH). Historically under the rebase-only ruleset that request could never merge, so the PR sat green, `CLEAN` and unmerged (#4267, #4219, #4244, #4283, #4285, #4297, #4303); enrollment remains queue entry regardless of allowed method.

The trusted workflow (`auto-merge-trusted.yml`) is GENERATED from `config/ci/enrollment.json` by `scripts/ci/enrollment/generate.mjs` (#8618, SupraOps #8109; drift test fails CI on disagreement, never hand-edit YAML). It is a thin caller of the one enrollment mechanism `scripts/ci/enrollment/queue.mjs` (verdict + decision + enqueue + read-back/settle), fetched from the default branch, never PR code. Triggers: every gate completion (`workflow_run`), `pull_request`, single-PR `check_run` completion (no 100-PR watchdog sweep, no head-age grace), and manual dispatch sweep. Policy declared once in config `enrollment`: missing-check pending, per-head-branch concurrency, zero watchdog grace, declared enqueue retry/backoff for UNPROCESSABLE in-progress races retried in-job. Pending required checks wait, not fail (#8837): `enrollOne` polls in-job within the declared `enrollment.pendingWait {attempts, backoffSeconds}` budget (sized with enqueue retry inside `timeoutMinutes`), then returns `wait-pending` neutrally — the enroll job does not go red for a fresh PR, and gate-completion retrigger + sweep guarantee later enrollment. Red required checks still never enroll and an empty `requiredChecks` config still fails closed. Required checks by name; advisory excluded. Excluded authors never automated. Queue call on short-lived App token.

Queue grouping (issue #4088): the queue groups at most 5 entries per group with ALLGREEN. The grouping value is an owner setting, recorded here when changed; a larger group size is tried and observed on a busy window, and reverted if a red entry blocks groups more than it helps. ALLGREEN and the required checks are unchanged by grouping. **Live settings (verified 2026-12-02 from ruleset 25543527, #7096):** min entries to merge 1, max entries to merge 5, **wait 0 min**, **check-response timeout 15 min**, merge method REBASE then; **2026-12-15 owner flip: queue SQUASH, allowed Rebase+Squash (#7712)**. (Earlier text recorded wait 5 min / timeout 60 min from a 2026-10-30 user report; the live values are 0 / 15 — either the settings changed with no record, or the report was a misreport. Owner to confirm.)

**`pull_request_target` enforcement (from 2026-12-02, #7096).** GitHub blocks `pull_request_target` by default in public repositories unless an applicable Actions event policy explicitly allows it. Exactly one workflow in this repo triggers on it, `types: [closed]`: `pr-closed.yml`, whose two jobs are the anti-work-loss backstop (unmerged closures) and the §17 auto-close reconciliation (merged closures). If the policy is not allowed, it goes silent — the watchdog stops reopening wrongly-closed PRs and the §17 auto-close stops reconciling. Owner-only check: Settings → Actions → Policies on Qunsultant/cfagent. This is an owner setting, not something an agent can verify or fix from a workflow.

**Branch updates:** no routine rebase — see docs/supra/supraops.md §11 (governing).

### Staleness is the queue's job, not a rebase habit (#3917)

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

Update the same branch only as docs/supra/supraops.md §11 directs.

The no-stale rule (issue #4044, amended by #4051) governs the **merge**, not branch publication: a branch published from a base that later moves is normal — pushing to a feature branch cannot revert anything on `main`. Staleness is resolved at merge time, by the queue rebuilding the merge group on current `main` and by strict required status checks (see §19.5). The live-main re-check (issue #4044) therefore applies before opening the PR and before pushing further commits onto a PR branch — not before first publication, where the branch is created from live `main` by construction.

### After merge

1. Record the merged PR and resulting commit SHA.
2. Verify post-merge checks.
3. Verify applicable delivery or smoke-test results.
4. Reconcile issue status.
5. Update local `main` using a fast-forward pull.
6. Head-branch deletion is automatic: the repo setting "Automatically delete head branches" is ON, so GitHub deletes the head branch on merge. Do not manually delete a branch automation already removed. If auto-delete is ever turned off, fall back to deleting the completed branch only when authorized and safe.
7. Record the completion summary.
8. Continue independent issue work without waiting for this issue’s post-merge gate. The gate determines when this issue is Done and whether additional merges can safely land.

If the PR cannot merge, the issue is blocked—not finished.

### Duplicate and superseded pull requests

When the same change lands on `main` through another PR first (parallel lanes, §6 claim rule notwithstanding):

1. **Verify the landed change actually covers your PR's scope** — run the verification guardrail:
   ```bash
   PYTHONPATH=scripts/ci python3 -m pr_closure <branch>
   # or: scripts/ci/verify-superseded.sh <branch>
   ```
   Do not assume equivalence from the title or issue association alone.
2. **Diff-before-close enforcement (§24)**: If `pr_closure` reports unmerged functional files against `origin/main`, **you cannot close the PR**. You must either:
   - Merge latest `origin/main` into the same branch to preserve and merge the remaining delta, or
   - Carve out the unique changes into a distinct follow-up issue and branch before closing.
3. Only close your PR as superseded once `pr_closure` confirms zero unmerged functional diff, or successor-proof verification (#8112, point 5) passes against the merged successor, carrying that verification evidence and linking the landed PR in the closure comment.
4. Reconcile the issue from the landed PR (completion report, checklist state).
5. **Make the retirement automatic — declare `Supersedes #<old PR>` (#8112).**
   The successor PR body carries a structured declaration line,
   `Supersedes #<old PR>` (one per superseded PR; the sentence-start
   list form `Supersedes #a/#b/#c (reason)` is also parsed, as merged
   successors wrote it and a line-start-only parser silently dropped
   the declaration). Automation in
   `.github/workflows/pr-closed.yml` does the rest, with no manual per-PR
   decision in the normal path:
   - At successor open/reopen/edit, the `label-superseded` job labels each
     declared old PR `superseded`. The label is a claim, not proof.
   - On successor merge, the `close-superseded` job runs successor-proof
     verification (`PYTHONPATH=scripts/ci python3 -m pr_closure --successor-proof`):
     both PRs must reference the same issue (closing/refs keyword or title
     `(#N)`; bare `#N` mentions do not count), the successor must be
     merged (with a named `successor_merge_commit`; merged without one
     fails closed), and **every functional file the old PR changed must
     carry named successor merge-tree absorption evidence** — `identical`
     (old-head blob equals the blob in the successor's merge-commit
     tree), `moved` (blob at a named different merge-tree path),
     `deleted` (present at old base, absent in the merge tree),
     `successor-evolved` (shared file evolved past the old-head blob in
     the successor merge tree, but **every substantive old-delta hunk —
     old head vs old base, added lines present and removed lines absent —
     is covered** in the merge-tree union, with hunks/delta-lines
     covered == total named; one uncovered hunk is unabsorbed), or
     `obsolete` (structured
     `Obsolete-Evidence: path=… proposed-by=@… equivalence=…` claim);
     old-only docs/changelog files are a named allowance. A successor
     changed-file subset alone is not proof — the successor may have
     touched the same file while dropping the old delta — so an
     unabsorbed functional file fails closed. Absorption is judged at
     the successor merge, never against current main: post-merge main
     edits/import rewires do not un-absorb a carried file (the
     #8067/#8073/#8069 simulation failure), and a file that only
     reached main later was not absorbed by this successor. Security/money paths need
     equivalence approved by someone other than the proposer for
     `deleted`/`obsolete` (claim comment author = approver ≠ proposer). Classifier clauses (`scripts/ci/pr_closure/classify*.py`, CAIO
     mapping): import-only delta judged by symbol — `obsolete-import`
     (added-import symbols absent/unused in the merge tree) or
     `import-rewire` (imported there from any specifier);
     used-but-not-imported FAILS. Evolved v2 strips comment-only lines,
     judges removed lines multiplicity-aware vs old base and import
     hunks by symbol; `census-evolved` needs the same key in the merge
     tree (value may differ, absent key FAILS); same-site needs a
     unique context anchor plus removed lines absent. Large PRs read
     patches from paginated pulls/files and content via the git blob
     API (compare 300-file / contents 1MB caps never truncate proof).
     Security/money `obsolete-import` needs the approved equivalence
     claim like `deleted`/`obsolete`; mixed obsolete+rewire classifies
     as `obsolete-import` (any absent symbol trips the gate, incl.
     checkout/monetization/cfpay/paid/charge paths), the proposer must
     be authenticated by their own `Obsolete-Proposal: path=…
equivalence=…` comment (free-text `proposed-by=` proves nothing),
     census keys are full parsed keys (tuple both elements, count
     assertions keyed by site+matcher, substring never matches),
     same-site anchors must be adjacent to the delta and unique, and
     patch-null files backfill via compare then blob-text diff.
   - **Joint successors** (content landed through several PRs, e.g.
     #7813 via #8242 + #8296): declare the set with a structured
     `Joint-Successors: #<a>, #<b>` line in the old PR or a successor
     (or `Supersedes #<old> jointly with #<other>`), and the bundle
     (`PYTHONPATH=scripts/ci python3 -m pr_closure bundle <old> <a>,<b> <out>`) proves absorption
     as the **union** over every successor's merge tree — per file, and
     per old-delta hunk for `successor-evolved`. Fail closed: **any**
     joint successor unmerged or without a merge commit, any declared
     joint member missing from the bundle, or any successor without a
     declaration fails the whole proof; a partial union never closes
     the old PR, and unabsorbed delta is never force-closed. The
     declaration may sit on its own line or after sentence punctuation
     (`Superseded by merged #8953. Joint-Successors: #8953, #8967`);
     prose without the colon never counts, and the joint set must name
     every PR that absorbed part of the old delta — an incomplete set
     is a wrong declaration, corrected on the old PR, never by
     weakening the verifier. Deletion-only old delta is absorbed when
     a merged successor also deleted the path (absent in its merge
     tree and current main); generated/evolving outputs
     (`.generated.` paths, externalized in `config/ci/pr-closure.json`
     allowance) do not block closure — their source/generator delta
     is judged on its own path.
   - On PASS it posts the proof bundle comment (successor PR, file-set
     comparison, verifier output, `superseded-proof` marker), labels,
     auto-closes the old PR, and deletes its branch.
   - On mismatch (unabsorbed functional delta, issue mismatch, missing
     declaration, unmerged successor) it alerts on the old PR and does
     **not** close it —
     harvest the old-only delta or fix the declaration. The bundle
     builder passes JSON through files, never argv/env — a large old PR
     (#8346, 677 files) overflowed `MAX_ARG_STRLEN` via
     `jq --argjson` and crashed `close-superseded` silently; a
     bundle-builder failure must fail closed with a held alert.
   - Rejected work (delta intentionally discarded, e.g. owner order;
     no successor, no absorption) closes via a structured
     `Closure-Disposition: rejected reason=<why>` comment authored by
     a repo MEMBER/OWNER/COLLABORATOR other than the PR author, verified by
     `python3 -m pr_closure --closure-disposition` in the watchdog.
     **No collaborator wait (owner directive 2026-12-26):** the owning
     lane creates the successor/superseding PR itself, verifies it
     itself, and closes its own superseded PR itself. When the merged
     successor is named (`reason=superseded-by-...`), the PR author may
     author that disposition themselves; plain self-approval without a
     named merged successor still fails. No lane waits on another
     collaborator's approval to close its own superseded PRs.
     The proof/disposition path is not gated on any label. A label or
     an unstructured comment never lets a rejected closure stand.
   - Manual closure is not a path (owner 2026-12-26): GitHub write
     access includes Close, so a lane can click it, but an unproven
     closure cannot stay closed. The watchdog (mode=watchdog) and
     hourly sweep (mode=sweep) run the one verdict core
     (`pr_closure.workflow_watchdog.evaluate_closure`): zero-diff,
     else successor proof against the merged successor, else
     structured disposition. Survivor claims and labels (incl.
     `work-harvested`) are ignored; policy
     `config/ci/pr-closure.json` `enforcement.*` (markers, blocked
     label, sweep window/max/page, alert limits, fail_closed,
     label_bypasses=[]) and cadence
     `config/ci/watchdog.json` closed-pr-sweep.cadenceMinutes=60.
     Proof markers bind old PR + successor + head SHA + main SHA
     and expire on head change. FAIL or verifier/API error
     auto-reopens, applies the blocked label, and upserts one
     marker comment naming missing files/reasons.
     The `superseded` label (name externalized in
     `config/ci/pr-closure.json` labels) is predecessor-only,
     applied by the close door after successor merge + proof PASS;
     a successor/survivor declaring `Supersedes #<old>` must not
     carry it — the open/edit guard and hourly sweep remove and
     report mislabelled successors and successor chains >1 by number; reconform the same PR instead of opening a new successor.
   - Retroactive case (successor merged before this mechanism, or the
     declaration was added after merge): dispatch `pr-closed.yml` with the
     successor PR number; the replay runs the same verification and
     closure. `Closes #<old PR>` in a successor body is no longer the
     mechanism and must not be used for superseded PRs.
   - Generated artifacts in successor proof (#8027): a generated file
     in an old PR's delta is absorbed as `generated-evolved` only when
     the proof evidence names its generator and the old-delta hunk
     evidence — proof compares source/generator, never the generated
     artifact itself. Generated proof/output files are gitignored and
     regenerated in CI; committing them as closure evidence is not a
     proof path. Unabsorbed functional delta still fails closed.
6. **Branches take care of themselves.** `delete_branch_on_merge` is ON for this
   repository, so GitHub deletes a merged PR's head branch — never delete it by
   hand. A superseded PR's branch is deleted by the `close-superseded` job
   after proof PASS (or by the watchdog after its own proof PASS).
   Fork PRs are the exception: the base repository cannot delete a fork's branch.
7. **Run the guardrail against a freshly fetched base.** `pr_closure`
   compares the branch against `origin/main`. A stale local `origin/main`
   reports the superseding PR's own files as "unmerged" and refuses the close
   with a message that reads like real work loss. `git fetch origin main` before
   judging; a refusal after a fresh fetch is real and blocks the close.

Never force-merge a colliding duplicate, and never leave a PR open and unexplained once its change is on `main`. Conversely, never blindly close a PR with unmerged code. A dangling PR misstates the state of the work, but a lost delta discards engineering value.

---

## 12. Release management

### Release ownership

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

Deploy gated on CI (issue #4086): deploy starts only for a commit whose CI has passed — the gate is on the CI run for the exact deployed revision, and the deployed commit's CI run is named in the deploy record. A merged commit whose CI has not passed is not deployable.

### Versioning

Use the repository’s approved versioning scheme.

Where Semantic Versioning applies to a declared public API:

- MAJOR: incompatible API changes.
- MINOR: backward-compatible functionality.
- PATCH: backward-compatible fixes. [semver](https://semver.org/)

Define compatibility for APIs, SDKs, events, configuration, and persisted formats. A SaaS interface change does not become “non-breaking” merely because it has no package version.

### Release lifecycle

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

### Release preparation

- Confirm included PRs and exclusions.
- Generate notes from reviewed changes.
- Review breaking changes and deprecations.
- Validate migrations and environment configuration.
- Confirm supported upgrade paths.
- Verify artifact provenance.
- Prepare customer/support communication.
- Confirm monitoring and rollback readiness.

### Artifact policy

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

### GitHub Releases

Where supported and approved, enable immutable releases.

For immutable release publication:

1. Create a draft release.
2. Attach all intended assets.
3. Verify assets and metadata.
4. Publish.
5. Verify release integrity.

GitHub immutable releases protect associated assets and tags and generate release attestations. Published immutable release assets cannot simply be replaced; a correction requires a new release. [docs.github](https://docs.github.com/en/code-security/concepts/supply-chain-security/immutable-releases)

### Release notes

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

### Deployment and rollback

- Use protected environments and approvals as configured.
- Separate deployment from feature enablement where useful.
- Use staged rollout or canary policies appropriate to risk.
- Check health, error rate, latency, cost, and task outcomes.
- Stop or roll back when predefined thresholds are exceeded.
- Avoid destructive schema changes that make rollback impossible.
- Prefer expand/migrate/contract changes for compatibility-sensitive data transitions.

A Git revert is not a complete rollback plan for external actions or data migrations.

### Hotfixes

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

## 13. Workflow and supply-chain security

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

## 14. Collaboration and exception handling

Collaboration substance — structured identity, handoffs, event routes,
canonical state, autonomy envelopes — lives in
[`../collaboration/`](../supra/supraone.md) (operating model);
channel cadence in [`../communication/`](../supra/supraone.md).
Claiming, parallel streams, and the exception record moved to
[`docs/supra/supraone.md`](../supra/supraone.md)
under #7724 — process document indexed in
[`process-index.md`](process-index.md). This section is a pointer only;
those documents govern their domains, and this document keeps the
delivery mechanics.

## 15. Required completion report

```markdown
## Completion report (gitops §15 — fill on close; the single document for this issue)

- Issue / Pull request / Integration (merged, target, resulting commit):
- Implementation (key decisions, alternatives, scope exclusions):
- Reuse class (as filed, or as changed with reason — reuse / enhancement / new + evidence):
- Test evidence (red, green, regression, integration/evaluation; CI runs; post-merge checks):
- Change management (actual: change type, impacted surfaces, migration and data impact, rollout plan, rollback plan, communication, changelog entry):
- Conformance (actual: UX primitives/tokens used, architecture boundaries followed, reused surfaces, rework justification, regression pins):
- Agentic design (actual: allocation as built, delegation path, evaluator, task records, policies/budgets, never-list compliance):
- Full-stack coverage (actual, keyed by L/FS/D/M IDs):
- Use-case and user-journey capability actuals (use-case, user-journey, and every SupraStack capability built/optimized/retired with its verb):
- Surface checklist actuals (UX, API, MCP, chat, schedule, residencies, doors — touched with evidence or not-applicable with reason):
- Systemic check actuals (existing machinery reused/enhanced and census/pin evidence):
- Loose-ends register actuals (every out-of-scope item with its filed sub-issue link, or none):
- Live verification (non-cloud browser production-surface evidence with expected-versus-actual counts where counts apply, or the named reason no live surface exists):
- Value and impact (value created, capabilities enhanced, competencies improved, value proposition, delivery channels, user journey):
- Risk and limitations (security, tenant isolation, compatibility, performance/cost; known test-coverage gaps stated explicitly):
- Delivery and release (migration, feature flag, deployment impact, rollback; release state, version, environment):
- Workflows operationalized:
- How to harness this value from UX:
- Process docs updated (file + commit, or none with reason):
- Follow-ups ledger (G2 rule — every follow-up IS a sub-issue under this issue; list its sub-issue number here, or an explicit owner deferral with date and reason):
- Out-of-scope items filed (issue #4099): `[Out-of-Scope]` sub-issue numbers for anything this issue surfaced as out of scope or not considered, or none.
- Remaining work (issue #4071 — handoff-ready completion): next sub-issues with numbers and state (open / in progress / blocked + reason); branch/PR state (merged / closed / open, with numbers); where the evidence lives (logs, comments, files). A completed issue with no remaining-work statement is incomplete.
- Next-step gate (PASS / BLOCKED + reason):
```

Do not report `PASS` when:

- The PR is unmerged.
- Required checks failed or never ran.
- Required review is missing.
- Delivery is unexpectedly broken.
- Material acceptance criteria remain unverified.
- A known test-coverage gap for the changed behavior is undisclosed.
- §15 cannot be posted as PASS while any out-of-scope item lacks a filed sub-issue link.
- A touched live surface lacks non-cloud-browser live verification, or the report does not name why no live surface exists.

The Risks and limitations section MUST state known test-coverage gaps for the changed behavior explicitly — behavior that shipped without dedicated tests, paths exercised only in production, suites known to be load-flaky. A gap disclosed in the report is a tracked limitation; a gap discovered later is a misreport. (Standing example: #218's digest behavior shipped without dedicated tests; the gap belonged in its completion report, not in a verification pass weeks later. See also §18.4 on stub honesty.)

Unposted-§15 ledger (issue #4077): a single ledger (a docs file) lists every unposted §15 with its draft location and the approval still needed, updated when a §15 is posted. An unposted §15 is a visible open item, not a forgotten draft. Posting still needs separate user approval — the ledger tracks, it does not post.

---

## 16. Agent execution checklist

Moved to [`agent-execution-checklist.md`](agent-execution-checklist.md) under #7724 — process document indexed in [`process-index.md`](process-index.md). This section is a pointer only; the process document governs.

## 17. Post-merge verification discipline

Merging is not completion. A PR merged without verifying the feature works in production is an unverified change. Every merged PR MUST pass the verification steps below before its issue is marked Done; unrelated work may continue in parallel.

Auto-close reconciliation (issue #4076, implemented by #4565): a merge-time check reconciles merged-but-open issues — for each open issue a merged PR's closing keyword names, `.github/workflows/pr-closed.yml` (`scripts/ci/enrollment/close-issues.mjs`) comments the merge commit and the PR, then closes the issue, with the merge commit as the evidence. An open issue may already be on main (#3655, #3868, #3872 stayed open after merging); the reconciliation keeps the board truthful. No bare force-close: a close without its merge evidence is not a reconciliation.

**Accepted closing forms.** A closing keyword may name **either** repository slug — `Qunsultant/cfagent#N` (current) or `OpenAIMP/cfagent#N` (the repository's former name) — or a bare `#N`, case-insensitively; any other `owner/repo` is ignored. This exists because GitHub's own auto-close honours only the current slug, so `Fixes OpenAIMP/cfagent#N` merged with its issue open (PR #4560 / #4532, 2026-11-15) even though §9 and the Policy Gate accept that form. The reconciler uses the same closing verbs and slug set as the Policy Gate's check (a) — one grammar, not a second. It only closes an OPEN issue (a re-run is a no-op), does nothing for a closed-but-unmerged PR, and can be replayed with `workflow_dispatch`.

### 17.1. Integration over unit tests

Unit tests verify logic in isolation. They do not catch integration failures:

- **Route registration**: a route handler that checks the wrong path prefix (e.g. `/api/...` when the server strips `/api`) passes unit tests but 404s in production. Every new route MUST be verified through the actual server path handling, not just string-matched in an inventory test.
- **Storage wiring**: a feature that writes to one store but reads from another (e.g. DO storage vs SQL) passes unit tests but shows empty in the UI. Every feature that persists data MUST verify the read path returns what the write path stored.
- **Config agreement**: a schedule that requests N items but a scanner that caps at M < N passes unit tests but truncates silently. Every configurable limit MUST be verified end-to-end with the actual values.

### 17.2. Verification checklist (per merged PR)

For each merged issue, before marking it Done:

1. **Hit the endpoint**: `curl` the new/changed endpoint through the production path. Assert HTTP 200 and non-empty response.
2. **Check the UI**: if the change affects a UI tab, verify the tab loads data (not just renders without error).
3. **Check the logs**: verify no new errors in the worker logs for the affected path.
4. **Verify the fix**: if the PR fixes a bug, reproduce the original failure scenario and confirm it's resolved.
5. **Verify live through the non-cloud browser**: where a live surface exists, verification MUST be done live via the non-cloud browser at the production surface, with expected-versus-actual counts recorded where counts apply (requested, received, analyzed, and report rows for run-based proofs). A cloud-browser or unit-only verification does not satisfy this live-proof requirement. Where no live surface exists, the §15 report MUST name that reason instead of claiming live proof.

### 17.3. Regression prevention

- **Routing integration test**: new routes MUST include a test that sends a request through `server.ts`'s path handling (including `/api` prefix stripping) and asserts the correct handler fires. String-matching in the inventory test is not sufficient.
- **Storage round-trip test**: new persistence MUST include a test that writes through the feature's write path and reads through the UI's read path, asserting the data appears.
- **No silent truncation**: any hardcoded limit that could truncate user-requested data MUST be surfaced as a configuration error, not a silent cap.

### 17.4. When CI is unavailable

If CI PR events are not firing (e.g. API-created PRs), the agent MAY merge after local verification (`tsc` + relevant vitest files), per standing authorization. This is a degraded mode, not the norm — and it is conditional on a mandatory compensating control, not a softer version of the gate:

1. **Before merging**, run `scripts/ci/verify-before-merge.sh` (or its checks by hand): fetch `main`, update the same branch only as docs/supra/supraops.md §11 directs, and pass typecheck plus the full test suite on that updated head. Local verification on a stale base does not satisfy this section — a tree that lacks another lane's merged change cannot catch a semantic conflict with it.
2. Verify the deploy run on `main` for the merged commit (Deploy NextGenTP, push-triggered) before marking the issue Done. If it is red, classify the failure under §18.2. Unrelated implementation work may continue. (There is no post-merge CI run: #7096 removed the `push: branches: [main]` trigger from `ci.yml` — the merge-group CI already proved the exact tree that lands, so re-running the full suite after the merge is redundant. Deploy triggers directly on `push: branches: [main]`, matching the push-only behavior this document already stated for `deploy.yml`.)
3. **If the post-merge Deploy run is red**, §18.2 applies immediately: restore green before merging further work. Unrelated feature implementation may continue while the repair proceeds.
4. **If the post-merge Deploy run cannot be verified** (CI unavailable, runs not visible, no access), the merge stays unverified: record that fact on the PR, keep the issue open, and report the gap to the owner instead of declaring the issue done. An unverified merge is never described as verified.

The 2026-10-22 incident is the reason this is mandatory: API merges on stale local trees landed on top of an already-red `main`, and the red state was only discovered when a human shared the CI run links. "Post-merge verification is more important" without a required check step did not prevent it.

## 18. Regression-prevention discipline

Moved to [`regression-discipline.md`](regression-discipline.md) under #7724 — process document indexed in [`process-index.md`](process-index.md). This section is a pointer only; the process document governs.

## 19. Regression assurance: detection, coverage, and enforcement

Moved to [`regression-discipline.md`](regression-discipline.md) under #7724 — process document indexed in [`process-index.md`](process-index.md). This section is a pointer only; the process document governs.

## 20. Parallel delivery

Parallel issue work is the default, not an exception limited to CI waits.
Every PR still requires its own green checks, current base, and
conflict-freedom (§11), and every merged issue gets post-merge verification
before it is Done (§17.2). A red `main` pauses further merges, not unrelated
implementation work (§18.2).

### What may run in parallel

- While PR A is in CI (checks running), the agent may start issue B:
  new branch from latest `main`, separate worktree, claim comment naming B
  and noting A in flight.
- While post-merge verification for A is running (CI/Deploy/CodeQL/Secret
  Scanning on `main`), the agent may start issue B the same way.
- While awaiting a write approval (branch push, PR, merge, comment), the
  same: start the next independent issue instead of idling.
- Multiple PRs from one agent may be in CI simultaneously.

Every sub-issue declares its parallelism (issue #4070) in its body — Parallel or Serial, Depends on, Conflicts with — so a collaborator can tell from the issue alone whether they can start it now. The declaration is the source of truth for what may run in parallel; the independence test below is how to verify it when uncertain.

### The independence test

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

### What stays serial, always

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

### Branch and claim discipline for parallel streams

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

### Merge-queue interaction (§19.5)

### Auto-merge and queue discipline (no-wait Phase 1, issue #1298)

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

### Rule of thumb

Start unrelated work without waiting for another PR's CI or post-merge
verification. Dependent work may use an explicitly stacked branch and PR;
document the dependency and merge order, then re-run checks against the
current base before merging.

### Default auto-merge automation (issue #1509)

The `auto-merge-trusted` workflow (`.github/workflows/auto-merge-trusted.yml`)
is the default for every PR targeting `main`, including drafts and PRs that
change workflow files (the #1894 withholding exception was removed by owner
decision 2026-11-01, issue #2670 — see the hold-removed note below). It applies
the `auto-merge` label on every `pull_request` event and **enrolls the PR in
the merge queue** — immediately when the head is already green, and otherwise
from a 5-minute sweep of open labeled PRs (#4444). The ready half,
`auto-ready-drafts.yml`, is a sweep on the same cadence: a labeled draft whose
full gating set is green is marked ready, and the next sweep enrolls it (#4325
/ #4346). No auto-merge request is created, and nothing is merged by these
workflows — the queue is the only merger. GitHub cannot merge a draft while it
remains a draft. There is no author allowlist. The PR template remains focused on
description and checklist content; the workflow applies the default label.

- Hold removed (owner decision 2026-11-01, issue #2670, superseding #1894): the #1894 hold logic — withholding auto-merge for PRs touching workflow files, PRs by bot authors, PRs deleting files, and PRs marked as created automatically by Jules — is removed entirely. The workflow applies the `auto-merge` label to every PR targeting `main`, including workflow-touching PRs; ready PRs with green required checks are enrolled in the merge queue (squash default, rebase allowed). No file path is excluded from automatic labeling or queue enrollment. Dependabot remains excluded by the owner-directed `excludedAuthors` rule. The safety net is the required checks (Policy Gate including its no-deletion rule, Gitleaks, Test & Build, Load Active Environment) plus merge-queue validation on the merge-group commit.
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

### Automatic PR branch updates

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

### Default eligibility

All PRs targeting `main` are eligible regardless of changed paths or draft
status. Drafts are labeled while in draft and marked ready once their required
checks are green. Dependabot PRs are the sole author exception, per the
owner-directed `excludedAuthors` config; no file path is excluded. Required
checks and merge-queue validation provide the merge gate for every eligible PR.

### Policy Gate requirement

The `Policy Gate` job must be included in the `protectmain` ruleset's
required status checks alongside CI and secret scanning. Its workflow
enforces the linked issue, lane label, agent hashtag, and changelog entry
requirements below. Recheck the live ruleset after changing this policy;
documentation alone does not enforce the gate.

---

## 21. Lane labels (issue #1360)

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

## 22. Enforcement: policy lives in GitHub, not in agent instructions

AGENTS.md and this document state policy; they cannot enforce it.
An agent can ignore a document, and every lane works through the
same OpenAIMP account, so GitHub identity alone cannot tell lanes
apart. Enforcement therefore lives in repository settings and
required checks, with documents as the specification those checks
implement.

- **Ruleset (owner-side setting, §19.4).** `main` must be protected
  by a ruleset that blocks direct pushes, force pushes, and
  deletions, requires a pull request, and requires five status checks:
  Load Active Environment, Gitleaks secret scan, Test & Build (Node 22)
  [PROD], Policy Gate, and Analyze (javascript-typescript).

  **Verified against the live ruleset 2026-11-09 (#3917).** Ruleset
  `protectmain` (id 25543527) is active with `deletion`,
  `non_fast_forward`, `pull_request`, `required_linear_history`,
  `required_status_checks` and **`merge_queue`**. The queue merges by
  `SQUASH` (rebase allowed) with `ALLGREEN` grouping and up to 5 entries; **live queue
  params verified 2026-12-02 (#7096): wait 0 min, check-response timeout
  15 min** (earlier text recorded wait 5 min / timeout 60 min from a
  2026-10-30 user report — the live values are 0 / 15);
  `strict_required_status_checks_policy` is **true** (owner decision
  2026-11-11, issue #4053; verified live 2026-11-11), so a branch must
  be up to date with `main` before merging — the queue rebuilds the
  merge group when `main` moves. Earlier text in this bullet claimed
  strict was false; that is superseded. Re-verify with
  `gh api repos/<owner>/<repo>/rulesets` before relying on this. The bypass list must be empty, except for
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
- **Gate checks the new rules (issue #4079).** The gate also checks the rules landed in PR #4074: a sub-issue under an epic declares Parallelism (Parallel/Serial, Depends on, Conflicts with); a PR completes its linked issue in full (one sub-issue = one PR); a completed issue's §15 carries a Remaining work line. A PR violating them fails the gate with a named check.
- **SupraOne (owner direction 2026-12-23, programme #8287).** One implementation is the operating model: [`../supra/supraone.md`](../supra/supraone.md) is canonical — Create on reuse proof, Survivor on evidence, Deprecate on proof better-or-equivalent, Archive on evidence. SupraOne identification is required on every issue and every PR from 2026-12-23 (§5/§9 templates); the deprecation process (§9/§10 there) is the retirement implementation, and mechanical gate/census enforcement beyond checks (i)/(j) is tracked under #8290 — documentation is not the gate until it lands.
- **No-deletion and deprecation rule (owner direction 2026-10-27, #1894; rename form owner direction 2026-10-29, #2299; deprecation lifecycle + archive owner direction 2026-12-13, #7385).**
  No PR may delete a file — the gate fails any deletion with no label
  bypass (the `allow-test-deletion` label no longer permits deletions).
  Retire by deprecating, never by deleting, through the deprecation
  lifecycle:
  1. Extract all deterministic ownership (code, data, configuration,
     schemas) to its successor home; prove zero callers both ways —
     nothing calls it, it calls nothing.
  2. Deprecate in place: rename the file so the name itself says it can
     be deleted (`foo.ts` → `foo.deprecated.ts`, matching extension),
     add a header marker naming what superseded it, remove it from
     exports/indexes, and record an entry in the single deprecation
     ledger at `docs/architecture/adr/deprecations/` (file,
     date, reason, replacement, consumers at deprecation, deletion
     condition). Deprecated code must not be used.
  3. Move out of the source tree into repo-root `archive/`, original
     path mirrored (`src/foo.ts` → `archive/src/foo.deprecated.ts`),
     in the same PR when the zero-caller proof is complete, otherwise
     the following PR. Deprecated files never sit in `src/` (or
     `tests/`, `config/`); `archive/` is excluded from build,
     typecheck, test collection, and census. Deprecated tests archive
     in non-collected form (`x.test.ts` → `archive/tests/x.deprecated.ts`)
     once successor suites carry the coverage.
  4. `archive/` is the end state; deletion from `archive/` only via a
     Policy Gate amendment.
     Policy Gate checks (i) and (j) enforce this mechanically: pure
     renames pass (i) — including snapshot-published moves whose
     delete-only commits pair with identical content at the mirrored
     `archive/` path or with a live rename successor in the same PR —
     and a deprecation marker without a superseding
     `archive/` path or with a live rename successor in the same PR,
     and deleting a byte-identical duplicate whose copy already lives
     in its home folder removes no content, and deleting a live stub
     whose path-mirrored archive copy already exists completes the
     archive move — and a deprecation marker
     without a superseding
     reference fails (j). Deprecated files are frozen — no new features,
     refactoring only to migrate consumers off them — and gain no new
     consumers (no new imports of `*.deprecated.*` files). The earlier
     in-place form (keep the file, mark it `@deprecated`, remove it from
     exports/indexes) remains valid for marks already in the codebase
     until those files complete the lifecycle under this rule. Deprecation completeness (check j, #1894; refined #3504)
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
  - **Test-rename allowance (owner direction 2026-10-27, #1917).**
    A deleted TEST file passes check (i) when an added test file
    preserves every one of its test names — exact match, or fuzzy
    match at ratio >= 0.55 under a distinct assignment, so titles may
    be renamed along with the file but none may disappear — and git
    pairs the two as a rename at a 20% threshold, or every old title
    appears verbatim in the new file. Non-test deletions still fail
    unconditionally. The allowance proves no test title disappeared;
    it does not audit assertion strength.
  - **Refactoring is the working method (owner direction 2026-10-29, #2299).**
    Consolidation slices are behavior-preserving refactorings plus
    consumer migration plus deprecation renames. A rewrite — a change
    that alters behavior — needs separate owner approval. Refactoring
    deprecated code is forbidden except to migrate consumers off it.
  - **Cross-program alignment (owner direction 2026-10-29, #2299).**
    The deprecation and refactoring rule applies to every program: each
    program does its deprecation and refactoring inside its own slices,
    not as a standalone cleanup effort. #2299 owns the P0 ledger, the
    P1 rules, and the P5 gates; this document owns the rule text.
- **Single home for rules (owner direction 2026-10-29, #2299).**
  This document is the one place for all rules unless another place is
  justified. Issue bodies record proposals and point here; they are not
  parallel rule homes. Code standards are that justified other place
  (owner direction 2026-11-08): `docs/architecture/domains/code/` is the
  operational home for the standards code must follow. The set states
  each code standard operationally and points to its canonical source;
  it does not copy rule text wholesale, and delivery and process rules
  remain here.
- **Template and workflow sync (issue #4081).** Three sources state the same rules — this document's embedded templates (§5, §9, §15), the GitHub template files (`.github/ISSUE_TEMPLATE/`, `.github/PULL_REQUEST_TEMPLATE/`), and the workflow files (`.github/workflows/`) — and they drift. They are one rule: a change to any one updates the other two in the same PR. A doc-freshness test (`tests/gitops_doc_freshness_*.test.ts`) asserts the embedded templates match the GitHub files section for section, and that this document's description of the auto-merge workflow matches the workflow file's own header comment. Deliberate supersets — gate comments, the pre-merge checklist, the Type/Size/Priority sections — are documented in the test, not treated as drift.
- **SupraHub title governance (issue #7017).** The SupraHub title grammar, body mirror lines, use-case/user-journey capability fields, Surface checklist, Systemic check, Loose-ends register, Full-stack proof, and non-cloud-browser Live verification fields are required template fields. `tests/gitops_title_governance_7017.test.ts` pins their presence across this document and the synchronized GitHub templates. Review validates capability names against `docs/supra/supralab.md` and product/feature names against SupraReg; automated Policy Gate parsing of issue titles/bodies is separate enforcement work and is not claimed by this pin.
- **Skill files do not restate delivery rules (issue #4083).** Lane skill files point at this document instead of duplicating delivery rules. A rule that lives only in one lane's skill file is drift, not a rule — the #4044 no-stale-branch rule bound nobody until it was amended into this document (PR #4059).
- **Where agents meet these rules.** These rules are also stated in
  the PR template checklist (seen at PR creation), so an agent meets
  them before tripping the gate — not only in a gate failure message.
  Repo AGENTS.md points here without restating the rules (#3816: this
  document is their single home). The gate remains the enforcement
  for agents that read neither (including external agents).
- **Manual-approval gate built but OFF by default (owner 2026-12-29).** Paths, roster and evidence enforcement are all disabled; automatic generated proof is the default and nothing waits on approvers. Turn on later by config only: `MANUAL_APPROVAL_ENABLED` in the one definition `src/supra/suprareg/catalogue/definition/reviewOwners.ts`, then regenerate CODEOWNERS/owner-reviews. When enabled, manual approval is must-have only (security/auth, workflows/CI gate, payments, live execution, destructive/data-loss schema in the owning capability — schema belongs to each capability, additive schema automatic), duty roster lead/co-lead 1/co-lead 2 author excluded, approval evidence Conforming/Converging/Optimizing/Mission/Values. Mechanism: `docs/supra/supraops.md`.
- **Zero-touch documentation merges (#2555; moved from repo
  AGENTS.md, #3816).** A PR whose touched files are strictly confined
  to `docs/` or markdown files — and which touches nothing under
  `changelog.d/`, `src/`, `tests/`, `scripts/`, or `.github/` — is a
  pure documentation PR: the gate bypasses the linked-issue, lane
  label, agent-hashtag, §23 process-line, and CHANGELOG requirements
  for it (the `is_pure_docs` test in `scripts/supraops/verify/policy_gate/context.py` is
  the operative definition). The docs-scope rule and the no-deletion
  rule above remain strictly enforced for pure documentation PRs.
- **Gate evaluation (owner direction 2026-10-27, #1894).** The gate
  evaluates the PR branch head (a merge-commit HEAD resolves to its
  second parent) and reads attribution — linked issue, lane, hashtag —
  from the PR body and labels only; commit messages are not fallback
  context.
- **Policy-file handling.** Workflow changes follow the same automatic
  auto-merge path as any other PR (hold removed, owner decision
  2026-11-01, issue #2670, superseding #1894). The live `protectmain`
  ruleset requires zero approving reviews and does not require Code
  Owner review. Required status checks and review-thread resolution
  still apply uniformly.
  **Required-check pre-flight (moved from repo AGENTS.md, #3816):**
  before waiting for queue admission, confirm that the checks required
  by ruleset 25543527 (`protectmain`) — Load Active Environment,
  Test & Build (Node 22) [PROD], Policy Gate, Gitleaks secret scan,
  and Analyze (javascript-typescript) — are present and running on
  the PR branch head; a head where they never register is usually a
  stale base or a merge conflict, not slow CI.
- **Detection backstop — RETIRED (#7096).** `.github/workflows/main-audit.yml` ("Main Audit", daily + workflow_dispatch) used to check every new main commit for an associated merged PR and file an `[audit] Direct push to main detected` issue on a direct-push commit. It is DEPRECATED by rename (`.github/workflows/main-audit.yml.deprecated`, gitops §22 — never deleted): the renamed file no longer ends in `.yml`, so GitHub Actions ignores it and the workflow never runs. It was red on 27 of 27 runs since 2026-10-26 (root cause: `gh api -f` sends POST to GET-only endpoints; issue #6096), so it detected nothing — a detector that never runs is dead weight, not a safety net. The backstop is redundant anyway: the ruleset (§19.4, ruleset 25543527) blocks direct pushes to `main` at the API level (`pull_request` required, `deletion`/`non_fast_forward` blocked), so a direct push cannot land for the audit to find. The §23 process-documentation-drift detection that the second Main Audit job carried is retired with the workflow; the Policy Gate (§22) remains the enforcement — it fails any PR whose body lacks the §9 process-documentation checklist line. Deletion of the deprecated file needs the gate amendment (see the deprecation ledger).
- **Attribution.** Lane attribution is the §21 lane label plus the
  agent hashtag in the PR body — not the GitHub user, which is
  OpenAIMP for every lane. A PR with no label and no hashtag is
  unattributable, and the policy gate fails it on that ground.
- **Correction of record (2026-10-25).** Jules did NOT push directly
  to main. The six cited Jules commits landed via merged PRs
  (#1006, #1021, #1028, #1061, #1137), each with zero labels and
  no agent hashtag, #1137 with zero issue refs. The enforcement
  gap was therefore missing gates and shared-account attribution,
  not a bypassed branch rule — and this section closes the gate
  gap, not an imagined push gap. Direct-push detection remains a
  backstop for genuine direct pushes, whatever their source.
- **Out of scope for this section.** Lane identity separation
  (separate GitHub Apps/accounts per lane), Jules access changes,
  and cfpay branch protection are owner-side actions, tracked
  separately; this section does not claim them as done.

## 23. Process decisions are recorded in the repository, not in chat

Moved to [`process-decisions.md`](process-decisions.md) under #7724 — process document indexed in [`process-index.md`](process-index.md). This section is a pointer only; the process document governs.

**Doc-sync (owner direction 2026-12-20; minimum broadened 2026-12-25,
#8685):** every code change updates its relevant documentation in the
same PR. For a capability slice the capability doc, SupraWay doc, plan,
and solution doc are the minimum — never a cap; every other relevant
document is identified on the PR `Relevant documents:` line and updated
in the same PR (one SupraWay home:
`docs/agents/documentation-promotion.md` §6). Policy Gate check (o)
enforces `config/doc-sync-map.json` (code patterns → owning docs; supra
capability rule derived by `{cap}` template): mapped code without a
mapped/minimum doc in the diff, or a named relevant document outside
the diff, fails named, unless the PR body declares
`Process documentation impact: none — <reason>`. The map is read from the
base tree so a PR cannot weaken its own gate.
CI and release changes are mapped code: workflow, CI script, and CI
configuration changes update the CI/CD machinery document or this
rulebook in the same pull request. The ruled sequence is CI
optimization (related tests on pull requests, full suite and release
nightly, deployment disabled, Docker only), then this doc-sync gate,
then the pending capability and documentation slices.

## 24. Anti-work-loss policy: diff-before-close and single-lease claiming (#3437)

Moved to [`anti-work-loss.md`](anti-work-loss.md) under #7724 — process document indexed in [`process-index.md`](process-index.md). This section is a pointer only; the process document governs.

CI optimization (#8168) implements the ruled sequence: related tests on pull
requests, full suite sharded nightly, nightly release only after green
nightly checks, parameters in `config/ci/quality-gates.json`, deployment
disabled and Docker only. Deploy/release machinery (#8758 slice 4):
`scripts/ci/deploy/` modules + `config/ci/deploy.json`, thin `deploy.yml`. The doc-sync gate (#8255) is already merged.

SupraFlo slice 8 (#7948): scripts/ci/jobDefinitionSeedRows.ts and src/supra/supraflo/core/jobCatalogue.ts import paths updated to the SupraFlo capability home (`src/supra/supraflo/core/`); no CI/CD, process, or configuration rule change.

Legacy batch #8142 (2026-12-23): Policy Gate AOP (m1/m2) counts net-new raw throws/console.logs across src/ on a --no-renames diff, so a pure rename/cutover of live code to its canonical home does not fail as new code; any net excess still fails named.

Merge process (queue only, no merge windows) is owned by SupraOps:
[`docs/supra/supraops.md`](../supra/supraops.md). Collaboration is Slack #agentic-org plus Muse Network; batch writes, one agent for single/simple tasks.

## Derived zero-DO invariant (#8477)

Policy Gate check (s) ratchets Durable Objects derived from
`wrangler.jsonc`: binding names and class_names at head must be
subsets of base, and no new migration tag may add
`new_sqlite_classes`/`new_classes`. Shrinking always passes; growth
requires editing the trusted gate itself. The mirrored generated
contract `tests/supra/supraops/component/do-exit-derived.generated.contract.small.i2.test.ts`
derives bound classes == migration arithmetic == Env
`DurableObjectNamespace` fields == registry bindings (all zero after
#8485). No hand-maintained pin/list.

## Capability-definition manual-surface gate (#8695/#8743)

Policy Gate check (u) rejects a PR that adds, renames, copies, or
expands a hand-maintained catalogue/registry/door surface under
`src/`: filename/dir (`catalogue`/`catalog`/`registry`/`doors`,
`*Catalogue`/`*Registry`/`*Door(s)`) and content scan of added lines
in `src/**` at any path for net-new `*_DOOR_OPERATIONS`/
`*_OPERATIONS` hand arrays, `scope: 'mcp:'` operation entries with
inputSchema/handler, and fake `*_GENERATED_DEFINITIONS` projections.
Removal passes; renaming a hand registry outside `doors/` does not.
Exemption is proven only (#8716, owner exact bypass 2026-12-26):
a generated header naming its generator, exact
`definition`/`definitions` name or `definition/` directory declaring
identity/operations/data/ui/testInvariants as structured keys, or a
conforming `defineDoor`/`defineOperation` declaration (every
required key, no retired spelling; spread of an in-file const
resolves). A defineDoor mention or comment, one conforming call
beside a hand registry, retired scope/inputSchema/outputSchema/
handler entries, `*_OPERATIONS.push` expansion, and fake
`*_GENERATED_DEFINITIONS` `.map` projections all fail. The derived
manual-surface census never increases. Check (q): `Generation:
behavior`/`not-applicable` on `src/supra/**` capability code names a
residue issue and why generation does not cover it, and
`Generation: generated` names its generated-test or generator
evidence in the same line, else it fails. Check (w) residency
(#8716/#8117): derived outside-`src/supra/<capability>/` census per
family (allowlist `config/residency.json`, trusted-base read) never
increases per family or total, and a capability-code PR shrinks the
total strictly down until zero. Required checks (owner direction
2026-12-27): `SupraOps QA` is a required check by name —
`requiredChecks` and `gatingWorkflows` in both
`config/ci/enrollment.json` and `config/auto-merge.json` carry it,
the enrollment/auto-ready workflows trigger on its completion, and
the owner adds the same name to ruleset `protectmain`; a missing or
red SupraOps QA check never enrolls. Check (ac) standards
allow/block (owner direction 2026-12-27; logic in
`scripts/supraops/verify/policy_gate/boundary/standards.py`,
`checks/check_ac_standards.py` thin dispatch only): the standards are
externalized in `config/full-verification.json` `standards`, read
from the trusted base tree (head only as bootstrap before the block
lands) and diff-scoped to added lines. Block wins over a blanket
allow; an allow exempts only the rule ids and path globs it names
and only until its `expires` date, and an expired or malformed
allow fails closed. Blocked: Stock-hub naming (Equity, not Stock),
PII in telemetry/logs, unstructured raw `console.*` logs, raw hex
colors in `src/client` (design tokens instead), and missing
business PR fields (`Use-case:`, `User-journey:`,
`Value and impact:` with a non-placeholder value). Changing a
standard is a config edit, never gate code.
Author the surface once in the capability definition
(`docs/architecture/solution/suprahub-solution.md`,
mapping in `docs/architecture/standards/index.md`) and generate it
through the one CTO pipeline (#8116); drift proof is #8646. Residue
not duplicated here: check (v) `registerTool` ratchet (#8333,
derived census outside `gateway/registerMcpOperations.ts`, only shrinks),
check (p) CEO #8450. Existing manual surfaces retire only by
deprecation proof (successor consumed, zero callers both ways,
archive), never by gate deletion.

Gateway registrar home (#8769): the approved MCP registrar is
`src/supra/supravia/gateway/registerMcpOperations.ts` only; the
retired doors registrar is archived zero-live, and the Policy Gate
approved-registrar set names the gateway home alone.

Light access-declaration modules (`operationAccess.ts`,
`screenerNames.ts`) are the one cross-capability import exception in
`config/dependency-cruiser.cjs`: they declare permission/name data
only, import nothing heavy, and exist so SupraSec derives static
scopes from the capability definition without loading its barrel
(#8741).

AI-DLC generative SDLC: canonical `npm run preflight` orchestrates gen:check + definition validator (folded into check (u)) + archive census (folded into checks (r)/(i)) locally; SupraOps run-all confirms in CI. No parallel producer (pr-preflight/gen-check/full-verification retired), no journeys-dry wiring.
CI integration: full-verification + pr-preflight + gen-check + validator + archive-census wired in SupraOps QA run-all; staged workflow docs/ci-staged/full-verification.yml; quality-gates required. No parallel private verification.

Architecture QA: a capability barrel re-exporting its own generated definition home is the one-definition model and is not a new manual door surface; cross-capability deep imports remain gated (#7793).

## Baseline idempotence (#8399)

Delivery rule: a PR touching schema regenerates the baseline in the same PR; mechanism and gate codes live in `docs/supra/supraops.md` (Baseline idempotence).

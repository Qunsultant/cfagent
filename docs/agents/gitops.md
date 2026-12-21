# GitHub Engineering and Delivery Policy for Agents

Use this document as a repository policy, for example `docs/engineering/github-agent-policy.md`, and reference it from `AGENTS.md`.

This policy supports parallel issue work on separate branches. Each PR follows its own checks, merge requirements, and post-merge verification. Explicit dependencies and production activations may require ordering; unrelated work does not wait for another PR’s merge or post-merge checks.

***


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

***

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
14. Never overwrite another contributor’s work.
15. Never publish, deploy, merge, delete, or change repository settings without the required authorization.
16. Every issue title MUST name its SupraHub capability, product, feature, and Build/Optimize/Retire verb in the title itself (§5).
17. All changes MUST be systematic, systemic, platform-wide, full-stack, and with no loose ends. Every change MUST be defined and implemented once and only once and reused without duplication (§5).
18. Every issue MUST name the SupraStack capabilities it uses at runtime, the capabilities it does not use, the workflows it changes, the SupraFlo residency it runs on (default R2 always), and its live-verification plan (non-cloud browser by default, performed autonomously) (§5).
19. Every change MUST conform to `docs/supra/suprahub.md` (the platform definition): any PR touching a hub, a capability, or the composition names the owning hub and the capability with its Build/Optimize/Retire verb, and states that no existing implementation is duplicated (§5).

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

***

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

The issue templates live in `.github/ISSUE_TEMPLATE/` on the default branch — GitHub reads issue templates only from that directory, so a template anywhere else never surfaces in the New Issue chooser. Every template carries a per-doc conformance checklist (platforms.md, enterprise/ADD.md, standards.md, gitops.md, tech-standards.md, anti-drift.md, ux-architecture.md) and a required before/after journey-impact statement; an issue with an unanswered checklist line or a missing journey-impact statement is incomplete. The template also carries a required `## Reuse class` section (reuse / enhancement / new, with evidence — see Reuse class below) and a `## Dependencies` section that is the ordering record for prioritization (see Dependencies for prioritization below). Both live templates — `.github/ISSUE_TEMPLATE/task.yml` (the form) and `.github/ISSUE_TEMPLATE/task.md` (the markdown template) — carry both sections, kept in sync.

Task issues also carry a Full-stack coverage section (issue #4914): an architecture-first mapping table (one row per layer — 15-factors, full-stack areas, platforms enabled), a domain declaration, and a multi-dimensional enablement checklist, with one sub-issue per full-stack area; the tables live in `.github/ISSUE_TEMPLATE/task.md`.

Every issue title MUST use this grammar: `[SupraHub: <SupraStack capability>][Product: <product>][Feature: <feature>] <Build|Optimize|Retire> …`. Capability, product, feature, and verb MUST all appear in the title itself. The issue body MUST mirror the same four fields as literal lines (`SupraHub capability:`, `Product:`, `Feature:`, `Verb:`). Capability names are validated against `docs/supra/supralab.md`; product and feature names are validated against SupraReg. A title/body mismatch, an unregistered capability, or an unregistered product/feature is a review finding fixed before merge.

Every issue MUST also name its use-case and user-journey and list all SupraStack capabilities built/optimized/retired for that use-case and user-journey, each capability with its own Build/Optimize/Retire verb. All changes MUST be systematic, systemic, platform-wide, full-stack, and with no loose ends; every change MUST be defined and implemented once and only once and reused without duplication.

Every issue MUST also name the five runtime answers for that use-case and user-journey: the SupraStack capabilities used at runtime, each with its role; the SupraStack capabilities NOT used at runtime, each with a reason; the workflows changed, with job families / job specs and residency; the SupraFlo residency the change runs on (default R2 always); and the live-verification plan — the production surfaces with expected-versus-actual counts, verified in the non-cloud browser by default, performed autonomously.

Every issue MUST also state its SupraHub conformance: the owning hub, the capability and its Build/Optimize/Retire verb, and that no existing implementation is duplicated (gitops §2 rule 19). Work conforms to `docs/supra/suprahub.md`, the platform definition; the conformance pin test (`tests/suprahub_conformance_7111.test.ts`) keeps the document's own consistency machine-checked.

```markdown
## Agent
#<agent-hashtag>

## SupraHub title fields
Issue title grammar: `[SupraHub: <SupraStack capability>][Product: <product>][Feature: <feature>] <Build|Optimize|Retire> …`
SupraHub capability:
Product:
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

| Capability | Verb | Role in this use-case / user-journey |
|---|---|---|
|  | Build / Optimize / Retire |  |

### SupraStack capabilities used at runtime (REQUIRED)
List every SupraStack capability this change uses when it runs, each with its role in this use-case / user-journey. A capability the run does not exercise belongs in the not-used list below, not here.

| Capability | Role in this use-case / user-journey |
|---|---|
|  |  |

### SupraStack capabilities NOT used at runtime (REQUIRED)
List every SupraStack capability this change does NOT use when it runs, each with a reason. A capability listed here must not appear in the used list above.

| Capability | Reason not used |
|---|---|
|  |  |

### Workflows changed (REQUIRED)
Name every workflow this change touches: job families / job specs, and the SupraFlo residency each runs on.

| Workflow / job family | Job spec | Residency |
|---|---|---|
|  |  |  |

### Residency (REQUIRED)
Which SupraFlo residency does this change run on? Residency: R2 (default R2 always). Any other residency needs a named reason.

Residency:

### Live-verification plan (REQUIRED)
How this change will be verified live: the production surfaces, with expected-versus-actual counts where counts apply. Verification runs in the non-cloud browser by default, performed autonomously.

| Surface | Expected | Actual (fill after the run) |
|---|---|---|
|  |  |  |

### SupraHub conformance (REQUIRED)
Work conforms to `docs/supra/suprahub.md` (gitops §2 rule 19). Name the owning hub, the capability and its verb, and state that no existing implementation is duplicated.

| Owning hub | Capability | Verb | No existing implementation duplicated (yes + evidence / no + reason) |
|---|---|---|---|
|  |  | Build / Optimize / Retire |  |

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

| Surface | Touched / not-applicable | Evidence or reason |
|---|---|---|
| UX |  |  |
| API |  |  |
| MCP |  |  |
| Chat |  |  |
| Schedule |  |  |
| Residencies |  |  |
| Doors |  |  |

## Systemic check (REQUIRED)
Existing machinery reused/enhanced:
Census/pin (the census or pin that keeps this change converged, or the new pin added in this PR):

## Loose-ends register (REQUIRED)
List every out-of-scope or not-considered item with its filed `[Out-of-Scope]` sub-issue link, or write None. §15 cannot be posted as PASS while any out-of-scope item lacks a filed sub-issue link.

## Full-stack coverage (architecture-first — REQUIRED)

Architecture first: one row per architecture layer, then the 15-factors mapped to that layer, then the full-stack areas mapped to that layer, then the platforms that layer enables. Layer rows, factor mappings, and full-stack mappings are fixed — do not edit them. Fill the Platforms column from the Domain table below, starting from the owning platform shown, and fill Status per row. A trailing `+` means: add the domain platform(s) this change affects. An unanswered row makes the issue incomplete. Factor numbers follow `docs/agentic-org/architecture.md` §6 (IBM 15-factor formulation): 1 One codebase, 2 API first, 3 Dependency management, 4 Design/build/release/run, 5 Configuration/credentials/code, 6 Logs, 7 Disposability, 8 Backing services, 9 Environment parity, 10 Administrative processes, 11 Port binding, 12 Stateless processes, 13 Concurrency, 14 Telemetry, 15 Authentication/authorization.

| Row | Architecture layer | 15-factor(s) | Full-stack area(s) | Platform(s) enabled (fill from the Domain table; owning platform shown) | Status / evidence (Done + evidence, or N/A + reason) |
|---|---|---|---|---|---|
| L-1 | UX | 2, 9 | FS-1 | D-6 CPO Product and experience (owning) + | |
| L-2 | Product architecture | 1, 2, 3, 7, 9, 12, 13 | FS-1, FS-3 | D-6 CPO Product and experience; D-8 + | |
| L-3 | Application | 1, 2, 3, 5, 6, 7, 10, 11, 12, 13, 14, 15 | FS-2, FS-3, FS-4, FS-7 | D-8 CTO Technology and engineering (owning); D-10, D-16, D-18 + | |
| L-4 | Data/storage | 5, 8, 12 | FS-6 | D-9 CDO Data and knowledge (owning) + | |
| L-5 | Infrastructure | 4, 5, 8, 9, 12, 14 | FS-6, FS-8 | D-9 CDO Data and knowledge; D-7, D-8 + | |
| L-6 | Network | 2, 11, 15 | FS-4 | D-8 CTO Technology and engineering (owning) + | |
| L-7 | Integration | 2, 7, 8, 10, 11, 13, 14, 15 | FS-4, FS-5, FS-7 | D-8 CTO Technology and engineering; D-10 + | |
| L-8 | Security | 5, 6, 14, 15 | FS-2 | D-16 CISO Security and trust; D-18, D-8 | |
| L-9 | Observability | 4, 5, 6, 9, 14, 15 | FS-2, FS-8 | D-16 CISO Security and trust; D-18, D-8, D-7 | |
| L-10 | Error-reporting | 5, 6, 14, 15 | FS-2 | D-16 CISO Security and trust; D-18, D-8 | |
| L-11 | Agentic | 2, 7, 8, 10, 13, 14, 15 | FS-5, FS-7 | D-10 CAIO AI, agent, and improvement (owning); D-8 + | |

### Full-stack area sub-issues (one per area — REQUIRED)

Title each sub-issue `[Full-stack] <area>`. The parent closes only when every area sub-issue is closed. FS-2's scope is the `docs/architecture/enterprise/ADD-guidelines.md` AOP definition (Exception Handling, Coded Messages, Logging, Externalized Configuration, Security, Transaction Management).

| Area | Sub-issue | Status | Evidence |
|---|---|---|---|
| FS-1 UX-URL (deployed page/route, UX-architecture conformance) | | | |
| FS-2 AOP compliance (transactions, security, exceptions, coded messages, logging, error reporting, externalized config) | | | |
| FS-3 Services (reused/created) | | | |
| FS-4 API endpoints | | | |
| FS-5 MCP endpoints | | | |
| FS-6 Data layer (D1/DO, Vectorize, R2, AI search) | | | |
| FS-7 Agentic capabilities (channels, tools, schedules, workflows, copilots/autopilot) | | | |
| FS-8 Release & operations (build/release/run, rollout/rollback) | | | |

### Domain declaration (REQUIRED — name every domain the change touches; platform names verbatim from `docs/agentic-org/platforms.md` §1–§2)

| ID | Domain / platform | Applies to this change? (yes + note / no) |
|---|---|---|
| D-1 | Research | |
| D-2 | Trading | |
| D-3 | Payment | |
| D-4 | CEO — Organization and strategy platform | |
| D-5 | CBO — Business architecture and commercial platform | |
| D-6 | CPO — Product and experience platform | |
| D-7 | COO — Operations and service-delivery platform | |
| D-8 | CTO — Technology and engineering platform | |
| D-9 | CDO — Data and knowledge platform | |
| D-10 | CAIO — AI, agent, and improvement platform | |
| D-11 | CFO — Finance and capital platform | |
| D-12 | CLO — Legal and obligation platform | |
| D-13 | CIO — Investment and portfolio platform | |
| D-14 | Chief Research Officer — Research platform | |
| D-15 | CRO — Enterprise, investment, and model-risk platform | |
| D-16 | CISO — Security and trust platform | |
| D-17 | CCO — Compliance and market-integrity platform | |
| D-18 | CQO — Independent assurance platform | |
| D-19 | Workforce — Human–agent workforce platform | |
| D-20 | Channels (name the channel) | |
| D-21 | Other platform capability (name it) | |

### Multi-dimensional enablement (REQUIRED — answer every line)

For each dimension state Enabled (this change adds it), Preserved (the change keeps it working, with evidence), or N/A (reason). A change must not silently narrow the platform to one provider, one broker, one user, one tenant, or one transaction at a time — any narrowing is a stated, reviewed decision recorded on the dimension's line, never an accident of implementation.

| ID | Dimension | Answer |
|---|---|---|
| M-1 | Multi-data-provider | |
| M-2 | Multi-broker | |
| M-3 | Multi-user | |
| M-4 | Multi-tenant | |
| M-5 | Multi-transaction | |
| M-6 | Concurrency | |
| M-7 | Parallelism | |
| M-8 | Multi-asset-class | |
| M-9 | Multi-channel | |
| M-10 | Multi-environment (paper/live) | |

### Coverage rules (fixed — do not edit)

| ID | Rule |
|---|---|
| R-1 | Full coverage is the default: every layer row is implemented, evidenced through its full-stack areas' sub-issues, or recorded N/A with a reason; every full-stack area is Done with evidence or N/A with a reason. Unanswered = incomplete. |
| R-2 | One sub-issue per full-stack area (see the ledger above). An N/A area's sub-issue closes with the N/A reason recorded. |
| R-3 | Platforms column: fill per layer row from the Domain table. Implemented rows name at least one platform; an empty cell on an implemented row is incomplete. |
| R-4 | Consistency: every platform named in the Domain declaration appears in at least one Platforms cell, and every platform in a Platforms cell is named in the Domain declaration or justified on the row. |
| R-5 | No forced mappings: a layer row maps only to factors, areas, and platforms that genuinely apply. |
| R-6 | Scope discipline (#4099): every excluded item gets its own sub-issue, created when identified — never a follow-up note, TODO, or 'future work' line. |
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
- [ ] `docs/agentic-org/platforms.md` — applies (evidence: ) / N/A (reason: )
- [ ] `docs/architecture/enterprise/ADD.md` — applies (evidence: ) / N/A (reason: )
- [ ] `docs/architecture/standards/standards.md` — applies (evidence: ) / N/A (reason: )
- [ ] `docs/agents/gitops.md` — applies (evidence: ) / N/A (reason: )
- [ ] `docs/technology/tech-standards.md` — applies (evidence: ) / N/A (reason: )
- [ ] `docs/compliance/anti-drift.md` — applies (evidence: ) / N/A (reason: )
- [ ] `docs/architecture/UX/ux-architecture.md` — applies (evidence: ) / N/A (reason: )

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
- Pre-merge: rebase onto fresh main, run scripts/verify-before-merge.sh, green gate expires when main advances; post-merge Deploy verification is mandatory
- Branch-as-lock when collaborating: check live fix/<issue>-* branches and open PRs before claiming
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

Every issue title MUST use the SupraHub grammar `[SupraHub: <SupraStack capability>][Product: <product>][Feature: <feature>] <Build|Optimize|Retire> …`. Capability, product, feature, and verb MUST all appear in the title itself. The body MUST mirror the same four fields as literal lines. Capability names are validated against `docs/supra/supralab.md`; product and feature names are validated against SupraReg. The work type is selected in the body's Type section, and the matching label is applied at creation. Convention is enforced by review and by the template-conformance pin; Policy Gate code does not parse issue titles except for the PR docs-scope guard (§10 check (e)).

| Type selection | Labels | Meaning |
|---|---|---|
| Enterprise Architecture | `ent-arch`, `architecture` | Cross-cutting architecture decision, standard, pattern, or governance item (usually epic or ADR-linked) |
| Bug | `bug` | Defect in shipped behavior |
| Enhancement | `enhancement` | New or improved capability |
| Fix | `fix` | Planned correction (non-urgent) |
| Hotfix | `hotfix` | Urgent production fix (emergency rules §18.2 still apply) |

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
small-slice rule below exists to cut *merge cycles*, never to inflate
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

***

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
- The **full** Policy Gate on the exact PR body/title/labels (`scripts/verify-tier1.sh --pr-body-file <file> --pr-title "<title>" --pr-labels "<labels>"`, or `PR_BODY`/`PR_TITLE`/`PR_LABELS` env): `scripts/ci/policy_gate.py` **without** `--diff-only`. `--diff-only` excludes the body/title/label letters and shipped CI-red PRs (#7654) — it is never Tier 1. Draft the PR body before Tier 1; the script fails closed without exact body/title/labels.
- The production build.
- The repository gates the change touches (see §7, the pin rule): `node scripts/token-coverage.mjs` reports TOTAL raw = 0 for client changes, the dangling-var() ratchet suite passes, `npm run tokens:gen -- --check` reports the token mirror in sync, and every pin the change alters is updated in the same change.

The full test suite (`npm run test:ci`) is Tier 2: it runs in CI on the PR head and the merge-group commit, not as a pre-push gate. A Tier 1 failure is classified under §10 before pushing. Never push a red Tier 1 battery "to let CI sort it out" — CI is the confirmation of a green Tier 1 run, not a substitute for one.

Check for:

- Debug statements.
- Temporary files.
- Sensitive data.
- Accidental dependency changes.
- Unrelated formatting churn.
- Disabled tests.
- Unexpected workflow modifications.

***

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

***


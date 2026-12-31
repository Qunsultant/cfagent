---
name: Enterprise Architecture (gitops §5)
about: Cross-cutting architecture decision, standard, pattern, or governance item — SupraHub title grammar, labels "ent-arch" + "architecture"
title: "[SupraHub: ][Product: SupraHub
<!-- Product is SupraHub. cfagent is the repository name only — never Product: cfagent. -->][Feature: ] Optimize "
labels: [architecture]
assignees: []
---

## Agent
#<agent-hashtag>

## SupraHub title fields
Issue title grammar: `[SupraHub: <SupraStack capability>][Product: <product>][Feature: <feature>] <Build|Optimize|Retire> …`
SupraHub capability:
Product: SupraHub
Feature:
Verb:

## Type
- [x] Enterprise Architecture + `ent-arch` (+ `architecture`)
- NOTE: add the `ent-arch` label at creation once it exists (owner web-UI step, issue #1873); `architecture` is applied by this template.

## Size
<!-- Estimate the work, not the importance. Pick one. -->
- [ ] Small — one focused change, one PR, no migration, no cross-surface coordination
- [ ] Medium — several files or one migration, one PR, coordination with one other surface or lane
- [ ] Large — multi-PR or multi-slice work, migrations, or cross-lane coordination; split into smaller issues when possible

## Priority
<!-- How urgent this is, not how big it is. Pick one. -->
- [ ] Low — nice to have; no deadline, deferrable without user impact
- [ ] Medium — needed for a planned milestone; short deferral acceptable
- [ ] High — blocks users, a release, or another lane's work; needs prompt attention

## Problem
What architectural problem or decision is this about, and why now?

## Outcome
What observable architectural result is required (decision, standard, pattern, governance rule)?

## Architecture (G4 refines this section; starter form)
Context:
Views touched (logical / process / deployment / data — as applicable, others not-applicable):
Quality attributes + scenarios:
Constraints:
Alternatives considered + trade-off matrix (options × latency, throughput, cost, complexity, operability, reversibility):
Decision + ADR link (`docs/architecture/adr/`):
Gap checklist (each: applicable + analysis, or not-applicable + reason): batch vs realtime; sync vs async; parallel vs linear; distributed vs monolithic; WebSocket vs HTTP/polling; stateful vs stateless; push vs pull; strong vs eventual consistency.
Enterprise layers touched (business / data / application / technology — or not-applicable):
Patterns used (GoF / GRASP / architecture / analysis) and anti-patterns avoided:

## User journey
Use-case:
User-journey:
Journey:
User:
How value surfaces in UX:

Journey impact — REQUIRED before/after statement (an issue without it is incomplete):
- Journey today (how it works now, before this change):
- Journey after this change (how it works once this lands):
- What the user sees/does differently (be specific; where the change touches navigation, name the nav/preset states — which items appear/disappear, which preset is active, what an empty selection shows):

### SupraStack capabilities for this use-case and user-journey
List every SupraStack capability built/optimized/retired for this use-case and user-journey. Each capability carries its own verb.

| Capability | Verb | Role in this use-case / user-journey |
|---|---|---|
|  | Build / Optimize / Retire |  |

## Existing / similar issues (required — search BEFORE creating)
- [ ] I searched existing issues (open and closed) for the same or similar work before creating this issue.
- Same or similar issues found (reference each by number; state whether it already covers this work, only overlaps it, or is distinct):
  - #NNNN — <title> — <covers / overlaps / distinct because …>
  - (If none found, write "None found" and give the search terms used below.)
- Search terms used:
- If an existing issue already covers this work, do NOT create a duplicate — comment on that issue instead. A new issue is justified only when no existing issue covers it, or when the difference is stated above. (Record confirmed relationships under Related issues below.)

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
| Gateways |  |  |

## Systemic check (REQUIRED)
Existing machinery reused/enhanced:
Census/pin (the census or pin that keeps this change converged, or the new pin added in this PR):

## Loose-ends register (REQUIRED)
List every out-of-scope or not-considered item reported to CEO/owner, or write None. Out-of-scope items are filed only when the owner asks (owner 2026-12-26); §15 cannot be posted as PASS while any out-of-scope item is unreported.

## Acceptance criteria
- [ ] Decision recorded (ADR or governance doc) with trade-offs and gaps addressed
- [ ] Consequences + rollout/rollback stated

## Test plan
How the decision will be validated (review, prototype, metrics — or review-only with reason):

## Dependencies
Cross-lane need: if this requires another lane's capability, link that lane's separately created and assigned issue here — do not fold their work into this issue.

## Parallelism (gitops §5, issue #4070)
Parallel or Serial:
Depends on (issue numbers, or none):
Conflicts with (shared files/surfaces, or none):

## Change management (expected)
Expected impact:
Migration and data impact:
Rollout plan:
Rollback plan:
Communication:

## Conformance (no drift — docs/compliance)
Architecture boundaries followed:
Reused surfaces:
Rework justification (or none):

### Per-doc conformance checklist (REQUIRED — answer every line; an unanswered line makes the issue incomplete)
For each doc, write `applies (evidence: …)` or `N/A (reason: …)`:
- [ ] `docs/supra/hubs/README.md` — applies (evidence: ) / N/A (reason: )
- [ ] `docs/architecture/enterprise/ADD.md` — applies (evidence: ) / N/A (reason: )
- [ ] `docs/architecture/standards/standards.md` — applies (evidence: ) / N/A (reason: )
- [ ] `docs/agents/gitops.md` — applies (evidence: ) / N/A (reason: )
- [ ] `docs/agents/tech-standards.md` — applies (evidence: ) / N/A (reason: )
- [ ] `docs/compliance/anti-drift.md` — applies (evidence: ) / N/A (reason: )
- [ ] `docs/architecture/domains/UX/ux-architecture.md` — applies (evidence: ) / N/A (reason: )

## Agentic design (docs/agents)
Allocation (or none — architecture decisions are human judgment; agents draft, owners decide):

## Completion report (gitops §15 — fill on close)
- Use-case and user-journey capability actuals (use-case, user-journey, and every SupraStack capability built/optimized/retired with its verb):
- Surface checklist actuals (UX, API, MCP, chat, schedule, residencies, gateway — touched with evidence or not-applicable with reason):
- Systemic check actuals (existing machinery reused/enhanced and census/pin evidence):
- Loose-ends register actuals (every out-of-scope item reported to CEO/owner, filed only if owner asks, or none):
- Live verification (non-cloud browser production-surface evidence with expected-versus-actual counts where counts apply, or the named reason no live surface exists):
- Process docs updated (file + commit, or none with reason):
- Follow-ups ledger (G2 rule — every follow-up IS a sub-issue under this issue; list its sub-issue number here, or an explicit owner deferral with date and reason):
- Remaining work (gitops §15 — handoff-ready completion): next sub-issues with numbers and state (open / in progress / blocked + reason); branch/PR state (merged / closed / open, with numbers); where the evidence lives (logs, comments, files). A completed issue with no remaining-work statement is incomplete.
- Next-step gate (PASS / BLOCKED + reason):

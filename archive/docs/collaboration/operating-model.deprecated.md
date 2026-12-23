# Deprecated — superseded by `docs/operations/operating-model.md`

> **Deprecated 2026-12-23** (#8297, parent SupraOne #8287): consolidated into `docs/operations/operating-model.md` and archived path-mirrored here. Do not edit this copy; the successor named above is the live document. Content below is the archived original.

---

---
type: process
hub: platform
owner: ceo-aimp
status: active
version: 1.0.0
standards: []
links:
  master-entry: ../index.md
  collaboration: index.md
  communication: ../communication/index.md
  documentation: ../documentation/index.md
issue: "#8051"
---

# Collaboration Operating Model

The one home for how the executive fleet collaborates: structured
identity, explicit handoffs, event-driven activation, canonical state,
the improvement-candidate protocol, and autonomy envelopes.
Consolidated 2026-12-22 (documentation reorganization slice 3, #8051)
from the archived predecessor
`archive/docs/agentic-org/collaboration.deprecated.md`. Section numbers
below are the predecessor's, preserved so existing section references
(for example the handoff template in §8) keep resolving.

Hashtags are useful for readability, but they are not enough for
reliable fleet collaboration. Structured identity, task ownership,
explicit handoffs, durable execution state, independent review, and
event-driven activation are required. Role-prefixed branches are a good
convention, but branch names do not establish identity, permissions, or
ownership.

What this document does not own, and points to instead: mission and
role assignments in [../agentic-org/mission.md](../agentic-org/mission.md)
and [../agentic-org/agentic-roles.md](../agentic-org/agentic-roles.md);
delivery mechanics — issues, branches, commits, pull requests, review,
CI, merge — in [../agents/gitops.md](../agents/gitops.md), which wins
on any delivery conflict; claiming, parallel streams, and the exception
record in
[../agents/collaboration-and-exceptions.md](../agents/collaboration-and-exceptions.md);
channel cadence in [../communication/index.md](../communication/index.md);
runtime identity and authorization in
[../supra/suprawho.md](../supra/suprawho.md) and
[../supra/suprasec.md](../supra/suprasec.md); the improvement capability
in [../supra/suprarsi.md](../supra/suprarsi.md); documentation impact
in [../documentation/impact-and-synchronization.md](../documentation/impact-and-synchronization.md).

## 1. Mission and operating principles

Use the repository as the fleet's shared engineering workspace and
decision record. Use a separate orchestration runtime to receive
events, activate agents, claim work, enforce budgets, and maintain
durable execution state.

### Core rules

1. Every implementation change has an issue and PR.
2. Every task has one execution owner.
3. Every material decision has an authorized decision-maker.
4. Every handoff names a recipient and expected response.
5. Every candidate is bound to an exact version.
6. Required review remains independent of authorship.
7. Progress is based on evidence, not comment volume.
8. Adaptation stays inside approved authority and resource limits.
9. Improvements cannot weaken their own passing criteria.
10. ASI remains a research aspiration, not a permission to bypass controls.

For each implementation issue: one implementation owner, one
accountable executive, named contributing reviewers, a named
independent evaluator, and a named approval authority. Executive agents
should not all modify the same files independently.

## 2. Agent identity: move beyond hashtags

### Recommended identity model

Use three identifiers:

| Identifier | Purpose | Example |
|---|---|---|
| Executive role | Organizational responsibility | `cto` |
| Agent instance | Specific worker/process | `cto-impl-03` |
| Run ID | Particular execution attempt | `run-20261021-0042` |

Example comment header:

```text
Role: CTO
Agent: cto-impl-03
Run: run-20261021-0042
Task: #812
Action: implementation-handoff
Commit: abc123...
```

Keep hashtags optional:

```text
#agent-cto #handoff
```

### Authentication is separate

Prefer narrowly scoped app identities with repository-scoped
permissions and installation credentials; installation credentials
cannot grant permissions beyond those granted to the app.

Options:

- Small fleet: one narrowly scoped collaboration app plus authenticated internal agent identities.
- Stronger separation: separate apps or credentials for implementation, evaluation, and release functions.
- Human approvals: identifiable human accounts with the appropriate authority.

If several agents share one platform identity, record that limitation.
Different hashtags or role headers do not make their reviews
independently attributable.

Never place access tokens in comments, issue bodies, or task metadata.

Identity in the running platform is owned by
[../supra/suprawho.md](../supra/suprawho.md) (who executes what) and
the authorization decision by [../supra/suprasec.md](../supra/suprasec.md);
this section governs how fleet work is attributed and handed over, not
runtime identity.

## 8. Structured communication and handoffs

Do not rely on vague mentions such as:

> @agent please review.

Use explicit message types:

```text
PROPOSAL
DECISION_REQUEST
TASK_ASSIGNMENT
BLOCKER
HANDOFF
REVIEW_REQUEST
EVALUATION_RESULT
RELEASE_REQUEST
OUTCOME_REPORT
```

### Handoff template

```markdown
## HANDOFF

From role:
To role:
Task:
Candidate:
Commit/artifact version:

### Completed
...

### Evidence
...

### Requested action
...

### Acceptance condition
...

### Constraints
...

### Respond by
...

### Escalation
...
```

The recipient must acknowledge one of:

```text
Accepted
Needs clarification
Rejected — reason
Blocked — dependency
```

Acknowledgment is not completion.

### Comment discipline

- Post on meaningful state changes.
- Link to evidence rather than copying large logs.
- Update a pinned/index comment when appropriate.
- Avoid repetitive “still working” messages.
- Keep security-sensitive details in the approved private channel.
- Preserve decision history rather than silently rewriting past conclusions.


## 9. Event-driven activation

Repository comments do not wake an idle agent unless a runtime is listening.

### Recommended architecture

```text
Repository event
      ↓
Signature validation
      ↓
Event deduplication and durable queue
      ↓
Authorization and routing policy
      ↓
Task claim
      ↓
Agent activation
      ↓
Results projected back to GitHub
```

GitHub Apps can subscribe to events permitted by their configured access, and webhooks can activate an external integration. [docs.github](https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/using-webhooks-with-github-apps)

### Useful event routes

| Event | Proposed reaction |
|---|---|
| Issue becomes ready | Coordinator evaluates eligibility |
| Dependency resolves | Reassess blocked task |
| PR opened or updated | Run checks and route reviews |
| Required check fails | Activate bounded triage |
| Review requests changes | Return work to implementation owner |
| PR merges | Verify post-merge state |
| Approved rollout completes | Begin observation window |
| Incident evidence arrives | Route to authorized incident process |

### Prevent automation loops

Require:

- Event IDs and deduplication.
- Causation/correlation IDs.
- Retry limits.
- Per-task activation limits.
- Handling of out-of-order events.
- No reactivation for an agent’s own no-op updates.
- Scheduled reconciliation for missed events.
- Dead-letter/intervention handling.

A comment or label from an untrusted actor must not directly authorize code execution.


## 10. Canonical state and repository projection

Use a durable task ledger as the authority for machine execution. Use the repository record as the human-readable work and engineering record.

The repository record is authoritative for facts such as PR commits, reviews, and merge results. The ledger must reconcile against those facts rather than inventing them.

### Suggested lifecycle

```text
Proposed
→ Specifying
→ Ready
→ Claimed
→ Implementing
→ Reviewing
→ Awaiting approval
→ Merge ready
→ Merged
→ Verifying
→ Observing
→ Done
```

Additional states:

```text
Blocked
Rejected
Inconclusive
Cancelled
Rolled back
Outcome unknown
```

Do not mark an issue “Done” merely because GitHub auto-closed it after merge. Post-merge and outcome verification may still be pending.


## 13. RSI collaboration protocol

Use one candidate record connecting the full cycle:

```text
Observation
→ hypothesis
→ specification
→ implementation issue
→ candidate PR
→ evaluation
→ approval
→ release
→ outcome
→ next hypothesis
```

### Candidate metadata

```yaml
candidate_id: IMP-0042
objective: approved-objective
sponsor_role: caio
implementation_owner: cto
human_owner: designated-owner

baseline:
  commit: exact-sha
  configuration: version-reference
  results: evidence-reference

hypothesis:
  proposed_change: bounded-change
  success_criteria: []
  protected_guardrails: []

evaluation:
  reviewer: independent-reviewer
  candidate_sha: exact-sha
  result: pending

promotion:
  authority: approval-reference
  rollout: procedure-reference
  rollback: procedure-reference

outcome:
  decision: pending
  evidence: []
  next_hypothesis: null
```

### Independence rule

The candidate author must not control all of:

```text
Implementation
Evaluation data
Passing criteria
Risk acceptance
Production approval
```

### Adaptive behavior allowed

Within policy, the fleet may:

- Reassign unstarted work.
- Select an approved alternative tool.
- Split an oversized task before implementation.
- Request clarification.
- Replan dependencies.
- Stop an unproductive experiment.
- Propose a simpler design.

It may not adapt by removing approvals, increasing budgets, expanding data access, or weakening controls.


## 14. Autonomy envelopes

Make authorization explicit.

| Envelope | Permitted activity |
|---|---|
| A — Observe | Read approved sources and report |
| B — Propose | Draft plans, specifications, and exact proposed writes |
| C — Sandbox | Run approved isolated experiments |
| D — Implement | Make approved code changes and prepare PRs |
| E — Integrate | Merge only under specified rules and authorization |
| F — Release | Deploy only within an explicitly granted release policy |

These are capability envelopes, not a ladder agents automatically climb.

Tool-level confirmation and organizational approval requirements still apply. This plan does not authorize external writes by itself.

Governance, credentials, workflow privileges, destructive migrations, and consequential business actions require their separately defined controls.


## 15. Operational controls

Track:

- Unclaimed ready tasks.
- Stale claims.
- Duplicate work.
- Review age.
- Blocked time.
- Failed checks.
- Merge conflicts.
- Recovery failures.
- Experiment cost.
- Rejected candidates.
- Post-release regressions.

Escalate when:

- Ownership is ambiguous.
- A lease expires during consequential work.
- Approval is missing.
- Candidate/evaluation versions differ.
- Required checks are unhealthy.
- Outcome is unknown.
- Authority or budget is exceeded.

Keep audit trails, but do not expose secrets or unnecessary customer data in the repository record.


## Master collaboration instruction

Collaborate through explicit identity, structured tasks, durable
ownership, version-bound evidence, and authorized handoffs. Hashtags are
display aids, not identity or authorization. Before acting: read
repository and role instructions; resolve the task and authority;
verify dependencies; claim work through the approved coordinator;
establish the baseline. Use one implementation owner per issue, and
contribute requirements and reviews without creating competing edits.
Delivery follows [../agents/gitops.md](../agents/gitops.md). Never
approve your own material promotion, alter your own passing criteria,
expand privileges, or bypass CI and security controls. Adapt within
approved capabilities, budgets, and policies; stop and escalate when
authority, ownership, evidence, or outcome is uncertain. Close each
improvement cycle with an evidence-backed decision and a justified next
hypothesis.

The target is not agents posting more comments. It is a fleet where the
right agent receives the right work, only one authorized worker owns
execution, reviewers assess the exact candidate, and each completed
cycle produces trustworthy evidence for the next.

---

#ceo-aimp — Issue #8051

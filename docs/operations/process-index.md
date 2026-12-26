# Operational process index

The single entry point for operational process guides. Future answers
link here instead of re-explaining a process in chat. Each row gives
the process, its category under the
[taxonomy](process-taxonomy.md), its owner, and its guide — or, where
no guide exists yet, the sub-issue that owns writing it. A process
with no guide is a named gap, never a process forced into a wrong
category.

Also linked from the Workflows Hub (`?tab=workflows`, Platform
Workflows panel). Owner of this index: COO-spr9. Last verified:
2026-11-07.

## How to read it

| Column | Meaning |
| --- | --- |
| Process | The process, as named in the #3463 seed inventory. |
| Category | Its taxonomy category. |
| Owner | Who is accountable for it. |
| Guide | Link to the guide, or the sub-issue that owns writing it. |
| Status | `Current` — the guide exists and its links were verified at the date shown. `Partial` — a governing document exists but the operational guide is still pending. `Not yet documented` — no guide exists; the gap is named, not hidden. |
| Last verified | The date the guide (or the gap) was last confirmed. A date, never "recently". |

Guide entries carry the full nine fields from the taxonomy
(purpose, why, trigger, inputs, steps, exit evidence, owner,
failure/rollback, last-verified). This index carries the purpose
summary, category, owner, and link; the full entry lives in the
guide.

## Deterministic — autonomous

| Process | Category | Owner | Guide | Status | Last verified |
| --- | --- | --- | --- | --- | --- |
| Slice delivery via the gitops gate | Autonomous | COO-spr9 | [gitops.md](gitops.md) §§5–11, 17 | Current | 2026-11-07 |
| Merge-queue landing (replayed tip / tag / post-merge CI) | Autonomous | COO-spr9 | [gitops.md](gitops.md) §11, §19.5 | Current | 2026-11-07 |
| Close-out tail (§15 + close + tick) | Autonomous | COO-spr9 | [gitops.md](gitops.md) §15 | Current | 2026-11-07 |
| Verification routines (live re-checks, latest-per-check-name) | Autonomous | COO-spr9 | Not yet documented — #3465 | Not yet documented | — |

## Deterministic — HITL

| Process | Category | Owner | Guide | Status | Last verified |
| --- | --- | --- | --- | --- | --- |
| Approval-card flow | HITL | COO-spr9 (operates the flow); user owns the tap | Not yet documented — #3465 | Not yet documented | — |
| Operator approvals and attestations | HITL | User (store operator) | Not yet documented — #3467 | Not yet documented | — |

## Deterministic — manual / owner-only

| Process | Category | Owner | Guide | Status | Last verified |
| --- | --- | --- | --- | --- | --- |
| Line-6 evidence flow (Billing UI) | Manual / owner-only | User (operator) | Not yet documented — #3467 | Not yet documented | — |
| 1257 retry + signed-in live-hit flow | Manual / owner-only | User (operator) + COO-spr9 | Not yet documented — #3467 | Not yet documented | — |
| Live smoke checks | Manual / owner-only | User | Not yet documented — #3467 | Not yet documented | — |
| Live testnet transfer (owner-HITL) | Manual / owner-only | User | Not yet documented — #3467 | Not yet documented | — |

## Non-deterministic — agentic

| Fleet communication, collaboration, coordination | Agentic | CBO-mlops (SupraOne #8287) | [supraone.md](../supra/supraone.md) | Current | 2026-12-23 |

| Process | Category | Owner | Guide | Status | Last verified |
| --- | --- | --- | --- | --- | --- |
| Coordinator dispatch + boundary reporting | Agentic | COO-spr9 | Not yet documented — #3466 | Not yet documented | — |
| Proactivity handling (select / skip / send rules) | Agentic | COO-spr9 | Not yet documented — #3466 | Not yet documented | — |
| Handover between agents (lanes) | Agentic | COO-spr9 | [handover-playbook.md](playbook/handover-playbook.md) | Current | 2026-11-11 |

## Non-deterministic — copilot

| Process | Category | Owner | Guide | Status | Last verified |
| --- | --- | --- | --- | --- | --- |
| Discussion / decision process (post-2.11 gate) | Copilot | COO-spr9 + user | Not yet documented — #3466 | Not yet documented | — |

## Non-deterministic — RSI

| Process | Category | Owner | Guide | Status | Last verified |
| --- | --- | --- | --- | --- | --- |
| RSI improvement loop | RSI | COO-spr9 | Governing doc: [hubs/README.md](../supra/hubs/README.md) §5, §7. Operational guide: not yet documented — #3466 | Partial | 2026-11-07 (governing doc only) |

## Non-deterministic — autopilot

No process in the seed inventory is classified autopilot. The
category is defined in the [taxonomy](process-taxonomy.md) so it
exists before it is needed; the first autopilot process will be
classified here when one is filed, not before.

## Reference — runtime inventory

Not a process, so not a row in the tables above — the single live
inventory of everything that runs, with trigger, cadence, enabled
state, and default source. Linked here because this index is the
single entry point for operational guides.

| Document | Owner | Status | Last verified |
| --- | --- | --- | --- |
| [Runtime inventory](runtime-inventory.md) | CFO-qunso | Current | 2026-11-11 |

## Gaps (named, not hidden)

Every process above with status `Not yet documented` is a gap, with
its owning sub-issue:

- #3465 (deterministic processes): verification routines; approval-card flow.
- #3466 (non-deterministic processes): coordinator dispatch +
  boundary reporting; proactivity handling; discussion / decision
  process; RSI improvement loop (operational guide — the governing
  doc exists).
- #3467 (owner-side / HITL processes): line-6 evidence flow; 1257
  retry + signed-in live-hit flow; operator approvals and
  attestations; live smoke checks; live testnet transfer.

Two things the guides must verify when they are written, because the
live record already contradicts the program record:

- **Approval-card lifetime.** The program record states a 1-hour
  expiry. A live card on 2026-11-06 (branch creation for the #3309
  fix) expired after 30 minutes, untapped. The #3465 guide must
  verify the live lifetime before it states one.
- **Autopilot has no process yet.** Do not invent one to fill the
  category.

## Keep-refresh

This index records `last-verified` per entry. The rule that keeps
these guides fresh — and the wiring of the guides into the Hub
surface — is owned by #3468, not restated here. Every process change
must update its guide at the same time as the process changes; the
issue-template enforcement for that rule is #3469.

## Guides home

- Workflows Hub (`?tab=workflows`, Platform Workflows panel) — links
  to this index and to the [taxonomy](process-taxonomy.md).
- Repo docs home: [gitops.md](gitops.md),
  [coo.md](../agentic-org/coo.md), `docs/operations/`.

## Agent process documents (merged from docs/operations/process-index.md, #8758 slice 5)

Single process-index home: this file. `docs/agents/` holds agent-specific documents only; gitops and engineering-process live in `docs/operations/`.

- [`fleet-memory-consolidation.md`](../agents/fleet-memory-consolidation.md) — temporary working document: fleet goal, platform model, and work discipline seeded from lane memory; every lane updates it from its `MEMORY.md`, then it is combined into the owning process documents above and removed.
- [`fleet-memory/cio-aimp.md`](../agents/fleet-memory/cio-aimp.md) — temporary per-lane input to the fleet memory consolidation: CIO lane role, decisions, lessons and mistakes seeded from its `MEMORY.md`; folded into the owning process documents and removed with the consolidation document.
- [`fleet-memory/clo-arsi.md`](../agents/fleet-memory/clo-arsi.md) — temporary per-lane input to the fleet memory consolidation: CLO-arsi lane role, daily process, platform rulings and lessons seeded from its `MEMORY.md`; folded into the owning process documents and removed with the consolidation document.
- [`fleet-memory/cto-mbshr.md`](../agents/fleet-memory/cto-mbshr.md) — temporary per-lane input to the fleet memory consolidation: CTO-mbshr lane role, programmes, boundaries and lessons seeded from its `MEMORY.md`; folded into the owning process documents and removed with the consolidation document.
- [`gitops.md`](../operations/gitops.md) — GitHub activity only: issues, branches, PRs, CI, merge queue, releases, lane labels, Policy Gate enforcement. Non-GitHub sections are pointers to their process documents below.
- [`agent-execution-checklist.md`](../agents/agent-execution-checklist.md) — agent execution checklist.
- [`anti-work-loss.md`](../agents/anti-work-loss.md) — anti work loss.
- [`authorization-and-external-actions.md`](../agents/authorization-and-external-actions.md) — authorization and external actions.
- [`docs/supra/supraone.md`](../supra/supraone.md) — collaboration and exceptions (claiming, parallel streams, exception record); collaboration substance lives in [`../collaboration/`](../supra/supraone.md), communication cadence in [`../communication/`](../supra/supraone.md), documentation impact in [`../documentation/impact-and-synchronization.md`](../documentation/impact-and-synchronization.md).
- [`deprecation-process.md`](../agents/deprecation-process.md) — deprecation process.
- [`documentation-promotion.md`](../agents/documentation-promotion.md) — documentation promotion.
- [`engineering-process.md`](../agents/engineering-process.md) — engineering process: TDD, reuse, derived invariants and generated census over hand-maintained lists (legacy pins being retired, issue 8168), framework vs product vs capability.
- [`fleet-memory-consolidation-review-plan.md`](../agents/fleet-memory-consolidation-review-plan.md) — temporary review/combine plan for the fleet memory consolidation working document; removed with it in the combine PR.
- [`governance-checklist.md`](../agents/governance-checklist.md) — governance checklist.
- [`../architecture/cicd/github-platform-policies.md`](../architecture/cicd/github-platform-policies.md) — GitHub platform policies register: every GitHub-side policy the repo depends on, verified daily (governance row 13).
- [`process-decisions.md`](../agents/process-decisions.md) — process decisions.
- [`regression-discipline.md`](../agents/regression-discipline.md) — regression discipline.
- [`repository-reconnaissance.md`](../agents/repository-reconnaissance.md) — repository reconnaissance.
- [`skills.md`](../agents/skills.md) — skills.

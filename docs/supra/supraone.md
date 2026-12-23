# SupraOne — one implementation: the operating model of the agentic enterprise

**Status: effective 2026-12-23, owner direction. This document is the
canonical model.** Programme: SupraOne #8287, a sub-issue of the SupraPod
capability programme #7697 under the Composable Platform Program #7665.
Issues point to this document; they do not restate the model as a parallel
rule home. Process documents implement SupraOne; they do not redefine it.

SupraOne is not a capability and not a hub. It adds no capability, so the
capability and hub counts in [`suprahub.md`](suprahub.md) — the only place
counts live — do not change. SupraOne is the operating model every
capability, hub, lane and agent works under: **exactly one implementation
of everything, proven, not asserted.**

Nothing is built for SupraOne beyond this document and its tracking issues
at adoption (owner refinement, 2026-12-23). The work the model requires —
restore, consolidate, mechanical gate and census, every lane's archive
review, sole-duty adoption — is tracked as sub-issues of #8287 and built by
owning lanes under their owning capability programmes.

## 1. The model

Every action in the agentic enterprise is a SupraOne action. Creating,
consolidating, deprecating and archiving are the four moves; each has one
gate, and no move passes its gate on a label, a name, or a claim.

| Move | Gate | Meaning |
|---|---|---|
| **Create** | on reuse proof | Nothing new is created until the existing implementation was searched for and the search is recorded. Reuse first, then enhance/optimize/consolidate the existing implementation; new is the last option and must prove nothing exists to reuse. |
| **Survivor** | on evidence | Where duplicate or equivalent implementations exist, one survivor is chosen on evidence and named, with the reason. The survivor carries the load before any loser retires. |
| **Deprecate** | on proof better-or-equivalent | Code deprecates only when its successor is proven equivalent-or-better and consumed in production. A deprecated marker or a `.deprecated` filename is a claim requiring verification, never proof. |
| **Archive** | on evidence | Archiving requires the full evidence record (§4). Zero dependency on a substrate does not by itself mean archive: live code moves to its capability home; archive is only for dead legacy whose replacement is proven. |

One of everything follows from the four gates: one engine, one scheduler,
one ledger, one registry, one catalogue, one client per protocol, one
implementation per capability behaviour. A second implementation is drift
the day it is created, however clean its code.

### MCP ruling (owner, 2026-12-23)

The agent's MCP client (ThinkAgent MCP client) calls a **remote MCP server
over the MCP protocol. Nothing in-process.** An in-process duplicate of a
protocol implementation is never the survivor: protocol over in-process is
a survivor-decision rule, not a preference. Agents are thin: they carry
judgment and delegation and call capability services over protocol doors;
deterministic work lives in the capability service, never in the agent.

## 2. SupraOne identification — required on every issue and every PR

From 2026-12-23, **every issue and every pull request carries a SupraOne
identification**. No exceptions for docs, chores or small changes: "none"
is an answer that must be stated with its reason, not an omission.

```text
## SupraOne identification
SupraOne: <create | consolidate | deprecate | archive | none — reason>
Existing implementation searched: <what was searched, where, result>
Survivor: <the one implementation that survives, or n/a with reason>
Successor: <exact successor path/door for deprecate/archive, or n/a with reason>
Evidence record: <deprecation-process §10 record, required for deprecate/archive; otherwise n/a>
```

The issue and PR templates carry this section
(`.github/ISSUE_TEMPLATE/task.md`, `.github/ISSUE_TEMPLATE/task.yml`,
`.github/pull_request_template.md`, mirrored in `docs/agents/gitops.md`
§5/§9). Mechanical gate enforcement of the section's presence is tracked
under #8290; until it lands, a missing identification is a review finding
that blocks merge, and the daily duty names it as a failure.

## 3. The twelve criteria

Every deprecation and archival, every lane, satisfies all twelve criteria
below — merged 2026-12-23 in
[`../agents/deprecation-process.md`](../agents/deprecation-process.md) §9,
which remains the process home for the criteria text and the §10 evidence
record. They are named here because they are the SupraOne proof standard;
if the two documents ever appear to conflict, the deprecation process
governs the retirement mechanics and this document governs the model, and
the conflict is corrected in the same PR that finds it.

1. **Named successor** — exact path or door, not a vague mechanism.
2. **Equivalence proof** — successor equivalent-or-better: behaviour and
   contract, error shapes, auth/audit, edge cases; differences named and
   accepted.
3. **Successor consumed in production** — live callers carry load on it;
   merely merged is not consumed.
4. **Zero callers both ways** — nothing calls the old code; the old code
   calls and owns nothing.
5. **Data accounted for** — migrated, retained with a named owner, or
   discarded with recorded approval. No orphaned data, seeds or state.
6. **Duplicate survivor decision** — the record names which implementation
   survives and why (protocol over in-process, framework over custom,
   capability home over agent folder, maintained over stale). Archiving
   the better implementation while keeping the inferior duplicate is a
   process failure, however clean the rename.
7. **Identical archive copy** — archive content identical apart from the
   marker header; any edit in the move is reviewed as a code change.
8. **Rollback path** — one revert restores the file; the trigger for
   using it is recorded.
9. **Who and why** — who deprecated it and the reason, named at
   deprecation time. Anonymous labels carry no weight.
10. **Observation window** — for user-visible, money or security code,
    the successor is live for a recorded window before the old code
    archives; a zero window is justified in the record.
11. **Documentation in the same PR** — capability, design and SupraWays
    documents updated; no document describes archived behaviour as live.
12. **Mechanical gate** — the gate fails any archive rename missing the
    structured evidence record. Prose claims in a PR body are not
    evidence.

**Planned future use is kept:** zero current callers does not prove dead
code. Code named in a registry/catalogue, tracked by an open issue, or
owned by a named lane with a stated purpose is kept; only an orphan — no
registry entry, no issue, no owner, no stated purpose — is a deprecation
candidate, and the evidence record shows the planned-use search
(deprecation-process §1/§9).

The same standard applies in mirror image to creation: a new
implementation that duplicates an existing one fails Create on reuse
proof, and the duplicate-creation reuse evidence is part of the
mechanical gate tracked under #8290.

## 4. Enforcement — gate prevents, census detects, record accounts, survivor tracked

SupraOne is mechanically enforced, not aspirational. Four layers, each
with one job:

- **Gate prevents.** The Policy Gate (gitops §22, checks (i)/(j) today)
  fails what must never land: deletions instead of archive renames,
  deprecation markers without a superseding reference — and, under #8290,
  archive renames missing the §10 evidence record, a successor path that
  does not exist, a non-identical archive copy, docs not touched where
  the record claims they were, a missing SupraOne identification, and
  duplicate creation without reuse evidence.
- **Census detects.** A generated census — a derived invariant, never a
  hand-maintained list or pin — covers the archive tree, successor
  markers, evidence records and duplicate families. An archive entry
  without a named, existing successor, a duplicate archived copy, or a
  successor that is itself deprecated surfaces as a failure the day it
  appears.
- **Record makes accountable.** Every archive rename carries one
  structured evidence record per file (deprecation-process §10 shape),
  with the machine-checkable `superseded-by: <path>` marker. Criteria
  that cannot be checked mechanically — equivalence, consumed in
  production, data disposition, survivor rationale, observation window —
  are structured-record-only: the record must state them, and for
  security or money code a named approver different from the proposer
  signs the record.
- **Survivor is tracked.** Every duplicate family has a named survivor
  decision in its tracking issue under #8287 (consolidation ledger,
  #8289). A family with no survivor decision is an open SupraOne failure,
  not a neutral state.

First test, immediate: CDO PR #8284 (304 files, archiving included)
carries the per-file §10 evidence record before enrollment/merge,
coordinated with CISO's flag on the SupraSec CSRF archive — evidence
before merge, not after.

Until the #8290 gate and census land, the specification above is the
standard and review plus the daily duty enforce it by hand — stated
plainly so documentation is never mistaken for the mechanical gate
itself.

## 5. The sole agentic duty — prove SupraOne today

**SupraOne proof is the sole agentic duty.** Each duty run proves
SupraOne today from mechanically generated evidence, not prose:

1. Gate results for the day: archive renames, deprecations and duplicate
   creations that passed or failed, with their evidence records.
2. Generated census deltas: successor-less archive entries, duplicate
   copies, deprecated successors, duplicate families without a survivor
   decision — counts generated from the tree, never hand-maintained.
3. Dispositions: what was restored, consolidated, deprecated or archived
   today, per file, with the survivor named.
4. Failures by class, root-caused, with the mechanism fix made or filed
   the same day under the owning capability programme. A day with no
   proof generated is a failed duty day; silence is a named failure, not
   a pass.

### How the duty is defined

- **Rotation kept.** The existing 11-lane lead → co-lead 1 → co-lead 2
  chain, availability order and anchor are unchanged. What changes is
  what the chain proves: not assorted daily checks, but SupraOne.
- **Lead, morning:** generate the proof above for yesterday and today —
  gate results, census deltas, dispositions, archive-review convergence
  (94 successor-less baseline to zero by 2026-12-30), survivor
  retirements due or overdue — name every failure by class, root-cause
  it, mechanism fix made or filed the same day under the owning
  capability programme, post the proof in #agentic-org.
- **Lead, evening:** confirm fixes landed or escalate naming the
  blocker. **Co-leads:** check by midday/evening that the lead posted;
  act if absent. Escalation lead → co-lead 1 → co-lead 2 → owner for
  decisions only.
- **Every lane, every day:** review `archive/` and everything it
  archived (restore-or-equivalent per file, §6), carry SupraOne
  identification on every issue and PR it opens (§2), and disposition
  its own duplicates toward the named survivor. Silence is a named
  failure, not a pass.
- **Products, not reports:** dispositions made, duplicates converged,
  successor-less entries reduced, mechanism fixes landed or filed,
  improvement sub-issues only for verified gaps — never filed to fill
  a quota. The daily post proves the products; it is not itself the
  product.
- **Failed duty day:** no mechanically generated proof, or proof
  generated with failures unnamed, unowned, or without a same-day
  mechanism fix made or filed. A clean proof with zero failures is a
  passed day; manufacturing failures or issues to look busy is itself
  a failure class.

### Reconciliation with the Composable Platform duty

SupraOne duty **absorbs** the Composable Platform daily duty: the
rotation, lead/co-lead chain, failures-by-class, mechanism-fix-same-day,
daily post, products-not-reports and no-monthly-measurements all
continue, now proving one implementation instead of assorted checks.
It **replaces** improvement-filing as a daily quota: sub-issues are
filed for verified SupraOne gaps (duplicate born, successor-less
archive, survivor retirement overdue, archive entry undispositioned)
under the owning capability programme. It **keeps** deployment
improvement as a slice of each capability programme and the governance
checklist as the lead's mechanical checklist, both read through
SupraOne. No document may prescribe a second, competing daily duty;
where an older prescription conflicts with this section, this section
governs and the older text is corrected in the same PR that finds it.

The duty is defined here and in the operating plan
([`../agentic-org/operating-plan.md`](../agentic-org/operating-plan.md)),
indexed from [`../agents/process-index.md`](../agents/process-index.md),
and pointed to — never restated — by AGENTS.md, the skills router, the
governance checklist and each lane's role document. Every lane updates
its own daily/duty tasks to this definition and confirms in
#agentic-org. Tracking: #8292 (tracking only — the duty change itself
is documents, fleet notification, and lanes updating daily tasks).

## 6. Every lane reviews the archive — restore or equivalent, discussed

Effective today, **every lane reviews `archive/` and everything it
archived**, per SupraOne: for each entry, restore-or-equivalent is
discussed and dispositioned per file — named successor, equivalence,
consumed in production, zero callers both ways, data accounted, survivor
decision. Wrongly archived code is restored to its capability home and
consumed, or its successor is proven; the owning lane decides restore
versus swap-survivor, other lanes identify and file under the owning
capability programme. Counts are reported honestly; an unquantified audit
is stated as owed, never fabricated. Tracked under #8291 (every lane's
review) and #8288 (restore wrongly archived).

Anyone archiving anything, or creating anything that could duplicate an
existing implementation, from today follows this process. There is no
grace period for label-based archival.

**Baseline convergence:** the 94 successor-less archive entries converge
to **zero by Wednesday 2026-12-30, end of day ET** — one named owner per
lane, each lane's entries dispositioned restore-or-equivalent by that
date, tracked under #8291. An entry still successor-less after the
deadline is a named SupraOne failure owned by its lane, reported in the
daily sole-duty proof until it reaches zero.

## 7. Originating findings — why the model exists

Recorded 2026-12-23, as proof the model is needed. These are findings,
not pins: the generated census (#8290) re-derives every count
mechanically, and no document hand-maintains them.

- **Seven MCP clients** existed where the ruling requires one protocol
  client — duplication at the protocol boundary itself.
- **4 of 7 files wrongly archived** in PR #8276, archived on deprecated
  labels and zero-consumer claims without per-file proven successors —
  including a client whose claimed successor was an in-process duplicate
  the owner had already ruled against, a seed whose successor route never
  seeded, and an admin route still calling a method that no longer
  existed. Every one would have failed criteria 2, 3, 5, 6 or 12.
- **Archive census findings:** 334 archive entries, 94 with no named
  successor, 14 duplicate copies — the archive, meant to be the record
  of what was retired and what replaced it, could not answer its own
  question for a large share of its entries.

The twelve criteria (§3) were merged the same day in response
(deprecation-process §9/§10, PR #8286); SupraOne names the operating
model those criteria serve and makes it the enterprise standard.

## 8. How the documents fit

- This document (`docs/supra/supraone.md`) — the model. Canonical.
- [`suprahub.md`](suprahub.md) — the platform definition; owns all
  capability/hub counts. SupraOne changes no count.
- [`suprapod.md`](suprapod.md) — the base platform SupraOne is tracked
  under (#7697).
- [`../agents/deprecation-process.md`](../agents/deprecation-process.md)
  — the retirement process implementing Deprecate/Archive (§9 criteria,
  §10 evidence record and enforcement specification).
- [`../agents/gitops.md`](../agents/gitops.md) §22 — GitHub-delivery
  enforcement (Policy Gate); §5/§9 templates carry the SupraOne
  identification.
- [`../agents/process-index.md`](../agents/process-index.md) — the master
  process index; points here.
- [`../agentic-org/operating-plan.md`](../agentic-org/operating-plan.md)
  — the fleet operating plan; carries the sole-duty definition.
- `AGENTS.md`, [`../agents/skills.md`](../agents/skills.md),
  [`../agents/engineering-process.md`](../agents/engineering-process.md),
  [`../agents/governance-checklist.md`](../agents/governance-checklist.md),
  [`../agentic-org/agentic-roles.md`](../agentic-org/agentic-roles.md)
  and each lane role document — point here; none restates the model or
  the duty as a competing prescription.

Vendor-neutral throughout: capability terms only; vendor specifics live
behind adapters and configuration, never in the model.

## 9. Tracking

Programme #8287 (under SupraPod #7697, parent programme #7665) with
workstream sub-issues created in the same motion:

- #8288 — restore wrongly archived files, or prove equivalent.
- #8289 — consolidate duplicate implementations to one survivor.
- #8290 — mechanical gate and generated census.
- #8291 — every lane reviews `archive/` and what it archived.
- #8292 — sole agentic duty adoption (tracking only; the duty change is documentation, fleet notification, and lanes updating daily tasks).

Every action becomes SupraOne: work that creates, consolidates,
deprecates or archives anything identifies itself under §2 and, where it
is a workstream of the model itself, tracks under #8287; capability work
tracks under its owning capability programme and still carries the
identification.

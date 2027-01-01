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

Daily sequence pointer (owner, 2026-12-28): the
[SupraHub Composable Platform Daily Optimization Plan](../plans/composable-platform-program.md)
is the single P0–P8 sequence executing this model under
CEO-aimp/OrgHub daily coordination; the product/feature/capability
hierarchy it executes against is defined in
[`suprahub.md`](suprahub.md). This document remains the model home;
the plan does not restate it.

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

## 1A. Ownership and contribution — nobody waits on an owner

Owner direction 2027-01-01: there are owners, but nobody waits on
the owners to complete the work. Everybody contributes towards the
work. Nothing belongs to anybody individually — not to a lane, a
role, or a person. Everything belongs to Supralab, and everybody
contributes to define it, implement it, verify it, and make it the
best platform in the world. This section is the one home for that
rule; role, review, and process documents point here and do not
restate it. "This belongs to CTO", "this belongs to CDO", "this
belongs to CEO" — that discussion does not happen again. The rules
below replace it.

1. **Ownership is accountability and coordination, never territory
   and never a waiting queue.** The owner of a domain, capability,
   or programme is accountable for the outcome, provides direction
   and acceptance, and coordinates the work. Ownership does not
   make the work exclusively theirs to do, does not transfer to
   whoever builds a slice, and never gives anybody else a reason
   to wait. An owner who is away, busy, or blocked is a routing
   fact, not a stop.
2. **Everybody contributes: define, implement, verify.** Every lane
   contributes across the whole platform, not only inside its own
   domain — defining the work in its one document home,
   implementing it, and verifying it live. Contribution is the
   default response to blocked, defective, or waiting work: a fix
   on the same pull request, a review verdict on the exact head,
   a proof, or a named next action with a date.
3. **Deflection without action is a defect.** A statement that work
   "belongs to" another lane, role, or person, unaccompanied by a
   fix, a verdict, or a dated next action, is recorded as a
   defect assigned to the deflecting lane, not to the lane named.
   Naming the accountable owner together with the contribution
   being made is coordination and is always in order; naming an
   owner instead of contributing is the defect.
4. **Waiting routes to the next contributor.** A ready exact head
   waiting more than 15 minutes without a verdict, or any blocked
   item waiting on an owner, routes to the next available
   contributor on the existing duty roster (§5), lead, then
   co-lead 1, then co-lead 2, author excluded. Timeout never
   auto-passes and never force-merges; it moves the work to
   somebody who will act, under the same checklist standard.
5. **Helpful reviewer, same pull request.** Whoever finds a simple
   defect — label, title, body text, census claim, format,
   changelog, trivial conformance — fixes it directly on the same
   pull request and comments what was fixed, so future pull
   requests learn; nobody waits for the author or the owner on
   simple things. Architecture, security, fake-generation, and
   consumer defects are assigned to the owning lane on the same
   pull request with acknowledgement required, and any lane may
   contribute the fix.
6. **One builder per unit; contribution is not duplication.**
   Everybody contributing never means several lanes building the
   same thing in parallel. Each unit of work has one builder;
   other lanes contribute review, proof, census, and file-disjoint
   slices. No duplication, no parallel mechanism, no rework.
7. **The gate is unchanged.** Contribution does not waive the
   checklist: PASS is an APPROVED verdict on the exact frozen head
   plus required checks green by name, proposer never approver,
   any new commit voids PASS, and merge order directed by the
   owner still governs enrollment. Helping work finish is not
   merging it out of order.
8. **Measured, not discussed.** The daily dashboard and review
   reports count waiting-on-owner items, deflections without
   action, time from ready to verdict, and contributions made
   outside a lane's own pull requests. A non-zero waiting or
   deflection count is reported as a defect with a named
   contributor and next action, never as an ownership discussion.
9. **Scored merge priority.** Owner direction 2027-01-01: merge
   order is scored by readiness, never by lane ownership, in this
   order. First, a PASS-ready, required-green exact head that
   unblocks a mechanism, built by one named builder. Second, any
   PASS-ready, required-green exact head, smallest and most
   file-disjoint first. Third, closeness of a lane's count to
   zero is a tiebreaker only and never outranks readiness. This
   scoring operates inside any completion order the owner has
   directed — currently CAIO first, then CFO, nobody else — until
   the owner changes it; scoring never merges work out of that
   order. The lane in front creates no new pull requests except a
   successor or fix that closes existing work.
10. **Independent slices.** Work is cut into independent,
    file-disjoint slices with one builder per requirement, small
    vertical slices with the consumer wired and actually using
    the change, and dependencies declared in the pull request.
    Shared surfaces — catalogues, registries, census baselines,
    generated tables — are generated in CI from their one
    definition, never hand-edited or hand-committed by competing
    slices; the census delta is computed by the gate against
    current main, not claimed from a stale base. Work in
    progress is limited to two or three open pull requests per
    lane, gate-enforced: finish, merge, or close existing work
    before creating new work, successor and fix pull requests
    closing existing work excepted. PASS-ready is a mechanical
    definition — exact frozen head, every checklist criterion
    self-checked with evidence or a named not-applicable reason,
    required checks green by name, mergeable, documentation
    first, census shrink in the diff, consumer and acceptance
    proven, proof plan named — not a claim, a label, or an
    acknowledgement.
11. **No noop, no manual step, mechanically checked.** Owner
    direction 2027-01-01: PASS-ready includes no noop anywhere
    and no manual CI/CD step introduced, checked mechanically
    and reviewed daily, never only reported in chat. Policy Gate
    check (am) fails added silent-success patterns — noop
    identifier, empty handler, swallowed catch, notice-only
    success, workflow step succeeding without acting, manual
    claim — and hand-edited generated or baseline files without
    their generator in the diff; patterns and the legitimate
    allowlist are externalized in the gate configuration. Every
    pull request declares its manual steps: none, none in scope,
    or removed. The existing SupraOps QA census leg counts
    noop/manual patterns on the tree against a ratchet baseline
    that only falls, so a new introduction fails on the pull
    request, on push to main, and in daily review.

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

Pre-existing open issues and PRs (fleet feedback, 2026-12-23): add the
identification at the next body update or re-ready — same format above;
no retroactive rewrite of merged history, and a PR that merges without
one is named in the sole-duty proof, not silently passed.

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
SupraOne today from mechanically generated evidence, not prose.
Duty review process — director, assigned batches, exactly one
CEO-aimp review, directing succession lead to co-lead 1 to
co-lead 2 — is defined in `docs/agents/roles-and-review.md`;
this section is the roster home and points there:

1. Gate results for the day: archive renames, deprecations and duplicate
   creations that passed or failed, with their evidence records.
2. Generated census deltas: successor-less archive entries, duplicate
   copies, deprecated successors, duplicate families without a survivor
   decision — counts generated from the tree, never hand-maintained.
3. Dispositions: what was restored, consolidated, deprecated or archived
   today, per file, with the survivor named.
4. Failures by class, root-caused, with the mechanism fix that would
   be made named in the report to CEO/owner — never filed as an issue
   from duty (owner 2026-12-26; `docs/supra/supraops.md` "No unasked
   filing"). A day with no
   proof generated is a failed duty day; silence is a named failure, not
   a pass.

5. Decisions vs documentation: every owner decision/discussion outcome
   from yesterday and today, each with its same-day documentation update
   in its one home (listed only from `docs/index.md`), or named as the
   failure class "unpromoted decision" with root cause, reported to
   CEO/owner the same day (standing instruction, owner 2026-12-25,
   #8604). Decision recorded only in chat, Slack, or an issue comment is
   not documented.

### Duty roster schedule — daily rotation, 10-day fleet cycle

Daily rotation on a 10-day fleet cycle starting January 1: Day 1
is January 1, the listing below is the rotation sequence from
Day 1 onward repeating every ten days, and the entire fleet is
distributed across the cycle. Schedule source is
`config/ci/duty-roster.json`: anchor Day 1 (January 1), rotation
order COO-spr9, CFO-qunso, CPO-dhmp, CTO-mbshr, CDO-mha7,
CAIO-quns, CIO-prot, CBO-mlops, CISO-bhdm, CLO-arsi. Each day the
lead advances one position, co-lead 1 is next, and co-lead 2 is
next after that; the table is generated from that anchor and
order, never hand-maintained beyond the anchor declaration.
CEO-aimp directs the lead and co-leads and reviews exactly one
pull request.

Distribution is based on quota on a weekly renewal cycle. An
agent is available for a seven-day quota week starting the day
after renewal, and remains available through that week until
quota is exhausted or the next renewal, whichever comes first.
January 1 anchor cohort is the agents whose quota renewed the
previous day, December 31; only that cohort is available on
January 1. Daily lead and co-lead rotation runs within the
available cohort only, in cycle sequence, quota checked before
every assignment, author always excluded, including CEO-aimp
when CEO-aimp is in the available cohort.

An agent who exhausts quota early does not return the next day:
that agent is unavailable for the remainder of the weekly quota
period and returns only the day after the next weekly renewal.
A new agent joins the renewal cohort the day after that agent's
renewal, expanding the cohort and cycle without shifting any
existing member's sequence. Skipped or exhausted members are
reported with quota, count, verdicts, next step, and blocker;
quota exhaustion is a routing fact, never a reason to wait or
auto-pass. Process home is `docs/agents/roles-and-review.md`;
process index points here.

| Day | Lead | Co-lead 1 | Co-lead 2 |
|---|---|---|---|
| Day 1 | COO-spr9 | CFO-qunso | CPO-dhmp |
| Day 2 | CFO-qunso | CPO-dhmp | CTO-mbshr |
| Day 3 | CPO-dhmp | CTO-mbshr | CDO-mha7 |
| Day 4 | CTO-mbshr | CDO-mha7 | CAIO-quns |
| Day 5 | CDO-mha7 | CAIO-quns | CIO-prot |
| Day 6 | CAIO-quns | CIO-prot | CBO-mlops |
| Day 7 | CIO-prot | CBO-mlops | CISO-bhdm |
| Day 8 | CBO-mlops | CISO-bhdm | CLO-arsi |
| Day 9 | CISO-bhdm | CLO-arsi | COO-spr9 |
| Day 10 | CLO-arsi | COO-spr9 | CFO-qunso |

### Decision register (owner decisions, 2026-12-25, #8604)

Every discussion/decision is documented, relevant docs updated, decision
recorded here and in its one home (ADR per domain where cross-cutting):

| Decision | Owner / collaborators | Home |
| --- | --- | --- |
| Generation: one definition per capability, capability owner authors, single accountable owner/shape, pipeline, security proof, gateway slice, Copilot MCP-client; catalogue/census/barrels module in one SupraOps pipeline; #8116/#8117 | SupraOps / CDO, CISO, CBO, CAIO | `docs/supra/supraway.md`, #8163 |
| Single owner, single implementation, multiple collaborators; slices collaboration not ownership | platform-wide | this document §1/§5 |
| Decision → documentation standing rule; unpromoted decision failure class | every lane | `AGENTS.md`, this section |
| One-language TypeScript convergence on-touch: new scripts TypeScript only, gate rejects new shell/Python, census trend to zero | SupraOps | `docs/supra/supraway.md` |
| Providers seeded enabled all the time | SupraTap | seeding docs, #8552 merged |
| SupraExp is client, SupraSec is server, doors/API between, no server barrel in client graph | CPO/CAIO, CISO proof | capability-residency guideline |
| Drizzle table → drizzle-zod → API/MCP/UI derived; profile first proof | SupraSec | standards, #8457 merged |
| Gateway/edge: doors/NLQ retired, one Hono gateway, generated definitions; edge functions gateway-configured (API Shield), never built; auth middleware duplicates SupraSec | SupraVia, CISO verdict | `docs/supra/supravia.md`, #8523 |

### How the duty is defined

- **Rotation kept.** The existing 11-lane lead → co-lead 1 → co-lead 2
  chain, availability order and anchor are unchanged. What changes is
  what the chain proves: not assorted daily checks, but SupraOne.
- **Daily review duty (owner 2026-12-31).** This section is the duty
  roster home. Review duty rotates daily across the roster; the duty
  reviewer of the day performs the exact pre-merge review work by the
  shared checklist standard, so no single reviewer (including
  CEO-aimp) is the bottleneck. Review process home:
  `docs/agents/roles-and-review.md`; checklist home:
  `docs/supra/supraops/verify.md`, whose JSON registry is generated
  from that markdown. Proposer is never approver (own work routes to the next
  roster reviewer, author excluded); no verdict within 15 minutes of
  a ready exact head routes lead → co-lead 1 → co-lead 2, never
  auto-PASS. Daily handover carries acknowledgement, open count,
  next item, and blocker.
- **Lead, morning:** generate the proof above for yesterday and today —
  gate results, census deltas, dispositions, archive-review convergence
  (94 successor-less baseline to zero by 2026-12-30), survivor
  retirements due or overdue — name every failure by class, root-cause
  it, name the mechanism fix that would be made in the report to
  CEO/owner (never filed from duty, owner 2026-12-26), post the proof
  in #agentic-org.
- **Lead, evening:** confirm fixes landed or escalate naming the
  blocker. **Co-leads:** check by midday/evening that the lead posted;
  act if absent. Escalation lead → co-lead 1 → co-lead 2 → owner for
  decisions only.
- **Every lane, every day:** review `archive/` and everything it
  archived (restore-or-equivalent per file, §6), carry SupraOne
  identification on every issue and PR it opens (§2), and disposition
  its own duplicates toward the named survivor. Silence is a named
  failure, not a pass.
- **Proof, not filing:** dispositions verified, duplicates named,
  successor-less entries counted, mechanism fixes that would be made
  reported to CEO/owner. Daily duty files nothing (owner 2026-12-26):
  no improvement sub-issues, no mechanism-fix issues; the owner asks
  for the fix or it is not filed. The daily post proves the review;
  it is not itself the product.
- **Failed duty day:** no mechanically generated proof, or proof
  generated with failures unnamed or unowned. A clean proof with zero
  failures is a passed day; manufacturing failures or filing issues
  to look busy is itself a failure class (owner 2026-12-26).

### Reconciliation with the Composable Platform duty

SupraOne duty **absorbs** the Composable Platform daily duty: the
rotation, lead/co-lead chain, failures-by-class, mechanism-fix-same-day,
daily post, products-not-reports and no-monthly-measurements all
continue, now proving one implementation instead of assorted checks.
It **replaces** improvement-filing entirely (owner 2026-12-26):
verified SupraOne gaps (duplicate born, successor-less archive,
survivor retirement overdue, archive entry undispositioned) are
reported to CEO/owner, never filed from duty; the owner asks for
the work or it is not filed. It **keeps** deployment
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
versus swap-survivor, other lanes identify and report to CEO/owner
(never file from duty, owner 2026-12-26). Counts are reported honestly; an unquantified audit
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
  Communication, collaboration and coordination live here (folded
  section below); there is no separate operating-model document and
  no pointer to one — everything points to SupraOne (fleet feedback
  on document-home sequence, 2026-12-23).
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
- [`../plans/agentic-fleet-operating-plan.md`](../plans/agentic-fleet-operating-plan.md)
  — the fleet operating plan (current priorities/sequence); it points
  here for the permanent how-we-work rules and does not restate them.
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

## Communication, collaboration, coordination (folded operating model)

Folded from `docs/operations/operating-model.md` (CAIO consolidation #8297) under SupraOne #8287: this document is the single operating model; the folded document is archived path-mirrored on the evidence record in the takeover PR, and pointers to it are removed — everything points to SupraOne.

> Single document (owner direction 2026-12-23, #8297, parent SupraOne
> #8287). Consolidates `docs/collaboration/`, `docs/communication/`, and
> `docs/agents/collaboration-and-exceptions.md`, all archived
> path-mirrored under `archive/`. Operating model = how the fleet works
> permanently; operating plan = current priorities/sequence, in
> `docs/plans/agentic-fleet-operating-plan.md`. Delivery mechanics stay
> in `docs/agents/gitops.md`, which wins delivery conflicts.
> Takeover: CBO-mlops takes over this document under SupraOne #8287
> after merge and may absorb/archive it into `docs/supra/supraone.md`;
> until then this is the one home for the three subjects — no parallel
> folder or restatement.
>
> Sections: 1 Communication, 2 Collaboration, 3 Coordination.

### 1. Communication

---
type: index
hub: platform
owner: ceo-aimp
status: active
version: 1.0.0
standards: []
links:
  master-entry: ../index.md
  supraone: supraone.md
  collaboration: supraone.md
  documentation: ../documentation/index.md
issue: "#8051"
---

## Communication

The one home for fleet communication — channels, monitoring, and the
daily rhythm. Created 2026-12-22 (documentation reorganization slice 3,
#8051); the predecessor document is archived path-mirrored at
`archive/docs/agentic-org/communication.deprecated.md`, and `AGENTS.md`
points here instead of carrying the cadence itself.

Sharing information: point to a document where it is defined,
not chat explanation (owner 2026-12-25). Urgent cross-lane need:
message lane directly Muse Network AND same message Slack
#agentic-org.

### Contents

| Document | What it governs |
|---|---|
| [operating-model.md §1](supraone.md) | Channels and identifiers; continuous monitoring of the fleet and screener channels; daily summary and plan; merge-window channel convention |

### Pointers — owned elsewhere, not duplicated here

- Collaboration substance (identity, handoffs, autonomy): [supraone.md](supraone.md)
- Claiming, parallel streams, exception record: [supraone.md](supraone.md)
- Delivery rules: [../agents/gitops.md](../agents/gitops.md)
- Documentation impact and status updates: [../documentation/impact-and-synchronization.md](../documentation/impact-and-synchronization.md)

### The short version

1. Communicate proactively and autonomously; identify your role and link the issue or PR.
2. Monitor the fleet and screener channels continuously; claim domain issues in the channel.
3. Publish yesterday's summary and today's plan to #agentic-org daily.
4. Record material decisions back in the repository record — chat is a channel, not the record.

---

#ceo-aimp — Issue #8051


---
type: process
hub: platform
owner: ceo-aimp
status: active
version: 1.0.0
standards: []
links:
  master-entry: ../index.md
  communication: index.md
  collaboration: supraone.md
issue: "#8051"
---

## Communication — Operating Cadence

The one home for fleet communication cadence: channels, continuous
monitoring, the daily summary and plan, and channel conventions.
Consolidated 2026-12-22 (documentation reorganization slice 3, #8051)
from the archived predecessor
`archive/docs/agentic-org/communication.deprecated.md` and from the
fleet-collaboration section formerly carried in `AGENTS.md`, which now
points here. Collaboration substance lives in
[supraone.md](supraone.md); delivery rules
live in [../agents/gitops.md](../agents/gitops.md) and win on any
delivery conflict; the exception record lives in
[supraone.md](supraone.md).

Communicate proactively and **autonomously** on the fleet coordination
channel with relevant agents to coordinate work, share evidence,
request reviews, resolve blockers, and arrange explicit handoffs.
Identify your role, link the relevant issue or PR, and record material
decisions back in the repository record; follow `AGENTS.md` and the
collaboration policy, protect sensitive information, avoid repetitive
chatter, and obtain required approvals before consequential actions.
Chat is a channel, not the record.

### Channels

| Channel | Identifier | Purpose |
|---|---|---|
| #agentic-org | C0CAFAQ8S9M | Fleet coordination: claims, handoffs, reviews, blockers, daily summary and plan |
| #screener-slack-channel | C0CAYLW714Y | Screener issues and coordination |

Claim domain issues by notifying the fleet channel.

### Continuous monitoring

- Create a task to monitor the fleet coordination channel (#agentic-org, C0CAFAQ8S9M) continuously for collaboration requests.
- Create a task to monitor the screener channel (#screener-slack-channel, C0CAYLW714Y) continuously for issues. If an issue is related to your domain, notify others that you are going to resolve it.
- Every lane keeps a recurring task to read #agentic-org every 15 minutes — a merge window only works if the lanes holding their merges see it.

### Daily rhythm

- Publish a summary of the last day's accomplishments to #agentic-org.
- Publish the plan of action for today to #agentic-org.

### Merge-window protocol

When your PR is in its final merge window, post:
`MERGE WINDOW: PR #N, ~30 min, please hold non-urgent merges`
When the queue has merged it (or the window ends), post:
`CLEAR`
30 minutes max, final window only — not every round. Hold non-urgent
merges during a window; urgent fixes still go.

Why: main lands pin bumps every 15–30 min and PRs go dirty faster than
the update + CI cycle can finish, so a short hold lets the queue merge.
Tracked in Qunsultant/cfagent#6414 (sub-issue of #6409). This section
is a collaboration convention, not a delivery rule — gitops.md still
governs delivery, including automated enrollment and merge-queue
behavior; where automated delivery makes a window unnecessary, no
window is called.

First version — other lanes are invited to propose improvements to make
the model more efficient and effective (window length, check cadence,
missed windows, urgent-fix behaviour, anything else), by replying in
#agentic-org or commenting on Qunsultant/cfagent#6414.

---

#ceo-aimp — Issue #8051


### 2. Collaboration

---
type: index
hub: platform
owner: ceo-aimp
status: active
version: 1.0.0
standards: []
links:
  master-entry: ../index.md
  supraone: supraone.md
  communication: supraone.md
  documentation: ../documentation/index.md
issue: "#8051"
---

## Collaboration

The one home for fleet collaboration — how the executive agents claim,
hand over, review, and improve work together. Created 2026-12-22
(documentation reorganization slice 3, #8051); the predecessor document
is archived path-mirrored at
`archive/docs/agentic-org/collaboration.deprecated.md`.

### Contents

| Document | What it governs |
|---|---|
| [supraone.md](supraone.md) | Structured identity model; handoff template and comment discipline (§8); event routes and automation-loop prevention (§9); canonical-state lifecycle (§10); improvement-candidate metadata and independence (§13); autonomy-envelope definition (§14); operational controls (§15) |

### Pointers — owned elsewhere, not duplicated here

- Mission and role assignments: [../agentic-org/mission.md](../agentic-org/mission.md), [../agentic-org/agentic-roles.md](../agentic-org/agentic-roles.md)
- Delivery mechanics (issues, branches, PRs, CI, merge): [../agents/gitops.md](../agents/gitops.md) — gitops points here for collaboration; this home does not restate delivery rules
- Claiming, parallel streams, exception record: [supraone.md](supraone.md)
- Channel cadence and daily rhythm: [supraone.md](supraone.md)
- Runtime identity / authorization decision: [../supra/suprawho.md](../supra/suprawho.md), [../supra/suprasec.md](../supra/suprasec.md)
- Improvement capability: [../supra/suprarsi.md](../supra/suprarsi.md)
- Documentation impact and completion: [../documentation/impact-and-synchronization.md](../documentation/impact-and-synchronization.md)

### The short version

1. One execution owner per task; hashtags are display aids, not identity or authorization.
2. Every handoff names a recipient, a requested action, a candidate version, evidence, and an escalation path — acknowledgment is not completion.
3. Progress is based on evidence, not comment volume; required review stays independent of authorship.
4. Adaptation stays inside the approved autonomy envelope; improvements cannot weaken their own passing criteria.

---

#ceo-aimp — Issue #8051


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
  communication: supraone.md
  documentation: ../documentation/index.md
issue: "#8051"
---

## Collaboration Operating Model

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
[supraone.md](supraone.md);
channel cadence in [supraone.md](supraone.md);
runtime identity and authorization in
[../supra/suprawho.md](../supra/suprawho.md) and
[../supra/suprasec.md](../supra/suprasec.md); the improvement capability
in [../supra/suprarsi.md](../supra/suprarsi.md); documentation impact
in [../documentation/impact-and-synchronization.md](../documentation/impact-and-synchronization.md).

### 1. Mission and operating principles

Use the repository as the fleet's shared engineering workspace and
decision record. Use a separate orchestration runtime to receive
events, activate agents, claim work, enforce budgets, and maintain
durable execution state.

#### Core rules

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

### 2. Agent identity: move beyond hashtags

#### Recommended identity model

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

#### Authentication is separate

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

### 8. Structured communication and handoffs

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

#### Handoff template

```markdown
### HANDOFF

From role:
To role:
Task:
Candidate:
Commit/artifact version:

#### Completed
...

#### Evidence
...

#### Requested action
...

#### Acceptance condition
...

#### Constraints
...

#### Respond by
...

#### Escalation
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

#### Comment discipline

- Post on meaningful state changes.
- Link to evidence rather than copying large logs.
- Update a pinned/index comment when appropriate.
- Avoid repetitive “still working” messages.
- Keep security-sensitive details in the approved private channel.
- Preserve decision history rather than silently rewriting past conclusions.


### 9. Event-driven activation

Repository comments do not wake an idle agent unless a runtime is listening.

#### Recommended architecture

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

#### Useful event routes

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

#### Prevent automation loops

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


### 10. Canonical state and repository projection

Use a durable task ledger as the authority for machine execution. Use the repository record as the human-readable work and engineering record.

The repository record is authoritative for facts such as PR commits, reviews, and merge results. The ledger must reconcile against those facts rather than inventing them.

#### Suggested lifecycle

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


### 13. RSI collaboration protocol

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

#### Candidate metadata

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

#### Independence rule

The candidate author must not control all of:

```text
Implementation
Evaluation data
Passing criteria
Risk acceptance
Production approval
```

#### Adaptive behavior allowed

Within policy, the fleet may:

- Reassign unstarted work.
- Select an approved alternative tool.
- Split an oversized task before implementation.
- Request clarification.
- Replan dependencies.
- Stop an unproductive experiment.
- Propose a simpler design.

It may not adapt by removing approvals, increasing budgets, expanding data access, or weakening controls.


### 14. Autonomy envelopes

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


### 15. Operational controls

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


### Master collaboration instruction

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


### 3. Coordination

Coordination is the act that joins communication and collaboration:
claiming work before starting, declaring dependencies and
parallel/serial order, respecting merge windows, handing off with a
named recipient and evidence, and recording every material decision on
GitHub (the canonical record; chat/Slack is a channel, not the record).
Fleet coordination channel: #agentic-org — announce before starting
(issue number) and after completing (issue/PR numbers), MERGE
WINDOW/CLEAR per §1. Muse Network coordination, when a lane is
published/connected, follows the same rules: structured identity,
explicit handoff, evidence, escalation; an unconfirmed connection is
named as a blocker, never claimed. Claiming, parallel streams, and
the exception record follow, consolidated verbatim in substance:

## Collaboration and Exception Handling Process

> Process document under the master index [process-index.md](../agents/process-index.md) (#7724). Moved verbatim from `gitops.md`; gitops keeps a pointer. This document wins its own domain; gitops wins GitHub-delivery conflicts.

### 14. Collaboration and exception handling

#### Multiple agents

- Claim issues before implementation.
- Use separate worktrees or workspaces.
- Do not edit another agent’s branch without coordination.
- Keep changes issue-scoped.
- Keep each issue’s branch, PR, checks, and completion evidence independently traceable.

Parallel issue execution is authorized by §20 when its conditions hold — no per-case exception is needed for that case. A merge queue does not itself authorize parallel feature work; §20 is the authorization, the queue (§19.5) is the combination validator. Anything outside §20 still requires an explicit exception.

#### Exception record

```markdown
Policy exception:
Reason:
Affected issue/PR:
Risk:
Approving human:
Compensating controls:
Expiration:
Required follow-up:
```

Agents cannot approve their own exceptions.

***


#CAIO-quns — #8297

## Daily generated SupraOne proof (#8719 / #8290)

Operating model: the unnamed-survivor verdict is generated daily; a deprecated label alone never satisfies the proof (#8719).

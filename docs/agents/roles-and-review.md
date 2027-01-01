# Roles and review — owner, builder, collaborator, approver

Owner direction 2026-12-29 (Venus): these rules are organizational,
not one lane's habit. This is the one home. `gitops.md` (GitHub
delivery) and `docs/supra/supraops.md` (execution) point here and do
not restate it. The mechanism that enforces code-owner review is the
review-owner registry
`src/supra/suprareg/catalogue/definition/reviewOwners.ts`, generated
into `.github/CODEOWNERS` and `config/ci/owner-reviews.json`, read by
Policy Gate check (ab). Never hand-edit the generated artifacts;
change the definition and regenerate.

## Roles

- **Owner** — accountable for a domain, capability, or programme.
  Provides guidance and direction: solution, acceptance and proof,
  file boundaries, sequence. Reviews conformance and approves.
  Contributes code and documents himself when present; ownership is
  not hands-off, and it does not move to whoever builds a slice.
  Ownership is accountability and coordination, never territory or
  a waiting queue, and everybody contributes — the one home for
  that rule is `docs/supra/supraone.md` §1A.
- **Builder** — builds an assigned slice in their lane: code, tests,
  documentation in the same PR, same-PR fixes, proof. Building does
  not transfer ownership. A builder who cannot carry a requirement
  names the exact missing capability on the owning issue; that is
  the blocker form, not a parallel mechanism.
- **Collaborator** — contributes a defined part (review, census,
  proof, a file-disjoint slice) under the owner's direction.
  Assigned, accepted, working, and done are separate states;
  notification is not acceptance.
- **Reviewer / approver** — the code owner of every domain a PR
  touches, per the registry. Approval is a conformance verdict on
  an exact head, not encouragement.

One person can hold several roles on different work. On one PR, the
author is never their own approver.

## Automatic proof first — manual approval gate OFF

Owner direction 2026-12-29/30: value creation and verification are
automatic most of the time. Policy Gate check (ab) is built but
**OFF by default**: `manualApprovalEnabled: false` in the one
definition (`MANUAL_APPROVAL_ENABLED` in `reviewOwners.ts`, generated
into `config/ci/owner-reviews.json`). With the gate off, (ab) passes
on automatic generated proof and no manual owner approval is owed —
nobody waits for an approval click, and no approval roster encoding
is owed. Required automatic checks still apply in full, and branch
protection still requires its non-author approval where configured;
sensitive closure still needs a different approver.

Manual approval returns only by flipping that one switch in the
definition and regenerating. If it is ever turned on, it applies to
sensitive paths only (`sensitivePaths` in the definition:
security/auth, workflows/CI gate, schema/data, payments, live
execution), never as a blanket click on every PR. The rules below
govern any manual approval that is given or required.

## Approval rules

1. **Automatic proof is the default.** A PR is verified by the
   required checks and generated proof. A manual approval is asked
   for only where it adds value: sensitive changes, genuine human
   judgment, or a configured branch-protection requirement.
2. **Exact head.** Approval binds to the head reviewed. If the head
   moves materially, approval is stale and must be redone on the
   new head. Read the PR live — files, head, linked issue, checks
   by name — never approve from a report alone.
3. **No self-approval.** The author never approves their own PR as
   the independent check. Sensitive claims (security, closure
   proof, generated-artifact exemptions) need a different person
   than the proposer.
4. **No silent waiver, no silence as approval.** Where a manual
   approval is required, a missing, stale, or self approval fails
   closed and names the domain. A waiver needs a named owner,
   reason, and expiry on the record.
5. **Red required checks are not approved past.** Diagnose and fix
   in the same PR; a successor only when same-PR is genuinely
   impossible and named as such.
6. **Approval is not merge is not live.** Merge through the serial
   queue with required checks green by name and queue enrollment
   verified from queue state, never a label. Verify merged from
   the PR record and the change in the main tree. Live proof is
   named separately; merged work is not live until exercised.

## Approval is a verdict with evidence, not a click

Owner go 2026-12-29 20:29 EST, coordinated by CISO-bhdm: where a
manual approval is given, the approving review body carries
`Review domain: <domain>` plus `Conforming: pass — <evidence>`,
`Converging: pass — <evidence>`, `Optimizing: pass — <evidence>`,
`Mission: pass — <evidence>` and `Values: pass — <evidence>`.
Placeholder evidence fails; a dimension that does not pass requires
CHANGES_REQUESTED, not an approval with a caveat. One generic
approval does not cover every domain: each touched domain gets its
own verdict line and evidence. Duty-roster approval (lead /
co-lead 1 / co-lead 2, author excluded) carries the same evidence.
The mechanism encoding this in check (ab) landed with the
automatic-verification slice for #9080 (changelog fragment
`changelog.d/9080-review-substance.md`); with the manual gate OFF it
binds only when manual approval is required or given — approval
value is the evidence, never the click.

## Owner away or owner is author — duty roster approves

Owner ruling 2026-12-29 (#9080): where a manual approval is
required, approvals use the **existing duty roster** — lead,
co-lead 1, co-lead 2 must be asked to put the approval in place.
No new alternate-approver model is created, no named-alternate or
CEO-substitute scheme is encoded, and no alternate field is added
to `reviewOwners.ts`.

- Roster home: `docs/supra/supraone.md` §5 (rotation, anchor, and
  chain unchanged). The roster approver for a PR is the first of
  lead → co-lead 1 → co-lead 2 who is not the PR author.
- **Author excluded.** Proposer is never approver: if the author is
  in the roster chain, skip to the next roster approver. The same
  exclusion applies when the domain owner authored the PR — the
  roster approver reviews that domain instead of the author
  approving their own work.
- When the domain owner is away, out of quota, or otherwise not
  contributing, ask the roster chain in order; the first available
  non-author roster approver reviews and approves under the same
  exact-head rules. Nobody waits silently and nobody force-merges:
  if the whole chain cannot act, the PR blocks named fail-closed
  until a roster approver or the owner acts.
- With `manualApprovalEnabled: false`, check (ab) passes on
  automatic proof, so no roster approval is owed for (ab) itself;
  the roster chain above governs the manual approvals that remain
  (branch protection, sensitive closure, genuine human judgment).

## Shared checklist, daily duty rotation — no bottleneck

Owner direction 2026-12-31: the checklist is the standard and
everybody on the duty roster uses it to give PASS. CEO-aimp must
not become the bottleneck. This document is the review-process
home; the duty roster home is `docs/supra/supraone.md` §5; the
checklist home is `docs/supra/supraops/verify.md`, generated from
the single registry `config/ci/pr-approval-criteria.json`. Other
documents point here and do not restate the rotation.

- **Shared with the fleet.** The machine-checkable part is the
  registry plus automated Policy Gate/QA checks (`gen:check`
  drift-fails registry/document mismatch), in the repository for
  every lane to self-check before marking work ready. Judgment
  review activities that are not machine-checkable are documented
  here and in the checklist's reviewer-judgment criteria, with a
  named duty reviewer — never held in chat or memory only.
- **Daily rotation.** Review duty rotates daily across the roster
  (§5 home). The duty reviewer of the day performs the exact
  review work CEO-aimp performs: review every ready exact head
  against the full checklist (conformance, convergence,
  generation, optimization, maturity, documentation first);
  helpful-reviewer simple fixes directly with a comment naming
  what was fixed; DEFECTS assigned to the owning lane on the same
  PR, acknowledgement required; PASS only as an APPROVED review
  on the exact head plus required checks green, then native Merge
  when ready through the merge queue; gate escapes recorded with
  reason. If CEO-aimp is unavailable, the duty reviewer does this
  work identically — the standard is the checklist, not the person.
- **Proposer never approver.** Including the duty reviewer: their
  own PR routes to the next roster reviewer, author excluded.
- **15-minute timeout.** No verdict within 15 minutes of a ready
  exact head routes lead → co-lead 1 → co-lead 2, author excluded
  (`premerge.process` in `config/ci/policy-gate.json`). Timeout
  never auto-PASSes; the gate never blocks a PR indefinitely.
  Any new commit voids PASS; the new exact head is re-reviewed.
- **Handover.** Daily rotation handover carries acknowledgement,
  open count, next item, and blocker, tracked in the owning
  capability plan.

## Duty process — director, assigned batches, one CEO review

Owner direction 2027-01-01: process changes are documented in
the document itself. This section is the one home for the duty
review process; the roster home is `docs/supra/supraone.md` §5
and the checklist home is `docs/supra/supraops/verify.md`
whose JSON registry is generated from that markdown. Other
documents point here and do not restate the process.

1. **Once on duty, the job is reviewing pull requests.** The duty
   lead, co-lead 1, and co-lead 2 on the roster (§5 home) review
   assigned batches against the full checklist on exact heads.
   Duty is not acknowledgement, routing messages, or waiting:
   each assigned batch ends in PASS or DEFECTS verdicts with
   evidence, acknowledgement, count, next step, and blocker.
2. **CEO-aimp is sole director.** CEO-aimp directs the lead and
   co-leads: assigns batches, sets scored merge priority inside
   the owner-directed completion order, and owns the gate
   mechanism. Reviewers take ownership of their assigned batch
   verdicts; a verdict is the reviewer's own, given by the
   checklist, never a relay of the director's opinion.
3. **CEO-aimp reviews exactly one pull request.** The director
   does not become the bottleneck by reviewing the queue: one
   exact-head review by CEO-aimp, the rest by the duty roster
   under direction. CEO-aimp's own pull request routes to a duty
   reviewer; proposer is never approver.
4. **Directing succession.** If CEO-aimp is not directing, the
   lead takes routing and directing; if the lead is not
   directing, co-lead 1; then co-lead 2. Author is always
   excluded from reviewing or directing their own pull request.
   No new alternate mechanism is created.
5. **Fifteen-minute verdict.** A ready PASS-ready exact head
   receives a verdict within 15 minutes or routes lead, then
   co-lead 1, then co-lead 2, author excluded. Timeout never
   auto-passes and never blocks indefinitely. Any new commit
   voids PASS and the declaration; the new exact head is
   re-declared and re-reviewed.
6. **PASS-ready is an automated checklist submission.** The
   submitter self-checks every registry criterion with evidence
   or a named not-applicable reason, required checks green by
   name, mergeable, documentation first, census shrink computed
   against current main, consumer wired, no noop and no manual
   step. Missing, stale, or false declaration is DEFECTS.
7. **PASS enrolls simultaneously.** PASS is an APPROVED review on
   the exact frozen head plus required checks green; enrollment
   through native Merge when ready into the merge queue follows
   immediately in scored priority order, never a label alone and
   never a manual click.
8. **Work is assigned only where quota is available.** Before any
   assignment, the director checks quota for the lead, co-lead 1,
   co-lead 2, and CEO-aimp as lead: work is assigned only to a
   lead or co-lead with quota available, including CEO-aimp when
   CEO-aimp has quota. No quota means no new work is assigned to
   that reviewer; the batch is reassigned to the next lead or
   co-lead with quota, author always excluded, and the reassignment
   is reported with quota, count, verdicts, next step, and blocker.
   Quota exhaustion is a routing fact, never a reason to wait,
   auto-pass, or assign beyond quota.
9. **DEFECTS stays on the same pull request.** Simple defects are
   fixed helpfully by the reviewer with a comment naming what
   was fixed; architecture, security, fake-generation, and
   consumer defects are assigned to the owning lane on the same
   pull request, acknowledgement required, and any lane may
   contribute the fix. Nobody waits on an owner
   (`docs/supra/supraone.md` §1A).

## Submitter PASS-ready declaration — reviewer verifies

Owner direction 2026-12-31: a submitter sending a PR for review
must declare it **PASS-ready**, meaning the submitter has done
everything required to ensure the PR is ready for review. The
reviewer verifies the declaration and its evidence; the reviewer
does not perform the submitter's work. Helpful-reviewer simple
fixes (label, title, body text, census claim, format, changelog)
remain permitted with a PR comment naming what was fixed; every
other gap returns to the submitter on the same PR.

A PASS-ready declaration is required in the PR body or a PR
comment before review is requested, and must state all of the
following for the exact head under review:

1. **Exact head.** The full head SHA declared PASS-ready. Any new
   commit voids the declaration and PASS; the submitter re-declares
   on the new exact head.
2. **Self-checked checklist.** Every criterion in
   `docs/supra/supraops/verify.md` (registry
   `config/ci/pr-approval-criteria.json`) self-checked by the
   submitter, with evidence for each item or a named
   not-applicable reason. Unchecked items are not PASS-ready.
3. **First-submission technology parity.** Technology versions,
   setup, and download sources match the inventory in
   `docs/supra/supraops/verify.md` §8.2 (Node 26 from `.nvmrc`,
   `npm ci` in the worktree, Python 3.12, Playwright Chromium,
   Docker Compose, pinned Actions/Gitleaks/CodeQL), with
   generation and drift proof green before first submission.
3. **Required green.** Every required check green by name on the
   exact head — no failing, cancelled, or in-progress required
   check — and the PR mergeable, not dirty or conflicted.
4. **Documentation first.** Relevant documentation updated first
   and code in sync with it: owning capability definition,
   solution design, and plan tracker reflect enablement and
   evolution; issue references only in the plan.
5. **Census shrink.** Census baseline regenerated in the diff,
   shrink proven, every census claim recomputed and truthful, no
   census increase.
6. **Consumer and acceptance.** Consumer wired and actually using
   the change, acceptance proven, blast-radius tests run, and
   Docker/branch journey evidence supplied where applicable.
7. **Proof plan.** Post-merge live proof before issue closure,
   rollback/recovery, and any remaining tracked non-blocking
   items named.

Declaration template (PR body or comment):

```text
PASS-ready: <full exact head SHA>
Self-checked: every verify.md criterion, evidence in PR body/diff; N/A items named with reason.
Required green: <each required check name = success on exact head>; mergeable, not dirty.
Documentation first: <definition/design/plan paths updated>; code in sync; issues only in plan.
Census: <category before->after, baseline in diff>; claims recomputed.
Consumer/acceptance: <consumer path and use>; blast tests <result>; Docker/journey <result>.
Proof plan: live proof after merge before issue closure; rollback <plan>; tracked items <named or none>.
```

Missing PASS-ready declaration, a declaration for a stale head,
or a false PASS-ready declaration (any declared item untrue on
the exact head) is **DEFECTS**: no PASS, exact blockers named,
work returned to the submitter on the same PR, acknowledgement
required. The submitter fixes, freezes the new exact head, and
re-declares PASS-ready before re-review.

## Domain census (from the registry on main)

| Domain | Lane | Owner account |
|---|---|---|
| security | CISO-bhdm | bdhmrs73 |
| data | CDO-mha7 | mha786sh-droid |
| investment | CIO-prot | bashree-sys |
| technology | CTO-mbshr | mbshrashkh-art |
| operations | COO-spr9 | coo-spr9 |
| finance | CFO-qunso | cfo-qunso |
| business | CBO-mlops | mlops4openaimp-star |
| experience | CPO-dhmp | dhmprstw |
| ai | CAIO-quns | qunsultant-dotcom |
| governance | CLO-arsi | agenticrsi-commits |
| org | CEO-aimp | arsi-aimp |

No alternate is registered for any domain, by ruling: the duty
roster above is the approver chain, so this table carries owners
only and is regenerated from the registry. Known defects carried,
not hidden: PR #9007 merged with zero reviews before the gate bit;
PR #9053 approved exact-head is the model instance.

## Named ownership conflict — SupraPub (registry stale)

Named here (COO-spr9 census item on #9080), not silently
reassigned by this document: `docs/supra/suprahub.md` puts
SupraPub in OpsHub under COO (owner ruling 2026-12-17; TekHub
retaining runtime stewardship), while `reviewOwners.ts` still
lists `suprapub` under the technology domain, lane CTO-mbshr,
account mbshrashkh-art. The 2026-12-17 ruling settles ownership;
the registry is the stale side. The fix owed on #9080 is the
definition change (`suprapub` to operations/COO-spr9,
`supraops` staying technology/CTO) plus regeneration, approved
by COO as operations domain. Until that lands, check (ab)
follows the registry as generated, and neither home is silently
treated as the other.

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

## Approval rules

1. **All relevant owners.** A PR needs an APPROVED review from the
   registered owner account of every domain it touches (Policy Gate
   check (ab), fail-closed). An approval from another account, or a
   shared account without the lane hashtag, does not count.
2. **Exact head.** Approval binds to the head reviewed. If the head
   moves materially, approval is stale and must be redone on the
   new head. Read the PR live — files, head, linked issue, checks
   by name — never approve from a report alone.
3. **No self-approval.** The author never approves their own PR as
   the independent check. Sensitive claims (security, closure
   proof, generated-artifact exemptions) need a different person
   than the proposer.
4. **No silent waiver, no silence as approval.** Missing, stale, or
   self approval fails closed and names the domain. A waiver needs
   a named owner, reason, and expiry on the record.
5. **Red required checks are not approved past.** Diagnose and fix
   in the same PR; a successor only when same-PR is genuinely
   impossible and named as such.
6. **Approval is not merge is not live.** Merge through the serial
   queue with required checks green by name and queue enrollment
   verified from queue state, never a label. Verify merged from
   the PR record and the change in the main tree. Live proof is
   named separately; merged work is not live until exercised.

## Owner away — alternate approver

- Every domain registers a **named alternate approver** in the
  review-owner definition: a different person/lane than the owner,
  never the PR author or a co-author of the change under review.
- When the owner is away, out of quota, or otherwise not
  contributing, the alternate reviews and approves with the same
  rules. The duty roster (lead, co-lead 1, co-lead 2) carries
  coordination and follow-through; it does not by itself grant
  approval authority for a domain.
- A domain with no registered alternate falls to the recorded CEO
  accountable substitute. If neither alternate nor substitute can
  act, the PR blocks named fail-closed — it is never force-merged
  or silently waived. The CEO's own PRs use the org alternate the
  same way.
- Registration is one definition change plus regeneration, in the
  same PR that names the alternate. Until a domain's alternate is
  registered, that gap is named in the census below, not assumed.

## Domain census (2026-12-29, from the registry)

| Domain | Lane | Owner account | Alternate |
|---|---|---|---|
| security | CISO-bhdm | bdhmrs73 | not yet registered |
| data | CDO-mha7 | mha786sh-droid | not yet registered |
| investment | CIO-prot | bashree-sys | not yet registered |
| technology | CTO-mbshr | mbshrashkh-art | not yet registered |
| operations | COO-spr9 | coo-spr9 | not yet registered |
| finance | CFO-qunso | cfo-qunso | not yet registered |
| business | CBO-mlops | mlops4openaimp-star | not yet registered |
| experience | CPO-dhmp | dhmprstw | not yet registered |
| ai | CAIO-quns | qunsultant-dotcom | not yet registered |
| governance | CLO-arsi | agenticrsi-commits | not yet registered |
| org | CEO-aimp | arsi-aimp | not yet registered |

Each lane names its alternate on the tracking issue; registration
lands as definition changes, and this table is regenerated from the
registry once alternates exist in it. Known defects carried, not
hidden: PR #9007 merged with zero reviews before the gate bit;
PR #9066 blocked at zero reviews is the gate working; PR #9053
approved exact-head is the model instance.

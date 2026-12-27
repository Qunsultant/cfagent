# Documentation Promotion — same-day rule

**Status:** defined process, owner directive 2026-12-13 19:25 EST. This
document is the single home for the documentation promotion rule. It rides
into cfagent at `docs/agents/documentation-promotion.md` in the documentation
PR package under the Composable Platform Program (parent #7665); repo
`AGENTS.md` and `docs/agents/skills.md` point here. If this document and
`docs/agents/gitops.md` ever appear to conflict, gitops.md wins and this
document is corrected.

**Principle:** documentation that exists only on one lane's disk does not
exist for the platform. Every document created is promoted to GitHub the same
day it is created. There are no local-only documents.

## 1. The rule

Any documentation created — plan, design record, process document, program
update, close-out draft, lane document, investigation write-up — is promoted
to GitHub **the same day**, by one of two routes:

1. **On the owner-authorized issue** the document records (an issue
   comment where the document is the record for that issue) — never a
   new unasked issue (owner 2026-12-26; `docs/supra/supraops.md` "No
   unasked filing"); or
2. **Riding the next code PR as a committed file** at its repo target path
   (for example `docs/plans/`, `docs/agents/`, `docs/supra/`). Prepared
   documents merge along with the next code PR — they are not posted as
   separate issue comments or separate PRs when a code PR is already the
   vehicle. Documents merging as files do not close their issues; closure
   stays a separate owner-approved step.

A document is "created" when it is written down as a record others are
expected to rely on — not only when it is finished. A draft that a lane is
working from is promoted as a draft, marked as such, and updated in place;
waiting for polish is not a reason to keep it local.

## 2. Failure class — "unpromoted document"

A local-only document older than a day is a daily-governance failure of the
class **"unpromoted document"** under the Composable Platform Program
(#7665), governed the same way as every other failure class:

- **Named** the day it is found, in the daily #agentic-org post, with the
  document, its age, and its owning lane.
- **Root-caused** the same day: why was it not promoted when created — no
  target path agreed, waiting on review, vehicle PR not identified, or the
  rule simply not applied.
- **Promoted the same day** it is named, by one of the two routes in §1,
  and the mechanism fix filed so the class cannot recur (for example a
  target path agreed in the program plan, or a standing vehicle named).

An unpromoted document is never quietly promoted without being named: the
naming is what makes the failure class visible and countable daily. Target
is zero; counting exists only to detect. No monthly rollup.

## 3. What promotion requires

- **Target path or issue named at creation.** When a document is started,
  its promotion route is decided then — repo path or issue — not after it
  is finished.
- **Current at promotion.** The promoted text reflects the state it claims:
  program numbers, capability counts, and decisions as of the promotion
  date. A stale draft promoted unchanged is a second failure, not a fix.
- **One home.** The promoted file or issue is the single home; local copies
  are staging only and are not edited after promotion. Corrections land in
  the promoted home by PR or issue update.
- **Pointers, not copies.** Indexes and routers (`AGENTS.md`,
  `docs/agents/skills.md`, `docs/agentic-org/agentic-roles.md`) point to the
  promoted home; they do not carry a second copy that can drift.

## 4. Exceptions

- **None without owner approval**, recorded on the relevant issue before the
  day ends. A document the owner has explicitly directed to hold (for
  example pending a decision only the owner can make) is named in the daily
  post as held by owner direction, with the decision it waits on — it is
  not silently local.
- Scratch working files that are not records (logs, intermediate extracts,
  one-off command output) are not documentation and are out of scope. If a
  scratch file starts being relied on as a record, it has become
  documentation and this rule applies from that day.

## 5. Enforcement

- **Daily governance (sole duty: prove SupraOne today, `docs/supra/supraone.md` §5):** the day's lead/co-lead chain under #7665 names
  unpromoted documents as a failure class alongside capability, collision,
  and merge failures; each lane's daily products include promoting what it
  created that day.
- **Role operating mechanism:** every role document carries this rule in its
  Operating mechanism section; the daily #agentic-org post is the required
  artifact proving it happened.
- Process, never re-discussed: the rule is applied, and failures are fixed
  at the mechanism the day they occur.

## 6. Doc-sync SupraWay — minimum four, plus every relevant document

Owner direction 2026-12-11, landed in repo 2026-12-16 (#7631);
**broadened by owner direction 2026-12-25 (#8685): do not limit sync to
three documents.** This section is the one SupraWay home for keeping the
system's own documentation in sync with code. It is not a capability —
SupraDoc generates documents; this SupraWay governs the documentation of
the system itself, and no new capability is created for it.

Every slice that builds or optimizes a capability updates, **in the same
PR**, at minimum:

1. **Capability doc** `docs/supra/<capability>.md` — what the capability is,
   its contract, boundaries, and landed-versus-open state.
2. **SupraWay doc** `docs/supra/supraways/<capability>-supraway.md` — the
   binding pattern for the capability.
3. **Plan** — the capability/programme plan under `docs/plans/` that
   sequences this work: status, sequencing, and loose ends stay true.
4. **Solution doc** `docs/architecture/solution/<capability>-solution.md`
   — how the slice implements it: flows, file homes, migration/strangler
   plan, decisions and alternatives. No slice, no solution doc.

**The four are a minimum, never a cap.** Any other relevant document —
architecture, standards, hub, process, runbook, ADR, index, template,
README, or any document that names the changed surface, behaviour,
boundary, home, or decision — must also be identified and updated in the
same PR. Identification is mechanical, not memory:

- `config/doc-sync-map.json` names the mapped owning documents per code
  area; Policy Gate check (o) fails named when a minimum/mapped document
  is missing from the diff.
- The PR body carries a `Relevant documents:` line listing every other
  relevant document updated in the PR, or
  `Relevant documents: none beyond minimum — <reason>`. Check (o)
  verifies every named document is in the diff; a named document outside
  the diff fails.
- References to the changed surface are searched before filing; a
  document found naming it is relevant by that evidence.

A slice that changes capability behaviour, doors, homes, or boundaries
and updates only part of the minimum, or leaves a relevant document
stale, is incomplete; the missing update rides the same PR, never a
later docs-only PR. Where a minimum document does not exist yet, the
slice creates it in its home above (or declares
`Process documentation impact: none — <reason>` only where truly no
documentation impact exists). Cross-capability substrate flow belongs in
`docs/supra/suprahub.md`, referenced by the capability docs, not restated
in each one. Read the existing capability doc before claiming a
documentation gap or drafting a parallel document.

Doc-sync (#8523): every code change updates its relevant documentation in the same PR; minimal docs, no redundancy — one owning doc per rule, capability docs only where they name the changed surface.

## 7. Fleet routines — generation-first + decision documentation (owner 2026-12-25, #8610)

Two routines apply to every lane, CBO and the entire fleet, with no
parallel private solutions. This section is their one process home;
the PR template carries the lines, Policy Gate check (q) enforces
them, and gitops §9 mirrors the template.

1. **Generation-first.** Tests and catalogue/census surfaces are
   generated or derived from the one definition wherever generation
   covers the surface; no manual pins or hand-maintained census
   where generation covers (check (n) blocks the pin itself; the
   generation pipeline is #8163, catalogue/census generation #8116,
   one definition #8578 — CTO is the single accountable generation
   owner, collaborators contribute modules/proof). Every PR body
   carries `Generation: generated | behavior | not-applicable — …;
   no new manual pin/census`, naming the generated evidence or the
   reason generation does not cover the surface. Behavior tests stay
   where behavior, not enumeration, is the claim.
2. **Decision documentation.** Every decision is documented the
   same day in its one home, and the document update rides the same
   PR as the change it decides. Every PR body carries
   `Decision documentation: <docs/…md updated in this PR>` or
   `Decision documentation: none — <reason>` when no decision was
   made. Check (q) verifies a named document is in the same diff.
   A decision older than a day without its documentation update is
   the failure class **"unpromoted decision"** — named and
   root-caused the day it is found (daily SupraOne proof) and
   reported to CEO/owner, never filed from duty, exactly as §2 governs
   unpromoted documents. Decision capture across conversations is
   tracked in #8604; this section is the per-PR enforcement, not a
   second capture home.

Rollout: the gate evaluator runs from trusted main, so check (q)
enforces after its PR merges; the template carries both lines for
new PRs immediately, and already-open PRs add them on their next
push or body edit.

Decision register + doc-sync decision-area rules (#8604): the register lives in `docs/supra/supraone.md` §5; decision-area doc-sync rules (generation/residency/seeds/gateway/data-layer) live in `config/doc-sync-map.json`; optimization ways suprahub-SW-24…31 live in `docs/supra/supraway.md`.

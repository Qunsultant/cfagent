<!-- PR template variants (issue #4091): the docs-only / chore shape lives in
.github/PULL_REQUEST_TEMPLATE/docs.md and the hotfix shape in
.github/PULL_REQUEST_TEMPLATE/hotfix.md. GitHub shows no chooser for PR
templates: this single file auto-fills every new PR body, and the variants
fill the body only when selected with ?template=docs.md (or ?template=hotfix.md)
on the compare URL. -->
<!-- Web UI single-file submits: the gate checks the body, not just the file.
Before creating the PR from the web editor, make sure the body carries:
1. An agent hashtag in the ## Agent field, in the form #<agent>-<id>
   (the lane that owns the work, e.g. the issue's lane).
2. A linked issue as a full reference in the form OpenAIMP/cfagent#<number>
   (no closing keyword unless the issue should actually close on merge).
3. A changelog entry: add a second file on the same patch branch at
   changelog.d/<issue>-<slug>.md (see gitops §9) — do not edit CHANGELOG.md.
If the gate still shows a stale failure after fixing the body, it re-runs
on body edits; a stale-base failure means update the branch to current main.
Workflow files can ONLY arrive via the web UI (the API refuses them).
-->
<!-- Policy Gate (i)/(j) (gitops §22) — applies to every PR:
- No file deleted: retire by deprecating in place and naming what
  superseded it. Pure renames pass; deletions fail with no bypass.
- Any new deprecation in code files must name what superseded it.
The gate enforces both; this note exists so you meet them before
tripping the gate. -->
## Agent
#<agent-hashtag>

## SupraHub title fields
SupraHub capability:
Product: SupraHub
<!-- Product is SupraHub. cfagent is the repository name only — never Product: cfagent. -->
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
Joint-Successors:

## Full report
The full report for this PR — implementation, test evidence, change management, value and impact, risk, delivery, and release — lives in the linked issue's completion report (gitops §15). This PR body is a pointer, not a second record.

This PR completes its linked issue in full (gitops §5, issue #4072: one sub-issue = one PR). If the issue's work does not fit this PR, split the issue first — do not split the work across PRs.

## Checklist
- [ ] Required checks green on the current merge with `main`
- [ ] No new pin/census tests; hand lists my change touches are deleted/derived from the generated census in this PR (legacy pins retiring, issue 8168 — gitops §7)
- [ ] UX changes use ui/ primitives and tokens only (docs/architecture/domains/UX/ux-architecture.md §20)
- [ ] CHANGELOG fragment added (changelog.d/, preferred) or entry added (additive, under Unreleased)
- [ ] No file deleted in this PR (pure renames only; deprecate in place instead — gitops §22, gate check (i))
- [ ] Any new deprecation names what superseded it (gitops §22, gate check (j))
- [ ] Linked issue's completion report updated with this PR's full report
- [ ] This PR completes its linked issue in full — no follow-up PR carries the rest of this issue's work (gitops §5, issue #4072)
- [ ] Related issues recorded above (parent epic, blocks/blocked-by, related, supersedes — or none)
- [ ] SupraHub title fields above match the linked issue title and body mirror lines
- [ ] Surface checklist complete (UX, API, MCP, chat, schedule, residencies, doors — touched with evidence or not-applicable with reason)
- [ ] Systemic check complete (existing machinery reused/enhanced and derived invariant / generated census named)
- [ ] Loose-ends register complete (every out-of-scope item reported to CEO/owner, filed only if owner asks, or none)
- [ ] Full-stack proof recorded for every touched surface
- [ ] Live verification recorded through the non-cloud browser where a live surface exists, with expected-versus-actual counts where counts apply

## Pre-merge checklist — first-attempt merge
- [ ] Linked issue uses the full reference OpenAIMP/cfagent#<number> (a bare #N fails gate check (a); add a closing keyword only when this PR fully resolves the issue)
- [ ] Every legacy pin/census surface this change affects is deleted or derived in this PR — never a hand-edited frozen count/list to go green, including surfaces the slice did not otherwise touch (nav, panels, route inventory, budgets — legacy retiring under issue 8168, gitops §7)
- [ ] PR CI green on its head, with the full check set present — a head showing only the label check after ~15 min is a dropped trigger: re-trigger (no-op push) and re-judge; never mark ready on a partial tab
- [ ] Mark ready with auto-merge on as soon as PR CI is green, and let the merge queue validate (merge_group) against current main and merge — do NOT hold the PR as a draft while main moves. Manual base-update-judge cycles are the failure mode, not the fix: the queue absorbs main movement, and gate check (f) is bypassed in merge_group mode, so a stale-but-non-conflicting branch merges via the queue
- [ ] Intervene only if the queue kicks the PR out: conflict → rebuild once (keep both blocks, re-derive invariants/census, verify the stacked tree); merge_group CI failure → fix the real failure once, then re-ready
- [ ] Multiple ready + auto-merge PRs are fine — the queue serializes them. A 405 means the queue owns the merge; never force-push; no routine rebase; same PR by default, successor only when same-PR genuinely impossible, named in body (docs/supra/supraops.md §11)
- [ ] Latest run per check name governs — a Cancelled run with a later Success is not a failure

## Surface checklist
Surface checklist: <UX, API, MCP, chat, schedule, residencies, doors — touched with evidence or not-applicable with reason>

## Systemic check
Systemic check: <existing machinery reused/enhanced; derived invariant / generated census named>

## Loose-ends register
Loose-ends register: <every out-of-scope item reported to CEO/owner, filed only if owner asks, or none>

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

## Reuse class
Reuse class: <reuse / enhancement / new> — <mechanism reused or built, with file:line; for new, the search that confirmed nothing exists>

## Generation
Generation: <generated — derived from the one definition, evidence named | behavior — generation does not cover this surface, reason named | not-applicable — reason>; no new manual pin/census

## Decision documentation
Decision documentation: <docs/…md updated in this PR recording the decision | none — reason no decision was made>

## Dependencies
Dependencies: <blocking #NNN (state) — what it unblocks; or none>

## SupraOne identification (required — every PR, from 2026-12-23)
SupraOne: <create | consolidate | deprecate | archive | none — reason>
Existing implementation searched: <what was searched, where, result>
Survivor: <the one implementation that survives, or n/a with reason>
Successor: <exact successor path/door for deprecate/archive, or n/a with reason>
Evidence record: <deprecation-process §10 record, required for deprecate/archive; otherwise n/a>
Model: `docs/supra/supraone.md` — Create on reuse proof, Survivor on evidence, Deprecate on proof better-or-equivalent, Archive on evidence.

## Categorization
Category-Priority: <P0|P1|P2|P3>
Category-Size: <XS|S|M|L|XL>
Category-Type: <Task|Bug|Feature>
Category-Owner: <exactly one lane>
Category-Status: <triage|ready|in-progress|in-review|blocked|done>

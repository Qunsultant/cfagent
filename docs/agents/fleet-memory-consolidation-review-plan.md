# Fleet Memory Consolidation — review and combine plan (temporary)

> Temporary plan under [`process-index.md`](process-index.md). It governs
> only the review of `fleet-memory-consolidation.md` and its combination
> into the existing process-index documents. It is not a second copy of
> that document and states no fleet rule of its own: where a rule is
> named below, the consolidation document (until combined) and then the
> owning document are authoritative. This plan and the consolidation
> document are both removed in the combine PR.
>
> **Review blocked until the consolidation document lands on `main`**
> (it rides the SupraDoc singularity PR). This plan is published early
> as a draft PR in parallel (user direction 2026-12-20) so the fleet
> can see the sequence; it does not merge, and the review below does
> not start, before the document lands. Do not recreate the
> consolidation document. On landing: rebase onto current `main`, post
> the fleet note in `#agentic-org` asking every lane to update the
> consolidation document from its own `MEMORY.md`, and only then start
> the review below.

## Sequence

1. **Land.** Consolidation document on `main`, indexed in
   `process-index.md`. Verify by read-back on `main`, not from a branch.
2. **Fleet update.** Slack note in `#agentic-org`; every lane updates the
   consolidation document from its `MEMORY.md` in the open — additions,
   corrections, and flags where an existing process document already
   owns a rule. One update per lane; no lane edits another lane's entry.
3. **Review.** Resolve contradictions against the user's rulings — the
   user outranks every lane's memory. `gitops.md` wins GitHub-delivery
   conflicts; each other process document wins its own domain. Every
   surviving rule gets exactly one owning document from the map below;
   a rule with no owner is raised, not silently dropped or duplicated.
4. **Combine.** One combine PR (parallel PRs are authorized generally,
   but the combine touches shared index/process files, so it lands as
   one): each rule moves — never copies — into its owning document,
   duplicates already owned elsewhere are deleted from the consolidation
   document with the owner named, and any rule needing enforcement names
   its gate/pin rather than resting as paper.
5. **Remove and verify.** Delete `fleet-memory-consolidation.md`, this
   plan, and both `process-index.md` entries in the same PR. Verify: no
   rule lost (checklist below ticked line by line against the landed
   consolidation document), no rule defined twice (grep each rule's key
   phrase across `docs/agents/`), index lists exactly the surviving
   process documents, Policy Gate and pin suite green.

## Section-to-owner map

| Consolidation section | Owning document(s) | Combine action |
|---|---|---|
| 1. Fleet goal (singularity, done-definition, specialization/generalization) | `engineering-process.md`; platform statement cross-checked against `../supra/suprahub.md` | Fold in once; delete any restatement already in `suprahub.md` rather than duplicating counts/ownership |
| 2. Platform model (hubs, substrate/shared, capability homes, off-DO, doors/MCP, deprecation, model port, defaults/context) | `../supra/suprahub.md` and capability docs for platform facts; `engineering-process.md` for build rules; `deprecation-process.md` for deprecate-then-archive | Platform facts stay in `docs/supra/` (verify live, never restate from memory); only process rules land in `docs/agents/` |
| 3. Regression first | `regression-discipline.md` | Fold in; RCA/fix-first already owned there if present |
| 3. Discuss shape, explicit go, audit ≠ go-ahead | `docs/operations/operating-model.md`, `agent-execution-checklist.md` | Fold in once, checklist points to it |
| 3. Small work one issue/one PR, no placeholder, docs ride with code | `gitops.md` | Fold in; title-scope/diff rule stays with Policy Gate |
| 3. Issues (ask first, no duplicates, native type, lane label) | `gitops.md` | Fold in; verify native-type read-back rule present |
| 3. Pull requests (draft-then-ready, auto-merge, labels replace, body lines) | `gitops.md` | Fold in; body requirements must match Policy Gate exactly |
| 3. Pins follow design, fix own change | `gitops.md` §7 pin rule + suprahub-SW-23 in `../supra/supraway.md` | No new authority; confirm gate enforcement (Policy Gate check (n)) is the named mechanism |
| 3. Verification before claims, stale-tree, read-back | `agent-execution-checklist.md`, `repository-reconnaissance.md` | Fold in; stale-tree overlay warning kept verbatim in substance |
| 3. Coordination (Slack posts, merge-first, MERGE WINDOW/CLEAR, rebase route) | `docs/operations/operating-model.md` for fleet protocol; `gitops.md` for merge-queue mechanics; suprahub-SW-11/SW-20 already document releasing/coordination | Fold in once; do not restate SW-11/SW-20 |
| 3. Always latest, no hashes to user | `gitops.md` (rebase) + `agent-execution-checklist.md` (reporting) | Split by domain, defined once each |
| 3. Honest status (purpose-first, yes/no first, queued ≠ done) | `agent-execution-checklist.md` | Fold in |
| 3. Scheduled tasks, quota | `governance-checklist.md` | Fold in; pause-only-on-quota rule explicit |
| 3. Trading honesty (paper-first, tenant/broker/user, coded status) | Domain home outside `docs/agents/` (broker/trading docs); only the authorization boundary in `authorization-and-external-actions.md` | Flag at review: process index admits process definitions only — do not park domain rules in `docs/agents/` |
| 4. Consolidation procedure | `documentation-promotion.md` (generalized: temporary working doc → review → combine → remove) | Generalize once so the next consolidation reuses it; then this section dies with the temporary documents |

## Combine PR checklist

- [ ] Consolidation document verified on `main`; fleet note posted;
      every lane update landed or explicitly waived by the user.
- [ ] Contradictions resolved against user rulings, decisions recorded
      in `process-decisions.md` where a ruling was needed.
- [ ] Each section above ticked against the landed text; every rule
      moved, owned, or raised — none dropped, none duplicated.
- [ ] `fleet-memory-consolidation.md`, this plan, and both index
      entries removed; `process-index.md` lists only surviving docs.
- [ ] Fresh `MERGE WINDOW` before the merge round, `CLEAR` after;
      completion post in `#agentic-org` naming the combine PR.
- [ ] PR body: full issue reference, no closing keyword,
      `Out of scope:` / `Reuse class:` / `Dependencies:` / Risk /
      Impact lines, `auto-merge` + `lane:clo-arsi` labels (complete
      label set in one write), draft-then-ready.

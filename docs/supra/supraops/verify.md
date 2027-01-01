# SupraOps — Verify Phase

## 0. Document control

| Field                 | Value                                             |
| --------------------- | ------------------------------------------------- |
| Capability            | SupraOps                                          |
| Document type         | Verify phase design and process                   |
| Capability definition | `docs/supra/supraops.md`                          |
| Solution design       | `docs/architecture/solution/supraops-solution.md` |
| Implementation plan   | `docs/plans/supraops-plan.md`                     |
| Index                 | `docs/supra/supraops/index.md`                    |

### 0.1 Table of contents

1. Purpose
2. Verification detail
3. Duplicate and superseded pull requests
4. Zero-approval closure
5. Harvest self-close
6. Classifier and absorption clauses (migrated, )
7. Mechanism completion
8. Pre-merge review gate (owner direction 2026-12-30)
9. Executive summary
10. How to read this document
1. Policy Gate — Automated
2. SupraOps QA — Automated
3. Conformance Census — Automated Ratchet
4. Enrollment — Automated
5. Branch Ruleset — Automated
6. Superseded Closure — Automated/Partial
7. Reviewer Judgment — Not Automated
8. Target State — Future Architecture
9. Duty Review — Shared Standard, Daily Rotation
20. Drift control
21. Approval workflow
22. GitOps modularization audit (owner 2026-12-31)
23. Changelog

## 1. Purpose

Closure verification and pre-merge approval criteria are defined here,
once. Other documents point here and do not restate these rules.

## 2. Verification detail

Closure verification is defined here, once. Other documents (gitops, process index, anti-work-loss) point here and do not restate these rules.

## 3. Duplicate and superseded pull requests

When the same change lands on `main` through another PR first (parallel lanes, §6 claim rule notwithstanding):

1. **Verify the landed change actually covers your PR's scope** — run the verification guardrail:

```bash
PYTHONPATH=scripts/ci python3 -m pr_closure <branch>
# or: scripts/ci/verify-superseded.sh <branch>
```

Do not assume equivalence from the title or issue association alone. 2. **Diff-before-close enforcement (§24)**: If `pr_closure` reports unmerged functional files against `origin/main`, **you cannot close the PR**. You must either:

- Merge latest `origin/main` into the same branch to preserve and merge the remaining delta, or
- Carve out the unique changes into a distinct follow-up issue and branch before closing.

3. Only close your PR as superseded once `pr_closure` confirms zero unmerged functional diff, or successor-proof verification passes against the merged successor, carrying that verification evidence and linking the landed PR in the closure comment.
4. Reconcile the issue from the landed PR (completion report, checklist state).
5. **Make the retirement automatic — declare `Supersedes #<old PR>`.**
   The successor PR body carries a structured declaration line,
   `Supersedes #<old PR>` (one per superseded PR; the sentence-start
   list form `Supersedes #a/#b/#c (reason)` is also parsed, as merged
   successors wrote it and a line-start-only parser silently dropped
   the declaration). Automation in
   `.github/workflows/pr-closed.yml` does the rest, with no manual per-PR
   decision in the normal path:

- At successor open/reopen/edit, the `label-superseded` job labels each
  declared old PR `superseded`. The label is a claim, not proof.
- On successor merge, the `close-superseded` job runs successor-proof
  verification (`PYTHONPATH=scripts/ci python3 -m pr_closure --successor-proof`):
  both PRs must reference the same issue (closing/refs keyword or title
  `(#N)`; bare `#N` mentions do not count), the successor must be
  merged (with a named `successor_merge_commit`; merged without one
  fails closed), and **every functional file the old PR changed must
  carry named successor merge-tree absorption evidence** — `identical`
  (old-head blob equals the blob in the successor's merge-commit
  tree), `moved` (blob at a named different merge-tree path),
  `deleted` (present at old base, absent in the merge tree),
  `successor-evolved` (shared file evolved past the old-head blob in
  the successor merge tree, but **every substantive old-delta hunk —
  old head vs old base, added lines present and removed lines absent —
  is covered** in the merge-tree union, with hunks/delta-lines
  covered == total named; one uncovered hunk is unabsorbed), or
  `obsolete` (structured
  `Obsolete-Evidence: path=… proposed-by=@… equivalence=…` claim);
  old-only docs/changelog files are a named allowance. A successor
  changed-file subset alone is not proof — the successor may have
  touched the same file while dropping the old delta — so an
  unabsorbed functional file fails closed. Absorption is judged at
  the successor merge, never against current main: post-merge main
  edits/import rewires do not un-absorb a carried file (the
  // simulation failure), and a file that only
  reached main later was not absorbed by this successor. Security/money paths need
  equivalence approved by someone other than the proposer for
  `deleted`/`obsolete` (claim comment author = approver ≠ proposer). Classifier clauses (`scripts/ci/pr_closure/classify*.py`, CAIO
  mapping): import-only delta judged by symbol — `obsolete-import`
  (added-import symbols absent/unused in the merge tree) or
  `import-rewire` (imported there from any specifier);
  used-but-not-imported FAILS. Evolved v2 strips comment-only lines,
  judges removed lines multiplicity-aware vs old base and import
  hunks by symbol; `census-evolved` needs the same key in the merge
  tree (value may differ, absent key FAILS); same-site needs a
  unique context anchor plus removed lines absent. Large PRs read
  patches from paginated pulls/files and content via the git blob
  API (compare 300-file / contents 1MB caps never truncate proof).
  Security/money `obsolete-import` needs the approved equivalence
  claim like `deleted`/`obsolete`; mixed obsolete+rewire classifies
  as `obsolete-import` (any absent symbol trips the gate, incl.
  checkout/monetization/cfpay/paid/charge paths), the proposer must
  be authenticated by their own `Obsolete-Proposal: path=…
equivalence=…` comment (free-text `proposed-by=` proves nothing),
  census keys are full parsed keys (tuple both elements, count
  assertions keyed by site+matcher, substring never matches),
  same-site anchors must be adjacent to the delta and unique, and
  patch-null files backfill via compare then blob-text diff.
- **Joint successors** (content landed through several PRs, e.g.
  via + ): declare the set with a structured
  `Joint-Successors: #<a>, #<b>` line in the old PR or a successor
  (or `Supersedes #<old> jointly with #<other>`), and the bundle
  (`PYTHONPATH=scripts/ci python3 -m pr_closure bundle <old> <a>,<b> <out>`) proves absorption
  as the **union** over every successor's merge tree — per file, and
  per old-delta hunk for `successor-evolved`. Fail closed: **any**
  joint successor unmerged or without a merge commit, any declared
  joint member missing from the bundle, or any successor without a
  declaration fails the whole proof; a partial union never closes
  the old PR, and unabsorbed delta is never force-closed. The
  declaration may sit on its own line or after sentence punctuation
  (`Superseded by merged . Joint-Successors: , `);
  prose without the colon never counts, and the joint set must name
  every PR that absorbed part of the old delta — an incomplete set
  is a wrong declaration, corrected on the old PR, never by
  weakening the verifier. Deletion-only old delta is absorbed when
  a merged successor also deleted the path (absent in its merge
  tree and current main); generated/evolving outputs
  (`.generated.` paths, externalized in `config/ci/pr-closure.json`
  allowance) do not block closure — their source/generator delta
  is judged on its own path.
- On PASS it posts the proof bundle comment (successor PR, file-set
  comparison, verifier output, `superseded-proof` marker), labels,
  auto-closes the old PR, and deletes its branch.
- On mismatch (unabsorbed functional delta, issue mismatch, missing
  declaration, unmerged successor) it alerts on the old PR and does
  **not** close it —
  harvest the old-only delta or fix the declaration. The bundle
  builder passes JSON through files, never argv/env — a large old PR overflowed `MAX_ARG_STRLEN` via
  `jq --argjson` and crashed `close-superseded` silently; a
  bundle-builder failure must fail closed with a held alert.
- Rejected work (delta intentionally discarded, e.g. owner order;
  no successor, no absorption) closes via a structured
  `Closure-Disposition: rejected reason=<why>` comment authored by
  a repo MEMBER/OWNER/COLLABORATOR other than the PR author, verified by
  `python3 -m pr_closure --closure-disposition` in the watchdog.
  **No collaborator wait (owner directive 2026-12-26):** the owning
  lane creates the successor/superseding PR itself, verifies it
  itself, and closes its own superseded PR itself. When the merged
  successor is named (`reason=superseded-by-...`), the PR author may
  author that disposition themselves; plain self-approval without a
  named merged successor still fails. No lane waits on another
  collaborator's approval to close its own superseded PRs.
  The proof/disposition path is not gated on any label. A label or
  an unstructured comment never lets a rejected closure stand.
- Manual closure is not a path (owner 2026-12-26): GitHub write
  access includes Close, so a lane can click it, but an unproven
  closure cannot stay closed. The watchdog (mode=watchdog) and
  hourly sweep (mode=sweep) run the one verdict core
  (`pr_closure.workflow_watchdog.evaluate_closure`): zero-diff,
  else successor proof against the merged successor, else
  structured disposition. Survivor claims and labels (incl.
  `work-harvested`) are ignored; policy
  `config/ci/pr-closure.json` `enforcement.*` (markers, blocked
  label, sweep window/max/page, alert limits, fail_closed,
  label_bypasses=[]) and cadence
  `config/ci/watchdog.json` closed-pr-sweep.cadenceMinutes=60.
  Proof markers bind old PR + successor + head SHA + main SHA
  and expire on head change. FAIL or verifier/API error
  auto-reopens, applies the blocked label, and upserts one
  marker comment naming missing files/reasons.
  The `superseded` label (name externalized in
  `config/ci/pr-closure.json` labels) is predecessor-only,
  applied by the close door after successor merge + proof PASS;
  a successor/survivor declaring `Supersedes #<old>` must not
  carry it — the open/edit guard and hourly sweep remove and
  report mislabelled successors and successor chains >1 by number; reconform the same PR instead of opening a new successor.
- Retroactive case (successor merged before this mechanism, or the
  declaration was added after merge): dispatch `pr-closed.yml` with the
  successor PR number; the replay runs the same verification and
  closure. `Closes #<old PR>` in a successor body is no longer the
  mechanism and must not be used for superseded PRs.
- Generated artifacts in successor proof: a generated file
  in an old PR's delta is absorbed as `generated-evolved` only when
  the proof evidence names its generator and the old-delta hunk
  evidence — proof compares source/generator, never the generated
  artifact itself. Generated proof/output files are gitignored and
  regenerated in CI; committing them as closure evidence is not a
  proof path. Unabsorbed functional delta still fails closed.

6. **Branches take care of themselves.** `delete_branch_on_merge` is ON for this
   repository, so GitHub deletes a merged PR's head branch — never delete it by
   hand. A superseded PR's branch is deleted by the `close-superseded` job
   after proof PASS (or by the watchdog after its own proof PASS).
   Fork PRs are the exception: the base repository cannot delete a fork's branch.
7. **Run the guardrail against a freshly fetched base.** `pr_closure`
   compares the branch against `origin/main`. A stale local `origin/main`
   reports the superseding PR's own files as "unmerged" and refuses the close
   with a message that reads like real work loss. `git fetch origin main` before
   judging; a refusal after a fresh fetch is real and blocks the close.

Never force-merge a colliding duplicate, and never leave a PR open and unexplained once its change is on `main`. Conversely, never blindly close a PR with unmerged code. A dangling PR misstates the state of the work, but a lost delta discards engineering value.

## 4. Zero-approval closure

Superseded closure: zero approval, builder self-close on verifier
PASS, bundle audit record only, discard exceptions fail closed
until harvested/proven absorbed. Structured `Supersedes #<old>`
dispatch posts a verdict per declared old PR. Policy:
`config/ci/pr-closure.json` closure; logic `scripts/ci/pr_closure/`.
Mechanical enforcement: one verdict core
mode=door|watchdog|sweep, policy `enforcement.*`, hourly sweep,
unproven manual close auto-reopens, no label bypass.
Stale-base/composed-delta absorption and historical-lines
absorption are judged in `bundle_mechanical` as described
above; sensitive paths never weakened, remainder fail-closed.
The generated-only watchdog leg reads each change record's path.

## 5. Harvest self-close

Successor creator self-closes a superseded PR: structured
`Superseded by #<successor>` (merged) plus `Harvested: #<issue>`
(or `Residue: #<issue>`) naming the open follow-up issue carrying
genuine unabsorbed delta. Watchdog
(`scripts/ci/pr_closure/workflow_watchdog.py`) verifies merged
successor + open harvest issue mechanically and stays closed; no
collaborator verifier. Fail closed if successor unmerged or
harvest issue closed.

## 6. Classifier and absorption clauses (migrated, )

- Local guardrail flags: `--ignore-changelog` ignores discarded
  changelog fragments from superseded branches when the functional
  changes already merged; `--allow-override` logs an explicit
  warning instead of exiting non-zero (owner-authorized exceptions
  only). Package: `scripts/ci/pr_closure/`, policy
  `config/ci/pr-closure.json`, wrapper
  `scripts/ci/verify-superseded.sh`.
- Mechanical classification, per old functional file and
  only after successor merged + declared + same issue:
  `main-absorbed` (every old-delta hunk covered in current main,
  incl. a census baseline superseded by newer main; evidence names
  the main sha; never mislabelled successor absorption),
  `archived` / `moved-evolved` (path-mirrored `archive/<path>` /
  `.deprecated` candidate or a moved candidate's text covers every
  old-delta hunk, `moved_to` named), and `obsolete-generated`
  (generated evidence record — deterministic record id + mechanical
  facts — plus one `Obsolete-Approval: record=<id>` comment by
  someone other than the old PR author; approver ≠ proposer on
  every path, sensitive security/money paths included; no hand
  per-file claims; the record alone never closes; an approved
  generated record takes precedence over a hand claim for the same
  path). Genuine/unknown delta fails closed, files named, harvest
  path stated. The old delta is judged against the true merge-base
  (compare API), never the current base-branch tip in `base.sha`.
  Same-issue accepts the structured `Related: owner/repo#N` line
  and a title slice suffix `(#N 6c-0)`.
- Classifier detail: every clause surfaces structured
  `absent_symbols`; bare multiline `).toBe(N)` is not a census key
  and exact bare closings are site-keyed, same-site requires the
  same target; patch-null backfill fails closed on unknown
  (unproven-absent, truncated-tree, or empty-content/non-zero-size)
  text; successor renames read only the rename target in the merge
  tree (absent target / unknown rename map fails closed).
- Stale-base/composed-delta absorption:
  historical-blob on main plus evolved current blob, or
  successor-touched added-lines covered in the successor merge
  tree; `bundle_mechanical` proves `main-absorbed` when every
  substantive old added line was present at the same path in
  current main or its ancestor history (first-parent merge diffs)
  and current main evolved to a different blob; never-on-main
  delta and sensitive absent-import outcomes fail closed; sensitive
  paths never weakened, remainder fail-closed.
- Bundle building: JSON payloads pass through files, never
  argv/env; proof comments cap file/evidence lists with counts
  (full evidence in verifier JSON) for GitHub's comment limit;
  blob lookups read recursive trees fetched once per ref (old
  head/base, each merge commit; truncated tree falls back to the
  contents API); joint `deleted` evidence requires absence from
  every successor merge tree; a bundle-builder failure fails
  closed with a held alert, never a silent crash. There is no
  manual dispatch: successor merge, a declaration comment or body
  edit after successors already merged, and the scheduled sweep
  reconciling declared superseded-open PRs are the only triggers,
  all running the same verdict core. PASS closes and
  stayed-closed is re-verified; FAIL stays open with residue
  named on the PR; rerun with a recorded verdict for the same
  successor set and head is idempotent. Nobody dispatches and
  nobody relays a verdict; proof decides.

## 7. Mechanism completion

Mechanism completion: one successor-set resolver serves close, watchdog, preview, and sweep; it seeds from the old PR, joint declarations, and the triggering merged PR, then follows successor bodies and comments to a fixed point and tries the joint union before singleton fallbacks. Absorption is judged over the union of merged successor trees with per-tree multiplicity, successor-touch attribution, evolved/import-rewire classification (including alias, multiline, specifier-resolution, superset long-line, and formatting-rewrap cases), one generated-path predicate with generator/source proof, and `absorbed-by-installation` for config-declared staged files installed at a named target (for example a staged Docker workflow installed as `.github/workflows/ci.yml`); sensitive workflow/Docker targets fail closed on discard. Declaration grammar accepts issue-form headings, bullets, colons, full repository references, plural/list successors, following-line joint lists, and `Installed: <staged> -> <target>`; only the old author, a repo MEMBER/OWNER/COLLABORATOR, or a successor PR's own text can declare. Closure disposition is structured, head-bound, latest-valid-decides, and self-disposition requires a named merged successor plus proof. Cross-source conflicting records fail closed, record and bundle identities exclude volatile main/evidence facts, proof markers carry the full successor set and head, and every missing or exceptional file is named. The planted Python suites under `tests/ci/pr_closure/` plus watchdog replay run in SupraOps QA full verification (`ci-planted`), so the mechanism is proven in CI rather than by manual invocation.

Replay residue mechanisms: a path-mirrored deprecated archive file (`archive/<orig>.deprecated.<ext>`) resolves its original relative imports from the original location, target still required in the successor tree; a long JSON string entry (for example `package.json` `gen`/`gen:all`/`gen:check`) is covered only by the same key in one successor text whose commands are an exact-token, same-operator, in-order superset, never by census key alone; and a mapped generated file whose generator moved after the old PR is proven through the predecessor declared in `config/ci/pr-closure.json` `generated.generator_predecessors` when the current generator was absent at the old head (present at the old head, it is judged alone), with untouched/evolved generator/source inputs and directory sources required present in a successor tree or main.

## 8. Pre-merge review gate (owner direction 2026-12-30)

This section is the checklist only. Review process home:
`docs/agents/roles-and-review.md`. Duty roster home:
`docs/supra/supraone.md` section 5. Those documents define who
reviews, daily rotation, timeout routing, and handover; they are
not restated here. The machine-checkable checklist is the single
registry (`config/ci/pr-approval-criteria.json`) and its generated
table below; fleet members self-check against it before ready. The gate must not block a PR
indefinitely: review is done with agreement, and the routing in
stage 2 is the anti-block mechanism (owner correction
2026-12-30 23:30 EST; timeout 15 minutes, owner
2026-12-31 00:24 EST). The
mechanical checks live in the existing Policy Gate checks
(ae)-(ak) plus SupraOps QA — one conformance mechanism, no new
workflow, no parallel gate. This section is the one home for the
process; gitops, process-index and supraops.md carry pointers
only.

Stages:

1. **Draft.** The PR opens as draft. Mechanical checks run
   (Policy Gate, SupraOps QA, required checks). The auto-merge
   label is stripped and native auto-merge stays disabled until
   PASS; a draft never merges. The label is added only on a PASS
   verdict and stripped otherwise by the same verdict core
   (`labelDecision`); it is never a discovery precondition.
2. **Ready, exact head.** The lane marks the PR ready and names
   the exact head. The reviewer named by
   `docs/agents/roles-and-review.md` reviews that exact head
   before merge against this checklist, on top of the mechanical
   verdicts. The head is frozen under review; the lane does not
   push during review. If no verdict is given within
   `premerge.process.reviewTimeoutMinutes` (owner-set, at most
   `premerge.process.reviewTimeoutMaxMinutes`) of the ready exact head, review routes to the
   existing duty roster in `premerge.process.reviewRoute`:
   lead, then co-lead1, then co-lead2, skipping to the next
   roster reviewer, author excluded
   (`premerge.process.reviewAuthorExcluded`). These are the
   existing agents in the one existing duty mechanism — no new
   alternate mechanism, no invented people; roster roles resolve
   from the existing duty roster.
3. **DEFECTS.** Defects are assigned to the owning lane and fixed
   on the same PR. Any new commit voids the prior verdict; the
   new exact head is re-reviewed. Successor-fix after merge is
   the failure mode this gate exists to prevent.
4. **PASS and merge.** PASS is reviewer agreement on the exact
   head — the reviewer routed by `docs/agents/roles-and-review.md`
   — plus required checks green; only then does the PR
   merge, serially through the merge queue. Timeout never
   auto-PASSes and the proposer is never the approver. Merge is
   GitHub native configuration, not custom code (owner
   2026-12-31): ruleset `protectmain` requires 1 approving
   review (stale approvals dismissed on push, so the approval
   binds the exact head) plus the required checks green, the
   merge queue serializes, and native **Merge when ready**
   (auto-merge) is the entry — enabled on the PASS verdict, it
   waits for required green itself. The custom enqueue
   (`enqueuePullRequest` polling/retry/read-back in
   `scripts/ci/enrollment/queue.mjs`) is retired: commented out
   in place, archived path-mirrored at
   `archive/scripts/ci/enrollment/queue-enqueue.deprecated.mjs`,
   successor named above, nothing deleted. Root cause: the
   verdict's SUCCESS-wins duplicate rule ignored a pending
   required-check rerun, so custom enqueue was refused
   (required check in progress) on a verdict that read green;
   native Merge when ready has no such verdict to get wrong,
   and the verdict core now also reads a pending required rerun
   as pending, never SUCCESS. What remains custom is only what
   GitHub cannot do: the PASS-only auto-merge label, enabling
   native Merge when ready on that PASS verdict
   (`enablePullRequestAutoMerge` with the declared
   `mergeMethod`, read back as an auto-merge request or queue
   entry, job failing loudly otherwise; no-PASS disables any
   stale request so it never rides a new head), and the explicit
   decision summary (`scripts/ci/enrollment/queue.mjs`
   label/pr/branch/sweep modes reconcile the one verdict core;
   policy `enrollment.nativeAutoMerge` in
   `config/ci/enrollment.json`). Native auto-merge is never
   automatic: retiring custom enqueue to a notice/no-op without
   the enablement step left a PASS plus required-green PR open
   with auto-merge null and an empty queue under green enroll
   jobs — that defect class is planted in the generated
   enrollment contract test. The draft-to-ready flip shares the verdict core
   (`scripts/ci/enrollment/verdict.mjs`) driven by
   `enrollment.reviewGate` in `config/ci/enrollment.json`:
   required-green plus the label alone never flips a draft; no
   PASS, a PASS on a stale head, self-approval, or a standing
   changes-requested review skips neutrally (`skip-no-pass`)
   until a non-author PASS on the exact head lands. No
   sequencing wait (owner 2026-12-31 12:56 EST):
   `enrollment.sequence.required` is `false`, so ready
   PASS+green merges first and `skip-sequence` never fires in
   the live config; the sequence mechanism is retained
   parameterized (synthetic-enabled fixtures only) if ever
   re-enabled. Every label/auto-ready/native-merge decision is
   stated verbatim in the job summary (`skip-no-pass` /
   `add-label` / `strip-label` / `enable-native-auto-merge` /
   `disable-native-auto-merge` / `already-queued` /
   `native-queue`), so a green job never reads as enrollment
   without the read-back queue entry or auto-merge request. A PR merged without a prior
   PASS on its exact head is a gate escape: recorded, reason
   named, and the gate fixed — escapes must not create
   successor work.

Risks and mitigations:

| Risk             | Mitigation                                                                                                                                                                                                                                                                                                                                                                                             |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Reviewer bottleneck | Checklist only here; shared standard, daily rotation, and routing are defined in `docs/agents/roles-and-review.md` with roster in `docs/supra/supraone.md` section 5 — not duplicated here. No tier waives PASS. |
| Head churn       | Exact head frozen under review; any new commit voids PASS and triggers re-review of the new head.                                                                                                                                                                                                                                                                                                      |
| Review timeout   | No reviewer verdict within `premerge.process.reviewTimeoutMinutes` (owner-set, at most `premerge.process.reviewTimeoutMaxMinutes`) of ready exact head routes review lead -> co-lead1 -> co-lead2 (`premerge.process.reviewRoute`, existing duty roster, author excluded, existing agents, one mechanism). PASS is reviewer agreement on exact head; timeout never auto-PASSes; proposer is never approver. |
| Duplicate checks | One conformance mechanism: existing Policy Gate + SupraOps QA, CEO single owner; every recurring mechanical defect class becomes one automatic check with a planted bypass fixture.                                                                                                                                                                                                                    |

Review cadence is `premerge.process.reviewCadenceMinutes` in
`config/ci/policy-gate.json`; thresholds and lists for checks
(ae)-(ak) are externalized in the same `premerge` block. The
trusted-base evaluator reads that config from main, so a PR
cannot weaken its own gate.

### 8.1 Approval criteria — full inventory, automation, no drift

## 9. Executive summary

Approval is mechanical checks first, reviewer judgment on top, PASS on exact head plus required checks green, then native Merge when ready serially through the merge queue (ruleset `protectmain`). This markdown document is the requirements source for every check: each criterion below is categorized (conformance, convergence, generation, optimization, maturity, or other), classified mechanical or judgment, and names its mechanism and proof. Code conforms and evolves to meet this document, document first. The JSON registry `config/ci/pr-approval-criteria.json` is generated from the tables below by `scripts/generate/generate-approval-criteria.mjs` for machine consumption and is never the documentation; edit this document, regenerate the registry, and `gen:check` plus Policy check (al) fail any drift between document, registry, and check code. Live proof after merge blocks issue closure, never merge. Census shrink every PR is blocking. WIP 2–3 per lane blocks starting new work, never a ready merge. Removed blockers: verbatim goal every PR, live proof before merge, CLEAR waiting, prose perfection, unrelated-but-improving scope alone.

## 10. How to read this document

Each criterion has a stable number, category, and implementing code/config. **NO CODE** means reviewer judgment today and is a candidate for automation. Blocking means PASS/merge must not proceed; tracked means recorded in existing PR/issue without blocking.

### 8.2 First-submission-ready technology parity

Owner direction 2027-01-01: everybody sets up the same technology
CI actually uses, with versions, setup, and download source named,
before first submission, so the first submission is PASS-ready
instead of discovering the environment through red checks. This
section is the one inventory home; the PASS-ready declaration
template in `docs/agents/roles-and-review.md` points here. No
duplicate technology list is maintained elsewhere.

| Technology | Version CI uses | Setup before first submission | Download source |
|---|---|---|---|
| Node.js | 26 (`.nvmrc`, engines >=26.0.0) | `nvm install` then `nvm use` in the worktree; CI uses actions/setup-node v4 with node-version-file `.nvmrc` | nodejs.org or nvm |
| npm dependencies | `package-lock.json` exact | `npm ci` in the worktree, never reuse a stale checkout node_modules | npm registry via lockfile |
| Python | 3.12 | CI uses actions/setup-python v5 with python-version 3.12; Policy Gate and planted suites run on it | python.org |
| TypeScript | 5.9.3 | Installed by `npm ci`; typecheck through Fast gates | npm registry via lockfile |
| Vitest | ^5.1.2 | Installed by `npm ci`; related tests only on pull requests | npm registry via lockfile |
| Playwright | @playwright/test ^1.66.0, Chromium | `npx playwright install chromium` matching the lockfile; CI caches ~/.cache/ms-playwright by lockfile hash | Playwright CDN via npm package |
| Docker Compose | Runner Docker with compose | `docker compose config --quiet` then build the declared service before submission | docker.com |
| Wrangler | 4.173.1 | Installed by `npm ci`; dry-run only, deployment disabled | npm registry via lockfile |
| Drizzle | drizzle-orm ^0.45.4, drizzle-kit ^0.31.11, drizzle-zod ^0.8.3 | Installed by `npm ci`; drizzle-kit only for schema generation | npm registry via lockfile |
| GitHub Actions | checkout v4, setup-node v4, setup-python v5, cache v4, upload-artifact v4, download-artifact v4, create-github-app-token v3.3.0, dependency-review v4, CodeQL action v4, all SHA-pinned in workflows | Read the workflow pins; never float a version locally that CI pins | github.com/actions |
| Gitleaks | 8.24.2 pinned in `.github/workflows/gitleaks.yml` | Download the pinned release tarball exactly as the workflow does and run `gitleaks version` | github.com/gitleaks/gitleaks releases |
| CodeQL | github/codeql-action v4 SHA-pinned | CI-only analysis; local parity is typecheck plus Policy Gate, never a second local CodeQL setup | github.com/github/codeql-action |

First-submission proof, stated in the PASS-ready declaration:
technology versions match this inventory, `npm ci` completed in the
worktree, generation and drift proof green (`gen:check` including
the approval-criteria registry generated from this document),
Tier 1 full Policy Gate with exact title, body, and labels, and
blast-radius tests for changed modules. A version or setup that
differs from CI is DEFECTS before review, not a discovery during it.

### 8.3 Checklist history and full tracking

Every check ever in the inventory remains listed with its status.
Active mechanical and judgment criteria are the numbered inventory
below. Removed criteria remain listed here with removal reason.
Demoted criteria remain in the inventory as tracked non-blocking.
Converted criteria remain blocking judgment until mechanical
evidence with planted bypass exists, then move to mechanical.
Platform-provided redundant criteria are removed because the
native platform enforces them; removal never weakens census,
generation, security, or closure.

Higher-level grouping: Policy Gate mechanical, SupraOps QA census
and enrollment mechanical, superseded closure mechanical,
reviewer judgment conversion owed, tracked non-blocking, target
state and documentation, duty review and PASS-ready, ownership
and contribution. Category counts: conformance 37,
convergence 37, generation 20,
optimization 13, maturity 20,
other 39. Classification counts: keep-mechanical
101, convert-to-mechanical
38, keep-judgment-blocking
3, demote-tracked
24. Total active 166, blocking
142, tracked
24, removed 35.

One consistent tabulated format governs every checklist table:
higher grouping, category, subcategory, check, requirement,
mechanism, proof, status, and reason. Status tables are active
mechanical, active judgment, tracked demoted, converted, removed,
and platform-redundant. The active inventory below carries the
same fields in its requirement and mechanism columns; removed and
platform-redundant rows remain listed here. No silent deletion.

| Higher grouping | Category | Subcategory | Check | Requirement | Mechanism | Proof | Status | Reason |
|---|---|---|---:|---|---|---|---|---|
| checklist history | other | removed | 11 | (q) no manual pin/census | scripts/supraops/verify/policy_gate/checks/check_q_generation.py + registry.py + | retained inventory proof | removed | duplicate of retained mechanical criterion with same mechanism |
| checklist history | other | removed | 22 | (y) client boundary port | scripts/supraops/verify/policy_gate/checks/check_p_client_boundary.py + registry | retained inventory proof | removed | duplicate of retained mechanical criterion with same mechanism |
| checklist history | other | removed | 24 | (r) manual census strict shrink | scripts/supraops/verify/policy_gate/checks/check_r_mirrored_tests.py + registry. | retained inventory proof | removed | duplicate of retained mechanical criterion with same mechanism |
| checklist history | other | removed | 37 | (ae) lane/owning capability | scripts/supraops/verify/policy_gate/checks/check_ae_identity.py + registry.py +  | retained inventory proof | removed | duplicate of retained mechanical criterion with same mechanism |
| checklist history | other | removed | 44 | (aj) Fixes proof | scripts/supraops/verify/policy_gate/checks/check_aj_consumer_proof.py + registry | retained inventory proof | removed | duplicate of retained mechanical criterion with same mechanism |
| checklist history | other | removed | 68 | doors residue ban, no handDoor category | scripts/supraops/verify/policy_gate/checks/check_ag_doors_ban.py + registry.py + | retained inventory proof | removed | duplicate of target-state generated-surface criterion retained |
| checklist history | other | platform-redundant | 74 | required checks by name | scripts/ci/enrollment/verdict.mjs + queue.mjs (label/summary/native-queue notice | retained inventory proof | platform-redundant | platform-provided redundant: native ruleset, merge queue, or required check enforces it |
| checklist history | other | platform-redundant | 76 | APPROVED exact head | scripts/ci/enrollment/verdict.mjs + queue.mjs (label/summary/native-queue notice | retained inventory proof | platform-redundant | platform-provided redundant: native ruleset, merge queue, or required check enforces it |
| checklist history | other | platform-redundant | 79 | skip-no-pass neutral | scripts/ci/enrollment/verdict.mjs + queue.mjs (label/summary/native-queue notice | retained inventory proof | platform-redundant | platform-provided redundant: native ruleset, merge queue, or required check enforces it |
| checklist history | other | platform-redundant | 82 | SQUASH merge queue (native) | GitHub native configuration: ruleset protectmain (1 approving review + required  | retained inventory proof | platform-redundant | platform-provided redundant: native ruleset, merge queue, or required check enforces it |
| checklist history | other | platform-redundant | 84 | native Merge when ready replaces custom enqueue | GitHub native configuration: ruleset protectmain (1 approving review + required  | retained inventory proof | platform-redundant | platform-provided redundant: native ruleset, merge queue, or required check enforces it |
| checklist history | other | platform-redundant | 86 | 1 approving review | GitHub ruleset protectmain (settings, no repo code) + config/ci/quality-gates.js | retained inventory proof | platform-redundant | platform-provided redundant: native ruleset, merge queue, or required check enforces it |
| checklist history | other | platform-redundant | 87 | stale approval dismissed | GitHub ruleset protectmain (settings, no repo code) + config/ci/quality-gates.js | retained inventory proof | platform-redundant | platform-provided redundant: native ruleset, merge queue, or required check enforces it |
| checklist history | other | platform-redundant | 88 | linear history | GitHub ruleset protectmain (settings, no repo code) + config/ci/quality-gates.js | retained inventory proof | platform-redundant | platform-provided redundant: native ruleset, merge queue, or required check enforces it |
| checklist history | other | platform-redundant | 89 | deletion blocked | GitHub ruleset protectmain (settings, no repo code) + config/ci/quality-gates.js | retained inventory proof | platform-redundant | platform-provided redundant: native ruleset, merge queue, or required check enforces it |
| checklist history | other | platform-redundant | 90 | non-fast-forward blocked | GitHub ruleset protectmain (settings, no repo code) + config/ci/quality-gates.js | retained inventory proof | platform-redundant | platform-provided redundant: native ruleset, merge queue, or required check enforces it |
| checklist history | other | platform-redundant | 91 | merge queue ALLGREEN | GitHub ruleset protectmain (settings, no repo code) + config/ci/quality-gates.js | retained inventory proof | platform-redundant | platform-provided redundant: native ruleset, merge queue, or required check enforces it |
| checklist history | other | platform-redundant | 92 | Load Active Environment | GitHub ruleset protectmain (settings, no repo code) + config/ci/quality-gates.js | retained inventory proof | platform-redundant | platform-provided redundant: native ruleset, merge queue, or required check enforces it |
| checklist history | other | platform-redundant | 93 | Test & Build | GitHub ruleset protectmain (settings, no repo code) + config/ci/quality-gates.js | retained inventory proof | platform-redundant | platform-provided redundant: native ruleset, merge queue, or required check enforces it |
| checklist history | other | platform-redundant | 94 | Policy Gate | GitHub ruleset protectmain (settings, no repo code) + config/ci/quality-gates.js | retained inventory proof | platform-redundant | platform-provided redundant: native ruleset, merge queue, or required check enforces it |
| checklist history | other | platform-redundant | 95 | Gitleaks | GitHub ruleset protectmain (settings, no repo code) + config/ci/quality-gates.js | retained inventory proof | platform-redundant | platform-provided redundant: native ruleset, merge queue, or required check enforces it |
| checklist history | other | platform-redundant | 96 | Analyze CodeQL | GitHub ruleset protectmain (settings, no repo code) + config/ci/quality-gates.js | retained inventory proof | platform-redundant | platform-provided redundant: native ruleset, merge queue, or required check enforces it |
| checklist history | other | platform-redundant | 97 | SupraOps QA | GitHub ruleset protectmain (settings, no repo code) + config/ci/quality-gates.js | retained inventory proof | platform-redundant | platform-provided redundant: native ruleset, merge queue, or required check enforces it |
| checklist history | other | platform-redundant | 98 | Fast gates | GitHub ruleset protectmain (settings, no repo code) + config/ci/quality-gates.js | retained inventory proof | platform-redundant | platform-provided redundant: native ruleset, merge queue, or required check enforces it |
| checklist history | other | removed | 132 | duty routing 15m | NO CODE — reviewer judgment, docs/supra/supraops/verify.md + docs/agents/gitops. | retained inventory proof | removed | duplicate of duty process and PASS-ready criteria retained |
| checklist history | other | removed | 151 | PASS+green merges first, no sequencing wait | NO CODE — reviewer judgment, docs/supra/supraops/verify.md + docs/agents/gitops. | retained inventory proof | removed | duplicate of duty process and PASS-ready criteria retained |
| checklist history | other | removed | 155 | one gateway only, no doors | scripts/supraops/verify/policy_gate/checks/check_ag_doors_ban.py + registry.py + | retained inventory proof | removed | duplicate of target-state generated-surface criterion retained |
| checklist history | other | removed | 162 | all capability surfaces generated, no hand surface | scripts/supraops/verify/policy_gate/checks/check_u_manual_surface.py + check_ai_ | retained inventory proof | removed | duplicate of target-state generated-surface criterion retained |
| checklist history | other | removed | 163 | every issue/PR updates owning capability documentation same PR | scripts/supraops/verify/policy_gate/checks/check_o_doc_sync.py + check_e_docs_sc | retained inventory proof | removed | duplicate of retained mechanical criterion with same mechanism |
| checklist history | other | removed | 166 | documentation/code sync, gen:check drift fails | config/full-verification.json gen-check + check_al_criteria_registry.py | retained inventory proof | removed | duplicate of retained mechanical criterion with same mechanism |
| checklist history | other | platform-redundant | 178 | machine-checkable checklist shared with the fleet: one registry is the single source, mechanical criteria automated in Policy Gate/QA, generation drift fails | check_al_criteria_registry.py + scripts/generate/generate-approval-criteria.mjs  | retained inventory proof | platform-redundant | platform-provided redundant: native ruleset, merge queue, or required check enforces it |
| checklist history | other | removed | 180 | proposer is never approver, including the duty reviewer: own work routes to the next roster reviewer | scripts/ci/enrollment/verdict.mjs authorExcluded + config/ci/enrollment.json rev | retained inventory proof | removed | duplicate of duty process and PASS-ready criteria retained |
| checklist history | other | removed | 181 | 15-minute timeout: no verdict on a ready exact head routes lead to co-lead1 to co-lead2, author excluded, never auto-PASS, gate never blocks indefinitely | config/ci/policy-gate.json premerge.process.reviewTimeoutMinutes/reviewRoute/rev | retained inventory proof | removed | duplicate of duty process and PASS-ready criteria retained |
| checklist history | other | removed | 186 | PASS-ready only when required checks are green by name on exact head, no failing/cancelled/in-progress required check, and PR is mergeable | protectmain required checks + scripts/ci/enrollment/verdict.mjs required-green e | retained inventory proof | removed | duplicate of duty process and PASS-ready criteria retained |
| checklist history | other | removed | 188 | PASS-ready census shrink proven by baseline in diff and truthful recomputed census claims, no census increase | archive-census.mjs + check_af_census.py + pr-preflight.mjs check (r) | retained inventory proof | removed | duplicate of duty process and PASS-ready criteria retained |

<!-- BEGIN approval-criteria requirements (this markdown is the source; config/ci/pr-approval-criteria.json is generated from it by scripts/generate/generate-approval-criteria.mjs) -->

## 1. Policy Gate — Mechanical Blocking

Subtotal: 43 criteria. Duplicate/platform rows deleted in criteria reduction; every remaining row maps to a Policy Gate mechanism, including (al) registry drift.

| # | Criterion | Implementing code / config |
|---:|---|---|
| 1 | (a) linked issue | `scripts/supraops/verify/policy_gate/checks/check_a_linked_issue.py + registry.py + config/ci/policy-gate.json; category: keep-mechanical, blocking; check: conformance` |
| 2 | (b) lane label | `scripts/supraops/verify/policy_gate/checks/check_b_lane_label.py + registry.py + config/ci/policy-gate.json; category: keep-mechanical, blocking; check: conformance` |
| 3 | (c) agent hashtag | `scripts/supraops/verify/policy_gate/checks/check_c_agent_hashtag.py + registry.py + config/ci/policy-gate.json; category: keep-mechanical, blocking; check: conformance` |
| 4 | (x) Product SupraHub | `scripts/supraops/verify/policy_gate/checks/check_x_product_name.py + registry.py + config/ci/policy-gate.json; category: keep-mechanical, blocking; check: conformance` |
| 5 | (h) process documentation | `scripts/supraops/verify/policy_gate/checks/check_h_process_documentation.py + registry.py + config/ci/policy-gate.json; category: keep-mechanical, blocking; check: maturity` |
| 6 | (k) out-of-scope sub-issues | `scripts/supraops/verify/policy_gate/checks/check_k_out_of_scope.py + registry.py + config/ci/policy-gate.json; category: keep-mechanical, blocking; check: conformance` |
| 7 | (l) reuse/dependencies | `scripts/supraops/verify/policy_gate/checks/check_l_reuse_dependencies.py + registry.py + config/ci/policy-gate.json; category: keep-mechanical, blocking; check: conformance` |
| 8 | (o) doc-sync owner | `scripts/supraops/verify/policy_gate/checks/check_o_doc_sync.py + registry.py + config/ci/policy-gate.json; category: keep-mechanical, blocking; check: maturity` |
| 9 | (o) duplicate stamp | `scripts/supraops/verify/policy_gate/checks/check_o_doc_sync.py + registry.py + config/ci/policy-gate.json; category: keep-mechanical, blocking; check: convergence` |
| 10 | (q) generation declaration | `scripts/supraops/verify/policy_gate/checks/check_q_generation.py + registry.py + config/ci/policy-gate.json; category: keep-mechanical, blocking; check: generation` |
| 11 | (d) changelog fragment | `scripts/supraops/verify/policy_gate/checks/check_d_changelog.py + registry.py + config/ci/policy-gate.json; category: keep-mechanical, blocking; check: conformance` |
| 12 | (e) docs scope | `scripts/supraops/verify/policy_gate/checks/check_e_docs_scope.py + registry.py + config/ci/policy-gate.json; category: keep-mechanical, blocking; check: conformance` |
| 13 | (f) stale base | `scripts/supraops/verify/policy_gate/checks/check_f_stale_base.py + registry.py + config/ci/policy-gate.json; category: keep-mechanical, blocking; check: conformance` |
| 14 | (g) superseded no-op | `scripts/supraops/verify/policy_gate/checks/check_g_superseded.py + registry.py + config/ci/policy-gate.json; category: keep-mechanical, blocking; check: convergence` |
| 15 | (i) no deletion without archive/successor | `scripts/supraops/verify/policy_gate/checks/check_i_no_deletion.py + registry.py + config/ci/policy-gate.json; category: keep-mechanical, blocking; check: convergence` |
| 16 | (j) deprecation rename | `scripts/supraops/verify/policy_gate/checks/check_j_deprecation.py + registry.py + config/ci/policy-gate.json; category: keep-mechanical, blocking; check: conformance` |
| 17 | (j) archive path-mirror | `scripts/supraops/verify/policy_gate/checks/check_j_deprecation.py + registry.py + config/ci/policy-gate.json; category: keep-mechanical, blocking; check: convergence` |
| 18 | (m) AOP | `scripts/supraops/verify/policy_gate/checks/check_m_aop.py + registry.py + config/ci/policy-gate.json; category: keep-mechanical, blocking; check: conformance` |
| 19 | (n) pin discipline | `scripts/supraops/verify/policy_gate/checks/check_n_pin_discipline.py + registry.py + config/ci/policy-gate.json; category: keep-mechanical, blocking; check: conformance` |
| 20 | (p) client boundary | `scripts/supraops/verify/policy_gate/checks/check_p_client_boundary.py + registry.py + config/ci/policy-gate.json; category: keep-mechanical, blocking; check: conformance` |
| 21 | (r) mirrored tests | `scripts/supraops/verify/policy_gate/checks/check_r_mirrored_tests.py + registry.py + config/ci/policy-gate.json; category: keep-mechanical, blocking; check: generation` |
| 22 | (s) DO growth | `scripts/supraops/verify/policy_gate/checks/check_s_do_growth.py + registry.py + config/ci/policy-gate.json; category: keep-mechanical, blocking; check: conformance` |
| 23 | (t) root layout | `scripts/supraops/verify/policy_gate/checks/check_t_root_layout.py + registry.py + config/ci/policy-gate.json; category: keep-mechanical, blocking; check: conformance` |
| 24 | (u) manual surface | `scripts/supraops/verify/policy_gate/checks/check_u_manual_surface.py + registry.py + config/ci/policy-gate.json; category: keep-mechanical, blocking; check: conformance` |
| 25 | (u) definition validator | `scripts/supraops/verify/policy_gate/checks/check_u_manual_surface.py + registry.py + config/ci/policy-gate.json; category: keep-mechanical, blocking; check: generation` |
| 26 | (v) register-tool | `scripts/supraops/verify/policy_gate/checks/check_v_register_tool.py + registry.py + config/ci/policy-gate.json; category: keep-mechanical, blocking; check: conformance` |
| 27 | (w) residency | `scripts/supraops/verify/policy_gate/checks/check_w_residency.py + registry.py + config/ci/policy-gate.json; category: keep-mechanical, blocking; check: conformance` |
| 28 | (z) archive convergence | `scripts/supraops/verify/policy_gate/checks/check_z_archive_convergence.py + registry.py + config/ci/policy-gate.json; category: keep-mechanical, blocking; check: convergence` |
| 29 | (aa) duplicate home | `scripts/supraops/verify/policy_gate/checks/check_aa_duplicate_home.py + registry.py + config/ci/policy-gate.json; category: keep-mechanical, blocking; check: convergence` |
| 30 | (ab) owner reviews | `scripts/supraops/verify/policy_gate/checks/check_ab_owner_reviews.py + registry.py + config/ci/policy-gate.json; category: keep-mechanical, blocking; check: conformance` |
| 31 | (ac) standards allow/block | `scripts/supraops/verify/policy_gate/checks/check_ac_standards.py + registry.py + config/ci/policy-gate.json; category: keep-mechanical, blocking; check: maturity` |
| 32 | (ad) PR scope boundary | `scripts/supraops/verify/policy_gate/checks/check_ad_pr_scope.py + registry.py + config/ci/policy-gate.json; category: keep-mechanical, blocking; check: conformance` |
| 33 | (ae) identity/title | `scripts/supraops/verify/policy_gate/checks/check_ae_identity.py + registry.py + config/ci/policy-gate.json; category: keep-mechanical, blocking; check: conformance` |
| 34 | (af) census claim recomputed | `scripts/supraops/verify/policy_gate/checks/check_af_census_claim.py + registry.py + config/ci/policy-gate.json; category: keep-mechanical, blocking; check: convergence` |
| 35 | (af) census shrink-only | `scripts/supraops/verify/policy_gate/checks/check_af_census_claim.py + registry.py + config/ci/policy-gate.json; category: keep-mechanical, blocking; check: convergence` |
| 36 | (ag) doors ban | `scripts/supraops/verify/policy_gate/checks/check_ag_doors_ban.py + registry.py + config/ci/policy-gate.json; category: keep-mechanical, blocking; check: conformance` |
| 37 | (ah) near-duplicate diff | `scripts/supraops/verify/policy_gate/checks/check_ah_duplicate_diff.py + registry.py + config/ci/policy-gate.json; category: keep-mechanical, blocking; check: convergence` |
| 38 | (ai) generated generator proof | `scripts/supraops/verify/policy_gate/checks/check_ai_generated_proof.py + registry.py + config/ci/policy-gate.json; category: keep-mechanical, blocking; check: generation` |
| 39 | (aj) consumer proof | `scripts/supraops/verify/policy_gate/checks/check_aj_consumer_proof.py + registry.py + config/ci/policy-gate.json; category: keep-mechanical, blocking; check: maturity` |
| 40 | (ak) no new DO | `scripts/supraops/verify/policy_gate/checks/check_ak_architecture.py + registry.py + config/ci/policy-gate.json; category: keep-mechanical, blocking; check: conformance` |
| 41 | (ak) no SupraRes adapter | `scripts/supraops/verify/policy_gate/checks/check_ak_architecture.py + registry.py + config/ci/policy-gate.json; category: keep-mechanical, blocking; check: conformance` |
| 42 | (ak) provider/broker home | `scripts/supraops/verify/policy_gate/checks/check_ak_architecture.py + registry.py + config/ci/policy-gate.json; category: keep-mechanical, blocking; check: conformance` |
| 43 | (al) criteria registry drift | `scripts/supraops/verify/policy_gate/checks/check_al_criteria_registry.py + registry.py + config/ci/pr-approval-criteria.json + scripts/generate/generate-approval-criteria.mjs (gen:check); category: keep-mechanical, blocking; check: generation` |

## 2. SupraOps QA, Census and Enrollment — Mechanical Blocking

Subtotal: 32 criteria. Full-verification steps, census ratchet and enrollment verdict; branch-ruleset platform rows deleted as GitHub-native duplicates.

| # | Criterion | Implementing code / config |
|---:|---|---|
| 44 | policy | `config/full-verification.json + scripts/ci/full-verification.mjs; category: keep-mechanical, blocking; check: conformance` |
| 45 | format | `config/full-verification.json + scripts/ci/full-verification.mjs; category: keep-mechanical, blocking; check: other` |
| 46 | typecheck | `config/full-verification.json + scripts/ci/full-verification.mjs; category: keep-mechanical, blocking; check: other` |
| 47 | related-tests | `config/full-verification.json + scripts/ci/full-verification.mjs; category: keep-mechanical, blocking; check: other` |
| 48 | client-graph | `config/full-verification.json + scripts/ci/full-verification.mjs; category: keep-mechanical, blocking; check: other` |
| 49 | gen-check | `config/full-verification.json + scripts/ci/full-verification.mjs; category: keep-mechanical, blocking; check: other` |
| 50 | validator | `config/full-verification.json + scripts/ci/full-verification.mjs; category: keep-mechanical, blocking; check: other` |
| 51 | archive-census | `config/full-verification.json + scripts/ci/full-verification.mjs; category: keep-mechanical, blocking; check: convergence` |
| 52 | pr-preflight | `config/full-verification.json + scripts/ci/full-verification.mjs; category: keep-mechanical, blocking; check: other` |
| 53 | journeys-dry | `config/full-verification.json + scripts/ci/full-verification.mjs; category: keep-mechanical, blocking; check: maturity` |
| 54 | journeys-docker | `config/full-verification.json + scripts/ci/full-verification.mjs; category: keep-mechanical, blocking; check: maturity` |
| 55 | enrollment-sim | `config/full-verification.json + scripts/ci/full-verification.mjs; category: keep-mechanical, blocking; check: optimization` |
| 56 | ci-planted fixtures | `config/full-verification.json + scripts/ci/full-verification.mjs; category: keep-mechanical, blocking; check: other` |
| 57 | successorLess | `scripts/ci/archive-census.mjs + config/ci/conformance-census.json + config/archive-census-baseline.json; category: keep-mechanical, blocking; check: convergence` |
| 58 | unmarked | `scripts/ci/archive-census.mjs + config/ci/conformance-census.json + config/archive-census-baseline.json; category: keep-mechanical, blocking; check: convergence` |
| 59 | missingSuccessor | `scripts/ci/archive-census.mjs + config/ci/conformance-census.json + config/archive-census-baseline.json; category: keep-mechanical, blocking; check: convergence` |
| 60 | deprecatedSuccessor | `scripts/ci/archive-census.mjs + config/ci/conformance-census.json + config/archive-census-baseline.json; category: keep-mechanical, blocking; check: convergence` |
| 61 | duplicateExtra | `scripts/ci/archive-census.mjs + config/ci/conformance-census.json + config/archive-census-baseline.json; category: keep-mechanical, blocking; check: convergence` |
| 62 | archiveEqualsLive | `scripts/ci/archive-census.mjs + config/ci/conformance-census.json + config/archive-census-baseline.json; category: keep-mechanical, blocking; check: convergence` |
| 63 | doubleArchive | `scripts/ci/archive-census.mjs + config/ci/conformance-census.json + config/archive-census-baseline.json; category: keep-mechanical, blocking; check: convergence` |
| 64 | duplicateHome | `scripts/ci/archive-census.mjs + config/ci/conformance-census.json + config/archive-census-baseline.json; category: keep-mechanical, blocking; check: convergence` |
| 65 | nonResident | `scripts/ci/archive-census.mjs + config/ci/conformance-census.json + config/archive-census-baseline.json; category: keep-mechanical, blocking; check: convergence` |
| 66 | manualTest | `scripts/ci/archive-census.mjs + config/ci/conformance-census.json + config/archive-census-baseline.json; category: keep-mechanical, blocking; check: convergence` |
| 67 | baseline regenerated same PR | `scripts/ci/archive-census.mjs + config/ci/conformance-census.json + config/archive-census-baseline.json; category: keep-mechanical, blocking; check: generation` |
| 68 | counts only fall target zero | `scripts/ci/archive-census.mjs + config/ci/conformance-census.json + config/archive-census-baseline.json; category: keep-mechanical, blocking; check: convergence` |
| 69 | missing required fails closed | `scripts/ci/enrollment/verdict.mjs + queue.mjs (label/summary/native-queue notice) + auto-ready.mjs + config/ci/enrollment.json; category: keep-mechanical, blocking; check: optimization` |
| 70 | author excluded | `scripts/ci/enrollment/verdict.mjs + queue.mjs (label/summary/native-queue notice) + auto-ready.mjs + config/ci/enrollment.json; category: keep-mechanical, blocking; check: optimization` |
| 71 | changes-requested blocks | `scripts/ci/enrollment/verdict.mjs + queue.mjs (label/summary/native-queue notice) + auto-ready.mjs + config/ci/enrollment.json; category: keep-mechanical, blocking; check: optimization` |
| 72 | draft flip same verdict | `scripts/ci/enrollment/verdict.mjs + queue.mjs (label/summary/native-queue notice) + auto-ready.mjs + config/ci/enrollment.json; category: keep-mechanical, blocking; check: optimization` |
| 73 | Dependabot excluded | `scripts/ci/enrollment/verdict.mjs + queue.mjs (label/summary/native-queue notice) + auto-ready.mjs + config/ci/enrollment.json; category: keep-mechanical, blocking; check: optimization` |
| 74 | conflict label confirmed | `scripts/ci/enrollment/verdict.mjs + queue.mjs (label/summary/native-queue notice) + auto-ready.mjs + config/ci/enrollment.json; category: keep-mechanical, blocking; check: optimization` |
| 75 | label alone never merges | `scripts/ci/enrollment/verdict.mjs + queue.mjs (label/summary/native-queue notice) + auto-ready.mjs + config/ci/enrollment.json; category: keep-mechanical, blocking; check: optimization` |

## 3. Superseded Closure — Mechanical Blocking

Subtotal: 11 criteria. Closure proof remains blocking; no closure criterion demoted or deleted.

| # | Criterion | Implementing code / config |
|---:|---|---|
| 76 | successor merged first | `scripts/ci/pr_closure/proof.py + workflow_watchdog.py + classify.py; category: keep-mechanical, blocking; check: convergence` |
| 77 | fresh main exact inputs | `scripts/ci/pr_closure/proof.py + workflow_watchdog.py + classify.py; category: keep-mechanical, blocking; check: convergence` |
| 78 | Harvested complete | `scripts/ci/pr_closure/proof.py + workflow_watchdog.py + classify.py; category: keep-mechanical, blocking; check: convergence` |
| 79 | Residue complete | `scripts/ci/pr_closure/proof.py + workflow_watchdog.py + classify.py; category: keep-mechanical, blocking; check: convergence` |
| 80 | joint successors | `scripts/ci/pr_closure/proof.py + workflow_watchdog.py + classify.py; category: keep-mechanical, blocking; check: convergence` |
| 81 | verifier PASS | `scripts/ci/pr_closure/proof.py + workflow_watchdog.py + classify.py; category: keep-mechanical, blocking; check: convergence` |
| 82 | watchdog PASS | `scripts/ci/pr_closure/proof.py + workflow_watchdog.py + classify.py; category: keep-mechanical, blocking; check: convergence` |
| 83 | stayed-closed twice | `scripts/ci/pr_closure/proof.py + workflow_watchdog.py + classify.py; category: keep-mechanical, blocking; check: convergence` |
| 84 | superseded label predecessor only | `scripts/ci/pr_closure/proof.py + workflow_watchdog.py + classify.py; category: keep-mechanical, blocking; check: convergence` |
| 85 | Closes keyword | `scripts/ci/pr_closure/proof.py + workflow_watchdog.py + classify.py; category: keep-mechanical, blocking; check: convergence` |
| 86 | never force-close FAIL | `scripts/ci/pr_closure/proof.py + workflow_watchdog.py + classify.py; category: keep-mechanical, blocking; check: convergence` |

## 4. Reviewer Judgment — Blocking, Conversion Owed

Subtotal: 38 criteria. Conversion candidates: kept blocking judgment where no mechanical check with planted bypass exists yet; conversion owed named per row, never falsely marked mechanical.

| # | Criterion | Implementing code / config |
|---:|---|---|
| 87 | acceptance semantics | `NO CODE — reviewer judgment, docs/supra/supraops/verify.md + docs/agents/gitops.md; conversion to mechanical evidence owed, sole builder CEO-aimp, blocking judgment until planted-bypass check exists; reviewer: CEO/duty roster; category: convert-to-mechanical, blocking; check: other` |
| 88 | consumer actually used | `NO CODE — reviewer judgment, docs/supra/supraops/verify.md + docs/agents/gitops.md; conversion to mechanical evidence owed, sole builder CEO-aimp, blocking judgment until planted-bypass check exists; reviewer: CEO/duty roster; category: convert-to-mechanical, blocking; check: maturity` |
| 89 | blast-radius completeness | `NO CODE — reviewer judgment, docs/supra/supraops/verify.md + docs/agents/gitops.md; conversion to mechanical evidence owed, sole builder CEO-aimp, blocking judgment until planted-bypass check exists; reviewer: CEO/duty roster; category: convert-to-mechanical, blocking; check: other` |
| 90 | journey coverage | `NO CODE — reviewer judgment, docs/supra/supraops/verify.md + docs/agents/gitops.md; conversion to mechanical evidence owed, sole builder CEO-aimp, blocking judgment until planted-bypass check exists; reviewer: CEO/duty roster; category: convert-to-mechanical, blocking; check: maturity` |
| 91 | security semantics | `NO CODE — reviewer judgment, docs/supra/supraops/verify.md + docs/agents/gitops.md; conversion to mechanical evidence owed, sole builder CEO-aimp, blocking judgment until planted-bypass check exists; reviewer: CEO/duty roster; category: convert-to-mechanical, blocking; check: conformance` |
| 92 | permission expansion | `NO CODE — reviewer judgment, docs/supra/supraops/verify.md + docs/agents/gitops.md; conversion to mechanical evidence owed, sole builder CEO-aimp, blocking judgment until planted-bypass check exists; reviewer: CEO/duty roster; category: convert-to-mechanical, blocking; check: conformance` |
| 93 | deterministic authority | `NO CODE — reviewer judgment, docs/supra/supraops/verify.md + docs/agents/gitops.md; conversion to mechanical evidence owed, sole builder CEO-aimp, blocking judgment until planted-bypass check exists; reviewer: CEO/duty roster; category: convert-to-mechanical, blocking; check: other` |
| 94 | correct owning home | `NO CODE — reviewer judgment, docs/supra/supraops/verify.md + docs/agents/gitops.md; conversion to mechanical evidence owed, sole builder CEO-aimp, blocking judgment until planted-bypass check exists; reviewer: CEO/duty roster; category: convert-to-mechanical, blocking; check: other` |
| 95 | semantic duplicate | `NO CODE — reviewer judgment, docs/supra/supraops/verify.md + docs/agents/gitops.md; conversion to mechanical evidence owed, sole builder CEO-aimp, blocking judgment until planted-bypass check exists; reviewer: CEO/duty roster; category: convert-to-mechanical, blocking; check: convergence` |
| 96 | fake generation base64 | `NO CODE — reviewer judgment, docs/supra/supraops/verify.md + docs/agents/gitops.md; conversion to mechanical evidence owed, sole builder CEO-aimp, blocking judgment until planted-bypass check exists; reviewer: CEO/duty roster; category: convert-to-mechanical, blocking; check: generation` |
| 97 | claim truth beyond census | `NO CODE — reviewer judgment, docs/supra/supraops/verify.md + docs/agents/gitops.md; conversion to mechanical evidence owed, sole builder CEO-aimp, blocking judgment until planted-bypass check exists; reviewer: CEO/duty roster; category: convert-to-mechanical, blocking; check: convergence` |
| 98 | hardcoded policy | `NO CODE — reviewer judgment, docs/supra/supraops/verify.md + docs/agents/gitops.md; conversion to mechanical evidence owed, sole builder CEO-aimp, blocking judgment until planted-bypass check exists; reviewer: CEO/duty roster; category: convert-to-mechanical, blocking; check: conformance` |
| 99 | doors architecture law | `NO CODE — reviewer judgment, docs/supra/supraops/verify.md + docs/agents/gitops.md; conversion to mechanical evidence owed, sole builder CEO-aimp, blocking judgment until planted-bypass check exists; reviewer: CEO/duty roster; category: convert-to-mechanical, blocking; check: conformance` |
| 100 | SupraTap provider/broker law | `NO CODE — reviewer judgment, docs/supra/supraops/verify.md + docs/agents/gitops.md; conversion to mechanical evidence owed, sole builder CEO-aimp, blocking judgment until planted-bypass check exists; reviewer: CEO/duty roster; category: convert-to-mechanical, blocking; check: other` |
| 101 | residency law | `NO CODE — reviewer judgment, docs/supra/supraops/verify.md + docs/agents/gitops.md; conversion to mechanical evidence owed, sole builder CEO-aimp, blocking judgment until planted-bypass check exists; reviewer: CEO/duty roster; category: convert-to-mechanical, blocking; check: other` |
| 102 | dual-mode deterministic/agentic | `NO CODE — reviewer judgment, docs/supra/supraops/verify.md + docs/agents/gitops.md; conversion to mechanical evidence owed, sole builder CEO-aimp, blocking judgment until planted-bypass check exists; reviewer: CEO/duty roster; category: convert-to-mechanical, blocking; check: other` |
| 103 | externalized | `NO CODE — reviewer judgment, docs/supra/supraops/verify.md + docs/agents/gitops.md; conversion to mechanical evidence owed, sole builder CEO-aimp, blocking judgment until planted-bypass check exists; reviewer: CEO/duty roster; category: convert-to-mechanical, blocking; check: other` |
| 104 | Docker clean+upgrade | `NO CODE — reviewer judgment, docs/supra/supraops/verify.md + docs/agents/gitops.md; conversion to mechanical evidence owed, sole builder CEO-aimp, blocking judgment until planted-bypass check exists; reviewer: CEO/duty roster; category: convert-to-mechanical, blocking; check: other` |
| 105 | .dockerignore move/rename | `NO CODE — reviewer judgment, docs/supra/supraops/verify.md + docs/agents/gitops.md; conversion to mechanical evidence owed, sole builder CEO-aimp, blocking judgment until planted-bypass check exists; reviewer: CEO/duty roster; category: convert-to-mechanical, blocking; check: other` |
| 106 | seeds one engine | `NO CODE — reviewer judgment, docs/supra/supraops/verify.md + docs/agents/gitops.md; conversion to mechanical evidence owed, sole builder CEO-aimp, blocking judgment until planted-bypass check exists; reviewer: CEO/duty roster; category: convert-to-mechanical, blocking; check: other` |
| 107 | archive never delete outright | `NO CODE — reviewer judgment, docs/supra/supraops/verify.md + docs/agents/gitops.md; conversion to mechanical evidence owed, sole builder CEO-aimp, blocking judgment until planted-bypass check exists; reviewer: CEO/duty roster; category: convert-to-mechanical, blocking; check: convergence` |
| 108 | exact head frozen | `NO CODE — reviewer judgment, docs/supra/supraops/verify.md + docs/agents/gitops.md; conversion to mechanical evidence owed, sole builder CEO-aimp, blocking judgment until planted-bypass check exists; reviewer: CEO/duty roster; category: convert-to-mechanical, blocking; check: other` |
| 109 | head churn voids PASS | `NO CODE — reviewer judgment, docs/supra/supraops/verify.md + docs/agents/gitops.md; conversion to mechanical evidence owed, sole builder CEO-aimp, blocking judgment until planted-bypass check exists; reviewer: CEO/duty roster; category: convert-to-mechanical, blocking; check: other` |
| 110 | proposer not approver | `NO CODE — reviewer judgment, docs/supra/supraops/verify.md + docs/agents/gitops.md; conversion to mechanical evidence owed, sole builder CEO-aimp, blocking judgment until planted-bypass check exists; reviewer: CEO/duty roster; category: convert-to-mechanical, blocking; check: other` |
| 111 | no NLQ surface | `NO CODE — reviewer judgment, docs/supra/supraops/verify.md + docs/agents/gitops.md; conversion to mechanical evidence owed, sole builder CEO-aimp, blocking judgment until planted-bypass check exists; reviewer: CEO/duty roster; category: convert-to-mechanical, blocking; check: other` |
| 112 | no intermediary layer | `NO CODE — reviewer judgment, docs/supra/supraops/verify.md + docs/agents/gitops.md; conversion to mechanical evidence owed, sole builder CEO-aimp, blocking judgment until planted-bypass check exists; reviewer: CEO/duty roster; category: convert-to-mechanical, blocking; check: other` |
| 113 | plan is tracker: done over time, capability evolution, functions/features added | `check_o_doc_sync.py doc-sync fields; tracker completeness reviewer judgment; conversion to mechanical evidence owed, sole builder CEO-aimp, blocking judgment until planted-bypass check exists; reviewer: CEO/duty roster; category: convert-to-mechanical, blocking; check: maturity` |
| 114 | definition/design/verify zero issue/PR refs; issues only in plan sequencing | `check_o_doc_sync.py + reviewer grep proof in PR body; conversion to mechanical evidence owed, sole builder CEO-aimp, blocking judgment until planted-bypass check exists; reviewer: CEO/duty roster; category: convert-to-mechanical, blocking; check: generation` |
| 115 | professional docs: changelog, index, table of contents, numbered headings/subheadings | `check_h_process_documentation.py + reviewer judgment; conversion to mechanical evidence owed, sole builder CEO-aimp, blocking judgment until planted-bypass check exists; reviewer: CEO/duty roster; category: convert-to-mechanical, blocking; check: maturity` |
| 116 | documentation is overarching document defining and directing the solution; documentation updated FIRST, code in sync with documentation | `check_o_doc_sync.py + check_e_docs_scope.py; ordering reviewer judgment; conversion to mechanical evidence owed, sole builder CEO-aimp, blocking judgment until planted-bypass check exists; reviewer: CEO/duty roster; category: convert-to-mechanical, blocking; check: maturity` |
| 117 | documentation defines integration with other capabilities and hubs over API/MCP | `check_o_doc_sync.py; integration reviewer judgment; conversion to mechanical evidence owed, sole builder CEO-aimp, blocking judgment until planted-bypass check exists; reviewer: CEO/duty roster; category: convert-to-mechanical, blocking; check: maturity` |
| 118 | each hub individually deployable; integration API/MCP only, no direct references | `check_u_manual_surface.py + check_ak_escape.py; deployability reviewer judgment; conversion to mechanical evidence owed, sole builder CEO-aimp, blocking judgment until planted-bypass check exists; reviewer: CEO/duty roster; category: convert-to-mechanical, blocking; check: other` |
| 119 | technical improvement leveraging capabilities in code is API-driven, not direct references | `check_u_manual_surface.py + check_ak_escape.py; reviewer judgment; conversion to mechanical evidence owed, sole builder CEO-aimp, blocking judgment until planted-bypass check exists; reviewer: CEO/duty roster; category: convert-to-mechanical, blocking; check: other` |
| 120 | stale documentation corrected in same PR when code changed without documentation in the past | `check_o_doc_sync.py + check_e_docs_scope.py; reviewer judgment; conversion to mechanical evidence owed, sole builder CEO-aimp, blocking judgment until planted-bypass check exists; reviewer: CEO/duty roster; category: convert-to-mechanical, blocking; check: maturity` |
| 121 | documentation created/updated to reflect enablement before implementation; plan tracker records evolution | `check_o_doc_sync.py doc-sync fields; tracker reviewer judgment; conversion to mechanical evidence owed, sole builder CEO-aimp, blocking judgment until planted-bypass check exists; reviewer: CEO/duty roster; category: convert-to-mechanical, blocking; check: maturity` |
| 122 | submitter PASS-ready declaration in PR body or comment names exact head and states submitter has done everything required for review | `docs/agents/roles-and-review.md PASS-ready declaration; declaration reviewer judgment; conversion to mechanical evidence owed, sole builder CEO-aimp, blocking judgment until planted-bypass check exists; reviewer: CEO/duty roster; category: convert-to-mechanical, blocking; check: conformance` |
| 123 | PASS-ready consumer wired and acceptance proven, blast-radius tests and Docker/branch journey evidence supplied by submitter | `check_aj_consumer.py + SupraOps QA related-tests/journeys-docker; consumer reviewer judgment; conversion to mechanical evidence owed, sole builder CEO-aimp, blocking judgment until planted-bypass check exists; reviewer: CEO/duty roster; category: convert-to-mechanical, blocking; check: maturity` |
| 124 | PASS-ready proof plan supplied: post-merge live proof before issue closure, rollback/recovery, and remaining tracked items named | `docs/agents/roles-and-review.md PASS-ready declaration; proof-plan reviewer judgment; conversion to mechanical evidence owed, sole builder CEO-aimp, blocking judgment until planted-bypass check exists; reviewer: CEO/duty roster; category: convert-to-mechanical, blocking; check: convergence` |

## 5. Tracked — Non-Blocking

Subtotal: 24 criteria. Demoted to tracked non-blocking: recorded and reported, never merge-blocking, never waiving census, generation, security or closure.

| # | Criterion | Implementing code / config |
|---:|---|---|
| 125 | doc distinct content | `NO CODE — reviewer judgment, docs/supra/supraops/verify.md + docs/agents/gitops.md; reviewer: CEO/duty roster; category: demote-tracked, tracked; check: other` |
| 126 | same-PR default | `NO CODE — reviewer judgment, docs/supra/supraops/verify.md + docs/agents/gitops.md; reviewer: CEO/duty roster; category: demote-tracked, tracked; check: other` |
| 127 | mechanism priority, never merge blocker | `NO CODE — reviewer judgment, docs/supra/supraops/verify.md + docs/agents/gitops.md; reviewer: CEO/duty roster; category: demote-tracked, tracked; check: optimization` |
| 128 | WIP 2-3/lane | `NO CODE — reviewer judgment, docs/supra/supraops/verify.md + docs/agents/gitops.md; reviewer: CEO/duty roster; category: demote-tracked, tracked; check: optimization` |
| 129 | COBIT cascade | `NO CODE — reviewer judgment, docs/supra/supraops/verify.md + docs/agents/gitops.md; reviewer: CEO/duty roster; category: demote-tracked, tracked; check: other` |
| 130 | benefit/risk/time/resource delta | `NO CODE — reviewer judgment, docs/supra/supraops/verify.md + docs/agents/gitops.md; reviewer: CEO/duty roster; category: demote-tracked, tracked; check: other` |
| 131 | quality attributes | `NO CODE — reviewer judgment, docs/supra/supraops/verify.md + docs/agents/gitops.md; reviewer: CEO/duty roster; category: demote-tracked, tracked; check: other` |
| 132 | grandfather/migration | `NO CODE — reviewer judgment, docs/supra/supraops/verify.md + docs/agents/gitops.md; reviewer: CEO/duty roster; category: demote-tracked, tracked; check: other` |
| 133 | rollback quality | `NO CODE — reviewer judgment, docs/supra/supraops/verify.md + docs/agents/gitops.md; reviewer: CEO/duty roster; category: demote-tracked, tracked; check: other` |
| 134 | reuse/build-vs-adopt | `NO CODE — reviewer judgment, docs/supra/supraops/verify.md + docs/agents/gitops.md; reviewer: CEO/duty roster; category: demote-tracked, tracked; check: other` |
| 135 | gate escape handling | `NO CODE — reviewer judgment, docs/supra/supraops/verify.md + docs/agents/gitops.md; reviewer: CEO/duty roster; category: demote-tracked, tracked; check: other` |
| 136 | post-merge live proof | `NO CODE — reviewer judgment, docs/supra/supraops/verify.md + docs/agents/gitops.md; reviewer: CEO/duty roster; category: demote-tracked, tracked; check: maturity` |
| 137 | §15 issue close | `NO CODE — reviewer judgment, docs/supra/supraops/verify.md + docs/agents/gitops.md; reviewer: CEO/duty roster; category: demote-tracked, tracked; check: other` |
| 138 | modularized | `NO CODE — reviewer judgment, docs/supra/supraops/verify.md + docs/agents/gitops.md; reviewer: CEO/duty roster; category: demote-tracked, tracked; check: other` |
| 139 | parameterized | `NO CODE — reviewer judgment, docs/supra/supraops/verify.md + docs/agents/gitops.md; reviewer: CEO/duty roster; category: demote-tracked, tracked; check: other` |
| 140 | ADD.md intact | `NO CODE — reviewer judgment, docs/supra/supraops/verify.md + docs/agents/gitops.md; reviewer: CEO/duty roster; category: demote-tracked, tracked; check: other` |
| 141 | documentation reflects what the issue enables: capability improved and new product features | `check_o_doc_sync.py doc-sync fields; enablement reviewer judgment; reviewer: CEO/duty roster; category: demote-tracked, tracked; check: maturity` |
| 142 | checklist is the shared standard: every duty-roster reviewer gives PASS/DEFECTS by the same criteria; CEO-aimp is not the sole reviewer or bottleneck | `docs/agents/roles-and-review.md shared checklist standard + config/ci/pr-approval-criteria.json; duty reviewer judgment; reviewer: CEO/duty roster; category: demote-tracked, tracked; check: maturity` |
| 143 | daily rotation: the duty reviewer of the day performs the exact CEO review work — ready exact heads, helpful simple fixes with comment, DEFECTS assigned same PR with ACK, PASS plus green native merge, gate-escape record | `docs/agents/roles-and-review.md review process + docs/supra/supraone.md section 5 duty roster; handover reviewer judgment; reviewer: CEO/duty roster; category: demote-tracked, tracked; check: conformance` |
| 144 | judgment review activities that are not machine-checkable are documented in the shared verify standard with a named duty reviewer, never held in chat or memory only | `docs/agents/roles-and-review.md judgment activities + docs/supra/supraops/verify.md checklist; duty reviewer judgment; reviewer: CEO/duty roster; category: demote-tracked, tracked; check: maturity` |
| 145 | rotation handover with ACK, count, next, and blocker; roster roles externalized in config; fleet self-checks against the shared registry and verify document before ready | `docs/supra/supraone.md section 5 roster/handover + config/ci/policy-gate.json premerge.process; handover reviewer judgment; reviewer: CEO/duty roster; category: demote-tracked, tracked; check: conformance` |
| 146 | submitter self-checked every checklist criterion before PASS-ready, with evidence for each item or named not-applicable reason | `config/ci/pr-approval-criteria.json + docs/supra/supraops/verify.md; self-check evidence reviewer judgment; reviewer: CEO/duty roster; category: demote-tracked, tracked; check: conformance` |
| 147 | PASS-ready only after relevant documentation updated first: capability definition/design/plan tracker reflect enablement/evolution, code in sync, issues only in plan | `check_o_doc_sync.py + check_e_docs_scope.py; documentation-first reviewer judgment; reviewer: CEO/duty roster; category: demote-tracked, tracked; check: generation` |
| 148 | reviewer verifies PASS-ready declaration and evidence and does not do submitter work beyond helpful simple fixes; missing or false PASS-ready declaration is DEFECTS returned to submitter, no PASS | `docs/agents/roles-and-review.md reviewer boundary; false-declaration reviewer judgment; reviewer: CEO/duty roster; category: demote-tracked, tracked; check: conformance` |

## 6. Target State and Documentation — Blocking

Subtotal: 7 criteria. Generated surfaces and documentation-first target state.

| # | Criterion | Implementing code / config |
|---:|---|---|
| 149 | deprecate/archive decided items same PR | `scripts/supraops/verify/policy_gate/checks/check_j_deprecation.py + check_z_archive_convergence.py + registry.py; category: keep-mechanical, blocking; check: convergence` |
| 150 | API generated from single capability definition | `scripts/supraops/verify/policy_gate/checks/check_u_manual_surface.py + check_ai_generated_proof.py + config/full-verification.json gen-check; category: keep-mechanical, blocking; check: generation` |
| 151 | MCP generated from single capability definition | `scripts/supraops/verify/policy_gate/checks/check_u_manual_surface.py + check_ai_generated_proof.py + config/full-verification.json gen-check; category: keep-mechanical, blocking; check: generation` |
| 152 | UI generated from single capability definition | `scripts/supraops/verify/policy_gate/checks/check_u_manual_surface.py + check_ai_generated_proof.py + config/full-verification.json gen-check; category: keep-mechanical, blocking; check: generation` |
| 153 | tests generated from single capability definition | `scripts/supraops/verify/policy_gate/checks/check_u_manual_surface.py + check_ai_generated_proof.py + config/full-verification.json gen-check; category: keep-mechanical, blocking; check: generation` |
| 154 | documentation generated from single capability definition | `scripts/supraops/verify/policy_gate/checks/check_u_manual_surface.py + check_ai_generated_proof.py + config/full-verification.json gen-check; category: keep-mechanical, blocking; check: generation` |
| 155 | every PR updates relevant documentation mandatory; no PR without documentation update | `scripts/supraops/verify/policy_gate/checks/check_o_doc_sync.py + check_e_docs_scope.py; category: keep-mechanical, blocking; check: maturity` |

## 7. Duty Review and PASS-Ready — Blocking

Subtotal: 1 criteria. Shared checklist, duty rotation and submitter PASS-ready declaration.

| # | Criterion | Implementing code / config |
|---:|---|---|
| 156 | PASS only as APPROVED review on exact head plus required checks green; DEFECTS names exact blockers, tracked items do not block, any new commit voids PASS | `scripts/ci/enrollment/verdict.mjs + protectmain stale-approval dismissal and required checks; category: keep-mechanical, blocking; check: optimization` |

## 8. Ownership and Contribution — Nobody Waits on an Owner

Subtotal: 10 criteria. Operating-model home is docs/supra/supraone.md section 1A: ownership is accountability and coordination, never territory or a waiting queue; everybody contributes; deflection without action is a defect; scored merge priority and independent slices.

| # | Criterion | Implementing code / config |
|---:|---|---|
| 157 | no deflection without action: no 'belongs to <lane/role/person>' statement in PR, review or assignment without a fix, a verdict, or a dated next action; deflection is DEFECTS assigned to the deflecting lane, not the lane named | `docs/supra/supraone.md section 1A ownership and contribution; deflection reviewer judgment; reviewer: CEO/duty roster; category: keep-judgment-blocking, blocking; check: conformance` |
| 158 | contribution over waiting: blocked or ready work waiting on an owner over 15 minutes routes to the next duty-roster contributor, author excluded; simple defects fixed helpfully on the same PR with comment; one builder per unit, no duplication or parallel work | `docs/supra/supraone.md section 1A + section 5 duty roster; waiting/routing reviewer judgment; reviewer: CEO/duty roster; category: keep-judgment-blocking, blocking; check: conformance` |
| 159 | scored merge priority and independent slices: enrollment order is (1) PASS-ready green mechanism-unblocking exact head, one named builder, (2) any PASS-ready green exact head smallest and most file-disjoint first, (3) closeness-to-zero tiebreaker only, inside owner-directed completion order; slices file-disjoint, one builder per requirement, shared surfaces generated in CI not hand-edited, census delta gate-computed vs current main, dependencies declared, WIP 2-3 per lane | `docs/supra/supraone.md section 1A rules 9-10; merge-order and slice reviewer judgment; reviewer: CEO/duty roster; category: keep-judgment-blocking, blocking; check: generation` |
| 160 | (am) no noop anywhere in diff: no noop identifier, empty handler, swallowed catch, notice-only success or workflow step succeeding without acting; legitimate default callback/test stub/gate detection only via externalized allowlist | `scripts/supraops/verify/policy_gate/checks/check_am_noop_manual.py + config/ci/policy-gate.json premerge noopManualPatterns/allowlist; planted bypass fixtures in tests/ci/policy_gate/check_ae_ak_premerge_test.py; category: keep-mechanical, blocking; check: optimization` |
| 161 | (am) no manual CI/CD step introduced: Manual steps declaration none/none in scope/removed, no hand-edited generated/baseline without generator in diff, no manual claim; every PR removes a manual step or gate verifies none in scope | `scripts/supraops/verify/policy_gate/checks/check_am_noop_manual.py + config/ci/policy-gate.json premerge noopManualPatterns/allowlist; planted bypass fixtures in tests/ci/policy_gate/check_ae_ak_premerge_test.py; category: keep-mechanical, blocking; check: generation` |
| 162 | (am) manual tests in touched capability converted to automated generated/mirrored tests mapped to exactly one owning capability folder residency, manual archived same PR and census falls, or named dedicated conversion slice; no added manual test, no unmapped/duplicate/non-resident manual test without conversion or dispensation | `scripts/supraops/verify/policy_gate/checks/check_am_noop_manual.py + config/ci/policy-gate.json premerge manualTestConversionField; planted bypass fixtures in tests/ci/policy_gate/check_ae_ak_premerge_test.py; category: keep-mechanical, blocking; check: generation` |
| 163 | (r) test naming standard: tests/supra/<capability>/generated/custom/hybrid/<level>/<subject>.<type>.<size>.<integrity>.test.ts mirroring src/supra/<capability>/generated/custom/hybrid, subject kebab operation/code subject, no issue/PR number in test filename (comment only), no flat root, top-level class home, or unclassified test, generated only truly generated with @generated header naming definition source | `scripts/supraops/verify/policy_gate/checks/check_r_mirrored_tests.py + config/ci/policy-gate.json premerge testIssueNumberPattern; standard home docs/architecture/standards/quality-assurance-standard.md; planted fixtures in tests/ci/policy_gate/check_ae_ak_premerge_test.py; category: keep-mechanical, blocking; check: generation` |
| 164 | (r)/(ai) three test classes same generated/custom/hybrid model in per-capability homes: generated header generator+definition DO NOT EDIT drift-checked, custom resident one capability rationale/owner/migration, hybrid generated base plus custom extension pair seam never mixed; catalogue provenance census split, unclassified zero | `scripts/supraops/verify/policy_gate/checks/check_ai_generated_proof.py + check_r_mirrored_tests.py + scripts/supraops/noop-manual-census.mjs provenance counts; standards quality-assurance, naming, generation, capability-definition 2.8.4; planted fixtures; category: keep-mechanical, blocking; check: generation` |
| 165 | (ak) per-capability generated/custom/hybrid residency: new code only in src/supra/<capability>/generated/custom/hybrid, touched code outside class home moves whole consumer-wired with original archived on successor proof or named dedicated conversion slice/dispensation; unclassified/non-resident census ratchet gate-computed daily | `scripts/supraops/verify/policy_gate/checks/check_ak_architecture.py + config/ci/policy-gate.json premerge capabilityClassHomes; census scripts/supraops/noop-manual-census.mjs provenance; planted fixtures; category: keep-mechanical, blocking; check: generation` |
| 166 | first-submission-ready technology parity: versions, setup, and download sources match CI inventory before first submission, generation/drift proof green, no duplicate technology list | `docs/supra/supraops/verify.md section 8.2 + docs/agents/roles-and-review.md PASS-ready template; Policy (al) inventory presence check; category: keep-mechanical, blocking; check: optimization` |

## Automation summary

| Category | Criteria | Automation |
|---|---:|---|
| 1. Policy Gate — Mechanical Blocking | 43 | Mechanical blocking |
| 2. SupraOps QA, Census and Enrollment — Mechanical Blocking | 32 | Mechanical blocking |
| 3. Superseded Closure — Mechanical Blocking | 11 | Mechanical blocking |
| 4. Reviewer Judgment — Blocking, Conversion Owed | 38 | Judgment blocking |
| 5. Tracked — Non-Blocking | 24 | Tracked non-blocking |
| 6. Target State and Documentation — Blocking | 7 | Automated/partial blocking |
| 7. Duty Review and PASS-Ready — Blocking | 1 | Automated/partial blocking |
| 8. Ownership and Contribution — Nobody Waits on an Owner | 10 | Judgment blocking |
| **Total** | **166** | |

<!-- END approval-criteria requirements -->

## 20. Drift control

1. This markdown document is the one requirements source for every check, categorized conformance, convergence, generation, optimization, maturity, or other, classified mechanical or judgment, with mechanism and proof per criterion. A JSON technical file is never the documentation answer.
2. The JSON registry is generated from this document by `scripts/generate/generate-approval-criteria.mjs` (wired into `gen:all`/`gen:check`); code conforms and evolves to meet the document, document first.
3. Registry or check-code drift from this document fails gen:check and Policy check (al).
4. A check without registry entry fails; a registry entry without mechanism fails.
5. Judgment criteria live in this same document, never added in chat or memory.

## 21. Approval workflow

1. Draft: mechanical checks run, label stripped, native auto-merge disabled.
2. Submitter PASS-ready declaration (criteria 184-191, template in `docs/agents/roles-and-review.md`): exact head, every criterion self-checked with evidence, required green by name, documentation updated first, census shrink, consumer/acceptance, proof plan. No declaration, stale-head declaration, or false declaration is DEFECTS returned to the submitter; the reviewer verifies and does not do submitter work beyond helpful simple fixes.
3. Ready exact head: head frozen, reviewer per `docs/agents/roles-and-review.md` (roster `docs/supra/supraone.md` section 5) reviews by this checklist.
4. DEFECTS: submitter fixes same PR, freezes new exact head, re-declares PASS-ready, new head re-reviewed.
5. PASS + green: native Merge when ready, serially through the merge queue (protectmain approval + required green); custom enqueue retired/archived, queue.mjs label/summary only.
6. After merge: live proof, then issue closes. Merged is not live.

## 22. GitOps modularization audit (owner 2026-12-31)

Rule: do not build what GitHub native configuration already provides.
One owner per function; duplicate triggers/code retired, commented out
or archived path-mirrored with successor named, never deleted outright.

| Function             | Current owner(s)                                                                                                                       | Native GitHub substitute                                                           | Action                                                                                                                                                                                                                                          |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Merge decision       | protectmain ruleset + native Merge when ready                                                                                          | Ruleset: 1 approval, stale dismissal, required checks, merge queue SQUASH/ALLGREEN | Keep native only; custom enqueue in `queue.mjs` commented out/archived `archive/scripts/ci/enrollment/queue-enqueue.deprecated.mjs`                                                                                                             |
| Enrollment trigger   | `auto-merge-trusted.yml` workflow_run+check_run+pull_request+dispatch, `queue.mjs` label/summary                                       | Native auto-merge waits required green itself                                      | Retire enroll modes to notice/no-op; keep lane-label + decision summary only (no native substitute)                                                                                                                                             |
| Draft flip           | `auto-ready-drafts.yml` workflow_run + 5-min cron, `auto-ready.mjs` + `verdict.mjs`                                                    | None exact (native has no PASS-gated ready flip)                                   | Keep, one verdict core shared with label logic; cron is backstop only, candidate retire when workflow_run proven                                                                                                                                |
| Policy Gate triggers | `policy-gate.yml` opened/synchronize/reopened/ready/labeled/unlabeled/edited + pull_request_review, cancel-in-progress                 | Required check runs once per head                                                  | **Duplicate**: labeled/unlabeled/edited/review retrigger, concurrency cancels duplicates, cancelled required run blocks queue. Remove those trigger types in GUI workflow edit; keep opened/synchronize/reopened/ready_for_review + merge_group |
| Required checks      | ci.yml, policy-gate.yml, supraops-qa.yml, codeql.yml, gitleaks.yml, each pull_request+merge_group                                      | Ruleset required status checks by name                                             | Keep; one workflow per check name, no duplicate job definitions across workflows                                                                                                                                                                |
| QA composition       | `full-verification.mjs` + `config/full-verification.json` 13 steps re-running policy/format/typecheck/tests/gen-check/census/preflight | None (composition is ours)                                                         | Keep as single composition; steps must call the one owner script each, never reimplement                                                                                                                                                        |
| Preflight            | `pr-preflight.mjs` 769 lines + `preflight.mjs`/`preflight-runner.mjs`/`preflight-verdict.mjs`                                          | None                                                                               | Modularize: one entry, runner/verdict modules only; audit overlap with Policy Gate checks (r) census shrink — census owned by `archive-census.mjs` + check (af), preflight must call, not recount                                               |
| Census               | `archive-census.mjs` + `conformance-census.json` + baseline + Policy (af)/(r)                                                          | None                                                                               | Keep one counter; handDoor category removed, doors ban (ag) retained                                                                                                                                                                            |
| Closure              | `pr-closed.yml` + `scripts/ci/pr_closure/` ~35 modules + `verify-superseded.sh` wrapper + watchdog sweep                               | Native: closing keywords, branch deletion                                          | Keep proof engine (no native proof); wrapper is thin alias, keep; consolidate classify__/bundle__ module families behind one cli, no parallel verdict                                                                                           |
| Watchdog             | `watchdog.yml` push+15-min cron+workflow_run, `scripts/ci/watchdog/`                                                                   | None exact                                                                         | Keep; triggers overlap closure sweep — one sweep owner, watchdog calls closure verdict core                                                                                                                                                     |
| Conflict label       | `conflict-label-workflow.yml` + `enrollment/conflict-label.mjs`                                                                        | Native mergeable state in UI only, no label                                        | Keep small; candidate fold into label logic in queue.mjs remainder                                                                                                                                                                              |
| Lane label           | `queue.mjs` body hashtag                                                                                                               | `actions/labeler` path-based only, not body hashtag                                | Keep; CODEOWNERS exists for review routing, generate from SupraReg owner fields, do not hand-edit                                                                                                                                               |
| Dashboard            | `cobit-scorecard.yml` daily/monthly + `workflow-output-archive.yml` dispatch-only                                                      | None                                                                               | Keep scorecard workflow as sole generator; archive workflow candidate merge into scorecard landing step, one snapshot PR path                                                                                                                   |
| Deploy/release       | `deploy.yml` workflow_run + dispatch, deployment disabled                                                                              | Native releases/tags                                                               | Keep paused; nightly tag only, no duplicate full-suite rerun                                                                                                                                                                                    |
| CodeQL/Gitleaks      | codeql.yml, gitleaks.yml + `scripts/ci/security/` wrappers                                                                             | GitHub code scanning default setup / secret scanning                               | Candidate: default setup replaces hand workflow; keep required check names stable during migration                                                                                                                                              |
| Dependabot           | `.github/dependabot.yml`                                                                                                               | Native                                                                             | Keep native, excluded from PR-zero                                                                                                                                                                                                              |
| Templates            | ISSUE_TEMPLATE + pull_request_template.md default + PULL_REQUEST_TEMPLATE/docs.md,hotfix.md                                            | Native multiple templates                                                          | Keep native; default template is the one conforming home, variants must not drift from it                                                                                                                                                       |
| Shared helpers       | `scripts/ci/shared/` gh/git/config/logging in both .mjs and .py                                                                        | None                                                                               | Keep dual-language only where consumers exist; one config reader per language, externalized config in `config/ci/*.json`                                                                                                                        |
| Tier 1 / pre-merge   | `verify-tier1.sh`, `verify-before-merge.sh`                                                                                            | Merge queue merge_group proof                                                      | Tier 1 keep local composition; verify-before-merge queue mode duplicates merge_group — candidate archive, successor merge queue                                                                                                                 |
| Criteria docs        | registry `config/ci/pr-approval-criteria.json` → generated table above                                                                 | None                                                                               | Done: single definition, gen:check drift-fails                                                                                                                                                                                                  |

Retirement order: Policy Gate duplicate triggers (GUI, unblocks merges),
verify-before-merge archive, scorecard/archive
workflow consolidation, CodeQL/Gitleaks default-setup migration.
Each retirement: comment out or archive path-mirrored, successor named,
census shrink same PR, docs updated here only.

## 23. Changelog

| Date       | Change                                                                        |
| ---------- | ----------------------------------------------------------------------------- |
| 2026-12-31 | Professional structure and numbered headings; issue references moved to plan. |
| 2026-12-31 | Criteria 163-167: every issue/PR updates owning capability docs same PR; plan tracker/evolution; zero issue/PR refs outside plan; docs/code sync gen:check. Phase stubs retained as generated-index placeholders, content home supraops.md/verify.md, archive only with generated-index successor. gitops.md issue refs are process provenance, removal tracked in plan, not capability design. |
| 2026-12-31 | Criteria 176-183 checklist only; review process home roles-and-review, duty roster home supraone section 5, pointer only here. |
| 2026-12-31 | Criteria 184-191 submitter PASS-ready declaration: self-checked checklist, required green exact head, documentation first, census shrink, consumer, proof plan; reviewer verifies, false PASS-ready is DEFECTS. |
| 2027-01-01 | Criteria 192-194 ownership, contribution, scored merge priority and independent slices: nobody waits on an owner, deflection without action is DEFECTS assigned to the deflecting lane, waiting routes to next duty-roster contributor, merge order scored by readiness inside owner-directed completion order, slices file-disjoint with shared surfaces generated in CI; operating-model home supraone section 1A, pointer only here. |
| 2027-01-01 | Criteria reduction 191 to 154 plus 3 ownership rows and 2 retained full-verification registration anchors = 159 criteria in 8 composite groups: 94 mechanical blocking, 41 judgment blocking (38 conversion candidates kept blocking judgment with conversion owed named, never falsely mechanical), 24 tracked non-blocking; duplicate/platform/obsolete rows deleted, census/generation/security/closure remain blocking. |
| 2027-01-01 | Criteria 160-161 check (am) no noop anywhere and no manual CI/CD step introduced, mechanical blocking with planted bypass fixtures; daily noop/manual census leg in SupraOps QA ratchets count on main. |
| 2027-01-01 | Duty process documented in roles-and-review (director, assigned batches, exactly one CEO-aimp review, directing succession); criteria classified per row in registry and generated table: keep-mechanical 96, convert-to-mechanical 38, keep-judgment-blocking 3, demote-tracked 24; total 161, blocking 137, tracked 24. |

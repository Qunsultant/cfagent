# SupraOps verify phase

Closure verification is defined here, once. Other documents (gitops, process index, anti-work-loss) point here and do not restate these rules.

## Duplicate and superseded pull requests

When the same change lands on `main` through another PR first (parallel lanes, §6 claim rule notwithstanding):

1. **Verify the landed change actually covers your PR's scope** — run the verification guardrail:
   ```bash
   PYTHONPATH=scripts/ci python3 -m pr_closure <branch>
   # or: scripts/ci/verify-superseded.sh <branch>
   ```
   Do not assume equivalence from the title or issue association alone.
2. **Diff-before-close enforcement (§24)**: If `pr_closure` reports unmerged functional files against `origin/main`, **you cannot close the PR**. You must either:
   - Merge latest `origin/main` into the same branch to preserve and merge the remaining delta, or
   - Carve out the unique changes into a distinct follow-up issue and branch before closing.
3. Only close your PR as superseded once `pr_closure` confirms zero unmerged functional diff, or successor-proof verification (#8112, point 5) passes against the merged successor, carrying that verification evidence and linking the landed PR in the closure comment.
4. Reconcile the issue from the landed PR (completion report, checklist state).
5. **Make the retirement automatic — declare `Supersedes #<old PR>` (#8112).**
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
     #8067/#8073/#8069 simulation failure), and a file that only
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
     #7813 via #8242 + #8296): declare the set with a structured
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
     (`Superseded by merged #8953. Joint-Successors: #8953, #8967`);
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
     builder passes JSON through files, never argv/env — a large old PR
     (#8346, 677 files) overflowed `MAX_ARG_STRLEN` via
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
     applied by the close gateway after successor merge + proof PASS;
     a successor/survivor declaring `Supersedes #<old>` must not
     carry it — the open/edit guard and hourly sweep remove and
     report mislabelled successors and successor chains >1 by number; reconform the same PR instead of opening a new successor.
   - Retroactive case (successor merged before this mechanism, or the
     declaration was added after merge): dispatch `pr-closed.yml` with the
     successor PR number; the replay runs the same verification and
     closure. `Closes #<old PR>` in a successor body is no longer the
     mechanism and must not be used for superseded PRs.
   - Generated artifacts in successor proof (#8027): a generated file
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

## Zero-approval closure (#8818, owner 2026-12-26)

Superseded closure: zero approval, builder self-close on verifier
PASS, bundle audit record only, discard exceptions fail closed
until harvested/proven absorbed. Structured `Supersedes #<old>`
dispatch posts a verdict per declared old PR. Policy:
`config/ci/pr-closure.json` closure; logic `scripts/ci/pr_closure/`.
Mechanical enforcement (#8921): one verdict core
mode=gateway|watchdog|sweep, policy `enforcement.*`, hourly sweep,
unproven manual close auto-reopens, no label bypass.
Stale-base/composed-delta absorption (#8878) and historical-lines
absorption (#8900) are judged in `bundle_mechanical` as described
above; sensitive paths never weakened, remainder fail-closed.
The generated-only watchdog leg reads each change record's path
(#9061: dict records passed to the path predicate raised
AttributeError and the sweep reopened proven closures).

## Harvest self-close (#8866, owner 2026-12-26)

Successor creator self-closes a superseded PR: structured
`Superseded by #<successor>` (merged) plus `Harvested: #<issue>`
(or `Residue: #<issue>`) naming the open follow-up issue carrying
genuine unabsorbed delta. Watchdog
(`scripts/ci/pr_closure/workflow_watchdog.py`) verifies merged
successor + open harvest issue mechanically and stays closed; no
collaborator verifier. Fail closed if successor unmerged or
harvest issue closed.

## Classifier and absorption clauses (migrated, #8843)

- Local guardrail flags: `--ignore-changelog` ignores discarded
  changelog fragments from superseded branches when the functional
  changes already merged; `--allow-override` logs an explicit
  warning instead of exiting non-zero (owner-authorized exceptions
  only). Package: `scripts/ci/pr_closure/`, policy
  `config/ci/pr-closure.json`, wrapper
  `scripts/ci/verify-superseded.sh`.
- Mechanical classification (#8478), per old functional file and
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
- Stale-base/composed-delta absorption (#8878, #8900):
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
  closed with a held alert, never a silent crash. A
  `workflow_dispatch` replay naming an already-merged successor
  runs the same closure retroactively.

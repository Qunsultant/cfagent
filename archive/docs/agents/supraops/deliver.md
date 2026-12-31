# SupraOps — deliver

Moved from docs/agents/gitops.md (owner direction 2026-12-21). Capability: README.md in this folder. #CDO-mha7

## 6. Branching and synchronization

### Branch naming

```text
feat/123-short-description
fix/124-short-description
docs/125-short-description
refactor/126-short-description
ci/127-short-description
chore/128-short-description
hotfix/129-short-description
```

### Starting an issue

After confirming a safe working tree and correct repository:

```bash
git fetch origin --prune
git switch main
git pull --ff-only origin main
git switch -c feat/123-short-description
```

These commands are examples. Adapt remote and branch names to the repository.

If fast-forward update fails, inspect the divergence. Do not reset away local commits.

### Verified base (hard stop)

Before creating the issue branch, print both revisions and verify they are equal:

```bash
git rev-parse HEAD
git rev-parse origin/main
```

A failed fetch, pull, or fast-forward is a **hard stop**: do not branch from an unverified or stale base, and do not proceed on the assumption that the divergence is harmless. Branching from a stale base is how merged work gets silently overwritten — in the #137 Phase 3a stack, a slice branched after a failed pull and its merge wiped the previous slice's `styles.css` changes from `main`; the loss was found two slices later and restored. The equality check costs seconds; the incident cost a repair slice. Before stacking on another PR's branch, verify that PR's merge state first: a stack built on the assumption its base has landed, when it has not, must be retargeted before it can gate (the #1310 branch assumed #1279 had landed).

### Claim the issue before starting

Parallel lanes work this repository concurrently. Before starting an issue:

1. Read the issue and its recent comments for an existing claim or an open PR addressing it.
2. Post a short claim comment naming the slice you are starting and the branch you will use.

Two lanes working the same issue silently produce duplicate PRs (the #672 fix was built twice in parallel; one PR landed and the other closed as superseded). A claim does not reserve the issue forever — it makes the collision visible before the work is duplicated.

Live work ledger (issue #4075): a single live index of active work — a docs page or a pinned issue — listing, per active claim: issue, branch, PR, lane, status. It is generated from GitHub (open branches, open PRs, claim comments), not hand-maintained, and refreshed when a claim is made or a PR merges. Check the ledger before claiming, alongside the branch/PR check above.

Push transport (issue #4085): a real git push stalls on the VM egress proxy, so branches are published with push-files (whole-file snapshot) — that snapshot push is what overwrote #3650's guard in #3655. Until the proxy is fixed, the snapshot path is the transport; the rebase rule (§11) still applies to it. Fixing the proxy is infra work, tracked by #4085.

### Updating an issue branch

Fetch first:

```bash
git fetch origin --prune
```

Then use the repository-approved strategy.

For an agent-owned, unshared branch:

```bash
git rebase origin/main
```

For a shared branch where history must be preserved:

```bash
git merge origin/main
```

### Rules

- “Always synchronize” does not mean running pull, rebase, and merge indiscriminately.
- Do not rebase `main` or rewrite shared history.
- Do not force-push by default.
- A rewritten remote feature branch requires explicit authorization; if permitted, use `--force-with-lease`, not unrestricted `--force`.
- Resolve conflicts deliberately.
- Rerun affected tests after conflict resolution.
- Never resolve conflicts by blindly choosing “ours” or “theirs.”

Where a merge queue is configured, use it instead of repeatedly updating a branch solely to chase a moving `main`. GitHub’s queue tests changes against the latest base and earlier queued changes. [docs.github](https://docs.github.com/repositories/configuring-branches-and-merges-in-your-repository/configuring-pull-request-merges/managing-a-merge-queue)

### Conflict automation and elimination (issue #1853)

Most merge conflicts in this repository are not real disagreements. Automate the class, not the decision:

- **Fragments-first.** Policy Gate check (d) already accepts a `changelog.d/<issue>-<slug>.md` fragment as an alternative to a CHANGELOG.md entry. Prefer the fragment: no two PRs write the same file, so the CHANGELOG race disappears. A direct CHANGELOG.md entry still passes the gate, but append it at the END of Unreleased, never the top (the #1718 prepend race).
- **Union driver, one file only.** `.gitattributes` gives CHANGELOG.md `merge=union` (both sides' added lines kept). That is correct for an append-only list and forbidden for code: never apply union, ours, or theirs to source, config, workflow, or test files, where a silent side-choice can drop a fix or weaken a gate.
- **Never resolve a PR conflict by merging main into the branch.** Resolution merge commits are what make GitHub's rebase-merge refuse with "cannot be rebased" (rebasing would produce a different result than the merge did — the #1748 failure). Resolve by rebasing the branch, or by the fresh-branch rescue (#1748 became #1797). The updater bot's own update call fails on a conflicted branch rather than resolving anything; that failure is the safe behavior, not a gap to automate away.
- **rerere, with its limit stated.** `git config rerere.enabled true` reuses a resolution you already made when the same conflict recurs across rebases of a long-lived branch. The cache lives in the local clone/worktree, so it helps persistent checkouts and does almost nothing for ephemeral agent worktrees. A reused resolution is still reviewed, never blindly trusted.
- **Agent proposes, human approves.** An agent may resolve a conflict in a commit and run the gate; the merge decision stays human. Files on the never-list (permissions, approvals, spend, evaluation criteria, production config, deploys, unauthorized financial actions) are human-only, always.
- **Detection is automated, resolution is not.** The conflict-label workflow labels open PRs whose mergeable state turns dirty when main moves. It changes no PR content. No auto-resolution of code conflicts is authorized: no ours/theirs strategies on code, no third-party auto-resolve bots, no rebase bot.

***

## 9. Pull-request requirements

Open a draft PR early enough to expose scope and CI feedback, after issue and branch creation.

### Required PR template

Every pull request carries its creating agent's name as a hashtag in the `## Agent` field — the same attribution rule as §5 (owner direction, 2026-10-20).

Template variants (issue #4091): the docs-only / chore shape lives in `.github/PULL_REQUEST_TEMPLATE/docs.md` and the hotfix shape in `.github/PULL_REQUEST_TEMPLATE/hotfix.md`. GitHub shows no chooser for PR templates — the single `.github/pull_request_template.md` auto-fills every new PR body, and the variants fill the body only when selected with `?template=docs.md` (or `?template=hotfix.md`) on the compare URL. The default template points at both variants so agents learn they exist.

```markdown
## Agent
#<agent-hashtag>

## SupraHub title fields
SupraHub capability:
Product:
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

## Full report
The full report for this PR — implementation, test evidence, change management, value and impact, risk, delivery, and release — lives in the linked issue's completion report (gitops §15). This PR body is a pointer, not a second record.

This PR completes its linked issue in full (issue #4072: one sub-issue = one PR). If the issue's work does not fit this PR, split the issue first — do not split the work across PRs.

## Checklist
- [ ] Required checks green on the current merge with `main`
- [ ] Pins my change alters are updated in this PR (gitops §7)
- [ ] UX changes use ui/ primitives and tokens only (docs/architecture/domains/UX/ux-architecture.md §20)
- [ ] CHANGELOG fragment added (changelog.d/, preferred) or entry added (additive, under Unreleased)
- [ ] No file deleted in this PR (pure renames only; deprecate in place instead — gitops §22, gate check (i))
- [ ] Any new deprecation names what superseded it (gitops §22, gate check (j))
- [ ] Linked issue's completion report updated with this PR's full report
- [ ] This PR completes its linked issue in full — no follow-up PR carries the rest of this issue's work (gitops §5, issue #4072)
- [ ] Related issues recorded above (parent epic, blocks/blocked-by, related, supersedes — or none)
- [ ] SupraHub title fields above match the linked issue title and body mirror lines
- [ ] Surface checklist complete (UX, API, MCP, chat, schedule, residencies, gateway — touched with evidence or not-applicable with reason)
- [ ] Systemic check complete (existing machinery reused/enhanced and census/pin named)
- [ ] Loose-ends register complete (every out-of-scope item has a filed sub-issue link, or none)
- [ ] Full-stack proof recorded for every touched surface
- [ ] Live verification recorded through the non-cloud browser where a live surface exists, with expected-versus-actual counts where counts apply

## Pre-merge checklist — first-attempt merge
- [ ] Linked issue uses the full reference OpenAIMP/cfagent#<number> (a bare #N fails gate check (a); add a closing keyword only when this PR fully resolves the issue)
- [ ] Every pin file this change affects is updated in this PR, including counts in files the slice did not otherwise touch (nav counts, panel/page pins, route inventory, orchestrator budgets — gitops §7)
- [ ] PR CI green on its head, with the full check set present — a head showing only the label check after ~15 min is a dropped trigger: re-trigger (no-op push) and re-judge; never mark ready on a partial tab
- [ ] A "CodeQL" check stuck QUEUED while "Analyze (javascript-typescript)" is green is a stale backend check, not a missing run (#7096, live on #6981): the check is owned by GitHub's code-scanning backend, not the Actions runner — it transitions only when the backend processes the SARIF, has no timeout, and vetoes the queue under ALLGREEN even though it is not a required check. The `codeql-stale` target of `watchdog.yml` re-triggers `codeql.yml` automatically after 15 minutes and escalates with an issue if it stalls again; a manual no-op push is the fallback until the watchdog's first run.
- [ ] Mark ready as soon as PR CI is green; the enrollment workflow puts it in the merge queue (this repo has no auto-merge request — see §11), and the queue validates (merge_group) against current main and merges — do NOT hold the PR as a draft while main moves.
- [ ] `BEHIND` does **not** mean "not queued": read `isInMergeQueue` before touching the branch (issue #5570). A queued PR reads `BEHIND`/`UNKNOWN` exactly like an un-enrolled one, the remote refuses a push to a queued branch ("Branches that are queued for merging cannot be updated"), and a PR that loses its queue slot restarts its wait — so "rebase because it says BEHIND" is the loop, not the fix. `node scripts/ci/pr-delivery-state.mjs` prints `queued` vs `not-queued` in one line. Manual base-update-judge cycles are the failure mode, not the fix: the queue absorbs main movement, and gate check (f) is bypassed in merge_group mode, so a stale-but-non-conflicting branch merges via the queue
- [ ] Intervene only if the queue kicks the PR out: conflict → rebuild once (keep both blocks, fix pins, verify the stacked tree); merge_group CI failure → fix the real failure once, then re-ready
- [ ] Multiple ready + auto-merge PRs are fine — the queue serializes them. A 405 means the queue owns the merge; never force-push; rebase merges only
- [ ] Latest run per check name governs — a Cancelled run with a later Success is not a failure

## Surface checklist
Surface checklist: <UX, API, MCP, chat, schedule, residencies, gateway — touched with evidence or not-applicable with reason>

## Systemic check
Systemic check: <existing machinery reused/enhanced; census/pin named>

## Loose-ends register
Loose-ends register: <every out-of-scope item with its filed sub-issue link, or none>

## Full-stack proof
Full-stack proof: <verification evidence for every touched surface>

## Live verification
Live verification: <non-cloud browser production-surface evidence with expected-versus-actual counts where counts apply, or the named reason no live surface exists>

## Process documentation impact
Process documentation impact: <none, or what process docs this PR changes>

## Out of scope
Out of scope: <none, or [Out-of-Scope] sub-issue links — every item this PR leaves out of scope gets its own sub-issue titled `[Out-of-Scope] <thing>` (issue #4099)>

## Reuse class
Reuse class: <reuse / enhancement / new> — <mechanism reused or built, with file:line; for new, the search that confirmed nothing exists>

## Dependencies
Dependencies: <blocking #NNN (state) — what it unblocks; or none>
```

Use automatic closing keywords only when the PR fully resolves the issue.

### Web UI single-file submits (issue #1864)

A submit from the GitHub web UI creates a patch branch (e.g. `OpenAIMP-patch-15`) and a PR whose body is the raw template. That PR fails Policy Gate — not because the file is wrong, but because the template placeholders are still in the body. Workflow files can only arrive this way (the API refuses `.github/workflows/` files with 403), so the web path must work first time. The three items that make it pass:

1. **Agent hashtag.** Replace the placeholder in `## Agent` with the lane hashtag that owns the work (the linked issue's lane). The gate needs a `#<agent>-<id>` hashtag or a `lane:*` label; the placeholder satisfies neither.
2. **Linked issue, full reference.** Write the linked issue as `Qunsultant/cfagent#<number>` (or `OpenAIMP/cfagent#<number>`, which redirects to the same issue) in `## Linked issue`. Either form satisfies the gate without auto-closing the issue. Use a closing keyword (`Closes #<number>`) only when the PR fully resolves the issue.
3. **Changelog fragment as a second file.** Before the PR merges, add a second file on the same patch branch via the web UI (branch view → Add file → Create new file) at `changelog.d/<issue>-<slug>.md` with a `### ` section header and at least one entry line. Do not edit CHANGELOG.md — that reintroduces the prepend race the fragments exist to end.

If the gate still fails after fixing the body: body edits re-trigger Policy Gate (the workflow triggers on `edited`), so a re-run reflects the new body; a stale-base failure means the branch predates files added to main — update the branch to current main and let checks re-run. No exemption class exists for web submits, and none is proposed: workflow files are the highest-privilege files in the repo and deserve the gate most. If the gate shows a failure you believe is wrong, read the failing check's name — (a) linked issue, (b) lane, (c) hashtag, (d) changelog, (e) docs scope, (f) stale base, (i) no deletion, (j) deprecation, (k) out of scope, (l) reuse class + dependencies — and fix that item, not the gate.

### Review rules

- Self-review the complete diff.
- Verify the linked issue title uses the SupraHub grammar, the PR SupraHub fields match the issue body mirror lines, capability names validate against `docs/supra/supralab.md`, and product/feature names validate against SupraReg.
- Request the appropriate code owners.
- Address substantive comments.
- Do not equate silence with approval.
- Do not self-approve where independent review is required.
- Revalidate approvals after material changes according to repository policy.
- Keep review discussions factual and evidence-backed.

### PR sizing: one logical change set

A pull request MUST contain one logical set of related changes — the complete change set for its issue, with code, tests, documentation, and configuration landing together in the same PR (owner direction, 2026-10-24).

- Do not split one implementation across multiple or stacked PRs by default. A stack of partial PRs multiplies merge round-trips, leaves `main` in intermediate states the issue never specified, and forces reviewers to reconstruct the whole from fragments.
- Split only when the parts are genuinely separable, and record the justification in the tracker issue before opening the extra PRs. Recognized grounds:
  - An independently mergeable logical unit that is useful and safe on `main` without the rest.
  - A precondition-gated landing (for example, a configuration or authorization step that must occur between two code changes).
  - A change set so large that a single PR would defeat review.
- When in doubt, prefer fewer, coherent PRs: one PR that a reviewer can hold in their head whole beats three that each look reasonable and only make sense together.
- The pin rule (§7) is part of this rule, not an exception to it: a change and the pins it alters travel in the same PR, never in a follow-up.

### Reconciliation with §5 phased work (issue #1276 follow-up, owner direction 2026-10-24)

The unit of this rule is the ISSUE, not the epic (§2 rule 5: one PR per issue):

- Phases of a single issue default to one PR. That is why the #1185 consolidation (one issue → one PR, #1289) was correct — and why the #1185 stack, five PRs for one issue, violated §2 rule 5.
- Sub-issues of an epic keep one PR each per §5, except §5's small-slice combination rule: this rule does NOT authorize bundling sub-issues into one PR outside that rule. A phase gets its own PR only when it passes §5's test 2 (independently shippable, independently revertible) — e.g. #1262 Phase 1 (#1279) as an independently mergeable foundation — with the justification recorded in the tracker issue.
- Stacked PRs (base on a non-main branch) register ZERO CI checks — workflows are main-scoped — and that is not a failure. A stacked PR MUST state its base, its merge order, and that its gate runs only after retargeting to main; the author retargets, re-gates, and only then is it mergeable.
- A large-but-logical PR stays reviewable by organization, not by splitting the logical set: organize it as phase-grouped commits with a file-group map in the PR body (how the 88-file #1289 stays reviewable). §5's "reviewable in one pass" test is satisfied by commit grouping, not by breaking the set apart.

***

## 11. Merge policy and parallel execution

Machinery reference (workflow census, parameters, queue behavior, watchdog contracts, rollback): [`machinery-reference.md`](../../architecture/domains/cicd/machinery-reference.md) — this section states the rules, cicd.md documents the machinery that implements them.

### Before merge

Confirm:

- Correct issue and target branch.
- Scope and acceptance criteria satisfied.
- Required approvals present.
- Required checks pass for the current commit.
- Conversations resolved.
- Integration against current `main` is validated.
- Migration and rollback reviewed.
- Merge authorization granted.

### Merge strategy

Configured strategy (owner flip 2026-12-15, #7712, after PR #7752): **squash is the merge-queue default, rebase remains allowed**, merge commits refused. `config/auto-merge.json` is the single source (`mergeMethod: SQUASH`, `allowedMergeMethods: [SQUASH, REBASE]`, `branchUpdateMode: queue`); live `protectmain` ruleset allows Rebase+Squash with queue method Squash. Squash avoids rebase-replay ejection on merge-commit/large branches; linear branches may still rebase-merge. Changing the default is a config value flip plus ruleset queue method — never a workflow edit.

Do not change merge strategy unilaterally.

If a merge queue is required, enqueue the PR. Ensure GitHub Actions workflows handle `merge_group` events so queue-created integration commits receive their required checks. [docs.github](https://docs.github.com/repositories/configuring-branches-and-merges-in-your-repository/configuring-pull-request-merges/managing-a-merge-queue)

**Merge-queue auto-merge enrollment (moved from repo AGENTS.md, #3816; corrected by #4305/#4313).**

Enrollment is the **queue entry**, and the entry is made with the `enqueuePullRequest` GraphQL mutation (issue #5569):

```bash
gh api graphql -F id="$(gh pr view <n> --json id --jq .id)" -f query='mutation($id: ID!) {
  enqueuePullRequest(input: { pullRequestId: $id }) { mergeQueueEntry { position state } }
}'
```

`gh pr merge <n>` without flags is **not** equivalent. On a PR whose checks are still running the CLI falls back to `enablePullRequestAutoMerge`, which records the repository's default method — SQUASH — even though enrollment is queue entry, not an auto-merge request. A request outside `allowedMergeMethods` can never merge, the queue does not have the PR, and nothing reports the difference (observed on #5531 on 2026-11-18: the CLI printed nothing, `autoMergeRequest.mergeMethod` was `SQUASH`, and the explicit mutation then enqueued the same head at position 5). Check with `gh pr view <n> --json autoMergeRequest`: a method outside SQUASH/REBASE is a dead request. `node scripts/ci/pr-delivery-state.mjs` reads one PR's payload and names the state.

Do **not** rely on GitHub's auto-merge request to merge here, and never pass strategy flags to `gh pr merge --auto`:

- The flags make the CLI exit without enqueuing.
- Worse, an auto-merge request records the repository's **default** merge method — SQUASH on this repo — even when the mutation asks for `mergeMethod: REBASE` (verified 2026-11-12 on a live PR: the mutation returned SQUASH). Historically under the rebase-only ruleset that request could never merge, so the PR sat green, `CLEAN` and unmerged (#4267, #4219, #4244, #4283, #4285, #4297, #4303); enrollment remains queue entry regardless of allowed method.

The trusted workflow (`auto-merge-trusted.yml`) therefore enrolls on **every gate completion** (`workflow_run` on CI, `Policy Gate`, `CodeQL`, `Secret Scanning`, PR-branch runs only), on `pull_request` (immediately, when the head is already green), and via a **re-enqueue watchdog** (`check_run` completions + manual dispatch, #7096): a re-run's `workflow_run` completion may not fire enrollment (#5889), but a re-run's check completion does, so the watchdog re-enrolls a green + CLEAN + unqueued PR whose head is older than 15 minutes. The 5-minute sweep is deleted (#7096 — schedules are throttled to hours, so a cron sweep is not a real retry). The verdict is the head's whole `statusCheckRollup`, not the triggering workflow's conclusion — that is what removes the original race: the 19:10:24Z run on 2026-11-13 carried PR #4442's branch, was rejected with UNPROCESSABLE (required status check "Policy Gate" is in progress), and nothing retried (#4444). Schedules are not a reliable retry here: 30+ minutes after #4489 merged neither new schedule had produced a run, while a `*/15` workflow was running about five times a day — so the event carries the latency and the watchdog only catches stragglers (#4490). A ready flip fires no CI completion, so `ready_for_review` is its own trigger, and the ready half (`auto-ready-drafts.yml`) uses the same gate-completion trigger. The flip itself is `markPullRequestReadyForReview` (GraphQL): the REST `POST /pulls/{n}/ready_for_review` answers 404 here, and a flip that leaves the PR a draft fails the run instead of reporting "already ready" (#4495). The label, the gating workflow set and the sweep limit live in `config/auto-merge.json`, read from the default branch so a PR cannot widen its own eligibility (the run that introduces the file reads its own ref and logs a warning — a bootstrap path that never fires again). PRs authored by an account in `excludedAuthors` (Dependabot today) are never labelled for automation, never flipped ready and never enrolled — an owner rule, recorded 2026-11-14. The workflow creates no auto-merge request at all. A flagless `gh pr merge --auto` is the trap that produced the stall and is not a substitute for a queue entry. The queue call itself runs on a short-lived App token: `enqueuePullRequest` is FORBIDDEN to a workflow token (#4322).

Queue grouping (issue #4088): the queue groups at most 5 entries per group with ALLGREEN. The grouping value is an owner setting, recorded here when changed; a larger group size is tried and observed on a busy window, and reverted if a red entry blocks groups more than it helps. ALLGREEN and the required checks are unchanged by grouping. **Live settings (verified 2026-12-02 from ruleset 25543527, #7096):** min entries to merge 1, max entries to merge 5, **wait 0 min**, **check-response timeout 15 min**, merge method REBASE then; **2026-12-15 owner flip: queue SQUASH, allowed Rebase+Squash (#7712)**. (Earlier text recorded wait 5 min / timeout 60 min from a 2026-10-30 user report; the live values are 0 / 15 — either the settings changed with no record, or the report was a misreport. Owner to confirm.)

**`pull_request_target` enforcement (from 2026-12-02, #7096).** GitHub blocks `pull_request_target` by default in public repositories unless an applicable Actions event policy explicitly allows it. Exactly one workflow in this repo triggers on it, `types: [closed]`: `pr-closed.yml`, whose two jobs are the anti-work-loss backstop (unmerged closures) and the §17 auto-close reconciliation (merged closures). If the policy is not allowed, it goes silent — the watchdog stops reopening wrongly-closed PRs and the §17 auto-close stops reconciling. Owner-only check: Settings → Actions → Policies on Qunsultant/cfagent. This is an owner setting, not something an agent can verify or fix from a workflow.

**Linear history on the PR branch (moved from repo AGENTS.md, #3816).** Maintain linear history by rebasing (`git rebase origin/main`) rather than creating merge commits on the PR branch. While the Policy Gate dynamically resolves PR branch parents on merge commits (#2546), clean rebased commits prevent accidental history distortion and speed up merge-queue evaluation.

### Staleness is the queue's job, not a rebase habit (#3917)

With a merge queue configured, an up-to-date branch is **not** a
precondition for merging, and not a precondition for enqueueing either:
the queue builds each entry on the latest base and runs the
`merge_group` checks there. Do not rebase a PR merely because `main`
advanced. That converts every other lane's merge into a full CI cycle on
your branch, and the check it appears to satisfy is re-run by the queue
anyway.

The Policy Gate's check (f) is therefore a **diagnostic**, not an
enforcement gate: it names which of `main`'s additions a branch
predates, so the queue merge is expected rather than surprising.
Deletion enforcement belongs to check (i), which fails every deletion
(with its narrow test-rename allowance) and so still catches a branch
that genuinely removes a file `main` holds.

Rebase when the branch is **conflicted** (`mergeable: CONFLICTING`), or
when a failing check names a conflict — not to chase `main`.

The no-stale rule (issue #4044, amended by #4051) governs the **merge**, not branch publication: a branch published from a base that later moves is normal — pushing to a feature branch cannot revert anything on `main`. Staleness is resolved at merge time, by the queue rebuilding the merge group on current `main` and by strict required status checks (see §19.5). The live-main re-check (issue #4044) therefore applies before opening the PR and before pushing further commits onto a PR branch — not before first publication, where the branch is created from live `main` by construction.

### After merge

1. Record the merged PR and resulting commit SHA.
2. Verify post-merge checks.
3. Verify applicable delivery or smoke-test results.
4. Reconcile issue status.
5. Update local `main` using a fast-forward pull.
6. Head-branch deletion is automatic: the repo setting "Automatically delete head branches" is ON, so GitHub deletes the head branch on merge. Do not manually delete a branch automation already removed. If auto-delete is ever turned off, fall back to deleting the completed branch only when authorized and safe.
7. Record the completion summary.
8. Continue independent issue work without waiting for this issue’s post-merge gate. The gate determines when this issue is Done and whether additional merges can safely land.

If the PR cannot merge, the issue is blocked—not finished.

### Duplicate and superseded pull requests

When the same change lands on `main` through another PR first (parallel lanes, §6 claim rule notwithstanding):

1. **Verify the landed change actually covers your PR's scope** — run the verification guardrail:
   ```bash
   python3 scripts/ci/verify_pr_closure.py <branch>
   # or: scripts/ci/verify-superseded.sh <branch>
   ```
   Do not assume equivalence from the title or issue association alone.
2. **Diff-before-close enforcement (§24)**: If `verify_pr_closure.py` reports unmerged functional files against `origin/main`, **you cannot close the PR**. You must either:
   - Rebase the branch onto latest `origin/main` to preserve and merge the remaining delta, or
   - Carve out the unique changes into a distinct follow-up issue and branch before closing.
3. Only close your PR as superseded once `verify_pr_closure.py` confirms zero unmerged functional diff, carrying that verification evidence and linking the landed PR in the closure comment.
4. Reconcile the issue from the landed PR (completion report, checklist state).
5. **Make the retirement automatic — closing keyword *and* label, both.** GitHub
   closes a *referenced pull request* only through a closing keyword: the
   superseding PR's description carries `Closes #<old PR>` (the keywords are
   `close` / `closes` / `closed`, `fix` / `fixes` / `fixed`,
   `resolve` / `resolves` / `resolved`; `Supersedes #<old PR>` is prose and
   closes nothing). The old PR also carries the `superseded` label, because
   `.github/workflows/pr-closed.yml` reopens **any** closed-unmerged
   PR to prevent work loss, and skips that reopen only for a PR carrying the
   label. The keyword does the closing; the label stops the watchdog undoing
   it. Omit either and the retirement does not hold: a keyword-less merge
   leaves the old PR open (its files landed, its record did not), and a
   label-less close is reopened within the minute. When the keyword was missed
   at merge time, apply the label and close the old PR by hand, carrying the
   guardrail output.
6. **Branches take care of themselves.** `delete_branch_on_merge` is ON for this
   repository, so GitHub deletes a merged PR's head branch — never delete it by
   hand. A closed-unmerged PR keeps its branch until the watchdog's `superseded`
   path removes it, which is the only intended path for that branch. Fork PRs
   are the exception: the base repository cannot delete a fork's branch.
7. **Run the guardrail against a freshly fetched base.** `verify_pr_closure.py`
   compares the branch against `origin/main`. A stale local `origin/main`
   reports the superseding PR's own files as "unmerged" and refuses the close
   with a message that reads like real work loss. `git fetch origin main` before
   judging; a refusal after a fresh fetch is real and blocks the close.

Never force-merge a colliding duplicate, and never leave a PR open and unexplained once its change is on `main`. Conversely, never blindly close a PR with unmerged code. A dangling PR misstates the state of the work, but a lost delta discards engineering value.

***

## 20. Parallel delivery

Parallel issue work is the default, not an exception limited to CI waits.
Every PR still requires its own green checks, current base, and
conflict-freedom (§11), and every merged issue gets post-merge verification
before it is Done (§17.2). A red `main` pauses further merges, not unrelated
implementation work (§18.2).

### What may run in parallel

- While PR A is in CI (checks running), the agent may start issue B:
  new branch from latest `main`, separate worktree, claim comment naming B
  and noting A in flight.
- While post-merge verification for A is running (CI/Deploy/CodeQL/Secret
  Scanning on `main`), the agent may start issue B the same way.
- While awaiting a write approval (branch push, PR, merge, comment), the
  same: start the next independent issue instead of idling.
- Multiple PRs from one agent may be in CI simultaneously.

Every sub-issue declares its parallelism (issue #4070) in its body — Parallel or Serial, Depends on, Conflicts with — so a collaborator can tell from the issue alone whether they can start it now. The declaration is the source of truth for what may run in parallel; the independence test below is how to verify it when uncertain.

### The independence test

Use this test to identify dependencies and coordinate shared surfaces.
When a dependency is uncertain, document it and coordinate the branches;
unrelated implementation does not wait for CI or post-merge verification.

1. No shared files between the in-flight branches (compare the file lists
   before starting).
2. No API, schema, contract, migration, or test-fixture dependency in
   either direction.
3. Neither issue's acceptance depends on the other's merge order.
4. Neither issue is a production activation (flag flip, secret sync,
   deploy step) — activations stay serial (below).

### What stays serial, always

1. Each merge requires its own checks to be green, its branch current, and
   the merge conflict-free (§11). GitHub serializes updates to `main`.
2. A single issue's own lifecycle: branch → PR → merge → post-merge
   verification → Done, in that order, for that issue. Parallelism is
   across issues, never within one issue.
3. Production activations: flags, secrets, deploys, and any live-behavior
   flip — one at a time, verified before the next.
4. Post-merge red (§18.2): pause merges until `main` is healthy. Continue
   unrelated implementation work, but do not merge it onto a red `main`.
5. Overlapping files at merge time: if two sibling branches turn out to
   touch the same files (main moved, scope grew), the later merge updates
   in place and re-runs the full gate after ANY tree change. Never merge
   over a stale combination.

### Branch and claim discipline for parallel streams

- One worktree per branch. Never share a worktree between streams: test
  runs and uncommitted changes collide.
- Every sibling branch forks from latest `main`, never from a sibling
  branch — unless the dependency is declared and the stack is explicit, in
  which case the dependent PR waits for its base and the branches merge in
  dependency order.
- The claim comment for each issue names the issue, the branch, and the
  other in-flight siblings, so other lanes see the whole set (§6).
- A branch with no PR open is still an in-flight stream. Do not let
  un-PR'd branches accumulate: open the PR promptly once the local gate
  is green, so CI starts and the wait becomes productive.
- No hard cap on in-flight streams, but each must show active progress
  (branch plus local gate, or open PR). A stale branch with no activity
  and no PR must be closed or converted to a draft PR with a status
  comment — a pile of stale branches is the parallel version of the
  dangling-PR problem (§11).

### Merge-queue interaction (§19.5)
### Auto-merge and queue discipline (no-wait Phase 1, issue #1298)

Once the merge queue is enabled (§19.5), the agent never waits for the
merge moment:

- Enable GitHub auto-merge on the PR (rebase strategy, matching §11) as
  soon as the local gate is green and the PR description is complete.
  Auto-merge fires only when branch protection is satisfied — required
  checks green on the queue's combination commit, branch current through
  the queue — so enabling it early grants nothing and bypasses nothing.
- The queue, not the agent, chases `main`: it builds the temporary merge
  commit against current `main` plus earlier queued PRs and runs required
  checks on it. A PR that fails there never lands; the agent fixes and
  re-queues instead of merging manually.
- Manual merge is the fallback only when the queue or auto-merge is
  unavailable, and then the §11 checklist applies in full (fetch, update
  in place, re-test on the rebased head, confirm green checks).
- Never enable auto-merge on a PR whose scope, acceptance, or rollback
  is not yet written up: auto-merge removes the waiting, not the review.


- Where the merge queue is enabled, use it: it validates combinations
  (a PR against current `main` plus earlier queued PRs) instead of each
  lane chasing `main` manually.
- Until the queue is enabled, the manual substitute stands and is not
  waived by parallelism: update in place, re-test on the rebased head,
  verify post-merge CI — per merge, per branch.

### Rule of thumb

Start unrelated work without waiting for another PR's CI or post-merge
verification. Dependent work may use an explicitly stacked branch and PR;
document the dependency and merge order, then re-run checks against the
current base before merging.

### Default auto-merge automation (issue #1509)

The `auto-merge-trusted` workflow (`.github/workflows/auto-merge-trusted.yml`)
is the default for every PR targeting `main`, including drafts and PRs that
change workflow files (the #1894 withholding exception was removed by owner
decision 2026-11-01, issue #2670 — see the hold-removed note below). It applies
the `auto-merge` label on every `pull_request` event and **enrolls the PR in
the merge queue** — immediately when the head is already green, and otherwise
from a 5-minute sweep of open labeled PRs (#4444). The ready half,
`auto-ready-drafts.yml`, is a sweep on the same cadence: a labeled draft whose
full gating set is green is marked ready, and the next sweep enrolls it (#4325
/ #4346). No auto-merge request is created, and nothing is merged by these
workflows — the queue is the only merger. GitHub cannot merge a draft while it
remains a draft. There is no author allowlist. The PR template remains focused on
description and checklist content; the workflow applies the default label.

- Hold removed (owner decision 2026-11-01, issue #2670, superseding #1894): the #1894 hold logic — withholding auto-merge for PRs touching workflow files, PRs by bot authors, PRs deleting files, and PRs marked as created automatically by Jules — is removed entirely. The workflow applies the `auto-merge` label to every PR targeting `main`, including workflow-touching PRs; ready PRs with green required checks are enrolled in the merge queue (squash default, rebase allowed). No file path is excluded from automatic labeling or queue enrollment. Dependabot remains excluded by the owner-directed `excludedAuthors` rule. The safety net is the required checks (Policy Gate including its no-deletion rule, Gitleaks, Test & Build, Load Active Environment) plus merge-queue validation on the merge-group commit.
- Enabling auto-merge does not bypass branch rules. GitHub merges only
  after all required checks pass, conversations are resolved, and queue
  validation passes when the merge queue is enabled. Removing the label
  does not disable an already-enabled auto-merge — disable it on the
  PR page.
- Prerequisite: the repo-level General → "Allow auto-merge" switch must
  be ON, or PR-level auto-merge does not exist at all.
- The workflow uses the short-lived installation token from the existing
  `AUTO_UPDATE_APP_CLIENT_ID` / `AUTO_UPDATE_APP_PRIVATE_KEY` GitHub App
  configuration for both labeling and enabling auto-merge. This lets the
  resulting merge push trigger the normal CI and Deploy workflows; pushes
  authenticated with the built-in `GITHUB_TOKEN` do not trigger follow-on
  workflows. The App requires `Contents: Read and write` and
  `Pull requests: Read and write`, as documented below.

### Automatic PR branch updates

`.github/workflows/auto-update-prs-app.yml` updates eligible open PR branches
when `main` changes, including draft PR branches. It uses a short-lived
installation token from a GitHub App so the resulting `pull_request` checks
can start without the approval prompt that can occur for pushes made with the
repository `GITHUB_TOKEN`. The updater uses GitHub's update-branch API, which
merges the current base branch into the PR branch; it does not perform a
rebase. It does not dispatch CI workflows manually, avoiding duplicate runs.
Dependabot PRs are skipped by reference-only policy. Fork branches are only
updated when the App has write access; neither condition prevents those PRs
from being opened or considered by auto-merge.

Create a GitHub App under the OpenAIMP account, grant repository permissions
`Contents: Read and write` and `Pull requests: Read and write`, and install it
only on `OpenAIMP/cfagent`. In the repository's Settings → Secrets and
variables → Actions, store the App's client ID as the variable
`AUTO_UPDATE_APP_CLIENT_ID` and its generated private key PEM as the secret
`AUTO_UPDATE_APP_PRIVATE_KEY`. The workflow mints a narrowly scoped token per
run; do not store a long-lived installation token or PAT. The App installation
and both values must exist before merging a workflow change that enables this
updater, or the run will fail.

### Default eligibility

All PRs targeting `main` are eligible regardless of changed paths or draft
status. Drafts are labeled while in draft and marked ready once their required
checks are green. Dependabot PRs are the sole author exception, per the
owner-directed `excludedAuthors` config; no file path is excluded. Required
checks and merge-queue validation provide the merge gate for every eligible PR.

### Policy Gate requirement

The `Policy Gate` job must be included in the `protectmain` ruleset's
required status checks alongside CI and secret scanning. Its workflow
enforces the linked issue, lane label, agent hashtag, and changelog entry
requirements below. Recheck the live ruleset after changing this policy;
documentation alone does not enforce the gate.

***


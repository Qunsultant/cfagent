# Anti-Work-Loss Architecture and Workflow Guardrails

> **Author**: `#ceo-aimp`  
> **Status**: Active / Enforced  
> **Applicability**: Multi-agent and multi-developer GitOps workflows  
> **References**: [`docs/agents/gitops.md`](./gitops.md) (§11, §24), [`AGENTS.md`](../../AGENTS.md), Issues [#3437](https://github.com/Qunsultant/cfagent/issues/3437), [#3444](https://github.com/Qunsultant/cfagent/issues/3444)

---

## 1. Overview

In high-concurrency autonomous engineering environments, multiple agents or developers frequently address related or overlapping issues in parallel. Without mechanical guardrails, two structural failure modes lead to unreviewed engineering work being prematurely closed or discarded:

1. **Unverified "Superseded" Closures**: An agent or human assumes an open PR is redundant (e.g., because a sibling PR landed first or the parent issue was updated) and closes the PR by verbal association alone, without checking whether the branch contains unique code or test coverage.
2. **Duplicate Dispatch (No Exclusive Leasing)**: Multiple agents initiate parallel work on the same issue or sub-issue without claiming the task or checking for active open PRs, creating racing PRs and merge collisions.

The Anti-Work-Loss architecture establishes a multi-layer defense combining local pre-closure verification tooling with a zero-bypass server-side GitHub Actions watchdog.

---

## 2. Architecture & Lifecycle Flowchart

The lifecycle prevents unreviewed work abandonment both before a closure is attempted and as an automated backstop if an unmerged closure occurs on GitHub.

```mermaid
flowchart TD
    subgraph Layer1["Layer 1: Pre-Closure Prevention (Local & Agent-Level)"]
        A["Operator or Agent Prepares to Close PR as 'Superseded'"] --> B["Run: PYTHONPATH=scripts/supraops/deliver:scripts/supraops python3 -m pr_closure <branch>"]
        B --> C{"Unmerged functional code in src/, tests/, scripts/, docs/?"}
        C -- "Yes (Diff > 0)" --> D["❌ Fails with Exit Code 1<br>Refuses Closure"]
        D --> E["Option A: Rebase onto main to merge delta"]
        D --> F["Option B: Carve out unique delta into follow-up issue"]
        C -- "No (Diff == 0)" --> G["✅ Passes with Exit Code 0<br>Safe to mark superseded"]
    end

    subgraph Layer2["Layer 2: Zero-Bypass Server-Side Enforcement (GitHub Actions)"]
        H["PR Closed Unmerged on GitHub<br>(merged == false)"] --> I[".github/workflows/pr-closed.yml (closure-watchdog job) triggers"]
        I --> J["Fetch PR commit and execute pr_closure watchdog"]
        J --> K{"Unmerged functional diff detected?"}
        K -- "No (Absorbed)" --> L["Log: PR closure verified clean<br>(Zero unmerged diff)"]
        K -- "Yes (Unmerged changes)" --> M["🚨 Remediate Work Loss"]
        M --> N["Post unmerged files table to PR"]
        M --> O["Apply label: unmerged-work-detected"]
        M --> P["Execute: gh pr reopen <number>"]
        P --> Q{"Branch still exists?"}
        Q -- "Yes" --> R["PR Reopened Automatically<br>Work Preserved"]
        Q -- "No (Branch was deleted)" --> S["Auto-file incident issue with commit SHA<br>to salvage work before GC"]
    end

    G -.-> H
```

---

## 3. Defense Layer 1: Local & Agent-Level Pre-Closure Tooling

### 3.1 Verification Package (`scripts/supraops/deliver/pr_closure/`, #8758)
Located at [`scripts/supraops/deliver/pr_closure/`](../../scripts/supraops/deliver/pr_closure/) (policy `config/ci/pr-closure.json`) and wrapped by [`scripts/supraops/verify/verify-superseded.sh`](../../scripts/supraops/verify/verify-superseded.sh), this tool mechanically inspects a target branch or commit SHA against `origin/main`.

```bash
# Verify whether a branch can be safely closed as superseded:
PYTHONPATH=scripts/supraops/deliver:scripts/supraops python3 -m pr_closure <branch_or_commit>

# Or using the shell wrapper:
scripts/supraops/verify/verify-superseded.sh <branch_or_commit>
```

#### Rules Enforced:
1. **Diff-Before-Close**: Calculates the merge-base between `origin/main` and the target ref, then evaluates `git diff origin/main...<target> --name-status`.
2. **Fail-Closed Gate**: If any non-changelog files in `src/`, `tests/`, `scripts/`, or `docs/` have unmerged modifications or additions, the script outputs exit code `1` and prints the exact diff.
3. **Changelog Exclusion**: When `--ignore-changelog` is specified, discarded changelog fragments from superseded branches are ignored if the underlying functional changes are already merged.
4. **Emergency Override**: The `--allow-override` flag logs an explicit warning instead of exiting non-zero (reserved for owner-authorized exceptions).

### 3.1a Successor-proof mode (#8112)

A successor PR declares `Supersedes #<old>` in its body. On successor merge,
`.github/workflows/pr-closed.yml` (`label-superseded` at open,
`close-superseded` at merge) verifies with
`PYTHONPATH=scripts/supraops/deliver:scripts/supraops python3 -m pr_closure --successor-proof <bundle.json>`
(bundle built by `python3 -m pr_closure bundle`): same referenced
issue on both PRs, successor merged with a named `successor_merge_commit`
(merged without one fails closed), and **named successor merge-tree
absorption evidence for every functional file the old PR changed** —
`identical` (old-head blob equals the blob in the successor's
merge-commit tree), `moved` (blob present at a named different merge-tree
path), `deleted` (present at old base, absent in the merge tree),
`successor-evolved` (shared file evolved past the old-head blob, but
every substantive old-delta hunk — old head vs old base, added lines
present, removed lines absent — covered in the successor merge-tree
union, hunks/delta-lines covered == total; one uncovered hunk FAILS
closed as unabsorbed), or
`obsolete` (structured
`Obsolete-Evidence: path=… proposed-by=@… equivalence=…` claim in an old-PR
comment — the bundle builder emits a kind=obsolete absorption entry for
such a claim (#8416), so the proof bundle is self-contained); old-only docs/changelog files are a named allowance. A successor
changed-file subset is **not** proof: the successor may have touched the
same file while dropping the old delta, so any functional file without
absorption evidence FAILS as unabsorbed delta. Successor absorption is
judged at the successor merge: post-merge main edits/import rewires do
not un-absorb a carried file (the #8067/#8073/#8069 simulation
failure). Mechanical classification (#8478) additionally proves, per
old functional file and only after successor merged + declared + same
issue: `main-absorbed` (every old-delta hunk covered in current main,
incl. a census baseline superseded by newer main; evidence names the
main sha — closing loses nothing, and it is never mislabelled as
successor absorption), `archived` / `moved-evolved` (the
path-mirrored `archive/<path>` / `.deprecated` candidate or a moved
candidate's text covers every old-delta hunk, `moved_to` named), and
`obsolete-generated` (the bundle emits a generated evidence record —
deterministic record id + mechanical facts — and one
`Obsolete-Approval: record=<id>` comment by someone other than the old
PR author approves it; approver ≠ proposer on every path, sensitive
security/money paths included, never bypassed; no hand per-file
claims, and the record alone never closes; a sensitive-path
obsolete-import outcome against main/archive/moved candidates routes
to this generated record, never relabelled main-absorbed; an approved
generated record takes precedence over a hand claim for the same path,
so a sensitive-path claim without an authenticated proposal can still
be approved mechanically, approver ≠ proposer unchanged). The old
delta is judged against the true merge-base (compare API), never the
current base-branch tip in `base.sha`, which made successor-evolved
fail on main-side evolution the old PR never made. Same-issue accepts
the structured `Related: owner/repo#N` line and a title slice suffix
`(#N 6c-0)`. Genuine unabsorbed delta
still FAILS closed with files named and the harvest path stated. For security/money paths,
`deleted`/`obsolete` additionally require the equivalence claim to be
approved by someone other than the proposer (the claim comment's author is
the approver; approver ≠ proposer). Classifier clauses (`scripts/supraops/deliver/pr_closure/classify*.py`, CAIO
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
claim like `deleted`/`obsolete`. PASS posts the proof bundle,
auto-closes the old PR, and deletes its branch; mismatch alerts and does
not close, and an unmerged successor leaves the old PR open. The watchdog
accepts recorded proof only after re-verifying it — a `superseded` label
alone is never proof and never bypasses absorption. No collaborator
wait (owner directive 2026-12-26): the owning lane creates the
successor/superseding PR itself, verifies it itself, and closes its
own superseded PR itself; when the disposition names the merged
successor (`reason=superseded-by-...`) the PR author may author it.
Plain self-approval without a named merged successor still fails.
The `approver ≠ proposer` lines above govern only the generated
obsolete-record / equivalence-claim paths; they never make a lane
wait on a collaborator to close its own superseded PR once the
merged successor is named and verified.
Joint successors
(content landed through several PRs, e.g. #7813 via #8242 + #8296) are
declared with `Joint-Successors: #<a>, #<b>` (or `Supersedes #<old>
jointly with #<other>`); the bundle takes the comma-separated set
(`python3 -m pr_closure bundle <old> <a>,<b> <out>`) and absorption is the
union over all their merge trees. Any joint successor unmerged or
without a merge commit, any declared joint member missing from the
bundle, or any undeclared successor FAILS the whole proof closed — a
partial union never closes the old PR. A `workflow_dispatch`
replay naming an already-merged successor runs the same closure
retroactively. The bundle builder passes every JSON payload through
files, never argv/env: a large old PR (#8346, 677 files) makes the
absorption JSON exceed Linux `MAX_ARG_STRLEN` (128 KiB per argument),
and `jq --argjson "$big"` died with `Argument list too long` inside
`close-superseded` on successor #8354's merge — no proof, no held
comment, old PR left open dirty; the proof comment likewise caps
file/evidence lists with counts (full evidence in verifier JSON) to
fit GitHub's 65,536-char comment limit. Large-PR bundle building is covered
by a behaviour test. Blob lookups read recursive trees fetched once
per ref (old head/base, each merge commit; truncated tree falls back
to the contents API), not one contents call per file, and joint
`deleted` evidence requires absence from every successor merge tree.
A bundle-builder failure must still fail closed
(old PR stays open) and surface as a held alert, never a silent crash.

### 3.2 Regression Suite (`tests/safe_pr_closure_workflow.test.ts`)
The tool is covered by 5/5 automated Vitest tests executing in an isolated temporary Git repository:
- Verifies clean pass when comparing `main` against `main`.
- Verifies clean pass when comparing fully merged branches.
- Verifies failure when comparing branches with unmerged functional files.
- Verifies emergency override flag handling.
- Verifies changelog fragment filtering.

---

## 4. Defense Layer 2: Zero-Bypass Server-Side Watchdog

Because GitHub's UI and API do not support native pre-close webhooks, a user or external automation could theoretically bypass the local script by calling `gh pr close` or clicking "Close pull request" directly.

The **PR Closure Watchdog** ([`.github/workflows/pr-closed.yml (closure-watchdog job)`](../../.github/workflows/pr-closed.yml (closure-watchdog job))) provides server-side enforcement:

### 4.1 Trigger & Conditions
- Trigger: `pull_request_target: [closed]`
- Filter: `if: github.event.pull_request.merged == false`
- Runner: Pinned `ubuntu-24.04`
- Permissions: `contents: read`, `pull-requests: write`, `issues: write`

### 4.2 Automated Remediation Flow
1. **Fetch Head Tree**: Fetches the closed PR's head SHA from the repository.
2. **Execute Engine**: Runs the `pr_closure watchdog` entrypoint, which verifies `"$HEAD_SHA"` against `origin/main` (ignore-changelog, JSON verdict).
3. **If Clean**: Logs verification success and exits cleanly.
4. **If Unmerged Changes Detected**:
   - Compiles a Markdown summary of all abandoned files.
   - Automatically reopens the pull request via `gh pr reopen "$PR_NUMBER"` with a detailed alert comment.
   - Attaches the `unmerged-work-detected` label.
   - **Deleted Branch Fallback**: If the branch was deleted during closure preventing reopening, it automatically opens an incident issue titled `[watchdog] PR #<num> closed with unmerged work: <title>` containing the exact commit SHA and branch rescue commands before Git garbage collection occurs.

---

## 5. Operational Protocols for Agents

### 5.1 Single-Lease Issue Claiming
To prevent duplicative parallel branches:
1. Before cutting a branch, agents must query active pull requests:
   ```bash
   gh pr list --search "<issue-number> in:title"
   ```
2. If an active branch or PR already exists, the agent must inspect or collaborate on the existing branch rather than dispatching a duplicate.
3. When starting work, record an explicit claim comment on the issue:
   ```markdown
   ## Agent Claim: #<agent-id> (branch: feat/<issue>-<slug>)
   ```

### 5.2 Delta Harvest Protocol
When two pull requests deliver overlapping work:
1. Never race to merge one and blindly close the other.
2. Once the first PR merges into `main`, immediately rebase the second PR:
   ```bash
   git checkout <second-branch>
   git fetch origin main
   git rebase origin/main
   ```
3. Evaluate the remaining diff (`git diff origin/main...HEAD --stat`):
   - If the remaining diff contains valuable features or tests, push the rebased branch and allow the secondary PR to merge its additive contribution.
   - If the remaining diff is truly empty, run `scripts/supraops/verify/verify-superseded.sh <branch>` and close the PR with the verification output attached.

---

<!-- Moved verbatim from gitops.md under #7724; gitops keeps a pointer. -->

## 24. Anti-work-loss policy: diff-before-close and single-lease claiming (#3437)

Full architecture specification and lifecycle diagrams: [`docs/agents/anti-work-loss.md`](anti-work-loss.md).

Multi-developer and multi-agent execution environments face a structural risk of premature closure and work loss when multiple lanes interact with the same issue or epic:

1. **Diff-Before-Close Rule**:
   - An open PR or branch must NEVER be closed as "superseded", "duplicate", or "redundant" based purely on issue number, PR title, or verbal intent.
   - Before any closure command is run, the operator must execute `PYTHONPATH=scripts/supraops/deliver:scripts/supraops python3 -m pr_closure <branch>` (or `scripts/supraops/verify/verify-superseded.sh <branch>`).
   - If the script outputs exit code 1 (indicating non-empty unmerged changes in `src/`, `tests/`, `scripts/`, or `docs/`), closing the PR is strictly prohibited.
   - The unmerged work must be harvested: either rebase the branch onto `origin/main` to merge the residual contribution, or file a dedicated follow-up issue with the unique commit references before closing the original PR.

2. **Single-Lease Issue Claiming**:
   - Before an agent cuts a branch or begins work on an issue, it must search for existing branches or pull requests targeting that issue:
     ```bash
     gh pr list --search "<issue-number> in:title"
     ```
   - If an active branch or PR already exists, the agent must inspect it rather than dispatching a duplicative implementation.
   - An agent starting work should record an issue claim comment (`## Agent Claim: #<agent>-<id>`) to provide explicit visibility across lanes.

3. **Delta Harvest Protocol**:
   - When two PRs land overlapping changes for an issue, the second PR is never simply abandoned. The second branch is rebased on `origin/main`, tested against the merged base, and evaluated for its additive delta.

### Zero-approval closure (#8818, Mars 2026-12-26)

Superseded closure: zero approval, builder self-close on verifier
PASS, bundle audit record only, discard exceptions fail closed
until harvested/proven absorbed. Structured Supersedes dispatch
posts a verdict per declared old PR. Policy:
`config/ci/pr-closure.json` closure; logic
`scripts/supraops/deliver/pr_closure/`.


## Harvest self-close (#8866, owner 2026-12-26)

Successor creator self-closes a superseded PR: structured
`Superseded by #<successor>` (merged) plus `Harvested: #<issue>`
(or `Residue: #<issue>`) naming the open follow-up issue carrying
genuine unabsorbed delta. Watchdog verifies merged successor +
open harvest issue mechanically and stays closed; no collaborator
verifier. Fail closed if successor unmerged or harvest issue closed.

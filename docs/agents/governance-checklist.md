# Governance checklist — daily lead duty

Status: Active, 2026-12-13 (#7724). Home:
`docs/agents/governance-checklist.md`, indexed from the process index
(#7724), referenced by the Composable Platform Program plan §6 and each
role document's Operating mechanism section. Owner: SupraPod (base
platform); executed daily by the rotation lead under program #7665.

## Purpose

SupraWays and rules define what good looks like; this checklist is what
the daily lead actually checks. Every row maps a failure class to its
governing way/rule and the evidence that proves or clears it. A finding
is named, root-caused, and mechanism-fixed or filed the same day under
the owning capability program, or SupraPod #7697 when cross-cutting.
Counting detects; it never substitutes for fixing.

## Daily checklist

| # | Failure class | Governing way / rule | Evidence to check |
|---|---|---|---|
| 1 | Oversized file; split-on-touch / move-on-touch not applied | suprahub-SW-1 singular responsibility; split/move-on-touch | Yesterday's PRs touching oversized files without same-slice extraction; census/line-budget pin output (#7728) |
| 2 | Unjustified custom build | Leverage way suprahub-SW-10 (#7723) | PR `Reuse class:` evidence: Supra door → tech-stack library → third-party behind port → custom with named grounds |
| 3 | Unpromoted document | Documentation-promotion process | Local-only documents older than a day; documents created yesterday not filed or committed |
| 4 | Inline Drizzle / SQL outside data adapters | Data-layer rule: statements only in adapters | Code search for query-builder/SQL outside `src/data/` adapters and capability data homes |
| 5 | Non-batch multi-statement writes | ADR 0044: ACID via transactions, batch writes, conditional writes | Multi-statement write paths without `batch()`/transaction; partial-write risk named |
| 6 | Reach-in imports | suprahub-SW-3 consume via ports/barrel | Imports bypassing `@supra/*` barrel; consumers importing capability internals |
| 7 | Fabricated surface | No fabricated surfaces: implement, never delete the mention | Advertised UI/docs/endpoints without backing implementation, file/line evidence |
| 8 | Deterministic code in agent/DO | No DOs for deterministic work; agent = thin think wrapper | Agent/DO classes owning logic, data, config, or doors; deterministic code outside capability homes |
| 9 | PR recreation / queue eviction / journal collision | Delivery process (gitops); parameterized delivery #7712 | PRs recreated, evicted, or colliding yesterday; cause named, mechanism fix filed under SupraPod |
| 10 | Capability no movement, no blocker | Daily governance: movement or named blocker | Each capability program: moved yesterday or blocker named; silence is a finding |
| 11 | Duplicate implementation | suprahub-SW-1; One-Way Building suprahub-SW-5 | Second implementation of a responsibility; register/census evidence |
| 12 | Legacy API surface not V2 | V2 api/mcp/services: one zod schema, parallel doors | Touched surfaces not converged to `/api/v2/` + MCP door; legacy-only endpoints named |

## Duty outcome

A duty day produces: failures named by class, root causes, mechanism
fixes made or filed, improvement sub-issues filed under capability
programs. A run producing none reports itself as failed duty. Lead
posts morning, confirms evening; co-lead 1 checks by midday, co-lead 2
by evening; owner only for decisions. Measurement is daily by failure
class, target zero, no monthly rollup.

## Token quota constraint

Owner directive 2026-12-13 20:39 EST: governance checklist runs within
the existing weekly token quota — no additional token expenditure.
Checks are mechanical/pin-based where possible; duty runs stop if
quota is exhausted.

## Enforcement

Rows graduate to mechanism as pins land: census/line-budget pin (#7728)
covers rows 1, 4, 6, 11; Policy Gate reuse evidence covers row 2;
process index (#7724) keeps this checklist discoverable. Until a row is
mechanized, the lead checks it manually — the checklist is the interim
mechanism, never an excuse to skip.

---

## Appendix: GitOps anti-stale checklist (merged from gitops-checklist.md, #7724)

# GitOps Anti-Stale & Work-Loss Prevention Checklist

> **Authority**: Governed by [`docs/agents/gitops.md`](gitops.md) (§11, §18, §22, §24) and [`AGENTS.md`](../../AGENTS.md).
> **Purpose**: Ensure that stale code, outdated PR branches, and discarded commits cannot be replayed or silently regress `main`, while guaranteeing zero work-loss on abandoned or superseded pull requests.

---

## 1. Multi-Layer Defense Architecture

The cfagent platform enforces six continuous layers of defense across development, pre-flight, pull request validation, queue admission, and post-merge monitoring:

```mermaid
flowchart TD
    subgraph Layer1["1. Local / Pre-Flight"]
        A["Fresh Branch from origin/main\n(git fetch origin main)"] --> B["TDD Red-to-Green & Verification\n(Typecheck + Tests)"]
    end

    subgraph Layer2["2. PR Creation & Policy Gate"]
        B --> C["Automated Policy Gate\n(scripts/ci/policy_gate.py)"]
        C --> D{"Rule (f) Base Fresh?\nRule (i) Zero Deletions?\nRule (e) Changelog Added?"}
        D -- "Violated" --> Reject1["Block PR Head\n(Red Status)"]
    end

    subgraph Layer3["3. PR Closure Watchdog"]
        E["PR Closed Without Merge"] --> F["Watchdog Action\n(pr-closed.yml (closure-watchdog job))"]
        F --> G{"Unmerged Code vs main?"}
        G -- "Yes" --> H["Auto-Reopen PR\n& Notify Author"]
        G -- "No" --> CleanClose["Safe Close Recorded"]
    end

    subgraph Layer4["4. Pre-Close CLI Verification"]
        I["Agent Closing Superseded PR"] --> J["verify_pr_closure.py\n(Diff-Before-Close)"]
        J --> K{"Unmerged Code?"}
        K -- "Yes" --> BlockClose["Refuse Close Until\nRebased or Carved Out"]
        K -- "No" --> AllowClose["Allow PR Closure"]
    end

    subgraph Layer5["5. GitHub Merge Queue"]
        D -- "Passed" --> L["Enroll in Merge Queue\n(gh pr merge --auto)"]
        L --> M["Speculative Integration Branch\n(gh-readonly-queue/main/pr-...)"]
        M --> N["Full 4-Shard CI Battery\n(Node 22, CodeQL, Gitleaks, Build)"]
        N -- "main advanced or CI red" --> Evict["Auto-Evict from Queue"]
        N -- "All checks green" --> CommitMerge["Fast-Forward / Rebase Merge\ninto main"]
    end

    subgraph Layer6["6. Post-Merge Health"]
        CommitMerge --> O["Verify Post-Merge CI on main"]
        O --> P{"main Healthy?"}
        P -- "Red" --> Pause["Pause All Merges (§18.2)"]
        P -- "Green" --> Done["Issue Marked Done (§15)"]
    end
```

---

## 2. The 6 Automated Controls & Gates

### Control 1: Automated Policy Gate (`scripts/ci/policy_gate.py`)
- **Stale Base Detection (Rule `f`)**: Compares the PR merge base against `origin/main`. If the branch attempts to re-introduce older states or commits superseded by subsequent work on `main`, the gate fails.
- **Zero Deletions (Rule `i` / §22)**: Replaying old PRs that dropped files or lack recent additions is strictly forbidden. Files can only be deprecated in place naming their successor module.
- **Changelog Fragment (Rule `e`)**: Every functional PR must include a `changelog.d/<issue>.<type>.md` fragment documenting what changed.

### Control 2: GitHub Merge Queue (`gh-readonly-queue/main/pr-...`)
- **Speculative Head Testing**: PRs are never tested in isolation. The Merge Queue rebases the PR onto the current tip of `main` (along with preceding queued PRs) into a transient branch before executing the full suite.
- **Auto-Eviction on Race**: If `main` advances while tests run, the queued PR is automatically evicted, rebased, and re-tested, eliminating race-condition regressions.

### Control 3: Pre-Close Verification (`scripts/ci/verify_pr_closure.py` & `scripts/verify-superseded.sh`)
- **Diff-Before-Close Rule (§11, §24)**: Before an agent or developer closes any PR as "superseded" or "duplicate", they must run:
  ```bash
  python3 scripts/ci/verify_pr_closure.py <branch>
  ```
- If the semantic diff against `main` contains unmerged functional code, closing without rebasing or carving out the delta into an issue is prohibited.

### Control 4: Automated GitHub Actions Closure Watchdog (`.github/workflows/pr-closed.yml (closure-watchdog job)`)
- Triggered automatically on all `pull_request_target: [closed]` events across the repository.
- If a PR is closed without merge while its branch contains unmerged functional code, the watchdog posts an unmerged code report and **immediately auto-reopens the PR**.

### Control 5: Post-Merge CI Health Freeze (GitOps §18.2)
- Merging onto an unhealthy `main` is strictly prohibited.
- If post-merge CI on `main` turns red, all merges are immediately paused until `main` is restored to green.

### Control 6: Linear History & Strategy Flags Prohibition
- Always use `gh pr merge --auto` without strategy flags (`--rebase`, `--squash`, or `--merge`). The Merge Queue ruleset manages the rebase merge method.

---

## 3. Developer & Agent Verification Checklist

Use this checklist before opening, closing, or merging any branch:

| Step | Action | Command / Check |
| :--- | :--- | :--- |
| **1. Fresh Base** | Ensure branch is cut from current `main` | `git fetch origin main && git rebase origin/main` |
| **2. TDD & Types** | Red-to-green tests and type safety | `npx tsc --noEmit && npm test` |
| **3. Policy Check** | Run local diff-only policy gate | `python3 scripts/ci/policy_gate.py --base origin/main --head HEAD --diff-only` |
| **4. Zero Deletions**| Confirm no files are deleted | `git diff --cached --diff-filter=D --summary` (must be empty) |
| **5. Changelog** | Confirm fragment exists | `changelog.d/<issue>.<type>.md` |
| **6. Auto-Merge** | Enroll in merge queue | `gh pr merge <pr_number> --auto` |
| **7. Close Verify** | Before closing unmerged PRs | `python3 scripts/ci/verify_pr_closure.py <branch>` |
| **8. Post-Merge** | Confirm main is green | `gh run list --branch main --limit 3` |

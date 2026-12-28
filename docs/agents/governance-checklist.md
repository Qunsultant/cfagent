# Governance checklist — daily lead duty (sole duty: prove SupraOne today)

Status: Active, 2026-12-13 (#7724). Home:
`docs/agents/governance-checklist.md`, indexed from the process index
(#7724), referenced by the Composable Platform Program plan §6 and each
role document's Operating mechanism section. Owner: SupraPod (base
platform); executed daily by the rotation lead under program #7665.

## Purpose

SupraWays and rules define what good looks like; this checklist is what
the daily lead actually checks. Every row maps a failure class to its
governing way/rule and the evidence that proves or clears it. A finding
is named, root-caused, and reported to CEO/owner the same day with
the mechanism fix that would be made — never filed from duty
(owner 2026-12-26; `docs/supra/supraops.md` "No unasked filing").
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
| 13 | Guard workflow silently not running (startup_failure, blocked trigger, dead schedule) | Anti-work-loss (gitops §11, §24); a guard that does not run is a finding, not a pass | Actions: any run concluding `startup_failure` since yesterday; each `pull_request_target` workflow (register via process index) has an Active event policy and a successful run within 7 days; review everything the watchdog filed since yesterday (`self-heal` label: new issues named by class, duplicates merged, stale open ones aged with owner lane); startup-failure issues triaged same day |
| 14 | Shared/duplicated table, projection or read-model copy | suprasec-SW-3 table-ownership way (owner ruling 2026-12-17: no projections) | Table-ownership registry census (#7911): table claimed by two schemas, non-owner direct table access, synced local copy of another hub's data |

## Duty outcome

Canonical duty definition: [`../supra/supraone.md`](../supra/supraone.md) §5. This checklist is the lead's mechanical instrument for that duty; it does not define a competing duty.

A duty day produces mechanically generated SupraOne proof: gate
results, census deltas, dispositions, archive-review convergence
(94 successor-less baseline to zero by 2026-12-30), failures named by
class, root causes, and mechanism fixes that would be made reported
to CEO/owner — duty files nothing (owner 2026-12-26). A run
producing no proof reports itself as failed duty. Lead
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
        B --> C["Automated Policy Gate\n(scripts/supraops/verify/policy_gate.py)"]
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

### Control 1: Automated Policy Gate (`scripts/supraops/verify/policy_gate.py`)
- **Stale Base Detection (Rule `f`)**: Compares the PR merge base against `origin/main`. If the branch attempts to re-introduce older states or commits superseded by subsequent work on `main`, the gate fails.
- **Zero Deletions (Rule `i` / §22)**: Replaying old PRs that dropped files or lack recent additions is strictly forbidden. Files can only be deprecated in place naming their successor module.
- **Changelog Fragment (Rule `e`)**: Every functional PR must include a `changelog.d/<issue>.<type>.md` fragment documenting what changed.

### Control 2: GitHub Merge Queue (`gh-readonly-queue/main/pr-...`)
- **Speculative Head Testing**: PRs are never tested in isolation. The Merge Queue rebases the PR onto the current tip of `main` (along with preceding queued PRs) into a transient branch before executing the full suite.
- **Auto-Eviction on Race**: If `main` advances while tests run, the queued PR is automatically evicted, rebased, and re-tested, eliminating race-condition regressions.

### Control 3: Pre-Close Verification (`scripts/supraops/verify_pr_closure.py` & `scripts/supraops/verify/verify-superseded.sh`)
- **Diff-Before-Close Rule (§11, §24)**: Before an agent or developer closes any PR as "superseded" or "duplicate", they must run:
  ```bash
  python3 scripts/supraops/verify_pr_closure.py <branch>
  ```
- If the semantic diff against `main` contains unmerged functional code, closing without rebasing or carving out the delta into an issue is prohibited.

### Control 4: Automated GitHub Actions Closure Watchdog (`.github/workflows/pr-closed.yml (closure-watchdog job)`)
- Triggered automatically on all `pull_request_target: [closed]` events across the repository.
- If a PR is closed without merge while its branch contains unmerged functional code, the watchdog posts an unmerged code report and **immediately auto-reopens the PR**.

### Control 5: Post-Merge CI Health Freeze (GitOps §18.2)
- Merging onto an unhealthy `main` is strictly prohibited.
- If post-merge CI on `main` turns red, all merges are immediately paused until `main` is restored to green.

### Control 6: Linear History & Strategy Flags Prohibition
- Always use `gh pr merge --auto` without strategy flags (`--rebase`, `--squash`, or `--merge`). Merge Queue manages method from `config/ci/enrollment.json`: SQUASH default, REBASE allowed (#7712); never pass strategy flags.

---

## 3. Developer & Agent Verification Checklist

Use this checklist before opening, closing, or merging any branch:

| Step | Action | Command / Check |
| :--- | :--- | :--- |
| **1. Fresh Base** | Ensure branch is cut from current `main` | `git fetch origin main && git rebase origin/main` |
| **2. TDD & Types** | Red-to-green tests and type safety | `npx tsc --noEmit && npm test` |
| **3. Policy Check** | Run local diff-only policy gate | `python3 scripts/supraops/verify/policy_gate.py --base origin/main --head HEAD --diff-only` |
| **4. Zero Deletions**| Confirm no files are deleted | `git diff --cached --diff-filter=D --summary` (must be empty) |
| **5. Changelog** | Confirm fragment exists | `changelog.d/<issue>.<type>.md` |
| **6. Auto-Merge** | Enroll in merge queue | `gh pr merge <pr_number> --auto` |
| **7. Close Verify** | Before closing unmerged PRs | `python3 scripts/supraops/verify_pr_closure.py <branch>` |
| **8. Post-Merge** | Confirm main is green | `gh run list --branch main --limit 3` |

---

## Appendix: governance-v2 (merged, #7724)

# Governance v2 — why it exists, what value it creates, and how agents use it

**Status note:** this document is the map, not the record. Under the
one-document model (`docs/agents/gitops.md` §5), each issue holds its own full
record and its §15 completion report is the single source of truth for that
item. This document summarizes and links; it never replaces an issue, a §15,
or an ADR. If this document and an issue disagree, the issue wins — and this
document gets corrected.

**Program record:** epic OpenAIMP/cfagent#1872 (goal, acceptance, rollout,
rollback). **Policy:** `docs/agents/gitops.md`. **Templates:**
`.github/pull_request_template.md`, `.github/ISSUE_TEMPLATE/`.

## Why this program exists

Issue/PR templates, labels, and governance fields grew piecemeal: one web
issue form, a PR template that was only a pointer, no title or type
conventions, related issues recorded inconsistently, and §15 completion
reports that named follow-ups in prose where nothing tracked them.
Governance frameworks (SAFe, COBIT, ITIL, ISTQB, SQuaRE, EABOK/ABOK,
GoF/SOLID/GRASP) were invoked ad hoc, with no systematic mapping to
issue/PR fields, so reviews could not check them.

Two failures made the cost concrete:

- **Lost work.** Follow-ups buried in §15 prose decayed: #1718 residuals
  (chain-mode delivery, email/webhook legs still sending success on
  below-floor runs), #1785 live proof still owed, #945 smoke tests, DST
  schedule shifts, Flagship flag verification, #1817 close-out. None of
  these were issues; all of them were sentences.
- **Wasted cycles.** PR #1863 burned a whole gate cycle on metadata (blank
  template body, no hashtag, no fragment). A stack was built on the
  assumption #1279 had landed when it had not (#1310). A flag-port
  implementation duplicated a collaborator's work (#1806) because reuse
  was not checkable from the issue.

## Principle: a schema, not documentation

Templates and labels are infrastructure, not paperwork. Their value is
what the structure lets you do afterward: search it, automate over it,
trace through it, measure it. Without consumers, this program is
documentation for its own sake — and must be cut, not defended.

Rules that enforce this (proposed on epic #1872, owner decision pending
where noted):

- **No field without a consumer.** Every template field names who reads it
  and what decision or automation it feeds. Fields with no consumer after
  one quarter are removed.
- **Behavior-change value tests, not merged docs.** Each phase below is
  judged by an observed change (a rate, a count, a time), never by the
  fact that a document merged.
- **Kill criteria.** If a phase fails its value test, it is cut or
  trimmed. The scorecard is the most droppable piece: if no owner
  decision traces to it in a quarter, it goes.
- **Documents don't change behavior; gates, automation, and measured
  outcomes do.** Evidence: gitops §17.4 already said post-merge
  verification matters, yet the 2026-10-22 stale-base incident happened
  anyway.

## Phases: why, value, value test, status

Title conventions (gitops §5): `[Enterprise Architecture] - ` with
`ent-arch` + `architecture`; `[Bug] - ` with `bug`; `[Enhancement] - `
with `enhancement`; `[Fix] - ` with `fix`; `[Hotfix] - ` with `hotfix`
(urgent production fix; emergency rules §18.2 still apply). Title prefix
and type label must match; the `lane:<lane>` label is still required on
top. Conventions are enforced by review, not by Policy Gate code.

| Phase | Why it exists | Value it creates | Value test | Status |
|---|---|---|---|---|
| G1 — templates, labels, titles, traceability (OpenAIMP/cfagent#1873) | No title/type taxonomy; related issues inconsistent; only one web form | Fewer wasted gate cycles; findable work (list all hotfixes, all architecture decisions); PRs self-describe type, relationships, surfaces | First-pass Policy Gate rate on new PRs, measured over 20 PRs | DONE — PR #1878 (templates, §5 conventions) + PR #1882 (acceptance test: new issue + PR under the conventions passed first time). Labels `fix`, `hotfix`, `ent-arch` created by owner via web UI 2026-10-27 |
| G2 — §15 follow-up ledger (OpenAIMP/cfagent#1874) | Remaining work exists only in completion-report prose | Nothing discovered gets lost: every follow-up becomes tracked work or an explicit deferral | Backfill audit count of buried follow-ups; then zero unledgered follow-ups at close | OPEN — rule + backfill audit not yet built |
| G3 — work management + COBIT + scorecard (OpenAIMP/cfagent#1875) | Prioritization, cadence, accountability implicit; no program visibility | Owner visibility without interrogation: where effort goes, what is blocked, gate health | Scorecard published monthly for 3 months; a decision traces to it or it is dropped | OPEN |
| G4 — architecture per EABOK/ABOK + patterns (OpenAIMP/cfagent#1876) | Decisions as prose; no trade-off record; no proactive gap analysis | Design errors caught before they become incidents (the #1819 lesson: an unchecked "no cap" assumption + unmeasured resource use); no duplicated parallel work | Architecture-significant issues carry a trade-off matrix; review catches gaps that change decisions | OPEN — starter architecture section already in `enterprise_architecture.md`; full section is this phase |
| G5 — ITIL per-PR service + ISTQB/SQuaRE quality (OpenAIMP/cfagent#1877) | PRs prove code correctness, not service fitness | Catches "tests pass, service wrong" (the #1718 false-success class: technically successful deliveries with wrong content) | Warranty notes verified post-merge; user-facing wrong-output incidents trend down | OPEN |
| G6 — ITIL incident/problem/known-error (OpenAIMP/cfagent#1883) | No incident/problem distinction, severity, workaround, or known-error record | Faster recovery (next incident starts from a record, not from zero); no repeat firefighting (the screener family #1718/#1785/#1789 is one system failing three ways) | Incidents carry severity + workaround + timeline; time-to-workaround-documented | OPEN — needs templates + labels `incident`, `problem`, `known-error` (owner web-UI step) |

Related, not part of the phases: full-automation proposal
OpenAIMP/cfagent#1869 (standing authorization replaces per-case approval
for routine steps; never-list, exceptions, emergencies, releases, and
lane gates stay human-only). Owner decision pending; nothing adopted
until decided.

## Sequencing by value, not framework order

G1 (done) → G2 (lost work is happening now) → G6 (incidents recur) →
G3 scorecard (visibility) → G4/G5 (review discipline). A phase's
dependencies are in its issue; this order is about value, not about the
order the frameworks were named.

## Measurement: definitions, sources, cadence, limits

**Measured today, automatically:** CI check-runs per commit (green/red +
timestamps), deploy runs on push to main, CodeQL alerts, Policy Gate
pass/fail per PR. Nothing else is measured today; everything else has
been ad-hoc API queries, not a system.

**Going to measure** (monthly workflow run, posted on epic #1872 — no
dashboard; a dashboard now would be the theater this program guards
against. Collector: `.github/workflows/governance-scorecard.yml`
(created via web UI, see OpenAIMP/cfagent#1893); a manual agent run
remains the fallback if the workflow is unavailable):

- **First-pass gate rate** (G1): share of PRs whose first head gets all
  required checks green with no branch update and no body fix. Source:
  check-runs per PR head. Failures must be classified as §18.2 requires
  (an aggregator-cancel artifact is not a test failure); never report a
  bare total.
- **Ledger compliance** (G2): backfill count, then share of closed issues
  with a complete ledger, and follow-up closure time. Source: §15 text +
  linked issues.
- **Scorecard** (G3): four perspectives, every number traced to a link —
  gate pass rate, post-merge red rate, merged count, template adoption,
  audit closure rate.
- **Architecture coverage** (G4): share of architecture-significant
  issues carrying a trade-off matrix; review-caught gaps that changed a
  decision.
- **Warranty verification** (G5): share of PRs with warranty notes
  verified post-merge; user-facing wrong-output incidents.
- **Incident discipline** (G6): share of incidents with severity +
  workaround + timeline; time-to-workaround-documented; repeat-incident
  rate (incidents sharing one problem).

**Limits, stated not hidden:** metrics don't prove causation (a falling
gate-failure rate could mean easier PRs, not better templates — report
PR mix alongside); numbers are small (a handful of PRs a month), so
counts always accompany percentages.

## How agents use this system

1. **Start from the templates, not from this document.** The governance
   is encoded in the fields: Type, Related issues (parent epic,
   blocks/blocked-by, related, supersedes), Surfaces (UX/CLI/API/MCP),
   Architecture section, Follow-ups ledger. An agent opening an issue or
   PR is guided by the form; this document is the reference when the
   agent asks why a field exists.
2. **Read the phase issue before starting phase work.** The phase issue
   holds scope, acceptance, and dependencies; this document holds the
   why and the value test. Both are needed; neither replaces the other.
3. **Follow the issue workflow agents already follow** (gitops §5, §9,
   §11): claim with the `## Agent` hashtag, branch, PR as a pointer to
   the issue, green gate on the current merge with main, post-merge
   verification, §15 completion report with the follow-ups ledger
   (G2 rule, once landed) before close.
4. **Review against the value tests, not the document count.** A
   reviewer checks: does the title/label match? Are related issues
   roled? Are surfaces named? Is every follow-up ledgered? Is the
   trade-off matrix present on architecture-significant work?
5. **Find work by labels and titles, not by memory.** `ent-arch`,
   `epic`, `incident`, `problem`, `hotfix`, `fix`, `bug`, `enhancement`,
   `lane:<lane>` plus the title prefixes are the query surface. If a
   category cannot be listed by label, the taxonomy has a gap — file it.

## What this system deliberately does NOT rely on

- **Chat history.** Conversations compact and disappear; anything that
  matters must land in an issue, a §15, an ADR, or this document.
- **Any single agent's memory.** Lanes communicate via shared artifacts
  (GitHub issues/PRs/comments, the Drive Doc, event/webhook activation),
  not direct chat. If only one agent's memory holds it, it is lost.
- **A second record.** This document never duplicates an issue's full
  report or an ADR's reasoning; it links to them. Duplicated records
  drift; links don't.

## Related records

- Epic: OpenAIMP/cfagent#1872 · G1 #1873 · G2 #1874 · G3 #1875 ·
  G4 #1876 · G5 #1877 · G6 #1883 · Automation proposal #1869
- Policy: `docs/agents/gitops.md` (§5 templates/metadata, §9 PR
  requirements, §11 merge policy, §15 completion reports)
- Templates: `.github/pull_request_template.md`,
  `.github/ISSUE_TEMPLATE/` (`task.md`, `bug_report.md`,
  `enterprise_architecture.md`)
- Decisions: `docs/architecture/adr/` (hard-to-reverse and cross-cutting
  decisions; this program's own hard decisions belong there as ADRs when
  adopted)

## Governance checklist — quality way, first-attempt merge (suprahub-SW-21)

Goal: every PR merges on the first attempt. Daily duty lead checks each
item mechanically; a failure is named, root-caused, and mechanism-fixed
the same day.

| # | Check | Evidence | Enforcement |
|---|---|---|---|
| 1 | Branch rebased on fresh main before push | preflight stale-base verdict | `scripts/supraops/deliver/preflight.mjs` fails when behind |
| 2 | Preflight green locally (CI replication) | preflight output on pushed head | mark-ready only after green |
| 3 | Pin impact preview reviewed | triggered pin suites named | pin registry `config/pin-registry.json` |
| 4 | Affected tests selected, not full suite by default | selector mode + count in CI | import graph + pin registry + textual refs |
| 5 | Cross-cutting diff runs full suite | classify mode=full | fail-safe fallback in selector |
| 6 | New tests mirrored `tests/supra/<capability>/` | path census | catalogue/census pin; flat suites migrate on touch |
| 7 | Pins registered, no scattered unregistered pins | pin catalogue test | `tests/pin_catalogue.test.ts` |
| 8 | Redundant tests archived deprecated, never plain-deleted | archive successor in diff | Policy Gate no-deletion |
| 9 | Draft first, ready only CI-green | PR state history | merge queue required checks |
| 10 | Nightly full suite green on main | scheduled run | selection miss bounded <1 day |
| 11 | Flaky tests quarantined with owner + expiry | quarantine registry | duty review |
| 12 | First-attempt merge rate measured per lane | PR CI history | daily governance report |
| 13 | Minimum documentation updated in the same PR (below) | doc paths in PR diff, or explicit no-change per document | review + census pin on capability/hub/way inventory |

Audit 2026-12-15: fleet not yet following — 0 of 2,653 tests mirrored
under `tests/supra/`; recent PRs #7744/#7751/#7752/#7755 all red on
first CI rounds. Mechanism lands with #7748; conformance is measured
by item 12, not asserted.

### Minimum documentation update — every PR (item 13)

Documentation is maintained in the same PR as the change, never as a
follow-up and never local-only. For every capability a PR touches, the
PR updates — or explicitly states no-change for — each of:

1. **Capability document** — `docs/supra/supra<capability>.md` (owner,
   boundary, doors, current state). Ownership is single-sourced in
   `docs/supra/suprahub.md` §1/§3B; an ownership change re-derives
   counts and every ownership table/diagram there in the same PR.
2. **SupraWay document** — `docs/supra/supraways/supra<capability>-supraway.md`
   plus the catalogue `docs/supra/supraway.md` when a way is added,
   changed, or renumbered.
3. **Design document** — `docs/architecture/solution/` (capability design
   record) and `docs/architecture/adr/` when the PR makes or reverses a
   hard-to-reverse decision; a PR with no design change says so.
4. **Hub document** — `docs/supra/hubs/<hub>.md` for the owning hub
   (capabilities owned, doors, deployment, ownership).
5. **Changelog fragment** — `changelog.d/<issue>-<slug>.md` in the same PR.
6. **Process documents** when process changes — `docs/agents/gitops.md`,
   this checklist, `docs/agents/skills.md` router, PR template — kept in
   sync in the same PR; the PR body's `Process documentation impact:`
   line names them or states none.

Inventory reviewed 2026-12-15 (main): 31 capability programs; capability
documents in `docs/supra/` (one per capability, plus `suprahub.md`,
`supralab.md`, `supraway.md`, `suprapod.md`, `product-master.md`);
30 capability SupraWay documents in `docs/supra/supraways/` (SupraPod
has none yet — gap); hub documents: only `docs/supra/hubs/sechub.md`
exists of 11 hubs (remaining hubs follow as their programs reach
slice 1 — gap, named); design records: 15 in
`docs/architecture/solution/`, 37 ADRs in `docs/architecture/adr/`;
process: `docs/agents/` (gitops, skills, governance, deprecation,
documentation-promotion). A missing document in this inventory is a
named gap filed under its capability program, never silently absent.
Moved here from the archived governance-v2 on the #7749 rebase onto
post-#7724 main, per that note — not lost in the consolidation.


| 14 | Unindexed document, flat ADR, RCA/verification in architecture folder, PR without document update/no-change statement | document-index.md (#8003) | Not in docs/index.md/hub index; ADR outside docs/architecture/adr/<domain>/; evidence not on issue; PR body missing document matrix |

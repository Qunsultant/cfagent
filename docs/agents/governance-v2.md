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

## Unified preflight conformance checklist — every agent, every PR (suprahub-SW-21)

**One checklist, no per-lane variants.** Every agent runs this preflight
**before publishing** a PR (and again on the pushed head before mark-ready).
Goal: **every PR merges on the first attempt** — code and docs green before
publish, not blocked after (owner + CEO-aimp direction, 2026-12-15, after
PR #7755: a small change went CI-red for rounds because scattered pins
verifying provider order/values were only partly updated and Tier 1
affected selection was incomplete). A checklist item is satisfied only by
its named mechanical evidence; "looks fine" is not evidence. Enforcement,
not manual memory: each item names the mechanism that fails the PR when it
is skipped. Daily duty lead checks conformance mechanically; a failure is
named, root-caused, and mechanism-fixed the same day; conformance is
measured by first-attempt merge rate per lane, never asserted.

### A. Claim, issue, and base — before writing code

- [ ] **A1. Issue exists and is template-conformant** — SupraHub title
  grammar, body mirror lines, Type/work-type label, linked program parent
  (sub-issue where related work). Evidence: issue number in branch/PR.
  Enforcement: issue-template check (Policy Gate check (n)); template pin.
- [ ] **A2. Branch-as-lock claim** — no live `fix/<issue>-*` branch or open
  PR for the issue (or its epic); claim branch created first from fresh
  main, claim comment posted. Evidence: branch name + claim comment.
- [ ] **A3. Fleet coordination** — work announced in #agentic-org before
  starting (issue#, surfaces touched); adjacent lanes' claims acknowledged;
  shared-surface boundary agreed on the issue before building; merge
  sequencing respected (no push/merge inside another lane's window).
- [ ] **A4. Fresh base / stale-base check** — fetched and rebased onto
  current main before any change and again before push; branch is not
  behind base head. Evidence: preflight stale-base verdict green.
  Enforcement: `scripts/ci/preflight.mjs` fails when behind; Policy Gate
  check (f) diagnostic.
- [ ] **A5. Regressions analysis first** — what used to work, what changed,
  whether the change is a regression; check main before building (no PR
  for a non-defect). Evidence: named in issue/PR body.

### B. Design conformance — before/while building

- [ ] **B1. Problem → solutions → recommendation** recorded (permanent
  solution only; no bridges, fallbacks, or temporary fixes), conforming to
  `docs/supra/`, stating specialization and generalization.
- [ ] **B2. ADD.md conformance** — ports/adapters, deterministic core,
  config-externalized values (no hardcoded), AOP-OTEL, one responsibility
  per file within line budget, split/move-on-touch. Evidence: `ADD.md
  conformance:` line in PR body. Enforcement: Policy Gate + census pins.
- [ ] **B3. Applicable SupraWays named** (not all decoratively) and followed
  — home/barrel/alias/registry, ports-only consumption, libraries/frameworks
  over custom code (leverage way), one implementation per slot.
  Evidence: ways named in PR body; barrel/census pins green.
- [ ] **B4. Reuse class declared** — reuse / enhancement / new with evidence;
  no duplicate implementation, no fabricated surface (advertised capability
  has a real implementation). Enforcement: Policy Gate check (l).
- [ ] **B5. Deterministic work stays deterministic** — no DO/agent/chat logic
  for deterministic operations; agents thin, delegating to API/MCP doors;
  default fail-closed; configurable, never either/or.

### C. Tests — only what the diff can affect, proven

- [ ] **C1. TDD (gitops §7)** — cases defined (happy, invalid, boundary,
  authorization, failure/recovery, concurrency, regression), red observed
  for the right reason, then green, then refactor. No test deleted to get
  green; expectations changed only when approved behavior changes.
- [ ] **C2. Mirrored capability suite** — new tests land in
  `tests/supra/<capability>/` mirroring `src/supra/<capability>/`; touched
  flat `tests/` suites migrate to their capability home on touch.
  Enforcement: mirrored-layout census pin.
- [ ] **C3. Pin impact preview reviewed** — every pin/census suite the diff
  triggers is named before push, from `config/pin-registry.json` (changed
  values → tests), and each triggered pin is updated in the same PR.
  Evidence: preflight pin-impact output. (The #7755 failure class.)
- [ ] **C4. Pins consolidated, none scattered** — new pins register in the
  pin registry and assert through the one catalogue test
  (`tests/pin_catalogue.test.ts`); redundant scattered pins are removed
  only after their assertions migrate into the catalogue, archived
  deprecated/path-mirrored — never plain-deleted, no coverage loss.
  Enforcement: catalogue test (registered exactly once, targets exist);
  Policy Gate checks (i)/(j) no-deletion/deprecation.
- [ ] **C5. Affected selection, not full-by-default** — PR runs changed
  tests + transitive importers (relative + `@supra/*` aliases) + textual
  path references (census/pin fs-readers), selected by
  `scripts/ci/select-affected-tests.mjs` consuming the pin registry.
  Evidence: selector mode + selected count.
- [ ] **C6. Fail-safe full** — cross-cutting (workflows/scripts/config/
  package/tsconfig/vite/vitest/wrangler/drizzle/generated/public/e2e),
  unclassified, empty, or over-threshold diffs run the full suite; doubt
  always resolves to full. Nightly full suite on main stays green, so a
  selection miss is bounded to <1 day.
- [ ] **C7. Lean suite** — redundant/extraneous tests consolidated or
  archived deprecated with successor (C4); flaky tests quarantined with
  owner + expiry, never silently skipped; per-capability coverage ratchet
  and door contract tests maintained where the capability has doors.

### D. Documentation — minimum update in every PR, same PR

Documentation is part of the change, not a follow-up. Every PR updates, in
the same PR, each document its change touches — or states in the PR body
why that document is unaffected. "Docs later" fails preflight.

- [ ] **D1. Capability document** — `docs/supra/<capability>.md` reflects
  new/changed behavior, doors, ownership, and boundaries.
- [ ] **D2. Capability SupraWay** — `docs/supra/supraways/<capability>-supraway.md`
  (and the cross-cutting catalogue `docs/supra/supraway.md` when a
  suprahub-SW changes) reflects pattern/enforcement changes.
- [ ] **D3. Hub document** — `docs/supra/hubs/<hub>.md` when capability
  ownership, composition, or hub boundaries change.
- [ ] **D4. Architecture document** — `docs/architecture/**` (incl. ADR for
  hard-to-reverse/cross-cutting decisions, `docs/architecture/adr/`) when
  structure, boundaries, data, or deployment change.
- [ ] **D5. Design document** — `docs/architecture/design/**` (or the
  capability's design doc) when design decisions, contracts, or surfaces
  change.
- [ ] **D6. Platform documents** — `docs/supra/suprahub.md` /
  `supralab.md` / `suprapod.md` / `product-master.md` when platform model,
  capability map, or ownership changes; reference sweep with zero stale
  pointers for any document move/rename.
- [ ] **D7. Process documents** — `docs/agents/**` (gitops, this checklist,
  skills router, role docs `docs/agentic-org/<role>.md`) when process,
  ownership, or operating mechanism changes. Evidence: `Process
  documentation impact:` line in PR body. Enforcement: Policy Gate §9
  checklist line.
- [ ] **D8. Changelog fragment** — `changelog.d/<issue>-<slug>.md` in the
  same PR. Enforcement: Policy Gate check (d).
- [ ] **D9. No local-only documents** — any document created is promoted to
  GitHub the same day, riding the code PR as a committed file; consolidate
  rather than multiply; nothing archived unless first consolidated.

### E. Pre-publish local gate — green before publish

- [ ] **E1. Preflight green locally** — `npm run preflight` replicates CI
  on the exact head to be pushed: stale-base verdict, pin impact preview,
  Tier 1 (`scripts/verify-tier1.sh`: strict typecheck, affected suites,
  pin suites, migration-pin lint, changed-file lint ratchet, Policy Gate
  diff checks), fast gates, and the exact affected-test set CI will select
  (full shards when CI would run full). `--preview-only` is not a pass.
- [ ] **E2. PR body complete** — template headings literal: `## Agent` with
  lane hashtag, linked issue, `Out of scope:`, `Process documentation
  impact:`, `Reuse class:`, `Dependencies:`, applicable SupraWays,
  `ADD.md conformance:`; no closing keyword where §15/close needs owner
  approval. Enforcement: Policy Gate checks (a)–(n).
- [ ] **E3. Diff hygiene** — re-fetched/re-diffed against fresh main
  immediately before push (no stale-copy reverts); no conflict markers in
  diff or main; lockfile diffed after any install (`npm ci` exits 0);
  batched commits/pushes (no unneeded extra activity); retired files
  deprecated + archived path-mirrored, removed=0 proof for moves.
- [ ] **E4. Draft first** — push as draft; mark ready only when CI is fully
  green on the pushed head and the PR will merge first attempt. A red check
  blocks merge until the failing test is named and proven pre-existing on
  pristine main — no unnamed-flake merges, no rebase/push around red.

### F. Merge and close-out

- [ ] **F1. Serial merge** — rebase-and-merge after green, one commit in
  flight, next push only after merge + post-merge run concludes; delete
  claim branch; announce completion in #agentic-org with issue#/PR# and
  CLEAR. Discuss after each PR before the next slice.
- [ ] **F2. §15 completion report** (gitops §15) — single document for the
  issue: implementation, reuse class actuals, test evidence, conformance,
  documentation actuals (D1–D9), live verification or named reason none,
  risks/coverage gaps stated, follow-ups as filed sub-issues, remaining
  work, next-step gate. PASS only when merged, checks green, and no
  undisclosed gap.
- [ ] **F3. First-attempt rate recorded** — CI rounds to merge counted per
  lane in daily governance; every non-first-attempt merge named,
  root-caused, and mechanism-fixed the same day (checklist item, pin,
  selector, or gate — not exhortation).

Audit 2026-12-15: fleet not yet following — 0 of 2,653 tests mirrored
under `tests/supra/`; recent PRs #7744/#7751/#7752/#7755 all red on
first CI rounds. Mechanism lands with #7748; conformance is measured
by item F3, not asserted.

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

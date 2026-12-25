# SupraOps — verify

Moved from docs/agents/gitops.md (owner direction 2026-12-21). Capability: README.md in this folder. #CDO-mha7

## 18. Regression-prevention discipline

Moved to [`regression-discipline.md`](regression-discipline.md) under #7724 — process document indexed in [`process-index.md`](process-index.md). This section is a pointer only; the process document governs.

## 19. Regression assurance: detection, coverage, and enforcement

Moved to [`regression-discipline.md`](regression-discipline.md) under #7724 — process document indexed in [`process-index.md`](process-index.md). This section is a pointer only; the process document governs.

## 22. Enforcement: policy lives in GitHub, not in agent instructions

AGENTS.md and this document state policy; they cannot enforce it.
An agent can ignore a document, and every lane works through the
same OpenAIMP account, so GitHub identity alone cannot tell lanes
apart. Enforcement therefore lives in repository settings and
required checks, with documents as the specification those checks
implement.

- **Ruleset (owner-side setting, §19.4).** `main` must be protected
  by a ruleset that blocks direct pushes, force pushes, and
  deletions, requires a pull request, and requires five status checks:
  Load Active Environment, Gitleaks secret scan, Test & Build (Node 22)
  [PROD], Policy Gate, and Analyze (javascript-typescript).

  **Verified against the live ruleset 2026-11-09 (#3917).** Ruleset
  `protectmain` (id 25543527) is active with `deletion`,
  `non_fast_forward`, `pull_request`, `required_linear_history`,
  `required_status_checks` and **`merge_queue`**. The queue merges by
  `SQUASH` (rebase allowed) with `ALLGREEN` grouping and up to 5 entries; **live queue
  params verified 2026-12-02 (#7096): wait 0 min, check-response timeout
  15 min** (earlier text recorded wait 5 min / timeout 60 min from a
  2026-10-30 user report — the live values are 0 / 15);
  `strict_required_status_checks_policy` is **true** (owner decision
  2026-11-11, issue #4053; verified live 2026-11-11), so a branch must
  be up to date with `main` before merging — the queue rebuilds the
  merge group when `main` moves. Earlier text in this bullet claimed
  strict was false; that is superseded. Re-verify with
  `gh api repos/<owner>/<repo>/rulesets` before relying on this. The bypass list must be empty, except for
  a documented owner emergency path: an owner bypass is permitted
  only when it files a restore issue in the same action (§18.1
  emergency exception), and the bypass is recorded in the ruleset
  audit log for review. A bypass list that silently includes the
  owner account is an enforcement hole, not an emergency path.
- **Policy gate (required check).** `.github/workflows/policy-gate.yml`
  ("Policy Gate") fails any PR missing a linked issue, a §21 lane
  label, an agent hashtag, a CHANGELOG entry under
  `## [Unreleased]`, or (gitops §23) the §9 process-documentation
  checklist line. The "Policy Gate" job must be included in the
  ruleset's required checks. Treat the gate as active only after
  verifying the live ruleset includes it; if it is missing, report the
  enforcement gap.
- **Gate checks the new rules (issue #4079).** The gate also checks the rules landed in PR #4074: a sub-issue under an epic declares Parallelism (Parallel/Serial, Depends on, Conflicts with); a PR completes its linked issue in full (one sub-issue = one PR); a completed issue's §15 carries a Remaining work line. A PR violating them fails the gate with a named check.
- **No-deletion and deprecation rule (owner direction 2026-10-27, #1894; rename form owner direction 2026-10-29, #2299; deprecation lifecycle + archive owner direction 2026-12-13, #7385).**
  No PR may delete a file — the gate fails any deletion with no label
  bypass (the `allow-test-deletion` label no longer permits deletions).
  Retire by deprecating, never by deleting, through the deprecation
  lifecycle:
  1. Extract all deterministic ownership (code, data, configuration,
     schemas) to its successor home; prove zero callers both ways —
     nothing calls it, it calls nothing.
  2. Deprecate in place: rename the file so the name itself says it can
     be deleted (`foo.ts` → `foo.deprecated.ts`, matching extension),
     add a header marker naming what superseded it, remove it from
     exports/indexes, and record an entry in the single deprecation
     ledger at `docs/architecture/planning/transition/deprecations.md` (file,
     date, reason, replacement, consumers at deprecation, deletion
     condition). Deprecated code must not be used.
  3. Move out of the source tree into repo-root `archive/`, original
     path mirrored (`src/foo.ts` → `archive/src/foo.deprecated.ts`),
     in the same PR when the zero-caller proof is complete, otherwise
     the following PR. Deprecated files never sit in `src/` (or
     `tests/`, `config/`); `archive/` is excluded from build,
     typecheck, test collection, and census. Deprecated tests archive
     in non-collected form (`x.test.ts` → `archive/tests/x.deprecated.ts`)
     once successor suites carry the coverage.
  4. `archive/` is the end state; deletion from `archive/` only via a
     Policy Gate amendment.
  Policy Gate checks (i) and (j) enforce this mechanically: pure
  renames pass (i) — including snapshot-published archive moves whose
  delete-only commits pair with identical content at the mirrored
  `archive/` path — and a deprecation marker without a superseding
  reference fails (j). Deprecated files are frozen — no new features,
  refactoring only to migrate consumers off them — and gain no new
  consumers (no new imports of `*.deprecated.*` files). The earlier
  in-place form (keep the file, mark it `@deprecated`, remove it from
  exports/indexes) remains valid for marks already in the codebase
  until those files complete the lifecycle under this rule. Deprecation completeness (check j, #1894; refined #3504)
  verifies deliberate deprecation markers in code files (`src/`, `scripts/`) —
  specifically `@deprecated` JSDoc/decorator tags, all-caps `DEPRECATED`
  directives, or comment-leading `Deprecated:` tags. Conversational prose and
  comments casually mentioning the word "deprecated" (e.g. "fallback for
  deprecated format") are not markers and are excluded. Genuine exceptions (removing an accidentally
  committed secret, legal takedown) are owner emergency exceptions:
  the gate stays red and only an owner admin bypass with an exception
  record merges. Deletion itself needs zero consumers plus an owner
  decision plus a gate amendment or exception, and is never part of a
  program slice.
  - **Test-rename allowance (owner direction 2026-10-27, #1917).**
    A deleted TEST file passes check (i) when an added test file
    preserves every one of its test names — exact match, or fuzzy
    match at ratio >= 0.55 under a distinct assignment, so titles may
    be renamed along with the file but none may disappear — and git
    pairs the two as a rename at a 20% threshold, or every old title
    appears verbatim in the new file. Non-test deletions still fail
    unconditionally. The allowance proves no test title disappeared;
    it does not audit assertion strength.
  - **Refactoring is the working method (owner direction 2026-10-29, #2299).**
    Consolidation slices are behavior-preserving refactorings plus
    consumer migration plus deprecation renames. A rewrite — a change
    that alters behavior — needs separate owner approval. Refactoring
    deprecated code is forbidden except to migrate consumers off it.
  - **Cross-program alignment (owner direction 2026-10-29, #2299).**
    The deprecation and refactoring rule applies to every program: each
    program does its deprecation and refactoring inside its own slices,
    not as a standalone cleanup effort. #2299 owns the P0 ledger, the
    P1 rules, and the P5 gates; this document owns the rule text.
- **Single home for rules (owner direction 2026-10-29, #2299).**
  This document is the one place for all rules unless another place is
  justified. Issue bodies record proposals and point here; they are not
  parallel rule homes. Code standards are that justified other place
  (owner direction 2026-11-08): `docs/architecture/domains/code/` is the
  operational home for the standards code must follow. The set states
  each code standard operationally and points to its canonical source;
  it does not copy rule text wholesale, and delivery and process rules
  remain here.
- **Template and workflow sync (issue #4081).** Three sources state the same rules — this document's embedded templates (§5, §9, §15), the GitHub template files (`.github/ISSUE_TEMPLATE/`, `.github/PULL_REQUEST_TEMPLATE/`), and the workflow files (`.github/workflows/`) — and they drift. They are one rule: a change to any one updates the other two in the same PR. A doc-freshness test (`tests/gitops_doc_freshness_*.test.ts`) asserts the embedded templates match the GitHub files section for section, and that this document's description of the auto-merge workflow matches the workflow file's own header comment. Deliberate supersets — gate comments, the pre-merge checklist, the Type/Size/Priority sections — are documented in the test, not treated as drift.
- **SupraHub title governance (issue #7017).** The SupraHub title grammar, body mirror lines, use-case/user-journey capability fields, Surface checklist, Systemic check, Loose-ends register, Full-stack proof, and non-cloud-browser Live verification fields are required template fields. `tests/gitops_title_governance_7017.test.ts` pins their presence across this document and the synchronized GitHub templates. Review validates capability names against `docs/supra/supralab.md` and product/feature names against SupraReg; automated Policy Gate parsing of issue titles/bodies is separate enforcement work and is not claimed by this pin.
- **Skill files do not restate delivery rules (issue #4083).** Lane skill files point at this document instead of duplicating delivery rules. A rule that lives only in one lane's skill file is drift, not a rule — the #4044 no-stale-branch rule bound nobody until it was amended into this document (PR #4059).
- **Where agents meet these rules.** These rules are also stated in
  the PR template checklist (seen at PR creation), so an agent meets
  them before tripping the gate — not only in a gate failure message.
  Repo AGENTS.md points here without restating the rules (#3816: this
  document is their single home). The gate remains the enforcement
  for agents that read neither (including external agents).
- **CODEOWNERS for shared surfaces (issue #4078).** `.github/CODEOWNERS` covers the shared surfaces (routers, ports, the recorder, the canonical report store) with the owning lane for each, and a change to a shared surface requires its owner's review. #2556 found CODEOWNERS did not cover control files; the same gap applied to shared surfaces. The owner mapping for each surface is a decision for the #4078 slice, not assumed here.
- **Zero-touch documentation merges (#2555; moved from repo
  AGENTS.md, #3816).** A PR whose touched files are strictly confined
  to `docs/` or markdown files — and which touches nothing under
  `changelog.d/`, `src/`, `tests/`, `scripts/`, or `.github/` — is a
  pure documentation PR: the gate bypasses the linked-issue, lane
  label, agent-hashtag, §23 process-line, and CHANGELOG requirements
  for it (the `is_pure_docs` test in `scripts/ci/policy_gate.py` is
  the operative definition). The docs-scope rule and the no-deletion
  rule above remain strictly enforced for pure documentation PRs.
- **Gate evaluation (owner direction 2026-10-27, #1894).** The gate
  evaluates the PR branch head (a merge-commit HEAD resolves to its
  second parent) and reads attribution — linked issue, lane, hashtag —
  from the PR body and labels only; commit messages are not fallback
  context.
- **Policy-file handling.** Workflow changes follow the same automatic
  auto-merge path as any other PR (hold removed, owner decision
  2026-11-01, issue #2670, superseding #1894). The live `protectmain`
  ruleset requires zero approving reviews and does not require Code
  Owner review. Required status checks and review-thread resolution
  still apply uniformly.
  **Required-check pre-flight (moved from repo AGENTS.md, #3816):**
  before waiting for queue admission, confirm that the checks required
  by ruleset 25543527 (`protectmain`) — Load Active Environment,
  Test & Build (Node 22) [PROD], Policy Gate, Gitleaks secret scan,
  and Analyze (javascript-typescript) — are present and running on
  the PR branch head; a head where they never register is usually a
  stale base or a merge conflict, not slow CI.
- **Detection backstop — RETIRED (#7096).** `.github/workflows/main-audit.yml` ("Main Audit", daily + workflow_dispatch) used to check every new main commit for an associated merged PR and file an `[audit] Direct push to main detected` issue on a direct-push commit. It is DEPRECATED by rename (`.github/workflows/main-audit.yml.deprecated`, gitops §22 — never deleted): the renamed file no longer ends in `.yml`, so GitHub Actions ignores it and the workflow never runs. It was red on 27 of 27 runs since 2026-10-26 (root cause: `gh api -f` sends POST to GET-only endpoints; issue #6096), so it detected nothing — a detector that never runs is dead weight, not a safety net. The backstop is redundant anyway: the ruleset (§19.4, ruleset 25543527) blocks direct pushes to `main` at the API level (`pull_request` required, `deletion`/`non_fast_forward` blocked), so a direct push cannot land for the audit to find. The §23 process-documentation-drift detection that the second Main Audit job carried is retired with the workflow; the Policy Gate (§22) remains the enforcement — it fails any PR whose body lacks the §9 process-documentation checklist line. Deletion of the deprecated file needs the gate amendment (see the deprecation ledger).
- **Attribution.** Lane attribution is the §21 lane label plus the
  agent hashtag in the PR body — not the GitHub user, which is
  OpenAIMP for every lane. A PR with no label and no hashtag is
  unattributable, and the policy gate fails it on that ground.
- **Correction of record (2026-10-25).** Jules did NOT push directly
  to main. The six cited Jules commits landed via merged PRs
  (#1006, #1021, #1028, #1061, #1137), each with zero labels and
  no agent hashtag, #1137 with zero issue refs. The enforcement
  gap was therefore missing gates and shared-account attribution,
  not a bypassed branch rule — and this section closes the gate
  gap, not an imagined push gap. Direct-push detection remains a
  backstop for genuine direct pushes, whatever their source.
- **Out of scope for this section.** Lane identity separation
  (separate GitHub Apps/accounts per lane), Jules access changes,
  and cfpay branch protection are owner-side actions, tracked
  separately; this section does not claim them as done.

## 24. Anti-work-loss policy: diff-before-close and single-lease claiming (#3437)

Moved to [`anti-work-loss.md`](anti-work-loss.md) under #7724 — process document indexed in [`process-index.md`](process-index.md). This section is a pointer only; the process document governs.


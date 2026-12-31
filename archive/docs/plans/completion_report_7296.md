# §15 DRAFT — Qunsultant/cfagent#7296 (DO NOT POST — owner approval owed)

> DRAFT prepared 2026-12-06 by #CISO-bhdm (payrepo lane). Not posted; issue stays open.
> Next-step gate: **BLOCKED** — PR unmerged at draft time; live browser verification owed post-merge.
> Fill the `[PENDING]` fields after the merge + Deploy + live verification, then post only with the owner's separate approval.

## Completion report (gitops §15 — fill on close; the single document for this issue)

- Issue / Pull request / Integration (merged, target, resulting commit):
  - Issue: Qunsultant/cfagent#7296
  - Pull request: Qunsultant/cfagent#7299 (branch `fix/7296-reconciler-referral-conflict`, head dc687d030)
  - Integration: [PENDING — merge commit + main SHA after the merge queue merges it; target main]
- Implementation (key decisions, alternatives, scope exclusions):
  - Key decision: converge the empty-shell state inside the existing #7245 reconciler (`src/data/migrationReconciler.ts`, `create_table_m0109` branch) — a live table in a non-0109 shape with its `<table>_legacy` table present AND zero rows is dropped before its 0109 re-create, so the verbatim copy restores the rows from legacy and the legacy drop completes the table. New summary field `emptyShellsDropped` on `ReferentialSpineReconcileSummary` counts the drops. A non-empty live table still throws the original "refusing to guess which copy is the truth" error — the fail-closed guard never weakens.
  - Alternatives considered (per the issue): (A) this convergence — implemented; (B) operator data repair, owner-only — fallback if inspection shows a non-empty live table; (C) prevention only — insufficient alone; rides with A (the state is now convergeable, and the recreate route's existing `selectOriginalCreate` guard already refuses to re-create a shell when a legacy table exists).
  - Scope exclusions: the screener feed-stage error (separate issue); the #6251 factory migration itself.
- Reuse class (as filed, or as changed with reason — reuse / enhancement / new + evidence):
  - Enhancement — the existing #7245 reconciler (`reconcileReferentialSpine`); no new mechanism. Evidence: grep for `reconcileReferentialSpine` hits only `src/data/migrationReconciler.ts` and `src/data/migrationRunner.ts`.
- Test evidence (red, green, regression, integration/evaluation; CI runs; post-merge checks):
  - `tests/d1_migration_reconciler_7245.test.ts` 15/15 pass, including 3 new #7296 tests: (1) empty-shell converges via `reconcileReferentialSpine` (`emptyShellsDropped` = 1, legacy dropped, spine complete, row restored with tenant resolved); (2) reproduced production state converges through `applyMigrations` (0109 marker + 0110–0113 markers recorded, `job_run_records_identity_idx` present, spine complete); (3) non-empty live table still fails closed, marker absent, both copies intact.
  - Red proof: with the fix stashed, tests (1) and (2) fail with the production throw and (3) passes.
  - Tier 1 green (`scripts/verify-tier1.sh`, commit dc687d030). Preflight fast gates green under Node 22 (typecheck, lint-changed, Policy Gate with the real PR body, test:pins, validate-quarantine, build); preflight's shard phase was interrupted by a runtime SIGTERM — the 4 shards were run separately in CI's exact configuration (`npx vitest run --shard=N/4` with coverage): shard 1 — 6514 passed, 3 failed; shard 2 — 6907 passed, 1 failed; shard 3 — 7168 passed, 0 failed; shard 4 — 6643 passed, 0 failed. The 4 failures are all 25s-timeout flakes on the 1.5-CPU VM, named: `tests/data_lifecycle_recreate_4383.test.ts` ("a second run is a no-op on both legs", "a failed seed can be re-selected by passing its code"), `tests/global_dd_census_2356.test.ts` ("the funnel lives in the data layer"), `tests/universal_context_census_6528.test.ts` ("no test-only *Context definition exists"). All pass standalone on the branch and on pristine main c688d5ed — proven pre-existing/environmental.
  - CI runs: [PENDING — PR CI + merge-group CI run links after merge]
  - Post-merge checks: [PENDING — Deploy run result]
- Change management (actual: change type, impacted surfaces, migration and data impact, rollout plan, rollback plan, communication, changelog entry):
  - Change type: bug fix. Impacted surface: D1 migration reconciliation only (no UX, API, MCP, chat, schedule, residency, or gateway change). Migration/data impact: the reconciler now drops an EMPTY live table in a non-0109 shape when its legacy table exists — no data loss by construction (row count 0 is checked first); a non-empty live table is untouched and still throws. Rollout: merge → Deploy → the next lazy 0109 ensure converges production. Rollback: revert the PR (the pre-fix reconciler resumes failing closed; no data change to roll back). Communication: #agentic-org announcements (start, MERGE WINDOW, completion). Changelog: `changelog.d/7296-reconciler-empty-shell.md`.
- Conformance (actual: UX primitives/tokens used, architecture boundaries followed, reused surfaces, rework justification, regression pins):
  - No UX change (no primitives/tokens involved). Architecture boundaries followed: the fix lives in the one existing convergence mechanism; no DO involvement (deterministic work, no DO); no new surface, no fabricated surface. Regression pins: the 3 new tests pin the production state and the fail-closed guard.
- Agentic design (actual: allocation as built, delegation path, evaluator, task records, policies/budgets, never-list compliance):
  - Deterministic service code only (the reconciler is a deterministic convergence function, no agent judgment); no delegation path; evaluator is the test suite + CI; no policies/budgets changed; never-list complied with (no fabricated surfaces, no DO for deterministic work).
- Full-stack coverage (actual, keyed by L/FS/D/M IDs):
  - Data layer only (D1 migration reconciliation). No UI, API, MCP, or schedule code changed; the Schedules panel is unblocked without touching it.
- Use-case and user-journey capability actuals (use-case, user-journey, and every SupraStack capability built/optimized/retired with its verb):
  - Use-case: Schedules panel loads; the 0109 referential spine converges. User-journey: owner opens the Schedules panel and sees schedule 36T9yF2WQ. No SupraStack capability built/retired; the D1 migration-reconciliation capability (SupraHub) is enhanced (converges one more partial state).
- Surface checklist actuals (UX, API, MCP, chat, schedule, residencies, gateway — touched with evidence or not-applicable with reason):
  - UX: not touched. API: not touched. MCP: not touched. Chat: not touched. Schedule: not touched as code (the panel is unblocked by the migration convergence). Residencies: not touched. Gateways: not touched. Evidence: the diff touches `src/data/migrationReconciler.ts`, `tests/d1_migration_reconciler_7245.test.ts`, `changelog.d/7296-reconciler-empty-shell.md` only.
- Systemic check actuals (existing machinery reused/enhanced and census/pin evidence):
  - Reused/enhanced: `reconcileReferentialSpine` (#7245), the single 0109 convergence mechanism. Census/pin: no pin file references the reconciler summary (grep for `legacyDropped`/`emptyShellsDropped` outside the reconciler + its test: zero hits) — no pin update owed.
- Loose-ends register actuals (every out-of-scope item with its filed sub-issue link, or none):
  - Screener feed-stage error — separate issue (the other defect blocking #6251), not filed here. #6251 factory migration — out of scope, tracked under #6251. Exact production transition into "live old-shape + legacy" — not established from code; the read-only production inspection is owed as a verification step on this issue (see Live verification). Live browser verification — owed post-merge (parent lane).
- Live verification (non-cloud browser production-surface evidence with expected-versus-actual counts where counts apply, or the named reason no live surface exists):
  - [PENDING — parent lane, owner's Chrome, post-merge: (1) Schedules panel loads, counts non-zero, no "migrationReconciler" error; (2) schedule 36T9yF2WQ ("Stock Market Screen", NASDAQ100, Max 100, Alpaca paper) visible and triggerable; (3) `isReferentialSpineComplete` true on production; 0109 marker recorded; 0110–0113 applied.]
  - Production-inspection note (owed with the live verification — needs Cloudflare auth this lane does not have; wrangler unauthenticated, Cloudflare connector not connected). Exact read-only commands, run with an authenticated wrangler against the production database `agentdb` (database_id `8d1bebf1-b2c4-4a55-8673-03140afb8023`, from `wrangler.jsonc`):
    - `wrangler d1 execute agentdb --remote --command "SELECT COUNT(*) AS n FROM agent_referral_codes;"`
    - `wrangler d1 execute agentdb --remote --command "SELECT COUNT(*) AS n FROM agent_referral_codes_legacy;"`
    - `wrangler d1 execute agentdb --remote --command "SELECT sql FROM sqlite_master WHERE type='table' AND name IN ('agent_referral_codes','agent_referral_codes_legacy');"`
    - `wrangler d1 execute agentdb --remote --command "SELECT version, name FROM _migrations WHERE version IN (66, 109, 110, 111, 112, 113);"`
    - Expected if the empty-shell hypothesis holds: live count 0 (after the fix converges it, the live table is the 0109 shape and the legacy table is gone — run the inspection BEFORE relying on it to explain the transition; post-fix the live check is the panel load itself).
    - If the panel still throws after deploy: the live table is NON-empty — STOP, do not improvise a production data change; the owner dispositions which copy is the truth (issue option B).
- Value and impact (value created, capabilities enhanced, competencies improved, value proposition, delivery channels, user journey):
  - Value: the Schedules panel loads again; every lazy 0109 ensure, the 0109 late indexes (incl. the `job_run_records` identity index), the 0109 marker, and migrations 0110–0113 are unblocked; the #6251 stockscr verification is unblocked on this defect. Capability enhanced: D1 migration reconciliation converges one more partial state deterministically.
- Risk and limitations (security, tenant isolation, compatibility, performance/cost; known test-coverage gaps stated explicitly):
  - Risk: the shell-drop runs a `DROP TABLE` on a live table — mitigated by the runtime row-count check (0 rows) inside the same `applyMigrations` transaction; a non-empty table still throws. No tenant-isolation impact (the drop is shape-based, not tenant-scoped; the verbatim copy preserves the fail-closed tenant CASE). Compatibility: the new summary field is additive. Performance: one extra `readSchema` + `COUNT(*)` per 0109 create entry (26 tables) per reconcile — negligible, and the reconciler runs only when 0109 is unapplied.
  - Known test-coverage gaps: the exact production transition into the shell state is NOT reproduced (only the state is) — no test can pin a transition that is not established; the production inspection above is the closure for it. The fix is exercised only against node:sqlite in tests, not live D1 — the post-deploy panel load is the production proof.
- Delivery and release (migration, feature flag, deployment impact, rollback; release state, version, environment):
  - No feature flag (the convergence is unconditional but data-safe by its row-count guard). Deployment impact: the next lazy ensure after deploy converges production; no deploy-time migration step. Rollback: revert PR #7299. Release state: [PENDING — merge + Deploy evidence].
- Workflows operationalized:
  - None (no workflow changed or added).
- How to harness this value from UX:
  - Open the Schedules panel — it loads; trigger schedule 36T9yF2WQ from the panel as before (last worked 2026-11-22).
- Process docs updated (file + commit, or none with reason):
  - None — no process doc changed; the fix is code + test + changelog fragment.
- Follow-ups ledger (G2 rule — every follow-up IS a sub-issue under this issue; list its sub-issue number here, or an explicit owner deferral with date and reason):
  - None — no follow-up sub-issues. The production inspection + live verification are verification steps on this issue, not separate work.
- Out-of-scope items filed (issue #4099): `[Out-of-Scope]` sub-issue numbers for anything this issue surfaced as out of scope or not considered, or none.
  - None — the out-of-scope items (screener feed-stage error, #6251 factory migration) are tracked under their own issues (#6251 family), not as `[Out-of-Scope]` sub-issues of #7296.
- Remaining work (issue #4071 — handoff-ready completion): next sub-issues with numbers and state (open / in progress / blocked + reason); branch/PR state (merged / closed / open, with numbers); where the evidence lives (logs, comments, files). A completed issue with no remaining-work statement is incomplete.
  - Branch `fix/7296-reconciler-referral-conflict`, PR #7299: [PENDING — merged/closed/open at post time]. Remaining: merge + Deploy green + owner's-Chrome live verification + production inspection (see Live verification). Evidence: PR #7299 (body + CI), this §15 draft at `~/workspace/tmp-issues/7296-section15-draft.md`, shard logs at `~/workspace/shard-logs/`, Slack #agentic-org announcements.
- Next-step gate (PASS / BLOCKED + reason):
  - **BLOCKED** — PR #7299 unmerged at draft time; live browser verification and production inspection owed post-merge. Do NOT post as PASS until the merge + Deploy evidence and the live verification are recorded above.

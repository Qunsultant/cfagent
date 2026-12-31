# §15 — #7316: Feed failure names its cause (DRAFT — not posted)

Issue: #7316 (defect (b) of the stockscr fix program, #6251 verification).
PR: **#7333** (https://github.com/Qunsultant/cfagent/pull/7333). Branch: `fix/7316-feed-fetch-names-cause-r2` (SSH to origin down, so the fix was pushed via the GitHub file API as 6 transport commits onto a fresh branch from main ad76faeab; the original empty claim branch `fix/7316-feed-fetch-names-cause` at 5ed80b0 was superseded — see the claim follow-up comment on #7316).
Status: DRAFT. Gate BLOCKED — live verification owed (re-run in the owner Chrome after merge, parent lane). Do NOT post and do NOT close #7316 without the owner's separate approval.

## Merged PR
PR #7333 merged 2026-12-07 15:58:26 EST by rebase via the merge queue. Main head after merge: f51ff9017. Deploy NextGenTP run 47917505969 concluded SUCCESS 2026-12-07 16:02:27 EST. CI on the PR head (2ce6c8b8): all green — Tests PR shards 1–4 SUCCESS, Test & Build (Node 22) [PROD] SUCCESS, Fast gates SUCCESS, Policy Gate SUCCESS, Analyze/CodeQL/Gitleaks/Dependency Review/Load Active Environment SUCCESS, Aggregated coverage ratchet SUCCESS.

## Local verification
- New test `tests/feed_fetch_names_cause_7316.test.ts`: 2/2 pass — (1) a provider throwing `Alpaca batch quotes HTTP 401 (feed=default)` records `FEED_FETCH_FAILED` with the cause on the `FeedRunResult` and on the stored run record; (2) the `feed.pull` step error names the cause in the job history. Red-proof: with the `src/` changes stashed, both tests fail — the result carries no cause and the step error is verbatim the Dec 7 unnamed string.
- Tier 1 green (`scripts/verify-tier1.sh`) on the merged head.
- Full 4-shard suite green locally in CI's exact configuration: shard 1 — 6528 passed, 2 failed; shard 2 — 6917 passed, 2 failed; shard 3 — 7186 passed, 0 failed; shard 4 (retry after a VM restart killed the first run) — 6647 passed, 0 failed. Total 27,278 passed, 4 failed — all 4 are named 25s-timeout flakes under full-shard load on this 1.5-CPU VM (`tests/data_lifecycle_recreate_4383.test.ts`, `tests/global_dd_census_2356.test.ts`, `tests/screener_execution_context_single_definition_6714.test.ts`, `tests/universal_context_census_6528.test.ts`); all 4 files pass standalone on this branch (206/206 in 66s) — proven pre-existing/environmental, not change-induced; the same two shard-1 failures occurred identically on the #7299 head.
- Full Policy Gate green (PR body + head verified before opening).
- 0 conflict markers (`git diff --check` clean).
- Diagnosis (verified in code): the DO→D1 regression hypothesis and the 0109-reconciler hypothesis are both DISPROVED for this throw — the live feed path makes no DO call (pinned by the zero-DO boundary gate) and `runFeedJob` never calls the reconciler. The throw is inside Alpaca `getQuotes`; the step error dropped the runner's already-captured cause.

## Live verification
OWED post-merge (parent lane, owner Chrome): re-run the stockscr end-to-end verification (schedule 36T9yF2WQ Trigger Now if the Schedules panel loads, else the manual equivalent); a feed failure, if any, must name its cause in the job history. That run also carries the #7296 live verification (Schedules panel load + production inspection). The actual Alpaca cause (401? 403? 429? unconfigured? malformed? no rows?) is named by that run, then fixed once.

## Actuals
- Use-case: a failed feed run names its provider cause in the job history; feeds carry no DO dependency.
- Surface checklist: UX — not touched. API — the S1 run view now includes the run's `errorMessage`; no route change, no new endpoint. MCP, Chat, Schedule, Residencies, Gateways — not touched. Touched: feed runner, feed step, capture-deps deprecation markers, deprecation ledger, changelog fragment, new test. Neutrality census baseline untouched (the ledger entry was worded to add no provider-brand mention; the census file is unchanged from main).
- Systemic: one mechanism in the feed runner, consumed uniformly by every feed job and every provider; no new mechanism, no second failure-naming path, no new timeout/config/constant.
- Loose-ends: the actual Alpaca cause is named by the next live run (verification step, not separate work); DO adapter files + pipeline DO fallback handed off to #7298 (CDO lane); goalGather remains the live consumer of the legacy `recordCapture(sql)` flow (deletion condition in the ledger); #7318/#7319 are separate issues.
- Live verification: owed (see above).

## Deviations
- None from the issue's Solution A. The issue's step 1 (read-only prod inspection of the Dec 7 run record) could not be run from this lane (no Cloudflare auth); the fix makes it unnecessary — the next live run names its cause in the job history itself.

**§15 gate: BLOCKED (live verification owed).**

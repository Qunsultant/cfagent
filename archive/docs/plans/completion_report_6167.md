## §15 Completion Report — #6167 (RCA + fix for the orphaned Yahoo feed jobs)

**Issue:** Qunsultant/cfagent#6167 — "[RCA] Yahoo feed jobs orphaned by host restarts — three consecutive failures, no run settling (2026-11-22)"
**Pull request:** https://github.com/Qunsultant/cfagent/pull/6177

## Integration

- **Merged:** 2026-11-22T23:00:15Z, via the merge queue (rebase method, linear history, no merge commit).
- **Resulting main head:** `7814b7e21` (four commits, all on main):
  - `b86dee4f7` — the fix (host-version stamp at claim + restart-class naming + stillborn re-arm gate)
  - `d757bcb0a` — Tier 1 census pins (47→48 exec sites) + neutrality
  - `9d7ceb8e5` — first CI pin round (64→65, 140→141)
  - `7814b7e21` — second CI pin round + the 0082 rebase merge (140→141, 443→444, 453→454, 454→455)
- **Claim branch** `fix/6167-orphaned-yahoo-rca` deleted from origin after the merge (verified by `git ls-remote` — empty).

## Verification

- **RCA** posted as a comment on #6167 before the build (comment `7084803286`): the orphan is recorded only by the onStart recovery; the ~11-min reaps prove the OrchestratorAgent DO restarted at ~13:27, ~13:38, ~13:46. Deploys do NOT explain the deaths (Deploy NextGenTP completions 13:14:55, 13:21:08, 13:41:35, 13:51:13 — none coincides with a death). The platform reports a version id, not a restart cause (already recorded as #4418). The re-arm replays the identical dispatch with no change and no delay, so it hits the identical fatal condition — deterministic: all three executors died 0.3–3.4s after the claim, before the first 2-min heartbeat, before any stage. The job is the victim, not the trigger.
- **TDD:** `tests/async_job_orphan_stillborn_6167.test.ts` (5 tests) — Red observed (3 failed + 2 guards passed) before Green (all 5 pass). No failing test deleted.
- **Typecheck:** `npx tsc --noEmit` clean (exit 0; run with `NODE_OPTIONS=--max-old-space-size=4096` — the bare run OOM-aborted on this 1.5-CPU box, a box limit, not a type error).
- **Tier 1** (`scripts/verify-tier1.sh`, rerun5): typecheck clean; affected suites 40 files / 705 tests all passed; pin suites 23/24 — the single failure is the known local-load artifact `cross_store_consistency_pin_4935` P-A (times out at 25s under parallel load on this box; passes in isolation in 7.3s and passed in CI on PR #6145 — not a regression, not a CI risk).
- **CI (Tier 2) on the merged head** `c007f5cfd` (workflow run `45079101917`, conclusion **success**): all 4 test shards success, Test & Build (Node 22) [PROD] success, Policy Gate success, Fast gates success, Gitleaks / CodeQL / Analyze / Load Active Environment success, auto-merge label + enroll success.
- **CI history on this PR (all diagnosed by name, none pushed around):** the first pushed head went red on all 4 shards (the new remainder entry moves four catalogue pins the Tier 1 40-file cap missed); the second head went red on shards 2 + 4 (four more files in the same family, found by local shard reproductions — shard 4: 3 files / 11 tests; shard 2: `schema_recreate_tenant_isolation`, 2 tests). Both rounds were fixed by name and verified locally (shard 4 clean, shard 2 clean in full: 550 files / 6,107 tests) before the next push. A later rebase onto main `191618573` (migration 0082, #6141, +9 D1 entries) conflicted in 5 pin files; resolved by adding this fix's +1 on top of 0082's +9 (entries 453, statements 464, plan steps 463, tenant totals 464; combined fixture SHA re-computed).
- **Deploy:** workflow run `45080862621` on the merged head `7814b7e21`, conclusion **success**.
- **Lockfile:** `package-lock.json` untouched vs main. No conflict markers in the diff. CHANGELOG [Unreleased] entry in the same PR.
- **No run was triggered to test the fix** (per the owner directive — a controlled run happens only on the owner's go, after the PR merges).

## Release

- The fix is live on main and deployed (Deploy `45080862621` success). It takes effect on the next Yahoo feed job that orphans: the reap will name the restart class, and a stillborn orphan on an unchanged version will fail visibly instead of re-arming into the identical fatal dispatch.

## Risks and limitations

- The underlying host-restart cause (eviction / hibernation / crash) is still not reported by the platform — the message now names it as a same-version restart rather than guessing. Removing the cause itself is out of scope (the platform does not report one).
- The 10s stillborn bound (`STILLBORN_ORPHAN_MS`) is a named constant in `src/agents/orchestrator/asyncJobs.ts`, following the file's recovery-bound precedent — it is not yet externalized to config (a follow-up; noted in the PR body).
- The bridge claim (`runBridge.ts`, a run executing elsewhere) leaves the version null (unknown) — the bridge does not know the remote host's version, so those orphans fall back to re-arming.
- **Full-stack coverage:** no FS sub-issues were filed for this same-day defect fix (the #6156 precedent — N/A recorded in the PR body and here, per R-2's same-day-defect handling).

## Next-step gate

**PASS** — merged, all checks green, Deploy green, claim branch deleted. The remaining step is live verification on the owner's go: a controlled Yahoo feed run should either settle normally or, if it orphans again, fail visibly with the restart class named and no futile re-arm. No further code work is owed on #6167.

#CISO-bhdm

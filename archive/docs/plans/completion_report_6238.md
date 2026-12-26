## Issue
- #6238 — one identity-resolution path (service-user / operator caller resolution via the verified session first, alias lookup as fallback only) + membership-index repair.
- #6259 — Service-user panel contradicts the Summary tab (same identity-resolution family; fixed together with #6238).

## Pull request
- cfagent PR #6290 — branch `fix/6238-identity-resolution-path`, head `79f4e8d35f9f099a2bb897ecfe62031f072eb00f` (fix commit on top of `bdf1531b3`).
- Base: `a694619b6` at push time; main moved to `90236ad9b` before the merge — the merge queue rebased the PR onto `90236ad9b` itself (queue branch `gh-readonly-queue/main/pr-6290-90236ad9b...`, head `601f1731f`).
- #CISO-bhdm

## Integration
- **MERGED** via the merge queue (rebase-merge, linear, no merge commit) on 2026-11-23 ~17:07 UTC. Main head is now `601f1731f`:
  - `fd4f8f99b` — "fix(6238): one identity-resolution path + membership-index repair (#6238, #6259)"
  - `601f1731f` — "fix(6238): neutralize incidental E*TRADE mention in ADR 0039 (#6238, #6259)"
- Claim branch `fix/6238-identity-resolution-path` auto-deleted by GitHub on merge (verified gone via ls-remote).
- Main-branch CI on `601f1731f` (run 45224015554): **SUCCESS**. Deploy ("Deploy NextGenTP", run 45225804407) on `601f1731f`: **SUCCESS**.

## Verification
- Named red check on the previous head `bdf1531b3`: **Fast gates (typecheck + build)** failed on `tests/neutrality_census_3525.test.ts` — new file x term row `docs/architecture/adr/0039-one-identity-resolution-path.md  etrade`. **Test & Build (Node 22) [PROD]** was red only as an aggregate of that failure (test shards skipped).
- Fix: **neutralized, not baselined.** The mention was incidental — one item in a parenthetical route list in ADR 0039 ("provision / revoke / status / tokens / E*TRADE") — reworded to "tokens / broker-token". The census test itself was not touched.
- TDD Red→Green reproduced locally: the census test failed on `bdf1531b3` with exactly that one row, then passed 5/5 after the fix.
- Tier 1 (`scripts/verify-tier1.sh`) on the fixed head: step 1 TypeScript strict type check PASS; step 2 Affected suites 39/40 files, 489/491 tests — the only 2 failures are the already-named, pre-existing `tests/agentic_payments.test.ts` MPP `lumozTestnet` export SyntaxErrors, proven pre-existing on pristine main `302ebb24d` by the builder (not re-diagnosed); steps 3–6 run individually after the script's fail-fast stop, all PASS — pin suites, migration latest-pin lint, changed-file lint (clean, 5 changed files), Policy Gate diff checks. No `npm install` was run, so no lockfile drift to check; diff grepped for conflict markers — none.
- CI on head `79f4e8d35` (check-runs API, all completed): **GREEN — 14 success, 1 skipped.**
  - success: Test & Build (Node 22) [PROD], CodeQL, Tests PR (shard 1/4), Tests PR (shard 2/4), Tests PR (shard 3/4), Tests PR (shard 4/4), Fast gates (typecheck + build), Label PRs with merge conflicts, Analyze (javascript-typescript), auto-merge: enroll, auto-merge: label, Gitleaks secret scan, Load Active Environment, Policy Gate.
  - skipped: Tests MQ (shard ${{ matrix.shard }}/4) — expected on a PR head.

## Release
- No release cut by this PR. CHANGELOG [Unreleased] entry carried in the PR (Policy Gate verified).

## Risks and limitations
- The 2 local Tier 1 affected-suite failures (`agentic_payments` MPP `lumozTestnet`) are pre-existing on pristine main and unrelated to this PR; CI's test shards are green on this head, so they do not block the merge. They remain an open pre-existing defect for their owning lane.
- Production live verification of the identity-resolution behaviour itself is the owner's step (as with the original slice); this fix only removes the census blocker.

## Next-step gate
- PASS — merged, main CI green, Deploy green. Browser verification is the owner step (Summary vs Service-user agreement, status cards load, Users view shows active grants, fresh login) — per the 10:34 EST gate, no next fix starts until it passes. §15 to be posted on #6238 and #6259 after the browser verification passes.

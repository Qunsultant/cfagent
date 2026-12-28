#!/usr/bin/env bash
# Pre-merge verification (gitops §17.4, §18.1, §19.5).
#
# Why this script exists: a green result on a stale base proves nothing
# about the merge, and the merge creates a tree CI has never tested.
# This script enforces the cheap half mechanically before any merge:
# the branch must be provably mergeable onto current origin/main under
# the configured branch-update mode, and typecheck + the full test
# suite must pass on that head.
#
# The mode comes from `branchUpdateMode` in config/ci/enrollment.json
# (BRANCH_UPDATE_MODE in the environment overrides it for local runs):
#   rebase-required — the branch must be rebased onto current
#     origin/main (merge-base == origin/main); today's strict gate.
#   queue — the branch must merge conflict-free against current
#     origin/main; the merge queue's merge_group run is the
#     integration proof, so no local rebase is required.
# A missing/unreadable config falls back to rebase-required.
#
# It does NOT replace the CI gate: after merging, the agent MUST still
# verify the CI run on main for the merged commit (§17.4 step 2), and
# if that run is red, restoring green is the next issue (§18.2).
#
# Usage: run from the repository root, on the branch to be merged.
# Exit 0 = safe to proceed to the merge step; non-zero = stop, fix,
# and re-run. Never bypass a failure by merging anyway outside the
# §18.1 emergency exception (owner-authorized, restore-green issue
# created in the same action).
set -euo pipefail

cd "$(dirname "$0")/../.."

fail() { echo "VERIFY-BEFORE-MERGE FAILED: $*" >&2; exit 1; }

BRANCH="$(git rev-parse --abbrev-ref HEAD)"
[ "$BRANCH" != "main" ] || fail "refusing to verify main itself; run on the PR branch"
git fetch origin main || fail "could not fetch origin/main; a merge on an unverified base is a hard stop (gitops §6)"

# Branch-update mode: env override, then config/ci/enrollment.json, then the
# strict default. Read with python3 so no jq dependency is assumed.
BRANCH_UPDATE_MODE="${BRANCH_UPDATE_MODE:-$(python3 -c 'import json; print(json.load(open("config/ci/enrollment.json")).get("branchUpdateMode", "rebase-required"))' 2>/dev/null || echo "rebase-required")}"

BASE="$(git merge-base HEAD origin/main)"
MAIN_HEAD="$(git rev-parse origin/main)"

case "$BRANCH_UPDATE_MODE" in
  rebase-required)
    [ "$BASE" = "$MAIN_HEAD" ] || fail "branch '$BRANCH' is not rebased onto current origin/main (merge-base $BASE != origin/main $MAIN_HEAD; branchUpdateMode=rebase-required). Rebase first, then re-run this script."
    BASE_OK_MSG="Base OK: $BRANCH is rebased onto origin/main ($MAIN_HEAD)"
    ;;
  queue)
    # Conflict-free vs current main is the local gate; the queue's
    # merge_group run is the integration proof. `git merge-tree
    # --write-tree` exits non-zero on conflict and writes only to the
    # object store (the working tree is untouched).
    git merge-tree --write-tree origin/main HEAD >/dev/null \
      || fail "branch '$BRANCH' does not merge conflict-free against current origin/main ($MAIN_HEAD; branchUpdateMode=queue). Update the branch onto origin/main, resolve the conflicts, then re-run this script."
    BASE_OK_MSG="Base OK: $BRANCH merges conflict-free against origin/main ($MAIN_HEAD); the queue merge_group run is the integration proof"
    ;;
  *)
    fail "unknown branchUpdateMode '$BRANCH_UPDATE_MODE' (expected rebase-required or queue; see config/ci/enrollment.json)"
    ;;
esac

[ -z "$(git status --porcelain)" ] || fail "working tree is dirty; commit or stash before verifying, so the checks test exactly what will merge"

echo "$BASE_OK_MSG"

echo "--- TypeScript strict type check ---"
npm run typecheck || fail "typecheck failed"

echo "--- Migration latest-pin lint (#3189) ---"
bash scripts/ci/check-migration-pins.sh || fail "migration latest-pin lint failed"

echo "--- Full test suite ---"
npm run test:pins || fail "pin suites failed (accounting, censuses, router inventory, policy gate)"
npm run test:ci || fail "test suite failed"

echo "--- Policy gate regression check ---"
python3 scripts/supraops/verify/policy_gate/__main__.py --diff-only --base origin/main --head HEAD || fail "policy gate regression check failed"

echo "VERIFY-BEFORE-MERGE OK: $BRANCH @ $(git rev-parse --short HEAD) is verified against origin/main (branchUpdateMode=$BRANCH_UPDATE_MODE) and passes typecheck + full suite."
echo "Next (gitops §17.4): merge, then verify the CI run on main for the merged commit before marking this issue Done. Unrelated work may continue in parallel."

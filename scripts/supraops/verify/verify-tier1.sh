#!/usr/bin/env bash
# Tier 1 fast gate — gitops §7 (§15 step 1), issue #4082.
#
# WHY THIS SCRIPT EXISTS
# §7 has named `scripts/supraops/verify/verify-tier1.sh` as "one shared Tier 1 script …
# identical for every lane" since the tiered-verify decision (#4052), but the
# file was never committed: the gate existed only as a list of steps in a doc.
# Every lane then either retyped the steps (drift) or skipped some (silent
# gap). This script is the composition — the doc and the repository now agree.
#
# WHAT TIER 1 IS (and is not)
# Fast, pre-publish, minutes:
#   1. typecheck                 — strict, whole repo
#   2. affected suites           — tests that touch what this branch changed
#   3. pin suites                — the accounting/census pins (npm run test:pins)
#   4. migration-pin lint        — the "latest is N" ownership rule (#3189)
#   5. changed-file lint         — defect-class ratchet (#3926)
#   6. FULL Policy Gate          — diff checks AND body/title/label checks
#      (scripts/supraops/verify/policy_gate.py without --diff-only, exact PR body/title/
#      labels via --pr-body-file/--pr-title/--pr-labels or PR_BODY/PR_TITLE/
#      PR_LABELS env). --diff-only excluded body/title/label letters and
#      shipped CI-red PRs (#7654); Tier 1 now fails closed without them.
# Tier 1 does NOT run the full suite, does not build, and does not merge.
# The full suite is Tier 2 and runs in CI on the PR head and the merge-group
# commit (gitops §7 step 5, §10). A green Tier 1 is permission to publish, not
# permission to merge.
#
# USAGE
#   scripts/supraops/verify/verify-tier1.sh                 # run the gate on the current branch
#   scripts/supraops/verify/verify-tier1.sh --list          # print the selected affected suites and exit
#   scripts/supraops/verify/verify-tier1.sh --no-fetch      # do not fetch origin/main (offline)
#   scripts/supraops/verify/verify-tier1.sh --max-affected 60
#   scripts/supraops/verify/verify-tier1.sh --pr-body-file pr-body.md --pr-title "<title>" --pr-labels "lane:caio-quns auto-merge"
#
# EXIT: 0 = Tier 1 green; non-zero = stop, fix, re-run. Never bypass a failure
# by publishing anyway; the merge gate is the queue plus required checks.
#
# Node heap: typecheck OOMs at ~2 GB with Node's default heap on machines
# like this VM (probe 2026-11-19, #5907 follow-up to #4082), so the script
# sets its own heap for its child processes (npm/vitest/tsc) instead of
# relying on the caller's environment.
export NODE_OPTIONS="--max-old-space-size=4096"
set -uo pipefail

cd "$(dirname "$0")/../.."

FETCH=1
LIST_ONLY=0
MAX_AFFECTED=40
PR_BODY_FILE=""
PR_TITLE_ARG=""
PR_LABELS_ARG=""

while [ $# -gt 0 ]; do
  case "$1" in
    --list) LIST_ONLY=1; shift ;;
    --no-fetch) FETCH=0; shift ;;
    --max-affected) MAX_AFFECTED="${2:-40}"; shift 2 ;;
    --pr-body-file) PR_BODY_FILE="${2:-}"; shift 2 ;;
    --pr-title) PR_TITLE_ARG="${2:-}"; shift 2 ;;
    --pr-labels) PR_LABELS_ARG="${2:-}"; shift 2 ;;
    -h|--help) sed -n '2,40p' "$0"; exit 0 ;;
    *) echo "verify-tier1: unknown argument '$1' (see --help)" >&2; exit 2 ;;
  esac
done

FAILED=0
declare -a SUMMARY=()

fail() {
  echo "" >&2
  echo "TIER 1 FAILED: $*" >&2
  echo "Fix the failure and re-run. Tier 2 (CI on the PR head) still runs after publish." >&2
  exit 1
}

note() { printf '%s\n' "$*"; }

step() { # step <label> <command...>
  local label="$1"; shift
  local start end
  note ""
  note "--- $label ---"
  start=$(date +%s)
  if "$@"; then
    end=$(date +%s)
    SUMMARY+=("PASS  $label  ($((end - start))s)")
  else
    end=$(date +%s)
    SUMMARY+=("FAIL  $label  ($((end - start))s)")
    fail "$label"
  fi
}

BRANCH="$(git rev-parse --abbrev-ref HEAD)"
[ "$BRANCH" != "main" ] || fail "refusing to run Tier 1 on main; run it on the PR branch"

if [ -z "$(git status --porcelain --untracked-files=no)" ]; then
  : # clean tree — the normal case
else
  note "note: working tree has uncommitted changes; the gate runs against HEAD, not those files."
fi

if [ "$FETCH" = "1" ]; then
  git fetch origin main --quiet 2>/dev/null || note "note: could not fetch origin/main; diffing against the local origin/main ref (use --no-fetch to silence)"
fi
git rev-parse --verify --quiet origin/main >/dev/null || fail "origin/main is not available; cannot compute the changed set"

BASE="origin/main"
CHANGED="$(git diff --name-only "$BASE"...HEAD)"
CHANGED_COUNT="$(printf '%s\n' "$CHANGED" | grep -c . || true)"
note ""
note "Tier 1 — branch '$BRANCH' vs $BASE ($CHANGED_COUNT changed file(s))"

# ---------------------------------------------------------------------------
# Affected suites: the tests that read what this branch changed.
# A changed test file is always included. A changed module pulls in the tests
# that reference it by path (e.g. `services/stockCopilotLearningPolicy`).
# A rename or a pure-docs diff selects nothing — the pin suites still run.
# ---------------------------------------------------------------------------
select_affected() {
  local out
  out="$(
    {
      printf '%s\n' "$CHANGED" | grep -E '^tests/.*\.test\.(ts|tsx)$' || true
      printf '%s\n' "$CHANGED" | grep -E '^src/.*\.(ts|tsx)$' | while IFS= read -r file; do
        [ -n "$file" ] || continue
        stem="${file#src/}"
        stem="${stem%.ts}"
        stem="${stem%.tsx}"
        # Tests reference modules by import path; match the stem without the
        # extension (`services/foo` matches `../src/services/foo`).
        grep -rlF --include='*.test.ts' --include='*.test.tsx' "$stem" tests 2>/dev/null || true
      done
    } | sort -u
  )"
  printf '%s\n' "$out" | grep -c . >/dev/null 2>&1 || true
  printf '%s\n' "$out" | grep . | head -n "$MAX_AFFECTED"
}

AFFECTED="$(select_affected)"
AFFECTED_COUNT="$(printf '%s\n' "$AFFECTED" | grep -c . || true)"

if [ "$LIST_ONLY" = "1" ]; then
  note ""
  note "Affected suites ($AFFECTED_COUNT selected, cap $MAX_AFFECTED):"
  if [ "$AFFECTED_COUNT" = "0" ]; then note "  (none — docs-only or no referencing test)"; else printf '%s\n' "$AFFECTED" | sed 's/^/  /'; fi
  exit 0
fi

step "Seed index generated check (#7827)" node scripts/generate/generate-seed-index.mjs --check
step "Ctrl+K / SupraReg navSurfaces generated check (#7947)" node scripts/generate/generate-ctrlk-index.mjs --check
step "TypeScript strict type check" npm run typecheck

if [ "$AFFECTED_COUNT" = "0" ]; then
  note "--- Affected suites ---"
  note "skip: no changed test and no src module with a referencing test"
  SUMMARY+=("SKIP  Affected suites  (0 selected)")
else
  # Word-splitting is intended: vitest takes the file list as argv.
  # shellcheck disable=SC2086
  step "Affected suites ($AFFECTED_COUNT)" npx vitest run $AFFECTED
fi

step "Pin suites (accounting, censuses, router inventory, policy-gate guards)" npm run test:pins
step "Migration latest-pin lint (#3189)" bash scripts/data/check-migration-pins.sh
step "Changed-file lint ratchet (#3926)" node scripts/supraops/build/lint-changed.mjs

if command -v python3 >/dev/null 2>&1; then PY=python3; else PY=python; fi
# Full Policy Gate (#7654): exact PR body/title/labels, never --diff-only.
if [ -n "$PR_BODY_FILE" ]; then
  [ -f "$PR_BODY_FILE" ] || fail "--pr-body-file '$PR_BODY_FILE' not found"
  PR_BODY="$(cat "$PR_BODY_FILE")"
fi
[ -n "$PR_TITLE_ARG" ] && PR_TITLE="$PR_TITLE_ARG"
[ -n "$PR_LABELS_ARG" ] && PR_LABELS="$PR_LABELS_ARG"
if [ -z "${PR_BODY:-}" ] || [ -z "${PR_TITLE:-}" ] || [ -z "${PR_LABELS:-}" ]; then
  fail "full Policy Gate needs exact PR body/title/labels: pass --pr-body-file/--pr-title/--pr-labels or set PR_BODY/PR_TITLE/PR_LABELS (draft the PR body first; --diff-only is not Tier 1)"
fi
export PR_BODY PR_TITLE PR_LABELS
step "Policy Gate FULL (diff + body/title/labels, exact PR text)" \
  "$PY" scripts/supraops/verify/policy_gate.py --base "$BASE" --head HEAD

note ""
note "================ TIER 1 SUMMARY ================"
for line in "${SUMMARY[@]}"; do note "  $line"; done
note "==============================================="
note "Tier 1 green on $BRANCH @ $(git rev-parse --short HEAD)."
note "Next: publish (push, draft PR) — Tier 2 (CI on the PR head and the merge-group commit) is the merge gate."
exit 0

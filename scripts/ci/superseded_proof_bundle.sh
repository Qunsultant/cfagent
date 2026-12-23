#!/usr/bin/env bash
# Build a successor-proof bundle JSON for verify_pr_closure.py (#8112).
# Usage: superseded_proof_bundle.sh <old_pr> <successor_pr> <bundle.json>
# Requires: GH_TOKEN, GITHUB_REPOSITORY (owner/repo), gh, jq.
set -euo pipefail

OLD_PR="$1"
SUCCESSOR_PR="$2"
OUT="$3"
REPO="${GITHUB_REPOSITORY:?GITHUB_REPOSITORY is required}"

old_json=$(gh api "repos/$REPO/pulls/$OLD_PR")
successor_json=$(gh api "repos/$REPO/pulls/$SUCCESSOR_PR")
old_files=$(gh api --paginate "repos/$REPO/pulls/$OLD_PR/files?per_page=100" --jq '.[].filename' | jq -R . | jq -s .)
successor_files=$(gh api --paginate "repos/$REPO/pulls/$SUCCESSOR_PR/files?per_page=100" --jq '.[].filename' | jq -R . | jq -s .)

jq -n \
  --argjson old_pr "$OLD_PR" \
  --argjson successor_pr "$SUCCESSOR_PR" \
  --argjson old "$old_json" \
  --argjson successor "$successor_json" \
  --argjson old_files "$old_files" \
  --argjson successor_files "$successor_files" \
  '{
    old_pr: $old_pr,
    successor_pr: $successor_pr,
    old_files: $old_files,
    successor_files: $successor_files,
    old_text: (($old.title // "") + "\n" + ($old.body // "")),
    successor_text: (($successor.title // "") + "\n" + ($successor.body // ""))
  }' > "$OUT"

#!/usr/bin/env bash
# Build a successor-proof bundle JSON for verify_pr_closure.py (#8112).
# Usage: superseded_proof_bundle.sh <old_pr> <successor_pr> <bundle.json>
# Requires: GH_TOKEN, GITHUB_REPOSITORY (owner/repo), gh, jq.
#
# The bundle carries everything the verifier needs to decide without a
# pre-recorded proof marker: both PR texts, the old PR's comments (where a
# manual superseded closure names its successor), both changed-file sets,
# and the old-only files already absorbed on main. An old-only file counts
# as absorbed only when mechanically proven, never assumed:
#   - its blob at the old head is identical to main or the successor head, or
#   - it existed at the old PR's base and is absent on main (moved/deleted
#     by merged work since; the successor could not have touched it).
# A file the old PR added that is absent on main is NOT absorbed: that is
# unmerged work and must block closure. Anything unprovable stays blocking
# (fail closed).
set -euo pipefail

OLD_PR="$1"
SUCCESSOR_PR="$2"
OUT="$3"
REPO="${GITHUB_REPOSITORY:?GITHUB_REPOSITORY is required}"

old_json=$(gh api "repos/$REPO/pulls/$OLD_PR")
successor_json=$(gh api "repos/$REPO/pulls/$SUCCESSOR_PR")
old_files=$(gh api --paginate "repos/$REPO/pulls/$OLD_PR/files?per_page=100" --jq '.[].filename' | jq -R . | jq -s .)
successor_files=$(gh api --paginate "repos/$REPO/pulls/$SUCCESSOR_PR/files?per_page=100" --jq '.[].filename' | jq -R . | jq -s .)
old_comments=$(gh api --paginate "repos/$REPO/issues/$OLD_PR/comments?per_page=100" --jq '.[].body' 2>/dev/null || true)

old_head_sha=$(echo "$old_json" | jq -r '.head.sha')
old_base_sha=$(echo "$old_json" | jq -r '.base.sha')
successor_head_sha=$(echo "$successor_json" | jq -r '.head.sha')
main_ref=$(echo "$successor_json" | jq -r '.base.ref // "main"')

# Blob sha of a path at a ref, empty when absent/unreadable.
blob_sha() {
  gh api "repos/$REPO/contents/$1?ref=$2" --jq '.sha // ""' 2>/dev/null || echo ""
}

absorbed_json='[]'
while IFS= read -r path; do
  [ -n "$path" ] || continue
  case "$path" in
    changelog.d/*|docs/*|*.md) continue ;; # docs/changelog allowance is the verifier's
  esac
  old_blob=$(blob_sha "$path" "$old_head_sha")
  main_blob=$(blob_sha "$path" "$main_ref")
  reason=""
  if [ -n "$old_blob" ] && [ "$old_blob" = "$main_blob" ]; then
    reason="identical to $main_ref"
  elif [ -n "$old_blob" ] && [ "$old_blob" = "$(blob_sha "$path" "$successor_head_sha")" ]; then
    reason="identical to successor head"
  elif [ -z "$main_blob" ] && [ -n "$(blob_sha "$path" "$old_base_sha")" ]; then
    reason="present at old base, absent on $main_ref (moved/deleted by merged work)"
  fi
  if [ -n "$reason" ]; then
    absorbed_json=$(echo "$absorbed_json" | jq --arg path "$path" --arg reason "$reason" '. + [{path: $path, reason: $reason}]')
  fi
done <<EOF
$(jq -rn --argjson old "$old_files" --argjson succ "$successor_files" '$old[] | select(. as $f | $succ | index($f) | not)')
EOF

jq -n \
  --argjson old_pr "$OLD_PR" \
  --argjson successor_pr "$SUCCESSOR_PR" \
  --argjson old "$old_json" \
  --argjson successor "$successor_json" \
  --argjson old_files "$old_files" \
  --argjson successor_files "$successor_files" \
  --arg old_comments "$old_comments" \
  --argjson old_only_absorbed "$absorbed_json" \
  '{
    old_pr: $old_pr,
    successor_pr: $successor_pr,
    old_files: $old_files,
    successor_files: $successor_files,
    old_text: (($old.title // "") + "\n" + ($old.body // "")),
    successor_text: (($successor.title // "") + "\n" + ($successor.body // "")),
    old_comments: $old_comments,
    old_only_absorbed: $old_only_absorbed
  }' > "$OUT"

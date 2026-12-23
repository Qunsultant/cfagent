#!/usr/bin/env bash
# Build a successor-proof bundle JSON for verify_pr_closure.py (#8112).
# Usage: superseded_proof_bundle.sh <old_pr> <successor_pr> <bundle.json>
# Requires: GH_TOKEN, GITHUB_REPOSITORY (owner/repo), gh, jq.
#
# Main-absorption rule: the bundle carries named absorption evidence for
# EVERY functional file the old PR changed, not only old-only files, and
# successor file-subset is never treated as proof. A file is absorbed
# only when mechanically proven against main, never assumed:
#   identical — old-head blob equals the blob on main;
#   moved     — old-head blob equals the blob at a named different path
#               on main (found in the main tree by blob sha);
#   deleted   — present at the old base, absent on main (the surface was
#               removed by merged work; also covers a deletion the old PR
#               itself made that main already carries).
# Anything else — including a file the successor touched whose old-head
# content is not on main — gets no absorption entry and the verifier
# FAILS it as unabsorbed functional delta. Obsolete claims are not made
# here: they are structured `Obsolete-Evidence:` lines in old-PR
# comments, carried with their authors so the verifier can enforce
# equivalence + approver != proposer on security/money paths.
set -euo pipefail

OLD_PR="$1"
SUCCESSOR_PR="$2"
OUT="$3"
REPO="${GITHUB_REPOSITORY:?GITHUB_REPOSITORY is required}"

old_json=$(gh api "repos/$REPO/pulls/$OLD_PR")
successor_json=$(gh api "repos/$REPO/pulls/$SUCCESSOR_PR")
old_files=$(gh api --paginate "repos/$REPO/pulls/$OLD_PR/files?per_page=100" --jq '.[].filename' | jq -R . | jq -s .)
successor_files=$(gh api --paginate "repos/$REPO/pulls/$SUCCESSOR_PR/files?per_page=100" --jq '.[].filename' | jq -R . | jq -s .)
# Comments with authors: the author of an Obsolete-Evidence claim is its
# approver, so authorship is part of the proof, not decoration.
old_comments=$(gh api --paginate "repos/$REPO/issues/$OLD_PR/comments?per_page=100" \
  --jq '.[] | {author: (.user.login // ""), body: (.body // "")}' 2>/dev/null | jq -s . || echo '[]')

old_head_sha=$(echo "$old_json" | jq -r '.head.sha')
old_base_sha=$(echo "$old_json" | jq -r '.base.sha')
main_ref=$(echo "$successor_json" | jq -r '.base.ref // "main"')
successor_merged=$(echo "$successor_json" | jq -r '.merged // false')

# Blob sha of a path at a ref, empty when absent/unreadable.
blob_sha() {
  gh api "repos/$REPO/contents/$1?ref=$2" --jq '.sha // ""' 2>/dev/null || echo ""
}

# Main tree (blob sha -> path) for moved-file evidence, fetched once.
main_tree=$(mktemp)
trap 'rm -f "$main_tree"' EXIT
gh api "repos/$REPO/git/trees/$main_ref?recursive=1" \
  --jq '.tree[] | select(.type == "blob") | [.sha, .path] | @tsv' \
  > "$main_tree" 2>/dev/null || true

absorption_json='[]'
while IFS= read -r path; do
  [ -n "$path" ] || continue
  case "$path" in
    changelog.d/*|docs/*|*.md) continue ;; # docs/changelog allowance is the verifier's
  esac
  old_blob=$(blob_sha "$path" "$old_head_sha")
  main_blob=$(blob_sha "$path" "$main_ref")
  kind=""
  evidence=""
  moved_to=""
  if [ -n "$old_blob" ] && [ "$old_blob" = "$main_blob" ]; then
    kind="identical"
    evidence="old-head blob $old_blob identical to $main_ref"
  elif [ -n "$old_blob" ]; then
    moved_to=$(awk -F '\t' -v sha="$old_blob" -v self="$path" \
      '$1 == sha && $2 != self { print $2; exit }' "$main_tree")
    if [ -n "$moved_to" ]; then
      kind="moved"
      evidence="old-head blob $old_blob present on $main_ref at $moved_to"
    fi
  fi
  if [ -z "$kind" ] && [ -z "$main_blob" ] && [ -n "$(blob_sha "$path" "$old_base_sha")" ]; then
    kind="deleted"
    evidence="present at old base, absent on $main_ref (moved/deleted by merged work)"
  fi
  if [ -n "$kind" ]; then
    absorption_json=$(echo "$absorption_json" | jq \
      --arg path "$path" --arg kind "$kind" --arg evidence "$evidence" \
      --arg moved_to "$moved_to" \
      '. + [{path: $path, kind: $kind, evidence: $evidence}
            + (if $moved_to == "" then {} else {moved_to: $moved_to} end)]')
  fi
done <<EOF
$(echo "$old_files" | jq -r '.[]')
EOF

jq -n \
  --argjson old_pr "$OLD_PR" \
  --argjson successor_pr "$SUCCESSOR_PR" \
  --argjson successor_merged "$successor_merged" \
  --argjson old "$old_json" \
  --argjson successor "$successor_json" \
  --argjson old_files "$old_files" \
  --argjson successor_files "$successor_files" \
  --argjson old_comments "$old_comments" \
  --argjson absorption "$absorption_json" \
  '{
    old_pr: $old_pr,
    successor_pr: $successor_pr,
    successor_merged: $successor_merged,
    old_files: $old_files,
    successor_files: $successor_files,
    old_text: (($old.title // "") + "\n" + ($old.body // "")),
    successor_text: (($successor.title // "") + "\n" + ($successor.body // "")),
    old_comments: $old_comments,
    old_labels: [($old.labels // [])[].name],
    absorption: $absorption
  }' > "$OUT"

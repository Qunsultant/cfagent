#!/usr/bin/env bash
# Build a successor-proof bundle JSON for verify_pr_closure.py (#8112).
# Usage: superseded_proof_bundle.sh <old_pr> <successor_pr> <bundle.json>
# Requires: GH_TOKEN, GITHUB_REPOSITORY (owner/repo), gh, jq.
#
# Successor merge-tree absorption rule: the bundle carries named
# absorption evidence for EVERY functional file the old PR changed, not
# only old-only files, and successor file-subset is never treated as
# proof. A file is absorbed only when mechanically proven against the
# successor's merge-commit tree — the tree the successor actually landed
# — never against current main and never assumed. Post-merge main edits
# or import rewires must not un-absorb a file the successor carried
# (#8067/#8073/#8069 simulation), and a file that only reached main
# later was not absorbed by this successor:
#   identical — old-head blob equals the blob in the merge tree;
#   moved     — old-head blob equals the blob at a named different path
#               in the merge tree (found in that tree by blob sha);
#   deleted   — present at the old base, absent in the merge tree (the
#               surface was removed by the successor merge; also covers
#               a deletion the old PR itself made that the merge tree
#               already carries).
# Fail closed: an unmerged successor, or a merged successor with no
# merge commit, yields no absorption evidence at all (and an empty
# successor_merge_commit), so the verifier FAILS and nothing closes.
# Anything else — including a file the successor touched whose old-head
# content is not in the merge tree — gets no absorption entry and the
# verifier FAILS it as unabsorbed functional delta. Obsolete claims are not made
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
successor_merged=$(echo "$successor_json" | jq -r '.merged // false')
merge_commit=$(echo "$successor_json" | jq -r '.merge_commit_sha // ""')
# Fail closed: absorption is only ever proven against a real successor
# merge-commit tree. Unmerged / no merge commit -> no evidence.
if [ "$successor_merged" != "true" ] || [ -z "$merge_commit" ] || [ "$merge_commit" = "null" ]; then
  merge_commit=""
fi

# Blob sha of a path at a ref, empty when absent/unreadable.
blob_sha() {
  gh api "repos/$REPO/contents/$1?ref=$2" --jq '.sha // ""' 2>/dev/null || echo ""
}

# Successor merge tree (blob sha -> path) for moved-file evidence,
# fetched once. Empty when failing closed (no merge commit).
merge_tree=$(mktemp)
trap 'rm -f "$merge_tree"' EXIT
if [ -n "$merge_commit" ]; then
  gh api "repos/$REPO/git/trees/$merge_commit?recursive=1" \
    --jq '.tree[] | select(.type == "blob") | [.sha, .path] | @tsv' \
    > "$merge_tree" 2>/dev/null || true
fi

absorption_json='[]'
while IFS= read -r path; do
  [ -n "$merge_commit" ] || break # fail closed: no merge tree, no evidence
  [ -n "$path" ] || continue
  case "$path" in
    changelog.d/*|docs/*|*.md) continue ;; # docs/changelog allowance is the verifier's
  esac
  old_blob=$(blob_sha "$path" "$old_head_sha")
  merge_blob=$(blob_sha "$path" "$merge_commit")
  kind=""
  evidence=""
  moved_to=""
  if [ -n "$old_blob" ] && [ "$old_blob" = "$merge_blob" ]; then
    kind="identical"
    evidence="old-head blob $old_blob identical in successor merge tree $merge_commit"
  elif [ -n "$old_blob" ]; then
    moved_to=$(awk -F '\t' -v sha="$old_blob" -v self="$path" \
      '$1 == sha && $2 != self { print $2; exit }' "$merge_tree")
    if [ -n "$moved_to" ]; then
      kind="moved"
      evidence="old-head blob $old_blob present in successor merge tree $merge_commit at $moved_to"
    fi
  fi
  if [ -z "$kind" ] && [ -z "$merge_blob" ] && [ -n "$(blob_sha "$path" "$old_base_sha")" ]; then
    kind="deleted"
    evidence="present at old base, absent in successor merge tree $merge_commit (moved/deleted by successor merge)"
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
  --arg successor_merge_commit "$merge_commit" \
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
    successor_merge_commit: $successor_merge_commit,
    old_files: $old_files,
    successor_files: $successor_files,
    old_text: (($old.title // "") + "\n" + ($old.body // "")),
    successor_text: (($successor.title // "") + "\n" + ($successor.body // "")),
    old_comments: $old_comments,
    old_labels: [($old.labels // [])[].name],
    absorption: $absorption
  }' > "$OUT"

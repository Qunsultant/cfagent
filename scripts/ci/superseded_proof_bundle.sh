#!/usr/bin/env bash
# Build a successor-proof bundle JSON for verify_pr_closure.py (#8112).
# Usage: superseded_proof_bundle.sh <old_pr> <successor_pr[,successor_pr...]> <bundle.json>
# Requires: GH_TOKEN, GITHUB_REPOSITORY (owner/repo), gh, jq, python3.
#
# Joint successors: the second argument may name a comma-separated set
# (e.g. 8242,8296 for #7813). Absorption is the UNION over every
# successor's merge-commit tree — per file, and per old-delta hunk for
# successor-evolved evidence. Fail closed: if ANY successor in the set
# is unmerged or has no merge commit, the bundle carries no absorption
# evidence at all and successor_merged=false, so the verifier FAILS
# and nothing closes. A partial union never proves closure.
#
# Successor merge-tree absorption rule: the bundle carries named
# absorption evidence for EVERY functional file the old PR changed, not
# only old-only files, and successor file-subset is never treated as
# proof. A file is absorbed only when mechanically proven against a
# successor's merge-commit tree — the tree the successor actually
# landed — never against current main and never assumed. Post-merge
# main edits or import rewires must not un-absorb a file the successor
# carried (#8067/#8073/#8069 simulation), and a file that only reached
# main later was not absorbed by this successor:
#   identical — old-head blob equals the blob in a merge tree;
#   moved     — old-head blob equals the blob at a named different path
#               in a merge tree (found in that tree by blob sha);
#   deleted   — present at the old base, absent in a merge tree (the
#               surface was removed by the successor merge; also covers
#               a deletion the old PR itself made that the merge tree
#               already carries);
#   successor-evolved — shared file (a successor changed it too) whose
#               merge-tree content evolved past the old-head blob, but
#               EVERY substantive old-delta hunk (old head vs old base,
#               from the compare patch: added lines present, removed
#               lines absent, trimmed exact match) is covered in the
#               union of the successors' merge trees. One uncovered
#               hunk (e.g. an import rewire the successor dropped, or a
#               delta line reconciled away) yields NO evidence and the
#               verifier FAILS it as unabsorbed — fail closed, harvest
#               or record an Obsolete-Evidence claim instead.
# Anything else — including a file a successor touched whose old delta
# is not in any merge tree — gets no absorption entry and the verifier
# FAILS it as unabsorbed functional delta. Obsolete claims are not made
# here: they are structured `Obsolete-Evidence:` lines in old-PR
# comments, carried with their authors so the verifier can enforce
# equivalence + approver != proposer on security/money paths.
set -euo pipefail

OLD_PR="$1"
SUCCESSOR_LIST="$2"
OUT="$3"
REPO="${GITHUB_REPOSITORY:?GITHUB_REPOSITORY is required}"

IFS=',' read -r -a SUCCESSOR_PRS <<< "$SUCCESSOR_LIST"
if [ "${#SUCCESSOR_PRS[@]}" -eq 0 ]; then
  echo "no successor PR named" >&2
  exit 1
fi

old_json=$(gh api "repos/$REPO/pulls/$OLD_PR")
old_files=$(gh api --paginate "repos/$REPO/pulls/$OLD_PR/files?per_page=100" --jq '.[].filename' | jq -R . | jq -s .)
# Comments with authors: the author of an Obsolete-Evidence claim is its
# approver, so authorship is part of the proof, not decoration.
old_comments=$(gh api --paginate "repos/$REPO/issues/$OLD_PR/comments?per_page=100" \
  --jq '.[] | {author: (.user.login // ""), body: (.body // "")}' 2>/dev/null | jq -s . || echo '[]')

old_head_sha=$(echo "$old_json" | jq -r '.head.sha')
old_base_sha=$(echo "$old_json" | jq -r '.base.sha')

# Successor set: one entry per named PR. Fail closed as a set: any
# unmerged / merge-commit-less member voids all absorption evidence.
successors_json='[]'
all_merged=true
for pr in "${SUCCESSOR_PRS[@]}"; do
  pr_json=$(gh api "repos/$REPO/pulls/$pr")
  pr_files=$(gh api --paginate "repos/$REPO/pulls/$pr/files?per_page=100" --jq '.[].filename' | jq -R . | jq -s .)
  pr_merged=$(echo "$pr_json" | jq -r '.merged // false')
  pr_merge_commit=$(echo "$pr_json" | jq -r '.merge_commit_sha // ""')
  if [ "$pr_merged" != "true" ] || [ -z "$pr_merge_commit" ] || [ "$pr_merge_commit" = "null" ]; then
    all_merged=false
    pr_merge_commit=""
  fi
  successors_json=$(echo "$successors_json" | jq \
    --argjson pr "$pr" \
    --argjson merged "$pr_merged" \
    --arg merge_commit "$pr_merge_commit" \
    --argjson files "$pr_files" \
    --argjson raw "$pr_json" \
    '. + [{pr: $pr, merged: $merged, merge_commit: $merge_commit,
           files: $files,
           text: (($raw.title // "") + "\n" + ($raw.body // ""))}]')
done

first_successor_pr="${SUCCESSOR_PRS[0]}"
if [ "$all_merged" = "true" ]; then
  first_merge_commit=$(echo "$successors_json" | jq -r '.[0].merge_commit')
else
  first_merge_commit=""
fi
successor_files_union=$(echo "$successors_json" | jq '[.[].files[]] | unique')
successor_text_union=$(echo "$successors_json" | jq -r '[.[].text] | join("\n")')

# Blob sha of a path at a ref, empty when absent/unreadable.
blob_sha() {
  gh api "repos/$REPO/contents/$1?ref=$2" --jq '.sha // ""' 2>/dev/null || echo ""
}

workdir=$(mktemp -d)
trap 'rm -rf "$workdir"' EXIT

# Per-successor merge tree (blob sha -> path) for moved-file evidence,
# fetched once each. Empty when failing closed.
if [ "$all_merged" = "true" ]; then
  while IFS=$'\t' read -r pr merge_commit; do
    gh api "repos/$REPO/git/trees/$merge_commit?recursive=1" \
      --jq '.tree[] | select(.type == "blob") | [.sha, .path] | @tsv' \
      > "$workdir/tree-$pr.tsv" 2>/dev/null || true
  done <<EOF
$(echo "$successors_json" | jq -r '.[] | [.pr, .merge_commit] | @tsv')
EOF
fi

absorption_json='[]'
remaining_file="$workdir/remaining.txt"
: > "$remaining_file"
while IFS= read -r path; do
  [ -n "$path" ] || continue
  case "$path" in
    changelog.d/*|docs/*|*.md) continue ;; # docs/changelog allowance is the verifier's
  esac
  if [ "$all_merged" != "true" ]; then
    echo "$path" >> "$remaining_file"
    continue # fail closed: no merge-tree union, no evidence
  fi
  old_blob=$(blob_sha "$path" "$old_head_sha")
  kind=""
  evidence=""
  moved_to=""
  evidence_pr=""
  # Union over the successor set: first merge tree proving the file wins.
  while IFS=$'\t' read -r pr merge_commit; do
    merge_blob=$(blob_sha "$path" "$merge_commit")
    if [ -n "$old_blob" ] && [ "$old_blob" = "$merge_blob" ]; then
      kind="identical"
      evidence="old-head blob $old_blob identical in successor merge tree $merge_commit"
      evidence_pr="$pr"
      break
    elif [ -n "$old_blob" ]; then
      moved_to=$(awk -F '\t' -v sha="$old_blob" -v self="$path" \
        '$1 == sha && $2 != self { print $2; exit }' "$workdir/tree-$pr.tsv")
      if [ -n "$moved_to" ]; then
        kind="moved"
        evidence="old-head blob $old_blob present in successor merge tree $merge_commit at $moved_to"
        evidence_pr="$pr"
        break
      fi
    fi
    if [ -z "$merge_blob" ] && [ -n "$(blob_sha "$path" "$old_base_sha")" ]; then
      kind="deleted"
      evidence="present at old base, absent in successor merge tree $merge_commit (moved/deleted by successor merge)"
      evidence_pr="$pr"
      break
    fi
  done <<EOF
$(echo "$successors_json" | jq -r '.[] | [.pr, .merge_commit] | @tsv')
EOF
  if [ -n "$kind" ]; then
    absorption_json=$(echo "$absorption_json" | jq \
      --arg path "$path" --arg kind "$kind" --arg evidence "$evidence" \
      --arg moved_to "$moved_to" --argjson successor_pr "$evidence_pr" \
      '. + [{path: $path, kind: $kind, evidence: $evidence,
             successor_pr: $successor_pr}
            + (if $moved_to == "" then {} else {moved_to: $moved_to} end)]')
  else
    echo "$path" >> "$remaining_file"
  fi
done <<EOF
$(echo "$old_files" | jq -r '.[]')
EOF

# Successor-evolved evidence for the remaining shared files, plus the
# old-delta summary (hunks vs old base) for every functional old file.
# Embedded python3: parses the compare patch (old base...old head),
# fetches each successor's merge-tree content for shared files, and
# covers hunks in the union. Any failure yields no evolved evidence
# (fail closed) and never crashes the bundle.
echo "$successors_json" > "$workdir/successors.json"
evolved_json='{"absorption":[],"old_delta":[]}'
if [ "$all_merged" = "true" ]; then
  evolved_json=$(REPO="$REPO" OLD_BASE_SHA="$old_base_sha" \
    OLD_HEAD_SHA="$old_head_sha" OLD_FILES_JSON="$old_files" \
    REMAINING_FILE="$remaining_file" \
    SUCCESSORS_FILE="$workdir/successors.json" python3 - <<'PYEOF' || echo '{"absorption":[],"old_delta":[]}'
import base64
import json
import os
import subprocess
import sys
import urllib.parse

repo = os.environ["REPO"]
old_base = os.environ["OLD_BASE_SHA"]
old_head = os.environ["OLD_HEAD_SHA"]
old_files = json.loads(os.environ["OLD_FILES_JSON"])
with open(os.environ["REMAINING_FILE"], encoding="utf-8") as handle:
    remaining = [line.strip() for line in handle if line.strip()]
with open(os.environ["SUCCESSORS_FILE"], encoding="utf-8") as handle:
    successors = json.load(handle)


def gh_json(endpoint):
    out = subprocess.run(
        ["gh", "api", endpoint], capture_output=True, text=True, timeout=120
    )
    if out.returncode != 0:
        raise RuntimeError(f"gh api {endpoint} failed: {out.stderr.strip()}")
    return json.loads(out.stdout)


def substantive(line):
    text = line.strip()
    return bool(text) and any(ch.isalnum() or ch in "_$#@<>=!&|+-*/%?:." for ch in text) \
        and text.strip("{}()[];,") != ""


def parse_hunks(patch):
    """Substantive old-delta hunks: [{added: [...], removed: [...]}]."""
    hunks = []
    current = None
    for raw in (patch or "").splitlines():
        if raw.startswith("@@"):
            if current and (current["added"] or current["removed"]):
                hunks.append(current)
            current = {"added": [], "removed": []}
        elif current is not None and raw.startswith("+") and not raw.startswith("+++"):
            if substantive(raw[1:]):
                current["added"].append(raw[1:].strip())
        elif current is not None and raw.startswith("-") and not raw.startswith("---"):
            if substantive(raw[1:]):
                current["removed"].append(raw[1:].strip())
    if current and (current["added"] or current["removed"]):
        hunks.append(current)
    return hunks


def content_lines(path, ref):
    quoted = urllib.parse.quote(path)
    data = gh_json(f"repos/{repo}/contents/{quoted}?ref={ref}")
    encoded = "".join((data.get("content") or "").split())
    if not encoded:
        return None
    text = base64.b64decode(encoded).decode("utf-8", errors="replace")
    return {line.strip() for line in text.splitlines()}


try:
    compare = gh_json(f"repos/{repo}/compare/{old_base}...{old_head}")
except Exception as exc:  # fail closed: no patch, no evolved evidence
    print(f"successor-evolved: compare unavailable: {exc}", file=sys.stderr)
    print(json.dumps({"absorption": [], "old_delta": []}))
    sys.exit(0)

patches = {
    entry.get("filename"): entry.get("patch")
    for entry in compare.get("files") or []
}

old_delta = []
absorption = []
for path in old_files:
    if path.startswith(("changelog.d/", "docs/")) or path.endswith(".md"):
        continue
    hunks = parse_hunks(patches.get(path))
    lines_total = sum(len(h["added"]) + len(h["removed"]) for h in hunks)
    if hunks:
        old_delta.append(
            {"path": path, "hunks_total": len(hunks),
             "delta_lines_total": lines_total}
        )
    if path not in remaining or not hunks:
        continue
    # Shared-file only: a successor must have changed this file.
    covered = set()
    contributing = []
    for successor in successors:
        if path not in (successor.get("files") or []):
            continue
        try:
            lines = content_lines(path, successor["merge_commit"])
        except Exception:
            lines = None
        if lines is None:
            continue
        for index, hunk in enumerate(hunks):
            if index in covered:
                continue
            if all(line in lines for line in hunk["added"]) and all(
                line not in lines for line in hunk["removed"]
            ):
                covered.add(index)
                if successor["pr"] not in contributing:
                    contributing.append(successor["pr"])
    if len(covered) == len(hunks) and contributing:
        merge_trees = ", ".join(
            f"#{s['pr']}@{s['merge_commit']}"
            for s in successors
            if s["pr"] in contributing
        )
        absorption.append(
            {
                "path": path,
                "kind": "successor-evolved",
                "successor_prs": contributing,
                "hunks_total": len(hunks),
                "hunks_covered": len(covered),
                "delta_lines_total": lines_total,
                "delta_lines_covered": lines_total,
                "evidence": (
                    f"successor-evolved shared file: all {len(hunks)} "
                    f"old-delta hunk(s) vs old base {old_base} "
                    f"({lines_total} substantive delta lines: added "
                    "present, removed absent) covered in successor "
                    f"merge tree union {merge_trees}"
                ),
            }
        )

print(json.dumps({"absorption": absorption, "old_delta": old_delta}))
PYEOF
)
fi

absorption_json=$(jq -n \
  --argjson base "$absorption_json" \
  --argjson evolved "$(echo "$evolved_json" | jq '.absorption')" \
  '$base + $evolved')
old_delta_json=$(echo "$evolved_json" | jq '.old_delta')

jq -n \
  --argjson old_pr "$OLD_PR" \
  --argjson successor_pr "$first_successor_pr" \
  --argjson successor_merged "$all_merged" \
  --arg successor_merge_commit "$first_merge_commit" \
  --argjson successors "$successors_json" \
  --argjson old "$old_json" \
  --argjson old_files "$old_files" \
  --argjson successor_files "$successor_files_union" \
  --arg successor_text "$successor_text_union" \
  --argjson old_comments "$old_comments" \
  --argjson absorption "$absorption_json" \
  --arg old_base_sha "$old_base_sha" \
  --arg old_head_sha "$old_head_sha" \
  --argjson old_delta "$old_delta_json" \
  '{
    old_pr: $old_pr,
    successor_pr: $successor_pr,
    successor_merged: $successor_merged,
    successor_merge_commit: $successor_merge_commit,
    successors: $successors,
    old_files: $old_files,
    successor_files: $successor_files,
    old_text: (($old.title // "") + "\n" + ($old.body // "")),
    successor_text: $successor_text,
    old_comments: $old_comments,
    old_labels: [($old.labels // [])[].name],
    old_base_sha: $old_base_sha,
    old_head_sha: $old_head_sha,
    old_delta: $old_delta,
    absorption: $absorption
  }' > "$OUT"

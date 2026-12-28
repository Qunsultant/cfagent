# @deprecated superseded-by: scripts/supraops/deliver/pr_closure/bundle.py (#8758 slice 1)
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
#   main-absorbed — old-delta hunks covered in CURRENT main (census
#               baseline superseded by newer main included), evidence
#               names the main sha; only after successor merged +
#               declared + same issue (verifier gates unchanged);
#   archived / moved-evolved — archive/<path> (.deprecated form) or a
#               moved candidate's text covers every old-delta hunk;
#   obsolete-generated — still unabsorbed: bundle emits a GENERATED
#               evidence record (deterministic id + mechanical facts);
#               one Obsolete-Approval comment by approver != old PR
#               author approves it. No hand per-file claims (#8478).
# Anything else — including a file a successor touched whose old delta
# is not in any merge tree — gets no absorption entry and the verifier
# FAILS it as unabsorbed functional delta, unless a structured
# `Obsolete-Evidence:` claim in an old-PR comment names it: the builder
# then emits a kind=obsolete absorption entry (#8416), and the verifier
# still enforces equivalence + approver != proposer on sensitive paths
# from the carried comment authors.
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

# All JSON payloads travel through files, never argv/env: a large PR
# (#8346, 677 files) makes the absorption/successor JSON exceed Linux
# MAX_ARG_STRLEN (128 KiB per argument), so `jq --argjson "$big"` dies
# with "Argument list too long" before any proof or held comment.
workdir=$(mktemp -d)
trap 'rm -rf "$workdir"' EXIT

gh api "repos/$REPO/pulls/$OLD_PR" > "$workdir/old.json"
gh api --paginate "repos/$REPO/pulls/$OLD_PR/files?per_page=100" --jq '.[].filename' | jq -R . | jq -s . > "$workdir/old-files.json"
# Comments with authors: the author of an Obsolete-Evidence claim is its
# approver, so authorship is part of the proof, not decoration.
gh api --paginate "repos/$REPO/issues/$OLD_PR/comments?per_page=100" \
  --jq '.[] | {author: (.user.login // ""), author_association: (.author_association // ""), body: (.body // "")}' 2>/dev/null | jq -s . > "$workdir/old-comments.json" || echo '[]' > "$workdir/old-comments.json"

old_head_sha=$(jq -r '.head.sha' "$workdir/old.json")
# base.sha is the CURRENT base-branch tip, not where the old PR
# branched: when main moved after branching, judging old-delta hunks
# vs the tip makes successor-evolved fail on main-side evolution the
# old PR never made. Derive the true merge-base via the compare API
# (#8478). Fallback to the tip only if compare is unavailable, which
# preserves prior behaviour and still fails closed on uncovered hunks.
old_base_tip=$(jq -r '.base.sha' "$workdir/old.json")
old_base_sha=$(gh api "repos/$REPO/compare/$old_base_tip...$old_head_sha" \
  --jq '.merge_base_commit.sha // ""' 2>/dev/null) || old_base_sha=""
case "$old_base_sha" in *[!0-9a-zA-Z-]*|"") old_base_sha="$old_base_tip" ;; esac

# Successor set: one entry per named PR. Fail closed as a set: any
# unmerged / merge-commit-less member voids all absorption evidence.
: > "$workdir/successors.jsonl"
all_merged=true
for pr in "${SUCCESSOR_PRS[@]}"; do
  gh api "repos/$REPO/pulls/$pr" > "$workdir/pr-$pr.json"
  gh api --paginate "repos/$REPO/pulls/$pr/files?per_page=100" --jq '.[].filename' | jq -R . | jq -s . > "$workdir/pr-$pr-files.json"
  # Rename map: fetch failure must fail closed (marker), never degrade
  # to "no renames" and fall back to the old path in the merge tree.
  if ! gh api --paginate "repos/$REPO/pulls/$pr/files?per_page=100" --jq '.[] | select(.previous_filename) | {from: .previous_filename, to: .filename}' | jq -s . > "$workdir/pr-$pr-renames.json"; then
    echo '[]' > "$workdir/pr-$pr-renames.json"
    echo "$pr" > "$workdir/pr-$pr-renames.unknown"
  fi
  pr_merged=$(jq -r '.merged // false' "$workdir/pr-$pr.json")
  pr_merge_commit=$(jq -r '.merge_commit_sha // ""' "$workdir/pr-$pr.json")
  if [ "$pr_merged" != "true" ] || [ -z "$pr_merge_commit" ] || [ "$pr_merge_commit" = "null" ]; then
    all_merged=false
    pr_merge_commit=""
  fi
  jq -cn \
    --argjson pr "$pr" \
    --argjson merged "$pr_merged" \
    --arg merge_commit "$pr_merge_commit" \
    --slurpfile files "$workdir/pr-$pr-files.json" \
    --slurpfile renames "$workdir/pr-$pr-renames.json" \
    --arg renames_unknown "$(test -f "$workdir/pr-$pr-renames.unknown" && echo true || echo false)" \
    --slurpfile raw "$workdir/pr-$pr.json" \
    '{pr: $pr, merged: $merged, merge_commit: $merge_commit,
      files: $files[0], renames: $renames[0],
      renames_unknown: ($renames_unknown == "true"),
      text: (($raw[0].title // "") + "\n" + ($raw[0].body // ""))}' \
    >> "$workdir/successors.jsonl"
done
jq -s . "$workdir/successors.jsonl" > "$workdir/successors.json"

first_successor_pr="${SUCCESSOR_PRS[0]}"
if [ "$all_merged" = "true" ]; then
  first_merge_commit=$(jq -r '.[0].merge_commit' "$workdir/successors.json")
else
  first_merge_commit=""
fi
jq '[.[].files[]] | unique' "$workdir/successors.json" > "$workdir/successor-files.json"
jq -r '[.[].text] | join("\n")' "$workdir/successors.json" > "$workdir/successor-text.txt"

# Blob lookups come from recursive trees fetched once per ref (old
# head, old base, each successor merge commit), not one contents-API
# call per file per ref: #8346's 677 files meant ~2,000 API calls and
# a 4m41s close-superseded job. A truncated tree (GitHub caps the
# recursive listing) falls back to the contents API for that ref, so
# absence evidence (deleted) is never read off a partial tree.
fetch_tree() { # <ref> <name>
  if gh api "repos/$REPO/git/trees/$1?recursive=1" > "$workdir/tree-$2.json" 2>/dev/null \
      && [ "$(jq -r '.truncated // false' "$workdir/tree-$2.json" 2>/dev/null)" != "true" ]; then
    if ! jq -r '.tree[] | select(.type == "blob") | [.sha, .path] | @tsv' \
      "$workdir/tree-$2.json" > "$workdir/tree-$2.tsv" 2>/dev/null; then
      : > "$workdir/tree-$2.tsv"
      echo "$1" > "$workdir/tree-$2.truncated"
    fi
  else
    : > "$workdir/tree-$2.tsv"
    echo "$1" > "$workdir/tree-$2.truncated"
  fi
}
blob_sha() { # <path> <ref> <tree-name>
  if [ -f "$workdir/tree-$3.truncated" ]; then
    out=$(gh api "repos/$REPO/contents/$1?ref=$2" --jq '.sha // ""' 2>/dev/null) || out=""
    case "$out" in *[!0-9a-f]*|"") echo "" ;; *) echo "$out" ;; esac
  else
    awk -F '\t' -v p="$1" '$2 == p { print $1; exit }' "$workdir/tree-$3.tsv"
  fi
}

if [ "$all_merged" = "true" ]; then
  fetch_tree "$old_head_sha" old-head
  fetch_tree "$old_base_sha" old-base
  while IFS=$'\t' read -r pr merge_commit; do
    fetch_tree "$merge_commit" "$pr"
  done <<EOF
$(jq -r '.[] | [.pr, .merge_commit] | @tsv' "$workdir/successors.json")
EOF
  # Current main tree for main-absorbed classification (#8478).
  # Fail-soft: main evidence is additive; any failure leaves no main
  # evidence and proof fails closed exactly as before.
  default_branch=$(gh api "repos/$REPO" --jq '.default_branch // "main"' 2>/dev/null) || default_branch="main"
  main_sha=$(gh api "repos/$REPO/branches/$default_branch" --jq '.commit.sha // ""' 2>/dev/null) || main_sha=""
  case "$main_sha" in *[!0-9a-zA-Z-]*|"") main_sha="" ;; esac
  if [ -n "$main_sha" ]; then
    fetch_tree "$main_sha" main
  fi
  echo "$main_sha" > "$workdir/main-sha.txt"
fi
main_sha=$(cat "$workdir/main-sha.txt" 2>/dev/null || echo "")

: > "$workdir/absorption.jsonl"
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
  old_blob=$(blob_sha "$path" "$old_head_sha" old-head)
  kind=""
  evidence=""
  moved_to=""
  evidence_pr=""
  # Union over the successor set: first merge tree proving the file wins.
  # `deleted` is deferred: absence in ONE joint successor's tree must
  # not short-circuit identical/moved/evolved evidence in another —
  # deleted counts only when absent from EVERY successor merge tree.
  absent_count=0
  successor_count=0
  while IFS=$'\t' read -r pr merge_commit; do
    successor_count=$((successor_count + 1))
    merge_blob=$(blob_sha "$path" "$merge_commit" "$pr")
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
    if [ -z "$merge_blob" ]; then
      absent_count=$((absent_count + 1))
    fi
  done <<EOF
$(jq -r '.[] | [.pr, .merge_commit] | @tsv' "$workdir/successors.json")
EOF
  if [ -z "$kind" ] && [ "$successor_count" -gt 0 ] \
      && [ "$absent_count" -eq "$successor_count" ] \
      && [ -n "$(blob_sha "$path" "$old_base_sha" old-base)" ]; then
    kind="deleted"
    evidence="present at old base, absent in every successor merge tree (moved/deleted by successor merge)"
    evidence_pr="$first_successor_pr"
  fi
  if [ -n "$kind" ]; then
    jq -cn \
      --arg path "$path" --arg kind "$kind" --arg evidence "$evidence" \
      --arg moved_to "$moved_to" --argjson successor_pr "$evidence_pr" \
      '{path: $path, kind: $kind, evidence: $evidence,
        successor_pr: $successor_pr}
       + (if $moved_to == "" then {} else {moved_to: $moved_to} end)' \
      >> "$workdir/absorption.jsonl"
  else
    echo "$path" >> "$remaining_file"
  fi
done <<EOF
$(jq -r '.[]' "$workdir/old-files.json")
EOF

# Successor-evolved evidence for the remaining shared files, plus the
# old-delta summary (hunks vs old base) for every functional old file.
# Embedded python3: parses the compare patch (old base...old head),
# fetches each successor's merge-tree content for shared files, and
# covers hunks in the union. Any failure yields no evolved evidence
# (fail closed) and never crashes the bundle.
echo '{"absorption":[],"old_delta":[],"generated_obsolete":[]}' > "$workdir/evolved.json"
if [ "$all_merged" = "true" ]; then
  # Clause 6 large PR: patches from paginated pulls/files (compare API
  # caps at 300 files, contents API at 1MB); content via git blob API
  # by tree sha. JSON travels through files, never argv.
  gh api --paginate "repos/$REPO/pulls/$OLD_PR/files?per_page=100" \
    --jq '.[] | {filename, patch, previous_filename}' 2>/dev/null | jq -s . \
    > "$workdir/old-patches.json" || echo '[]' > "$workdir/old-patches.json"
  REPO="$REPO" OLD_PR="$OLD_PR" OLD_BASE_SHA="$old_base_sha" \
    OLD_HEAD_SHA="$old_head_sha" OLD_FILES_FILE="$workdir/old-files.json" \
    OLD_PATCHES_FILE="$workdir/old-patches.json" \
    REMAINING_FILE="$remaining_file" WORKDIR="$workdir" \
    SUCCESSORS_FILE="$workdir/successors.json" MAIN_SHA="$main_sha" \
    OLD_COMMENTS_FILE="$workdir/old-comments.json" \
    python3 - <<'PYEOF' > "$workdir/evolved.json" || echo '{"absorption":[],"old_delta":[],"generated_obsolete":[]}' > "$workdir/evolved.json"
import base64
import json
import os
import subprocess
import sys
import urllib.parse

sys.path.insert(0, os.path.join(os.getcwd(), "scripts", "ci"))
from superseded_classify import (
    archive_candidates,
    classify_delta,
    generated_obsolete_record,
    parse_hunks,
)
from verify_pr_closure import is_sensitive_path

repo = os.environ["REPO"]
old_base = os.environ["OLD_BASE_SHA"]
old_head = os.environ["OLD_HEAD_SHA"]
workdir = os.environ["WORKDIR"]
with open(os.environ["OLD_FILES_FILE"], encoding="utf-8") as handle:
    old_files = json.load(handle)
with open(os.environ["OLD_PATCHES_FILE"], encoding="utf-8") as handle:
    patch_entries = json.load(handle)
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


def tree_blob_sha(path, tree_name):
    tsv = os.path.join(workdir, f"tree-{tree_name}.tsv")
    if not os.path.exists(tsv):
        return ""
    with open(tsv, encoding="utf-8") as handle:
        for line in handle:
            sha, _, candidate = line.rstrip("\n").partition("\t")
            if candidate == path:
                return sha
    return ""


def content_text(path, ref, tree_name):
    """Git blob API by tree sha (no 1MB contents cap); contents fallback.

    "" only when absence is proven (complete untruncated tree without
    the path) or blob size is genuinely 0. Fetch failure, truncated/
    unknown tree, or empty content for a non-empty blob -> None
    (unknown); callers fail closed on None, never read it as empty.
    """
    sha = tree_blob_sha(path, tree_name)
    truncated = os.path.exists(os.path.join(workdir, f"tree-{tree_name}.truncated"))
    tree_known = os.path.exists(os.path.join(workdir, f"tree-{tree_name}.tsv"))
    if not sha and tree_known and not truncated:
        return ""
    try:
        if sha:
            data = gh_json(f"repos/{repo}/git/blobs/{sha}")
        else:
            quoted = urllib.parse.quote(path)
            data = gh_json(f"repos/{repo}/contents/{quoted}?ref={ref}")
    except Exception:
        return None
    encoded = "".join((data.get("content") or "").split())
    if not encoded:
        # Empty API content is proof of empty only when size says 0.
        return "" if data.get("size") == 0 else None
    return base64.b64decode(encoded).decode("utf-8", errors="replace")


patches = {e.get("filename"): e.get("patch") for e in patch_entries}
renamed_from = {
    e.get("filename"): e.get("previous_filename")
    for e in patch_entries
    if e.get("previous_filename")
}
# Patch-null backfill per file (large/binary files): compare API first,
# then a difflib patch from old-base/old-head blob texts. A missing
# patch must never silently read as no delta.
missing = [f for f in remaining if not patches.get(f)]
if missing:
    try:
        compare = gh_json(f"repos/{repo}/compare/{old_base}...{old_head}")
        for entry in compare.get("files") or []:
            if entry.get("patch") and not patches.get(entry.get("filename")):
                patches[entry.get("filename")] = entry["patch"]
            if entry.get("previous_filename"):
                renamed_from.setdefault(
                    entry.get("filename"), entry["previous_filename"]
                )
    except Exception as exc:
        print(f"successor-evolved: compare backfill: {exc}", file=sys.stderr)
import difflib

for path in missing:
    if patches.get(path):
        continue
    base_text = content_text(renamed_from.get(path, path), old_base, "old-base")
    head_text = content_text(path, old_head, "old-head")
    if base_text is None or head_text is None:
        continue  # unknown text is not empty: fail closed, no patch
    patches[path] = "\n".join(
        difflib.unified_diff(
            base_text.splitlines(),
            head_text.splitlines(),
            lineterm="",
            n=3,
        )
    )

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
    merge_texts = []
    contributing = []
    for successor in successors:
        if successor.get("renames_unknown"):
            continue  # rename map unknown: fail closed for this successor
        rename_targets = [
            r["to"] for r in (successor.get("renames") or [])
            if r.get("from") == path and r.get("to")
        ]
        # Declared rename: read ONLY the target in merge tree. Absent
        # target is unproven, never fall back to old path (may be a
        # different live file).
        candidates = rename_targets if rename_targets else [path]
        text = None
        for candidate in candidates:
            text = content_text(
                candidate, successor["merge_commit"], str(successor["pr"])
            )
            if text:
                break
        if text:
            merge_texts.append(text)
            contributing.append(successor["pr"])
    if not merge_texts:
        continue
    base_text = content_text(path, old_base, "old-base") or ""
    outcome = classify_delta(path, patches.get(path), merge_texts, base_text)
    shared = any(
        path in (s.get("files") or [])
        or any(
            r.get("from") == path or r.get("to") == path
            for r in (s.get("renames") or [])
        )
        for s in successors
    )
    if outcome and contributing and (shared or outcome["kind"] != "successor-evolved"):
        merge_trees = ", ".join(
            f"#{s['pr']}@{s['merge_commit']}"
            for s in successors
            if s["pr"] in contributing
        )
        absorption.append(
            {
                "path": path,
                "kind": outcome["kind"],
                "absent_symbols": outcome.get("absent_symbols") or [],
                "successor_prs": contributing,
                "hunks_total": outcome["hunks_total"],
                "hunks_covered": outcome["hunks_covered"],
                "delta_lines_total": outcome["delta_lines_total"],
                "delta_lines_covered": outcome["delta_lines_covered"],
                "evidence": (
                    outcome["evidence"]
                    + f" vs old base {old_base}; successor merge tree "
                    f"union {merge_trees}"
                ),
            }
        )

# --- #8478 mechanical classification for files still unabsorbed ---
# main-absorbed / archived / moved-evolved hunk coverage, then a
# GENERATED obsolete evidence record. Fail closed: no coverage and no
# approval means the verifier still refuses closure, file named.
import re as _re

main_sha = os.environ.get("MAIN_SHA", "")
claim_paths = set()
approval_records = set()
try:
    with open(os.environ["OLD_COMMENTS_FILE"], encoding="utf-8") as handle:
        for comment in json.load(handle):
            body = comment.get("body") or "" if isinstance(comment, dict) else ""
            claim_paths.update(
                _re.findall(r"(?im)^\s*obsolete-evidence:\s*path=(\S+)", body)
            )
            approval_records.update(
                _re.findall(
                    r"(?im)^\s*obsolete-approval:\s*record=([0-9a-f]{16})\b",
                    body,
                )
            )
except Exception:
    pass


def tree_paths(tree_name):
    tsv = os.path.join(workdir, f"tree-{tree_name}.tsv")
    paths = {}
    if os.path.exists(tsv):
        with open(tsv, encoding="utf-8") as handle:
            for line in handle:
                sha, _, candidate = line.rstrip("\n").partition("\t")
                if candidate:
                    paths[candidate] = sha
    return paths


successor_trees = [
    (s["pr"], s["merge_commit"], tree_paths(str(s["pr"])))
    for s in successors
]
main_tree = tree_paths("main") if main_sha else {}
absorbed_paths = {entry["path"] for entry in absorption}
generated_obsolete = []

for path in remaining:
    if path in absorbed_paths:
        continue
    if path.startswith(("changelog.d/", "docs/")) or path.endswith(".md"):
        continue
    patch = patches.get(path)
    hunks = parse_hunks(patch)
    lines_total = sum(len(h["added"]) + len(h["removed"]) for h in hunks)
    base_text = content_text(path, old_base, "old-base") or ""
    old_blob = tree_blob_sha(path, "old-head")
    outcome_entry = None

    def try_candidate(candidate, ref, tree_name, kind, label, prs):
        # Byte-identity first: it needs no text fetch (binary/large).
        cand_blob = tree_blob_sha(candidate, tree_name)
        if old_blob and cand_blob and old_blob == cand_blob:
            return {
                "path": path,
                "kind": kind,
                "moved_to": candidate,
                "successor_prs": prs,
                "hunks_total": max(len(hunks), 1),
                "hunks_covered": max(len(hunks), 1),
                "delta_lines_total": max(lines_total, 1),
                "delta_lines_covered": max(lines_total, 1),
                "evidence": (
                    f"{kind}: old-head blob byte-identical in {label} "
                    f"{candidate} (hunk coverage by identity)"
                ),
            }
        text = content_text(candidate, ref, tree_name)
        if text is None:
            return None
        outcome = classify_delta(path, patch, [text], base_text) if hunks else None
        if outcome and outcome["kind"] == "obsolete-import" and is_sensitive_path(path):
            # Symbol absent is obsolescence, not equivalence: never
            # relabel it main-absorbed/archived/moved-evolved on a
            # sensitive path, which would bypass approver != proposer.
            # Fall through to the generated obsolete record (#8478).
            return None
        if outcome:
            return {
                "path": path,
                "kind": kind,
                "moved_to": candidate,
                "absent_symbols": outcome.get("absent_symbols") or [],
                "successor_prs": prs,
                "hunks_total": outcome["hunks_total"],
                "hunks_covered": outcome["hunks_covered"],
                "delta_lines_total": outcome["delta_lines_total"],
                "delta_lines_covered": outcome["delta_lines_covered"],
                "evidence": (
                    f"{kind}: every old-delta hunk covered in {label} "
                    f"{candidate}; " + outcome["evidence"]
                ),
            }
        return None

    # Archived: archive candidate in a successor tree, then main.
    for candidate in archive_candidates(path):
        for pr, merge_commit, tree in successor_trees:
            if candidate in tree:
                outcome_entry = try_candidate(
                    candidate, merge_commit, str(pr), "archived",
                    f"successor merge tree #{pr}@{merge_commit}", [pr],
                )
            if outcome_entry:
                break
        if not outcome_entry and candidate in main_tree:
            outcome_entry = try_candidate(
                candidate, main_sha, "main", "archived",
                f"current main {main_sha}", [],
            )
        if outcome_entry:
            break
    # Moved-evolved: same-basename file a successor changed.
    if not outcome_entry:
        basename = path.rpartition("/")[2]
        for successor in successors:
            for candidate in successor.get("files") or []:
                if candidate == path or candidate.rpartition("/")[2] != basename:
                    continue
                if candidate.startswith("archive/"):
                    continue
                outcome_entry = try_candidate(
                    candidate, successor["merge_commit"],
                    str(successor["pr"]), "moved-evolved",
                    f"successor merge tree #{successor['pr']}@"
                    f"{successor['merge_commit']}",
                    [successor["pr"]],
                )
                if outcome_entry:
                    break
            if outcome_entry:
                break
    # Main-absorbed: delta covered in current main (newer-main census
    # and post-successor evolution included).
    if not outcome_entry and main_sha and path in main_tree:
        entry = try_candidate(
            path, main_sha, "main", "main-absorbed",
            f"current main {main_sha}", [],
        )
        if entry:
            entry.pop("moved_to", None)
            outcome_entry = entry
    if outcome_entry:
        absorption.append(outcome_entry)
        absorbed_paths.add(path)
        continue
    # Unknown delta (patch-null fetch failure / empty blob: no hunks
    # proven) or an unproven successor rename fails closed with NO
    # generated record — approval must never bypass unknown text or
    # rename proof (CAIO residuals, #8475, preserved on reconform).
    if not hunks:
        continue
    rename_unproven = False
    for successor, (_, _, tree) in zip(successors, successor_trees):
        if successor.get("renames_unknown"):
            rename_unproven = True
        for rename in successor.get("renames") or []:
            if rename.get("from") == path and rename.get("to") not in tree:
                rename_unproven = True
    if rename_unproven:
        continue
    # Generated obsolete evidence record: mechanical facts only.
    facts = {
        "present_in_successor_trees": any(
            path in tree for _, _, tree in successor_trees
        ),
        "present_on_main": path in main_tree,
        "archive_candidate_present": any(
            candidate in tree
            for candidate in archive_candidates(path)
            for _, _, tree in successor_trees
        ) or any(c in main_tree for c in archive_candidates(path)),
        "successor_touched_same_file": any(
            path in (s.get("files") or []) for s in successors
        ),
        "delta_hunks": len(hunks),
        "delta_lines": lines_total,
        "sensitive": is_sensitive_path(path),
    }
    record = generated_obsolete_record(
        int(os.environ["OLD_PR"]), path, facts
    )
    generated_obsolete.append(record)
    # An approved generated record takes precedence over a hand
    # Obsolete-Evidence claim for the same path: on a sensitive path
    # the claim alone fails without an authenticated proposal, and
    # suppressing the generated entry made the approval unusable.
    # Unapproved + claim keeps the claim path exactly as before.
    if path not in claim_paths or record["record_id"] in approval_records:
        absorption.append(
            {
                "path": path,
                "kind": "obsolete-generated",
                "record_id": record["record_id"],
                "evidence": (
                    "generated obsolete evidence record "
                    f"{record['record_id']}: facts {facts}; approval "
                    "required, approver != proposer"
                ),
            }
        )

print(json.dumps({
    "absorption": absorption,
    "old_delta": old_delta,
    "generated_obsolete": generated_obsolete,
}))
PYEOF
fi

jq -s . "$workdir/absorption.jsonl" > "$workdir/absorption-base.json"
jq '.absorption' "$workdir/evolved.json" > "$workdir/absorption-evolved.json"
# Obsolete absorption (#8416): emit a kind=obsolete entry for every old
# functional file carrying a structured Obsolete-Evidence claim and no
# other absorption entry, so the proof bundle is self-contained. The
# verifier still enforces equivalence and, on sensitive paths,
# approver != proposer with an authenticated proposal — emitting the
# entry never bypasses those rules. Fail closed when not all merged.
echo '[]' > "$workdir/absorption-obsolete.json"
if [ "$all_merged" = "true" ]; then
  OLD_FILES_FILE="$workdir/old-files.json" \
    OLD_COMMENTS_FILE="$workdir/old-comments.json" \
    ABSORBED_FILE="$workdir/absorption-base.json" \
    EVOLVED_FILE="$workdir/absorption-evolved.json" \
    python3 - <<'PYEOF' > "$workdir/absorption-obsolete.json" || echo '[]' > "$workdir/absorption-obsolete.json"
import json
import os
import re

CLAIM_RE = re.compile(
    r"(?im)^\s*obsolete-evidence:\s*path=(\S+)\s+proposed-by=@?([\w.-]+)\s+"
    r"equivalence=(.+?)\s*$"
)
with open(os.environ["OLD_FILES_FILE"], encoding="utf-8") as handle:
    old_files = json.load(handle)
with open(os.environ["OLD_COMMENTS_FILE"], encoding="utf-8") as handle:
    comments = json.load(handle)
absorbed = set()
for key in ("ABSORBED_FILE", "EVOLVED_FILE"):
    with open(os.environ[key], encoding="utf-8") as handle:
        absorbed.update(entry["path"] for entry in json.load(handle))
claims = {}
for comment in comments if isinstance(comments, list) else []:
    body = comment.get("body") or "" if isinstance(comment, dict) else ""
    for match in CLAIM_RE.finditer(body):
        claims[match.group(1)] = match.group(3).strip()
entries = [
    {"path": path, "kind": "obsolete", "evidence": claims[path]}
    for path in old_files
    if path in claims
    and path not in absorbed
    and not path.startswith(("changelog.d/", "docs/"))
    and not path.endswith(".md")
]
print(json.dumps(entries))
PYEOF
fi
jq -n --slurpfile base "$workdir/absorption-base.json" \
  --slurpfile evolved "$workdir/absorption-evolved.json" \
  --slurpfile obsolete "$workdir/absorption-obsolete.json" \
  '$base[0] + $evolved[0] + $obsolete[0]' > "$workdir/absorption.json"
jq '.old_delta' "$workdir/evolved.json" > "$workdir/old-delta.json"
jq '.generated_obsolete // []' "$workdir/evolved.json" > "$workdir/generated-obsolete.json"

jq -n \
  --argjson old_pr "$OLD_PR" \
  --argjson successor_pr "$first_successor_pr" \
  --argjson successor_merged "$all_merged" \
  --arg successor_merge_commit "$first_merge_commit" \
  --slurpfile successors "$workdir/successors.json" \
  --slurpfile old "$workdir/old.json" \
  --slurpfile old_files "$workdir/old-files.json" \
  --slurpfile successor_files "$workdir/successor-files.json" \
  --rawfile successor_text "$workdir/successor-text.txt" \
  --slurpfile old_comments "$workdir/old-comments.json" \
  --slurpfile absorption "$workdir/absorption.json" \
  --arg old_base_sha "$old_base_sha" \
  --arg old_head_sha "$old_head_sha" \
  --slurpfile old_delta "$workdir/old-delta.json" \
  --arg main_sha "$main_sha" \
  --slurpfile generated_obsolete "$workdir/generated-obsolete.json" \
  '{
    old_pr: $old_pr,
    successor_pr: $successor_pr,
    successor_merged: $successor_merged,
    successor_merge_commit: $successor_merge_commit,
    successors: $successors[0],
    old_files: $old_files[0],
    successor_files: $successor_files[0],
    old_text: (($old[0].title // "") + "\n" + ($old[0].body // "")),
    successor_text: ($successor_text | rtrimstr("\n")),
    old_comments: $old_comments[0],
    old_labels: [($old[0].labels // [])[].name],
    old_author: ($old[0].user.login // ""),
    old_base_sha: $old_base_sha,
    old_head_sha: $old_head_sha,
    old_delta: $old_delta[0],
    main_sha: $main_sha,
    generated_obsolete: $generated_obsolete[0],
    absorption: $absorption[0]
  }' > "$OUT"

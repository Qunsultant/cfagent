"""Successor-proof bundle builder (#8112/#8758 slice 1).

Typed Python replacing superseded_proof_bundle.sh (780 lines of
Bash JSON assembly): same gh API calls, same bundle shape, same
fail-closed rules. Joint successors: absorption is the UNION over
every successor's merge-commit tree; if ANY successor is unmerged
or has no merge commit, the bundle carries no absorption evidence
and successor_merged=false, so the verifier FAILS and nothing
closes. A file is absorbed only when mechanically proven against
a successor merge tree (identical/moved/deleted here;
successor-evolved in bundle_evolved.py; main-absorbed/archived/
moved-evolved/obsolete-generated in bundle_mechanical.py) —
never against current main alone and never assumed.
"""
from __future__ import annotations

import json
import re
import sys
from typing import Any, Dict, List, Tuple

from pr_closure.bundle_content import BundleContext, Successor
from pr_closure.bundle_evolved import evolved_evidence
from pr_closure.bundle_mechanical import (
    mechanical_evidence,
)
from pr_closure.parsers import is_allowance_file
from shared.gh import gh_api, gh_api_json

_REF_RE = re.compile(r"^[0-9a-zA-Z-]+$")


def _pr_files(repo: str, pr: int) -> List[str]:
    code, out, err = gh_api(
        f"repos/{repo}/pulls/{pr}/files?per_page=100",
        jq=".[].filename",
        paginate=True,
    )
    if code != 0:
        raise RuntimeError(f"gh api pulls/{pr}/files failed: {err.strip()}")
    # Canonical order (#8843): API page order must not leak into
    # bundle shape or hash.
    return sorted({line for line in out.splitlines() if line != ""})


def _old_comments(repo: str, old_pr: int) -> List[Dict[str, Any]]:
    code, out, _ = gh_api(
        f"repos/{repo}/issues/{old_pr}/comments?per_page=100",
        jq=".[] | {author: (.user.login // \"\"), "
        "author_association: (.author_association // \"\"), "
        "body: (.body // \"\")}",
        paginate=True,
    )
    if code != 0:
        return []
    comments = []
    for line in out.splitlines():
        if line.strip():
            comments.append(json.loads(line))
    return comments


def _successor(repo: str, pr: int) -> Tuple[Successor, bool]:
    raw = gh_api_json(f"repos/{repo}/pulls/{pr}", timeout=120)
    files = _pr_files(repo, pr)
    # Rename map: fetch failure fails closed (unknown), never
    # degrades to "no renames".
    code, out, _ = gh_api(
        f"repos/{repo}/pulls/{pr}/files?per_page=100",
        jq=".[] | select(.previous_filename) | "
        "{from: .previous_filename, to: .filename}",
        paginate=True,
    )
    renames: List[Dict[str, str]] = []
    renames_unknown = code != 0
    if code == 0:
        for line in out.splitlines():
            if line.strip():
                renames.append(json.loads(line))
    merged = raw.get("merged") is True
    merge_commit = str(raw.get("merge_commit_sha") or "")
    all_merged = merged and bool(merge_commit)
    if not all_merged:
        merge_commit = ""
    successor = Successor(
        pr=pr,
        merged=merged,
        merge_commit=merge_commit,
        files=files,
        renames=renames,
        renames_unknown=renames_unknown,
        text=(raw.get("title") or "") + "\n" + (raw.get("body") or ""),
    )
    return successor, all_merged


def _base_absorption(
    ctx: BundleContext, all_merged: bool
) -> Tuple[List[Dict[str, Any]], List[str]]:
    """identical/moved/deleted union evidence; remaining files."""
    absorption: List[Dict[str, Any]] = []
    remaining: List[str] = []
    first_pr = ctx.successors[0].pr
    for path in ctx.old_files:
        if is_allowance_file(path):
            continue
        if not all_merged:
            remaining.append(path)
            continue  # fail closed: no merge-tree union, no evidence
        old_blob = ctx.blob_sha(path, ctx.old_head_sha, "old-head")
        kind = evidence = moved_to = ""
        evidence_pr = 0
        absent_count = 0
        for successor in ctx.successors:
            merge_blob = ctx.blob_sha(
                path, successor.merge_commit, str(successor.pr)
            )
            if old_blob and old_blob == merge_blob:
                kind = "identical"
                evidence = (
                    f"old-head blob {old_blob} identical in successor "
                    f"merge tree {successor.merge_commit}"
                )
                evidence_pr = successor.pr
                break
            if old_blob:
                moved = next(
                    (
                        p for p, sha in ctx.tree_paths(
                            str(successor.pr)
                        ).items()
                        if sha == old_blob and p != path
                    ),
                    "",
                )
                if moved:
                    kind = "moved"
                    moved_to = moved
                    evidence = (
                        f"old-head blob {old_blob} present in "
                        f"successor merge tree "
                        f"{successor.merge_commit} at {moved}"
                    )
                    evidence_pr = successor.pr
                    break
            if not merge_blob:
                absent_count += 1
        if (
            not kind
            and ctx.successors
            and absent_count == len(ctx.successors)
            and ctx.blob_sha(path, ctx.old_base_sha, "old-base")
        ):
            kind = "deleted"
            evidence = (
                "present at old base, absent in every successor "
                "merge tree (moved/deleted by successor merge)"
            )
            evidence_pr = first_pr
        if kind:
            entry: Dict[str, Any] = {
                "path": path, "kind": kind, "evidence": evidence,
                "successor_pr": evidence_pr,
            }
            if moved_to:
                entry["moved_to"] = moved_to
            absorption.append(entry)
        else:
            remaining.append(path)
    return absorption, remaining


def build_bundle(
    repo: str, old_pr: int, successor_prs: List[int]
) -> Dict[str, Any]:
    """Build the successor-proof bundle dict (Bash-builder shape)."""
    if not successor_prs:
        raise ValueError("no successor PR named")
    # Canonical successor order (#8843), independent of caller order.
    successor_prs = sorted(set(successor_prs))
    old = gh_api_json(f"repos/{repo}/pulls/{old_pr}", timeout=120)
    old_files = _pr_files(repo, old_pr)
    old_comments = _old_comments(repo, old_pr)
    old_head_sha = str(old.get("head", {}).get("sha") or "")
    # True merge-base via compare API, not the current base tip.
    old_base_tip = str(old.get("base", {}).get("sha") or "")
    code, out, _ = gh_api(
        f"repos/{repo}/compare/{old_base_tip}...{old_head_sha}",
        jq='.merge_base_commit.sha // ""',
    )
    old_base_sha = out.strip() if code == 0 else ""
    if not _REF_RE.match(old_base_sha):
        old_base_sha = old_base_tip

    successors: List[Successor] = []
    all_merged = True
    for pr in successor_prs:
        successor, merged_ok = _successor(repo, pr)
        successors.append(successor)
        all_merged = all_merged and merged_ok

    ctx = BundleContext(
        repo=repo, old_pr=old_pr, old_files=old_files,
        old_comments=old_comments, old_base_sha=old_base_sha,
        old_head_sha=old_head_sha, successors=successors,
    )
    if all_merged:
        ctx.fetch_tree(old_head_sha, "old-head")
        ctx.fetch_tree(old_base_sha, "old-base")
        for successor in successors:
            ctx.fetch_tree(successor.merge_commit, str(successor.pr))
        # Current main tree for main-absorbed classification.
        # Fail-soft: additive evidence only.
        code, out, _ = gh_api(
            f"repos/{repo}", jq='.default_branch // "main"'
        )
        default_branch = out.strip() if code == 0 and out.strip() else "main"
        code, out, _ = gh_api(
            f"repos/{repo}/branches/{default_branch}",
            jq='.commit.sha // ""',
        )
        main_sha = out.strip() if code == 0 else ""
        ctx.main_sha = main_sha if _REF_RE.match(main_sha) else ""
        if ctx.main_sha:
            ctx.fetch_tree(ctx.main_sha, "main")

    absorption, remaining = _base_absorption(ctx, all_merged)
    old_delta: List[Dict[str, Any]] = []
    generated_obsolete: List[Dict[str, Any]] = []
    evolved: List[Dict[str, Any]] = []
    if all_merged:
        try:
            evolved, old_delta, patches = evolved_evidence(ctx, remaining)
            generated_obsolete = mechanical_evidence(
                ctx, remaining, patches, evolved
            )
        except Exception as exc:  # fail closed, never crash bundle
            print(f"successor-evolved: {exc}", file=sys.stderr)
            evolved, old_delta, generated_obsolete = [], [], []
    absorption = sorted(
        absorption + evolved, key=lambda e: str(e.get("path") or "")
    )
    old_delta = sorted(old_delta, key=lambda e: str(e.get("path") or ""))
    generated_obsolete = sorted(
        generated_obsolete, key=lambda e: str(e.get("path") or "")
    )

    return {
        "old_pr": old_pr,
        "successor_pr": successor_prs[0],
        "successor_merged": all_merged,
        "successor_merge_commit": (
            successors[0].merge_commit if all_merged else ""
        ),
        "successors": [s.as_dict() for s in successors],
        "old_files": old_files,
        "successor_files": sorted(
            {f for s in successors for f in s.files}
        ),
        "old_text": (old.get("title") or "") + "\n" + (old.get("body") or ""),
        "successor_text": "\n".join(s.text for s in successors),
        "old_comments": old_comments,
        "old_labels": [
            label.get("name") for label in old.get("labels") or []
        ],
        "old_author": (old.get("user") or {}).get("login") or "",
        "old_base_sha": old_base_sha,
        "old_head_sha": old_head_sha,
        "old_delta": old_delta,
        "main_sha": ctx.main_sha,
        "generated_obsolete": generated_obsolete,
        "absorption": absorption,
    }

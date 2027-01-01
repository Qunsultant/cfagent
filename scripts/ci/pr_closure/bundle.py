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
never against current main alone and never assumed. Generated
files are never allowance-skipped in the bundle (mapped:
source/generator proof; unmapped: header-generator proof);
deleted requires a touched successor or main-absorbed evidence.
Fetch helpers live in bundle_fetch.py and base absorption in
bundle_base.py (config module-line-bound contract); every moved name is
re-exported here. The wrappers below bind this module's
gh_api / gh_api_json / _pr_files / _pr_comments names into the
fetch helpers, preserving the existing patchable seam.
"""
from __future__ import annotations

import re
import sys
from typing import Any, Dict, List, Tuple

from pr_closure.bundle_base import _base_absorption
from pr_closure.bundle_content import BundleContext, Successor
from pr_closure.bundle_evolved import evolved_evidence
from pr_closure.bundle_fetch import _authoritative_comments
from pr_closure.bundle_fetch import _pr_comments as _fetch_pr_comments
from pr_closure.bundle_fetch import _pr_files as _fetch_pr_files
from pr_closure.bundle_fetch import _successor as _fetch_successor
from pr_closure.bundle_mechanical import mechanical_evidence
from shared.config import fetch_timeout_seconds
from shared.gh import gh_api, gh_api_json

_REF_RE = re.compile(r"^[0-9a-zA-Z-]+$")


def _pr_files(repo: str, pr: int) -> List[str]:
    return _fetch_pr_files(repo, pr, gh_api_fn=gh_api)


def _pr_comments(
    repo: str, pr: int
) -> Tuple[List[Dict[str, Any]], str]:
    return _fetch_pr_comments(repo, pr, gh_api_fn=gh_api)


def _successor(
    repo: str, pr: int, old_author: str = ""
) -> Tuple[Successor, bool, str, List[str]]:
    return _fetch_successor(
        repo, pr, old_author, gh_api_fn=gh_api,
        gh_api_json_fn=gh_api_json, pr_files_fn=_pr_files,
        pr_comments_fn=_pr_comments,
        authoritative_fn=_authoritative_comments)


def _evidence_legs(
    ctx: BundleContext, remaining: List[str]
) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]],
           List[Dict[str, Any]], List[str]]:
    """Evolved and mechanical legs, exception-isolated (G5).

    One leg raising must not wipe the other leg's evidence: an
    evolved failure still runs mechanical (with no patches), and a
    mechanical failure keeps evolved evidence and discards any
    partial mechanical appends. Every failure is a named
    bundle_error; the bundle itself never crashes here and the
    affected paths simply carry no absorption from that leg, so
    proof fails closed with the reason named.
    """
    errors: List[str] = []
    evolved: List[Dict[str, Any]] = []
    old_delta: List[Dict[str, Any]] = []
    patches: Dict[str, Any] = {}
    try:
        evolved, old_delta, patches = evolved_evidence(ctx, remaining)
    except Exception as exc:
        errors.append(
            f"evolved evidence failed: {type(exc).__name__}: {exc}")
        print(f"successor-evolved: {exc}", file=sys.stderr)
        evolved, old_delta, patches = [], [], {}
    generated_obsolete: List[Dict[str, Any]] = []
    snapshot = list(evolved)
    try:
        generated_obsolete = mechanical_evidence(
            ctx, remaining, patches, evolved
        )
    except Exception as exc:
        errors.append(
            f"mechanical evidence failed: {type(exc).__name__}: {exc}")
        print(f"mechanical evidence: {exc}", file=sys.stderr)
        evolved = snapshot
        generated_obsolete = []
    return evolved, old_delta, generated_obsolete, errors


def build_bundle(
    repo: str, old_pr: int, successor_prs: List[int]
) -> Dict[str, Any]:
    """Build the successor-proof bundle dict (Bash-builder shape)."""
    if not successor_prs:
        raise ValueError("no successor PR named")
    # Canonical successor order (#8843), independent of caller order.
    successor_prs = sorted(set(successor_prs))
    bundle_errors: List[str] = []
    old = gh_api_json(f"repos/{repo}/pulls/{old_pr}", timeout=fetch_timeout_seconds())
    old_author = str((old.get("user") or {}).get("login") or "")
    old_files = _pr_files(repo, old_pr)
    raw_old_comments, comment_error = _pr_comments(repo, old_pr)
    if comment_error:
        bundle_errors.append(comment_error)
    # C1: only authoritative old comments enter the proof bundle,
    # with author/association intact so proof-side declaration
    # filtering engages on the same data.
    old_comments = _authoritative_comments(
        raw_old_comments, old_author, old_author)
    old_head_sha = str(old.get("head", {}).get("sha") or "")
    # True merge-base via compare API, not the current base tip.
    old_base_tip = str(old.get("base", {}).get("sha") or "")
    code, out, err = gh_api(
        f"repos/{repo}/compare/{old_base_tip}...{old_head_sha}",
        jq='.merge_base_commit.sha // ""',
    )
    old_base_sha = out.strip() if code == 0 else ""
    if not _REF_RE.match(old_base_sha):
        bundle_errors.append(
            "merge-base compare failed "
            f"({err.strip() or 'no merge_base_commit'}); "
            "falling back to base tip, delta may be overstated")
        old_base_sha = old_base_tip

    successors: List[Successor] = []
    successor_authors: Dict[int, str] = {}
    all_merged = True
    for pr in successor_prs:
        successor, merged_ok, author, errors = _successor(
            repo, pr, old_author=old_author)
        successors.append(successor)
        successor_authors[pr] = author
        bundle_errors.extend(errors)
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
        for tree_name in sorted(ctx.truncated):
            bundle_errors.append(
                f"tree fetch truncated/failed for {tree_name} "
                f"@{ctx.truncated[tree_name]}; absence evidence "
                "from that tree is unavailable")

    absorption, remaining = _base_absorption(ctx, all_merged)
    old_delta: List[Dict[str, Any]] = []
    generated_obsolete: List[Dict[str, Any]] = []
    evolved: List[Dict[str, Any]] = []
    if all_merged:
        evolved, old_delta, generated_obsolete, leg_errors = \
            _evidence_legs(ctx, remaining)
        bundle_errors.extend(leg_errors)
    # Caller context on generated_obsolete records: which old PR /
    # successor set / heads the record was judged against, so the
    # audit record is self-describing outside this bundle.
    for record in generated_obsolete:
        if isinstance(record, dict):
            record.setdefault("old_pr", old_pr)
            record.setdefault("successor_prs", list(successor_prs))
            record.setdefault("old_head_sha", old_head_sha)
            record.setdefault("old_base_sha", old_base_sha)
            record.setdefault("main_sha", ctx.main_sha)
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
        "successors": [
            dict(s.as_dict(), author=successor_authors.get(s.pr, ""))
            for s in successors
        ],
        "successor_author": successor_authors.get(successor_prs[0], ""),
        "merged_successors": [
            s.pr for s in successors if s.merged and s.merge_commit
        ],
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
        "old_author": old_author,
        "old_base_sha": old_base_sha,
        "old_head_sha": old_head_sha,
        "old_delta": old_delta,
        "main_sha": ctx.main_sha,
        "generated_obsolete": generated_obsolete,
        "absorption": absorption,
        # Named bundle-side failure reasons (G5): fetch/leg errors
        # that removed evidence. Empty when the bundle is complete;
        # proof-side missing-absorption reasons name the paths.
        "bundle_errors": bundle_errors,
    }

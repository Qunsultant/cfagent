"""Successor-proof verifier (#8112/#8758 slice 1).

PASS requires every successor in the (possibly joint) set merged
with a named merge commit + declaration for every successor +
shared issue + named merge-tree absorption evidence (union over
the set) for every old functional file. Successor file-subset
alone never passes; labels are ignored; any unmerged joint
successor, missing declared joint member, or unabsorbed file
fails closed. Absorption judging: proof_absorption.py;
declaration judging: proof_declaration.py; markdown record:
proof_markdown.py. Policy: config/ci/pr-closure.json.
"""
import hashlib
import json
from typing import Dict, List

from pr_closure.parsers import CLOSURE_POLICY, extract_issue_refs, is_allowance_file
from pr_closure.proof_absorption import judge_absorption
from pr_closure.proof_declaration import declaration_state

from pr_closure.proof_successors import _successor_set


def verify_successor_proof(bundle: Dict[str, object]) -> Dict[str, object]:
    """Decide automatic superseded closure from a successor-proof bundle.

    PASS requires every successor in the (possibly joint) set merged
    with a named merge commit + declaration for every successor +
    shared issue + named merge-tree absorption evidence (union over
    the set) for every old functional file. Successor file-subset
    alone never passes; labels are ignored; any unmerged joint
    successor, missing declared joint member, or unabsorbed file
    fails closed.
    """
    old_pr = int(bundle.get("old_pr") or 0)
    successors = _successor_set(bundle)
    successor_prs = [int(s["pr"]) for s in successors]  # type: ignore[arg-type]
    successor_pr = successor_prs[0] if successor_prs else 0
    joint = len(successors) > 1
    successor_merged = bool(successors) and all(
        s["merged"] is True for s in successors
    )
    successor_merge_commit = (
        str(successors[0]["merge_commit"]) if successors else ""
    )
    # Output lists keep bundle order (contract); the bundle builder
    # emits canonical order and bundle_hash canonicalizes (#8843).
    old_files = list(dict.fromkeys(str(f) for f in bundle.get("old_files") or []))
    successor_files: List[str] = []
    for entry in successors:
        for path in entry["files"]:  # type: ignore[union-attr]
            if path not in successor_files:
                successor_files.append(path)
    if not successor_files:
        successor_files = list(
            dict.fromkeys(str(f) for f in bundle.get("successor_files") or [])
        )
    exclude = [old_pr] + successor_prs
    old_issues = extract_issue_refs(str(bundle.get("old_text") or ""), exclude=exclude)
    successor_issues: List[int] = []
    per_successor_issues: Dict[str, List[int]] = {}
    for entry in successors:
        issues = extract_issue_refs(str(entry["text"]), exclude=exclude)
        per_successor_issues[str(entry["pr"])] = issues
        for number in issues:
            if number not in successor_issues:
                successor_issues.append(number)
    shared_issues = [n for n in old_issues if n in successor_issues]
    successor_set = set(successor_files)
    old_only = [f for f in old_files if f not in successor_set]
    old_only_allowance = [f for f in old_only if is_allowance_file(f)]

    (
        absorbed, unabsorbed, absorption_reasons,
        generated_records, old_only_functional, absorption_errors,
    ) = judge_absorption(
        bundle, old_files, successor_set, successor_prs, old_only
    )

    (
        undeclared, missing_joint, declared, declaration_source,
        declaration_sources, declared_joint, declaration_authors,
    ) = declaration_state(
        bundle, successors, successor_prs, old_pr, successor_pr
    )

    reasons: List[str] = []
    for entry in successors:
        pr = int(entry["pr"])  # type: ignore[arg-type]
        if entry["merged"] is True and not entry["merge_commit"]:
            reasons.append(
                f"successor PR #{pr} is merged but the bundle names "
                "no successor_merge_commit for it; absorption cannot be proven "
                "against its merge tree, failing closed"
            )
        if entry["merged"] is not True:
            reasons.append(
                f"successor PR #{pr} is not merged; old PR #{old_pr} "
                "stays open until every joint successor lands on main"
                if joint
                else f"successor PR #{pr} is not merged; old PR #{old_pr} "
                "stays open until the successor lands on main"
            )
    if missing_joint:
        reasons.append(
            f"declared joint successor(s) {missing_joint} missing from "
            "the proof bundle; a partial joint union fails closed"
        )
    if undeclared:
        reasons.append(
            f"no successor declaration for {undeclared}: neither "
            f"`Supersedes #{old_pr}`, an old-PR successor reference, "
            "nor a Joint-Successors declaration names them"
        )
    if not shared_issues:
        reasons.append(
            f"issue mismatch: old PR references {old_issues or 'no issue'}, "
            f"successor set references {successor_issues or 'no issue'}"
        )
    if unabsorbed:
        reasons.append(
            "unabsorbed functional delta (zero approval: harvest the "
            "delta or prove it absorbed in the successor merge tree; "
            "discard exceptions fail closed): "
            + ", ".join(unabsorbed)
        )
    reasons.extend(absorption_reasons)
    # G5: bundle errors surface as named reasons and fail closed;
    # a bundle that contradicts itself or failed to build cleanly
    # never passes on the surviving evidence alone.
    bundle_errors: List[str] = []
    raw_errors = bundle.get("bundle_errors") or []
    if isinstance(raw_errors, str):
        raw_errors = [raw_errors]
    if isinstance(raw_errors, dict):
        raw_errors = [
            f"{key}: {value}" for key, value in sorted(raw_errors.items())
        ]
    for error in list(raw_errors) + absorption_errors:
        text = str(error).strip()
        if text and text not in bundle_errors:
            bundle_errors.append(text)
    reasons.extend(f"bundle error: {error}" for error in bundle_errors)

    safe = not reasons
    successor_label = (
        "joint successor PRs " + ", ".join(f"#{n}" for n in successor_prs)
        if joint
        else f"merged PR #{successor_pr}"
    )
    merge_label = (
        ", ".join(f"#{s['pr']}@{s['merge_commit']}" for s in successors)
        if joint
        else successor_merge_commit
    )
    return {
        "mode": "successor-proof",
        "old_pr": old_pr,
        "old_head_sha": str(bundle.get("old_head_sha") or ""),
        "old_base_sha": str(bundle.get("old_base_sha") or ""),
        "main_sha": str(bundle.get("main_sha") or ""),
        "successor_pr": successor_pr,
        "successor_prs": successor_prs,
        "joint_successors": joint,
        "successors": [
            {
                "pr": int(s["pr"]),  # type: ignore[arg-type]
                "merged": s["merged"] is True,
                "merge_commit": str(s["merge_commit"]),
                "files": list(s["files"]),  # type: ignore[arg-type]
                "issues": per_successor_issues.get(str(s["pr"]), []),
                "declaration_source": declaration_sources.get(
                    str(s["pr"]), "none"
                ),
                "author": str(s.get("author") or ""),
                "author_association": str(
                    s.get("author_association") or ""
                ),
                "declaration_author": declaration_authors.get(
                    str(s["pr"]), ""
                ),
            }
            for s in successors
        ],
        "declared_joint_successors": declared_joint,
        "successor_merged": successor_merged,
        "successor_merge_commit": successor_merge_commit,
        "declared": declared,
        "declaration_source": declaration_source,
        "declaration_sources": declaration_sources,
        "declaration_authors": declaration_authors,
        "bundle_errors": bundle_errors,
        "safe_to_close": safe,
        "shared_issues": shared_issues,
        "old_issues": old_issues,
        "successor_issues": successor_issues,
        "old_files": old_files,
        "successor_files": successor_files,
        "old_only_functional": old_only_functional,
        "old_only_allowance": old_only_allowance,
        "old_only_absorbed": [a for a in absorbed if a["path"] in old_only],
        "absorption": absorbed,
        "unabsorbed_functional": unabsorbed,
        "generated_obsolete": list(generated_records.values()),
        # Audit record only (#8818): normalized bundle hash v2
        # (#8843 R2). Excludes evidence wording and main_sha (main
        # moving must not change identity); binds old head/base,
        # declaration sources/authors, successor merge commits and
        # the semantic absorption claims (record_id_v2).
        "bundle_hash": hashlib.sha256(json.dumps({
            "v": 2,
            "old_pr": old_pr,
            "old_head_sha": str(bundle.get("old_head_sha") or ""),
            "old_base_sha": str(bundle.get("old_base_sha") or ""),
            "successor_prs": sorted(successor_prs),
            "merge_commits": [
                [int(s["pr"]), str(s["merge_commit"])]  # type: ignore[arg-type]
                for s in sorted(successors, key=lambda s: int(s["pr"]))  # type: ignore[arg-type]
            ],
            "declaration_sources": declaration_sources,
            "declaration_authors": declaration_authors,
            "shared_issues": sorted(shared_issues),
            "old_files": sorted(old_files),
            "successor_files": sorted(successor_files),
            "absorption": sorted(
                (
                    {
                        key: a[key]
                        for key in (
                            "path", "kind", "moved_to",
                            "successor_prs", "hunks_total",
                            "hunks_covered", "delta_lines_total",
                            "delta_lines_covered", "record_id_v2",
                        )
                        if key in a
                    }
                    for a in absorbed
                ),
                key=lambda a: str(a["path"]),
            ),
            "unabsorbed": sorted(unabsorbed),
            "generated_obsolete": sorted(
                (
                    {
                        "path": str(r.get("path") or ""),
                        "sensitive": bool(r.get("sensitive")),
                        "record_id_v2": str(
                            r.get("record_id_v2") or ""
                        ),
                    }
                    for r in generated_records.values()
                ),
                key=lambda r: r["path"],
            ),
            "bundle_errors": sorted(bundle_errors),
        }, sort_keys=True).encode("utf-8")).hexdigest()[:16],
        "approval": CLOSURE_POLICY.get("approval", "none"),
        "exceptions": CLOSURE_POLICY.get("exceptions", "fail-closed-harvest-or-proven-absorbed"),
        "self_close_on_pass": CLOSURE_POLICY.get("self_close_on_pass", True),
        "reasons": reasons,
        "message": (
            f"Safe to close: PR #{old_pr} is superseded by {successor_label}; "
            f"same issue(s) {shared_issues}; every old functional file is "
            f"absorbed in the successor merge tree {merge_label} "
            "with named evidence "
            f"({len(absorbed)} file(s): "
            + ", ".join(
                f"{kind}={sum(1 for a in absorbed if a['kind'] == kind)}"
                for kind in sorted({a["kind"] for a in absorbed})
            )
            + "; first: "
            f"{[(a['path'], a['kind']) for a in absorbed[:10]]}"
            + (f" and {len(absorbed) - 10} more" if len(absorbed) > 10 else "")
            + ")"
            + (
                f"; docs/changelog allowance {old_only_allowance}."
                if old_only_allowance
                else "."
            )
            if safe
            else "Refusing automatic closure: " + "; ".join(reasons)
        ),
    }


# Rejected-work disposition: a PR closed because its delta is
# intentionally discarded (owner order, wrong direction) has no
# successor and no absorption, so successor proof can never pass and
# the classic zero-diff check reopens it forever (#8402). The governed
# exit is a structured disposition comment, never a label:
#   Closure-Disposition: rejected reason=<why the delta is discarded>
# authored by a repo MEMBER/OWNER/COLLABORATOR who is not the PR author
# (approver != proposer; authorship/association from GitHub comment
# records in the bundle -- free text proves nothing). The discarded
# delta stays named in the watchdog alert history and the disposition
# comment; nothing is silently lost.

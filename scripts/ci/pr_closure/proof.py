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


def _successor_set(bundle: Dict[str, object]) -> List[Dict[str, object]]:
    """Normalize the bundle's successor set (joint or legacy single)."""
    successors: List[Dict[str, object]] = []
    raw = bundle.get("successors")
    if isinstance(raw, list) and raw:
        for entry in raw:
            if not isinstance(entry, dict):
                continue
            successors.append(
                {
                    "pr": int(entry.get("pr") or entry.get("successor_pr") or 0),
                    "merged": entry.get("merged") is True,
                    "merge_commit": str(
                        entry.get("merge_commit")
                        or entry.get("successor_merge_commit")
                        or ""
                    ).strip(),
                    "files": list(dict.fromkeys(str(f) for f in entry.get("files") or [])),
                    "text": str(entry.get("text") or ""),
                }
            )
    if not successors:
        successors.append(
            {
                "pr": int(bundle.get("successor_pr") or 0),
                "merged": bundle.get("successor_merged") is True,
                "merge_commit": str(
                    bundle.get("successor_merge_commit") or ""
                ).strip(),
                "files": list(dict.fromkeys(str(f) for f in bundle.get("successor_files") or [])),
                "text": str(bundle.get("successor_text") or ""),
            }
        )
    # De-duplicate by PR number, first entry wins; a duplicate with a
    # different merged state is ambiguity the proof must not paper over.
    seen: Dict[int, Dict[str, object]] = {}
    for entry in successors:
        pr = int(entry["pr"])  # type: ignore[arg-type]
        if pr in seen and seen[pr] != entry:
            entry = dict(entry)
            entry["merged"] = False
            entry["merge_commit"] = ""
            seen[pr] = entry
        else:
            seen.setdefault(pr, entry)
    # Canonical order (#8843): successor input order must not change
    # the verdict, reasons, or bundle_hash.
    return [seen[pr] for pr in sorted(seen)]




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
        generated_records, old_only_functional,
    ) = judge_absorption(
        bundle, old_files, successor_set, successor_prs, old_only
    )

    (
        undeclared, missing_joint, declared, declaration_source,
        declaration_sources, declared_joint,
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
            }
            for s in successors
        ],
        "declared_joint_successors": declared_joint,
        "successor_merged": successor_merged,
        "successor_merge_commit": successor_merge_commit,
        "declared": declared,
        "declaration_source": declaration_source,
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
        # Audit record only (#8818): deterministic bundle hash, binds
        # old/successors/files/absorption; approves nothing.
        "bundle_hash": hashlib.sha256(json.dumps({
            "old_pr": old_pr, "successor_prs": sorted(successor_prs),
            "merge_commits": [
                str(s["merge_commit"])
                for s in sorted(successors, key=lambda s: int(s["pr"]))  # type: ignore[arg-type]
            ],
            "old_files": sorted(old_files),
            "absorption": sorted(absorbed, key=lambda a: str(a["path"])),
            "unabsorbed": sorted(unabsorbed),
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

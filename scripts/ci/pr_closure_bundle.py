"""One exact generated PR-closure bundle + one approval (#8816).

The bundle id hashes the exact generated proof core (old PR/author/head,
successors + merge commits, old files, absorption, generated records).
Comments and PR text are excluded: the approval comment itself and
declaration wording must not change the id being approved. Any change to
the proof core changes the id and needs a fresh approval.

One non-author line approves the whole bundle:
    Closure-Approval: bundle=<id>
Per-file record/claim lines are legacy (verified for in-flight PRs by
verify_pr_closure.py) and are no longer emitted.
"""
import hashlib
import json
import os
import re
from typing import Dict, List

_DEFAULTS = {
    "bundleApprovalMarker": "Closure-Approval",
    "bundleIdLength": 16,
    "sensitivePathPattern": r"(auth|secur|crypto|credential|password|secret|token|session|permission|billing|payment|paywall|ledger|invoice|subscription|pricing|wallet|stripe|money|suprapay|suprarev|suprasub|checkout|monetiz|cfpay|paid|charge)",
    "allowancePrefixes": ["changelog.d/", "docs/"],
    "allowanceSuffixes": [".md"],
    "dispositionAssociations": ["MEMBER", "OWNER"],
    "proofListCap": 50,
}


def load_config() -> Dict[str, object]:
    """Externalized tunables: config/pr-closure.json, env override path."""
    config = dict(_DEFAULTS)
    path = os.environ.get("PR_CLOSURE_CONFIG") or os.path.join(
        os.path.dirname(os.path.abspath(__file__)), "..", "..",
        "config", "pr-closure.json",
    )
    try:
        with open(path, encoding="utf-8") as handle:
            loaded = json.load(handle)
        if isinstance(loaded, dict):
            config.update({k: v for k, v in loaded.items() if not k.startswith("_")})
    except (OSError, ValueError):
        pass  # defaults are the shipped config values; fail-closed rules unchanged
    return config


CONFIG = load_config()


def _core(bundle: Dict[str, object]) -> Dict[str, object]:
    successors = []
    raw = bundle.get("successors")
    if isinstance(raw, list) and raw:
        for entry in raw:
            if isinstance(entry, dict):
                successors.append({
                    "pr": int(entry.get("pr") or entry.get("successor_pr") or 0),
                    "merged": entry.get("merged") is True,
                    "merge_commit": str(entry.get("merge_commit") or entry.get("successor_merge_commit") or ""),
                    "files": sorted(str(f) for f in entry.get("files") or []),
                })
    if not successors:
        successors.append({
            "pr": int(bundle.get("successor_pr") or 0),
            "merged": bundle.get("successor_merged") is True,
            "merge_commit": str(bundle.get("successor_merge_commit") or ""),
            "files": sorted(str(f) for f in bundle.get("successor_files") or []),
        })
    absorption = []
    for entry in bundle.get("absorption") or []:
        if isinstance(entry, dict) and entry.get("path"):
            absorption.append({
                k: entry.get(k) for k in (
                    "path", "kind", "moved_to", "record_id", "successor_pr",
                    "successor_prs", "hunks_total", "hunks_covered",
                    "delta_lines_total", "delta_lines_covered", "absent_symbols",
                ) if entry.get(k) not in (None, "", [])
            })
    generated = []
    for entry in bundle.get("generated_obsolete") or []:
        if isinstance(entry, dict) and entry.get("path"):
            generated.append({
                "path": entry.get("path"),
                "record_id": entry.get("record_id"),
                "sensitive": bool(entry.get("sensitive")),
            })
    return {
        "old_pr": int(bundle.get("old_pr") or 0),
        "old_author": str(bundle.get("old_author") or ""),
        "old_head_sha": str(bundle.get("old_head_sha") or ""),
        "old_base_sha": str(bundle.get("old_base_sha") or ""),
        "successors": sorted(successors, key=lambda s: s["pr"]),
        "old_files": sorted(str(f) for f in bundle.get("old_files") or []),
        "absorption": sorted(absorption, key=lambda a: str(a["path"])),
        "generated_obsolete": sorted(generated, key=lambda g: str(g["path"])),
    }


def bundle_id(bundle: Dict[str, object]) -> str:
    canonical = json.dumps(_core(bundle), sort_keys=True)
    length = int(CONFIG.get("bundleIdLength") or 16)
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()[:length]


def approval_line(bundle: Dict[str, object]) -> str:
    return f"{CONFIG['bundleApprovalMarker']}: bundle={bundle_id(bundle)}"


def parse_bundle_approvals(comments: object) -> Dict[str, str]:
    """Bundle approvals by bundle id -> approver login (authenticated author)."""
    marker = re.escape(str(CONFIG["bundleApprovalMarker"]))
    pattern = re.compile(rf"(?im)^\s*{marker}:\s*bundle=([0-9a-f]+)\b")
    approvals: Dict[str, str] = {}
    if isinstance(comments, list):
        for entry in comments:
            if isinstance(entry, dict):
                author = str(entry.get("author") or "")
                if author:
                    for match in pattern.finditer(str(entry.get("body") or "")):
                        approvals[match.group(1)] = author
    return approvals


def bundle_approver(bundle: Dict[str, object]) -> str:
    """Non-author approver of this exact bundle, or '' (fail closed)."""
    approver = parse_bundle_approvals(bundle.get("old_comments")).get(bundle_id(bundle), "")
    old_author = str(bundle.get("old_author") or "")
    if not approver or not old_author or approver == old_author:
        return ""
    return approver

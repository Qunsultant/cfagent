"""One non-proposer approval for the exact generated bundle (#8818).

Mechanical absorption needs zero manual input. Discard exceptions
(obsolete / obsolete-generated / sensitive deleted-obsolete) need at
most one line from a non-proposer, non-bot approver:

    Closure-Approval: bundle=<hash> sensitive=<count>:<set-hash>

The hash binds old PR/author/head/base, successors + merge commits,
old files, absorption and generated records; the sensitive set hash
binds the sensitive discard paths. Any change voids the approval.
Comments/PR text are excluded so the approval itself cannot change
the hash it approves. Policy: config/ci/pr-closure.json bundle_approval.
"""
from __future__ import annotations

import hashlib
import json
import re
from typing import Dict, List

from pr_closure.parsers import is_sensitive_path
from shared.config import load_pr_closure_policy

_POLICY = load_pr_closure_policy().get("bundle_approval") or {}
MARKER = str(_POLICY.get("marker") or "Closure-Approval")
_HASH_LEN = int(_POLICY.get("hash_length") or 16)
_BOT_SUFFIXES = tuple(_POLICY.get("bot_suffixes") or ["[bot]"])


def _hash(payload: object) -> str:
    canonical = json.dumps(payload, sort_keys=True)
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()[:_HASH_LEN]


def sensitive_discard_paths(bundle: Dict[str, object]) -> List[str]:
    paths = set()
    for entry in bundle.get("generated_obsolete") or []:
        if isinstance(entry, dict) and entry.get("path") and entry.get("sensitive"):
            paths.add(str(entry["path"]))
    for entry in bundle.get("absorption") or []:
        if isinstance(entry, dict) and entry.get("path"):
            kind = str(entry.get("kind") or "")
            if kind in ("obsolete", "obsolete-generated", "deleted", "obsolete-import") \
                    and is_sensitive_path(str(entry["path"])):
                paths.add(str(entry["path"]))
    return sorted(paths)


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
            absorption.append({k: entry.get(k) for k in (
                "path", "kind", "moved_to", "record_id", "successor_pr",
                "successor_prs", "hunks_total", "hunks_covered",
                "delta_lines_total", "delta_lines_covered", "absent_symbols",
            ) if entry.get(k) not in (None, "", [])})
    generated = []
    for entry in bundle.get("generated_obsolete") or []:
        if isinstance(entry, dict) and entry.get("path"):
            generated.append({"path": entry.get("path"),
                              "record_id": entry.get("record_id"),
                              "sensitive": bool(entry.get("sensitive"))})
    return {
        "old_pr": int(bundle.get("old_pr") or 0),
        "old_author": str(bundle.get("old_author") or ""),
        "old_head_sha": str(bundle.get("old_head_sha") or ""),
        "old_base_sha": str(bundle.get("old_base_sha") or ""),
        "successors": sorted(successors, key=lambda s: s["pr"]),
        "old_files": sorted(str(f) for f in bundle.get("old_files") or []),
        "absorption": sorted(absorption, key=lambda a: str(a["path"])),
        "generated_obsolete": sorted(generated, key=lambda g: str(g["path"])),
        "sensitive_discard": sensitive_discard_paths(bundle),
    }


def bundle_hash(bundle: Dict[str, object]) -> str:
    return _hash(_core(bundle))


def sensitive_set_hash(bundle: Dict[str, object]) -> str:
    return _hash(sensitive_discard_paths(bundle))


def approval_line(bundle: Dict[str, object]) -> str:
    sensitive = sensitive_discard_paths(bundle)
    return (f"{MARKER}: bundle={bundle_hash(bundle)} "
            f"sensitive={len(sensitive)}:{sensitive_set_hash(bundle)}")


def bundle_approver(bundle: Dict[str, object]) -> str:
    """Non-proposer, non-bot approver of this exact bundle, or ''."""
    pattern = re.compile(
        rf"(?im)^\s*{re.escape(MARKER)}:\s*bundle=([0-9a-f]+)\s+"
        rf"sensitive=(\d+):([0-9a-f]+)\b")
    expected = (bundle_hash(bundle), str(len(sensitive_discard_paths(bundle))),
                sensitive_set_hash(bundle))
    old_author = str(bundle.get("old_author") or "")
    comments = bundle.get("old_comments")
    if not isinstance(comments, list) or not old_author:
        return ""
    for entry in comments:
        if not isinstance(entry, dict):
            continue
        author = str(entry.get("author") or "")
        if not author or author == old_author:
            continue
        if any(author.endswith(suffix) for suffix in _BOT_SUFFIXES):
            continue
        for match in pattern.finditer(str(entry.get("body") or "")):
            if match.groups() == expected:
                return author
    return ""

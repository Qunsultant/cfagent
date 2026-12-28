"""Policy Gate check (o) helpers — doc-pattern + duplicate-stamp, ported from current main (#8758 slice 3 reconform)."""
import re
import subprocess
from typing import Dict, List


def _doc_pattern_regex(pattern: str) -> str:
    return (
        "^"
        + re.escape(pattern)
        .replace(r"\{cap\}", r"(?P<cap>[^/]+)")
        .replace(r"\*\*", r".*")
        .replace(r"\*", r"[^/]*")
        + "$"
    )


def _duplicate_stamp_failures(base, head, touched, registry):
    """Duplicate-stamp rejection (owner 2026-12-26): identical added
    paragraph in > duplicateStamp.maxDocs docs; one home + pointers.
    Runs regardless of the doc-sync exemption: the exemption waives
    only the owning-doc obligation, never stamp rejection (#8952
    stamped x4+x4 through the exemption). Thresholds externalized
    in config/doc-sync-map.json duplicateStamp."""
    failures: List[str] = []
    stamp_cfg = registry.get("duplicateStamp") or {}
    if not stamp_cfg:
        return failures
    max_docs = int(stamp_cfg.get("maxDocs", 2))
    min_chars = int(stamp_cfg.get("minParagraphChars", 80))
    doc_pats = stamp_cfg.get("docPatterns", ["docs/**/*.md"])
    doc_files = [
        path for path in touched
        if any(re.match(_doc_pattern_regex(q), path) for q in doc_pats)
    ]
    if len(doc_files) <= max_docs:
        return failures
    proc = subprocess.run(
        ["git", "diff", "--unified=0", f"{base}...{head}", "--"] + doc_files,
        capture_output=True, text=True, encoding="utf-8", errors="replace",
    )
    seen: Dict[str, set] = {}
    current = None
    para: List[str] = []

    def _flush() -> None:
        if current and para:
            norm = " ".join(" ".join(para).lower().split())
            if len(norm) >= min_chars:
                seen.setdefault(norm, set()).add(current)

    for line in proc.stdout.splitlines():
        if line.startswith("+++ b/"):
            _flush(); para = []; current = line[6:]
        elif line.startswith("+") and not line.startswith("+++"):
            text = line[1:].strip()
            if text:
                para.append(text)
            else:
                _flush(); para = []
        elif line.startswith("@@"):
            _flush(); para = []
    _flush()
    for norm, files in sorted(seen.items()):
        if len(files) > max_docs:
            failures.append(
                "(o) doc-sync [duplicate-stamp]: identical added "
                f"paragraph in {len(files)} docs "
                f"({', '.join(sorted(files))}) exceeds "
                f"duplicateStamp.maxDocs={max_docs}; cross-cutting "
                "rule one home + pointers, presence is not "
                f"documentation: '{norm[:80]}...'"
            )
    return failures



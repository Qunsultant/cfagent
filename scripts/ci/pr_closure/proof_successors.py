"""Successor-set normalization for successor proof (#8843).

Extracted verbatim from proof.py for the config module-line-bound cap;
proof re-exports _successor_set, so existing imports keep working.
"""
from typing import Dict, List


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
                    # Declaration author data, when the bundle
                    # provides it (#8843 C1).
                    "author": str(
                        entry.get("author")
                        or (entry.get("user") or {}).get("login")
                        or ""
                    ) if not isinstance(entry.get("author"), dict) else str(
                        entry["author"].get("login") or ""
                    ),
                    "author_association": str(
                        entry.get("author_association") or ""
                    ),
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
                "author": str(bundle.get("successor_author") or ""),
                "author_association": str(
                    bundle.get("successor_author_association") or ""
                ),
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

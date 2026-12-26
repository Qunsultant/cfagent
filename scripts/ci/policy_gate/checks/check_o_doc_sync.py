"""Policy Gate check (o) — extracted verbatim from policy_gate.py (#8758 slice 3).
Behavior-identical: same verdicts and failure messages; see registry.py for order.
"""
import difflib
import json
import os
import posixpath
import re
import subprocess
from typing import Any, Dict, List, Optional, Set

from ..context import PolicyContext

def _doc_sync_failures(base: str, head: str, body: str, touched: List[str]) -> List[str]:
    """Check (m): mapped code requires a mapped owning doc in the diff."""
    raw = None
    for ref in (base, head):
        proc = subprocess.run(
            ["git", "show", f"{ref}:config/doc-sync-map.json"],
            capture_output=True, text=True, encoding="utf-8", errors="replace",
        )
        if proc.returncode == 0:
            raw = proc.stdout
            break
    if raw is None:
        return []
    try:
        registry = json.loads(raw)
    except Exception:
        return ["(o) doc-sync: config/doc-sync-map.json is not valid JSON"]
    exemption = (registry.get("exemption") or {}).get("bodyPattern", "")
    if exemption and re.search(exemption, body, re.IGNORECASE):
        return []
    touched_set = set(touched)
    failures: List[str] = []
    mapped_hits: List[str] = []

    def _pattern_regex(pattern: str) -> str:
        return (
            "^"
            + re.escape(pattern)
            .replace(r"\{cap\}", r"(?P<cap>[^/]+)")
            .replace(r"\*\*", r".*")
            .replace(r"\*", r"[^/]*")
            + "$"
        )

    for rule in registry.get("rules", []):
        # Group code hits by template capture (e.g. capability name).
        groups: Dict[str, List[str]] = {}
        for pattern in rule.get("code", []):
            regex = _pattern_regex(pattern)
            for path in touched:
                match = re.match(regex, path)
                if match:
                    key = match.groupdict().get("cap") or ""
                    groups.setdefault(key, []).append(path)
        for cap, hits in sorted(groups.items()):
            mapped_hits.extend(hits)
            docs_all = [d.replace("{cap}", cap) for d in rule.get("docsAll", [])]
            missing = [d for d in docs_all if d not in touched_set]
            if missing:
                failures.append(
                    f"(o) doc-sync [{rule.get('id')}]: code {hits[0]}"
                    + (f" (+{len(hits) - 1} more)" if len(hits) > 1 else "")
                    + f" missing required document(s) {', '.join(missing)} "
                    f"({rule.get('owner')}); update each in this PR, "
                    f"or declare 'Process documentation impact: none — <reason>'"
                )
            docs = [d.replace("{cap}", cap) for d in rule.get("docsAny", [])]
            if docs and not any(d in touched_set for d in docs):
                failures.append(
                    f"(o) doc-sync [{rule.get('id')}]: code {hits[0]}"
                    + (f" (+{len(hits) - 1} more)" if len(hits) > 1 else "")
                    + f" touches mapped code without its owning doc in the diff; "
                    f"update one of {', '.join(docs)} ({rule.get('owner')}) in this PR, "
                    f"or declare 'Process documentation impact: none — <reason>'"
                )
            # docsGroups: each named group (e.g. the plan in the
            # minimum four, #8685) requires at least one touched path
            # matching one of its patterns, {cap} substituted.
            for group in rule.get("docsGroups", []):
                patterns = [
                    p.replace("{cap}", cap) for p in group.get("any", [])
                ]
                if patterns and not any(
                    re.match(_pattern_regex(p), path)
                    for p in patterns
                    for path in touched
                ):
                    failures.append(
                        f"(o) doc-sync [{rule.get('id')}]: code {hits[0]}"
                        + (f" (+{len(hits) - 1} more)" if len(hits) > 1 else "")
                        + f" missing required {group.get('id')} document; "
                        f"update one of {', '.join(patterns)} "
                        f"({rule.get('owner')}) in this PR, or declare "
                        f"'Process documentation impact: none — <reason>'"
                    )
    # Relevant documents beyond the minimum/mapped set (#8685): the
    # minimum is never a cap. Mapped code requires the PR body line
    # identifying every other relevant document; each named document
    # must be in this diff, or the line declares none beyond minimum
    # with a reason. Identification + same-diff proof only.
    if mapped_hits:
        rel = re.search(
            r"(?im)^[^\S\n]*(?:[-*]\s*)?(?:\[[ x]\]\s*)?"
            r"relevant documents\s*:\s*(.+)$",
            body,
        )
        if not rel:
            failures.append(
                "(o) doc-sync [relevant-documents]: mapped code "
                f"{mapped_hits[0]} has no 'Relevant documents:' line; "
                "name every relevant document beyond the minimum "
                "updated in this PR, or 'none beyond minimum — "
                "<reason>' (documentation-promotion §6, #8685)"
            )
        else:
            value = rel.group(1).strip().strip("`")
            if re.match(r"(?i)none\b", value):
                if not re.match(
                    r"(?i)none\s+beyond\s+minimum\s*[—–-]\s*\S.{9,}", value
                ):
                    failures.append(
                        "(o) doc-sync [relevant-documents]: 'none' must "
                        "read 'none beyond minimum — <reason>'; the "
                        "minimum four are never a cap "
                        "(documentation-promotion §6, #8685)"
                    )
            else:
                named = re.findall(r"(docs/[\w./-]+\.md|AGENTS\.md)", value)
                if not named:
                    failures.append(
                        "(o) doc-sync [relevant-documents]: line names "
                        "no document path (docs/…md or AGENTS.md) and "
                        "is not 'none beyond minimum — <reason>' "
                        "(documentation-promotion §6, #8685)"
                    )
                else:
                    absent = [p for p in named if p not in touched_set]
                    if absent:
                        failures.append(
                            "(o) doc-sync [relevant-documents]: named "
                            f"document(s) {', '.join(absent)} not in "
                            "this PR's diff; update each in this PR "
                            "(documentation-promotion §6, #8685)"
                        )
    return failures


_TEST_FILE_RE = re.compile(r"\.(test|spec)\.(ts|tsx|js|jsx|mts|mjs)$")




def check(ctx: PolicyContext) -> List[str]:
    base, head, title, body, labels = ctx.base, ctx.head, ctx.title, ctx.body, ctx.labels
    text = full_body = body
    touched_files, is_pure_docs, merge_base = ctx.touched_files, ctx.is_pure_docs, ctx.merge_base
    diff_only, skip_stale_base = ctx.diff_only, ctx.skip_stale_base
    failures: List[str] = []
    failures.extend(_doc_sync_failures(base, head, body, touched_files))
    return failures

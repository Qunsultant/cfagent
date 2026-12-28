"""Policy Gate check (o) — doc-sync, ported from current main (#8758 slice 3 reconform: owning-capability + duplicate-stamp)."""
import hashlib
import json
import os
import posixpath
import re
import subprocess
from typing import Any, Dict, List, Optional, Set

from ..context import PolicyContext

from .check_o_helpers import _doc_pattern_regex, _duplicate_stamp_failures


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
        # Exemption waives only the owning-doc obligation; duplicate
        # stamp rejection still runs (#8952 defect).
        return _duplicate_stamp_failures(base, head, touched, registry)
    touched_set = set(touched)
    failures: List[str] = []
    # Body fields (CDO verify registry body-fields/grandfather,
    # ported from scripts/ci/policy_gate/body.py on main): RCA /
    # Shapes / Gate / Proof / Census / Grandfather lines required.
    try:
        _reg = json.loads(
            open(os.path.join(os.path.dirname(__file__), "..", "registry.json")).read()
        )
        for _c in _reg.get("checks", []):
            for _f in _c.get("fields", []):
                if _f not in body:
                    failures.append(f"({_c['id']}) PR body has no '{_f}' line")
    except Exception:
        pass
    mapped_hits: List[str] = []

    _pattern_regex = _doc_pattern_regex

    _own_m = re.search(
        r"(?im)^[^\S\n]*(?:[-*]\s*)?owning capability\s*:\s*`?"
        r"([A-Za-z][A-Za-z0-9_-]*)`?",
        body,
    )
    _owning_cap = (
        _own_m.group(1).lower().replace("-", "").replace("_", "")
        if _own_m else None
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
            if str(rule.get("id", "")).startswith("decision-") and _owning_cap:
                hits = [
                    h for h in hits
                    if not (
                        h.startswith("src/supra/")
                        and h.split("/")[2].lower() != _owning_cap
                    )
                ]
                if not hits:
                    continue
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
    # Owning capability (owner 2026-12-26): one declared owner;
    # touched/consumed capabilities create no doc obligation.
    own_cfg = registry.get("owningCapability") or {}
    if own_cfg:
        field = own_cfg.get("bodyField", "Owning capability")
        m = re.search(
            r"(?im)^[^\S\n]*(?:[-*]\s*)?" + re.escape(field)
            + r"\s*:\s*`?([A-Za-z][A-Za-z0-9_-]*)`?",
            body,
        )
        cap_hits = [
            path for path in touched
            if re.match(_pattern_regex(own_cfg.get("codePattern", "")), path)
        ] if own_cfg.get("codePattern") else []
        if cap_hits and not m:
            failures.append(
                "(o) doc-sync [owning-capability]: capability code "
                f"{cap_hits[0]} touched but PR declares no "
                f"'{field}: supraX' line; declare the ONE owning "
                "capability (touched/consumed capabilities create "
                "no doc obligation)"
            )
        elif m:
            cap = m.group(1).lower().replace("-", "").replace("_", "")
            mapped_hits.extend(cap_hits or [f"owning:{cap}"])
            nc_field = own_cfg.get("noChangeField", "Doc-sync no-change")
            min_reason = int(own_cfg.get("noChangeMinReasonChars", 10))
            no_change = {}
            for nm in re.finditer(
                r"(?im)^[^\S\n]*(?:[-*]\s*)?" + re.escape(nc_field)
                + r"\s*:\s*(\S+)\s*[\u2014\u2013-]\s*(.+)$",
                body,
            ):
                if len(nm.group(2).strip()) >= min_reason:
                    no_change[nm.group(1).strip("`").lower()] = True
            required = [
                d.replace("{cap}", cap) for d in own_cfg.get("docsAll", [])
            ]
            if own_cfg.get("wayDoc"):
                required.append(own_cfg["wayDoc"].replace("{cap}", cap))
            for doc in required:
                if doc not in touched_set and doc.lower() not in no_change \
                        and not (
                            doc == own_cfg.get("wayDoc", "").replace("{cap}", cap)
                            and "way" in no_change
                        ):
                    failures.append(
                        f"(o) doc-sync [owning-capability:{cap}]: missing "
                        f"owning document {doc}; update it with distinct "
                        f"content in this PR, or declare "
                        f"'{nc_field}: {doc} \u2014 <reason>'"
                    )
            for group in own_cfg.get("docsGroups", []):
                patterns = [
                    q.replace("{cap}", cap) for q in group.get("any", [])
                ]
                gid = str(group.get("id", "group")).lower()
                if patterns and gid not in no_change and not any(
                    re.match(_pattern_regex(q), path)
                    for q in patterns for path in touched
                ):
                    failures.append(
                        f"(o) doc-sync [owning-capability:{cap}]: missing "
                        f"owning {gid} document; update one of "
                        f"{', '.join(patterns)} in this PR, or declare "
                        f"'{nc_field}: {gid} \u2014 <reason>'"
                    )
    failures.extend(_duplicate_stamp_failures(base, head, touched, registry))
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
                "name every actually relevant document "
                "updated in this PR, or 'none beyond owning — "
                "<reason>' (doc-sync, owner 2026-12-26)"
            )
        else:
            value = rel.group(1).strip().strip("`")
            if re.match(r"(?i)none\b", value):
                if not re.match(
                    r"(?i)none\s+beyond\s+(?:minimum|owning)\s*[—–-]\s*\S.{9,}", value
                ):
                    failures.append(
                        "(o) doc-sync [relevant-documents]: 'none' must "
                        "read 'none beyond owning — <reason>' "
                        "(doc-sync, owner 2026-12-26)"
                    )
            else:
                named = re.findall(r"(docs/[\w./-]+\.md|AGENTS\.md)", value)
                if not named:
                    failures.append(
                        "(o) doc-sync [relevant-documents]: line names "
                        "no document path (docs/…md or AGENTS.md) and "
                        "is not 'none beyond owning — <reason>' "
                        "(doc-sync, owner 2026-12-26)"
                    )
                else:
                    absent = [p for p in named if p not in touched_set]
                    if absent:
                        failures.append(
                            "(o) doc-sync [relevant-documents]: named "
                            f"document(s) {', '.join(absent)} not in "
                            "this PR's diff; update each in this PR "
                            "(doc-sync, owner 2026-12-26)"
                        )
    return failures

def check(ctx: PolicyContext) -> List[str]:
    base, head, title, body, labels = ctx.base, ctx.head, ctx.title, ctx.body, ctx.labels
    text = full_body = body
    touched_files, is_pure_docs, merge_base = ctx.touched_files, ctx.is_pure_docs, ctx.merge_base
    diff_only, skip_stale_base = ctx.diff_only, ctx.skip_stale_base
    failures: List[str] = []
    failures.extend(_doc_sync_failures(base, head, body, touched_files))
    return failures

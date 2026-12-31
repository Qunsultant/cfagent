"""Policy Gate check (u) — extracted verbatim from policy_gate.py (#8758 slice 3).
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
from .check_u_helpers import (
    _contents_at,
    _strip_comments_and_strings,
    _define_call_problems,
    _has_conforming_define,
    _DEFINITION_HOME_FILES,
    _HAND_OPERATIONS_RE,
    _FAKE_GENERATED_DEFINITIONS_RE,
    _FAKE_PROJECTION_RE,
    _PUSH_EXPANSION_RE,
    _RETIRED_ENTRY_RE,
    _HANDLER_FIELD_RE,
    _SCOPE_MCP_ENTRY_RE,
    _OPERATION_ENTRY_FIELD_RE,
    _GENERATED_HEADER_RE,
    _DEFINITION_MARKERS,
    _DEFINE_OPERATION_RE,
    _MANUAL_SURFACE_DIRS,
    _MANUAL_SURFACE_NAME,
)

def _is_manual_surface_path(path: str) -> bool:
    seg = path.split("/")
    return bool(
        _MANUAL_SURFACE_DIRS.intersection(seg[:-1])
        or _MANUAL_SURFACE_NAME.search(seg[-1].lower())
    )


def _is_generated_claim(path: str) -> bool:
    seg = path.split("/")
    return ".generated." in seg[-1].lower() or "generated" in seg[:-1]


def _has_generated_header(content: str) -> bool:
    return bool(_GENERATED_HEADER_RE.search("\n".join(content.splitlines()[:40])))


def _definition_claim(path: str) -> bool:
    seg = path.split("/")
    stem = seg[-1].lower().split(".")[0]
    return stem in ("definition", "definitions") or bool(
        {"definition", "definitions"}.intersection(seg[:-1])
    )


def _definition_exact_name(path: str) -> bool:
    return path.split("/")[-1].lower().split(".")[0] in ("definition", "definitions")


def _missing_definition_markers(content: str) -> List[str]:
    code = _strip_comments_and_strings(content)
    return [
        name for name, pattern in _DEFINITION_MARKERS.items()
        if not pattern.search(code)
    ]


def _manual_surface_exempt(path: str, content: str) -> bool:
    """Proven exemption only (#8743): no name-only bypasses."""
    if ".deprecated." in path:
        return True
    if path in _DEFINITION_HOME_FILES:
        return True
    if _has_conforming_define(content):
        return True
    if _is_generated_claim(path) and _has_generated_header(content):
        return True
    if _definition_claim(path) and not _missing_definition_markers(content):
        return True
    return False


def _manual_surface_failures(merge_base: str, head: str) -> List[str]:
    """Check (u): no new/expanded manual catalogue/registry/gateway (#8695/#8743)."""
    failures: List[str] = []
    status_text = subprocess.run(
        ["git", "diff", "--name-status", "-M", f"{merge_base}...{head}"],
        capture_output=True, text=True, encoding="utf-8", errors="replace",
    ).stdout
    added: List[str] = []
    modified: List[str] = []
    renamed: List[tuple] = []
    for line in status_text.splitlines():
        parts = line.split("\t")
        if len(parts) < 2:
            continue
        code = parts[0]
        if code.startswith("R") and len(parts) >= 3:
            renamed.append((parts[1], parts[2]))
        elif code.startswith(("A", "C")):
            added.append(parts[-1])
        elif code.startswith("M"):
            modified.append(parts[-1])

    def _src_code(path: str) -> bool:
        return (
            path.startswith("src/")
            and ".test." not in path
            and ".spec." not in path
            and not path.endswith(".md")
        )

    introduced = [p for p in added if _src_code(p)] + [
        new for _old, new in renamed if _src_code(new)
    ]
    touched = introduced + [p for p in modified if _src_code(p)]
    contents = _contents_at(head, sorted(set(touched)))

    # (1) Filename/dir gate with proven exemptions (#8743 tightened):
    # a generated/definition name alone no longer exempts anything.
    for path in introduced:
        content = contents.get(path, "")
        if _manual_surface_exempt(path, content):
            continue
        if _is_manual_surface_path(path):
            failures.append(
                f"(u) capability definition: new manual surface {path} — "
                "author it once in the capability definition and generate "
                "catalogue/API/MCP/UI/tests via the one CTO pipeline "
                "(#8116/#8695/#8743, suprahub-solution.md capability definition); "
                "hand-maintained catalogue/registry/gateway files are rejected. "
                "Exemption is proven only: @generated/DO NOT EDIT header, "
                "exact definition name/dir declaring "
                "identity/operations/data/ui/test markers, or "
                "defineOperation in the same file"
            )
        elif _definition_exact_name(path) and _missing_definition_markers(content):
            failures.append(
                f"(u) capability definition: incomplete definition {path} "
                "missing marker(s) "
                f"{', '.join(_missing_definition_markers(content))} — a "
                "capability definition declares identity/operations/data/"
                "ui/test invariants in the one definition (#8695/#8743); "
                "a definition filename alone is not an exemption"
            )
        elif _is_generated_claim(path) and not _has_generated_header(content):
            failures.append(
                f"(u) capability definition: fake generated surface {path} "
                "has no @generated/DO NOT EDIT header — generated output "
                "carries the header and regenerates from the one "
                "definition; hand files may not claim generated "
                "(#8695/#8743)"
            )

    # (2) Content scan (#8743): added lines in src/** at any path.
    # Net-new per file: expanding an existing manual registry fails,
    # removing entries (conformance migration) passes. Introduced
    # files (added/renamed/copied) scan whole, so a rename of a hand
    # registry to operations.ts outside gateway/ still fails.
    diff_text = subprocess.run(
        ["git", "diff", "--unified=0", "-M", f"{merge_base}...{head}", "--", "src"],
        capture_output=True, text=True, encoding="utf-8", errors="replace",
    ).stdout
    added_lines: Dict[str, List[str]] = {}
    removed_lines: Dict[str, List[str]] = {}
    current: Optional[str] = None
    for line in diff_text.splitlines():
        if line.startswith("+++ "):
            target = line[4:].strip()
            current = target[2:] if target.startswith("b/") else None
            continue
        if current is None:
            continue
        if line.startswith("+") and not line.startswith("+++"):
            added_lines.setdefault(current, []).append(line[1:])
        elif line.startswith("-") and not line.startswith("---"):
            removed_lines.setdefault(current, []).append(line[1:])

    introduced_set = set(introduced)
    for path in sorted(set(touched)):
        content = contents.get(path, "")
        if ".deprecated." in path or path in _DEFINITION_HOME_FILES:
            continue
        # Definition conformance (#8716): every defineGateway/
        # defineOperation declaration in a touched file is complete
        # with no retired spelling — one conforming call beside an
        # incomplete one, or a comment naming defineGateway, passes
        # nothing.
        for problem in _define_call_problems(content):
            failures.append(
                f"(u) capability definition: {problem} in {path} — "
                "declare schema/permission/service (defineGateway) or "
                "identity/method/path/description/source "
                "(defineOperation) once in the one definition "
                "(#8578/#8695/#8716); incomplete definitions and "
                "retired scope/inputSchema/outputSchema/handler "
                "spellings are rejected"
            )
        proven_generated = (
            _is_generated_claim(path) and _has_generated_header(content)
        )
        if proven_generated:
            continue
        if path in introduced_set:
            scan_added = content.splitlines()
            scan_removed: List[str] = []
        else:
            scan_added = added_lines.get(path, [])
            scan_removed = removed_lines.get(path, [])
        added_text = _strip_comments_and_strings("\n".join(scan_added))
        removed_text = _strip_comments_and_strings("\n".join(scan_removed))

        def _net(pattern: "re.Pattern[str]") -> int:
            return len(pattern.findall(added_text)) - len(
                pattern.findall(removed_text)
            )

        patterns = []
        conforming = _has_conforming_define(content)
        if _net(_HAND_OPERATIONS_RE) > 0 and not conforming:
            patterns.append("*_GATEWAY_OPERATIONS/*_OPERATIONS hand array")
        if _net(_PUSH_EXPANSION_RE) > 0:
            patterns.append("*_OPERATIONS.push hand-registry expansion")
        if _net(_FAKE_PROJECTION_RE) > 0:
            patterns.append("fake *_GENERATED_DEFINITIONS .map projection")
        elif _net(_FAKE_GENERATED_DEFINITIONS_RE) > 0 and not conforming:
            patterns.append("fake *_GENERATED_DEFINITIONS projection")
        # Retired entry shape fails even beside a conforming
        # declaration (#8716): net-new scope/inputSchema/
        # outputSchema entries carrying a handler.
        retired_net = _net(_RETIRED_ENTRY_RE)
        handler_net = _net(_HANDLER_FIELD_RE)
        if retired_net > 0 and handler_net > 0:
            patterns.append(
                "retired scope/inputSchema/outputSchema/handler "
                "operation entry"
            )
        elif (
            _net(_SCOPE_MCP_ENTRY_RE) > 0
            and _OPERATION_ENTRY_FIELD_RE.search(added_text)
        ):
            patterns.append("scope: 'mcp:' operation entry with inputSchema/handler")
        for pattern in patterns:
            failures.append(
                f"(u) capability definition: hand operation registry in "
                f"{path} ({pattern}) — declare operations once via "
                "defineOperation in the capability definition "
                "and generate API/MCP/catalogue/tests via the one CTO "
                "pipeline (#8116/#8695/#8743); expanding or renaming a "
                "manual registry is not a bypass, removing it passes. "
                "registerTool registrar gating is check (v) #8333"
            )

    # (3) Derived census, never up. Same proven-exemption rules at
    # base and head, no stored baseline/pin; no second hand-gateway
    # count (non-duplicative with the content scan above).
    def _census(ref: str) -> int:
        listing = subprocess.run(
            ["git", "ls-tree", "-r", "--name-only", ref],
            capture_output=True, text=True, encoding="utf-8", errors="replace",
        ).stdout
        candidates = [
            path for path in listing.splitlines()
            if _src_code(path) and _is_manual_surface_path(path)
        ]
        candidate_contents = _contents_at(ref, candidates)
        return sum(
            1 for path in candidates
            if not _manual_surface_exempt(path, candidate_contents.get(path, ""))
        )

    base_count, head_count = _census(merge_base), _census(head)
    if head_count > base_count:
        failures.append(
            "(u) capability definition: manual-surface census increased "
            f"{base_count}->{head_count} — existing manual surfaces only "
            "shrink by deprecation proof (#8695/#8743)"
        )
    return failures


def check(ctx: PolicyContext) -> List[str]:
    base, head, title, body, labels = ctx.base, ctx.head, ctx.title, ctx.body, ctx.labels
    text = full_body = body
    touched_files, is_pure_docs, merge_base = ctx.touched_files, ctx.is_pure_docs, ctx.merge_base
    diff_only, skip_stale_base = ctx.diff_only, ctx.skip_stale_base
    failures: List[str] = []
    if not is_pure_docs:
        try:
            failures.extend(_manual_surface_failures(merge_base, head))
        except Exception as e:
            failures.append(f"(u) capability definition verification error: {e}")
    return failures

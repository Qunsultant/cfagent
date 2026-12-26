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

_MANUAL_SURFACE_DIRS = {"catalogue", "catalog", "registry", "doors"}
_MANUAL_SURFACE_NAME = re.compile(
    r"(catalogue|catalog|registry|doors?)(\.[a-z]+)?\.(ts|tsx|js|mjs|json)$",
    re.IGNORECASE,
)
# Check (u) content patterns (#8743): hand operation registries at any
# src/** path, however the file is named or wherever it is moved.
_HAND_OPERATIONS_RE = re.compile(
    r"\b[A-Z][A-Z0-9_]*_(?:DOOR_OPERATIONS|OPERATIONS)\b\s*(?::[^=\n]*)?=\s*[\[{]"
)
_FAKE_GENERATED_DEFINITIONS_RE = re.compile(
    r"\b[A-Z][A-Z0-9_]*_GENERATED_DEFINITIONS\b"
)
_SCOPE_MCP_ENTRY_RE = re.compile(r"""\bscope\s*:\s*["']mcp:[^"']*["']\s*[,}]""")
_OPERATION_ENTRY_FIELD_RE = re.compile(r"\b(?:inputSchema|handler)\s*:")
_DEFINE_OPERATION_RE = re.compile(r"\bdefine(?:Door|Operation)\s*\(")
_GENERATED_HEADER_RE = re.compile(r"@generated\b|DO NOT EDIT", re.IGNORECASE)
_DEFINITION_MARKERS = {
    "identity": re.compile(r"\bidentity\b", re.IGNORECASE),
    "operations": re.compile(r"\boperations\b", re.IGNORECASE),
    "data": re.compile(r"\bdata\b", re.IGNORECASE),
    "ui": re.compile(r"\bui\b", re.IGNORECASE),
    "test": re.compile(r"\btest(?:s|Invariants)?\b|\btest[- ]invariants\b", re.IGNORECASE),
}


def _contents_at(ref: str, paths: List[str]) -> Dict[str, str]:
    """Batch-read file contents at a ref (missing paths map to '')."""
    contents: Dict[str, str] = {path: "" for path in paths}
    if not paths:
        return contents
    proc = subprocess.run(
        ["git", "cat-file", "--batch"],
        input="".join(f"{ref}:{path}\n" for path in paths).encode(),
        capture_output=True,
    )
    out = proc.stdout
    pos = 0
    for path in paths:
        newline = out.find(b"\n", pos)
        if newline < 0:
            break
        header = out[pos:newline].decode("utf-8", "replace")
        pos = newline + 1
        parts = header.split(" ")
        if len(parts) < 3 or parts[1] == "missing":
            continue
        try:
            size = int(parts[2])
        except ValueError:
            continue
        contents[path] = out[pos:pos + size].decode("utf-8", "replace")
        pos += size + 1  # blob plus the batch trailing newline
    return contents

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
    return [
        name for name, pattern in _DEFINITION_MARKERS.items()
        if not pattern.search(content)
    ]


def _manual_surface_exempt(path: str, content: str) -> bool:
    """Proven exemption only (#8743): no name-only bypasses."""
    if ".deprecated." in path:
        return True
    if _DEFINE_OPERATION_RE.search(content):
        return True
    if _is_generated_claim(path) and _has_generated_header(content):
        return True
    if _definition_claim(path) and not _missing_definition_markers(content):
        return True
    return False


def _manual_surface_failures(merge_base: str, head: str) -> List[str]:
    """Check (u): no new/expanded manual catalogue/registry/door (#8695/#8743)."""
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
                "(#8116/#8695/#8743, application-integration-standard.md); "
                "hand-maintained catalogue/registry/door files are rejected. "
                "Exemption is proven only: @generated/DO NOT EDIT header, "
                "exact definition name/dir declaring "
                "identity/operations/data/ui/test markers, or "
                "defineDoor/defineOperation in the same file"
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
    # registry to operations.ts outside doors/ still fails.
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
        if _manual_surface_exempt(path, content) or _has_generated_header(content):
            continue
        if path in introduced_set:
            scan_added = content.splitlines()
            scan_removed: List[str] = []
        else:
            scan_added = added_lines.get(path, [])
            scan_removed = removed_lines.get(path, [])
        added_text = "\n".join(scan_added)
        removed_text = "\n".join(scan_removed)

        def _net(pattern: "re.Pattern[str]") -> int:
            return len(pattern.findall(added_text)) - len(
                pattern.findall(removed_text)
            )

        patterns = []
        if _net(_HAND_OPERATIONS_RE) > 0:
            patterns.append("*_DOOR_OPERATIONS/*_OPERATIONS hand array")
        if _net(_FAKE_GENERATED_DEFINITIONS_RE) > 0:
            patterns.append("fake *_GENERATED_DEFINITIONS projection")
        if (
            _net(_SCOPE_MCP_ENTRY_RE) > 0
            and _OPERATION_ENTRY_FIELD_RE.search(added_text)
        ):
            patterns.append("scope: 'mcp:' operation entry with inputSchema/handler")
        for pattern in patterns:
            failures.append(
                f"(u) capability definition: hand operation registry in "
                f"{path} ({pattern}) — declare operations once via "
                "defineDoor/defineOperation in the capability definition "
                "and generate API/MCP/catalogue/tests via the one CTO "
                "pipeline (#8116/#8695/#8743); expanding or renaming a "
                "manual registry is not a bypass, removing it passes. "
                "registerTool registrar gating is check (v) #8333"
            )

    # (3) Derived census, never up. Same proven-exemption rules at
    # base and head, no stored baseline/pin; no second hand-door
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

_REGISTER_TOOL_RE = re.compile(r"\.registerTool\s*\(")
_APPROVED_REGISTRAR = "src/supra/supravia/doors/registerDoors.ts"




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

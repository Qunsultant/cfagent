#!/usr/bin/env python3
"""Classify old-delta absorption clauses 2-5 (#8112, CAIO mapping).

Pure function over (patch, merge-tree texts, old-base text): no I/O in
classify_delta, so fixtures prove PASS absorbed / FAIL unabsorbed.
CLI (python3 -m pr_closure classify): JSON stdin {path,patch,merge_texts,base_text} -> JSON stdout
{kind,evidence,hunks_total,hunks_covered,delta_lines_total,
delta_lines_covered} or {} when no clause covers every hunk (fail closed).

Clauses:
 2 import-only delta: added-import symbols absent from merge file
   (obsolete-import) or imported there from any specifier
   (import-rewire); used-but-not-imported FAILS.
 3 evolved v2: comment-only stripped, removed lines multiplicity-aware
   vs old base, import hunks judged by symbol.
 4 census: same key in merge tree, value may differ; key absent FAILS.
 5 same-site: unique context anchor in merge tree + removed absent +
   added shares an identifier with removed/context; no anchor FAILS.
"""
import json
import re
import sys
from collections import Counter

IMPORT_RE = re.compile(
    r"^\s*(?:import\s+(?:type\s+)?(?:[^'\"]+?\s+from\s+)?['\"][^'\"]+['\"]"
    r"|export\s+(?:type\s+)?(?:\*|\{[^}]*\})\s+from\s+['\"][^'\"]+['\"]"
    r"|(?:const|let|var)\s+[^=]+=\s*require\(['\"][^'\"]+['\"]\))\s*;?\s*$"
)
COMMENT_RE = re.compile(r"^\s*(?://|/\*|\*|#|<!--|--\s)")
CENSUS_RE = re.compile(
    r"^\s*['\"]?([A-Za-z_$@][\w$@/.-]*)['\"]?\s*[:=]\s*(?:\d[\d_]*|['\"][^'\"]*['\"]|true|false|null|\[[^\]]*\])\s*,?\s*$"
)
CENSUS_TUPLE_RE = re.compile(
    r"^\s*\[\s*['\"]([^'\"]+)['\"]\s*,\s*['\"]([^'\"]+)['\"]\s*,\s*\d+\s*\]\s*,?\s*$"
)
SPECIFIER_RE = re.compile(r"^\s*(?:\}\s*)?from\s+['\"][^'\"]+['\"]\s*;?\s*$")


CENSUS_COUNT_RE = re.compile(
    r"^(.+?)\.(toBe|toEqual|toHaveLength|toBeGreaterThan|toBeLessThan)"
    r"\(\s*\d[\d_]*\s*\)\s*;?\s*$"
)


def census_key(line):
    """Full census key: tuple keys keep BOTH elements; count assertions
    key on the asserted site+matcher (value may evolve)."""
    tuple_match = CENSUS_TUPLE_RE.match(line)
    if tuple_match:
        return (tuple_match.group(1), tuple_match.group(2))
    count_match = CENSUS_COUNT_RE.match(line.strip())
    if count_match:
        site = re.sub(r"\s+", "", count_match.group(1))
        # Bare multiline closing (").toBe(2);") has no site identity:
        # any merge toBe would satisfy a different assertion. Reject;
        # only a named site (expect(x)/countAll(...)/ident) keys.
        if not re.search(r"[A-Za-z_$]", site):
            return None
        return (site, count_match.group(2))
    match = CENSUS_RE.match(line)
    return match.group(1) if match else None

IDENT_RE = re.compile(r"[A-Za-z_$][\w$]*")
KEYWORDS = {
    "import", "from", "export", "type", "as", "const", "let", "var",
    "return", "function", "if", "else", "new", "await", "async",
}


def substantive(line):
    text = line.strip()
    return bool(text) and text.strip("{}()[];,") != ""


def is_comment(line):
    return bool(COMMENT_RE.match(line)) or line.strip() in ("*/", "-->")


def parse_hunks(patch):
    hunks, current = [], None
    for raw in (patch or "").splitlines():
        if raw.startswith("@@"):
            if current and (current["added"] or current["removed"]):
                hunks.append(current)
            current = {"added": [], "removed": [], "context": [], "items": []}
        elif current is None or raw.startswith(("+++", "---")):
            continue
        elif raw.startswith("+"):
            if substantive(raw[1:]) and not is_comment(raw[1:]):
                current["added"].append(raw[1:].strip())
                current["items"].append(("added", raw[1:].strip()))
        elif raw.startswith("-"):
            if substantive(raw[1:]) and not is_comment(raw[1:]):
                current["removed"].append(raw[1:].strip())
                current["items"].append(("removed", raw[1:].strip()))
        elif raw.startswith(" "):
            if substantive(raw[1:]):
                current["context"].append(raw[1:].strip())
                current["items"].append(("context", raw[1:].strip()))
    if current and (current["added"] or current["removed"]):
        hunks.append(current)
    return hunks


def import_symbols(line):
    """Symbols an import/export-from line binds or re-exports."""
    symbols = []
    brace = re.search(r"\{([^}]*)\}", line)
    if brace:
        for part in brace.group(1).split(","):
            part = re.sub(r"^\s*type\s+", "", part.strip())
            if not part:
                continue
            alias = re.split(r"\s+as\s+", part)
            symbols.append(alias[-1].strip())
    head = re.match(
        r"^\s*import\s+(?:type\s+)?([A-Za-z_$][\w$]*)\s*(?:,|from\b)", line
    )
    if head:
        symbols.append(head.group(1))
    ns = re.search(r"\*\s+as\s+([A-Za-z_$][\w$]*)", line)
    if ns:
        symbols.append(ns.group(1))
    req = re.match(r"^\s*(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=", line)
    if req:
        symbols.append(req.group(1))
    return [s for s in symbols if s and s not in KEYWORDS]


def imported_symbols(text):
    symbols = set()
    for match in re.finditer(
        r"(?ms)^\s*(?:import|export)\s+(?:type\s+)?(\{[^}]*\}|\*\s+as\s+\w+|[A-Za-z_$][\w$]*)"
        r"(?:\s*,\s*\{[^}]*\})?\s+from\s+['\"][^'\"]+['\"]",
        text,
    ):
        symbols.update(import_symbols(match.group(0).replace("\n", " ")))
    for line in text.splitlines():
        if IMPORT_RE.match(line.strip()):
            symbols.update(import_symbols(line.strip()))
    return symbols


def target_of(line):
    """Same-site target: assignment/property LHS or callee name."""
    text = line.strip()
    match = re.match(
        r"^(?:(?:const|let|var)\s+)?([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*)"
        r"\s*(?::[^=]+)?=(?!=)",
        text,
    )
    if match:
        return match.group(1)
    match = re.match(r"^([A-Za-z_$][\w$]*)\s*:", text)
    if match:
        return match.group(1)
    match = re.match(
        r"^(?:return\s+|await\s+|yield\s+)?"
        r"([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*)\s*\(",
        text,
    )
    if match:
        return match.group(1)
    return None




def archive_candidates(path):
    """Path-mirrored archive locations for a retired file (#8478):
    archive/<path> and archive/<dir>/<name>.deprecated.<ext> (the
    deprecation-process form), plus archive/<path>.deprecated."""
    candidates = [f"archive/{path}"]
    directory, _, name = path.rpartition("/")
    stem, dot, ext = name.rpartition(".")
    if dot and stem:
        deprecated = f"{stem}.deprecated.{ext}"
        candidates.append(
            f"archive/{directory}/{deprecated}" if directory
            else f"archive/{deprecated}"
        )
    candidates.append(f"archive/{path}.deprecated")
    return candidates


def generated_obsolete_record(old_pr, path, facts):
    """Deterministic generated evidence record for an unabsorbed file
    (#8478): mechanical facts only, no hand claim. The record id binds
    old PR + path + facts, so an Obsolete-Approval line approves exactly
    this record; changed facts produce a different id and need a fresh
    approval. Approval is the verifier's gate, never this record alone.
    """
    import hashlib

    canonical = json.dumps(
        {"old_pr": int(old_pr), "path": path, "facts": facts},
        sort_keys=True,
    )
    record_id = hashlib.sha256(canonical.encode("utf-8")).hexdigest()[:16]
    return {
        "record_id": record_id,
        "old_pr": int(old_pr),
        "path": path,
        "facts": facts,
        "sensitive": bool(facts.get("sensitive")),
    }

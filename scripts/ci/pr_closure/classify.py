#!/usr/bin/env python3
"""Classify old-delta absorption clauses 2-5 (#8112, CAIO mapping).

Pure function over (patch, merge-tree texts, old-base text): no I/O in
classify_delta, so fixtures prove PASS absorbed / FAIL unabsorbed.
CLI (python3 -m pr_closure classify): JSON stdin {path,patch,merge_texts,base_text} -> JSON stdout
{kind,evidence,hunks_total,hunks_covered,delta_lines_total,
delta_lines_covered} or {} when no clause covers every hunk (fail closed).

Clauses:
 2 import-only delta: added-import exported names absent from merge
   file (obsolete-import) or imported there under any local alias
   from any specifier (import-rewire), old local usage absent or
   renamed; used-but-not-imported FAILS. Multiline blocks are one
   statement; side-effect/export-star specifiers are judged too.
   A surviving relative specifier must resolve in the successor
   tree path set when one is supplied (tree_paths); bare external
   specifiers are allowed config-free.
 3 evolved v2: comment-only stripped, removed lines multiplicity-aware
   vs old base, import hunks judged by exported identity, long
   lines covered by normalized token containment (rewrap/superset,
   changed token FAILS).
 4 census: same key in merge tree, value may differ; key absent FAILS.
 5 same-site: unique context anchor and evolved site in ONE merge
   text + removed absent + added shares an identifier with
   removed/context; no anchor/site in one text FAILS.
"""
import posixpath
import re

from pr_closure.classify_statement import (
    IDENT_RE, KEYWORDS, _BINDING_SPEC_RE, _IDENT, _STATEMENT_RE,
    _brace_bindings, _clause_bindings, _statement_from_match,
    blank_comments, module_statements, parse_binding_spec,
    parse_module_statement, render_statement,
)
from pr_closure.classify_tokens import (
    _TOKEN_RE, _extra_run_allowed, _normalized_tokens,
    code_tokens, is_long_json_entry, json_entry_superset_count,
    target_of, token_containment_count,
)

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


def substantive(line):
    text = line.strip()
    return bool(text) and text.strip("{}()[];,") != ""


def is_comment(line):
    return bool(COMMENT_RE.match(line)) or line.strip() in ("*/", "-->")


def parse_hunks(patch):
    hunks, current = [], None
    if patch is not None and not isinstance(patch, str):
        raise TypeError(f"patch must be str, got {type(patch).__name__}")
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
    """Local symbols an import/export-from line binds or re-exports.

    Backward-compatible local-name view; identity judging uses
    module_statements bindings (exported name) instead (#8843 E1)."""
    statement = parse_module_statement(line)
    if statement is None:
        # Fragment lines (multiline block pieces) keep the old
        # brace scan so callers never lose a symbol.
        symbols = []
        brace = re.search(r"\{([^}]*)\}", line)
        if brace:
            for part in brace.group(1).split(","):
                binding = parse_binding_spec(part)
                if binding:
                    symbols.append(binding["local"])
        return [s for s in symbols if s not in KEYWORDS]
    if statement["kind"] == "export-list":
        return [b["exported"] for b in statement["bindings"]]
    return [
        b["local"] for b in statement["bindings"]
        if b["local"] not in KEYWORDS
    ]


def imported_symbols(text):
    """Local names bound by import/require/export-from statements."""
    symbols = set()
    for statement in module_statements(text):
        if statement["kind"] == "export-list":
            continue
        symbols.update(b["local"] for b in statement["bindings"])
    return symbols


_SPECIFIER_EXTENSIONS = (
    ".ts", ".tsx", ".mts", ".js", ".jsx", ".mjs", ".cjs",
    ".json", ".css", ".scss", ".svg", ".md",
)


def is_relative_specifier(specifier):
    return bool(specifier) and specifier.startswith(("./", "../"))


def _specifier_base(path, specifier):
    """Tree path a relative/absolute specifier points at, or None
    for a bare external specifier."""
    if is_relative_specifier(specifier):
        joined = posixpath.join(posixpath.dirname(path or ""), specifier)
        return posixpath.normpath(joined)
    if specifier and specifier.startswith("/"):
        return posixpath.normpath(specifier.lstrip("/"))
    return None


def canonical_specifier(path, specifier):
    """Specifier identity for equivalence: relative specifiers
    canonicalize to their extension/index-free tree path, so
    './foo', './foo.js' and './foo/index.ts' are one module;
    bare specifiers are themselves."""
    base = _specifier_base(path, specifier)
    if base is None:
        return specifier
    for suffix in ("/index",):
        if base.endswith(suffix):
            base = base[: -len(suffix)]
    for extension in _SPECIFIER_EXTENSIONS:
        if base.endswith(extension):
            base = base[: -len(extension)]
            break
    if base.endswith("/index"):
        base = base[: -len("/index")]
    return base


def specifier_resolves(path, specifier, tree_paths):
    """True/False/None resolution of a specifier (#8843 E3).

    None means not judged: bare external specifiers are allowed
    config-free, and tree_paths=None (caller has not supplied the
    successor tree yet) keeps backward-compatible behaviour.
    A relative specifier with a tree path set must resolve to a
    file in it (extensionless, .js->.ts and /index forms count);
    unresolved is dangling and fails closed at the caller."""
    base = _specifier_base(path, specifier)
    if base is None or tree_paths is None:
        return None
    candidates = {base}
    for extension in _SPECIFIER_EXTENSIONS:
        candidates.add(base + extension)
        candidates.add(base + "/index" + extension)
    stem, dot, extension = base.rpartition(".")
    if dot and stem:
        for replacement in _SPECIFIER_EXTENSIONS:
            candidates.add(stem + replacement)
            candidates.add(base + "/index" + replacement)
    return bool(candidates & set(tree_paths))


_DEPRECATED_ARCHIVE_RE = re.compile(
    r"^archive/((?:[^/]+/)*[^/]+)\.deprecated\.([^./]+)$"
)


def deprecated_archive_mirror(path):
    """Original location of a path-mirrored deprecated archive file
    (#8964 A1): archive/<orig>.deprecated.<ext> -> <orig>.<ext>.
    Any other path is itself. A retired file keeps its original
    relative imports, so specifier resolution for it is judged
    from the original location; the target must still resolve in
    the successor tree."""
    match = _DEPRECATED_ARCHIVE_RE.match(path or "")
    if not match:
        return path
    return f"{match.group(1)}.{match.group(2)}"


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


def generated_obsolete_record(
    old_pr, path, facts, *, old_head_sha="", old_base_sha="",
    kind="obsolete-generated", successor_prs=None, merge_commits=None,
    moved_to="", delta_hash="",
):
    """Deterministic generated evidence record for an unabsorbed file
    (#8478): mechanical facts only, no hand claim.

    Record identity is record_id v2 (#8843 R1), computed by
    pr_closure.proof_absorption.record_id_v2 from old head/base,
    path, kind, successor set, merge commits, moved_to and the
    normalized delta hash. Volatile facts (present_on_main,
    touched, patch counts) are retained in the record for the
    verifier but excluded from the id, so main moving does not
    mint a new record; a changed head or successor set does.
    Identity fields may also ride in facts for callers that have
    not moved to the keyword form yet. Approval is the verifier's
    gate, never this record alone."""
    from pr_closure.proof_absorption import record_id_v2

    facts = facts or {}
    record_id = record_id_v2(
        old_pr=int(old_pr),
        old_head_sha=old_head_sha or str(facts.get("old_head_sha") or ""),
        old_base_sha=old_base_sha or str(facts.get("old_base_sha") or ""),
        path=path,
        kind=kind or str(facts.get("kind") or "obsolete-generated"),
        successor_prs=(
            successor_prs if successor_prs is not None
            else facts.get("successor_prs") or []
        ),
        merge_commits=(
            merge_commits if merge_commits is not None
            else facts.get("merge_commits") or []
        ),
        moved_to=moved_to or str(facts.get("moved_to") or ""),
        delta_hash=delta_hash or str(facts.get("delta_hash") or ""),
    )
    return {
        "record_id": record_id,
        "record_id_v2": record_id,
        "old_pr": int(old_pr),
        "path": path,
        "facts": facts,
        "sensitive": bool(facts.get("sensitive")),
    }

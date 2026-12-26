#!/usr/bin/env python3
"""Classify old-delta absorption clauses 2-6 (#8112, CAIO mapping).

Pure function over (patch, merge-tree texts, old-base text): no I/O in
classify_delta, so fixtures prove PASS absorbed / FAIL unabsorbed.
CLI: JSON stdin {path,patch,merge_texts,base_text} -> JSON stdout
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
 6 whitespace-normalized: added line token sequence (literal contents
   verbatim, whitespace only a separator) occurs contiguously at token
   boundaries in comment-stripped merge text, occurrences consumed
   one-to-one (Prettier split/joined); changed literal, merged/split
   identifier, duplicate, cross-statement splice, comment-only FAIL.
   Removed covered only one-to-one token-equal added line same hunk.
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


TOKEN_RE = re.compile(
    r"'(?:\\.|[^'\\])*'|\"(?:\\.|[^\"\\])*\"|`(?:\\.|[^`\\])*`"
    r"|[A-Za-z_$][\w$]*|\d[\w.]*|===|!==|==|!=|<=|>=|&&|\|\||=>|\+\+|--|\.\.\.|[^\s]"
)

def tokenize(text):
    """Tokens with literal contents verbatim; whitespace is only a
    separator, never deleted inside/between tokens."""
    return tuple(TOKEN_RE.findall(text or ""))

def strip_comments(text):
    out, i, quote = [], 0, None
    while i < len(text):
        c = text[i]
        if quote:
            out.append(c)
            if c == "\\" and i + 1 < len(text):
                out.append(text[i + 1]); i += 2; continue
            if c == quote: quote = None
            i += 1; continue
        if c in "'\"`": quote = c; out.append(c); i += 1; continue
        if text.startswith("//", i):
            j = text.find("\n", i); i = len(text) if j < 0 else j; continue
        if text.startswith("/*", i):
            j = text.find("*/", i + 2); i = len(text) if j < 0 else j + 2; continue
        out.append(c); i += 1
    return "".join(out)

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


def classify_delta(path, patch, merge_texts, base_text=""):
    hunks = parse_hunks(patch)
    if not merge_texts:
        return None
    if not hunks:
        delta = [
            raw[1:].strip()
            for raw in (patch or "").splitlines()
            if raw[:1] in "+-" and not raw.startswith(("+++", "---"))
            and raw[1:].strip()
        ]
        if delta and all(is_comment(line) for line in delta):
            return {
                "kind": "successor-evolved",
                "evidence": "successor-evolved: comment-only old-delta "
                "hunk(s) (1 hunk, 1 delta line) stripped",
                "hunks_total": 1,
                "hunks_covered": 1,
                "delta_lines_total": 1,
                "delta_lines_covered": 1,
            }
        return None
    merge_text = "\n".join(merge_texts)
    merge_segments = []
    for tok in tokenize(strip_comments(merge_text)):
        if tok == ";":
            merge_segments.append([])
        else:
            if not merge_segments: merge_segments.append([])
            merge_segments[-1].append(tok)
    merge_lines = Counter(
        line.strip() for text in merge_texts for line in text.splitlines()
    )
    base_lines = Counter(
        line.strip() for line in (base_text or "").splitlines()
    )
    imported = imported_symbols(merge_text)
    merge_census_keys = {
        key
        for text in merge_texts
        for line in text.splitlines()
        if (key := census_key(line.strip())) is not None
    }
    all_added = [l for h in hunks for l in h["added"]]
    all_removed = [l for h in hunks for l in h["removed"]]
    lines_total = len(all_added) + len(all_removed)
    if lines_total == 0:
        return None

    absent_symbols = set()

    def result(kind, detail):
        return {
            "absent_symbols": sorted(absent_symbols),
            "kind": kind,
            "evidence": (
                f"{kind}: all {len(hunks)} old-delta hunk(s) "
                f"({lines_total} substantive delta lines) {detail}"
            ),
            "hunks_total": len(hunks),
            "hunks_covered": len(hunks),
            "delta_lines_total": lines_total,
            "delta_lines_covered": lines_total,
        }

    # Clause 2a: specifier-only line of a multiline import; symbols
    # are the hunk context identifiers.
    if all(SPECIFIER_RE.match(l) for l in all_added + all_removed):
        context_symbols = [
            re.sub(r"^type\s+", "", line.rstrip(","))
            for h in hunks
            for line in h["context"]
            if re.match(r"^(?:type\s+)?[A-Za-z_$][\w$]*,$", line)
        ]
        if context_symbols and all(
            s in imported
            or not re.search(rf"\b{re.escape(s)}\b", merge_text)
            for s in set(context_symbols)
        ):
            # Mixed obsolete+rewire is obsolete-import, never
            # import-rewire: any absent symbol must trip the
            # sensitive-path claim gate in the verifier.
            absent_symbols.update(
                s for s in set(context_symbols) if s not in imported
            )
            kind = "obsolete-import" if absent_symbols else "import-rewire"
            return result(
                kind,
                f"multiline import specifier only; context symbols "
                f"{sorted(set(context_symbols))} absent or imported in "
                "successor merge tree",
            )
        return None

    # Clause 2: import/export-from-only delta, judged by symbol.
    if all(IMPORT_RE.match(l) for l in all_added + all_removed):
        added_symbols = [s for l in all_added for s in import_symbols(l)]
        if not added_symbols:
            # Side-effect / removal-only import delta: covered iff the
            # added specifiers are gone or the removed ones stay gone.
            if all(merge_lines[l] > 0 for l in all_added) and all_added:
                return result(
                    "import-rewire",
                    "added import/export specifiers present in "
                    "successor merge tree",
                )
            if all(merge_lines[l] == 0 for l in all_removed):
                if all_added and all(merge_lines[l] == 0 for l in all_added):
                    absent_symbols.update(all_added)
                    return result(
                        "obsolete-import",
                        "side-effect import absent in successor merge tree",
                    )
                if not all_added:
                    return result(
                        "obsolete-import",
                        "removed import stays absent in successor merge tree",
                    )
            return None
        absent, rewired, dangling = [], [], []
        for symbol in added_symbols:
            if symbol in imported:
                rewired.append(symbol)
            elif not re.search(rf"\b{re.escape(symbol)}\b", merge_text):
                absent.append(symbol)
            else:
                dangling.append(symbol)  # used but not imported: FAIL
        if dangling:
            return None
        absent_symbols.update(absent)
        if rewired and not absent:
            return result(
                "import-rewire",
                f"symbols {sorted(set(rewired))} imported in successor "
                "merge tree (any specifier)",
            )
        if absent and not rewired:
            return result(
                "obsolete-import",
                f"symbols {sorted(set(absent))} absent/unused in "
                "successor merge tree",
            )
        return result(
            "obsolete-import",
            f"symbols rewired {sorted(set(rewired))}, obsolete "
            f"{sorted(set(absent))} in successor merge tree",
        )

    # Clause 4: census/count-only delta, same key, value may differ.
    census_keys = []
    census_only = True
    for line in all_added + all_removed:
        key = census_key(line)
        if not key:
            census_only = False
            break
        census_keys.append(key)
    if census_only and census_keys:
        if all(key in merge_census_keys for key in set(census_keys)):
            return result(
                "census-evolved",
                f"keys {sorted(set(census_keys))} present in successor "
                "merge tree (values may differ)",
            )
        # key absent: fall through to evolved; still FAIL if uncovered

    merge_lines_available = Counter(merge_lines)
    # Clauses 3+5: evolved v2 per hunk.
    for hunk in hunks:
        for line in hunk["added"]:
            bare_first = re.match(
                r"^\)\.(toBe|toEqual|toHaveLength|toBeGreaterThan|toBeLessThan)\(\s*\d[\d_]*\s*\);?$", line
            )
            if bare_first:
                # Exact-generic bypass closed: a bare closing present in
                # merge may belong to a different assertion. Site-key it.
                items_b = hunk.get("items") or []
                preceding_b = [
                    text for kind_i, text in items_b[: next(
                        (i for i, (k, tx) in enumerate(items_b)
                         if k == "added" and tx == line), len(items_b))]
                    if kind_i == "context"
                ]
                site_b = None
                for ctx in reversed(preceding_b):
                    m_b = re.search(r"expect\(\s*([A-Za-z_$][\w$]*)", ctx)
                    if m_b:
                        site_b = m_b.group(1); break
                if site_b and re.search(
                    rf"expect\(\s*{re.escape(site_b)}\b(?:(?!expect\().){{0,200}}?\.{bare_first.group(1)}\(",
                    merge_text, re.S,
                ):
                    continue
                return None
            if merge_lines_available[line] > 0:
                merge_lines_available[line] -= 1
                exact_tokens = tokenize(line)
                if exact_tokens and exact_tokens[-1] == ";":
                    exact_tokens = exact_tokens[:-1]
                for seg in merge_segments:
                    if tuple(seg[:len(exact_tokens)]) == exact_tokens:
                        del seg[:len(exact_tokens)]; break
                    hit = next((i for i in range(len(seg)-len(exact_tokens)+1) if tuple(seg[i:i+len(exact_tokens)]) == exact_tokens), None)
                    if hit is not None:
                        del seg[hit:hit+len(exact_tokens)]; break
                continue
            if IMPORT_RE.match(line):
                symbols = import_symbols(line)
                if symbols and all(
                    s in imported
                    or not re.search(rf"\b{re.escape(s)}\b", merge_text)
                    for s in symbols
                ):
                    # Structured absent symbols in EVERY clause, so the
                    # sensitive gate cannot be bypassed via evolved.
                    absent_symbols.update(
                        s for s in symbols if s not in imported
                    )
                    continue
                return None
            # Multiline count closing: key by preceding expect(site)
            # context in the hunk; merge must carry same site + matcher.
            bare = re.match(r"^\)\.(toBe|toEqual|toHaveLength)\(\s*\d+\s*\);?$", line)
            if bare:
                items = hunk.get("items") or []
                preceding = [
                    text for kind_i, text in items[: next(
                        (i for i, (k, t) in enumerate(items)
                         if k == "added" and t == line), len(items))]
                    if kind_i == "context"
                ]
                site = None
                for ctx in reversed(preceding):
                    m = re.search(r"expect\(\s*([A-Za-z_$][\w$]*)", ctx)
                    if m:
                        site = m.group(1)
                        break
                if site and re.search(
                    rf"expect\(\s*{re.escape(site)}\b(?:(?!expect\().){{0,200}}?\.{bare.group(1)}\(",
                    merge_text, re.S,
                ):
                    continue
                return None
            # Multiline import open/close lines: symbols are context.
            if re.match(r"^(?:import|export)\s*(?:type\s*)?\{?$", line) or line in ("} from",):
                ctx_symbols = [
                    re.sub(r"^type\s+", "", c.rstrip(","))
                    for c in hunk["context"]
                    if re.match(r"^(?:type\s+)?[A-Za-z_$][\w$]*,$", c)
                ]
                if ctx_symbols and all(
                    sym in imported
                    or not re.search(rf"\b{re.escape(sym)}\b", merge_text)
                    for sym in set(ctx_symbols)
                ):
                    absent_symbols.update(
                        sym for sym in set(ctx_symbols) if sym not in imported
                    )
                    continue
                return None
            key = census_key(line)
            if key and key in merge_census_keys:
                continue
            # Clause 6 whitespace-normalized (Prettier split/joined):
            # identical token stream, formatting only. Length floor
            # keeps generic lines from matching anywhere.
            tokens = tokenize(line)
            if tokens and tokens[-1] == ";": tokens = tokens[:-1]
            if len("".join(tokens)) >= 24 and tokens and ";" not in tokens:
                hit = next(
                    ((si, i) for si, seg in enumerate(merge_segments)
                     for i in range(len(seg) - len(tokens) + 1)
                     if tuple(seg[i:i + len(tokens)]) == tokens),
                    None,
                )
                if hit is not None:
                    si, i = hit
                    del merge_segments[si][i:i + len(tokens)]
                    continue
            # Clause 5 same-site: unique anchor + removed absent +
            # shared identifier between added and removed/context.
            items = hunk.get("items") or []
            adjacent = [
                items[i + d][1]
                for i, (kind_i, text_i) in enumerate(items)
                if kind_i == "added" and text_i == line
                for d in (-1, 1)
                if 0 <= i + d < len(items) and items[i + d][0] == "context"
            ]
            anchors = [c for c in adjacent if merge_lines[c] == 1]
            removed_absent = all(
                merge_lines[r] == 0 for r in hunk["removed"]
            )
            shared = (
                set(IDENT_RE.findall(line)) - KEYWORDS
            ) & set(
                IDENT_RE.findall(" ".join(hunk["removed"] + anchors))
            )
            added_target = target_of(line)
            removed_targets = {
                target_of(r) for r in hunk["removed"]
            } - {None}
            if (
                anchors
                and removed_absent
                and shared
                and added_target is not None
                and added_target in removed_targets
            ):
                continue
            return None
        added_token_counts = Counter(tokenize(a) for a in hunk["added"])
        for line in hunk["removed"]:
            if merge_lines[line] == 0:
                continue
            if IMPORT_RE.match(line):
                symbols = import_symbols(line)
                if symbols and all(s not in imported for s in symbols):
                    continue
                if merge_lines[line] < base_lines[line]:
                    continue
                return None
            if re.match(r"^\)\.(toBe|toEqual|toHaveLength|toBeGreaterThan|toBeLessThan)\(\s*\d[\d_]*\s*\);?$", line):
                # Covered only when the same hunk's added bare closing
                # was site-keyed above; a removed-only bare closing is
                # unproven (could be a deleted different assertion).
                if any(re.match(r"^\)\.(toBe|toEqual|toHaveLength|toBeGreaterThan|toBeLessThan)\(", a) for a in hunk["added"]):
                    continue
                return None
            if re.match(r"^(?:import|export)\s*(?:type\s*)?\{?$", line):
                continue  # import block restructured; added side judged
            # Multiplicity-aware: one occurrence removed vs old base
            # covers a generic line still present elsewhere.
            if base_lines[line] > 0 and merge_lines[line] < base_lines[line]:
                continue
            key = census_key(line)
            if key and key in merge_census_keys:
                continue
            # Clause 6 removed side: pure reformat only — normalized
            # removed equals a normalized added line in same hunk.
            removed_tokens = tokenize(line)
            if len("".join(removed_tokens)) >= 24 and added_token_counts[removed_tokens] > 0:
                added_token_counts[removed_tokens] -= 1
                continue
            return None
    return result(
        "successor-evolved",
        (
            f"absent symbols {sorted(absent_symbols)}; "
            if absent_symbols
            else ""
        )
        + "covered in successor merge tree union (evolved v2: "
        "comment-stripped, multiplicity-aware, import-by-symbol, "
        "census-key, same-site anchor, whitespace-normalized)",
    )


def main():
    payload = json.load(sys.stdin)
    outcome = classify_delta(
        payload.get("path", ""),
        payload.get("patch", ""),
        payload.get("merge_texts") or [],
        payload.get("base_text", ""),
    )
    print(json.dumps(outcome or {}))
    return 0


if __name__ == "__main__":
    sys.exit(main())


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

"""Module-statement parsing for absorption classification (#8843).

Split out of classify.py (config module-line-bound contract); classify
re-exports every name here so existing imports keep working.
Statement identity is the exported name plus local alias (#8843
E1); blank_comments keeps comment text from judging as code.
"""
import re


IDENT_RE = re.compile(r"[A-Za-z_$][\w$]*")
KEYWORDS = {
    "import", "from", "export", "type", "as", "const", "let", "var",
    "return", "function", "if", "else", "new", "await", "async",
}


_IDENT = r"[A-Za-z_$][\w$]*"
_BINDING_SPEC_RE = re.compile(
    rf"^(?:type\s+)?(?P<exported>{_IDENT}|'[^']+'|\"[^\"]+\")"
    rf"(?:\s+as\s+(?P<local>{_IDENT}))?\s*,?$"
)
_STATEMENT_RE = re.compile(
    r"^[ \t]*(?:"
    r"import\s+(?:type\s+)?(?P<import_clause>[^;'\"]+?)\s+from\s*"
    r"(?P<q1>['\"])(?P<spec1>[^'\"]+)(?P=q1)"
    r"|import\s*(?P<q2>['\"])(?P<spec2>[^'\"]+)(?P=q2)"
    r"|export\s+(?:type\s+)?(?P<export_clause>\*(?:\s+as\s+"
    + _IDENT + r")?|\{[^}]*\})\s+from\s*"
    r"(?P<q3>['\"])(?P<spec3>[^'\"]+)(?P=q3)"
    r"|export\s+(?:type\s+)?(?P<export_list>\{[^}]*\})(?!\s+from\b)"
    r"|(?:const|let|var)\s+(?P<req_clause>" + _IDENT + r"|\{[^}]*\})"
    r"\s*=\s*require\(\s*(?P<q4>['\"])(?P<spec4>[^'\"]+)(?P=q4)\s*\)"
    r"|import\s+(?:type\s+)?(?P<eq_local>" + _IDENT + r")"
    r"\s*=\s*require\(\s*(?P<q5>['\"])(?P<spec5>[^'\"]+)(?P=q5)\s*\)"
    r")(?:\s+(?:with|assert)\s*\{[^}]*\})?\s*;?",
    re.M | re.S,
)


def parse_binding_spec(part):
    """One `{ exported as local }` entry -> {exported, local} or None.

    Trailing comma optional; `type` prefix and string-named exports
    are accepted. Identity is the exported name (#8843 E1)."""
    match = _BINDING_SPEC_RE.match(part.strip())
    if not match:
        return None
    exported = match.group("exported").strip("'\"")
    if exported in KEYWORDS and exported != "default":
        return None
    return {
        "exported": exported,
        "local": match.group("local") or exported,
    }


def _brace_bindings(clause):
    brace = re.search(r"\{([^}]*)\}", clause, re.S)
    if not brace:
        return []
    bindings = []
    for part in brace.group(1).split(","):
        if part.strip():
            binding = parse_binding_spec(part)
            if binding:
                bindings.append(binding)
    return bindings


def _clause_bindings(clause):
    """Bindings of an import clause: default, namespace, named."""
    clause = clause.strip()
    bindings = []
    ns = re.search(rf"\*\s+as\s+({_IDENT})", clause)
    if ns:
        bindings.append({"exported": "*", "local": ns.group(1)})
    head = re.match(rf"^({_IDENT})\s*(?:,|$)", clause)
    if head and head.group(1) not in KEYWORDS:
        bindings.append({"exported": "default", "local": head.group(1)})
    bindings.extend(_brace_bindings(clause))
    return bindings


def _statement_from_match(match):
    groups = match.groupdict()
    if groups.get("import_clause") is not None:
        kind, specifier = "import", groups["spec1"]
        bindings = _clause_bindings(groups["import_clause"])
    elif groups.get("spec2") is not None:
        kind, specifier, bindings = "side-effect", groups["spec2"], []
    elif groups.get("export_clause") is not None:
        clause, specifier = groups["export_clause"].strip(), groups["spec3"]
        if clause.startswith("*"):
            kind = "export-star"
            ns = re.search(rf"\*\s+as\s+({_IDENT})", clause)
            bindings = (
                [{"exported": "*", "local": ns.group(1)}] if ns else []
            )
        else:
            kind, bindings = "export-from", _brace_bindings(clause)
    elif groups.get("export_list") is not None:
        # export { local as exported }: exported is the out name.
        kind, specifier = "export-list", None
        bindings = [
            {"exported": b["local"], "local": b["exported"]}
            for b in _brace_bindings(groups["export_list"])
        ]
    elif groups.get("req_clause") is not None:
        kind, specifier = "require", groups["spec4"]
        clause = groups["req_clause"].strip()
        if clause.startswith("{"):
            bindings = []
            for part in clause.strip("{}").split(","):
                part = part.strip()
                if not part:
                    continue
                destructure = re.match(
                    rf"^({_IDENT})(?:\s*:\s*({_IDENT}))?$", part
                )
                if destructure:
                    bindings.append({
                        "exported": destructure.group(1),
                        "local": destructure.group(2)
                        or destructure.group(1),
                    })
        else:
            bindings = [{"exported": "default", "local": clause}]
    else:
        kind, specifier = "require", groups["spec5"]
        bindings = [{"exported": "default", "local": groups["eq_local"]}]
    return {
        "kind": kind,
        "specifier": specifier,
        "bindings": bindings,
        "start": match.start(),
        "end": match.end(),
    }


def blank_comments(text):
    """Text with comments blanked (length/newlines preserved), so
    a commented-out import never counts as a surviving statement
    and comment mentions never count as usage."""
    chars = list(text or "")
    i = 0
    while i < len(chars):
        if chars[i] in "'\"`":
            quote, i = chars[i], i + 1
            while i < len(chars) and chars[i] != quote:
                i += 2 if chars[i] == "\\" else 1
            i += 1
        elif text.startswith("//", i) or text.startswith("/*", i):
            if text.startswith("//", i):
                end = text.find("\n", i)
                end = len(chars) if end < 0 else end
            else:
                close = text.find("*/", i + 2)
                end = len(chars) if close < 0 else close + 2
            for j in range(i, end):
                if chars[j] != "\n":
                    chars[j] = " "
            i = end
        else:
            i += 1
    return "".join(chars)


def module_statements(text):
    """Every import/export-from/export-star/side-effect/require
    statement in a text, multiline blocks as one statement (#8843
    E2), each {kind, specifier, bindings[{exported, local}],
    start, end} with char offsets into text."""
    return [
        _statement_from_match(match)
        for match in _STATEMENT_RE.finditer(blank_comments(text or ""))
    ]


def parse_module_statement(text):
    """Parse one statement (possibly multiline) or return None."""
    stripped = (text or "").strip()
    match = _STATEMENT_RE.match(stripped)
    if not match or stripped[match.end():].strip(" ;"):
        return None
    return _statement_from_match(match)


def render_statement(statement):
    """Canonical one-line rendering of a parsed statement."""
    kind, specifier = statement["kind"], statement.get("specifier")
    bindings = statement.get("bindings") or []
    if kind == "side-effect":
        return f"import '{specifier}';"
    if kind == "export-star":
        ns = bindings[0]["local"] if bindings else None
        return (
            f"export * as {ns} from '{specifier}';" if ns
            else f"export * from '{specifier}';"
        )
    if kind == "export-list":
        inner = ", ".join(
            b["local"] if b["local"] == b["exported"]
            else f"{b['local']} as {b['exported']}"
            for b in bindings
        )
        return f"export {{ {inner} }};"
    if kind == "require":
        if bindings and all(b["exported"] == "default" for b in bindings):
            return f"const {bindings[0]['local']} = require('{specifier}');"
        inner = ", ".join(
            b["exported"] if b["exported"] == b["local"]
            else f"{b['exported']}: {b['local']}"
            for b in bindings
        )
        return f"const {{ {inner} }} = require('{specifier}');"
    if kind == "export-from":
        inner = ", ".join(
            b["exported"] if b["exported"] == b["local"]
            else f"{b['exported']} as {b['local']}"
            for b in bindings
        )
        return f"export {{ {inner} }} from '{specifier}';"
    parts = []
    for binding in bindings:
        if binding["exported"] == "default":
            parts.append(binding["local"])
        elif binding["exported"] == "*":
            parts.append(f"* as {binding['local']}")
    named = [
        b["exported"] if b["exported"] == b["local"]
        else f"{b['exported']} as {b['local']}"
        for b in bindings if b["exported"] not in ("default", "*")
    ]
    if named:
        parts.append("{ " + ", ".join(named) + " }")
    return f"import {', '.join(parts)} from '{specifier}';"

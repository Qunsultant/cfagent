"""Token containment + same-site target for evolved clauses (#8843).

Split out of classify.py (config module-line-bound contract); classify
re-exports every name here so existing imports keep working.
"""
import re

from pr_closure.classify_statement import IDENT_RE


_TOKEN_RE = re.compile(
    r"'(?:[^'\\]|\\.)*'|\"(?:[^\"\\]|\\.)*\"|`(?:[^`\\]|\\.)*`"
    r"|\d[\w.]*|[A-Za-z_$][\w$]*"
    r"|===|!==|=>|\.\.\.|&&|\|\||\?\?|\?\.|\+\+|--|\+=|-=|\*=|/=|==|!=|<=|>=|\*\*"
    r"|[^\sA-Za-z0-9_$]"
)


def code_tokens(text):
    """Token stream of a code text: comments stripped, string
    quote style normalized away, everything else exact."""
    stripped = []
    i, text = 0, text or ""
    while i < len(text):
        if text.startswith("//", i):
            end = text.find("\n", i)
            i = len(text) if end < 0 else end
        elif text.startswith("/*", i):
            end = text.find("*/", i + 2)
            i = len(text) if end < 0 else end + 2
        elif text[i] in "'\"`":
            quote, j = text[i], i + 1
            while j < len(text) and text[j] != quote:
                j += 2 if text[j] == "\\" else 1
            stripped.append(text[i:j + 1])
            i = j + 1
        else:
            stripped.append(text[i])
            i += 1
    tokens = []
    for token in _TOKEN_RE.findall("".join(stripped)):
        if token[:1] in "'\"`":
            tokens.append(("str", token[1:-1]))
        else:
            tokens.append(token)
    return tokens


def _normalized_tokens(tokens, drop_trailing=False):
    normalized = [
        token for i, token in enumerate(tokens)
        if not (
            token == ","
            and i + 1 < len(tokens)
            and tokens[i + 1] in (")", "]", "}")
        )
    ]
    if drop_trailing:
        while normalized and normalized[-1] in (";", ","):
            normalized.pop()
    return normalized


def _extra_run_allowed(previous, following, run):
    """Inserted tokens between two matched old tokens are a safe
    superset only at an element boundary: an appended element
    before a closer/separator, an inserted element ending in a
    comma, or formatting brackets. Anything else (negation,
    operator, value substitution) is not containment."""
    if all(token in "()[]{}" for token in run):
        return True
    if following in (")", "]", "}", ",", ";") and run[0] == ",":
        return True
    if previous in ("(", "[", "{", ",", ":") and run[-1] == ",":
        return True
    return False


def token_containment_count(text_tokens, line, contiguous=False):
    """Occurrences of a long line in one text by normalized token
    containment (#8843 evolved rewrap/superset).

    Rewrap: whitespace/line-break/trailing-comma differences are
    normalized away. Superset: extra elements may be inserted at
    element boundaries only, bounded in count; a changed token
    never matches. Short/generic lines never qualify. With
    contiguous=True only exact rewrap occurrences count (used to
    prove a removed line is still present)."""
    old = _normalized_tokens(code_tokens(line), drop_trailing=True)
    if len(old) < 7 or len(line.strip()) < 32:
        return 0
    names = [
        token for token in old
        if isinstance(token, tuple)
        or (isinstance(token, str) and IDENT_RE.fullmatch(token))
    ]
    if len(names) < 4 or not any(
        isinstance(token, str) and len(token) >= 4 for token in names
    ):
        return 0
    successor = _normalized_tokens(text_tokens)
    extras_cap = max(6, len(old) // 2)
    count, i = 0, 0
    while i + 3 <= len(successor):
        if successor[i:i + 3] != old[:3]:
            i += 1
            continue
        matched, j, extras, ok = 3, i + 3, 0, True
        while matched < len(old):
            if j < len(successor) and successor[j] == old[matched]:
                matched += 1
                j += 1
                continue
            if contiguous:
                ok = False
                break
            run = []
            while (
                j + len(run) < len(successor)
                and successor[j + len(run)] != old[matched]
                and extras + len(run) < extras_cap
            ):
                run.append(successor[j + len(run)])
            if (
                not run
                or j + len(run) >= len(successor)
                or successor[j + len(run)] != old[matched]
                or not _extra_run_allowed(old[matched - 1], old[matched], run)
            ):
                ok = False
                break
            extras += len(run)
            j += len(run)
        if ok and matched == len(old):
            following = successor[j] if j < len(successor) else None
            if contiguous or following in (None, ";", ",", ")", "]", "}"):
                count += 1
                i = j
                continue
        i += 1
    return count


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

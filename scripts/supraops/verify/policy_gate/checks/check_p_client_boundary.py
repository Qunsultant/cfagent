"""Policy Gate checks (p)/(y) — extracted verbatim, (y) ported from current main from policy_gate.py (#8758 slice 3).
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

def check(ctx: PolicyContext) -> List[str]:
    base, head, title, body, labels = ctx.base, ctx.head, ctx.title, ctx.body, ctx.labels
    text = full_body = body
    touched_files, is_pure_docs, merge_base = ctx.touched_files, ctx.is_pure_docs, ctx.merge_base
    diff_only, skip_stale_base = ctx.diff_only, ctx.skip_stale_base
    failures: List[str] = []
    # (p) Client bundle boundary (#8518) and (y) no code imports
    # from docs/ (#8550): one diff pass.
    try:
        diff_text = subprocess.run(
            ["git", "diff", f"{merge_base}...{head}"],
            capture_output=True, text=True, encoding="utf-8",
            errors="replace", check=True,
        ).stdout
        # Whole-statement match across added lines: a multiline
        # `import type { ... } from ...` (prettier shape) and an
        # inline `import { type X } from ...` are erased by the
        # bundler and must pass; the clause charset excludes `=`,
        # `;` and quotes so a match cannot swallow a neighbouring
        # statement.
        stmt_re = re.compile(
            r"\b(?:import|export)\s+(?P<typekw>type\s+)?"
            r"(?P<clause>[\w\s{},*]+?)\s*from\s*[\"'](?P<spec>[^\"']+)[\"']"
            r"|\bimport\s*[\"'](?P<side>[^\"']+)[\"']"
            r"|\b(?:import|require)\s*\(\s*[\"'](?P<dyn>[^\"']+)[\"']\s*\)"
        )

        def type_only(match: "re.Match[str]") -> bool:
            if match.group("typekw"):
                return True
            clause = (match.group("clause") or "").strip()
            if not (clause.startswith("{") and clause.endswith("}")):
                return False
            inner = clause[1:-1].strip()
            if not inner:
                return False  # `import {} from` still executes the module
            return all(
                re.fullmatch(r"type\s+\w+(\s+as\s+\w+)?", part.strip())
                for part in inner.split(",")
                if part.strip()
            )

        def boundary_breach(path: str, spec: str) -> bool:
            if spec.startswith("@supra/"):
                parts = spec.split("/")
                slug = parts[1]
                subpath = "/".join(parts[2:])
                if slug == "exp":
                    return False
                return not (
                    subpath == "client"
                    or subpath.startswith("client/")
                    or subpath == "config"
                    or subpath.startswith("config/")
                )
            if spec.startswith("./") or spec.startswith("../"):
                resolved = posixpath.normpath(
                    posixpath.join(posixpath.dirname(path), spec)
                )
                segments = resolved.split("/")
                if segments[:2] != ["src", "supra"] or len(segments) < 3:
                    return False
                capability = segments[2]
                if capability == "supraexp":
                    return False
                rest = segments[3:]
                if rest and (
                    rest[0] in ("client", "config")
                    or rest[0].startswith(("client.", "config."))
                ):
                    return False
                return True
            return False

        current_path = None
        added_buffer: List[str] = []

        def docs_breach(path: str, spec: str) -> bool:
            if spec.startswith("./") or spec.startswith("../"):
                resolved = posixpath.normpath(
                    posixpath.join(posixpath.dirname(path), spec)
                )
                return resolved == "docs" or resolved.startswith("docs/")
            return spec == "docs" or spec.startswith("docs/")

        def flush_added() -> None:
            if current_path is None or not added_buffer:
                return
            is_client = current_path.startswith(
                "src/client/"
            ) or current_path.startswith("src/supra/supraexp/")
            is_code = (
                current_path.startswith("src/")
                or current_path.startswith("scripts/")
            ) and current_path.rsplit(".", 1)[-1] in (
                "ts", "tsx", "js", "jsx", "mjs", "cjs",
            )
            if not is_client and not is_code:
                return

            def report_docs(spec: str) -> None:
                failures.append(
                    f"(y) no code imports from docs/: {current_path} "
                    f"value-imports '{spec}' — documentation is not a "
                    "runtime home (#8550); move the data into its "
                    "owning capability (e.g. "
                    "src/supra/<capability>/seeds/) and import it "
                    "from there"
                )
            def report(spec: str) -> None:
                failures.append(
                    f"(p) client bundle boundary: {current_path} "
                    f"value-imports '{spec}' — a server capability "
                    "barrel in the client graph drags node: modules "
                    "into the browser bundle (#8328); consume the "
                    "capability via its @supra/<slug>/client entry "
                    "(gateway/API, generated constants/types) or a "
                    "type-only import (#8518)"
                )

            text = "\n".join(added_buffer)
            covered = []
            for match in stmt_re.finditer(text):
                covered.append(match.span())
                spec = (
                    match.group("spec")
                    or match.group("side")
                    or match.group("dyn")
                )
                if spec is None or type_only(match):
                    continue
                if is_client and boundary_breach(current_path, spec):
                    report(spec)
                if is_code and docs_breach(current_path, spec):
                    report_docs(spec)
            # Orphan `} from "spec"` added line (specifier edited in
            # an existing statement whose keyword is context): the
            # clause type-ness is unknown unless every added
            # specifier is inline-type, so fail closed otherwise.
            for match in re.finditer(r"\bfrom\s*[\"']([^\"']+)[\"']", text):
                if any(a <= match.start() < b for a, b in covered):
                    continue
                before = text[: match.start()].rsplit(";", 1)[-1]
                specifiers = [
                    part.strip().strip("{}").strip()
                    for part in before.split(",")
                ]
                specifiers = [part for part in specifiers if part]
                if specifiers and all(
                    re.fullmatch(r"type\s+\w+(\s+as\s+\w+)?", part)
                    for part in specifiers
                ):
                    continue
                spec = match.group(1)
                if is_client and boundary_breach(current_path, spec):
                    report(spec)
                if is_code and docs_breach(current_path, spec):
                    report_docs(spec)

        for line in diff_text.splitlines():
            if line.startswith("+++ "):
                flush_added()
                added_buffer = []
                target = line[4:].strip()
                current_path = target[2:] if target.startswith("b/") else target
                continue
            if line.startswith("+") and not line.startswith("+++"):
                added_buffer.append(line[1:])
                continue
            # Context/removed/hunk line: an added statement cannot
            # span it, so classify what accumulated so far.
            flush_added()
            added_buffer = []
        flush_added()
    except Exception as e:
        failures.append(f"(p)/(y) import boundary verification error: {e}")
    return failures

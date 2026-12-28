"""Policy Gate check (d) — extracted verbatim from policy_gate.py (#8758 slice 3).
Behavior-identical: same verdicts and failure messages; see registry.py for order.
"""
import difflib
import json
import os
import posixpath
import re
import subprocess
from typing import Any, Dict, List, Optional, Set

from ..context import PolicyContext, repo_root

def unreleased_section(text_content: str) -> List[str]:
    """Extract non-empty lines under the ## [Unreleased] section."""
    lines = text_content.splitlines()
    section = []
    in_section = False
    for line in lines:
        if line.startswith("## [Unreleased]"):
            in_section = True
            continue
        if in_section and line.startswith("## "):
            break
        if in_section:
            section.append(line)
    return section




def check(ctx: PolicyContext) -> List[str]:
    base, head, title, body, labels = ctx.base, ctx.head, ctx.title, ctx.body, ctx.labels
    text = full_body = body
    touched_files, is_pure_docs, merge_base = ctx.touched_files, ctx.is_pure_docs, ctx.merge_base
    diff_only, skip_stale_base = ctx.diff_only, ctx.skip_stale_base
    failures: List[str] = []
    # (d) CHANGELOG entry under ## [Unreleased], or a changelog.d fragment.
    # Fragments (issue #1801) end the prepend race: a PR adds one file
    # under changelog.d/ and never touches CHANGELOG.md, so no two PRs
    # write the same file. A direct CHANGELOG entry still passes.
    # Pure documentation PRs (#2555) do not require a changelog fragment or entry.
    if not is_pure_docs:
        try:
            base_changelog = subprocess.run(
                ["git", "show", f"{base}:CHANGELOG.md"],
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                check=True,
            ).stdout
            head_changelog_proc = subprocess.run(
                ["git", "show", f"{head}:CHANGELOG.md"],
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
            )
            if head_changelog_proc.returncode == 0:
                head_changelog = head_changelog_proc.stdout
            else:
                with open(repo_root() / "CHANGELOG.md", encoding="utf-8") as handle:
                    head_changelog = handle.read()

            base_lines = {line for line in unreleased_section(base_changelog) if line.strip()}
            head_lines = unreleased_section(head_changelog)
            added_entry = any(
                line.strip() and line not in base_lines for line in head_lines
            )
            added_fragment = False
            if not added_entry:
                added_files = subprocess.run(
                    ["git", "diff", "--name-only", "--diff-filter=A", f"{base}...{head}"],
                    capture_output=True,
                    text=True,
                    encoding="utf-8",
                    errors="replace",
                    check=True,
                ).stdout.splitlines()
                for candidate in added_files:
                    if not candidate.startswith("changelog.d/"):
                        continue
                    try:
                        fragment_text = subprocess.run(
                            ["git", "show", f"{head}:{candidate}"],
                            capture_output=True,
                            text=True,
                            encoding="utf-8",
                            errors="replace",
                            check=True,
                        ).stdout
                    except Exception:
                        continue
                    first = next(
                        (line.strip() for line in fragment_text.splitlines() if line.strip()),
                        "",
                    )
                    non_empty = [line.strip() for line in fragment_text.splitlines() if line.strip()]
                    has_bullet = len(non_empty) > 1
                    if first.startswith("### ") and has_bullet:
                        added_fragment = True
                        break
            if not added_entry and not added_fragment:
                failures.append(
                    "(d) CHANGELOG: PR adds no entry under ## [Unreleased] in CHANGELOG.md "
                    "and no changelog.d fragment (an added fragment whose first "
                    "non-empty line is a '### ' section header followed by at least "
                    "one entry line)"
                )
        except Exception as e:
            failures.append(f"(d) CHANGELOG verification error: {e}")
    return failures

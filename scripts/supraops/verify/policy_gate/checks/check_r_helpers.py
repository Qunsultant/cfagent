"""Policy Gate check (r) helpers — extracted verbatim (#8758 slice 3)."""
import difflib
import json
import os
import posixpath
import re
import subprocess
from typing import Any, Dict, List, Optional, Set

from ..context import PolicyContext

_TEST_FILE_RE = re.compile(r"\.(test|spec)\.(ts|tsx|js|jsx|mts|mjs)$")


def _is_test_file(path: str) -> bool:
    return path.startswith("tests/") and bool(_TEST_FILE_RE.search(path))


def _mirrored_capability(path: str) -> Optional[str]:
    parts = path.split("/")
    if len(parts) >= 4 and parts[0] == "tests" and parts[1] == "supra":
        return parts[2]
    return None


def _is_classified_playwright_test(path: str) -> bool:
    """CLO classification (#7772): tests/supra/supraivv/playwright/**/*.spec.ts is the
    Playwright acceptance/journey family, not flat manual."""
    return path.startswith("tests/supra/supraivv/playwright/") and path.endswith(".spec.ts")


def _is_flat_manual_test(path: str) -> bool:
    return (
        _is_test_file(path)
        and _mirrored_capability(path) is None
        and not _is_classified_playwright_test(path)
    )


_MIRRORED_GRAMMAR_RE = re.compile(
    r"^tests/supra/(?P<cap>[^/]+)/"
    r"((generated|custom|hybrid)/)?"
    r"(component|component-integration|system|system-integration|"
    r"acceptance|static)/[^/]+\.[a-z][a-z-]*\.(small|medium|large)"
    r"\.(i1|i2|i3)\.test\.(ts|tsx)$"
)


def _generated_capability(path: str, head: str) -> Optional[str]:
    match = _MIRRORED_GRAMMAR_RE.match(path)
    if not match:
        return None
    if "generated" in path.rsplit("/", 1)[-1]:
        return match.group("cap")
    try:
        content = subprocess.run(
            ["git", "show", f"{head}:{path}"],
            capture_output=True, text=True, encoding="utf-8",
            errors="replace", check=True,
        ).stdout[:4000]
    except Exception:
        return None
    if "@generated" in content or "generated from" in content.lower():
        return match.group("cap")
    return None




def _is_generated_test(path: str) -> bool:
    return _is_test_file(path) and (
        "generated" in path.rsplit("/", 1)[-1] or "/generated/" in path
    )


def _manual_census(ref: str) -> Dict[str, int]:
    """Derived manual-test census at a ref (#8643): total + per-family.

    Family is the mirrored capability, or ``flat`` for tests outside
    tests/supra/<capability>/. Tree-derived only; no stored baseline.
    """
    paths = subprocess.run(
        ["git", "ls-tree", "-r", "--name-only", ref, "tests"],
        capture_output=True, text=True, encoding="utf-8",
        errors="replace", check=True,
    ).stdout.splitlines()
    census: Dict[str, int] = {"total": 0}
    for path in paths:
        if not _is_test_file(path) or _is_generated_test(path) or _is_classified_playwright_test(path):
            continue
        family = _mirrored_capability(path) or "flat"
        census[family] = census.get(family, 0) + 1
        census["total"] += 1
    return census

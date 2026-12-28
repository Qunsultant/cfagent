"""Policy Gate check (ac) — standards allow/block (owner 2026-12-27).

Logic lives in boundary/standards.py (CDO verify home); this module
only dispatches from the live registry. Code standards are
diff-scoped and run even on pure-docs PRs; business PR fields follow
the other body checks: not in --diff-only, not on pure-docs PRs.
"""
from typing import List

from ..boundary.standards import failures as _standards_failures
from ..context import PolicyContext


def check(ctx: PolicyContext) -> List[str]:
    try:
        return _standards_failures(
            ctx.merge_base,
            ctx.head,
            ctx.body,
            check_body_fields=not ctx.diff_only and not ctx.is_pure_docs,
        )
    except Exception as e:
        return [f"(ac) standards verification error: {e}"]

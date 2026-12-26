"""Policy Gate check (g) — extracted verbatim from policy_gate.py (#8758 slice 3).
Behavior-identical: same verdicts and failure messages; see registry.py for order.
"""
from typing import List

from ..context import PolicyContext


def check(ctx: PolicyContext) -> List[str]:
    """(g) was superseded by (i) (owner direction 2026-10-27, #1894):
    no file may be deleted at all. Kept as a registry entry so the
    letter census stays complete; always passes, as before."""
    return []

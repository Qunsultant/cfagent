"""Policy Gate package (#8758 slice 3): one module per check under
checks/, registry.py preserves evaluation order, __main__.py is the
entrypoint. Supersedes the former scripts/ci/policy_gate.py (archived)."""
from .registry import evaluate_policy

__all__ = ["evaluate_policy"]

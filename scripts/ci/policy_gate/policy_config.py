"""Policy Gate threshold loading (#8758 slice 3).

Thresholds live in config/ci/policy-gate.json, never as literals in
check modules. Loading is schema-validated and fails closed, matching
scripts/ci/shared/config.py. POLICY_GATE_POLICY overrides the path
(tests/replay); the default resolves relative to this package so the
trusted-base tree extraction carries its own config.
"""
from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any, Dict

_REPO_ROOT = Path(__file__).resolve().parents[3]
_POLICY_PATH = _REPO_ROOT / "config" / "ci" / "policy-gate.json"

_FIELDS = {
    "test_title_fuzzy_ratio": (int, float),
    "rename_threshold_percent": (int,),
    "max_single_file_delete_commits": (int,),
    "pin_literal_min_count": (int,),
}


def load_policy_gate_policy(path: str | None = None) -> Dict[str, Any]:
    policy_path = Path(path or os.environ.get("POLICY_GATE_POLICY") or _POLICY_PATH)
    policy = json.loads(policy_path.read_text(encoding="utf-8"))
    if not isinstance(policy, dict) or policy.get("version") != 1:
        raise ValueError("config/ci/policy-gate.json: version must be 1")
    for field, types in _FIELDS.items():
        value = policy.get(field)
        if not isinstance(value, types) or isinstance(value, bool):
            raise ValueError(f"config/ci/policy-gate.json: {field} must be a number")
    if not 0 < policy["test_title_fuzzy_ratio"] <= 1:
        raise ValueError("config/ci/policy-gate.json: test_title_fuzzy_ratio must be in (0, 1]")
    return policy

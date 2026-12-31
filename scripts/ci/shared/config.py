"""Shared CI config loading (one-way helper, #8758).

Policy lives in config/ci/*.json, never as literals in code/YAML.
This module validates the pr-closure policy shape and fails closed
on any missing or mistyped field.
"""
from __future__ import annotations

import functools
import json
import os
from pathlib import Path
from typing import Any, Dict

_REPO_ROOT = Path(__file__).resolve().parents[3]
_POLICY_PATH = _REPO_ROOT / "config" / "ci" / "pr-closure.json"


def _require(condition: bool, message: str) -> None:
    if not condition:
        raise ValueError(f"config/ci/pr-closure.json: {message}")


def load_pr_closure_policy(path: str | None = None) -> Dict[str, Any]:
    """Load and schema-validate the PR-closure policy.

    PR_CLOSURE_POLICY overrides the path (tests/replay); the default
    is the repo config home. Any shape error raises, failing closed.
    """
    policy_path = Path(path or os.environ.get("PR_CLOSURE_POLICY") or _POLICY_PATH)
    policy = json.loads(policy_path.read_text(encoding="utf-8"))
    _require(isinstance(policy, dict), "top level must be an object")
    _require(policy.get("version") == 1, "version must be 1")
    allowance = policy.get("allowance") or {}
    _require(
        isinstance(allowance.get("prefixes"), list)
        and all(isinstance(p, str) for p in allowance["prefixes"]),
        "allowance.prefixes must be a list of strings",
    )
    _require(
        isinstance(allowance.get("suffixes"), list)
        and all(isinstance(s, str) for s in allowance["suffixes"]),
        "allowance.suffixes must be a list of strings",
    )
    _require(
        isinstance(policy.get("sensitive_path_pattern"), str)
        and bool(policy["sensitive_path_pattern"]),
        "sensitive_path_pattern must be a non-empty string",
    )
    _require(
        isinstance(policy.get("absorption_kinds"), list)
        and bool(policy["absorption_kinds"])
        and all(isinstance(k, str) for k in policy["absorption_kinds"]),
        "absorption_kinds must be a non-empty list of strings",
    )
    labels = policy.get("labels") or {}
    superseded = labels.get("superseded") or {}
    for field in ("name", "color", "description"):
        _require(
            isinstance(superseded.get(field), str) and bool(superseded[field]),
            f"labels.superseded.{field} must be a non-empty string",
        )
    _require(
        isinstance(labels.get("unmerged_work_detected"), str)
        and bool(labels["unmerged_work_detected"]),
        "labels.unmerged_work_detected must be a non-empty string",
    )
    for field in ("fetch_timeout_seconds", "module_line_bound"):
        _require(
            isinstance(policy.get(field), int) and policy[field] > 0,
            f"{field} must be a positive integer",
        )
    delays = policy.get("gh_retry_delays_seconds")
    _require(
        isinstance(delays, list)
        and all(isinstance(v, (int, float)) and v >= 0 for v in delays),
        "gh_retry_delays_seconds must be a list of non-negative numbers",
    )
    workflow = policy.get("workflow") or {}
    for field in (
        "proof_comment_file",
        "bundle_file",
        "alert_file",
        "old_text_file",
        "successor_body_file",
        "disposition_bundle_file",
    ):
        _require(
            isinstance(workflow.get(field), str) and bool(workflow[field]),
            f"workflow.{field} must be a non-empty string",
        )
    enforcement = policy.get("enforcement") or {}
    _require(isinstance(enforcement.get("modes"), list) and bool(enforcement["modes"]),
             "enforcement.modes must be a non-empty list")
    for field in ("proof_marker", "alert_marker", "blocked_label"):
        _require(isinstance(enforcement.get(field), str) and bool(enforcement[field]),
                 f"enforcement.{field} must be a non-empty string")
    sweep = enforcement.get("sweep") or {}
    for field in ("window_days", "max_prs", "page_size"):
        _require(isinstance(sweep.get(field), int) and sweep[field] > 0,
                 f"enforcement.sweep.{field} must be a positive integer")
    alert = enforcement.get("alert") or {}
    for field in ("max_files_listed", "max_reasons_listed"):
        _require(isinstance(alert.get(field), int) and alert[field] > 0,
                 f"enforcement.alert.{field} must be a positive integer")
    _require(enforcement.get("fail_closed") is True,
             "enforcement.fail_closed must be true")
    _require(enforcement.get("label_bypasses") == [],
             "enforcement.label_bypasses must be empty (no label bypass)")
    generated = policy.get("generated") or {}
    for field in ("path_patterns", "header_markers"):
        _require(
            isinstance(generated.get(field), list)
            and bool(generated[field])
            and all(isinstance(v, str) and v for v in generated[field]),
            f"generated.{field} must be a non-empty list of strings",
        )
    _require(
        isinstance(generated.get("header_lines"), int)
        and generated["header_lines"] > 0,
        "generated.header_lines must be a positive integer",
    )
    _require(
        isinstance(generated.get("generator_path_pattern"), str)
        and bool(generated["generator_path_pattern"]),
        "generated.generator_path_pattern must be a non-empty string",
    )
    return policy


@functools.lru_cache(maxsize=1)
def fetch_timeout_seconds() -> int:
    """Externalized GitHub fetch timeout (config/ci/pr-closure.json)."""
    return int(load_pr_closure_policy()["fetch_timeout_seconds"])


@functools.lru_cache(maxsize=1)
def module_line_bound() -> int:
    """Externalized pr_closure module line bound (same config home)."""
    return int(load_pr_closure_policy()["module_line_bound"])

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

_REPO_ROOT = Path(__file__).resolve().parents[4]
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
    # Pre-merge gate (ae)-(ak) block: fail closed when present but
    # malformed; absent means the trusted base predates the gate.
    premerge = policy.get("premerge")
    if premerge is not None:
        if not isinstance(premerge, dict):
            raise ValueError("config/ci/policy-gate.json: premerge must be an object")
        # Schema only: field names/types are structural; every
        # policy value (bounds, route, lists, patterns) is read
        # from config, never a literal here (owner 2026-12-30
        # 23:32 EST, no hard coding in workflow or scripts).
        for field in ("duplicateLookbackCommits", "duplicateMinSharedLines",
                      "duplicateMinLineChars", "generatedHeaderBytes",
                      "generatedHeaderLines"):
            if not isinstance(premerge.get(field), int) or premerge[field] <= 0:
                raise ValueError(
                    f"config/ci/policy-gate.json: premerge.{field} must be a positive int")
        threshold = premerge.get("duplicateSimilarityThreshold")
        if not isinstance(threshold, (int, float)) or not 0 < threshold <= 1:
            raise ValueError(
                "config/ci/policy-gate.json: premerge.duplicateSimilarityThreshold "
                "must be in (0, 1]")
        for field in ("brokerNames", "providerNames", "proofEvidenceTokens",
                      "identityExemptAuthors", "handDoorCategoryPaths",
                      "exemptPathPrefixes", "exemptPathContains"):
            value = premerge.get(field)
            if not isinstance(value, list) or not all(
                    isinstance(v, str) for v in value):
                raise ValueError(
                    f"config/ci/policy-gate.json: premerge.{field} must be a list of strings")
        for field in ("censusBaselinePath", "doorsSegment",
                      "doorsAliasPattern", "handDoorToken",
                      "generatedHeaderMarker", "generatedNameMarker",
                      "generatedScriptPattern", "generatedJsonSuffix",
                      "generatedJsonMarker", "generationField",
                      "consumerField", "proofField", "fixesPattern",
                      "consumerPathPattern", "capabilityPrefix",
                      "capabilityDocSuffix", "durableObjectPattern",
                      "supraresAdapterPrefix", "providersPrefix",
                      "brokersPrefix", "titlePattern", "laneLabelPrefix",
                      "laneHashtagPattern", "owningCapabilityField",
                      "censusField", "censusClaimPattern", "archivePrefix",
                      "deprecatedMarker"):
            if not isinstance(premerge.get(field), str) or not premerge[field]:
                raise ValueError(
                    f"config/ci/policy-gate.json: premerge.{field} must be a non-empty string")
        # Review routing (owner corrections 2026-12-30 23:30/23:32
        # EST): CEO first, timeout at most the config maximum,
        # then the config route (existing duty roster roles),
        # author excluded per config. Fail closed on malformed
        # routing so the gate cannot block a PR indefinitely or
        # route to an invented alternate. Bounds and route are
        # config values; code carries the mechanism only.
        process = premerge.get("process")
        if not isinstance(process, dict):
            raise ValueError(
                "config/ci/policy-gate.json: premerge.process must be an object")
        timeout = process.get("reviewTimeoutMinutes")
        timeout_max = process.get("reviewTimeoutMaxMinutes")
        if (not isinstance(timeout_max, int)
                or isinstance(timeout_max, bool) or timeout_max <= 0):
            raise ValueError(
                "config/ci/policy-gate.json: "
                "premerge.process.reviewTimeoutMaxMinutes must be a positive int")
        if (not isinstance(timeout, int) or isinstance(timeout, bool)
                or not 0 < timeout <= timeout_max):
            raise ValueError(
                "config/ci/policy-gate.json: "
                "premerge.process.reviewTimeoutMinutes must be an int "
                "in (0, reviewTimeoutMaxMinutes]")
        route = process.get("reviewRoute")
        if (not isinstance(route, list) or not route
                or not all(isinstance(v, str) and v for v in route)
                or len(set(route)) != len(route)):
            raise ValueError(
                "config/ci/policy-gate.json: premerge.process.reviewRoute "
                "must be a non-empty list of unique role strings")
        if not isinstance(process.get("reviewAuthorExcluded"), bool):
            raise ValueError(
                "config/ci/policy-gate.json: "
                "premerge.process.reviewAuthorExcluded must be a boolean")
        cadence = process.get("reviewCadenceMinutes")
        if not isinstance(cadence, int) or isinstance(cadence, bool) or cadence <= 0:
            raise ValueError(
                "config/ci/policy-gate.json: "
                "premerge.process.reviewCadenceMinutes must be a positive int")
        tiers = process.get("riskTiers")
        if not isinstance(tiers, list) or not tiers or not all(
                isinstance(v, str) for v in tiers):
            raise ValueError(
                "config/ci/policy-gate.json: premerge.process.riskTiers "
                "must be a non-empty list of strings")
    return policy

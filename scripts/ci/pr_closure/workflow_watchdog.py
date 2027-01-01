"""closure-watchdog job logic (#3437/#3444/#8112/#8758 slice 1).

Ported verbatim in behavior from pr-closed.yml: successor proof
verified by the watchdog itself (no label bypass), then
rejected-work disposition, then the classic zero-diff check;
unproven closures alert and reopen, or file a salvage incident
when the head branch is gone.
"""
from __future__ import annotations

import json
from dataclasses import dataclass
from typing import List, Tuple

from pr_closure.bundle import build_bundle
from pr_closure.diff import check_unmerged_diff
from pr_closure.disposition import verify_closure_disposition
from pr_closure.parsers import is_allowance_file, parse_harvest_refs
from pr_closure.proof import verify_successor_proof
from pr_closure.proof_markdown import proof_markdown
from pr_closure.workflow_common import (
    POLICY,
    SuccessorResolution,
    comment_pr,
    delete_stale_branch,
    pr_comments,
    pr_json,
    resolve_successor_resolution,
    stale_marker_reasons,
    write_temp,
)
from pr_closure.workflow_watchdog_verdict import (
    ClosureVerdict, build_alert_body, evaluate_closure,
    reopen_unproven, run_watchdog,
)
from shared.gh import run_gh
from shared.logging import log

@dataclass(frozen=True)
class WatchdogArgs:
    repo: str
    pr_number: int
    head_sha: str
    head_ref: str
    is_fork: str
    pr_title: str
    pr_url: str


def allowance_only_changes(changes: list) -> bool:
    """G4 (#8843): every changed file is a docs/changelog/generated
    allowance file (is_allowance_file), so the closed PR holds no
    functional delta to lose. Empty is not allowance-only."""
    paths = [
        c.get("path", "") if isinstance(c, dict) else c
        for c in changes or []
    ]
    return bool(paths) and all(
        isinstance(path, str) and path and is_allowance_file(path)
        for path in paths
    )


def _proof_passes(
    args: WatchdogArgs, successors: List[int]
) -> Tuple[bool, List[str], dict]:
    """(passes, failure reasons, proof result). Reasons travel to
    the alert (#8843): a reopen with no named reason is a mechanism
    defect. The result carries verdict + bundle_hash (v2) for the
    disposition bundle."""
    bundle = build_bundle(args.repo, args.pr_number, successors)
    bundle_errors = [str(e) for e in bundle.get("bundle_errors") or []]
    for error in bundle_errors:
        log(f"Bundle error for PR #{args.pr_number}: {error}")
    result = verify_successor_proof(bundle)
    log(json.dumps(result, indent=2))
    if not result["safe_to_close"]:
        reasons = [str(r) for r in result.get("reasons") or []]
        reasons.extend(f"bundle: {e}" for e in bundle_errors)
        return False, reasons or [
            str(result.get("message") or "proof failed")], result
    write_temp(
        POLICY["workflow"]["proof_comment_file"], proof_markdown(result)
    )
    return True, [], result


def _successor_proof(
    args: WatchdogArgs, resolution=None
) -> Tuple[bool, List[str]]:
    """Union set first, singleton fallback (J1, #8843).

    The set comes from the one shared resolve_successor_resolution
    (also close/preview/sweep): old named refs + joint + recorded
    marker sets, expanded through candidate body/comments to a
    fixed point, author-filtered (C1). A stale recorded marker head
    is named and the proof re-verified fresh (R2); the marker is a
    candidate seed, never proof.
    """
    if resolution is None:
        resolution = resolve_successor_resolution(
            args.repo, args.pr_number)
    write_temp(
        POLICY["workflow"]["old_text_file"],
        resolution.authoritative_text
        + "\n" + resolution.candidate_text,
    )
    reasons: List[str] = stale_marker_reasons(
        resolution.markers, args.head_sha)
    reasons.extend(resolution.errors)
    successors = resolution.successors
    if not successors:
        reasons.append("no successor reference parsed from PR text/comments")
        return False, reasons
    attempts = [successors]
    if len(successors) > 1:
        attempts.extend([n] for n in successors)
    for attempt in attempts:
        label = ",".join(str(n) for n in attempt)
        unmerged = [
            n for n in attempt if resolution.merged.get(n) is not True
        ]
        if unmerged:
            for number in unmerged:
                log(f"Named successor PR #{number} is not merged; "
                    "superseded closure cannot stand yet.")
                reasons.append(
                    f"successor #{number} is not merged"
                    if len(attempt) == 1
                    else f"successor set {label}: successor "
                         f"#{number} is not merged"
                )
            continue
        try:
            passes, proof_reasons, proof_result = _proof_passes(
                args, attempt)
            # Union verdict is the disposition corroboration record;
            # a passing singleton replaces a failing union record.
            if passes or resolution.proof_result is None:
                resolution.proof_result = proof_result
        except Exception as exc:
            reasons.append(
                f"successor set {label}: {type(exc).__name__}: {exc}"
            )
            log(f"Could not build successor proof bundle for set "
                f"{label}: {reasons[-1]}; falling through.")
            continue
        if passes:
            log(f"Successor proof verified by watchdog: PR "
                f"#{args.pr_number} superseded by merged "
                f"successor set {label}.")
            already_recorded = any(
                marker.get("verdict") == "PASS"
                and sorted(marker.get("successors") or [])
                == sorted(attempt)
                and str(marker.get("head") or "") in ("", args.head_sha)
                for marker in resolution.markers
            )
            if not already_recorded:
                comment_pr(
                    args.pr_number,
                    POLICY["workflow"]["proof_comment_file"],
                )
            delete_stale_branch(args.repo, args.head_ref, args.is_fork)
            return True, []
        reasons.extend(
            f"successor set {label}: {r}" for r in proof_reasons)
        log(f"Successor proof for set {label} did NOT verify; "
            "falling through to classic verification.")
    return False, reasons


def _harvest(args: WatchdogArgs, resolution=None) -> Tuple[bool, List[str]]:
    """Self-close with harvested residue (owner 2026-12-26).

    Stays closed iff a named successor is merged AND a structured
    Harvested:/Residue: issue is still open carrying the delta.
    The Harvested declaration must be authoritative (C1: old author
    or MEMBER/OWNER/COLLABORATOR; bot/alert text cannot declare a
    harvest). No collaborator approval; fail closed otherwise.
    """
    if resolution is None:
        resolution = resolve_successor_resolution(
            args.repo, args.pr_number)
    harvest = parse_harvest_refs(resolution.authoritative_text)
    if not harvest:
        return False, ["no Harvested:/Residue: issue declaration"]
    merged = [
        n for n in resolution.successors
        if resolution.merged.get(n) is True
    ]
    if not merged:
        return False, ["harvest declared but no merged successor named"]
    for issue in harvest:
        code, out, _ = run_gh(
            ["api", f"repos/{args.repo}/issues/{issue}",
             "--jq", ".state"]
        )
        if code == 0 and out.strip() == "open":
            log(
                f"Harvest self-close verified: PR #{args.pr_number} "
                f"superseded by merged {merged}, residue in open "
                f"issue #{issue}; stays closed."
            )
            delete_stale_branch(args.repo, args.head_ref, args.is_fork)
            return True, []
    return False, [
        f"harvest issue(s) {harvest} not open; delta would be lost"
    ]


def _disposition(
    args: WatchdogArgs, resolution=None
) -> Tuple[bool, List[str]]:
    old = pr_json(args.repo, args.pr_number)
    if resolution is None:
        try:
            resolution = resolve_successor_resolution(
                args.repo, args.pr_number)
        except Exception:
            resolution = SuccessorResolution()
    bundle = {
        "old_pr": args.pr_number,
        "old_author": (old.get("user") or {}).get("login") or "",
        "old_comments": pr_comments(args.repo, args.pr_number),
        # Discovery inputs the disposition verifier binds on: a
        # self disposition naming a merged successor, and the head
        # a disposition may be bound to (stale head fails named).
        "old_head_sha": args.head_sha,
        "merged_successors": [
            n for n in resolution.successors
            if resolution.merged.get(n) is True
        ],
    }
    proof = resolution.proof_result
    if isinstance(proof, dict) and proof:
        # Successor proof verdict/hash when the proof leg ran:
        # self-disposition corroborates against exactly this.
        bundle["successor_proof"] = {
            "safe_to_close": proof.get("safe_to_close") is True,
            "verdict": (
                "PASS" if proof.get("safe_to_close") is True else "FAIL"),
            "successor_prs": [
                int(n) for n in proof.get("successor_prs") or []],
            "bundle_hash": str(proof.get("bundle_hash") or ""),
        }
        if bundle["successor_proof"]["bundle_hash"]:
            bundle["bundle_hash"] = bundle["successor_proof"]["bundle_hash"]
        if bundle["successor_proof"]["safe_to_close"]:
            bundle["proof_pass_successors"] = list(
                bundle["successor_proof"]["successor_prs"])
    write_temp(
        POLICY["workflow"]["disposition_bundle_file"],
        json.dumps(bundle),
    )
    result = verify_closure_disposition(bundle)
    log(json.dumps(result, indent=2))
    if result["safe_to_close"]:
        log(f"Rejected-work disposition verified by watchdog: PR "
            f"#{args.pr_number} stays closed.")
        delete_stale_branch(args.repo, args.head_ref, args.is_fork)
        return True, []
    return False, [str(result.get("message") or "disposition failed")]

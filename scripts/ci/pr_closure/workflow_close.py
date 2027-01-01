"""label-superseded + close-superseded + reconcile job logic (#8843).

One verdict core, three automatic triggers, nobody dispatches:
successor merge (close-superseded), declaration comment/body after
successors already merged (reconcile-superseded), and the scheduled
sweep reconciling declared superseded-open PRs. PASS closes and
stayed-closed is re-verified; FAIL stays open with residue named in
the recorded proof. The label is a claim, never proof.
"""
from __future__ import annotations

import json
from dataclasses import dataclass
from typing import Optional

from pr_closure.bundle import build_bundle
from pr_closure.parsers import parse_joint_successors, parse_supersedes
from pr_closure.proof import verify_successor_proof
from pr_closure.proof_markdown import proof_markdown
from pr_closure.workflow_common import (
    POLICY,
    comment_pr,
    delete_stale_branch,
    discover_trigger_old_prs,
    ensure_superseded_label,
    pr_json,
    resolve_successor_resolution,
    write_temp,
)
from shared.gh import run_gh
from shared.logging import log, warn


@dataclass(frozen=True)
class LabelArgs:
    repo: str
    successor_pr: int
    pr_body: str


@dataclass(frozen=True)
class CloseArgs:
    repo: str
    successor_pr: int


def superseded_label() -> str:
    """Externalized label name (config/ci/pr-closure.json labels)."""
    return POLICY["labels"]["superseded"]["name"]


def strip_superseded_from_successor(repo: str, pr: int,
                                    body: str) -> bool:
    """Successor/survivor must never carry the superseded label."""
    if not parse_supersedes(body) and not parse_joint_successors(body):
        return False
    labels = {str(l.get("name") or "")
              for l in pr_json(repo, pr).get("labels") or []}
    if superseded_label() not in labels:
        return False
    code, _, err = run_gh(
        ["pr", "edit", str(pr), "--remove-label", superseded_label()])
    if code != 0:
        raise RuntimeError(
            f"gh pr edit #{pr} --remove-label failed: {err.strip()}")
    log(f"Removed misapplied {superseded_label()} label from "
        f"successor PR #{pr} (predecessor-only, after proof PASS).")
    return True


def run_label_superseded(args: LabelArgs) -> int:
    """Open/edit guard: strip successor mislabel, label nothing yet."""
    write_temp(POLICY["workflow"]["successor_body_file"], args.pr_body)
    strip_superseded_from_successor(
        args.repo, args.successor_pr, args.pr_body)
    declared = parse_supersedes(args.pr_body)
    joint = parse_joint_successors(args.pr_body)
    if declared or joint:
        log(f"Successor #{args.successor_pr} declares supersedes "
            f"{declared} joint-successors {joint}; predecessors "
            "close only on proof PASS after successor merge.")
    return 0


def _alert(old: int, headline: str, detail: str,
           proof: str = "") -> None:
    body = f"## \u26a0\ufe0f Superseded auto-close held (#8843)\n\n{detail}\n"
    if proof:
        body += f"\n{proof}\n"
    warn(headline)
    write_temp(POLICY["workflow"]["alert_file"], body)
    code, _, err = comment_pr(old, POLICY["workflow"]["alert_file"])
    if proof and code != 0:
        raise RuntimeError(f"gh pr comment #{old} failed: {err.strip()}")


def _recorded(resolution, verdict: str, successors, head: str) -> bool:
    """Same verdict already recorded for this set+head: idempotent."""
    wanted = sorted(int(n) for n in successors)
    return any(
        m.get("verdict") == verdict
        and sorted(m.get("successors") or []) == wanted
        and str(m.get("head") or "") == str(head or "")
        for m in resolution.markers)


def process_old(repo: str, old: int,
                trigger_pr: Optional[int] = None) -> str:
    """Verdict + close for one declared old PR. Returns verdict.

    The successor set is the one shared resolution (old named refs
    + joint + trigger, expanded through candidate body/comments,
    author-filtered); union first, then a merged singleton fallback.
    Close only on PASS (proof requires every successor merged) with
    old PR open; exceptions fail closed, residue named.
    """
    old_json = pr_json(repo, old)
    old_open = (old_json.get("state") or "missing") == "open"
    resolution = resolve_successor_resolution(
        repo, old, trigger_pr=trigger_pr)
    write_temp(POLICY["workflow"]["old_text_file"],
               resolution.authoritative_text
               + "\n" + resolution.candidate_text)
    joint_set = resolution.successors or (
        [trigger_pr] if trigger_pr else [])
    if not joint_set:
        log(f"PR #{old} declares no successor set; nothing to prove.")
        return "undeclared"
    log(f"Successor set for PR #{old}: "
        f"{','.join(str(n) for n in joint_set)}")
    for error in resolution.errors:
        log(f"Successor discovery for PR #{old}: {error}")
    fallback = trigger_pr if trigger_pr in joint_set else next(
        (n for n in joint_set if resolution.merged.get(n)), None)
    attempts = [joint_set]
    if fallback and joint_set != [fallback]:
        attempts.append([fallback])
    chosen = first_failure = bundle_failure = None
    for attempt in attempts:
        try:
            bundle = build_bundle(repo, old, attempt)
        except Exception as exc:
            bundle_failure = (attempt, exc)
            log(f"Proof bundle failed for PR #{old} successor "
                f"set {attempt}: {type(exc).__name__}: {exc}")
            continue
        write_temp(POLICY["workflow"]["bundle_file"],
                   json.dumps(bundle))
        result = verify_successor_proof(bundle)
        log(json.dumps(result, indent=2))
        for error in bundle.get("bundle_errors") or []:
            log(f"Bundle error for PR #{old}: {error}")
        if result["safe_to_close"]:
            chosen = (attempt, bundle, result)
            break
        if first_failure is None:
            first_failure = (attempt, bundle, result)
    if chosen is None and first_failure is None:
        attempt, exc = bundle_failure or (joint_set, None)
        joint_label = ",".join(str(n) for n in attempt)
        _alert(old, f"Superseded proof bundle failed for PR #{old} "
               f"(successor set {joint_label}); not closing.",
               f"Declared successor set {joint_label} for PR #{old}, "
               "but the proof bundle builder failed "
               f"({type(exc).__name__}: {exc}). This PR stays open; "
               "the mechanism re-runs automatically on declaration, "
               "successor merge, and sweep.")
        return "FAIL"
    attempt, bundle, result = chosen or first_failure
    joint_label = ",".join(str(n) for n in attempt)
    verdict = "PASS" if result["safe_to_close"] else "FAIL"
    head = str(result.get("old_head_sha") or "")
    proof = proof_markdown(result)
    write_temp(POLICY["workflow"]["proof_comment_file"], proof)
    log(f"Supersedes verdict PR #{old}: {verdict} "
        f"bundle={result.get('bundle_hash')} old_open={old_open}")
    recorded = _recorded(resolution, verdict, attempt, head)
    if not result["safe_to_close"]:
        if recorded:
            log(f"PR #{old} FAIL already recorded for set "
                f"{joint_label} head {head}; idempotent, no repost.")
            return verdict
        bundle_errors = [str(e) for e in
                         bundle.get("bundle_errors") or []]
        _alert(old, f"Superseded proof mismatch for PR #{old} "
               f"(successor set {joint_label}); not closing.",
               f"Declared successor set {joint_label} does not prove "
               f"PR #{old} absorbed. This PR stays open; harvest "
               "the unabsorbed delta named in the proof or fix the "
               "declaration. The mechanism re-runs automatically."
               + (" Bundle errors: " + "; ".join(bundle_errors)
                  if bundle_errors else ""),
               proof=proof)
        return verdict
    if not old_open:
        if not recorded:
            comment_pr(old, POLICY["workflow"]["proof_comment_file"])
        log(f"PR #{old} already closed; PASS recorded, stayed closed.")
        return verdict
    ensure_superseded_label(repo)
    run_gh(["pr", "edit", str(old), "--add-label",
            POLICY["labels"]["superseded"]["name"]])
    if not recorded:
        code, _, err = comment_pr(
            old, POLICY["workflow"]["proof_comment_file"])
        if code != 0:
            raise RuntimeError(
                f"gh pr comment #{old} failed: {err.strip()}")
    code, _, err = run_gh(
        ["pr", "close", str(old), "--comment",
         "Closed automatically: superseded by merged successor "
         f"set {joint_label}; successor proof verified above "
         "(#8843)."])
    if code != 0:
        raise RuntimeError(f"gh pr close #{old} failed: {err.strip()}")
    stayed = pr_json(repo, old)
    if (stayed.get("state") or "") == "open":
        raise RuntimeError(
            f"PR #{old} reopened immediately after proof-close; "
            "stayed-closed verification failed")
    head_ref = (old_json.get("head") or {}).get("ref") or ""
    is_fork = str(((old_json.get("head") or {}).get("repo") or {})
                  .get("fork") or False).lower()
    delete_stale_branch(repo, head_ref, is_fork)
    log(f"Auto-closed PR #{old} (successor set {joint_label}); "
        "stayed-closed verified.")
    return verdict


def run_close_superseded(args: CloseArgs) -> int:
    """Successor-merge trigger: verdict per declared old PR."""
    successor = pr_json(args.repo, args.successor_pr)
    write_temp(POLICY["workflow"]["successor_body_file"],
               successor.get("body") or "")
    olds, _joint, _text = discover_trigger_old_prs(
        args.repo, args.successor_pr, trigger_raw=successor)
    if not olds:
        log(f"Successor #{args.successor_pr} declares no Supersedes "
            "and no joint member declares one; nothing to close.")
    for old in olds:
        process_old(args.repo, old, trigger_pr=args.successor_pr)
    return 0

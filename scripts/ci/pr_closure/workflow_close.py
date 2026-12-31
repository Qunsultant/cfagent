"""label-superseded + close-superseded job logic (#8112/#8758).

Ported verbatim in behavior from pr-closed.yml: a successor
declaring `Supersedes #<old>` labels the old PR at open; on
successor merge the proof bundle is built and verified, the proof
comment posted, and the old PR auto-closed with its branch
deleted. Mismatch alerts on the old PR and does not close it.
The label is a claim, never proof.
"""
from __future__ import annotations

import json
from dataclasses import dataclass

from pr_closure.bundle import build_bundle
from pr_closure.parsers import parse_joint_successors, parse_supersedes
from pr_closure.proof import verify_successor_proof
from pr_closure.proof_markdown import proof_markdown
from pr_closure.workflow_common import (
    POLICY,
    comment_pr,
    delete_stale_branch,
    ensure_superseded_label,
    pr_json,
    pr_text_and_comments,
    unique_ints,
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
    """Successor/survivor must never carry the superseded label.

    A PR declaring `Supersedes #<old>` is the successor; the label
    belongs only on a predecessor after successor merge + proof
    PASS (close gateway). Automation removes a misapplied label and
    names it; returns True when it removed one.
    """
    if not parse_supersedes(body):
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
        f"successor PR #{pr} (label is predecessor-only, "
        "after merge + proof).")
    return True


def run_label_superseded(args: LabelArgs) -> int:
    """Open/edit guard: strip successor mislabel, label nothing yet.

    Predecessors are labelled only by the close gateway after the
    successor merges and proof PASSes — never at successor open.
    """
    write_temp(POLICY["workflow"]["successor_body_file"], args.pr_body)
    strip_superseded_from_successor(
        args.repo, args.successor_pr, args.pr_body)
    declared = parse_supersedes(args.pr_body)
    if declared:
        log(f"Successor #{args.successor_pr} declares supersedes "
            f"{declared}; predecessors labelled only after merge "
            "+ proof PASS.")
    return 0


def _alert(old: int, successor_pr: int, headline: str,
           detail: str, proof: str = "") -> None:
    body = f"## ⚠️ Superseded auto-close held (#8112)\n\n{detail}\n"
    if proof:
        body += f"\n{proof}\n"
    warn(headline)
    write_temp(POLICY["workflow"]["alert_file"], body)
    code, _, err = comment_pr(old, POLICY["workflow"]["alert_file"])
    if proof and code != 0:
        raise RuntimeError(f"gh pr comment #{old} failed: {err.strip()}")


def run_close_superseded(args: CloseArgs) -> int:
    """Structured Supersedes dispatch: verdict per declared old PR.

    Every declared old PR gets its own successor-proof verdict
    (posted audit bundle + named PASS/FAIL), whether replayed by
    workflow_dispatch or on successor merge. Close only on PASS
    with successor merged and old PR open; exceptions fail closed.
    """
    successor = pr_json(args.repo, args.successor_pr)
    successor_merged = successor.get("merged") is True
    body = successor.get("body") or ""
    write_temp(POLICY["workflow"]["successor_body_file"], body)
    for old in parse_supersedes(body):
        old_json = pr_json(args.repo, old)
        old_open = (old_json.get("state") or "missing") == "open"
        old_text = pr_text_and_comments(args.repo, old)
        write_temp(POLICY["workflow"]["old_text_file"], old_text)
        joint_set = unique_ints(
            [args.successor_pr]
            + parse_joint_successors(body)
            + parse_joint_successors(old_text)
        ) or [args.successor_pr]
        joint_label = ",".join(str(n) for n in joint_set)
        log(f"Successor set for PR #{old}: {joint_label}")
        try:
            bundle = build_bundle(args.repo, old, joint_set)
        except Exception:
            # Bundle-builder failure fails closed with a held
            # alert, never a silent job crash (#8346).
            _alert(
                old, args.successor_pr,
                f"Superseded proof bundle failed for PR #{old} "
                f"(successor set {joint_label}); alerting, not closing.",
                f"Successor PR #{args.successor_pr} merged declaring "
                f"`Supersedes #{old}`, but the successor-proof bundle "
                "builder failed (see the close-superseded job log). "
                "This PR stays open; fix the bundle builder or "
                "harvest the delta, then replay via workflow_dispatch "
                f"naming #{args.successor_pr}.",
            )
            continue
        write_temp(
            POLICY["workflow"]["bundle_file"], json.dumps(bundle)
        )
        result = verify_successor_proof(bundle)
        log(json.dumps(result, indent=2))
        proof = proof_markdown(result)
        write_temp(POLICY["workflow"]["proof_comment_file"], proof)
        log(f"Supersedes verdict PR #{old} via successor "
            f"#{args.successor_pr}: "
            f"{'PASS' if result['safe_to_close'] else 'FAIL'} "
            f"bundle={result.get('bundle_hash')} "
            f"successor_merged={successor_merged} old_open={old_open}")
        if not result["safe_to_close"] or not successor_merged or not old_open:
            if result["safe_to_close"] and (not successor_merged or not old_open):
                # Verdict recorded; nothing to close yet/anymore.
                comment_pr(old, POLICY["workflow"]["proof_comment_file"])
                continue
            _alert(
                old, args.successor_pr,
                f"Superseded proof mismatch for PR #{old} "
                f"(successor #{args.successor_pr}); alerting, "
                "not closing.",
                f"Successor PR #{args.successor_pr} merged declaring "
                f"`Supersedes #{old}`, but successor-proof "
                "verification failed. This PR stays open; harvest "
                "the unabsorbed delta or fix the declaration.",
                proof=proof,
            )
            continue
        ensure_superseded_label(args.repo)
        run_gh(
            ["pr", "edit", str(old), "--add-label",
             POLICY["labels"]["superseded"]["name"]]
        )
        code, _, err = comment_pr(
            old, POLICY["workflow"]["proof_comment_file"]
        )
        if code != 0:
            raise RuntimeError(
                f"gh pr comment #{old} failed: {err.strip()}"
            )
        code, _, err = run_gh(
            ["pr", "close", str(old), "--comment",
             "Closed automatically: superseded by merged PR "
             f"#{args.successor_pr}; successor proof verified "
             "above (#8112)."]
        )
        if code != 0:
            raise RuntimeError(
                f"gh pr close #{old} failed: {err.strip()}"
            )
        head_ref = (old_json.get("head") or {}).get("ref") or ""
        is_fork = str(
            ((old_json.get("head") or {}).get("repo") or {}).get("fork")
            or False
        ).lower()
        delete_stale_branch(args.repo, head_ref, is_fork)
        log(f"Auto-closed PR #{old} as superseded by merged PR "
            f"#{args.successor_pr}.")
    return 0

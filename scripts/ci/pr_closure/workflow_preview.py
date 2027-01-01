"""Closure bundle preview (#8818): post exact bundle, close nothing.

Dispatch names the old PR; successors come from the one shared
resolution (J1, #8843: old named refs + joint + recorded marker
sets, expanded through candidate body/comments to a fixed point,
author-filtered C1) — the same set close/watchdog/sweep judge.
The posted proof is the audit bundle: PASS self-closes, FAIL names
exceptions to harvest/prove absorbed. Zero approval (#8818).
"""
from __future__ import annotations

from dataclasses import dataclass

from pr_closure.bundle import build_bundle
from pr_closure.proof import verify_successor_proof
from pr_closure.proof_markdown import proof_markdown
from pr_closure.workflow_common import (
    POLICY, comment_pr, resolve_successor_resolution, write_temp,
)
from shared.logging import log


@dataclass(frozen=True)
class PreviewArgs:
    repo: str
    old_pr: int


def run_preview(args: PreviewArgs) -> int:
    resolution = resolve_successor_resolution(args.repo, args.old_pr)
    successors = resolution.successors
    if not successors:
        log(f"No successor declared for #{args.old_pr}; nothing to preview.")
        return 1
    for error in resolution.errors:
        log(f"Successor discovery for #{args.old_pr}: {error}")
    bundle = build_bundle(args.repo, args.old_pr, successors)
    for error in bundle.get("bundle_errors") or []:
        log(f"Bundle error for #{args.old_pr}: {error}")
    result = verify_successor_proof(bundle)
    write_temp(POLICY["workflow"]["proof_comment_file"], proof_markdown(result))
    code, _, err = comment_pr(
        args.old_pr, POLICY["workflow"]["proof_comment_file"])
    if code != 0:
        raise RuntimeError(f"gh pr comment #{args.old_pr} failed: {err.strip()}")
    log(f"Preview posted for #{args.old_pr} successors={successors} "
        f"verdict={'PASS' if result['safe_to_close'] else 'FAIL'}; nothing closed.")
    return 0

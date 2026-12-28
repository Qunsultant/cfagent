"""Closure bundle preview (#8818): post exact bundle, close nothing.

Dispatch names the old PR; successors come from its structured
declaration. The posted proof is the audit bundle: PASS self-closes, FAIL names
exceptions to harvest/prove absorbed. Zero approval (#8818).
"""
from __future__ import annotations

from dataclasses import dataclass

from pr_closure.bundle import build_bundle
from pr_closure.parsers import parse_joint_successors, parse_successor_refs
from pr_closure.proof import verify_successor_proof
from pr_closure.proof_markdown import proof_markdown
from pr_closure.workflow_common import (
    POLICY, comment_pr, pr_text_and_comments, unique_ints, write_temp,
)
from shared.logging import log


@dataclass(frozen=True)
class PreviewArgs:
    repo: str
    old_pr: int


def run_preview(args: PreviewArgs) -> int:
    text = pr_text_and_comments(args.repo, args.old_pr)
    successors = unique_ints(parse_joint_successors(text)) or unique_ints(
        [n for n in parse_successor_refs(text) if n != args.old_pr])
    if not successors:
        log(f"No successor declared for #{args.old_pr}; nothing to preview.")
        return 1
    bundle = build_bundle(args.repo, args.old_pr, successors)
    result = verify_successor_proof(bundle)
    write_temp(POLICY["workflow"]["proof_comment_file"], proof_markdown(result))
    code, _, err = comment_pr(
        args.old_pr, POLICY["workflow"]["proof_comment_file"])
    if code != 0:
        raise RuntimeError(f"gh pr comment #{args.old_pr} failed: {err.strip()}")
    log(f"Preview posted for #{args.old_pr} successors={successors} "
        f"verdict={'PASS' if result['safe_to_close'] else 'FAIL'}; nothing closed.")
    return 0

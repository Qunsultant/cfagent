"""Declaration-triggered reconcile (#8843).

A Joint-Successors/Supersedes declaration posted after every
successor already merged fires no merge event. This entrypoint is
triggered automatically by the declaration comment/body edit and
by the scheduled sweep; it runs the one shared verdict core
(workflow_close.process_old) per declared old PR. Nobody
dispatches, nobody relays a verdict: PASS closes, FAIL names
residue on the PR, rerun is idempotent.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Tuple

from pr_closure.parsers import parse_supersedes
from pr_closure.workflow_close import process_old
from pr_closure.workflow_common import pr_json
from shared.logging import log


@dataclass(frozen=True)
class ReconcileArgs:
    repo: str
    old_prs: Tuple[int, ...]
    dry_run: bool = False


def run_reconcile_superseded(args: ReconcileArgs) -> int:
    verdicts = {}
    for old in args.old_prs:
        if args.dry_run:
            log(f"dry-run: would reconcile declared PR #{old}")
            verdicts[old] = "dry-run"
            continue
        body = pr_json(args.repo, old).get("body") or ""
        if parse_supersedes(body):
            log(f"PR #{old} declares Supersedes; it is a successor, "
                "never proof-closed by reconcile.")
            verdicts[old] = "successor"
            continue
        verdicts[old] = process_old(args.repo, old)
    log(f"reconcile-superseded verdicts: {verdicts}")
    return 0
